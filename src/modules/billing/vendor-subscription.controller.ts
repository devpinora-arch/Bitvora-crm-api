import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiConsumes } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import {
  BillingService,
  PaymentsService,
  ReconciliationService,
  VendorBillingAccessService,
  UpiPaymentService,
} from './services';
import {
  BillingSubscription,
  BillingInvoice,
  BillingPayment,
  BillingReceipt,
} from './entities';
import { Tenant } from '../tenants/entities/tenant.entity';
import { SubmitManualPaymentDto } from './dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { SkipBillingCheck } from '../../common/decorators/skip-billing-check.decorator';
import { RoleCode, SubscriptionStatus, InvoiceStatus } from '../../common/enums';

@ApiTags('Vendor Subscription')
@Controller('subscription')
@UseGuards(PermissionsGuard)
export class VendorSubscriptionController {
  constructor(
    private readonly billingService: BillingService,
    private readonly paymentsService: PaymentsService,
    private readonly reconciliationService: ReconciliationService,
    private readonly accessService: VendorBillingAccessService,
    private readonly upiPaymentService: UpiPaymentService,
    private readonly configService: ConfigService,
    @InjectRepository(BillingSubscription)
    private readonly subscriptionRepo: Repository<BillingSubscription>,
    @InjectRepository(BillingInvoice)
    private readonly invoiceRepo: Repository<BillingInvoice>,
    @InjectRepository(BillingPayment)
    private readonly paymentRepo: Repository<BillingPayment>,
    @InjectRepository(BillingReceipt)
    private readonly receiptRepo: Repository<BillingReceipt>,
    @InjectRepository(Tenant)
    private readonly tenantRepo: Repository<Tenant>,
  ) {}

  /**
   * Helper to ensure the caller is strictly the authenticated direct Vendor Admin.
   * Mapped staff (TENANT_MEMBER, USER), Account Managers, and Platform Super Admins
   * are explicitly rejected with HTTP 403 Forbidden.
   */
  private assertDirectVendorAdmin(user: any): void {
    const isSuperAdmin = Boolean(user.roles?.includes(RoleCode.SUPER_ADMIN));
    const isTenantAdmin = Boolean(user.roles?.includes(RoleCode.TENANT_ADMIN));
    const hasTenantId = Boolean(user.tenantId);

    if (isSuperAdmin || !isTenantAdmin || !hasTenantId) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        message: 'Access restricted: Only authenticated direct Vendor Administrators can access this subscription module.',
      });
    }
  }

  @Get('dashboard')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get direct vendor subscription dashboard, current plan, active invoice & summary' })
  async getDashboard(
    @CurrentUser() user: any,
    @CurrentTenant() tenantId: string,
  ) {
    this.assertDirectVendorAdmin(user);

    // 1. Fetch vendor tenant details
    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (!tenant) {
      throw new NotFoundException(`Vendor organization not found`);
    }

    // 2. Fetch or initialize subscription
    const subscription = await this.billingService.getOrCreateSubscription(tenantId);

    // 3. Evaluate active access state
    const access = await this.accessService.evaluateAccess(user.id, tenantId);

    // 4. Fetch all invoices for tenant to determine active/latest invoice & balances
    const invoices = await this.invoiceRepo.find({
      where: { tenant_id: tenantId },
      relations: ['items'],
      order: { created_at: 'DESC' },
    });

    const unpaidInvoices = invoices.filter((inv) => Number(inv.balance_due) > 0);
    // Active invoice: oldest unpaid invoice first (to settle chronological debt), or latest invoice
    const activeInvoice = unpaidInvoices.length > 0 ? unpaidInvoices[unpaidInvoices.length - 1] : invoices[0] || null;

    // 5. Check if latest invoice has a verified receipt
    let latestReceipt: BillingReceipt | null = null;
    if (activeInvoice && (activeInvoice.status === InvoiceStatus.PAID || Number(activeInvoice.paid_amount) > 0)) {
      latestReceipt = await this.receiptRepo.findOne({
        where: { invoice_id: activeInvoice.id },
        order: { created_at: 'DESC' },
      });
    }

    // 6. Calculate total outstanding balance across all invoices
    const totalOutstanding = unpaidInvoices.reduce(
      (sum, inv) => sum + Number(inv.balance_due),
      0,
    );

    // 7. Format current billing month (Asia/Kolkata context)
    const now = new Date();
    const billingPeriod = activeInvoice
      ? {
          start: activeInvoice.billing_period_start,
          end: activeInvoice.billing_period_end,
          monthName: new Date(activeInvoice.billing_period_start).toLocaleDateString('en-IN', {
            month: 'long',
            year: 'numeric',
          }),
        }
      : {
          start: subscription.current_period_start || now,
          end: subscription.current_period_end || now,
          monthName: now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
        };

    // 8. Payment status according to existing backend rules
    let currentPaymentStatus = 'PENDING';
    if (tenant.status !== 'ACTIVE') {
      currentPaymentStatus = 'SUSPENDED';
    } else if (subscription.status === SubscriptionStatus.TRIALING) {
      currentPaymentStatus = 'TRIAL';
    } else if (activeInvoice) {
      if (activeInvoice.status === InvoiceStatus.PAID || Number(activeInvoice.balance_due) <= 0) {
        currentPaymentStatus = 'PAID';
      } else if (activeInvoice.status === InvoiceStatus.PARTIALLY_PAID || Number(activeInvoice.paid_amount) > 0) {
        currentPaymentStatus = 'PARTIALLY_PAID';
      } else if (activeInvoice.status === InvoiceStatus.OVERDUE || activeInvoice.is_overdue || access.accessState === 'PAYMENT_OVERDUE') {
        currentPaymentStatus = 'OVERDUE';
      } else {
        currentPaymentStatus = 'PENDING';
      }
    } else if (subscription.is_grandfathered) {
      currentPaymentStatus = 'PAID';
    }

    const baseAmount = Number(subscription.base_amount || 660);
    const taxPercentage = Number(subscription.tax_percentage || 18);

    return {
      vendor: {
        id: tenant.id,
        businessName: tenant.business_name,
        vendorCode: tenant.vendor_code,
        businessEmail: tenant.business_email,
        businessPhone: tenant.business_phone,
        status: tenant.status,
      },
      subscription: {
        id: subscription.id,
        planCode: subscription.plan_code || 'PRO_MONTHLY',
        planName: subscription.plan_code === 'PRO_MONTHLY' ? 'Pinora Pro' : subscription.plan_code,
        baseAmount,
        taxPercentage,
        status: subscription.status,
        isGrandfathered: subscription.is_grandfathered,
        trialStartsAt: subscription.trial_starts_at,
        trialEndsAt: subscription.trial_ends_at,
        currentPeriodStart: subscription.current_period_start,
        currentPeriodEnd: subscription.current_period_end,
      },
      billingMonth: billingPeriod.monthName,
      billingPeriodStart: billingPeriod.start,
      billingPeriodEnd: billingPeriod.end,
      currentPaymentStatus,
      accessState: access.accessState,
      canAccessCrm: access.canAccessCrm,
      isGracePeriod: access.isGracePeriod,
      gracePeriodDaysRemaining: access.gracePeriodDaysRemaining,
      totalOutstanding: Math.round(totalOutstanding * 100) / 100,
      hasActiveInvoice: Boolean(activeInvoice),
      activeInvoice: activeInvoice
        ? {
            id: activeInvoice.id,
            invoiceNumber: activeInvoice.invoice_number,
            issueDate: activeInvoice.created_at,
            billingPeriodStart: activeInvoice.billing_period_start,
            billingPeriodEnd: activeInvoice.billing_period_end,
            dueDate: activeInvoice.due_date,
            subtotal: Number(activeInvoice.subtotal),
            taxAmount: Number(activeInvoice.tax_amount),
            latePenalty: Number(activeInvoice.late_penalty),
            totalAmount: Number(activeInvoice.total_amount),
            paidAmount: Number(activeInvoice.paid_amount),
            balanceDue: Number(activeInvoice.balance_due),
            status: activeInvoice.status,
            isOverdue: activeInvoice.is_overdue,
            penaltyApplied: activeInvoice.penalty_applied,
            items: activeInvoice.items || [],
            latestReceiptId: latestReceipt?.id || null,
            latestReceiptNumber: latestReceipt?.receipt_number || null,
          }
        : null,
      canMakePayment: Boolean(
        activeInvoice &&
        Number(activeInvoice.balance_due) > 0 &&
        tenant.status === 'ACTIVE',
      ),
      receivingConfig: {
        youpiEnabled: this.configService.get<boolean>('payments.youpiEnabled') ?? false,
        youpiMode: this.configService.get<string>('payments.youpiMode') || 'sandbox',
        receivingUpiId: this.upiPaymentService.getActiveUpiConfig().vpa,
        receivingAccountName: this.upiPaymentService.getActiveUpiConfig().payeeName,
        receivingBankAccount:
          this.configService.get<string>('payments.receivingBankAccount') || '918273645019',
        receivingBankIfsc:
          this.configService.get<string>('payments.receivingBankIfsc') || 'HDFC0000123',
        upi: {
          enabled: this.upiPaymentService.getActiveUpiConfig().enabled,
          mode: this.upiPaymentService.getActiveUpiConfig().mode,
          vpa: this.upiPaymentService.getActiveUpiConfig().vpa,
          payeeName: this.upiPaymentService.getActiveUpiConfig().payeeName,
          allowRealTestTransfer: this.upiPaymentService.getActiveUpiConfig().allowRealTestTransfer,
          testMaxAmount: this.upiPaymentService.getActiveUpiConfig().testMaxAmount,
          isTestMode: this.upiPaymentService.getActiveUpiConfig().mode === 'TEST',
        },
      },
    };
  }

  @Post('payments/upi-attempt')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Generate dynamic UPI payment QR code and payment URI' })
  async createUpiAttempt(
    @CurrentUser() user: any,
    @CurrentTenant() tenantId: string,
    @Body() body: { invoiceId: string; isTest?: boolean; testAmount?: number },
  ) {
    this.assertDirectVendorAdmin(user);
    if (!body?.invoiceId) {
      throw new BadRequestException('invoiceId is required to generate payment attempt.');
    }
    return this.upiPaymentService.createUpiPaymentAttempt(tenantId, body.invoiceId, {
      isTestRequested: body.isTest,
      testAmount: body.testAmount,
    });
  }

  @Post('payments/create-test-invoice')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create isolated test invoice (₹1 or ₹2) for UPI testing' })
  async createTestInvoice(
    @CurrentUser() user: any,
    @CurrentTenant() tenantId: string,
    @Body() body: { amount?: number },
  ) {
    this.assertDirectVendorAdmin(user);
    const upiConfig = this.upiPaymentService.getActiveUpiConfig();
    if (upiConfig.mode !== 'TEST') {
      throw new ForbiddenException('Test invoices can only be generated in TEST mode.');
    }
    return this.upiPaymentService.createIsolatedTestInvoice(tenantId, body?.amount || 1.0);
  }

  @Get('payment-history')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get direct vendor server-side paginated payment and invoice history (10 rows/page)' })
  async getPaymentHistory(
    @CurrentUser() user: any,
    @CurrentTenant() tenantId: string,
    @Query() query: any,
  ) {
    this.assertDirectVendorAdmin(user);

    // Reuse authoritative reconciliationService.getVendorPaymentHistory
    // Enforcing tenant isolation with authenticated user.tenantId
    return this.reconciliationService.getVendorPaymentHistory(tenantId, query);
  }

  @Get('invoices/:id')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get direct vendor invoice details with itemized breakdown and verification timeline' })
  async getInvoiceDetails(
    @Param('id') invoiceId: string,
    @CurrentUser() user: any,
    @CurrentTenant() tenantId: string,
  ) {
    this.assertDirectVendorAdmin(user);

    // Enforce tenant isolation: query with tenantId
    const invoice = await this.billingService.getInvoiceById(invoiceId, tenantId);

    // Fetch linked verified payments and receipts
    const payments = await this.paymentRepo.find({
      where: { invoice_id: invoice.id },
      relations: ['verifier'],
      order: { payment_date: 'ASC' },
    });
    const receipt = await this.receiptRepo.findOne({
      where: { invoice_id: invoice.id },
      order: { created_at: 'DESC' },
    });

    return {
      invoice,
      payments: payments.map((p) => ({
        id: p.id,
        paymentDate: p.payment_date,
        paymentMethod: p.payment_method,
        referenceNumber: p.reference_number,
        amount: Number(p.amount),
        submittedAmount: Number(p.submitted_amount || p.amount),
        verifiedAmount: p.verified_amount ? Number(p.verified_amount) : null,
        environment: p.payment_environment,
        receivingVpa: p.receiving_vpa_reference,
        hasProof: Boolean(p.payment_proof_reference),
        status: p.status,
        verifiedAt: p.verified_at,
        verifiedBy: p.verifier
          ? `${p.verifier.first_name || ''} ${p.verifier.last_name || ''}`.trim()
          : null,
        rejectionReason: p.rejection_reason,
      })),
      receipt,
    };
  }

  @Post('payments/submit')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Submit manual payment reference and proof for authorized admin verification' })
  async submitPayment(
    @CurrentUser() user: any,
    @CurrentTenant() tenantId: string,
    @Body() dto: SubmitManualPaymentDto,
  ) {
    this.assertDirectVendorAdmin(user);
    this.accessService.invalidateCache(tenantId);
    return this.paymentsService.submitManualPayment(tenantId, dto, user);
  }

  @Post('manual-payment')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Submit manual payment reference and proof (backward-compatible alias)' })
  async submitManualPayment(
    @CurrentUser() user: any,
    @CurrentTenant() tenantId: string,
    @Body() dto: SubmitManualPaymentDto,
  ) {
    return this.submitPayment(user, tenantId, dto);
  }

  @Post('payments/upload-proof')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
      fileFilter: (req, file, cb) => {
        const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
        if (!allowedMimes.includes(file.mimetype)) {
          return cb(
            new BadRequestException(
              'Invalid file format. Only JPEG, PNG, WEBP, and PDF files under 5MB are permitted.',
            ),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  @ApiOperation({ summary: 'Upload private payment proof screenshot / attachment' })
  async uploadPaymentProof(
    @CurrentUser() user: any,
    @CurrentTenant() tenantId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    this.assertDirectVendorAdmin(user);
    if (!file) {
      throw new BadRequestException('No payment proof file was uploaded.');
    }

    const uploadDir = path.join(process.cwd(), 'uploads', 'payment-proofs');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    const safeFilename = `${crypto.randomUUID()}${ext}`;
    const targetPath = path.join(uploadDir, safeFilename);

    fs.writeFileSync(targetPath, file.buffer);

    return {
      success: true,
      proofReference: safeFilename,
      originalName: file.originalname,
      size: file.size,
    };
  }

  @Get('payments/:id/proof')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Securely stream payment proof attachment for vendor' })
  async getPaymentProof(
    @Param('id') paymentId: string,
    @CurrentUser() user: any,
    @CurrentTenant() tenantId: string,
    @Res() res: Response,
  ) {
    this.assertDirectVendorAdmin(user);
    const payment = await this.paymentRepo.findOne({
      where: { id: paymentId, tenant_id: tenantId },
    });

    if (!payment || !payment.payment_proof_reference) {
      throw new NotFoundException('Payment proof file not found.');
    }

    const uploadDir = path.join(process.cwd(), 'uploads', 'payment-proofs');
    const filePath = path.join(uploadDir, payment.payment_proof_reference);

    if (!fs.existsSync(filePath)) {
      throw new NotFoundException('Payment proof file not found on storage.');
    }

    res.sendFile(filePath);
  }
}
