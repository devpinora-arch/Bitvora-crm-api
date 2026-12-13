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
  console.log('Connected to DB for commercial permissions migration...');

  // 1. Insert commercial_categories.view if not present
  await dataSource.query(`
    INSERT INTO "permissions" ("module", "action", "code", "description")
    VALUES ('commercial_categories', 'view', 'commercial_categories.view', 'View commercial categories and niches taxonomy')
    ON CONFLICT ("code") DO NOTHING;
  `);
  console.log('Permission commercial_categories.view ensured.');

  // 2. Link commercial_categories.view to SUPER_ADMIN and TENANT_ADMIN
  await dataSource.query(`
    INSERT INTO "role_permissions" ("role_id", "permission_id")
    SELECT r.id, p.id
    FROM "roles" r
    CROSS JOIN "permissions" p
    WHERE r.code IN ('SUPER_ADMIN', 'ADMIN', 'TENANT_ADMIN')
      AND p.code IN ('commercial_categories.view', 'commercial_master.view')
    ON CONFLICT DO NOTHING;
  `);
  console.log('Role permissions mapped for SUPER_ADMIN, ADMIN, and TENANT_ADMIN.');

  // 3. Verify
  const mapped = await dataSource.query(`
    SELECT r.code as role_code, p.code as perm_code
    FROM role_permissions rp
    JOIN roles r ON r.id = rp.role_id
    JOIN permissions p ON p.id = rp.permission_id
    WHERE p.code IN ('commercial_categories.view', 'commercial_master.view')
    ORDER BY r.code, p.code
  `);
  console.log('Current commercial role permissions:', mapped);

  await dataSource.destroy();
  console.log('Migration completed successfully.');
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
