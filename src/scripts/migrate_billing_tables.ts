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
  console.log('Connected to Neon PostgreSQL for Stage 2 Billing Migration...');

  // 1. billing_plans
  await dataSource.query(`
    CREATE TABLE IF NOT EXISTS "billing_plans" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "code" VARCHAR(50) UNIQUE NOT NULL,
      "name" VARCHAR(100) NOT NULL,
      "base_amount" NUMERIC(12,2) NOT NULL DEFAULT 660.00,
      "currency" VARCHAR(10) NOT NULL DEFAULT 'INR',
      "billing_frequency" VARCHAR(20) NOT NULL DEFAULT 'MONTHLY',
      "description" TEXT,
      "is_active" BOOLEAN NOT NULL DEFAULT true,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // 2. billing_subscriptions
  await dataSource.query(`
    CREATE TABLE IF NOT EXISTS "billing_subscriptions" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "tenant_id" UUID NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
      "plan_code" VARCHAR(50) NOT NULL DEFAULT 'PRO_MONTHLY',
      "base_amount" NUMERIC(12,2) NOT NULL DEFAULT 660.00,
      "tax_percentage" NUMERIC(5,2) NOT NULL DEFAULT 18.00,
      "status" VARCHAR(50) NOT NULL DEFAULT 'TRIALING',
      "trial_starts_at" TIMESTAMPTZ,
      "trial_ends_at" TIMESTAMPTZ,
      "current_period_start" TIMESTAMPTZ,
      "current_period_end" TIMESTAMPTZ,
      "billing_start_date" TIMESTAMPTZ,
      "is_grandfathered" BOOLEAN NOT NULL DEFAULT false,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS "idx_billing_subs_tenant" ON "billing_subscriptions" ("tenant_id");
    CREATE INDEX IF NOT EXISTS "idx_billing_subs_status" ON "billing_subscriptions" ("status");
  `);

  // 3. billing_invoices
  await dataSource.query(`
    CREATE TABLE IF NOT EXISTS "billing_invoices" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "invoice_number" VARCHAR(50) UNIQUE NOT NULL,
      "tenant_id" UUID NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
      "subscription_id" UUID,
      "billing_period_start" TIMESTAMPTZ NOT NULL,
      "billing_period_end" TIMESTAMPTZ NOT NULL,
      "subtotal" NUMERIC(12,2) NOT NULL DEFAULT 0.00,
      "tax_amount" NUMERIC(12,2) NOT NULL DEFAULT 0.00,
      "late_penalty" NUMERIC(12,2) NOT NULL DEFAULT 0.00,
      "total_amount" NUMERIC(12,2) NOT NULL DEFAULT 0.00,
      "paid_amount" NUMERIC(12,2) NOT NULL DEFAULT 0.00,
      "balance_due" NUMERIC(12,2) NOT NULL DEFAULT 0.00,
      "due_date" TIMESTAMPTZ NOT NULL,
      "status" VARCHAR(50) NOT NULL DEFAULT 'ISSUED',
      "is_overdue" BOOLEAN NOT NULL DEFAULT false,
      "penalty_applied" BOOLEAN NOT NULL DEFAULT false,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS "idx_billing_inv_tenant" ON "billing_invoices" ("tenant_id");
    CREATE INDEX IF NOT EXISTS "idx_billing_inv_status" ON "billing_invoices" ("status");
    CREATE INDEX IF NOT EXISTS "idx_billing_inv_due_date" ON "billing_invoices" ("due_date");
    CREATE INDEX IF NOT EXISTS "idx_billing_inv_overdue" ON "billing_invoices" ("is_overdue");
  `);

  // 4. billing_invoice_items
  await dataSource.query(`
    CREATE TABLE IF NOT EXISTS "billing_invoice_items" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "invoice_id" UUID NOT NULL REFERENCES "billing_invoices"("id") ON DELETE CASCADE,
      "description" VARCHAR(255) NOT NULL,
      "quantity" INT NOT NULL DEFAULT 1,
      "unit_price" NUMERIC(12,2) NOT NULL,
      "amount" NUMERIC(12,2) NOT NULL,
      "is_prorated" BOOLEAN NOT NULL DEFAULT false,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS "idx_billing_inv_items_invoice" ON "billing_invoice_items" ("invoice_id");
  `);

  // 5. billing_payments
  await dataSource.query(`
    CREATE TABLE IF NOT EXISTS "billing_payments" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "tenant_id" UUID NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
      "invoice_id" UUID NOT NULL REFERENCES "billing_invoices"("id") ON DELETE CASCADE,
      "payment_method" VARCHAR(50) NOT NULL DEFAULT 'MANUAL_UPI',
      "amount" NUMERIC(12,2) NOT NULL,
      "currency" VARCHAR(10) NOT NULL DEFAULT 'INR',
      "reference_number" VARCHAR(100) NOT NULL,
      "payment_date" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "status" VARCHAR(50) NOT NULL DEFAULT 'PENDING_RECONCILIATION',
      "verified_by" UUID REFERENCES "users"("id") ON DELETE SET NULL,
      "verified_at" TIMESTAMPTZ,
      "rejection_reason" VARCHAR(500),
      "notes" TEXT,
      "receipt_id" UUID,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS "idx_billing_pay_tenant" ON "billing_payments" ("tenant_id");
    CREATE INDEX IF NOT EXISTS "idx_billing_pay_invoice" ON "billing_payments" ("invoice_id");
    CREATE INDEX IF NOT EXISTS "idx_billing_pay_status" ON "billing_payments" ("status");
    CREATE INDEX IF NOT EXISTS "idx_billing_pay_ref" ON "billing_payments" ("reference_number");
  `);

  // 6. billing_payment_attempts
  await dataSource.query(`
    CREATE TABLE IF NOT EXISTS "billing_payment_attempts" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "tenant_id" UUID NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
      "invoice_id" UUID NOT NULL REFERENCES "billing_invoices"("id") ON DELETE CASCADE,
      "provider" VARCHAR(50) NOT NULL DEFAULT 'YOUPI_PG',
      "provider_order_id" VARCHAR(100) UNIQUE NOT NULL,
      "provider_session_id" VARCHAR(150),
      "provider_payment_id" VARCHAR(150),
      "amount" NUMERIC(12,2) NOT NULL,
      "currency" VARCHAR(10) NOT NULL DEFAULT 'INR',
      "status" VARCHAR(50) NOT NULL DEFAULT 'CREATED',
      "checkout_url" TEXT,
      "expires_at" TIMESTAMPTZ,
      "completed_at" TIMESTAMPTZ,
      "metadata" JSONB,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS "idx_billing_attempts_tenant" ON "billing_payment_attempts" ("tenant_id");
    CREATE INDEX IF NOT EXISTS "idx_billing_attempts_invoice" ON "billing_payment_attempts" ("invoice_id");
    CREATE INDEX IF NOT EXISTS "idx_billing_attempts_status" ON "billing_payment_attempts" ("status");
    CREATE INDEX IF NOT EXISTS "idx_billing_attempts_prov_pay_id" ON "billing_payment_attempts" ("provider_payment_id");
  `);

  // 7. billing_payment_allocations
  await dataSource.query(`
    CREATE TABLE IF NOT EXISTS "billing_payment_allocations" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "payment_id" UUID NOT NULL REFERENCES "billing_payments"("id") ON DELETE CASCADE,
      "invoice_id" UUID NOT NULL REFERENCES "billing_invoices"("id") ON DELETE CASCADE,
      "amount" NUMERIC(12,2) NOT NULL,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS "idx_billing_alloc_payment" ON "billing_payment_allocations" ("payment_id");
    CREATE INDEX IF NOT EXISTS "idx_billing_alloc_invoice" ON "billing_payment_allocations" ("invoice_id");
  `);

  // 8. billing_receipts
  await dataSource.query(`
    CREATE TABLE IF NOT EXISTS "billing_receipts" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "receipt_number" VARCHAR(50) UNIQUE NOT NULL,
      "tenant_id" UUID NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
      "payment_id" UUID NOT NULL REFERENCES "billing_payments"("id") ON DELETE CASCADE,
      "invoice_id" UUID NOT NULL REFERENCES "billing_invoices"("id") ON DELETE CASCADE,
      "amount" NUMERIC(12,2) NOT NULL,
      "issued_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "metadata" JSONB,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS "idx_billing_receipt_tenant" ON "billing_receipts" ("tenant_id");
    CREATE INDEX IF NOT EXISTS "idx_billing_receipt_invoice" ON "billing_receipts" ("invoice_id");
    CREATE INDEX IF NOT EXISTS "idx_billing_receipt_payment" ON "billing_receipts" ("payment_id");
  `);

  // 9. billing_provider_events
  await dataSource.query(`
    CREATE TABLE IF NOT EXISTS "billing_provider_events" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "provider" VARCHAR(50) NOT NULL DEFAULT 'YOUPI_PG',
      "delivery_id" VARCHAR(150) UNIQUE NOT NULL,
      "provider_payment_id" VARCHAR(150),
      "payment_attempt_id" UUID,
      "event_type" VARCHAR(50) NOT NULL,
      "received_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "processed_at" TIMESTAMPTZ,
      "processing_status" VARCHAR(50) NOT NULL DEFAULT 'RECEIVED',
      "sanitized_payload" JSONB
    );
    CREATE INDEX IF NOT EXISTS "idx_billing_events_deliv" ON "billing_provider_events" ("delivery_id");
    CREATE INDEX IF NOT EXISTS "idx_billing_events_status" ON "billing_provider_events" ("processing_status");
  `);

  // 10. billing_audit_logs
  await dataSource.query(`
    CREATE TABLE IF NOT EXISTS "billing_audit_logs" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "tenant_id" UUID,
      "actor_id" UUID,
      "action" VARCHAR(100) NOT NULL,
      "details" JSONB,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS "idx_billing_audit_tenant" ON "billing_audit_logs" ("tenant_id");
    CREATE INDEX IF NOT EXISTS "idx_billing_audit_action" ON "billing_audit_logs" ("action");
  `);

  // Seed default plan
  await dataSource.query(`
    INSERT INTO "billing_plans" ("code", "name", "base_amount", "currency", "billing_frequency", "description", "is_active")
    VALUES ('PRO_MONTHLY', 'Pinora Pro Monthly', 660.00, 'INR', 'MONTHLY', 'Base monthly subscription for Pinora Local Opportunity CRM', true)
    ON CONFLICT ("code") DO NOTHING;
  `);

  // Seed permissions
  await dataSource.query(`
    INSERT INTO "permissions" ("module", "action", "code", "description")
    VALUES 
      ('billing', 'view', 'billing.view', 'View subscription, invoices, and payment receipts'),
      ('billing', 'pay', 'billing.pay', 'Initiate payments and submit manual transactions'),
      ('billing', 'reconcile', 'billing.reconcile', 'Platform admin reconciliation and verification of payments')
    ON CONFLICT ("code") DO NOTHING;
  `);

  // Map permissions to roles
  // SUPER_ADMIN and ADMIN get all three
  await dataSource.query(`
    INSERT INTO "role_permissions" ("role_id", "permission_id")
    SELECT r.id, p.id
    FROM "roles" r
    CROSS JOIN "permissions" p
    WHERE r.code IN ('SUPER_ADMIN', 'ADMIN')
      AND p.code IN ('billing.view', 'billing.pay', 'billing.reconcile')
    ON CONFLICT DO NOTHING;
  `);

  // TENANT_ADMIN gets billing.view and billing.pay
  await dataSource.query(`
    INSERT INTO "role_permissions" ("role_id", "permission_id")
    SELECT r.id, p.id
    FROM "roles" r
    CROSS JOIN "permissions" p
    WHERE r.code = 'TENANT_ADMIN'
      AND p.code IN ('billing.view', 'billing.pay')
    ON CONFLICT DO NOTHING;
  `);

  console.log('Stage 2 Billing tables, indexes, and permissions successfully created!');
  await dataSource.destroy();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
