async function testSuperAdminCapabilities() {
  const apiBase = 'http://localhost:4000/api/v1';
  const webBase = 'http://localhost:3000/api';

  console.log('========================================================================');
  console.log('TESTING PLATFORM SUPER ADMIN & VENDOR ADMIN CAPABILITIES');
  console.log('========================================================================\n');

  // 1. Authenticate Platform Super Admin with valid credential
  const adminLoginRes = await fetch(`${webBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@pinora.com', password: 'Password@123' }),
  });
  console.log('1. Super Admin Login via Next.js Proxy -> HTTP', adminLoginRes.status);
  const adminData = await adminLoginRes.json();
  const rawSetCookie = adminLoginRes.headers.get('set-cookie');
  let adminCookies = '';
  if (rawSetCookie) {
    adminCookies = rawSetCookie.split(',').map((c) => c.split(';')[0].trim()).join('; ');
  }

  // Direct backend token for API checks
  const directLoginRes = await fetch(`${apiBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@pinora.com', password: 'Password@123' }),
  });
  const directAdminData = await directLoginRes.json();
  const adminJwt = directAdminData.accessToken;

  // 2. Super Admin Profile & Billing Exemption Check
  const adminMeRes = await fetch(`${apiBase}/auth/me`, {
    headers: { Authorization: `Bearer ${adminJwt}` },
  });
  const adminMeData = await adminMeRes.json();
  console.log('2. Super Admin /auth/me -> HTTP', adminMeRes.status, '| canAccessCrm:', adminMeData.billingAccess?.canAccessCrm, '| reason:', adminMeData.billingAccess?.reasonCode);

  // 3. Access Vendor Management
  const vendorsRes = await fetch(`${apiBase}/platform/vendors`, {
    headers: { Authorization: `Bearer ${adminJwt}` },
  });
  const vendorsData = await vendorsRes.json();
  console.log('3. Access Vendor Management (/platform/vendors) -> HTTP', vendorsRes.status, '| Vendor count:', vendorsData.vendors?.length ?? vendorsData.length ?? 'N/A');

  // 4. Access Platform Tenants
  const tenantsRes = await fetch(`${apiBase}/platform/tenants`, {
    headers: { Authorization: `Bearer ${adminJwt}` },
  });
  console.log('4. Access Platform Tenants (/platform/tenants) -> HTTP', tenantsRes.status);

  // 5. Access Vendor Payments Pending
  const paymentsPendingRes = await fetch(`${apiBase}/admin/payments/pending`, {
    headers: { Authorization: `Bearer ${adminJwt}` },
  });
  console.log('5. Access Vendor Payments Pending (/admin/payments/pending) -> HTTP', paymentsPendingRes.status);

  // 6. Test Vendor Admin (textile@gmail.com) Payment Restriction
  const textileLoginRes = await fetch(`${webBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'textile@gmail.com', password: 'Password@123' }),
  });
  console.log('6. Vendor Admin Login (textile@gmail.com) -> HTTP', textileLoginRes.status);
  const textileData = await textileLoginRes.json();
  console.log('   Vendor Admin accessState:', textileData.user?.billingAccess?.accessState, '| canAccessCrm:', textileData.user?.billingAccess?.canAccessCrm);

  // 7. Verify Operational CRM Blocked for textile
  const textileDirectRes = await fetch(`${apiBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'textile@gmail.com', password: 'Password@123' }),
  });
  const textileJwt = (await textileDirectRes.json()).accessToken;

  const leadsRes = await fetch(`${apiBase}/leads`, {
    headers: { Authorization: `Bearer ${textileJwt}` },
  });
  console.log('7. Vendor Admin Operational CRM (/leads) -> HTTP', leadsRes.status, '(Expected 403 Forbidden)');

  // 8. Verify Subscription Payment Endpoints accessible for textile
  const subDashRes = await fetch(`${apiBase}/subscription/dashboard`, {
    headers: { Authorization: `Bearer ${textileJwt}` },
  });
  console.log('8. Vendor Admin Subscription Dashboard -> HTTP', subDashRes.status, '(Expected 200 OK)');

  // 9. Verify invalid password rejection
  const invalidPassRes = await fetch(`${webBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@pinora.com', password: 'IncorrectPassword#999' }),
  });
  console.log('9. Invalid Password Rejection -> HTTP', invalidPassRes.status, '(Expected 401 Unauthorized)');
}

testSuperAdminCapabilities().catch(console.error);
