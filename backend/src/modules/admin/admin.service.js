/**
 * ============================================================================
 * SERVICE LAYER: LOGIKA BISNIS, TRANSAKSI, VALIDASI & AUDIT LOG ADMIN
 * File: backend/src/modules/admin/admin.service.js
 * ============================================================================
 */

import { withTransaction } from '../../config/db.js';
import {
  getLiveIQAirData,
  getLiveCityStations,
  getSupportedCities,
  getIQAirQuotaStatus,
} from '../../services/iqairService.js';
import {
  invalidateFeedCache,
  removePostFromFeedCache,
} from '../komunitas/komunitas.controller.js';
import { invalidateEdukasiCache } from '../edukasi/edukasi.controller.js';
import { invalidateRekomendasiCache } from '../rekomendasi/rekomendasi.controller.js';
import { invalidateAdminAuthCache } from '../../middleware/authMiddleware.js';
import { serverCache } from '../../utils/serverCache.js';

import {
  MODERATION_STATUSES,
  VERIFICATION_STATUSES,
  PUBLICATION_STATUSES,
  AQI_CATEGORY_RANGES,
  validateAqiPayload,
  validateRekomendasiPayload,
  validateEdukasiPayload,
} from './admin.model.js';

import {
  insertAuditLogRepo,
  listAuditLogsRepo,
  getDashboardSummaryRepo,
  listDataAqiRepo,
  getDataAqiByIdRepo,
  createDataAqiRepo,
  updateDataAqiRepo,
  deleteDataAqiRepo,
  listRekomendasiRepo,
  getRekomendasiByIdRepo,
  createRekomendasiRepo,
  updateRekomendasiRepo,
  deleteRekomendasiRepo,
  listPostsModerasiRepo,
  getPostModerasiByIdRepo,
  updatePostModerasiRepo,
  listLaporanPolusiRepo,
  getLaporanPolusiByIdRepo,
  updateLaporanVerifikasiRepo,
  listEdukasiAdminRepo,
  getEdukasiAdminByIdRepo,
  createEdukasiAdminRepo,
  updateEdukasiAdminRepo,
  updateEdukasiStatusRepo,
  deleteEdukasiAdminRepo,
  getAdminProfileRepo,
  updateAdminProfileRepo,
} from './admin.repository.js';

class ServiceError extends Error {
  constructor(status, message, errors = []) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

function buildAdminActor(admin = {}, ipAddress = null) {
  return {
    id_admin: admin?.id_akun || null,
    nama_admin: admin?.nama_lengkap || 'Admin PoluSee',
    email_admin: admin?.email || '',
    ip_address: ipAddress || null,
  };
}

function cleanEscapedNewlines(str) {
  return String(str || '')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n');
}

function normalizeEdukasiRowForClient(row, idx = 0) {
  const cleanMateri = cleanEscapedNewlines(row.isi_materi);
  const sections = cleanMateri
    ? cleanMateri.split(/\n{2,}|\n/).map((s) => s.trim()).filter(Boolean)
    : [];
  const rawSummary = cleanEscapedNewlines(row.ringkasan).trim();
  const summary =
    rawSummary ||
    (sections[0] ? (sections[0].length > 180 ? `${sections[0].slice(0, 180)}...` : sections[0]) : '');

  return {
    ...row,
    isi_materi: cleanMateri,
    id: row.id_konten || `edu-${idx}`,
    id_konten: row.id_konten,
    title: row.judul_konten,
    judul_konten: row.judul_konten,
    topic: row.kategori_topik,
    kategori_topik: row.kategori_topik,
    summary,
    ringkasan: summary,
    sections: sections.length > 0 ? sections : [cleanMateri],
    cover: row.media_url || '',
    media_url: row.media_url || '',
    minutes: Number(row.estimasi_menit) || 4,
    estimasi_menit: Number(row.estimasi_menit) || 4,
    audience: row.target_pembaca || 'Semua orang',
    target_pembaca: row.target_pembaca || 'Semua orang',
  };
}

// ============================================================================
// 1. DASHBOARD SERVICE
// ============================================================================
export async function getAdminDashboardService() {
  const raw = await getDashboardSummaryRepo();
  const m = raw.metrics || {};

  let liveAqi = null;
  try {
    liveAqi = await getLiveExternalAqiPreviewService('Samarinda');
  } catch (err) {
    console.warn('[Admin Dashboard] AQI live tidak tersedia:', err.message);
  }

  // Normalisasi 6 kategori kualitas udara resmi agar chart selalu lengkap
  const categorySummary = AQI_CATEGORY_RANGES.map((bucket) => {
    const matchedRows = (raw.categoryBreakdown || []).filter((c) => {
      const lbl = String(c.kategori_level || '').trim().toLowerCase();
      return lbl === bucket.label.toLowerCase() || bucket.aliases.includes(lbl);
    });
    const count = matchedRows.reduce((acc, r) => acc + Number(r.jumlah || 0), 0);
    return {
      kategori: bucket.label,
      rentang: `${bucket.min}–${bucket.max}`,
      jumlah: count,
    };
  });

  const sensorTrend = raw.hourlyLogTrend?.length ? raw.hourlyLogTrend : raw.aqiTrend || [];
  const livePoint = liveAqi
    ? {
        nama_lokasi: liveAqi.lokasi || 'Samarinda',
        nilai_aqi: liveAqi.nilai_aqi,
        kategori_level: liveAqi.kategori_level,
        sumber_data: liveAqi.source === 'IQAIR_LIVE_API' ? 'IQAIR_LIVE_API' : 'DATABASE_LAST_VERIFIED',
        waktu_ukur: liveAqi.terakhir_disinkronkan,
      }
    : null;
  const trendSeries = [...sensorTrend.slice(-23), ...(livePoint ? [livePoint] : [])];

  return {
    kpi: {
      total_pengukuran_aqi: Number(m.total_data_aqi || 0),
      total_riwayat_otomatis: Number(m.total_riwayat_aqi_log || 0),
      jumlah_pengguna_terdaftar: Number(m.total_pengguna || 0),
      jumlah_admin: Number(m.total_admin || 0),
      jumlah_postingan_komunitas: Number(m.total_post_komunitas || 0),
      post_aktif: Number(m.post_aktif || 0),
      post_disembunyikan: Number(m.post_disembunyikan || 0),
      post_dihapus: Number(m.post_dihapus || 0),
      laporan_menunggu_verifikasi: Number(m.laporan_menunggu_verifikasi || 0),
      laporan_terverifikasi: Number(m.laporan_terverifikasi || 0),
      laporan_ditolak: Number(m.laporan_ditolak || 0),
      postingan_menunggu_moderasi: Number(m.post_menunggu_moderasi || 0),
      konten_edukasi_dipublikasikan: Number(m.edukasi_published || 0),
      konten_edukasi_draft: Number(m.edukasi_draft || 0),
      konten_edukasi_archived: Number(m.edukasi_archived || 0),
      total_aturan_rekomendasi: Number(m.total_rekomendasi || 0),
    },
    ringkasan_kategori_aqi: categorySummary,
    grafik_perkembangan_aqi: trendSeries,
    aqi_live: liveAqi,
    tindak_lanjut: {
      total_perlu_tindakan:
        Number(m.laporan_menunggu_verifikasi || 0) + Number(m.post_menunggu_moderasi || 0),
      laporan_baru: raw.pendingReports || [],
      postingan_perlu_moderasi: raw.pendingPosts || [],
    },
    aktivitas_terbaru: raw.recentActivities || [],
  };
}

// ============================================================================
// 2. MONITORING & INPUT DATA AQI SERVICE (UC-12 / FR-12)
// ============================================================================
export async function getLiveExternalAqiPreviewService(lokasi = 'Samarinda', options = {}) {
  const { forceRefresh = false } = options || {};
  const start = Date.now();
  const live = await getLiveIQAirData(lokasi, null, null, { forceRefresh });
  const latency = Date.now() - start;
  const stations = await getLiveCityStations(lokasi);
  const quota = getIQAirQuotaStatus();

  let statusSinkronisasi = 'ONLINE / LIVE';
  if (quota.state === 'QUOTA_EXHAUSTED_DAY' || quota.state === 'QUOTA_EXHAUSTED_MONTH') {
    statusSinkronisasi = 'KUOTA HABIS';
  } else if (quota.state === 'API_KEY_INVALID') {
    statusSinkronisasi = 'API KEY TIDAK VALID';
  } else if (quota.state === 'RATE_LIMITED_MINUTE' && quota.in_cooldown) {
    statusSinkronisasi = 'LIMIT MENIT (COOLDOWN)';
  } else if (live.source === 'DATABASE_LAST_VERIFIED') {
    statusSinkronisasi = 'FALLBACK DATABASE';
  } else if (live.source !== 'IQAIR_LIVE_API') {
    statusSinkronisasi = 'FALLBACK KALIBRASI';
  }

  return {
    lokasi: live.city,
    provinsi: live.state,
    latitude: live.stationCoordinates?.latitude ?? -0.5022,
    longitude: live.stationCoordinates?.longitude ?? 117.1536,
    nilai_aqi: live.aqi,
    kategori: live.category,
    kategori_level: live.category,
    pm25: live.pollutants.pm25,
    pm10: live.pollutants.pm10,
    co: live.pollutants.co,
    o3: live.pollutants.o3,
    cuaca: live.weather,
    status_sinkronisasi: statusSinkronisasi,
    terakhir_disinkronkan: live.timestamp,
    latency_ms: live.apiLatencyMs ?? latency,
    source: live.source,
    sumber_data: 'EXTERNAL_API',
    quota,
    stasiun_tersedia: stations,
    kota_didukung: getSupportedCities(),
  };
}

export async function listDataAqiService(filters = {}) {
  return listDataAqiRepo(filters);
}

export async function getDetailDataAqiService(idAqi) {
  const numId = Number(idAqi);
  if (!Number.isInteger(numId) || numId <= 0) {
    throw new ServiceError(400, 'ID pengukuran AQI tidak valid.');
  }
  const item = await getDataAqiByIdRepo(numId);
  if (!item) {
    throw new ServiceError(404, 'Data pengukuran AQI tidak ditemukan.');
  }
  return item;
}

export async function createDataAqiService(payload, admin, ipAddress) {
  const validation = validateAqiPayload(payload);
  if (!validation.valid) {
    throw new ServiceError(400, validation.errors[0], validation.errors);
  }

  const actor = buildAdminActor(admin, ipAddress);
  const created = await withTransaction(async (txQuery) => {
    const row = await createDataAqiRepo(txQuery, validation.data, actor.id_admin);
    await insertAuditLogRepo(txQuery, {
      ...actor,
      jenis_aktivitas:
        validation.data.sumber_data === 'EXTERNAL_API' ? 'SINKRONISASI_AQI_EKSTERNAL' : 'TAMBAH_DATA_AQI',
      modul: 'AQI',
      entitas_id: row.id_aqi,
      deskripsi_aktivitas: `Menambahkan data pengukuran AQI lokasi "${row.nama_lokasi}" dengan nilai AQI ${row.nilai_aqi} (${row.kategori_level}) [${row.sumber_data}].`,
      detail_perubahan: { sesudah: row },
      status_keberhasilan: 'BERHASIL',
    });
    return row;
  });

  serverCache.delByPrefix(`history:${validation.data.nama_lokasi.toLowerCase()}:`);
  return created;
}

export async function updateDataAqiService(idAqi, payload, admin, ipAddress) {
  const numId = Number(idAqi);
  if (!Number.isInteger(numId) || numId <= 0) {
    throw new ServiceError(400, 'ID pengukuran AQI tidak valid.');
  }

  const existing = await getDataAqiByIdRepo(numId);
  if (!existing) {
    throw new ServiceError(404, 'Data pengukuran AQI tidak ditemukan.');
  }

  const mergedPayload = {
    ...existing,
    ...payload,
    sumber_data: payload.sumber_data || existing.sumber_data || 'ADMIN_INPUT',
  };

  const validation = validateAqiPayload(mergedPayload);
  if (!validation.valid) {
    throw new ServiceError(400, validation.errors[0], validation.errors);
  }

  const actor = buildAdminActor(admin, ipAddress);
  const updated = await withTransaction(async (txQuery) => {
    const row = await updateDataAqiRepo(txQuery, numId, validation.data, actor.id_admin);
    await insertAuditLogRepo(txQuery, {
      ...actor,
      jenis_aktivitas: 'UBAH_DATA_AQI',
      modul: 'AQI',
      entitas_id: numId,
      deskripsi_aktivitas: `Memperbarui data AQI #${numId} lokasi "${row.nama_lokasi}" (AQI ${existing.nilai_aqi} -> ${row.nilai_aqi}, ${row.kategori_level}).`,
      detail_perubahan: { sebelum: existing, sesudah: row },
      status_keberhasilan: 'BERHASIL',
    });
    return row;
  });

  serverCache.delByPrefix(`history:${validation.data.nama_lokasi.toLowerCase()}:`);
  return updated;
}

export async function deleteDataAqiService(idAqi, admin, ipAddress) {
  const numId = Number(idAqi);
  if (!Number.isInteger(numId) || numId <= 0) {
    throw new ServiceError(400, 'ID pengukuran AQI tidak valid.');
  }

  const existing = await getDataAqiByIdRepo(numId);
  if (!existing) {
    throw new ServiceError(404, 'Data pengukuran AQI tidak ditemukan.');
  }

  const actor = buildAdminActor(admin, ipAddress);
  await withTransaction(async (txQuery) => {
    await deleteDataAqiRepo(txQuery, numId);
    await insertAuditLogRepo(txQuery, {
      ...actor,
      jenis_aktivitas: 'HAPUS_DATA_AQI',
      modul: 'AQI',
      entitas_id: numId,
      deskripsi_aktivitas: `Menghapus data pengukuran AQI #${numId} lokasi "${existing.nama_lokasi}" (AQI ${existing.nilai_aqi}).`,
      detail_perubahan: { sebelum: existing },
      status_keberhasilan: 'BERHASIL',
    });
  });

  return existing;
}

// ============================================================================
// 3. KELOLA REKOMENDASI KESEHATAN SERVICE (UC-13 / FR-13)
// ============================================================================
export async function listRekomendasiService(filters = {}) {
  return listRekomendasiRepo(filters);
}

export async function getDetailRekomendasiService(idRekomendasi) {
  const numId = Number(idRekomendasi);
  if (!Number.isInteger(numId) || numId <= 0) {
    throw new ServiceError(400, 'ID rekomendasi tidak valid.');
  }
  const item = await getRekomendasiByIdRepo(numId);
  if (!item) {
    throw new ServiceError(404, 'Data rekomendasi kesehatan tidak ditemukan.');
  }
  return item;
}

export async function createRekomendasiService(payload, admin, ipAddress) {
  const allExisting = await listRekomendasiRepo();
  const validation = validateRekomendasiPayload(payload, allExisting, null);
  if (!validation.valid) {
    throw new ServiceError(400, validation.errors[0], validation.errors);
  }

  const actor = buildAdminActor(admin, ipAddress);
  const created = await withTransaction(async (txQuery) => {
    const row = await createRekomendasiRepo(txQuery, validation.data, actor.id_admin);
    await insertAuditLogRepo(txQuery, {
      ...actor,
      jenis_aktivitas: 'TAMBAH_REKOMENDASI_KESEHATAN',
      modul: 'REKOMENDASI',
      entitas_id: row.id_rekomendasi,
      deskripsi_aktivitas: `Menambahkan rekomendasi kesehatan kategori "${row.kategori_aqi}" untuk rentang AQI ${row.batas_bawah_aqi}–${row.batas_atas_aqi}.`,
      detail_perubahan: { sesudah: row },
      status_keberhasilan: 'BERHASIL',
    });
    return row;
  });

  invalidateRekomendasiCache();
  return created;
}

export async function updateRekomendasiService(idRekomendasi, payload, admin, ipAddress) {
  const numId = Number(idRekomendasi);
  if (!Number.isInteger(numId) || numId <= 0) {
    throw new ServiceError(400, 'ID rekomendasi tidak valid.');
  }

  const existing = await getRekomendasiByIdRepo(numId);
  if (!existing) {
    throw new ServiceError(404, 'Data rekomendasi kesehatan tidak ditemukan.');
  }

  const allExisting = await listRekomendasiRepo();
  const merged = {
    kategori_aqi: payload.kategori_aqi ?? existing.kategori_aqi,
    batas_bawah_aqi: payload.batas_bawah_aqi ?? existing.batas_bawah_aqi,
    batas_atas_aqi: payload.batas_atas_aqi ?? existing.batas_atas_aqi,
    saran_aktivitas_luar: payload.saran_aktivitas_luar ?? existing.saran_aktivitas_luar,
    saran_perlindungan_diri: payload.saran_perlindungan_diri ?? existing.saran_perlindungan_diri,
    saran_kelompok_rentan: payload.saran_kelompok_rentan ?? existing.saran_kelompok_rentan,
  };

  const validation = validateRekomendasiPayload(merged, allExisting, numId);
  if (!validation.valid) {
    throw new ServiceError(400, validation.errors[0], validation.errors);
  }

  const actor = buildAdminActor(admin, ipAddress);
  const updated = await withTransaction(async (txQuery) => {
    const row = await updateRekomendasiRepo(txQuery, numId, validation.data, actor.id_admin);
    await insertAuditLogRepo(txQuery, {
      ...actor,
      jenis_aktivitas: 'UBAH_REKOMENDASI_KESEHATAN',
      modul: 'REKOMENDASI',
      entitas_id: numId,
      deskripsi_aktivitas: `Memperbarui rekomendasi kesehatan "${row.kategori_aqi}" (AQI ${row.batas_bawah_aqi}–${row.batas_atas_aqi}).`,
      detail_perubahan: { sebelum: existing, sesudah: row },
      status_keberhasilan: 'BERHASIL',
    });
    return row;
  });

  invalidateRekomendasiCache();
  return updated;
}

export async function deleteRekomendasiService(idRekomendasi, admin, ipAddress) {
  const numId = Number(idRekomendasi);
  if (!Number.isInteger(numId) || numId <= 0) {
    throw new ServiceError(400, 'ID rekomendasi tidak valid.');
  }

  const existing = await getRekomendasiByIdRepo(numId);
  if (!existing) {
    throw new ServiceError(404, 'Data rekomendasi kesehatan tidak ditemukan.');
  }

  const actor = buildAdminActor(admin, ipAddress);
  await withTransaction(async (txQuery) => {
    await deleteRekomendasiRepo(txQuery, numId);
    await insertAuditLogRepo(txQuery, {
      ...actor,
      jenis_aktivitas: 'HAPUS_REKOMENDASI_KESEHATAN',
      modul: 'REKOMENDASI',
      entitas_id: numId,
      deskripsi_aktivitas: `Menghapus rekomendasi kesehatan "${existing.kategori_aqi}" (AQI ${existing.batas_bawah_aqi}–${existing.batas_atas_aqi}).`,
      detail_perubahan: { sebelum: existing },
      status_keberhasilan: 'BERHASIL',
    });
  });

  invalidateRekomendasiCache();
  return existing;
}

// ============================================================================
// 4. MODERASI KOMUNITAS & VERIFIKASI LAPORAN POLUSI SERVICE (UC-14 / FR-14)
// ============================================================================
export async function listPostsModerasiService(filters = {}) {
  return listPostsModerasiRepo(filters);
}

export async function getDetailPostModerasiService(rawId) {
  const cleanId = Number(String(rawId || '').replace(/^post-/, '').replace(/^rep-/, ''));
  if (!Number.isInteger(cleanId) || cleanId <= 0) {
    throw new ServiceError(400, 'ID postingan komunitas tidak valid.');
  }
  const post = await getPostModerasiByIdRepo(cleanId);
  if (!post) {
    throw new ServiceError(404, 'Postingan komunitas tidak ditemukan.');
  }
  return post;
}

export async function moderatePostService(rawId, payload = {}, admin, ipAddress) {
  const cleanId = Number(String(rawId || '').replace(/^post-/, '').replace(/^rep-/, ''));
  if (!Number.isInteger(cleanId) || cleanId <= 0) {
    throw new ServiceError(400, 'ID postingan komunitas tidak valid.');
  }

  const status_moderasi = String(payload.status_moderasi || payload.status || '')
    .trim()
    .toUpperCase();

  if (!MODERATION_STATUSES.includes(status_moderasi)) {
    throw new ServiceError(
      400,
      'Status moderasi harus salah satu dari: AKTIF, DISEMBUNYIKAN, DIHAPUS.'
    );
  }

  const catatan_moderasi = String(payload.catatan_moderasi || payload.catatan || '').trim();
  if ((status_moderasi === 'DIHAPUS' || status_moderasi === 'DISEMBUNYIKAN') && !catatan_moderasi) {
    throw new ServiceError(
      400,
      'Catatan alasan moderasi wajib diisi saat menyembunyikan atau menandai postingan sebagai DIHAPUS.'
    );
  }

  const existing = await getPostModerasiByIdRepo(cleanId);
  if (!existing) {
    throw new ServiceError(404, 'Postingan komunitas tidak ditemukan.');
  }

  const actor = buildAdminActor(admin, ipAddress);
  const statusSebelumnya = existing.status_moderasi;

  const updated = await withTransaction(async (txQuery) => {
    const row = await updatePostModerasiRepo(txQuery, cleanId, {
      status_moderasi,
      status_sebelumnya: statusSebelumnya,
      catatan_moderasi: catatan_moderasi || `Ditinjau oleh ${actor.nama_admin}`,
      adminId: actor.id_admin,
    });

    const actionVerb =
      status_moderasi === 'DIHAPUS'
        ? 'Menandai postingan sebagai DIHAPUS (soft delete)'
        : status_moderasi === 'DISEMBUNYIKAN'
          ? 'Menyembunyikan postingan komunitas'
          : statusSebelumnya !== 'AKTIF'
            ? 'Mengaktifkan kembali postingan komunitas'
            : 'Meninjau & mengonfirmasi postingan komunitas tetap AKTIF';

    await insertAuditLogRepo(txQuery, {
      ...actor,
      jenis_aktivitas: `MODERASI_POST_${status_moderasi}`,
      modul: 'MODERASI_POST',
      entitas_id: cleanId,
      deskripsi_aktivitas: `${actionVerb} #${cleanId} ("${existing.judul_post}") [${statusSebelumnya} -> ${status_moderasi}].`,
      detail_perubahan: {
        id_post: cleanId,
        judul_post: existing.judul_post,
        pembuat: existing.nama_pengguna,
        status_sebelumnya: statusSebelumnya,
        status_baru: status_moderasi,
        catatan: catatan_moderasi || null,
      },
      status_keberhasilan: 'BERHASIL',
    });

    return row;
  });

  if (status_moderasi === 'DIHAPUS' || status_moderasi === 'DISEMBUNYIKAN') {
    removePostFromFeedCache(cleanId);
  }
  invalidateFeedCache();
  serverCache.del('admin:moderasi');

  return updated;
}

export async function listLaporanPolusiService(filters = {}) {
  return listLaporanPolusiRepo(filters);
}

export async function getDetailLaporanPolusiService(idOrTicket) {
  const detail = await getLaporanPolusiByIdRepo(idOrTicket);
  if (!detail) {
    throw new ServiceError(404, 'Laporan kejadian polusi tidak ditemukan.');
  }
  return detail;
}

export async function verifyLaporanPolusiService(idOrTicket, payload = {}, admin, ipAddress) {
  const existing = await getLaporanPolusiByIdRepo(idOrTicket);
  if (!existing) {
    throw new ServiceError(404, 'Laporan kejadian polusi tidak ditemukan.');
  }

  const status_verifikasi = String(payload.status_verifikasi || payload.status || '')
    .trim()
    .toUpperCase();

  if (!VERIFICATION_STATUSES.includes(status_verifikasi)) {
    throw new ServiceError(
      400,
      'Status verifikasi harus salah satu dari: PENDING, TERVERIFIKASI, DITOLAK.'
    );
  }

  const catatan_verifikasi = String(payload.catatan_verifikasi || payload.catatan || '').trim();
  if (status_verifikasi === 'DITOLAK' && !catatan_verifikasi) {
    throw new ServiceError(400, 'Alasan atau catatan penolakan laporan wajib diisi.');
  }

  const sembunyikanPostTerkait = Boolean(payload.sembunyikan_post);
  const actor = buildAdminActor(admin, ipAddress);
  const statusSebelumnya = existing.status_verifikasi;

  const updated = await withTransaction(async (txQuery) => {
    const row = await updateLaporanVerifikasiRepo(txQuery, existing.id_laporan, {
      status_verifikasi,
      status_sebelumnya: statusSebelumnya,
      catatan_verifikasi:
        catatan_verifikasi ||
        (status_verifikasi === 'TERVERIFIKASI' ? 'Bukti dan lokasi laporan terverifikasi.' : null),
      adminId: actor.id_admin,
    });

    if (status_verifikasi === 'DITOLAK' && sembunyikanPostTerkait && existing.id_post) {
      await updatePostModerasiRepo(txQuery, existing.id_post, {
        status_moderasi: 'DISEMBUNYIKAN',
        status_sebelumnya: existing.status_moderasi_post || 'AKTIF',
        catatan_moderasi: `Laporan ${existing.nomor_tiket} ditolak: ${catatan_verifikasi}`,
        adminId: actor.id_admin,
      });
    }

    await insertAuditLogRepo(txQuery, {
      ...actor,
      jenis_aktivitas: `VERIFIKASI_LAPORAN_${status_verifikasi}`,
      modul: 'VERIFIKASI_LAPORAN',
      entitas_id: existing.id_laporan,
      deskripsi_aktivitas: `Mengubah status verifikasi laporan ${existing.nomor_tiket} dari ${statusSebelumnya} menjadi ${status_verifikasi}.`,
      detail_perubahan: {
        id_laporan: existing.id_laporan,
        nomor_tiket: existing.nomor_tiket,
        pelapor: existing.nama_pelapor,
        status_sebelumnya: statusSebelumnya,
        status_baru: status_verifikasi,
        catatan: catatan_verifikasi || null,
        sembunyikan_post_terkait: sembunyikanPostTerkait,
      },
      status_keberhasilan: 'BERHASIL',
    });

    return row;
  });

  invalidateFeedCache();
  serverCache.del('admin:moderasi');

  return updated;
}

// ============================================================================
// 5. KELOLA & PUBLIKASI KONTEN EDUKASI SERVICE (UC-15 / FR-15)
// ============================================================================
export async function listEdukasiAdminService(filters = {}) {
  const rows = await listEdukasiAdminRepo(filters);
  return rows.map((r, idx) => normalizeEdukasiRowForClient(r, idx));
}

export async function getDetailEdukasiAdminService(idKonten) {
  const numId = Number(idKonten);
  if (!Number.isInteger(numId) || numId <= 0) {
    throw new ServiceError(400, 'ID konten edukasi tidak valid.');
  }
  const detail = await getEdukasiAdminByIdRepo(numId);
  if (!detail) {
    throw new ServiceError(404, 'Konten edukasi tidak ditemukan.');
  }
  return normalizeEdukasiRowForClient(detail, 0);
}

export async function createEdukasiAdminService(payload, admin, ipAddress) {
  const validation = validateEdukasiPayload(payload);
  if (!validation.valid) {
    throw new ServiceError(400, validation.errors[0], validation.errors);
  }

  const actor = buildAdminActor(admin, ipAddress);
  const created = await withTransaction(async (txQuery) => {
    const row = await createEdukasiAdminRepo(txQuery, validation.data, actor.id_admin);
    await insertAuditLogRepo(txQuery, {
      ...actor,
      jenis_aktivitas: 'BUAT_KONTEN_EDUKASI',
      modul: 'EDUKASI',
      entitas_id: row.id_konten,
      deskripsi_aktivitas: `Membuat konten edukasi "${row.judul_konten}" dengan status ${row.status_publikasi}.`,
      detail_perubahan: {
        id_konten: row.id_konten,
        judul_konten: row.judul_konten,
        kategori_topik: row.kategori_topik,
        status_publikasi: row.status_publikasi,
      },
      status_keberhasilan: 'BERHASIL',
    });
    return row;
  });

  invalidateEdukasiCache();
  serverCache.del('admin:edukasi');
  return normalizeEdukasiRowForClient(created, 0);
}

export async function updateEdukasiAdminService(idKonten, payload, admin, ipAddress) {
  const numId = Number(idKonten);
  if (!Number.isInteger(numId) || numId <= 0) {
    throw new ServiceError(400, 'ID konten edukasi tidak valid.');
  }

  const existing = await getEdukasiAdminByIdRepo(numId);
  if (!existing) {
    throw new ServiceError(404, 'Konten edukasi tidak ditemukan.');
  }

  const merged = {
    judul_konten: payload.judul_konten ?? payload.judul ?? payload.title ?? existing.judul_konten,
    kategori_topik:
      payload.kategori_topik ?? payload.kategori ?? payload.topic ?? existing.kategori_topik,
    isi_materi:
      payload.isi_materi ??
      (Array.isArray(payload.sections) ? payload.sections.join('\n\n') : existing.isi_materi),
    media_url: payload.media_url ?? payload.cover ?? existing.media_url,
    ringkasan: payload.ringkasan ?? payload.summary ?? existing.ringkasan,
    estimasi_menit: payload.estimasi_menit ?? payload.minutes ?? existing.estimasi_menit,
    target_pembaca: payload.target_pembaca ?? payload.audience ?? existing.target_pembaca,
    status_publikasi: payload.status_publikasi ?? existing.status_publikasi,
  };

  const validation = validateEdukasiPayload(merged);
  if (!validation.valid) {
    throw new ServiceError(400, validation.errors[0], validation.errors);
  }

  const actor = buildAdminActor(admin, ipAddress);
  const statusChanged = existing.status_publikasi !== validation.data.status_publikasi;

  const updated = await withTransaction(async (txQuery) => {
    const row = await updateEdukasiAdminRepo(
      txQuery,
      numId,
      validation.data,
      actor.id_admin,
      existing.status_publikasi
    );
    await insertAuditLogRepo(txQuery, {
      ...actor,
      jenis_aktivitas: statusChanged ? 'UBAH_STATUS_PUBLIKASI_EDUKASI' : 'UBAH_KONTEN_EDUKASI',
      modul: 'EDUKASI',
      entitas_id: numId,
      deskripsi_aktivitas: statusChanged
        ? `Memperbarui konten edukasi "${row.judul_konten}" dan mengubah status publikasi (${existing.status_publikasi} -> ${row.status_publikasi}).`
        : `Memperbarui konten edukasi "${row.judul_konten}" (${row.status_publikasi}).`,
      detail_perubahan: {
        id_konten: numId,
        judul_sebelumnya: existing.judul_konten,
        judul_baru: row.judul_konten,
        status_sebelumnya: existing.status_publikasi,
        status_baru: row.status_publikasi,
      },
      status_keberhasilan: 'BERHASIL',
    });
    return row;
  });

  invalidateEdukasiCache();
  serverCache.del('admin:edukasi');
  return normalizeEdukasiRowForClient(updated, 0);
}

export async function changeEdukasiStatusService(idKonten, statusInput, admin, ipAddress) {
  const numId = Number(idKonten);
  if (!Number.isInteger(numId) || numId <= 0) {
    throw new ServiceError(400, 'ID konten edukasi tidak valid.');
  }

  const targetStatus = String(statusInput || '').trim().toUpperCase();
  if (!PUBLICATION_STATUSES.includes(targetStatus)) {
    throw new ServiceError(
      400,
      'Status publikasi harus salah satu dari: DRAFT, PUBLISHED, ARCHIVED.'
    );
  }

  const existing = await getEdukasiAdminByIdRepo(numId);
  if (!existing) {
    throw new ServiceError(404, 'Konten edukasi tidak ditemukan.');
  }

  const actor = buildAdminActor(admin, ipAddress);
  const updated = await withTransaction(async (txQuery) => {
    const row = await updateEdukasiStatusRepo(
      txQuery,
      numId,
      targetStatus,
      actor.id_admin,
      existing.status_publikasi
    );
    await insertAuditLogRepo(txQuery, {
      ...actor,
      jenis_aktivitas: 'UBAH_STATUS_PUBLIKASI_EDUKASI',
      modul: 'EDUKASI',
      entitas_id: numId,
      deskripsi_aktivitas: `Mengubah status publikasi konten "${existing.judul_konten}" dari ${existing.status_publikasi} menjadi ${targetStatus}.`,
      detail_perubahan: {
        id_konten: numId,
        judul_konten: existing.judul_konten,
        status_sebelumnya: existing.status_publikasi,
        status_baru: targetStatus,
      },
      status_keberhasilan: 'BERHASIL',
    });
    return row;
  });

  invalidateEdukasiCache();
  serverCache.del('admin:edukasi');
  return normalizeEdukasiRowForClient(updated, 0);
}

export async function deleteEdukasiAdminService(idKonten, admin, ipAddress) {
  const numId = Number(idKonten);
  if (!Number.isInteger(numId) || numId <= 0) {
    throw new ServiceError(400, 'ID konten edukasi tidak valid.');
  }

  const existing = await getEdukasiAdminByIdRepo(numId);
  if (!existing) {
    throw new ServiceError(404, 'Konten edukasi tidak ditemukan.');
  }

  const actor = buildAdminActor(admin, ipAddress);
  await withTransaction(async (txQuery) => {
    await deleteEdukasiAdminRepo(txQuery, numId);
    await insertAuditLogRepo(txQuery, {
      ...actor,
      jenis_aktivitas: 'HAPUS_KONTEN_EDUKASI',
      modul: 'EDUKASI',
      entitas_id: numId,
      deskripsi_aktivitas: `Menghapus konten edukasi #${numId} "${existing.judul_konten}" (status terakhir: ${existing.status_publikasi}).`,
      detail_perubahan: {
        id_konten: numId,
        judul_konten: existing.judul_konten,
        kategori_topik: existing.kategori_topik,
        status_publikasi: existing.status_publikasi,
      },
      status_keberhasilan: 'BERHASIL',
    });
  });

  invalidateEdukasiCache();
  serverCache.del('admin:edukasi');
  return existing;
}

// ============================================================================
// 6. PROFIL ADMIN & AUDIT LOG SERVICE
// ============================================================================
export async function getAdminProfileService(admin) {
  const profile = await getAdminProfileRepo(admin.id_akun);
  if (!profile) {
    throw new ServiceError(404, 'Profil Admin tidak ditemukan di basis data.');
  }
  const { logs } = await listAuditLogsRepo({ limit: 15, offset: 0 });
  return {
    profil: {
      id_akun: profile.id_akun,
      nama_lengkap: profile.nama_lengkap,
      email: profile.email,
      nip_admin: profile.nip_admin || 'NIP-2025-001',
      departemen: profile.departemen || 'Pengelolaan Lingkungan & Kualitas Udara',
      role: profile.role,
      status_aktif: Boolean(profile.status_aktif),
      created_at: profile.created_at,
      updated_at: profile.updated_at,
      last_audit_log: profile.last_audit_log,
      statistik_kontribusi: {
        total_aktivitas_audit: Number(profile.total_aktivitas_audit || 0),
        total_konten_dibuat: Number(profile.total_konten_dibuat || 0),
        total_post_dimoderasi: Number(profile.total_post_dimoderasi || 0),
        total_laporan_diverifikasi: Number(profile.total_laporan_diverifikasi || 0),
      },
    },
    riwayat_audit_terbaru: logs,
  };
}

export async function updateAdminProfileService(payload, admin, ipAddress) {
  const nama_lengkap = String(payload.nama_lengkap || '').trim();
  const nip_admin = String(payload.nip_admin || '').trim();
  const departemen = String(payload.departemen || '').trim();

  if (!nama_lengkap) {
    throw new ServiceError(400, 'Nama lengkap Admin wajib diisi.');
  }
  if (nama_lengkap.length > 100) {
    throw new ServiceError(400, 'Nama lengkap maksimal 100 karakter.');
  }
  if (nip_admin.length > 50) {
    throw new ServiceError(400, 'NIP Admin maksimal 50 karakter.');
  }
  if (departemen.length > 80) {
    throw new ServiceError(400, 'Nama departemen maksimal 80 karakter.');
  }

  const actor = buildAdminActor(admin, ipAddress);
  const updated = await withTransaction(async (txQuery) => {
    const res = await updateAdminProfileRepo(txQuery, actor.id_admin, {
      nama_lengkap,
      nip_admin,
      departemen,
    });

    await insertAuditLogRepo(txQuery, {
      ...actor,
      nama_admin: nama_lengkap,
      jenis_aktivitas: 'UBAH_PROFIL_ADMIN',
      modul: 'PROFIL',
      entitas_id: actor.id_admin,
      deskripsi_aktivitas: `Memperbarui profil Admin (${nama_lengkap} · NIP: ${nip_admin || '-'} · ${departemen || '-'}).`,
      detail_perubahan: { nama_lengkap, nip_admin, departemen },
      status_keberhasilan: 'BERHASIL',
    });

    return res;
  });

  invalidateAdminAuthCache(actor.id_admin);
  serverCache.del(`profil:${actor.id_admin}`);
  return updated;
}

export async function listAuditLogsService(filters = {}) {
  return listAuditLogsRepo(filters);
}

export { ServiceError };

