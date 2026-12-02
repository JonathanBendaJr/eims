import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import prisma from '../config/database';
import { asyncHandler, sendSuccess, sendError, sendPaginated } from '../utils/asyncHandler';
import { createAuditLog } from '../middleware/auditLog';
import { encryptPassword, decryptPassword } from '../utils/encryption';
import { env } from '../config/env';

// ============ HELPERS ============

async function canManageResource(req: AuthRequest, resource: any): Promise<boolean> {
  const user = req.user!;
  // Admins and super-admins can manage anything
  const roleLower = (user.roles || []).map((r: string) => r.toLowerCase());
  const isAdmin = roleLower.some((r: string) =>
    r.includes('admin') || r.includes('super') || r === 'administrator'
  );
  if (isAdmin) return true;

  // If the resource has no team, only admins can manage it
  if (!resource.teamId) return false;

  // Check if user is a LEAD in the resource's team
  const membership = await prisma.teamMember.findUnique({
    where: { teamId_userId: { teamId: resource.teamId, userId: user.id } },
  });
  return membership?.role === 'LEAD';
}

function sanitizeDbConfig(dbConfig: any) {
  if (!dbConfig) return dbConfig;
  const { passwordEncrypted, passwordIv, passwordTag, ...rest } = dbConfig;
  return rest;
}

function buildResourceWhere(query: any) {
  const where: any = { deletedAt: null };
  if (query.search) {
    where.OR = [
      { name: { contains: query.search } },
      { description: { contains: query.search } },
      { responsibleName: { contains: query.search } },
    ];
  }
  if (query.resourceType) where.resourceType = query.resourceType;
  if (query.currentStatus) where.currentStatus = query.currentStatus;
  if (query.criticality) where.criticality = query.criticality;
  if (query.monitoringStatus !== undefined) where.monitoringStatus = query.monitoringStatus === 'true';
  return where;
}

// ============ RESOURCE CRUD ============

export const getResources = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { page = 1, limit = 20, ...filters } = req.query;
  const skip = (Number(page) - 1) * Number(limit);
  const where = buildResourceWhere(filters);

  const [resources, total] = await Promise.all([
    prisma.resource.findMany({
      where,
      skip,
      take: Number(limit),
      orderBy: { name: 'asc' },
      include: {
        monitoringConfig: true,
        serviceConfig: { select: { url: true, serviceType: true, httpMethod: true, expectedStatusCode: true } },
        databaseConfig: { select: { dbType: true, hostname: true, port: true, databaseName: true, username: true } },
        networkConfig: true,
        incidents: { where: { status: { not: 'CLOSED' } }, select: { id: true, status: true, severity: true } },
      },
    }),
    prisma.resource.count({ where }),
  ]);

  return sendPaginated(res, resources, total, Number(page), Number(limit));
});

export const getResourceById = asyncHandler(async (req: AuthRequest, res: Response) => {
  const resource = await prisma.resource.findUnique({
    where: { id: req.params.id as string, deletedAt: null },
    include: {
      monitoringConfig: true,
      serviceConfig: true,
      databaseConfig: { select: { id: true, resourceId: true, dbType: true, hostname: true, port: true, databaseName: true, username: true, connectionTimeout: true, extraOptions: true, createdAt: true, updatedAt: true } },
      networkConfig: true,
      incidents: { orderBy: { detectedAt: 'desc' }, take: 10 },
      monitoringChecks: { orderBy: { checkedAt: 'desc' }, take: 50 },
    },
  });

  if (!resource) return sendError(res, 'Resource not found', 404);
  return sendSuccess(res, resource);
});

export const createWebService = asyncHandler(async (req: AuthRequest, res: Response) => {
  const {
    name, description, category, responsibleName, responsibleEmail, additionalRecipients,
    criticality, monitoringStatus, teamId, url, serviceType, httpMethod, expectedStatusCode, requestTimeout,
    customHeaders, authType, authCredentials, expectedResponseText, checkSsl, verifySsl, requestBody, followRedirects,
    interval, retryAttempts, retryInterval, connectionTimeout, monitoringStartTime, monitoringEndTime,
    monitorWeekends, monitorBusinessHours, escalationEmail, escalationAfterMinutes,
  } = req.body;

  if (!name || !url || !responsibleEmail) {
    return sendError(res, 'Name, URL, and responsible email are required', 400);
  }

  const resource = await prisma.resource.create({
    data: {
      name,
      resourceType: 'WEB_SERVICE',
      description,
      category,
      responsibleName,
      responsibleEmail,
      additionalRecipients: additionalRecipients ? JSON.stringify(additionalRecipients) : null,
      escalationEmail: escalationEmail || null,
      escalationAfterMinutes: escalationAfterMinutes ? parseInt(escalationAfterMinutes) : null,
      criticality: criticality || 'MEDIUM',
      monitoringStatus: monitoringStatus !== false,
      createdBy: req.user!.id,
      teamId: teamId || null,
      serviceConfig: {
        create: {
          url,
          serviceType: serviceType || 'WEB_SERVICE',
          httpMethod: httpMethod || 'GET',
          expectedStatusCode: expectedStatusCode || 200,
          requestTimeout: requestTimeout || env.MONITORING_DEFAULT_TIMEOUT,
          customHeaders: customHeaders ? JSON.stringify(customHeaders) : null,
          authType,
          authCredentials: authCredentials ? JSON.stringify(authCredentials) : null,
          expectedResponseText,
          checkSsl: checkSsl !== false,
          verifySsl: verifySsl !== false,
          requestBody,
          followRedirects: followRedirects !== false,
        },
      },
      monitoringConfig: {
        create: {
          interval: interval || env.MONITORING_DEFAULT_INTERVAL,
          retryAttempts: retryAttempts || env.MONITORING_DEFAULT_RETRIES,
          retryInterval: retryInterval || env.MONITORING_DEFAULT_RETRY_INTERVAL,
          connectionTimeout: connectionTimeout || env.MONITORING_DEFAULT_TIMEOUT,
          monitoringStartTime,
          monitoringEndTime,
          monitorWeekends: monitorWeekends !== false,
          monitorBusinessHours: monitorBusinessHours === true,
        },
      },
    },
    include: { serviceConfig: true, monitoringConfig: true },
  });

  await createAuditLog(req, { action: 'CREATE_RESOURCE', module: 'resources', resourceId: resource.id, resourceName: name });
  return sendSuccess(res, resource, 'Web service resource created', 201);
});

export const createDatabaseResource = asyncHandler(async (req: AuthRequest, res: Response) => {
  const {
    name, description, responsibleName, responsibleEmail, additionalRecipients, criticality, monitoringStatus, teamId,
    dbType, hostname, port, databaseName, username, password, connectionTimeout,
    interval, retryAttempts, retryInterval, extraOptions,
    monitoringStartTime, monitoringEndTime, monitorWeekends, monitorBusinessHours,
    escalationEmail, escalationAfterMinutes,
  } = req.body;

  if (!name || !hostname || !databaseName || !username || !password || !responsibleEmail) {
    return sendError(res, 'Name, hostname, database, username, password, and responsible email are required', 400);
  }

  const { passwordEncrypted, passwordIv, passwordTag } = encryptPassword(password);

  const resource = await prisma.resource.create({
    data: {
      name,
      resourceType: 'DATABASE',
      description,
      responsibleName,
      responsibleEmail,
      additionalRecipients: additionalRecipients ? JSON.stringify(additionalRecipients) : null,
      escalationEmail: escalationEmail || null,
      escalationAfterMinutes: escalationAfterMinutes ? parseInt(escalationAfterMinutes) : null,
      criticality: criticality || 'HIGH',
      monitoringStatus: monitoringStatus !== false,
      createdBy: req.user!.id,
      teamId: teamId || null,
      databaseConfig: {
        create: {
          dbType: dbType || 'MSSQL',
          hostname,
          port: port || 1433,
          databaseName,
          username,
          passwordEncrypted,
          passwordIv,
          passwordTag,
          connectionTimeout: connectionTimeout || 30,
          extraOptions: extraOptions ? JSON.stringify(extraOptions) : null,
        },
      },
      monitoringConfig: {
        create: {
          interval: interval || env.MONITORING_DEFAULT_INTERVAL,
          retryAttempts: retryAttempts || env.MONITORING_DEFAULT_RETRIES,
          retryInterval: retryInterval || env.MONITORING_DEFAULT_RETRY_INTERVAL,
          connectionTimeout: connectionTimeout || 30,
          monitoringStartTime,
          monitoringEndTime,
          monitorWeekends: monitorWeekends !== false,
          monitorBusinessHours: monitorBusinessHours === true,
        },
      },
    },
    include: {
      databaseConfig: { select: { id: true, dbType: true, hostname: true, port: true, databaseName: true, username: true, connectionTimeout: true } },
      monitoringConfig: true,
    },
  });

  await createAuditLog(req, { action: 'CREATE_RESOURCE', module: 'resources', resourceId: resource.id, resourceName: name });
  return sendSuccess(res, resource, 'Database resource created', 201);
});

export const createNetworkResource = asyncHandler(async (req: AuthRequest, res: Response) => {
  const {
    name, description, category, responsibleName, responsibleEmail, additionalRecipients, criticality, monitoringStatus, teamId,
    hostname, ipAddress, protocol, port, ports, deviceType,
    snmpVersion, snmpCommunity, snmpPort, snmpOids,
    sshPort, sshUsername, sshPassword, sshCommand, sshOs,
    jumpHost, jumpPort, jumpUsername, jumpPassword, jumpOs,
    cpuAlertThreshold, memoryAlertThreshold, storageAlertThreshold,
    interval, retryAttempts, retryInterval, connectionTimeout,
    monitoringStartTime, monitoringEndTime, monitorWeekends, monitorBusinessHours,
    escalationEmail, escalationAfterMinutes,
  } = req.body;

  if (!name || !hostname || !responsibleEmail) {
    return sendError(res, 'Name, hostname/IP, and responsible email are required', 400);
  }

  const sshEncrypted = sshPassword ? (() => {
    const enc = encryptPassword(sshPassword);
    return { sshPasswordEncrypted: enc.passwordEncrypted, sshPasswordIv: enc.passwordIv, sshPasswordTag: enc.passwordTag };
  })() : {};

  const jumpEncrypted = jumpPassword ? (() => {
    const enc = encryptPassword(jumpPassword);
    return { jumpPasswordEncrypted: enc.passwordEncrypted, jumpPasswordIv: enc.passwordIv, jumpPasswordTag: enc.passwordTag };
  })() : {};

  const resource = await prisma.resource.create({
    data: {
      name,
      resourceType: 'NETWORK_DEVICE',
      description,
      category,
      responsibleName,
      responsibleEmail,
      additionalRecipients: additionalRecipients ? JSON.stringify(additionalRecipients) : null,
      escalationEmail: escalationEmail || null,
      escalationAfterMinutes: escalationAfterMinutes ? parseInt(escalationAfterMinutes) : null,
      criticality: criticality || 'MEDIUM',
      monitoringStatus: monitoringStatus !== false,
      createdBy: req.user!.id,
      teamId: teamId || null,
      networkConfig: {
        create: {
          deviceType: deviceType || 'GENERIC',
          hostname,
          ipAddress,
          protocol: protocol || 'PING',
          port,
          ports: ports ? JSON.stringify(ports) : null,
          snmpVersion: snmpVersion || null,
          snmpCommunity: snmpCommunity || null,
          snmpPort: snmpPort || null,
          snmpOids: snmpOids ? JSON.stringify(snmpOids) : null,
          sshPort: sshPort || null,
          sshUsername: sshUsername || null,
          sshCommand: sshCommand || null,
          sshOs: sshOs || null,
          jumpHost: jumpHost || null,
          jumpPort: jumpPort || null,
          jumpUsername: jumpUsername || null,
          jumpOs: jumpOs || null,
          cpuAlertThreshold: cpuAlertThreshold ? parseInt(cpuAlertThreshold) : null,
          memoryAlertThreshold: memoryAlertThreshold ? parseInt(memoryAlertThreshold) : null,
          storageAlertThreshold: storageAlertThreshold ? parseInt(storageAlertThreshold) : null,
          ...sshEncrypted,
          ...jumpEncrypted,
        },
      },
      monitoringConfig: {
        create: {
          interval: interval || env.MONITORING_DEFAULT_INTERVAL,
          retryAttempts: retryAttempts || env.MONITORING_DEFAULT_RETRIES,
          retryInterval: retryInterval || env.MONITORING_DEFAULT_RETRY_INTERVAL,
          connectionTimeout: connectionTimeout || env.MONITORING_DEFAULT_TIMEOUT,
          monitoringStartTime,
          monitoringEndTime,
          monitorWeekends: monitorWeekends !== false,
          monitorBusinessHours: monitorBusinessHours === true,
        },
      },
    },
    include: { networkConfig: true, monitoringConfig: true },
  });

  await createAuditLog(req, { action: 'CREATE_RESOURCE', module: 'resources', resourceId: resource.id, resourceName: name });
  return sendSuccess(res, resource, 'Network resource created', 201);
});

export const updateResource = asyncHandler(async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const existing = await prisma.resource.findUnique({
    where: { id, deletedAt: null },
    include: { serviceConfig: true, databaseConfig: true, networkConfig: true, monitoringConfig: true },
  });

  if (!existing) return sendError(res, 'Resource not found', 404);

  if (!(await canManageResource(req, existing))) {
    return sendError(res, 'You do not have permission to update this resource', 403);
  }

  const {
    name, description, category, responsibleName, responsibleEmail, additionalRecipients,
    escalationEmail, escalationAfterMinutes,
    criticality, monitoringStatus,
    // Service fields
    url, serviceType, httpMethod, expectedStatusCode, requestTimeout, customHeaders, authType, authCredentials,
    expectedResponseText, checkSsl, verifySsl, requestBody, followRedirects,
    // DB fields
    hostname, port, databaseName, username, password, connectionTimeout, dbType, extraOptions,
    // Network fields
    ipAddress, protocol, ports, deviceType,
    snmpVersion, snmpCommunity, snmpPort, snmpOids,
    sshPort, sshUsername, sshPassword, sshCommand, sshOs,
    jumpHost, jumpPort, jumpUsername, jumpPassword, jumpOs,
    cpuAlertThreshold, memoryAlertThreshold, storageAlertThreshold,
    // Monitoring config
    interval, retryAttempts, retryInterval, monitoringStartTime, monitoringEndTime, monitorWeekends, monitorBusinessHours,
  } = req.body;

  const resourceUpdate: any = {};
  if (name !== undefined) resourceUpdate.name = name;
  if (description !== undefined) resourceUpdate.description = description;
  if (category !== undefined) resourceUpdate.category = category;
  if (responsibleName !== undefined) resourceUpdate.responsibleName = responsibleName;
  if (responsibleEmail !== undefined) resourceUpdate.responsibleEmail = responsibleEmail;
  if (additionalRecipients !== undefined) resourceUpdate.additionalRecipients = JSON.stringify(additionalRecipients);
  if (escalationEmail !== undefined) resourceUpdate.escalationEmail = escalationEmail || null;
  if (escalationAfterMinutes !== undefined) resourceUpdate.escalationAfterMinutes = escalationAfterMinutes ? parseInt(escalationAfterMinutes) : null;
  if (criticality !== undefined) resourceUpdate.criticality = criticality;
  if (monitoringStatus !== undefined) resourceUpdate.monitoringStatus = monitoringStatus;

  await prisma.resource.update({ where: { id }, data: resourceUpdate });

  if (existing.serviceConfig && url !== undefined) {
    await prisma.serviceConfig.update({
      where: { resourceId: id },
      data: {
        url: url || existing.serviceConfig.url,
        serviceType: serviceType !== undefined ? serviceType : existing.serviceConfig.serviceType,
        httpMethod: httpMethod || existing.serviceConfig.httpMethod,
        expectedStatusCode: expectedStatusCode ?? existing.serviceConfig.expectedStatusCode,
        requestTimeout: requestTimeout ?? existing.serviceConfig.requestTimeout,
        customHeaders: customHeaders !== undefined ? JSON.stringify(customHeaders) : existing.serviceConfig.customHeaders,
        authType: authType !== undefined ? authType : existing.serviceConfig.authType,
        authCredentials: authCredentials !== undefined ? JSON.stringify(authCredentials) : existing.serviceConfig.authCredentials,
        expectedResponseText: expectedResponseText !== undefined ? expectedResponseText : existing.serviceConfig.expectedResponseText,
        checkSsl: checkSsl !== undefined ? checkSsl : existing.serviceConfig.checkSsl,
        verifySsl: verifySsl !== undefined ? verifySsl : existing.serviceConfig.verifySsl,
        requestBody: requestBody !== undefined ? requestBody : existing.serviceConfig.requestBody,
        followRedirects: followRedirects !== undefined ? followRedirects : existing.serviceConfig.followRedirects,
      },
    });
  }

  if (existing.databaseConfig) {
    const dbUpdate: any = {};
    if (hostname) dbUpdate.hostname = hostname;
    if (port) dbUpdate.port = port;
    if (databaseName) dbUpdate.databaseName = databaseName;
    if (username) dbUpdate.username = username;
    if (dbType) dbUpdate.dbType = dbType;
    if (connectionTimeout) dbUpdate.connectionTimeout = connectionTimeout;
    if (extraOptions !== undefined) dbUpdate.extraOptions = JSON.stringify(extraOptions);
    if (password) {
      const enc = encryptPassword(password);
      dbUpdate.passwordEncrypted = enc.passwordEncrypted;
      dbUpdate.passwordIv = enc.passwordIv;
      dbUpdate.passwordTag = enc.passwordTag;
    }
    if (Object.keys(dbUpdate).length) {
      await prisma.databaseConfig.update({ where: { resourceId: id }, data: dbUpdate });
    }
  }

  if (existing.networkConfig) {
    const netUpdate: any = {};
    if (hostname) netUpdate.hostname = hostname;
    if (ipAddress !== undefined) netUpdate.ipAddress = ipAddress;
    if (protocol) netUpdate.protocol = protocol;
    if (port !== undefined) netUpdate.port = port;
    if (ports !== undefined) netUpdate.ports = JSON.stringify(ports);
    if (deviceType) netUpdate.deviceType = deviceType;
    if (snmpVersion !== undefined) netUpdate.snmpVersion = snmpVersion;
    if (snmpCommunity !== undefined) netUpdate.snmpCommunity = snmpCommunity;
    if (snmpPort !== undefined) netUpdate.snmpPort = snmpPort;
    if (snmpOids !== undefined) netUpdate.snmpOids = snmpOids ? JSON.stringify(snmpOids) : null;
    if (sshPort !== undefined) netUpdate.sshPort = sshPort;
    if (sshUsername !== undefined) netUpdate.sshUsername = sshUsername;
    if (sshCommand !== undefined) netUpdate.sshCommand = sshCommand;
    if (sshOs !== undefined) netUpdate.sshOs = sshOs || null;
    if (sshPassword) {
      const enc = encryptPassword(sshPassword);
      netUpdate.sshPasswordEncrypted = enc.passwordEncrypted;
      netUpdate.sshPasswordIv = enc.passwordIv;
      netUpdate.sshPasswordTag = enc.passwordTag;
    }
    if (jumpHost !== undefined) netUpdate.jumpHost = jumpHost || null;
    if (jumpPort !== undefined) netUpdate.jumpPort = jumpPort || null;
    if (jumpUsername !== undefined) netUpdate.jumpUsername = jumpUsername || null;
    if (jumpOs !== undefined) netUpdate.jumpOs = jumpOs || null;
    if (jumpPassword) {
      const enc = encryptPassword(jumpPassword);
      netUpdate.jumpPasswordEncrypted = enc.passwordEncrypted;
      netUpdate.jumpPasswordIv = enc.passwordIv;
      netUpdate.jumpPasswordTag = enc.passwordTag;
    }
    if (cpuAlertThreshold !== undefined) netUpdate.cpuAlertThreshold = cpuAlertThreshold ? parseInt(cpuAlertThreshold) : null;
    if (memoryAlertThreshold !== undefined) netUpdate.memoryAlertThreshold = memoryAlertThreshold ? parseInt(memoryAlertThreshold) : null;
    if (storageAlertThreshold !== undefined) netUpdate.storageAlertThreshold = storageAlertThreshold ? parseInt(storageAlertThreshold) : null;
    if (Object.keys(netUpdate).length) {
      await prisma.networkConfig.update({ where: { resourceId: id }, data: netUpdate });
    }
  }

  if (existing.monitoringConfig) {
    const monUpdate: any = {};
    if (interval !== undefined) monUpdate.interval = interval;
    if (retryAttempts !== undefined) monUpdate.retryAttempts = retryAttempts;
    if (retryInterval !== undefined) monUpdate.retryInterval = retryInterval;
    if (connectionTimeout !== undefined) monUpdate.connectionTimeout = connectionTimeout;
    if (monitoringStartTime !== undefined) monUpdate.monitoringStartTime = monitoringStartTime;
    if (monitoringEndTime !== undefined) monUpdate.monitoringEndTime = monitoringEndTime;
    if (monitorWeekends !== undefined) monUpdate.monitorWeekends = monitorWeekends;
    if (monitorBusinessHours !== undefined) monUpdate.monitorBusinessHours = monitorBusinessHours;
    if (Object.keys(monUpdate).length) {
      await prisma.monitoringConfig.update({ where: { resourceId: id }, data: monUpdate });
    }
  }

  const updated = await prisma.resource.findUnique({
    where: { id },
    include: { monitoringConfig: true, serviceConfig: true, networkConfig: true, databaseConfig: { select: { id: true, dbType: true, hostname: true, port: true, databaseName: true, username: true } } },
  });

  await createAuditLog(req, {
    action: 'UPDATE_RESOURCE',
    module: 'resources',
    resourceId: id,
    resourceName: existing.name,
    previousValue: { name: existing.name, monitoringStatus: existing.monitoringStatus, criticality: existing.criticality },
    newValue: { name: updated?.name, monitoringStatus: updated?.monitoringStatus, criticality: updated?.criticality },
  });

  return sendSuccess(res, updated);
});

export const deleteResource = asyncHandler(async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const resource = await prisma.resource.findUnique({ where: { id, deletedAt: null } });
  if (!resource) return sendError(res, 'Resource not found', 404);

  if (!(await canManageResource(req, resource))) {
    return sendError(res, 'You do not have permission to delete this resource', 403);
  }

  await prisma.resource.update({ where: { id }, data: { deletedAt: new Date(), monitoringStatus: false } });

  await createAuditLog(req, { action: 'DELETE_RESOURCE', module: 'resources', resourceId: id, resourceName: resource.name });
  return sendSuccess(res, null, 'Resource deleted');
});

export const getMonitoringHistory = asyncHandler(async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const { page = 1, limit = 50, period = '24h' } = req.query;
  const skip = (Number(page) - 1) * Number(limit);

  const since = new Date();
  if (period === '24h') since.setHours(since.getHours() - 24);
  else if (period === '7d') since.setDate(since.getDate() - 7);
  else if (period === '30d') since.setDate(since.getDate() - 30);
  else if (period === '90d') since.setDate(since.getDate() - 90);

  const [checks, total] = await Promise.all([
    prisma.monitoringCheck.findMany({
      where: { resourceId: id, checkedAt: { gte: since } },
      skip,
      take: Number(limit),
      orderBy: { checkedAt: 'desc' },
    }),
    prisma.monitoringCheck.count({ where: { resourceId: id, checkedAt: { gte: since } } }),
  ]);

  return sendPaginated(res, checks, total, Number(page), Number(limit));
});

export const getDashboardStats = asyncHandler(async (_req: AuthRequest, res: Response) => {
  const [
    total,
    databases,
    webServices,
    networkDevices,
    up,
    down,
    degraded,
    activeIncidents,
    resolvedToday,
  ] = await Promise.all([
    prisma.resource.count({ where: { deletedAt: null, monitoringStatus: true } }),
    prisma.resource.count({ where: { deletedAt: null, resourceType: 'DATABASE' } }),
    prisma.resource.count({ where: { deletedAt: null, resourceType: 'WEB_SERVICE' } }),
    prisma.resource.count({ where: { deletedAt: null, resourceType: { in: ['NETWORK_DEVICE', 'SERVER'] } } }),
    prisma.resource.count({ where: { deletedAt: null, currentStatus: 'UP', monitoringStatus: true } }),
    prisma.resource.count({ where: { deletedAt: null, currentStatus: 'DOWN', monitoringStatus: true } }),
    prisma.resource.count({ where: { deletedAt: null, currentStatus: 'DEGRADED', monitoringStatus: true } }),
    prisma.incident.count({ where: { status: { not: 'CLOSED' } } }),
    prisma.incident.count({
      where: {
        status: { in: ['RESOLVED', 'CLOSED'] },
        resolvedAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
      },
    }),
  ]);

  const totalActive = up + down + degraded;
  const uptimePercentage = totalActive > 0 ? ((up / totalActive) * 100).toFixed(2) : '100.00';

  return sendSuccess(res, {
    total,
    databases,
    webServices,
    networkDevices,
    up,
    down,
    degraded,
    unknown: total - up - down - degraded,
    activeIncidents,
    resolvedToday,
    uptimePercentage: parseFloat(uptimePercentage),
  });
});
