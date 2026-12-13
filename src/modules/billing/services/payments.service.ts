import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import {
  BillingInvoice,
  BillingPayment,
  BillingPaymentAttempt,
  BillingPaymentAllocation,
  BillingReceipt,
  BillingSubscription,
  BillingAuditLog,
} from '../entities';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { YoupiPaymentProvider } from '../providers/youpi-payment.provider';
import { SubmitManualPaymentDto, ReconcilePaymentDto } from '../dto';
import { VendorBillingAccessService } from './vendor-billing-access.service';
import {
  PaymentStatus,
  PaymentAttemptStatus,
  InvoiceStatus,
  SubscriptionStatus,
  TenantStatus,
  RoleCode,
} from '../../../common/enums';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @InjectRepository(BillingInvoice)
    private readonly invoiceRepo: Repository<BillingInvoice>,
    @InjectRepository(BillingPayment)
    private readonly paymentRepo: Repository<BillingPayment>,
    @InjectRepository(BillingPaymentAttempt)
    private readonly paymentAttemptRepo: Repository<BillingPaymentAttempt>,
    @InjectRepository(BillingPaymentAllocation)
    private readonly allocationRepo: Repository<BillingPaymentAllocation>,
    @InjectRepository(BillingReceipt)
    private readonly receiptRepo: Repository<BillingReceipt>,
    @InjectRepository(BillingSubscription)
    private readonly subscriptionRepo: Repository<BillingSubscription>,
    @InjectRepository(BillingAuditLog)
    private readonly auditLogRepo: Repository<BillingAuditLog>,
    @InjectRepository(Tenant)
    private readonly tenantRepo: Repository<Tenant>,
    private readonly youpiProvider: YoupiPaymentProvider,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
    private readonly accessService: VendorBillingAccessService,
  ) {}

  /**
   * Helper to round money amounts safely
   */
  private roundMoney(amount: number): number {
    return Math.round(amount * 100) / 100;
  }

  /**
   * Initiates a YouPI-PG UPI checkout session for an invoice.
   */
  async createPaymentAttempt(tenantId: string, invoiceId: string, user: any) {
    if (!this.youpiProvider.isConfigured()) {
      throw new BadRequestException(
        'YouPI-PG UPI checkout is currently disabled. Please use manual UPI / bank transfer.',
      );
    }

    const invoice = await this.invoiceRepo.findOne({
      where: { id: invoiceId, tenant_id: tenantId },
      relations: ['tenant'],
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice ${invoiceId} not found for this organization.`);
    }

    if (Number(invoice.balance_due) <= 0 || invoice.status === InvoiceStatus.PAID) {
      throw new BadRequestException('This invoice is already fully paid.');
    }

    // Generate unique order ID bound to invoice
    const orderId = `PIN-ORD-${invoice.invoice_number}-${Date.now()}`;
    const frontendUrl = this.configService.get<string>('frontendUrl') || 'http://localhost:3000';
    const returnUrl = `${frontendUrl}/pay-invoice?invoiceId=${invoice.id}&status=submitted`;

    const balanceDue = Number(invoice.balance_due);

    // Call payment provider to create session
    const session = await this.youpiProvider.createCheckoutSession({
      orderId,
      amount: balanceDue,
      currency: 'INR',
      returnUrl,
      customer: {
        fullName: user.fullName || user.email,
        email: user.email,
      },
      metadata: {
        tenantId,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoice_number,
        initiatedByUserId: user.id,
      },
    });

    // Save payment attempt entity
    const attempt = this.paymentAttemptRepo.create({
      tenant_id: tenantId,
      invoice_id: invoice.id,
      provider: 'YOUPI_PG',
      provider_order_id: session.providerOrderId,
      provider_session_id: session.providerSessionId,
      provider_payment_id: session.providerPaymentId,
      amount: balanceDue,
      currency: 'INR',
      status: PaymentAttemptStatus.CHECKOUT_OPEN,
      checkout_url: session.checkoutUrl,
      expires_at: session.expiresAt,
      metadata: session.metadata,
    });

    const savedAttempt = await this.paymentAttemptRepo.save(attempt);

    await this.auditLogRepo.save(
      this.auditLogRepo.create({
        tenant_id: tenantId,
        actor_id: user.id,
        action: 'PAYMENT_ATTEMPT_CREATED',
        details: {
          attempt_id: savedAttempt.id,
          provider_order_id: session.providerOrderId,
          amount: balanceDue,
          invoice_id: invoice.id,
        },
      }),
    );

    return {
      attemptId: savedAttempt.id,
      orderId: session.providerOrderId,
      paymentId: session.providerPaymentId,
      checkoutUrl: session.checkoutUrl,
      amount: balanceDue,
      currency: 'INR',
      expiresAt: session.expiresAt,
    };
  }

  /**
   * Submits a manual UPI / bank transfer payment for admin verification.
   */
  async submitManualPayment(tenantId: string, dto: SubmitManualPaymentDto, user: any) {
    const invoice = await this.invoiceRepo.findOne({
      where: { id: dto.invoiceId, tenant_id: tenantId },
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice ${dto.invoiceId} not found for this organization.`);
    }

    if (Number(invoice.balance_due) <= 0 || invoice.status === InvoiceStatus.PAID) {
      throw new BadRequestException('This invoice is already fully paid.');
    }

    const cleanReference = dto.referenceNumber.trim();
    const isTestPayment = Boolean(invoice.is_test || invoice.environment === 'TEST' || dto.isTest);
    const paymentEnvironment = isTestPayment ? 'TEST' : 'PRODUCTION';

    // Check UTR uniqueness across the platform within the environment to prevent duplicate claims
    const existingPayment = await this.paymentRepo.findOne({
      where: {
        reference_number: cleanReference,
        payment_environment: paymentEnvironment,
        status: In([PaymentStatus.PENDING_RECONCILIATION, PaymentStatus.VERIFIED]),
      },
    });

    if (existingPayment) {
      throw new BadRequestException(
        'This bank transaction reference (UTR) has already been submitted or verified for another payment.',
      );
    }

    const paymentAmount = this.roundMoney(Number(dto.amount));
    if (paymentAmount <= 0) {
      throw new BadRequestException('Payment amount must be greater than zero.');
    }

    const balanceDue = this.roundMoney(Number(invoice.balance_due));
    if (paymentAmount > balanceDue) {
      throw new BadRequestException(
        `Payment amount (₹${paymentAmount}) cannot exceed the outstanding balance due (₹${balanceDue}).`,
      );
    }

    const activeVpa =
      dto.receivingVpa ||
      (paymentEnvironment === 'PRODUCTION'
        ? this.configService.get<string>('upi.productionVpa') || 'bithaven@hdfcbank'
        : this.configService.get<string>('upi.testVpa') ||
          this.configService.get<string>('payments.receivingUpiId') ||
          'bithaven.test@okhdfcbank');

    const payment = this.paymentRepo.create({
      tenant_id: tenantId,
      invoice_id: invoice.id,
      payment_method: dto.paymentMethod,
      amount: paymentAmount,
      currency: 'INR',
      reference_number: cleanReference,
      payment_date: new Date(dto.paymentDate),
      status: PaymentStatus.PENDING_RECONCILIATION,
      notes: dto.notes,
      payment_environment: paymentEnvironment,
      receiving_vpa_reference: activeVpa,
      submitted_amount: paymentAmount,
      payment_proof_reference: dto.paymentProofReference || null,
      submitted_at: new Date(),
    });

    const savedPayment = await this.paymentRepo.save(payment);

    await this.auditLogRepo.save(
      this.auditLogRepo.create({
        tenant_id: tenantId,
        actor_id: user.id,
        action: 'MANUAL_PAYMENT_SUBMITTED',
        details: {
          payment_id: savedPayment.id,
          invoice_id: invoice.id,
          amount: paymentAmount,
          reference_number: cleanReference,
          method: dto.paymentMethod,
          environment: paymentEnvironment,
        },
      }),
    );

    return {
      success: true,
      message:
        'Payment submitted successfully. Your payment will be confirmed after verification by the Bitvora administrator.',
      payment: savedPayment,
    };
  }

  /**
   * Platform Super Admin independent payment verification/rejection.
   * Atomically updates payment, creates allocations, updates invoice balance,
   * generates receipt, and recalculates vendor access.
   */
  async reconcilePayment(paymentId: string, adminUser: any, dto: ReconcilePaymentDto) {
    const isSuperAdminOrAdmin =
      adminUser?.role?.code === RoleCode.SUPER_ADMIN ||
      adminUser?.role?.code === RoleCode.ADMIN ||
      adminUser?.roles?.includes(RoleCode.SUPER_ADMIN) ||
      adminUser?.roles?.includes(RoleCode.ADMIN) ||
      adminUser?.user_roles?.some(
        (ur: any) => ur.role?.code === RoleCode.SUPER_ADMIN || ur.role?.code === RoleCode.ADMIN,
      );

    if (!isSuperAdminOrAdmin) {
      throw new ForbiddenException('Only Platform Administrators can verify or reject payments.');
    }

    return await this.dataSource.transaction(async (manager) => {
      const payment = await manager.findOne(BillingPayment, {
        where: { id: paymentId },
        relations: ['invoice', 'tenant'],
      });

      if (!payment) {
        throw new NotFoundException(`Payment ${paymentId} not found.`);
      }

      if (payment.status === PaymentStatus.VERIFIED) {
        throw new BadRequestException('This payment has already been verified.');
      }

      if (dto.status === PaymentStatus.VERIFIED) {
        // Double-check UTR uniqueness across other verified payments in this environment
        const duplicateVerified = await manager.findOne(BillingPayment, {
          where: {
            reference_number: payment.reference_number,
            payment_environment: payment.payment_environment,
            status: PaymentStatus.VERIFIED,
          },
        });

        if (duplicateVerified && duplicateVerified.id !== payment.id) {
          throw new BadRequestException(
            `Bank transaction UTR "${payment.reference_number}" is already verified on payment ${duplicateVerified.id}. Cannot verify duplicate.`,
          );
        }

        const isTestPayment = Boolean(
          payment.payment_environment === 'TEST' || payment.invoice?.is_test,
        );

        // Verified amount can independently be recorded by Platform Admin
        const verifiedAmount =
          dto.verifiedAmount !== undefined && Number(dto.verifiedAmount) > 0
            ? this.roundMoney(Number(dto.verifiedAmount))
            : Number(payment.amount);

        // 1. Mark payment verified
        payment.status = PaymentStatus.VERIFIED;
        payment.verified_by = adminUser.id;
        payment.verified_at = new Date();
        payment.verified_amount = verifiedAmount;
        payment.amount = verifiedAmount;
        if (dto.notes) {
          payment.notes = payment.notes ? `${payment.notes} | ${dto.notes}` : dto.notes;
        }
        await manager.save(BillingPayment, payment);

        // 2. Create allocation record
        const allocation = manager.create(BillingPaymentAllocation, {
          payment_id: payment.id,
          invoice_id: payment.invoice_id,
          amount: verifiedAmount,
        });
        await manager.save(BillingPaymentAllocation, allocation);

        // 3. Update invoice balance and status
        const invoice = payment.invoice;
        const newPaidAmount = this.roundMoney(Number(invoice.paid_amount) + verifiedAmount);
        const newBalanceDue = this.roundMoney(Math.max(0, Number(invoice.total_amount) - newPaidAmount));

        invoice.paid_amount = newPaidAmount;
        invoice.balance_due = newBalanceDue;

        if (newBalanceDue <= 0) {
          invoice.status = InvoiceStatus.PAID;
          invoice.is_overdue = false;
        } else {
          invoice.status = InvoiceStatus.PARTIALLY_PAID;
        }
        await manager.save(BillingInvoice, invoice);

        // 4. Generate official receipt (clearly labeled for TEST payments)
        const year = new Date().getFullYear();
        const randPart = Math.floor(100000 + Math.random() * 900000);
        const receiptPrefix = isTestPayment ? 'TEST-REC' : 'REC';
        const receiptNumber = `${receiptPrefix}-${year}-${randPart}`;

        const receipt = manager.create(BillingReceipt, {
          receipt_number: receiptNumber,
          tenant_id: payment.tenant_id,
          payment_id: payment.id,
          invoice_id: payment.invoice_id,
          amount: verifiedAmount,
          issued_at: new Date(),
          is_test: isTestPayment,
          metadata: {
            verified_by_email: adminUser.email,
            reference_number: payment.reference_number,
            payment_method: payment.payment_method,
            is_test: isTestPayment,
            environment: payment.payment_environment,
          },
        });
        const savedReceipt = await manager.save(BillingReceipt, receipt);

        payment.receipt_id = savedReceipt.id;
        await manager.save(BillingPayment, payment);

        // 5. Recalculate vendor access eligibility ONLY for production payments
        // A test payment MUST NEVER activate or unlock a production subscription!
        let vendorUnlocked = false;

        if (!isTestPayment) {
          const allProductionInvoices = await manager.find(BillingInvoice, {
            where: { tenant_id: payment.tenant_id, is_test: false },
          });

          const hasRemainingUnpaidOverdue = allProductionInvoices.some(
            (inv) =>
              Number(inv.balance_due) > 0 &&
              (inv.is_overdue ||
                inv.status === InvoiceStatus.OVERDUE ||
                (inv.due_date && new Date(inv.due_date) < new Date())),
          );

          if (!hasRemainingUnpaidOverdue) {
            const subscription = await manager.findOne(BillingSubscription, {
              where: { tenant_id: payment.tenant_id },
            });

            if (subscription && !subscription.is_grandfathered) {
              subscription.status = SubscriptionStatus.ACTIVE;
              subscription.current_period_start = invoice.billing_period_start;
              subscription.current_period_end = invoice.billing_period_end;
              await manager.save(BillingSubscription, subscription);
            }

            const tenant = payment.tenant;
            if (tenant && tenant.status !== TenantStatus.ACTIVE) {
              tenant.status = TenantStatus.ACTIVE;
              await manager.save(Tenant, tenant);
            }

            vendorUnlocked = true;
          }
        }

        // 6. Audit log
        await manager.save(
          BillingAuditLog,
          manager.create(BillingAuditLog, {
            tenant_id: payment.tenant_id,
            actor_id: adminUser.id,
            action: isTestPayment ? 'TEST_PAYMENT_VERIFIED' : 'PAYMENT_RECONCILED_VERIFIED',
            details: {
              payment_id: payment.id,
              invoice_id: invoice.id,
              amount: verifiedAmount,
              receipt_number: receiptNumber,
              invoice_new_balance: newBalanceDue,
              unlocked: vendorUnlocked,
              is_test: isTestPayment,
            },
          }),
        );

        // Invalidate billing access cache immediately so Vendor Admin & users get instant access
        this.accessService.invalidateCache(payment.tenant_id);

        return {
          success: true,
          status: PaymentStatus.VERIFIED,
          payment,
          receipt: savedReceipt,
          invoice,
          vendorUnlocked,
        };
      } else if (dto.status === PaymentStatus.REJECTED) {
        payment.status = PaymentStatus.REJECTED;
        payment.rejection_reason = dto.rejectionReason || 'Rejected by administrator';
        payment.verified_by = adminUser.id;
        payment.verified_at = new Date();
        if (dto.notes) {
          payment.notes = payment.notes ? `${payment.notes} | ${dto.notes}` : dto.notes;
        }

        await manager.save(BillingPayment, payment);

        await manager.save(
          BillingAuditLog,
          manager.create(BillingAuditLog, {
            tenant_id: payment.tenant_id,
            actor_id: adminUser.id,
            action: 'PAYMENT_RECONCILED_REJECTED',
            details: {
              payment_id: payment.id,
              invoice_id: payment.invoice_id,
              amount: payment.amount,
              reason: dto.rejectionReason,
            },
          }),
        );

        return {
          success: true,
          status: PaymentStatus.REJECTED,
          payment,
          vendorUnlocked: false,
        };
      } else {
        throw new BadRequestException('Status must be either VERIFIED or REJECTED');
      }
    });
  }

  /**
   * Retrieves payments for a tenant.
   */
  async getTenantPayments(tenantId: string): Promise<BillingPayment[]> {
    return await this.paymentRepo.find({
      where: { tenant_id: tenantId },
      relations: ['invoice'],
      order: { created_at: 'DESC' },
    });
  }

  /**
   * Retrieves a receipt by ID.
   */
  async getReceipt(receiptId: string, tenantId?: string): Promise<BillingReceipt> {
    const where: any = { id: receiptId };
    if (tenantId) {
      where.tenant_id = tenantId;
    }

    const receipt = await this.receiptRepo.findOne({
      where,
      relations: ['payment', 'invoice', 'tenant'],
    });

    if (!receipt) {
      throw new NotFoundException(`Receipt ${receiptId} not found.`);
    }

    return receipt;
  }
}
