/**
 * ============================================================================
 * MODUL BACKEND: ADMIN PANEL & MODERASI SISTEM (UC-12, UC-13, UC-14, UC-15)
 * File: backend/src/modules/admin/admin.controller.js
 * ============================================================================
 */

import { query } from '../../config/db.js';
import {
  getLiveIQAirData,
  getLiveCityStations,
  hitungKategoriAQI,
  getIQAirQuotaStatus,
} from '../../services/iqairService.js';
import {
  invalidateFeedCache,
  removePostFromFeedCache,
} from '../komunitas/komunitas.controller.js';
import { invalidateEdukasiCache } from '../edukasi/edukasi.controller.js';
import {
  getAllRekomendasiRules,
  invalidateRekomendasiCache,
} from '../rekomendasi/rekomendasi.controller.js';
import { serverCache, ONE_HOUR_MS } from '../../utils/serverCache.js';

// UC-12: Monitor & Validasi Data AQI (Integrasi API Eksternal IQAir)
export async function getMonitoringAQI(req, res) {
  return getMonitorDataAQI(req, res);
}
export async function getMonitorDataAQI(req, res) {
  const lokasi = req.query.lokasi || 'Samarinda';
  const start = Date.now();

  try {
    const forceRefresh = req.query.refresh === 'true' || req.query.refresh === '1';
    const live = await getLiveIQAirData(lokasi, null, null, { forceRefresh });
    const latency = Date.now() - start;
    const quota = getIQAirQuotaStatus();

    return res.status(200).json({
      lokasi: live.city,
      provinsi: live.state,
      nilai_aqi: live.aqi,
      kategori: live.category,
      pm25: live.pollutants.pm25,
      pm10: live.pollutants.pm10,
      cuaca: live.weather,
      status_sinkronisasi:
        quota.exhausted
          ? 'KUOTA HABIS'
          : live.source === 'IQAIR_LIVE_API'
            ? 'ONLINE / LIVE'
            : 'FALLBACK DATABASE',
      terakhir_disinkronkan: live.timestamp,
      latency_ms: live.apiLatencyMs ?? latency,
      source: live.source,
      quota,
      stasiun_tersedia: await getLiveCityStations(lokasi),
    });
  } catch (err) {
    console.error('[Admin Monitor AQI Error]:', err.message);
    return res.status(500).json({
      message: 'Gagal menghubungi server sensor eksternal untuk pemantauan data AQI.',
    });
  }
}

// UC-12: Sinkronisasi / Kalibrasi Data AQI Secara Manual oleh Admin
export async function simpanDataAQI(req, res) {
  return sinkronisasiDataAQI(req, res);
}
export async function sinkronisasiDataAQI(req, res) {
  const {
    nama_lokasi = 'Samarinda',
    latitude = -0.5022,
    longitude = 117.1536,
    nilai_aqi,
    pm25 = 0,
    pm10 = 0,
  } = req.body;

  const aqiNum = Number(nilai_aqi);
  if (!nama_lokasi || Number.isNaN(aqiNum) || aqiNum < 0 || aqiNum > 500) {
    return res
      .status(400)
      .json({ message: 'Format atau rentang nilai data AQI tidak valid (0 - 500).' });
  }

  const kategori = hitungKategoriAQI(aqiNum);
  try {
    const insertRes = await query(
      `INSERT INTO data_aqi (nama_lokasi, latitude, longitude, nilai_aqi, kategori_level, pm25, pm10)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [nama_lokasi, latitude, longitude, aqiNum, kategori, pm25, pm10]
    );
    if (insertRes && insertRes.rows.length > 0) {
      return res.status(201).json({
        message: 'Data AQI berhasil disimpan ke Supabase',
        data: insertRes.rows[0],
      });
    }
  } catch (err) {
    console.error('[Admin Sync AQI Error]:', err.message);
    return res.status(500).json({
      message: 'Gagal menyimpan data AQI ke database.',
    });
  }

  return res.status(201).json({
    message: 'Data AQI berhasil disimpan',
    data: {
      nama_lokasi,
      nilai_aqi: aqiNum,
      kategori_level: kategori,
      pm25,
      pm10,
      waktu_ukur: new Date().toISOString(),
    },
  });
}

// UC-13: Kelola Rekomendasi Kesehatan (GET)
export async function getDaftarRekomendasiAdmin(_req, res) {
  try {
    const { rows, fromCache } = await getAllRekomendasiRules();
    res.locals.dbLog = fromCache
      ? 'Aturan rekomendasi dari cache (0 B egress)'
      : `Dimuat ${rows.length} aturan rekomendasi`;
    return res.status(200).json({ list_rekomendasi: rows });
  } catch (err) {
    console.error('[Admin Get Rekomendasi Error]:', err.message);
    return res.status(500).json({
      message: 'Gagal memuat aturan rekomendasi.',
    });
  }
}

// UC-13: Kelola Rekomendasi Kesehatan (PUT)
export async function updateRekomendasiAdmin(req, res) {
  const { id } = req.params;
  const {
    batas_bawah_aqi,
    batas_atas_aqi,
    saran_aktivitas_luar,
    saran_perlindungan_diri,
    saran_kelompok_rentan,
  } = req.body;

  if (
    batas_bawah_aqi === undefined ||
    batas_atas_aqi === undefined ||
    !saran_aktivitas_luar ||
    !saran_perlindungan_diri
  ) {
    return res
      .status(400)
      .json({ message: 'Rentang nilai AQI dan saran rekomendasi wajib diisi lengkap.' });
  }

  try {
    await query(
      `UPDATE rekomendasi_kesehatan
       SET batas_bawah_aqi = $1, batas_atas_aqi = $2, saran_aktivitas_luar = $3,
           saran_perlindungan_diri = $4, saran_kelompok_rentan = $5, updated_at = CURRENT_TIMESTAMP
       WHERE id_rekomendasi = $6`,
      [
        batas_bawah_aqi,
        batas_atas_aqi,
        saran_aktivitas_luar,
        saran_perlindungan_diri,
        saran_kelompok_rentan || null,
        id,
      ]
    );
    invalidateRekomendasiCache();
    return res.status(200).json({
      message: 'Rekomendasi kesehatan berhasil diperbarui di Supabase',
    });
  } catch (err) {
    console.error('[Admin Update Rekomendasi Error]:', err.message);
    return res.status(500).json({
      message: 'Gagal memperbarui rekomendasi.',
    });
  }
}

const ADMIN_MODERASI_KEY = 'admin:moderasi';
const ADMIN_EDUKASI_KEY = 'admin:edukasi';

function invalidateModerasiCache() {
  serverCache.del(ADMIN_MODERASI_KEY);
}

// UC-14: Moderasi Konten Komunitas (GET) — Aggressive 1-Hour Cache
export async function getAntreanModerasi(_req, res) {
  try {
    const cached = serverCache.get(ADMIN_MODERASI_KEY);
    if (cached) {
      res.locals.dbLog = `Moderasi dari cache (${cached.length} laporan, 0 B egress)`;
      return res.status(200).json({
        daftar_moderasi: cached,
        reports: cached,
      });
    }

    const result = await query(
      `SELECT p.id_post, p.judul_post, p.isi_konten, p.jumlah_like, p.status_moderasi, p.created_at,
              COALESCE(NULLIF(p.media_lampiran, ''), l.url_foto_bukti) AS photo_url,
              l.id_laporan, l.nomor_tiket, l.kategori_polusi, l.alamat_lokasi, l.status_verifikasi,
              COALESCE(a.nama_lengkap, 'Pengguna PoluSee') AS nama_lengkap
       FROM post_komunitas p
       LEFT JOIN laporan_polusi l ON p.id_post = l.id_post
       LEFT JOIN akun a ON p.id_user = a.id_akun
       ORDER BY p.created_at DESC
       LIMIT 25`
    );
    const reports = (result?.rows || []).map((r) => ({
      id: `post-${r.id_post}`,
      id_post: r.id_post,
      ticket: r.nomor_tiket || `#TKT-${r.id_post}`,
      author: r.nama_lengkap || 'Pengguna PoluSee',
      caption: r.isi_konten || r.judul_post,
      condition: r.kategori_polusi || 'normal',
      area: r.alamat_lokasi || 'Samarinda',
      city: r.alamat_lokasi
        ? r.alamat_lokasi.split(',').pop()?.trim() || 'Samarinda'
        : 'Samarinda',
      status: r.status_verifikasi || 'TERVERIFIKASI',
      likes: r.jumlah_like || 0,
      photo: r.photo_url || '',
      image: r.photo_url || '',
      date: r.created_at,
      time: new Date(r.created_at).toLocaleDateString('id-ID'),
    }));
    serverCache.set(ADMIN_MODERASI_KEY, reports, ONE_HOUR_MS);
    return res.status(200).json({ daftar_moderasi: reports, reports });
  } catch (err) {
    console.error('[Admin Get Moderasi Error]:', err.message);
    return res.status(500).json({
      message: 'Gagal memuat antrean moderasi.',
    });
  }
}

// UC-14: Moderasi Konten Komunitas (PATCH)
export async function updateStatusModerasi(req, res) {
  const { id } = req.params;
  const { status, catatan } = req.body;

  const allowedStatuses = ['AKTIF', 'DISEMBUNYIKAN', 'DIHAPUS', 'PENDING', 'TERVERIFIKASI', 'DITOLAK'];
  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({ message: 'Status moderasi tidak valid.' });
  }

  if ((status === 'DITOLAK' || status === 'DIHAPUS') && (!catatan || !catatan.trim())) {
    return res
      .status(400)
      .json({ message: 'Catatan alasan wajib diisi untuk penolakan atau penghapusan konten.' });
  }

  let targetPostId = null;
  const cleanStr = String(id || '').trim();
  const matchNum = cleanStr.replace(/^post-/, '').replace(/^rep-/, '');
  if (!Number.isNaN(Number(matchNum)) && Number(matchNum) > 0) {
    targetPostId = Number(matchNum);
  } else {
    try {
      const ticketRes = await query(
        'SELECT id_post FROM laporan_polusi WHERE nomor_tiket = $1',
        [cleanStr]
      );
      if (ticketRes && ticketRes.rows.length > 0) {
        targetPostId = ticketRes.rows[0].id_post;
      }
    } catch (err) {
      console.warn('[Moderasi DB Find Error]:', err.message);
    }
  }

  if (!targetPostId) {
    return res.status(404).json({ message: 'Konten atau laporan yang dimaksud tidak ditemukan.' });
  }

  try {
    if (status === 'DIHAPUS') {
      await query('DELETE FROM post_komunitas WHERE id_post = $1', [targetPostId]);
      removePostFromFeedCache(targetPostId);
    } else if (['AKTIF', 'DISEMBUNYIKAN'].includes(status)) {
      await query('UPDATE post_komunitas SET status_moderasi = $1 WHERE id_post = $2', [
        status,
        targetPostId,
      ]);
      invalidateFeedCache();
    }

    if (['PENDING', 'TERVERIFIKASI', 'DITOLAK'].includes(status)) {
      await query('UPDATE laporan_polusi SET status_verifikasi = $1 WHERE id_post = $2', [
        status,
        targetPostId,
      ]);
      invalidateFeedCache();
    }
    invalidateModerasiCache();
    return res.status(200).json({ message: 'Status moderasi berhasil diperbarui.' });
  } catch (err) {
    console.error('[Moderasi DB Update Error]:', err.message);
    return res.status(500).json({
      message: 'Gagal memperbarui status moderasi.',
    });
  }
}

// UC-14: Hapus Konten Komunitas Permanen (DELETE)
export async function hapusPostModerasi(req, res) {
  const { id } = req.params;
  let targetPostId = null;
  const cleanStr = String(id || '').trim();
  const matchNum = cleanStr.replace(/^post-/, '').replace(/^rep-/, '');
  if (!Number.isNaN(Number(matchNum)) && Number(matchNum) > 0) {
    targetPostId = Number(matchNum);
  } else {
    try {
      const ticketRes = await query(
        'SELECT id_post FROM laporan_polusi WHERE nomor_tiket = $1',
        [cleanStr]
      );
      if (ticketRes && ticketRes.rows.length > 0) {
        targetPostId = ticketRes.rows[0].id_post;
      }
    } catch {}
  }

  try {
    if (targetPostId) {
      await query('DELETE FROM post_komunitas WHERE id_post = $1', [targetPostId]);
      removePostFromFeedCache(targetPostId);
    }
    invalidateModerasiCache();
    return res.status(200).json({ message: 'Konten berhasil dihapus permanen dari Supabase.' });
  } catch (err) {
    console.error('[Hapus Post DB Error]:', err.message);
    return res.status(500).json({
      message: 'Gagal menghapus konten.',
    });
  }
}

// UC-15: Bagikan Dan Ubah Konten Edukasi (Aggressive 1-Hour Cache)
export async function getDaftarEdukasiAdmin(_req, res) {
  try {
    const cached = serverCache.get(ADMIN_EDUKASI_KEY);
    if (cached) {
      res.locals.dbLog = `Admin edukasi dari cache (${cached.length} materi, 0 B egress)`;
      return res.status(200).json({ list_edukasi: cached });
    }
    const result = await query(
      `SELECT id_konten, judul_konten, kategori_topik, isi_materi, media_url, status_publikasi, id_admin, published_at
       FROM konten_edukasi
       ORDER BY published_at DESC
       LIMIT 30`
    );
    const rows = result?.rows || [];
    serverCache.set(ADMIN_EDUKASI_KEY, rows, ONE_HOUR_MS);
    return res.status(200).json({ list_edukasi: rows });
  } catch (err) {
    console.error('[Admin Get Edukasi Error]:', err.message);
    return res.status(500).json({
      message: 'Gagal memuat daftar edukasi.',
    });
  }
}

export async function simpanAtauUbahEdukasiAdmin(req, res) {
  const {
    id,
    id_konten,
    judul,
    title,
    topic,
    kategori,
    isi_materi,
    sections,
    media_url,
    cover,
    status_publikasi = 'PUBLISHED',
  } = req.body;

  const articleTitle = judul || title || '';
  const articleTopic = kategori || topic || 'Kenali udara';
  const articleBody = isi_materi || (Array.isArray(sections) ? sections.join('\n\n') : '');
  const articleCover = media_url || cover || '';

  if (!articleTitle || !articleBody) {
    return res.status(400).json({ message: 'Judul dan isi materi edukasi wajib diisi.' });
  }

  let articleId = id || id_konten;
  const numId = Number(articleId);

  try {
    if (articleId && !Number.isNaN(numId)) {
      await query(
        `UPDATE konten_edukasi
         SET judul_konten = $1, kategori_topik = $2, isi_materi = $3, media_url = $4, status_publikasi = $5
         WHERE id_konten = $6`,
        [articleTitle, articleTopic, articleBody, articleCover, status_publikasi, numId]
      );
    } else {
      const insRes = await query(
        `INSERT INTO konten_edukasi (judul_konten, kategori_topik, isi_materi, media_url, status_publikasi)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id_konten`,
        [articleTitle, articleTopic, articleBody, articleCover, status_publikasi]
      );
      if (insRes && insRes.rows.length > 0) {
        articleId = insRes.rows[0].id_konten;
      }
    }
    invalidateEdukasiCache();
    serverCache.del(ADMIN_EDUKASI_KEY);
    return res.status(200).json({
      message: 'Konten edukasi berhasil disimpan ke Supabase',
      id: articleId,
    });
  } catch (err) {
    console.error('[Admin Edukasi DB Error]:', err.message);
    return res.status(500).json({
      message: 'Gagal menyimpan konten edukasi.',
    });
  }
}

export async function hapusEdukasiAdmin(req, res) {
  const { id } = req.params;
  try {
    await query('DELETE FROM konten_edukasi WHERE id_konten = $1', [id]);
    invalidateEdukasiCache();
    serverCache.del(ADMIN_EDUKASI_KEY);
    return res.status(200).json({ message: 'Artikel edukasi berhasil dihapus dari Supabase' });
  } catch (err) {
    console.error('[Admin Hapus Edukasi Error]:', err.message);
    return res.status(500).json({
      message: 'Gagal menghapus artikel edukasi.',
    });
  }
}
