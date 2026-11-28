import prisma from '../config/database';
import { sendFailureNotification, sendRecoveryNotification } from './notification/emailService';
import logger from '../utils/logger';

let incidentCounter = 0;

async function generateIncidentNumber(): Promise<string> {
  const count = await prisma.incident.count();
  const year = new Date().getFullYear();
  const num = String(count + 1).padStart(6, '0');
  return `INC-${year}-${num}`;
}

function getSeverity(criticality: string, errorCode?: string): string {
  if (errorCode === 'AUTH_FAILURE') return 'HIGH';
  switch (criticality) {
    case 'CRITICAL': return 'CRITICAL';
    case 'HIGH': return 'HIGH';
    case 'MEDIUM': return 'MEDIUM';
    default: return 'LOW';
  }
}

export async function createIncident(resource: any, checkResult: any, totalAttempts: number): Promise<void> {
  try {
    const incidentNumber = await generateIncidentNumber();
    const severity = getSeverity(resource.criticality, checkResult.errorCode);

    const title = resource.resourceType === 'DATABASE'
      ? `Database Connection Failure - ${resource.name}`
      : resource.resourceType === 'WEB_SERVICE'
        ? `Service Unavailable - ${resource.name}`
        : `Host Unreachable - ${resource.name}`;

    const incident = await prisma.incident.create({
      data: {
        incidentNumber,
        resourceId: resource.id,
        title,
        description: checkResult.errorMessage,
        severity: severity as any,
        status: 'OPEN',
        errorCode: checkResult.errorCode,
        errorMessage: checkResult.errorMessage,
        technicalDetails: checkResult.technicalDetails ? JSON.stringify(checkResult.technicalDetails) : null,
        responsibleName: resource.responsibleName,
        responsibleEmail: resource.responsibleEmail,
        failedAttempts: totalAttempts,
      },
    });

    logger.info('Incident created', {
      incidentNumber,
      resourceId: resource.id,
      name: resource.name,
      severity,
    });

    // Send failure notification
    const recipients = [resource.responsibleEmail];
    if (resource.additionalRecipients) {
      try {
        const additional = JSON.parse(resource.additionalRecipients);
        if (Array.isArray(additional)) recipients.push(...additional);
      } catch {}
    }

    await sendFailureNotification({
      incident,
      resource,
      checkResult,
      totalAttempts,
      recipients,
    });
  } catch (err: any) {
    logger.error('Failed to create incident', { resourceId: resource.id, error: err.message });
  }
}

export async function resolveIncident(incidentId: string, checkResult: any): Promise<void> {
  try {
    const incident = await prisma.incident.findUnique({
      where: { id: incidentId },
      include: { resource: true },
    });

    if (!incident) return;

    const downtimeSeconds = Math.floor((Date.now() - incident.detectedAt.getTime()) / 1000);

    const updated = await prisma.incident.update({
      where: { id: incidentId },
      data: {
        status: 'RESOLVED',
        resolvedAt: new Date(),
        totalDowntimeSeconds: downtimeSeconds,
        resolutionNotes: 'Automatically resolved by monitoring engine',
        recoverySentAt: new Date(),
      },
    });

    // Update resource total downtime
    await prisma.resource.update({
      where: { id: incident.resourceId },
      data: {
        totalDowntimeSeconds: { increment: downtimeSeconds },
      },
    });

    logger.info('Incident resolved', {
      incidentId,
      incidentNumber: incident.incidentNumber,
      downtimeSeconds,
    });

    // Send recovery notification
    const recipients = [incident.responsibleEmail];
    if (incident.resource.additionalRecipients) {
      try {
        const additional = JSON.parse(incident.resource.additionalRecipients);
        if (Array.isArray(additional)) recipients.push(...additional);
      } catch {}
    }

    await sendRecoveryNotification({
      incident: updated,
      resource: incident.resource,
      checkResult,
      recipients,
    });
  } catch (err: any) {
    logger.error('Failed to resolve incident', { incidentId, error: err.message });
  }
}
