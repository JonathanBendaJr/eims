import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import prisma from '../config/database';
import { asyncHandler, sendSuccess, sendError, sendPaginated } from '../utils/asyncHandler';
import { createAuditLog } from '../middleware/auditLog';

export const getIncidents = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { page = 1, limit = 20, status, severity, resourceId, search } = req.query;
  const skip = (Number(page) - 1) * Number(limit);

  const where: any = {};
  if (status) where.status = status;
  if (severity) where.severity = severity;
  if (resourceId) where.resourceId = resourceId;
  if (search) {
    where.OR = [
      { title: { contains: search as string } },
      { incidentNumber: { contains: search as string } },
      { responsibleName: { contains: search as string } },
    ];
  }

  const [incidents, total] = await Promise.all([
    prisma.incident.findMany({
      where,
      skip,
      take: Number(limit),
      orderBy: { detectedAt: 'desc' },
      include: {
        resource: { select: { id: true, name: true, resourceType: true } },
        assignedTech: { select: { id: true, fullName: true, email: true } },
        notes: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    }),
    prisma.incident.count({ where }),
  ]);

  return sendPaginated(res, incidents, total, Number(page), Number(limit));
});

export const getIncidentById = asyncHandler(async (req: AuthRequest, res: Response) => {
  const incident = await prisma.incident.findUnique({
    where: { id: req.params.id as string },
    include: {
      resource: { include: { monitoringConfig: true } },
      assignedTech: { select: { id: true, fullName: true, email: true } },
      notes: { orderBy: { createdAt: 'asc' }, include: { user: { select: { id: true, fullName: true, email: true } } } },
    },
  });

  if (!incident) return sendError(res, 'Incident not found', 404);
  return sendSuccess(res, incident);
});

export const acknowledgeIncident = asyncHandler(async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const incident = await prisma.incident.findUnique({ where: { id } });
  if (!incident) return sendError(res, 'Incident not found', 404);
  if (incident.status !== 'OPEN') return sendError(res, 'Incident is not in OPEN state', 400);

  const updated = await prisma.incident.update({
    where: { id },
    data: { status: 'ACKNOWLEDGED', acknowledgedAt: new Date(), assignedTechId: req.user!.id },
  });

  await createAuditLog(req, {
    action: 'ACKNOWLEDGE_INCIDENT',
    module: 'incidents',
    resourceId: id,
    resourceName: incident.incidentNumber,
    previousValue: { status: incident.status },
    newValue: { status: 'ACKNOWLEDGED' },
  });

  return sendSuccess(res, updated);
});

export const updateIncidentStatus = asyncHandler(async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const { status, resolutionNotes, assignedTechId } = req.body;

  const incident = await prisma.incident.findUnique({ where: { id } });
  if (!incident) return sendError(res, 'Incident not found', 404);

  const updateData: any = { status };
  if (status === 'INVESTIGATING' && !incident.acknowledgedAt) {
    updateData.acknowledgedAt = new Date();
  }
  if (status === 'RESOLVED') {
    updateData.resolvedAt = new Date();
    if (resolutionNotes) updateData.resolutionNotes = resolutionNotes;
    const downSeconds = incident.detectedAt
      ? Math.floor((Date.now() - incident.detectedAt.getTime()) / 1000)
      : 0;
    updateData.totalDowntimeSeconds = downSeconds;
  }
  if (status === 'CLOSED') updateData.closedAt = new Date();
  if (assignedTechId) updateData.assignedTechId = assignedTechId;

  const updated = await prisma.incident.update({ where: { id }, data: updateData });

  await createAuditLog(req, {
    action: 'UPDATE_INCIDENT_STATUS',
    module: 'incidents',
    resourceId: id,
    resourceName: incident.incidentNumber,
    previousValue: { status: incident.status },
    newValue: { status },
  });

  return sendSuccess(res, updated);
});

export const addIncidentNote = asyncHandler(async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const { note } = req.body;

  if (!note?.trim()) return sendError(res, 'Note content is required', 400);

  const incident = await prisma.incident.findUnique({ where: { id } });
  if (!incident) return sendError(res, 'Incident not found', 404);

  const created = await prisma.incidentNote.create({
    data: { incidentId: id, userId: req.user!.id, note },
    include: { user: { select: { id: true, fullName: true, email: true } } },
  });

  return sendSuccess(res, created, 'Note added', 201);
});

export const getIncidentStats = asyncHandler(async (_req: AuthRequest, res: Response) => {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [bySeverity, byStatus, recentCount] = await Promise.all([
    prisma.incident.groupBy({ by: ['severity'], _count: { severity: true } }),
    prisma.incident.groupBy({ by: ['status'], _count: { status: true } }),
    prisma.incident.count({ where: { detectedAt: { gte: thirtyDaysAgo } } }),
  ]);

  return sendSuccess(res, { bySeverity, byStatus, recentCount });
});
