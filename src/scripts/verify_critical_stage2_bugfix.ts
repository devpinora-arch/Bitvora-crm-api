import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource, Repository } from 'typeorm';
import { Tenant } from '../modules/tenants/entities/tenant.entity';
import { User } from '../modules/users/entities/user.entity';
import { Role } from '../modules/roles/entities/role.entity';
import { UserRole } from '../modules/roles/entities/user-role.entity';
import { BillingSubscription } from '../modules/billing/entities/billing-subscription.entity';
import { BillingInvoice } from '../modules/billing/entities/billing-invoice.entity';
import { BillingInvoiceItem } from '../modules/billing/entities/billing-invoice-item.entity';
import { BillingPayment } from '../modules/billing/entities/billing-payment.entity';
import { BillingPaymentAllocation } from '../modules/billing/entities/billing-payment-allocation.entity';
import { BillingReceipt } from '../modules/billing/entities/billing-receipt.entity';
import { BillingAuditLog } from '../modules/billing/entities/billing-audit-log.entity';
import { UserStatusHistory } from '../modules/users/entities/user-status-history.entity';
import { VendorStatusHistory } from '../modules/tenants/entities/vendor-status-history.entity';
import { VendorBillingAccessService } from '../modules/billing/services/vendor-billing-access.service';
import { TenantsService } from '../modules/tenants/tenants.service';
import { SubscriptionStatus, InvoiceStatus, RoleCode, TenantStatus, PaymentStatus } from '../common/enums';
import { PaymentsService } from '../modules/billing/services/payments.service';

async function runVerification() {
  console.log('====================================================');
  console.log('PINORA CRITICAL STAGE 2 BUGFIX VERIFICATION SUITE');
  console.log('====================================================\n');

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  const dataSource = app.get(DataSource);
  const billingAccessService = app.get(VendorBillingAccessService);
  const tenantsService = app.get(TenantsService);
  const paymentsService = app.get(PaymentsService);

  const tenantRepo = dataSource.getRepository(Tenant);
  const userRepo = dataSource.getRepository(User);
  const subRepo = dataSource.getRepository(BillingSubscription);
  const invoiceRepo = dataSource.getRepository(BillingInvoice);
  const paymentRepo = dataSource.getRepository(BillingPayment);

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, testName: string, details?: any) {
    total++;
    if (condition) {
      console.log(`[PASS] Test ${total}: ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] Test ${total}: ${testName}`);
      if (details) {
        console.error('Details:', details);
      }
      process.exitCode = 1;
    }
  }

  try {
    // ---------------------------------------------------------------
    // 1. VERIFY textile1@gmail.com DATABASE RECORD & STATE
    // ---------------------------------------------------------------
    console.log('\n--- PART 1: textile1@gmail.com Verification ---');
    const textileUser = await userRepo.findOne({
      where: { email: 'textile1@gmail.com' },
      relations: ['user_roles', 'user_roles.role', 'tenant'],
    });

    assert(Boolean(textileUser), 'textile1@gmail.com user record found in database');
    assert(Boolean(textileUser?.tenant_id), 'textile1@gmail.com is mapped to authorized tenant');

    const textileTenant = await tenantRepo.findOne({
      where: { id: textileUser!.tenant_id },
    });
    assert(Boolean(textileTenant), 'Tenant record for "Textile text" exists', {
      vendorCode: textileTenant?.vendor_code,
      name: textileTenant?.business_name,
    });

    const textileSub = await subRepo.findOne({
      where: { tenant_id: textileTenant!.id },
    });
    assert(Boolean(textileSub), 'Subscription record exists for Textile text');
    assert(textileSub?.is_grandfathered === false, 'New vendor is NOT classified as grandfathered');
    assert(textileSub?.plan_code === 'PRO_MONTHLY', 'Subscription plan code is PRO_MONTHLY');
    assert(textileSub?.trial_ends_at === null, 'Subscription is NOT an active trial demo');

    const textileInvoices = await invoiceRepo.find({
      where: { tenant_id: textileTenant!.id },
      order: { created_at: 'DESC' },
    });
    assert(textileInvoices.length > 0, 'Initial subscription invoice generated for Textile text');
    const initialInvoice = textileInvoices[0];
    assert(
      Number(initialInvoice.balance_due) > 0 && initialInvoice.status === InvoiceStatus.ISSUED,
      'Initial invoice is unpaid and in ISSUED status',
      {
        number: initialInvoice.invoice_number,
        total: initialInvoice.total_amount,
        balance: initialInvoice.balance_due,
      },
    );
    assert(
      Number(initialInvoice.total_amount) === 226.1,
      'Initial invoice accurately prorated for Oct 2026 (9 active days: INR 191.61 + 18% GST = INR 226.10)',
      { total: initialInvoice.total_amount, subtotal: initialInvoice.subtotal, tax: initialInvoice.tax_amount },
    );

    // ---------------------------------------------------------------
    // 2. VERIFY CENTRALIZED BILLING ACCESS EVALUATION
    // ---------------------------------------------------------------
    console.log('\n--- PART 2: textile1@gmail.com Access Evaluation ---');
    billingAccessService.invalidateCache(textileTenant!.id);
    const textileAccess = await billingAccessService.evaluateAccess(textileUser!.id, textileTenant!.id);

    assert(
      textileAccess.accessState === 'INITIAL_PAYMENT_REQUIRED',
      'Unpaid initial invoice evaluates to INITIAL_PAYMENT_REQUIRED',
      { accessState: textileAccess.accessState },
    );
    assert(textileAccess.canAccessCrm === false, 'canAccessCrm is strictly FALSE (locks CRM access)');
    assert(textileAccess.canViewBilling === true, 'Vendor Admin has canViewBilling = true');
    assert(textileAccess.canSubmitPayment === true, 'Vendor Admin has canSubmitPayment = true');
    assert(textileAccess.canLogout === true, 'Vendor Admin canLogout = true');
    assert(textileAccess.isTenantAdmin === true, 'textile1@gmail.com is identified as Vendor Admin');
    assert(Boolean(textileAccess.activeInvoice), 'activeInvoice details populated for mandatory payment popup', {
      invoiceNumber: textileAccess.activeInvoice?.invoiceNumber,
      balanceDue: textileAccess.activeInvoice?.balanceDue,
    });

    // ---------------------------------------------------------------
    // 3. VERIFY MAPPED USER RESTRICTION (Account Manager / Member)
    // ---------------------------------------------------------------
    console.log('\n--- PART 3: Mapped Member Access Evaluation ---');
    // Create temporary mapped member under Textile text
    const tempMemberRole = await dataSource.getRepository(Role).findOne({
      where: { code: RoleCode.USER },
    });
    const tempMember = userRepo.create({
      tenant_id: textileTenant!.id,
      email: `test_member_${Date.now()}@textile.com`,
      first_name: 'Staff',
      last_name: 'Member',
      phone: '9998887771',
      is_active: true,
      password_hash: 'dummyhash',
    });
    const savedMember = await userRepo.save(tempMember);
    if (tempMemberRole) {
      await dataSource.getRepository(UserRole).save(
        dataSource.getRepository(UserRole).create({
          user_id: savedMember.id,
          role_id: tempMemberRole.id,
        }),
      );
    }

    billingAccessService.invalidateCache(textileTenant!.id);
    const memberAccess = await billingAccessService.evaluateAccess(savedMember.id, textileTenant!.id);

    assert(
      memberAccess.accessState === 'INITIAL_PAYMENT_REQUIRED',
      'Mapped staff member evaluates to INITIAL_PAYMENT_REQUIRED',
    );
    assert(memberAccess.canAccessCrm === false, 'Staff member canAccessCrm is FALSE');
    assert(memberAccess.isTenantAdmin === false, 'Staff member isTenantAdmin is FALSE');
    assert(memberAccess.canSubmitPayment === false, 'Staff member CANNOT initiate platform payment');
    assert(memberAccess.canLogout === true, 'Staff member canLogout is TRUE');

    // Clean up temporary user
    await dataSource.getRepository(UserRole).delete({ user_id: savedMember.id });
    await userRepo.delete({ id: savedMember.id });

    // ---------------------------------------------------------------
    // 4. VERIFY NEW ONBOARDING PROVISIONS PAID SUBSCRIPTION & INVOICE
    // ---------------------------------------------------------------
    console.log('\n--- PART 4: New Vendor Creation Onboarding Flow ---');
    const newVendorEmail = `vendor_${Date.now()}@testcorp.com`;
    const newAdminEmail = `admin_${Date.now()}@testcorp.com`;
    const superAdminUser = await userRepo.findOne({
      where: { email: 'admin@pinora.com' },
      relations: ['user_roles', 'user_roles.role'],
    });

    const created = await tenantsService.create(superAdminUser!.id, {
      businessName: 'Automated Test Mill Pvt Ltd',
      businessEmail: newVendorEmail,
      businessPhone: '9876501234',
      adminName: 'Owner Admin',
      adminEmail: newAdminEmail,
      adminPhone: '9876501235',
      adminPassword: 'Password@123',
      status: TenantStatus.ACTIVE,
      subscriptionType: 'PAID',
    });

    const newTenantId = created.vendor.id;
    const newAdminId = created.admin.id;

    assert(Boolean(newTenantId), 'New vendor tenant created with code ' + created.vendor.vendorCode);

    const newSub = await subRepo.findOne({ where: { tenant_id: newTenantId } });
    assert(Boolean(newSub), 'New vendor automatically received BillingSubscription in transaction');
    assert(newSub?.is_grandfathered === false, 'New vendor is NEVER grandfathered');
    assert(newSub?.status === SubscriptionStatus.OVERDUE, 'Subscription status is OVERDUE before full verified payment');

    const newInvoices = await invoiceRepo.find({ where: { tenant_id: newTenantId } });
    assert(newInvoices.length === 1, 'Initial prorated invoice created in atomic onboarding transaction');
    assert(Number(newInvoices[0].balance_due) > 0, 'Initial invoice has balance due');

    billingAccessService.invalidateCache(newTenantId);
    const newVendorAccess = await billingAccessService.evaluateAccess(newAdminId, newTenantId);
    assert(
      newVendorAccess.accessState === 'INITIAL_PAYMENT_REQUIRED',
      'New vendor admin evaluates strictly to INITIAL_PAYMENT_REQUIRED',
    );
    assert(newVendorAccess.canAccessCrm === false, 'New vendor admin CANNOT access CRM without verified payment');

    // ---------------------------------------------------------------
    // 5. VERIFY PAYMENT VERIFICATION UNLOCKS ACCESS
    // ---------------------------------------------------------------
    console.log('\n--- PART 5: Verified Payment Settlement ---');
    const newInv = newInvoices[0];
    const totalDue = Number(newInv.total_amount);

    // Create payment attempt and manual payment
    const payment = paymentRepo.create({
      tenant_id: newTenantId,
      invoice_id: newInv.id,
      amount: totalDue,
      reference_number: `UTR-${Date.now()}`,
      status: PaymentStatus.PENDING_RECONCILIATION,
    });
    const savedPayment = await paymentRepo.save(payment);

    // Reconcile and verify payment via PaymentsService
    const reconcileResult = await paymentsService.reconcilePayment(
      savedPayment.id,
      superAdminUser,
      {
        status: PaymentStatus.VERIFIED,
        notes: 'Full initial payment verified by Platform Super Admin',
      },
    );

    assert(reconcileResult.success === true, 'Payment reconciled and verified successfully');
    assert(reconcileResult.vendorUnlocked === true, 'reconcileResult returns vendorUnlocked = true');

    // Re-evaluate access
    const unlockedAccess = await billingAccessService.evaluateAccess(newAdminId, newTenantId);
    assert(
      unlockedAccess.accessState === 'FULL_ACCESS',
      'Full verified settlement immediately unlocks to FULL_ACCESS',
      { accessState: unlockedAccess.accessState },
    );
    assert(unlockedAccess.canAccessCrm === true, 'canAccessCrm is now TRUE for Vendor Admin');

    // Clean up created test tenant
    await dataSource.getRepository(BillingPaymentAllocation).delete({ payment_id: savedPayment.id });
    await dataSource.getRepository(BillingReceipt).delete({ tenant_id: newTenantId });
    await dataSource.getRepository(BillingAuditLog).delete({ tenant_id: newTenantId });
    await dataSource.getRepository(BillingInvoiceItem).delete({ invoice_id: newInv.id });
    await paymentRepo.delete({ id: savedPayment.id });
    await invoiceRepo.delete({ tenant_id: newTenantId });
    await subRepo.delete({ tenant_id: newTenantId });
    await dataSource.getRepository(UserRole).delete({ user_id: newAdminId });
    await dataSource.getRepository(UserStatusHistory).delete({ user_id: newAdminId });
    await dataSource.getRepository(VendorStatusHistory).delete({ tenant_id: newTenantId });
    await userRepo.delete({ id: newAdminId });
    await tenantRepo.delete({ id: newTenantId });

    // ---------------------------------------------------------------
    // 6. SUMMARY
    // ---------------------------------------------------------------
    console.log('\n====================================================');
    console.log(`RESULTS: ${passed}/${total} TESTS PASSED`);
    console.log('====================================================\n');

    if (passed === total) {
      console.log('ALL TESTS PASSED SUCCESSFULLY! NO REGRESSIONS DETECTED.');
    } else {
      console.error(`FAILED: ${total - passed} tests failed.`);
      process.exitCode = 1;
    }
  } catch (err) {
    console.error('Fatal error during test suite execution:', err);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

runVerification();
