import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import prisma from '../config/database';
import { asyncHandler, sendSuccess, sendPaginated } from '../utils/asyncHandler';

export const getAuditLogs = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { page = 1, limit = 20, module, action, userId, search, from, to } = req.query;
  const skip = (Number(page) - 1) * Number(limit);

  const where: any = {};
  if (module) where.module = { contains: module as string };
  if (action) where.action = { contains: action as string };
  if (userId) where.userId = userId;
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(from as string);
    if (to) where.createdAt.lte = new Date(to as string);
  }
  if (search) {
    where.OR = [
      { action: { contains: search as string } },
      { module: { contains: search as string } },
      { userEmail: { contains: search as string } },
      { resourceName: { contains: search as string } },
    ];
  }

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      skip,
      take: Number(limit),
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
      },
    }),
    prisma.auditLog.count({ where }),
  ]);

  return sendPaginated(res, logs, total, Number(page), Number(limit));
});

export const getAuditStats = asyncHandler(async (_req: AuthRequest, res: Response) => {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [byModule, byAction, recentCount] = await Promise.all([
    prisma.auditLog.groupBy({ by: ['module'], _count: { module: true }, where: { createdAt: { gte: sevenDaysAgo } } }),
    prisma.auditLog.groupBy({ by: ['action'], _count: { action: true }, orderBy: { _count: { action: 'desc' } }, take: 10 }),
    prisma.auditLog.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
  ]);

  return sendSuccess(res, { byModule, byAction, recentCount });
});
