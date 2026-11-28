import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import prisma from '../config/database';
import { asyncHandler, sendSuccess, sendError } from '../utils/asyncHandler';
import { createAuditLog } from '../middleware/auditLog';

export const getTeams = asyncHandler(async (_req: AuthRequest, res: Response) => {
  const teams = await prisma.team.findMany({
    orderBy: { name: 'asc' },
    include: {
      members: {
        include: { user: { select: { id: true, fullName: true, email: true } } },
      },
      _count: { select: { resources: true } },
    },
  });
  return sendSuccess(res, teams);
});

export const getTeamById = asyncHandler(async (req: AuthRequest, res: Response) => {
  const team = await prisma.team.findUnique({
    where: { id: req.params.id as string },
    include: {
      members: {
        include: { user: { select: { id: true, fullName: true, email: true } } },
      },
      resources: { where: { deletedAt: null }, select: { id: true, name: true, currentStatus: true, resourceType: true } },
    },
  });
  if (!team) return sendError(res, 'Team not found', 404);
  return sendSuccess(res, team);
});

export const createTeam = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { name, description } = req.body;
  if (!name) return sendError(res, 'Team name is required', 400);

  const existing = await prisma.team.findUnique({ where: { name } });
  if (existing) return sendError(res, 'A team with this name already exists', 400);

  const team = await prisma.team.create({
    data: { name, description, createdBy: req.user!.id },
    include: { members: true, _count: { select: { resources: true } } },
  });

  await createAuditLog(req, { action: 'CREATE_TEAM', module: 'teams', resourceId: team.id, resourceName: name });
  return sendSuccess(res, team, 'Team created', 201);
});

export const updateTeam = asyncHandler(async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const existing = await prisma.team.findUnique({ where: { id } });
  if (!existing) return sendError(res, 'Team not found', 404);

  const { name, description, isActive } = req.body;
  const updated = await prisma.team.update({
    where: { id },
    data: {
      ...(name !== undefined && { name }),
      ...(description !== undefined && { description }),
      ...(isActive !== undefined && { isActive }),
    },
    include: { members: { include: { user: { select: { id: true, fullName: true, email: true } } } } },
  });

  await createAuditLog(req, { action: 'UPDATE_TEAM', module: 'teams', resourceId: id, resourceName: existing.name });
  return sendSuccess(res, updated);
});

export const deleteTeam = asyncHandler(async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const existing = await prisma.team.findUnique({ where: { id } });
  if (!existing) return sendError(res, 'Team not found', 404);

  await prisma.team.delete({ where: { id } });
  await createAuditLog(req, { action: 'DELETE_TEAM', module: 'teams', resourceId: id, resourceName: existing.name });
  return sendSuccess(res, null, 'Team deleted');
});

export const addTeamMember = asyncHandler(async (req: AuthRequest, res: Response) => {
  const teamId = req.params.id as string;
  const { userId, role = 'MEMBER' } = req.body;

  if (!userId) return sendError(res, 'userId is required', 400);

  const team = await prisma.team.findUnique({ where: { id: teamId } });
  if (!team) return sendError(res, 'Team not found', 404);

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return sendError(res, 'User not found', 404);

  const existing = await prisma.teamMember.findUnique({ where: { teamId_userId: { teamId, userId } } });
  if (existing) return sendError(res, 'User is already a member of this team', 400);

  const member = await prisma.teamMember.create({
    data: { teamId, userId, role: role === 'LEAD' ? 'LEAD' : 'MEMBER' },
    include: { user: { select: { id: true, fullName: true, email: true } } },
  });

  return sendSuccess(res, member, 'Member added', 201);
});

export const updateTeamMember = asyncHandler(async (req: AuthRequest, res: Response) => {
  const teamId = req.params.id as string;
  const userId = req.params.userId as string;
  const { role } = req.body;

  const member = await prisma.teamMember.findUnique({ where: { teamId_userId: { teamId, userId } } });
  if (!member) return sendError(res, 'Team member not found', 404);

  const updated = await prisma.teamMember.update({
    where: { teamId_userId: { teamId, userId } },
    data: { role: role === 'LEAD' ? 'LEAD' : 'MEMBER' },
    include: { user: { select: { id: true, fullName: true, email: true } } },
  });

  return sendSuccess(res, updated);
});

export const removeTeamMember = asyncHandler(async (req: AuthRequest, res: Response) => {
  const teamId = req.params.id as string;
  const userId = req.params.userId as string;

  const member = await prisma.teamMember.findUnique({ where: { teamId_userId: { teamId, userId } } });
  if (!member) return sendError(res, 'Team member not found', 404);

  await prisma.teamMember.delete({ where: { teamId_userId: { teamId, userId } } });
  return sendSuccess(res, null, 'Member removed');
});
