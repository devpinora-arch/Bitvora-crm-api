import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  BillingPlan,
  BillingSubscription,
  BillingInvoice,
  BillingInvoiceItem,
  BillingPayment,
  BillingPaymentAttempt,
  BillingPaymentAllocation,
  BillingReceipt,
  BillingProviderEvent,
  BillingAuditLog,
  BillingEmailLog,
} from './entities';
import { Tenant } from '../tenants/entities/tenant.entity';
import { User } from '../users/entities/user.entity';
import {
  BillingService,
  PaymentsService,
  WebhookService,
  ReconciliationService,
  VendorBillingAccessService,
  InvoiceDocumentService,
  BillingEmailService,
  UpiPaymentService,
} from './services';
import { YoupiPaymentProvider } from './providers/youpi-payment.provider';
import { BillingController } from './billing.controller';
import { InvoicesController } from './invoices.controller';
import { ReceiptsController } from './receipts.controller';
import { AdminBillingController } from './admin-billing.controller';
import { VendorSubscriptionController } from './vendor-subscription.controller';
import { BillingOverdueGuard } from '../../common/guards/billing-overdue.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      BillingPlan,
      BillingSubscription,
      BillingInvoice,
      BillingInvoiceItem,
      BillingPayment,
      BillingPaymentAttempt,
      BillingPaymentAllocation,
      BillingReceipt,
      BillingProviderEvent,
      BillingAuditLog,
      BillingEmailLog,
      Tenant,
      User,
    ]),
  ],
  controllers: [
    BillingController,
    InvoicesController,
    ReceiptsController,
    AdminBillingController,
    VendorSubscriptionController,
  ],
  providers: [
    BillingService,
    PaymentsService,
    WebhookService,
    ReconciliationService,
    VendorBillingAccessService,
    InvoiceDocumentService,
    BillingEmailService,
    UpiPaymentService,
    YoupiPaymentProvider,
    BillingOverdueGuard,
  ],
  exports: [
    BillingService,
    PaymentsService,
    ReconciliationService,
    VendorBillingAccessService,
    InvoiceDocumentService,
    BillingEmailService,
    UpiPaymentService,
    BillingOverdueGuard,
    YoupiPaymentProvider,
  ],
})
export class BillingModule {}
