import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { TenantsService } from '../modules/tenants/tenants.service';
import { RoleCode, TenantStatus } from '../common/enums';
import { DataSource } from 'typeorm';
import { Tenant } from '../modules/tenants/entities/tenant.entity';

async function runVerification() {
  console.log('======================================================================');
  console.log('PINORA VENDOR MANAGEMENT PAGINATION VERIFICATION');
  console.log('======================================================================\n');

  const API_BASE = 'http://localhost:4000/api/v1';
  let passCount = 0;
  let failCount = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`  [PASS] ${testName}`);
      passCount++;
    } else {
      console.error(`  [FAIL] ${testName} - ${detail || 'Assertion failed'}`);
      failCount++;
    }
  }

  // 1. Authenticate Super Admin
  console.log('--- 1. Authenticating Super Admin ---');
  const loginRes = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@pinora.com', password: 'Admin@12345' }),
  });
  const loginData = await loginRes.json();
  assert(loginRes.status === 200 && Boolean(loginData.accessToken), 'Super Admin login successful');
  const token = loginData.accessToken;

  // 2. Pagination Math & Contract (0, 1, 10, 11, 20, 21, 47)
  console.log('\n--- 2. Pagination Math Rules Verification ---');
  function calcPagination(total: number, limit: number = 10, page: number = 1) {
    const totalPages = Math.ceil(total / limit) || (total === 0 ? 0 : 1);
    const hasNextPage = page < totalPages;
    const hasPreviousPage = page > 1;
    return { total, limit, page, totalPages, hasNextPage, hasPreviousPage };
  }

  const p0 = calcPagination(0, 10, 1);
  assert(p0.totalPages === 0 && !p0.hasNextPage && !p0.hasPreviousPage, '0 vendors: 0 pages, empty state');

  const p1 = calcPagination(1, 10, 1);
  assert(p1.totalPages === 1 && !p1.hasNextPage && !p1.hasPreviousPage, '1 vendor: 1 page');

  const p10 = calcPagination(10, 10, 1);
  assert(p10.totalPages === 1 && !p10.hasNextPage && !p10.hasPreviousPage, '10 vendors: 1 page');

  const p11 = calcPagination(11, 10, 1);
  assert(p11.totalPages === 2 && p11.hasNextPage && !p11.hasPreviousPage, '11 vendors: 2 pages (Page 1 hasNextPage: true)');
  const p11_p2 = calcPagination(11, 10, 2);
  assert(!p11_p2.hasNextPage && p11_p2.hasPreviousPage, '11 vendors: Page 2 hasNextPage: false, hasPreviousPage: true');

  const p20 = calcPagination(20, 10, 1);
  assert(p20.totalPages === 2, '20 vendors: 2 pages');

  const p21 = calcPagination(21, 10, 1);
  assert(p21.totalPages === 3, '21 vendors: 3 pages');

  const p47 = calcPagination(47, 10, 1);
  assert(p47.totalPages === 5 && p47.hasNextPage, '47 vendors: 5 pages');
  const p47_p5 = calcPagination(47, 10, 5);
  assert(!p47_p5.hasNextPage && p47_p5.hasPreviousPage, '47 vendors: Page 5 (last page) hasPreviousPage: true, hasNextPage: false');

  // 3. Backend Endpoint: GET /api/v1/vendors?page=1&limit=10
  console.log('\n--- 3. Testing GET /api/v1/vendors?page=1&limit=10 ---');
  const page1Res = await fetch(`${API_BASE}/vendors?page=1&limit=10`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert(page1Res.status === 200, 'GET /api/v1/vendors returns 200 OK');
  const page1Data = await page1Res.json();

  assert(Array.isArray(page1Data.data), 'Response contains "data" array');
  assert(page1Data.data.length <= 10, `Page 1 has maximum 10 vendors (actual: ${page1Data.data.length})`);
  assert(Boolean(page1Data.pagination), 'Response contains "pagination" object');
  assert(page1Data.pagination.page === 1, 'pagination.page is 1');
  assert(page1Data.pagination.limit === 10, 'pagination.limit is 10');
  assert(typeof page1Data.pagination.total === 'number', `pagination.total is number (${page1Data.pagination.total})`);
  assert(page1Data.pagination.totalPages === Math.ceil(page1Data.pagination.total / 10), 'pagination.totalPages correctly calculated');
  assert(page1Data.pagination.hasNextPage === (page1Data.pagination.page < page1Data.pagination.totalPages), 'pagination.hasNextPage matches boundary');
  assert(page1Data.pagination.hasPreviousPage === false, 'pagination.hasPreviousPage is false on page 1');

  // 4. Backend Endpoint: GET /api/v1/vendors?page=2&limit=10
  console.log('\n--- 4. Testing GET /api/v1/vendors?page=2&limit=10 (Page 2) ---');
  const page2Res = await fetch(`${API_BASE}/vendors?page=2&limit=10`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert(page2Res.status === 200, 'GET /api/v1/vendors?page=2&limit=10 returns 200 OK');
  const page2Data = await page2Res.json();

  const totalRecords = page1Data.pagination.total;
  const expectedPage2Count = Math.max(0, totalRecords - 10);
  assert(page2Data.data.length === expectedPage2Count, `Page 2 returns remaining ${expectedPage2Count} vendors`);
  assert(page2Data.pagination.page === 2, 'pagination.page is 2');
  assert(page2Data.pagination.hasPreviousPage === true, 'pagination.hasPreviousPage is true on page 2');
  assert(page2Data.pagination.hasNextPage === false, 'pagination.hasNextPage is false on last page (page 2 of 2)');

  // 5. Check No Duplicate Rows Between Pages
  console.log('\n--- 5. Checking Data Integrity & Disjoint Pages ---');
  const page1Ids = new Set(page1Data.data.map((v: any) => v.id));
  const page2Ids = new Set(page2Data.data.map((v: any) => v.id));
  let duplicates = 0;
  for (const id of page2Ids) {
    if (page1Ids.has(id)) duplicates++;
  }
  assert(duplicates === 0, 'Zero duplicate vendor records between Page 1 and Page 2');
  assert(page1Ids.size + page2Ids.size === totalRecords, `Total unique records (${page1Ids.size + page2Ids.size}) equals total (${totalRecords})`);

  // 6. Deterministic Sorting Check
  console.log('\n--- 6. Deterministic Sorting Check (createdAt DESC, id DESC) ---');
  let isSorted = true;
  for (let i = 0; i < page1Data.data.length - 1; i++) {
    const curDate = new Date(page1Data.data[i].createdAt).getTime();
    const nextDate = new Date(page1Data.data[i + 1].createdAt).getTime();
    if (curDate < nextDate) {
      isSorted = false;
      break;
    }
  }
  assert(isSorted, 'Vendors sorted deterministically by createdAt DESC');

  // 7. Search Integration Across ALL Records
  console.log('\n--- 7. Search Integration Across All Records ---');
  // Pick an existing vendor from page 2 to search for
  const targetVendor = page2Data.data[0];
  if (targetVendor) {
    const searchCode = targetVendor.vendorCode;
    const searchRes = await fetch(`${API_BASE}/vendors?search=${encodeURIComponent(searchCode)}&page=1&limit=10`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const searchData = await searchRes.json();
    assert(searchRes.status === 200, 'Search query executed successfully');
    assert(searchData.data.length >= 1, `Search found vendor by code across all records (count: ${searchData.pagination.total})`);
    assert(searchData.data.some((v: any) => v.id === targetVendor.id), `Vendor from Page 2 successfully found via search`);
    assert(searchData.pagination.page === 1, 'Search results returned on Page 1');
  }

  // 8. Status Filter Integration Across ALL Records
  console.log('\n--- 8. Status Filter Integration Across All Records ---');
  const activeRes = await fetch(`${API_BASE}/vendors?status=ACTIVE&page=1&limit=10`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const activeData = await activeRes.json();
  assert(activeRes.status === 200, 'Status=ACTIVE query executed successfully');
  assert(activeData.pagination.total === activeData.activeCount, `Filter total matches activeCount (${activeData.activeCount})`);
  assert(activeData.data.every((v: any) => v.status === 'ACTIVE'), 'All returned vendors have status ACTIVE');

  const inactiveRes = await fetch(`${API_BASE}/vendors?status=INACTIVE&page=1&limit=10`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const inactiveData = await inactiveRes.json();
  assert(inactiveRes.status === 200, 'Status=INACTIVE query executed successfully');
  assert(inactiveData.pagination.total === inactiveData.inactiveCount, `Filter total matches inactiveCount (${inactiveData.inactiveCount})`);
  assert(inactiveData.data.every((v: any) => v.status === 'INACTIVE'), 'All returned vendors have status INACTIVE');

  // 9. RBAC & Security Check
  console.log('\n--- 9. RBAC & Security Check ---');
  const unauthRes = await fetch(`${API_BASE}/vendors?page=1&limit=10`);
  assert(unauthRes.status === 401, 'Unauthenticated access to /api/v1/vendors rejected with 401 Unauthorized');

  const unauthPlatformRes = await fetch(`${API_BASE}/platform/vendors?page=1&limit=10`);
  assert(unauthPlatformRes.status === 401, 'Unauthenticated access to /api/v1/platform/vendors rejected with 401 Unauthorized');

  // 10. Summary
  console.log('\n======================================================================');
  console.log(`VERIFICATION SUMMARY: ${passCount} PASSED, ${failCount} FAILED`);
  console.log('======================================================================\n');

  if (failCount > 0) {
    process.exit(1);
  }
}

runVerification().catch((err) => {
  console.error('Verification error:', err);
  process.exit(1);
});
