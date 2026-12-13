import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan, MoreThan } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import {
  BillingPlan,
  BillingSubscription,
  BillingInvoice,
  BillingInvoiceItem,
  BillingAuditLog,
} from '../entities';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { SubscriptionStatus, InvoiceStatus } from '../../../common/enums';

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  private readonly monthlyBaseAmount: number;
  private readonly taxPercentage: number;
  private readonly latePenaltyAmount: number;

  constructor(
    @InjectRepository(BillingPlan)
    private readonly planRepo: Repository<BillingPlan>,
    @InjectRepository(BillingSubscription)
    private readonly subscriptionRepo: Repository<BillingSubscription>,
    @InjectRepository(BillingInvoice)
    private readonly invoiceRepo: Repository<BillingInvoice>,
    @InjectRepository(BillingInvoiceItem)
    private readonly invoiceItemRepo: Repository<BillingInvoiceItem>,
    @InjectRepository(BillingAuditLog)
    private readonly auditLogRepo: Repository<BillingAuditLog>,
    @InjectRepository(Tenant)
    private readonly tenantRepo: Repository<Tenant>,
    private readonly configService: ConfigService,
  ) {
    this.monthlyBaseAmount = this.configService.get<number>('payments.monthlyBaseAmount') || 660.0;
    this.taxPercentage = this.configService.get<number>('payments.taxPercentage') || 18.0;
    this.latePenaltyAmount = this.configService.get<number>('payments.latePenaltyAmount') || 50.0;
  }

  /**
   * Helper to format currency to 2 decimal places safely
   */
  private roundMoney(amount: number): number {
    return Math.round(amount * 100) / 100;
  }

  /**
   * Gets or initializes subscription for a tenant.
   * If tenant has no subscription, creates a 7-day trial starting now.
   */
  async getOrCreateSubscription(tenantId: string): Promise<BillingSubscription> {
    const sub = await this.subscriptionRepo.findOne({ where: { tenant_id: tenantId } });
    if (!sub) {
      throw new NotFoundException(`Subscription record for tenant ${tenantId} not found.`);
    }
    // Recalculate status dynamically
    await this.syncSubscriptionStatus(sub);
    return sub;
  }

  /**
   * Creates a 7-day demo trial for a newly activated vendor.
   * Demo extension is NOT permitted.
   */
  async createTrialSubscription(tenantId: string, isGrandfathered = false): Promise<BillingSubscription> {
    const existing = await this.subscriptionRepo.findOne({ where: { tenant_id: tenantId } });
    if (existing) {
      return existing;
    }

    const now = new Date();
    const trialEnds = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // 7x24 hours

    const sub = this.subscriptionRepo.create({
      tenant_id: tenantId,
      plan_code: 'PRO_MONTHLY',
      base_amount: this.monthlyBaseAmount,
      tax_percentage: this.taxPercentage,
      status: isGrandfathered ? SubscriptionStatus.ACTIVE : SubscriptionStatus.TRIALING,
      trial_starts_at: isGrandfathered ? null : now,
      trial_ends_at: isGrandfathered ? null : trialEnds,
      current_period_start: now,
      current_period_end: trialEnds,
      is_grandfathered: isGrandfathered,
    });

    const saved = await this.subscriptionRepo.save(sub);

    await this.auditLogRepo.save(
      this.auditLogRepo.create({
        tenant_id: tenantId,
        action: 'SUBSCRIPTION_CREATED',
        details: {
          plan_code: 'PRO_MONTHLY',
          status: saved.status,
          trial_ends_at: saved.trial_ends_at,
          is_grandfathered: isGrandfathered,
        },
      }),
    );

    return saved;
  }

  /**
   * Generates calendar-day prorated invoice for first month or full monthly invoice.
   */
  async createInvoiceForPeriod(
    tenantId: string,
    periodStart: Date,
    periodEnd: Date,
    dueDate: Date,
    isProrated = false,
  ): Promise<BillingInvoice> {
    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (!tenant) {
      throw new NotFoundException(`Tenant ${tenantId} not found`);
    }

    // Invoice numbering: PIN-YYYYMM-XXXX
    const yearMonth = periodStart.toISOString().slice(0, 7).replace('-', '');
    const count = await this.invoiceRepo.count();
    const invoiceNumber = `PIN-${yearMonth}-${String(count + 1).padStart(4, '0')}`;

    let subtotal = this.monthlyBaseAmount;
    if (isProrated) {
      const year = periodStart.getUTCFullYear();
      const month = periodStart.getUTCMonth();
      const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      const activeDays = Math.max(1, daysInMonth - periodStart.getUTCDate() + 1);
      subtotal = this.roundMoney((this.monthlyBaseAmount * activeDays) / daysInMonth);
    }

    const taxAmount = this.roundMoney((subtotal * this.taxPercentage) / 100);
    const totalAmount = this.roundMoney(subtotal + taxAmount);

    const invoice = this.invoiceRepo.create({
      invoice_number: invoiceNumber,
      tenant_id: tenantId,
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

    const savedInvoice = await this.invoiceRepo.save(invoice);

    const itemDescription = isProrated
      ? `Pinora Pro Subscription (Prorated ${periodStart.toISOString().slice(0, 10)} to ${periodEnd.toISOString().slice(0, 10)})`
      : `Pinora Pro Monthly Subscription (${periodStart.toISOString().slice(0, 7)})`;

    const item = this.invoiceItemRepo.create({
      invoice_id: savedInvoice.id,
      description: itemDescription,
      quantity: 1,
      unit_price: subtotal,
      amount: subtotal,
      is_prorated: isProrated,
    });
    await this.invoiceItemRepo.save(item);

    savedInvoice.items = [item];
    return savedInvoice;
  }

  /**
   * Checks if tenant has overdue invoices that lock access.
   * Lock triggers after the 5th at 23:59:59 Asia/Kolkata (i.e. on the 6th).
   */
  async isTenantOverdue(tenantId: string): Promise<boolean> {
    const sub = await this.subscriptionRepo.findOne({ where: { tenant_id: tenantId } });
    if (sub && sub.is_grandfathered) return false;

    // 1. Check unpaid overdue invoices first (always locks if an invoice is overdue)
    const overdueInvoices = await this.invoiceRepo.find({
      where: {
        tenant_id: tenantId,
        is_overdue: true,
      },
    });

    const hasUnpaidOverdue = overdueInvoices.some((inv) => Number(inv.balance_due) > 0);
    if (hasUnpaidOverdue) {
      return true;
    }

    if (!sub) {
      return false;
    }

    const now = new Date();

    // 2. Check if still within 7-day trial
    if (sub.trial_ends_at && now <= sub.trial_ends_at) {
      return false;
    }

    // 3. Check if trial ended and initial payment hasn't been verified
    if (sub.trial_ends_at && now > sub.trial_ends_at && sub.status === SubscriptionStatus.EXPIRED) {
      return true;
    }

    return false;
  }

  /**
   * Applies overdue flag and late penalty (INR 50) to invoices past 5th 23:59:59 Asia/Kolkata.
   */
  async applyOverduePenalties(): Promise<{ updatedCount: number }> {
    const now = new Date();
    // Find all invoices where due_date < now and balance_due > 0 and not marked overdue
    const unpaidInvoices = await this.invoiceRepo
      .createQueryBuilder('inv')
      .where('inv.due_date < :now', { now })
      .andWhere('inv.balance_due > 0')
      .andWhere('(inv.is_overdue = false OR inv.penalty_applied = false)')
      .getMany();

    let updatedCount = 0;
    for (const inv of unpaidInvoices) {
      inv.is_overdue = true;
      inv.status = InvoiceStatus.OVERDUE;

      if (!inv.penalty_applied) {
        inv.late_penalty = this.roundMoney(Number(inv.late_penalty) + this.latePenaltyAmount);
        inv.total_amount = this.roundMoney(Number(inv.total_amount) + this.latePenaltyAmount);
        inv.balance_due = this.roundMoney(Number(inv.total_amount) - Number(inv.paid_amount));
        inv.penalty_applied = true;
      }

      await this.invoiceRepo.save(inv);

      // Also set subscription status to OVERDUE
      const sub = await this.subscriptionRepo.findOne({ where: { tenant_id: inv.tenant_id } });
      if (sub && !sub.is_grandfathered) {
        sub.status = SubscriptionStatus.OVERDUE;
        await this.subscriptionRepo.save(sub);
      }

      await this.auditLogRepo.save(
        this.auditLogRepo.create({
          tenant_id: inv.tenant_id,
          action: 'OVERDUE_PENALTY_APPLIED',
          details: {
            invoice_id: inv.id,
            invoice_number: inv.invoice_number,
            late_penalty: this.latePenaltyAmount,
            new_balance_due: inv.balance_due,
          },
        }),
      );
      updatedCount++;
    }

    return { updatedCount };
  }

  /**
   * Synchronizes subscription status based on current date, trial, and invoices.
   */
  async syncSubscriptionStatus(sub: BillingSubscription): Promise<SubscriptionStatus> {
    if (sub.is_grandfathered) {
      sub.status = SubscriptionStatus.ACTIVE;
      await this.subscriptionRepo.save(sub);
      return SubscriptionStatus.ACTIVE;
    }

    const now = new Date();

    // Check trial
    if (sub.trial_ends_at && now <= sub.trial_ends_at) {
      sub.status = SubscriptionStatus.TRIALING;
      await this.subscriptionRepo.save(sub);
      return SubscriptionStatus.TRIALING;
    }

    // Check overdue invoices
    const overdueInvoices = await this.invoiceRepo.find({
      where: {
        tenant_id: sub.tenant_id,
        is_overdue: true,
      },
    });

    const hasUnpaidOverdue = overdueInvoices.some((inv) => Number(inv.balance_due) > 0);
    if (hasUnpaidOverdue) {
      sub.status = SubscriptionStatus.OVERDUE;
      await this.subscriptionRepo.save(sub);
      return SubscriptionStatus.OVERDUE;
    }

    // If trial ended and no overdue, check if currently active
    if (sub.trial_ends_at && now > sub.trial_ends_at) {
      // Check if there is an active paid period
      if (sub.current_period_end && now <= sub.current_period_end) {
        sub.status = SubscriptionStatus.ACTIVE;
      } else {
        // If trial ended and no paid period, it is EXPIRED
        sub.status = SubscriptionStatus.EXPIRED;
      }
      await this.subscriptionRepo.save(sub);
    }

    return sub.status as SubscriptionStatus;
  }

  /**
   * Retrieves all invoices for a tenant.
   */
  async getInvoices(tenantId: string): Promise<BillingInvoice[]> {
    return await this.invoiceRepo.find({
      where: { tenant_id: tenantId },
      relations: ['items'],
      order: { created_at: 'DESC' },
    });
  }

  /**
   * Retrieves an invoice by ID, with optional tenant ownership validation.
   */
  async getInvoiceById(invoiceId: string, tenantId?: string): Promise<BillingInvoice> {
    const where: any = { id: invoiceId };
    if (tenantId) {
      where.tenant_id = tenantId;
    }

    const invoice = await this.invoiceRepo.findOne({
      where,
      relations: ['items', 'tenant'],
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice ${invoiceId} not found`);
    }

    return invoice;
  }

  /**
   * Gets billing summary for vendor pay-invoice page.
   */
  async getBillingSummary(tenantId: string) {
    const subscription = await this.getOrCreateSubscription(tenantId);
    const invoices = await this.getInvoices(tenantId);
    const isOverdue = await this.isTenantOverdue(tenantId);

    const pendingInvoices = invoices.filter((inv) => Number(inv.balance_due) > 0);
    const latestInvoice = pendingInvoices.length > 0 ? pendingInvoices[0] : invoices[0] || null;

    const totalOutstanding = pendingInvoices.reduce((sum, inv) => sum + Number(inv.balance_due), 0);

    return {
      subscription,
      isOverdue,
      totalOutstanding: this.roundMoney(totalOutstanding),
      pendingInvoicesCount: pendingInvoices.length,
      latestInvoice,
      invoices,
    };
  }
}
