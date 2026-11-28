import { Router, Request, Response } from 'express';
import { getLiveStatus } from '../controllers/monitoringController';
import prisma from '../config/database';
import { asyncHandler, sendSuccess } from '../utils/asyncHandler';

// Public (unauthenticated) routes for the wall display.
// These are intentionally read-only and return only aggregate data with no PII.
const router = Router();

// Live resource status — same payload as /api/monitoring/live
router.get('/live', getLiveStatus);

// Active incidents — open/acknowledged/investigating only, limited fields
router.get('/incidents', asyncHandler(async (req: Request, res: Response) => {
  const limit = Math.min(Number(req.query.limit) || 20, 50);
  const incidents = await prisma.incident.findMany({
    where: {
      status: { in: ['OPEN', 'ACKNOWLEDGED', 'INVESTIGATING'] },
    },
    orderBy: [{ severity: 'asc' }, { detectedAt: 'desc' }],
    take: limit,
    select: {
      id: true,
      incidentNumber: true,
      title: true,
      severity: true,
      status: true,
      detectedAt: true,
      resource: { select: { id: true, name: true, resourceType: true } },
    },
  });
  sendSuccess(res, incidents);
}));

// 30-day summary — same aggregate numbers as /api/reports/summary
router.get('/summary', asyncHandler(async (_req: Request, res: Response) => {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [totalResources, uptime, incidents] = await Promise.all([
    prisma.resource.count({ where: { deletedAt: null } as any }),
    prisma.resource.aggregate({
      _avg: { uptimePercentage: true },
      where: { deletedAt: null, uptimePercentage: { not: null } } as any,
    }),
    prisma.incident.count({
      where: { detectedAt: { gte: since } },
    }),
  ]);

  sendSuccess(res, {
    totalResources,
    avgUptimePercentage: Math.round((uptime._avg?.uptimePercentage ?? 100) * 100) / 100,
    incidentCount30d: incidents,
  });
}));

// App branding — title and logo for the browser tab / sidebar
router.get('/branding', asyncHandler(async (_req: Request, res: Response) => {
  const rows = await prisma.systemSetting.findMany({
    where: { key: { in: ['app_title', 'app_logo'] } },
  });
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  sendSuccess(res, {
    appTitle: m.app_title || 'LRA-EIMS',
    logoUrl:  m.app_logo  || '',
  });
}));

export default router;
