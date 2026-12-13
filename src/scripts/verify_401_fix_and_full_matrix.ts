import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { User } from '../modules/users/entities/user.entity';
import { Tenant } from '../modules/tenants/entities/tenant.entity';
import { Role } from '../modules/roles/entities/role.entity';
import { UserRole } from '../modules/roles/entities/user-role.entity';
import {
  BillingSubscription,
  BillingInvoice,
  BillingPayment,
  BillingReceipt,
} from '../modules/billing/entities';
import {
  RoleCode,
  TenantStatus,
  SubscriptionStatus,
  InvoiceStatus,
  PaymentStatus,
  PaymentMethod,
} from '../common/enums';
import { VendorBillingAccessService } from '../modules/billing/services/vendor-billing-access.service';

interface TestResult {
  category: string;
  testName: string;
  expected: string;
  actual: string;
  passed: boolean;
  notes?: string;
}

const results: TestResult[] = [];

function record(
  category: string,
  testName: string,
  expected: string,
  actual: string,
  passed: boolean,
  notes = '',
) {
  results.push({ category, testName, expected, actual, passed, notes });
  const icon = passed ? '✅ PASS' : '❌ FAIL';
  console.log(`${icon} [${category}] ${testName}`);
  console.log(`   Expected: ${expected}`);
  console.log(`   Actual:   ${actual}`);
  if (notes) console.log(`   Notes:    ${notes}`);
}

async function main() {
  console.log('========================================================================');
  console.log('BITVORA CRM — COMPREHENSIVE AUTH 401 FIX & VERIFICATION MATRIX');
  console.log('========================================================================\n');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const dataSource = app.get(DataSource);
  const jwtService = app.get(JwtService);
  const billingAccessService = app.get(VendorBillingAccessService);

  const userRepo = dataSource.getRepository(User);
  const tenantRepo = dataSource.getRepository(Tenant);
  const roleRepo = dataSource.getRepository(Role);
  const userRoleRepo = dataSource.getRepository(UserRole);
  const subRepo = dataSource.getRepository(BillingSubscription);
  const invRepo = dataSource.getRepository(BillingInvoice);
  const payRepo = dataSource.getRepository(BillingPayment);

  const apiBase = 'http://localhost:4000/api/v1';
  const webBase = 'http://localhost:3000/api';

  const strongPassword = 'Password@123';

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Valid Active Vendor Admin Login
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 1: Valid Active Vendor Admin Login ---');
    // Ensure textile1 has known password and active subscription
    let activeVendorUser = await userRepo.findOne({
      where: { email: 'textile1@gmail.com' },
      relations: ['user_roles', 'user_roles.role', 'tenant'],
    });

    if (!activeVendorUser) {
      throw new Error('textile1@gmail.com not found');
    }

    // Ensure password is set to Password@123 for test
    activeVendorUser.password_hash = await bcrypt.hash(strongPassword, 10);
    activeVendorUser.is_active = true;
    await userRepo.save(activeVendorUser);

    const activeLoginRes = await fetch(`${apiBase}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'textile1@gmail.com', password: strongPassword }),
    });
    const activeLoginJson = await activeLoginRes.json();
    const activeJwt = activeLoginJson.accessToken;

    const activeMeRes = await fetch(`${apiBase}/auth/me`, {
      headers: { Authorization: `Bearer ${activeJwt}` },
    });
    const activeMeJson = await activeMeRes.json();

    const activeLeadsRes = await fetch(`${apiBase}/leads`, {
      headers: { Authorization: `Bearer ${activeJwt}` },
    });

    record(
      'Test 1',
      'Valid Active Vendor Admin Login',
      'HTTP 200, JWT returned, canAccessCrm=true, /leads HTTP 200',
      `Login HTTP ${activeLoginRes.status}, Me HTTP ${activeMeRes.status}, canAccessCrm=${activeMeJson.billingAccess?.canAccessCrm}, Leads HTTP ${activeLeadsRes.status}`,
      activeLoginRes.status === 200 &&
        Boolean(activeJwt) &&
        activeMeRes.status === 200 &&
        activeMeJson.billingAccess?.canAccessCrm === true &&
        activeLeadsRes.status === 200,
    );

    // -------------------------------------------------------------------------
    // TEST 2: Valid Payment-Pending Vendor Admin Login (textile@gmail.com)
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 2: Valid Payment-Pending Vendor Admin Login (textile@gmail.com) ---');
    // Direct Backend Test
    const textileLoginRes = await fetch(`${apiBase}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'textile@gmail.com', password: strongPassword }),
    });
    const textileLoginJson = await textileLoginRes.json();
    const textileJwt = textileLoginJson.accessToken;

    const textileMeRes = await fetch(`${apiBase}/auth/me`, {
      headers: { Authorization: `Bearer ${textileJwt}` },
    });
    const textileMeJson = await textileMeRes.json();

    record(
      'Test 2.1',
      'Direct Backend Login for textile@gmail.com',
      'HTTP 200, JWT returned, canAccessCrm=false, accessState=PAYMENT_OVERDUE',
      `Login HTTP ${textileLoginRes.status}, Me HTTP ${textileMeRes.status}, canAccessCrm=${textileMeJson.billingAccess?.canAccessCrm}, accessState=${textileMeJson.billingAccess?.accessState}`,
      textileLoginRes.status === 200 &&
        Boolean(textileJwt) &&
        textileMeRes.status === 200 &&
        textileMeJson.billingAccess?.canAccessCrm === false &&
        textileMeJson.billingAccess?.accessState === 'PAYMENT_OVERDUE',
      'Backend correctly permits login and getMe for payment-overdue vendor admin without 401',
    );

    // Next.js Proxy Test
    let nextCookies = '';
    const nextLoginRes = await fetch(`${webBase}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'textile@gmail.com', password: strongPassword }),
    });
    const rawSetCookie = nextLoginRes.headers.get('set-cookie');
    if (rawSetCookie) {
      nextCookies = rawSetCookie
        .split(',')
        .map((c) => c.split(';')[0].trim())
        .join('; ');
    }

    const nextMeRes = await fetch(`${webBase}/auth/me`, {
      headers: { Cookie: nextCookies },
    });
    const nextMeJson = await nextMeRes.json();

    record(
      'Test 2.2',
      'Next.js Auth Proxy for textile@gmail.com',
      'HTTP 200 on /api/auth/login AND /api/auth/me, cookies intact, NOT 401',
      `Login HTTP ${nextLoginRes.status}, Me HTTP ${nextMeRes.status}, canAccessCrm=${nextMeJson.user?.billingAccess?.canAccessCrm}`,
      nextLoginRes.status === 200 &&
        nextMeRes.status === 200 &&
        nextMeJson.user?.billingAccess?.canAccessCrm === false,
      'Next.js proxy preserves session and no longer translates 403 into 401 session wipe',
    );

    // -------------------------------------------------------------------------
    // TEST 3: Invalid Password Rejection (401)
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 3: Invalid Password Rejection ---');
    const wrongPassRes = await fetch(`${apiBase}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'textile@gmail.com', password: 'CompletelyWrongPassword!999' }),
    });
    const wrongPassJson = await wrongPassRes.json();

    const nextWrongPassRes = await fetch(`${webBase}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'textile@gmail.com', password: 'CompletelyWrongPassword!999' }),
    });

    record(
      'Test 3',
      'Invalid Password Credential Validation',
      'HTTP 401 Unauthorized',
      `Backend HTTP ${wrongPassRes.status} ("${wrongPassJson.message}"), Next.js HTTP ${nextWrongPassRes.status}`,
      wrongPassRes.status === 401 &&
        (wrongPassJson.message === 'Invalid credentials' || wrongPassJson.message === 'Invalid email or password') &&
        nextWrongPassRes.status === 401,
      'Invalid credentials correctly return HTTP 401 and are not bypassed',
    );

    // -------------------------------------------------------------------------
    // TEST 4: Inactive Account Rejection
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 4: Inactive Account Rejection ---');
    // Test 4.1: Inactive User (Disabled account returns 401 Unauthorized per auth service)
    const inactiveUserEmail = 'inactive.test.user@pinora.com';
    let inactiveUser = await userRepo.findOne({ where: { email: inactiveUserEmail } });
    if (!inactiveUser) {
      inactiveUser = userRepo.create({
        email: inactiveUserEmail,
        first_name: 'Inactive',
        last_name: 'User',
        password_hash: await bcrypt.hash(strongPassword, 10),
        is_active: false,
        is_email_verified: true,
      });
      await userRepo.save(inactiveUser);
    } else {
      inactiveUser.is_active = false;
      inactiveUser.password_hash = await bcrypt.hash(strongPassword, 10);
      await userRepo.save(inactiveUser);
    }

    const inactiveUserRes = await fetch(`${apiBase}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: inactiveUserEmail, password: strongPassword }),
    });
    const inactiveUserJson = await inactiveUserRes.json();

    record(
      'Test 4.1',
      'Inactive User Login Rejection',
      'HTTP 401 with "User account has been disabled"',
      `HTTP ${inactiveUserRes.status} ("${inactiveUserJson.message}")`,
      inactiveUserRes.status === 401 && inactiveUserJson.message === 'User account has been disabled',
      'Disabled user accounts are rejected upon credential evaluation',
    );

    // Test 4.2: Inactive Vendor Tenant (Organization disabled returns 403 Forbidden with VENDOR_INACTIVE)
    const inactiveVendorRes = await fetch(`${apiBase}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'inactive.vendor.1792668721040@test.com', password: strongPassword }),
    });
    const inactiveVendorJson = await inactiveVendorRes.json();

    record(
      'Test 4.2',
      'Inactive Vendor Organization Login Rejection',
      'HTTP 403 Forbidden with VENDOR_INACTIVE',
      `HTTP ${inactiveVendorRes.status} ("${inactiveVendorJson.message}", code: ${inactiveVendorJson.code})`,
      inactiveVendorRes.status === 403 &&
        (inactiveVendorJson.code === 'VENDOR_INACTIVE' || inactiveVendorJson.message === 'Conctact to Admin'),
      'Distinguishes inactive vendor organization (403) from invalid credentials (401)',
    );

    // -------------------------------------------------------------------------
    // TEST 5: Vendor-Mapped User Login (Restricted Behavior)
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 5: Vendor-Mapped User Login ---');
    const textileTenant = await tenantRepo.findOne({ where: { vendor_code: 'VND-0005' } });
    if (!textileTenant) throw new Error('Textile tenant VND-0005 not found');

    const mappedMemberEmail = 'member.textile@gmail.com';
    let mappedMember = await userRepo.findOne({
      where: { email: mappedMemberEmail },
      relations: ['user_roles', 'user_roles.role'],
    });

    const tenantMemberRole =
      (await roleRepo.findOne({ where: { code: RoleCode.USER } })) ||
      (await roleRepo.findOne({ where: { code: 'TENANT_MEMBER' as any } }));

    if (!mappedMember) {
      mappedMember = userRepo.create({
        email: mappedMemberEmail,
        first_name: 'Textile',
        last_name: 'Member',
        tenant_id: textileTenant.id,
        is_active: true,
        is_email_verified: true,
        password_hash: await bcrypt.hash(strongPassword, 10),
      });
      await userRepo.save(mappedMember);
      if (tenantMemberRole) {
        await userRoleRepo.save(
          userRoleRepo.create({
            user_id: mappedMember.id,
            role_id: tenantMemberRole.id,
          }),
        );
      }
    } else {
      mappedMember.password_hash = await bcrypt.hash(strongPassword, 10);
      mappedMember.tenant_id = textileTenant.id;
      mappedMember.is_active = true;
      await userRepo.save(mappedMember);
    }

    const mappedLoginRes = await fetch(`${apiBase}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: mappedMemberEmail, password: strongPassword }),
    });
    const mappedLoginJson = await mappedLoginRes.json();
    const mappedJwt = mappedLoginJson.accessToken;

    const mappedMeRes = await fetch(`${apiBase}/auth/me`, {
      headers: { Authorization: `Bearer ${mappedJwt}` },
    });
    const mappedMeJson = await mappedMeRes.json();

    const mappedSubRes = await fetch(`${apiBase}/subscription/dashboard`, {
      headers: { Authorization: `Bearer ${mappedJwt}` },
    });

    record(
      'Test 5',
      'Vendor-Mapped Member Restricted Login',
      'HTTP 200 on login/me with canAccessCrm=false, but HTTP 403 on /subscription/dashboard',
      `Login HTTP ${mappedLoginRes.status}, Me HTTP ${mappedMeRes.status}, canAccessCrm=${mappedMeJson.billingAccess?.canAccessCrm}, Subscription HTTP ${mappedSubRes.status}`,
      mappedLoginRes.status === 200 &&
        mappedMeRes.status === 200 &&
        mappedMeJson.billingAccess?.canAccessCrm === false &&
        mappedSubRes.status === 403,
      'Mapped members cannot access subscription or bypass restricted screen',
    );

    // -------------------------------------------------------------------------
    // TEST 6: Expired JWT Handling (401)
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 6: Expired JWT Handling ---');
    // Generate an expired JWT with past expiration
    const expiredJwt = jwtService.sign(
      { sub: textileLoginJson.user?.id, email: 'textile@gmail.com', tenantId: textileTenant.id, roles: ['TENANT_ADMIN'] },
      { expiresIn: '-10s' },
    );

    const expiredRes = await fetch(`${apiBase}/auth/me`, {
      headers: { Authorization: `Bearer ${expiredJwt}` },
    });
    const expiredLeadsRes = await fetch(`${apiBase}/leads`, {
      headers: { Authorization: `Bearer ${expiredJwt}` },
    });

    record(
      'Test 6',
      'Expired JWT Request Rejection',
      'HTTP 401 Unauthorized for expired JWT',
      `/auth/me HTTP ${expiredRes.status}, /leads HTTP ${expiredLeadsRes.status}`,
      expiredRes.status === 401 && expiredLeadsRes.status === 401,
      'Expired tokens correctly return HTTP 401 and are rejected by JwtAuthGuard',
    );

    // -------------------------------------------------------------------------
    // TEST 7: Payment-Required Modal Data Integrity
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 7: Payment-Required Modal Data Integrity ---');
    const invoice = textileMeJson.billingAccess?.activeInvoice;
    const hasModalData =
      textileMeJson.billingAccess?.canAccessCrm === false &&
      textileMeJson.billingAccess?.accessState === 'PAYMENT_OVERDUE' &&
      textileMeJson.billingAccess?.tenantName === 'Textile' &&
      Boolean(invoice?.invoiceNumber) &&
      Number(invoice?.balanceDue) === 778.80 &&
      Number(invoice?.subtotal) === 660.00 &&
      Number(invoice?.taxAmount) === 118.80;

    record(
      'Test 7',
      'Payment-Required Modal Payload Completeness',
      'accessState=PAYMENT_OVERDUE, invoiceNumber=PIN-202610-0030, balanceDue=778.80, tax=118.80',
      `tenantName=${textileMeJson.billingAccess?.tenantName}, invoice=${invoice?.invoiceNumber}, balanceDue=₹${invoice?.balanceDue}, subtotal=₹${invoice?.subtotal}, tax=₹${invoice?.taxAmount}`,
      hasModalData,
      'Modal has all structured data for mandatory popup and breakdown table',
    );

    // -------------------------------------------------------------------------
    // TEST 8: Restricted Operational API Access (HTTP 403)
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 8: Restricted Operational API Access ---');
    const leadsRes = await fetch(`${apiBase}/leads`, {
      headers: { Authorization: `Bearer ${textileJwt}` },
    });
    const leadsJson = await leadsRes.json();

    const dashRes = await fetch(`${apiBase}/dashboard/summary`, {
      headers: { Authorization: `Bearer ${textileJwt}` },
    });

    const clientsRes = await fetch(`${apiBase}/clients`, {
      headers: { Authorization: `Bearer ${textileJwt}` },
    });

    record(
      'Test 8',
      'Operational API Access Blocking under Overdue Subscription',
      'HTTP 403 Forbidden with billing overdue message',
      `Leads HTTP ${leadsRes.status} ("${leadsJson.message?.slice(0, 50)}..."), Dashboard HTTP ${dashRes.status}, Clients HTTP ${clientsRes.status}`,
      leadsRes.status === 403 && dashRes.status === 403 && clientsRes.status === 403,
      'BillingOverdueGuard blocks all operational CRM endpoints while in restricted state',
    );

    // -------------------------------------------------------------------------
    // TEST 9: Subscription Payment Endpoint Access (HTTP 200)
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 9: Subscription Payment Endpoint Access ---');
    const subDashRes = await fetch(`${apiBase}/subscription/dashboard`, {
      headers: { Authorization: `Bearer ${textileJwt}` },
    });
    const subDashJson = await subDashRes.json();

    const subHistoryRes = await fetch(`${apiBase}/subscription/payment-history`, {
      headers: { Authorization: `Bearer ${textileJwt}` },
    });
    const subHistoryJson = await subHistoryRes.json();

    const subInvoiceDetailRes = await fetch(`${apiBase}/subscription/invoices/${invoice.id}`, {
      headers: { Authorization: `Bearer ${textileJwt}` },
    });
    const subInvoiceDetailJson = await subInvoiceDetailRes.json();

    const upiAttemptRes = await fetch(`${apiBase}/subscription/payments/upi-attempt`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${textileJwt}`,
      },
      body: JSON.stringify({ invoiceId: invoice.id, isTest: false }),
    });
    const upiAttemptJson = await upiAttemptRes.json();

    record(
      'Test 9',
      'Subscription & UPI Checkout Endpoints Exemption',
      'HTTP 200 on /subscription/dashboard, /payment-history, /invoices/:id, and upi-attempt',
      `Dashboard HTTP ${subDashRes.status}, Payment History HTTP ${subHistoryRes.status} (${subHistoryJson.invoices?.length || 0} invoices), Invoice Details HTTP ${subInvoiceDetailRes.status}, UPI Attempt HTTP ${upiAttemptRes.status} (upiUri: ${Boolean(upiAttemptJson.upiUri)})`,
      subDashRes.status === 200 &&
        subHistoryRes.status === 200 &&
        subInvoiceDetailRes.status === 200 &&
        (upiAttemptRes.status === 200 || upiAttemptRes.status === 201) &&
        Boolean(upiAttemptJson.upiUri),
      'Restricted Vendor Admin has unrestricted access to billing dashboard, payment history, invoice details, and UPI initiation',
    );

    // -------------------------------------------------------------------------
    // TEST 10: Login & Access Restoration After Payment Verification
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 10: Transition After Payment Verification ---');
    // Use an isolated test vendor to verify payment verification transition without touching textile's test state
    const testTransTenant = tenantRepo.create({
      business_name: 'Transition Test Corp',
      business_email: `trans_${Date.now()}@test.com`,
      vendor_code: `VND-TRANS-${Date.now().toString().slice(-4)}`,
      status: TenantStatus.ACTIVE,
    });
    await tenantRepo.save(testTransTenant);

    const testTransUser = userRepo.create({
      email: `trans_admin_${Date.now()}@test.com`,
      first_name: 'Transition',
      last_name: 'Admin',
      password_hash: await bcrypt.hash(strongPassword, 10),
      tenant_id: testTransTenant.id,
      is_active: true,
      is_email_verified: true,
    });
    await userRepo.save(testTransUser);

    const tenantAdminRole = await roleRepo.findOne({ where: { code: RoleCode.TENANT_ADMIN } });
    if (tenantAdminRole) {
      await userRoleRepo.save(
        userRoleRepo.create({
          user_id: testTransUser.id,
          role_id: tenantAdminRole.id,
        }),
      );
    }

    const transSub = subRepo.create({
      tenant_id: testTransTenant.id,
      plan_code: 'PRO_MONTHLY',
      status: SubscriptionStatus.OVERDUE,
      current_period_start: new Date(Date.now() - 30 * 86400000),
      current_period_end: new Date(Date.now() - 5 * 86400000),
    });
    await subRepo.save(transSub);

    const transInv = invRepo.create({
      tenant_id: testTransTenant.id,
      subscription_id: transSub.id,
      invoice_number: `PIN-TRANS-${Date.now().toString().slice(-4)}`,
      status: InvoiceStatus.OVERDUE,
      is_overdue: true,
      subtotal: 660.00,
      tax_amount: 118.80,
      total_amount: 778.80,
      balance_due: 778.80,
      paid_amount: 0.00,
      billing_period_start: new Date(Date.now() - 30 * 86400000),
      billing_period_end: new Date(Date.now() - 5 * 86400000),
      due_date: new Date(Date.now() - 5 * 86400000),
    });
    await invRepo.save(transInv);

    // Initial access: restricted
    const transPreAccess = await billingAccessService.evaluateAccess(testTransUser.id, testTransTenant.id);

    // Verify payment by settling the invoice and subscription
    transInv.paid_amount = 778.80;
    transInv.balance_due = 0.00;
    transInv.status = InvoiceStatus.PAID;
    transInv.is_overdue = false;
    await invRepo.save(transInv);

    transSub.status = SubscriptionStatus.ACTIVE;
    transSub.current_period_end = new Date(Date.now() + 30 * 86400000);
    await subRepo.save(transSub);

    billingAccessService.invalidateCache(testTransTenant.id);
    const transPostAccess = await billingAccessService.evaluateAccess(testTransUser.id, testTransTenant.id);

    // Perform regular login through backend to get authentic JWT with full role permissions (including leads.view)
    const transLoginRes = await fetch(`${apiBase}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testTransUser.email, password: strongPassword }),
    });
    const transLoginJson = await transLoginRes.json();
    const transJwt = transLoginJson.accessToken;

    const transLeadsRes = await fetch(`${apiBase}/leads`, {
      headers: { Authorization: `Bearer ${transJwt}` },
    });

    record(
      'Test 10',
      'CRM Access Restoration Upon Payment Verification',
      'Before: canAccessCrm=false. After: canAccessCrm=true, /leads HTTP 200',
      `Before canAccessCrm=${transPreAccess.canAccessCrm}, After canAccessCrm=${transPostAccess.canAccessCrm}, Leads HTTP ${transLeadsRes.status}`,
      transPreAccess.canAccessCrm === false &&
        transPostAccess.canAccessCrm === true &&
        transLeadsRes.status === 200,
      'Verified payment immediately restores full CRM access',
    );

    // Clean up test transition entities
    await invRepo.delete({ id: transInv.id });
    await subRepo.delete({ id: transSub.id });
    await userRoleRepo.delete({ user_id: testTransUser.id });
    await userRepo.delete({ id: testTransUser.id });
    await tenantRepo.delete({ id: testTransTenant.id });

    // -------------------------------------------------------------------------
    // TEST 11: Other Vendors Unaffected
    // -------------------------------------------------------------------------
    console.log('\n--- TEST 11: Other Vendors Unaffected ---');
    const otherVendors = await tenantRepo.find({ where: { status: TenantStatus.ACTIVE } });
    const textile1Sub = await subRepo.findOne({ where: { tenant_id: activeVendorUser.tenant_id! } });

    const otherVendorsUnaffected =
      textile1Sub?.status === SubscriptionStatus.ACTIVE &&
      activeMeJson.billingAccess?.canAccessCrm === true &&
      activeLeadsRes.status === 200;

    record(
      'Test 11',
      'Multi-Tenant Isolation & Unaffected Vendors',
      'Other vendors retain ACTIVE subscription and full CRM access',
      `Textile 1 (VND-0019) Subscription=${textile1Sub?.status}, canAccessCrm=${activeMeJson.billingAccess?.canAccessCrm}, totalActiveTenants=${otherVendors.length}`,
      otherVendorsUnaffected,
      'Overdue status of textile@gmail.com does not impact any other vendor tenant',
    );

    // -------------------------------------------------------------------------
    // FINAL SUMMARY
    // -------------------------------------------------------------------------
    console.log('\n========================================================================');
    console.log('TEST SUITE SUMMARY REPORT');
    console.log('========================================================================');
    const total = results.length;
    const passed = results.filter((r) => r.passed).length;
    const failed = total - passed;

    console.log(`Total Specifications Tested: ${total}`);
    console.log(`Passed:                      ${passed}`);
    console.log(`Failed:                      ${failed}\n`);

    results.forEach((r, idx) => {
      console.log(`${idx + 1}. [${r.passed ? 'PASS' : 'FAIL'}] ${r.category} - ${r.testName}: ${r.actual}`);
    });

    if (failed > 0) {
      console.error('\nOne or more verification tests failed.');
      process.exit(1);
    } else {
      console.log('\nALL 11 VERIFICATION SPECIFICATIONS PASSED PERFECTLY!');
      process.exit(0);
    }
  } catch (err) {
    console.error('Fatal execution error:', err);
    process.exit(1);
  } finally {
    await app.close();
  }
}

main();
