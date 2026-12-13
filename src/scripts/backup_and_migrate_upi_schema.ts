import { Client } from 'pg';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

dotenv.config({ path: '.env' });

async function run() {
  console.log('====================================================');
  console.log('1. BACKUP CURRENT NEON POSTGRESQL BILLING TABLES');
  console.log('====================================================');

  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();

  const backupDir = path.join(__dirname, '..', '..', 'backups');
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const tables = [
    'billing_invoices',
    'billing_payments',
    'billing_payment_attempts',
    'billing_receipts',
    'billing_subscriptions',
  ];

  const backupData: Record<string, any[]> = {};

  for (const table of tables) {
    const res = await client.query(`SELECT * FROM ${table}`);
    backupData[table] = res.rows;
    console.log(`Backed up table "${table}": ${res.rows.length} rows`);
  }

  const backupFile = path.join(
    backupDir,
    `neon_billing_backup_${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
  );
  fs.writeFileSync(backupFile, JSON.stringify(backupData, null, 2), 'utf8');
  console.log(`\nBackup saved successfully to: ${backupFile}`);

  console.log('\n====================================================');
  console.log('2. APPLY BACKWARD-COMPATIBLE SCHEMA MIGRATIONS');
  console.log('====================================================');

  // 1. billing_invoices: add is_test & environment
  await client.query(`
    ALTER TABLE billing_invoices
    ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS environment VARCHAR(20) NOT NULL DEFAULT 'PRODUCTION';
  `);
  console.log('✓ billing_invoices: added is_test, environment');

  // 2. billing_payments: add payment_environment, receiving_vpa_reference, submitted_amount, verified_amount, payment_proof_reference, submitted_at
  await client.query(`
    ALTER TABLE billing_payments
    ADD COLUMN IF NOT EXISTS payment_environment VARCHAR(20) NOT NULL DEFAULT 'PRODUCTION',
    ADD COLUMN IF NOT EXISTS receiving_vpa_reference VARCHAR(150),
    ADD COLUMN IF NOT EXISTS submitted_amount NUMERIC(12, 2),
    ADD COLUMN IF NOT EXISTS verified_amount NUMERIC(12, 2),
    ADD COLUMN IF NOT EXISTS payment_proof_reference VARCHAR(500),
    ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;
  `);
  console.log('✓ billing_payments: added payment_environment, receiving_vpa_reference, submitted_amount, verified_amount, payment_proof_reference, submitted_at');

  // 3. billing_receipts: add is_test
  await client.query(`
    ALTER TABLE billing_receipts
    ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false;
  `);
  console.log('✓ billing_receipts: added is_test');

  // 4. billing_payment_attempts: ensure index on provider_order_id
  await client.query(`
    CREATE INDEX IF NOT EXISTS idx_billing_payment_attempts_tenant ON billing_payment_attempts(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_billing_payment_attempts_invoice ON billing_payment_attempts(invoice_id);
    CREATE INDEX IF NOT EXISTS idx_billing_payments_environment ON billing_payments(payment_environment);
    CREATE INDEX IF NOT EXISTS idx_billing_invoices_is_test ON billing_invoices(is_test);
  `);
  console.log('✓ Indexes verified on billing_payment_attempts and billing_payments');

  await client.end();
  console.log('\nMigration completed successfully with zero data loss!');
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
