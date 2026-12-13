import { MigrationInterface, QueryRunner } from 'typeorm';

export class UnifiedLeadSourceAndManualEntry1710000000005 implements MigrationInterface {
  name = 'UnifiedLeadSourceAndManualEntry1710000000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Add manual business details to businesses table
    await queryRunner.query(`
      ALTER TABLE "businesses"
      ADD COLUMN IF NOT EXISTS "description" TEXT NULL,
      ADD COLUMN IF NOT EXISTS "contact_person" VARCHAR(150) NULL,
      ADD COLUMN IF NOT EXISTS "designation" VARCHAR(100) NULL,
      ADD COLUMN IF NOT EXISTS "alt_phone" VARCHAR(50) NULL,
      ADD COLUMN IF NOT EXISTS "email" VARCHAR(255) NULL,
      ADD COLUMN IF NOT EXISTS "whatsapp_number" VARCHAR(50) NULL,
      ADD COLUMN IF NOT EXISTS "landline_number" VARCHAR(50) NULL,
      ADD COLUMN IF NOT EXISTS "address_line1" TEXT NULL,
      ADD COLUMN IF NOT EXISTS "address_line2" TEXT NULL,
      ADD COLUMN IF NOT EXISTS "area" VARCHAR(150) NULL,
      ADD COLUMN IF NOT EXISTS "city" VARCHAR(100) NULL,
      ADD COLUMN IF NOT EXISTS "district" VARCHAR(100) NULL,
      ADD COLUMN IF NOT EXISTS "state" VARCHAR(100) NULL,
      ADD COLUMN IF NOT EXISTS "country" VARCHAR(100) DEFAULT 'India';
    `);

    // 2. Add unified lead source and provenance columns to leads table
    await queryRunner.query(`
      ALTER TABLE "leads"
      ADD COLUMN IF NOT EXISTS "source" VARCHAR(50) NOT NULL DEFAULT 'LEAD_FINDER',
      ADD COLUMN IF NOT EXISTS "external_provider" VARCHAR(50) NULL,
      ADD COLUMN IF NOT EXISTS "external_place_id" VARCHAR(255) NULL,
      ADD COLUMN IF NOT EXISTS "external_reference" VARCHAR(255) NULL,
      ADD COLUMN IF NOT EXISTS "discovered_at" TIMESTAMPTZ NULL,
      ADD COLUMN IF NOT EXISTS "source_metadata" JSONB NULL;
    `);

    // 3. Create index on leads.source for fast filtering
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_leads_source" ON "leads" ("source");
    `);

    // 4. Backfill existing leads provenance where possible
    await queryRunner.query(`
      UPDATE "leads" l
      SET
        "external_provider" = b."source",
        "external_place_id" = b."google_place_id",
        "discovered_at" = COALESCE(l."created_at", now())
      FROM "businesses" b
      WHERE l."business_id" = b."id" AND l."external_provider" IS NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_leads_source";`);

    await queryRunner.query(`
      ALTER TABLE "leads"
      DROP COLUMN IF EXISTS "source_metadata",
      DROP COLUMN IF EXISTS "discovered_at",
      DROP COLUMN IF EXISTS "external_reference",
      DROP COLUMN IF EXISTS "external_place_id",
      DROP COLUMN IF EXISTS "external_provider",
      DROP COLUMN IF EXISTS "source";
    `);

    await queryRunner.query(`
      ALTER TABLE "businesses"
      DROP COLUMN IF EXISTS "country",
      DROP COLUMN IF EXISTS "state",
      DROP COLUMN IF EXISTS "district",
      DROP COLUMN IF EXISTS "city",
      DROP COLUMN IF EXISTS "area",
      DROP COLUMN IF EXISTS "address_line2",
      DROP COLUMN IF EXISTS "address_line1",
      DROP COLUMN IF EXISTS "landline_number",
      DROP COLUMN IF EXISTS "whatsapp_number",
      DROP COLUMN IF EXISTS "email",
      DROP COLUMN IF EXISTS "alt_phone",
      DROP COLUMN IF EXISTS "designation",
      DROP COLUMN IF EXISTS "contact_person",
      DROP COLUMN IF EXISTS "description";
    `);
  }
}
