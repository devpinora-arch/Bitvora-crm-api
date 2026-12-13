import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const dataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  logging: false,
});

async function main() {
  await dataSource.initialize();
  console.log('Connected to Neon PostgreSQL for textile@gmail.com investigation...\n');

  console.log('=== 1. USERS QUERY ===');
  const users = await dataSource.query(
    `SELECT u.id, u.email, u.first_name, u.last_name, u.tenant_id, u.is_active, u.created_at
     FROM users u 
     WHERE u.email ILIKE '%textile%'`
  );
  console.log('Users found:', JSON.stringify(users, null, 2));

  console.log('\n=== 2. TENANTS QUERY ===');
  const tenants = await dataSource.query(
    `SELECT *
     FROM tenants 
     WHERE business_email ILIKE '%textile%' OR business_name ILIKE '%textile%'`
  );
  console.log('Tenants found:', JSON.stringify(tenants, null, 2));

  for (const user of users) {
    console.log(`\n--- Deep Dive for User ${user.email} (ID: ${user.id}) ---`);
    const roles = await dataSource.query(
      `SELECT ur.*, r.code, r.name 
       FROM user_roles ur 
       JOIN roles r ON ur.role_id = r.id 
       WHERE ur.user_id = $1`,
      [user.id]
    );
    console.log('User Roles:', roles);



    const tenantId = user.tenant_id;
    if (tenantId) {
      console.log(`\nTenant ID associated: ${tenantId}`);
      const tenant = await dataSource.query(`SELECT * FROM tenants WHERE id = $1`, [tenantId]);
      console.log('Tenant details:', tenant);

      const subs = await dataSource.query(`SELECT * FROM billing_subscriptions WHERE tenant_id = $1`, [tenantId]);
      console.log('Subscriptions:', JSON.stringify(subs, null, 2));

      const invoices = await dataSource.query(`SELECT * FROM billing_invoices WHERE tenant_id = $1 ORDER BY created_at DESC`, [tenantId]);
      console.log('Invoices count:', invoices.length);
      console.log('Invoices:', JSON.stringify(invoices, null, 2));

      const payments = await dataSource.query(`SELECT * FROM billing_payments WHERE tenant_id = $1 ORDER BY created_at DESC`, [tenantId]);
      console.log('Payments count:', payments.length);
      console.log('Payments:', JSON.stringify(payments, null, 2));

      const receipts = await dataSource.query(`SELECT * FROM billing_receipts WHERE tenant_id = $1 ORDER BY created_at DESC`, [tenantId]);
      console.log('Receipts count:', receipts.length);
      console.log('Receipts:', JSON.stringify(receipts, null, 2));

      const attempts = await dataSource.query(`SELECT * FROM billing_payment_attempts WHERE tenant_id = $1 ORDER BY created_at DESC`, [tenantId]);
      console.log('Payment attempts count:', attempts.length);
      console.log('Payment attempts:', JSON.stringify(attempts, null, 2));
    }
  }

  await dataSource.destroy();
}

main().catch(console.error);
