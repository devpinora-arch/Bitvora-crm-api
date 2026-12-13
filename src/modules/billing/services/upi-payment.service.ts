import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as QRCode from 'qrcode';
import {
  BillingInvoice,
  BillingPaymentAttempt,
  BillingPayment,
  BillingSubscription,
} from '../entities';
import { PaymentAttemptStatus, InvoiceStatus } from '../../../common/enums';
import { IntegrationsConfigService } from '../../../config/integrations-config.service';

export interface UpiConfigInfo {
  enabled: boolean;
  mode: 'TEST' | 'PRODUCTION';
  vpa: string;
  payeeName: string;
  allowRealTestTransfer: boolean;
  testMaxAmount: number;
  manualVerificationRequired: boolean;
}

export interface DynamicUpiAttemptResult {
  attemptId: string;
  reference: string;
  upiUri: string;
  qrCodeDataUrl: string;
  amount: number;
  currency: string;
  vpa: string;
  payeeName: string;
  mode: 'TEST' | 'PRODUCTION';
  isTest: boolean;
  allowRealTestTransfer: boolean;
  invoiceId: string;
  invoiceNumber: string;
  expiresAt: Date;
  notice: string;
}

@Injectable()
export class UpiPaymentService {
  private readonly logger = new Logger(UpiPaymentService.name);

  constructor(
    @InjectRepository(BillingInvoice)
    private readonly invoiceRepo: Repository<BillingInvoice>,
    @InjectRepository(BillingPaymentAttempt)
    private readonly attemptRepo: Repository<BillingPaymentAttempt>,
    @InjectRepository(BillingPayment)
    private readonly paymentRepo: Repository<BillingPayment>,
    @InjectRepository(BillingSubscription)
    private readonly subscriptionRepo: Repository<BillingSubscription>,
    private readonly configService: ConfigService,
    private readonly integrationsConfigService: IntegrationsConfigService,
  ) {}

  /**
   * Resolves the active UPI configuration based on centralized configuration, environment settings and security rules.
   */
  getActiveUpiConfig(): UpiConfigInfo {
    const enabled = this.configService.get<boolean>('upi.enabled') ?? true;
    const mode = (this.configService.get<string>('upi.mode') || 'TEST').toUpperCase() as
      | 'TEST'
      | 'PRODUCTION';

    let vpa = '';
    let payeeName = '';
    const allowRealTestTransfer =
      this.configService.get<boolean>('upi.allowRealTestTransfer') ?? false;
    const testMaxAmount = Number(this.configService.get<number>('upi.testMaxAmount') || 2.0);
    const manualVerificationRequired =
      this.configService.get<boolean>('upi.manualVerificationRequired') ?? true;

    // First check centralized integrations config
    const centralizedUpi = this.integrationsConfigService?.getPaymentUpiConfig();
    const hasCentralizedUpi = Boolean(centralizedUpi?.id && centralizedUpi.id.includes('@'));

    if (hasCentralizedUpi && centralizedUpi) {
      vpa = centralizedUpi.id.trim();
      payeeName = (centralizedUpi.payeeName || 'Bithaven Technology Solutions').trim();
    } else if (mode === 'PRODUCTION') {
      vpa = (this.configService.get<string>('upi.productionVpa') || '').trim();
      payeeName = (
        this.configService.get<string>('upi.productionPayeeName') ||
        'Bithaven Technology Solutions'
      ).trim();

      if (!vpa || !vpa.includes('@')) {
        this.logger.error('Production UPI requested but neither centralized integrations.local.json nor UPI_PRODUCTION_VPA is configured.');
        throw new BadRequestException(
          'Production merchant UPI configuration is incomplete. Payment collection is currently disabled until merchant onboarding is verified.',
        );
      }
    } else {
      // TEST MODE fallback
      vpa = (
        this.configService.get<string>('upi.testVpa') ||
        this.configService.get<string>('payments.receivingUpiId') ||
        'bithaven.test@okhdfcbank'
      ).trim();
      payeeName = (
        this.configService.get<string>('upi.testPayeeName') ||
        'Bithaven Test Payee'
      ).trim();
    }

    return {
      enabled,
      mode,
      vpa,
      payeeName,
      allowRealTestTransfer,
      testMaxAmount,
      manualVerificationRequired,
    };
  }

  /**
   * Generates a standard, URI-encoded UPI payment URI.
   * Format:
   * upi://pay?pa=<vpa>&pn=<payee-name>&am=<amount>&cu=INR&tr=<unique-reference>&tn=<invoice-description>
   */
  buildUpiUri(params: {
    vpa: string;
    payeeName: string;
    amount: number;
    reference: string;
    description: string;
  }): string {
    const formattedAmount = params.amount.toFixed(2);
    const encodedVpa = encodeURIComponent(params.vpa);
    const encodedPn = encodeURIComponent(params.payeeName);
    const encodedTr = encodeURIComponent(params.reference);
    const encodedTn = encodeURIComponent(params.description.slice(0, 50));

    return `upi://pay?pa=${encodedVpa}&pn=${encodedPn}&am=${formattedAmount}&cu=INR&tr=${encodedTr}&tn=${encodedTn}`;
  }

  /**
   * Generates a dynamic QR code Data URL (Base64 PNG) from the UPI payment URI.
   */
  async generateQrCodeDataUrl(upiUri: string): Promise<string> {
    try {
      return await QRCode.toDataURL(upiUri, {
        errorCorrectionLevel: 'M',
        margin: 2,
        scale: 8,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
    } catch (err: any) {
      this.logger.error(`Failed to generate QR code data URL: ${err.message}`);
      throw new BadRequestException('Could not generate dynamic QR code image.');
    }
  }

  /**
   * Creates a dynamic UPI payment attempt for an invoice.
   * - Enforces tenant isolation.
   * - Revalidates payable amount strictly from backend.
   * - Tracks attempt in database.
   * - Produces QR image data URL and standard UPI deep link.
   */
  async createUpiPaymentAttempt(
    tenantId: string,
    invoiceId: string,
    options?: { isTestRequested?: boolean; testAmount?: number },
  ): Promise<DynamicUpiAttemptResult> {
    const config = this.getActiveUpiConfig();

    if (!config.enabled) {
      throw new BadRequestException('UPI payments are currently disabled by system administrator.');
    }

    // 1. Fetch invoice and verify tenant ownership
    const invoice = await this.invoiceRepo.findOne({
      where: { id: invoiceId, tenant_id: tenantId },
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice ${invoiceId} not found for this organization.`);
    }

    const isTestInvoice = Boolean(invoice.is_test || invoice.environment === 'TEST');
    const isTestMode = config.mode === 'TEST' || isTestInvoice || Boolean(options?.isTestRequested);

    let payableAmount: number;

    if (isTestInvoice || options?.isTestRequested) {
      // In test mode: allow ₹1 or ₹2 testing
      payableAmount = options?.testAmount ? Math.min(options.testAmount, config.testMaxAmount) : 1.0;
      if (payableAmount <= 0) payableAmount = 1.0;
    } else {
      // In production mode: strictly use the authoritative balance due
      payableAmount = Number(invoice.balance_due);
      if (payableAmount <= 0 || invoice.status === InvoiceStatus.PAID) {
        throw new BadRequestException('This invoice is already fully paid. No balance is due.');
      }
    }

    // Round safely to 2 decimal places
    payableAmount = Math.round(payableAmount * 100) / 100;

    // 2. Generate unique payment attempt reference
    const timestamp = Date.now();
    const randomHex = Math.random().toString(36).substring(2, 8).toUpperCase();
    const referencePrefix = isTestMode ? 'BTV-TEST' : 'BTV-INV';
    const uniqueReference = `${referencePrefix}-${invoice.invoice_number.slice(-8)}-${randomHex}`;

    // 3. Description for UPI transaction note
    const description = isTestMode
      ? `Bitvora Test Payment - ${invoice.invoice_number}`
      : `Bitvora Subscription - ${invoice.invoice_number}`;

    // 4. Construct UPI URI
    const upiUri = this.buildUpiUri({
      vpa: config.vpa,
      payeeName: config.payeeName,
      amount: payableAmount,
      reference: uniqueReference,
      description,
    });

    // 5. Generate high-resolution QR Data URL
    const qrCodeDataUrl = await this.generateQrCodeDataUrl(upiUri);

    // 6. Persist payment attempt in database
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes validity
    const attempt = this.attemptRepo.create({
      tenant_id: tenantId,
      invoice_id: invoice.id,
      provider: 'UPI_QR',
      provider_order_id: uniqueReference,
      amount: payableAmount,
      currency: 'INR',
      status: PaymentAttemptStatus.CREATED,
      checkout_url: upiUri,
      expires_at: expiresAt,
      metadata: {
        upiUri,
        vpa: config.vpa,
        payeeName: config.payeeName,
        mode: config.mode,
        isTest: isTestMode,
        allowRealTestTransfer: config.allowRealTestTransfer,
        invoiceNumber: invoice.invoice_number,
      },
    });

    const savedAttempt = await this.attemptRepo.save(attempt);

    const notice =
      'Standard UPI QR codes allow manual amount editing in some mobile banking apps. All payments require independent verification of credited funds by Bitvora administration before subscription access is activated.';

    return {
      attemptId: savedAttempt.id,
      reference: uniqueReference,
      upiUri,
      qrCodeDataUrl,
      amount: payableAmount,
      currency: 'INR',
      vpa: config.vpa,
      payeeName: config.payeeName,
      mode: config.mode,
      isTest: isTestMode,
      allowRealTestTransfer: isTestMode ? config.allowRealTestTransfer : true,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoice_number,
      expiresAt,
      notice,
    };
  }

  /**
   * Creates an isolated test invoice for testing low-value transactions (₹1.00 or ₹2.00)
   * without altering the vendor's real ₹660 production subscription invoice.
   */
  async createIsolatedTestInvoice(tenantId: string, amount: number = 1.0): Promise<BillingInvoice> {
    const config = this.getActiveUpiConfig();
    const safeAmount = Math.max(1.0, Math.min(amount, config.testMaxAmount || 2.0));

    const timestamp = Date.now();
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const invoiceNumber = `TEST-${new Date().getFullYear()}-${randomSuffix}`;

    const now = new Date();
    const monthEnd = new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59));

    const testInvoice = this.invoiceRepo.create({
      tenant_id: tenantId,
      invoice_number: invoiceNumber,
      billing_period_start: now,
      billing_period_end: monthEnd,
      due_date: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
      subtotal: safeAmount,
      tax_amount: 0.0,
      late_penalty: 0.0,
      total_amount: safeAmount,
      paid_amount: 0.0,
      balance_due: safeAmount,
      status: InvoiceStatus.ISSUED,
      is_overdue: false,
      penalty_applied: false,
      is_test: true,
      environment: 'TEST',
    });

    return await this.invoiceRepo.save(testInvoice);
  }
}
