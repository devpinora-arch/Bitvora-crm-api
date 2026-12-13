async function verifyStep5() {
  const apiBase = 'http://localhost:4000/api/v1';
  const webBase = 'http://localhost:3000/api';

  console.log('========================================================================');
  console.log('STEP 5 — VERIFICATION OF ALL 8 EMERGENCY DIAGNOSIS CHECKS');
  console.log('========================================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, num: number, title: string, details?: string) {
    if (condition) {
      console.log(`[PASS] Test ${num}: ${title}`);
      if (details) console.log(`       ${details}`);
      passed++;
    } else {
      console.error(`[FAIL] Test ${num}: ${title}`);
      if (details) console.error(`       ${details}`);
      failed++;
    }
  }

  // ---------------------------------------------------------------------------
  // Check 1: Direct backend login with valid credentials returns 200
  // ---------------------------------------------------------------------------
  const directLoginRes = await fetch(`${apiBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@pinora.com', password: 'Admin@12345' }),
  });
  const directLoginJson = await directLoginRes.json();
  const directJwt = directLoginJson.accessToken;

  assert(
    directLoginRes.status === 200 && Boolean(directJwt),
    1,
    'Direct backend login with valid credentials returns 200',
    `Status: ${directLoginRes.status}, Token: ${Boolean(directJwt)}, User: ${directLoginJson.user?.email}`,
  );

  // ---------------------------------------------------------------------------
  // Check 2: Frontend login with the same credentials returns 200
  // ---------------------------------------------------------------------------
  const nextLoginRes = await fetch(`${webBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@pinora.com', password: 'Admin@12345' }),
  });
  const nextLoginJson = await nextLoginRes.json();
  const rawSetCookie = nextLoginRes.headers.get('set-cookie');
  let nextCookies = '';
  if (rawSetCookie) {
    nextCookies = rawSetCookie.split(',').map((c) => c.split(';')[0].trim()).join('; ');
  }

  assert(
    nextLoginRes.status === 200 && nextLoginJson.user?.email === 'admin@pinora.com',
    2,
    'Frontend login with the same credentials returns 200',
    `Status: ${nextLoginRes.status}, User: ${nextLoginJson.user?.email}`,
  );

  // ---------------------------------------------------------------------------
  // Check 3: JWT / session is established
  // ---------------------------------------------------------------------------
  const nextMeRes = await fetch(`${webBase}/auth/me`, {
    headers: { Cookie: nextCookies },
  });
  const nextMeJson = await nextMeRes.json();

  assert(
    nextMeRes.status === 200 &&
      Boolean(nextCookies.includes('pinora_access_token')) &&
      nextMeJson.user?.email === 'admin@pinora.com',
    3,
    'JWT/session is established and authenticated via cookies',
    `Cookie Present: ${Boolean(nextCookies.includes('pinora_access_token'))}, Next /api/auth/me Status: ${nextMeRes.status}`,
  );

  // ---------------------------------------------------------------------------
  // Check 4: Platform Super Admin dashboard loads
  // ---------------------------------------------------------------------------
  const adminMeRes = await fetch(`${apiBase}/auth/me`, {
    headers: { Authorization: `Bearer ${directJwt}` },
  });
  const adminMeJson = await adminMeRes.json();

  const platformVendorsRes = await fetch(`${apiBase}/platform/vendors`, {
    headers: { Authorization: `Bearer ${directJwt}` },
  });

  const platformTenantsRes = await fetch(`${apiBase}/platform/tenants`, {
    headers: { Authorization: `Bearer ${directJwt}` },
  });

  assert(
    adminMeRes.status === 200 &&
      adminMeJson.billingAccess?.canAccessCrm === true &&
      adminMeJson.billingAccess?.reasonCode === 'PLATFORM_SUPER_ADMIN_EXEMPT' &&
      platformVendorsRes.status === 200 &&
      platformTenantsRes.status === 200,
    4,
    'Platform Super Admin dashboard loads without billing restriction',
    `/auth/me HTTP ${adminMeRes.status}, reason: ${adminMeJson.billingAccess?.reasonCode}, /platform/vendors HTTP ${platformVendorsRes.status}, /platform/tenants HTTP ${platformTenantsRes.status}`,
  );

  // ---------------------------------------------------------------------------
  // Check 5: Invalid password still returns 401
  // ---------------------------------------------------------------------------
  const wrongPassRes = await fetch(`${webBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@pinora.com', password: 'WrongPassword#999' }),
  });
  const wrongPassJson = await wrongPassRes.json();

  assert(
    wrongPassRes.status === 401 && wrongPassJson.message === 'Invalid email or password',
    5,
    'Invalid password still returns 401',
    `Status: ${wrongPassRes.status}, Message: "${wrongPassJson.message}"`,
  );

  // ---------------------------------------------------------------------------
  // Check 6: textile@gmail.com can authenticate with valid credentials
  // ---------------------------------------------------------------------------
  const textileLoginRes = await fetch(`${webBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'textile@gmail.com', password: 'Password@123' }),
  });
  const textileLoginJson = await textileLoginRes.json();

  const textileDirectRes = await fetch(`${apiBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'textile@gmail.com', password: 'Password@123' }),
  });
  const textileDirectJson = await textileDirectRes.json();
  const textileJwt = textileDirectJson.accessToken;

  assert(
    textileLoginRes.status === 200 &&
      textileDirectRes.status === 200 &&
      textileLoginJson.user?.email === 'textile@gmail.com',
    6,
    'textile@gmail.com can authenticate with valid credentials',
    `Next Status: ${textileLoginRes.status}, Direct Status: ${textileDirectRes.status}, User: ${textileLoginJson.user?.email}`,
  );

  // ---------------------------------------------------------------------------
  // Check 7: Payment-pending vendor is restricted to billing
  // ---------------------------------------------------------------------------
  const textileLeadsRes = await fetch(`${apiBase}/leads`, {
    headers: { Authorization: `Bearer ${textileJwt}` },
  });

  const textileSubRes = await fetch(`${apiBase}/subscription/dashboard`, {
    headers: { Authorization: `Bearer ${textileJwt}` },
  });

  assert(
    textileLeadsRes.status === 403 &&
      textileSubRes.status === 200 &&
      textileLoginJson.user?.billingAccess?.canAccessCrm === false &&
      textileLoginJson.user?.billingAccess?.accessState === 'PAYMENT_OVERDUE',
    7,
    'Payment-pending vendor is restricted to billing (CRM blocked 403, Subscription 200)',
    `/leads HTTP ${textileLeadsRes.status} (Blocked), /subscription/dashboard HTTP ${textileSubRes.status} (Allowed), accessState: ${textileLoginJson.user?.billingAccess?.accessState}`,
  );

  // ---------------------------------------------------------------------------
  // Check 8: Existing CRM functions remain unchanged
  // ---------------------------------------------------------------------------
  const adminLeadsRes = await fetch(`${apiBase}/leads`, {
    headers: { Authorization: `Bearer ${directJwt}` },
  });

  const adminDashboardSummaryRes = await fetch(`${apiBase}/dashboard/summary`, {
    headers: { Authorization: `Bearer ${directJwt}` },
  });

  assert(
    adminLeadsRes.status === 200 && adminDashboardSummaryRes.status === 200,
    8,
    'Existing CRM functions remain unchanged and accessible for permitted users',
    `/leads HTTP ${adminLeadsRes.status}, /dashboard/summary HTTP ${adminDashboardSummaryRes.status}`,
  );

  console.log('\n========================================================================');
  console.log(`STEP 5 VERIFICATION RESULT: ${passed}/8 PASSED (${failed} FAILED)`);
  console.log('========================================================================');

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

verifyStep5().catch((err) => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
