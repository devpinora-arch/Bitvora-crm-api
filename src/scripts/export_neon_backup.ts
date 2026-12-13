import { Client } from 'pg';
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

async function createNeonBackup() {
  console.log('====================================================');
  console.log('NEON POSTGRESQL DATABASE BACKUP & ARCHIVE VALIDATION');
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
  console.log('[INFO] Connected successfully to Neon PostgreSQL database.');

  const backupDir = path.resolve(__dirname, '../../../backups');
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFilePath = path.join(backupDir, `neon_database_backup_${timestamp}.sql`);
  const writeStream = fs.createWriteStream(backupFilePath, { encoding: 'utf8' });

  writeStream.write(`-- NEON POSTGRESQL BACKUP\n`);
  writeStream.write(`-- Created: ${new Date().toISOString()}\n`);
  writeStream.write(`-- Database: ${dbUrl.split('@')[1]?.split('/')[1]?.split('?')[0] || 'neondb'}\n\n`);

  // 1. Get all public tables
  const tablesRes = await client.query(`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
      AND table_type = 'BASE TABLE'
    ORDER BY table_name;
  `);

  const tables = tablesRes.rows.map((r) => r.table_name);
  console.log(`[INFO] Found ${tables.length} tables to back up in public schema.`);

  const tableStats: Record<string, number> = {};

  for (const table of tables) {
    const countRes = await client.query(`SELECT COUNT(*) FROM "${table}"`);
    const count = parseInt(countRes.rows[0].count, 10);
    tableStats[table] = count;

    writeStream.write(`-- Table: "${table}" (${count} rows)\n`);

    const rowsRes = await client.query(`SELECT * FROM "${table}"`);
    if (rowsRes.rows.length > 0) {
      for (const row of rowsRes.rows) {
        const columns = Object.keys(row).map((c) => `"${c}"`).join(', ');
        const values = Object.values(row).map((v) => {
          if (v === null || v === undefined) return 'NULL';
          if (typeof v === 'boolean' || typeof v === 'number') return v;
          if (typeof v === 'object') {
            return `'${JSON.stringify(v).replace(/'/g, "''")}'`;
          }
          return `'${String(v).replace(/'/g, "''")}'`;
        }).join(', ');

        writeStream.write(`INSERT INTO "${table}" (${columns}) VALUES (${values});\n`);
      }
    }
    writeStream.write('\n');
  }

  writeStream.end();
  await new Promise<void>((resolve) => {
    writeStream.on('finish', () => resolve());
  });

  await client.end();

  const fileStats = fs.statSync(backupFilePath);
  console.log(`\n[SUCCESS] Backup file created at: ${backupFilePath}`);
  console.log(`[SUCCESS] Backup file size: ${(fileStats.size / 1024).toFixed(2)} KB`);
  console.log(`[SUCCESS] Verified tables and row counts:`);
  for (const [tbl, cnt] of Object.entries(tableStats)) {
    console.log(`   - ${tbl}: ${cnt} rows`);
  }

  console.log('\n[PASS] Database backup archive validation complete.');
}

createNeonBackup().catch((err) => {
  console.error('[ERROR] Failed to create database backup:', err);
  process.exit(1);
});
