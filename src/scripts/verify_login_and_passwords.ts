import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import { TenantsService } from '../modules/tenants/tenants.service';
import { TeamMembersService } from '../modules/team-members/team-members.service';
import { AccountManagersService } from '../modules/account-managers/account-managers.service';
import { AuthService } from '../modules/auth/auth.service';
import { AuthSession } from '../modules/auth/entities/auth-session.entity';
import { AccountManagerStatus, RoleCode, TenantStatus } from '../common/enums';
import { TeamMemberRole, TeamMemberStatus } from '../modules/team-members/dto/create-team-member.dto';
import { UnauthorizedException, BadRequestException, ConflictException } from '@nestjs/common';

async function runComprehensiveVerification() {
  console.log('======================================================================');
  console.log('PINORA VENDOR, ACCOUNT MANAGER & TEAM MEMBER AUTH & PASSWORD TESTS');
  console.log('======================================================================\n');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const dataSource = app.get(DataSource);
  const tenantsService = app.get(TenantsService);
  const teamMembersService = app.get(TeamMembersService);
  const accountManagersService = app.get(AccountManagersService);
  const authService = app.get(AuthService);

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
  const strongPassword = 'Password@123';
  const newStrongPassword = 'NewSecret#2026';

  try {
    // -------------------------------------------------------------------------
    // TEST 32: Existing Admin login remains functional
    // -------------------------------------------------------------------------
    console.log('\n--- Test 32: Existing platform admin login ---');
    try {
      const adminLogin = await authService.login(
        { email: 'admin@pinora.com', password: 'Admin@12345' },
        '127.0.0.1',
        'VerificationScript/1.0',
      );
      assert(Boolean(adminLogin.accessToken), 'Admin login succeeds with accessToken');
      assert(adminLogin.user.email === 'admin@pinora.com', 'Admin email matches');
    } catch (err: any) {
      assert(false, 'Admin login failed', err?.message);
    }

    // -------------------------------------------------------------------------
    // TEST 22: Weak password rejected
    // -------------------------------------------------------------------------
    console.log('\n--- Test 22: Weak password validation ---');
    try {
      await tenantsService.create('platform-super-admin', {
        businessName: `Weak Pass Co ${timestamp}`,
        businessEmail: `weak.${timestamp}@test.com`,
        businessPhone: '9820011111',
        adminName: 'Weak Admin',
        adminEmail: `weak.admin.${timestamp}@test.com`,
        adminPhone: '9820022222',
        adminPassword: 'weak',
      });
      assert(false, 'Weak password should have been rejected');
    } catch (err: any) {
      assert(
        err instanceof BadRequestException,
        'Weak password properly rejected with BadRequestException',
      );
    }

    // -------------------------------------------------------------------------
    // TEST 14 & 24: Create Vendor Admin with password and verify password hash never exposed
    // -------------------------------------------------------------------------
    console.log('\n--- Test 14 & 24: Create Vendor Admin with password ---');
    const vendorResult = await tenantsService.create('platform-super-admin', {
      businessName: `Omega Logistics ${timestamp}`,
      businessEmail: `omega.${timestamp}@logistics.com`,
      businessPhone: '9820033333',
      adminName: 'Omega Admin',
      adminEmail: `admin.${timestamp}@omega-logistics.com`,
      adminPhone: '9820044444',
      adminPassword: strongPassword,
      status: TenantStatus.ACTIVE,
    });

    const vendorId = vendorResult.vendor?.id;
    assert(Boolean(vendorId), 'Vendor created successfully');
    assert(vendorResult.admin?.passwordStatus === 'Configured', 'Admin passwordStatus is Configured');
    assert(!('password_hash' in (vendorResult.admin || {})), 'Password hash is NOT exposed in response');

    // -------------------------------------------------------------------------
    // TEST 15 & 20: Vendor Admin login succeeds when ACTIVE, fails on incorrect password
    // -------------------------------------------------------------------------
    console.log('\n--- Test 15 & 20: Vendor Admin login & incorrect password test ---');
    try {
      await authService.login(
        { email: `admin.${timestamp}@omega-logistics.com`, password: 'WrongPassword!9' },
        '127.0.0.1',
        'VerificationScript/1.0',
      );
      assert(false, 'Incorrect password should be rejected');
    } catch (err: any) {
      assert(err instanceof UnauthorizedException, 'Incorrect password rejected with UnauthorizedException');
    }

    const vendorAdminLogin = await authService.login(
      { email: `admin.${timestamp}@omega-logistics.com`, password: strongPassword },
      '127.0.0.1',
      'VerificationScript/1.0',
    );
    assert(Boolean(vendorAdminLogin.accessToken), 'Vendor Admin login succeeds with accessToken');
    assert(vendorAdminLogin.user.tenantId === vendorId, 'Vendor Admin belongs to correct tenant');
    assert(vendorAdminLogin.user.roles.includes(RoleCode.TENANT_ADMIN), 'Vendor Admin has TENANT_ADMIN role');

    // -------------------------------------------------------------------------
    // TEST 16 & 17: Create Account Manager with password & login
    // -------------------------------------------------------------------------
    console.log('\n--- Test 16 & 17: Create Account Manager with password & login ---');
    const amEmail = `am.${timestamp}@omega-logistics.com`;
    const amRecord = await accountManagersService.create(vendorId, vendorAdminLogin.user.id, {
      name: 'Sarah Connor',
      email: amEmail,
      mobileNumber: '9820055555',
      joiningDate: '2026-01-15',
      status: AccountManagerStatus.ACTIVE,
      password: strongPassword,
    });
    assert(Boolean(amRecord.id), 'Account Manager created in business table');

    // Verify AM details does not expose password
    const amView: any = await accountManagersService.findOne(vendorId, amRecord.id);
    assert(amView.passwordStatus === 'Configured', 'Account Manager passwordStatus is Configured');
    assert(!('password_hash' in amView), 'Account Manager view does not expose password hash');

    // Login as Account Manager
    const amLogin = await authService.login(
      { email: amEmail, password: strongPassword },
      '127.0.0.1',
      'VerificationScript/1.0',
    );
    assert(Boolean(amLogin.accessToken), 'Account Manager login succeeds with accessToken');
    assert(amLogin.user.tenantId === vendorId, 'Account Manager belongs to correct tenant');

    // -------------------------------------------------------------------------
    // TEST 18 & 19: Create Team Member with password & login
    // -------------------------------------------------------------------------
    console.log('\n--- Test 18 & 19: Create Team Member with password & login ---');
    const memberEmail = `member.${timestamp}@omega-logistics.com`;
    const memberResult = await teamMembersService.create(vendorId, vendorAdminLogin.user.id, {
      name: 'John Connor',
      email: memberEmail,
      phone: '9820066666',
      role: TeamMemberRole.TENANT_MEMBER,
      status: TeamMemberStatus.ACTIVE,
      password: strongPassword,
      moduleAccess: ['leads:read', 'clients:read'],
    });
    assert(Boolean(memberResult.member?.id), 'Team member created');
    assert(memberResult.member?.passwordStatus === 'Configured', 'Team member passwordStatus is Configured');

    // Login as Team Member
    const memberLogin = await authService.login(
      { email: memberEmail, password: strongPassword },
      '127.0.0.1',
      'VerificationScript/1.0',
    );
    assert(Boolean(memberLogin.accessToken), 'Team member login succeeds with accessToken');
    assert(memberLogin.user.tenantId === vendorId, 'Team member belongs to correct tenant');

    // -------------------------------------------------------------------------
    // TEST 23: Duplicate email handled correctly
    // -------------------------------------------------------------------------
    console.log('\n--- Test 23: Duplicate email handling ---');
    try {
      await accountManagersService.create(vendorId, vendorAdminLogin.user.id, {
        name: 'Duplicate Sarah',
        email: amEmail,
        mobileNumber: '9820077777',
        joiningDate: '2026-01-15',
        status: AccountManagerStatus.ACTIVE,
        password: strongPassword,
      });
      assert(false, 'Duplicate email should have been rejected');
    } catch (err: any) {
      assert(err instanceof ConflictException, 'Duplicate email correctly rejected with ConflictException');
    }

    // -------------------------------------------------------------------------
    // TEST 25, 26, 27: Password reset & session invalidation
    // -------------------------------------------------------------------------
    console.log('\n--- Test 25, 26, 27: Password reset & session invalidation ---');
    // Ensure active session exists in DB
    const sessionCountBefore = await dataSource.getRepository(AuthSession).count({
      where: { user_id: memberLogin.user.id },
    });
    assert(sessionCountBefore >= 1, 'Active session exists for team member');

    // Reset password for team member
    const resetResult = await teamMembersService.resetPassword(
      vendorId,
      memberResult.member.id,
      vendorAdminLogin.user.id,
      newStrongPassword,
    );
    assert(resetResult.success, 'Password reset succeeded');

    // Verify session was invalidated
    const sessionCountAfter = await dataSource.getRepository(AuthSession).count({
      where: { user_id: memberLogin.user.id },
    });
    assert(sessionCountAfter === 0, 'Old sessions invalidated after password reset');

    // Verify old password fails
    try {
      await authService.login(
        { email: memberEmail, password: strongPassword },
        '127.0.0.1',
        'VerificationScript/1.0',
      );
      assert(false, 'Old password should fail');
    } catch (err: any) {
      assert(err instanceof UnauthorizedException, 'Old password rejected after reset');
    }

    // Verify new password succeeds
    const memberNewLogin = await authService.login(
      { email: memberEmail, password: newStrongPassword },
      '127.0.0.1',
      'VerificationScript/1.0',
    );
    assert(Boolean(memberNewLogin.accessToken), 'New password login succeeds');

    // Reset AM password
    const amReset = await accountManagersService.resetPassword(
      vendorId,
      amRecord.id,
      vendorAdminLogin.user.id,
      newStrongPassword,
    );
    assert(amReset.success, 'Account Manager password reset succeeded');

    // Reset Vendor Admin password
    const adminReset = await tenantsService.resetAdminPassword(
      vendorId,
      'platform-super-admin',
      newStrongPassword,
    );
    assert(adminReset.success, 'Vendor Admin password reset succeeded');

    // -------------------------------------------------------------------------
    // TEST 29: Vendor deactivation blocks all tenant users with "Conctact to Admin"
    // -------------------------------------------------------------------------
    console.log('\n--- Test 29: Vendor deactivation & exact error message ---');
    await tenantsService.updateStatus(vendorId, 'platform-super-admin', {
      status: TenantStatus.INACTIVE,
      reason: 'Compliance audit pending',
    });

    try {
      await authService.login(
        { email: `admin.${timestamp}@omega-logistics.com`, password: newStrongPassword },
        '127.0.0.1',
        'VerificationScript/1.0',
      );
      assert(false, 'Vendor Admin login should be blocked when vendor is INACTIVE');
    } catch (err: any) {
      assert(
        err.message.includes('Conctact to Admin'),
        'Blocked login returns exact required message "Conctact to Admin"',
        `Got: ${err.message}`,
      );
    }

    try {
      await authService.login(
        { email: amEmail, password: newStrongPassword },
        '127.0.0.1',
        'VerificationScript/1.0',
      );
      assert(false, 'Account Manager login should be blocked when vendor is INACTIVE');
    } catch (err: any) {
      assert(
        err.message.includes('Conctact to Admin'),
        'Blocked AM returns exact required message "Conctact to Admin"',
        `Got: ${err.message}`,
      );
    }

    try {
      await authService.login(
        { email: memberEmail, password: newStrongPassword },
        '127.0.0.1',
        'VerificationScript/1.0',
      );
      assert(false, 'Team Member login should be blocked when vendor is INACTIVE');
    } catch (err: any) {
      assert(
        err.message.includes('Conctact to Admin'),
        'Blocked Team Member returns exact required message "Conctact to Admin"',
        `Got: ${err.message}`,
      );
    }

    // -------------------------------------------------------------------------
    // Reactivate Vendor and verify login restored
    // -------------------------------------------------------------------------
    console.log('\n--- Reactivate vendor and verify access restored ---');
    await tenantsService.updateStatus(vendorId, 'platform-super-admin', {
      status: TenantStatus.ACTIVE,
    });
    const restoredLogin = await authService.login(
      { email: `admin.${timestamp}@omega-logistics.com`, password: newStrongPassword },
      '127.0.0.1',
      'VerificationScript/1.0',
    );
    assert(Boolean(restoredLogin.accessToken), 'Vendor Admin login restored when vendor reactivated');

    // -------------------------------------------------------------------------
    // TEST 30: Inactive user cannot log in
    // -------------------------------------------------------------------------
    console.log('\n--- Test 30: Individually inactive user blocked ---');
    await teamMembersService.updateStatus(vendorId, memberResult.member.id, 'platform-super-admin', {
      status: TeamMemberStatus.INACTIVE,
      reason: 'On leave',
    });
    try {
      await authService.login(
        { email: memberEmail, password: newStrongPassword },
        '127.0.0.1',
        'VerificationScript/1.0',
      );
      assert(false, 'Inactive user should not be able to log in');
    } catch (err: any) {
      assert(err instanceof UnauthorizedException, 'Individually inactive user blocked with UnauthorizedException');
    }

    // -------------------------------------------------------------------------
    // TEST 31: Cross-tenant access denied
    // -------------------------------------------------------------------------
    console.log('\n--- Test 31: Cross-tenant access denied ---');
    try {
      await accountManagersService.findOne('00000000-0000-0000-0000-000000000001', amRecord.id);
      assert(false, 'Accessing AM across tenants should fail');
    } catch (err: any) {
      assert(err.status === 404, 'Cross-tenant access correctly isolated (404 Not Found)');
    }

    console.log('\n======================================================================');
    console.log(`VERIFICATION SUMMARY: ${passedTests.length} PASSED, ${failedTests.length} FAILED`);
    console.log('======================================================================\n');
  } catch (globalErr: any) {
    console.error('Unexpected error during verification:', globalErr);
  } finally {
    await app.close();
  }
}

runComprehensiveVerification();
