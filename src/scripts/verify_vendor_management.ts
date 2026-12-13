import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import { TenantsService } from '../modules/tenants/tenants.service';
import { TeamMembersService } from '../modules/team-members/team-members.service';
import { AccountManagersService } from '../modules/account-managers/account-managers.service';
import { LeadsService } from '../modules/leads/leads.service';
import { AuthService } from '../modules/auth/auth.service';
import { JwtStrategy } from '../modules/auth/strategies/jwt.strategy';
import { Tenant } from '../modules/tenants/entities/tenant.entity';
import { VendorStatusHistory } from '../modules/tenants/entities/vendor-status-history.entity';
import { User } from '../modules/users/entities/user.entity';
import { RoleCode, TenantStatus } from '../common/enums';
import { BadRequestException, ConflictException, ForbiddenException, HttpException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

async function runVendorManagementVerification() {
  console.log('======================================================================');
  console.log('PINORA VENDOR MANAGEMENT & TENANT-WIDE ACCESS CONTROL VERIFICATION');
  console.log('======================================================================\n');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });

  const dataSource = app.get(DataSource);
  const tenantsService = app.get(TenantsService);
  const teamMembersService = app.get(TeamMembersService);
  const accountManagersService = app.get(AccountManagersService);
  const leadsService = app.get(LeadsService);
  const authService = app.get(AuthService);
  const jwtStrategy = app.get(JwtStrategy);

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

  let createdVendorId: string | null = null;
  let testAdminUserId: string | null = null;
  let testMemberUserId: string | null = null;
  let testVendorAdminToken: string | null = null;
  let testTeamMemberToken: string | null = null;

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Initial Primary Tenant and Vendor Code
    // -------------------------------------------------------------------------
    console.log('\n--- Test 1: Verifying Initial Primary Tenant & Vendor Code ---');
    const initialTenant = await dataSource.getRepository(Tenant).findOne({
      where: { id: '00000000-0000-0000-0000-000000000001' },
    });
    assert(Boolean(initialTenant), 'Initial primary tenant exists in Neon');
    assert(initialTenant?.vendor_code === 'VND-0001', 'Initial tenant has vendor_code "VND-0001"');
    assert(initialTenant?.status === TenantStatus.ACTIVE, 'Initial primary tenant is ACTIVE');

    const superAdminUser = await dataSource.getRepository(User).findOne({
      where: { email: 'admin@pinora.com' },
      relations: ['user_roles', 'user_roles.role'],
    });
    assert(Boolean(superAdminUser), 'Platform admin admin@pinora.com exists');
    const hasSuperAdminRole = superAdminUser?.user_roles?.some(
      (ur) => ur.role?.code === RoleCode.SUPER_ADMIN
    );
    assert(Boolean(hasSuperAdminRole), 'admin@pinora.com has SUPER_ADMIN role');

    // -------------------------------------------------------------------------
    // TEST 2: Create Vendor (Phase 4)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 2: Create Vendor with Onboarding State ---');
    const uniqueSuffix = Date.now().toString().slice(-6);
    const testVendorCode = `TST-${uniqueSuffix}`;
    const testAdminEmail = `admin.tst${uniqueSuffix}@testvendor.com`;

    const createResult = await tenantsService.create(superAdminUser!.id, {
      businessName: `Test Vendor ${uniqueSuffix}`,
      vendorCode: testVendorCode,
      businessEmail: `contact.tst${uniqueSuffix}@testvendor.com`,
      businessPhone: '9876543210',
      address: '100 Tech Park, Phase 2',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560103',
      adminName: `Test Admin ${uniqueSuffix}`,
      adminEmail: testAdminEmail,
      adminPhone: '9876543211',
      status: TenantStatus.PENDING_SETUP,
    });

    createdVendorId = createResult.vendor.id;
    testAdminUserId = createResult.admin.id;

    assert(Boolean(createdVendorId), 'Create Vendor succeeds and generates tenant UUID');
    assert(createResult.vendor.vendorCode === testVendorCode, 'Assigned vendor code matches requested code');
    assert(createResult.vendor.status === TenantStatus.PENDING_SETUP, 'New vendor initial status defaults to PENDING_SETUP');
    assert(Boolean(createResult.activationLink), 'Single-use admin activation link generated');
    assert(Boolean(createResult.invitationToken), 'Single-use invitation token returned');

    // Verify admin user password setup
    const createdAdmin = await dataSource.getRepository(User).findOne({
      where: { id: testAdminUserId },
    });
    assert(Boolean(createdAdmin?.invitation_token_hash), 'Invitation token is stored hashed in DB');
    assert(createdAdmin?.is_active === true, 'Admin user record created in active state');

    // Set a known password for testing login
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash('TestVendorPass123!', salt);
    await dataSource.getRepository(User).update(testAdminUserId, {
      password_hash: passwordHash,
      invitation_token_hash: null,
    });

    // -------------------------------------------------------------------------
    // TEST 3: Duplicate Vendor Code Rejection
    // -------------------------------------------------------------------------
    console.log('\n--- Test 3: Duplicate Vendor Code Rejection ---');
    let duplicateRejected = false;
    try {
      await tenantsService.create(superAdminUser!.id, {
        businessName: 'Duplicate Code Co',
        vendorCode: testVendorCode, // Duplicate
        businessEmail: `other${uniqueSuffix}@example.com`,
        businessPhone: '9876543212',
        adminName: 'Other Admin',
        adminEmail: `other.admin${uniqueSuffix}@example.com`,
        adminPhone: '9876543213',
      });
    } catch (err: unknown) {
      if (err instanceof ConflictException) {
        duplicateRejected = true;
      }
    }
    assert(duplicateRejected, 'Duplicate vendor code is rejected with HTTP 409 Conflict');

    // -------------------------------------------------------------------------
    // TEST 4: Update Vendor Details (Phase 6)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 4: Update Vendor Details ---');
    const updated = await tenantsService.update(createdVendorId, {
      businessName: `Test Vendor ${uniqueSuffix} Updated`,
      city: 'Mysuru',
    });
    assert(updated.businessName === `Test Vendor ${uniqueSuffix} Updated`, 'Vendor business name updated');
    assert(updated.city === 'Mysuru', 'Vendor city updated');
    assert(updated.vendorCode === testVendorCode, 'Vendor code remained immutable');

    // -------------------------------------------------------------------------
    // TEST 5: Minimum Staffing Check on Activation (Phase 5 & 10)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 5: Minimum Staffing Validation for Activation ---');
    let activationWithoutStaffRejected = false;
    let missingStaffMessage = '';
    try {
      await tenantsService.updateStatus(createdVendorId, superAdminUser!.id, {
        status: TenantStatus.ACTIVE,
      });
    } catch (err: unknown) {
      if (err instanceof BadRequestException) {
        activationWithoutStaffRejected = true;
        missingStaffMessage = (err.getResponse() as any)?.message || '';
      }
    }
    assert(
      activationWithoutStaffRejected,
      'Activating vendor without required staffing is rejected with HTTP 400 Bad Request'
    );
    assert(
      missingStaffMessage.includes('Account Manager') || missingStaffMessage.includes('staffing'),
      `Error correctly identifies missing staffing requirement: "${missingStaffMessage}"`
    );

    // -------------------------------------------------------------------------
    // TEST 6: Onboard Required Staff (Phase 5)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 6: Provisioning Onboarding Staff ---');
    // Add Account Manager
    const createdAM = await tenantsService.createAccountManagerForVendor(
      createdVendorId,
      superAdminUser!.id,
      {
        name: `Test AM ${uniqueSuffix}`,
        email: `am.tst${uniqueSuffix}@testvendor.com`,
        mobileNumber: '9876543214',
        joiningDate: '2026-01-01',
      }
    );
    assert(Boolean(createdAM.id), 'Account Manager successfully created for vendor');
    assert(createdAM.tenant_id === createdVendorId, 'Account Manager belongs to target vendor tenant');

    // Add Team Member
    const testMemberEmail = `member.tst${uniqueSuffix}@testvendor.com`;
    const createdTM = await tenantsService.createTeamMemberForVendor(
      createdVendorId,
      superAdminUser!.id,
      {
        name: `Test Member ${uniqueSuffix}`,
        email: testMemberEmail,
        phone: '9876543215',
        role: RoleCode.TENANT_MEMBER,
      }
    );
    testMemberUserId = createdTM.member.id;
    assert(Boolean(testMemberUserId), 'Team Member successfully provisioned for vendor');

    // Set known password for team member
    await dataSource.getRepository(User).update(testMemberUserId!, {
      password_hash: passwordHash,
      invitation_token_hash: null,
    });

    // -------------------------------------------------------------------------
    // TEST 7: Activate Vendor with Satisfied Staffing
    // -------------------------------------------------------------------------
    console.log('\n--- Test 7: Activate Vendor with Satisfied Staffing ---');
    const activatedVendor = await tenantsService.updateStatus(
      createdVendorId,
      superAdminUser!.id,
      { status: TenantStatus.ACTIVE }
    );
    assert(activatedVendor.status === TenantStatus.ACTIVE, 'Vendor successfully activated to ACTIVE');
    assert(Boolean(activatedVendor.activatedAt), 'Vendor activated_at timestamp recorded');

    // -------------------------------------------------------------------------
    // TEST 8: Vendor Admin & Team Member Login (ACTIVE Vendor)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 8: Login Access for Active Vendor Users ---');
    const adminLoginResult = await authService.login({
      email: testAdminEmail,
      password: 'TestVendorPass123!',
    });
    testVendorAdminToken = adminLoginResult.accessToken;
    assert(Boolean(testVendorAdminToken), 'Vendor Admin login succeeds and issues access token');

    const memberLoginResult = await authService.login({
      email: testMemberEmail,
      password: 'TestVendorPass123!',
    });
    testTeamMemberToken = memberLoginResult.accessToken;
    assert(Boolean(testTeamMemberToken), 'Team Member login succeeds and issues access token');

    // Verify JWT payload validation for active vendor
    const adminJwtPayload = {
      sub: testAdminUserId!,
      email: testAdminEmail,
      tenantId: createdVendorId,
      roles: [RoleCode.TENANT_ADMIN],
      permissions: ['all_leads.view'],
    };
    const validatedAdmin = await jwtStrategy.validate(adminJwtPayload);
    assert(Boolean(validatedAdmin), 'JwtStrategy validates active vendor admin token');

    // -------------------------------------------------------------------------
    // TEST 9: Deactivate Without Reason Fails (Phase 7)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 9: Deactivate Without Reason Fails ---');
    let deactivationWithoutReasonRejected = false;
    try {
      await tenantsService.updateStatus(createdVendorId, superAdminUser!.id, {
        status: TenantStatus.INACTIVE,
        reason: '',
      });
    } catch (err: unknown) {
      if (err instanceof BadRequestException) {
        deactivationWithoutReasonRejected = true;
      }
    }
    assert(deactivationWithoutReasonRejected, 'Deactivating without reason fails with HTTP 400 Bad Request');

    // -------------------------------------------------------------------------
    // TEST 10: Deactivate With Reason Succeeds (Phase 7)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 10: Deactivate Vendor with Reason ---');
    const deactivationReason = 'Commercial subscription overdue - temporary suspension';
    const deactivatedVendor = await tenantsService.updateStatus(
      createdVendorId,
      superAdminUser!.id,
      { status: TenantStatus.INACTIVE, reason: deactivationReason }
    );
    assert(deactivatedVendor.status === TenantStatus.INACTIVE, 'Vendor status changed to INACTIVE');
    assert(deactivatedVendor.deactivationReason === deactivationReason, 'Deactivation reason recorded');
    assert(Boolean(deactivatedVendor.deactivatedAt), 'Deactivated_at timestamp recorded');

    // -------------------------------------------------------------------------
    // TEST 11: Immediate Enforcement on Existing Tokens (Phase 8 & 9)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 11: Immediate Access Enforcement on Existing Tokens ---');
    let existingAdminTokenBlocked = false;
    let exactBlockedCode = '';
    let exactBlockedMessage = '';

    try {
      await jwtStrategy.validate(adminJwtPayload);
    } catch (err: unknown) {
      if (err instanceof ForbiddenException || (err instanceof HttpException && err.getStatus() === 403)) {
        existingAdminTokenBlocked = true;
        const res = (err as HttpException).getResponse() as any;
        exactBlockedCode = res?.code || '';
        exactBlockedMessage = res?.message || '';
      }
    }
    assert(existingAdminTokenBlocked, 'Existing Vendor Admin token is blocked immediately on API call');
    assert(exactBlockedCode === 'VENDOR_INACTIVE', 'Backend error code is exactly "VENDOR_INACTIVE"');
    assert(exactBlockedMessage === 'Conctact to Admin', 'Backend error message is exactly "Conctact to Admin"');

    let existingMemberTokenBlocked = false;
    try {
      await jwtStrategy.validate({
        sub: testMemberUserId!,
        email: testMemberEmail,
        tenantId: createdVendorId,
        roles: [RoleCode.TENANT_MEMBER],
        permissions: ['all_leads.view'],
      });
    } catch (err: unknown) {
      if (err instanceof ForbiddenException || (err instanceof HttpException && err.getStatus() === 403)) {
        existingMemberTokenBlocked = true;
      }
    }
    assert(existingMemberTokenBlocked, 'Existing Team Member token is blocked immediately on API call');

    // -------------------------------------------------------------------------
    // TEST 12: New Login Blocked for Inactive Vendor (Phase 8)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 12: New Login Blocked for Inactive Vendor ---');
    let newLoginBlocked = false;
    let loginBlockedMessage = '';
    try {
      await authService.login({
        email: testAdminEmail,
        password: 'TestVendorPass123!',
      });
    } catch (err: unknown) {
      if (err instanceof ForbiddenException || (err instanceof HttpException && err.getStatus() === 403)) {
        newLoginBlocked = true;
        const res = (err as HttpException).getResponse() as any;
        loginBlockedMessage = res?.message || '';
      }
    }
    assert(newLoginBlocked, 'New login for inactive vendor user is blocked');
    assert(loginBlockedMessage === 'Conctact to Admin', 'Login error displays exact message: "Conctact to Admin"');

    // -------------------------------------------------------------------------
    // TEST 13: Data Preservation during Inactive State (Phase 7 & 12)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 13: Tenant Data and Staff Preservation ---');
    const preservedAdmin = await dataSource.getRepository(User).findOne({
      where: { id: testAdminUserId! },
    });
    assert(preservedAdmin?.is_active === true, 'Vendor Admin user status remains ACTIVE in DB');

    const preservedMember = await dataSource.getRepository(User).findOne({
      where: { id: testMemberUserId! },
    });
    assert(preservedMember?.is_active === true, 'Team Member user status remains ACTIVE in DB');

    const preservedAM = await accountManagersService.findAll(createdVendorId, {});
    assert(preservedAM.total >= 1, 'Account Manager records are strictly preserved');

    // -------------------------------------------------------------------------
    // TEST 14: Reactivate Vendor Restores Access Eligibility (Phase 10)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 14: Reactivate Vendor & Access Restoration ---');
    const reactivated = await tenantsService.updateStatus(
      createdVendorId,
      superAdminUser!.id,
      { status: TenantStatus.ACTIVE }
    );
    assert(reactivated.status === TenantStatus.ACTIVE, 'Vendor successfully reactivated');

    // User can now log in again
    const restoredLogin = await authService.login({
      email: testAdminEmail,
      password: 'TestVendorPass123!',
    });
    assert(Boolean(restoredLogin.accessToken), 'Vendor Admin regains login access after vendor reactivation');

    // -------------------------------------------------------------------------
    // TEST 15: Status Audit History Logged (Phase 11)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 15: Status Audit History Verification ---');
    const history = await tenantsService.getStatusHistory(createdVendorId);
    assert(history.length >= 2, 'Status transitions recorded in vendor_status_history table');

    const deactivationHistoryItem = history.find((h) => h.new_status === TenantStatus.INACTIVE);
    assert(Boolean(deactivationHistoryItem), 'Deactivation event exists in audit history');
    assert(
      deactivationHistoryItem?.reason === deactivationReason,
      'Audit log records mandatory deactivation reason'
    );
    assert(
      deactivationHistoryItem?.changed_by === superAdminUser?.id,
      'Audit log records Platform Super Admin actor UUID'
    );

    // Repeated status check does not duplicate history
    const historyCountBefore = history.length;
    await tenantsService.updateStatus(
      createdVendorId,
      superAdminUser!.id,
      { status: TenantStatus.ACTIVE } // No-op, already ACTIVE
    );
    const historyAfter = await tenantsService.getStatusHistory(createdVendorId);
    assert(
      historyAfter.length === historyCountBefore,
      'Repeated no-op status update does not duplicate status history'
    );

    // -------------------------------------------------------------------------
    // TEST 16: Strict Tenant Data Isolation (Phase 12)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 16: Cross-Tenant Data Isolation ---');
    // Primary Tenant should NOT see Vendor B's Account Managers
    const primaryTenantAMs = await accountManagersService.findAll('00000000-0000-0000-0000-000000000001', {});
    const hasVendorB_AM = primaryTenantAMs.items.some((am) => am.id === createdAM.id);
    assert(!hasVendorB_AM, 'Primary tenant cannot see Vendor B account managers');

    // Vendor B should NOT see Primary Tenant Account Managers
    const vendorB_AMs = await accountManagersService.findAll(createdVendorId, {});
    const hasPrimaryAM = vendorB_AMs.items.some((am) => am.tenant_id === '00000000-0000-0000-0000-000000000001');
    assert(!hasPrimaryAM, 'Vendor B cannot see Primary tenant account managers');

  } catch (error: any) {
    console.error('\nCRITICAL TEST SUITE ERROR:', error?.message || error);
    failedTests.push(`Unhandled test suite exception: ${error?.message || error}`);
  } finally {
    // -------------------------------------------------------------------------
    // Cleanup temporary test tenant
    // -------------------------------------------------------------------------
    console.log('\n--- Cleaning up temporary test tenant data ---');
    if (createdVendorId && createdVendorId !== '00000000-0000-0000-0000-000000000001') {
      try {
        await dataSource.query(`DELETE FROM vendor_status_history WHERE tenant_id = $1`, [createdVendorId]);
        await dataSource.query(`DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE tenant_id = $1)`, [createdVendorId]);
        await dataSource.query(`DELETE FROM user_status_history WHERE tenant_id = $1`, [createdVendorId]);
        await dataSource.query(`DELETE FROM user_permissions WHERE user_id IN (SELECT id FROM users WHERE tenant_id = $1)`, [createdVendorId]);
        await dataSource.query(`DELETE FROM auth_sessions WHERE user_id IN (SELECT id FROM users WHERE tenant_id = $1)`, [createdVendorId]);
        await dataSource.query(`DELETE FROM users WHERE tenant_id = $1`, [createdVendorId]);
        await dataSource.query(`DELETE FROM account_managers WHERE tenant_id = $1`, [createdVendorId]);
        await dataSource.query(`DELETE FROM tenants WHERE id = $1`, [createdVendorId]);
        console.log('  Cleaned up temporary test tenant and users successfully.');
      } catch (cleanupErr) {
        console.warn('  Cleanup warning:', cleanupErr);
      }
    }

    await app.close();
  }

  console.log('\n======================================================================');
  console.log(`VERIFICATION SUMMARY: ${passedTests.length} PASSED, ${failedTests.length} FAILED`);
  console.log('======================================================================\n');

  if (failedTests.length > 0) {
    console.error('Failed Assertions:');
    failedTests.forEach((f) => console.error(` - ${f}`));
    process.exit(1);
  } else {
    console.log('ALL VENDOR MANAGEMENT & TENANT ACCESS CONTROL ASSERTIONS PASSED PERFECTLY!');
    process.exit(0);
  }
}

runVendorManagementVerification();
