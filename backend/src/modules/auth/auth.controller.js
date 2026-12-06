/**
 * ============================================================================
 * MODUL BACKEND: AUTENTIKASI (LOGIN, REGISTRASI OTP, GOOGLE OAUTH, RESET SANDI)
 * File: backend/src/modules/auth/auth.controller.js
 * ============================================================================
 */

import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query, withTransaction } from '../../config/db.js';
import { getJwtSecret, getJwtExpiresIn, getGoogleClientId } from '../../config/security.js';
import { invalidateAdminAuthCache } from '../../middleware/authMiddleware.js';
import { sendOtpEmail } from '../../services/emailService.js';

// Pelacakan batas percobaan & single-use OTP (mencegah brute-force & replay 10 menit)
const MAX_OTP_ATTEMPTS = 5;
const OTP_TTL_MS = 10 * 60 * 1000;
const otpAttempts = new Map(); // jti -> { count, expiresAt }
const consumedOtpJtis = new Map(); // jti -> expiresAt

function pruneOtpMaps() {
  const now = Date.now();
  for (const [k, v] of otpAttempts.entries()) {
    if (now >= v.expiresAt) otpAttempts.delete(k);
  }
  for (const [k, exp] of consumedOtpJtis.entries()) {
    if (now >= exp) consumedOtpJtis.delete(k);
  }
}

function hashOtp(email, otpCode, purpose) {
  return crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${String(email).trim().toLowerCase()}:${purpose}:${String(otpCode).trim()}`)
    .digest('hex');
}

function verifyOtpToken({ email, otp_code, otp_token, expectedPurpose }) {
  if (!otp_code || !otp_token) {
    return { ok: false, status: 400, message: 'Kode verifikasi (OTP) wajib diisi.' };
  }
  pruneOtpMaps();

  let decoded;
  try {
    decoded = jwt.verify(String(otp_token), getJwtSecret());
  } catch {
    return {
      ok: false,
      status: 400,
      message: 'Kode verifikasi sudah kedaluwarsa (lebih dari 10 menit). Silakan kirim ulang kode.',
    };
  }

  const jti = String(decoded.jti || '');
  if (!jti || consumedOtpJtis.has(jti)) {
    return {
      ok: false,
      status: 400,
      message: 'Kode verifikasi sudah pernah digunakan. Silakan kirim kode baru.',
    };
  }

  const attemptEntry = otpAttempts.get(jti);
  if (attemptEntry && attemptEntry.count >= MAX_OTP_ATTEMPTS) {
    return {
      ok: false,
      status: 429,
      message: 'Terlalu banyak percobaan kode OTP salah. Silakan kirim ulang kode baru.',
    };
  }

  const cleanEmail = String(email).trim().toLowerCase();
  if (decoded.purpose !== expectedPurpose || decoded.email !== cleanEmail) {
    return { ok: false, status: 400, message: 'Token verifikasi tidak sesuai dengan email Anda.' };
  }

  const expectedHash = hashOtp(cleanEmail, otp_code, expectedPurpose);
  const actualBuf = Buffer.from(String(decoded.otpHash || ''), 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');

  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    const nextCount = (attemptEntry?.count || 0) + 1;
    otpAttempts.set(jti, {
      count: nextCount,
      expiresAt: decoded.exp ? decoded.exp * 1000 : Date.now() + OTP_TTL_MS,
    });
    const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextCount);
    return {
      ok: false,
      status: 400,
      message:
        remaining > 0
          ? `Kode verifikasi salah. Sisa percobaan: ${remaining}x.`
          : 'Batas percobaan OTP tercapai. Silakan kirim ulang kode baru.',
    };
  }

  return {
    ok: true,
    jti,
    expMs: decoded.exp ? decoded.exp * 1000 : Date.now() + OTP_TTL_MS,
  };
}

function consumeOtpJti(jti, expMs) {
  if (!jti) return;
  consumedOtpJtis.set(jti, expMs || Date.now() + OTP_TTL_MS);
  otpAttempts.delete(jti);
}

function signAuthToken(account) {
  const userRole = account.role || 'USER';
  return jwt.sign(
    {
      id_akun: account.id_akun,
      email: account.email,
      nama_lengkap: account.nama_lengkap || '',
      role: userRole,
    },
    getJwtSecret(),
    { expiresIn: getJwtExpiresIn() }
  );
}

function buildProfilResponse(account) {
  const userRole = account.role || 'USER';
  return {
    id_akun: account.id_akun,
    nama_lengkap: account.nama_lengkap,
    username: account.username || `@${(account.email || 'pengguna').split('@')[0]}`,
    email: account.email,
    role: userRole,
    umur: account.umur != null ? account.umur : 25,
    lokasi_default: account.lokasi_default || 'Samarinda',
    kategori_rentan: account.kategori_rentan || 'Umum',
    peringatan_aqi_100: account.peringatan_aqi_100 ?? false,
    foto_profil: account.foto_profil || '',
  };
}

// ============================================================================
// KIRIM KODE OTP 6 DIGIT KE EMAIL (UNTUK REGISTRASI MANUAL & RESET PASSWORD)
// ============================================================================
export async function sendOtp(req, res) {
  try {
    const { email, purpose = 'register' } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ message: 'Format alamat email tidak valid.' });
    }
    if (!['register', 'reset'].includes(purpose)) {
      return res.status(400).json({ message: 'Tujuan verifikasi tidak valid.' });
    }

    const existing = await query(
      'SELECT id_akun, status_aktif FROM akun WHERE LOWER(TRIM(email)) = $1 LIMIT 1',
      [cleanEmail]
    );
    const existingRow = existing?.rows?.[0] || null;
    const exists = Boolean(existingRow);

    if (purpose === 'register' && exists) {
      return res
        .status(409)
        .json({ message: 'Email sudah terdaftar. Silakan masuk atau gunakan email lain.' });
    }
    if (purpose === 'reset' && !exists) {
      return res
        .status(404)
        .json({ message: 'Akun dengan email tersebut tidak ditemukan.' });
    }
    if (purpose === 'reset' && existingRow?.status_aktif === false) {
      return res
        .status(403)
        .json({ message: 'Akun ini sedang dinonaktifkan. Hubungi Admin untuk bantuan.' });
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));
    await sendOtpEmail(cleanEmail, otpCode, purpose);

    const jti = crypto.randomUUID();
    const otpToken = jwt.sign(
      {
        jti,
        email: cleanEmail,
        purpose,
        otpHash: hashOtp(cleanEmail, otpCode, purpose),
      },
      getJwtSecret(),
      { expiresIn: '10m' }
    );

    return res.status(200).json({
      success: true,
      otp_token: otpToken,
      message: `Kode verifikasi 6 digit telah dikirim ke ${cleanEmail}. Periksa inbox atau folder spam Anda.`,
    });
  } catch (err) {
    console.error('[Auth sendOtp Error]:', err.message);
    return res.status(500).json({
      message: 'Gagal mengirim kode verifikasi ke email. Silakan coba lagi.',
    });
  }
}

// ============================================================================
// GOOGLE OAUTH SIGN-IN (VERIFIKASI ID TOKEN GOOGLE)
// ============================================================================
export async function googleAuth(req, res) {
  try {
    const { credential } = req.body || {};
    if (!credential || typeof credential !== 'string') {
      return res.status(400).json({ message: 'Token Google tidak ditemukan.' });
    }

    const expectedClientId = getGoogleClientId();
    if (!expectedClientId) {
      return res.status(503).json({
        message: 'Layanan login Google belum dikonfigurasi pada server (GOOGLE_CLIENT_ID kosong).',
      });
    }

    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    if (!verifyRes.ok) {
      return res.status(401).json({ message: 'Token Google tidak valid atau telah kedaluwarsa.' });
    }

    const payload = await verifyRes.json();
    if (payload.aud !== expectedClientId) {
      return res.status(401).json({ message: 'Google Client ID tidak cocok.' });
    }
    if (payload.email_verified !== 'true' && payload.email_verified !== true) {
      return res.status(401).json({ message: 'Email akun Google Anda belum terverifikasi.' });
    }

    const cleanEmail = String(payload.email || '').trim().toLowerCase();
    const googleName = String(payload.name || cleanEmail.split('@')[0]).trim();
    const googlePicture = String(payload.picture || '').trim();

    const result = await query(
      `SELECT a.*, u.lokasi_default, u.latitude, u.longitude, u.kategori_rentan, u.foto_profil,
              u.username, u.umur, u.peringatan_aqi_100
       FROM akun a
       LEFT JOIN users u ON a.id_akun = u.id_akun
       WHERE LOWER(TRIM(a.email)) = $1
       LIMIT 1`,
      [cleanEmail]
    );

    if (result && result.rows.length > 0) {
      const account = result.rows[0];
      if (account.status_aktif === false) {
        return res.status(403).json({
          message: 'Akun Anda sedang dinonaktifkan. Silakan hubungi Admin.',
        });
      }
      const userRole = account.role || 'USER';
      const token = signAuthToken(account);
      return res.status(200).json({
        needsProfile: false,
        token,
        role: userRole,
        profil: buildProfilResponse(account),
      });
    }

    // User Google baru: kembalikan token sementara agar frontend menampilkan form Lengkapi Profil
    const googleSignupToken = jwt.sign(
      {
        purpose: 'google_signup',
        email: cleanEmail,
        name: googleName,
        picture: googlePicture,
      },
      getJwtSecret(),
      { expiresIn: '15m' }
    );

    return res.status(200).json({
      needsProfile: true,
      google_signup_token: googleSignupToken,
      googleUser: {
        email: cleanEmail,
        name: googleName,
        picture: googlePicture,
      },
    });
  } catch (err) {
    console.error('[Auth googleAuth Error]:', err.message);
    return res.status(500).json({
      message: 'Gagal memverifikasi akun Google.',
    });
  }
}

// ============================================================================
// LENGKAPI PROFIL UNTUK PENGGUNA BARU GOOGLE AUTH
// ============================================================================
export async function completeGoogleSignup(req, res) {
  try {
    const {
      google_signup_token,
      nama,
      lokasi_default = 'Samarinda',
      kategori_rentan = 'Umum',
      umur = 25,
    } = req.body || {};

    if (!google_signup_token) {
      return res
        .status(400)
        .json({ message: 'Sesi pendaftaran Google tidak ditemukan. Silakan ulangi login Google.' });
    }

    let decoded;
    try {
      decoded = jwt.verify(String(google_signup_token), getJwtSecret());
      if (decoded.purpose !== 'google_signup' || !decoded.email) {
        throw new Error('Invalid token');
      }
    } catch {
      return res
        .status(401)
        .json({ message: 'Sesi pendaftaran Google sudah kedaluwarsa. Silakan klik Masuk dengan Google lagi.' });
    }

    const cleanEmail = String(decoded.email).trim().toLowerCase();
    const finalName = String(nama || decoded.name || cleanEmail.split('@')[0]).trim().slice(0, 100);
    const finalPicture = String(decoded.picture || '').trim();
    const parsedUmur = Number(umur);
    const finalUmur =
      Number.isInteger(parsedUmur) && parsedUmur > 0 && parsedUmur <= 120 ? parsedUmur : 25;

    if (!finalName) {
      return res.status(400).json({ message: 'Nama lengkap wajib diisi.' });
    }

    const existing = await query(
      'SELECT id_akun FROM akun WHERE LOWER(TRIM(email)) = $1 LIMIT 1',
      [cleanEmail]
    );
    if (existing && existing.rows.length > 0) {
      return res
        .status(409)
        .json({ message: 'Akun dengan email Google ini sudah terdaftar. Silakan langsung masuk.' });
    }

    const randomPass = crypto.randomBytes(24).toString('hex');
    const passwordHash = await bcrypt.hash(randomPass, 10);
    const defaultUsername = `@${cleanEmail.split('@')[0]}`.slice(0, 60);
    const safeLocation = String(lokasi_default || 'Samarinda').trim().slice(0, 100) || 'Samarinda';
    const safeGroup = String(kategori_rentan || 'Umum').trim().slice(0, 50) || 'Umum';

    const createdAkun = await withTransaction(async (txQuery) => {
      const insertAkun = await txQuery(
        `INSERT INTO akun (nama_lengkap, email, password_hash, role, status_aktif)
         VALUES ($1, $2, $3, 'USER', TRUE)
         RETURNING id_akun, nama_lengkap, email, role`,
        [finalName, cleanEmail, passwordHash]
      );
      const akunRow = insertAkun.rows[0];

      await txQuery(
        `INSERT INTO users (id_akun, lokasi_default, kategori_rentan, foto_profil, username, umur, peringatan_aqi_100)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE)`,
        [akunRow.id_akun, safeLocation, safeGroup, finalPicture || null, defaultUsername, finalUmur]
      );

      return akunRow;
    });

    const token = signAuthToken(createdAkun);
    const userObj = {
      id_akun: createdAkun.id_akun,
      nama_lengkap: createdAkun.nama_lengkap,
      username: defaultUsername,
      email: createdAkun.email,
      role: 'USER',
      umur: finalUmur,
      lokasi_default: safeLocation,
      kategori_rentan: safeGroup,
      peringatan_aqi_100: true,
      foto_profil: finalPicture,
    };

    return res.status(201).json({
      token,
      role: 'USER',
      profil: userObj,
      user: userObj,
    });
  } catch (err) {
    console.error('[Auth completeGoogleSignup Error]:', err.message);
    return res.status(500).json({
      message: 'Gagal menyelesaikan pendaftaran akun Google.',
    });
  }
}

// UC-01: Login Sistem (User & Admin — tanpa OTP)
export async function login(req, res) {
  try {
    const { email, password } = req.body || {};
    if (!email || !password || typeof password !== 'string') {
      return res.status(400).json({ message: 'Email dan kata sandi wajib diisi.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    let account = null;

    try {
      const result = await query(
        `SELECT a.*, u.lokasi_default, u.latitude, u.longitude, u.kategori_rentan, u.foto_profil,
                u.username, u.umur, u.peringatan_aqi_100
         FROM akun a
         LEFT JOIN users u ON a.id_akun = u.id_akun
         WHERE LOWER(TRIM(a.email)) = $1
         LIMIT 1`,
        [cleanEmail]
      );
      if (result && result.rows.length > 0) {
        account = result.rows[0];
      }
    } catch (err) {
      console.error('[Auth login DB Error]:', err.message);
      return res.status(500).json({ message: 'Gagal terhubung ke database.' });
    }

    let isPasswordValid = false;
    if (account?.password_hash) {
      try {
        isPasswordValid = await bcrypt.compare(password, account.password_hash);
      } catch {
        isPasswordValid = false;
      }
    }

    // Pesan generik untuk mencegah account enumeration
    if (!account || !isPasswordValid) {
      return res.status(401).json({
        message: 'Email atau kata sandi salah. Silakan periksa kembali dan coba lagi.',
      });
    }

    if (account.status_aktif === false) {
      return res.status(403).json({
        message: 'Akun Anda sedang dinonaktifkan. Silakan hubungi Admin.',
      });
    }

    const userRole = account.role || 'USER';
    const token = signAuthToken(account);

    return res.status(200).json({
      token,
      role: userRole,
      profil: buildProfilResponse(account),
    });
  } catch (err) {
    console.error('[Auth login Error]:', err.message);
    return res.status(500).json({ message: 'Gagal memproses login.' });
  }
}

// UC-02: Registrasi Akun Baru Manual (Wajib Verifikasi OTP Email)
export async function register(req, res) {
  try {
    const { nama, email, password, konfirmasi, lokasi_default, otp_code, otp_token } = req.body || {};
    const cleanName = typeof nama === 'string' ? nama.trim() : '';
    const cleanPassword = typeof password === 'string' ? password : '';

    if (!cleanName || !email || !cleanPassword) {
      return res
        .status(400)
        .json({ message: 'Nama lengkap, email, dan kata sandi wajib diisi.' });
    }
    if (cleanName.length > 100) {
      return res.status(400).json({ message: 'Nama lengkap maksimal 100 karakter.' });
    }
    if (cleanPassword.length < 6) {
      return res.status(400).json({ message: 'Kata sandi minimal 6 karakter.' });
    }
    if (konfirmasi !== undefined && cleanPassword !== String(konfirmasi)) {
      return res
        .status(400)
        .json({ message: 'Konfirmasi kata sandi belum cocok.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ message: 'Format alamat email tidak valid.' });
    }

    // Wajib verifikasi OTP email sebelum akun dibuat
    const otpCheck = verifyOtpToken({
      email: cleanEmail,
      otp_code,
      otp_token,
      expectedPurpose: 'register',
    });
    if (!otpCheck.ok) {
      return res.status(otpCheck.status).json({ message: otpCheck.message });
    }

    const check = await query('SELECT id_akun FROM akun WHERE LOWER(TRIM(email)) = $1 LIMIT 1', [
      cleanEmail,
    ]);
    if (check && check.rows.length > 0) {
      return res
        .status(409)
        .json({ message: 'Email sudah terdaftar. Silakan login atau gunakan email lain.' });
    }

    const passwordHash = await bcrypt.hash(cleanPassword, 10);
    const defaultUsername = `@${cleanEmail.split('@')[0]}`.slice(0, 60);
    const safeLocation = String(lokasi_default || 'Samarinda').trim().slice(0, 100) || 'Samarinda';

    const createdAkun = await withTransaction(async (txQuery) => {
      const insertAkun = await txQuery(
        `INSERT INTO akun (nama_lengkap, email, password_hash, role, status_aktif)
         VALUES ($1, $2, $3, 'USER', TRUE)
         RETURNING id_akun, nama_lengkap, email, role`,
        [cleanName, cleanEmail, passwordHash]
      );
      const akunRow = insertAkun.rows[0];

      await txQuery(
        `INSERT INTO users (id_akun, lokasi_default, kategori_rentan, username, umur, peringatan_aqi_100)
         VALUES ($1, $2, 'Umum', $3, 25, TRUE)`,
        [akunRow.id_akun, safeLocation, defaultUsername]
      );

      return akunRow;
    });

    // Tandai OTP sudah terpakai agar tidak dapat di-replay
    consumeOtpJti(otpCheck.jti, otpCheck.expMs);

    const token = signAuthToken(createdAkun);
    const userObj = {
      id_akun: createdAkun.id_akun,
      nama_lengkap: createdAkun.nama_lengkap,
      username: defaultUsername,
      email: createdAkun.email,
      role: 'USER',
      umur: 25,
      lokasi_default: safeLocation,
      kategori_rentan: 'Umum',
      peringatan_aqi_100: true,
      foto_profil: '',
    };

    return res.status(201).json({
      token,
      role: 'USER',
      profil: userObj,
      user: userObj,
    });
  } catch (err) {
    console.error('[Auth register Error]:', err.message);
    return res.status(500).json({ message: 'Gagal melakukan registrasi akun.' });
  }
}

// UC-03: Lupa Kata Sandi & Atur Ulang Sandi (Wajib Verifikasi OTP Email Aktif)
export async function forgotPassword(req, res) {
  try {
    const { email, password, newPassword, confirmPassword, otp_code, otp_token } = req.body || {};
    const targetPassword = String(newPassword ?? password ?? '').trim();

    if (!email) {
      return res.status(400).json({ message: 'Email terdaftar wajib diisi.' });
    }
    if (!targetPassword) {
      return res.status(400).json({ message: 'Kata sandi baru wajib diisi.' });
    }
    if (confirmPassword !== undefined && targetPassword !== String(confirmPassword).trim()) {
      return res.status(400).json({ message: 'Konfirmasi kata sandi tidak cocok.' });
    }
    if (targetPassword.length < 6) {
      return res.status(400).json({ message: 'Kata sandi baru minimal 6 karakter.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();

    // Wajib verifikasi OTP dari email aktif sebelum mengganti password
    const otpCheck = verifyOtpToken({
      email: cleanEmail,
      otp_code,
      otp_token,
      expectedPurpose: 'reset',
    });
    if (!otpCheck.ok) {
      return res.status(otpCheck.status).json({ message: otpCheck.message });
    }

    const result = await query(
      `SELECT a.id_akun, a.email, a.password_hash, a.status_aktif
       FROM akun a
       WHERE LOWER(TRIM(a.email)) = $1
       LIMIT 1`,
      [cleanEmail]
    );

    if (!result || result.rows.length === 0) {
      return res.status(404).json({ message: 'Akun dengan email tersebut tidak ditemukan.' });
    }

    const account = result.rows[0];
    if (account.status_aktif === false) {
      return res.status(403).json({
        message: 'Akun Anda sedang dinonaktifkan. Silakan hubungi Admin.',
      });
    }

    if (account.password_hash) {
      const isSamePassword = await bcrypt.compare(targetPassword, account.password_hash);
      if (isSamePassword) {
        return res.status(400).json({
          message: 'Kata sandi baru tidak boleh sama dengan kata sandi sebelumnya.',
        });
      }
    }

    const passwordHash = await bcrypt.hash(targetPassword, 10);

    await query(
      `UPDATE akun SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id_akun = $2`,
      [passwordHash, account.id_akun]
    );

    // Tandai OTP sudah terpakai (single-use) & segarkan cache auth akun
    consumeOtpJti(otpCheck.jti, otpCheck.expMs);
    invalidateAdminAuthCache(account.id_akun);

    return res.status(200).json({
      success: true,
      message: 'Kata sandi berhasil diperbarui! Silakan masuk dengan kata sandi baru Anda.',
    });
  } catch (err) {
    console.error('[Auth forgotPassword Error]:', err.message);
    return res.status(500).json({
      message: 'Gagal mengatur ulang kata sandi.',
    });
  }
}
