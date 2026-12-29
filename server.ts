/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { DB, StoredUser } from './server/db';
import { Booking, UserProfile } from './src/types';

const app = express();
const PORT = 3000;

// Initialize Database
DB.initialize();

function loadOrCreateSessionSecret(): string {
  const fromEnv = (process.env.SESSION_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  const secretPath = path.join(process.cwd(), 'data', '.session_secret');
  try {
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    fs.mkdirSync(path.dirname(secretPath), { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

// Session & Authentication Helpers
const SESSION_SECRET = loadOrCreateSessionSecret();
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const ADMIN_ROLES = new Set(['admin', 'superadmin', 'operator', 'kasir']);
const revocations = new Set<string>();

interface AuthenticatedRequest extends Request {
  authUser?: UserProfile;
  authToken?: string;
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function isAdminRole(role: string): boolean {
  return ADMIN_ROLES.has(role);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function verifyPlainSecret(input: string, expected: string): boolean {
  const inputHash = crypto.createHash('sha256').update(input).digest();
  const expectedHash = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(inputHash, expectedHash);
}

function createSessionToken(user: UserProfile): string {
  const payload = Buffer.from(
    JSON.stringify({
      userId: user.id,
      role: user.role,
      jti: crypto.randomBytes(8).toString('hex'),
      exp: Date.now() + SESSION_TTL_MS
    })
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${signature}`;
}

function verifySessionToken(token: string): { userId: string; role: string; exp: number } | null {
  if (!token || revocations.has(token)) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  const sigBuf = Buffer.from(sigB64);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.userId !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim() || null;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
  }
  const verified = verifySessionToken(token);
  if (!verified) {
    return res.status(401).json({ error: 'Sesi Anda tidak valid atau telah berakhir. Silakan login kembali.' });
  }
  const user = DB.getUserById(verified.userId);
  if (!user || user.status === 'nonaktif') {
    return res.status(401).json({ error: 'Akun tidak ditemukan atau dinonaktifkan.' });
  }
  req.authUser = user;
  req.authToken = token;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (!req.authUser || !isAdminRole(req.authUser.role)) {
      return res.status(403).json({ error: 'Akses ditolak. Khusus Admin/Staff.' });
    }
    next();
  });
}

function getOptionalAuthUser(req: Request): UserProfile | undefined {
  const token = extractBearerToken(req);
  if (!token) return undefined;
  const verified = verifySessionToken(token);
  if (!verified) return undefined;
  const user = DB.getUserById(verified.userId);
  if (!user || user.status === 'nonaktif') return undefined;
  return user;
}

function resolveSafeUploadPath(baseDir: string, fileName: string): string | null {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, path.basename(fileName));
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Security / Middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Simple Security Headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  next();
});

// In-app Booking Confirmation Notification (no fake SMTP claim)
function sendBookingConfirmationNotification(booking: Booking) {
  console.log(`[IN-APP NOTIF] Booking #${booking.invoiceNumber} confirmed for ${booking.userEmail} (SMTP not configured).`);
}

// ====================================================================
// REST APIs (/api/*)
// ====================================================================

// Settings Endpoints
app.get('/api/settings', (req, res) => {
  res.json(DB.getSettings());
});

app.put('/api/settings', requireAdmin, (req, res) => {
  const updated = DB.updateSettings(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'UPDATE_SETTINGS', 'Mengubah pengaturan website');
  res.json(updated);
});

// Membership Packages Endpoints (CRUD)
app.get('/api/membership-packages', (req, res) => {
  res.json(DB.getMembershipPackages());
});

app.post('/api/membership-packages', requireAdmin, (req, res) => {
  const p = DB.createMembershipPackage(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'CREATE_MEMBERSHIP_PACKAGE', `Membuat paket membership baru: ${p.name}`);
  res.status(201).json(p);
});

app.put('/api/membership-packages/:id', requireAdmin, (req, res) => {
  const p = DB.updateMembershipPackage(req.body);
  if (p) {
    DB.addLog('admin', 'admin@utmsport.com', 'UPDATE_MEMBERSHIP_PACKAGE', `Mengubah paket membership: ${p.name}`);
    res.json(p);
  } else {
    res.status(404).json({ error: 'Paket membership tidak ditemukan' });
  }
});

app.delete('/api/membership-packages/:id', requireAdmin, (req, res) => {
  DB.deleteMembershipPackage(req.params.id);
  DB.addLog('admin', 'admin@utmsport.com', 'DELETE_MEMBERSHIP_PACKAGE', `Menghapus paket membership ID: ${req.params.id}`);
  res.json({ success: true });
});

// Bank accounts
app.get('/api/payment-methods', (req, res) => {
  res.json(DB.getBankAccounts());
});

// Courts Endpoints
app.get('/api/courts', (req, res) => {
  res.json(DB.getCourts());
});

app.get('/api/courts/:id', (req, res) => {
  const court = DB.getCourtById(req.params.id);
  if (court) res.json(court);
  else res.status(404).json({ error: 'Lapangan tidak ditemukan' });
});

app.post('/api/courts', requireAdmin, (req, res) => {
  const court = DB.createCourt(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'CREATE_COURT', `Menambahkan lapangan: ${court.name}`);
  res.status(201).json(court);
});

app.put('/api/courts/:id', requireAdmin, (req, res) => {
  const updated = DB.updateCourt(req.body);
  if (updated) {
    DB.addLog('admin', 'admin@utmsport.com', 'UPDATE_COURT', `Mengupdate lapangan: ${updated.name}`);
    res.json(updated);
  } else {
    res.status(404).json({ error: 'Lapangan gagal diupdate' });
  }
});

app.delete('/api/courts/:id', requireAdmin, (req, res) => {
  DB.deleteCourt(req.params.id);
  DB.addLog('admin', 'admin@utmsport.com', 'DELETE_COURT', `Menghapus lapangan dengan ID: ${req.params.id}`);
  res.json({ success: true });
});

// Schedules Endpoints
app.get('/api/schedules', (req, res) => {
  const { courtId, date } = req.query;
  if (!courtId || !date) {
    return res.status(400).json({ error: 'courtId dan date wajib disertakan' });
  }
  res.json(DB.getSchedules(courtId as string, date as string));
});

app.post('/api/schedules/lock', requireAdmin, (req, res) => {
  const { courtId, date, timeSlot, status } = req.body;
  const slot = DB.updateScheduleSlot(courtId, date, timeSlot, status);
  if (slot) {
    DB.addLog('admin', 'admin@utmsport.com', 'LOCK_SCHEDULE', `Mengubah status jadwal lapangan ${courtId} tanggal ${date} jam ${timeSlot} menjadi ${status}`);
    res.json(slot);
  } else {
    res.status(404).json({ error: 'Slot jadwal tidak ditemukan' });
  }
});

// Auth / Users Endpoints
app.get('/api/auth/status', (req, res) => {
  const envConfigured = Boolean(getEnvAdminPasscode());
  const dbConfigured = DB.hasConfiguredAdminPassword();
  res.json({
    adminConfigured: envConfigured || dbConfigured,
    requiresAdminSetup: !envConfigured && !dbConfigured,
    envAdminOverride: envConfigured
  });
});

// One-time first-run admin setup when ADMIN_PASSCODE env var is unset and no admin hash exists yet
app.post('/api/auth/setup-admin', (req, res) => {
  if (getEnvAdminPasscode() || DB.hasConfiguredAdminPassword()) {
    return res.status(403).json({
      error: 'Password admin sudah dikonfigurasi dan terkunci.'
    });
  }

  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 6) {
    return res.status(400).json({
      error: 'Password admin minimal 6 karakter.'
    });
  }

  const adminUser = DB.getRawUserByEmail('admin@utmsport.com') || DB.getRawUserByEmail('superadmin@utmsport.com');
  if (!adminUser) {
    return res.status(404).json({ error: 'Akun admin tidak ditemukan.' });
  }

  const updatedAdmin = DB.setUserPasswordHash(adminUser.id, hashPassword(password));
  if (!updatedAdmin) {
    return res.status(500).json({ error: 'Gagal menyimpan password admin.' });
  }

  const token = createSessionToken(updatedAdmin);
  DB.addLog(updatedAdmin.id, updatedAdmin.email, 'SETUP_ADMIN', 'Password admin pertama kali berhasil diatur');
  res.status(201).json({ user: updatedAdmin, token });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  DB.ensureMembershipValidity(req.authUser!.id);
  const fresh = DB.getUserById(req.authUser!.id);
  res.json(fresh || req.authUser);
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) revocations.add(token);
  res.json({ success: true });
});

app.post('/api/auth/login', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    return res.status(400).json({ error: 'Email dan password wajib diisi' });
  }

  const rawUser = DB.getRawUserByEmail(email);
  if (!rawUser) {
    return res.status(401).json({ error: 'Email atau password salah' });
  }

  if (rawUser.status === 'nonaktif') {
    return res.status(403).json({ error: 'Akun Anda dinonaktifkan oleh admin' });
  }

  const envAdminPasscode = getEnvAdminPasscode();
  const isAdminAccount = rawUser.role === 'admin' || rawUser.role === 'superadmin';

  if (isAdminAccount && envAdminPasscode) {
    if (!verifyPlainSecret(password, envAdminPasscode)) {
      return res.status(401).json({ error: 'Email atau password salah' });
    }
  } else if (rawUser.passwordHash) {
    if (!verifyPassword(password, rawUser.passwordHash)) {
      return res.status(401).json({ error: 'Email atau password salah' });
    }
  } else if (isAdminAccount) {
    return res.status(409).json({
      error: 'Password admin belum diatur. Silakan atur password admin terlebih dahulu.',
      requiresAdminSetup: true
    });
  } else {
    return res.status(401).json({
      error: 'Akun ini belum memiliki password. Silakan registrasi akun baru.'
    });
  }

  DB.ensureMembershipValidity(rawUser.id);
  const safeUser = DB.getUserById(rawUser.id);
  if (!safeUser) {
    return res.status(401).json({ error: 'Email atau password salah' });
  }

  const token = createSessionToken(safeUser);
  DB.addLog(safeUser.id, safeUser.email, 'LOGIN', 'Melakukan login berhasil');
  res.json({ user: safeUser, token });
});

app.post('/api/auth/register', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  const referralCodeInput = typeof req.body?.referralCode === 'string' ? req.body.referralCode.trim().toUpperCase() : '';

  if (!email || !password || !name) {
    return res.status(400).json({ error: 'Data registrasi tidak lengkap' });
  }

  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Format email tidak valid' });
  }

  if (password.length < 6) {
    return res.status(400).json({ error: 'Password minimal 6 karakter' });
  }

  const existing = DB.getRawUserByEmail(email);
  if (existing) {
    return res.status(400).json({ error: 'Email sudah terdaftar' });
  }

  const settings = DB.getRewardSettings();
  const referrer = referralCodeInput
    ? DB.getUsers().find(u => u.referralCode.toUpperCase() === referralCodeInput)
    : undefined;
  const regBonus = Math.max(0, settings.registerBonusPoints);
  const refBonus = referrer ? Math.max(0, settings.referralBonusPoints) : 0;

  const newUser: StoredUser = {
    id: `user-${Date.now()}`,
    email,
    name,
    phone,
    photoUrl: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=150',
    role: 'user',
    status: 'aktif',
    points: 0,
    referralCode: `UTM-${name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'USR'}${Math.floor(100 + Math.random() * 900)}`,
    ...(referrer ? { referredBy: referrer.referralCode } : {}),
    membership: 'regular',
    membershipStatus: 'nonaktif',
    createdAt: new Date().toISOString(),
    passwordHash: hashPassword(password)
  };

  DB.createUser(newUser);
  if (regBonus > 0) {
    DB.addPointTransaction({
      userId: newUser.id,
      type: 'bonus',
      points: regBonus,
      description: 'Bonus pendaftaran akun baru'
    });
  }
  if (referrer && refBonus > 0) {
    DB.addPointTransaction({
      userId: newUser.id,
      type: 'bonus',
      points: refBonus,
      description: `Bonus menggunakan kode referral ${referrer.referralCode}`
    });
    if (settings.referrerBonusPoints > 0) {
      DB.addPointTransaction({
        userId: referrer.id,
        type: 'bonus',
        points: settings.referrerBonusPoints,
        description: `Bonus referral dari pendaftaran ${name}`
      });
      DB.addNotification({
        id: `notif-ref-${Date.now()}`,
        userId: referrer.id,
        title: 'Bonus Referral Masuk!',
        message: `${name} mendaftar menggunakan kode referral Anda. +${settings.referrerBonusPoints} poin ditambahkan.`,
        isRead: false,
        createdAt: new Date().toISOString()
      });
    }
  }

  const safeUser = DB.getUserById(newUser.id)!;
  const token = createSessionToken(safeUser);
  DB.addNotification({
    id: `notif-reg-${Date.now()}`,
    userId: safeUser.id,
    title: 'Selamat Datang di UTM Sport Center!',
    message: `Akun Anda berhasil terdaftar${safeUser.points > 0 ? ` dengan bonus +${safeUser.points} poin awal` : ''}.`,
    isRead: false,
    createdAt: new Date().toISOString()
  });
  DB.notifyAllAdmins(
    'Customer Baru Terdaftar',
    `${safeUser.name} (${safeUser.email}) baru saja mendaftarkan akun customer.`,
    'notif-admin-reg'
  );
  DB.addLog(safeUser.id, safeUser.email, 'REGISTER', 'Mendaftar akun baru');
  res.status(201).json({ user: safeUser, token });
});

// Forgot / Reset / Change Password
app.post('/api/auth/forgot-password', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!email || !isValidEmail(email)) {
    return res.status(400).json({ error: 'Masukkan alamat email yang valid.' });
  }
  const user = DB.getRawUserByEmail(email);
  if (user && user.role === 'user') {
    const code = crypto.randomBytes(4).toString('hex').toUpperCase();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    DB.createPasswordResetRecord({
      userId: user.id,
      email: user.email,
      codeHash: hashPassword(code),
      expiresAt,
      createdBy: 'self-request'
    });
    DB.notifyAllAdmins(
      'Permintaan Reset Password',
      `${user.name} (${user.email}) meminta reset password. Buat kode reset sekali pakai melalui menu Manajemen Customer.`,
      'notif-admin-reset'
    );
    DB.addLog(user.id, user.email, 'FORGOT_PASSWORD_REQUEST', 'Meminta kode reset password');
  }
  // Always return generic message to avoid leaking account existence and never claim SMTP email was sent
  res.json({
    success: true,
    smtpConfigured: false,
    message: 'Permintaan reset password telah dicatat. Karena pengiriman email otomatis (SMTP) belum dikonfigurasi, silakan hubungi Admin UTM Sport Center untuk mendapatkan kode reset sekali pakai.'
  });
});

app.post('/api/auth/reset-password', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const resetCode = typeof req.body?.resetCode === 'string' ? req.body.resetCode.trim().toUpperCase() : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (!email || !resetCode || !newPassword) {
    return res.status(400).json({ error: 'Email, kode reset, dan password baru wajib diisi.' });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
  }

  const userId = DB.consumePasswordResetRecord(email, (hash) => verifyPassword(resetCode, hash));
  if (!userId) {
    return res.status(400).json({ error: 'Kode reset tidak valid atau sudah kedaluwarsa.' });
  }

  const updated = DB.setUserPasswordHash(userId, hashPassword(newPassword));
  if (!updated) {
    return res.status(404).json({ error: 'Akun tidak ditemukan.' });
  }

  DB.addNotification({
    id: `notif-pwreset-${Date.now()}`,
    userId,
    title: 'Password Berhasil Direset',
    message: 'Password akun Anda telah diperbarui. Silakan login menggunakan password baru Anda.',
    isRead: false,
    createdAt: new Date().toISOString()
  });
  DB.addLog(userId, email, 'RESET_PASSWORD', 'Reset password berhasil menggunakan kode sekali pakai');
  res.json({ success: true, message: 'Password berhasil direset. Silakan login kembali.' });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const caller = req.authUser!;
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
  }
  const raw = DB.getRawUserById(caller.id);
  if (!raw) return res.status(404).json({ error: 'Akun tidak ditemukan.' });

  if (raw.passwordHash && !verifyPassword(currentPassword, raw.passwordHash)) {
    return res.status(401).json({ error: 'Password saat ini tidak sesuai.' });
  }

  DB.setUserPasswordHash(caller.id, hashPassword(newPassword));
  DB.addLog(caller.id, caller.email, 'CHANGE_PASSWORD', 'Mengubah password akun');
  res.json({ success: true, message: 'Password berhasil diperbarui.' });
});

app.post('/api/admin/users/:id/reset-code', requireAdmin, (req: AuthenticatedRequest, res) => {
  const target = DB.getRawUserById(req.params.id);
  if (!target) {
    return res.status(404).json({ error: 'User tidak ditemukan.' });
  }
  if (isAdminRole(target.role) && target.id !== req.authUser!.id) {
    return res.status(403).json({ error: 'Tidak dapat membuat kode reset untuk akun admin lain.' });
  }
  const code = crypto.randomBytes(4).toString('hex').toUpperCase();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  DB.createPasswordResetRecord({
    userId: target.id,
    email: target.email,
    codeHash: hashPassword(code),
    expiresAt,
    createdBy: req.authUser!.email
  });
  DB.addLog(req.authUser!.id, req.authUser!.email, 'GENERATE_RESET_CODE', `Membuat kode reset password untuk ${target.email}`);
  res.json({
    success: true,
    email: target.email,
    resetCode: code,
    expiresAt
  });
});

app.get('/api/users', requireAdmin, (req, res) => {
  DB.ensureMembershipValidity();
  res.json(DB.getUsers());
});

app.put('/api/users/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const targetId = req.params.id;
  const caller = req.authUser!;
  const isAdmin = isAdminRole(caller.role);

  if (!isAdmin && caller.id !== targetId) {
    return res.status(403).json({ error: 'Anda tidak memiliki izin mengubah profil ini.' });
  }

  const existing = DB.getUserById(targetId);
  if (!existing) {
    return res.status(404).json({ error: 'User tidak ditemukan' });
  }

  let nextMembership = existing.membership;
  let nextActivatedAt = existing.membershipActivatedAt;
  let nextExpiresAt = existing.membershipExpiresAt;
  let nextStatus = existing.membershipStatus;

  if (isAdmin && req.body?.membership) {
    nextMembership = req.body.membership;
    if (nextMembership === 'regular') {
      nextStatus = 'nonaktif';
      nextExpiresAt = undefined;
    } else {
      nextStatus = 'aktif';
      if (req.body?.membershipExpiresAt) {
        nextExpiresAt = req.body.membershipExpiresAt;
      } else if (existing.membership !== nextMembership || !existing.membershipExpiresAt) {
        const exp = new Date();
        exp.setDate(exp.getDate() + 30);
        nextExpiresAt = exp.toISOString();
      }
      if (!nextActivatedAt || existing.membership !== nextMembership) {
        nextActivatedAt = new Date().toISOString();
      }
    }
  }

  const payload: UserProfile = isAdmin
    ? {
        ...existing,
        name: typeof req.body?.name === 'string' ? req.body.name.trim() : existing.name,
        phone: typeof req.body?.phone === 'string' ? req.body.phone.trim() : existing.phone,
        photoUrl: typeof req.body?.photoUrl === 'string' ? req.body.photoUrl : existing.photoUrl,
        role: req.body?.role || existing.role,
        status: req.body?.status || existing.status,
        membership: nextMembership,
        membershipStatus: nextStatus,
        ...(nextActivatedAt ? { membershipActivatedAt: nextActivatedAt } : {}),
        ...(nextExpiresAt ? { membershipExpiresAt: nextExpiresAt } : {}),
        points: typeof req.body?.points === 'number' ? Math.max(0, Math.round(req.body.points)) : existing.points
      }
    : {
        ...existing,
        name: typeof req.body?.name === 'string' ? req.body.name.trim() : existing.name,
        phone: typeof req.body?.phone === 'string' ? req.body.phone.trim() : existing.phone,
        photoUrl: typeof req.body?.photoUrl === 'string' ? req.body.photoUrl : existing.photoUrl
      };

  const updated = DB.updateUser(payload);
  if (updated) {
    if (isAdmin && typeof req.body?.points === 'number' && req.body.points !== existing.points) {
      const diff = Math.round(req.body.points) - existing.points;
      DB.addPointTransaction({
        userId: updated.id,
        type: 'adjustment',
        points: diff,
        description: `Penyesuaian poin oleh admin (${caller.email})`,
        applyToBalance: false
      });
    }
    DB.addLog(caller.id, caller.email, 'UPDATE_PROFILE', `Mengupdate profil user ${updated.email}`);
    res.json(updated);
  } else {
    res.status(404).json({ error: 'User tidak ditemukan' });
  }
});

app.delete('/api/users/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
  DB.deleteUser(req.params.id);
  DB.addLog(req.authUser!.id, req.authUser!.email, 'DELETE_USER', `Menghapus user ID: ${req.params.id}`);
  res.json({ success: true });
});

// Reward Settings Endpoints
app.get('/api/reward-settings', (req, res) => {
  res.json(DB.getRewardSettings());
});

app.put('/api/reward-settings', requireAdmin, (req: AuthenticatedRequest, res) => {
  const updated = DB.updateRewardSettings(req.body || {});
  DB.addLog(req.authUser!.id, req.authUser!.email, 'UPDATE_REWARD_SETTINGS', 'Memperbarui aturan poin reward & voucher');
  res.json(updated);
});

// Point Transactions Ledger Endpoints
app.get('/api/points/history', requireAuth, (req: AuthenticatedRequest, res) => {
  const isAdmin = isAdminRole(req.authUser!.role);
  const requestedUserId = typeof req.query.userId === 'string' ? req.query.userId : undefined;
  if (isAdmin) {
    return res.json(DB.getPointTransactions(requestedUserId));
  }
  res.json(DB.getPointTransactions(req.authUser!.id));
});

// Customer Redeemed Vouchers Endpoints
app.get('/api/customer-vouchers', requireAuth, (req: AuthenticatedRequest, res) => {
  const isAdmin = isAdminRole(req.authUser!.role);
  const requestedUserId = typeof req.query.userId === 'string' ? req.query.userId : undefined;
  if (isAdmin) {
    return res.json(DB.getCustomerVouchers(requestedUserId));
  }
  res.json(DB.getCustomerVouchers(req.authUser!.id));
});

// Vouchers Endpoints
app.get('/api/vouchers', (req, res) => {
  res.json(DB.getVouchers());
});

app.post('/api/vouchers', requireAdmin, (req: AuthenticatedRequest, res) => {
  const body = req.body || {};
  const v = DB.createVoucher({
    ...body,
    id: body.id || `v-${Date.now()}`,
    code: String(body.code || '').trim().toUpperCase(),
    usedCount: Number(body.usedCount) || 0,
    minPurchase: Number(body.minPurchase) || 0,
    value: Number(body.value) || 0,
    status: body.status || 'aktif'
  });
  DB.addLog(req.authUser!.id, req.authUser!.email, 'CREATE_VOUCHER', `Membuat voucher baru: ${v.code}`);
  res.status(201).json(v);
});

app.put('/api/vouchers/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
  const v = DB.updateVoucher({ ...req.body, id: req.params.id, code: String(req.body?.code || '').trim().toUpperCase() });
  if (v) {
    DB.addLog(req.authUser!.id, req.authUser!.email, 'UPDATE_VOUCHER', `Mengubah voucher: ${v.code}`);
    res.json(v);
  } else {
    res.status(404).json({ error: 'Voucher gagal diperbarui' });
  }
});

app.delete('/api/vouchers/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
  DB.deleteVoucher(req.params.id);
  DB.addLog(req.authUser!.id, req.authUser!.email, 'DELETE_VOUCHER', `Menghapus voucher dengan ID: ${req.params.id}`);
  res.json({ success: true });
});

app.post('/api/vouchers/:id/redeem', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const result = DB.redeemVoucher(req.authUser!.id, req.params.id);
    res.status(201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Gagal menukar poin.' });
  }
});

// Vouchers Verify (checks both global and customer vouchers with full rules)
app.post('/api/vouchers/verify', (req, res) => {
  try {
    const code = String(req.body?.code || '');
    const amount = Math.max(0, Number(req.body?.amount) || 0);
    const caller = getOptionalAuthUser(req);
    const checked = DB.validateVoucherForAmount(code, caller?.id, amount);
    if (checked.source === 'customer' && checked.customerVoucher) {
      return res.json({
        id: checked.customerVoucher.id,
        code: checked.customerVoucher.code,
        discountType: checked.customerVoucher.discountType,
        value: checked.customerVoucher.value,
        minPurchase: checked.customerVoucher.minPurchase,
        maxDiscount: checked.customerVoucher.maxDiscount,
        description: checked.customerVoucher.description,
        status: 'aktif',
        source: 'customer',
        discountAmount: checked.discountAmount
      });
    }
    res.json({
      ...checked.voucher,
      source: 'global',
      discountAmount: checked.discountAmount
    });
  } catch (err: any) {
    res.status(404).json({ error: err.message || 'Voucher tidak valid atau sudah expired' });
  }
});

// Bookings Endpoints
app.get('/api/bookings', requireAuth, (req: AuthenticatedRequest, res) => {
  const allBookings = DB.getBookings();
  if (isAdminRole(req.authUser!.role)) {
    return res.json(allBookings);
  }
  res.json(allBookings.filter(b => b.userId === req.authUser!.id));
});

app.post('/api/bookings', requireAuth, (req: AuthenticatedRequest, res) => {
  const caller = req.authUser!;
  const isAdmin = isAdminRole(caller.role);
  const bookingPayload = isAdmin
    ? req.body
    : { ...req.body, userId: caller.id, userEmail: caller.email, userName: caller.name };
  try {
    const booking = DB.createBooking(bookingPayload, { enforcePriorityWindow: !isAdmin });
    res.status(201).json(booking);
  } catch (err: any) {
    if (err?.code === 'SLOT_CONFLICT') {
      return res.status(409).json({ error: err.message });
    }
    res.status(400).json({ error: err?.message || 'Gagal membuat booking.' });
  }
});

app.post('/api/bookings/:id/cancel', requireAuth, (req: AuthenticatedRequest, res) => {
  const existing = DB.getBookingById(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Booking tidak ditemukan.' });
  }
  const caller = req.authUser!;
  const isAdmin = isAdminRole(caller.role);
  if (!isAdmin && existing.userId !== caller.id) {
    return res.status(403).json({ error: 'Anda tidak memiliki izin membatalkan booking ini.' });
  }
  if (['booking_selesai', 'selesai'].includes(existing.status)) {
    return res.status(400).json({ error: 'Booking yang sudah selesai tidak dapat dibatalkan.' });
  }
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : undefined;
  const cancelled = DB.cancelBooking(existing.id, caller.name, reason);
  if (!isAdmin) {
    DB.notifyAllAdmins(
      'Booking Dibatalkan Customer',
      `${caller.name} membatalkan booking #${existing.invoiceNumber}.${reason ? ` Alasan: ${reason}` : ''}`,
      'notif-admin-cancel'
    );
  }
  DB.addLog(caller.id, caller.email, 'CANCEL_BOOKING', `Membatalkan booking #${existing.invoiceNumber}`);
  res.json(cancelled);
});

app.put('/api/bookings/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const previousBooking = DB.getBookingById(req.params.id);
  if (!previousBooking) {
    return res.status(404).json({ error: 'Booking tidak ditemukan' });
  }
  const isAdmin = isAdminRole(req.authUser!.role);
  if (!isAdmin && previousBooking.userId !== req.authUser!.id) {
    return res.status(403).json({ error: 'Anda tidak memiliki izin mengubah booking ini.' });
  }
  const previousStatus = previousBooking.status;
  const userAllowedStatuses = new Set(['menunggu_pembayaran', 'pembayaran_dikirim', 'sedang_diverifikasi']);
  const nextPayload: Booking = isAdmin
    ? { ...previousBooking, ...req.body, id: previousBooking.id }
    : {
        ...previousBooking,
        notes: typeof req.body?.notes === 'string' ? req.body.notes : previousBooking.notes,
        paymentProofUrl: typeof req.body?.paymentProofUrl === 'string' ? req.body.paymentProofUrl : previousBooking.paymentProofUrl,
        status: userAllowedStatuses.has(req.body?.status) ? req.body.status : previousBooking.status
      };
  const updated = DB.updateBooking(nextPayload);
  if (updated) {
    const admin = req.authUser!;
    const approvedStatuses = new Set(['dikonfirmasi', 'booking_diproses', 'pembayaran_diterima', 'booking_selesai', 'selesai']);
    const rejectedStatuses = new Set(['ditolak', 'pembayaran_ditolak']);
    const associatedPayment = DB.getPaymentByBookingId(updated.id);

    if (isAdmin && approvedStatuses.has(updated.status)) {
      if (updated.bookingType === 'membership') {
        DB.activateMembershipFromBookingOnce(updated.id);
      } else {
        DB.awardBookingPointsOnce(updated.id);
        updated.details.forEach(det => {
          DB.updateScheduleSlot(det.courtId, det.date, det.timeSlot, 'dipesan');
        });
      }

      if (associatedPayment && associatedPayment.status !== 'pembayaran_diterima' && associatedPayment.status !== 'berhasil') {
        associatedPayment.status = 'pembayaran_diterima';
        delete associatedPayment.rejectionReason;
        DB.updatePayment(associatedPayment);
      }

      const refreshed = DB.getBookingById(updated.id) || updated;

      if (!approvedStatuses.has(previousStatus)) {
        const isFinished = updated.status === 'selesai' || updated.status === 'booking_selesai';
        DB.addBookingStatusHistory({
          id: `history-${Date.now()}`,
          bookingId: updated.id,
          status: updated.status,
          changedBy: admin.name,
          notes: isFinished
            ? 'Admin menandai pesanan selesai.'
            : 'Admin mengonfirmasi pemrosesan pesanan.',
          createdAt: new Date().toISOString()
        });

        DB.addPaymentLog({
          id: `paylog-${Date.now()}`,
          bookingId: updated.id,
          action: isFinished ? 'BOOKING_COMPLETED' : 'BOOKING_CONFIRMED',
          details: `Admin (${admin.email}) mengonfirmasi pesanan #${updated.invoiceNumber}.`,
          operatorName: admin.name,
          createdAt: new Date().toISOString()
        });

        DB.addLog(
          admin.id,
          admin.email,
          isFinished ? 'COMPLETE_BOOKING' : 'CONFIRM_BOOKING',
          `Mengonfirmasi pesanan #${updated.invoiceNumber}`
        );

        DB.addNotification({
          id: `notif-user-confirm-${Date.now()}`,
          userId: updated.userId,
          title: updated.bookingType === 'membership'
            ? 'Membership Dikonfirmasi & Aktif!'
            : 'Pesanan Dikonfirmasi Admin!',
          message: updated.bookingType === 'membership'
            ? `Pembelian membership #${updated.invoiceNumber} telah dikonfirmasi oleh admin. Paket dan benefit Anda kini aktif.`
            : `Pesanan #${updated.invoiceNumber} telah dikonfirmasi oleh admin.${refreshed.pointsAwarded ? ` (+${refreshed.pointsAwarded} poin reward masuk)` : ''} E-Tiket Anda sudah siap dilihat di dashboard.`,
          isRead: false,
          createdAt: new Date().toISOString()
        });

        sendBookingConfirmationNotification(refreshed);
      }
      return res.json(refreshed);
    }

    if (isAdmin && rejectedStatuses.has(updated.status)) {
      DB.releaseBookingVoucherIfUnused(updated);
      if (updated.bookingType !== 'membership') {
        updated.details.forEach(det => {
          DB.updateScheduleSlot(det.courtId, det.date, det.timeSlot, 'tersedia');
        });
      }
      if (associatedPayment && associatedPayment.status !== 'pembayaran_ditolak' && associatedPayment.status !== 'gagal') {
        associatedPayment.status = 'pembayaran_ditolak';
        associatedPayment.rejectionReason = updated.cancelReason || associatedPayment.rejectionReason || 'Pesanan ditolak oleh admin.';
        DB.updatePayment(associatedPayment);
      }
      if (!rejectedStatuses.has(previousStatus)) {
        DB.addBookingStatusHistory({
          id: `history-${Date.now()}`,
          bookingId: updated.id,
          status: updated.status,
          changedBy: admin.name,
          notes: `Pesanan ditolak oleh admin.${updated.cancelReason ? ` Alasan: ${updated.cancelReason}` : ''}`,
          createdAt: new Date().toISOString()
        });
        DB.addPaymentLog({
          id: `paylog-${Date.now()}`,
          bookingId: updated.id,
          action: 'BOOKING_REJECTED',
          details: `Admin (${admin.email}) menolak pesanan #${updated.invoiceNumber}.`,
          operatorName: admin.name,
          createdAt: new Date().toISOString()
        });
        DB.addLog(admin.id, admin.email, 'REJECT_BOOKING', `Menolak pesanan #${updated.invoiceNumber}`);
        DB.addNotification({
          id: `notif-user-reject-${Date.now()}`,
          userId: updated.userId,
          title: 'Pesanan Ditolak Admin',
          message: `Pesanan #${updated.invoiceNumber} ditolak oleh admin.${updated.cancelReason ? ` Alasan: ${updated.cancelReason}.` : ''} Slot jadwal dan voucher terkait telah dikembalikan.`,
          isRead: false,
          createdAt: new Date().toISOString()
        });
      }
      return res.json(DB.getBookingById(updated.id) || updated);
    }

    res.json(DB.getBookingById(updated.id) || updated);
  } else {
    res.status(404).json({ error: 'Booking tidak ditemukan' });
  }
});

// Payments & Logs Endpoints
app.get('/api/payments', requireAuth, (req: AuthenticatedRequest, res) => {
  const payments = DB.getPayments();
  if (isAdminRole(req.authUser!.role)) {
    return res.json(payments);
  }
  const myBookingIds = new Set(DB.getBookings().filter(b => b.userId === req.authUser!.id).map(b => b.id));
  res.json(payments.filter(p => myBookingIds.has(p.bookingId)));
});

app.get('/api/payments/booking/:bookingId', requireAuth, (req: AuthenticatedRequest, res) => {
  const booking = DB.getBookingById(req.params.bookingId);
  if (booking && !isAdminRole(req.authUser!.role) && booking.userId !== req.authUser!.id) {
    return res.status(403).json({ error: 'Akses ditolak.' });
  }
  const payment = DB.getPaymentByBookingId(req.params.bookingId);
  res.json(payment || null);
});

app.get('/api/bookings/history/:bookingId', requireAuth, (req: AuthenticatedRequest, res) => {
  const booking = DB.getBookingById(req.params.bookingId);
  if (booking && !isAdminRole(req.authUser!.role) && booking.userId !== req.authUser!.id) {
    return res.status(403).json({ error: 'Akses ditolak.' });
  }
  res.json(DB.getBookingStatusHistory(req.params.bookingId));
});

app.get('/api/payments/logs', requireAdmin, (req, res) => {
  res.json(DB.getPaymentLogs(req.query.bookingId as string));
});

// Upload Payment Proof Endpoint (PDF/JPG/JPEG/PNG, max 5MB, stored in /uploads/payments/)
app.post('/api/upload-payment', requireAuth, (req, res) => {
  const { fileName, base64Data } = req.body;
  if (!fileName || !base64Data) {
    return res.status(400).json({ error: 'Data upload tidak lengkap' });
  }

  try {
    const fileExt = path.extname(fileName).toLowerCase();
    const allowedExts = ['.jpg', '.jpeg', '.png', '.pdf'];
    if (!allowedExts.includes(fileExt)) {
      return res.status(400).json({ error: 'Format file tidak didukung. Gunakan JPG, JPEG, PNG, atau PDF.' });
    }

    const base64Clean = base64Data.replace(/^data:(image\/\w+|application\/pdf);base64,/, '');
    const buffer = Buffer.from(base64Clean, 'base64');

    // Max 5 MB validation
    if (buffer.length > 5 * 1024 * 1024) {
      return res.status(400).json({ error: 'Ukuran file maksimal adalah 5 MB.' });
    }

    const paymentsDir = path.resolve(process.cwd(), 'uploads', 'payments');
    if (!fs.existsSync(paymentsDir)) {
      fs.mkdirSync(paymentsDir, { recursive: true });
    }

    // Unique filename with timestamp
    const uniqueFileName = `pay-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}${fileExt}`;
    const filePath = resolveSafeUploadPath(paymentsDir, uniqueFileName);
    if (!filePath) {
      return res.status(400).json({ error: 'Nama file tidak valid.' });
    }

    fs.writeFileSync(filePath, buffer);
    
    const fileUrl = `/uploads/payments/${uniqueFileName}`;
    res.status(201).json({ url: fileUrl });
  } catch (err: any) {
    res.status(500).json({ error: `Gagal mengupload bukti pembayaran: ${err.message}` });
  }
});

// Submit payment (supports initial upload and re-upload after rejection)
app.post('/api/payments', requireAuth, (req: AuthenticatedRequest, res) => {
  const paymentData = req.body || {};
  const targetBooking = DB.getBookingById(paymentData.bookingId);
  if (!targetBooking) {
    return res.status(404).json({ error: 'Booking tidak ditemukan.' });
  }
  if (!isAdminRole(req.authUser!.role) && targetBooking.userId !== req.authUser!.id) {
    return res.status(403).json({ error: 'Akses ditolak.' });
  }
  if (!paymentData.paymentProofUrl) {
    return res.status(400).json({ error: 'Bukti pembayaran wajib diunggah.' });
  }

  // Never trust client status: always force 'sedang_diverifikasi'
  const payment = DB.createPayment({
    id: `pay-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    bookingId: targetBooking.id,
    senderName: String(paymentData.senderName || req.authUser!.name).trim(),
    senderBank: String(paymentData.senderBank || '').trim(),
    paymentMethod: String(paymentData.paymentMethod || targetBooking.paymentMethod).trim(),
    amountTransfer: Number(paymentData.amountTransfer) || targetBooking.finalAmount,
    transferDate: String(paymentData.transferDate || new Date().toISOString().split('T')[0]),
    transferTime: String(paymentData.transferTime || new Date().toTimeString().slice(0, 5)),
    paymentProofUrl: String(paymentData.paymentProofUrl),
    notes: typeof paymentData.notes === 'string' ? paymentData.notes : '',
    status: 'sedang_diverifikasi',
    createdAt: new Date().toISOString()
  });

  // Update booking status to 'sedang_diverifikasi'
  const booking = DB.getBookingById(payment.bookingId);
  if (booking) {
    booking.status = 'sedang_diverifikasi';
    booking.paymentProofUrl = payment.paymentProofUrl;
    DB.updateBooking(booking);

    // Re-lock slots if re-uploaded after rejection
    if (booking.bookingType !== 'membership') {
      booking.details.forEach(det => {
        DB.updateScheduleSlot(det.courtId, det.date, det.timeSlot, 'dipesan');
      });
    }

    // Notify ALL admins
    DB.notifyAllAdmins(
      'Bukti Pembayaran Masuk!',
      `${payment.senderName} mengunggah bukti pembayaran untuk #${booking.invoiceNumber} (Rp ${payment.amountTransfer.toLocaleString('id-ID')}).`,
      'notif-admin-pay'
    );

    // Notify customer
    DB.addNotification({
      id: `notif-user-pay-${Date.now()}`,
      userId: booking.userId,
      title: 'Bukti Pembayaran Dikirim',
      message: `Bukti pembayaran untuk #${booking.invoiceNumber} berhasil dikirim dan menunggu verifikasi admin.`,
      isRead: false,
      createdAt: new Date().toISOString()
    });
  }

  res.status(201).json(payment);
});

// Verify payment (Approve/Reject)
app.post('/api/payments/verify', requireAdmin, (req: AuthenticatedRequest, res) => {
  const { bookingId, status, rejectionReason } = req.body;
  const admin = req.authUser!;

  const booking = DB.getBookingById(bookingId);
  if (!booking) {
    return res.status(404).json({ error: 'Booking tidak ditemukan' });
  }

  const payment = DB.getPaymentByBookingId(bookingId);

  if (status === 'pembayaran_diterima') {
    booking.status = 'booking_diproses';
    DB.updateBooking(booking);

    if (booking.bookingType !== 'membership') {
      booking.details.forEach(det => {
        DB.updateScheduleSlot(det.courtId, det.date, det.timeSlot, 'dipesan');
      });
    }

    // Idempotent activation or points awarding
    if (booking.bookingType === 'membership') {
      DB.activateMembershipFromBookingOnce(booking.id);
    } else {
      DB.awardBookingPointsOnce(booking.id);
    }

    if (payment) {
      payment.status = 'pembayaran_diterima';
      delete payment.rejectionReason;
      DB.updatePayment(payment);
    }

    DB.addBookingStatusHistory({
      id: `history-${Date.now()}`,
      bookingId,
      status: 'booking_diproses',
      changedBy: admin.name,
      notes: 'Pembayaran berhasil diverifikasi. Booking diproses dan dikonfirmasi.',
      createdAt: new Date().toISOString()
    });

    DB.addPaymentLog({
      id: `paylog-${Date.now()}`,
      bookingId,
      action: 'PAYMENT_APPROVED',
      details: `Admin (${admin.email}) menyetujui pembayaran dan mengonfirmasi pesanan.`,
      operatorName: admin.name,
      createdAt: new Date().toISOString()
    });

    DB.addLog(admin.id, admin.email, 'VERIFY_PAYMENT_APPROVE', `Menerima pembayaran booking #${booking.invoiceNumber}`);

    const refreshed = DB.getBookingById(bookingId) || booking;
    DB.addNotification({
      id: `notif-user-approved-${Date.now()}`,
      userId: booking.userId,
      title: 'Pembayaran Diterima!',
      message: `Pembayaran #${booking.invoiceNumber} telah diverifikasi oleh admin. Booking Anda dikonfirmasi${refreshed.pointsAwarded ? ` (+${refreshed.pointsAwarded} poin reward masuk)` : ''}!`,
      isRead: false,
      createdAt: new Date().toISOString()
    });

    sendBookingConfirmationNotification(refreshed);
    res.json({ success: true, booking: refreshed, payment });
  } else if (status === 'pembayaran_ditolak') {
    const cleanReason = (typeof rejectionReason === 'string' && rejectionReason.trim())
      ? rejectionReason.trim()
      : 'Bukti tidak jelas atau nominal tidak sesuai';

    booking.status = 'pembayaran_ditolak';
    DB.updateBooking(booking);

    if (booking.bookingType !== 'membership') {
      booking.details.forEach(det => {
        DB.updateScheduleSlot(det.courtId, det.date, det.timeSlot, 'tersedia');
      });
    }

    // Restore voucher if unused so customer isn't penalized
    DB.releaseBookingVoucherIfUnused(booking);

    if (payment) {
      payment.status = 'pembayaran_ditolak';
      payment.rejectionReason = cleanReason;
      DB.updatePayment(payment);
    }

    DB.addBookingStatusHistory({
      id: `history-${Date.now()}`,
      bookingId,
      status: 'pembayaran_ditolak',
      changedBy: admin.name,
      notes: `Pembayaran ditolak. Alasan: ${cleanReason}`,
      createdAt: new Date().toISOString()
    });

    DB.addPaymentLog({
      id: `paylog-${Date.now()}`,
      bookingId,
      action: 'PAYMENT_REJECTED',
      details: `Admin (${admin.email}) menolak pembayaran. Alasan: ${cleanReason}`,
      operatorName: admin.name,
      createdAt: new Date().toISOString()
    });

    DB.addLog(admin.id, admin.email, 'VERIFY_PAYMENT_REJECT', `Menolak pembayaran booking #${booking.invoiceNumber}. Alasan: ${cleanReason}`);

    DB.addNotification({
      id: `notif-user-rejected-${Date.now()}`,
      userId: booking.userId,
      title: 'Pembayaran Ditolak',
      message: `Pembayaran #${booking.invoiceNumber} ditolak. Alasan: ${cleanReason}. Silakan unggah ulang bukti pembayaran yang valid.`,
      isRead: false,
      createdAt: new Date().toISOString()
    });

    res.json({ success: true, booking: DB.getBookingById(bookingId) || booking, payment });
  } else {
    res.status(400).json({ error: 'Status tidak valid' });
  }
});

// Content API - GALLERY
app.get('/api/gallery', (req, res) => res.json(DB.getGallery()));
app.post('/api/gallery', requireAdmin, (req, res) => {
  const item = DB.createGalleryItem(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'CREATE_GALLERY', `Menambah galeri foto: ${item.title}`);
  res.status(201).json(item);
});
app.put('/api/gallery/:id', requireAdmin, (req, res) => {
  const item = DB.updateGalleryItem(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'UPDATE_GALLERY', `Mengubah galeri foto: ${req.body.title}`);
  res.json(item);
});
app.delete('/api/gallery/:id', requireAdmin, (req, res) => {
  DB.deleteGalleryItem(req.params.id);
  DB.addLog('admin', 'admin@utmsport.com', 'DELETE_GALLERY', `Menghapus galeri foto ID: ${req.params.id}`);
  res.json({ success: true });
});

// Content API - FAQs
app.get('/api/faqs', (req, res) => res.json(DB.getFAQ()));
app.post('/api/faqs', requireAdmin, (req, res) => {
  const item = DB.createFAQ(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'CREATE_FAQ', `Menambah FAQ: ${item.question}`);
  res.status(201).json(item);
});
app.put('/api/faqs/:id', requireAdmin, (req, res) => {
  const item = DB.updateFAQ(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'UPDATE_FAQ', `Mengubah FAQ: ${req.body.question}`);
  res.json(item);
});
app.delete('/api/faqs/:id', requireAdmin, (req, res) => {
  DB.deleteFAQ(req.params.id);
  DB.addLog('admin', 'admin@utmsport.com', 'DELETE_FAQ', `Menghapus FAQ ID: ${req.params.id}`);
  res.json({ success: true });
});

// Content API - ARTICLES
app.get('/api/articles', (req, res) => res.json(DB.getArticles()));
app.post('/api/articles', requireAdmin, (req, res) => {
  const item = DB.createArticle(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'CREATE_ARTICLE', `Menambah artikel berita: ${item.title}`);
  res.status(201).json(item);
});
app.put('/api/articles/:id', requireAdmin, (req, res) => {
  const item = DB.updateArticle(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'UPDATE_ARTICLE', `Mengubah artikel berita: ${req.body.title}`);
  res.json(item);
});
app.delete('/api/articles/:id', requireAdmin, (req, res) => {
  DB.deleteArticle(req.params.id);
  DB.addLog('admin', 'admin@utmsport.com', 'DELETE_ARTICLE', `Menghapus artikel ID: ${req.params.id}`);
  res.json({ success: true });
});

// Content API - PROMOS
app.get('/api/promos', (req, res) => res.json(DB.getPromos()));
app.post('/api/promos', requireAdmin, (req, res) => {
  const item = DB.createPromo(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'CREATE_PROMO', `Menambah promo banner: ${item.title}`);
  res.status(201).json(item);
});
app.put('/api/promos/:id', requireAdmin, (req, res) => {
  const item = DB.updatePromo(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'UPDATE_PROMO', `Mengubah promo banner: ${req.body.title}`);
  res.json(item);
});
app.delete('/api/promos/:id', requireAdmin, (req, res) => {
  DB.deletePromo(req.params.id);
  DB.addLog('admin', 'admin@utmsport.com', 'DELETE_PROMO', `Menghapus promo ID: ${req.params.id}`);
  res.json({ success: true });
});

// Content API - TOURNAMENTS
app.get('/api/tournaments', (req, res) => res.json(DB.getTournaments()));
app.post('/api/tournaments', requireAdmin, (req, res) => {
  const item = DB.createTournament(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'CREATE_TOURNAMENT', `Menambah turnamen: ${item.name}`);
  res.status(201).json(item);
});
app.put('/api/tournaments/:id', requireAdmin, (req, res) => {
  const item = DB.updateTournament(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'UPDATE_TOURNAMENT', `Mengubah turnamen: ${req.body.name}`);
  res.json(item);
});
app.delete('/api/tournaments/:id', requireAdmin, (req, res) => {
  DB.deleteTournament(req.params.id);
  DB.addLog('admin', 'admin@utmsport.com', 'DELETE_TOURNAMENT', `Menghapus turnamen ID: ${req.params.id}`);
  res.json({ success: true });
});

// Content API - EVENTS
app.get('/api/events', (req, res) => res.json(DB.getEvents()));
app.post('/api/events', requireAdmin, (req, res) => {
  const item = DB.createEvent(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'CREATE_EVENT', `Menambah event olahraga: ${item.name}`);
  res.status(201).json(item);
});
app.put('/api/events/:id', requireAdmin, (req, res) => {
  const item = DB.updateEvent(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'UPDATE_EVENT', `Mengubah event olahraga: ${req.body.name}`);
  res.json(item);
});
app.delete('/api/events/:id', requireAdmin, (req, res) => {
  DB.deleteEvent(req.params.id);
  DB.addLog('admin', 'admin@utmsport.com', 'DELETE_EVENT', `Menghapus event ID: ${req.params.id}`);
  res.json({ success: true });
});

// Content API - SPONSORS
app.get('/api/sponsors', (req, res) => res.json(DB.getSponsors()));
app.post('/api/sponsors', requireAdmin, (req, res) => {
  const item = DB.createSponsor(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'CREATE_SPONSOR', `Menambah sponsor logo: ${item.name}`);
  res.status(201).json(item);
});
app.put('/api/sponsors/:id', requireAdmin, (req, res) => {
  const item = DB.updateSponsor(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'UPDATE_SPONSOR', `Mengubah sponsor logo: ${req.body.name}`);
  res.json(item);
});
app.delete('/api/sponsors/:id', requireAdmin, (req, res) => {
  DB.deleteSponsor(req.params.id);
  DB.addLog('admin', 'admin@utmsport.com', 'DELETE_SPONSOR', `Menghapus sponsor ID: ${req.params.id}`);
  res.json({ success: true });
});

// Content API - FACILITIES
app.get('/api/facilities', (req, res) => res.json(DB.getFacilities()));
app.post('/api/facilities', requireAdmin, (req, res) => {
  const item = DB.createFacility(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'CREATE_FACILITY', `Menambah fasilitas: ${item.name}`);
  res.status(201).json(item);
});
app.put('/api/facilities/:id', requireAdmin, (req, res) => {
  const item = DB.updateFacility(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'UPDATE_FACILITY', `Mengubah fasilitas: ${req.body.name}`);
  res.json(item);
});
app.delete('/api/facilities/:id', requireAdmin, (req, res) => {
  DB.deleteFacility(req.params.id);
  DB.addLog('admin', 'admin@utmsport.com', 'DELETE_FACILITY', `Menghapus fasilitas ID: ${req.params.id}`);
  res.json({ success: true });
});

// Content API - TESTIMONIALS
app.get('/api/testimonials', (req, res) => res.json(DB.getTestimonials()));
app.post('/api/testimonials', requireAdmin, (req, res) => {
  const item = DB.createTestimonial(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'CREATE_TESTIMONIAL', `Menambah testimoni: ${item.name}`);
  res.status(201).json(item);
});
app.put('/api/testimonials/:id', requireAdmin, (req, res) => {
  const item = DB.updateTestimonial(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'UPDATE_TESTIMONIAL', `Mengubah testimoni: ${req.body.name}`);
  res.json(item);
});
app.delete('/api/testimonials/:id', requireAdmin, (req, res) => {
  DB.deleteTestimonial(req.params.id);
  DB.addLog('admin', 'admin@utmsport.com', 'DELETE_TESTIMONIAL', `Menghapus testimoni ID: ${req.params.id}`);
  res.json({ success: true });
});

// Content API - MENUS
app.get('/api/menus', (req, res) => res.json(DB.getMenus()));
app.post('/api/menus', requireAdmin, (req, res) => {
  const item = DB.createMenu(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'CREATE_MENU', `Menambah menu navigasi: ${item.label}`);
  res.status(201).json(item);
});
app.put('/api/menus/:id', requireAdmin, (req, res) => {
  const item = DB.updateMenu(req.body);
  DB.addLog('admin', 'admin@utmsport.com', 'UPDATE_MENU', `Mengubah menu navigasi: ${req.body.label}`);
  res.json(item);
});
app.delete('/api/menus/:id', requireAdmin, (req, res) => {
  DB.deleteMenu(req.params.id);
  DB.addLog('admin', 'admin@utmsport.com', 'DELETE_MENU', `Menghapus menu navigasi ID: ${req.params.id}`);
  res.json({ success: true });
});

// RESTORE DATABASE
app.post('/api/database/restore', requireAdmin, (req, res) => {
  const result = DB.restoreDatabase(req.body);
  if (result.success) {
    DB.addLog('admin', 'admin@utmsport.com', 'RESTORE_DATABASE', 'Melakukan restore database dari file cadangan.');
    res.json({ success: true });
  } else {
    res.status(400).json({ error: result.error });
  }
});

// Reviews
app.get('/api/reviews', (req, res) => {
  res.json(DB.getReviews(req.query.courtId as string));
});

app.post('/api/reviews', requireAuth, (req: AuthenticatedRequest, res) => {
  const review = DB.createReview({ ...req.body, userId: req.authUser!.id });
  res.status(201).json(review);
});

// Chat Endpoints
app.get('/api/chats', requireAuth, (req: AuthenticatedRequest, res) => {
  const allChats = DB.getChats();
  if (isAdminRole(req.authUser!.role)) {
    return res.json(allChats);
  }
  const uid = req.authUser!.id;
  res.json(allChats.filter(c => c.senderId === uid || c.receiverId === uid));
});

app.post('/api/chats', requireAuth, (req: AuthenticatedRequest, res) => {
  const caller = req.authUser!;
  const isAdmin = isAdminRole(caller.role);
  const msg = String(req.body?.message || '').trim();
  if (!msg) {
    return res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
  }
  const receiverId = isAdmin ? String(req.body?.receiverId || '').trim() : 'admin';
  if (isAdmin && !receiverId) {
    return res.status(400).json({ error: 'Penerima pesan wajib dipilih.' });
  }
  const chat = DB.addChatMessage({
    id: `chat-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    senderId: isAdmin ? 'admin' : caller.id,
    senderName: isAdmin ? `${caller.name} (Admin)` : caller.name,
    receiverId,
    message: msg,
    createdAt: new Date().toISOString(),
    isRead: false
  });
  if (isAdmin) {
    DB.addNotification({
      id: `notif-chat-${Date.now()}`,
      userId: receiverId,
      title: 'Pesan Baru dari Admin',
      message: msg.length > 80 ? `${msg.slice(0, 80)}...` : msg,
      isRead: false,
      createdAt: new Date().toISOString()
    });
  } else {
    DB.notifyAllAdmins(
      'Pesan Live Chat Baru',
      `${caller.name}: ${msg.length > 80 ? `${msg.slice(0, 80)}...` : msg}`,
      'notif-admin-chat'
    );
  }
  res.status(201).json(chat);
});

// Notifications
app.get('/api/notifications/:userId', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isAdminRole(req.authUser!.role) && req.params.userId !== req.authUser!.id) {
    return res.status(403).json({ error: 'Akses ditolak.' });
  }
  DB.checkExpiringSoonNotifications(req.params.userId);
  res.json(DB.getNotifications(req.params.userId));
});

app.post('/api/notifications/read/:userId', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isAdminRole(req.authUser!.role) && req.params.userId !== req.authUser!.id) {
    return res.status(403).json({ error: 'Akses ditolak.' });
  }
  DB.markNotificationsRead(req.params.userId);
  res.json({ success: true });
});

// Audit Logs
app.get('/api/logs', requireAdmin, (req, res) => {
  res.json(DB.getLogs());
});

// Serve uploaded images statically
app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));

// File Upload Endpoint
app.post('/api/upload', requireAuth, (req, res) => {
  const { fileName, base64Data } = req.body;
  if (!fileName || !base64Data) {
    return res.status(400).json({ error: 'Data upload tidak lengkap' });
  }

  try {
    const allowedExts = ['.jpg', '.jpeg', '.png', '.webp'];
    const fileExt = path.extname(fileName).toLowerCase();
    if (!allowedExts.includes(fileExt)) {
      return res.status(400).json({ error: 'Format gambar tidak didukung. Gunakan JPG, JPEG, PNG, atau WEBP.' });
    }

    const uploadsDir = path.resolve(process.cwd(), 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    const base64Clean = base64Data.replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(base64Clean, 'base64');
    if (buffer.length > 5 * 1024 * 1024) {
      return res.status(400).json({ error: 'Ukuran gambar maksimal adalah 5 MB.' });
    }

    const uniqueFileName = `upload-${Date.now()}${fileExt}`;
    const filePath = resolveSafeUploadPath(uploadsDir, uniqueFileName);
    if (!filePath) {
      return res.status(400).json({ error: 'Nama file tidak valid.' });
    }

    fs.writeFileSync(filePath, buffer);
    
    const fileUrl = `/uploads/${uniqueFileName}`;
    res.status(201).json({ url: fileUrl });
  } catch (err: any) {
    res.status(500).json({ error: `Gagal mengupload gambar: ${err.message}` });
  }
});

// SQL Database Backup Download Endpoint
app.get('/api/database/backup', requireAdmin, (req, res) => {
  const sqlDump = DB.generateSQLDump();
  res.setHeader('Content-Type', 'text/plain');
  res.setHeader('Content-Disposition', 'attachment; filename=utm_sport_center.sql');
  res.send(sqlDump);
});

// ====================================================================
// Serve Frontend & Vite Development Engine
// ====================================================================

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server UTM Sport Center running on http://localhost:${PORT}`);
    console.log(`- Database persisted in data/db.json`);
    console.log(`- SQL database export available at /api/database/backup`);
  });
}

startServer();
