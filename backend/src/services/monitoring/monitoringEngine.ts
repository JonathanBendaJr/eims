import cron, { ScheduledTask } from 'node-cron';
import prisma from '../../config/database';
import { checkHttpService } from './httpMonitor';
import { checkDatabase } from './databaseMonitor';
import { checkNetwork } from './networkMonitor';
import { decryptPassword } from '../../utils/encryption';
import { createIncident, resolveIncident } from '../incidentService';
import { sendEscalationEmail } from '../notification/emailService';
import { env } from '../../config/env';
import logger from '../../utils/logger';
import { broadcastMonitoringUpdate, broadcastStatusChange } from '../../app';

const inProgress = new Set<string>(); // Job lock per resource

let engineRunning = false;
let mainCronTask: ScheduledTask | null = null;

// =============================================
// SCHEDULE CHECK
// =============================================

function isInMaintenanceWindow(windows: any[]): boolean {
  const now = new Date();
  return windows.some((w) => {
    if (!w.isActive) return false;
    return now >= new Date(w.startTime) && now <= new Date(w.endTime);
  });
}

function isWithinMonitoringSchedule(config: any): boolean {
  if (!config.monitoringStartTime && !config.monitoringEndTime) return true;

  const now = new Date();
  const hour = now.getHours();
  const minute = now.getMinutes();
  const currentMinutes = hour * 60 + minute;

  const day = now.getDay(); // 0=Sun, 6=Sat
  const isWeekend = day === 0 || day === 6;

  if (!config.monitorWeekends && isWeekend) return false;

  if (config.monitoringStartTime && config.monitoringEndTime) {
    const [sh, sm] = config.monitoringStartTime.split(':').map(Number);
    const [eh, em] = config.monitoringEndTime.split(':').map(Number);
    const startMinutes = sh * 60 + sm;
    const endMinutes = eh * 60 + em;
    return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
  }

  return true;
}

function isDueForCheck(config: any): boolean {
  if (!config.nextCheckAt) return true;
  return new Date() >= new Date(config.nextCheckAt);
}

// =============================================
// EXECUTE SINGLE RESOURCE CHECK
// =============================================

async function executeCheck(resourceId: string): Promise<void> {
  if (inProgress.has(resourceId)) {
    logger.debug('Skipping already-running check', { resourceId });
    return;
  }

  inProgress.add(resourceId);

  try {
    const resource = await prisma.resource.findUnique({
      where: { id: resourceId, deletedAt: null, monitoringStatus: true },
      include: {
        monitoringConfig: true,
        serviceConfig: true,
        databaseConfig: true,
        networkConfig: true,
        maintenanceWindows: { where: { isActive: true, startTime: { lte: new Date() }, endTime: { gte: new Date() } } },
        incidents: { where: { status: { in: ['OPEN', 'ACKNOWLEDGED', 'INVESTIGATING'] } }, orderBy: { detectedAt: 'desc' }, take: 1, select: { id: true, status: true, severity: true, detectedAt: true, escalatedAt: true, incidentNumber: true, title: true, failedAttempts: true } },
      },
    });

    if (!resource || !resource.monitoringConfig) {
      inProgress.delete(resourceId);
      return;
    }

    const config = resource.monitoringConfig;

    // Check maintenance window
    if (isInMaintenanceWindow(resource.maintenanceWindows)) {
      await prisma.resource.update({ where: { id: resourceId }, data: { currentStatus: 'MAINTENANCE' } });
      inProgress.delete(resourceId);
      return;
    }

    if (!isWithinMonitoringSchedule(config)) {
      inProgress.delete(resourceId);
      return;
    }

    // Execute monitoring with retry logic
    const maxAttempts = config.retryAttempts + 1; // +1 for initial attempt
    let lastResult: any = null;
    let succeeded = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (attempt > 1) {
        // Wait retry interval
        await new Promise((r) => setTimeout(r, config.retryInterval * 1000));
      }

      try {
        lastResult = await runCheck(resource);
      } catch (err: any) {
        lastResult = {
          success: false,
          responseTime: 0,
          errorCode: 'EXECUTION_ERROR',
          errorMessage: err.message,
        };
      }

      // Record this check
      await prisma.monitoringCheck.create({
        data: {
          resourceId,
          status: lastResult.success ? 'SUCCESS' : (lastResult.errorCode || 'FAILURE'),
          responseTime: lastResult.responseTime,
          statusCode: lastResult.statusCode,
          errorCode: lastResult.errorCode,
          errorMessage: lastResult.errorMessage,
          technicalDetails: lastResult.technicalDetails ? JSON.stringify(lastResult.technicalDetails) : null,
          attemptNumber: attempt,
          isRetry: attempt > 1,
        },
      });

      if (lastResult.success) {
        succeeded = true;
        break;
      }

      logger.info('Monitor check failed', {
        resourceId,
        name: resource.name,
        attempt,
        maxAttempts,
        errorCode: lastResult.errorCode,
        errorMessage: lastResult.errorMessage,
      });
    }

    const activeIncident = resource.incidents[0] || null;

    if (succeeded) {
      const isDegraded = lastResult.degraded === true;
      const newStatus = isDegraded ? 'DEGRADED' : 'UP';
      const prevStatus = resource.currentStatus;

      await prisma.resource.update({
        where: { id: resourceId },
        data: {
          currentStatus: newStatus,
          lastCheckedAt: new Date(),
          lastSuccessAt: new Date(),
          lastResponseTime: lastResult.responseTime,
          totalChecks: { increment: 1 },
          ...(prevStatus === 'DOWN' && { statusChangedAt: null }),
        },
      });

      // Broadcast status change if the status actually changed
      if (prevStatus !== newStatus) {
        broadcastStatusChange({
          resourceId,
          resourceName: resource.name,
          resourceType: resource.resourceType,
          previousStatus: prevStatus,
          newStatus,
        });
      }
      broadcastMonitoringUpdate({ resourceId, status: newStatus });

      if (isDegraded) {
        // Open a DEGRADED incident if none active
        if (!activeIncident) {
          await createIncident(resource, {
            ...lastResult,
            errorCode: 'METRICS_THRESHOLD',
            errorMessage: `Server metrics exceeded threshold: ${(lastResult.technicalDetails?.thresholdBreaches as string[] || []).join(', ')}`,
          }, 1);
        }
      } else {
        // Fully recovered — resolve any active incident
        if (activeIncident) {
          await resolveIncident(activeIncident.id, lastResult);
        }
      }
    } else {
      // Resource is DOWN
      const wasAlreadyDown = resource.currentStatus === 'DOWN';
      await prisma.resource.update({
        where: { id: resourceId },
        data: {
          currentStatus: 'DOWN',
          lastCheckedAt: new Date(),
          lastFailureAt: new Date(),
          lastResponseTime: lastResult.responseTime,
          totalChecks: { increment: 1 },
          totalFailures: { increment: 1 },
          ...(!wasAlreadyDown && { statusChangedAt: new Date() }),
        },
      });

      // Only broadcast if newly down (avoid flooding on repeated failures)
      if (!wasAlreadyDown) {
        broadcastStatusChange({
          resourceId,
          resourceName: resource.name,
          resourceType: resource.resourceType,
          previousStatus: resource.currentStatus,
          newStatus: 'DOWN',
        });
      }
      broadcastMonitoringUpdate({ resourceId, status: 'DOWN' });

      if (!activeIncident) {
        await createIncident(resource, lastResult, maxAttempts);
      } else {
        await prisma.incident.update({
          where: { id: activeIncident.id },
          data: { failedAttempts: { increment: maxAttempts } },
        });

        // Escalation: send escalation email if unresolved past the configured threshold
        if (resource.escalationEmail && resource.escalationAfterMinutes) {
          const detectedAt = activeIncident.detectedAt ? new Date(activeIncident.detectedAt) : new Date();
          const incidentAgeMs = Date.now() - detectedAt.getTime();
          const thresholdMs = resource.escalationAfterMinutes * 60 * 1000;
          const alreadyEscalated = !!activeIncident.escalatedAt;
          if (incidentAgeMs >= thresholdMs && !alreadyEscalated) {
            await prisma.incident.update({ where: { id: activeIncident.id }, data: { escalatedAt: new Date() } });
            const downMinutes = Math.round(incidentAgeMs / 60000);
            sendEscalationEmail(
              resource,
              activeIncident,
              [{ email: resource.escalationEmail, fullName: 'Escalation Contact' }],
              downMinutes,
            ).catch((err: any) => logger.warn('Escalation email failed', { resourceId, error: err.message }));
          }
        }
      }
    }

    // Update next scheduled check
    const nextCheckAt = new Date(Date.now() + config.interval * 60 * 1000);
    await prisma.monitoringConfig.update({
      where: { resourceId },
      data: { nextCheckAt, lastScheduledAt: new Date(), isLocked: false },
    });
  } catch (err: any) {
    logger.error('Monitor execute error', { resourceId, error: err.message });
  } finally {
    inProgress.delete(resourceId);
  }
}

// =============================================
// RUN APPROPRIATE CHECK BY RESOURCE TYPE
// =============================================

async function runCheck(resource: any): Promise<any> {
  switch (resource.resourceType) {
    case 'WEB_SERVICE': {
      const sc = resource.serviceConfig;
      if (!sc) throw new Error('No service configuration');

      let authCredentials: any = null;
      if (sc.authCredentials) {
        try { authCredentials = JSON.parse(sc.authCredentials); } catch {}
      }
      let customHeaders: any = null;
      if (sc.customHeaders) {
        try { customHeaders = JSON.parse(sc.customHeaders); } catch {}
      }

      return checkHttpService({
        url: sc.url,
        httpMethod: sc.httpMethod,
        expectedStatusCode: sc.expectedStatusCode,
        requestTimeout: sc.requestTimeout || resource.monitoringConfig?.connectionTimeout || 30,
        customHeaders,
        authType: sc.authType,
        authCredentials,
        expectedResponseText: sc.expectedResponseText,
        checkSsl: sc.checkSsl,
        verifySsl: sc.verifySsl,
        requestBody: sc.requestBody,
        followRedirects: sc.followRedirects,
      });
    }

    case 'DATABASE': {
      const dc = resource.databaseConfig;
      if (!dc) throw new Error('No database configuration');

      const password = decryptPassword(dc.passwordEncrypted, dc.passwordIv, dc.passwordTag);
      return checkDatabase({
        dbType: dc.dbType,
        hostname: dc.hostname,
        port: dc.port,
        databaseName: dc.databaseName,
        username: dc.username,
        password,
        connectionTimeout: dc.connectionTimeout || resource.monitoringConfig?.connectionTimeout || 30,
      });
    }

    case 'NETWORK_DEVICE':
    case 'SERVER': {
      const nc = resource.networkConfig;
      if (!nc) throw new Error('No network configuration');

      let ports: number[] = [];
      if (nc.ports) {
        try { ports = JSON.parse(nc.ports); } catch {}
      }

      const sshPass = (nc.sshPasswordEncrypted && nc.sshPasswordIv && nc.sshPasswordTag)
        ? decryptPassword(nc.sshPasswordEncrypted, nc.sshPasswordIv, nc.sshPasswordTag)
        : undefined;

      const jumpPass = (nc.jumpPasswordEncrypted && nc.jumpPasswordIv && nc.jumpPasswordTag)
        ? decryptPassword(nc.jumpPasswordEncrypted, nc.jumpPasswordIv, nc.jumpPasswordTag)
        : undefined;

      return checkNetwork({
        hostname: nc.hostname || nc.ipAddress,
        protocol: nc.protocol,
        port: nc.port,
        ports,
        dnsExpected: nc.dnsExpected,
        connectionTimeout: resource.monitoringConfig?.connectionTimeout || 30,
        deviceType: nc.deviceType,
        snmpVersion: nc.snmpVersion ?? undefined,
        snmpCommunity: nc.snmpCommunity ?? undefined,
        snmpPort: nc.snmpPort,
        snmpOids: nc.snmpOids,
        sshPort: nc.sshPort,
        sshUsername: nc.sshUsername ?? undefined,
        sshPassword: sshPass,
        sshCommand: nc.sshCommand ?? undefined,
        sshOs: nc.sshOs ?? undefined,
        jumpHost: nc.jumpHost ?? undefined,
        jumpPort: nc.jumpPort ?? undefined,
        jumpUsername: nc.jumpUsername ?? undefined,
        jumpPassword: jumpPass,
        jumpOs: nc.jumpOs ?? undefined,
        cpuAlertThreshold: nc.cpuAlertThreshold ?? undefined,
        memoryAlertThreshold: nc.memoryAlertThreshold ?? undefined,
        storageAlertThreshold: nc.storageAlertThreshold ?? undefined,
      });
    }

    default:
      throw new Error(`Unknown resource type: ${resource.resourceType}`);
  }
}

// =============================================
// MAIN SCHEDULER
// =============================================

async function runMonitoringCycle() {
  if (!env.MONITORING_ENABLED) return;

  const now = new Date();

  const resources = await prisma.resource.findMany({
    where: { deletedAt: null, monitoringStatus: true },
    include: { monitoringConfig: true },
    orderBy: { name: 'asc' },
  });

  const dueResources = resources.filter((r) => {
    if (!r.monitoringConfig) return false;
    return isDueForCheck(r.monitoringConfig);
  });

  if (dueResources.length === 0) return;

  logger.info(`Monitoring cycle: ${dueResources.length} resources due for check`);

  // Process in batches to control concurrency
  const CONCURRENCY = env.MONITORING_CONCURRENCY;
  for (let i = 0; i < dueResources.length; i += CONCURRENCY) {
    const batch = dueResources.slice(i, i + CONCURRENCY);
    await Promise.allSettled(batch.map((r) => executeCheck(r.id)));
  }
}

// =============================================
// ESCALATION CHECK (60-min DOWN threshold)
// =============================================

async function runEscalationCheck(): Promise<void> {
  const sixtyMinutesAgo = new Date(Date.now() - 60 * 60 * 1000);

  // Find resources DOWN for 60+ min with a team, whose open incident has not yet been escalated
  const resources = await prisma.resource.findMany({
    where: {
      deletedAt: null,
      currentStatus: 'DOWN',
      statusChangedAt: { lte: sixtyMinutesAgo },
      teamId: { not: null },
    },
    include: {
      team: {
        include: {
          members: {
            where: { role: 'LEAD' },
            include: { user: { select: { id: true, email: true, fullName: true } } },
          },
        },
      },
      incidents: {
        where: { status: { in: ['OPEN', 'ACKNOWLEDGED', 'INVESTIGATING'] } },
        orderBy: { detectedAt: 'desc' },
        take: 1,
      },
    },
  });

  for (const resource of resources) {
    const incident = resource.incidents[0];
    if (!incident || incident.escalatedAt) continue; // already escalated or no incident

    const leads = resource.team?.members.map((m: any) => m.user).filter(Boolean) || [];
    if (leads.length === 0) continue;

    // Mark escalated
    await prisma.incident.update({
      where: { id: incident.id },
      data: { escalatedAt: new Date() },
    });

    // Send escalation email to all team leads
    const { sendEscalationEmail } = await import('../notification/emailService');
    const downMinutes = Math.floor((Date.now() - new Date(resource.statusChangedAt!).getTime()) / 60000);
    await sendEscalationEmail(resource, incident, leads, downMinutes);

    logger.info('Escalation sent', { resourceId: resource.id, resourceName: resource.name, leads: leads.map((l: any) => l.email) });
  }
}

// =============================================
// PUBLIC API
// =============================================

export function startMonitoringEngine() {
  if (engineRunning) {
    logger.warn('Monitoring engine already running');
    return;
  }

  if (!env.MONITORING_ENABLED) {
    logger.info('Monitoring engine disabled via MONITORING_ENABLED=false');
    return;
  }

  // Run every 30 seconds to check if any resource is due
  mainCronTask = cron.schedule('*/30 * * * * *', async () => {
    try {
      await runMonitoringCycle();
    } catch (err: any) {
      logger.error('Monitoring cycle error', { error: err.message });
    }
  }, { timezone: 'UTC' });

  // Escalation check every 5 minutes
  cron.schedule('*/5 * * * *', async () => {
    try {
      await runEscalationCheck();
    } catch (err: any) {
      logger.error('Escalation check error', { error: err.message });
    }
  }, { timezone: 'UTC' });

  engineRunning = true;
  logger.info('Monitoring engine started (polling every 30 seconds)');

  // Run immediately on start
  setTimeout(() => runMonitoringCycle().catch((e) => logger.error('Initial cycle error', { error: e.message })), 5000);
}

export function stopMonitoringEngine() {
  if (mainCronTask) {
    mainCronTask.stop();
    mainCronTask = null;
  }
  engineRunning = false;
  logger.info('Monitoring engine stopped');
}

export async function triggerManualCheck(resourceId: string): Promise<void> {
  // Reset next check time to force immediate execution
  await prisma.monitoringConfig.updateMany({
    where: { resourceId },
    data: { nextCheckAt: new Date(0) },
  });
  await executeCheck(resourceId);
}

export function getEngineStatus() {
  return { running: engineRunning, inProgress: inProgress.size };
}
