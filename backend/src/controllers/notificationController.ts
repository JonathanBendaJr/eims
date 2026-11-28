import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import prisma from '../config/database';
import { asyncHandler, sendSuccess, sendError, sendPaginated } from '../utils/asyncHandler';
import { testEmailConfig } from '../services/notification/emailService';
import { createAuditLog } from '../middleware/auditLog';
import { encryptPassword } from '../utils/encryption';

export const getEmailConfig = asyncHandler(async (_req: AuthRequest, res: Response) => {
  const config = await prisma.emailConfig.findFirst({ where: { isActive: true } });
  if (!config) return sendSuccess(res, null);

  const { smtpPassEncrypted, smtpPassIv, smtpPassTag, ...safeConfig } = config as any;
  return sendSuccess(res, { ...safeConfig, hasPassword: !!(smtpPassEncrypted) });
});

export const saveEmailConfig = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass, fromEmail, fromName, defaultCc, defaultBcc } = req.body;

  if (!smtpHost || !fromEmail) {
    return sendError(res, 'SMTP host and from email are required', 400);
  }

  const updateData: any = {
    smtpHost,
    smtpPort: smtpPort || 587,
    smtpSecure: smtpSecure || false,
    smtpUser: smtpUser || null,
    fromEmail,
    fromName: fromName || 'EIMS Monitoring',
    defaultCc: defaultCc ? JSON.stringify(defaultCc) : null,
    defaultBcc: defaultBcc ? JSON.stringify(defaultBcc) : null,
    isActive: true,
  };

  if (smtpPass) {
    const enc = encryptPassword(smtpPass);
    updateData.smtpPassEncrypted = enc.passwordEncrypted;
    updateData.smtpPassIv = enc.passwordIv;
    updateData.smtpPassTag = enc.passwordTag;
  }

  const existing = await prisma.emailConfig.findFirst({ where: { isActive: true } });
  let config;

  if (existing) {
    config = await prisma.emailConfig.update({ where: { id: existing.id }, data: updateData });
  } else {
    config = await prisma.emailConfig.create({ data: updateData });
  }

  await createAuditLog(req, { action: 'UPDATE_EMAIL_CONFIG', module: 'notifications' });

  const { smtpPassEncrypted, smtpPassIv, smtpPassTag, ...safeConfig } = config as any;
  return sendSuccess(res, safeConfig);
});

export const testEmail = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass, fromEmail, fromName, testEmail } = req.body;

  const result = await testEmailConfig({ smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass, fromEmail, fromName, testEmail });

  if (result.success) {
    await prisma.emailConfig.updateMany({ where: { isActive: true }, data: { testedAt: new Date() } });
  }

  return sendSuccess(res, result, result.message);
});

export const getNotificationLogs = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { page = 1, limit = 20, status, notifType } = req.query;
  const skip = (Number(page) - 1) * Number(limit);

  const where: any = {};
  if (status) where.status = status;
  if (notifType) where.notifType = notifType;

  const [logs, total] = await Promise.all([
    prisma.notificationLog.findMany({ where, skip, take: Number(limit), orderBy: { createdAt: 'desc' } }),
    prisma.notificationLog.count({ where }),
  ]);

  return sendPaginated(res, logs, total, Number(page), Number(limit));
});
