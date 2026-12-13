import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Lead } from './entities/lead.entity';
import { LeadStatusHistory } from './entities/lead-status-history.entity';
import { LeadCallHistory } from './entities/lead-call-history.entity';
import { LeadActivityHistory } from './entities/lead-activity-history.entity';
import { LeadFollowup } from '../followups/entities/lead-followup.entity';
import { Client } from '../clients/entities/client.entity';
import { ClientStatusHistory } from '../clients/entities/client-status-history.entity';
import { ClientAssignmentHistory } from '../clients/entities/client-assignment-history.entity';
import { ClientLifecycleHistory } from '../clients/entities/client-lifecycle-history.entity';
import { Business } from '../businesses/entities/business.entity';
import { AccountManager } from '../account-managers/entities/account-manager.entity';
import { RecordCallDto } from './dto/record-call.dto';
import { LeadCallOutcome, LeadStatus, FollowupStatus, ClientStatus, AccountManagerStatus } from '../../common/enums';
import { validateCallbackSchedule, getDefaultCallbackSchedule } from '../../common/utils/scheduling-validator';

@Injectable()
export class LeadWorkflowService {
  private readonly logger = new Logger(LeadWorkflowService.name);

  constructor(private readonly dataSource: DataSource) {}

  async processCallOutcome(
    tenantId: string,
    leadId: string,
    userId: string,
    dto: RecordCallDto,
  ): Promise<{ lead: Lead; client?: Client; followup?: LeadFollowup }> {
    if (!leadId) {
      throw new BadRequestException('Lead ID is required to record call outcome');
    }

    // Validate callback scheduling BEFORE entering transaction and mutating database
    let validatedScheduledAt: Date | undefined;
    if (dto.outcome === LeadCallOutcome.BUSY || dto.outcome === LeadCallOutcome.NOT_ATTEND) {
      if (dto.scheduledAt) {
        validatedScheduledAt = validateCallbackSchedule(dto.scheduledAt);
      } else {
        validatedScheduledAt = getDefaultCallbackSchedule();
      }
    }

    return this.dataSource.transaction(async (manager) => {
      // 1. Fetch parent lead without loading OneToMany relations into the entity graph
      const lead = await manager.findOne(Lead, {
        where: { id: leadId, tenant_id: tenantId },
        relations: ['business'],
      });

      if (!lead) {
        throw new NotFoundException(`Lead with ID ${leadId} not found in this organization`);
      }

      // Mandatory lead assignment enforcement
      if (!lead.assigned_to) {
        throw new HttpException(
          {
            statusCode: HttpStatus.CONFLICT,
            code: 'LEAD_ASSIGNMENT_REQUIRED',
            error: 'Conflict',
            message: 'Lead must be assigned to a team member before recording a call outcome or updating status',
          },
          HttpStatus.CONFLICT,
        );
      }

      // Current assignee ownership enforcement
      if (lead.assigned_to !== userId) {
        throw new ForbiddenException({
          statusCode: HttpStatus.FORBIDDEN,
          code: 'LEAD_NOT_ASSIGNED_TO_USER',
          error: 'Forbidden',
          message: 'Only the assigned team member can record call outcomes or update lead status',
        });
      }

      const previousStatus = lead.status;
      const existingCallCount = await manager.count(LeadCallHistory, {
        where: { lead_id: leadId },
      });
      const attemptNumber = existingCallCount + 1;
      const now = new Date();

      // 2. Explicitly link lead_id and persist Call History record
      const callRecord = manager.create(LeadCallHistory, {
        lead_id: lead.id,
        outcome: dto.outcome,
        attempt_number: attemptNumber,
        remarks: dto.remarks || null,
        called_by: userId,
        called_at: now,
      });
      await manager.save(LeadCallHistory, callRecord);

      // Persist Lead Activity History (append-only)
      const leadActivity = manager.create(LeadActivityHistory, {
        tenant_id: tenantId,
        lead_id: lead.id,
        activity_type: `CALL_${dto.outcome}`,
        actor_id: userId,
        previous_state: previousStatus,
        new_state:
          dto.outcome === LeadCallOutcome.INTERESTED
            ? LeadStatus.INTERESTED
            : dto.outcome === LeadCallOutcome.NOT_INTERESTED
            ? LeadStatus.NOT_INTERESTED
            : dto.outcome === LeadCallOutcome.BUSY
            ? LeadStatus.BUSY
            : LeadStatus.NOT_ATTEND,
        remarks: dto.remarks || `Call outcome recorded: ${dto.outcome}`,
      });
      await manager.save(LeadActivityHistory, leadActivity);

      let createdClient: Client | undefined;
      let createdFollowup: LeadFollowup | undefined;

      switch (dto.outcome) {
        case LeadCallOutcome.BUSY: {
          lead.status = LeadStatus.BUSY;
          lead.last_contact_at = now;

          const scheduledAt = validatedScheduledAt || getDefaultCallbackSchedule();
          lead.next_call_at = scheduledAt;

          // Append status history
          const statusHistory = manager.create(LeadStatusHistory, {
            lead_id: lead.id,
            from_status: previousStatus,
            to_status: LeadStatus.BUSY,
            remarks: dto.remarks || 'Call outcome: Customer Busy',
            changed_by: userId,
          });
          await manager.save(LeadStatusHistory, statusHistory);

          // Find existing active/pending follow-up or create a new one
          const existingBusyFollowup = await manager.findOne(LeadFollowup, {
            where: { lead_id: lead.id, status: FollowupStatus.PENDING },
          });

          if (existingBusyFollowup) {
            existingBusyFollowup.reason = 'BUSY_CALLBACK';
            existingBusyFollowup.scheduled_at = scheduledAt;
            existingBusyFollowup.attempt_number = attemptNumber;
            existingBusyFollowup.remarks = dto.remarks || 'Follow up - customer was busy';
            existingBusyFollowup.assigned_to = lead.assigned_to;
            createdFollowup = await manager.save(LeadFollowup, existingBusyFollowup);
          } else {
            createdFollowup = manager.create(LeadFollowup, {
              tenant_id: lead.tenant_id,
              lead_id: lead.id,
              reason: 'BUSY_CALLBACK',
              scheduled_at: scheduledAt,
              status: FollowupStatus.PENDING,
              attempt_number: attemptNumber,
              remarks: dto.remarks || 'Follow up - customer was busy',
              assigned_to: lead.assigned_to,
              created_by: userId,
            });
            createdFollowup = await manager.save(LeadFollowup, createdFollowup);
          }
          break;
        }

        case LeadCallOutcome.NOT_ATTEND: {
          lead.status = LeadStatus.NOT_ATTEND;
          lead.last_contact_at = now;

          const scheduledAt = validatedScheduledAt || getDefaultCallbackSchedule();
          lead.next_call_at = scheduledAt;

          // Append status history
          const statusHistory = manager.create(LeadStatusHistory, {
            lead_id: lead.id,
            from_status: previousStatus,
            to_status: LeadStatus.NOT_ATTEND,
            remarks: dto.remarks || 'Call outcome: Did not attend / No answer',
            changed_by: userId,
          });
          await manager.save(LeadStatusHistory, statusHistory);

          // Find existing active/pending follow-up or create a new one
          const existingNotAttendFollowup = await manager.findOne(LeadFollowup, {
            where: { lead_id: lead.id, status: FollowupStatus.PENDING },
          });

          if (existingNotAttendFollowup) {
            existingNotAttendFollowup.reason = 'NO_ANSWER_CALLBACK';
            existingNotAttendFollowup.scheduled_at = scheduledAt;
            existingNotAttendFollowup.attempt_number = attemptNumber;
            existingNotAttendFollowup.remarks = dto.remarks || 'Follow up - call not attended';
            existingNotAttendFollowup.assigned_to = lead.assigned_to;
            createdFollowup = await manager.save(LeadFollowup, existingNotAttendFollowup);
          } else {
            createdFollowup = manager.create(LeadFollowup, {
              tenant_id: lead.tenant_id,
              lead_id: lead.id,
              reason: 'NO_ANSWER_CALLBACK',
              scheduled_at: scheduledAt,
              status: FollowupStatus.PENDING,
              attempt_number: attemptNumber,
              remarks: dto.remarks || 'Follow up - call not attended',
              assigned_to: lead.assigned_to,
              created_by: userId,
            });
            createdFollowup = await manager.save(LeadFollowup, createdFollowup);
          }
          break;
        }

        case LeadCallOutcome.NOT_INTERESTED: {
          lead.status = LeadStatus.NOT_INTERESTED;
          lead.last_contact_at = now;
          lead.next_call_at = null;

          // Append status history (lead is retained, NOT deleted)
          const statusHistory = manager.create(LeadStatusHistory, {
            lead_id: lead.id,
            from_status: previousStatus,
            to_status: LeadStatus.NOT_INTERESTED,
            remarks: dto.remarks || 'Call outcome: Not interested',
            changed_by: userId,
          });
          await manager.save(LeadStatusHistory, statusHistory);

          // Cancel any open pending followups
          await manager.update(
            LeadFollowup,
            { lead_id: lead.id, status: FollowupStatus.PENDING },
            { status: FollowupStatus.CANCELLED, completed_at: now },
          );
          break;
        }

        case LeadCallOutcome.INTERESTED: {
          lead.status = LeadStatus.INTERESTED;
          lead.last_contact_at = now;
          lead.next_call_at = null;

          // Append lead status history
          const statusHistory = manager.create(LeadStatusHistory, {
            lead_id: lead.id,
            from_status: previousStatus,
            to_status: LeadStatus.INTERESTED,
            remarks: dto.remarks || 'Call outcome: Customer Interested -> Converted to Client',
            changed_by: userId,
          });
          await manager.save(LeadStatusHistory, statusHistory);

          // Mark pending followups as completed
          await manager.update(
            LeadFollowup,
            { lead_id: lead.id, status: FollowupStatus.PENDING },
            { status: FollowupStatus.COMPLETED, completed_at: now },
          );

          // Convert to Client with source_lead_id
          const existingClient = await manager.findOne(Client, {
            where: { source_lead_id: lead.id },
          });

          if (!existingClient) {
            // Validate Account Manager: required for new conversions
            if (!dto.accountManagerId) {
              throw new BadRequestException('Account Manager selection is required for client conversion');
            }

            const accountManager = await manager.findOne(AccountManager, {
              where: { id: dto.accountManagerId, tenant_id: lead.tenant_id },
            });

            if (!accountManager) {
              throw new BadRequestException('Selected account manager does not belong to your organization');
            }

            if (accountManager.status !== AccountManagerStatus.ACTIVE) {
              throw new BadRequestException('Selected account manager is inactive. Please select an active account manager.');
            }

            const totalClients = await manager.count(Client);
            let seq = totalClients + 1;
            let clientNumber = `CL-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`;
            while (await manager.findOne(Client, { where: { client_number: clientNumber } })) {
              seq++;
              clientNumber = `CL-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`;
            }

            const business = lead.business || (await manager.findOne(Business, { where: { id: lead.business_id } }));

            createdClient = manager.create(Client, {
              tenant_id: lead.tenant_id,
              client_number: clientNumber,
              source_lead_id: lead.id,
              business_id: lead.business_id,
              commercial_category_id: lead.commercial_category_id || null,
              commercial_niche_id: lead.commercial_niche_id || null,
              contact_person: dto.contactPerson || business?.name || null,
              email: dto.email || null,
              phone: dto.phone || business?.phone || null,
              interested_service: dto.interestedService || null,
              requirement: dto.requirement || null,
              quoted_amount: dto.quotedAmount || null,
              assigned_to: lead.assigned_to,
              account_manager_id: accountManager.id,
              status: ClientStatus.OPEN,
              start_date: new Date().toISOString().split('T')[0],
              converted_by: userId,
              converted_at: now,
            });

            await manager.save(Client, createdClient);
            createdClient.account_manager = accountManager;

            // Append client status history
            const clientHistory = manager.create(ClientStatusHistory, {
              client_id: createdClient.id,
              from_status: null,
              to_status: ClientStatus.OPEN,
              reason: 'CONVERTED_FROM_LEAD',
              remarks: dto.remarks || `Converted from Lead ${lead.lead_number}`,
              changed_by: userId,
            });
            await manager.save(ClientStatusHistory, clientHistory);

            // Append client assignment history
            const clientAssignHistory = manager.create(ClientAssignmentHistory, {
              tenant_id: lead.tenant_id,
              client_id: createdClient.id,
              previous_assigned_to: null,
              new_assigned_to: lead.assigned_to,
              assigned_by: userId,
            });
            await manager.save(ClientAssignmentHistory, clientAssignHistory);

            // Append client lifecycle history
            const clientLifecycle = manager.create(ClientLifecycleHistory, {
              tenant_id: lead.tenant_id,
              client_id: createdClient.id,
              from_status: null,
              to_status: ClientStatus.OPEN,
              actor_id: userId,
              remarks: dto.remarks || `Converted from Lead ${lead.lead_number}`,
            });
            await manager.save(ClientLifecycleHistory, clientLifecycle);
          } else {
            createdClient = existingClient;
          }
          break;
        }

        default:
          throw new BadRequestException(`Unsupported call outcome: ${dto.outcome}`);
      }

      // Update lead scalar fields without touching relation collections
      await manager.update(
        Lead,
        { id: lead.id },
        {
          status: lead.status,
          last_contact_at: lead.last_contact_at,
          next_call_at: lead.next_call_at,
        },
      );

      // Load and return fresh lead entity with all relations
      const freshLead = await manager.findOne(Lead, {
        where: { id: lead.id },
        relations: [
          'business',
          'business.category',
          'assignee',
          'creator',
          'status_history',
          'notes',
          'call_history',
          'followups',
        ],
      });

      return {
        lead: freshLead || lead,
        client: createdClient,
        followup: createdFollowup,
      };
    });
  }
}
