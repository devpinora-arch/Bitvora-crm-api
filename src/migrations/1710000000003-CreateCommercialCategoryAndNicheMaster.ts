import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCommercialCategoryAndNicheMaster1710000000003 implements MigrationInterface {
  name = 'CreateCommercialCategoryAndNicheMaster1710000000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Create commercial_categories table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "commercial_categories" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "name" VARCHAR(150) NOT NULL,
        "code" VARCHAR(50) NOT NULL,
        "description" VARCHAR(500) NULL,
        "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
        "inactive_reason" VARCHAR(500) NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "created_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "updated_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL
      );
    `);

    // Case-insensitive unique index on category code
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_commercial_categories_code_lower"
      ON "commercial_categories" (LOWER("code"));
    `);

    // Case-insensitive unique index on category name
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_commercial_categories_name_lower"
      ON "commercial_categories" (LOWER("name"));
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_commercial_categories_status"
      ON "commercial_categories" ("status");
    `);

    // 2. Create commercial_niches table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "commercial_niches" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "category_id" UUID NOT NULL REFERENCES "commercial_categories"("id") ON DELETE RESTRICT,
        "name" VARCHAR(150) NOT NULL,
        "code" VARCHAR(50) NOT NULL,
        "description" VARCHAR(500) NULL,
        "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
        "inactive_reason" VARCHAR(500) NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "created_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "updated_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL
      );
    `);

    // Case-insensitive unique index on niche code within category
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_commercial_niches_cat_code_lower"
      ON "commercial_niches" ("category_id", LOWER("code"));
    `);

    // Case-insensitive unique index on niche name within category
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_commercial_niches_cat_name_lower"
      ON "commercial_niches" ("category_id", LOWER("name"));
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_commercial_niches_category_id"
      ON "commercial_niches" ("category_id");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_commercial_niches_status"
      ON "commercial_niches" ("status");
    `);

    // 3. Create commercial_category_status_history table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "commercial_category_status_history" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "category_id" UUID NOT NULL REFERENCES "commercial_categories"("id") ON DELETE CASCADE,
        "previous_status" VARCHAR(20) NULL,
        "new_status" VARCHAR(20) NOT NULL,
        "reason" TEXT NULL,
        "changed_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "changed_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_comm_cat_status_history_cat_id"
      ON "commercial_category_status_history" ("category_id");
    `);

    // 4. Create commercial_niche_status_history table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "commercial_niche_status_history" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "niche_id" UUID NOT NULL REFERENCES "commercial_niches"("id") ON DELETE CASCADE,
        "previous_status" VARCHAR(20) NULL,
        "new_status" VARCHAR(20) NOT NULL,
        "reason" TEXT NULL,
        "changed_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "changed_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_comm_niche_status_history_niche_id"
      ON "commercial_niche_status_history" ("niche_id");
    `);

    // 5. Create commercial_provider_mappings table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "commercial_provider_mappings" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "category_id" UUID NULL REFERENCES "commercial_categories"("id") ON DELETE CASCADE,
        "niche_id" UUID NULL REFERENCES "commercial_niches"("id") ON DELETE CASCADE,
        "provider_name" VARCHAR(50) NOT NULL DEFAULT 'GOOGLE_PLACES',
        "provider_type_id" VARCHAR(100) NOT NULL,
        "search_keywords" JSONB NOT NULL DEFAULT '[]',
        "mapping_status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_comm_prov_mappings_cat_niche"
      ON "commercial_provider_mappings" ("category_id", "niche_id");
    `);

    // 6. Add nullable foreign keys to leads table
    await queryRunner.query(`
      ALTER TABLE "leads"
      ADD COLUMN IF NOT EXISTS "commercial_category_id" UUID NULL
      REFERENCES "commercial_categories"("id") ON DELETE SET NULL;
    `);

    await queryRunner.query(`
      ALTER TABLE "leads"
      ADD COLUMN IF NOT EXISTS "commercial_niche_id" UUID NULL
      REFERENCES "commercial_niches"("id") ON DELETE SET NULL;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_leads_commercial_category_id"
      ON "leads" ("commercial_category_id");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_leads_commercial_niche_id"
      ON "leads" ("commercial_niche_id");
    `);

    // 7. Add nullable foreign keys to clients table
    await queryRunner.query(`
      ALTER TABLE "clients"
      ADD COLUMN IF NOT EXISTS "commercial_category_id" UUID NULL
      REFERENCES "commercial_categories"("id") ON DELETE SET NULL;
    `);

    await queryRunner.query(`
      ALTER TABLE "clients"
      ADD COLUMN IF NOT EXISTS "commercial_niche_id" UUID NULL
      REFERENCES "commercial_niches"("id") ON DELETE SET NULL;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_clients_commercial_category_id"
      ON "clients" ("commercial_category_id");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_clients_commercial_niche_id"
      ON "clients" ("commercial_niche_id");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Revert clients columns
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_clients_commercial_niche_id";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_clients_commercial_category_id";`);
    await queryRunner.query(`ALTER TABLE "clients" DROP COLUMN IF EXISTS "commercial_niche_id";`);
    await queryRunner.query(`ALTER TABLE "clients" DROP COLUMN IF EXISTS "commercial_category_id";`);

    // Revert leads columns
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_leads_commercial_niche_id";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_leads_commercial_category_id";`);
    await queryRunner.query(`ALTER TABLE "leads" DROP COLUMN IF EXISTS "commercial_niche_id";`);
    await queryRunner.query(`ALTER TABLE "leads" DROP COLUMN IF EXISTS "commercial_category_id";`);

    // Revert provider mappings
    await queryRunner.query(`DROP TABLE IF EXISTS "commercial_provider_mappings";`);

    // Revert status history
    await queryRunner.query(`DROP TABLE IF EXISTS "commercial_niche_status_history";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "commercial_category_status_history";`);

    // Revert niches & categories
    await queryRunner.query(`DROP TABLE IF EXISTS "commercial_niches";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "commercial_categories";`);
  }
}
