async function runDiagnosis() {
  const apiBase = 'http://localhost:4000/api/v1';
  const webBase = 'http://localhost:3000/api';

  console.log('========================================================================');
  console.log('STEP 1: RUN ACTUAL API TESTS');
  console.log('========================================================================\n');

  // 1. Direct Backend Login Test with Admin@12345
  console.log('--- Test 1.1: Direct Backend Login (Admin@12345) ---');
  const backendRes1 = await fetch(`${apiBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@pinora.com', password: 'Admin@12345' }),
  });
  const backendBody1 = await backendRes1.text();
  console.log(`Backend Status: ${backendRes1.status} ${backendRes1.statusText}`);
  console.log(`Backend Body:   ${backendBody1}`);

  // 2. Frontend Proxy Login Test with Admin@12345
  console.log('\n--- Test 1.2: Frontend Next.js Proxy Login (Admin@12345) ---');
  const frontendRes1 = await fetch(`${webBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@pinora.com', password: 'Admin@12345' }),
  });
  const frontendBody1 = await frontendRes1.text();
  console.log(`Frontend Status: ${frontendRes1.status} ${frontendRes1.statusText}`);
  console.log(`Frontend Body:   ${frontendBody1}`);

  // 3. Direct Backend Login Test with Password@123
  console.log('\n--- Test 1.3: Direct Backend Login with Stored DB Credential (Password@123) ---');
  const backendRes2 = await fetch(`${apiBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@pinora.com', password: 'Password@123' }),
  });
  const backendJson2 = await backendRes2.json();
  console.log(`Backend Status: ${backendRes2.status} ${backendRes2.statusText}`);
  console.log(`User ID:        ${backendJson2.user?.id}`);
  console.log(`Email:          ${backendJson2.user?.email}`);
  console.log(`Roles:          ${JSON.stringify(backendJson2.user?.roles)}`);
  console.log(`Has Token:      ${Boolean(backendJson2.accessToken)}`);

  // 4. Frontend Proxy Login Test with Password@123
  console.log('\n--- Test 1.4: Frontend Next.js Proxy Login with Stored DB Credential (Password@123) ---');
  const frontendRes2 = await fetch(`${webBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@pinora.com', password: 'Password@123' }),
  });
  const frontendJson2 = await frontendRes2.json();
  const setCookie = frontendRes2.headers.get('set-cookie');
  console.log(`Frontend Status: ${frontendRes2.status} ${frontendRes2.statusText}`);
  console.log(`User:            ${frontendJson2.user?.email}`);
  console.log(`Cookies Set:     ${Boolean(setCookie)}`);
}

runDiagnosis().catch(console.error);
