async function testAdmin() {
  const res1 = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@pinora.com', password: 'Password@123' }),
  });
  console.log('Login with Password@123 -> HTTP', res1.status);
  const data1 = await res1.json();
  console.log('User:', data1.user?.email, 'Roles:', data1.user?.roles, 'BillingAccess:', data1.user?.billingAccess);

  const res2 = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@pinora.com', password: 'Admin@12345' }),
  });
  console.log('Login with Admin@12345 -> HTTP', res2.status);
  const data2 = await res2.json();
  console.log('Message:', data2.message);
}

testAdmin().catch(console.error);
