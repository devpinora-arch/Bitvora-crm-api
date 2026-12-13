import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import { User } from '../modules/users/entities/user.entity';
import { Tenant } from '../modules/tenants/entities/tenant.entity';
import {
  BillingSubscription,
  BillingInvoice,
  BillingPayment,
  BillingPaymentAttempt,
  BillingReceipt,
} from '../modules/billing/entities';
import { VendorBillingAccessService } from '../modules/billing/services/vendor-billing-access.service';
import { PaymentsService } from '../modules/billing/services/payments.service';
import { SubscriptionStatus, InvoiceStatus, PaymentStatus, RoleCode } from '../common/enums';

interface TestResult {
  step: string;
  expected: string;
  actual: string;
  passed: boolean;
  notes?: string;
}

const results: TestResult[] = [];

function record(step: string, expected: string, actual: string, passed: boolean, notes = '') {
  results.push({ step, expected, actual, passed, notes });
  const icon = passed ? '✅ PASS' : '❌ FAIL';
  console.log(`${icon} [${step}]`);
  console.log(`   Expected: ${expected}`);
  console.log(`   Actual:   ${actual}`);
  if (notes) console.log(`   Notes:    ${notes}`);
}

async function runSubscriptionLifecycleTest() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const dataSource = app.get(DataSource);
  const billingAccessService = app.get(VendorBillingAccessService);

  const targetEmail = 'textile@gmail.com';

  console.log(`\n======================================================================`);
  console.log(`BITVORA CRM — SUBSCRIPTION PAYMENT LIFECYCLE TEST FOR: ${targetEmail}`);
  console.log(`======================================================================\n`);

  // STEP 1: Verify Direct Vendor Admin Identification
  const user = await dataSource.getRepository(User).findOne({
    where: { email: targetEmail },
    relations: ['user_roles', 'user_roles.role', 'tenant'],
  });

  if (!user || !user.tenant_id) {
    throw new Error(`User ${targetEmail} not found or has no tenant.`);
  }

  const isTenantAdmin = user.user_roles?.some((ur) => ur.role?.code === RoleCode.TENANT_ADMIN);
  const isSuperAdmin = user.user_roles?.some((ur) => ur.role?.code === RoleCode.SUPER_ADMIN);

  record(
    'Step 1: Direct Vendor Admin Role Validation',
    'User must be direct TENANT_ADMIN and not SUPER_ADMIN',
    `isTenantAdmin=${isTenantAdmin}, isSuperAdmin=${isSuperAdmin}, tenantId=${user.tenant_id}`,
    isTenantAdmin && !isSuperAdmin,
  );

  const tenant = await dataSource.getRepository(Tenant).findOne({ where: { id: user.tenant_id } });
  record(
    'Step 2: Tenant Organization Resolution',
    'Tenant must be Textile (VND-0005) with status ACTIVE',
    `business_name=${tenant?.business_name}, code=${tenant?.vendor_code}, status=${tenant?.status}`,
    tenant?.business_name === 'Textile' && tenant?.vendor_code === 'VND-0005' && tenant?.status === 'ACTIVE',
  );

  // STEP 3: Initial Subscription State (Post-Reset)
  billingAccessService.invalidateCache(user.tenant_id);
  const initialAccess = await billingAccessService.evaluateAccess(user.id, user.tenant_id);
  record(
    'Step 3: Initial Restricted State (PAYMENT_PENDING / PAYMENT_OVERDUE)',
    'canAccessCrm=false, outstandingAmount=778.80',
    `canAccessCrm=${initialAccess.canAccessCrm}, state=${initialAccess.accessState}, outstanding=₹${initialAccess.outstandingAmount}`,
    initialAccess.canAccessCrm === false && initialAccess.outstandingAmount === 778.80,
  );

  record(
    'Step 4: Active Invoice Bound to Session',
    'Invoice exists with balanceDue=778.80 and status=ISSUED',
    `invoiceNumber=${initialAccess.activeInvoice?.invoiceNumber}, balanceDue=₹${initialAccess.activeInvoice?.balanceDue}, status=${initialAccess.activeInvoice?.status}`,
    Boolean(initialAccess.activeInvoice && initialAccess.activeInvoice.balanceDue === 778.80),
  );

  // STEP 5: Test API Authentication
  const baseUrl = 'http://localhost:4000/api/v1';

  let vendorJwt = '';
  try {
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: targetEmail, password: 'Password@123' }),
    });
    const loginJson = await loginRes.json();
    vendorJwt = loginJson.accessToken || '';
  } catch (e: any) {
    console.error('Login error:', e.message);
  }

  record(
    'Step 5: Authentication & JWT Generation',
    'Successful login returns valid JWT token',
    vendorJwt ? `JWT obtained (${vendorJwt.slice(0, 20)}...)` : 'Failed to obtain JWT',
    Boolean(vendorJwt),
  );

  // STEP 6: Operational Endpoint Blocking (Leads)
  const leadsRes = await fetch(`${baseUrl}/leads`, {
    headers: { Authorization: `Bearer ${vendorJwt}` },
  });
  record(
    'Step 6: Operational CRM Endpoint Blocking (/leads)',
    'HTTP 403 Forbidden with BILLING_OVERDUE / INITIAL_PAYMENT_REQUIRED',
    `HTTP ${leadsRes.status}`,
    leadsRes.status === 403,
    'Vendor Admin is strictly blocked by BillingOverdueGuard from accessing leads while payment is pending',
  );

  // STEP 7: Operational Endpoint Blocking (Dashboard Summary)
  const dashRes = await fetch(`${baseUrl}/dashboard/summary`, {
    headers: { Authorization: `Bearer ${vendorJwt}` },
  });
  record(
    'Step 7: Dashboard Operational Data Blocking (/dashboard/summary)',
    'HTTP 403 Forbidden',
    `HTTP ${dashRes.status}`,
    dashRes.status === 403,
    'Vendor Admin is blocked from accessing sensitive dashboard KPIs',
  );

  // STEP 8: Allowed Access to Subscription Endpoints
  const subDashRes = await fetch(`${baseUrl}/subscription/dashboard`, {
    headers: { Authorization: `Bearer ${vendorJwt}` },
  });
  const subDashJson = await subDashRes.json();
  const subAllowed = subDashRes.status === 200 && subDashJson.subscription?.planCode === 'PRO_MONTHLY';
  record(
    'Step 8: Billing-Only Exemption for Subscription Dashboard',
    'HTTP 200 with subscription dashboard payload',
    `HTTP ${subDashRes.status}, plan=${subDashJson.subscription?.planCode}, invoice=${subDashJson.activeInvoice?.invoiceNumber}`,
    subAllowed,
    'Vendor Admin has explicit permission to view their billing status and unpaid invoice',
  );

  // STEP 9: Dynamic UPI QR Attempt Generation
  const invoiceId = initialAccess.activeInvoice!.id;
  const upiRes = await fetch(`${baseUrl}/subscription/payments/upi-attempt`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${vendorJwt}`,
    },
    body: JSON.stringify({ invoiceId, isTest: false }),
  });
  const upiJson = await upiRes.json();
  record(
    'Step 9: Dynamic UPI QR Attempt Generation',
    'HTTP 200/201 with dynamic UPI QR string and orderId',
    `HTTP ${upiRes.status}, upiUri=${upiJson.upiUri?.slice(0, 30)}..., amount=₹${upiJson.amount}`,
    (upiRes.status === 200 || upiRes.status === 201) && Boolean(upiJson.upiUri),
    `Generated dynamic QR code for payee: ${upiJson.payeeName || 'Bitvora Bithaven'}`,
  );

  // STEP 10: Payment Submission (UTR: AWAITING_VERIFICATION)
  const testUtr = `UTR-TEXTILE-${Date.now()}`;
  const submitRes = await fetch(`${baseUrl}/subscription/payments/submit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${vendorJwt}`,
    },
    body: JSON.stringify({
      invoiceId,
      paymentMethod: 'MANUAL_UPI',
      amount: 778.80,
      referenceNumber: testUtr,
      paymentDate: new Date().toISOString(),
      notes: 'Initial full payment submission awaiting admin verification',
    }),
  });
  const submitJson = await submitRes.json();
  record(
    'Step 10: Payment Submission with UTR',
    'HTTP 200/201, payment status PENDING_RECONCILIATION',
    `HTTP ${submitRes.status}, status=${submitJson.payment?.status}, id=${submitJson.payment?.id}`,
    (submitRes.status === 200 || submitRes.status === 201) && submitJson.payment?.status === PaymentStatus.PENDING_RECONCILIATION,
  );

  const paymentId = submitJson.payment?.id;

  // STEP 11: Verify Unverified Payment Does NOT Unlock CRM
  billingAccessService.invalidateCache(user.tenant_id);
  const postSubmitAccess = await billingAccessService.evaluateAccess(user.id, user.tenant_id);
  const leadsStillBlocked = (await fetch(`${baseUrl}/leads`, { headers: { Authorization: `Bearer ${vendorJwt}` } })).status === 403;
  record(
    'Step 11: Unverified Payment Access Restriction Enforcement',
    'canAccessCrm=false and /leads HTTP 403',
    `canAccessCrm=${postSubmitAccess.canAccessCrm}, leadsStatus=${leadsStillBlocked ? 403 : 200}`,
    postSubmitAccess.canAccessCrm === false && leadsStillBlocked,
    'Submitted payment awaiting verification MUST NOT unlock CRM',
  );

  // STEP 12: Super Admin Login & Rejection Testing
  const adminRes = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@pinora.com', password: 'Password@123' }),
  });
  const adminJson = await adminRes.json();
  const adminJwt = adminJson.accessToken || '';

  // Reject the first payment attempt to verify rejection flow
  const rejectRes = await fetch(`${baseUrl}/admin/payments/${paymentId}/reject`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminJwt}`,
    },
    body: JSON.stringify({
      rejectionReason: 'Invalid bank transaction reference. Please re-submit correct UTR.',
      notes: 'Rejection test',
    }),
  });
  const rejectJson = await rejectRes.json();
  billingAccessService.invalidateCache(user.tenant_id);
  const postRejectAccess = await billingAccessService.evaluateAccess(user.id, user.tenant_id);
  const leadsAfterReject = (await fetch(`${baseUrl}/leads`, { headers: { Authorization: `Bearer ${vendorJwt}` } })).status === 403;

  record(
    'Step 12: Platform Super Admin Payment Rejection Test',
    'Payment status=REJECTED, rejection reason recorded, canAccessCrm=false',
    `paymentStatus=${rejectJson.payment?.status}, rejectionReason="${rejectJson.payment?.rejection_reason}", leadsStatus=${leadsAfterReject ? 403 : 200}`,
    rejectJson.payment?.status === PaymentStatus.REJECTED && postRejectAccess.canAccessCrm === false && leadsAfterReject,
    'Rejected payment preserves restriction on CRM access',
  );

  // STEP 13: Partial Payment Submission & Partial Verification
  const partialUtr = `UTR-PARTIAL-${Date.now()}`;
  const partialSubmitRes = await fetch(`${baseUrl}/subscription/payments/submit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${vendorJwt}`,
    },
    body: JSON.stringify({
      invoiceId,
      paymentMethod: 'MANUAL_UPI',
      amount: 300.00,
      referenceNumber: partialUtr,
      paymentDate: new Date().toISOString(),
      notes: 'Partial payment submission of ₹300',
    }),
  });
  const partialSubmitJson = await partialSubmitRes.json();
  const partialPaymentId = partialSubmitJson.payment?.id;

  const partialVerifyRes = await fetch(`${baseUrl}/admin/payments/${partialPaymentId}/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminJwt}`,
    },
    body: JSON.stringify({
      verifiedAmount: 300.00,
      notes: 'Partial settlement: ₹300 verified of ₹778.80',
    }),
  });
  const partialVerifyJson = await partialVerifyRes.json();

  billingAccessService.invalidateCache(user.tenant_id);
  const postPartialAccess = await billingAccessService.evaluateAccess(user.id, user.tenant_id);
  const leadsAfterPartial = (await fetch(`${baseUrl}/leads`, { headers: { Authorization: `Bearer ${vendorJwt}` } })).status === 403;

  record(
    'Step 13: Partial Payment Verification (₹300)',
    'Invoice PARTIALLY_PAID, balanceDue=478.80, canAccessCrm=false',
    `invoiceStatus=${partialVerifyJson.invoice?.status}, balanceDue=₹${partialVerifyJson.invoice?.balance_due}, canAccessCrm=${postPartialAccess.canAccessCrm}`,
    partialVerifyJson.invoice?.status === InvoiceStatus.PARTIALLY_PAID &&
      partialVerifyJson.invoice?.balance_due === 478.80 &&
      postPartialAccess.canAccessCrm === false &&
      leadsAfterPartial,
    'Partial payment updates ledger but does NOT unlock CRM access',
  );

  // STEP 14: Final Settlement Payment (Remaining ₹478.80) & Full Verification
  const finalUtr = `UTR-FINAL-${Date.now()}`;
  const finalSubmitRes = await fetch(`${baseUrl}/subscription/payments/submit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${vendorJwt}`,
    },
    body: JSON.stringify({
      invoiceId,
      paymentMethod: 'MANUAL_UPI',
      amount: 478.80,
      referenceNumber: finalUtr,
      paymentDate: new Date().toISOString(),
      notes: 'Final settlement payment for remaining ₹478.80',
    }),
  });
  const finalSubmitJson = await finalSubmitRes.json();
  const finalPaymentId = finalSubmitJson.payment?.id;

  const fullVerifyRes = await fetch(`${baseUrl}/admin/payments/${finalPaymentId}/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminJwt}`,
    },
    body: JSON.stringify({
      verifiedAmount: 478.80,
      notes: 'Full settlement verified by Super Admin',
    }),
  });
  const fullVerifyJson = await fullVerifyRes.json();

  billingAccessService.invalidateCache(user.tenant_id);
  const postFullAccess = await billingAccessService.evaluateAccess(user.id, user.tenant_id);

  record(
    'Step 14: Full Verified Settlement (Invoice Settled to ₹0)',
    'Invoice status=PAID, balanceDue=0, vendorUnlocked=true, canAccessCrm=true',
    `invoiceStatus=${fullVerifyJson.invoice?.status}, balanceDue=₹${fullVerifyJson.invoice?.balance_due}, vendorUnlocked=${fullVerifyJson.vendorUnlocked}, canAccessCrm=${postFullAccess.canAccessCrm}`,
    fullVerifyJson.invoice?.status === InvoiceStatus.PAID &&
      fullVerifyJson.invoice?.balance_due === 0 &&
      fullVerifyJson.vendorUnlocked === true &&
      postFullAccess.canAccessCrm === true,
    'Subscription and CRM access fully unlocked upon full verified settlement',
  );

  // STEP 15: Operational CRM Access Restoration Verification
  const leadsAfterFull = await fetch(`${baseUrl}/leads`, { headers: { Authorization: `Bearer ${vendorJwt}` } });
  const dashAfterFull = await fetch(`${baseUrl}/dashboard/summary`, { headers: { Authorization: `Bearer ${vendorJwt}` } });

  record(
    'Step 15: Operational CRM Access Restoration (/leads & /dashboard/summary)',
    'HTTP 200 OK for operational endpoints',
    `leadsHTTP=${leadsAfterFull.status}, dashHTTP=${dashAfterFull.status}`,
    leadsAfterFull.status === 200 && dashAfterFull.status === 200,
    'Vendor Admin now successfully accesses CRM modules without restriction!',
  );

  // STEP 16: Financial Receipts & Historical Ledger Auditability
  const receipts = await dataSource.getRepository(BillingReceipt).find({ where: { tenant_id: user.tenant_id } });
  record(
    'Step 16: Financial Receipts & Audit Ledger Generation',
    'Generated receipts with verified amounts',
    `receiptCount=${receipts.length}, receipts=${receipts.map((r) => `${r.receipt_number}: ₹${r.amount}`).join(', ')}`,
    receipts.length >= 2,
    'Every verified payment generates an immutable receipt with audit metadata',
  );

  // STEP 17: Multi-Tenant Isolation Verification
  const otherTenants = await dataSource.getRepository(Tenant).find();
  const textile1 = otherTenants.find((t) => t.business_name?.includes('Textile 1') || t.vendor_code === 'VND-0019');
  let textile1Sub = null;
  if (textile1) {
    textile1Sub = await dataSource.getRepository(BillingSubscription).findOne({ where: { tenant_id: textile1.id } });
  }

  record(
    'Step 17: Multi-Tenant Data & Access Isolation',
    'Other vendors (e.g. Textile 1 / VND-0019) completely unaffected',
    `textile1Status=${textile1Sub?.status || 'N/A'}, totalTenants=${otherTenants.length}`,
    textile1Sub !== null && textile1Sub?.status === SubscriptionStatus.ACTIVE,
    'No cross-tenant data leakage or state pollution',
  );

  console.log(`\n======================================================================`);
  console.log(`TEST SUITE SUMMARY`);
  console.log(`======================================================================`);
  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = total - passed;
  console.log(`Total Steps: ${total}`);
  console.log(`Passed:      ${passed}`);
  console.log(`Failed:      ${failed}`);

  results.forEach((r, idx) => {
    console.log(`${idx + 1}. [${r.passed ? 'PASS' : 'FAIL'}] ${r.step}: ${r.actual}`);
  });

  await app.close();
  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runSubscriptionLifecycleTest().catch((err) => {
  console.error('[FATAL ERROR]', err);
  process.exit(1);
});
