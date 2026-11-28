import { Response } from 'express';
import bcrypt from 'bcryptjs';
import { AuthRequest } from '../middleware/auth';
import prisma from '../config/database';
import { asyncHandler, sendSuccess, sendError, sendPaginated } from '../utils/asyncHandler';
import { createAuditLog } from '../middleware/auditLog';
import { sendWelcomeEmail, sendPasswordResetEmail } from '../services/notification/emailService';
import logger from '../utils/logger';

export const getUsers = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { page = 1, limit = 20, search, isActive } = req.query;
  const skip = (Number(page) - 1) * Number(limit);

  const where: any = { deletedAt: null };
  if (search) {
    where.OR = [
      { fullName: { contains: search as string } },
      { email: { contains: search as string } },
    ];
  }
  if (isActive !== undefined) where.isActive = isActive === 'true';

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      skip,
      take: Number(limit),
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        fullName: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: { include: { role: true } },
      },
    }),
    prisma.user.count({ where }),
  ]);

  return sendPaginated(res, users, total, Number(page), Number(limit));
});

export const getUserById = asyncHandler(async (req: AuthRequest, res: Response) => {
  const user = await prisma.user.findUnique({
    where: { id: req.params.id, deletedAt: null },
    include: { userRoles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    omit: { passwordHash: true },
  } as any);

  if (!user) return sendError(res, 'User not found', 404);
  return sendSuccess(res, user);
});

export const createUser = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { email, fullName, password, roleIds, mustChangePass = true, teamId, teamRole = 'MEMBER' } = req.body;

  if (!email || !fullName || !password) {
    return sendError(res, 'Email, full name, and password are required', 400);
  }

  const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (existing) return sendError(res, 'Email already in use', 409);

  const passwordHash = await bcrypt.hash(password, 12);

  const user = await prisma.user.create({
    data: {
      email: email.toLowerCase(),
      fullName,
      passwordHash,
      mustChangePass,
      userRoles: roleIds?.length
        ? { create: roleIds.map((roleId: string) => ({ roleId, grantedBy: req.user!.id })) }
        : undefined,
    },
    include: { userRoles: { include: { role: true } } },
  });

  // Assign to team if provided
  let teamName: string | undefined;
  if (teamId) {
    const team = await prisma.team.findUnique({ where: { id: teamId } });
    if (team) {
      await prisma.teamMember.create({ data: { teamId, userId: user.id, role: teamRole } });
      teamName = team.name;
    }
  }

  await createAuditLog(req, {
    action: 'CREATE_USER',
    module: 'users',
    resourceId: user.id,
    resourceName: user.email,
  });

  // Send welcome email (non-blocking — user creation succeeds regardless)
  const createdByName = req.user?.fullName || req.user?.email || 'Administrator';
  const roleNames = user.userRoles.map((ur: any) => ur.role.name);
  sendWelcomeEmail({
    fullName: user.fullName,
    email: user.email,
    password,
    roles: roleNames,
    teamName,
    teamRole: teamRole || undefined,
    createdByName,
  }).catch((err) => logger.warn('Welcome email failed', { email: user.email, error: err.message }));

  const { passwordHash: _, ...userWithoutPassword } = user as any;
  return sendSuccess(res, userWithoutPassword, 'User created', 201);
});

export const updateUser = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { fullName, isActive, roleIds } = req.body;
  const id = req.params.id as string;

  const existing = await prisma.user.findUnique({ where: { id, deletedAt: null } });
  if (!existing) return sendError(res, 'User not found', 404);

  const updateData: any = {};
  if (fullName !== undefined) updateData.fullName = fullName;
  if (isActive !== undefined) updateData.isActive = isActive;

  if (roleIds !== undefined) {
    await prisma.userRole.deleteMany({ where: { userId: id } });
    if (roleIds.length) {
      await prisma.userRole.createMany({
        data: roleIds.map((roleId: string) => ({ userId: id, roleId, grantedBy: req.user!.id })),
      });
    }
  }

  const user = await prisma.user.update({
    where: { id },
    data: updateData,
    include: { userRoles: { include: { role: true } } },
  });

  await createAuditLog(req, {
    action: 'UPDATE_USER',
    module: 'users',
    resourceId: id,
    resourceName: existing.email,
    previousValue: { fullName: existing.fullName, isActive: existing.isActive },
    newValue: { fullName: user.fullName, isActive: user.isActive },
  });

  const { passwordHash: _, ...userWithoutPassword } = user as any;
  return sendSuccess(res, userWithoutPassword);
});

export const deleteUser = asyncHandler(async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  if (id === req.user!.id) return sendError(res, 'Cannot delete your own account', 400);

  const user = await prisma.user.findUnique({ where: { id, deletedAt: null } });
  if (!user) return sendError(res, 'User not found', 404);

  await prisma.user.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });

  await createAuditLog(req, {
    action: 'DELETE_USER',
    module: 'users',
    resourceId: id,
    resourceName: user.email,
  });

  return sendSuccess(res, null, 'User deleted');
});

export const resetUserPassword = asyncHandler(async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const { newPassword } = req.body;

  if (!newPassword || newPassword.length < 8) {
    return sendError(res, 'New password must be at least 8 characters', 400);
  }

  const user = await prisma.user.findUnique({ where: { id, deletedAt: null } });
  if (!user) return sendError(res, 'User not found', 404);

  const hash = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({ where: { id }, data: { passwordHash: hash, mustChangePass: true } });

  await createAuditLog(req, { action: 'RESET_PASSWORD', module: 'users', resourceId: id, resourceName: user.email });

  // Send password reset notification email (non-blocking)
  const resetByName = req.user?.fullName || req.user?.email || 'Administrator';
  sendPasswordResetEmail({
    fullName: user.fullName,
    email: user.email,
    newPassword,
    resetByName,
  }).catch((err) => logger.warn('Password reset email failed', { email: user.email, error: err.message }));

  return sendSuccess(res, null, 'Password reset successfully');
});

export const getRoles = asyncHandler(async (_req: AuthRequest, res: Response) => {
  const roles = await prisma.role.findMany({
    include: { permissions: { include: { permission: true } } },
    orderBy: { name: 'asc' },
  });
  return sendSuccess(res, roles);
});

export const getPermissions = asyncHandler(async (_req: AuthRequest, res: Response) => {
  const permissions = await prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { action: 'asc' }] });
  return sendSuccess(res, permissions);
});
