import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import {
  BillingSubscription,
  BillingInvoice,
} from '../entities';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { User } from '../../users/entities/user.entity';
import {
  RoleCode,
  TenantStatus,
  SubscriptionStatus,
  InvoiceStatus,
} from '../../../common/enums';

export type VendorAccessState =
  | 'FULL_ACCESS'
  | 'GRACE_PERIOD'
  | 'INITIAL_PAYMENT_REQUIRED'
  | 'PAYMENT_OVERDUE'
  | 'DEMO_ACTIVE'
  | 'DEMO_EXPIRED'
  | 'GRANDFATHERED'
  | 'ADMINISTRATIVELY_BLOCKED';

export interface ActiveInvoiceSummary {
  id: string;
  invoiceNumber: string;
  billingPeriodStart: Date;
  billingPeriodEnd: Date;
  dueDate: Date;
  subtotal: number;
  taxAmount: number;
  latePenalty: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  status: string;
}

export interface VendorBillingAccessResult {
  tenantId: string | null;
  tenantName?: string;
  vendorCode?: string;
  accessState: VendorAccessState;
  reasonCode: string;
  message?: string;
  subscriptionStatus: SubscriptionStatus | string;
  invoiceStatus?: InvoiceStatus | string;
  outstandingAmount: number;
  canAccessCrm: boolean;
  canViewBilling: boolean;
  canSubmitPayment: boolean;
  canLogout: boolean;
  isGracePeriod: boolean;
  gracePeriodDaysRemaining?: number;
  isTenantAdmin: boolean;
  activeInvoice?: ActiveInvoiceSummary | null;
}

interface CacheEntry {
  result: VendorBillingAccessResult;
  expiresAt: number;
}

@Injectable()
export class VendorBillingAccessService {
  private readonly logger = new Logger(VendorBillingAccessService.name);
  private readonly accessCache = new Map<string, CacheEntry>();
  private readonly CACHE_TTL_MS = 15000; // 15 seconds safe short-lived cache

  constructor(
    @InjectRepository(BillingSubscription)
    private readonly subscriptionRepo: Repository<BillingSubscription>,
    @InjectRepository(BillingInvoice)
    private readonly invoiceRepo: Repository<BillingInvoice>,
    @InjectRepository(Tenant)
    private readonly tenantRepo: Repository<Tenant>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Invalidates cached access evaluation for a tenant upon payment or billing state change.
   */
  invalidateCache(tenantId?: string) {
    if (tenantId) {
      for (const key of Array.from(this.accessCache.keys())) {
        if (key.startsWith(tenantId)) {
          this.accessCache.delete(key);
        }
      }
    } else {
      this.accessCache.clear();
    }
  }

  /**
   * Helper to round money values to 2 decimal places.
   */
  private roundMoney(val: number): number {
    return Math.round(val * 100) / 100;
  }

  /**
   * Evaluates vendor-wide subscription payment and billing access for any mapped user.
   */
  async evaluateAccess(userId: string, targetTenantId?: string | null): Promise<VendorBillingAccessResult> {
    // 1. Fetch user with roles and tenant
    const user = await this.userRepo.findOne({
      where: { id: userId },
      relations: ['user_roles', 'user_roles.role', 'tenant'],
    });

    const isSuperAdmin =
      user?.user_roles?.some((ur) => ur.role?.code === RoleCode.SUPER_ADMIN) || false;
    const isPlatformAdmin =
      isSuperAdmin ||
      (user?.user_roles?.some((ur) => ur.role?.code === RoleCode.ADMIN) || false);

    // Platform Super Admin / Admin have unrestricted access
    if (isPlatformAdmin) {
      return {
        tenantId: targetTenantId || user?.tenant_id || null,
        accessState: 'FULL_ACCESS',
        reasonCode: 'PLATFORM_SUPER_ADMIN_EXEMPT',
        subscriptionStatus: SubscriptionStatus.ACTIVE,
        outstandingAmount: 0,
        canAccessCrm: true,
        canViewBilling: true,
        canSubmitPayment: true,
        canLogout: true,
        isGracePeriod: false,
        isTenantAdmin: false,
      };
    }

    const tenantId = targetTenantId || user?.tenant_id;
    if (!tenantId) {
      return {
        tenantId: null,
        accessState: 'ADMINISTRATIVELY_BLOCKED',
        reasonCode: 'NO_TENANT_MEMBERSHIP',
        message: 'No organization mapped to user',
        subscriptionStatus: 'NONE',
        outstandingAmount: 0,
        canAccessCrm: false,
        canViewBilling: false,
        canSubmitPayment: false,
        canLogout: true,
        isGracePeriod: false,
        isTenantAdmin: false,
      };
    }

    const isTenantAdmin =
      user?.user_roles?.some((ur) => ur.role?.code === RoleCode.TENANT_ADMIN) || false;

    // 2. Check short-lived cache (cache key includes tenantId + isTenantAdmin)
    const cacheKey = `${tenantId}:${isTenantAdmin}`;
    const cached = this.accessCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.result;
    }

    // 3. Resolve Tenant
    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (!tenant) {
      return {
        tenantId,
        accessState: 'ADMINISTRATIVELY_BLOCKED',
        reasonCode: 'TENANT_NOT_FOUND',
        message: 'Organization not found',
        subscriptionStatus: 'NONE',
        outstandingAmount: 0,
        canAccessCrm: false,
        canViewBilling: false,
        canSubmitPayment: false,
        canLogout: true,
        isGracePeriod: false,
        isTenantAdmin,
      };
    }

    // 4. Check administrative suspension (Conctact to Admin)
    if (tenant.status !== TenantStatus.ACTIVE) {
      const result: VendorBillingAccessResult = {
        tenantId,
        tenantName: tenant.business_name,
        vendorCode: tenant.vendor_code || undefined,
        accessState: 'ADMINISTRATIVELY_BLOCKED',
        reasonCode: 'VENDOR_INACTIVE',
        message: 'Conctact to Admin',
        subscriptionStatus: 'SUSPENDED',
        outstandingAmount: 0,
        canAccessCrm: false,
        canViewBilling: false,
        canSubmitPayment: false,
        canLogout: true,
        isGracePeriod: false,
        isTenantAdmin,
      };
      this.accessCache.set(cacheKey, { result, expiresAt: Date.now() + this.CACHE_TTL_MS });
      return result;
    }

    // 5. Resolve Subscription
    const sub = await this.subscriptionRepo.findOne({ where: { tenant_id: tenantId } });
    if (!sub) {
      // Inconsistent / missing subscription data: FAIL CLOSED (No CRM access, audit warning)
      this.logger.warn(`Tenant ${tenantId} (${tenant.business_name}) has missing subscription record. Failing closed.`);
      const result: VendorBillingAccessResult = {
        tenantId,
        tenantName: tenant.business_name,
        vendorCode: tenant.vendor_code || undefined,
        accessState: 'INITIAL_PAYMENT_REQUIRED',
        reasonCode: 'SUBSCRIPTION_RECORD_MISSING',
        message: 'Your organization subscription configuration is incomplete. Please contact support or complete initial payment setup.',
        subscriptionStatus: 'NONE',
        outstandingAmount: 0,
        canAccessCrm: false,
        canViewBilling: isTenantAdmin,
        canSubmitPayment: isTenantAdmin,
        canLogout: true,
        isGracePeriod: false,
        isTenantAdmin,
      };
      this.accessCache.set(cacheKey, { result, expiresAt: Date.now() + this.CACHE_TTL_MS });
      return result;
    }

    // 6. Check Grandfathered status (Explicitly grandfathered vendors before assigned billing start)
    if (sub.is_grandfathered) {
      const now = new Date();
      if (!sub.billing_start_date || now < sub.billing_start_date) {
        const result: VendorBillingAccessResult = {
          tenantId,
          tenantName: tenant.business_name,
          vendorCode: tenant.vendor_code || undefined,
          accessState: 'GRANDFATHERED',
          reasonCode: 'GRANDFATHERED_ACTIVE',
          subscriptionStatus: SubscriptionStatus.ACTIVE,
          outstandingAmount: 0,
          canAccessCrm: true,
          canViewBilling: true,
          canSubmitPayment: true,
          canLogout: true,
          isGracePeriod: false,
          isTenantAdmin,
        };
        this.accessCache.set(cacheKey, { result, expiresAt: Date.now() + this.CACHE_TTL_MS });
        return result;
      }
    }

    // 7. Calculate Asia/Kolkata date & time (UTC + 5:30)
    const now = new Date();
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const nowIst = new Date(now.getTime() + istOffsetMs);
    const dayOfMonthIst = nowIst.getUTCDate(); // 1 through 31

    // 8. Fetch Invoices and calculate balances
    const invoices = await this.invoiceRepo.find({
      where: { tenant_id: tenantId },
      order: { created_at: 'DESC' },
    });

    const unpaidInvoices = invoices.filter((inv) => Number(inv.balance_due) > 0);
    const totalOutstanding = unpaidInvoices.reduce((sum, inv) => sum + Number(inv.balance_due), 0);
    const latestUnpaidInvoice = unpaidInvoices[0] || invoices[0] || null;

    let activeInvoiceSummary: ActiveInvoiceSummary | null = null;
    if (latestUnpaidInvoice) {
      activeInvoiceSummary = {
        id: latestUnpaidInvoice.id,
        invoiceNumber: latestUnpaidInvoice.invoice_number,
        billingPeriodStart: latestUnpaidInvoice.billing_period_start,
        billingPeriodEnd: latestUnpaidInvoice.billing_period_end,
        dueDate: latestUnpaidInvoice.due_date,
        subtotal: Number(latestUnpaidInvoice.subtotal),
        taxAmount: Number(latestUnpaidInvoice.tax_amount),
        latePenalty: Number(latestUnpaidInvoice.late_penalty),
        totalAmount: Number(latestUnpaidInvoice.total_amount),
        paidAmount: Number(latestUnpaidInvoice.paid_amount),
        balanceDue: Number(latestUnpaidInvoice.balance_due),
        status: latestUnpaidInvoice.status,
      };
    }

    const hasAnyVerifiedPayment = invoices.some(
      (inv) => inv.status === InvoiceStatus.PAID || Number(inv.paid_amount) > 0,
    );

    // 9. Check Demo Status (Active or Expired)
    const isDemoPlan =
      (sub.plan_code && sub.plan_code.includes('DEMO')) ||
      Boolean(sub.trial_ends_at) ||
      sub.status === SubscriptionStatus.TRIALING;

    if (isDemoPlan && invoices.length === 0) {
      if (sub.status === SubscriptionStatus.TRIALING && sub.trial_ends_at && now <= sub.trial_ends_at) {
        // Demo is active
        const result: VendorBillingAccessResult = {
          tenantId,
          tenantName: tenant.business_name,
          vendorCode: tenant.vendor_code || undefined,
          accessState: 'DEMO_ACTIVE',
          reasonCode: 'DEMO_TRIAL_ACTIVE',
          subscriptionStatus: SubscriptionStatus.TRIALING,
          outstandingAmount: 0,
          canAccessCrm: true,
          canViewBilling: true,
          canSubmitPayment: true,
          canLogout: true,
          isGracePeriod: false,
          isTenantAdmin,
          activeInvoice: null,
        };
        this.accessCache.set(cacheKey, { result, expiresAt: Date.now() + this.CACHE_TTL_MS });
        return result;
      } else {
        // Demo expired (now > trial_ends_at or status === EXPIRED)
        const result: VendorBillingAccessResult = {
          tenantId,
          tenantName: tenant.business_name,
          vendorCode: tenant.vendor_code || undefined,
          accessState: 'DEMO_EXPIRED',
          reasonCode: 'DEMO_TRIAL_EXPIRED',
          message: 'Your 7-day demo trial has expired. Please subscribe to continue using Pinora.',
          subscriptionStatus: SubscriptionStatus.EXPIRED,
          invoiceStatus: latestUnpaidInvoice?.status || InvoiceStatus.ISSUED,
          outstandingAmount: this.roundMoney(totalOutstanding),
          canAccessCrm: false,
          canViewBilling: isTenantAdmin,
          canSubmitPayment: isTenantAdmin,
          canLogout: true,
          isGracePeriod: false,
          isTenantAdmin,
          activeInvoice: activeInvoiceSummary,
        };
        this.accessCache.set(cacheKey, { result, expiresAt: Date.now() + this.CACHE_TTL_MS });
        return result;
      }
    }

    // 10. Check Overdue Invoices (Explicitly overdue or existing paid vendor past 5th of month)
    const hasExplicitlyOverdueInvoices = invoices.some(
      (inv) =>
        (inv.status === InvoiceStatus.OVERDUE || inv.is_overdue === true) &&
        Number(inv.balance_due) > 0,
    );

    if (hasExplicitlyOverdueInvoices || (hasAnyVerifiedPayment && totalOutstanding > 0 && dayOfMonthIst >= 6)) {
      const result: VendorBillingAccessResult = {
        tenantId,
        tenantName: tenant.business_name,
        vendorCode: tenant.vendor_code || undefined,
        accessState: 'PAYMENT_OVERDUE',
        reasonCode: 'INVOICE_OVERDUE',
        message: 'Your organization subscription payment is overdue. Please settle your outstanding invoices to restore full access.',
        subscriptionStatus: SubscriptionStatus.OVERDUE,
        invoiceStatus: InvoiceStatus.OVERDUE,
        outstandingAmount: this.roundMoney(totalOutstanding),
        canAccessCrm: false,
        canViewBilling: isTenantAdmin,
        canSubmitPayment: isTenantAdmin,
        canLogout: true,
        isGracePeriod: false,
        isTenantAdmin,
        activeInvoice: activeInvoiceSummary,
      };
      this.accessCache.set(cacheKey, { result, expiresAt: Date.now() + this.CACHE_TTL_MS });
      return result;
    }

    // 11. Check New PAID Vendor / Unpaid Initial Invoice (INITIAL_PAYMENT_REQUIRED)
    // If vendor has never made any verified payment and has an outstanding balance or initial invoice
    if (!hasAnyVerifiedPayment) {
      const result: VendorBillingAccessResult = {
        tenantId,
        tenantName: tenant.business_name,
        vendorCode: tenant.vendor_code || undefined,
        accessState: 'INITIAL_PAYMENT_REQUIRED',
        reasonCode: 'INITIAL_PAYMENT_PENDING',
        message: 'Your subscription payment is pending. Please complete your payment to continue using Bitvora CRM.',
        subscriptionStatus: SubscriptionStatus.OVERDUE,
        invoiceStatus: latestUnpaidInvoice?.status || InvoiceStatus.ISSUED,
        outstandingAmount: this.roundMoney(totalOutstanding),
        canAccessCrm: false,
        canViewBilling: isTenantAdmin,
        canSubmitPayment: isTenantAdmin,
        canLogout: true,
        isGracePeriod: false,
        isTenantAdmin,
        activeInvoice: activeInvoiceSummary,
      };
      this.accessCache.set(cacheKey, { result, expiresAt: Date.now() + this.CACHE_TTL_MS });
      return result;
    }

    // 12. Existing Paid Vendor — Grace Period (1st through 5th of month)
    if (totalOutstanding > 0 && dayOfMonthIst <= 5) {
      const daysRemaining = 5 - dayOfMonthIst;
      const result: VendorBillingAccessResult = {
        tenantId,
        tenantName: tenant.business_name,
        vendorCode: tenant.vendor_code || undefined,
        accessState: 'GRACE_PERIOD',
        reasonCode: 'PAYMENT_GRACE_PERIOD',
        message: `Monthly subscription invoice is due on the 5th (${daysRemaining} days remaining).`,
        subscriptionStatus: SubscriptionStatus.ACTIVE,
        invoiceStatus: latestUnpaidInvoice?.status || InvoiceStatus.ISSUED,
        outstandingAmount: this.roundMoney(totalOutstanding),
        canAccessCrm: true, // During grace period, all users retain CRM access
        canViewBilling: true,
        canSubmitPayment: true,
        canLogout: true,
        isGracePeriod: true,
        gracePeriodDaysRemaining: daysRemaining,
        isTenantAdmin,
        activeInvoice: activeInvoiceSummary,
      };
      this.accessCache.set(cacheKey, { result, expiresAt: Date.now() + this.CACHE_TTL_MS });
      return result;
    }

    // 13. Default: Full Active Access
    const result: VendorBillingAccessResult = {
      tenantId,
      tenantName: tenant.business_name,
      vendorCode: tenant.vendor_code || undefined,
      accessState: 'FULL_ACCESS',
      reasonCode: 'SUBSCRIPTION_CURRENT',
      subscriptionStatus: SubscriptionStatus.ACTIVE,
      invoiceStatus: latestUnpaidInvoice?.status || InvoiceStatus.PAID,
      outstandingAmount: this.roundMoney(totalOutstanding),
      canAccessCrm: true,
      canViewBilling: true,
      canSubmitPayment: true,
      canLogout: true,
      isGracePeriod: false,
      isTenantAdmin,
      activeInvoice: activeInvoiceSummary,
    };
    this.accessCache.set(cacheKey, { result, expiresAt: Date.now() + this.CACHE_TTL_MS });
    return result;
  }
}
