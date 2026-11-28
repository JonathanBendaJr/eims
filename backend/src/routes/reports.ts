import { Router, Response } from 'express';
import { AuthRequest, authenticate, authorize } from '../middleware/auth';
import prisma from '../config/database';
import { asyncHandler, sendSuccess } from '../utils/asyncHandler';

const router = Router();
router.use(authenticate);

// Generic availability report for a date range
router.get('/availability', asyncHandler(async (req: AuthRequest, res: Response) => {
  const { from, to, resourceType } = req.query;
  const since = from ? new Date(from as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const until = to ? new Date(to as string) : new Date();

  const resourceWhere: any = { deletedAt: null };
  if (resourceType) resourceWhere.resourceType = resourceType;

  const resources = await prisma.resource.findMany({
    where: resourceWhere,
    select: {
      id: true, name: true, resourceType: true, criticality: true,
      responsibleName: true, responsibleEmail: true,
      uptimePercentage: true, totalDowntimeSeconds: true,
      lastSuccessAt: true, lastFailureAt: true,
      monitoringChecks: {
        where: { checkedAt: { gte: since, lte: until } },
        select: { status: true, responseTime: true },
      },
      incidents: {
        where: { detectedAt: { gte: since, lte: until } },
        select: { id: true, severity: true, totalDowntimeSeconds: true },
      },
    },
  });

  const report = resources.map((r) => {
    const total = r.monitoringChecks.length;
    const successful = r.monitoringChecks.filter((c) => c.status === 'SUCCESS').length;
    const availability = total > 0 ? ((successful / total) * 100).toFixed(2) : '100.00';
    const responseTimes = r.monitoringChecks.filter((c) => c.responseTime).map((c) => c.responseTime!);
    const avgResponse = responseTimes.length ? Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length) : 0;
    const totalDowntime = r.incidents.reduce((a, b) => a + (b.totalDowntimeSeconds || 0), 0);

    return {
      id: r.id,
      name: r.name,
      resourceType: r.resourceType,
      criticality: r.criticality,
      responsibleName: r.responsibleName,
      responsibleEmail: r.responsibleEmail,
      totalChecks: total,
      successfulChecks: successful,
      failedChecks: total - successful,
      availabilityPercentage: parseFloat(availability),
      avgResponseTimeMs: avgResponse,
      totalIncidents: r.incidents.length,
      totalDowntimeSeconds: totalDowntime,
      lastSuccessAt: r.lastSuccessAt,
      lastFailureAt: r.lastFailureAt,
    };
  });

  return sendSuccess(res, { report, period: { from: since, to: until } });
}));

// Incident report
router.get('/incidents', asyncHandler(async (req: AuthRequest, res: Response) => {
  const { from, to, status, severity } = req.query;
  const since = from ? new Date(from as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const until = to ? new Date(to as string) : new Date();

  const where: any = { detectedAt: { gte: since, lte: until } };
  if (status) where.status = status;
  if (severity) where.severity = severity;

  const incidents = await prisma.incident.findMany({
    where,
    include: { resource: { select: { name: true, resourceType: true } } },
    orderBy: { detectedAt: 'desc' },
  });

  return sendSuccess(res, { incidents, period: { from: since, to: until } });
}));

// Summary dashboard report
router.get('/summary', asyncHandler(async (_req: AuthRequest, res: Response) => {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [
    totalResources, totalIncidents, openIncidents,
    criticalIncidents, avgUptime,
  ] = await Promise.all([
    prisma.resource.count({ where: { deletedAt: null } }),
    prisma.incident.count({ where: { detectedAt: { gte: thirtyDaysAgo } } }),
    prisma.incident.count({ where: { status: { in: ['OPEN', 'ACKNOWLEDGED', 'INVESTIGATING'] } } }),
    prisma.incident.count({ where: { severity: 'CRITICAL', detectedAt: { gte: thirtyDaysAgo } } }),
    prisma.resource.aggregate({ _avg: { uptimePercentage: true }, where: { deletedAt: null, monitoringStatus: true } }),
  ]);

  return sendSuccess(res, {
    totalResources,
    totalIncidents30d: totalIncidents,
    openIncidents,
    criticalIncidents30d: criticalIncidents,
    avgUptimePercentage: avgUptime._avg.uptimePercentage?.toFixed(2) || '100.00',
  });
}));

export default router;
