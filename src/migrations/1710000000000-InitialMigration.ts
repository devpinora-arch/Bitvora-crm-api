import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialMigration1710000000000 implements MigrationInterface {
  name = 'InitialMigration1710000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Enable uuid-ossp or pgcrypto extension for UUID generation if needed
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`);

    // 1. Users
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "email" VARCHAR(255) NOT NULL UNIQUE,
        "password_hash" VARCHAR(255) NOT NULL,
        "first_name" VARCHAR(100) NOT NULL,
        "last_name" VARCHAR(100) NULL,
        "is_active" BOOLEAN NOT NULL DEFAULT true,
        "last_login_at" TIMESTAMPTZ NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX "idx_users_email" ON "users" ("email");
    `);

    // 2. Roles
    await queryRunner.query(`
      CREATE TABLE "roles" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "name" VARCHAR(100) NOT NULL UNIQUE,
        "code" VARCHAR(50) NOT NULL UNIQUE,
        "description" VARCHAR(255) NULL,
        "is_system" BOOLEAN NOT NULL DEFAULT false,
        "is_active" BOOLEAN NOT NULL DEFAULT true,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX "idx_roles_name" ON "roles" ("name");
      CREATE UNIQUE INDEX "idx_roles_code" ON "roles" ("code");
    `);

    // 3. User Roles
    await queryRunner.query(`
      CREATE TABLE "user_roles" (
        "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "role_id" UUID NOT NULL REFERENCES "roles"("id") ON DELETE CASCADE,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY ("user_id", "role_id")
      );
      CREATE UNIQUE INDEX "idx_user_roles_user_role" ON "user_roles" ("user_id", "role_id");
    `);

    // 4. Permissions
    await queryRunner.query(`
      CREATE TABLE "permissions" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "module" VARCHAR(100) NOT NULL,
        "action" VARCHAR(100) NOT NULL,
        "code" VARCHAR(100) NOT NULL UNIQUE,
        "description" VARCHAR(255) NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX "idx_permissions_code" ON "permissions" ("code");
    `);

    // 5. Role Permissions
    await queryRunner.query(`
      CREATE TABLE "role_permissions" (
        "role_id" UUID NOT NULL REFERENCES "roles"("id") ON DELETE CASCADE,
        "permission_id" UUID NOT NULL REFERENCES "permissions"("id") ON DELETE CASCADE,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY ("role_id", "permission_id")
      );
      CREATE UNIQUE INDEX "idx_role_permissions_role_perm" ON "role_permissions" ("role_id", "permission_id");
    `);

    // 6. Business Categories
    await queryRunner.query(`
      CREATE TABLE "business_categories" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "name" VARCHAR(150) NOT NULL UNIQUE,
        "description" TEXT NULL,
        "search_keywords" JSONB NOT NULL DEFAULT '[]',
        "is_active" BOOLEAN NOT NULL DEFAULT true,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX "idx_categories_name" ON "business_categories" ("name");
    `);

    // 7. Businesses
    await queryRunner.query(`
      CREATE TABLE "businesses" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "google_place_id" VARCHAR(255) NULL UNIQUE,
        "name" VARCHAR(255) NOT NULL,
        "category_id" UUID NULL REFERENCES "business_categories"("id") ON DELETE SET NULL,
        "phone" VARCHAR(50) NULL,
        "address" TEXT NULL,
        "pincode" VARCHAR(6) NULL,
        "latitude" NUMERIC(10, 7) NULL,
        "longitude" NUMERIC(10, 7) NULL,
        "rating" NUMERIC(3, 2) NULL,
        "review_count" INTEGER NOT NULL DEFAULT 0,
        "website_url" TEXT NULL,
        "google_maps_url" TEXT NULL,
        "business_status" VARCHAR(50) NULL,
        "source" VARCHAR(50) NOT NULL DEFAULT 'GOOGLE_PLACES',
        "raw_data" JSONB NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX "idx_businesses_google_place_id" ON "businesses" ("google_place_id");
      CREATE INDEX "idx_businesses_pincode" ON "businesses" ("pincode");
    `);

    // 8. Searches
    await queryRunner.query(`
      CREATE TABLE "searches" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "created_by" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "category_id" UUID NULL REFERENCES "business_categories"("id") ON DELETE SET NULL,
        "radius_km" NUMERIC(5, 2) NULL,
        "minimum_rating" NUMERIC(3, 2) NULL,
        "minimum_reviews" INTEGER NULL,
        "website_filter" VARCHAR(50) NULL,
        "phone_filter" VARCHAR(50) NULL,
        "max_results" INTEGER DEFAULT 50,
        "status" VARCHAR(50) NOT NULL DEFAULT 'PENDING',
        "result_count" INTEGER NOT NULL DEFAULT 0,
        "qualified_count" INTEGER NOT NULL DEFAULT 0,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "completed_at" TIMESTAMPTZ NULL
      );
      CREATE INDEX "idx_searches_created_at" ON "searches" ("created_at");
    `);

    // 9. Search Pincodes
    await queryRunner.query(`
      CREATE TABLE "search_pincodes" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "search_id" UUID NOT NULL REFERENCES "searches"("id") ON DELETE CASCADE,
        "pincode" VARCHAR(6) NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX "idx_search_pincodes_search_pincode" ON "search_pincodes" ("search_id", "pincode");
    `);

    // 10. Leads
    await queryRunner.query(`
      CREATE TABLE "leads" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "lead_number" VARCHAR(50) NOT NULL UNIQUE,
        "business_id" UUID NOT NULL REFERENCES "businesses"("id") ON DELETE RESTRICT,
        "status" VARCHAR(50) NOT NULL DEFAULT 'NEW',
        "score" INTEGER NOT NULL DEFAULT 0,
        "priority" VARCHAR(20) NOT NULL DEFAULT 'LOW',
        "assigned_to" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "source_search_id" UUID NULL REFERENCES "searches"("id") ON DELETE SET NULL,
        "last_contact_at" TIMESTAMPTZ NULL,
        "next_call_at" TIMESTAMPTZ NULL,
        "created_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX "idx_leads_lead_number" ON "leads" ("lead_number");
      CREATE INDEX "idx_leads_business_id" ON "leads" ("business_id");
      CREATE INDEX "idx_leads_status" ON "leads" ("status");
      CREATE INDEX "idx_leads_assigned_to" ON "leads" ("assigned_to");
      CREATE INDEX "idx_leads_created_at" ON "leads" ("created_at");
    `);

    // 11. Lead Status History
    await queryRunner.query(`
      CREATE TABLE "lead_status_history" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "lead_id" UUID NOT NULL REFERENCES "leads"("id") ON DELETE CASCADE,
        "from_status" VARCHAR(50) NULL,
        "to_status" VARCHAR(50) NOT NULL,
        "remarks" TEXT NULL,
        "changed_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 12. Lead Notes
    await queryRunner.query(`
      CREATE TABLE "lead_notes" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "lead_id" UUID NOT NULL REFERENCES "leads"("id") ON DELETE CASCADE,
        "note" TEXT NOT NULL,
        "created_by" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 13. Lead Call History
    await queryRunner.query(`
      CREATE TABLE "lead_call_history" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "lead_id" UUID NOT NULL REFERENCES "leads"("id") ON DELETE CASCADE,
        "outcome" VARCHAR(50) NOT NULL,
        "attempt_number" INTEGER NOT NULL,
        "remarks" TEXT NULL,
        "called_by" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
        "called_at" TIMESTAMPTZ NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 14. Lead Followups
    await queryRunner.query(`
      CREATE TABLE "lead_followups" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "lead_id" UUID NOT NULL REFERENCES "leads"("id") ON DELETE CASCADE,
        "reason" VARCHAR(255) NOT NULL,
        "scheduled_at" TIMESTAMPTZ NOT NULL,
        "status" VARCHAR(50) NOT NULL DEFAULT 'PENDING',
        "attempt_number" INTEGER NOT NULL DEFAULT 1,
        "remarks" TEXT NULL,
        "assigned_to" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "created_by" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
        "completed_at" TIMESTAMPTZ NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX "idx_lead_followups_scheduled_at" ON "lead_followups" ("scheduled_at");
      CREATE INDEX "idx_lead_followups_status" ON "lead_followups" ("status");
    `);

    // 15. Clients
    await queryRunner.query(`
      CREATE TABLE "clients" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "client_number" VARCHAR(50) NOT NULL UNIQUE,
        "source_lead_id" UUID NOT NULL UNIQUE REFERENCES "leads"("id") ON DELETE RESTRICT,
        "business_id" UUID NOT NULL REFERENCES "businesses"("id") ON DELETE RESTRICT,
        "contact_person" VARCHAR(150) NULL,
        "email" VARCHAR(255) NULL,
        "phone" VARCHAR(50) NULL,
        "interested_service" VARCHAR(255) NULL,
        "requirement" TEXT NULL,
        "quoted_amount" NUMERIC(12, 2) NULL,
        "final_amount" NUMERIC(12, 2) NULL,
        "assigned_to" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "status" VARCHAR(50) NOT NULL DEFAULT 'OPEN',
        "start_date" DATE NULL,
        "expected_completion_date" DATE NULL,
        "completed_date" DATE NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX "idx_clients_client_number" ON "clients" ("client_number");
      CREATE UNIQUE INDEX "idx_clients_source_lead_id" ON "clients" ("source_lead_id");
      CREATE INDEX "idx_clients_status" ON "clients" ("status");
      CREATE INDEX "idx_clients_assigned_to" ON "clients" ("assigned_to");
    `);

    // 16. Client Status History
    await queryRunner.query(`
      CREATE TABLE "client_status_history" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "client_id" UUID NOT NULL REFERENCES "clients"("id") ON DELETE CASCADE,
        "from_status" VARCHAR(50) NULL,
        "to_status" VARCHAR(50) NOT NULL,
        "reason" TEXT NULL,
        "remarks" TEXT NULL,
        "changed_by" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 17. Activities
    await queryRunner.query(`
      CREATE TABLE "activities" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "type" VARCHAR(50) NOT NULL,
        "title" VARCHAR(255) NOT NULL,
        "lead_id" UUID NULL REFERENCES "leads"("id") ON DELETE CASCADE,
        "client_id" UUID NULL REFERENCES "clients"("id") ON DELETE CASCADE,
        "scheduled_at" TIMESTAMPTZ NULL,
        "status" VARCHAR(50) NOT NULL DEFAULT 'SCHEDULED',
        "assigned_to" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "notes" TEXT NULL,
        "created_by" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
        "completed_at" TIMESTAMPTZ NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 18. API Usage
    await queryRunner.query(`
      CREATE TABLE "api_usage" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "user_id" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "search_id" UUID NULL REFERENCES "searches"("id") ON DELETE SET NULL,
        "provider" VARCHAR(100) NOT NULL,
        "operation" VARCHAR(100) NOT NULL,
        "place_id" VARCHAR(255) NULL,
        "request_count" INTEGER NOT NULL DEFAULT 1,
        "estimated_cost" NUMERIC(10, 4) NULL,
        "status" VARCHAR(50) NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX "idx_api_usage_created_at" ON "api_usage" ("created_at");
    `);

    // 19. App Settings
    await queryRunner.query(`
      CREATE TABLE "app_settings" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "key" VARCHAR(100) NOT NULL UNIQUE,
        "value" JSONB NOT NULL,
        "description" TEXT NULL,
        "updated_by" UUID NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX "idx_app_settings_key" ON "app_settings" ("key");
    `);

    // 20. Auth Sessions
    await queryRunner.query(`
      CREATE TABLE "auth_sessions" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "refresh_token_hash" VARCHAR(255) NOT NULL,
        "expires_at" TIMESTAMPTZ NOT NULL,
        "revoked_at" TIMESTAMPTZ NULL,
        "user_agent" TEXT NULL,
        "ip_address" VARCHAR(100) NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX "idx_auth_sessions_user_id" ON "auth_sessions" ("user_id");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "auth_sessions" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "app_settings" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "api_usage" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "activities" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "client_status_history" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "clients" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "lead_followups" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "lead_call_history" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "lead_notes" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "lead_status_history" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "leads" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "search_pincodes" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "searches" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "businesses" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "business_categories" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "role_permissions" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "permissions" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "user_roles" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "roles" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "users" CASCADE;`);
  }
}
