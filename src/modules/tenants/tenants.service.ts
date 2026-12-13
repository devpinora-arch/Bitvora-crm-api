import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, IsNull, ILike } from 'typeorm';
import * as crypto from 'crypto';
import { Tenant } from './entities/tenant.entity';
import { VendorStatusHistory } from './entities/vendor-status-history.entity';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { Role } from '../roles/entities/role.entity';
import { AccountManager } from '../account-managers/entities/account-manager.entity';
import { Lead } from '../leads/entities/lead.entity';
import { Client } from '../clients/entities/client.entity';
import { AuthSession } from '../auth/entities/auth-session.entity';
import { UserStatusHistory } from '../users/entities/user-status-history.entity';
import { TenantStatus, RoleCode, AccountManagerStatus, SubscriptionStatus, InvoiceStatus } from '../../common/enums';
import * as bcrypt from 'bcrypt';
import { BillingSubscription } from '../billing/entities/billing-subscription.entity';
import { BillingInvoice } from '../billing/entities/billing-invoice.entity';
import { BillingInvoiceItem } from '../billing/entities/billing-invoice-item.entity';
import { BillingAuditLog } from '../billing/entities/billing-audit-log.entity';

import { isIndianMobile, cleanIndianMobile } from '../../common/utils/indian-mobile-validator';
import { isValidEmail, normalizeEmail } from '../../common/utils/email-validator';

import { QueryVendorDto } from './dto/query-vendor.dto';
export { QueryVendorDto };


export interface CreateVendorDto {
  businessName: string;
  vendorCode?: string;
  businessEmail: string;
  businessPhone: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  adminName: string;
  adminEmail: string;
  adminPhone: string;
  adminPassword?: string;
  status?: TenantStatus;
  subscriptionType?: 'PAID' | 'SUBSCRIPTION' | 'DEMO';
}

export interface UpdateVendorDto {
  businessName?: string;
  businessEmail?: string;
  businessPhone?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export interface UpdateVendorStatusDto {
  status: TenantStatus;
  reason?: string;
}

@Injectable()
export class TenantsService {
  private readonly logger = new Logger(TenantsService.name);

  constructor(
    @InjectRepository(Tenant)
    private readonly tenantRepository: Repository<Tenant>,
    @InjectRepository(VendorStatusHistory)
    private readonly statusHistoryRepository: Repository<VendorStatusHistory>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
    @InjectRepository(AccountManager)
    private readonly accountManagerRepository: Repository<AccountManager>,
    @InjectRepository(Lead)
    private readonly leadRepository: Repository<Lead>,
    @InjectRepository(Client)
    private readonly clientRepository: Repository<Client>,
    @InjectRepository(AuthSession)
    private readonly sessionRepository: Repository<AuthSession>,
    @InjectRepository(UserStatusHistory)
    private readonly userStatusHistoryRepository: Repository<UserStatusHistory>,
    private readonly dataSource: DataSource,
  ) {}

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private isUuid(val?: string | null): boolean {
    return (
      typeof val === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)
    );
  }

  async generateVendorCode(): Promise<string> {
    const total = await this.tenantRepository.count();
    let seq = total + 1;
    let code = `VND-${String(seq).padStart(4, '0')}`;
    while (await this.tenantRepository.findOne({ where: { vendor_code: code } })) {
      seq++;
      code = `VND-${String(seq).padStart(4, '0')}`;
    }
    return code;
  }

  async findAll(query: QueryVendorDto = {}): Promise<{
    data: any[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
      hasNextPage: boolean;
      hasPreviousPage: boolean;
    };
    items: any[];
    total: number;
    totalVendors: number;
    activeCount: number;
    inactiveCount: number;
    pendingSetupCount: number;
    page: number;
    limit: number;
  }> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Number(query.limit) || 10);
    const skip = (page - 1) * limit;

    // Real Neon summary counts across entire platform
    const activeCount = await this.tenantRepository.count({
      where: { status: TenantStatus.ACTIVE },
    });
    const inactiveCount = await this.tenantRepository.count({
      where: { status: TenantStatus.INACTIVE },
    });
    const pendingSetupCount = await this.tenantRepository.count({
      where: { status: TenantStatus.PENDING_SETUP },
    });
    const totalVendors = activeCount + inactiveCount + pendingSetupCount;

    const qb = this.tenantRepository.createQueryBuilder('tenant');

    if (query.status && query.status.toUpperCase() !== 'ALL') {
      qb.andWhere('tenant.status = :status', { status: query.status.toUpperCase() });
    }

    if (query.search && query.search.trim()) {
      const search = `%${query.search.trim()}%`;
      qb.andWhere(
        '(tenant.business_name ILIKE :search OR tenant.vendor_code ILIKE :search OR tenant.business_email ILIKE :search OR tenant.business_phone ILIKE :search)',
        { search },
      );
    }

    // Stable deterministic sorting: createdAt DESC, id DESC
    qb.orderBy('tenant.created_at', 'DESC')
      .addOrderBy('tenant.id', 'DESC')
      .skip(skip)
      .take(limit);

    const [tenants, count] = await qb.getManyAndCount();

    const totalPages = Math.ceil(count / limit) || (count === 0 ? 0 : 1);
    const hasNextPage = page < totalPages;
    const hasPreviousPage = page > 1;

    // Map each vendor with live counts and admin info
    const items = await Promise.all(
      tenants.map(async (t) => {
        const [
          accountManagersCount,
          activeAccountManagersCount,
          teamMembersCount,
          activeTeamMembersCount,
          leadsCount,
          clientsCount,
        ] = await Promise.all([
          this.accountManagerRepository.count({ where: { tenant_id: t.id } }),
          this.accountManagerRepository.count({
            where: { tenant_id: t.id, status: AccountManagerStatus.ACTIVE },
          }),
          this.userRepository.count({ where: { tenant_id: t.id } }),
          this.userRepository.count({ where: { tenant_id: t.id, is_active: true } }),
          this.leadRepository.count({ where: { tenant_id: t.id } }),
          this.clientRepository.count({ where: { tenant_id: t.id } }),
        ]);

        // Primary admin lookup
        const adminUser = await this.userRepository.findOne({
          where: { tenant_id: t.id },
          relations: ['user_roles', 'user_roles.role'],
          order: { created_at: 'ASC' },
        });

        return {
          id: t.id,
          vendorCode: t.vendor_code || 'VND-0001',
          businessName: t.business_name,
          businessEmail: t.business_email,
          businessPhone: t.business_phone,
          address: t.address,
          city: t.city,
          state: t.state,
          pincode: t.pincode,
          status: t.status,
          deactivationReason: t.deactivation_reason,
          deactivatedAt: t.deactivated_at,
          activatedAt: t.activated_at,
          createdAt: t.created_at,
          updatedAt: t.updated_at,
          accountManagersCount,
          activeAccountManagersCount,
          teamMembersCount,
          activeTeamMembersCount,
          leadsCount,
          clientsCount,
          admin: adminUser
            ? {
                id: adminUser.id,
                name: `${adminUser.first_name} ${adminUser.last_name || ''}`.trim(),
                email: adminUser.email,
                phone: adminUser.phone,
                isActive: adminUser.is_active,
                isActivated: Boolean(adminUser.password_hash || adminUser.activated_at),
                passwordStatus: adminUser.password_hash ? 'Configured' : 'Setup Pending',
                lastPasswordUpdated: adminUser.updated_at,
              }
            : null,
        };
      }),
    );

    return {
      data: items,
      pagination: {
        page,
        limit,
        total: count,
        totalPages,
        hasNextPage,
        hasPreviousPage,
      },
      // Backward compatibility fields
      items,
      total: count,
      totalVendors,
      activeCount,
      inactiveCount,
      pendingSetupCount,
      page,
      limit,
    };
  }

  async findOne(id: string): Promise<any> {
    const tenant = await this.tenantRepository.findOne({
      where: { id },
      relations: ['status_history', 'status_history.actor'],
    });

    if (!tenant) {
      throw new NotFoundException(`Vendor with ID ${id} not found`);
    }

    const [
      accountManagersCount,
      activeAccountManagersCount,
      teamMembersCount,
      activeTeamMembersCount,
      leadsCount,
      clientsCount,
    ] = await Promise.all([
      this.accountManagerRepository.count({ where: { tenant_id: tenant.id } }),
      this.accountManagerRepository.count({
        where: { tenant_id: tenant.id, status: AccountManagerStatus.ACTIVE },
      }),
      this.userRepository.count({ where: { tenant_id: tenant.id } }),
      this.userRepository.count({ where: { tenant_id: tenant.id, is_active: true } }),
      this.leadRepository.count({ where: { tenant_id: tenant.id } }),
      this.clientRepository.count({ where: { tenant_id: tenant.id } }),
    ]);

    const adminUser = await this.userRepository.findOne({
      where: { tenant_id: tenant.id },
      relations: ['user_roles', 'user_roles.role'],
      order: { created_at: 'ASC' },
    });

    return {
      id: tenant.id,
      vendorCode: tenant.vendor_code || 'VND-0001',
      businessName: tenant.business_name,
      businessEmail: tenant.business_email,
      businessPhone: tenant.business_phone,
      address: tenant.address,
      city: tenant.city,
      state: tenant.state,
      pincode: tenant.pincode,
      status: tenant.status,
      deactivationReason: tenant.deactivation_reason,
      deactivatedAt: tenant.deactivated_at,
      activatedAt: tenant.activated_at,
      createdAt: tenant.created_at,
      updatedAt: tenant.updated_at,
      accountManagersCount,
      activeAccountManagersCount,
      teamMembersCount,
      activeTeamMembersCount,
      leadsCount,
      clientsCount,
      admin: adminUser
        ? {
            id: adminUser.id,
            name: `${adminUser.first_name} ${adminUser.last_name || ''}`.trim(),
            email: adminUser.email,
            phone: adminUser.phone,
            isActive: adminUser.is_active,
            isActivated: Boolean(adminUser.password_hash || adminUser.activated_at),
            passwordStatus: adminUser.password_hash ? 'Configured' : 'Setup Pending',
            lastPasswordUpdated: adminUser.updated_at,
          }
        : null,
      statusHistory: tenant.status_history || [],
    };
  }

  async create(
    actorId: string,
    dto: CreateVendorDto,
  ): Promise<{
    vendor: any;
    admin: any;
    invitationToken: string;
    activationLink: string;
  }> {
    // 1. Check business email uniqueness
    const existingBusiness = await this.tenantRepository.findOne({
      where: { business_email: dto.businessEmail.toLowerCase().trim() },
    });
    if (existingBusiness) {
      throw new ConflictException(`Vendor with business email ${dto.businessEmail} already exists`);
    }

    // 2. Check admin email uniqueness across all users
    const existingUser = await this.userRepository.findOne({
      where: { email: dto.adminEmail.toLowerCase().trim() },
    });
    if (existingUser) {
      throw new ConflictException(`User with email ${dto.adminEmail} already exists`);
    }

    // 3. Resolve Vendor Code
    let vendorCode = dto.vendorCode ? dto.vendorCode.trim().toUpperCase() : null;
    if (vendorCode) {
      const existingCode = await this.tenantRepository.findOne({
        where: { vendor_code: vendorCode },
      });
      if (existingCode) {
        throw new ConflictException(`Vendor code "${vendorCode}" is already in use`);
      }
    } else {
      vendorCode = await this.generateVendorCode();
    }

    // 3b. Validate Email Syntax
    if (!isValidEmail(dto.businessEmail)) {
      throw new BadRequestException('Business email must be a valid email address');
    }
    if (!isValidEmail(dto.adminEmail)) {
      throw new BadRequestException('Admin email must be a valid email address');
    }

    // 4. Validate Indian phone numbers
    if (!isIndianMobile(dto.businessPhone)) {
      throw new BadRequestException('Business phone number must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9');
    }
    if (!isIndianMobile(dto.adminPhone)) {
      throw new BadRequestException('Admin phone number must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9');
    }

    // 5. Check if password supplied or generate invitation token
    let passwordHash: string | null = null;
    if (dto.adminPassword && dto.adminPassword.trim()) {
      const pass = dto.adminPassword.trim();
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

    // 6. Split full name
    const nameParts = dto.adminName.trim().split(/\s+/);
    const firstName = nameParts[0];
    const lastName = nameParts.slice(1).join(' ') || null;

    // 7. Lookup TENANT_ADMIN role
    let tenantAdminRole = await this.roleRepository.findOne({
      where: { code: RoleCode.TENANT_ADMIN },
    });
    if (!tenantAdminRole) {
      tenantAdminRole = await this.roleRepository.findOne({
        where: { code: RoleCode.ADMIN },
      });
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const initialStatus = dto.status || TenantStatus.PENDING_SETUP;

      const tenant = queryRunner.manager.create(Tenant, {
        vendor_code: vendorCode,
        business_name: dto.businessName.trim(),
        business_email: normalizeEmail(dto.businessEmail),
        business_phone: cleanIndianMobile(dto.businessPhone),
        address: dto.address?.trim() || null,
        city: dto.city?.trim() || null,
        state: dto.state?.trim() || null,
        pincode: dto.pincode?.trim() || null,
        status: initialStatus,
        created_by: this.isUuid(actorId) ? actorId : null,
      });

      const savedTenant = await queryRunner.manager.save(Tenant, tenant);

      // Create Primary Vendor Admin user
      const adminUser = queryRunner.manager.create(User, {
        tenant_id: savedTenant.id,
        email: normalizeEmail(dto.adminEmail),
        first_name: firstName,
        last_name: lastName,
        phone: cleanIndianMobile(dto.adminPhone),
        is_active: true,
        password_hash: passwordHash,
        invitation_token_hash: passwordHash ? null : tokenHash,
        invitation_expires_at: passwordHash ? null : expiresAt,
        invitation_sent_at: passwordHash ? null : new Date(),
        activated_at: passwordHash ? new Date() : null,
      });

      const savedUser = await queryRunner.manager.save(User, adminUser);

      if (tenantAdminRole) {
        const userRole = queryRunner.manager.create(UserRole, {
          user_id: savedUser.id,
          role_id: tenantAdminRole.id,
        });
        await queryRunner.manager.save(UserRole, userRole);
      }

      // Record User Status History
      const userHist = queryRunner.manager.create(UserStatusHistory, {
        user_id: savedUser.id,
        tenant_id: savedTenant.id,
        previous_status: 'NONE',
        new_status: 'ACTIVE',
        reason: passwordHash
          ? 'Vendor Primary Administrator created with login password'
          : 'Vendor Primary Administrator created with invitation',
        changed_by: this.isUuid(actorId) ? actorId : null,
      });
      await queryRunner.manager.save(UserStatusHistory, userHist);

      // Record Vendor Status History
      const vendorHist = queryRunner.manager.create(VendorStatusHistory, {
        tenant_id: savedTenant.id,
        previous_status: 'NONE',
        new_status: initialStatus,
        reason: 'Vendor registered in platform',
        changed_by: this.isUuid(actorId) ? actorId : null,
      });
      await queryRunner.manager.save(VendorStatusHistory, vendorHist);

      // 8. Provision Subscription & Initial Invoice (atomic onboarding transaction)
      const subType = (dto.subscriptionType || 'SUBSCRIPTION').toUpperCase();
      const monthlyBase = 660.0;
      const taxPercentage = 18.0;

      if (subType === 'DEMO') {
        const now = new Date();
        const trialEnds = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
        const demoSub = queryRunner.manager.create(BillingSubscription, {
          tenant_id: savedTenant.id,
          plan_code: 'PRO_MONTHLY',
          base_amount: monthlyBase,
          tax_percentage: taxPercentage,
          status: SubscriptionStatus.TRIALING,
          trial_starts_at: now,
          trial_ends_at: trialEnds,
          current_period_start: now,
          current_period_end: trialEnds,
          is_grandfathered: false,
        });
        await queryRunner.manager.save(BillingSubscription, demoSub);
      } else {
        // Standard Paid Subscription: calculate calendar-day prorated invoice
        const now = new Date();
        const istOffsetMs = 5.5 * 60 * 60 * 1000;
        const nowIst = new Date(now.getTime() + istOffsetMs);

        const year = nowIst.getUTCFullYear();
        const month = nowIst.getUTCMonth(); // 0-indexed
        const dayOfMonth = nowIst.getUTCDate(); // 1-31

        const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
        const activeDays = Math.max(1, daysInMonth - dayOfMonth + 1);
        const isProrated = activeDays < daysInMonth;

        const subtotal = isProrated
          ? Math.round(((monthlyBase * activeDays) / daysInMonth) * 100) / 100
          : monthlyBase;
        const taxAmount = Math.round(((subtotal * taxPercentage) / 100) * 100) / 100;
        const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;

        const periodStart = new Date(Date.UTC(year, month, dayOfMonth, 0, 0, 0, 0));
        const periodEnd = new Date(Date.UTC(year, month, daysInMonth, 23, 59, 59, 999));
        const dueDate = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);

        // Create PAID subscription record (status OVERDUE pending full verified initial payment)
        const paidSub = queryRunner.manager.create(BillingSubscription, {
          tenant_id: savedTenant.id,
          plan_code: 'PRO_MONTHLY',
          base_amount: monthlyBase,
          tax_percentage: taxPercentage,
          status: SubscriptionStatus.OVERDUE,
          trial_starts_at: null,
          trial_ends_at: null,
          current_period_start: periodStart,
          current_period_end: periodEnd,
          billing_start_date: periodStart,
          is_grandfathered: false,
        });
        await queryRunner.manager.save(BillingSubscription, paidSub);

        // Sequential invoice numbering PIN-YYYYMM-XXXX
        const yearMonthStr = `${year}${String(month + 1).padStart(2, '0')}`;
        const totalInvoiceCount = await queryRunner.manager.count(BillingInvoice);
        const invoiceNumber = `PIN-${yearMonthStr}-${String(totalInvoiceCount + 1).padStart(4, '0')}`;

        const invoice = queryRunner.manager.create(BillingInvoice, {
          invoice_number: invoiceNumber,
          tenant_id: savedTenant.id,
          billing_period_start: periodStart,
          billing_period_end: periodEnd,
          subtotal,
          tax_amount: taxAmount,
          late_penalty: 0,
          total_amount: totalAmount,
          paid_amount: 0,
          balance_due: totalAmount,
          due_date: dueDate,
          status: InvoiceStatus.ISSUED,
          is_overdue: false,
          penalty_applied: false,
        });
        const savedInvoice = await queryRunner.manager.save(BillingInvoice, invoice);

        const periodStartStr = periodStart.toISOString().slice(0, 10);
        const periodEndStr = periodEnd.toISOString().slice(0, 10);
        const itemDescription = isProrated
          ? `Pinora Pro Subscription (Prorated ${periodStartStr} to ${periodEndStr})`
          : `Pinora Pro Monthly Subscription (${yearMonthStr})`;

        const item = queryRunner.manager.create(BillingInvoiceItem, {
          invoice_id: savedInvoice.id,
          description: itemDescription,
          quantity: 1,
          unit_price: subtotal,
          amount: subtotal,
          is_prorated: isProrated,
        });
        await queryRunner.manager.save(BillingInvoiceItem, item);

        await queryRunner.manager.save(
          BillingAuditLog,
          queryRunner.manager.create(BillingAuditLog, {
            tenant_id: savedTenant.id,
            actor_id: this.isUuid(actorId) ? actorId : null,
            action: 'INITIAL_ONBOARDING_INVOICE_GENERATED',
            details: {
              invoice_id: savedInvoice.id,
              invoice_number: invoiceNumber,
              subtotal,
              tax_amount: taxAmount,
              total_amount: totalAmount,
              is_prorated: isProrated,
              active_days: activeDays,
              days_in_month: daysInMonth,
            },
          }),
        );
      }

      await queryRunner.commitTransaction();

      return {
        vendor: {
          id: savedTenant.id,
          vendorCode: savedTenant.vendor_code,
          businessName: savedTenant.business_name,
          businessEmail: savedTenant.business_email,
          businessPhone: savedTenant.business_phone,
          status: savedTenant.status,
          createdAt: savedTenant.created_at,
        },
        admin: {
          id: savedUser.id,
          name: `${savedUser.first_name} ${savedUser.last_name || ''}`.trim(),
          email: savedUser.email,
          phone: savedUser.phone,
          isActive: savedUser.is_active,
          isActivated: Boolean(savedUser.password_hash || savedUser.activated_at),
          passwordStatus: savedUser.password_hash ? 'Configured' : 'Setup Pending',
        },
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

  async resetAdminPassword(
    tenantId: string,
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

    const tenant = await this.tenantRepository.findOne({ where: { id: tenantId } });
    if (!tenant) {
      throw new NotFoundException(`Vendor with ID ${tenantId} not found`);
    }

    const adminUser = await this.userRepository.findOne({
      where: { tenant_id: tenantId },
      order: { created_at: 'ASC' },
    });

    if (!adminUser) {
      throw new NotFoundException(`Administrator user for vendor "${tenant.business_name}" not found`);
    }

    const salt = await bcrypt.genSalt(10);
    adminUser.password_hash = await bcrypt.hash(newPassword.trim(), salt);
    adminUser.activated_at = new Date();
    await this.userRepository.save(adminUser);

    // Invalidate existing sessions
    await this.sessionRepository.delete({ user_id: adminUser.id });

    // Record audit in user_status_history
    const userHist = this.userStatusHistoryRepository.create({
      user_id: adminUser.id,
      tenant_id: tenant.id,
      previous_status: adminUser.is_active ? 'ACTIVE' : 'INACTIVE',
      new_status: adminUser.is_active ? 'ACTIVE' : 'INACTIVE',
      reason: 'Administrative password reset by Platform Super Admin',
      changed_by: this.isUuid(actorId) ? actorId : null,
    });
    await this.userStatusHistoryRepository.save(userHist);

    return {
      success: true,
      message: 'Primary vendor admin password reset successfully. All active sessions have been invalidated.',
    };
  }

  async update(id: string, dto: UpdateVendorDto): Promise<any> {
    const tenant = await this.tenantRepository.findOne({ where: { id } });
    if (!tenant) {
      throw new NotFoundException(`Vendor with ID ${id} not found`);
    }

    if (dto.businessEmail && dto.businessEmail.toLowerCase().trim() !== tenant.business_email) {
      const conflict = await this.tenantRepository.findOne({
        where: { business_email: dto.businessEmail.toLowerCase().trim() },
      });
      if (conflict) {
        throw new ConflictException(`Vendor with email ${dto.businessEmail} already exists`);
      }
      tenant.business_email = dto.businessEmail.toLowerCase().trim();
    }

    if (dto.businessName !== undefined) {
      tenant.business_name = dto.businessName.trim();
    }
    if (dto.businessPhone !== undefined) {
      if (!isIndianMobile(dto.businessPhone)) {
        throw new BadRequestException('Business phone number must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9');
      }
      tenant.business_phone = cleanIndianMobile(dto.businessPhone);
    }
    if (dto.address !== undefined) {
      tenant.address = dto.address.trim() || null;
    }
    if (dto.city !== undefined) {
      tenant.city = dto.city.trim() || null;
    }
    if (dto.state !== undefined) {
      tenant.state = dto.state.trim() || null;
    }
    if (dto.pincode !== undefined) {
      tenant.pincode = dto.pincode.trim() || null;
    }

    await this.tenantRepository.save(tenant);
    return this.findOne(id);
  }

  async updateStatus(
    id: string,
    actorId: string,
    dto: UpdateVendorStatusDto,
  ): Promise<any> {
    const tenant = await this.tenantRepository.findOne({ where: { id } });
    if (!tenant) {
      throw new NotFoundException(`Vendor with ID ${id} not found`);
    }

    const currentStatus = tenant.status as TenantStatus;
    const targetStatus = dto.status as TenantStatus;

    // Prevent duplicate audit logs for repeated no-op status requests
    if (currentStatus === targetStatus) {
      return this.findOne(id);
    }

    if (targetStatus === TenantStatus.ACTIVE) {
      // -----------------------------------------------------------------------
      // PHASES 5 & 10: MINIMUM VENDOR STAFFING VALIDATION
      // Must have at least 1 active Team Member and at least 1 active Account Manager
      // -----------------------------------------------------------------------
      const activeTeamMembers = await this.userRepository.count({
        where: { tenant_id: id, is_active: true },
      });

      const activeAccountManagers = await this.accountManagerRepository.count({
        where: { tenant_id: id, status: AccountManagerStatus.ACTIVE },
      });

      if (activeTeamMembers < 1 || activeAccountManagers < 1) {
        throw new BadRequestException(
          `Cannot activate vendor. Minimum onboarding requirements not satisfied: Each vendor must have at least one active Team Member / Admin and at least one active Account Manager. (Current: ${activeTeamMembers} active team members, ${activeAccountManagers} active account managers). Please create the required staff before activating.`,
        );
      }

      tenant.status = TenantStatus.ACTIVE;
      tenant.activated_at = new Date();
      tenant.deactivation_reason = null;
      tenant.deactivated_at = null;
      tenant.deactivated_by = null;

      await this.tenantRepository.save(tenant);

      const history = this.statusHistoryRepository.create({
        tenant_id: id,
        previous_status: currentStatus,
        new_status: TenantStatus.ACTIVE,
        reason: dto.reason?.trim() || 'Vendor activated by platform administrator',
        changed_by: this.isUuid(actorId) ? actorId : null,
      });
      await this.statusHistoryRepository.save(history);
    } else if (targetStatus === TenantStatus.INACTIVE) {
      // -----------------------------------------------------------------------
      // PHASE 7: DEACTIVATE / BLOCK VENDOR WITH MANDATORY REASON
      // -----------------------------------------------------------------------
      if (!dto.reason || dto.reason.trim().length < 5) {
        throw new BadRequestException('A deactivation reason of at least 5 characters is mandatory.');
      }
      if (dto.reason.trim().length > 500) {
        throw new BadRequestException('Deactivation reason cannot exceed 500 characters.');
      }

      tenant.status = TenantStatus.INACTIVE;
      tenant.deactivation_reason = dto.reason.trim();
      tenant.deactivated_at = new Date();
      tenant.deactivated_by = this.isUuid(actorId) ? actorId : null;

      await this.tenantRepository.save(tenant);

      const history = this.statusHistoryRepository.create({
        tenant_id: id,
        previous_status: currentStatus,
        new_status: TenantStatus.INACTIVE,
        reason: dto.reason.trim(),
        changed_by: this.isUuid(actorId) ? actorId : null,
      });
      await this.statusHistoryRepository.save(history);

      // IMMEDIATELY REVOKE ALL ACTIVE SESSIONS OF THIS VENDOR'S USERS
      await this.sessionRepository
        .createQueryBuilder()
        .update(AuthSession)
        .set({ revoked_at: new Date() })
        .where('user_id IN (SELECT id FROM users WHERE tenant_id = :tenantId)', { tenantId: id })
        .andWhere('revoked_at IS NULL')
        .execute();

      this.logger.log(`Vendor ${tenant.business_name} (${id}) blocked. All active sessions revoked.`);
    } else if (targetStatus === TenantStatus.PENDING_SETUP) {
      tenant.status = TenantStatus.PENDING_SETUP;
      await this.tenantRepository.save(tenant);

      const history = this.statusHistoryRepository.create({
        tenant_id: id,
        previous_status: currentStatus,
        new_status: TenantStatus.PENDING_SETUP,
        reason: dto.reason?.trim() || 'Status changed to Pending Setup',
        changed_by: this.isUuid(actorId) ? actorId : null,
      });
      await this.statusHistoryRepository.save(history);
    }

    return this.findOne(id);
  }

  async getStatusHistory(id: string): Promise<VendorStatusHistory[]> {
    const tenant = await this.tenantRepository.findOne({ where: { id } });
    if (!tenant) {
      throw new NotFoundException(`Vendor with ID ${id} not found`);
    }

    return this.statusHistoryRepository.find({
      where: { tenant_id: id },
      relations: ['actor'],
      order: { changed_at: 'DESC' },
    });
  }

  // -------------------------------------------------------------------------
  // Onboarding Helper Endpoints for Platform Super Admin
  // -------------------------------------------------------------------------
  async createAccountManagerForVendor(
    vendorId: string,
    actorId: string,
    dto: { name: string; email: string; mobileNumber: string; joiningDate: string; password?: string },
  ): Promise<AccountManager> {
    const tenant = await this.tenantRepository.findOne({ where: { id: vendorId } });
    if (!tenant) {
      throw new NotFoundException(`Vendor with ID ${vendorId} not found`);
    }

    if (!isValidEmail(dto.email)) {
      throw new BadRequestException('Email must be a valid email address');
    }
    if (!isIndianMobile(dto.mobileNumber)) {
      throw new BadRequestException('Mobile number must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9');
    }

    const am = this.accountManagerRepository.create({
      tenant_id: vendorId,
      name: dto.name.trim(),
      email: normalizeEmail(dto.email),
      mobile_number: cleanIndianMobile(dto.mobileNumber),
      joining_date: dto.joiningDate,
      status: AccountManagerStatus.ACTIVE,
      created_by: this.isUuid(actorId) ? actorId : null,
    });

    const savedAm = await this.accountManagerRepository.save(am);

    if (dto.password) {
      this.validateStrongPassword(dto.password);
      const passwordHash = await bcrypt.hash(dto.password, 10);
      let user = await this.userRepository.findOne({
        where: { email: normalizeEmail(dto.email) },
      });
      if (!user) {
        const nameParts = dto.name.trim().split(/\s+/);
        user = this.userRepository.create({
          tenant_id: vendorId,
          email: normalizeEmail(dto.email),
          first_name: nameParts[0] || 'Account',
          last_name: nameParts.slice(1).join(' ') || 'Manager',
          phone: cleanIndianMobile(dto.mobileNumber),
          password_hash: passwordHash,
          is_active: true,
          activated_at: new Date(),
        });
        const savedUser = await this.userRepository.save(user);

        let role = await this.roleRepository.findOne({ where: { code: RoleCode.TENANT_MEMBER } });
        if (!role) {
          role = await this.roleRepository.findOne({ where: { code: RoleCode.USER } });
        }
        if (role) {
          const userRole = this.userRoleRepository.create({
            user_id: savedUser.id,
            role_id: role.id,
          });
          await this.userRoleRepository.save(userRole);
        }
      } else {
        user.password_hash = passwordHash;
        user.is_active = true;
        await this.userRepository.save(user);
      }
    }

    return savedAm;
  }

  async createTeamMemberForVendor(
    vendorId: string,
    actorId: string,
    dto: { name: string; email: string; phone: string; role?: RoleCode; password?: string },
  ): Promise<{ member: any; invitationToken: string; activationLink: string }> {
    const tenant = await this.tenantRepository.findOne({ where: { id: vendorId } });
    if (!tenant) {
      throw new NotFoundException(`Vendor with ID ${vendorId} not found`);
    }

    if (!isValidEmail(dto.email)) {
      throw new BadRequestException('Email must be a valid email address');
    }
    if (!isIndianMobile(dto.phone)) {
      throw new BadRequestException('Phone number must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9');
    }

    const existing = await this.userRepository.findOne({
      where: { email: normalizeEmail(dto.email) },
    });
    if (existing) {
      throw new ConflictException(`User with email ${dto.email} already exists`);
    }

    let passwordHash: string | null = null;
    if (dto.password) {
      this.validateStrongPassword(dto.password);
      passwordHash = await bcrypt.hash(dto.password, 10);
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const nameParts = dto.name.trim().split(/\s+/);
    const firstName = nameParts[0];
    const lastName = nameParts.slice(1).join(' ') || null;

    const roleTarget = dto.role || RoleCode.TENANT_MEMBER;
    let role = await this.roleRepository.findOne({ where: { code: roleTarget } });
    if (!role) {
      role = await this.roleRepository.findOne({ where: { code: RoleCode.USER } });
    }

    const user = this.userRepository.create({
      tenant_id: vendorId,
      email: normalizeEmail(dto.email),
      first_name: firstName,
      last_name: lastName,
      phone: cleanIndianMobile(dto.phone),
      is_active: true,
      password_hash: passwordHash,
      activated_at: passwordHash ? new Date() : null,
      invitation_token_hash: passwordHash ? null : tokenHash,
      invitation_expires_at: passwordHash ? null : expiresAt,
      invitation_sent_at: passwordHash ? null : new Date(),
    });

    const savedUser = await this.userRepository.save(user);

    if (role) {
      const userRole = this.userRoleRepository.create({
        user_id: savedUser.id,
        role_id: role.id,
      });
      await this.userRoleRepository.save(userRole);
    }

    const userHist = this.userStatusHistoryRepository.create({
      user_id: savedUser.id,
      tenant_id: vendorId,
      previous_status: 'NONE',
      new_status: 'ACTIVE',
      reason: 'Team member created during vendor onboarding',
      changed_by: this.isUuid(actorId) ? actorId : null,
    });
    await this.userStatusHistoryRepository.save(userHist);

    return {
      member: {
        id: savedUser.id,
        name: `${savedUser.first_name} ${savedUser.last_name || ''}`.trim(),
        firstName: savedUser.first_name,
        lastName: savedUser.last_name,
        email: savedUser.email,
        phone: savedUser.phone,
        status: 'ACTIVE',
        role: roleTarget,
        roles: [roleTarget],
      },
      invitationToken: rawToken,
      activationLink: `/activate?token=${rawToken}`,
    };
  }

  private validateStrongPassword(password?: string): void {
    const pass = (password || '').trim();
    if (pass.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters long');
    }
    const strongRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]).{8,}$/;
    if (!strongRegex.test(pass)) {
      throw new BadRequestException(
        'Password must contain at least 1 uppercase letter, 1 lowercase letter, 1 number, and 1 special character',
      );
    }
  }
}

