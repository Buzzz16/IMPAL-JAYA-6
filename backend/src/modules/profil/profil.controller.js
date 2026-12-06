/**
 * ============================================================================
 * MODUL BACKEND: KELOLA PROFIL PENGGUNA (UC-11 SKPL-1000)
 * File: backend/src/modules/profil/profil.controller.js
 * ============================================================================
 */

import { query, withTransaction } from '../../config/db.js';
import {
  invalidateFeedCache,
  mapSupabaseRowToReport,
} from '../komunitas/komunitas.controller.js';
import { invalidateAdminAuthCache } from '../../middleware/authMiddleware.js';
import { serverCache, ONE_HOUR_MS } from '../../utils/serverCache.js';

function sanitizeAvatarInput(raw) {
  if (raw === null || raw === '') return '';
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export async function getProfil(req, res) {
  const idAkun = req.user?.id_akun;
  if (!idAkun) {
    return res.status(200).json({ profil_user: null });
  }

  const profileCacheKey = `profil:${idAkun}`;
  const cachedProfile = serverCache.get(profileCacheKey);
  if (cachedProfile) {
    res.locals.dbLog = 'Profil pengguna dari cache (0 B egress)';
    return res.status(200).json({ profil_user: cachedProfile });
  }

  try {
    const result = await query(
      `SELECT a.id_akun, a.nama_lengkap, a.email, a.role,
              u.lokasi_default, u.latitude, u.longitude, u.kategori_rentan, u.foto_profil,
              u.username, u.umur, u.peringatan_aqi_100
       FROM akun a
       LEFT JOIN users u ON a.id_akun = u.id_akun
       WHERE a.id_akun = $1`,
      [idAkun]
    );

    if (result && result.rows.length > 0) {
      const row = result.rows[0];
      const formattedProfile = {
        ...row,
        username: row.username || `@${(row.email || 'pengguna').split('@')[0]}`,
        umur: row.umur != null ? row.umur : 25,
        peringatan_aqi_100: row.peringatan_aqi_100 ?? false,
        lokasi_default: row.lokasi_default || 'Samarinda',
        kategori_rentan: row.kategori_rentan || 'Umum',
        foto_profil: row.foto_profil || '',
      };
      serverCache.set(profileCacheKey, formattedProfile, ONE_HOUR_MS);
      res.locals.dbLog = 'Data profil pengguna dimuat dari Supabase (disimpan ke cache 1 jam)';
      return res.status(200).json({ profil_user: formattedProfile });
    }
    return res.status(404).json({ message: 'Profil pengguna tidak ditemukan di database.' });
  } catch (err) {
    console.error('[Profil getProfil Error]:', err.message);
    return res.status(500).json({ message: 'Gagal memuat profil pengguna.' });
  }
}

export async function getMyReports(req, res) {
  const idAkun = req.user?.id_akun;
  if (!idAkun) {
    return res.status(401).json({ message: 'Silakan login terlebih dahulu.' });
  }

  try {
    const result = await query(
      `SELECT p.id_post, p.id_user, p.judul_post, p.isi_konten,
              COALESCE(NULLIF(p.media_lampiran, ''), l.url_foto_bukti) AS photo_url,
              COALESCE(p.jumlah_like, 0) AS likes_count,
              COALESCE(p.liked_by, '{}') AS liked_by,
              p.status_moderasi, p.created_at,
              l.id_laporan, l.nomor_tiket, l.kategori_polusi, l.deskripsi_kejadian,
              l.alamat_lokasi, l.latitude, l.longitude, l.status_verifikasi,
              COALESCE(a.nama_lengkap, 'Pengguna PoluSee') AS nama_lengkap,
              u.username,
              u.foto_profil,
              (
                SELECT COALESCE(
                  json_agg(
                    json_build_object(
                      'id', CONCAT('c-', kp.id_komentar),
                      'id_komentar', kp.id_komentar,
                      'name', COALESCE(a_comm.nama_lengkap, kp.nama_pengguna, 'Pengguna PoluSee'),
                      'author', COALESCE(a_comm.nama_lengkap, kp.nama_pengguna, 'Pengguna PoluSee'),
                      'text', kp.isi_komentar,
                      'isi', kp.isi_komentar,
                      'created_at', kp.created_at,
                      'time', TO_CHAR(kp.created_at, 'DD/MM/YYYY HH24:MI')
                    ) ORDER BY kp.created_at ASC
                  ),
                  '[]'::json
                )
                FROM komentar_post kp
                LEFT JOIN akun a_comm ON kp.id_user = a_comm.id_akun
                WHERE kp.id_post = p.id_post
              ) AS comments
       FROM post_komunitas p
       LEFT JOIN laporan_polusi l ON p.id_post = l.id_post
       LEFT JOIN akun a ON p.id_user = a.id_akun
       LEFT JOIN users u ON p.id_user = u.id_akun
       WHERE p.id_user = $1 AND p.status_moderasi != 'DIHAPUS'
       ORDER BY p.created_at DESC
       LIMIT 100`,
      [idAkun]
    );

    const reports = (result?.rows || []).map((row) => mapSupabaseRowToReport(row, idAkun));
    res.locals.dbLog = `Dimuat ${reports.length} laporan milik pengguna`;
    return res.status(200).json({ reports });
  } catch (err) {
    console.error('[Profil getMyReports Error]:', err.message);
    return res.status(500).json({ message: 'Gagal memuat daftar laporan Anda.' });
  }
}

export async function updateProfil(req, res) {
  const idAkun = req.user?.id_akun;
  if (!idAkun) {
    return res.status(401).json({ message: 'Silakan login terlebih dahulu untuk memperbarui profil.' });
  }
  const {
    nama_lengkap,
    nama,
    lokasi_default,
    latitude,
    longitude,
    kategori_rentan,
    foto_profil,
    username,
    umur,
    peringatan_aqi_100,
  } = req.body || {};

  const namaBaru = String(nama_lengkap || nama || '').trim();
  if (namaBaru.length > 100) {
    return res.status(400).json({ message: 'Nama lengkap maksimal 100 karakter.' });
  }

  const umurProvided = umur !== undefined && umur !== null && umur !== '';
  let umurVal = 25;
  if (umurProvided) {
    const parsedUmur = Number(umur);
    if (!Number.isInteger(parsedUmur) || parsedUmur < 1 || parsedUmur > 120) {
      return res.status(400).json({ message: 'Umur harus berupa bilangan bulat antara 1 hingga 120.' });
    }
    umurVal = parsedUmur;
  }

  const fotoProvided = foto_profil !== undefined;
  let fotoVal = null;
  if (fotoProvided) {
    const sanitized = sanitizeAvatarInput(foto_profil);
    if (sanitized === null) {
      return res.status(400).json({ message: 'Format foto profil tidak valid.' });
    }
    fotoVal = sanitized || null;
  }

  const lokasiProvided = lokasi_default !== undefined;
  const lokasiVal =
    lokasiProvided && String(lokasi_default).trim()
      ? String(lokasi_default).trim().slice(0, 100)
      : 'Samarinda';

  const kategoriProvided = kategori_rentan !== undefined;
  const kategoriVal =
    kategoriProvided && String(kategori_rentan).trim()
      ? String(kategori_rentan).trim().slice(0, 50)
      : 'Umum';

  const usernameProvided = username !== undefined;
  const usernameVal =
    usernameProvided && String(username).trim()
      ? (String(username).trim().startsWith('@')
          ? String(username).trim()
          : `@${String(username).trim()}`
        ).slice(0, 60)
      : null;

  const alertProvided = peringatan_aqi_100 !== undefined;
  const alertVal = alertProvided ? Boolean(peringatan_aqi_100) : true;

  const latProvided = latitude != null && !Number.isNaN(Number(latitude));
  const latVal = latProvided ? Number(latitude) : null;

  const lngProvided = longitude != null && !Number.isNaN(Number(longitude));
  const lngVal = lngProvided ? Number(longitude) : null;

  try {
    const updatedRow = await withTransaction(async (txQuery) => {
      if (namaBaru) {
        await txQuery(
          'UPDATE akun SET nama_lengkap = $1, updated_at = CURRENT_TIMESTAMP WHERE id_akun = $2',
          [namaBaru, idAkun]
        );
      }

      await txQuery(
        `INSERT INTO users (
           id_akun, lokasi_default, latitude, longitude, kategori_rentan,
           foto_profil, username, umur, peringatan_aqi_100
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id_akun) DO UPDATE
         SET lokasi_default = CASE WHEN $10 THEN EXCLUDED.lokasi_default ELSE users.lokasi_default END,
             latitude = CASE WHEN $11 THEN EXCLUDED.latitude ELSE users.latitude END,
             longitude = CASE WHEN $12 THEN EXCLUDED.longitude ELSE users.longitude END,
             kategori_rentan = CASE WHEN $13 THEN EXCLUDED.kategori_rentan ELSE users.kategori_rentan END,
             foto_profil = CASE WHEN $14 THEN EXCLUDED.foto_profil ELSE users.foto_profil END,
             username = CASE WHEN $15 THEN EXCLUDED.username ELSE users.username END,
             umur = CASE WHEN $16 THEN EXCLUDED.umur ELSE users.umur END,
             peringatan_aqi_100 = CASE WHEN $17 THEN EXCLUDED.peringatan_aqi_100 ELSE users.peringatan_aqi_100 END`,
        [
          idAkun,
          lokasiVal,
          latVal,
          lngVal,
          kategoriVal,
          fotoVal,
          usernameVal,
          umurVal,
          alertVal,
          lokasiProvided,
          latProvided,
          lngProvided,
          kategoriProvided,
          fotoProvided,
          usernameProvided,
          umurProvided,
          alertProvided,
        ]
      );

      const checkRes = await txQuery(
        `SELECT a.id_akun, a.nama_lengkap, a.email, a.role,
                u.lokasi_default, u.latitude, u.longitude, u.kategori_rentan, u.foto_profil,
                u.username, u.umur, u.peringatan_aqi_100
         FROM akun a
         LEFT JOIN users u ON a.id_akun = u.id_akun
         WHERE a.id_akun = $1`,
        [idAkun]
      );
      return checkRes?.rows?.[0] || {};
    });

    if (namaBaru || fotoProvided) {
      invalidateFeedCache();
      invalidateAdminAuthCache(idAkun);
    }

    const formattedUpdated = {
      ...updatedRow,
      username: updatedRow.username || `@${(updatedRow.email || 'pengguna').split('@')[0]}`,
      umur: updatedRow.umur != null ? updatedRow.umur : 25,
      peringatan_aqi_100: updatedRow.peringatan_aqi_100 ?? false,
      foto_profil: updatedRow.foto_profil || '',
    };
    serverCache.set(`profil:${idAkun}`, formattedUpdated, ONE_HOUR_MS);
    res.locals.dbLog = 'Data profil pengguna diperbarui di Supabase';

    return res.status(200).json({
      message: 'Profil berhasil diperbarui.',
      profil_user: formattedUpdated,
    });
  } catch (err) {
    console.error('[Profil updateProfil Error]:', err.message);
    return res.status(500).json({ message: 'Gagal memperbarui profil.' });
  }
}
