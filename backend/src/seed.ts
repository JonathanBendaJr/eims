import bcrypt from 'bcryptjs';
import prisma from './config/database';
import { env } from './config/env';
import logger from './utils/logger';

const PERMISSIONS = [
  // Resources
  { module: 'resources', action: 'read' },
  { module: 'resources', action: 'create' },
  { module: 'resources', action: 'update' },
  { module: 'resources', action: 'delete' },
  // Users
  { module: 'users', action: 'read' },
  { module: 'users', action: 'create' },
  { module: 'users', action: 'update' },
  { module: 'users', action: 'delete' },
  // Monitoring
  { module: 'monitoring', action: 'read' },
  { module: 'monitoring', action: 'execute' },
  // Incidents
  { module: 'incidents', action: 'read' },
  { module: 'incidents', action: 'update' },
  // Notifications
  { module: 'notifications', action: 'read' },
  { module: 'notifications', action: 'update' },
  // Settings
  { module: 'settings', action: 'read' },
  { module: 'settings', action: 'update' },
  // Audit
  { module: 'audit', action: 'read' },
  // Reports
  { module: 'reports', action: 'read' },
  { module: 'reports', action: 'export' },
];

const ROLES = [
  {
    name: 'Super Administrator',
    description: 'Full system access',
    isSystem: true,
    permissions: PERMISSIONS.map((p) => `${p.module}:${p.action}`),
  },
  {
    name: 'System Administrator',
    description: 'User management and system configuration',
    isSystem: true,
    permissions: ['users:read', 'users:create', 'users:update', 'users:delete', 'settings:read', 'settings:update', 'audit:read', 'resources:read', 'monitoring:read', 'incidents:read', 'reports:read'],
  },
  {
    name: 'Monitoring Administrator',
    description: 'Resource registration and monitoring configuration',
    isSystem: true,
    permissions: ['resources:read', 'resources:create', 'resources:update', 'monitoring:read', 'monitoring:execute', 'incidents:read', 'incidents:update', 'notifications:read', 'reports:read'],
  },
  {
    name: 'Database Administrator',
    description: 'Database resources and assigned incidents',
    isSystem: true,
    permissions: ['resources:read', 'monitoring:read', 'monitoring:execute', 'incidents:read', 'incidents:update', 'reports:read'],
  },
  {
    name: 'Network Administrator',
    description: 'Network and server resources',
    isSystem: true,
    permissions: ['resources:read', 'monitoring:read', 'monitoring:execute', 'incidents:read', 'incidents:update', 'reports:read'],
  },
  {
    name: 'Application Administrator',
    description: 'Application and service resources',
    isSystem: true,
    permissions: ['resources:read', 'monitoring:read', 'incidents:read', 'incidents:update', 'reports:read'],
  },
  {
    name: 'Read-Only User',
    description: 'Dashboard, reports, and monitoring history view only',
    isSystem: true,
    permissions: ['resources:read', 'monitoring:read', 'incidents:read', 'reports:read', 'audit:read'],
  },
];

const DEFAULT_SETTINGS = [
  { key: 'orgName', value: 'Your Organization', type: 'string', category: 'general' },
  { key: 'appName', value: 'Enterprise Infrastructure Monitoring System', type: 'string', category: 'general' },
  { key: 'appShortName', value: 'EIMS', type: 'string', category: 'general' },
  { key: 'timezone', value: 'UTC', type: 'string', category: 'general' },
  { key: 'dateFormat', value: 'YYYY-MM-DD HH:mm:ss', type: 'string', category: 'general' },
  { key: 'defaultMonitoringInterval', value: '5', type: 'number', category: 'monitoring' },
  { key: 'defaultRetryAttempts', value: '3', type: 'number', category: 'monitoring' },
  { key: 'defaultRetryInterval', value: '30', type: 'number', category: 'monitoring' },
  { key: 'defaultConnectionTimeout', value: '30', type: 'number', category: 'monitoring' },
  { key: 'dataRetentionDays', value: '90', type: 'number', category: 'data' },
];

export async function runSeed() {
  logger.info('Running database seed...');

  // Create permissions
  for (const perm of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { module_action: perm },
      update: {},
      create: { module: perm.module, action: perm.action, description: `${perm.action} ${perm.module}` },
    });
  }
  logger.info(`Seeded ${PERMISSIONS.length} permissions`);

  // Create roles
  for (const roleData of ROLES) {
    const { permissions: permKeys, ...roleFields } = roleData;

    const role = await prisma.role.upsert({
      where: { name: roleFields.name },
      update: { description: roleFields.description },
      create: roleFields,
    });

    // Assign permissions to role
    for (const permKey of permKeys) {
      const [module, action] = permKey.split(':');
      const perm = await prisma.permission.findUnique({ where: { module_action: { module, action } } });
      if (perm) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: perm.id } },
          update: {},
          create: { roleId: role.id, permissionId: perm.id },
        });
      }
    }
  }
  logger.info(`Seeded ${ROLES.length} roles`);

  // Create default super admin
  const adminEmail = env.INITIAL_ADMIN_EMAIL;
  const existing = await prisma.user.findUnique({ where: { email: adminEmail } });

  if (!existing) {
    const passwordHash = await bcrypt.hash(env.INITIAL_ADMIN_PASSWORD, 12);
    const superAdminRole = await prisma.role.findUnique({ where: { name: 'Super Administrator' } });

    const admin = await prisma.user.create({
      data: {
        email: adminEmail,
        fullName: env.INITIAL_ADMIN_NAME,
        passwordHash,
        mustChangePass: false,
        userRoles: superAdminRole
          ? { create: [{ roleId: superAdminRole.id }] }
          : undefined,
      },
    });

    logger.info(`Created default admin: ${adminEmail}`);
  } else {
    logger.info(`Admin already exists: ${adminEmail}`);
  }

  // Create default system settings
  for (const setting of DEFAULT_SETTINGS) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: setting,
    });
  }
  logger.info(`Seeded ${DEFAULT_SETTINGS.length} system settings`);

  logger.info('Seed complete');
}

runSeed()
  .catch((e) => { console.error('Seed failed:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());
