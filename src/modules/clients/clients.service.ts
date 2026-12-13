import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  HttpStatus,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Client } from './entities/client.entity';
import { ClientStatusHistory } from './entities/client-status-history.entity';
import { ClientAssignmentHistory } from './entities/client-assignment-history.entity';
import { ClientLifecycleHistory } from './entities/client-lifecycle-history.entity';
import { User } from '../users/entities/user.entity';
import { AccountManager } from '../account-managers/entities/account-manager.entity';
import { Lead } from '../leads/entities/lead.entity';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { QueryClientDto } from './dto/query-client.dto';
import { ClientStatus, AccountManagerStatus, RoleCode } from '../../common/enums';

@Injectable()
export class ClientsService {
  constructor(
    @InjectRepository(Client)
    private clientRepository: Repository<Client>,
    @InjectRepository(ClientStatusHistory)
    private statusHistoryRepository: Repository<ClientStatusHistory>,
    @InjectRepository(ClientAssignmentHistory)
    private assignmentHistoryRepository: Repository<ClientAssignmentHistory>,
    @InjectRepository(ClientLifecycleHistory)
    private lifecycleHistoryRepository: Repository<ClientLifecycleHistory>,
    private dataSource: DataSource,
  ) {}

  async findAll(
    tenantId: string,
    query: QueryClientDto,
    currentUser?: { id: string; roles?: string[]; permissions?: string[] },
  ): Promise<{ items: Client[]; total: number; page: number; limit: number }> {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const qb = this.clientRepository
      .createQueryBuilder('client')
      .leftJoinAndSelect('client.business', 'business')
      .leftJoinAndSelect('business.category', 'category')
      .leftJoinAndSelect('client.commercial_category', 'commercial_category')
      .leftJoinAndSelect('client.commercial_niche', 'commercial_niche')
      .leftJoinAndSelect('client.source_lead', 'source_lead')
      .leftJoinAndSelect('source_lead.commercial_category', 'source_lead_comm_cat')
      .leftJoinAndSelect('source_lead.commercial_niche', 'source_lead_comm_niche')
      .leftJoinAndSelect('client.assignee', 'assignee')
      .leftJoinAndSelect('client.account_manager', 'account_manager')
      .leftJoinAndSelect('client.status_history', 'status_history')
      .leftJoinAndSelect('status_history.changer', 'changer')
      .where('client.tenant_id = :tenantId', { tenantId })
      .orderBy('client.created_at', 'DESC')
      .addOrderBy('status_history.created_at', 'DESC')
      .skip(skip)
      .take(limit);

    if (query.status) {
      const statusList = query.status
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .map((s) => {
          if (s === 'CANCELLED_CLIENT') return ClientStatus.CANCELLED_BY_CLIENT;
          if (s === 'CANCELLED_BTS') return ClientStatus.CANCELLED_BY_BTS;
          return s;
        })
        .filter(Boolean);

      if (statusList.length === 1) {
        qb.andWhere('UPPER(client.status) = :status', { status: statusList[0] });
      } else if (statusList.length > 1) {
        qb.andWhere('UPPER(client.status) IN (:...statuses)', { statuses: statusList });
      }
    }

    if (query.assignedTo) {
      qb.andWhere('client.assigned_to = :assignedTo', { assignedTo: query.assignedTo });
    }

    if (query.commercialCategoryId) {
      qb.andWhere(
        '(client.commercial_category_id = :commCatId OR source_lead.commercial_category_id = :commCatId)',
        { commCatId: query.commercialCategoryId },
      );
    }

    if (query.commercialNicheId) {
      qb.andWhere(
        '(client.commercial_niche_id = :commNicheId OR source_lead.commercial_niche_id = :commNicheId)',
        { commNicheId: query.commercialNicheId },
      );
    }

    if (query.search) {
      qb.andWhere(
        '(client.client_number ILIKE :search OR client.contact_person ILIKE :search OR business.name ILIKE :search OR client.phone ILIKE :search OR client.email ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    if (currentUser) {
      const isSuperAdmin = currentUser.roles?.includes(RoleCode.SUPER_ADMIN);
      const isTenantAdmin =
        currentUser.roles?.includes(RoleCode.ADMIN) ||
        currentUser.roles?.includes(RoleCode.TENANT_ADMIN);
      if (!isSuperAdmin && !isTenantAdmin) {
        qb.andWhere('client.assigned_to = :currentUserId', { currentUserId: currentUser.id });
      }
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }

  async findOne(
    tenantId: string,
    id: string,
    currentUser?: { id: string; roles?: string[]; permissions?: string[] },
  ): Promise<Client> {
    const client = await this.clientRepository.findOne({
      where: { id, tenant_id: tenantId },
      relations: [
        'business',
        'business.category',
        'commercial_category',
        'commercial_niche',
        'source_lead',
        'source_lead.commercial_category',
        'source_lead.commercial_niche',
        'assignee',
        'account_manager',
        'status_history',
        'status_history.changer',
      ],
      order: {
        status_history: { created_at: 'DESC' },
      },
    });

    if (!client) {
      throw new NotFoundException(`Client with ID ${id} not found in this organization`);
    }

    if (currentUser) {
      const isSuperAdmin = currentUser.roles?.includes(RoleCode.SUPER_ADMIN);
      const isTenantAdmin =
        currentUser.roles?.includes(RoleCode.ADMIN) ||
        currentUser.roles?.includes(RoleCode.TENANT_ADMIN);
      if (!isSuperAdmin && !isTenantAdmin && client.assigned_to !== currentUser.id) {
        throw new ForbiddenException('You do not have permission to view this client');
      }
    }

    return client;
  }

  async create(tenantId: string, userId: string, dto: CreateClientDto): Promise<Client> {
    const existing = await this.clientRepository.findOne({
      where: { source_lead_id: dto.sourceLeadId, tenant_id: tenantId },
    });
    if (existing) {
      throw new ConflictException(`Client already exists for source lead ID ${dto.sourceLeadId}`);
    }

    const totalCount = await this.clientRepository.count();
    let seq = totalCount + 1;
    let clientNumber = `CL-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`;
    while (await this.clientRepository.findOne({ where: { client_number: clientNumber } })) {
      seq++;
      clientNumber = `CL-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`;
    }

    let savedClientId: string;

    await this.dataSource.transaction(async (manager) => {
      // Validate source lead belongs to same tenant
      const sourceLead = await manager.findOne(Lead, {
        where: { id: dto.sourceLeadId, tenant_id: tenantId },
      });
      if (!sourceLead) {
        throw new BadRequestException('Source lead does not belong to your organization');
      }

      let accountManagerId: string | null = null;
      if (dto.accountManagerId) {
        // Enforce account manager belongs to same tenant
        const am = await manager.findOne(AccountManager, {
          where: { id: dto.accountManagerId, tenant_id: tenantId },
        });
        if (!am) {
          throw new BadRequestException('Selected account manager does not belong to your organization');
        }
        if (am.status !== AccountManagerStatus.ACTIVE) {
          throw new BadRequestException(
            'Selected account manager is inactive. Please select an active account manager.',
          );
        }
        accountManagerId = am.id;
      }

      const client = manager.create(Client, {
        tenant_id: tenantId,
        client_number: clientNumber,
        source_lead_id: dto.sourceLeadId,
        business_id: dto.businessId,
        contact_person: dto.contactPerson || null,
        email: dto.email || null,
        phone: dto.phone || null,
        interested_service: dto.interestedService || null,
        requirement: dto.requirement || null,
        quoted_amount: dto.quotedAmount || null,
        final_amount: dto.finalAmount || null,
        assigned_to: dto.assignedTo || null,
        account_manager_id: accountManagerId,
        status: dto.status ? (dto.status.toUpperCase() as ClientStatus) : ClientStatus.OPEN,
        start_date: dto.startDate || new Date().toISOString().split('T')[0],
        expected_completion_date: dto.expectedCompletionDate || null,
      });

      const savedClient = await manager.save(Client, client);
      savedClientId = savedClient.id;

      const statusHistory = manager.create(ClientStatusHistory, {
        client_id: savedClient.id,
        from_status: null,
        to_status: savedClient.status,
        reason: 'INITIAL_CREATION',
        remarks: 'Client account created',
        changed_by: userId,
      });
      await manager.save(ClientStatusHistory, statusHistory);
    });

    return this.findOne(tenantId, savedClientId!);
  }

  async update(
    tenantId: string,
    id: string,
    userId: string,
    dto: UpdateClientDto,
    currentUser?: { id: string; roles?: string[]; permissions?: string[] },
  ): Promise<Client> {
    const client = await this.clientRepository.findOne({
      where: { id, tenant_id: tenantId },
    });
    if (!client) {
      throw new NotFoundException(`Client with ID ${id} not found in this organization`);
    }

    const isSuperAdmin = currentUser?.roles?.includes(RoleCode.SUPER_ADMIN);
    const isTenantAdmin =
      currentUser?.roles?.includes(RoleCode.ADMIN) ||
      currentUser?.roles?.includes(RoleCode.TENANT_ADMIN);

    // Only authorized current client owner or administrator may perform operational updates
    if (!isSuperAdmin && !isTenantAdmin && client.assigned_to !== userId) {
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        code: 'CLIENT_NOT_ASSIGNED_TO_USER',
        error: 'Forbidden',
        message: 'Only the assigned team member or administrator can update this client',
      });
    }

    const previousStatus = client.status;
    const normalizedStatus = dto.status
      ? (dto.status.toUpperCase() as ClientStatus)
      : undefined;
    const statusChanged = normalizedStatus !== undefined && normalizedStatus !== previousStatus;

    await this.dataSource.transaction(async (manager) => {
      const clientInTx = await manager.findOne(Client, {
        where: { id, tenant_id: tenantId },
      });
      if (!clientInTx) {
        throw new NotFoundException(`Client with ID ${id} not found in this organization`);
      }

      if (dto.contactPerson !== undefined) clientInTx.contact_person = dto.contactPerson;
      if (dto.email !== undefined) clientInTx.email = dto.email;
      if (dto.phone !== undefined) clientInTx.phone = dto.phone;
      if (dto.interestedService !== undefined) clientInTx.interested_service = dto.interestedService;
      if (dto.requirement !== undefined) clientInTx.requirement = dto.requirement;
      if (dto.quotedAmount !== undefined) clientInTx.quoted_amount = dto.quotedAmount;
      if (dto.finalAmount !== undefined) clientInTx.final_amount = dto.finalAmount;

      // Client Reassignment: Only Vendor Admin or Super Admin can reassign
      if (dto.assignedTo !== undefined && dto.assignedTo !== clientInTx.assigned_to) {
        if (!isSuperAdmin && !isTenantAdmin) {
          throw new ForbiddenException({
            statusCode: HttpStatus.FORBIDDEN,
            code: 'CLIENT_REASSIGNMENT_FORBIDDEN',
            error: 'Forbidden',
            message: 'Only administrators can reassign client ownership',
          });
        }

        const targetUser = await manager.findOne(User, {
          where: { id: dto.assignedTo, is_active: true },
        });
        if (!targetUser || (!isSuperAdmin && targetUser.tenant_id !== tenantId)) {
          throw new BadRequestException('Target assignee must be an active user in your organization');
        }

        const previousAssignedTo = clientInTx.assigned_to;
        clientInTx.assigned_to = targetUser.id;

        const assignHistory = manager.create(ClientAssignmentHistory, {
          tenant_id: tenantId,
          client_id: id,
          previous_assigned_to: previousAssignedTo,
          new_assigned_to: targetUser.id,
          assigned_by: userId,
        });
        await manager.save(ClientAssignmentHistory, assignHistory);
      }

      if (dto.startDate !== undefined) clientInTx.start_date = dto.startDate;
      if (dto.expectedCompletionDate !== undefined) clientInTx.expected_completion_date = dto.expectedCompletionDate;
      if (dto.completedDate !== undefined) clientInTx.completed_date = dto.completedDate;

      if (dto.accountManagerId !== undefined) {
        if (dto.accountManagerId) {
          const am = await manager.findOne(AccountManager, {
            where: { id: dto.accountManagerId, tenant_id: tenantId },
          });
          if (!am) {
            throw new BadRequestException('Selected account manager does not belong to your organization');
          }
          if (am.status !== AccountManagerStatus.ACTIVE) {
            throw new BadRequestException(
              'Selected account manager is inactive. Please select an active account manager.',
            );
          }
          clientInTx.account_manager_id = am.id;
        } else {
          clientInTx.account_manager_id = null;
        }
      }

      if (statusChanged && normalizedStatus) {
        clientInTx.status = normalizedStatus;
        if (normalizedStatus === ClientStatus.COMPLETED) {
          clientInTx.completed_by = userId;
          if (!clientInTx.completed_date) {
            clientInTx.completed_date = new Date().toISOString().split('T')[0];
          }
        } else if (
          normalizedStatus === ClientStatus.CANCELLED_BY_CLIENT ||
          normalizedStatus === ClientStatus.CANCELLED_BY_BTS
        ) {
          clientInTx.cancelled_by = userId;
          clientInTx.cancellation_reason = dto.statusReason || null;
        }

        const history = manager.create(ClientStatusHistory, {
          client_id: id,
          from_status: previousStatus,
          to_status: normalizedStatus,
          reason: dto.statusReason || null,
          remarks: dto.statusReason
            ? `Status updated from ${previousStatus} to ${normalizedStatus}: ${dto.statusReason}`
            : `Status updated from ${previousStatus} to ${normalizedStatus}`,
          changed_by: userId,
        });
        await manager.save(ClientStatusHistory, history);

        const lifecycle = manager.create(ClientLifecycleHistory, {
          tenant_id: tenantId,
          client_id: id,
          from_status: previousStatus,
          to_status: normalizedStatus,
          actor_id: userId,
          remarks: dto.statusReason || `Client transitioned to ${normalizedStatus}`,
        });
        await manager.save(ClientLifecycleHistory, lifecycle);
      }

      await manager.save(Client, clientInTx);
    });

    return this.findOne(tenantId, id, currentUser);
  }

  async getAssignmentHistory(tenantId: string, clientId: string): Promise<ClientAssignmentHistory[]> {
    await this.findOne(tenantId, clientId);
    return this.assignmentHistoryRepository.find({
      where: { client_id: clientId, tenant_id: tenantId },
      relations: ['previous_assignee', 'new_assignee', 'assigner'],
      order: { created_at: 'DESC' },
    });
  }

  async getLifecycleHistory(tenantId: string, clientId: string): Promise<ClientLifecycleHistory[]> {
    await this.findOne(tenantId, clientId);
    return this.lifecycleHistoryRepository.find({
      where: { client_id: clientId, tenant_id: tenantId },
      relations: ['actor'],
      order: { created_at: 'DESC' },
    });
  }
}
