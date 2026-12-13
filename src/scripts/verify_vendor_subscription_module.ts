import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import { TenantsService } from '../modules/tenants/tenants.service';
import { TeamMembersService } from '../modules/team-members/team-members.service';
import { AuthService } from '../modules/auth/auth.service';
import { BillingService } from '../modules/billing/services/billing.service';
import { PaymentsService } from '../modules/billing/services/payments.service';
import { ReconciliationService } from '../modules/billing/services/reconciliation.service';
import { InvoiceDocumentService } from '../modules/billing/services/invoice-document.service';
import { VendorSubscriptionController } from '../modules/billing/vendor-subscription.controller';
import { InvoicesController } from '../modules/billing/invoices.controller';
import { ReceiptsController } from '../modules/billing/receipts.controller';
import { Tenant } from '../modules/tenants/entities/tenant.entity';
import { User } from '../modules/users/entities/user.entity';
import { BillingInvoice, BillingSubscription, BillingPayment, BillingReceipt } from '../modules/billing/entities';
import { RoleCode, TenantStatus, InvoiceStatus, SubscriptionStatus, PaymentMethod, PaymentStatus } from '../common/enums';
import { TeamMemberRole, TeamMemberStatus } from '../modules/team-members/dto/create-team-member.dto';
import { ForbiddenException, NotFoundException } from '@nestjs/common';

async function main() {
  console.log('======================================================================');
  console.log('BITVORA (PINORA) VENDOR SUBSCRIPTION MODULE – END-TO-END VERIFICATION');
  console.log('======================================================================\n');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const dataSource = app.get(DataSource);
  const tenantsService = app.get(TenantsService);
  const teamMembersService = app.get(TeamMembersService);
  const authService = app.get(AuthService);
  const billingService = app.get(BillingService);
  const paymentsService = app.get(PaymentsService);
  const reconciliationService = app.get(ReconciliationService);
  const invoiceDocService = app.get(InvoiceDocumentService);

  const vendorSubController = app.get(VendorSubscriptionController);
  const invoicesController = app.get(InvoicesController);
  const receiptsController = app.get(ReceiptsController);

  const passedTests: string[] = [];
  const failedTests: string[] = [];

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`  [PASS] ${testName}`);
      passedTests.push(testName);
    } else {
      console.error(`  [FAIL] ${testName} - ${detail || 'Assertion failed'}`);
      failedTests.push(`${testName} - ${detail || 'Assertion failed'}`);
    }
  }

  const timestamp = Date.now();
  const password = 'Password@123';

  try {
    // -------------------------------------------------------------------------
    // 1. SETUP TEST VENDORS & USERS
    // -------------------------------------------------------------------------
    console.log('\n--- Setup Test Vendor Organizations & Accounts ---');
    // Vendor A
    const vendorAResult = await tenantsService.create('platform-super-admin', {
      businessName: `Acme Retail ${timestamp}`,
      businessEmail: `acme.${timestamp}@retail.com`,
      businessPhone: '9820011111',
      adminName: 'Alice Admin',
      adminEmail: `admin.alice.${timestamp}@acme.com`,
      adminPhone: '9820022222',
      adminPassword: password,
      status: TenantStatus.ACTIVE,
    });
    const vendorAId = vendorAResult.vendor.id;

    // Mapped Member under Vendor A (Team Member role)
    const memberAResult = await teamMembersService.create(vendorAId, vendorAResult.admin.id, {
      name: 'Bob Member',
      email: `member.bob.${timestamp}@acme.com`,
      phone: '9820033333',
      role: TeamMemberRole.TENANT_MEMBER,
      status: TeamMemberStatus.ACTIVE,
      password: password,
      moduleAccess: ['leads'],
    });

    // Vendor B (for cross-tenant IDOR tests)
    const vendorBResult = await tenantsService.create('platform-super-admin', {
      businessName: `Beta Corp ${timestamp}`,
      businessEmail: `beta.${timestamp}@corp.com`,
      businessPhone: '9820044444',
      adminName: 'Carol Admin',
      adminEmail: `admin.carol.${timestamp}@beta.com`,
      adminPhone: '9820055555',
      adminPassword: password,
      status: TenantStatus.ACTIVE,
    });
    const vendorBId = vendorBResult.vendor.id;

    // Login authentications
    const adminALogin = await authService.login(
      { email: `admin.alice.${timestamp}@acme.com`, password },
      '127.0.0.1',
      'Test/1.0',
    );
    const memberALogin = await authService.login(
      { email: `member.bob.${timestamp}@acme.com`, password },
      '127.0.0.1',
      'Test/1.0',
    );
    const adminBLogin = await authService.login(
      { email: `admin.carol.${timestamp}@beta.com`, password },
      '127.0.0.1',
      'Test/1.0',
    );
    const superAdmin = await dataSource.getRepository(User).findOneOrFail({
      where: { email: 'admin@pinora.com' },
      relations: ['user_roles', 'user_roles.role'],
    });

    // Fetch initial authoritative prorated invoices automatically generated on vendor onboarding
    const invoiceA = await dataSource.getRepository(BillingInvoice).findOneOrFail({
      where: { tenant_id: vendorAId },
      order: { created_at: 'ASC' },
    });

    const invoiceB = await dataSource.getRepository(BillingInvoice).findOneOrFail({
      where: { tenant_id: vendorBId },
      order: { created_at: 'ASC' },
    });

    assert(Boolean(invoiceA?.id), `Initial prorated invoice created for Vendor A (${invoiceA.invoice_number})`);
    assert(Boolean(invoiceB?.id), `Initial prorated invoice created for Vendor B (${invoiceB.invoice_number})`);

    // -------------------------------------------------------------------------
    // TEST 1: Direct Vendor Admin Access to Subscription Dashboard
    // -------------------------------------------------------------------------
    console.log('\n--- Test 1: Direct Vendor Admin Subscription Dashboard ---');
    const userA = {
      id: adminALogin.user.id,
      email: adminALogin.user.email,
      roles: adminALogin.user.roles,
      tenantId: vendorAId,
    };

    const dashboard = await vendorSubController.getDashboard(userA, vendorAId);
    assert(dashboard.vendor.id === vendorAId, 'Dashboard returns authenticated vendor tenant ID');
    assert(dashboard.subscription.baseAmount === 660, 'Monthly base amount is ₹660');
    assert(dashboard.subscription.taxPercentage === 18, 'Applicable tax percentage is 18%');
    assert(dashboard.hasActiveInvoice === true, 'Dashboard recognizes active invoice');
    assert(dashboard.activeInvoice?.invoiceNumber === invoiceA.invoice_number, 'Invoice number matches database record');
    assert(Number(dashboard.activeInvoice?.totalAmount) === Number(invoiceA.total_amount), `Total payable matches persisted invoice (${invoiceA.total_amount})`);
    assert(dashboard.canMakePayment === true, 'Make Payment allowed when balance > 0');
    assert(Boolean(dashboard.receivingConfig.receivingUpiId), 'Receiving UPI ID provided from server config');

    // -------------------------------------------------------------------------
    // TEST 2: Mapped User (TENANT_MEMBER) Access Denied (HTTP 403)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 2: Mapped User Forbidden from Subscription APIs ---');
    const mappedUser = {
      id: memberALogin.user.id,
      email: memberALogin.user.email,
      roles: memberALogin.user.roles, // ['TENANT_MEMBER']
      tenantId: vendorAId,
    };

    // 2a. Dashboard call
    try {
      await vendorSubController.getDashboard(mappedUser, vendorAId);
      assert(false, 'Mapped user should be forbidden from dashboard');
    } catch (err: any) {
      assert(err instanceof ForbiddenException, 'Mapped user calling dashboard gets HTTP 403 Forbidden');
    }

    // 2b. Payment history call
    try {
      await vendorSubController.getPaymentHistory(mappedUser, vendorAId, {});
      assert(false, 'Mapped user should be forbidden from payment history');
    } catch (err: any) {
      assert(err instanceof ForbiddenException, 'Mapped user calling payment history gets HTTP 403 Forbidden');
    }

    // 2c. Manual payment submission call
    try {
      await vendorSubController.submitManualPayment(mappedUser, vendorAId, {
        invoiceId: invoiceA.id,
        paymentMethod: PaymentMethod.MANUAL_UPI,
        amount: 778.80,
        referenceNumber: 'UTR1234567890',
        paymentDate: new Date().toISOString(),
      });
      assert(false, 'Mapped user should be forbidden from submitting payment');
    } catch (err: any) {
      assert(err instanceof ForbiddenException, 'Mapped user submitting payment gets HTTP 403 Forbidden');
    }

    // 2d. InvoicesController getInvoice
    try {
      await invoicesController.getInvoice(invoiceA.id, vendorAId, mappedUser);
      assert(false, 'Mapped user should be forbidden from getInvoice');
    } catch (err: any) {
      assert(err instanceof ForbiddenException, 'Mapped user calling getInvoice gets HTTP 403 Forbidden');
    }

    // 2e. ReceiptsController getReceiptPdf
    try {
      const mockRes: any = { setHeader: () => {}, status: () => ({ send: () => {} }) };
      await receiptsController.getReceiptPdf('any-receipt-id', vendorAId, mappedUser, 'false', mockRes);
      assert(false, 'Mapped user should be forbidden from receipt PDF');
    } catch (err: any) {
      assert(err instanceof ForbiddenException, 'Mapped user calling receipt PDF gets HTTP 403 Forbidden');
    }

    // -------------------------------------------------------------------------
    // TEST 3: Platform Super Admin Access to Vendor Subscription
    // -------------------------------------------------------------------------
    console.log('\n--- Test 3: Platform Super Admin Forbidden from Vendor Subscription Endpoint ---');
    const superAdminUser = {
      id: superAdmin.id,
      email: superAdmin.email,
      roles: [RoleCode.SUPER_ADMIN],
      tenantId: null,
    };
    try {
      await vendorSubController.getDashboard(superAdminUser, vendorAId);
      assert(false, 'Platform Super Admin should not access vendor subscription endpoint');
    } catch (err: any) {
      assert(err instanceof ForbiddenException, 'Platform Super Admin receives HTTP 403 on vendor subscription (uses /vendor-payments)');
    }

    // -------------------------------------------------------------------------
    // TEST 4: Cross-Tenant IDOR Protection
    // -------------------------------------------------------------------------
    console.log('\n--- Test 4: Cross-Tenant IDOR Protection ---');
    // Vendor A Admin attempts to preview Vendor B's invoice PDF
    try {
      const mockRes: any = { setHeader: () => {}, status: () => ({ send: () => {} }) };
      await invoicesController.getInvoicePdf(invoiceB.id, vendorAId, userA, 'false', mockRes);
      assert(false, 'Vendor A should not download Vendor B invoice');
    } catch (err: any) {
      assert(err instanceof ForbiddenException, 'Vendor A accessing Vendor B invoice gets HTTP 403 Forbidden');
    }

    // Vendor A attempts to get Vendor B invoice details in subscription
    try {
      await vendorSubController.getInvoiceDetails(invoiceB.id, userA, vendorAId);
      assert(false, 'Vendor A should not view Vendor B invoice details');
    } catch (err: any) {
      assert(
        err instanceof NotFoundException || err instanceof ForbiddenException,
        'Vendor A accessing Vendor B invoice details is blocked (NotFound/Forbidden)',
      );
    }

    // -------------------------------------------------------------------------
    // TEST 5: Payment History with Server Pagination (10 rows/page)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 5: Payment History Server Pagination & Filters ---');
    const history = await vendorSubController.getPaymentHistory(userA, vendorAId, {
      page: 1,
      pageSize: 10,
    });
    assert(history.page === 1, 'Payment history page is 1');
    assert(history.pageSize === 10, 'Payment history pageSize is 10');
    assert(Array.isArray(history.invoices), 'Invoices is an array');
    assert(history.invoices.length >= 1, 'Invoices contains Vendor A invoice');
    assert(history.invoices[0].tenantId === vendorAId, 'Invoices strictly scoped to Vendor A');
    assert(Boolean(history.summary), 'Summary metrics object present');

    // -------------------------------------------------------------------------
    // TEST 6: Manual Payment Submission & Independent Verification Workflow
    // -------------------------------------------------------------------------
    console.log('\n--- Test 6: Payment Submission & Unverified Pending State ---');
    const utrRef = `UTR-${timestamp}`;
    const submitRes = await vendorSubController.submitManualPayment(userA, vendorAId, {
      invoiceId: invoiceA.id,
      paymentMethod: PaymentMethod.MANUAL_UPI,
      amount: Number(invoiceA.balance_due),
      referenceNumber: utrRef,
      paymentDate: new Date().toISOString(),
      notes: 'Test payment reference',
    });
    assert(submitRes.success === true, 'Payment submitted successfully');
    assert(submitRes.payment.status === 'PENDING_RECONCILIATION', 'Payment status is PENDING_RECONCILIATION');

    // Verify invoice is NOT marked paid yet (CRM remains locked until verified!)
    const invAfterSubmit = await dataSource.getRepository(BillingInvoice).findOne({
      where: { id: invoiceA.id },
    });
    assert(invAfterSubmit?.status !== InvoiceStatus.PAID, 'Invoice is NOT marked PAID upon submission alone');
    assert(Number(invAfterSubmit?.paid_amount) === 0, 'Verified paid_amount remains 0 until admin verifies');

    // -------------------------------------------------------------------------
    // TEST 7: Platform Super Admin Verifies Payment -> Unlocks Invoice & Generates Receipt
    // -------------------------------------------------------------------------
    console.log('\n--- Test 7: Platform Super Admin Verification & Receipt Generation ---');
    const reconcileRes = await paymentsService.reconcilePayment(
      submitRes.payment.id,
      superAdmin,
      {
        status: PaymentStatus.VERIFIED,
        notes: 'Verified against bank statement',
      },
    );
    assert(reconcileRes.success === true, 'Payment reconciled successfully by Super Admin');
    assert(reconcileRes.status === 'VERIFIED', 'Payment status updated to VERIFIED');

    const invAfterVerify = await dataSource.getRepository(BillingInvoice).findOne({
      where: { id: invoiceA.id },
    });
    assert(invAfterVerify?.status === InvoiceStatus.PAID, 'Invoice status is now PAID');
    assert(Number(invAfterVerify?.balance_due) === 0, 'Invoice balance_due is now 0');
    assert(Boolean(reconcileRes.receipt?.id), 'Official payment receipt generated');

    // -------------------------------------------------------------------------
    // TEST 8: Authoritative PDF Generation (Invoice & Receipt)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 8: Authoritative PDF Document Generation ---');
    // Invoice PDF
    const invoicePdfRes = await invoiceDocService.generateInvoicePdf(invoiceA.id, vendorAId, false);
    assert(Buffer.isBuffer(invoicePdfRes.buffer), 'Invoice PDF buffer generated');
    assert(invoicePdfRes.buffer.length > 500, 'Invoice PDF buffer has non-trivial size');
    assert(invoicePdfRes.filename.includes(invoiceA.invoice_number), 'Invoice PDF filename matches');

    // Receipt PDF
    if (reconcileRes.receipt) {
      const receiptPdfRes = await invoiceDocService.generateReceiptPdf(
        reconcileRes.receipt.id,
        vendorAId,
        false,
      );
      assert(Buffer.isBuffer(receiptPdfRes.buffer), 'Receipt PDF buffer generated');
      assert(receiptPdfRes.buffer.length > 500, 'Receipt PDF buffer has non-trivial size');
      assert(receiptPdfRes.filename.includes(reconcileRes.receipt.receipt_number), 'Receipt PDF filename matches');
    }

    // -------------------------------------------------------------------------
    // TEST 9: Invoice Detail Drawer Data Endpoint
    // -------------------------------------------------------------------------
    console.log('\n--- Test 9: Vendor Invoice Details Drawer Endpoint ---');
    const details = await vendorSubController.getInvoiceDetails(invoiceA.id, userA, vendorAId);
    assert(details.invoice.id === invoiceA.id, 'Invoice details match requested invoice');
    assert(Array.isArray(details.payments), 'Payments timeline included');
    assert(details.payments.length >= 1, 'Verified payment appears in invoice timeline');
    assert(details.payments[0].status === 'VERIFIED', 'Payment is verified in timeline');

    // -------------------------------------------------------------------------
    // SUMMARY
    // -------------------------------------------------------------------------
    console.log('\n======================================================================');
    console.log(`VERIFICATION SUMMARY: ${passedTests.length} PASSED, ${failedTests.length} FAILED`);
    console.log('======================================================================\n');

    if (failedTests.length > 0) {
      console.error('FAILED TESTS:');
      failedTests.forEach((t) => console.error(`  - ${t}`));
      process.exit(1);
    }
  } catch (err: any) {
    console.error('Fatal error in verification:', err);
    process.exit(1);
  } finally {
    await app.close();
  }
}

main();
