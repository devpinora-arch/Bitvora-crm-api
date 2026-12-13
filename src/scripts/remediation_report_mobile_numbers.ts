import { Client } from 'pg';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const INDIAN_MOBILE_REGEX = /^[6-9][0-9]{9}$/;

async function generateRemediationReport() {
  console.log('====================================================');
  console.log('INDIAN MOBILE NUMBER DATABASE AUDIT & REMEDIATION REPORT');
  console.log('====================================================\n');

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error('DATABASE_URL not set');

  const client = new Client({
    connectionString: dbUrl,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();

  const report: {
    table: string;
    id: string;
    nameOrEmail: string;
    field: string;
    value: string;
    status: 'VALID' | 'NON_COMPLIANT_LEGACY';
  }[] = [];

  // 1. users.phone
  const usersRes = await client.query(`SELECT id, email, phone FROM users WHERE phone IS NOT NULL AND phone != ''`);
  for (const r of usersRes.rows) {
    const val = String(r.phone).trim();
    const clean = val.replace(/\D/g, '').slice(-10);
    const valid = INDIAN_MOBILE_REGEX.test(clean) && clean.length === 10;
    report.push({
      table: 'users',
      id: r.id,
      nameOrEmail: r.email,
      field: 'phone',
      value: val,
      status: valid ? 'VALID' : 'NON_COMPLIANT_LEGACY',
    });
  }

  // 2. tenants.business_phone
  const tenantsRes = await client.query(`SELECT id, business_name, business_phone FROM tenants WHERE business_phone IS NOT NULL AND business_phone != ''`);
  for (const r of tenantsRes.rows) {
    const val = String(r.business_phone).trim();
    const clean = val.replace(/\D/g, '').slice(-10);
    const valid = INDIAN_MOBILE_REGEX.test(clean) && clean.length === 10;
    report.push({
      table: 'tenants',
      id: r.id,
      nameOrEmail: r.business_name,
      field: 'business_phone',
      value: val,
      status: valid ? 'VALID' : 'NON_COMPLIANT_LEGACY',
    });
  }

  // 3. account_managers.mobile_number
  const amRes = await client.query(`SELECT id, name, mobile_number FROM account_managers WHERE mobile_number IS NOT NULL AND mobile_number != ''`);
  for (const r of amRes.rows) {
    const val = String(r.mobile_number).trim();
    const clean = val.replace(/\D/g, '').slice(-10);
    const valid = INDIAN_MOBILE_REGEX.test(clean) && clean.length === 10;
    report.push({
      table: 'account_managers',
      id: r.id,
      nameOrEmail: r.name,
      field: 'mobile_number',
      value: val,
      status: valid ? 'VALID' : 'NON_COMPLIANT_LEGACY',
    });
  }

  // 4. businesses.phone
  const bizRes = await client.query(`SELECT id, name, phone FROM businesses WHERE phone IS NOT NULL AND phone != ''`);
  for (const r of bizRes.rows) {
    const val = String(r.phone).trim();
    const clean = val.replace(/\D/g, '').slice(-10);
    const valid = INDIAN_MOBILE_REGEX.test(clean) && clean.length === 10;
    report.push({
      table: 'businesses',
      id: r.id,
      nameOrEmail: r.name,
      field: 'phone',
      value: val,
      status: valid ? 'VALID' : 'NON_COMPLIANT_LEGACY',
    });
  }

  // 5. clients.phone
  const clRes = await client.query(`SELECT id, client_number, phone FROM clients WHERE phone IS NOT NULL AND phone != ''`);
  for (const r of clRes.rows) {
    const val = String(r.phone).trim();
    const clean = val.replace(/\D/g, '').slice(-10);
    const valid = INDIAN_MOBILE_REGEX.test(clean) && clean.length === 10;
    report.push({
      table: 'clients',
      id: r.id,
      nameOrEmail: r.client_number,
      field: 'phone',
      value: val,
      status: valid ? 'VALID' : 'NON_COMPLIANT_LEGACY',
    });
  }

  await client.end();

  const total = report.length;
  const validCount = report.filter((r) => r.status === 'VALID').length;
  const legacyCount = report.filter((r) => r.status === 'NON_COMPLIANT_LEGACY').length;

  console.log(`Audited ${total} total phone records across 5 entities:`);
  console.log(` - Valid 10-digit Indian Mobile Numbers: ${validCount}`);
  console.log(` - Non-Compliant Legacy Records (Preserved): ${legacyCount}`);

  if (legacyCount > 0) {
    console.log('\n[REMEDIATION ITEMS IDENTIFIED]');
    for (const item of report.filter((r) => r.status === 'NON_COMPLIANT_LEGACY')) {
      console.log(` - [${item.table}] ${item.nameOrEmail} (${item.field}): "${item.value}"`);
    }
  }

  console.log('\n[PASS] Remediation audit report generated without modifying any database records.');
}

generateRemediationReport().catch(console.error);
