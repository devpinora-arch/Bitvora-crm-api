import { MigrationInterface, QueryRunner } from 'typeorm';

export class MultiVendorTenancyAndDataIsolation1710000000006 implements MigrationInterface {
  name = 'MultiVendorTenancyAndDataIsolation1710000000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Create tenants table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "tenants" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "business_name" VARCHAR(200) NOT NULL,
        "business_email" VARCHAR(255) NOT NULL UNIQUE,
        "business_phone" VARCHAR(50) NULL,
        "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
        "created_by" UUID NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS "idx_tenants_status" ON "tenants" ("status");
      CREATE INDEX IF NOT EXISTS "idx_tenants_business_email" ON "tenants" ("business_email");
    `);

    // 2. Insert primary initial tenant for existing business
    const initialTenantId = '00000000-0000-0000-0000-000000000001';
    await queryRunner.query(`
      INSERT INTO "tenants" ("id", "business_name", "business_email", "business_phone", "status")
      VALUES ('${initialTenantId}', 'Pinora Core', 'admin@pinora.com', '+91 98765 43210', 'ACTIVE')
      ON CONFLICT ("business_email") DO NOTHING;
    `);

    // 3. Add team member management and invitation columns to users
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD COLUMN IF NOT EXISTS "tenant_id" UUID NULL REFERENCES "tenants"("id") ON DELETE RESTRICT,
        ADD COLUMN IF NOT EXISTS "phone" VARCHAR(50) NULL,
        ADD COLUMN IF NOT EXISTS "invitation_token_hash" VARCHAR(255) NULL,
        ADD COLUMN IF NOT EXISTS "invitation_expires_at" TIMESTAMPTZ NULL,
        ADD COLUMN IF NOT EXISTS "invitation_sent_at" TIMESTAMPTZ NULL,
        ADD COLUMN IF NOT EXISTS "activated_at" TIMESTAMPTZ NULL,
        ADD COLUMN IF NOT EXISTS "deactivated_at" TIMESTAMPTZ NULL,
        ADD COLUMN IF NOT EXISTS "deactivation_reason" VARCHAR(500) NULL,
        ADD COLUMN IF NOT EXISTS "deactivated_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL;

      ALTER TABLE "users" ALTER COLUMN "password_hash" DROP NOT NULL;
    `);

    // Set foreign key on tenants.created_by to users.id
    await queryRunner.query(`
      ALTER TABLE "tenants"
        ADD CONSTRAINT "fk_tenants_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL;
    `);

    // 4. Add tenant_id to tenant-owned operational tables
    await queryRunner.query(`
      ALTER TABLE "account_managers"
        ADD COLUMN IF NOT EXISTS "tenant_id" UUID NULL REFERENCES "tenants"("id") ON DELETE RESTRICT;

      ALTER TABLE "leads"
        ADD COLUMN IF NOT EXISTS "tenant_id" UUID NULL REFERENCES "tenants"("id") ON DELETE RESTRICT;

      ALTER TABLE "clients"
        ADD COLUMN IF NOT EXISTS "tenant_id" UUID NULL REFERENCES "tenants"("id") ON DELETE RESTRICT;

      ALTER TABLE "lead_followups"
        ADD COLUMN IF NOT EXISTS "tenant_id" UUID NULL REFERENCES "tenants"("id") ON DELETE RESTRICT;

      ALTER TABLE "businesses"
        ADD COLUMN IF NOT EXISTS "tenant_id" UUID NULL REFERENCES "tenants"("id") ON DELETE RESTRICT;

      ALTER TABLE "searches"
        ADD COLUMN IF NOT EXISTS "tenant_id" UUID NULL REFERENCES "tenants"("id") ON DELETE RESTRICT;

      ALTER TABLE "activities"
        ADD COLUMN IF NOT EXISTS "tenant_id" UUID NULL REFERENCES "tenants"("id") ON DELETE RESTRICT;
    `);

    // 5. Backfill all existing records into the initial tenant
    await queryRunner.query(`
      UPDATE "users" SET "tenant_id" = '${initialTenantId}' WHERE "tenant_id" IS NULL;
      UPDATE "account_managers" SET "tenant_id" = '${initialTenantId}' WHERE "tenant_id" IS NULL;
      UPDATE "leads" SET "tenant_id" = '${initialTenantId}' WHERE "tenant_id" IS NULL;
      UPDATE "clients" SET "tenant_id" = '${initialTenantId}' WHERE "tenant_id" IS NULL;
      UPDATE "lead_followups" SET "tenant_id" = '${initialTenantId}' WHERE "tenant_id" IS NULL;
      UPDATE "businesses" SET "tenant_id" = '${initialTenantId}' WHERE "tenant_id" IS NULL;
      UPDATE "searches" SET "tenant_id" = '${initialTenantId}' WHERE "tenant_id" IS NULL;
      UPDATE "activities" SET "tenant_id" = '${initialTenantId}' WHERE "tenant_id" IS NULL;
    `);

    // 6. Enforce NOT NULL on operational records
    await queryRunner.query(`
      ALTER TABLE "account_managers" ALTER COLUMN "tenant_id" SET NOT NULL;
      ALTER TABLE "leads" ALTER COLUMN "tenant_id" SET NOT NULL;
      ALTER TABLE "clients" ALTER COLUMN "tenant_id" SET NOT NULL;
      ALTER TABLE "lead_followups" ALTER COLUMN "tenant_id" SET NOT NULL;
      ALTER TABLE "businesses" ALTER COLUMN "tenant_id" SET NOT NULL;
      ALTER TABLE "searches" ALTER COLUMN "tenant_id" SET NOT NULL;
      ALTER TABLE "activities" ALTER COLUMN "tenant_id" SET NOT NULL;
    `);

    // 7. Create indexes for high performance and tenant isolation
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_users_tenant_id" ON "users" ("tenant_id");
      CREATE INDEX IF NOT EXISTS "idx_account_managers_tenant_id" ON "account_managers" ("tenant_id");
      CREATE INDEX IF NOT EXISTS "idx_leads_tenant_id" ON "leads" ("tenant_id");
      CREATE INDEX IF NOT EXISTS "idx_leads_tenant_status" ON "leads" ("tenant_id", "status");
      CREATE INDEX IF NOT EXISTS "idx_clients_tenant_id" ON "clients" ("tenant_id");
      CREATE INDEX IF NOT EXISTS "idx_lead_followups_tenant_id" ON "lead_followups" ("tenant_id");
      CREATE INDEX IF NOT EXISTS "idx_businesses_tenant_id" ON "businesses" ("tenant_id");
      CREATE INDEX IF NOT EXISTS "idx_searches_tenant_id" ON "searches" ("tenant_id");
      CREATE INDEX IF NOT EXISTS "idx_activities_tenant_id" ON "activities" ("tenant_id");
    `);

    // 8. Create user_status_history table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "user_status_history" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "tenant_id" UUID NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
        "previous_status" VARCHAR(20) NULL,
        "new_status" VARCHAR(20) NOT NULL,
        "reason" TEXT NULL,
        "changed_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "changed_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS "idx_user_status_history_user_id" ON "user_status_history" ("user_id");
      CREATE INDEX IF NOT EXISTS "idx_user_status_history_tenant_id" ON "user_status_history" ("tenant_id");
    `);

    // 9. Create user_permissions table for customizable member module access
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "user_permissions" (
        "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "permission_id" UUID NOT NULL REFERENCES "permissions"("id") ON DELETE CASCADE,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY ("user_id", "permission_id")
      );
      CREATE INDEX IF NOT EXISTS "idx_user_permissions_user_id" ON "user_permissions" ("user_id");
    `);

    // 10. Seed TENANT_ADMIN and TENANT_MEMBER roles
    await queryRunner.query(`
      INSERT INTO "roles" ("name", "code", "description", "is_system", "is_active")
      VALUES 
        ('Tenant Administrator', 'TENANT_ADMIN', 'Full tenant operations, team member management, and assignments', true, true),
        ('Tenant Member', 'TENANT_MEMBER', 'Tenant team member with customizable module-level access', true, true)
      ON CONFLICT ("code") DO NOTHING;
    `);

    // 11. Seed Team and Module Permissions
    await queryRunner.query(`
      INSERT INTO "permissions" ("module", "action", "code", "description")
      VALUES
        ('team', 'view', 'team.view', 'View team members'),
        ('team', 'create', 'team.create', 'Invite and create team members'),
        ('team', 'edit', 'team.edit', 'Update team member details and module access'),
        ('team', 'manage', 'team.manage', 'Activate and deactivate team members'),
        ('account_managers', 'manage', 'account_managers.manage', 'Activate and deactivate account managers'),
        ('commercial_master', 'view', 'commercial_master.view', 'View commercial master categories and niches'),
        ('commercial_master', 'create', 'commercial_master.create', 'Create commercial master categories and niches'),
        ('commercial_master', 'edit', 'commercial_master.edit', 'Edit commercial master categories and niches'),
        ('commercial_master', 'manage', 'commercial_master.manage', 'Manage status of commercial master categories and niches')
      ON CONFLICT ("code") DO NOTHING;
    `);

    // 12. Map all tenant permissions to TENANT_ADMIN
    await queryRunner.query(`
      INSERT INTO "role_permissions" ("role_id", "permission_id")
      SELECT r.id, p.id
      FROM "roles" r
      CROSS JOIN "permissions" p
      WHERE r.code = 'TENANT_ADMIN'
        AND p.code IN (
          'dashboard.view',
          'lead_finder.view', 'lead_finder.search',
          'leads.view', 'leads.create', 'leads.edit', 'leads.assign', 'leads.export',
          'followups.view', 'followups.create', 'followups.edit',
          'clients.view', 'clients.create', 'clients.edit',
          'account_managers.view', 'account_managers.create', 'account_managers.edit', 'account_managers.manage',
          'commercial_master.view',
          'reports.view', 'reports.export',
          'team.view', 'team.create', 'team.edit', 'team.manage',
          'settings.view', 'settings.edit'
        )
      ON CONFLICT DO NOTHING;
    `);

    // Also ensure SUPER_ADMIN has the new permissions
    await queryRunner.query(`
      INSERT INTO "role_permissions" ("role_id", "permission_id")
      SELECT r.id, p.id
      FROM "roles" r
      CROSS JOIN "permissions" p
      WHERE r.code = 'SUPER_ADMIN'
      ON CONFLICT DO NOTHING;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "user_permissions" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "user_status_history" CASCADE;`);

    await queryRunner.query(`
      ALTER TABLE "activities" DROP COLUMN IF EXISTS "tenant_id";
      ALTER TABLE "searches" DROP COLUMN IF EXISTS "tenant_id";
      ALTER TABLE "businesses" DROP COLUMN IF EXISTS "tenant_id";
      ALTER TABLE "lead_followups" DROP COLUMN IF EXISTS "tenant_id";
      ALTER TABLE "clients" DROP COLUMN IF EXISTS "tenant_id";
      ALTER TABLE "leads" DROP COLUMN IF EXISTS "tenant_id";
      ALTER TABLE "account_managers" DROP COLUMN IF EXISTS "tenant_id";
    `);

    await queryRunner.query(`
      ALTER TABLE "users"
        DROP COLUMN IF EXISTS "deactivated_by",
        DROP COLUMN IF EXISTS "deactivation_reason",
        DROP COLUMN IF EXISTS "deactivated_at",
        DROP COLUMN IF EXISTS "activated_at",
        DROP COLUMN IF EXISTS "invitation_sent_at",
        DROP COLUMN IF EXISTS "invitation_expires_at",
        DROP COLUMN IF EXISTS "invitation_token_hash",
        DROP COLUMN IF EXISTS "phone",
        DROP COLUMN IF EXISTS "tenant_id";
    `);

    await queryRunner.query(`DROP TABLE IF EXISTS "tenants" CASCADE;`);
  }
}
