import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth';
import prisma from '../config/database';
import logger from '../utils/logger';

export interface AuditContext {
  action: string;
  module: string;
  resourceId?: string;
  resourceName?: string;
  previousValue?: Record<string, any>;
  newValue?: Record<string, any>;
  metadata?: Record<string, any>;
}

// Strips secrets from objects before logging
function sanitize(obj: Record<string, any>): Record<string, any> {
  const REDACTED_KEYS = ['password', 'passwordHash', 'passwordEncrypted', 'smtpPass', 'authCredentials', 'token', 'secret'];
  const result: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (REDACTED_KEYS.some((r) => k.toLowerCase().includes(r.toLowerCase()))) {
      result[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      result[k] = sanitize(v);
    } else {
      result[k] = v;
    }
  }
  return result;
}

export async function createAuditLog(req: AuthRequest, ctx: AuditContext): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: req.user?.id,
        userEmail: req.user?.email,
        action: ctx.action,
        module: ctx.module,
        resourceId: ctx.resourceId,
        resourceName: ctx.resourceName,
        ipAddress: req.ip || req.socket?.remoteAddress,
        userAgent: req.headers['user-agent'],
        previousValue: ctx.previousValue ? JSON.stringify(sanitize(ctx.previousValue)) : null,
        newValue: ctx.newValue ? JSON.stringify(sanitize(ctx.newValue)) : null,
        metadata: ctx.metadata ? JSON.stringify(ctx.metadata) : null,
      },
    });
  } catch (err) {
    logger.error('Failed to create audit log', { error: err, ctx });
  }
}
