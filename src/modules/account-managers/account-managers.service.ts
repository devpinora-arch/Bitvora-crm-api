import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { AccountManager } from './entities/account-manager.entity';
import { AccountManagerStatusHistory } from './entities/account-manager-status-history.entity';
import { CreateAccountManagerDto } from './dto/create-account-manager.dto';
import { UpdateAccountManagerDto } from './dto/update-account-manager.dto';
import { UpdateAccountManagerStatusDto } from './dto/update-account-manager-status.dto';
import { QueryAccountManagerDto } from './dto/query-account-manager.dto';
import { AccountManagerStatus, RoleCode } from '../../common/enums';
import { User } from '../users/entities/user.entity';
import { Role } from '../roles/entities/role.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { Permission } from '../permissions/entities/permission.entity';
import { UserPermission } from '../permissions/entities/user-permission.entity';
import { AuthSession } from '../auth/entities/auth-session.entity';
import { UserStatusHistory } from '../users/entities/user-status-history.entity';

@Injectable()
export class AccountManagersService {
  constructor(
    @InjectRepository(AccountManager)
    private readonly accountManagerRepository: Repository<AccountManager>,
    @InjectRepository(AccountManagerStatusHistory)
    private readonly statusHistoryRepository: Repository<AccountManagerStatusHistory>,
    @Optional()
    @InjectRepository(User)
    private readonly userRepository?: Repository<User>,
    @Optional()
    @InjectRepository(Role)
    private readonly roleRepository?: Repository<Role>,
    @Optional()
    @InjectRepository(UserRole)
    private readonly userRoleRepository?: Repository<UserRole>,
    @Optional()
    @InjectRepository(Permission)
    private readonly permissionRepository?: Repository<Permission>,
    @Optional()
    @InjectRepository(UserPermission)
    private readonly userPermissionRepository?: Repository<UserPermission>,
    @Optional()
    @InjectRepository(AuthSession)
    private readonly sessionRepository?: Repository<AuthSession>,
    @Optional()
    @InjectRepository(UserStatusHistory)
    private readonly userStatusHistoryRepository?: Repository<UserStatusHistory>,
    private readonly dataSource?: DataSource,
  ) {}

  async findAll(
    tenantId: string,
    query: QueryAccountManagerDto,
  ): Promise<{
    items: AccountManager[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = Math.max(1, query.page || 1);
    const limit = Math.max(1, query.limit || 20);
    const skip = (page - 1) * limit;

    const qb = this.accountManagerRepository
      .createQueryBuilder('account_manager')
      .loadRelationCountAndMap(
        'account_manager.assigned_clients_count',
        'account_manager.clients',
      )
      .where('account_manager.tenant_id = :tenantId', { tenantId })
      .orderBy('account_manager.created_at', 'DESC')
      .skip(skip)
      .take(limit);

    if (query.status && query.status.toUpperCase() !== 'ALL') {
      const statusUpper = query.status.trim().toUpperCase();
      qb.andWhere('UPPER(account_manager.status) = :status', {
        status: statusUpper,
      });
    }

    if (query.search && query.search.trim()) {
      const search = `%${query.search.trim()}%`;
      qb.andWhere(
        '(account_manager.name ILIKE :search OR account_manager.email ILIKE :search OR account_manager.mobile_number ILIKE :search)',
        { search },
      );
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }

  async getActiveManagers(tenantId: string): Promise<AccountManager[]> {
    return this.accountManagerRepository.find({
      where: { tenant_id: tenantId, status: AccountManagerStatus.ACTIVE },
      order: { name: 'ASC' },
      select: [
        'id',
        'name',
        'email',
        'mobile_number',
        'joining_date',
        'status',
        'created_at',
      ],
    });
  }

  async findOne(tenantId: string, id: string): Promise<AccountManager> {
    const qb = this.accountManagerRepository
      .createQueryBuilder('account_manager')
      .leftJoinAndSelect('account_manager.creator', 'creator')
      .leftJoinAndSelect('account_manager.updater', 'updater')
      .leftJoinAndSelect('account_manager.status_history', 'status_history')
      .leftJoinAndSelect('status_history.changer', 'changer')
      .loadRelationCountAndMap(
        'account_manager.assigned_clients_count',
        'account_manager.clients',
      )
      .where('account_manager.id = :id AND account_manager.tenant_id = :tenantId', {
        id,
        tenantId,
      })
      .orderBy('status_history.changed_at', 'DESC');

    const accountManager = await qb.getOne();

    if (!accountManager) {
      throw new NotFoundException(`Account Manager with ID ${id} not found in this organization`);
    }

    if (this.userRepository) {
      const linkedUser = await this.userRepository.findOne({
        where: { email: accountManager.email.toLowerCase().trim(), tenant_id: tenantId },
      });
      (accountManager as any).isPasswordConfigured = Boolean(linkedUser?.password_hash);
      (accountManager as any).passwordStatus = linkedUser?.password_hash ? 'Configured' : 'Setup Pending';
      (accountManager as any).lastPasswordUpdated = linkedUser?.updated_at || null;
      (accountManager as any).userEmail = linkedUser?.email || accountManager.email;
    }

    return accountManager;
  }

  async create(
    tenantId: string,
    userId: string,
    dto: CreateAccountManagerDto,
  ): Promise<AccountManager> {
    // 1. Validate Joining Date: future dates are not permitted
    const todayStr = new Date().toISOString().split('T')[0];
    if (dto.joiningDate > todayStr) {
      throw new BadRequestException('Future joining dates are not permitted');
    }

    // 2. Validate email uniqueness within this tenant
    const normalizedEmail = dto.email.trim().toLowerCase();
    const existing = await this.accountManagerRepository
      .createQueryBuilder('am')
      .where('am.tenant_id = :tenantId AND LOWER(am.email) = LOWER(:email)', {
        tenantId,
        email: normalizedEmail,
      })
      .getOne();

    if (existing) {
      throw new ConflictException({
        statusCode: 409,
        message: `An account manager with email ${normalizedEmail} already exists in this organization`,
        error: 'Conflict',
        code: 'ACCOUNT_MANAGER_EMAIL_EXISTS',
      });
    }

    // 3. Verify user does not belong to another tenant
    if (this.userRepository) {
      const otherTenantUser = await this.userRepository.findOne({
        where: { email: normalizedEmail },
      });
      if (otherTenantUser && otherTenantUser.tenant_id && otherTenantUser.tenant_id !== tenantId) {
        throw new ConflictException({
          statusCode: 409,
          message: `A user with email ${normalizedEmail} belongs to another organization`,
          error: 'Conflict',
          code: 'ACCOUNT_MANAGER_EMAIL_EXISTS',
        });
      }
    }

    // 4. Validate inactive reason if status is INACTIVE
    const status = dto.status || AccountManagerStatus.ACTIVE;
    if (
      status === AccountManagerStatus.INACTIVE &&
      (!dto.inactiveReason || dto.inactiveReason.trim().length < 5)
    ) {
      throw new BadRequestException(
        'Inactive reason is required when status is INACTIVE (minimum 5 characters)',
      );
    }

    // 5. Validate password strength if provided
    let passwordHash: string | null = null;
    if (dto.password && dto.password.trim()) {
      const pass = dto.password.trim();
      if (pass.length < 8) {
        throw new BadRequestException('Password must be at least 8 characters long');
      }
      const strongRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]).{8,}$/;
      if (!strongRegex.test(pass)) {
        throw new BadRequestException(
          'Password must contain at least 1 uppercase letter, 1 lowercase letter, 1 number, and 1 special character',
        );
      }
      const salt = await bcrypt.genSalt(10);
      passwordHash = await bcrypt.hash(pass, salt);
    }

    let savedId: string;

    try {
      await (this.dataSource || this.accountManagerRepository.manager).transaction(
        async (manager) => {
          const am = manager.create(AccountManager, {
            tenant_id: tenantId,
            name: dto.name.trim(),
            email: normalizedEmail,
            mobile_number: dto.mobileNumber.trim(),
            joining_date: dto.joiningDate,
            status: status,
            inactive_reason:
              status === AccountManagerStatus.INACTIVE
                ? dto.inactiveReason?.trim() || null
                : null,
            created_by: userId,
            updated_by: userId,
          });

          const savedAm = await manager.save(AccountManager, am);
          savedId = savedAm.id;

          // Append initial status history
          const history = manager.create(AccountManagerStatusHistory, {
            account_manager_id: savedAm.id,
            previous_status: null,
            new_status: status,
            reason:
              status === AccountManagerStatus.INACTIVE
                ? dto.inactiveReason?.trim() || 'Created as INACTIVE'
                : 'Initial creation',
            changed_by: userId,
          });
          await manager.save(AccountManagerStatusHistory, history);

          // Synchronize User identity in centralized auth system
          if (this.userRepository) {
            let user = await this.userRepository.findOne({
              where: { email: normalizedEmail },
            });

            if (!user) {
              const nameParts = dto.name.trim().split(/\s+/);
              const firstName = nameParts[0];
              const lastName = nameParts.slice(1).join(' ') || null;

              user = manager.create(User, {
                tenant_id: tenantId,
                email: normalizedEmail,
                first_name: firstName,
                last_name: lastName,
                phone: dto.mobileNumber.trim(),
                is_active: status === AccountManagerStatus.ACTIVE,
                password_hash: passwordHash,
                activated_at: passwordHash ? new Date() : null,
              });
              const savedUser = await manager.save(User, user);

              if (this.roleRepository && this.userRoleRepository) {
                let tenantMemberRole = await this.roleRepository.findOne({
                  where: { code: RoleCode.TENANT_MEMBER },
                });
                if (!tenantMemberRole) {
                  tenantMemberRole = await this.roleRepository.findOne({
                    where: { code: RoleCode.USER },
                  });
                }
                if (tenantMemberRole) {
                  const ur = manager.create(UserRole, {
                    user_id: savedUser.id,
                    role_id: tenantMemberRole.id,
                  });
                  await manager.save(UserRole, ur);
                }
              }

              if (this.permissionRepository && this.userPermissionRepository) {
                const amPerms = [
                  'dashboard.view',
                  'account_managers.view',
                  'clients.view',
                  'clients.edit',
                  'followups.view',
                  'followups.create',
                  'followups.edit',
                ];
                for (const code of amPerms) {
                  const perm = await this.permissionRepository.findOne({ where: { code } });
                  if (perm) {
                    const up = manager.create(UserPermission, {
                      user_id: savedUser.id,
                      permission_id: perm.id,
                    });
                    await manager.save(UserPermission, up);
                  }
                }
              }
            } else if (passwordHash && !user.password_hash) {
              user.password_hash = passwordHash;
              user.activated_at = new Date();
              await manager.save(User, user);
            }
          }
        },
      );
    } catch (error: any) {
      if (
        error?.code === '23505' ||
        error?.message?.toLowerCase().includes('unique') ||
        error?.detail?.toLowerCase().includes('email')
      ) {
        throw new ConflictException({
          statusCode: 409,
          message: `An account manager with email ${normalizedEmail} already exists in this organization`,
          error: 'Conflict',
          code: 'ACCOUNT_MANAGER_EMAIL_EXISTS',
        });
      }
      throw error;
    }

    return this.findOne(tenantId, savedId!);
  }

  async resetPassword(
    tenantId: string,
    managerId: string,
    actorId: string,
    newPassword: string,
  ): Promise<{ success: boolean; message: string }> {
    if (!newPassword || newPassword.trim().length < 8) {
      throw new BadRequestException('Password must be at least 8 characters long');
    }
    const strongRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]).{8,}$/;
    if (!strongRegex.test(newPassword.trim())) {
      throw new BadRequestException(
        'Password must contain at least 1 uppercase letter, 1 lowercase letter, 1 number, and 1 special character',
      );
    }

    const am = await this.accountManagerRepository.findOne({
      where: { id: managerId, tenant_id: tenantId },
    });
    if (!am) {
      throw new NotFoundException(`Account Manager not found in this organization`);
    }

    if (!this.userRepository) {
      throw new BadRequestException('User repository is not available');
    }

    let user = await this.userRepository.findOne({
      where: { email: am.email.toLowerCase().trim(), tenant_id: tenantId },
    });

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(newPassword.trim(), salt);

    if (!user) {
      const nameParts = am.name.trim().split(/\s+/);
      user = this.userRepository.create({
        tenant_id: tenantId,
        email: am.email.toLowerCase().trim(),
        first_name: nameParts[0],
        last_name: nameParts.slice(1).join(' ') || null,
        phone: am.mobile_number,
        is_active: am.status === AccountManagerStatus.ACTIVE,
        password_hash: passwordHash,
        activated_at: new Date(),
      });
      await this.userRepository.save(user);

      if (this.roleRepository && this.userRoleRepository) {
        let r = await this.roleRepository.findOne({ where: { code: RoleCode.TENANT_MEMBER } });
        if (!r) r = await this.roleRepository.findOne({ where: { code: RoleCode.USER } });
        if (r) {
          const ur = this.userRoleRepository.create({ user_id: user.id, role_id: r.id });
          await this.userRoleRepository.save(ur);
        }
      }
    } else {
      user.password_hash = passwordHash;
      user.activated_at = new Date();
      await this.userRepository.save(user);
    }

    if (this.sessionRepository) {
      await this.sessionRepository.delete({ user_id: user.id });
    }

    if (this.userStatusHistoryRepository) {
      const hist = this.userStatusHistoryRepository.create({
        user_id: user.id,
        tenant_id: tenantId,
        previous_status: user.is_active ? 'ACTIVE' : 'INACTIVE',
        new_status: user.is_active ? 'ACTIVE' : 'INACTIVE',
        reason: 'Password reset for Account Manager',
        changed_by: actorId || null,
      });
      await this.userStatusHistoryRepository.save(hist);
    }

    return {
      success: true,
      message: 'Account manager password reset successfully. All active sessions invalidated.',
    };
  }

  async update(
    tenantId: string,
    id: string,
    userId: string,
    dto: UpdateAccountManagerDto,
    rawBody?: any,
  ): Promise<AccountManager> {
    // Reject direct attempts to update immutable fields (name, joiningDate) or status
    if (rawBody) {
      if (rawBody.name !== undefined) {
        throw new BadRequestException(
          'Account Manager Name is immutable and cannot be updated',
        );
      }
      if (rawBody.joiningDate !== undefined || rawBody.joining_date !== undefined) {
        throw new BadRequestException(
          'Joining Date is immutable and cannot be updated',
        );
      }
      if (rawBody.status !== undefined) {
        throw new BadRequestException(
          'Status cannot be changed via the edit endpoint; use dedicated status activation/deactivation actions',
        );
      }
    }

    const accountManager = await this.accountManagerRepository.findOne({
      where: { id, tenant_id: tenantId },
    });
    if (!accountManager) {
      throw new NotFoundException(`Account Manager with ID ${id} not found in this organization`);
    }

    // Email update & uniqueness validation
    if (dto.email !== undefined) {
      const normalizedEmail = dto.email.trim().toLowerCase();
      const existing = await this.accountManagerRepository
        .createQueryBuilder('am')
        .where(
          'am.tenant_id = :tenantId AND LOWER(am.email) = LOWER(:email) AND am.id != :id',
          {
            tenantId,
            email: normalizedEmail,
            id,
          },
        )
        .getOne();

      if (existing) {
        throw new ConflictException({
          statusCode: 409,
          message: `An account manager with email ${normalizedEmail} already exists in this organization`,
          error: 'Conflict',
          code: 'ACCOUNT_MANAGER_EMAIL_EXISTS',
        });
      }
      accountManager.email = normalizedEmail;
    }

    // Mobile number update
    if (dto.mobileNumber !== undefined) {
      accountManager.mobile_number = dto.mobileNumber.trim();
    }

    accountManager.updated_by = userId;
    try {
      await this.accountManagerRepository.save(accountManager);
    } catch (error: any) {
      if (
        error?.code === '23505' ||
        error?.message?.toLowerCase().includes('unique') ||
        error?.detail?.toLowerCase().includes('email')
      ) {
        throw new ConflictException({
          statusCode: 409,
          message: `An account manager with email ${dto.email?.trim().toLowerCase()} already exists in this organization`,
          error: 'Conflict',
          code: 'ACCOUNT_MANAGER_EMAIL_EXISTS',
        });
      }
      throw error;
    }

    return this.findOne(tenantId, id);
  }

  async updateStatus(
    tenantId: string,
    id: string,
    userId: string,
    dto: UpdateAccountManagerStatusDto,
  ): Promise<AccountManager> {
    const accountManager = await this.accountManagerRepository.findOne({
      where: { id, tenant_id: tenantId },
    });
    if (!accountManager) {
      throw new NotFoundException(`Account Manager with ID ${id} not found in this organization`);
    }

    // Prevent duplicate activation/deactivation actions from producing duplicate audit events
    if (accountManager.status === dto.status) {
      throw new BadRequestException(
        `Account manager is already in ${dto.status} status`,
      );
    }

    // Validate reason for deactivation
    if (dto.status === AccountManagerStatus.INACTIVE) {
      if (!dto.reason || dto.reason.trim().length < 5) {
        throw new BadRequestException(
          'A mandatory reason with at least 5 characters is required for deactivation',
        );
      }

      // CRITICAL RULE: Prevent deactivating the last active Account Manager
      const activeCount = await this.accountManagerRepository.count({
        where: { tenant_id: tenantId, status: AccountManagerStatus.ACTIVE },
      });

      if (activeCount <= 1) {
        throw new BadRequestException(
          'Cannot deactivate the last active Account Manager. Each organization must maintain at least one active Account Manager.',
        );
      }
    }

    const previousStatus = accountManager.status;

    await this.dataSource.transaction(async (manager) => {
      const amInTx = await manager.findOne(AccountManager, {
        where: { id, tenant_id: tenantId },
      });
      if (!amInTx) {
        throw new NotFoundException(`Account Manager with ID ${id} not found in this organization`);
      }

      amInTx.status = dto.status;
      if (dto.status === AccountManagerStatus.INACTIVE) {
        amInTx.inactive_reason = dto.reason!.trim();
      } else {
        // Clearing current inactive reason on reactivation
        amInTx.inactive_reason = null;
      }
      amInTx.updated_by = userId;

      await manager.save(AccountManager, amInTx);

      // Save audit record
      const history = manager.create(AccountManagerStatusHistory, {
        account_manager_id: id,
        previous_status: previousStatus,
        new_status: dto.status,
        reason: dto.reason ? dto.reason.trim() : 'Account reactivated',
        changed_by: userId,
      });
      await manager.save(AccountManagerStatusHistory, history);
    });

    return this.findOne(tenantId, id);
  }

  async getStatusHistory(
    tenantId: string,
    id: string,
  ): Promise<AccountManagerStatusHistory[]> {
    const exists = await this.accountManagerRepository.count({
      where: { id, tenant_id: tenantId },
    });
    if (!exists) {
      throw new NotFoundException(`Account Manager with ID ${id} not found in this organization`);
    }

    return this.statusHistoryRepository.find({
      where: { account_manager_id: id },
      relations: ['changer'],
      order: { changed_at: 'DESC' },
    });
  }
}
