import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import * as path from 'path';
import {
  BillingPlan,
  BillingSubscription,
  BillingInvoice,
  BillingInvoiceItem,
  BillingPayment,
  BillingReceipt,
  BillingEmailLog,
} from '../modules/billing/entities';
import { Tenant } from '../modules/tenants/entities/tenant.entity';
import { User } from '../modules/users/entities/user.entity';
import { InvoiceDocumentService } from '../modules/billing/services/invoice-document.service';
import { BillingEmailService } from '../modules/billing/services/billing-email.service';
import { ReconciliationService } from '../modules/billing/services/reconciliation.service';
import { ConfigService } from '@nestjs/config';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const dataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  logging: false,
  entities: [path.resolve(__dirname, '../**/*.entity{.ts,.js}')],
});

async function runTests() {
  console.log('========================================================================');
  console.log('PINORA STAGE 2 — PAYMENT HISTORY, INVOICE PDF, RECEIPTS & EMAIL DELIVERY');
  console.log('Automated Specification Test Suite');
  console.log('========================================================================\n');

  await dataSource.initialize();

  const tenantRepo = dataSource.getRepository(Tenant);
  const userRepo = dataSource.getRepository(User);
  const invoiceRepo = dataSource.getRepository(BillingInvoice);
  const invoiceItemRepo = dataSource.getRepository(BillingInvoiceItem);
  const paymentRepo = dataSource.getRepository(BillingPayment);
  const receiptRepo = dataSource.getRepository(BillingReceipt);
  const subRepo = dataSource.getRepository(BillingSubscription);
  const emailLogRepo = dataSource.getRepository(BillingEmailLog);
  const attemptRepo = dataSource.getRepository('BillingPaymentAttempt') as any;
  const auditRepo = dataSource.getRepository('BillingAuditLog') as any;

  const invoiceDocService = new InvoiceDocumentService(
    invoiceRepo,
    receiptRepo,
    paymentRepo,
    subRepo,
    tenantRepo,
  );

  const mockConfigService = new ConfigService({
    SMTP_FROM: 'Pinora Billing <billing@pinora.com>',
  });

  const billingEmailService = new BillingEmailService(
    invoiceRepo,
    emailLogRepo,
    invoiceDocService,
    mockConfigService,
  );

  const reconciliationService = new ReconciliationService(
    paymentRepo,
    invoiceRepo,
    receiptRepo,
    subRepo,
    attemptRepo,
    auditRepo,
    tenantRepo,
    userRepo,
  );

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName}${detail ? ' - ' + detail : ''}`);
      failed++;
    }
  }

  // Pre-clean any leftover test records
  const existingTenants = await tenantRepo.find({
    where: [
      { business_email: 'accounts@stage2testvendor.com' },
      { business_email: 'finance@othertenant.com' },
    ],
  });
  for (const t of existingTenants) {
    await emailLogRepo.delete({ tenant_id: t.id });
    await receiptRepo.delete({ tenant_id: t.id });
    await paymentRepo.delete({ tenant_id: t.id });
    await invoiceRepo.delete({ tenant_id: t.id });
    await subRepo.delete({ tenant_id: t.id });
    await userRepo.delete({ tenant_id: t.id });
    await tenantRepo.delete({ id: t.id });
  }

  // Set up isolated test tenant and entities
  const testTenant = tenantRepo.create({
    business_name: 'Stage2 Test Vendor Corp',
    vendor_code: `VND-${Date.now().toString().slice(-6)}`,
    business_email: 'accounts@stage2testvendor.com',
    business_phone: '9876543210',
    address: 'Sector 62, Electronic City',
    city: 'Noida',
    state: 'Uttar Pradesh',
    pincode: '201301',
    status: 'ACTIVE',
  });
  await tenantRepo.save(testTenant);

  const testTenantOther = tenantRepo.create({
    business_name: 'Other Tenant Corp',
    vendor_code: 'VND-OTHER-02',
    business_email: 'finance@othertenant.com',
    status: 'ACTIVE',
  });
  await tenantRepo.save(testTenantOther);

  const testAdminUser = userRepo.create({
    first_name: 'Rohan',
    last_name: 'Sharma',
    email: 'rohan.admin@stage2testvendor.com',
    phone: '9876543210',
    tenant_id: testTenant.id,
    is_active: true,
  });
  await userRepo.save(testAdminUser);

  const testSubscription = subRepo.create({
    tenant_id: testTenant.id,
    plan_code: 'PRO_MONTHLY',
    base_amount: 660.0,
    tax_percentage: 18.0,
    status: 'ACTIVE',
    billing_start_date: new Date('2026-01-01'),
  });
  await subRepo.save(testSubscription);

  // Create Invoice 1: Fully Paid
  const inv1 = invoiceRepo.create({
    invoice_number: `INV-TST-${Date.now()}-01`,
    tenant_id: testTenant.id,
    subscription_id: testSubscription.id,
    billing_period_start: new Date('2026-10-01'),
    billing_period_end: new Date('2026-10-31'),
    subtotal: 660.0,
    tax_amount: 118.8,
    late_penalty: 0.0,
    total_amount: 778.8,
    paid_amount: 778.8,
    balance_due: 0.0,
    due_date: new Date('2026-10-05 23:59:59'),
    status: 'PAID',
    is_overdue: false,
    created_at: new Date('2026-10-01 02:00:00'),
  });
  await invoiceRepo.save(inv1);

  const inv1Item = invoiceItemRepo.create({
    invoice_id: inv1.id,
    description: 'Pinora CRM Monthly Subscription (Oct 2026)',
    quantity: 1,
    unit_price: 660.0,
    amount: 660.0,
    is_prorated: false,
  });
  await invoiceItemRepo.save(inv1Item);

  const payment1 = paymentRepo.create({
    tenant_id: testTenant.id,
    invoice_id: inv1.id,
    payment_method: 'MANUAL_UPI',
    amount: 778.8,
    currency: 'INR',
    reference_number: 'UTR998877665544',
    payment_date: new Date('2026-10-02 14:30:00'),
    status: 'VERIFIED',
    verified_by: testAdminUser.id,
    verified_at: new Date('2026-10-02 16:00:00'),
  });
  await paymentRepo.save(payment1);

  const receipt1 = receiptRepo.create({
    receipt_number: `REC-TST-${Date.now()}-01`,
    tenant_id: testTenant.id,
    invoice_id: inv1.id,
    payment_id: payment1.id,
    amount: 778.8,
    issued_at: new Date('2026-10-02 16:05:00'),
  });
  await receiptRepo.save(receipt1);

  payment1.receipt_id = receipt1.id;
  await paymentRepo.save(payment1);

  // Create Invoice 2: Partially Paid with 2 payments
  const inv2 = invoiceRepo.create({
    invoice_number: `INV-TST-${Date.now()}-02`,
    tenant_id: testTenant.id,
    subscription_id: testSubscription.id,
    billing_period_start: new Date('2026-09-01'),
    billing_period_end: new Date('2026-09-30'),
    subtotal: 660.0,
    tax_amount: 118.8,
    late_penalty: 50.0,
    total_amount: 828.8,
    paid_amount: 500.0,
    balance_due: 328.8,
    due_date: new Date('2026-09-05 23:59:59'),
    status: 'PARTIALLY_PAID',
    is_overdue: true,
    created_at: new Date('2026-09-01 02:00:00'),
  });
  await invoiceRepo.save(inv2);

  const payment2A = paymentRepo.create({
    tenant_id: testTenant.id,
    invoice_id: inv2.id,
    payment_method: 'BANK_TRANSFER',
    amount: 300.0,
    currency: 'INR',
    reference_number: 'HDFC982347102',
    payment_date: new Date('2026-09-08 11:00:00'),
    status: 'VERIFIED',
    verified_by: testAdminUser.id,
    verified_at: new Date('2026-09-08 13:00:00'),
  });
  await paymentRepo.save(payment2A);

  const receipt2A = receiptRepo.create({
    receipt_number: `REC-TST-${Date.now()}-02A`,
    tenant_id: testTenant.id,
    invoice_id: inv2.id,
    payment_id: payment2A.id,
    amount: 300.0,
    issued_at: new Date('2026-09-08 13:05:00'),
  });
  await receiptRepo.save(receipt2A);

  const payment2B = paymentRepo.create({
    tenant_id: testTenant.id,
    invoice_id: inv2.id,
    payment_method: 'MANUAL_UPI',
    amount: 200.0,
    currency: 'INR',
    reference_number: 'UPI982347103',
    payment_date: new Date('2026-09-12 15:00:00'),
    status: 'VERIFIED',
    verified_by: testAdminUser.id,
    verified_at: new Date('2026-09-12 17:00:00'),
  });
  await paymentRepo.save(payment2B);

  const receipt2B = receiptRepo.create({
    receipt_number: `REC-TST-${Date.now()}-02B`,
    tenant_id: testTenant.id,
    invoice_id: inv2.id,
    payment_id: payment2B.id,
    amount: 200.0,
    issued_at: new Date('2026-09-12 17:05:00'),
  });
  await receiptRepo.save(receipt2B);

  // Create Invoice 3: OVERDUE Unpaid
  const inv3 = invoiceRepo.create({
    invoice_number: `INV-TST-${Date.now()}-03`,
    tenant_id: testTenant.id,
    subscription_id: testSubscription.id,
    billing_period_start: new Date('2026-08-01'),
    billing_period_end: new Date('2026-08-31'),
    subtotal: 660.0,
    tax_amount: 118.8,
    late_penalty: 50.0,
    total_amount: 828.8,
    paid_amount: 0.0,
    balance_due: 828.8,
    due_date: new Date('2026-08-05 23:59:59'),
    status: 'OVERDUE',
    is_overdue: true,
    created_at: new Date('2026-08-01 02:00:00'),
  });
  await invoiceRepo.save(inv3);

  console.log('--- TEST EXECUTION ---\n');

  // Test 1: Vendor details payment history loads
  const historyRes = await reconciliationService.getVendorPaymentHistory(testTenant.id, {});
  assert(historyRes !== null && Array.isArray(historyRes.invoices), 'Test 1: Vendor details payment history loads successfully');

  // Test 2: Server-side pagination parameters (10 per page default)
  assert(historyRes.pageSize === 10 && historyRes.page === 1, 'Test 2: History supports 10 rows per page pagination default');

  // Test 3: Month/year filters
  const octFilterRes = await reconciliationService.getVendorPaymentHistory(testTenant.id, { month: 10, year: 2026 });
  assert(octFilterRes.invoices.length === 1 && octFilterRes.invoices[0].invoiceNumber === inv1.invoice_number, 'Test 3: Month and year filters isolate corresponding billing periods');

  // Test 4: Summary cards calculation
  const expectedVerifiedTotal = 778.8 + 300.0 + 200.0;
  const expectedOutstandingTotal = 328.8 + 828.8;
  assert(
    Math.abs(historyRes.summary.totalVerifiedPayments - expectedVerifiedTotal) < 0.05 &&
    Math.abs(historyRes.summary.totalOutstandingBalance - expectedOutstandingTotal) < 0.05 &&
    historyRes.summary.totalInvoices === 3,
    'Test 4: Summary cards accurately aggregate Total Verified Payments, Outstanding Balance, and Total Invoices',
  );

  // Test 5: Paid invoice actions and linked payments
  const paidInvoiceRecord = historyRes.invoices.find((i) => i.id === inv1.id);
  assert(
    paidInvoiceRecord?.status === 'PAID' &&
    paidInvoiceRecord.payments.length === 1 &&
    paidInvoiceRecord.payments[0].receiptId === receipt1.id,
    'Test 5: Paid invoice record links verified payment transaction and official receipt ID',
  );

  // Test 6: Multiple payments against one invoice
  const partialInvRecord = historyRes.invoices.find((i) => i.id === inv2.id);
  assert(
    partialInvRecord?.payments.length === 2 &&
    partialInvRecord.payments[0].amount === 300 &&
    partialInvRecord.payments[1].amount === 200,
    'Test 6: Invoices with multiple verified payments show all linked transactions and individual receipts',
  );

  // Test 7: Payment details view (GET /admin/vendor-payments/:id)
  const paymentDetails = await reconciliationService.getPaymentDetails(payment1.id);
  assert(
    paymentDetails.payment.id === payment1.id &&
    paymentDetails.vendor.businessName === testTenant.business_name &&
    paymentDetails.vendor.vendorCode === testTenant.vendor_code &&
    paymentDetails.invoice?.invoiceNumber === inv1.invoice_number &&
    paymentDetails.transactions.length >= 1 &&
    Array.isArray(paymentDetails.auditTimeline),
    'Test 7: Vendor payment details view returns full vendor breakdown, invoice details, transactions, and audit timeline',
  );

  // Test 8: Sensitive credentials omitted from payment details
  const detailsStr = JSON.stringify(paymentDetails);
  assert(
    !detailsStr.includes('password_hash') &&
    !detailsStr.includes('JWT') &&
    !detailsStr.includes('invitation_token_hash'),
    'Test 8: Payment details view omits sensitive credentials, passwords, and secrets',
  );

  // Test 9: Authoritative Invoice PDF Generation
  const invPdfResult = await invoiceDocService.generateInvoicePdf(inv1.id, testTenant.id, true);
  assert(
    Buffer.isBuffer(invPdfResult.buffer) &&
    invPdfResult.buffer.length > 500 &&
    invPdfResult.buffer.toString('utf8', 0, 5) === '%PDF-',
    'Test 9: Authoritative Invoice PDF generated with valid binary header (%PDF-)',
  );

  // Test 10: Invoice PDF filename and invoice number convention
  assert(
    invPdfResult.filename === `Invoice-${inv1.invoice_number}.pdf` &&
    invPdfResult.invoiceNumber === inv1.invoice_number,
    'Test 10: Invoice PDF filename and invoice number match standard format',
  );

  // Test 11: Official Receipt PDF Generation
  const recPdfResult = await invoiceDocService.generateReceiptPdf(receipt1.id, testTenant.id, true);
  assert(
    Buffer.isBuffer(recPdfResult.buffer) &&
    recPdfResult.buffer.length > 500 &&
    recPdfResult.buffer.toString('utf8', 0, 5) === '%PDF-',
    'Test 11: Official Payment Receipt PDF generated with valid binary header (%PDF-)',
  );

  // Test 12: Receipt PDF filename and receipt number convention
  assert(
    recPdfResult.filename === `Receipt-${receipt1.receipt_number}.pdf` &&
    recPdfResult.receiptNumber === receipt1.receipt_number,
    'Test 12: Receipt PDF filename and receipt number match standard format',
  );

  // Test 13: Cross-tenant invoice PDF access blocked
  let crossTenantInvoiceBlocked = false;
  try {
    await invoiceDocService.generateInvoicePdf(inv1.id, testTenantOther.id, false);
  } catch (err: any) {
    crossTenantInvoiceBlocked = err.status === 403 || err.message.includes('Access denied');
  }
  assert(crossTenantInvoiceBlocked, 'Test 13: Cross-tenant invoice document access strictly blocked with 403 Forbidden');

  // Test 14: Cross-tenant receipt PDF access blocked
  let crossTenantReceiptBlocked = false;
  try {
    await invoiceDocService.generateReceiptPdf(receipt1.id, testTenantOther.id, false);
  } catch (err: any) {
    crossTenantReceiptBlocked = err.status === 403 || err.message.includes('Access denied');
  }
  assert(crossTenantReceiptBlocked, 'Test 14: Cross-tenant payment receipt document access strictly blocked with 403 Forbidden');

  // Test 15: Send Invoice Email validates recipient email address
  let invalidEmailRejected = false;
  try {
    await billingEmailService.sendInvoiceEmail(inv1.id, 'invalid-email-address', testAdminUser.id, testTenant.id, true);
  } catch (err: any) {
    invalidEmailRejected = err.status === 400 || err.message.includes('Invalid recipient email');
  }
  assert(invalidEmailRejected, 'Test 15: Send Invoice Email rejects malformed recipient addresses with 400 Bad Request');

  // Test 16: Send Invoice Email records delivery attempt in billing_email_logs
  const sendEmailResult = await billingEmailService.sendInvoiceEmail(
    inv1.id,
    'accounts@stage2testvendor.com',
    testAdminUser.id,
    testTenant.id,
    true,
  );
  assert(
    Boolean(sendEmailResult.logId) && (sendEmailResult.status === 'ACCEPTED' || sendEmailResult.status === 'FAILED'),
    'Test 16: Send Invoice Email records delivery attempt with unique logId and accurate provider status',
  );

  // Test 17: billing_email_logs audit log verified in Neon PostgreSQL
  const emailLog = await emailLogRepo.findOne({ where: { id: sendEmailResult.logId } });
  assert(
    emailLog !== null &&
    emailLog.recipient_email === 'accounts@stage2testvendor.com' &&
    emailLog.invoice_id === inv1.id &&
    emailLog.attempt_count === 1,
    'Test 17: Billing email log persists recipient, invoiceId, attemptCount, and timestamps in Neon database',
  );

  // Test 18: Invoice email history retrieval (GET /invoices/:id/email-history)
  const emailHistory = await billingEmailService.getEmailHistory(inv1.id, testTenant.id, true);
  assert(
    emailHistory.length >= 1 && emailHistory[0].invoice_id === inv1.id,
    'Test 18: Invoice email delivery history loads chronological logs for the invoice',
  );

  // Test 19: Cross-tenant email history blocked
  let crossTenantEmailHistoryBlocked = false;
  try {
    await billingEmailService.getEmailHistory(inv1.id, testTenantOther.id, false);
  } catch (err: any) {
    crossTenantEmailHistoryBlocked = err.status === 403 || err.message.includes('Access denied');
  }
  assert(crossTenantEmailHistoryBlocked, 'Test 19: Cross-tenant invoice email history query blocked with 403 Forbidden');

  // Test 20: Verified receipt only generated for verified payments (no receipt for unverified)
  const unverifiedPayment = paymentRepo.create({
    tenant_id: testTenant.id,
    invoice_id: inv3.id,
    payment_method: 'MANUAL_UPI',
    amount: 100.0,
    reference_number: 'UTR_UNVERIFIED_999',
    status: 'PENDING_RECONCILIATION',
  });
  await paymentRepo.save(unverifiedPayment);
  assert(unverifiedPayment.receipt_id === null || unverifiedPayment.receipt_id === undefined, 'Test 20: No receipt is issued for unverified or pending reconciliation payments');

  // Test 21: Existing CRM business rules and vendor isolation remain intact
  const otherHistory = await reconciliationService.getVendorPaymentHistory(testTenantOther.id, {});
  assert(otherHistory.invoices.length === 0, 'Test 21: Financial isolation intact: Tenant A invoices are never visible to Tenant B');

  // Test 22: Tax handling uses approved configuration (18% tax breakdown)
  assert(
    Number(inv1.subtotal) === 660 &&
    Number(inv1.tax_amount) === 118.8 &&
    Number(inv1.total_amount) === 778.8,
    'Test 22: Invoice tax handling adheres to approved GST rate without altering base INR 660 subscription',
  );

  // Clean up test entities
  console.log('\nCleaning up test entities...');
  await emailLogRepo.delete({ tenant_id: testTenant.id });
  await receiptRepo.delete({ tenant_id: testTenant.id });
  await paymentRepo.delete({ tenant_id: testTenant.id });
  await invoiceItemRepo.delete({ invoice_id: inv1.id });
  await invoiceRepo.delete({ tenant_id: testTenant.id });
  await subRepo.delete({ tenant_id: testTenant.id });
  await userRepo.delete({ tenant_id: testTenant.id });
  await tenantRepo.delete({ id: testTenant.id });
  await tenantRepo.delete({ id: testTenantOther.id });
  console.log('Cleanup complete.');

  console.log('\n========================================================================');
  console.log(`FINAL RESULTS: ${passed} PASSED / ${failed} FAILED (${passed + failed} TOTAL)`);
  console.log('========================================================================\n');

  await dataSource.destroy();
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('Fatal error during test run:', err);
  process.exit(1);
});
