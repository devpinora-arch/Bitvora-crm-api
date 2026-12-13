import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAccountManagers1710000000002 implements MigrationInterface {
  name = 'CreateAccountManagers1710000000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Create account_managers table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "account_managers" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "name" VARCHAR(150) NOT NULL,
        "email" VARCHAR(255) NOT NULL,
        "mobile_number" VARCHAR(10) NOT NULL,
        "joining_date" DATE NOT NULL,
        "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
        "inactive_reason" VARCHAR(500) NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "created_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "updated_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL
      );
    `);

    // Case-insensitive unique index on email
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_account_managers_email_lower"
      ON "account_managers" (LOWER("email"));
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_account_managers_status"
      ON "account_managers" ("status");
    `);

    // 2. Create account_manager_status_history table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "account_manager_status_history" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "account_manager_id" UUID NOT NULL REFERENCES "account_managers"("id") ON DELETE CASCADE,
        "previous_status" VARCHAR(20) NULL,
        "new_status" VARCHAR(20) NOT NULL,
        "reason" TEXT NULL,
        "changed_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "changed_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_am_status_history_am_id"
      ON "account_manager_status_history" ("account_manager_id");
    `);

    // 3. Add account_manager_id to clients table
    await queryRunner.query(`
      ALTER TABLE "clients"
      ADD COLUMN IF NOT EXISTS "account_manager_id" UUID NULL
      REFERENCES "account_managers"("id") ON DELETE RESTRICT;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_clients_account_manager_id"
      ON "clients" ("account_manager_id");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "idx_clients_account_manager_id";
    `);

    await queryRunner.query(`
      ALTER TABLE "clients"
      DROP COLUMN IF EXISTS "account_manager_id";
    `);

    await queryRunner.query(`
      DROP TABLE IF EXISTS "account_manager_status_history";
    `);

    await queryRunner.query(`
      DROP TABLE IF EXISTS "account_managers";
    `);
  }
}
