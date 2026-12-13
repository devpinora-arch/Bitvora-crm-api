import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';
import { Lead } from './entities/lead.entity';
import { LeadStatusHistory } from './entities/lead-status-history.entity';
import { LeadNote } from './entities/lead-note.entity';
import { LeadAssignmentHistory } from './entities/lead-assignment-history.entity';
import { LeadActivityHistory } from './entities/lead-activity-history.entity';
import { User } from '../users/entities/user.entity';
import { CreateLeadDto } from './dto/create-lead.dto';
import { UpdateLeadDto } from './dto/update-lead.dto';
import { QueryLeadDto } from './dto/query-lead.dto';
import { IngestLeadDto } from './dto/ingest-lead.dto';
import { AddLeadNoteDto } from './dto/lead-note.dto';
import { LeadStatus, RoleCode, LeadSource } from '../../common/enums';
import { LeadCreationService } from './services/lead-creation.service';
import { ManualLeadAdapter, LeadFinderAdapter } from './adapters/lead-creation.adapters';
import { ManualCreateLeadDto } from './dto/manual-create-lead.dto';

@Injectable()
export class LeadsService {
  constructor(
    @InjectRepository(Lead)
    private leadRepository: Repository<Lead>,
    @InjectRepository(LeadStatusHistory)
    private statusHistoryRepository: Repository<LeadStatusHistory>,
    @InjectRepository(LeadNote)
    private noteRepository: Repository<LeadNote>,
    @InjectRepository(LeadAssignmentHistory)
    private assignmentHistoryRepository: Repository<LeadAssignmentHistory>,
    @InjectRepository(LeadActivityHistory)
    private activityHistoryRepository: Repository<LeadActivityHistory>,
    private dataSource: DataSource,
    private leadCreationService: LeadCreationService,
  ) {}

  async findAll(
    tenantId: string,
    query: QueryLeadDto,
    currentUser?: { id: string; roles?: string[]; permissions?: string[] },
  ): Promise<{ items: Lead[]; total: number; page: number; limit: number }> {
    const page = query.page && Number(query.page) > 0 ? Number(query.page) : 1;
    const limit = query.limit && Number(query.limit) > 0 ? Number(query.limit) : 20;
    const skip = (page - 1) * limit;

    const qb = this.leadRepository
      .createQueryBuilder('lead')
      .leftJoinAndSelect('lead.business', 'business')
      .leftJoinAndSelect('business.category', 'category')
      .leftJoinAndSelect('lead.commercial_category', 'commercial_category')
      .leftJoinAndSelect('lead.commercial_niche', 'commercial_niche')
      .leftJoinAndSelect('lead.assignee', 'assignee')
      .leftJoinAndSelect('lead.creator', 'creator')
      .leftJoinAndSelect('lead.status_history', 'status_history')
      .leftJoinAndSelect('lead.call_history', 'call_history')
      .leftJoinAndSelect('lead.notes', 'notes')
      .where('lead.tenant_id = :tenantId', { tenantId })
      .orderBy('lead.created_at', 'DESC')
      .skip(skip)
      .take(limit);

    if (query.status) {
      qb.andWhere('lead.status = :status', { status: query.status.toUpperCase() });
    }

    if (query.priority) {
      qb.andWhere('lead.priority = :priority', { priority: query.priority.toUpperCase() });
    }

    if (query.assignedTo) {
      qb.andWhere('lead.assigned_to = :assignedTo', { assignedTo: query.assignedTo });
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

    if (query.source) {
      qb.andWhere('lead.source = :source', { source: query.source });
    }

    if (query.search) {
      qb.andWhere(
        '(lead.lead_number ILIKE :search OR business.name ILIKE :search OR business.contact_person ILIKE :search OR business.email ILIKE :search OR business.phone ILIKE :search OR business.address ILIKE :search OR business.pincode ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    // Tenant-internal role scoping: Tenant Admin sees all; Tenant Member sees assigned, created, or unassigned records
    if (currentUser) {
      const isSuperAdmin = currentUser.roles?.includes(RoleCode.SUPER_ADMIN);
      const isTenantAdmin =
        currentUser.roles?.includes(RoleCode.ADMIN) ||
        currentUser.roles?.includes(RoleCode.TENANT_ADMIN);
      if (!isSuperAdmin && !isTenantAdmin) {
        qb.andWhere(
          '(lead.assigned_to = :currentUserId OR lead.created_by = :currentUserId OR lead.assigned_to IS NULL)',
          { currentUserId: currentUser.id },
        );
      }
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }

  async findOne(
    tenantId: string,
    id: string,
    currentUser?: { id: string; roles?: string[]; permissions?: string[] },
    manager?: EntityManager,
  ): Promise<Lead> {
    const repo = manager ? manager.getRepository(Lead) : this.leadRepository;
    const lead = await repo.findOne({
      where: { id, tenant_id: tenantId },
      relations: [
        'business',
        'business.category',
        'commercial_category',
        'commercial_niche',
        'assignee',
        'creator',
        'status_history',
        'status_history.changer',
        'notes',
        'notes.creator',
        'call_history',
        'call_history.caller',
        'followups',
        'followups.assignee',
      ],
      order: {
        status_history: { created_at: 'DESC' },
        notes: { created_at: 'DESC' },
        call_history: { created_at: 'DESC' },
        followups: { scheduled_at: 'ASC' },
      },
    });

    if (!lead) {
      throw new NotFoundException(`Lead with ID ${id} not found in this organization`);
    }

    if (currentUser) {
      const isSuperAdmin = currentUser.roles?.includes(RoleCode.SUPER_ADMIN);
      const isTenantAdmin =
        currentUser.roles?.includes(RoleCode.ADMIN) ||
        currentUser.roles?.includes(RoleCode.TENANT_ADMIN);
      if (!isSuperAdmin && !isTenantAdmin) {
        const isAssigned = lead.assigned_to === currentUser.id;
        const isCreator = lead.created_by === currentUser.id;
        const isUnassigned = lead.assigned_to === null;
        if (!isAssigned && !isCreator && !isUnassigned) {
          throw new ForbiddenException('You do not have permission to view this lead');
        }
      }
    }

    return lead;
  }

  async create(tenantId: string, userId: string, dto: CreateLeadDto): Promise<Lead> {
    if (dto.businessName) {
      const command = ManualLeadAdapter.toCommand(dto as ManualCreateLeadDto);
      const res = await this.leadCreationService.createLead(tenantId, userId, command);
      return res.lead;
    }

    if (!dto.businessId) {
      throw new BadRequestException('Either businessName or businessId is required to create a lead');
    }

    const totalCount = await this.leadRepository.count();
    let seq = totalCount + 1;
    let leadNumber = `LD-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`;
    while (await this.leadRepository.findOne({ where: { lead_number: leadNumber } })) {
      seq++;
      leadNumber = `LD-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`;
    }

    const lead = this.leadRepository.create({
      tenant_id: tenantId,
      lead_number: leadNumber,
      business_id: dto.businessId,
      status: dto.status || LeadStatus.NEW,
      score: dto.score || 0,
      priority: dto.priority || 'LOW',
      assigned_to: dto.assignedTo || null,
      source_search_id: dto.sourceSearchId || null,
      source: dto.source || LeadSource.MANUAL,
      created_by: userId,
    });

    const savedLead = await this.leadRepository.save(lead);

    const statusHistory = this.statusHistoryRepository.create({
      lead_id: savedLead.id,
      from_status: null,
      to_status: savedLead.status,
      remarks: 'Lead created in system',
      changed_by: userId,
    });
    await this.statusHistoryRepository.save(statusHistory);

    if (dto.leadNotes) {
      const note = this.noteRepository.create({
        lead_id: savedLead.id,
        note: dto.leadNotes,
        created_by: userId,
      });
      await this.noteRepository.save(note);
    }

    return this.findOne(tenantId, savedLead.id);
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateLeadDto,
    currentUser?: { id: string; roles?: string[]; permissions?: string[] },
  ): Promise<Lead> {
    const lead = await this.leadRepository.findOne({ where: { id, tenant_id: tenantId } });
    if (!lead) {
      throw new NotFoundException(`Lead with ID ${id} not found in this organization`);
    }

    if (dto.assignedTo !== undefined && dto.assignedTo !== lead.assigned_to) {
      if (currentUser) {
        return this.assignLead(tenantId, id, dto.assignedTo, currentUser);
      }
      lead.assigned_to = dto.assignedTo;
    }

    if (dto.status !== undefined && dto.status !== lead.status) {
      if (!lead.assigned_to) {
        throw new HttpException(
          {
            statusCode: HttpStatus.CONFLICT,
            code: 'LEAD_ASSIGNMENT_REQUIRED',
            error: 'Conflict',
            message: 'Lead must be assigned to a team member before updating status',
          },
          HttpStatus.CONFLICT,
        );
      }

      if (currentUser && lead.assigned_to !== currentUser.id) {
        throw new ForbiddenException({
          statusCode: HttpStatus.FORBIDDEN,
          code: 'LEAD_NOT_ASSIGNED_TO_USER',
          error: 'Forbidden',
          message: 'Only the assigned team member can update lead status',
        });
      }

      const previousStatus = lead.status;
      lead.status = dto.status;

      const statusHistory = this.statusHistoryRepository.create({
        lead_id: id,
        from_status: previousStatus,
        to_status: dto.status,
        remarks: 'Lead status updated directly',
        changed_by: currentUser?.id || lead.assigned_to,
      });
      await this.statusHistoryRepository.save(statusHistory);

      const activityHistory = this.activityHistoryRepository.create({
        tenant_id: tenantId,
        lead_id: id,
        activity_type: 'STATUS_UPDATE',
        actor_id: currentUser?.id || lead.assigned_to,
        previous_state: previousStatus,
        new_state: dto.status,
        remarks: 'Lead status updated directly',
      });
      await this.activityHistoryRepository.save(activityHistory);
    }

    if (dto.priority !== undefined) lead.priority = dto.priority;
    if (dto.score !== undefined) lead.score = dto.score;

    await this.leadRepository.save(lead);
    return this.findOne(tenantId, id, currentUser);
  }

  async assignToMe(
    tenantId: string,
    leadId: string,
    currentUser: { id: string; roles?: string[]; permissions?: string[] },
  ): Promise<Lead> {
    const lead = await this.leadRepository.findOne({
      where: { id: leadId, tenant_id: tenantId },
    });

    if (!lead) {
      throw new NotFoundException(`Lead with ID ${leadId} not found in this organization`);
    }

    if (lead.assigned_to) {
      throw new HttpException(
        {
          statusCode: HttpStatus.CONFLICT,
          code: 'LEAD_ALREADY_ASSIGNED',
          error: 'Conflict',
          message: 'Lead is already assigned to a team member',
        },
        HttpStatus.CONFLICT,
      );
    }

    return await this.dataSource.transaction(async (manager) => {
      // Concurrency-safe atomic update
      const updateResult = await manager
        .createQueryBuilder()
        .update(Lead)
        .set({
          assigned_to: currentUser.id,
          assigned_by: currentUser.id,
          assigned_at: new Date(),
          claimed_by: currentUser.id,
          originally_assigned_to: () => 'COALESCE(originally_assigned_to, :userId)',
        })
        .where('id = :leadId AND tenant_id = :tenantId AND assigned_to IS NULL', {
          leadId,
          tenantId,
          userId: currentUser.id,
        })
        .execute();

      if (updateResult.affected === 0) {
        throw new HttpException(
          {
            statusCode: HttpStatus.CONFLICT,
            code: 'LEAD_ALREADY_ASSIGNED',
            error: 'Conflict',
            message: 'Lead was claimed by another team member in a concurrent request',
          },
          HttpStatus.CONFLICT,
        );
      }

      // Record LeadAssignmentHistory
      const assignHistory = manager.create(LeadAssignmentHistory, {
        tenant_id: tenantId,
        lead_id: leadId,
        previous_assigned_to: null,
        new_assigned_to: currentUser.id,
        assigned_by: currentUser.id,
        assignment_type: 'SELF_CLAIM',
      });
      await manager.save(LeadAssignmentHistory, assignHistory);

      // Record LeadActivityHistory
      const activityHistory = manager.create(LeadActivityHistory, {
        tenant_id: tenantId,
        lead_id: leadId,
        activity_type: 'SELF_CLAIM',
        actor_id: currentUser.id,
        previous_state: 'UNASSIGNED',
        new_state: `ASSIGNED_TO_${currentUser.id}`,
        remarks: 'Lead claimed via Assign to Me',
      });
      await manager.save(LeadActivityHistory, activityHistory);

      return this.findOne(tenantId, leadId, currentUser, manager);
    });
  }

  async assignLead(
    tenantId: string,
    leadId: string,
    targetUserId: string,
    currentUser: { id: string; roles?: string[]; permissions?: string[] },
  ): Promise<Lead> {
    const isSuperAdmin = currentUser.roles?.includes(RoleCode.SUPER_ADMIN);
    const isTenantAdmin =
      currentUser.roles?.includes(RoleCode.ADMIN) ||
      currentUser.roles?.includes(RoleCode.TENANT_ADMIN);

    if (!isSuperAdmin && !isTenantAdmin) {
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        code: 'LEAD_ASSIGNMENT_FORBIDDEN',
        error: 'Forbidden',
        message: 'Only administrators can assign or reassign leads to other team members',
      });
    }

    const lead = await this.leadRepository.findOne({
      where: { id: leadId, tenant_id: tenantId },
    });

    if (!lead) {
      throw new NotFoundException(`Lead with ID ${leadId} not found in this organization`);
    }

    // Validate target assignee is active user in same tenant
    const userRepo = this.dataSource.getRepository(User);
    const targetUser = await userRepo.findOne({
      where: { id: targetUserId, is_active: true },
    });

    if (!targetUser || (!isSuperAdmin && targetUser.tenant_id !== tenantId)) {
      throw new BadRequestException('Target assignee must be an active user in your organization');
    }

    return await this.dataSource.transaction(async (manager) => {
      const previousAssignedTo = lead.assigned_to;
      const now = new Date();

      lead.assigned_to = targetUser.id;
      lead.assigned_by = currentUser.id;
      lead.assigned_at = now;
      if (!lead.originally_assigned_to) {
        lead.originally_assigned_to = targetUser.id;
      }
      await manager.save(Lead, lead);

      // Record LeadAssignmentHistory
      const assignHistory = manager.create(LeadAssignmentHistory, {
        tenant_id: tenantId,
        lead_id: leadId,
        previous_assigned_to: previousAssignedTo,
        new_assigned_to: targetUser.id,
        assigned_by: currentUser.id,
        assignment_type: 'ADMIN_ASSIGN',
      });
      await manager.save(LeadAssignmentHistory, assignHistory);

      // Record LeadActivityHistory
      const activityHistory = manager.create(LeadActivityHistory, {
        tenant_id: tenantId,
        lead_id: leadId,
        activity_type: previousAssignedTo ? 'REASSIGNMENT' : 'ASSIGNMENT',
        actor_id: currentUser.id,
        previous_state: previousAssignedTo ? `ASSIGNED_TO_${previousAssignedTo}` : 'UNASSIGNED',
        new_state: `ASSIGNED_TO_${targetUser.id}`,
        remarks: previousAssignedTo
          ? `Lead reassigned by administrator to ${targetUser.first_name} ${targetUser.last_name || ''}`.trim()
          : `Lead assigned by administrator to ${targetUser.first_name} ${targetUser.last_name || ''}`.trim(),
      });
      await manager.save(LeadActivityHistory, activityHistory);

      return this.findOne(tenantId, leadId, currentUser, manager);
    });
  }

  async getAssignmentHistory(tenantId: string, leadId: string): Promise<LeadAssignmentHistory[]> {
    await this.findOne(tenantId, leadId);
    return this.assignmentHistoryRepository.find({
      where: { lead_id: leadId, tenant_id: tenantId },
      relations: ['previous_assignee', 'new_assignee', 'assigner'],
      order: { created_at: 'DESC' },
    });
  }

  async getActivityHistory(tenantId: string, leadId: string): Promise<LeadActivityHistory[]> {
    await this.findOne(tenantId, leadId);
    return this.activityHistoryRepository.find({
      where: { lead_id: leadId, tenant_id: tenantId },
      relations: ['actor'],
      order: { created_at: 'DESC' },
    });
  }

  async addNote(
    tenantId: string,
    leadId: string,
    userId: string,
    dto: AddLeadNoteDto,
  ): Promise<LeadNote> {
    await this.findOne(tenantId, leadId); // verifies existence in tenant

    const note = this.noteRepository.create({
      lead_id: leadId,
      note: dto.note,
      created_by: userId,
    });

    return this.noteRepository.save(note);
  }

  async ingestLead(
    tenantId: string,
    userId: string,
    dto: IngestLeadDto,
  ): Promise<{ lead: Lead; isDuplicate: boolean; message: string }> {
    const command = LeadFinderAdapter.toCommand(dto);
    return this.leadCreationService.createLead(tenantId, userId, command);
  }
}
