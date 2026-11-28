import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env';
import prisma from '../config/database';
import { asyncHandler, sendSuccess, sendError } from '../utils/asyncHandler';
import { AuthRequest } from '../middleware/auth';
import { createAuditLog } from '../middleware/auditLog';
import logger from '../utils/logger';

function generateTokens(userId: string, email: string) {
  const accessToken = jwt.sign({ sub: userId, email }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as string,
  } as jwt.SignOptions);
  const refreshToken = jwt.sign({ sub: userId, jti: uuidv4() }, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as string,
  } as jwt.SignOptions);
  return { accessToken, refreshToken };
}

export const login = asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return sendError(res, 'Email and password are required', 400);
  }

  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase(), deletedAt: null },
    include: {
      userRoles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
    },
  });

  if (!user || !user.isActive) {
    return sendError(res, 'Invalid credentials', 401);
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    await createAuditLog(req as AuthRequest, {
      action: 'LOGIN_FAILED',
      module: 'auth',
      metadata: { email },
    });
    return sendError(res, 'Invalid credentials', 401);
  }

  const { accessToken, refreshToken } = generateTokens(user.id, user.email);

  const refreshExpiry = new Date();
  refreshExpiry.setDate(refreshExpiry.getDate() + 7);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      token: refreshToken,
      expiresAt: refreshExpiry,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    },
  });

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date(), lastLoginIp: req.ip },
  });

  await createAuditLog(req as AuthRequest, {
    action: 'LOGIN',
    module: 'auth',
    metadata: { email: user.email },
  });

  const roles = user.userRoles.map((ur) => ur.role.name);
  const permissions = user.userRoles.flatMap((ur) =>
    ur.role.permissions.map((rp) => `${rp.permission.module}:${rp.permission.action}`)
  );

  return sendSuccess(res, {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      mustChangePass: user.mustChangePass,
      roles,
      permissions,
    },
  });
});

export const refreshToken = asyncHandler(async (req: Request, res: Response) => {
  const { refreshToken: token } = req.body;
  if (!token) return sendError(res, 'Refresh token required', 400);

  let decoded: any;
  try {
    decoded = jwt.verify(token, env.JWT_REFRESH_SECRET);
  } catch {
    return sendError(res, 'Invalid refresh token', 401);
  }

  const stored = await prisma.refreshToken.findUnique({
    where: { token },
    include: { user: true },
  });

  if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
    return sendError(res, 'Refresh token expired or revoked', 401);
  }

  if (!stored.user.isActive) {
    return sendError(res, 'User account inactive', 401);
  }

  // Rotate refresh token
  await prisma.refreshToken.update({ where: { token }, data: { revokedAt: new Date() } });

  const { accessToken, refreshToken: newRefreshToken } = generateTokens(stored.user.id, stored.user.email);

  const newExpiry = new Date();
  newExpiry.setDate(newExpiry.getDate() + 7);

  await prisma.refreshToken.create({
    data: {
      userId: stored.user.id,
      token: newRefreshToken,
      expiresAt: newExpiry,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    },
  });

  return sendSuccess(res, { accessToken, refreshToken: newRefreshToken });
});

export const logout = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { refreshToken: token } = req.body;
  if (token) {
    await prisma.refreshToken.updateMany({
      where: { token, userId: req.user?.id },
      data: { revokedAt: new Date() },
    });
  }

  await createAuditLog(req, { action: 'LOGOUT', module: 'auth' });
  return sendSuccess(res, null, 'Logged out');
});

export const me = asyncHandler(async (req: AuthRequest, res: Response) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    include: {
      userRoles: {
        include: { role: { include: { permissions: { include: { permission: true } } } } },
      },
    },
  });

  if (!user) return sendError(res, 'User not found', 404);

  const roles = user.userRoles.map((ur) => ur.role.name);
  const permissions = user.userRoles.flatMap((ur) =>
    ur.role.permissions.map((rp) => `${rp.permission.module}:${rp.permission.action}`)
  );

  return sendSuccess(res, {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    isActive: user.isActive,
    mustChangePass: user.mustChangePass,
    lastLoginAt: user.lastLoginAt,
    roles,
    permissions,
  });
});

export const changePassword = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    return sendError(res, 'Current and new password required', 400);
  }

  if (newPassword.length < 8) {
    return sendError(res, 'New password must be at least 8 characters', 400);
  }

  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) return sendError(res, 'User not found', 404);

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) return sendError(res, 'Current password is incorrect', 400);

  const hash = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: hash, mustChangePass: false },
  });

  await createAuditLog(req, { action: 'CHANGE_PASSWORD', module: 'auth' });
  return sendSuccess(res, null, 'Password changed successfully');
});
