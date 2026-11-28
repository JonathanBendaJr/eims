import fs from 'fs';
import path from 'path';
import { Router, Response } from 'express';
import { AuthRequest, authenticate, authorize } from '../middleware/auth';
import prisma from '../config/database';
import { asyncHandler, sendSuccess, sendError } from '../utils/asyncHandler';
import { createAuditLog } from '../middleware/auditLog';
import { env } from '../config/env';
import { encryptPassword, decryptPassword } from '../utils/encryption';
import logger from '../utils/logger';

const router = Router();
router.use(authenticate);

// ============================================================
// GENERAL SETTINGS (key-value store)
// ============================================================

router.get('/', asyncHandler(async (_req: AuthRequest, res: Response) => {
  const settings = await prisma.systemSetting.findMany({ orderBy: [{ category: 'asc' }, { key: 'asc' }] });
  const grouped: Record<string, any> = {};
  for (const s of settings) {
    if (!grouped[s.category]) grouped[s.category] = {};
    let val: any = s.value;
    if (s.type === 'number') val = Number(s.value);
    else if (s.type === 'boolean') val = s.value === 'true';
    else if (s.type === 'json') { try { val = JSON.parse(s.value); } catch {} }
    grouped[s.category][s.key] = val;
  }
  return sendSuccess(res, grouped);
}));

router.put('/', authorize('settings:update'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const updates = req.body as Record<string, any>;
  for (const [key, value] of Object.entries(updates)) {
    await prisma.systemSetting.upsert({
      where: { key },
      update: { value: String(value), updatedBy: req.user!.id },
      create: { key, value: String(value), updatedBy: req.user!.id },
    });
  }
  await createAuditLog(req, { action: 'UPDATE_SETTINGS', module: 'settings', newValue: updates });
  return sendSuccess(res, null, 'Settings updated');
}));

// ============================================================
// BRANDING
// ============================================================

router.get('/branding', asyncHandler(async (_req: AuthRequest, res: Response) => {
  const rows = await prisma.systemSetting.findMany({
    where: { key: { in: ['app_title', 'app_logo'] } },
  });
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return sendSuccess(res, {
    appTitle: m.app_title || 'LRA-EIMS',
    logoUrl:  m.app_logo  || '',
  });
}));

router.put('/branding', authorize('settings:update'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const { appTitle, logoUrl } = req.body;

  if (appTitle !== undefined) {
    const title = String(appTitle).trim().slice(0, 100) || 'LRA-EIMS';
    await prisma.systemSetting.upsert({
      where: { key: 'app_title' },
      update: { value: title, updatedBy: req.user!.id },
      create: { key: 'app_title', value: title, type: 'string', category: 'branding', updatedBy: req.user!.id },
    });
  }

  if (logoUrl !== undefined) {
    if (logoUrl && !logoUrl.startsWith('data:image/')) {
      return sendError(res, 'Logo must be a valid image data URL', 400);
    }
    // Rough size guard: a base64 image > ~2 MB is impractical for a logo
    if (logoUrl && logoUrl.length > 2_800_000) {
      return sendError(res, 'Logo file is too large. Please use an image under 2 MB.', 400);
    }
    await prisma.systemSetting.upsert({
      where: { key: 'app_logo' },
      update: { value: logoUrl, updatedBy: req.user!.id },
      create: { key: 'app_logo', value: logoUrl, type: 'string', category: 'branding', updatedBy: req.user!.id },
    });
  }

  await createAuditLog(req, { action: 'UPDATE_BRANDING', module: 'settings', newValue: { appTitle } });
  return sendSuccess(res, null, 'Branding settings saved');
}));

// ============================================================
// MAINTENANCE WINDOWS
// ============================================================

router.get('/maintenance-windows', asyncHandler(async (_req: AuthRequest, res: Response) => {
  const windows = await prisma.maintenanceWindow.findMany({
    include: { resource: { select: { id: true, name: true } } },
    orderBy: { startTime: 'asc' },
  });
  return sendSuccess(res, windows);
}));

router.post('/maintenance-windows', authorize('settings:update'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const { resourceId, title, description, startTime, endTime } = req.body;
  const window = await prisma.maintenanceWindow.create({
    data: { resourceId: resourceId || null, title, description, startTime: new Date(startTime), endTime: new Date(endTime), createdBy: req.user!.id },
  });
  return sendSuccess(res, window, 'Maintenance window created', 201);
}));

router.delete('/maintenance-windows/:id', authorize('settings:update'), asyncHandler(async (req: AuthRequest, res: Response) => {
  await prisma.maintenanceWindow.update({ where: { id: req.params.id as string }, data: { isActive: false } });
  return sendSuccess(res, null, 'Maintenance window deactivated');
}));

// ============================================================
// DATABASE CONNECTION SETTINGS
// ============================================================

function updateEnvFile(updates: Record<string, string>) {
  const envPath = path.resolve(process.cwd(), '.env');
  try {
    let content = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf-8') : '';
    for (const [key, value] of Object.entries(updates)) {
      const needsQuotes = /[\s;]/.test(value);
      const formatted = needsQuotes ? `"${value}"` : value;
      const regex = new RegExp(`^(#\\s*)?${key}=.*$`, 'm');
      if (regex.test(content)) {
        content = content.replace(regex, `${key}=${formatted}`);
      } else {
        content += `\n${key}=${formatted}`;
      }
    }
    fs.writeFileSync(envPath, content, 'utf-8');
  } catch (err: any) {
    logger.warn('Could not update .env file', { error: err.message });
  }
}

router.get('/database-connection', asyncHandler(async (_req: AuthRequest, res: Response) => {
  const dbSettings = await prisma.systemSetting.findMany({
    where: { key: { in: ['db_host', 'db_port', 'db_name', 'db_user', 'db_encrypt', 'db_trust_cert'] } },
  });
  const m = Object.fromEntries(dbSettings.map((s) => [s.key, s.value]));

  return sendSuccess(res, {
    host: m.db_host || env.DB_HOST,
    port: parseInt(m.db_port || String(env.DB_PORT)),
    database: m.db_name || env.DB_NAME,
    username: m.db_user || env.DB_USER,
    encrypt: (m.db_encrypt ?? String(env.DB_ENCRYPT)) === 'true',
    trustServerCertificate: (m.db_trust_cert ?? String(env.DB_TRUST_SERVER_CERTIFICATE)) === 'true',
  });
}));

router.put('/database-connection', authorize('settings:update'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const { host, port, database, username, password, encrypt, trustServerCertificate } = req.body;

  if (!host || !database || !username) {
    return sendError(res, 'Host, database name, and username are required', 400);
  }

  const dbPort = port || 1433;
  const dbEncrypt = encrypt ?? false;
  const dbTrustCert = trustServerCertificate ?? true;

  const settingsToSave = [
    { key: 'db_host', value: String(host), type: 'string', category: 'database' },
    { key: 'db_port', value: String(dbPort), type: 'number', category: 'database' },
    { key: 'db_name', value: String(database), type: 'string', category: 'database' },
    { key: 'db_user', value: String(username), type: 'string', category: 'database' },
    { key: 'db_encrypt', value: String(dbEncrypt), type: 'boolean', category: 'database' },
    { key: 'db_trust_cert', value: String(dbTrustCert), type: 'boolean', category: 'database' },
  ];

  for (const s of settingsToSave) {
    await prisma.systemSetting.upsert({
      where: { key: s.key },
      update: { value: s.value, updatedBy: req.user!.id },
      create: { key: s.key, value: s.value, type: s.type, category: s.category, updatedBy: req.user!.id },
    });
  }

  if (password) {
    const connStr = `sqlserver://${host}:${dbPort};database=${database};user=${username};password=${password};encrypt=${dbEncrypt};trustServerCertificate=${dbTrustCert}`;
    updateEnvFile({
      DB_HOST: host,
      DB_PORT: String(dbPort),
      DB_NAME: database,
      DB_USER: username,
      DB_PASSWORD: password,
      DB_ENCRYPT: String(dbEncrypt),
      DB_TRUST_SERVER_CERTIFICATE: String(dbTrustCert),
      DATABASE_URL: connStr,
    });
  } else {
    updateEnvFile({
      DB_HOST: host,
      DB_PORT: String(dbPort),
      DB_NAME: database,
      DB_USER: username,
      DB_ENCRYPT: String(dbEncrypt),
      DB_TRUST_SERVER_CERTIFICATE: String(dbTrustCert),
    });
  }

  await createAuditLog(req, {
    action: 'UPDATE_DB_CONNECTION',
    module: 'settings',
    newValue: { host, port: dbPort, database, username, encrypt: dbEncrypt, trustServerCertificate: dbTrustCert },
  });

  return sendSuccess(res, { restartRequired: true }, 'Database connection settings saved. Restart the server for changes to take effect.');
}));

router.post('/database-connection/test', authorize('settings:update'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const { host, port, database, username, password } = req.body;

  if (!host || !database || !username || !password) {
    return sendError(res, 'Host, database, username, and password are required', 400);
  }

  const { checkDatabase } = await import('../services/monitoring/databaseMonitor');
  const result = await checkDatabase({
    dbType: 'MSSQL',
    hostname: host,
    port: port || 1433,
    databaseName: database,
    username,
    password,
    connectionTimeout: 15,
  });

  return sendSuccess(res, result);
}));

// ============================================================
// SMTP / EMAIL SETTINGS
// ============================================================

router.get('/smtp', asyncHandler(async (_req: AuthRequest, res: Response) => {
  const config = await prisma.emailConfig.findFirst({ where: { isActive: true } });
  if (!config) {
    return sendSuccess(res, {
      smtpHost: env.SMTP_HOST || '',
      smtpPort: env.SMTP_PORT || 587,
      smtpSecure: env.SMTP_SECURE || false,
      smtpUser: env.SMTP_USER || '',
      fromEmail: env.SMTP_FROM_EMAIL || '',
      fromName: env.SMTP_FROM_NAME || 'EIMS Monitoring',
      defaultCc: '',
      defaultBcc: '',
      hasPassword: !!env.SMTP_PASS,
      configured: false,
    });
  }

  const { smtpPassEncrypted, smtpPassIv, smtpPassTag, ...safeConfig } = config;
  return sendSuccess(res, { ...safeConfig, hasPassword: !!smtpPassEncrypted, configured: true });
}));

router.put('/smtp', authorize('settings:update'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const { smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass, fromEmail, fromName, defaultCc, defaultBcc } = req.body;

  if (!smtpHost || !fromEmail) {
    return sendError(res, 'SMTP host and from email are required', 400);
  }

  const existing = await prisma.emailConfig.findFirst({ where: { isActive: true } });

  const data: any = {
    smtpHost,
    smtpPort: smtpPort || 587,
    smtpSecure: smtpSecure || false,
    smtpUser: smtpUser || null,
    fromEmail,
    fromName: fromName || 'EIMS Monitoring',
    defaultCc: defaultCc || null,
    defaultBcc: defaultBcc || null,
    isActive: true,
  };

  if (smtpPass) {
    const enc = encryptPassword(smtpPass);
    data.smtpPassEncrypted = enc.passwordEncrypted;
    data.smtpPassIv = enc.passwordIv;
    data.smtpPassTag = enc.passwordTag;
  } else if (existing && existing.smtpPassEncrypted) {
    data.smtpPassEncrypted = existing.smtpPassEncrypted;
    data.smtpPassIv = existing.smtpPassIv;
    data.smtpPassTag = existing.smtpPassTag;
  }

  if (existing) {
    await prisma.emailConfig.update({ where: { id: existing.id }, data });
  } else {
    await prisma.emailConfig.create({ data });
  }

  await createAuditLog(req, {
    action: 'UPDATE_SMTP_SETTINGS',
    module: 'settings',
    newValue: { smtpHost, smtpPort, smtpSecure, fromEmail, fromName },
  });

  return sendSuccess(res, null, 'SMTP settings saved');
}));

router.post('/smtp/test', authorize('settings:update'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const { smtpHost, smtpPort, smtpSecure, smtpUser, fromEmail, fromName, testRecipient } = req.body;
  let { smtpPass } = req.body;

  if (!smtpHost || !fromEmail || !testRecipient) {
    return sendError(res, 'SMTP host, from email, and recipient email are required', 400);
  }

  // If no password was sent in the form (cleared after save), use the stored encrypted password
  if (!smtpPass && smtpUser) {
    const saved = await prisma.emailConfig.findFirst({ where: { isActive: true } });
    if (saved?.smtpPassEncrypted && saved.smtpPassIv && saved.smtpPassTag) {
      try {
        smtpPass = decryptPassword(saved.smtpPassEncrypted, saved.smtpPassIv, saved.smtpPassTag);
      } catch {}
    }
  }

  const port = smtpPort || 587;
  const secure = smtpSecure || false;

  const nodemailer = await import('nodemailer');
  const createTransport = (nodemailer as any).default?.createTransport ?? (nodemailer as any).createTransport;

  const transport = createTransport({
    host: smtpHost,
    port,
    secure,
    // Port 587 uses STARTTLS; port 465 uses implicit TLS (secure: true)
    ...(port === 587 || port === 25 ? { requireTLS: port === 587 } : {}),
    ...(smtpUser && smtpPass ? { auth: { user: smtpUser, pass: smtpPass } } : {}),
    connectionTimeout: 15000,
    greetingTimeout: 10000,
    tls: { rejectUnauthorized: false },
  });

  try {
    await transport.verify();
    await transport.sendMail({
      from: `"${fromName || 'EIMS Monitoring'}" <${fromEmail}>`,
      to: testRecipient,
      subject: 'EIMS — SMTP Configuration Test',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:480px;padding:24px;border:1px solid #e2e8f0;border-radius:8px;">
          <h2 style="color:#1e40af;margin:0 0 12px">EIMS Monitoring</h2>
          <p style="color:#334155;">This is a test email confirming your SMTP configuration is working correctly.</p>
          <p style="color:#64748b;font-size:13px;">Sent from: ${fromEmail}</p>
        </div>`,
    });
    return sendSuccess(res, { success: true }, 'Test email sent successfully');
  } catch (err: any) {
    return sendSuccess(res, { success: false, error: err.message });
  }
}));

export default router;
