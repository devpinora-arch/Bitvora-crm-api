import { Client } from 'pg';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

async function runMigration() {
  console.log('====================================================');
  console.log('SAFE ADDITIVE MIGRATION: CRM WORKFLOW, OWNERSHIP & SECURITY');
  console.log('====================================================\n');

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('DATABASE_URL is not defined in .env');
  }

  const client = new Client({
    connectionString: dbUrl,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();
  console.log('[INFO] Connected to Neon PostgreSQL database.');

  try {
    await client.query('BEGIN');

    // 1. Users table — email verification fields
    console.log('[INFO] Adding email verification columns to users table...');
    await client.query(`
      ALTER TABLE "users"
      ADD COLUMN IF NOT EXISTS "is_email_verified" BOOLEAN DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS "email_verification_token_hash" VARCHAR(255) NULL,
      ADD COLUMN IF NOT EXISTS "email_verification_expires_at" TIMESTAMPTZ NULL,
      ADD COLUMN IF NOT EXISTS "email_verification_sent_at" TIMESTAMPTZ NULL,
      ADD COLUMN IF NOT EXISTS "unverified_new_email" VARCHAR(255) NULL;
    `);

    // Ensure legacy users have is_email_verified = true
    await client.query(`
      UPDATE "users"
      SET "is_email_verified" = TRUE
      WHERE "is_email_verified" IS NULL;
    `);

    // 2. Leads table — assignment attribution columns
    console.log('[INFO] Adding assignment columns to leads table...');
    await client.query(`
      ALTER TABLE "leads"
      ADD COLUMN IF NOT EXISTS "originally_assigned_to" UUID NULL,
      ADD COLUMN IF NOT EXISTS "claimed_by" UUID NULL,
      ADD COLUMN IF NOT EXISTS "assigned_by" UUID NULL,
      ADD COLUMN IF NOT EXISTS "assigned_at" TIMESTAMPTZ NULL;
    `);

    // 3. lead_assignment_history table
    console.log('[INFO] Creating lead_assignment_history table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS "lead_assignment_history" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenant_id" UUID NOT NULL,
        "lead_id" UUID NOT NULL,
        "previous_assigned_to" UUID NULL,
        "new_assigned_to" UUID NOT NULL,
        "assigned_by" UUID NOT NULL,
        "assignment_type" VARCHAR(50) NOT NULL DEFAULT 'ADMIN_ASSIGN',
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS "IDX_lah_tenant_id" ON "lead_assignment_history" ("tenant_id");
      CREATE INDEX IF NOT EXISTS "IDX_lah_lead_id" ON "lead_assignment_history" ("lead_id");
      CREATE INDEX IF NOT EXISTS "IDX_lah_new_assigned_to" ON "lead_assignment_history" ("new_assigned_to");
      CREATE INDEX IF NOT EXISTS "IDX_lah_created_at" ON "lead_assignment_history" ("created_at");
    `);

    // 4. lead_activity_history table
    console.log('[INFO] Creating lead_activity_history table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS "lead_activity_history" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenant_id" UUID NOT NULL,
        "lead_id" UUID NOT NULL,
        "activity_type" VARCHAR(50) NOT NULL,
        "actor_id" UUID NOT NULL,
        "previous_state" VARCHAR(100) NULL,
        "new_state" VARCHAR(100) NULL,
        "remarks" TEXT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS "IDX_lacth_tenant_id" ON "lead_activity_history" ("tenant_id");
      CREATE INDEX IF NOT EXISTS "IDX_lacth_lead_id" ON "lead_activity_history" ("lead_id");
      CREATE INDEX IF NOT EXISTS "IDX_lacth_actor_id" ON "lead_activity_history" ("actor_id");
      CREATE INDEX IF NOT EXISTS "IDX_lacth_created_at" ON "lead_activity_history" ("created_at");
    `);

    // 5. Clients table — attribution and lifecycle columns
    console.log('[INFO] Adding lifecycle attribution columns to clients table...');
    await client.query(`
      ALTER TABLE "clients"
      ADD COLUMN IF NOT EXISTS "converted_by" UUID NULL,
      ADD COLUMN IF NOT EXISTS "converted_at" TIMESTAMPTZ NULL,
      ADD COLUMN IF NOT EXISTS "completed_by" UUID NULL,
      ADD COLUMN IF NOT EXISTS "cancelled_by" UUID NULL,
      ADD COLUMN IF NOT EXISTS "cancellation_reason" TEXT NULL;
    `);

    // 6. client_assignment_history table
    console.log('[INFO] Creating client_assignment_history table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS "client_assignment_history" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenant_id" UUID NOT NULL,
        "client_id" UUID NOT NULL,
        "previous_assigned_to" UUID NULL,
        "new_assigned_to" UUID NOT NULL,
        "assigned_by" UUID NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS "IDX_cah_tenant_id" ON "client_assignment_history" ("tenant_id");
      CREATE INDEX IF NOT EXISTS "IDX_cah_client_id" ON "client_assignment_history" ("client_id");
      CREATE INDEX IF NOT EXISTS "IDX_cah_new_assigned_to" ON "client_assignment_history" ("new_assigned_to");
      CREATE INDEX IF NOT EXISTS "IDX_cah_created_at" ON "client_assignment_history" ("created_at");
    `);

    // 7. client_lifecycle_history table
    console.log('[INFO] Creating client_lifecycle_history table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS "client_lifecycle_history" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "tenant_id" UUID NOT NULL,
        "client_id" UUID NOT NULL,
        "from_status" VARCHAR(50) NULL,
        "to_status" VARCHAR(50) NOT NULL,
        "actor_id" UUID NOT NULL,
        "remarks" TEXT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS "IDX_clh_tenant_id" ON "client_lifecycle_history" ("tenant_id");
      CREATE INDEX IF NOT EXISTS "IDX_clh_client_id" ON "client_lifecycle_history" ("client_id");
      CREATE INDEX IF NOT EXISTS "IDX_clh_actor_id" ON "client_lifecycle_history" ("actor_id");
      CREATE INDEX IF NOT EXISTS "IDX_clh_created_at" ON "client_lifecycle_history" ("created_at");
    `);

    await client.query('COMMIT');
    console.log('\n[PASS] Additive schema migration completed successfully!');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[FAIL] Migration failed, rolled back:', err);
    throw err;
  } finally {
    await client.end();
  }
}

runMigration().catch((err) => {
  console.error(err);
  process.exit(1);
});
