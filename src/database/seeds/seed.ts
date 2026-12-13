import * as bcrypt from 'bcrypt';
import AppDataSource from '../data-source';
import {
  User,
  Role,
  UserRole,
  Permission,
  RolePermission,
  BusinessCategory,
} from '../entities';
import { RoleCode } from '../../common/enums';

async function seed() {
  console.log('🌱 Starting Pinora V1 idempotent database seed...');

  if (!AppDataSource.isInitialized) {
    await AppDataSource.initialize();
  }

  const roleRepo = AppDataSource.getRepository(Role);
  const permissionRepo = AppDataSource.getRepository(Permission);
  const rolePermissionRepo = AppDataSource.getRepository(RolePermission);
  const userRepo = AppDataSource.getRepository(User);
  const userRoleRepo = AppDataSource.getRepository(UserRole);
  const categoryRepo = AppDataSource.getRepository(BusinessCategory);

  // 1. Seed Roles
  console.log('  -> Seeding roles...');
  const rolesData = [
    {
      code: RoleCode.SUPER_ADMIN,
      name: 'Super Administrator',
      description: 'Full system access and tenant management',
      is_system: true,
    },
    {
      code: RoleCode.ADMIN,
      name: 'Administrator',
      description: 'Operations management, assignments and reporting',
      is_system: true,
    },
    {
      code: RoleCode.USER,
      name: 'Sales Agent',
      description: 'Lead generation, calling, follow-ups and client management',
      is_system: true,
    },
  ];

  const savedRoles: Record<string, Role> = {};
  for (const r of rolesData) {
    let role = await roleRepo.findOne({ where: { code: r.code } });
    if (!role) {
      role = roleRepo.create(r);
      role = await roleRepo.save(role);
    }
    savedRoles[r.code] = role;
  }

  // 2. Seed Permissions
  console.log('  -> Seeding permissions...');
  const permissionsData = [
    // Dashboard
    { module: 'dashboard', action: 'view', code: 'dashboard.view', description: 'View executive dashboard' },
    // Lead Finder
    { module: 'lead_finder', action: 'view', code: 'lead_finder.view', description: 'View discovery searches' },
    { module: 'lead_finder', action: 'search', code: 'lead_finder.search', description: 'Execute discovery searches' },
    // Leads
    { module: 'leads', action: 'view', code: 'leads.view', description: 'View lead pipeline' },
    { module: 'leads', action: 'create', code: 'leads.create', description: 'Create new leads' },
    { module: 'leads', action: 'edit', code: 'leads.edit', description: 'Update lead status and details' },
    { module: 'leads', action: 'assign', code: 'leads.assign', description: 'Assign leads to agents' },
    { module: 'leads', action: 'export', code: 'leads.export', description: 'Export leads data' },
    // Follow-ups
    { module: 'followups', action: 'view', code: 'followups.view', description: 'View scheduled follow-ups' },
    { module: 'followups', action: 'create', code: 'followups.create', description: 'Schedule new follow-ups' },
    { module: 'followups', action: 'edit', code: 'followups.edit', description: 'Update follow-up status' },
    // Clients
    { module: 'clients', action: 'view', code: 'clients.view', description: 'View closed client accounts' },
    { module: 'clients', action: 'create', code: 'clients.create', description: 'Convert/create client accounts' },
    { module: 'clients', action: 'edit', code: 'clients.edit', description: 'Update client accounts' },
    // Reports
    { module: 'reports', action: 'view', code: 'reports.view', description: 'View CRM telemetry reports' },
    { module: 'reports', action: 'export', code: 'reports.export', description: 'Export analytics reports' },
    // Categories
    { module: 'categories', action: 'view', code: 'categories.view', description: 'View business categories' },
    { module: 'categories', action: 'create', code: 'categories.create', description: 'Create business categories' },
    { module: 'categories', action: 'edit', code: 'categories.edit', description: 'Edit business categories' },
    // Users
    { module: 'users', action: 'view', code: 'users.view', description: 'View system users' },
    { module: 'users', action: 'create', code: 'users.create', description: 'Create system users' },
    { module: 'users', action: 'edit', code: 'users.edit', description: 'Update system users' },
    // Settings
    { module: 'settings', action: 'view', code: 'settings.view', description: 'View system settings' },
    { module: 'settings', action: 'edit', code: 'settings.edit', description: 'Update system settings' },
  ];

  const savedPermissions: Permission[] = [];
  for (const p of permissionsData) {
    let perm = await permissionRepo.findOne({ where: { code: p.code } });
    if (!perm) {
      perm = permissionRepo.create(p);
      perm = await permissionRepo.save(perm);
    }
    savedPermissions.push(perm);
  }

  // 3. Seed Role Permissions
  console.log('  -> Mapping role permissions...');
  // SUPER_ADMIN: All permissions
  const superAdminRole = savedRoles[RoleCode.SUPER_ADMIN];
  for (const perm of savedPermissions) {
    const existing = await rolePermissionRepo.findOne({
      where: { role_id: superAdminRole.id, permission_id: perm.id },
    });
    if (!existing) {
      const rp = rolePermissionRepo.create({
        role_id: superAdminRole.id,
        permission_id: perm.id,
      });
      await rolePermissionRepo.save(rp);
    }
  }

  // ADMIN: All operational permissions
  const adminRole = savedRoles[RoleCode.ADMIN];
  for (const perm of savedPermissions) {
    const existing = await rolePermissionRepo.findOne({
      where: { role_id: adminRole.id, permission_id: perm.id },
    });
    if (!existing) {
      const rp = rolePermissionRepo.create({
        role_id: adminRole.id,
        permission_id: perm.id,
      });
      await rolePermissionRepo.save(rp);
    }
  }

  // USER: Operational view & execution permissions
  const userRole = savedRoles[RoleCode.USER];
  const userAllowedCodes = [
    'dashboard.view',
    'lead_finder.view',
    'lead_finder.search',
    'leads.view',
    'leads.create',
    'leads.edit',
    'followups.view',
    'followups.create',
    'followups.edit',
    'clients.view',
    'clients.create',
    'clients.edit',
    'reports.view',
    'categories.view',
  ];

  for (const perm of savedPermissions) {
    if (userAllowedCodes.includes(perm.code)) {
      const existing = await rolePermissionRepo.findOne({
        where: { role_id: userRole.id, permission_id: perm.id },
      });
      if (!existing) {
        const rp = rolePermissionRepo.create({
          role_id: userRole.id,
          permission_id: perm.id,
        });
        await rolePermissionRepo.save(rp);
      }
    }
  }

  // 4. Seed Business Categories (11 required categories)
  console.log('  -> Seeding business categories...');
  const categoriesData = [
    {
      name: 'Preschool',
      description: 'Preschools, nurseries, kindergartens, and day care centres',
      search_keywords: ['preschool', 'play school', 'nursery school', 'kindergarten', 'day care'],
    },
    {
      name: 'Dental Clinic',
      description: 'Dental care, orthodontics, oral healthcare centers',
      search_keywords: ['dental clinic', 'dentist', 'orthodontist', 'dental hospital', 'teeth clinic'],
    },
    {
      name: 'Tuition Centre',
      description: 'Coaching classes, learning academies, and study circles',
      search_keywords: ['tuition centre', 'coaching class', 'learning centre', 'study circle', 'tutorial'],
    },
    {
      name: 'Clinic',
      description: 'Polyclinics, health clinics, and doctor consultation chambers',
      search_keywords: ['polyclinic', 'medical clinic', 'general physician', 'health clinic', 'doctor clinic'],
    },
    {
      name: 'Restaurant',
      description: 'Dining restaurants, cafes, eateries, and food lounges',
      search_keywords: ['restaurant', 'cafe', 'fine dining', 'family restaurant', 'bistro'],
    },
    {
      name: 'Hotel',
      description: 'Hotels, guest houses, resorts, and boutique stays',
      search_keywords: ['hotel', 'resort', 'lodging', 'guest house', 'boutique hotel'],
    },
    {
      name: 'Gym',
      description: 'Fitness centers, health clubs, and workout studios',
      search_keywords: ['gym', 'fitness centre', 'crossfit', 'workout studio', 'health club'],
    },
    {
      name: 'Salon',
      description: 'Beauty salons, hair styling, spas, and wellness centers',
      search_keywords: ['salon', 'beauty parlour', 'hair spa', 'nail studio', 'unisex salon'],
    },
    {
      name: 'Real Estate',
      description: 'Real estate consultants, property brokers, and builders',
      search_keywords: ['real estate agency', 'property consultant', 'realtor', 'property dealer', 'real estate broker'],
    },
    {
      name: 'Automobile Workshop',
      description: 'Car service centers, garages, auto repair, and detailing',
      search_keywords: ['automobile workshop', 'car service centre', 'auto repair', 'garage', 'car care'],
    },
    {
      name: 'Interior Designer',
      description: 'Interior design studios, home decor, and architects',
      search_keywords: ['interior designer', 'interior decorator', 'home decor studio', 'architectural interior', 'modular kitchen'],
    },
  ];

  for (const cat of categoriesData) {
    let category = await categoryRepo.findOne({ where: { name: cat.name } });
    if (!category) {
      category = categoryRepo.create({
        name: cat.name,
        description: cat.description,
        search_keywords: cat.search_keywords,
        is_active: true,
      });
      await categoryRepo.save(category);
    }
  }

  // 5. Seed Initial Super Admin User
  console.log('  -> Seeding initial super admin...');
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@pinora.local').toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin@Pinora2026';

  let superAdminUser = await userRepo.findOne({ where: { email: adminEmail } });
  if (!superAdminUser) {
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(adminPassword, salt);

    superAdminUser = userRepo.create({
      email: adminEmail,
      password_hash,
      first_name: 'Pinora',
      last_name: 'Admin',
      is_active: true,
    });
    superAdminUser = await userRepo.save(superAdminUser);

    const userRole = userRoleRepo.create({
      user_id: superAdminUser.id,
      role_id: superAdminRole.id,
    });
    await userRoleRepo.save(userRole);
    console.log(`  ✓ Super Admin created: ${adminEmail}`);
  } else {
    console.log(`  ✓ Super Admin exists: ${adminEmail}`);
  }

  console.log('✅ Pinora seed completed successfully.');
  if (AppDataSource.isInitialized) {
    await AppDataSource.destroy();
  }
}

seed().catch((err) => {
  console.error('❌ Error during seed:', err);
  process.exit(1);
});
