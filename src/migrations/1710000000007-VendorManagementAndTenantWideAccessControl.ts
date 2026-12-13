import { MigrationInterface, QueryRunner } from 'typeorm';

export class VendorManagementAndTenantWideAccessControl1710000000007 implements MigrationInterface {
  name = 'VendorManagementAndTenantWideAccessControl1710000000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Add vendor details, code, and status tracking columns to tenants table
    await queryRunner.query(`
      ALTER TABLE "tenants"
        ADD COLUMN IF NOT EXISTS "vendor_code" VARCHAR(50) NULL,
        ADD COLUMN IF NOT EXISTS "address" VARCHAR(255) NULL,
        ADD COLUMN IF NOT EXISTS "city" VARCHAR(100) NULL,
        ADD COLUMN IF NOT EXISTS "state" VARCHAR(100) NULL,
        ADD COLUMN IF NOT EXISTS "pincode" VARCHAR(20) NULL,
        ADD COLUMN IF NOT EXISTS "deactivation_reason" VARCHAR(500) NULL,
        ADD COLUMN IF NOT EXISTS "deactivated_at" TIMESTAMPTZ NULL,
        ADD COLUMN IF NOT EXISTS "deactivated_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS "activated_at" TIMESTAMPTZ NULL;

      CREATE UNIQUE INDEX IF NOT EXISTS "idx_tenants_vendor_code" ON "tenants" ("vendor_code") WHERE "vendor_code" IS NOT NULL;
    `);

    // 2. Backfill vendor_code for initial primary tenant
    await queryRunner.query(`
      UPDATE "tenants"
      SET "vendor_code" = 'VND-0001',
          "status" = 'ACTIVE'
      WHERE "id" = '00000000-0000-0000-0000-000000000001'
        AND "vendor_code" IS NULL;
    `);

    // 3. Create vendor_status_history table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "vendor_status_history" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "tenant_id" UUID NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "previous_status" VARCHAR(20) NULL,
        "new_status" VARCHAR(20) NOT NULL,
        "reason" TEXT NULL,
        "changed_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "changed_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE INDEX IF NOT EXISTS "idx_vendor_status_history_tenant_id" ON "vendor_status_history" ("tenant_id");
      CREATE INDEX IF NOT EXISTS "idx_vendor_status_history_changed_at" ON "vendor_status_history" ("changed_at");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "vendor_status_history";`);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "idx_tenants_vendor_code";
      ALTER TABLE "tenants"
        DROP COLUMN IF EXISTS "vendor_code",
        DROP COLUMN IF EXISTS "address",
        DROP COLUMN IF EXISTS "city",
        DROP COLUMN IF EXISTS "state",
        DROP COLUMN IF EXISTS "pincode",
        DROP COLUMN IF EXISTS "deactivation_reason",
        DROP COLUMN IF EXISTS "deactivated_at",
        DROP COLUMN IF EXISTS "deactivated_by",
        DROP COLUMN IF EXISTS "activated_at";
    `);
  }
}
