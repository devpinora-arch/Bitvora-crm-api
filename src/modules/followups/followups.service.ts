import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LeadFollowup } from './entities/lead-followup.entity';
import { Lead } from '../leads/entities/lead.entity';
import { CreateFollowupDto } from './dto/create-followup.dto';
import { UpdateFollowupDto } from './dto/update-followup.dto';
import { QueryFollowupDto } from './dto/query-followup.dto';
import { FollowupStatus, RoleCode } from '../../common/enums';
import { validateCallbackSchedule } from '../../common/utils/scheduling-validator';

@Injectable()
export class FollowupsService {
  constructor(
    @InjectRepository(LeadFollowup)
    private followupRepository: Repository<LeadFollowup>,
    @InjectRepository(Lead)
    private leadRepository: Repository<Lead>,
  ) {}

  async findAll(
    tenantId: string,
    query: QueryFollowupDto,
    currentUser?: { id: string; roles?: string[]; permissions?: string[] },
  ): Promise<{ items: LeadFollowup[]; total: number; page: number; limit: number }> {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const qb = this.followupRepository
      .createQueryBuilder('followup')
      .leftJoinAndSelect('followup.lead', 'lead')
      .leftJoinAndSelect('lead.business', 'business')
      .leftJoinAndSelect('lead.commercial_category', 'commercial_category')
      .leftJoinAndSelect('lead.commercial_niche', 'commercial_niche')
      .leftJoinAndSelect('followup.assignee', 'assignee')
      .leftJoinAndSelect('followup.creator', 'creator')
      .where('followup.tenant_id = :tenantId', { tenantId })
      .orderBy('followup.scheduled_at', 'ASC')
      .skip(skip)
      .take(limit);

    if (query.queue) {
      // Filter strictly by Asia/Kolkata calendar day boundaries
      if (query.queue === 'today') {
        qb.andWhere("(followup.scheduled_at AT TIME ZONE 'Asia/Kolkata')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date");
      } else if (query.queue === 'upcoming') {
        qb.andWhere("(followup.scheduled_at AT TIME ZONE 'Asia/Kolkata')::date > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date");
      } else if (query.queue === 'overdue') {
        qb.andWhere("(followup.scheduled_at AT TIME ZONE 'Asia/Kolkata')::date < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date");
      }
      // When querying a queue without explicit status, default to PENDING follow-ups
      if (!query.status) {
        qb.andWhere('followup.status = :pendingStatus', { pendingStatus: FollowupStatus.PENDING });
      }
    }

    if (query.status) {
      qb.andWhere('followup.status = :status', { status: query.status });
    }

    if (query.assignedTo) {
      qb.andWhere('followup.assigned_to = :assignedTo', { assignedTo: query.assignedTo });
    }

    if (query.leadId) {
      qb.andWhere('followup.lead_id = :leadId', { leadId: query.leadId });
    }

    if (query.commercialCategoryId) {
      qb.andWhere('lead.commercial_category_id = :commCatId', {
        commCatId: query.commercialCategoryId,
      });
    }

    if (query.commercialNicheId) {
      qb.andWhere('lead.commercial_niche_id = :commNicheId', {
        commNicheId: query.commercialNicheId,
      });
    }

    if (currentUser) {
      const isSuperAdmin = currentUser.roles?.includes(RoleCode.SUPER_ADMIN);
      const isTenantAdmin =
        currentUser.roles?.includes(RoleCode.ADMIN) ||
        currentUser.roles?.includes(RoleCode.TENANT_ADMIN);
      if (!isSuperAdmin && !isTenantAdmin) {
        qb.andWhere('followup.assigned_to = :currentUserId', { currentUserId: currentUser.id });
      }
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }

  async findOne(
    tenantId: string,
    id: string,
    currentUser?: { id: string; roles?: string[]; permissions?: string[] },
  ): Promise<LeadFollowup> {
    const followup = await this.followupRepository.findOne({
      where: { id, tenant_id: tenantId },
      relations: [
        'lead',
        'lead.business',
        'lead.commercial_category',
        'lead.commercial_niche',
        'assignee',
        'creator',
      ],
    });
    if (!followup) {
      throw new NotFoundException(`Followup with ID ${id} not found in this organization`);
    }

    if (currentUser) {
      const isSuperAdmin = currentUser.roles?.includes(RoleCode.SUPER_ADMIN);
      const isTenantAdmin =
        currentUser.roles?.includes(RoleCode.ADMIN) ||
        currentUser.roles?.includes(RoleCode.TENANT_ADMIN);
      if (!isSuperAdmin && !isTenantAdmin && followup.assigned_to !== currentUser.id) {
        throw new ForbiddenException('You do not have permission to view this follow up');
      }
    }

    return followup;
  }

  async create(tenantId: string, userId: string, dto: CreateFollowupDto): Promise<LeadFollowup> {
    const lead = await this.leadRepository.findOne({
      where: { id: dto.leadId, tenant_id: tenantId },
    });
    if (!lead) {
      throw new BadRequestException('Lead not found in this organization');
    }

    const targetStatus = dto.status || FollowupStatus.PENDING;

    // Validate callback schedule for active follow-ups
    const validatedScheduledAt =
      targetStatus === FollowupStatus.PENDING
        ? validateCallbackSchedule(dto.scheduledAt)
        : new Date(dto.scheduledAt);

    // Enforce business rule: 1 active follow-up per Lead ID
    if (targetStatus === FollowupStatus.PENDING) {
      const existing = await this.followupRepository.findOne({
        where: { lead_id: dto.leadId, tenant_id: tenantId, status: FollowupStatus.PENDING },
      });

      if (existing) {
        existing.scheduled_at = validatedScheduledAt;
        existing.reason = dto.reason;
        if (dto.attemptNumber !== undefined) existing.attempt_number = dto.attemptNumber;
        if (dto.remarks !== undefined) existing.remarks = dto.remarks;
        if (dto.assignedTo !== undefined) existing.assigned_to = dto.assignedTo;

        const saved = await this.followupRepository.save(existing);
        await this.leadRepository.update({ id: dto.leadId, tenant_id: tenantId }, { next_call_at: existing.scheduled_at });
        return this.findOne(tenantId, saved.id);
      }
    }

    const followup = this.followupRepository.create({
      tenant_id: tenantId,
      lead_id: dto.leadId,
      reason: dto.reason,
      scheduled_at: validatedScheduledAt,
      status: targetStatus,
      attempt_number: dto.attemptNumber || 1,
      remarks: dto.remarks || null,
      assigned_to: dto.assignedTo || null,
      created_by: userId,
    });

    const saved = await this.followupRepository.save(followup);

    if (targetStatus === FollowupStatus.PENDING) {
      await this.leadRepository.update({ id: dto.leadId, tenant_id: tenantId }, { next_call_at: saved.scheduled_at });
    }

    return this.findOne(tenantId, saved.id);
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateFollowupDto,
    currentUser?: { id: string; roles?: string[]; permissions?: string[] },
  ): Promise<LeadFollowup> {
    const followup = await this.findOne(tenantId, id, currentUser);

    if (currentUser) {
      const isSuperAdmin = currentUser.roles?.includes(RoleCode.SUPER_ADMIN);
      const isTenantAdmin =
        currentUser.roles?.includes(RoleCode.ADMIN) ||
        currentUser.roles?.includes(RoleCode.TENANT_ADMIN);
      if (!isSuperAdmin && !isTenantAdmin && followup.assigned_to !== currentUser.id) {
        throw new ForbiddenException('You do not have permission to modify this follow up');
      }
    }

    if (dto.scheduledAt !== undefined) {
      // Validate scheduling if remaining or becoming PENDING
      const targetStatus = dto.status !== undefined ? dto.status : followup.status;
      if (targetStatus === FollowupStatus.PENDING) {
        followup.scheduled_at = validateCallbackSchedule(dto.scheduledAt);
      } else {
        followup.scheduled_at = new Date(dto.scheduledAt);
      }
    }

    if (dto.status !== undefined) {
      followup.status = dto.status;
      if (dto.status === FollowupStatus.COMPLETED || dto.status === FollowupStatus.CANCELLED) {
        followup.completed_at = new Date();
      }
    }
    if (dto.attemptNumber !== undefined) followup.attempt_number = dto.attemptNumber;
    if (dto.remarks !== undefined) followup.remarks = dto.remarks;
    if (dto.assignedTo !== undefined) followup.assigned_to = dto.assignedTo;

    await this.followupRepository.save(followup);

    // Keep parent lead next_call_at synchronized
    if (followup.status === FollowupStatus.PENDING) {
      await this.leadRepository.update(
        { id: followup.lead_id, tenant_id: tenantId },
        { next_call_at: followup.scheduled_at },
      );
    } else {
      const remainingPending = await this.followupRepository.findOne({
        where: { lead_id: followup.lead_id, tenant_id: tenantId, status: FollowupStatus.PENDING },
        order: { scheduled_at: 'ASC' },
      });
      await this.leadRepository.update(
        { id: followup.lead_id, tenant_id: tenantId },
        { next_call_at: remainingPending ? remainingPending.scheduled_at : null },
      );
    }

    return this.findOne(tenantId, id);
  }
}
