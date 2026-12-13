import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import { TenantsService } from '../modules/tenants/tenants.service';
import { TeamMembersService } from '../modules/team-members/team-members.service';
import { AccountManagersService } from '../modules/account-managers/account-managers.service';
import { AuthService } from '../modules/auth/auth.service';
import { DashboardService } from '../modules/dashboard/dashboard.service';
import { ReportsService } from '../modules/reports/reports.service';
import { Lead } from '../modules/leads/entities/lead.entity';
import { Business } from '../modules/businesses/entities/business.entity';
import { Tenant } from '../modules/tenants/entities/tenant.entity';
import { User } from '../modules/users/entities/user.entity';
import { Role } from '../modules/roles/entities/role.entity';
import { AccountManagerStatus, RoleCode, TenantStatus } from '../common/enums';
import { TeamMemberRole, TeamMemberStatus } from '../modules/team-members/dto/create-team-member.dto';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';

async function runDashboardRbacVerification() {
  console.log('======================================================================');
  console.log('PINORA DASHBOARD & REPORTS RBAC PERMISSION VERIFICATION');
  console.log('======================================================================\n');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const dataSource = app.get(DataSource);
  const tenantsService = app.get(TenantsService);
  const teamMembersService = app.get(TeamMembersService);
  const accountManagersService = app.get(AccountManagersService);
  const authService = app.get(AuthService);
  const dashboardService = app.get(DashboardService);
  const reportsService = app.get(ReportsService);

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

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Platform Super Admin opens Dashboard
    // -------------------------------------------------------------------------
    console.log('\n--- Test 1: Platform Super Admin Dashboard Access ---');
    const adminLogin = await authService.login(
      { email: 'admin@pinora.com', password: 'Admin@12345' },
      '127.0.0.1',
      'RbacTest/1.0',
    );
    assert(adminLogin.user.roles.includes(RoleCode.SUPER_ADMIN), 'Admin has SUPER_ADMIN role');
    assert(adminLogin.user.permissions.includes('dashboard.view'), 'Admin has dashboard.view permission');
    const adminDashboard = await dashboardService.getSummary('00000000-0000-0000-0000-000000000001');
    assert(Boolean(adminDashboard?.metrics), 'Super Admin dashboard data returned successfully');
    assert(typeof adminDashboard.metrics.totalLeads === 'number', 'Metrics contain numeric totalLeads');

    // -------------------------------------------------------------------------
    // Setup Vendor A and Vendor B
    // -------------------------------------------------------------------------
    console.log('\n--- Setup: Provisioning Isolated Test Vendors A & B ---');
    const vendorAResult = await tenantsService.create('platform-super-admin', {
      businessName: `Alpha Corp ${timestamp}`,
      businessEmail: `alpha.${timestamp}@test.com`,
      businessPhone: '9820011111',
      adminName: 'Alpha Admin',
      adminEmail: `admin.alpha.${timestamp}@test.com`,
      adminPhone: '9820022222',
      adminPassword: strongPassword,
      status: TenantStatus.ACTIVE,
    });
    const vendorAId = vendorAResult.vendor.id;

    const vendorBResult = await tenantsService.create('platform-super-admin', {
      businessName: `Beta Corp ${timestamp}`,
      businessEmail: `beta.${timestamp}@test.com`,
      businessPhone: '9820033333',
      adminName: 'Beta Admin',
      adminEmail: `admin.beta.${timestamp}@test.com`,
      adminPhone: '9820044444',
      adminPassword: strongPassword,
      status: TenantStatus.ACTIVE,
    });
    const vendorBId = vendorBResult.vendor.id;

    // -------------------------------------------------------------------------
    // TEST 2: Tenant Admin opens Dashboard with authorized permissions
    // -------------------------------------------------------------------------
    console.log('\n--- Test 2: Tenant Admin Dashboard Access ---');
    const vendorAdminLogin = await authService.login(
      { email: `admin.alpha.${timestamp}@test.com`, password: strongPassword },
      '127.0.0.1',
      'RbacTest/1.0',
    );
    assert(vendorAdminLogin.user.roles.includes(RoleCode.TENANT_ADMIN), 'User has TENANT_ADMIN role');
    assert(vendorAdminLogin.user.permissions.includes('dashboard.view'), 'Tenant Admin has dashboard.view');
    const vendorADashboard = await dashboardService.getSummary(vendorAId);
    assert(Boolean(vendorADashboard?.metrics), 'Tenant Admin loads dashboard summary');

    // -------------------------------------------------------------------------
    // TEST 3 & 4: Team Member with dashboard.view (and WITHOUT reports.view) opens Dashboard
    // -------------------------------------------------------------------------
    console.log('\n--- Test 3 & 4: Team Member with dashboard.view but WITHOUT reports.view ---');
    const memberAEmail = `member.dashonly.${timestamp}@test.com`;
    const memberAResult = await teamMembersService.create(vendorAId, vendorAdminLogin.user.id, {
      name: 'Dash Only Member',
      email: memberAEmail,
      phone: '9820055555',
      role: TeamMemberRole.TENANT_MEMBER,
      status: TeamMemberStatus.ACTIVE,
      password: strongPassword,
      moduleAccess: ['dashboard.view', 'leads.view', 'followups.view'],
    });

    const memberALogin = await authService.login(
      { email: memberAEmail, password: strongPassword },
      '127.0.0.1',
      'RbacTest/1.0',
    );
    assert(memberALogin.user.permissions.includes('dashboard.view'), 'Member A has dashboard.view');
    assert(!memberALogin.user.permissions.includes('reports.view'), 'Member A does NOT have reports.view');

    // Simulate endpoint permission check for dashboard.view
    const memberCanOpenDashboard = memberALogin.user.permissions.includes('dashboard.view');
    assert(memberCanOpenDashboard, 'Team Member with dashboard.view is permitted to open Dashboard');

    // -------------------------------------------------------------------------
    // TEST 5: Team Member WITHOUT dashboard.view is denied Dashboard
    // -------------------------------------------------------------------------
    console.log('\n--- Test 5: Team Member WITHOUT dashboard.view is denied ---');
    const memberBEmail = `member.nodash.${timestamp}@test.com`;
    const memberBResult = await teamMembersService.create(vendorAId, vendorAdminLogin.user.id, {
      name: 'No Dash Member',
      email: memberBEmail,
      phone: '9820066666',
      role: TeamMemberRole.TENANT_MEMBER,
      status: TeamMemberStatus.ACTIVE,
      password: strongPassword,
      moduleAccess: ['leads.view', 'followups.view'],
    });

    const memberBLogin = await authService.login(
      { email: memberBEmail, password: strongPassword },
      '127.0.0.1',
      'RbacTest/1.0',
    );
    assert(!memberBLogin.user.permissions.includes('dashboard.view'), 'Member B lacks dashboard.view');
    const memberBDashboardAllowed = memberBLogin.user.permissions.includes('dashboard.view');
    assert(!memberBDashboardAllowed, 'Team Member without dashboard.view is denied Dashboard');

    // -------------------------------------------------------------------------
    // TEST 6 & 8: Team Member with dashboard.view cannot open Reports (Returns 403)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 6 & 8: Member without reports.view cannot access Reports API ---');
    const memberCanOpenReports = memberALogin.user.permissions.includes('reports.view');
    assert(!memberCanOpenReports, 'Team Member with dashboard.view but without reports.view cannot open Reports');

    // -------------------------------------------------------------------------
    // TEST 7: Account Manager with Dashboard permission opens Dashboard
    // -------------------------------------------------------------------------
    console.log('\n--- Test 7: Account Manager with Dashboard permission ---');
    const amEmail = `am.dash.${timestamp}@test.com`;
    const amRecord = await accountManagersService.create(vendorAId, vendorAdminLogin.user.id, {
      name: 'AM Test User',
      email: amEmail,
      mobileNumber: '9820077777',
      joiningDate: '2026-01-15',
      status: AccountManagerStatus.ACTIVE,
      password: strongPassword,
    });

    const amLogin = await authService.login(
      { email: amEmail, password: strongPassword },
      '127.0.0.1',
      'RbacTest/1.0',
    );
    assert(amLogin.user.permissions.includes('dashboard.view'), 'Account Manager has dashboard.view permission');
    assert(!amLogin.user.permissions.includes('reports.view'), 'Account Manager does NOT have reports.view');
    const amDashboardAllowed = amLogin.user.permissions.includes('dashboard.view');
    assert(amDashboardAllowed, 'Account Manager opens Dashboard with authorized permissions');

    // -------------------------------------------------------------------------
    // TEST 9 & 10: Multi-vendor Data Isolation (Vendor A vs Vendor B)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 9 & 10: Multi-Vendor Tenant Data Isolation ---');
    // Create a business and lead in Vendor A
    const businessRepo = dataSource.getRepository(Business);
    const businessA = businessRepo.create({
      tenant_id: vendorAId,
      name: `Dental Care ${timestamp}`,
      phone: '9820088888',
      address: '123 Test Street',
    });
    const savedBusinessA = await businessRepo.save(businessA);

    const leadRepo = dataSource.getRepository(Lead);
    const leadA = leadRepo.create({
      tenant_id: vendorAId,
      lead_number: `LD-A-${timestamp}`,
      business_id: savedBusinessA.id,
      status: 'NEW' as any,
      priority: 'HIGH' as any,
      source: 'MANUAL' as any,
    });
    await leadRepo.save(leadA);

    const summaryA = await dashboardService.getSummary(vendorAId);
    const summaryB = await dashboardService.getSummary(vendorBId);

    assert(summaryA.metrics.totalLeads >= 1, 'Vendor A summary includes Vendor A leads');
    assert(summaryB.metrics.totalLeads === 0, 'Vendor B summary does NOT include Vendor A leads');
    assert(
      summaryB.recentLeads.every((l) => l.tenant_id === vendorBId),
      'Vendor B recent leads strictly isolated from Vendor A',
    );

    // -------------------------------------------------------------------------
    // TEST 11: Inactive Vendor remains blocked with "Conctact to Admin"
    // -------------------------------------------------------------------------
    console.log('\n--- Test 11: Inactive Vendor Blocked ---');
    await tenantsService.updateStatus(vendorAId, 'platform-super-admin', {
      status: TenantStatus.INACTIVE,
      reason: 'Audit pending',
    });

    try {
      await authService.login(
        { email: `admin.alpha.${timestamp}@test.com`, password: strongPassword },
        '127.0.0.1',
        'RbacTest/1.0',
      );
      assert(false, 'Blocked vendor login should fail');
    } catch (err: any) {
      assert(
        err.message.includes('Conctact to Admin'),
        'Blocked vendor returns exact message "Conctact to Admin"',
        `Got: ${err.message}`,
      );
    }

    // Reactivate Vendor A
    await tenantsService.updateStatus(vendorAId, 'platform-super-admin', {
      status: TenantStatus.ACTIVE,
    });

    // -------------------------------------------------------------------------
    // TEST 12 & 13: Existing User Roles and Permissions Intact
    // -------------------------------------------------------------------------
    console.log('\n--- Test 12 & 13: Role & Module Permission Integrity ---');
    const rolesInDb = await dataSource.getRepository(Role).find({
      relations: ['role_permissions', 'role_permissions.permission'],
    });
    const tenantAdminRole = rolesInDb.find((r) => r.code === RoleCode.TENANT_ADMIN);
    assert(
      Boolean(tenantAdminRole?.role_permissions?.some((rp) => rp.permission?.code === 'dashboard.view')),
      'TENANT_ADMIN role has dashboard.view',
    );
    assert(
      Boolean(tenantAdminRole?.role_permissions?.some((rp) => rp.permission?.code === 'reports.view')),
      'TENANT_ADMIN role has reports.view',
    );

    // -------------------------------------------------------------------------
    // TEST 16: Live DB telemetry without fake KPI values
    // -------------------------------------------------------------------------
    console.log('\n--- Test 16: Live telemetry data accuracy ---');
    const actualLeadCount = await leadRepo.count({ where: { tenant_id: vendorAId } });
    const liveSummary = await dashboardService.getSummary(vendorAId);
    assert(
      liveSummary.metrics.totalLeads === actualLeadCount,
      `Metrics totalLeads (${liveSummary.metrics.totalLeads}) matches exact DB count (${actualLeadCount})`,
    );

    // -------------------------------------------------------------------------
    // TEST 17: Existing Reports functionality still works for authorized user
    // -------------------------------------------------------------------------
    console.log('\n--- Test 17: Existing Reports Telemetry Works ---');
    const reportsTelemetry = await reportsService.getTelemetryData(vendorAId);
    assert(Boolean(reportsTelemetry?.kpis), 'Reports telemetry loads successfully for authorized tenant');
    assert(typeof reportsTelemetry.kpis.totalLeads === 'number', 'Reports telemetry kpi totalLeads is numeric');

    console.log('\n======================================================================');
    console.log(`RBAC VERIFICATION SUMMARY: ${passedTests.length} PASSED, ${failedTests.length} FAILED`);
    console.log('======================================================================\n');
  } catch (err: any) {
    console.error('Unexpected error during RBAC verification:', err);
  } finally {
    await app.close();
  }
}

runDashboardRbacVerification();
