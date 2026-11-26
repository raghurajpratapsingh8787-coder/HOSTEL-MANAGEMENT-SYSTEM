import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import nodemailer from 'nodemailer';
import type { Server as SocketIOServer } from 'socket.io';
import type { DatabaseState, NotificationRecord, UserRecord, UserRole } from '../types';
import { dbStore, genId } from '../db/store';
import { canAccessHostel, sanitizeNoSqlObject } from '../domain/rules';

// In-memory cryptographic fallback secrets (never hardcoded literals)
const FALLBACK_ACCESS_SECRET = crypto.randomBytes(32).toString('hex');
const FALLBACK_REFRESH_SECRET = crypto.randomBytes(32).toString('hex');

export function getAccessSecret(): string {
  return process.env.JWT_ACCESS_SECRET?.trim() || FALLBACK_ACCESS_SECRET;
}

export function getRefreshSecret(): string {
  return process.env.JWT_REFRESH_SECRET?.trim() || FALLBACK_REFRESH_SECRET;
}

export const ACCESS_COOKIE = 'aegis_access_token';
export const REFRESH_COOKIE = 'aegis_refresh_token';

export interface AuthTokenPayload {
  sub: string;
  role: UserRole;
  email: string;
  type: 'access' | 'refresh';
  jti: string;
}

export interface AuthenticatedRequest extends Request {
  user?: UserRecord;
}

let socketServer: SocketIOServer | null = null;
export function registerSocketServer(io: SocketIOServer): void {
  socketServer = io;
}
export function getSocketServer(): SocketIOServer | null {
  return socketServer;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function signAccessToken(user: UserRecord): string {
  const payload: AuthTokenPayload = {
    sub: user.id,
    role: user.role,
    email: user.email,
    type: 'access',
    jti: crypto.randomBytes(8).toString('hex'),
  };
  return jwt.sign(payload, getAccessSecret(), { expiresIn: '15m' });
}

export function signRefreshToken(user: UserRecord): string {
  const payload: AuthTokenPayload = {
    sub: user.id,
    role: user.role,
    email: user.email,
    type: 'refresh',
    jti: crypto.randomBytes(12).toString('hex'),
  };
  return jwt.sign(payload, getRefreshSecret(), { expiresIn: '7d' });
}

export function verifyAccessToken(token: string): AuthTokenPayload {
  const decoded = jwt.verify(token, getAccessSecret()) as AuthTokenPayload;
  if (decoded.type !== 'access') throw new Error('Invalid token type');
  return decoded;
}

export function verifyRefreshToken(token: string): AuthTokenPayload {
  const decoded = jwt.verify(token, getRefreshSecret()) as AuthTokenPayload;
  if (decoded.type !== 'refresh') throw new Error('Invalid token type');
  return decoded;
}

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  const isHttps =
    res.req?.secure ||
    res.req?.headers['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';

  const baseCookie = {
    httpOnly: true,
    secure: Boolean(isHttps),
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    path: '/',
  };

  type PartitionedCookieOptions = import('express').CookieOptions & { partitioned?: boolean };

  res.cookie(ACCESS_COOKIE, accessToken, {
    ...baseCookie,
    maxAge: 15 * 60 * 1000,
    ...(isHttps ? { partitioned: true } : {}),
  } as PartitionedCookieOptions);

  res.cookie(REFRESH_COOKIE, refreshToken, {
    ...baseCookie,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    ...(isHttps ? { partitioned: true } : {}),
  } as PartitionedCookieOptions);
}

export function clearAuthCookies(res: Response): void {
  const isHttps =
    res.req?.secure ||
    res.req?.headers['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';
  const opts = {
    httpOnly: true,
    secure: Boolean(isHttps),
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    path: '/',
  };
  res.clearCookie(ACCESS_COOKIE, opts);
  res.clearCookie(REFRESH_COOKIE, opts);
}

export function toPublicUser(user: UserRecord) {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    role: user.role,
    status: user.status,
    assignedHostelIds: user.assignedHostelIds,
    avatarUrl: user.avatarUrl || null,
    createdAt: user.createdAt,
  };
}

export function sanitizeBodyAndQuery(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeNoSqlObject(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    const sanitized = sanitizeNoSqlObject(req.query) as Record<string, unknown>;
    for (const key of Object.keys(req.query)) {
      if (!(key in sanitized)) {
        delete (req.query as Record<string, unknown>)[key];
      }
    }
  }
  next();
}

/**
 * CSRF protection for cookie-authenticated state-changing requests.
 * Requires either Bearer token auth, custom X-Requested-With header, or matching Origin/Host.
 */
export function csrfProtection(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return next();
  // Razorpay webhooks are authenticated via HMAC signature instead of browser cookies
  const fullPath = req.originalUrl.split('?')[0];
  if (fullPath === '/api/fees/razorpay/webhook') return next();

  const hasBearer = typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ');
  if (hasBearer) return next();

  const xRequestedWith = req.headers['x-requested-with'];
  if (xRequestedWith === 'XMLHttpRequest') return next();

  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return next();
    } catch {
      // fall through to reject
    }
  }

  res.status(403).json({ error: 'CSRF validation failed. Missing security header or invalid origin.' });
}

export function extractAccessToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const cookieToken = req.cookies?.[ACCESS_COOKIE];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  return null;
}

export function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractAccessToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    const payload = verifyAccessToken(token);
    const db = dbStore.getSnapshot();
    const user = db.users.find((u) => u.id === payload.sub);
    if (!user) {
      res.status(401).json({ error: 'Account no longer exists.' });
      return;
    }
    if (user.status !== 'ACTIVE') {
      res.status(403).json({ error: 'Account is suspended. Contact administration.' });
      return;
    }
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Access token expired or invalid.' });
  }
}

export function requireRoles(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Insufficient role permissions for this resource.' });
      return;
    }
    next();
  };
}

export function assertHostelAuthorized(user: UserRecord, hostelId: string): boolean {
  return canAccessHostel(user, hostelId);
}

export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' },
});

export const apiRateLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded. Please slow down requests.' },
});

export function addAuditLog(
  db: DatabaseState,
  actor: Pick<UserRecord, 'id' | 'fullName' | 'role'>,
  params: {
    action: string;
    entityType: string;
    entityId: string;
    details: string;
    ipAddress?: string;
  }
): void {
  db.auditLogs.unshift({
    id: genId('aud'),
    actorUserId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    details: params.details,
    ipAddress: params.ipAddress || '127.0.0.1',
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 1000) {
    db.auditLogs = db.auditLogs.slice(0, 1000);
  }
}

export function pushNotification(
  db: DatabaseState,
  params: {
    userId: string;
    title: string;
    message: string;
    type?: NotificationRecord['type'];
    link?: string;
  }
): NotificationRecord {
  const notif: NotificationRecord = {
    id: genId('ntf'),
    userId: params.userId,
    title: params.title,
    message: params.message,
    type: params.type || 'INFO',
    link: params.link,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  db.notifications.unshift(notif);
  if (socketServer) {
    socketServer.to(`user:${params.userId}`).emit('notification:new', notif);
  }
  return notif;
}

export async function sendEmailIfConfigured(params: {
  to: string;
  subject: string;
  text: string;
}): Promise<{ sent: boolean; mode: 'smtp' | 'dev_log' }> {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  if (!host || !user || !pass) {
    return { sent: false, mode: 'dev_log' };
  }
  const transporter = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT || 587) === 465,
    auth: { user, pass },
  });
  await transporter.sendMail({
    from: process.env.SMTP_FROM || 'AegisDorm <noreply@aegisdorm.edu>',
    to: params.to,
    subject: params.subject,
    text: params.text,
  });
  return { sent: true, mode: 'smtp' };
}
