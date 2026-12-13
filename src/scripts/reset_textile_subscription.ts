import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import { User } from '../modules/users/entities/user.entity';
import { Tenant } from '../modules/tenants/entities/tenant.entity';
import {
  BillingSubscription,
  BillingInvoice,
  BillingInvoiceItem,
  BillingPayment,
  BillingPaymentAllocation,
  BillingPaymentAttempt,
  BillingReceipt,
  BillingAuditLog,
} from '../modules/billing/entities';
import { VendorBillingAccessService } from '../modules/billing/services/vendor-billing-access.service';
import { SubscriptionStatus, InvoiceStatus, RoleCode } from '../common/enums';

async function resetTextileSubscription() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const dataSource = app.get(DataSource);
  const billingAccessService = app.get(VendorBillingAccessService);

  const targetEmail = 'textile@gmail.com';
  console.log(`\n======================================================`);
  console.log(`Phase 1 & 2: Locating & Protecting Target Vendor: ${targetEmail}`);
  console.log(`======================================================\n`);

  // 1. Locate user record and verify roles
  const user = await dataSource.getRepository(User).findOne({
    where: { email: targetEmail },
    relations: ['user_roles', 'user_roles.role', 'tenant'],
  });

  if (!user) {
    throw new Error(`User ${targetEmail} not found in database!`);
  }

  const isTenantAdmin = user.user_roles?.some((ur) => ur.role?.code === RoleCode.TENANT_ADMIN);
  const isSuperAdmin = user.user_roles?.some((ur) => ur.role?.code === RoleCode.SUPER_ADMIN);

  console.log(`Found User:`, {
    id: user.id,
    email: user.email,
    tenant_id: user.tenant_id,
    roles: user.user_roles?.map((ur) => ur.role?.code),
    isTenantAdmin,
    isSuperAdmin,
  });

  if (!isTenantAdmin || isSuperAdmin) {
    throw new Error(`MISMATCH: User ${targetEmail} is NOT a direct Vendor Admin!`);
  }

  if (!user.tenant_id) {
    throw new Error(`User ${targetEmail} is not associated with any tenant!`);
  }

  const tenantId = user.tenant_id;
  const tenant = await dataSource.getRepository(Tenant).findOne({ where: { id: tenantId } });

  console.log(`Tenant Details:`, {
    id: tenant?.id,
    business_name: tenant?.business_name,
    vendor_code: tenant?.vendor_code,
    status: tenant?.status,
  });

  // 2. Export existing records for backup
  const existingSub = await dataSource.getRepository(BillingSubscription).findOne({ where: { tenant_id: tenantId } });
  const existingInvoices = await dataSource.getRepository(BillingInvoice).find({ where: { tenant_id: tenantId }, relations: ['items'] });
  const existingPayments = await dataSource.getRepository(BillingPayment).find({ where: { tenant_id: tenantId } });
  const existingAttempts = await dataSource.getRepository(BillingPaymentAttempt).find({ where: { tenant_id: tenantId } });
  const existingReceipts = await dataSource.getRepository(BillingReceipt).find({ where: { tenant_id: tenantId } });

  const backupData = {
    exportedAt: new Date().toISOString(),
    user: { id: user.id, email: user.email, tenant_id: tenantId },
    tenant,
    subscription: existingSub,
    invoices: existingInvoices,
    payments: existingPayments,
    attempts: existingAttempts,
    receipts: existingReceipts,
  };

  const backupDir = path.join(process.cwd(), 'backups');
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }
  const backupFilePath = path.join(backupDir, `textile_backup_${Date.now()}.json`);
  fs.writeFileSync(backupFilePath, JSON.stringify(backupData, null, 2), 'utf-8');
  console.log(`Backup snapshot saved to: ${backupFilePath}`);

  console.log(`\n======================================================`);
  console.log(`Phase 3 & 4: Resetting Test Vendor to PAYMENT_PENDING`);
  console.log(`======================================================\n`);

  await dataSource.transaction(async (manager) => {
    // 3. Clear only test records for THIS tenant
    if (existingPayments.length > 0) {
      console.log(`Cleaning ${existingPayments.length} existing payment records for tenant ${tenantId}...`);
      for (const p of existingPayments) {
        await manager.delete(BillingPaymentAllocation, { payment_id: p.id });
        await manager.delete(BillingReceipt, { payment_id: p.id });
        await manager.delete(BillingPayment, { id: p.id });
      }
    }

    if (existingAttempts.length > 0) {
      console.log(`Cleaning ${existingAttempts.length} existing payment attempts for tenant ${tenantId}...`);
      await manager.delete(BillingPaymentAttempt, { tenant_id: tenantId });
    }

    if (existingInvoices.length > 0) {
      console.log(`Cleaning ${existingInvoices.length} existing invoice items and invoices for tenant ${tenantId}...`);
      for (const inv of existingInvoices) {
        await manager.delete(BillingInvoiceItem, { invoice_id: inv.id });
        await manager.delete(BillingInvoice, { id: inv.id });
      }
    }

    // 4. Create or update BillingSubscription: PRO_MONTHLY, base 660, tax 18, status OVERDUE, no trial, no grandfathering
    const periodStart = new Date('2026-10-01T00:00:00.000Z');
    const periodEnd = new Date('2026-10-31T23:59:59.999Z');
    const dueDate = new Date('2026-10-05T23:59:59.999Z');

    let sub = await manager.findOne(BillingSubscription, { where: { tenant_id: tenantId } });
    if (!sub) {
      sub = manager.create(BillingSubscription, {
        tenant_id: tenantId,
        plan_code: 'PRO_MONTHLY',
        base_amount: 660.00,
        tax_percentage: 18.00,
        status: SubscriptionStatus.OVERDUE,
        trial_starts_at: null,
        trial_ends_at: null,
        current_period_start: periodStart,
        current_period_end: periodEnd,
        is_grandfathered: false,
      });
    } else {
      sub.plan_code = 'PRO_MONTHLY';
      sub.base_amount = 660.00;
      sub.tax_percentage = 18.00;
      sub.status = SubscriptionStatus.OVERDUE;
      sub.trial_starts_at = null;
      sub.trial_ends_at = null;
      sub.current_period_start = periodStart;
      sub.current_period_end = periodEnd;
      sub.is_grandfathered = false;
    }
    await manager.save(BillingSubscription, sub);
    console.log(`Subscription updated:`, {
      plan: sub.plan_code,
      status: sub.status,
      base_amount: sub.base_amount,
      is_grandfathered: sub.is_grandfathered,
    });

    // 5. Generate fresh unpaid subscription test invoice
    // Sequential invoice number
    const count = await manager.count(BillingInvoice);
    const invoiceNumber = `PIN-202610-${String(count + 1).padStart(4, '0')}`;

    const subtotal = 660.00;
    const taxAmount = 118.80;
    const totalAmount = 778.80;

    const newInvoice = manager.create(BillingInvoice, {
      invoice_number: invoiceNumber,
      tenant_id: tenantId,
      billing_period_start: periodStart,
      billing_period_end: periodEnd,
      due_date: dueDate,
      subtotal,
      tax_amount: taxAmount,
      late_penalty: 0,
      total_amount: totalAmount,
      paid_amount: 0,
      balance_due: totalAmount,
      status: InvoiceStatus.ISSUED,
      is_overdue: true,
      penalty_applied: false,
      is_test: false,
    });
    const savedInvoice = await manager.save(BillingInvoice, newInvoice);

    const item = manager.create(BillingInvoiceItem, {
      invoice_id: savedInvoice.id,
      description: 'Bitvora Pro Monthly Subscription (2026-10)',
      quantity: 1,
      unit_price: subtotal,
      amount: subtotal,
      is_prorated: false,
    });
    await manager.save(BillingInvoiceItem, item);

    // Audit log
    await manager.save(
      BillingAuditLog,
      manager.create(BillingAuditLog, {
        tenant_id: tenantId,
        actor_id: user.id,
        action: 'SUBSCRIPTION_RESET_PAYMENT_PENDING',
        details: {
          invoice_id: savedInvoice.id,
          invoice_number: invoiceNumber,
          total_amount: totalAmount,
          subscription_status: SubscriptionStatus.OVERDUE,
        },
      }),
    );

    console.log(`Fresh Unpaid Invoice Created:`, {
      id: savedInvoice.id,
      number: savedInvoice.invoice_number,
      subtotal: savedInvoice.subtotal,
      tax: savedInvoice.tax_amount,
      total: savedInvoice.total_amount,
      balance_due: savedInvoice.balance_due,
      status: savedInvoice.status,
      is_overdue: savedInvoice.is_overdue,
    });
  });

  // 6. Invalidate access cache and evaluate
  billingAccessService.invalidateCache(tenantId);
  const access = await billingAccessService.evaluateAccess(user.id, tenantId);

  console.log(`\n======================================================`);
  console.log(`Billing Access Evaluation for ${user.email}:`);
  console.log(`======================================================`);
  console.log(`- canAccessCrm:`, access.canAccessCrm, access.canAccessCrm === false ? '✅ RESTRICTED AS REQUIRED' : '❌ FAILED');
  console.log(`- accessState:`, access.accessState);
  console.log(`- reasonCode:`, access.reasonCode);
  console.log(`- outstandingAmount: ₹${access.outstandingAmount}`);
  console.log(`- canViewBilling:`, access.canViewBilling);
  console.log(`- canSubmitPayment:`, access.canSubmitPayment);
  console.log(`- activeInvoice:`, access.activeInvoice?.invoiceNumber, `₹${access.activeInvoice?.balanceDue}`);

  await app.close();
}

resetTextileSubscription()
  .then(() => {
    console.log('\n[SUCCESS] Reset completed successfully.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n[ERROR]', err);
    process.exit(1);
  });
