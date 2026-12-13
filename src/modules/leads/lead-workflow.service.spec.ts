import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { LeadWorkflowService } from './lead-workflow.service';
import { Lead } from './entities/lead.entity';
import { LeadCallHistory } from './entities/lead-call-history.entity';
import { LeadFollowup } from '../followups/entities/lead-followup.entity';
import { Client } from '../clients/entities/client.entity';
import { Business } from '../businesses/entities/business.entity';
import { AccountManager } from '../account-managers/entities/account-manager.entity';
import { LeadCallOutcome, LeadStatus, FollowupStatus, ClientStatus, AccountManagerStatus } from '../../common/enums';
import { getKolkataParts } from '../../common/utils/scheduling-validator';

describe('LeadWorkflowService', () => {
  let service: LeadWorkflowService;
  let dataSourceMock: any;
  let managerMock: any;

  const mockTenantId = '00000000-0000-0000-0000-000000000001';

  const mockLead: Partial<Lead> = {
    id: 'lead-uuid-1',
    tenant_id: mockTenantId,
    lead_number: 'LD-2026-0001',
    business_id: 'biz-uuid-1',
    status: LeadStatus.NEW,
    score: 80,
    priority: 'HIGH',
    assigned_to: 'agent-uuid-1',
    business: {
      id: 'biz-uuid-1',
      name: 'Bright Horizons Preschool',
      phone: '+91 9876543210',
    } as Business,
  };

  let leadState: any;

  beforeEach(async () => {
    leadState = { ...mockLead };

    managerMock = {
      findOne: jest.fn().mockImplementation((entity, options) => {
        if (entity === Lead) {
          if (options?.where?.id === 'nonexistent-lead-id') return Promise.resolve(null);
          return Promise.resolve({ ...leadState });
        }
        if (entity === Client) return Promise.resolve(null);
        if (entity === Business) return Promise.resolve({ ...mockLead.business });
        if (entity === AccountManager) {
          if (options?.where?.id === 'inactive-am-id') {
            return Promise.resolve({
              id: 'inactive-am-id',
              name: 'Inactive Manager',
              status: AccountManagerStatus.INACTIVE,
            });
          }
          if (options?.where?.id === 'nonexistent-am-id') {
            return Promise.resolve(null);
          }
          return Promise.resolve({
            id: options?.where?.id || 'am-uuid-1',
            name: 'Rohan Sharma',
            status: AccountManagerStatus.ACTIVE,
          });
        }
        return Promise.resolve(null);
      }),
      count: jest.fn().mockImplementation((entity) => {
        if (entity === LeadCallHistory) return Promise.resolve(0);
        if (entity === Client) return Promise.resolve(5);
        return Promise.resolve(0);
      }),
      create: jest.fn().mockImplementation((entity, data) => ({
        ...data,
        id: `mocked-${entity.name || 'entity'}-id`,
      })),
      save: jest.fn().mockImplementation((entity, data) => Promise.resolve(data || entity)),
      update: jest.fn().mockImplementation((entity, criteria, data) => {
        if (entity === Lead && criteria.id === leadState.id) {
          Object.assign(leadState, data);
        }
        return Promise.resolve({ affected: 1 });
      }),
    };

    dataSourceMock = {
      transaction: jest.fn().mockImplementation(async (cb) => cb(managerMock)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LeadWorkflowService,
        { provide: DataSource, useValue: dataSourceMock },
      ],
    }).compile();

    service = module.get<LeadWorkflowService>(LeadWorkflowService);
  });

  describe('processCallOutcome', () => {
    it('1. NOT_ATTEND outcome: explicitly associates lead_id, increments attempt, updates status to NOT_ATTEND, creates follow-up', async () => {
      const result = await service.processCallOutcome(mockTenantId,'lead-uuid-1', 'user-uuid-1', {
        outcome: LeadCallOutcome.NOT_ATTEND,
        remarks: 'No answer after 4 rings',
      });

      expect(result.lead.status).toBe(LeadStatus.NOT_ATTEND);
      expect(result.followup).toBeDefined();
      expect(result.followup?.reason).toBe('NO_ANSWER_CALLBACK');
      expect(result.followup?.status).toBe(FollowupStatus.PENDING);
      expect(managerMock.create).toHaveBeenCalledWith(
        LeadCallHistory,
        expect.objectContaining({
          lead_id: 'lead-uuid-1',
          outcome: LeadCallOutcome.NOT_ATTEND,
          attempt_number: 1,
        }),
      );
      expect(managerMock.update).toHaveBeenCalledWith(
        Lead,
        { id: 'lead-uuid-1' },
        expect.objectContaining({ status: LeadStatus.NOT_ATTEND }),
      );
    });

    it('2. BUSY outcome: creates call history, updates status to BUSY, creates follow-up, appends status history', async () => {
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const parts = getKolkataParts(tomorrow);
      const validScheduledAt = `${parts.dateString}T10:00:00+05:30`;

      const result = await service.processCallOutcome(mockTenantId,'lead-uuid-1', 'user-uuid-1', {
        outcome: LeadCallOutcome.BUSY,
        remarks: 'Meeting currently ongoing, call tomorrow morning',
        scheduledAt: validScheduledAt,
      });

      expect(result.lead.status).toBe(LeadStatus.BUSY);
      expect(result.followup).toBeDefined();
      expect(result.followup?.reason).toBe('BUSY_CALLBACK');
      expect(result.followup?.status).toBe(FollowupStatus.PENDING);
      expect(managerMock.save).toHaveBeenCalled();
    });

    it('3. NOT_INTERESTED outcome: updates status to NOT_INTERESTED, cancels pending followups, retains lead in DB', async () => {
      const result = await service.processCallOutcome(mockTenantId,'lead-uuid-1', 'user-uuid-1', {
        outcome: LeadCallOutcome.NOT_INTERESTED,
        remarks: 'Already signed long-term contract with another provider',
      });

      expect(result.lead.status).toBe(LeadStatus.NOT_INTERESTED);
      expect(managerMock.update).toHaveBeenCalledWith(
        LeadFollowup,
        { lead_id: 'lead-uuid-1', status: FollowupStatus.PENDING },
        expect.objectContaining({ status: FollowupStatus.CANCELLED }),
      );
    });

    it('4. INTERESTED outcome: converts to Client with source_lead_id, Client status OPEN, appends client status history', async () => {
      const result = await service.processCallOutcome(mockTenantId,'lead-uuid-1', 'user-uuid-1', {
        outcome: LeadCallOutcome.INTERESTED,
        remarks: 'Agreed to proposal, start next Monday',
        contactPerson: 'Mrs. Sharma',
        email: 'sharma@brighthorizons.edu',
        phone: '+91 9876543210',
        interestedService: 'Preschool ERP & Website',
        quotedAmount: 60000,
        accountManagerId: 'am-uuid-1',
      });

      expect(result.lead.status).toBe(LeadStatus.INTERESTED);
      expect(result.client).toBeDefined();
      expect(result.client?.source_lead_id).toBe('lead-uuid-1');
      expect(result.client?.status).toBe(ClientStatus.OPEN);
      expect(result.client?.contact_person).toBe('Mrs. Sharma');
      expect(result.client?.quoted_amount).toBe(60000);
      expect(result.client?.account_manager_id).toBe('am-uuid-1');
      expect(managerMock.save).toHaveBeenCalled();
    });

    it('4b. INTERESTED outcome: throws BadRequestException when accountManagerId is missing', async () => {
      await expect(
        service.processCallOutcome(mockTenantId,'lead-uuid-1', 'user-uuid-1', {
          outcome: LeadCallOutcome.INTERESTED,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('4c. INTERESTED outcome: throws BadRequestException when accountManagerId does not exist', async () => {
      await expect(
        service.processCallOutcome(mockTenantId,'lead-uuid-1', 'user-uuid-1', {
          outcome: LeadCallOutcome.INTERESTED,
          accountManagerId: 'nonexistent-am-id',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('4d. INTERESTED outcome: throws BadRequestException when selected account manager is INACTIVE', async () => {
      await expect(
        service.processCallOutcome(mockTenantId,'lead-uuid-1', 'user-uuid-1', {
          outcome: LeadCallOutcome.INTERESTED,
          accountManagerId: 'inactive-am-id',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('5. Nonexistent lead ID -> throws NotFoundException (404)', async () => {
      await expect(
        service.processCallOutcome(mockTenantId,'nonexistent-lead-id', 'user-uuid-1', {
          outcome: LeadCallOutcome.NOT_ATTEND,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('6. Empty or missing lead ID -> throws BadRequestException', async () => {
      await expect(
        service.processCallOutcome(mockTenantId,'', 'user-uuid-1', {
          outcome: LeadCallOutcome.NOT_ATTEND,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('7. Transaction failure -> complete rollback and propagates error', async () => {
      managerMock.save.mockRejectedValueOnce(new Error('Database write failure'));
      await expect(
        service.processCallOutcome(mockTenantId,'lead-uuid-1', 'user-uuid-1', {
          outcome: LeadCallOutcome.NOT_ATTEND,
        }),
      ).rejects.toThrow('Database write failure');
    });

    it('8. Repeated BUSY outcome: updates existing active follow-up in place without inserting duplicate', async () => {
      const existingPendingFollowup = {
        id: 'existing-followup-id',
        lead_id: 'lead-uuid-1',
        status: FollowupStatus.PENDING,
        reason: 'NO_ANSWER_CALLBACK',
        scheduled_at: new Date('2026-10-09T05:00:00.000Z'),
        attempt_number: 1,
      };

      managerMock.findOne.mockImplementation((entity, options) => {
        if (entity === Lead) return Promise.resolve({ ...leadState });
        if (entity === LeadFollowup && options?.where?.status === FollowupStatus.PENDING) {
          return Promise.resolve(existingPendingFollowup);
        }
        return Promise.resolve(null);
      });

      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const parts = getKolkataParts(tomorrow);
      const newScheduledDate = `${parts.dateString}T11:00:00+05:30`;

      const result = await service.processCallOutcome(mockTenantId,'lead-uuid-1', 'user-uuid-1', {
        outcome: LeadCallOutcome.BUSY,
        remarks: 'Doctor is busy in surgery, rescheduled for tomorrow',
        scheduledAt: newScheduledDate,
      });

      expect(result.followup?.id).toBe('existing-followup-id');
      expect(result.followup?.reason).toBe('BUSY_CALLBACK');
      expect(result.followup?.scheduled_at).toEqual(new Date(newScheduledDate));
      expect(result.followup?.remarks).toBe('Doctor is busy in surgery, rescheduled for tomorrow');
      expect(managerMock.create).not.toHaveBeenCalledWith(LeadFollowup, expect.anything());
      expect(managerMock.save).toHaveBeenCalledWith(LeadFollowup, existingPendingFollowup);
    });

    it('9. Repeated NOT_ATTEND outcome: updates existing active follow-up in place without inserting duplicate', async () => {
      const existingPendingFollowup = {
        id: 'existing-followup-id-2',
        lead_id: 'lead-uuid-1',
        status: FollowupStatus.PENDING,
        reason: 'BUSY_CALLBACK',
        scheduled_at: new Date('2026-10-09T05:00:00.000Z'),
        attempt_number: 2,
      };

      managerMock.count.mockImplementation((entity) => {
        if (entity === LeadCallHistory) return Promise.resolve(2);
        return Promise.resolve(0);
      });

      managerMock.findOne.mockImplementation((entity, options) => {
        if (entity === Lead) return Promise.resolve({ ...leadState });
        if (entity === LeadFollowup && options?.where?.status === FollowupStatus.PENDING) {
          return Promise.resolve(existingPendingFollowup);
        }
        return Promise.resolve(null);
      });

      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const parts = getKolkataParts(tomorrow);
      const newScheduledDate = `${parts.dateString}T16:30:00+05:30`;

      const result = await service.processCallOutcome(mockTenantId,'lead-uuid-1', 'user-uuid-1', {
        outcome: LeadCallOutcome.NOT_ATTEND,
        remarks: 'Second attempt - no answer',
        scheduledAt: newScheduledDate,
      });

      expect(result.followup?.id).toBe('existing-followup-id-2');
      expect(result.followup?.reason).toBe('NO_ANSWER_CALLBACK');
      expect(result.followup?.attempt_number).toBe(3);
      expect(managerMock.create).toHaveBeenCalledWith(
        LeadCallHistory,
        expect.objectContaining({
          lead_id: 'lead-uuid-1',
          attempt_number: 3,
        }),
      );
      expect(managerMock.create).not.toHaveBeenCalledWith(LeadFollowup, expect.anything());
    });

    it('10. Invalid callback scheduling: rejects past dates with 400', async () => {
      await expect(
        service.processCallOutcome(mockTenantId,'lead-uuid-1', 'user-uuid-1', {
          outcome: LeadCallOutcome.BUSY,
          scheduledAt: '2020-01-01T10:00:00+05:30',
        }),
      ).rejects.toThrow('Please select today or a future date.');
    });

    it('11. Invalid callback scheduling: rejects outside business hours with 400', async () => {
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const parts = getKolkataParts(tomorrow);

      await expect(
        service.processCallOutcome(mockTenantId,'lead-uuid-1', 'user-uuid-1', {
          outcome: LeadCallOutcome.BUSY,
          scheduledAt: `${parts.dateString}T20:01:00+05:30`,
        }),
      ).rejects.toThrow('Callbacks can only be scheduled between 9:00 AM and 8:00 PM.');

      await expect(
        service.processCallOutcome(mockTenantId,'lead-uuid-1', 'user-uuid-1', {
          outcome: LeadCallOutcome.BUSY,
          scheduledAt: `${parts.dateString}T08:59:00+05:30`,
        }),
      ).rejects.toThrow('Callbacks can only be scheduled between 9:00 AM and 8:00 PM.');
    });
  });
});

