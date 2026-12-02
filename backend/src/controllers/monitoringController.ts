import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import prisma from '../config/database';
import { asyncHandler, sendSuccess, sendError } from '../utils/asyncHandler';
import { triggerManualCheck, getEngineStatus } from '../services/monitoring/monitoringEngine';
import { checkDatabase } from '../services/monitoring/databaseMonitor';
import { checkHttpService } from '../services/monitoring/httpMonitor';
import { checkNetwork } from '../services/monitoring/networkMonitor';
import { decryptPassword, encryptPassword } from '../utils/encryption';
import { createAuditLog } from '../middleware/auditLog';

export const getEngineStatusController = asyncHandler(async (_req: AuthRequest, res: Response) => {
  const status = getEngineStatus();
  return sendSuccess(res, status);
});

export const triggerCheck = asyncHandler(async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;

  const resource = await prisma.resource.findUnique({ where: { id, deletedAt: null } });
  if (!resource) return sendError(res, 'Resource not found', 404);
  if (!resource.monitoringStatus) return sendError(res, 'Monitoring is disabled for this resource', 400);

  await createAuditLog(req, { action: 'MANUAL_CHECK', module: 'monitoring', resourceId: id, resourceName: resource.name });

  // Run async, don't wait
  triggerManualCheck(id).catch(() => {});

  return sendSuccess(res, null, 'Manual check triggered');
});

export const testDatabaseConnection = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { dbType, hostname, port, databaseName, username, password, connectionTimeout = 15, resourceId, oracleConnType } = req.body;

  if (resourceId && !password) {
    // Test using stored credentials
    const dbConfig = await prisma.databaseConfig.findUnique({ where: { resourceId } });
    if (!dbConfig) return sendError(res, 'Database configuration not found', 404);

    const decrypted = decryptPassword(dbConfig.passwordEncrypted, dbConfig.passwordIv, dbConfig.passwordTag);
    const result = await checkDatabase({
      dbType: dbConfig.dbType,
      hostname: dbConfig.hostname,
      port: dbConfig.port,
      databaseName: dbConfig.databaseName,
      username: dbConfig.username,
      password: decrypted,
      connectionTimeout: dbConfig.connectionTimeout,
    });

    return sendSuccess(res, result);
  }

  if (!hostname || !databaseName || !username || !password) {
    return sendError(res, 'hostname, databaseName, username, and password are required', 400);
  }

  const result = await checkDatabase({
    dbType: dbType || 'MSSQL',
    hostname,
    port: port || 1433,
    databaseName,
    username,
    password,
    connectionTimeout,
    oracleConnType,
  });

  return sendSuccess(res, result);
});

export const testServiceConnection = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { url, httpMethod, expectedStatusCode, requestTimeout = 15, verifySsl } = req.body;

  if (!url) return sendError(res, 'URL is required', 400);

  const result = await checkHttpService({ url, httpMethod, expectedStatusCode, requestTimeout, verifySsl });
  return sendSuccess(res, result);
});

export const testNetworkConnection = asyncHandler(async (req: AuthRequest, res: Response) => {
  const {
    hostname, protocol, port, connectionTimeout = 10,
    snmpVersion, snmpCommunity, snmpPort, snmpOids,
    sshPort, sshUsername, sshPassword, sshCommand,
    jumpHost, jumpPort, jumpUsername, jumpPassword,
  } = req.body;

  if (!hostname) return sendError(res, 'Hostname is required', 400);

  const result = await checkNetwork({
    hostname, protocol: protocol || 'PING', port, connectionTimeout,
    snmpVersion, snmpCommunity, snmpPort, snmpOids,
    sshPort, sshUsername, sshPassword, sshCommand,
    jumpHost, jumpPort, jumpUsername, jumpPassword,
  });
  return sendSuccess(res, result);
});

export const getLiveStatus = asyncHandler(async (_req: AuthRequest, res: Response) => {
  const resources = await prisma.resource.findMany({
    where: { deletedAt: null, monitoringStatus: true },
    select: {
      id: true,
      name: true,
      resourceType: true,
      currentStatus: true,
      lastCheckedAt: true,
      lastResponseTime: true,
      responsibleName: true,
      criticality: true,
      serviceConfig: { select: { url: true, serviceType: true } },
      databaseConfig: { select: { hostname: true, port: true, dbType: true } },
      networkConfig: { select: { hostname: true, ipAddress: true, deviceType: true } },
      incidents: {
        where: { status: { not: 'CLOSED' } },
        select: { id: true, status: true, severity: true, detectedAt: true },
        orderBy: { detectedAt: 'desc' },
        take: 1,
      },
    },
    orderBy: [{ currentStatus: 'asc' }, { name: 'asc' }],
  });

  return sendSuccess(res, resources);
});

export const getAnalytics = asyncHandler(async (req: AuthRequest, res: Response) => {
  const period = (req.query.period as string) || '7d';

  const since = new Date();
  if (period === '24h') since.setHours(since.getHours() - 24);
  else if (period === '7d') since.setDate(since.getDate() - 7);
  else if (period === '30d') since.setDate(since.getDate() - 30);
  else since.setDate(since.getDate() - 7);


  const [
    checksByStatus,
    checksByResourceType,
    avgResponseByType,
    topFailingResources,
    incidentsByDay,
  ] = await Promise.all([
    // Status distribution
    prisma.monitoringCheck.groupBy({
      by: ['status'],
      _count: { status: true },
      where: { checkedAt: { gte: since } },
    }),

    // Checks by resource type (join through resource)
    prisma.monitoringCheck.groupBy({
      by: ['resourceId'],
      _count: { resourceId: true },
      where: { checkedAt: { gte: since } },
    }),

    // Average response time (all resources)
    prisma.monitoringCheck.aggregate({
      _avg: { responseTime: true },
      _min: { responseTime: true },
      _max: { responseTime: true },
      where: { checkedAt: { gte: since }, status: 'SUCCESS', responseTime: { not: null } },
    }),

    // Top 10 most failing resources
    prisma.monitoringCheck.groupBy({
      by: ['resourceId'],
      _count: { resourceId: true },
      where: { checkedAt: { gte: since }, status: { not: 'SUCCESS' } },
      orderBy: { _count: { resourceId: 'desc' } },
      take: 10,
    }),

    // Incidents by day
    prisma.incident.findMany({
      where: { detectedAt: { gte: since } },
      select: { detectedAt: true, severity: true, status: true },
      orderBy: { detectedAt: 'asc' },
    }),
  ]);

  // Enrich top failing resources with names
  const topFailingWithNames = await Promise.all(
    topFailingResources.map(async (r) => {
      const resource = await prisma.resource.findUnique({
        where: { id: r.resourceId },
        select: { name: true, resourceType: true },
      });
      return { ...r, resource };
    })
  );

  return sendSuccess(res, {
    checksByStatus,
    avgResponseTime: avgResponseByType,
    topFailingResources: topFailingWithNames,
    incidentsByDay,
    period,
  });
});
