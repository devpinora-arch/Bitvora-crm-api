import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  BillingPayment,
  BillingInvoice,
  BillingReceipt,
  BillingSubscription,
  BillingPaymentAttempt,
  BillingAuditLog,
} from '../entities';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { User } from '../../users/entities/user.entity';
import { BillingFilterDto } from '../dto/billing-filter.dto';
import { PaymentStatus, InvoiceStatus } from '../../../common/enums';

@Injectable()
export class ReconciliationService {
  private readonly logger = new Logger(ReconciliationService.name);

  constructor(
    @InjectRepository(BillingPayment)
    private readonly paymentRepo: Repository<BillingPayment>,
    @InjectRepository(BillingInvoice)
    private readonly invoiceRepo: Repository<BillingInvoice>,
    @InjectRepository(BillingReceipt)
    private readonly receiptRepo: Repository<BillingReceipt>,
    @InjectRepository(BillingSubscription)
    private readonly subscriptionRepo: Repository<BillingSubscription>,
    @InjectRepository(BillingPaymentAttempt)
    private readonly attemptRepo: Repository<BillingPaymentAttempt>,
    @InjectRepository(BillingAuditLog)
    private readonly auditLogRepo: Repository<BillingAuditLog>,
    @InjectRepository(Tenant)
    private readonly tenantRepo: Repository<Tenant>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  /**
   * Helper to round money amounts safely
   */
  private roundMoney(amount: number): number {
    return Math.round(amount * 100) / 100;
  }

  /**
   * List payments with search, method/status filtering, and 10 rows/page pagination.
   */
  async listPayments(filterDto: BillingFilterDto) {
    const page = Math.max(1, Number(filterDto.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(filterDto.limit) || 10));
    const skip = (page - 1) * limit;

    const qb = this.paymentRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.tenant', 'tenant')
      .leftJoinAndSelect('p.invoice', 'invoice')
      .leftJoinAndSelect('p.verifier', 'verifier')
      .orderBy('p.created_at', 'DESC');

    if (filterDto.search && filterDto.search.trim()) {
      const s = `%${filterDto.search.trim()}%`;
      qb.andWhere(
        '(tenant.business_name ILIKE :s OR tenant.business_email ILIKE :s OR tenant.business_phone ILIKE :s OR tenant.vendor_code ILIKE :s OR p.reference_number ILIKE :s OR invoice.invoice_number ILIKE :s)',
        { s },
      );
    }

    if (filterDto.status && filterDto.status !== 'ALL') {
      qb.andWhere('p.status = :status', { status: filterDto.status });
    }

    if (filterDto.method && filterDto.method !== 'ALL') {
      qb.andWhere('p.payment_method = :method', { method: filterDto.method });
    }

    if (filterDto.tenantId) {
      qb.andWhere('p.tenant_id = :tenantId', { tenantId: filterDto.tenantId });
    }

    if ((filterDto as any).environment && (filterDto as any).environment !== 'ALL') {
      qb.andWhere('p.payment_environment = :env', { env: (filterDto as any).environment });
    }

    const [data, total] = await qb.skip(skip).take(limit).getManyAndCount();

    // Map each payment to include its receipt_id if available
    const paymentIds = data.map((p) => p.id);
    const receipts = paymentIds.length > 0 ? await this.receiptRepo
      .createQueryBuilder('r')
      .where('r.payment_id IN (:...paymentIds)', { paymentIds })
      .getMany() : [];

    const enrichedData = data.map((p) => {
      const r = receipts.find((rec) => rec.payment_id === p.id);
      return {
        ...p,
        receipt_id: r?.id || p.receipt_id || null,
        receipt_number: r?.receipt_number || null,
      };
    });

    return {
      data: enrichedData,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Calculates the 5 essential reconciliation KPIs
   * STRICT: Excludes TEST payment attempts and test invoices so production revenue is never distorted.
   */
  async getReconciliationKpis() {
    const now = new Date();

    // 1. Current Calendar Year (Jan 1 - Dec 31)
    const calYearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    const calYearEnd = new Date(Date.UTC(now.getUTCFullYear(), 11, 31, 23, 59, 59, 999));

    const currentYearResult = await this.paymentRepo
      .createQueryBuilder('p')
      .select('SUM(p.amount)', 'total')
      .where('p.status = :status', { status: PaymentStatus.VERIFIED })
      .andWhere("p.payment_environment != 'TEST'")
      .andWhere('p.payment_date BETWEEN :start AND :end', { start: calYearStart, end: calYearEnd })
      .getRawOne();

    const currentYearTotalPayments = this.roundMoney(Number(currentYearResult?.total || 0));

    // 2. Indian Financial Year (April 1 to March 31)
    const curMonth = now.getUTCMonth();
    const curYear = now.getUTCFullYear();
    const fyStartYear = curMonth >= 3 ? curYear : curYear - 1;
    const fyEndYear = fyStartYear + 1;

    const fyStart = new Date(Date.UTC(fyStartYear, 3, 1));
    const fyEnd = new Date(Date.UTC(fyEndYear, 2, 31, 23, 59, 59, 999));

    const fyResult = await this.paymentRepo
      .createQueryBuilder('p')
      .select('SUM(p.amount)', 'total')
      .where('p.status = :status', { status: PaymentStatus.VERIFIED })
      .andWhere("p.payment_environment != 'TEST'")
      .andWhere('p.payment_date BETWEEN :start AND :end', { start: fyStart, end: fyEnd })
      .getRawOne();

    const financialYearCollections = this.roundMoney(Number(fyResult?.total || 0));

    // 3. Pending Collection (Total balance due across all real unpaid invoices)
    const pendingTotalResult = await this.invoiceRepo
      .createQueryBuilder('inv')
      .select('SUM(inv.balance_due)', 'total')
      .where('inv.balance_due > 0')
      .andWhere("inv.is_test = false AND inv.environment != 'TEST'")
      .getRawOne();

    const pendingCollection = this.roundMoney(Number(pendingTotalResult?.total || 0));

    // 4. Pending This Month
    const monthStart = new Date(Date.UTC(curYear, curMonth, 1));
    const nextMonthStart = new Date(Date.UTC(curYear, curMonth + 1, 1));

    const pendingMonthResult = await this.invoiceRepo
      .createQueryBuilder('inv')
      .select('SUM(inv.balance_due)', 'total')
      .where('inv.balance_due > 0')
      .andWhere("inv.is_test = false AND inv.environment != 'TEST'")
      .andWhere('inv.billing_period_start >= :monthStart AND inv.billing_period_start < :nextMonthStart', {
        monthStart,
        nextMonthStart,
      })
      .getRawOne();

    const pendingThisMonth = this.roundMoney(Number(pendingMonthResult?.total || 0));

    // 5. Previous Month Pending
    const previousPendingResult = await this.invoiceRepo
      .createQueryBuilder('inv')
      .select('SUM(inv.balance_due)', 'total')
      .where('inv.balance_due > 0')
      .andWhere("inv.is_test = false AND inv.environment != 'TEST'")
      .andWhere('inv.billing_period_start < :monthStart', { monthStart })
      .getRawOne();

    const previousMonthPending = this.roundMoney(Number(previousPendingResult?.total || 0));

    return {
      currentYearTotalPayments,
      financialYearCollections,
      pendingCollection,
      pendingThisMonth,
      previousMonthPending,
      currency: 'INR',
    };
  }

  /**
   * Export all filtered payment records to CSV
   */
  async exportPaymentsToCsv(filterDto: BillingFilterDto): Promise<string> {
    const qb = this.paymentRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.tenant', 'tenant')
      .leftJoinAndSelect('p.invoice', 'invoice')
      .leftJoinAndSelect('p.verifier', 'verifier')
      .orderBy('p.created_at', 'DESC');

    if (filterDto.search && filterDto.search.trim()) {
      const s = `%${filterDto.search.trim()}%`;
      qb.andWhere(
        '(tenant.business_name ILIKE :s OR tenant.business_email ILIKE :s OR tenant.business_phone ILIKE :s OR tenant.vendor_code ILIKE :s OR p.reference_number ILIKE :s OR invoice.invoice_number ILIKE :s)',
        { s },
      );
    }

    if (filterDto.status && filterDto.status !== 'ALL') {
      qb.andWhere('p.status = :status', { status: filterDto.status });
    }

    if (filterDto.method && filterDto.method !== 'ALL') {
      qb.andWhere('p.payment_method = :method', { method: filterDto.method });
    }

    if (filterDto.tenantId) {
      qb.andWhere('p.tenant_id = :tenantId', { tenantId: filterDto.tenantId });
    }

    if ((filterDto as any).environment && (filterDto as any).environment !== 'ALL') {
      qb.andWhere('p.payment_environment = :env', { env: (filterDto as any).environment });
    } else {
      // By default export production collections only
      qb.andWhere("p.payment_environment != 'TEST'");
    }

    const records = await qb.getMany();

    const headers = [
      'Payment ID',
      'Environment',
      'Date',
      'Vendor Organization',
      'Vendor Code',
      'Vendor Email',
      'Invoice Number',
      'Payment Method',
      'Amount (INR)',
      'Reference / UTR',
      'Reconciliation Status',
      'Verified At',
      'Verified By',
      'Rejection Reason',
      'Notes',
    ];

    const escapeCsv = (val: any) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = records.map((p) => [
      escapeCsv(p.id),
      escapeCsv(p.payment_environment || 'PRODUCTION'),
      escapeCsv(p.payment_date?.toISOString().slice(0, 10)),
      escapeCsv(p.tenant?.business_name || 'N/A'),
      escapeCsv(p.tenant?.vendor_code || 'N/A'),
      escapeCsv(p.tenant?.business_email || 'N/A'),
      escapeCsv(p.invoice?.invoice_number || 'N/A'),
      escapeCsv(p.payment_method),
      escapeCsv(p.amount),
      escapeCsv(p.reference_number),
      escapeCsv(p.status),
      escapeCsv(p.verified_at ? p.verified_at.toISOString() : ''),
      escapeCsv(p.verifier?.email || ''),
      escapeCsv(p.rejection_reason || ''),
      escapeCsv(p.notes || ''),
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    return csvContent;
  }

  /**
   * Retrieves complete per-vendor payment history with summary metrics and server-side paginated invoices
   */
  async getVendorPaymentHistory(vendorId: string, filterDto: any) {
    const page = Math.max(1, Number(filterDto.page) || 1);
    const pageSize = Math.max(1, Math.min(100, Number(filterDto.pageSize || filterDto.limit) || 10));
    const skip = (page - 1) * pageSize;

    // 1. Summary Cards
    const verifiedPaymentsResult = await this.paymentRepo
      .createQueryBuilder('p')
      .select('SUM(p.amount)', 'total')
      .where('p.tenant_id = :vendorId', { vendorId })
      .andWhere('p.status = :status', { status: PaymentStatus.VERIFIED })
      .getRawOne();
    const totalVerifiedPayments = this.roundMoney(Number(verifiedPaymentsResult?.total || 0));

    const outstandingResult = await this.invoiceRepo
      .createQueryBuilder('inv')
      .select('SUM(inv.balance_due)', 'total')
      .where('inv.tenant_id = :vendorId', { vendorId })
      .andWhere('inv.status != :voidStatus', { voidStatus: 'VOID' })
      .getRawOne();
    const totalOutstandingBalance = this.roundMoney(Number(outstandingResult?.total || 0));

    const totalInvoices = await this.invoiceRepo.count({
      where: { tenant_id: vendorId },
    });

    // 2. Paginated Invoices
    const qb = this.invoiceRepo
      .createQueryBuilder('inv')
      .leftJoinAndSelect('inv.items', 'items')
      .where('inv.tenant_id = :vendorId', { vendorId });

    if (filterDto.month && Number(filterDto.month) > 0) {
      qb.andWhere('EXTRACT(MONTH FROM inv.billing_period_start) = :month', {
        month: Number(filterDto.month),
      });
    }

    if (filterDto.year && Number(filterDto.year) > 0) {
      qb.andWhere('EXTRACT(YEAR FROM inv.billing_period_start) = :year', {
        year: Number(filterDto.year),
      });
    }

    if (filterDto.status && filterDto.status !== 'ALL') {
      qb.andWhere('inv.status = :status', { status: filterDto.status });
    }

    if (filterDto.sort === 'OLD_FIRST') {
      qb.orderBy('inv.created_at', 'ASC');
    } else {
      qb.orderBy('inv.created_at', 'DESC');
    }

    const [invoices, total] = await qb.skip(skip).take(pageSize).getManyAndCount();

    // 3. Linked verified payments and receipts
    const invoiceIds = invoices.map((i) => i.id);
    const payments = invoiceIds.length > 0 ? await this.paymentRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.verifier', 'verifier')
      .where('p.invoice_id IN (:...invoiceIds)', { invoiceIds })
      .orderBy('p.payment_date', 'ASC')
      .getMany() : [];

    const receipts = invoiceIds.length > 0 ? await this.receiptRepo
      .createQueryBuilder('r')
      .where('r.invoice_id IN (:...invoiceIds)', { invoiceIds })
      .getMany() : [];

    const enrichedInvoices = invoices.map((inv) => {
      const invPayments = payments.filter((p) => p.invoice_id === inv.id);
      const enrichedPayments = invPayments.map((p) => {
        const receipt = receipts.find((r) => r.payment_id === p.id);
        return {
          id: p.id,
          paymentDate: p.payment_date,
          paymentMethod: p.payment_method,
          referenceNumber: p.reference_number,
          amount: Number(p.amount),
          status: p.status,
          verifiedAt: p.verified_at,
          verifiedBy: p.verifier ? `${p.verifier.first_name || ''} ${p.verifier.last_name || ''}`.trim() : null,
          receiptId: receipt?.id || p.receipt_id || null,
          receiptNumber: receipt?.receipt_number || null,
        };
      });

      return {
        id: inv.id,
        invoiceNumber: inv.invoice_number,
        tenantId: inv.tenant_id,
        billingPeriodStart: inv.billing_period_start,
        billingPeriodEnd: inv.billing_period_end,
        invoiceDate: inv.created_at,
        dueDate: inv.due_date,
        subtotal: Number(inv.subtotal),
        taxAmount: Number(inv.tax_amount),
        latePenalty: Number(inv.late_penalty),
        totalAmount: Number(inv.total_amount),
        paidAmount: Number(inv.paid_amount),
        balanceDue: Number(inv.balance_due),
        status: inv.status,
        isOverdue: inv.is_overdue,
        items: inv.items || [],
        payments: enrichedPayments,
      };
    });

    return {
      summary: {
        totalVerifiedPayments,
        totalOutstandingBalance,
        totalInvoices,
      },
      invoices: enrichedInvoices,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize) || 1,
    };
  }

  /**
   * Retrieves comprehensive payment details, invoice info, subscription info, and audit timeline
   */
  async getPaymentDetails(paymentId: string) {
    const payment = await this.paymentRepo.findOne({
      where: { id: paymentId },
      relations: ['tenant', 'invoice', 'invoice.items', 'verifier'],
    });

    if (!payment) {
      throw new NotFoundException(`Payment with ID ${paymentId} not found`);
    }

    const tenant = payment.tenant;
    const invoice = payment.invoice;

    // Get primary vendor admin
    const adminUser = await this.userRepo
      .createQueryBuilder('u')
      .leftJoin('u.user_roles', 'ur')
      .leftJoin('ur.role', 'role')
      .where('u.tenant_id = :tenantId', { tenantId: tenant.id })
      .andWhere('role.code = :roleCode', { roleCode: 'VENDOR_ADMIN' })
      .getOne();

    // Get subscription
    const subscription = invoice?.subscription_id
      ? await this.subscriptionRepo.findOne({ where: { id: invoice.subscription_id } })
      : await this.subscriptionRepo.findOne({ where: { tenant_id: tenant.id } });

    // Get receipt
    const receipt = await this.receiptRepo.findOne({
      where: { payment_id: payment.id },
    });

    // Get YouPI attempt if exists
    const attempt = invoice
      ? await this.attemptRepo.findOne({
          where: { invoice_id: invoice.id },
          order: { created_at: 'DESC' },
        })
      : null;

    // All payments for this invoice
    const allInvoicePayments = invoice
      ? await this.paymentRepo.find({
          where: { invoice_id: invoice.id },
          relations: ['verifier'],
          order: { payment_date: 'ASC' },
        })
      : [payment];

    return {
      payment: {
        id: payment.id,
        paymentMethod: payment.payment_method,
        amount: Number(payment.amount),
        currency: payment.currency,
        referenceNumber: payment.reference_number,
        paymentDate: payment.payment_date,
        status: payment.status,
        rejectionReason: payment.rejection_reason,
        notes: payment.notes,
        verifiedAt: payment.verified_at,
        verifier: payment.verifier
          ? {
              id: payment.verifier.id,
              name: `${payment.verifier.first_name || ''} ${payment.verifier.last_name || ''}`.trim(),
              email: payment.verifier.email,
            }
          : null,
        receiptId: receipt?.id || null,
        receiptNumber: receipt?.receipt_number || null,
        youpiReference: attempt?.provider_payment_id || attempt?.provider_order_id || null,
        paymentEnvironment: payment.payment_environment || 'PRODUCTION',
        receivingVpaReference: payment.receiving_vpa_reference || null,
        submittedAmount: payment.submitted_amount ? Number(payment.submitted_amount) : null,
        verifiedAmount: payment.verified_amount ? Number(payment.verified_amount) : null,
        paymentProofReference: payment.payment_proof_reference || null,
        submittedAt: payment.submitted_at || null,
      },
      vendor: {
        id: tenant.id,
        businessName: tenant.business_name,
        vendorCode: tenant.vendor_code,
        businessEmail: tenant.business_email,
        businessPhone: tenant.business_phone,
        address: [tenant.address, tenant.city, tenant.state, tenant.pincode].filter(Boolean).join(', '),
        admin: adminUser
          ? {
              name: `${adminUser.first_name || ''} ${adminUser.last_name || ''}`.trim(),
              email: adminUser.email,
              phone: adminUser.phone,
            }
          : null,
      },
      invoice: invoice
        ? {
            id: invoice.id,
            invoiceNumber: invoice.invoice_number,
            billingPeriodStart: invoice.billing_period_start,
            billingPeriodEnd: invoice.billing_period_end,
            createdAt: invoice.created_at,
            dueDate: invoice.due_date,
            subtotal: Number(invoice.subtotal),
            taxAmount: Number(invoice.tax_amount),
            latePenalty: Number(invoice.late_penalty),
            totalAmount: Number(invoice.total_amount),
            paidAmount: Number(invoice.paid_amount),
            balanceDue: Number(invoice.balance_due),
            status: invoice.status,
            isOverdue: invoice.is_overdue,
            items: invoice.items || [],
          }
        : null,
      subscription: subscription
        ? {
            planCode: subscription.plan_code,
            baseAmount: Number(subscription.base_amount),
            taxPercentage: Number(subscription.tax_percentage),
            status: subscription.status,
            isGrandfathered: subscription.is_grandfathered,
          }
        : null,
      transactions: allInvoicePayments.map((p) => ({
        id: p.id,
        date: p.payment_date,
        method: p.payment_method,
        referenceNumber: p.reference_number,
        amount: Number(p.amount),
        status: p.status,
        verifiedBy: p.verifier
          ? `${p.verifier.first_name || ''} ${p.verifier.last_name || ''}`.trim()
          : null,
        verifiedAt: p.verified_at,
      })),
      auditTimeline: [
        invoice
          ? {
              event: 'INVOICE_ISSUED',
              title: `Invoice ${invoice.invoice_number} Issued`,
              description: `Generated for period ${new Date(invoice.billing_period_start).toLocaleDateString('en-IN')} to ${new Date(invoice.billing_period_end).toLocaleDateString('en-IN')}`,
              timestamp: invoice.created_at,
            }
          : null,
        attempt
          ? {
              event: 'CHECKOUT_INITIATED',
              title: 'YouPI-PG Checkout Session Created',
              description: `Provider Order ID: ${attempt.provider_order_id}`,
              timestamp: attempt.created_at,
            }
          : null,
        {
          event: 'PAYMENT_SUBMITTED',
          title: 'Payment Submitted by Vendor',
          description: `Method: ${payment.payment_method}, Ref/UTR: ${payment.reference_number}, Amount: ₹${Number(payment.amount).toFixed(2)}`,
          timestamp: payment.payment_date || payment.created_at,
        },
        payment.status === 'VERIFIED'
          ? {
              event: 'PAYMENT_VERIFIED',
              title: 'Payment Reconciled & Verified',
              description: `Verified by ${payment.verifier ? payment.verifier.email : 'Finance Admin'}. Receipt generated.`,
              timestamp: payment.verified_at || payment.updated_at,
            }
          : null,
        payment.status === 'REJECTED'
          ? {
              event: 'PAYMENT_REJECTED',
              title: 'Payment Rejected by Finance Admin',
              description: `Reason: ${payment.rejection_reason || 'Rejection without reason provided'}`,
              timestamp: payment.verified_at || payment.updated_at,
            }
          : null,
      ].filter(Boolean),
    };
  }
}
