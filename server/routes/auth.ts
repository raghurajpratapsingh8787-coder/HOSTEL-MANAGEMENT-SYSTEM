import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { dbStore, genId } from '../db/store';
import {
  ACCESS_COOKIE,
  addAuditLog,
  authenticate,
  clearAuthCookies,
  hashToken,
  loginRateLimiter,
  REFRESH_COOKIE,
  requireRoles,
  sendEmailIfConfigured,
  setAuthCookies,
  signAccessToken,
  signRefreshToken,
  toPublicUser,
  verifyAccessToken,
  verifyRefreshToken,
  type AuthenticatedRequest,
} from '../middleware/security';

const router = Router();

const loginSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(6).max(128),
});

const registerSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email().max(160),
  phone: z.string().min(7).max(24),
  password: z.string().min(8).max(128),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  course: z.string().min(2).max(80),
  department: z.string().min(2).max(80),
  academicYear: z.string().min(2).max(40),
  guardianName: z.string().min(2).max(120),
  guardianPhone: z.string().min(7).max(24),
  address: z.string().min(3).max(240),
});

const createStaffSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email().max(160),
  phone: z.string().min(7).max(24),
  password: z.string().min(8).max(128),
  role: z.enum(['SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT']),
  assignedHostelIds: z.array(z.string()).default([]),
});

const resetRequestSchema = z.object({
  email: z.string().email(),
});

const resetConfirmSchema = z.object({
  email: z.string().email(),
  token: z.string().min(10),
  newPassword: z.string().min(8).max(128),
});

const updateProfileSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  phone: z.string().min(7).max(24).optional(),
  address: z.string().min(3).max(240).optional(),
  emergencyContactName: z.string().min(2).max(120).optional(),
  emergencyContactPhone: z.string().min(7).max(24).optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(6).max(128),
  newPassword: z.string().min(8).max(128),
});

router.post('/login', loginRateLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid email or password format.', details: parsed.error.flatten() });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const db = dbStore.getSnapshot();
  const user = db.users.find((u) => u.email.toLowerCase() === email);
  if (!user) {
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }
  if (user.status !== 'ACTIVE') {
    res.status(403).json({ error: 'Your account is suspended. Please contact administration.' });
    return;
  }

  const matches = await bcrypt.compare(parsed.data.password, user.passwordHash);
  if (!matches) {
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  const refreshHash = hashToken(refreshToken);

  await dbStore.withTransaction((tx) => {
    const target = tx.users.find((u) => u.id === user.id);
    if (target) {
      target.refreshTokenHashes = [...target.refreshTokenHashes.slice(-4), refreshHash];
      target.updatedAt = new Date().toISOString();
    }
  });

  setAuthCookies(res, accessToken, refreshToken);
  const studentProfile =
    user.role === 'STUDENT' ? db.students.find((s) => s.userId === user.id) || null : null;

  res.json({
    user: toPublicUser(user),
    studentProfile,
    accessToken,
  });
});

router.post('/register', loginRateLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please check registration details.', details: parsed.error.flatten() });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(parsed.data.password, 10);

  try {
    const result = await dbStore.withTransaction((tx) => {
      if (tx.users.some((u) => u.email.toLowerCase() === email)) {
        throw Object.assign(new Error('An account with this email already exists.'), { status: 409 });
      }
      const now = new Date().toISOString();
      const userId = genId('usr');
      const studentId = genId('stu');
      const code = `AD-2026-${String(tx.students.length + 101).padStart(3, '0')}`;

      const newUser = {
        id: userId,
        fullName: parsed.data.fullName.trim(),
        email,
        phone: parsed.data.phone.trim(),
        passwordHash,
        role: 'STUDENT' as const,
        status: 'ACTIVE' as const,
        assignedHostelIds: [],
        refreshTokenHashes: [] as string[],
        createdAt: now,
        updatedAt: now,
      };

      const newStudent = {
        id: studentId,
        userId,
        studentIdCode: code,
        fullName: parsed.data.fullName.trim(),
        email,
        phone: parsed.data.phone.trim(),
        gender: parsed.data.gender,
        course: parsed.data.course.trim(),
        department: parsed.data.department.trim(),
        academicYear: parsed.data.academicYear.trim(),
        emergencyContactName: parsed.data.guardianName.trim(),
        emergencyContactPhone: parsed.data.guardianPhone.trim(),
        guardianName: parsed.data.guardianName.trim(),
        guardianPhone: parsed.data.guardianPhone.trim(),
        guardianRelation: 'Parent / Guardian',
        address: parsed.data.address.trim(),
        identityDocType: 'University Enrollment Card',
        identityDocRef: `ID-${code}`,
        hostelId: null,
        roomId: null,
        bedId: null,
        status: 'ACTIVE' as const,
        createdAt: now,
        updatedAt: now,
      };

      tx.users.push(newUser);
      tx.students.push(newStudent);
      addAuditLog(tx, newUser, {
        action: 'USER_REGISTERED',
        entityType: 'Student',
        entityId: studentId,
        details: `Self-registered student account ${code} (${email}).`,
        ipAddress: req.ip,
      });

      const accessToken = signAccessToken(newUser);
      const refreshToken = signRefreshToken(newUser);
      newUser.refreshTokenHashes.push(hashToken(refreshToken));
      return { newUser, newStudent, accessToken, refreshToken };
    });

    setAuthCookies(res, result.accessToken, result.refreshToken);
    res.status(201).json({
      user: toPublicUser(result.newUser),
      studentProfile: result.newStudent,
      accessToken: result.accessToken,
    });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.post('/refresh', async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token || typeof token !== 'string') {
    res.status(401).json({ error: 'Refresh session missing.' });
    return;
  }

  try {
    const payload = verifyRefreshToken(token);
    const oldHash = hashToken(token);

    const rotated = await dbStore.withTransaction((tx) => {
      const user = tx.users.find((u) => u.id === payload.sub);
      if (!user || user.status !== 'ACTIVE') {
        throw Object.assign(new Error('Invalid session.'), { status: 401 });
      }
      const idx = user.refreshTokenHashes.indexOf(oldHash);
      if (idx === -1) {
        // Possible token reuse: revoke all active sessions for this user
        user.refreshTokenHashes = [];
        throw Object.assign(new Error('Refresh token revoked or already used.'), { status: 401 });
      }
      user.refreshTokenHashes.splice(idx, 1);
      const newAccess = signAccessToken(user);
      const newRefresh = signRefreshToken(user);
      user.refreshTokenHashes.push(hashToken(newRefresh));
      return { user, newAccess, newRefresh };
    });

    setAuthCookies(res, rotated.newAccess, rotated.newRefresh);
    res.json({ user: toPublicUser(rotated.user), accessToken: rotated.newAccess });
  } catch (err) {
    clearAuthCookies(res);
    const status = (err as { status?: number }).status || 401;
    res.status(status).json({ error: (err as Error).message || 'Session refresh failed.' });
  }
});

router.post('/logout', async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (typeof token === 'string' && token.length > 0) {
    const hash = hashToken(token);
    await dbStore.withTransaction((tx) => {
      for (const u of tx.users) {
        u.refreshTokenHashes = u.refreshTokenHashes.filter((h) => h !== hash);
      }
    });
  }
  clearAuthCookies(res);
  res.json({ success: true });
});

router.get('/session', async (req, res) => {
  const db = dbStore.getSnapshot();
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const accessToken = req.cookies?.[ACCESS_COOKIE] || bearerToken;

  if (typeof accessToken === 'string' && accessToken.length > 0) {
    try {
      const payload = verifyAccessToken(accessToken);
      const user = db.users.find((u) => u.id === payload.sub && u.status === 'ACTIVE');
      if (user) {
        const studentProfile =
          user.role === 'STUDENT' ? db.students.find((s) => s.userId === user.id) || null : null;
        res.json({ authenticated: true, user: toPublicUser(user), studentProfile });
        return;
      }
    } catch {
      // Fall through to refresh cookie check
    }
  }

  const refreshToken = req.cookies?.[REFRESH_COOKIE];
  if (typeof refreshToken === 'string' && refreshToken.length > 0) {
    try {
      const payload = verifyRefreshToken(refreshToken);
      const oldHash = hashToken(refreshToken);
      const rotated = await dbStore.withTransaction((tx) => {
        const user = tx.users.find((u) => u.id === payload.sub);
        if (!user || user.status !== 'ACTIVE') return null;
        const idx = user.refreshTokenHashes.indexOf(oldHash);
        if (idx === -1) return null;
        user.refreshTokenHashes.splice(idx, 1);
        const newAccess = signAccessToken(user);
        const newRefresh = signRefreshToken(user);
        user.refreshTokenHashes.push(hashToken(newRefresh));
        const studentProfile =
          user.role === 'STUDENT' ? tx.students.find((s) => s.userId === user.id) || null : null;
        return { user, studentProfile, newAccess, newRefresh };
      });
      if (rotated) {
        setAuthCookies(res, rotated.newAccess, rotated.newRefresh);
        res.json({
          authenticated: true,
          user: toPublicUser(rotated.user),
          studentProfile: rotated.studentProfile,
          accessToken: rotated.newAccess,
        });
        return;
      }
    } catch {
      clearAuthCookies(res);
    }
  }

  res.json({ authenticated: false, user: null, studentProfile: null });
});

router.get('/me', authenticate, (req: AuthenticatedRequest, res) => {
  const db = dbStore.getSnapshot();
  const user = req.user!;
  const studentProfile =
    user.role === 'STUDENT' ? db.students.find((s) => s.userId === user.id) || null : null;
  res.json({ user: toPublicUser(user), studentProfile });
});

router.post('/password-reset/request', loginRateLimiter, async (req, res) => {
  const parsed = resetRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email is required.' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const rawToken = crypto.randomBytes(20).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  let found = false;
  await dbStore.withTransaction((tx) => {
    const user = tx.users.find((u) => u.email.toLowerCase() === email);
    if (user) {
      found = true;
      user.passwordResetTokenHash = tokenHash;
      user.passwordResetExpiresAt = expiresAt;
      user.updatedAt = new Date().toISOString();
    }
  });

  if (found) {
    await sendEmailIfConfigured({
      to: email,
      subject: 'AegisDorm Password Reset Token',
      text: `Use this single-use token within 15 minutes to reset your password: ${rawToken}`,
    });
  }

  res.json({
    message: 'If an account matches that email, a single-use reset token has been issued (valid 15 minutes).',
    ...(process.env.NODE_ENV !== 'production' && found ? { devResetToken: rawToken } : {}),
  });
});

router.post('/password-reset/confirm', loginRateLimiter, async (req, res) => {
  const parsed = resetConfirmSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid password reset submission.' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const tokenHash = hashToken(parsed.data.token.trim());
  const newPasswordHash = await bcrypt.hash(parsed.data.newPassword, 10);

  try {
    await dbStore.withTransaction((tx) => {
      const user = tx.users.find((u) => u.email.toLowerCase() === email);
      if (
        !user ||
        !user.passwordResetTokenHash ||
        user.passwordResetTokenHash !== tokenHash ||
        !user.passwordResetExpiresAt ||
        new Date(user.passwordResetExpiresAt).getTime() < Date.now()
      ) {
        throw Object.assign(new Error('Reset token is invalid or expired.'), { status: 400 });
      }
      user.passwordHash = newPasswordHash;
      user.passwordResetTokenHash = null;
      user.passwordResetExpiresAt = null;
      user.refreshTokenHashes = [];
      user.updatedAt = new Date().toISOString();
      addAuditLog(tx, user, {
        action: 'PASSWORD_RESET',
        entityType: 'User',
        entityId: user.id,
        details: 'Completed password reset using single-use expiring token.',
        ipAddress: req.ip,
      });
    });
    res.json({ message: 'Password updated successfully. Please sign in with your new password.' });
  } catch (err) {
    const status = (err as { status?: number }).status || 400;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.patch('/profile', authenticate, async (req: AuthenticatedRequest, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile fields.', details: parsed.error.flatten() });
    return;
  }
  const actor = req.user!;
  const updated = await dbStore.withTransaction((tx) => {
    const user = tx.users.find((u) => u.id === actor.id)!;
    if (parsed.data.fullName) user.fullName = parsed.data.fullName.trim();
    if (parsed.data.phone) user.phone = parsed.data.phone.trim();
    user.updatedAt = new Date().toISOString();

    const student = tx.students.find((s) => s.userId === actor.id) || null;
    if (student) {
      if (parsed.data.fullName) student.fullName = parsed.data.fullName.trim();
      if (parsed.data.phone) student.phone = parsed.data.phone.trim();
      if (parsed.data.address) student.address = parsed.data.address.trim();
      if (parsed.data.emergencyContactName) student.emergencyContactName = parsed.data.emergencyContactName.trim();
      if (parsed.data.emergencyContactPhone) student.emergencyContactPhone = parsed.data.emergencyContactPhone.trim();
      student.updatedAt = user.updatedAt;
    }
    return { user: toPublicUser(user), studentProfile: student };
  });
  res.json(updated);
});

router.post('/change-password', authenticate, async (req: AuthenticatedRequest, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid password payload.' });
    return;
  }
  const actor = req.user!;
  const ok = await bcrypt.compare(parsed.data.currentPassword, actor.passwordHash);
  if (!ok) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  const newHash = await bcrypt.hash(parsed.data.newPassword, 10);
  await dbStore.withTransaction((tx) => {
    const u = tx.users.find((item) => item.id === actor.id)!;
    u.passwordHash = newHash;
    u.updatedAt = new Date().toISOString();
    addAuditLog(tx, u, {
      action: 'PASSWORD_CHANGED',
      entityType: 'User',
      entityId: u.id,
      details: 'User updated account password.',
      ipAddress: req.ip,
    });
  });
  res.json({ message: 'Password updated successfully.' });
});

router.get('/users', authenticate, requireRoles('SUPER_ADMIN'), (_req, res) => {
  const db = dbStore.getSnapshot();
  res.json({ users: db.users.map(toPublicUser) });
});

router.post('/users', authenticate, requireRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res) => {
  const parsed = createStaffSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid staff account fields.', details: parsed.error.flatten() });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(parsed.data.password, 10);

  try {
    const created = await dbStore.withTransaction((tx) => {
      if (tx.users.some((u) => u.email.toLowerCase() === email)) {
        throw Object.assign(new Error('Email already in use.'), { status: 409 });
      }
      const now = new Date().toISOString();
      const user = {
        id: genId('usr'),
        fullName: parsed.data.fullName.trim(),
        email,
        phone: parsed.data.phone.trim(),
        passwordHash,
        role: parsed.data.role,
        status: 'ACTIVE' as const,
        assignedHostelIds: parsed.data.assignedHostelIds,
        refreshTokenHashes: [],
        createdAt: now,
        updatedAt: now,
      };
      tx.users.push(user);
      addAuditLog(tx, req.user!, {
        action: 'USER_CREATED',
        entityType: 'User',
        entityId: user.id,
        details: `Created ${user.role} account for ${user.fullName} (${user.email}).`,
        ipAddress: req.ip,
      });
      return toPublicUser(user);
    });
    res.status(201).json({ user: created });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

router.patch('/users/:id', authenticate, requireRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    role: z.enum(['SUPER_ADMIN', 'WARDEN', 'ACCOUNTANT', 'STUDENT']).optional(),
    status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
    assignedHostelIds: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user update payload.' });
    return;
  }
  try {
    const updated = await dbStore.withTransaction((tx) => {
      const target = tx.users.find((u) => u.id === req.params.id);
      if (!target) throw Object.assign(new Error('User not found.'), { status: 404 });
      if (parsed.data.role) target.role = parsed.data.role;
      if (parsed.data.status) target.status = parsed.data.status;
      if (parsed.data.assignedHostelIds) target.assignedHostelIds = parsed.data.assignedHostelIds;
      target.updatedAt = new Date().toISOString();
      addAuditLog(tx, req.user!, {
        action: 'PERMISSION_CHANGED',
        entityType: 'User',
        entityId: target.id,
        details: `Updated user ${target.email} (role=${target.role}, status=${target.status}, hostels=${target.assignedHostelIds.join(',') || 'none'}).`,
        ipAddress: req.ip,
      });
      return toPublicUser(target);
    });
    res.json({ user: updated });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status).json({ error: (err as Error).message });
  }
});

export default router;
