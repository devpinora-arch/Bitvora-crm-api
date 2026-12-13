import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  Res,
  Headers,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import {
  BillingService,
  PaymentsService,
  WebhookService,
  ReconciliationService,
  VendorBillingAccessService,
} from './services';
import { YoupiPaymentProvider } from './providers/youpi-payment.provider';
import {
  CreateCheckoutDto,
  SubmitManualPaymentDto,
  ReconcilePaymentDto,
  BillingFilterDto,
} from './dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Public } from '../../common/decorators/public.decorator';
import { SkipBillingCheck } from '../../common/decorators/skip-billing-check.decorator';

@ApiTags('Billing')
@Controller('billing')
@UseGuards(PermissionsGuard)
export class BillingController {
  constructor(
    private readonly billingService: BillingService,
    private readonly paymentsService: PaymentsService,
    private readonly webhookService: WebhookService,
    private readonly reconciliationService: ReconciliationService,
    private readonly accessService: VendorBillingAccessService,
    private readonly youpiProvider: YoupiPaymentProvider,
    private readonly configService: ConfigService,
  ) {}

  // ==========================================
  // VENDOR BILLING ENDPOINTS
  // ==========================================

  @Get('access')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Evaluate vendor-wide billing access and restriction status for current user' })
  async getAccessStatus(@CurrentUser() user: any, @CurrentTenant() tenantId: string) {
    return this.accessService.evaluateAccess(user.id, tenantId);
  }

  @Get('provider-config')
  @SkipBillingCheck()
  @ApiOperation({ summary: 'Get payment provider feature flag and receiving account details' })
  getProviderConfig() {
    return {
      youpiEnabled: this.configService.get<boolean>('payments.youpiEnabled') ?? false,
      youpiMode: this.configService.get<string>('payments.youpiMode') || 'sandbox',
      receivingUpiId: this.configService.get<string>('payments.receivingUpiId') || 'pinora@upi',
      receivingAccountName:
        this.configService.get<string>('payments.receivingAccountName') || 'Pinora Technologies Pvt Ltd',
      receivingBankAccount:
        this.configService.get<string>('payments.receivingBankAccount') || '918273645019',
      receivingBankIfsc:
        this.configService.get<string>('payments.receivingBankIfsc') || 'HDFC0000123',
    };
  }

  @Get('summary')
  @SkipBillingCheck()
  @RequirePermissions('billing.view')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get vendor billing summary, subscription status, and pending balance' })
  async getSummary(@CurrentTenant() tenantId: string) {
    return this.billingService.getBillingSummary(tenantId);
  }

  @Get('invoices')
  @SkipBillingCheck()
  @RequirePermissions('billing.view')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List all invoices for current vendor organization' })
  async getInvoices(@CurrentTenant() tenantId: string) {
    return this.billingService.getInvoices(tenantId);
  }

  @Get('invoices/:id')
  @SkipBillingCheck()
  @RequirePermissions('billing.view')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get invoice details by ID' })
  async getInvoiceById(@CurrentTenant() tenantId: string, @Param('id') invoiceId: string) {
    return this.billingService.getInvoiceById(invoiceId, tenantId);
  }

  @Post('checkout')
  @SkipBillingCheck()
  @RequirePermissions('billing.pay')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Initiate YouPI-PG UPI checkout session for invoice' })
  async createCheckout(
    @CurrentTenant() tenantId: string,
    @Body() dto: CreateCheckoutDto,
    @CurrentUser() user: any,
  ) {
    return this.paymentsService.createPaymentAttempt(tenantId, dto.invoiceId, user);
  }

  @Post('manual-payment')
  @SkipBillingCheck()
  @RequirePermissions('billing.pay')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Submit manual UPI or bank transfer payment for verification' })
  async submitManualPayment(
    @CurrentTenant() tenantId: string,
    @Body() dto: SubmitManualPaymentDto,
    @CurrentUser() user: any,
  ) {
    return this.paymentsService.submitManualPayment(tenantId, dto, user);
  }

  @Get('receipts/:id')
  @SkipBillingCheck()
  @RequirePermissions('billing.view')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get official payment receipt by ID' })
  async getReceipt(@CurrentTenant() tenantId: string, @Param('id') receiptId: string) {
    return this.paymentsService.getReceipt(receiptId, tenantId);
  }

  // ==========================================
  // WEBHOOK ENDPOINT
  // ==========================================

  @Post('webhook')
  @Public()
  @SkipBillingCheck()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'YouPI-PG signed webhook endpoint' })
  async handleWebhook(
    @Req() req: any,
    @Headers('x-gateway-signature') signature: string,
    @Headers() headers: Record<string, string>,
  ) {
    // If rawBody is enabled via NestFactory { rawBody: true }, use req.rawBody
    let rawBodyStr = '';
    if (req.rawBody) {
      rawBodyStr = req.rawBody.toString('utf8');
    } else if (typeof req.body === 'string') {
      rawBodyStr = req.body;
    } else {
      rawBodyStr = JSON.stringify(req.body);
    }

    if (!signature) {
      throw new BadRequestException('Missing X-Gateway-Signature header');
    }

    return this.webhookService.handleYoupiWebhook(rawBodyStr, signature, headers);
  }

  // ==========================================
  // PLATFORM SUPER ADMIN RECONCILIATION
  // ==========================================

  @Get('admin/payments')
  @RequirePermissions('billing.reconcile')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Platform Super Admin list of vendor payments with pagination' })
  async listAdminPayments(@Query() query: BillingFilterDto) {
    return this.reconciliationService.listPayments(query);
  }

  @Get('admin/kpis')
  @RequirePermissions('billing.reconcile')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Platform Super Admin reconciliation KPIs' })
  async getAdminKpis() {
    return this.reconciliationService.getReconciliationKpis();
  }

  @Post('admin/reconcile/:id')
  @RequirePermissions('billing.reconcile')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Platform Super Admin verify or reject vendor payment' })
  async reconcilePayment(
    @Param('id') paymentId: string,
    @Body() dto: ReconcilePaymentDto,
    @CurrentUser() adminUser: any,
  ) {
    return this.paymentsService.reconcilePayment(paymentId, adminUser, dto);
  }

  @Get('admin/export-csv')
  @RequirePermissions('billing.reconcile')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Export filtered vendor payments to Excel/CSV format' })
  async exportCsv(@Query() query: BillingFilterDto, @Res() res: Response) {
    const csvData = await this.reconciliationService.exportPaymentsToCsv(query);
    const filename = `vendor-payments-${new Date().toISOString().slice(0, 10)}.csv`;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(csvData);
  }

  @Post('admin/apply-penalties')
  @RequirePermissions('billing.reconcile')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Apply overdue penalties to invoices past grace date' })
  async applyPenalties() {
    return this.billingService.applyOverduePenalties();
  }

  @Get('admin/provider-health')
  @RequirePermissions('billing.reconcile')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Check YouPI-PG Gateway connectivity and health' })
  async checkProviderHealth() {
    return this.youpiProvider.healthCheck();
  }

  @Get('admin/vendors/:vendorId/payment-history')
  @RequirePermissions('billing.reconcile')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Platform Super Admin: Get per-vendor complete payment history & summary' })
  async getVendorPaymentHistory(
    @Param('vendorId') vendorId: string,
    @Query() query: any,
  ) {
    return this.reconciliationService.getVendorPaymentHistory(vendorId, query);
  }

  @Get('admin/vendor-payments/:paymentId')
  @RequirePermissions('billing.reconcile')
  @SkipBillingCheck()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Platform Super Admin: Get vendor payment details, audit timeline, and breakdown' })
  async getPaymentDetails(
    @Param('paymentId') paymentId: string,
  ) {
    return this.reconciliationService.getPaymentDetails(paymentId);
  }
}
