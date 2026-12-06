/**
 * ============================================================================
 * MODUL BACKEND: REKOMENDASI KESEHATAN — RULE-BASED ENGINE (UC-05 & BAB 4.5 SKPL)
 * File: backend/src/modules/rekomendasi/rekomendasi.controller.js
 * ============================================================================
 */

import { query } from '../../config/db.js';
import { serverCache, ONE_HOUR_MS } from '../../utils/serverCache.js';

const REKOMENDASI_CACHE_KEY = 'rekomendasi:rules';

export function invalidateRekomendasiCache() {
  serverCache.del(REKOMENDASI_CACHE_KEY);
}

function buildPersonalizedAdvice(aqi, kategoriRentan, baseRule) {
  const group = String(kategoriRentan || 'Umum').trim();
  const normalized = group.toLowerCase();

  if (normalized.includes('asma')) {
    if (aqi > 150) {
      return 'Prioritas Asma: Hindari aktivitas luar ruangan, selalu bawa inhaler pelega, tutup jendela, dan nyalakan air purifier HEPA.';
    }
    if (aqi > 100) {
      return 'Prioritas Asma: Kurangi durasi di luar ruangan, gunakan respirator N95 yang rapat, dan siapkan inhaler bila muncul mengi atau sesak.';
    }
    if (aqi > 50) {
      return 'Catatan Asma: Umumnya aman beraktivitas ringan, namun hindari area dekat lalu lintas padat atau asap pembakaran.';
    }
    return 'Catatan Asma: Udara bersih mendukung aktivitas normal; tetap bawa obat rutin sesuai anjuran dokter.';
  }

  if (normalized.includes('lansia')) {
    if (aqi > 150) {
      return 'Prioritas Lansia: Tetap di dalam ruangan dengan sirkulasi bersih, pantau tekanan darah/napas, dan hindari olahraga luar ruangan.';
    }
    if (aqi > 100) {
      return 'Prioritas Lansia: Pindahkan jalan pagi ke dalam ruangan atau tunda hingga AQI turun, serta gunakan masker N95 bila harus keluar.';
    }
    return 'Catatan Lansia: Kualitas udara cukup aman untuk jalan santai ringan; beristirahatlah segera bila terasa sesak atau lelah.';
  }

  if (normalized.includes('anak')) {
    if (aqi > 150) {
      return 'Prioritas Anak: Hentikan permainan atau olahraga di luar rumah; pastikan ruangan belajar/tidur anak tertutup dari asap luar.';
    }
    if (aqi > 100) {
      return 'Prioritas Anak: Batasi bermain intensitas tinggi di luar ruangan dan gunakan masker khusus anak yang pas saat bepergian.';
    }
    return 'Catatan Anak: Udara mendukung aktivitas bermain di luar ruangan; tetap hindari paparan asap rokok dan debu jalan.';
  }

  return baseRule.saran_kelompok_rentan;
}

export async function getAllRekomendasiRules() {
  const cached = serverCache.get(REKOMENDASI_CACHE_KEY);
  if (cached) {
    return { rows: cached, fromCache: true };
  }
  const result = await query(
    `SELECT id_rekomendasi, batas_bawah_aqi, batas_atas_aqi, kategori_aqi,
            saran_aktivitas_luar, saran_perlindungan_diri, saran_kelompok_rentan,
            updated_by, updated_at
     FROM rekomendasi_kesehatan
     ORDER BY batas_bawah_aqi ASC`
  );
  const rows = result?.rows || [];
  if (rows.length > 0) {
    serverCache.set(REKOMENDASI_CACHE_KEY, rows, ONE_HOUR_MS);
  }
  return { rows, fromCache: false };
}

export async function getRekomendasiByAQI(req, res) {
  const parsedAqi = Number(req.query.aqi ?? 100);
  const nilaiAqi = Number.isFinite(parsedAqi)
    ? Math.max(0, Math.min(500, Math.round(parsedAqi)))
    : 100;
  const kategoriRentan = String(req.query.kategori || 'Umum').trim() || 'Umum';

  try {
    const { rows, fromCache } = await getAllRekomendasiRules();
    res.locals.dbLog = fromCache
      ? 'Aturan rekomendasi dari cache (0 B egress)'
      : `Dimuat ${rows.length} aturan rekomendasi`;

    const matched =
      rows.find(
        (r) => nilaiAqi >= Number(r.batas_bawah_aqi) && nilaiAqi <= Number(r.batas_atas_aqi)
      ) || rows[rows.length - 1];

    if (matched) {
      const saranPersonal = buildPersonalizedAdvice(nilaiAqi, kategoriRentan, matched);
      return res.status(200).json({
        nilai_aqi: nilaiAqi,
        kategori_rentan: kategoriRentan,
        rekomendasi: {
          ...matched,
          saran_kelompok_rentan:
            kategoriRentan !== 'Umum' ? saranPersonal : matched.saran_kelompok_rentan,
          saran_personal: saranPersonal,
        },
        info:
          kategoriRentan === 'Umum'
            ? 'Lengkapi profil untuk saran lebih spesifik'
            : `Rekomendasi telah disesuaikan untuk kelompok: ${kategoriRentan}`,
      });
    }
    return res.status(404).json({
      message: 'Aturan rekomendasi untuk nilai AQI ini tidak ditemukan.',
    });
  } catch (err) {
    console.error('[Rekomendasi Error]:', err.message);
    return res.status(500).json({
      message: 'Gagal memuat rekomendasi kesehatan.',
    });
  }
}
