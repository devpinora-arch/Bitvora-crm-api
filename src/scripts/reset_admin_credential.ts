import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';
dotenv.config();

const dataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function resetAdminPassword() {
  let newPassword = process.env.NEW_ADMIN_PASSWORD || process.argv[2];

  if (!newPassword) {
    console.error('Error: Please provide a password via NEW_ADMIN_PASSWORD env var or CLI argument:');
    console.error('  npx ts-node src/scripts/reset_admin_credential.ts "<NewPassword>"');
    process.exit(1);
  }

  // Remove surrounding quotes if passed through shell literally
  if ((newPassword.startsWith('"') && newPassword.endsWith('"')) ||
      (newPassword.startsWith("'") && newPassword.endsWith("'"))) {
    newPassword = newPassword.slice(1, -1);
  }

  // Password complexity check
  const hasMinLength = newPassword.length >= 8;
  const hasUppercase = /[A-Z]/.test(newPassword);
  const hasLowercase = /[a-z]/.test(newPassword);
  const hasDigit = /[0-9]/.test(newPassword);
  const hasSpecial = /[^A-Za-z0-9]/.test(newPassword);

  if (!hasMinLength || !hasUppercase || !hasLowercase || !hasDigit || !hasSpecial) {
    console.error(`Error: Password (len=${newPassword.length}, min8=${hasMinLength}, upper=${hasUppercase}, lower=${hasLowercase}, digit=${hasDigit}, special=${hasSpecial}) does not meet security requirements.`);
    process.exit(1);
  }

  await dataSource.initialize();

  const user = await dataSource.query(`
    SELECT id, email, is_active FROM users WHERE LOWER(email) = 'admin@pinora.com'
  `);

  if (!user || user.length === 0) {
    console.error('Error: Platform Super Admin account admin@pinora.com was not found in the database.');
    await dataSource.destroy();
    process.exit(1);
  }

  const userId = user[0].id;

  // Generate secure bcrypt hash
  const saltRounds = 10;
  const newHash = await bcrypt.hash(newPassword, saltRounds);

  // Update password hash and timestamp
  await dataSource.query(`
    UPDATE users
    SET password_hash = $1, updated_at = NOW()
    WHERE id = $2
  `, [newHash, userId]);

  // Invalidate any active sessions for the user to ensure clean re-authentication
  await dataSource.query(`
    DELETE FROM auth_sessions WHERE user_id = $1
  `, [userId]);

  console.log('------------------------------------------------------------------------');
  console.log('SECURE CREDENTIAL RESET CONFIRMATION');
  console.log('------------------------------------------------------------------------');
  console.log(`Account:           admin@pinora.com`);
  console.log(`User ID:           ${userId}`);
  console.log(`Hash Format:       BCrypt (10 rounds)`);
  console.log(`Active Sessions:   Revoked`);
  console.log(`Status:            SUCCESSFULLY UPDATED`);
  console.log('------------------------------------------------------------------------');

  await dataSource.destroy();
}

resetAdminPassword().catch((err) => {
  console.error('Fatal reset error:', err.message);
  process.exit(1);
});
