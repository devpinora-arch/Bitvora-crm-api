import { Client } from 'pg';
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env' });

async function check() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();
  const tables = ['billing_invoices', 'billing_payments', 'billing_payment_attempts', 'billing_receipts'];
  for (const t of tables) {
    const res = await client.query(
      `SELECT column_name, data_type, is_nullable, column_default 
       FROM information_schema.columns 
       WHERE table_name = $1 
       ORDER BY ordinal_position`,
      [t],
    );
    console.log(`\n=== Table: ${t} ===`);
    for (const row of res.rows) {
      console.log(`  ${row.column_name}: ${row.data_type} (nullable: ${row.is_nullable}, default: ${row.column_default})`);
    }
  }
  await client.end();
}

check().catch(console.error);
