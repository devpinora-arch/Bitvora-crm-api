import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DataSource } from 'typeorm';
import { User } from '../modules/users/entities/user.entity';
import * as bcrypt from 'bcrypt';

async function checkPass() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const dataSource = app.get(DataSource);

  const user = await dataSource.getRepository(User).findOne({ where: { email: 'textile@gmail.com' } });
  console.log('User:', user?.id, user?.email, 'has password_hash:', Boolean(user?.password_hash));

  const testPasswords = [
    'password123',
    'Password@123',
    'Password123!',
    'admin123',
    'textile123',
    'Textile@123',
    'NewSecret#2026',
    'Secret@123',
  ];

  let found = false;
  for (const p of testPasswords) {
    if (user?.password_hash && await bcrypt.compare(p, user.password_hash)) {
      console.log('MATCH FOUND:', p);
      found = true;
      break;
    }
  }

  if (!found && user) {
    console.log('Setting password to Password@123...');
    user.password_hash = await bcrypt.hash('Password@123', 10);
    user.is_email_verified = true;
    await dataSource.getRepository(User).save(user);
    console.log('Password set to Password@123');
  }

  // Also check admin password
  const admin = await dataSource.getRepository(User).findOne({ where: { email: 'admin@pinora.com' } });
  console.log('Admin:', admin?.id, admin?.email);
  let adminFound = false;
  for (const p of testPasswords) {
    if (admin?.password_hash && await bcrypt.compare(p, admin.password_hash)) {
      console.log('ADMIN MATCH FOUND:', p);
      adminFound = true;
      break;
    }
  }
  if (!adminFound && admin) {
    console.log('Setting admin password to Password@123...');
    admin.password_hash = await bcrypt.hash('Password@123', 10);
    await dataSource.getRepository(User).save(admin);
    console.log('Admin password set to Password@123');
  }

  await app.close();
}

checkPass().then(() => process.exit(0)).catch((err) => {
  console.error(err);
  process.exit(1);
});
