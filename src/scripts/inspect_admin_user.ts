import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';
dotenv.config();

const dataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function main() {
  await dataSource.initialize();
  console.log('Connected to DB');

  const users = await dataSource.query(`
    SELECT u.id, u.email, u.first_name, u.last_name, u.is_active, u.is_email_verified,
           u.tenant_id, u.created_at, u.updated_at,
           (u.password_hash IS NOT NULL) as has_password_hash,
           length(u.password_hash) as password_hash_length,
           substring(u.password_hash from 1 for 4) as hash_prefix,
           u.password_hash
    FROM users u
    WHERE LOWER(u.email) = 'admin@pinora.com'
  `);

  if (users.length === 0) {
    console.log('Result: User admin@pinora.com NOT FOUND in database!');
    // Also check if any admin user exists
    const allAdmins = await dataSource.query(`
      SELECT u.id, u.email, u.is_active
      FROM users u
      JOIN user_roles ur ON ur.user_id = u.id
      JOIN roles r ON ur.role_id = r.id
      WHERE r.code = 'SUPER_ADMIN'
    `);
    console.log('Super Admins in DB:', allAdmins);
    await dataSource.destroy();
    return;
  }

  const user = users[0];
  console.log('User ID:', user.id);
  console.log('Email in DB:', user.email);
  console.log('Active:', user.is_active);
  console.log('Email Verified:', user.is_email_verified);
  console.log('Tenant ID:', user.tenant_id);
  console.log('Created At:', user.created_at);
  console.log('Updated At:', user.updated_at);
  console.log('Has Password Hash:', user.has_password_hash);
  console.log('Hash length:', user.password_hash_length);
  console.log('Hash prefix format:', user.hash_prefix);

  // Check roles
  const roles = await dataSource.query(`
    SELECT r.id, r.code, r.name, r.is_active
    FROM roles r
    JOIN user_roles ur ON ur.role_id = r.id
    WHERE ur.user_id = $1
  `, [user.id]);
  console.log('Assigned Roles:', roles.map((r: any) => `${r.code} (${r.name})`));

  // Check passwords safely without printing hashes
  const testPasswords = [
    'Admin@12345',
    'Password@123',
    'admin123',
    'Admin@123',
    'admin@pinora.com',
    'Pinora@123',
    'PinoraAdmin@2026',
    'Admin#12345',
  ];

  console.log('\n--- Checking Supplied Password & Known Candidates ---');
  let matchedPasswordLabel: string | null = null;
  for (const p of testPasswords) {
    const isMatch = await bcrypt.compare(p, user.password_hash);
    if (isMatch) {
      matchedPasswordLabel = p;
      console.log(`Candidate match found: [${p === 'Admin@12345' ? 'Supplied Password Admin@12345' : 'Other Test Candidate'}] -> MATCHES`);
    } else {
      console.log(`Candidate [${p === 'Admin@12345' ? 'Supplied Password Admin@12345' : 'Candidate'}] -> NO MATCH`);
    }
  }

  if (!matchedPasswordLabel) {
    console.log('None of the candidates matched the stored hash.');
  }

  await dataSource.destroy();
}

main().catch(console.error);
