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
  console.log('Connected to Neon PostgreSQL for billing_email_logs migration...');

  await dataSource.query(`
    CREATE TABLE IF NOT EXISTS "billing_email_logs" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "tenant_id" UUID NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
      "invoice_id" UUID NOT NULL REFERENCES "billing_invoices"("id") ON DELETE CASCADE,
      "recipient_email" VARCHAR(255) NOT NULL,
      "sender_email" VARCHAR(255) NOT NULL,
      "email_type" VARCHAR(50) NOT NULL DEFAULT 'INVOICE',
      "subject" VARCHAR(255) NOT NULL,
      "provider_message_id" VARCHAR(255),
      "status" VARCHAR(50) NOT NULL DEFAULT 'QUEUED',
      "attempt_count" INT NOT NULL DEFAULT 1,
      "requested_by" UUID REFERENCES "users"("id") ON DELETE SET NULL,
      "requested_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "accepted_at" TIMESTAMPTZ,
      "failed_at" TIMESTAMPTZ,
      "failure_reason" TEXT,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS "idx_billing_email_tenant" ON "billing_email_logs" ("tenant_id");
    CREATE INDEX IF NOT EXISTS "idx_billing_email_invoice" ON "billing_email_logs" ("invoice_id");
    CREATE INDEX IF NOT EXISTS "idx_billing_email_status" ON "billing_email_logs" ("status");
    CREATE INDEX IF NOT EXISTS "idx_billing_email_requested" ON "billing_email_logs" ("requested_at");
  `);

  console.log('Table billing_email_logs successfully verified and ready.');
  await dataSource.destroy();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
