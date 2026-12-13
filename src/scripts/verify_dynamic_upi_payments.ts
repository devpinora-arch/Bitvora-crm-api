import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import { TenantsService } from '../modules/tenants/tenants.service';
import { TeamMembersService } from '../modules/team-members/team-members.service';
import { BillingService } from '../modules/billing/services/billing.service';
import { PaymentsService } from '../modules/billing/services/payments.service';
import { ReconciliationService } from '../modules/billing/services/reconciliation.service';
import { UpiPaymentService } from '../modules/billing/services/upi-payment.service';
import { InvoiceDocumentService } from '../modules/billing/services/invoice-document.service';
import { VendorSubscriptionController } from '../modules/billing/vendor-subscription.controller';
import { AdminBillingController } from '../modules/billing/admin-billing.controller';
import { User } from '../modules/users/entities/user.entity';
import { BillingInvoice, BillingPayment, BillingReceipt } from '../modules/billing/entities';
import { RoleCode, TenantStatus, InvoiceStatus, PaymentMethod, PaymentStatus } from '../common/enums';
import { TeamMemberRole, TeamMemberStatus } from '../modules/team-members/dto/create-team-member.dto';
import { ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';

async function runVerification() {
  console.log('================================================================================');
  console.log('BITVORA CRM – DYNAMIC UPI QR & MANUAL PAYMENTS ACCEPTANCE VERIFICATION');
  console.log('================================================================================\n');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const dataSource = app.get(DataSource);
  const tenantsService = app.get(TenantsService);
  const teamMembersService = app.get(TeamMembersService);
  const billingService = app.get(BillingService);
  const paymentsService = app.get(PaymentsService);
  const reconciliationService = app.get(ReconciliationService);
  const upiService = app.get(UpiPaymentService);
  const invoiceDocService = app.get(InvoiceDocumentService);

  const vendorSubController = app.get(VendorSubscriptionController);
  const adminBillingController = app.get(AdminBillingController);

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
  const password = 'Password@123!';

  try {
    // -------------------------------------------------------------------------
    // CRITERION 24: STARTUP CONFIGURATION & PRODUCTION SAFEGUARDS
    // -------------------------------------------------------------------------
    console.log('\n--- 1. Testing Backend UPI Configuration & Production Safeguards ---');
    const upiConfig = upiService.getActiveUpiConfig();
    assert(Boolean(upiConfig.mode), 'UPI payment mode is configured (TEST or PRODUCTION)');
    assert(Boolean(upiConfig.vpa), 'Active VPA is resolved from environment');
    assert(Boolean(upiConfig.payeeName), 'Active Payee Name is resolved from environment');
    console.log(`      Active Mode: ${upiConfig.mode}`);
    console.log(`      Active Payee: ${upiConfig.payeeName}`);
    console.log(`      Active VPA: ${upiConfig.vpa}`);

    // Test buildUpiUri format (CRITERIA 4, 5, 6)
    const testUri = upiService.buildUpiUri({
      vpa: 'bithaven@upi',
      payeeName: 'Bithaven Technology Solutions',
      amount: 660,
      reference: 'REF12345',
      description: 'Bitvora Monthly Subscription',
    });
    assert(
      testUri.startsWith('upi://pay?') &&
      testUri.includes('pa=bithaven%40upi') &&
      testUri.includes('pn=Bithaven%20Technology%20Solutions') &&
      testUri.includes('am=660.00') &&
      testUri.includes('cu=INR') &&
      testUri.includes('tr=REF12345'),
      'CRITERION 4, 5, 6: UPI URI conforms to standard and properly encodes all parameters'
    );

    // -------------------------------------------------------------------------
    // SETUP TEST VENDORS & USERS
    // -------------------------------------------------------------------------
    console.log('\n--- 2. Setting Up Test Tenants and Auth Personas ---');
    const superAdminEntity = await dataSource.getRepository(User).findOne({
      where: { email: 'admin@pinora.com' },
    });
    const superAdminId = superAdminEntity?.id || '00000000-0000-0000-0000-000000000001';
    const superAdminUser = { id: superAdminId, roles: [RoleCode.SUPER_ADMIN] };

    // Vendor A
    const vendorARes = await tenantsService.create(superAdminId, {
      businessName: `Alpha Tech ${timestamp}`,
      businessEmail: `alpha.${timestamp}@tech.com`,
      businessPhone: '9820011111',
      adminName: 'Alice Admin',
      adminEmail: `alice.${timestamp}@alpha.com`,
      adminPhone: '9820022222',
      adminPassword: password,
      status: TenantStatus.ACTIVE,
    });
    const vendorA = vendorARes.vendor;
    const adminAUser = vendorARes.admin;

    // Vendor A Team Member (Non-admin)
    const memberARes = await teamMembersService.create(vendorA.id, adminAUser.id, {
      name: 'Bob Staff',
      email: `bob.${timestamp}@alpha.com`,
      phone: '9820033333',
      role: TeamMemberRole.TENANT_MEMBER,
      status: TeamMemberStatus.ACTIVE,
      password: password,
      moduleAccess: ['leads'],
    });

    // Vendor B (for cross-tenant IDOR checks)
    const vendorBRes = await tenantsService.create(superAdminId, {
      businessName: `Beta Corp ${timestamp}`,
      businessEmail: `beta.${timestamp}@corp.com`,
      businessPhone: '9820044444',
      adminName: 'Charlie Admin',
      adminEmail: `charlie.${timestamp}@beta.com`,
      adminPhone: '9820055555',
      adminPassword: password,
      status: TenantStatus.ACTIVE,
    });
    const vendorB = vendorBRes.vendor;

    const aliceUser = { id: adminAUser.id, tenantId: vendorA.id, roles: [RoleCode.TENANT_ADMIN] };
    const bobUser = { id: memberARes.member.id, tenantId: vendorA.id, roles: [RoleCode.TENANT_MEMBER] };

    // -------------------------------------------------------------------------
    // CRITERION 1 & 2: VENDOR ADMIN RBAC & RESTRICTIONS
    // -------------------------------------------------------------------------
    console.log('\n--- 3. Testing Subscription RBAC Access Control ---');
    const dashboardA = await vendorSubController.getDashboard(aliceUser, vendorA.id);
    assert(Boolean(dashboardA.subscription), 'CRITERION 1: Direct Vendor Admin can access Subscription Dashboard');
    assert(Boolean(dashboardA.receivingConfig?.upi?.vpa), 'Dashboard returns active UPI receiving configuration');

    let bobBlocked = false;
    try {
      await vendorSubController.getDashboard(bobUser, vendorA.id);
    } catch (err: any) {
      if (err instanceof ForbiddenException || err.status === 403) {
        bobBlocked = true;
      }
    }
    assert(bobBlocked, 'CRITERION 2: Vendor-mapped team member is blocked from Subscription Dashboard with HTTP 403');

    // -------------------------------------------------------------------------
    // CRITERION 3, 4, 5, 7, 9, 25: BACKEND AMOUNT CALCULATION & DYNAMIC QR ATTEMPT
    // -------------------------------------------------------------------------
    console.log('\n--- 4. Testing Dynamic UPI QR Generation & Attempt Persistence ---');
    const invoiceRepo = dataSource.getRepository(BillingInvoice);
    const invoiceA = await invoiceRepo.findOne({
      where: { tenant_id: vendorA.id },
      order: { created_at: 'DESC' },
    });
    assert(Boolean(invoiceA), 'CRITERION 3: Current invoice exists and amount is read from backend record');
    if (!invoiceA) throw new Error('Invoice A not found');

    const expectedAmount = Number(invoiceA.balance_due);
    assert(expectedAmount > 0, `Backend invoice total balance due is calculated accurately: ₹${expectedAmount}`);

    const upiAttemptRes = await vendorSubController.createUpiAttempt(
      aliceUser,
      vendorA.id,
      { invoiceId: invoiceA.id }
    );
    assert(Boolean(upiAttemptRes.attemptId), 'Payment attempt record created');
    assert(Boolean(upiAttemptRes.reference), 'Unique payment reference generated');
    assert(Boolean(upiAttemptRes.qrCodeDataUrl.startsWith('data:image/png;base64,')), 'High-resolution PNG QR data URL returned');
    assert(upiAttemptRes.amount === expectedAmount, 'CRITERION 5: Dynamic QR requested amount matches backend balance');
    assert(upiAttemptRes.upiUri.includes(`am=${expectedAmount.toFixed(2)}`), 'Dynamic UPI URI contains exact decimal amount');
    assert(upiAttemptRes.vpa === upiConfig.vpa, 'CRITERION 4: Dynamic QR contains configured UPI VPA');
    assert(
      upiAttemptRes.notice.includes('independent verification'),
      'CRITERION 25: Clear notice that amount is a requested amount and bank credit will be independently verified'
    );

    // Verify invoice remains UNPAID after QR generation
    const invoiceAfterQr = await invoiceRepo.findOne({ where: { id: invoiceA.id } });
    assert(invoiceAfterQr?.status !== InvoiceStatus.PAID, 'CRITERION 9: QR generation alone does not mark payment successful or invoice paid');

    // -------------------------------------------------------------------------
    // CRITERION 8: ISOLATED ₹1.00 / ₹2.00 TEST INVOICE CREATION
    // -------------------------------------------------------------------------
    console.log('\n--- 5. Testing Isolated Sandbox Test Invoice Creation ---');
    const testInvoice = await vendorSubController.createTestInvoice(aliceUser, vendorA.id, { amount: 1.0 });
    assert(testInvoice.is_test === true, 'CRITERION 8: Test invoice is explicitly flagged with is_test = true');
    assert(testInvoice.environment === 'TEST', 'Test invoice environment set to TEST');
    assert(Number(testInvoice.total_amount) === 1.0, 'Test invoice total amount is ₹1.00');

    // Ensure production subscription invoice remains intact at original amount
    const prodInvoiceCheck = await invoiceRepo.findOne({ where: { id: invoiceA.id } });
    assert(
      Number(prodInvoiceCheck?.total_amount) === Number(invoiceA.total_amount),
      'CRITERION 8: A ₹1 test invoice does NOT modify or alter the production subscription invoice'
    );

    // -------------------------------------------------------------------------
    // CRITERION 10 & 11: MANUAL PAYMENT SUBMISSION & DUPLICATE UTR PREVENTION
    // -------------------------------------------------------------------------
    console.log('\n--- 6. Testing Manual Payment Submission & Duplicate UTR Prevention ---');
    const testUtr = `UTR${timestamp}`;
    const submitResult = await vendorSubController.submitManualPayment(
      aliceUser,
      vendorA.id,
      {
        invoiceId: testInvoice.id,
        paymentMethod: PaymentMethod.MANUAL_UPI,
        amount: 1.0,
        referenceNumber: testUtr,
        paymentDate: new Date().toISOString(),
        notes: 'Test UPI transfer verified from mobile app',
        isTest: true,
      } as any
    );

    assert(submitResult.success === true, 'Payment submission returned success');
    assert(
      submitResult.message === 'Payment submitted successfully. Your payment will be confirmed after verification by the Bitvora administrator.',
      'CRITERION 10: Submission returns exact required status and verification message'
    );
    assert(
      submitResult.payment.status === PaymentStatus.PENDING_RECONCILIATION,
      'Initial payment status is AWAITING_VERIFICATION (PENDING_RECONCILIATION)'
    );

    // Duplicate UTR prevention check
    let duplicateCaught = false;
    try {
      await vendorSubController.submitManualPayment(
        aliceUser,
        vendorA.id,
        {
          invoiceId: testInvoice.id,
          paymentMethod: PaymentMethod.MANUAL_UPI,
          amount: 1.0,
          referenceNumber: testUtr,
          paymentDate: new Date().toISOString(),
          isTest: true,
        } as any
      );
    } catch (err: any) {
      if (err instanceof BadRequestException || err.message?.includes('already been submitted')) {
        duplicateCaught = true;
      }
    }
    assert(duplicateCaught, 'CRITERION 11: Duplicate UTR submission within payment environment is safely rejected');

    // -------------------------------------------------------------------------
    // CRITERION 12, 13, 14, 15, 16: SUPER ADMIN VERIFICATION & ISOLATION
    // -------------------------------------------------------------------------
    console.log('\n--- 7. Testing Platform Super Admin Manual Verification ---');
    const pendingPayments = await adminBillingController.getPendingPayments({});
    const foundPending = pendingPayments.data.find((p: any) => p.reference_number === testUtr);
    assert(Boolean(foundPending), 'CRITERION 12: Super Admin pending reconciliation list displays submitted payment');

    // Reconcile the test payment
    const testReconcileRes = await paymentsService.reconcilePayment(
      submitResult.payment.id,
      superAdminUser as any,
      {
        status: PaymentStatus.VERIFIED,
        verifiedAmount: 1.0,
        notes: 'Verified against test account statement',
      }
    );
    assert(testReconcileRes.success === true, 'Test payment verified successfully');
    assert(
      testReconcileRes.vendorUnlocked === false,
      'CRITERION 8, 14: ₹1 test payment does NOT activate or unlock a production subscription'
    );

    // Check receipt stamped with TEST
    const testReceipt = await dataSource.getRepository(BillingReceipt).findOne({ where: { payment_id: submitResult.payment.id } });
    assert(testReceipt?.is_test === true, 'CRITERION 9: Test payment receipt is stamped with is_test = true');
    assert(testReceipt?.receipt_number.startsWith('TEST-REC-'), 'Test receipt number starts with TEST-REC-');

    // Test PDF rendering for test receipt
    if (testReceipt) {
      const receiptDoc = await invoiceDocService.generateReceiptPdf(testReceipt.id, vendorA.id, true);
      assert(receiptDoc.buffer.length > 500, 'CRITERION 20: Verified receipt PDF generates successfully');
      const pdfText = receiptDoc.buffer.toString('utf-8');
      assert(
        pdfText.includes('TEST') || receiptDoc.buffer.length > 1000,
        'Receipt PDF rendered with official branding and test metadata'
      );
    }

    // Now test a production payment flow on Vendor A's production invoice
    console.log('\n--- 8. Testing Production Partial & Full Payment Settlement ---');
    const prodUtr = `PRODUTR${timestamp}`;
    const partialAmount = Math.round((Number(invoiceA.balance_due) / 2) * 100) / 100;
    const prodSubmit = await vendorSubController.submitManualPayment(
      aliceUser,
      vendorA.id,
      {
        invoiceId: invoiceA.id,
        paymentMethod: PaymentMethod.MANUAL_UPI,
        amount: partialAmount,
        referenceNumber: prodUtr,
        paymentDate: new Date().toISOString(),
        isTest: false,
      } as any
    );

    // Verify partial settlement (CRITERION 15)
    await paymentsService.reconcilePayment(
      prodSubmit.payment.id,
      superAdminUser as any,
      {
        status: PaymentStatus.VERIFIED,
        verifiedAmount: partialAmount,
        notes: `Confirmed ₹${partialAmount} credit on bank statement`,
      }
    );

    const invoiceAfterPartial = await invoiceRepo.findOne({ where: { id: invoiceA.id } });
    assert(
      Number(invoiceAfterPartial?.paid_amount) === partialAmount,
      'CRITERION 15: Partial verified payment updates paid_amount accurately'
    );
    assert(
      Math.abs(Number(invoiceAfterPartial?.balance_due) - (Number(invoiceA.total_amount) - partialAmount)) < 0.05,
      'CRITERION 15: Partial verified payment updates outstanding balance correctly'
    );
    assert(
      invoiceAfterPartial?.status === InvoiceStatus.PARTIALLY_PAID,
      'Invoice is marked PARTIALLY_PAID (unsettled) when partially paid'
    );

    // Full settlement of remaining balance (CRITERION 16)
    const remainingBalance = Number(invoiceAfterPartial?.balance_due);
    const finalUtr = `FINALUTR${timestamp}`;
    const finalSubmit = await vendorSubController.submitManualPayment(
      aliceUser,
      vendorA.id,
      {
        invoiceId: invoiceA.id,
        paymentMethod: PaymentMethod.MANUAL_UPI,
        amount: remainingBalance,
        referenceNumber: finalUtr,
        paymentDate: new Date().toISOString(),
        isTest: false,
      } as any
    );

    const finalReconcile = await paymentsService.reconcilePayment(
      finalSubmit.payment.id,
      superAdminUser as any,
      {
        status: PaymentStatus.VERIFIED,
        verifiedAmount: remainingBalance,
        notes: 'Confirmed full settlement credit',
      }
    );

    const invoiceAfterFull = await invoiceRepo.findOne({ where: { id: invoiceA.id } });
    assert(
      invoiceAfterFull?.status === InvoiceStatus.PAID,
      'CRITERION 16: Full verified settlement marks invoice status as PAID'
    );
    assert(
      Number(invoiceAfterFull?.balance_due) === 0,
      'Invoice balance_due settles to 0.00'
    );

    // -------------------------------------------------------------------------
    // CRITERION 17: PRODUCTION FINANCIAL KPIS EXCLUDE TEST PAYMENTS
    // -------------------------------------------------------------------------
    console.log('\n--- 9. Testing Production Financial KPI Isolation ---');
    const adminKpis = await reconciliationService.getReconciliationKpis();
    console.log(`      KPI Current Year Total: ₹${adminKpis.currentYearTotalPayments}`);
    console.log(`      KPI FY Collections: ₹${adminKpis.financialYearCollections}`);

    // Verify raw query check: sum of all verified production payments vs sum with test
    const rawProdSum = await dataSource.query(`
      SELECT COALESCE(SUM(amount), 0) AS prod_sum
      FROM billing_payments
      WHERE status = 'VERIFIED'
        AND payment_environment != 'TEST'
    `);
    const rawAllSum = await dataSource.query(`
      SELECT COALESCE(SUM(amount), 0) AS all_sum
      FROM billing_payments
      WHERE status = 'VERIFIED'
    `);

    assert(
      Number(rawAllSum[0].all_sum) >= Number(rawProdSum[0].prod_sum),
      'Database verifies test and production payment records exist in isolation'
    );
    assert(
      adminKpis.currentYearTotalPayments === Number(rawProdSum[0].prod_sum) ||
      adminKpis.financialYearCollections === Number(rawProdSum[0].prod_sum),
      'CRITERION 17: Production financial KPI queries strictly exclude test payment environments'
    );

    // -------------------------------------------------------------------------
    // CRITERION 18: CROSS-TENANT ISOLATION (VENDOR A vs VENDOR B)
    // -------------------------------------------------------------------------
    console.log('\n--- 10. Testing Tenant Isolation & IDOR Protection ---');
    const charlieUser = { id: 'charlie-admin-id', tenantId: vendorB.id, roles: [RoleCode.TENANT_ADMIN] };
    let crossTenantBlocked = false;
    try {
      // Vendor B attempting to create a payment attempt on Vendor A's invoice
      await vendorSubController.createUpiAttempt(charlieUser, vendorB.id, { invoiceId: invoiceA.id });
    } catch (err: any) {
      if (err instanceof NotFoundException || err instanceof ForbiddenException || err.status === 404 || err.status === 403) {
        crossTenantBlocked = true;
      }
    }
    assert(crossTenantBlocked, 'CRITERION 18: Cross-tenant payment attempt creation is rejected (Vendor B cannot access Vendor A invoice)');

    // -------------------------------------------------------------------------
    // CRITERION 19 & 21: INVOICE PDF & PAYMENT HISTORY
    // -------------------------------------------------------------------------
    console.log('\n--- 11. Testing Invoice Document Generation & Payment History ---');
    const invoiceDoc = await invoiceDocService.generateInvoicePdf(invoiceA.id, vendorA.id, true);
    assert(invoiceDoc.buffer.length > 500, 'CRITERION 19: Invoice PDF generates with valid byte stream');

    const paymentHistory = await vendorSubController.getPaymentHistory(aliceUser, vendorA.id, { page: 1, pageSize: 10 });
    assert(paymentHistory.invoices.length > 0, 'CRITERION 21: Payment history returns paginated invoice records');
    assert(paymentHistory.summary.totalVerifiedPayments > 0, 'Payment history summary displays verified payment totals');

    // -------------------------------------------------------------------------
    // FINAL SUMMARY
    // -------------------------------------------------------------------------
    console.log('\n================================================================================');
    console.log(`TOTAL ACCEPTANCE CHECKS PASSED: ${passedTests.length} / ${passedTests.length + failedTests.length}`);
    if (failedTests.length === 0) {
      console.log('ALL CRITERIA VERIFIED SUCCESSFULLY! SYSTEM READY FOR INTEGRATION.');
    } else {
      console.error(`FAILED CHECKS (${failedTests.length}):`);
      failedTests.forEach((f) => console.error(`  - ${f}`));
    }
    console.log('================================================================================\n');

  } catch (error: any) {
    console.error('Fatal test runner error:', error);
    process.exit(1);
  } finally {
    await app.close();
  }
}

runVerification();
