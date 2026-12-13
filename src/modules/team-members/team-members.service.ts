import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, IsNull, In } from 'typeorm';
import * as crypto from 'crypto';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { Role } from '../roles/entities/role.entity';
import { Permission } from '../permissions/entities/permission.entity';
import { UserPermission } from '../permissions/entities/user-permission.entity';
import { UserStatusHistory } from '../users/entities/user-status-history.entity';
import { AuthSession } from '../auth/entities/auth-session.entity';
import {
  CreateTeamMemberDto,
  TeamMemberRole,
  TeamMemberStatus,
} from './dto/create-team-member.dto';
import { UpdateTeamMemberDto } from './dto/update-team-member.dto';
import { UpdateTeamMemberStatusDto } from './dto/update-team-member-status.dto';
import { QueryTeamMemberDto } from './dto/query-team-member.dto';
import { RoleCode } from '../../common/enums';
import * as bcrypt from 'bcrypt';
import { isIndianMobile, cleanIndianMobile } from '../../common/utils/indian-mobile-validator';
import { isValidEmail, normalizeEmail } from '../../common/utils/email-validator';

@Injectable()
export class TeamMembersService {
  private readonly logger = new Logger(TeamMembersService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
    @InjectRepository(UserPermission)
    private readonly userPermissionRepository: Repository<UserPermission>,
    @InjectRepository(UserStatusHistory)
    private readonly statusHistoryRepository: Repository<UserStatusHistory>,
    @InjectRepository(AuthSession)
    private readonly sessionRepository: Repository<AuthSession>,
    private readonly dataSource: DataSource,
  ) {}

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  async findAll(
    tenantId: string,
    query: QueryTeamMemberDto,
  ): Promise<{
    items: any[];
    total: number;
    activeCount: number;
    inactiveCount: number;
    page: number;
    limit: number;
  }> {
    const page = Math.max(1, query.page || 1);
    const limit = Math.max(1, query.limit || 20);
    const skip = (page - 1) * limit;

    // Real Neon summary counts for authenticated tenant
    const activeCount = await this.userRepository.count({
      where: { tenant_id: tenantId, is_active: true },
    });

    const inactiveCount = await this.userRepository.count({
      where: { tenant_id: tenantId, is_active: false },
    });

    const totalCount = activeCount + inactiveCount;

    const qb = this.userRepository
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.user_roles', 'user_role')
      .leftJoinAndSelect('user_role.role', 'role')
      .leftJoinAndSelect('user.permissions', 'permission')
      .leftJoinAndSelect('permission.permission', 'permDef')
      .where('user.tenant_id = :tenantId', { tenantId })
      .orderBy('user.created_at', 'DESC')
      .skip(skip)
      .take(limit);

    if (query.status && query.status.toUpperCase() !== 'ALL') {
      const isActive = query.status.toUpperCase() === 'ACTIVE';
      qb.andWhere('user.is_active = :isActive', { isActive });
    }

    if (query.search && query.search.trim()) {
      const search = `%${query.search.trim()}%`;
      qb.andWhere(
        '(user.first_name ILIKE :search OR user.last_name ILIKE :search OR user.email ILIKE :search OR user.phone ILIKE :search)',
        { search },
      );
    }

    const [users, total] = await qb.getManyAndCount();

    const items = users.map((u) => {
      const roleCodes = (u.user_roles || [])
        .map((ur) => ur.role?.code)
        .filter((code): code is string => Boolean(code));
      const primaryRole = roleCodes[0] || 'TENANT_MEMBER';
      const roles = roleCodes.length > 0 ? roleCodes : [primaryRole];
      const moduleAccess =
        u.permissions?.map((p) => p.permission?.code).filter((c): c is string => Boolean(c)) || [];
      return {
        id: u.id,
        name: `${u.first_name} ${u.last_name || ''}`.trim(),
        firstName: u.first_name,
        lastName: u.last_name,
        email: u.email,
        phone: u.phone,
        status: u.is_active ? 'ACTIVE' : 'INACTIVE',
        role: primaryRole,
        roles,
        moduleAccess,
        permissions: moduleAccess,
        isActivated: Boolean(u.password_hash || u.activated_at),
        passwordStatus: u.password_hash ? 'Configured' : 'Setup Pending',
        lastPasswordUpdated: u.updated_at,
        lastLoginAt: u.last_login_at,
        createdAt: u.created_at,
      };
    });

    return {
      items,
      total,
      activeCount,
      inactiveCount,
      page,
      limit,
    };
  }

  async findOne(tenantId: string, id: string): Promise<any> {
    const user = await this.userRepository.findOne({
      where: { id, tenant_id: tenantId },
      relations: [
        'user_roles',
        'user_roles.role',
        'permissions',
        'permissions.permission',
        'status_history',
        'status_history.actor',
      ],
    });

    if (!user) {
      throw new NotFoundException(`Team member not found or outside authorized organization`);
    }

    const roleCodes = (user.user_roles || [])
      .map((ur) => ur.role?.code)
      .filter((code): code is string => Boolean(code));
    const primaryRole = roleCodes[0] || 'TENANT_MEMBER';
    const roles = roleCodes.length > 0 ? roleCodes : [primaryRole];
    const moduleAccess =
      user.permissions?.map((p) => p.permission?.code).filter((c): c is string => Boolean(c)) || [];

    return {
      id: user.id,
      name: `${user.first_name} ${user.last_name || ''}`.trim(),
      firstName: user.first_name,
      lastName: user.last_name,
      email: user.email,
      phone: user.phone,
      status: user.is_active ? 'ACTIVE' : 'INACTIVE',
      role: primaryRole,
      roles,
      moduleAccess,
      permissions: moduleAccess,
      isActivated: Boolean(user.password_hash || user.activated_at),
      passwordStatus: user.password_hash ? 'Configured' : 'Setup Pending',
      lastPasswordUpdated: user.updated_at,
      lastLoginAt: user.last_login_at,
      createdAt: user.created_at,
      statusHistory: user.status_history || [],
    };
  }

  async create(
    tenantId: string,
    actorId: string,
    dto: CreateTeamMemberDto,
  ): Promise<{
    member: any;
    invitationToken: string;
    activationLink: string;
  }> {
    // 0. Validate Email and Phone
    if (!isValidEmail(dto.email)) {
      throw new BadRequestException('Email address must be a valid email address');
    }
    if (!isIndianMobile(dto.phone)) {
      throw new BadRequestException('Phone number must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9');
    }

    // 1. Check email uniqueness across all users
    const existing = await this.userRepository.findOne({
      where: { email: normalizeEmail(dto.email) },
    });
    if (existing) {
      throw new ConflictException(`A user with email ${dto.email} already exists`);
    }

    // 2. Validate role
    if (
      dto.role !== TeamMemberRole.TENANT_ADMIN &&
      dto.role !== TeamMemberRole.TENANT_MEMBER
    ) {
      throw new BadRequestException('Role must be TENANT_ADMIN or TENANT_MEMBER');
    }

    if (
      dto.role === TeamMemberRole.TENANT_MEMBER &&
      (!dto.moduleAccess || dto.moduleAccess.length === 0)
    ) {
      throw new BadRequestException('At least one module permission is required for team members');
    }

    // 3. Check password or generate single-use secure random invitation token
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

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    // 4. Split full name
    const nameParts = dto.name.trim().split(/\s+/);
    const firstName = nameParts[0];
    const lastName = nameParts.slice(1).join(' ') || null;

    // 5. Look up Role entity
    const roleTarget =
      dto.role === TeamMemberRole.TENANT_ADMIN ? RoleCode.TENANT_ADMIN : RoleCode.TENANT_MEMBER;
    let role = await this.roleRepository.findOne({ where: { code: roleTarget } });
    if (!role) {
      // Fallback if tenant role not found
      role = await this.roleRepository.findOne({ where: { code: RoleCode.USER } });
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const user = queryRunner.manager.create(User, {
        tenant_id: tenantId,
        email: normalizeEmail(dto.email),
        first_name: firstName,
        last_name: lastName,
        phone: cleanIndianMobile(dto.phone),
        is_active: dto.status !== TeamMemberStatus.INACTIVE,
        password_hash: passwordHash,
        invitation_token_hash: passwordHash ? null : tokenHash,
        invitation_expires_at: passwordHash ? null : expiresAt,
        invitation_sent_at: passwordHash ? null : new Date(),
        activated_at: passwordHash ? new Date() : null,
      });

      const savedUser = await queryRunner.manager.save(User, user);

      // Save user role
      if (role) {
        const userRole = queryRunner.manager.create(UserRole, {
          user_id: savedUser.id,
          role_id: role.id,
        });
        await queryRunner.manager.save(UserRole, userRole);
      }

      // Save module permissions
      if (dto.moduleAccess && dto.moduleAccess.length > 0) {
        const expandedCodes = Array.from(new Set([
          ...dto.moduleAccess,
          ...(dto.moduleAccess.includes('commercial_categories.view') ? ['commercial_master.view'] : []),
          ...(dto.moduleAccess.includes('commercial_master.view') ? ['commercial_categories.view'] : []),
          ...(dto.moduleAccess.includes('follow_back.view') ? ['followups.view'] : []),
          ...(dto.moduleAccess.includes('followups.view') ? ['follow_back.view'] : []),
        ]));
        const permEntities = await queryRunner.manager.find(Permission, {
          where: { code: In(expandedCodes) },
        });
        if (permEntities.length > 0) {
          const permsToInsert = permEntities.map((p) =>
            queryRunner.manager.create(UserPermission, {
              user_id: savedUser.id,
              permission_id: p.id,
            }),
          );
          await queryRunner.manager.save(UserPermission, permsToInsert);
        }
      }

      const isUuid = (val?: string | null): boolean =>
        typeof val === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

      // Record status history audit
      const initialStatus = dto.status || TeamMemberStatus.ACTIVE;
      const history = queryRunner.manager.create(UserStatusHistory, {
        user_id: savedUser.id,
        tenant_id: tenantId,
        previous_status: 'NONE',
        new_status: initialStatus,
        reason: passwordHash
          ? 'Team member created with login password'
          : 'Team member created with invitation',
        changed_by: isUuid(actorId) ? actorId : null,
      });
      await queryRunner.manager.save(UserStatusHistory, history);

      await queryRunner.commitTransaction();

      const roleTarget = dto.role || TeamMemberRole.TENANT_MEMBER;
      const member = {
        id: savedUser.id,
        name: `${savedUser.first_name} ${savedUser.last_name || ''}`.trim(),
        firstName: savedUser.first_name,
        lastName: savedUser.last_name,
        email: savedUser.email,
        phone: savedUser.phone,
        status: savedUser.is_active ? 'ACTIVE' : 'INACTIVE',
        role: roleTarget,
        roles: [roleTarget],
        moduleAccess: dto.moduleAccess || [],
        permissions: dto.moduleAccess || [],
        isActivated: Boolean(passwordHash),
        passwordStatus: passwordHash ? 'Configured' : 'Setup Pending',
        createdAt: savedUser.created_at,
      };

      return {
        member,
        invitationToken: rawToken,
        activationLink: `/activate?token=${rawToken}`,
      };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async resetPassword(
    tenantId: string,
    memberId: string,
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

    const user = await this.userRepository.findOne({
      where: { id: memberId, tenant_id: tenantId },
    });
    if (!user) {
      throw new NotFoundException('Team member not found or outside authorized organization');
    }

    const salt = await bcrypt.genSalt(10);
    user.password_hash = await bcrypt.hash(newPassword.trim(), salt);
    user.activated_at = new Date();
    await this.userRepository.save(user);

    // Invalidate active sessions
    await this.sessionRepository.delete({ user_id: user.id });

    // Record audit in user_status_history
    const isUuid = (val?: string | null): boolean =>
      typeof val === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

    const hist = this.statusHistoryRepository.create({
      user_id: user.id,
      tenant_id: tenantId,
      previous_status: user.is_active ? 'ACTIVE' : 'INACTIVE',
      new_status: user.is_active ? 'ACTIVE' : 'INACTIVE',
      reason: 'Administrative password reset for team member',
      changed_by: isUuid(actorId) ? actorId : null,
    });
    await this.statusHistoryRepository.save(hist);

    return {
      success: true,
      message: 'Team member password reset successfully. All active sessions invalidated.',
    };
  }

  async update(
    tenantId: string,
    id: string,
    actorId: string,
    dto: UpdateTeamMemberDto,
  ): Promise<any> {
    const user = await this.userRepository.findOne({
      where: { id, tenant_id: tenantId },
      relations: ['user_roles', 'user_roles.role', 'permissions'],
    });

    if (!user) {
      throw new NotFoundException(`Team member not found or outside authorized organization`);
    }

    if (dto.email && dto.email.toLowerCase().trim() !== user.email.toLowerCase()) {
      if (!isValidEmail(dto.email)) {
        throw new BadRequestException('Email address must be a valid email address');
      }
      const normEmail = normalizeEmail(dto.email);
      const existing = await this.userRepository.findOne({
        where: { email: normEmail },
      });
      if (existing && existing.id !== id) {
        throw new ConflictException(`User with email ${dto.email} already exists`);
      }
      user.email = normEmail;
    }

    if (dto.phone !== undefined) {
      if (!isIndianMobile(dto.phone)) {
        throw new BadRequestException('Phone number must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9');
      }
      user.phone = cleanIndianMobile(dto.phone);
    }

    await this.userRepository.save(user);

    // Update role if specified
    if (dto.role) {
      const roleTarget =
        dto.role === TeamMemberRole.TENANT_ADMIN ? RoleCode.TENANT_ADMIN : RoleCode.TENANT_MEMBER;
      const role = await this.roleRepository.findOne({ where: { code: roleTarget } });
      if (role) {
        await this.userRoleRepository.delete({ user_id: id });
        const userRole = this.userRoleRepository.create({
          user_id: id,
          role_id: role.id,
        });
        await this.userRoleRepository.save(userRole);
      }
    }

    // Update module permissions if specified
    if (dto.moduleAccess !== undefined) {
      await this.userPermissionRepository.delete({ user_id: id });
      if (dto.moduleAccess.length > 0) {
        const expandedCodes = Array.from(new Set([
          ...dto.moduleAccess,
          ...(dto.moduleAccess.includes('commercial_categories.view') ? ['commercial_master.view'] : []),
          ...(dto.moduleAccess.includes('commercial_master.view') ? ['commercial_categories.view'] : []),
          ...(dto.moduleAccess.includes('follow_back.view') ? ['followups.view'] : []),
          ...(dto.moduleAccess.includes('followups.view') ? ['follow_back.view'] : []),
        ]));
        const permEntities = await this.dataSource.getRepository(Permission).find({
          where: { code: In(expandedCodes) },
        });
        if (permEntities.length > 0) {
          const permsToInsert = permEntities.map((p) =>
            this.userPermissionRepository.create({
              user_id: id,
              permission_id: p.id,
            }),
          );
          await this.userPermissionRepository.save(permsToInsert);
        }
      }
    }

    return this.findOne(tenantId, id);
  }

  async updateStatus(
    tenantId: string,
    id: string,
    actorId: string,
    dto: UpdateTeamMemberStatusDto,
  ): Promise<any> {
    const user = await this.userRepository.findOne({
      where: { id, tenant_id: tenantId },
      relations: ['user_roles', 'user_roles.role'],
    });

    if (!user) {
      throw new NotFoundException(`Team member not found or outside authorized organization`);
    }

    const currentStatus = user.is_active ? TeamMemberStatus.ACTIVE : TeamMemberStatus.INACTIVE;
    if (currentStatus === dto.status) {
      return this.findOne(tenantId, id);
    }

    if (dto.status === TeamMemberStatus.INACTIVE) {
      if (!dto.reason || !dto.reason.trim()) {
        throw new BadRequestException('A reason is mandatory when deactivating a team member');
      }

      // CRITICAL SECURITY RULE: Prevent deactivating the last active administrator
      const userRole = user.user_roles?.[0]?.role?.code;
      const isAdmin =
        userRole === RoleCode.TENANT_ADMIN ||
        userRole === RoleCode.SUPER_ADMIN ||
        userRole === RoleCode.ADMIN;

      if (isAdmin) {
        const activeAdminsCount = await this.userRepository
          .createQueryBuilder('u')
          .innerJoin('u.user_roles', 'ur')
          .innerJoin('ur.role', 'r')
          .where('u.tenant_id = :tenantId', { tenantId })
          .andWhere('u.is_active = true')
          .andWhere('r.code IN (:...roles)', {
            roles: [RoleCode.TENANT_ADMIN, RoleCode.SUPER_ADMIN, RoleCode.ADMIN],
          })
          .getCount();

        if (activeAdminsCount <= 1) {
          throw new BadRequestException(
            'Cannot deactivate the last active administrator. Each organization must maintain at least one active administrator.',
          );
        }
      }

      const isUuid = (val?: string | null): boolean =>
        typeof val === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

      user.is_active = false;
      user.deactivated_at = new Date();
      user.deactivation_reason = dto.reason.trim();
      user.deactivated_by = isUuid(actorId) ? actorId : null;

      await this.userRepository.save(user);

      // Revoke all active sessions
      await this.sessionRepository.update(
        { user_id: id, revoked_at: IsNull() },
        { revoked_at: new Date() },
      );

      // Record status audit
      const history = this.statusHistoryRepository.create({
        user_id: id,
        tenant_id: tenantId,
        previous_status: TeamMemberStatus.ACTIVE,
        new_status: TeamMemberStatus.INACTIVE,
        reason: dto.reason.trim(),
        changed_by: isUuid(actorId) ? actorId : null,
      });
      await this.statusHistoryRepository.save(history);
    } else {
      const isUuid = (val?: string | null): boolean =>
        typeof val === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

      user.is_active = true;
      user.deactivated_at = null;
      user.deactivation_reason = null;
      user.deactivated_by = null;

      await this.userRepository.save(user);

      const history = this.statusHistoryRepository.create({
        user_id: id,
        tenant_id: tenantId,
        previous_status: TeamMemberStatus.INACTIVE,
        new_status: TeamMemberStatus.ACTIVE,
        reason: dto.reason?.trim() || 'Account reactivated by administrator',
        changed_by: isUuid(actorId) ? actorId : null,
      });
      await this.statusHistoryRepository.save(history);
    }

    return this.findOne(tenantId, id);
  }

  async getPermissions(tenantId: string, id: string): Promise<string[]> {
    const user = await this.userRepository.findOne({
      where: { id, tenant_id: tenantId },
      relations: ['permissions', 'permissions.permission'],
    });

    if (!user) {
      throw new NotFoundException(`Team member not found or outside authorized organization`);
    }

    return user.permissions?.map((p) => p.permission?.code).filter(Boolean) || [];
  }

  async updatePermissions(
    tenantId: string,
    id: string,
    actorId: string,
    permissions: string[],
  ): Promise<string[]> {
    const user = await this.userRepository.findOne({
      where: { id, tenant_id: tenantId },
    });

    if (!user) {
      throw new NotFoundException(`Team member not found or outside authorized organization`);
    }

    await this.userPermissionRepository.delete({ user_id: id });

    if (permissions && permissions.length > 0) {
      const permEntities = await this.dataSource.getRepository(Permission).find({
        where: { code: In(permissions) },
      });
      if (permEntities.length > 0) {
        const permsToInsert = permEntities.map((p) =>
          this.userPermissionRepository.create({
            user_id: id,
            permission_id: p.id,
          }),
        );
        await this.userPermissionRepository.save(permsToInsert);
      }
    }

    return permissions;
  }

  async getStatusHistory(tenantId: string, id: string): Promise<UserStatusHistory[]> {
    const user = await this.userRepository.findOne({
      where: { id, tenant_id: tenantId },
    });

    if (!user) {
      throw new NotFoundException(`Team member not found or outside authorized organization`);
    }

    return this.statusHistoryRepository.find({
      where: { user_id: id, tenant_id: tenantId },
      relations: ['actor'],
      order: { changed_at: 'DESC' },
    });
  }
}
