import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
dotenv.config();

const dataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function main() {
  await dataSource.initialize();
  console.log('Connected to DB');

  const users = await dataSource.query(`
    SELECT u.id, u.email, u.is_active, u.is_email_verified, u.tenant_id, t.business_name as tenant_name, t.vendor_code, t.status as tenant_status, r.name as role_name, r.code as role_code
    FROM users u
    LEFT JOIN tenants t ON u.tenant_id = t.id
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    LEFT JOIN roles r ON ur.role_id = r.id
    ORDER BY u.created_at ASC
  `);

  console.log('--- USERS IN DATABASE ---');
  for (const u of users) {
    console.log(`${u.email} | active: ${u.is_active} | verified: ${u.is_email_verified} | role: ${u.role_code} (${u.role_name}) | tenant: ${u.tenant_name} (${u.vendor_code}) | tenant_status: ${u.tenant_status}`);
  }

  const subscriptions = await dataSource.query(`
    SELECT s.id, s.tenant_id, t.business_name as tenant_name, s.status, s.plan_tier, s.billing_cycle, s.current_period_end
    FROM billing_subscriptions s
    LEFT JOIN tenants t ON s.tenant_id = t.id
  `);

  console.log('\n--- SUBSCRIPTIONS ---');
  for (const s of subscriptions) {
    console.log(`Tenant: ${s.tenant_name} | status: ${s.status} | plan: ${s.plan_tier} | ends: ${s.current_period_end}`);
  }

  await dataSource.destroy();
}

main().catch(console.error);
