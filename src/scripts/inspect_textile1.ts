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
  console.log('Connected to Neon PostgreSQL for textile1 investigation...\n');

  console.log('=== 1. USERS QUERY ===');
  const users = await dataSource.query(
    `SELECT id, email, first_name, last_name, tenant_id, is_active FROM users WHERE email ILIKE '%textile1%'`
  );
  console.log('Users found:', users);

  console.log('\n=== 2. TENANTS QUERY ===');
  const tenants = await dataSource.query(
    `SELECT * FROM tenants WHERE business_email ILIKE '%textile1%' OR business_name ILIKE '%textile1%'`
  );
  console.log('Tenants found:', tenants);

  const tenantId = users[0]?.tenant_id || tenants[0]?.id;
  console.log('\nTarget Tenant ID:', tenantId);

  if (tenantId) {
    console.log('\n=== 3. SUBSCRIPTIONS FOR TENANT ===');
    const subs = await dataSource.query(
      `SELECT * FROM billing_subscriptions WHERE tenant_id = $1`,
      [tenantId]
    );
    console.log('Subscriptions:', subs);

    console.log('\n=== 4. INVOICES FOR TENANT ===');
    const invoices = await dataSource.query(
      `SELECT * FROM billing_invoices WHERE tenant_id = $1`,
      [tenantId]
    );
    console.log('Invoices:', invoices);

    console.log('\n=== 5. PAYMENTS FOR TENANT ===');
    const payments = await dataSource.query(
      `SELECT * FROM billing_payments WHERE tenant_id = $1`,
      [tenantId]
    );
    console.log('Payments:', payments);

    console.log('\n=== 6. USER TENANTS / MEMBERSHIPS ===');
    const userTenants = await dataSource.query(
      `SELECT * FROM user_tenants WHERE tenant_id = $1`,
      [tenantId]
    );
    console.log('User tenants:', userTenants);

    console.log('\n=== 7. USER ROLES ===');
    if (users[0]?.id) {
      const roles = await dataSource.query(
        `SELECT ur.*, r.code, r.name FROM user_roles ur JOIN roles r ON ur.role_id = r.id WHERE ur.user_id = $1`,
        [users[0].id]
      );
      console.log('User roles:', roles);
    }
  }

  await dataSource.destroy();
}

main().catch(console.error);
