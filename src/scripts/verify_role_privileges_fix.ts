import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import * as path from 'path';
import * as bcrypt from 'bcrypt';
import { User } from '../modules/users/entities/user.entity';
import { Tenant } from '../modules/tenants/entities/tenant.entity';
import { Role } from '../modules/roles/entities/role.entity';
import { UserRole } from '../modules/roles/entities/user-role.entity';
import { Permission } from '../modules/permissions/entities/permission.entity';
import { UserPermission } from '../modules/permissions/entities/user-permission.entity';
import { RoleCode, TenantStatus } from '../common/enums';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const API_BASE = 'http://localhost:4000/api/v1';

async function fetchJson(url: string, options: any = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, ok: res.ok, data };
}

function assert(condition: boolean, msg: string) {
  if (!condition) {
    console.error(`  [FAIL] ${msg}`);
    throw new Error(`Assertion failed: ${msg}`);
  }
  console.log(`  [PASS] ${msg}`);
}

async function main() {
  console.log('\n======================================================================');
  console.log('PINORA ROLE & COMMERCIAL MASTER AUTHORIZATION VERIFICATION');
  console.log('======================================================================\n');

  const ds = new DataSource({
    type: 'postgres',
    url: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    logging: false,
    entities: [path.resolve(__dirname, '../**/*.entity.{ts,js}')],
  });

  await ds.initialize();
  const userRepo = ds.getRepository(User);
  const tenantRepo = ds.getRepository(Tenant);
  const roleRepo = ds.getRepository(Role);
  const userRoleRepo = ds.getRepository(UserRole);
  const permRepo = ds.getRepository(Permission);
  const userPermRepo = ds.getRepository(UserPermission);

  const testSuffix = Date.now().toString();
  const passwordHash = await bcrypt.hash('SecurePass@123', 10);

  // 1. Setup Test Tenants and Roles
  const tenantAdminRole = await roleRepo.findOne({ where: { code: RoleCode.TENANT_ADMIN } });
  const tenantMemberRole = await roleRepo.findOne({ where: { code: RoleCode.TENANT_MEMBER } });
  const commViewPerm = await permRepo.findOne({ where: { code: 'commercial_categories.view' } })
    || await permRepo.findOne({ where: { code: 'commercial_master.view' } });

  const activeTenant = await tenantRepo.save(
    tenantRepo.create({
      business_name: `RoleTest Tenant ${testSuffix}`,
      business_email: `tenant.${testSuffix}@roletest.com`,
      business_phone: '9876543210',
      status: TenantStatus.ACTIVE,
    }),
  );

  const inactiveTenant = await tenantRepo.save(
    tenantRepo.create({
      business_name: `Inactive Tenant ${testSuffix}`,
      business_email: `inactive.${testSuffix}@roletest.com`,
      business_phone: '9876543211',
      status: TenantStatus.INACTIVE,
    }),
  );

  // Users:
  // a) Vendor Admin (TENANT_ADMIN)
  const vendorAdmin = await userRepo.save(
    userRepo.create({
      tenant_id: activeTenant.id,
      email: `vendor.admin.${testSuffix}@test.com`,
      first_name: 'Vendor',
      last_name: 'Admin',
      password_hash: passwordHash,
      is_active: true,
    }),
  );
  if (tenantAdminRole) {
    await userRoleRepo.save(userRoleRepo.create({ user_id: vendorAdmin.id, role_id: tenantAdminRole.id }));
  }

  // b) Team Member with commercial_categories.view
  const memberWithPerm = await userRepo.save(
    userRepo.create({
      tenant_id: activeTenant.id,
      email: `member.comm.${testSuffix}@test.com`,
      first_name: 'Member',
      last_name: 'WithPerm',
      password_hash: passwordHash,
      is_active: true,
    }),
  );
  if (tenantMemberRole) {
    await userRoleRepo.save(userRoleRepo.create({ user_id: memberWithPerm.id, role_id: tenantMemberRole.id }));
  }
  if (commViewPerm) {
    await userPermRepo.save(userPermRepo.create({ user_id: memberWithPerm.id, permission_id: commViewPerm.id }));
  }

  // c) Team Member without commercial_categories.view
  const memberNoPerm = await userRepo.save(
    userRepo.create({
      tenant_id: activeTenant.id,
      email: `member.noperm.${testSuffix}@test.com`,
      first_name: 'Member',
      last_name: 'NoPerm',
      password_hash: passwordHash,
      is_active: true,
    }),
  );
  if (tenantMemberRole) {
    await userRoleRepo.save(userRoleRepo.create({ user_id: memberNoPerm.id, role_id: tenantMemberRole.id }));
  }

  // d) User on Inactive Vendor
  const inactiveVendorAdmin = await userRepo.save(
    userRepo.create({
      tenant_id: inactiveTenant.id,
      email: `inactive.vendor.${testSuffix}@test.com`,
      first_name: 'Inactive',
      last_name: 'Vendor',
      password_hash: passwordHash,
      is_active: true,
    }),
  );
  if (tenantAdminRole) {
    await userRoleRepo.save(userRoleRepo.create({ user_id: inactiveVendorAdmin.id, role_id: tenantAdminRole.id }));
  }

  console.log('--- Test 1: Platform Super Admin Login & Commercial Lists ---');
  const superAdminLoginRes = await fetchJson(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@pinora.com', password: 'Admin@12345' }),
  });
  assert(superAdminLoginRes.status === 200, 'Super admin login successful');
  const superAdminToken = superAdminLoginRes.data.accessToken;

  const superAdminCatList = await fetchJson(`${API_BASE}/commercial-categories`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert(superAdminCatList.status === 200, 'Super admin can list commercial categories (GET /commercial-categories)');
  assert(Array.isArray(superAdminCatList.data.items), 'Categories list contains items array');

  const superAdminNicheList = await fetchJson(`${API_BASE}/commercial-niches`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert(superAdminNicheList.status === 200, 'Super admin can list commercial niches (GET /commercial-niches)');

  console.log('\n--- Test 2: Tenant Admin (Vendor Admin) Login & Commercial Lists (The Core Fix) ---');
  const vendorAdminLoginRes = await fetchJson(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: vendorAdmin.email, password: 'SecurePass@123' }),
  });
  assert(vendorAdminLoginRes.status === 200, 'Vendor admin login successful');
  assert(vendorAdminLoginRes.data.user.roles.includes('TENANT_ADMIN'), 'Vendor admin has TENANT_ADMIN role');
  assert(
    vendorAdminLoginRes.data.user.permissions.includes('commercial_categories.view') ||
    vendorAdminLoginRes.data.user.permissions.includes('commercial_master.view'),
    'Vendor admin has commercial view permission in permissions array',
  );
  const vendorAdminToken = vendorAdminLoginRes.data.accessToken;

  // The critical failing API call: Object.list() -> GET /api/v1/commercial-categories
  const vendorAdminCatList = await fetchJson(`${API_BASE}/commercial-categories`, {
    headers: { Authorization: `Bearer ${vendorAdminToken}` },
  });
  assert(
    vendorAdminCatList.status === 200,
    'Vendor Admin successfully lists commercial categories WITHOUT "insufficient role privileges" (200 OK)',
  );
  assert(Array.isArray(vendorAdminCatList.data.items), 'Vendor Admin receives valid categories array');

  // Niches list: Object.list() -> GET /api/v1/commercial-niches
  const vendorAdminNicheList = await fetchJson(`${API_BASE}/commercial-niches`, {
    headers: { Authorization: `Bearer ${vendorAdminToken}` },
  });
  assert(
    vendorAdminNicheList.status === 200,
    'Vendor Admin successfully lists commercial niches WITHOUT "insufficient role privileges" (200 OK)',
  );

  console.log('\n--- Test 3: Dropdown Active Endpoints for Dropdowns (/active) ---');
  const activeCatsRes = await fetchJson(`${API_BASE}/commercial-categories/active`, {
    headers: { Authorization: `Bearer ${vendorAdminToken}` },
  });
  assert(activeCatsRes.status === 200, 'Vendor Admin can call GET /commercial-categories/active (200 OK)');

  const activeNichesRes = await fetchJson(`${API_BASE}/commercial-niches/active`, {
    headers: { Authorization: `Bearer ${vendorAdminToken}` },
  });
  assert(activeNichesRes.status === 200, 'Vendor Admin can call GET /commercial-niches/active (200 OK)');

  console.log('\n--- Test 4: Team Member with commercial_categories.view Permission ---');
  const memberWithPermLogin = await fetchJson(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: memberWithPerm.email, password: 'SecurePass@123' }),
  });
  assert(memberWithPermLogin.status === 200, 'Team member with permission login successful');
  const memberWithPermToken = memberWithPermLogin.data.accessToken;

  const memberWithPermCatList = await fetchJson(`${API_BASE}/commercial-categories`, {
    headers: { Authorization: `Bearer ${memberWithPermToken}` },
  });
  assert(memberWithPermCatList.status === 200, 'Team member with permission can list commercial categories (200 OK)');

  const memberActiveCats = await fetchJson(`${API_BASE}/commercial-categories/active`, {
    headers: { Authorization: `Bearer ${memberWithPermToken}` },
  });
  assert(memberActiveCats.status === 200, 'Team member can call GET /commercial-categories/active (200 OK)');

  console.log('\n--- Test 5: Team Member WITHOUT commercial_categories.view Permission is DENIED ---');
  const memberNoPermLogin = await fetchJson(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: memberNoPerm.email, password: 'SecurePass@123' }),
  });
  assert(memberNoPermLogin.status === 200, 'Team member without permission login successful');
  const memberNoPermToken = memberNoPermLogin.data.accessToken;

  const memberNoPermCatList = await fetchJson(`${API_BASE}/commercial-categories`, {
    headers: { Authorization: `Bearer ${memberNoPermToken}` },
  });
  assert(memberNoPermCatList.status === 403, 'Team member WITHOUT permission is DENIED categories list (403 Forbidden)');
  assert(
    JSON.stringify(memberNoPermCatList.data).includes('missing required permissions'),
    'Denied message explicitly cites missing required permissions',
  );

  console.log('\n--- Test 6: Platform Vendor Management Security Isolation ---');
  const vendorAdminPlatformTry = await fetchJson(`${API_BASE}/platform/vendors`, {
    headers: { Authorization: `Bearer ${vendorAdminToken}` },
  });
  assert(
    vendorAdminPlatformTry.status === 403,
    'Vendor Admin is strictly DENIED Platform Vendor Management (/platform/vendors -> 403 Forbidden)',
  );

  console.log('\n--- Test 7: Inactive Vendor Organization is Blocked ---');
  const inactiveLoginTry = await fetchJson(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: inactiveVendorAdmin.email, password: 'SecurePass@123' }),
  });
  assert(inactiveLoginTry.status === 403, 'Inactive vendor user is blocked on login (403 Forbidden)');
  assert(
    inactiveLoginTry.data?.message === 'Conctact to Admin',
    'Inactive vendor blocked message exactly equals "Conctact to Admin"',
  );

  console.log('\n--- Test 8: Unauthenticated Request is Blocked ---');
  const unauthRes = await fetchJson(`${API_BASE}/commercial-categories`);
  assert(unauthRes.status === 401, 'Unauthenticated request to commercial categories returns 401 Unauthorized');

  console.log('\n======================================================================');
  console.log('ALL TESTS PASSED SUCCESSFULLY! ZERO FAILURES.');
  console.log('======================================================================\n');

  await ds.destroy();
}

main().catch((err) => {
  console.error('\nTest suite execution encountered an error:', err);
  process.exit(1);
});
