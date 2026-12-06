/**
 * ============================================================================
 * MIDDLEWARE OTENTIKASI JWT & OTORISASI ROLE (USER / ADMIN / DEVELOPER)
 * File: backend/src/middleware/authMiddleware.js
 * Mengacu pada: NFR-03 & UC-01 SKPL-1000 Revisi C
 * ============================================================================
 */

import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { getJwtSecret } from '../config/security.js';

// Cache singkat (60 detik) untuk validasi status_aktif, role, & nama akun di DB
const AUTH_ACCOUNT_CACHE_TTL_MS = 60 * 1000;
const authAccountCache = new Map();

async function resolveActiveAccount(idAkun) {
  if (!idAkun) return null;
  const key = String(idAkun);
  const now = Date.now();
  const cached = authAccountCache.get(key);
  if (cached && now < cached.expiresAt) {
    return cached.account;
  }

  if (authAccountCache.size > 1000) {
    for (const [k, v] of authAccountCache.entries()) {
      if (now >= v.expiresAt) authAccountCache.delete(k);
    }
  }

  const res = await query(
    `SELECT a.id_akun, a.nama_lengkap, a.email, a.role, a.status_aktif,
            u.foto_profil, u.username
     FROM akun a
     LEFT JOIN users u ON a.id_akun = u.id_akun
     WHERE a.id_akun = $1
     LIMIT 1`,
    [key]
  );
  const account = res?.rows?.[0] || null;
  authAccountCache.set(key, {
    account,
    expiresAt: now + AUTH_ACCOUNT_CACHE_TTL_MS,
  });
  return account;
}

export function invalidateAdminAuthCache(idAkun) {
  if (!idAkun) {
    authAccountCache.clear();
    return;
  }
  authAccountCache.delete(String(idAkun));
}

export async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Token autentikasi tidak ditemukan.' });
  }

  const token = authHeader.split(' ')[1];
  let decoded;
  try {
    decoded = jwt.verify(token, getJwtSecret());
  } catch {
    return res.status(401).json({ message: 'Sesi tidak valid atau telah berakhir.' });
  }

  try {
    const account = await resolveActiveAccount(decoded.id_akun);
    if (!account) {
      return res.status(401).json({ message: 'Akun tidak ditemukan atau sesi tidak valid.' });
    }
    if (account.status_aktif === false) {
      return res.status(403).json({ message: 'Akun Anda sedang dinonaktifkan. Hubungi Admin.' });
    }

    req.user = {
      ...decoded,
      id_akun: account.id_akun,
      email: account.email,
      nama_lengkap: account.nama_lengkap,
      username: account.username || '',
      role: account.role,
      foto_profil: account.foto_profil || '',
      status_aktif: true,
    };
    return next();
  } catch (err) {
    console.error('[AuthMiddleware Error]:', err.message);
    return res.status(500).json({ message: 'Gagal memverifikasi status akun.' });
  }
}

export async function optionalToken(req, _res, next) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const decoded = jwt.verify(authHeader.split(' ')[1], getJwtSecret());
      const account = await resolveActiveAccount(decoded.id_akun);
      if (account && account.status_aktif !== false) {
        req.user = {
          ...decoded,
          id_akun: account.id_akun,
          email: account.email,
          nama_lengkap: account.nama_lengkap,
          username: account.username || '',
          role: account.role,
          foto_profil: account.foto_profil || '',
          status_aktif: true,
        };
      } else {
        req.user = null;
      }
    } catch {
      req.user = null;
    }
  }
  return next();
}

export function requireAdmin(req, res, next) {
  if (!req.user || String(req.user.role || '').toUpperCase() !== 'ADMIN') {
    return res.status(403).json({ message: 'Akses ditolak. Hanya untuk Admin.' });
  }
  return next();
}

export function extractTokenFromRequest(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.split(' ')[1];
  }
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)polusee_dev_token=([^;]+)/);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return null;
    }
  }
  return null;
}

export async function verifyDeveloperToken(req) {
  const token = extractTokenFromRequest(req);
  if (!token) return { ok: false, status: 401, message: 'Autentikasi Developer diperlukan.' };
  let decoded;
  try {
    decoded = jwt.verify(token, getJwtSecret());
  } catch {
    return { ok: false, status: 401, message: 'Sesi Developer tidak valid atau telah berakhir.' };
  }

  try {
    const account = await resolveActiveAccount(decoded.id_akun);
    if (!account || account.status_aktif === false) {
      return { ok: false, status: 403, message: 'Akun Developer tidak aktif atau tidak ditemukan.' };
    }
    if (String(account.role || '').toUpperCase() !== 'DEVELOPER') {
      return { ok: false, status: 403, message: 'Akses ditolak. Khusus role DEVELOPER.' };
    }
    return {
      ok: true,
      user: {
        ...decoded,
        id_akun: account.id_akun,
        email: account.email,
        nama_lengkap: account.nama_lengkap,
        role: account.role,
      },
    };
  } catch (err) {
    console.error('[DevAuth Error]:', err.message);
    return { ok: false, status: 500, message: 'Gagal memverifikasi akun Developer.' };
  }
}

export async function requireDeveloper(req, res, next) {
  const check = await verifyDeveloperToken(req);
  if (!check.ok) {
    return res.status(check.status).json({ message: check.message });
  }
  req.user = check.user;
  return next();
}
