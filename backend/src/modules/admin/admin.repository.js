/**
 * ============================================================================
 * REPOSITORY LAYER: QUERY PARAMETERIZED POSTGRESQL UNTUK FITUR ADMIN
 * File: backend/src/modules/admin/admin.repository.js
 * Mengacu pada: Bab 4.3 & Lampiran B SKPL-1000 Revisi C
 * ============================================================================
 */

import { query } from '../../config/db.js';

/**
 * Mencatat aktivitas Admin ke tabel admin_audit_logs & memperbarui admins.last_audit_log
 */
export async function insertAuditLogRepo(executor = query, entry = {}) {
  const {
    id_admin = null,
    nama_admin = 'Admin PoluSee',
    email_admin = '',
    jenis_aktivitas,
    modul,
    entitas_id = null,
    deskripsi_aktivitas,
    detail_perubahan = {},
    status_keberhasilan = 'BERHASIL',
    ip_address = null,
  } = entry;

  const res = await executor(
    `INSERT INTO admin_audit_logs (
       id_admin, nama_admin, email_admin, jenis_aktivitas, modul,
       entitas_id, deskripsi_aktivitas, detail_perubahan, status_keberhasilan, ip_address
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10)
     RETURNING *`,
    [
      id_admin,
      nama_admin,
      email_admin,
      jenis_aktivitas,
      modul,
      entitas_id != null ? String(entitas_id) : null,
      deskripsi_aktivitas,
      JSON.stringify(detail_perubahan || {}),
      status_keberhasilan,
      ip_address,
    ]
  );

  if (id_admin) {
    await executor(
      `UPDATE admins SET last_audit_log = CURRENT_TIMESTAMP WHERE id_akun = $1`,
      [id_admin]
    );
  }

  return res?.rows?.[0] || null;
}

export async function listAuditLogsRepo({ modul = '', jenis = '', search = '', limit = 50, offset = 0 } = {}) {
  const conditions = [];
  const params = [];

  if (modul && modul !== 'SEMUA') {
    params.push(modul.trim().toUpperCase());
    conditions.push(`UPPER(l.modul) = $${params.length}`);
  }
  if (jenis && jenis !== 'SEMUA') {
    params.push(jenis.trim().toUpperCase());
    conditions.push(`UPPER(l.jenis_aktivitas) = $${params.length}`);
  }
  if (search && search.trim()) {
    params.push(`%${search.trim()}%`);
    conditions.push(
      `(l.deskripsi_aktivitas ILIKE $${params.length} OR l.nama_admin ILIKE $${params.length} OR COALESCE(l.entitas_id, '') ILIKE $${params.length})`
    );
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const safeLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
  const safeOffset = Math.max(0, parseInt(offset, 10) || 0);

  const countRes = await query(
    `SELECT COUNT(*)::int AS total FROM admin_audit_logs l ${whereSql}`,
    params
  );

  params.push(safeLimit, safeOffset);
  const rowsRes = await query(
    `SELECT l.id_audit, l.id_admin,
            COALESCE(NULLIF(l.nama_admin, ''), a.nama_lengkap, 'Admin PoluSee') AS nama_admin,
            COALESCE(NULLIF(l.email_admin, ''), a.email, '') AS email_admin,
            l.jenis_aktivitas, l.modul, l.entitas_id, l.deskripsi_aktivitas,
            l.detail_perubahan, l.status_keberhasilan, l.ip_address, l.created_at
     FROM admin_audit_logs l
     LEFT JOIN akun a ON l.id_admin = a.id_akun
     ${whereSql}
     ORDER BY l.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return {
    total: countRes?.rows?.[0]?.total || 0,
    logs: rowsRes?.rows || [],
  };
}

export async function getEntityAuditHistoryRepo(modul, entitasId) {
  const res = await query(
    `SELECT l.id_audit, l.id_admin,
            COALESCE(NULLIF(l.nama_admin, ''), a.nama_lengkap, 'Admin PoluSee') AS nama_admin,
            l.jenis_aktivitas, l.modul, l.entitas_id, l.deskripsi_aktivitas,
            l.detail_perubahan, l.status_keberhasilan, l.created_at
     FROM admin_audit_logs l
     LEFT JOIN akun a ON l.id_admin = a.id_akun
     WHERE UPPER(l.modul) = UPPER($1) AND l.entitas_id = $2
     ORDER BY l.created_at DESC
     LIMIT 25`,
    [modul, String(entitasId)]
  );
  return res?.rows || [];
}

// ============================================================================
// A. DASHBOARD RINGKASAN & ANALITIK ADMIN
// ============================================================================
export async function getDashboardSummaryRepo() {
  const [
    countsRes,
    categoryRes,
    trendRes,
    hourlyLogTrendRes,
    pendingReportsRes,
    pendingPostsRes,
    recentAuditRes,
  ] = await Promise.all([
    query(`
      SELECT
        (SELECT COUNT(*)::int FROM data_aqi) AS total_data_aqi,
        (SELECT COUNT(*)::int FROM riwayat_aqi_log) AS total_riwayat_aqi_log,
        (SELECT COUNT(*)::int FROM akun WHERE role = 'USER') AS total_pengguna,
        (SELECT COUNT(*)::int FROM akun WHERE role = 'ADMIN') AS total_admin,
        (SELECT COUNT(*)::int FROM post_komunitas WHERE status_moderasi != 'DIHAPUS') AS total_post_komunitas,
        (SELECT COUNT(*)::int FROM post_komunitas WHERE status_moderasi = 'AKTIF') AS post_aktif,
        (SELECT COUNT(*)::int FROM post_komunitas WHERE status_moderasi = 'DISEMBUNYIKAN') AS post_disembunyikan,
        (SELECT COUNT(*)::int FROM post_komunitas WHERE status_moderasi = 'DIHAPUS') AS post_dihapus,
        (SELECT COUNT(*)::int FROM post_komunitas WHERE status_moderasi = 'AKTIF' AND moderated_at IS NULL) AS post_menunggu_moderasi,
        (SELECT COUNT(*)::int FROM laporan_polusi) AS total_laporan_polusi,
        (SELECT COUNT(*)::int FROM laporan_polusi WHERE status_verifikasi = 'PENDING') AS laporan_menunggu_verifikasi,
        (SELECT COUNT(*)::int FROM laporan_polusi WHERE status_verifikasi = 'TERVERIFIKASI') AS laporan_terverifikasi,
        (SELECT COUNT(*)::int FROM laporan_polusi WHERE status_verifikasi = 'DITOLAK') AS laporan_ditolak,
        (SELECT COUNT(*)::int FROM konten_edukasi WHERE status_publikasi = 'PUBLISHED') AS edukasi_published,
        (SELECT COUNT(*)::int FROM konten_edukasi WHERE status_publikasi = 'DRAFT') AS edukasi_draft,
        (SELECT COUNT(*)::int FROM konten_edukasi WHERE status_publikasi = 'ARCHIVED') AS edukasi_archived,
        (SELECT COUNT(*)::int FROM rekomendasi_kesehatan) AS total_rekomendasi
    `),
    query(`
      SELECT kategori_level,
             COUNT(*)::int AS jumlah,
             ROUND(AVG(nilai_aqi))::int AS rata_aqi,
             MIN(nilai_aqi)::int AS min_aqi,
             MAX(nilai_aqi)::int AS max_aqi
      FROM data_aqi
      GROUP BY kategori_level
      ORDER BY MIN(nilai_aqi) ASC
    `),
    query(`
      SELECT id_aqi, nama_lokasi, nilai_aqi, kategori_level, pm25, pm10,
             COALESCE(sumber_data, 'ADMIN_INPUT') AS sumber_data,
             waktu_ukur
      FROM data_aqi
      ORDER BY waktu_ukur DESC
      LIMIT 24
    `),
    query(`
      SELECT lokasi AS nama_lokasi, nilai_aqi, kategori AS kategori_level, pm25, pm10,
             'EXTERNAL_API' AS sumber_data, waktu_catat AS waktu_ukur
      FROM riwayat_aqi_log
      ORDER BY waktu_catat DESC
      LIMIT 24
    `),
    query(`
      SELECT l.id_laporan, l.nomor_tiket, l.kategori_polusi, l.deskripsi_kejadian,
             l.alamat_lokasi, l.waktu_lapor, l.status_verifikasi,
             COALESCE(a.nama_lengkap, 'Pengguna PoluSee') AS nama_pelapor
      FROM laporan_polusi l
      LEFT JOIN akun a ON l.id_user = a.id_akun
      WHERE l.status_verifikasi = 'PENDING'
      ORDER BY l.waktu_lapor DESC
      LIMIT 6
    `),
    query(`
      SELECT p.id_post, p.judul_post, p.isi_konten, p.status_moderasi, p.created_at,
             COALESCE(a.nama_lengkap, 'Pengguna PoluSee') AS nama_pengguna,
             COALESCE(NULLIF(p.lokasi_post, ''), l.alamat_lokasi, u.lokasi_default, 'Samarinda') AS lokasi
      FROM post_komunitas p
      LEFT JOIN laporan_polusi l ON p.id_post = l.id_post
      LEFT JOIN akun a ON p.id_user = a.id_akun
      LEFT JOIN users u ON p.id_user = u.id_akun
      WHERE p.status_moderasi = 'AKTIF' AND p.moderated_at IS NULL
      ORDER BY p.created_at DESC
      LIMIT 6
    `),
    query(`
      SELECT l.id_audit, l.id_admin,
              COALESCE(NULLIF(l.nama_admin, ''), a.nama_lengkap, 'Admin PoluSee') AS nama_admin,
              l.jenis_aktivitas, l.modul, l.entitas_id, l.deskripsi_aktivitas,
              l.status_keberhasilan, l.created_at
      FROM admin_audit_logs l
      LEFT JOIN akun a ON l.id_admin = a.id_akun
      ORDER BY l.created_at DESC
      LIMIT 10
    `),
  ]);

  return {
    metrics: countsRes?.rows?.[0] || {},
    categoryBreakdown: categoryRes?.rows || [],
    aqiTrend: (trendRes?.rows || []).reverse(),
    hourlyLogTrend: (hourlyLogTrendRes?.rows || []).reverse(),
    pendingReports: pendingReportsRes?.rows || [],
    pendingPosts: pendingPostsRes?.rows || [],
    recentActivities: recentAuditRes?.rows || [],
  };
}

// ============================================================================
// B. UC-12 / FR-12: MONITORING & INPUT DATA AQI
// ============================================================================
export async function listDataAqiRepo({
  search = '',
  kategori = '',
  sumber = '',
  dari = '',
  sampai = '',
  sortBy = 'waktu_ukur',
  sortDir = 'desc',
  limit = 100,
  offset = 0,
} = {}) {
  const conditions = [];
  const params = [];

  if (search && search.trim()) {
    params.push(`%${search.trim()}%`);
    conditions.push(`d.nama_lokasi ILIKE $${params.length}`);
  }
  if (kategori && kategori !== 'SEMUA' && kategori !== 'Semua') {
    params.push(kategori.trim());
    conditions.push(`LOWER(d.kategori_level) = LOWER($${params.length})`);
  }
  if (sumber && sumber !== 'SEMUA' && sumber !== 'Semua') {
    params.push(sumber.trim().toUpperCase());
    conditions.push(`UPPER(COALESCE(d.sumber_data, 'ADMIN_INPUT')) = $${params.length}`);
  }
  if (dari) {
    const startDate = new Date(dari);
    if (!Number.isNaN(startDate.getTime())) {
      params.push(startDate.toISOString());
      conditions.push(`d.waktu_ukur >= $${params.length}`);
    }
  }
  if (sampai) {
    const endDate = new Date(sampai);
    if (!Number.isNaN(endDate.getTime())) {
      // Jika hanya tanggal YYYY-MM-DD, sertakan hingga akhir hari
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(sampai).trim())) {
        endDate.setHours(23, 59, 59, 999);
      }
      params.push(endDate.toISOString());
      conditions.push(`d.waktu_ukur <= $${params.length}`);
    }
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const safeSortCol = sortBy === 'nilai_aqi' ? 'd.nilai_aqi' : 'd.waktu_ukur';
  const safeSortDir = String(sortDir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const safeLimit = Math.min(250, Math.max(1, parseInt(limit, 10) || 100));
  const safeOffset = Math.max(0, parseInt(offset, 10) || 0);

  const countRes = await query(`SELECT COUNT(*)::int AS total FROM data_aqi d ${whereSql}`, params);

  params.push(safeLimit, safeOffset);
  const rowsRes = await query(
    `SELECT d.id_aqi, d.nama_lokasi, d.latitude, d.longitude, d.nilai_aqi, d.kategori_level,
            d.pm25, d.pm10, d.co, d.o3, d.waktu_ukur,
            COALESCE(d.sumber_data, 'ADMIN_INPUT') AS sumber_data,
            d.id_admin, d.updated_by, d.updated_at,
            COALESCE(a_upd.nama_lengkap, a_ins.nama_lengkap) AS admin_penanggung_jawab
     FROM data_aqi d
     LEFT JOIN akun a_ins ON d.id_admin = a_ins.id_akun
     LEFT JOIN akun a_upd ON d.updated_by = a_upd.id_akun
     ${whereSql}
     ORDER BY ${safeSortCol} ${safeSortDir}, d.id_aqi DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return {
    total: countRes?.rows?.[0]?.total || 0,
    items: rowsRes?.rows || [],
  };
}

export async function getDataAqiByIdRepo(idAqi) {
  const res = await query(
    `SELECT d.id_aqi, d.nama_lokasi, d.latitude, d.longitude, d.nilai_aqi, d.kategori_level,
            d.pm25, d.pm10, d.co, d.o3, d.waktu_ukur,
            COALESCE(d.sumber_data, 'ADMIN_INPUT') AS sumber_data,
            d.id_admin, d.updated_by, d.updated_at,
            COALESCE(a_upd.nama_lengkap, a_ins.nama_lengkap) AS admin_penanggung_jawab
     FROM data_aqi d
     LEFT JOIN akun a_ins ON d.id_admin = a_ins.id_akun
     LEFT JOIN akun a_upd ON d.updated_by = a_upd.id_akun
     WHERE d.id_aqi = $1
     LIMIT 1`,
    [idAqi]
  );
  return res?.rows?.[0] || null;
}

export async function createDataAqiRepo(executor, data, adminId) {
  const res = await executor(
    `INSERT INTO data_aqi (
       nama_lokasi, latitude, longitude, nilai_aqi, kategori_level,
       pm25, pm10, co, o3, waktu_ukur, sumber_data, id_admin, updated_by, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12, CURRENT_TIMESTAMP)
     RETURNING *`,
    [
      data.nama_lokasi,
      data.latitude,
      data.longitude,
      data.nilai_aqi,
      data.kategori_level,
      data.pm25,
      data.pm10,
      data.co,
      data.o3,
      data.waktu_ukur,
      data.sumber_data || 'ADMIN_INPUT',
      adminId,
    ]
  );
  return res?.rows?.[0] || null;
}

export async function updateDataAqiRepo(executor, idAqi, data, adminId) {
  const res = await executor(
    `UPDATE data_aqi
     SET nama_lokasi = $1,
         latitude = $2,
         longitude = $3,
         nilai_aqi = $4,
         kategori_level = $5,
         pm25 = $6,
         pm10 = $7,
         co = $8,
         o3 = $9,
         waktu_ukur = $10,
         sumber_data = COALESCE($11, sumber_data),
         updated_by = $12,
         updated_at = CURRENT_TIMESTAMP
     WHERE id_aqi = $13
     RETURNING *`,
    [
      data.nama_lokasi,
      data.latitude,
      data.longitude,
      data.nilai_aqi,
      data.kategori_level,
      data.pm25,
      data.pm10,
      data.co,
      data.o3,
      data.waktu_ukur,
      data.sumber_data || null,
      adminId,
      idAqi,
    ]
  );
  return res?.rows?.[0] || null;
}

export async function deleteDataAqiRepo(executor, idAqi) {
  const res = await executor(`DELETE FROM data_aqi WHERE id_aqi = $1 RETURNING *`, [idAqi]);
  return res?.rows?.[0] || null;
}

// ============================================================================
// C. UC-13 / FR-13: KELOLA REKOMENDASI KESEHATAN
// ============================================================================
export async function listRekomendasiRepo({ search = '' } = {}) {
  const params = [];
  let whereSql = '';
  if (search && search.trim()) {
    params.push(`%${search.trim()}%`);
    whereSql = `WHERE r.kategori_aqi ILIKE $1 OR r.saran_aktivitas_luar ILIKE $1 OR r.saran_perlindungan_diri ILIKE $1`;
  }

  const res = await query(
    `SELECT r.id_rekomendasi, r.batas_bawah_aqi, r.batas_atas_aqi, r.kategori_aqi,
            r.saran_aktivitas_luar, r.saran_perlindungan_diri, r.saran_kelompok_rentan,
            r.updated_by, r.updated_at,
            a.nama_lengkap AS updated_by_nama,
            a.email AS updated_by_email
     FROM rekomendasi_kesehatan r
     LEFT JOIN akun a ON r.updated_by = a.id_akun
     ${whereSql}
     ORDER BY r.batas_bawah_aqi ASC`,
    params
  );
  return res?.rows || [];
}

export async function getRekomendasiByIdRepo(idRekomendasi) {
  const res = await query(
    `SELECT r.id_rekomendasi, r.batas_bawah_aqi, r.batas_atas_aqi, r.kategori_aqi,
            r.saran_aktivitas_luar, r.saran_perlindungan_diri, r.saran_kelompok_rentan,
            r.updated_by, r.updated_at,
            a.nama_lengkap AS updated_by_nama,
            a.email AS updated_by_email
     FROM rekomendasi_kesehatan r
     LEFT JOIN akun a ON r.updated_by = a.id_akun
     WHERE r.id_rekomendasi = $1
     LIMIT 1`,
    [idRekomendasi]
  );
  return res?.rows?.[0] || null;
}

export async function createRekomendasiRepo(executor, data, adminId) {
  const res = await executor(
    `INSERT INTO rekomendasi_kesehatan (
       batas_bawah_aqi, batas_atas_aqi, kategori_aqi,
       saran_aktivitas_luar, saran_perlindungan_diri, saran_kelompok_rentan,
       updated_by, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)
     RETURNING *`,
    [
      data.batas_bawah_aqi,
      data.batas_atas_aqi,
      data.kategori_aqi,
      data.saran_aktivitas_luar,
      data.saran_perlindungan_diri,
      data.saran_kelompok_rentan,
      adminId,
    ]
  );
  return res?.rows?.[0] || null;
}

export async function updateRekomendasiRepo(executor, idRekomendasi, data, adminId) {
  const res = await executor(
    `UPDATE rekomendasi_kesehatan
     SET batas_bawah_aqi = $1,
         batas_atas_aqi = $2,
         kategori_aqi = $3,
         saran_aktivitas_luar = $4,
         saran_perlindungan_diri = $5,
         saran_kelompok_rentan = $6,
         updated_by = $7,
         updated_at = CURRENT_TIMESTAMP
     WHERE id_rekomendasi = $8
     RETURNING *`,
    [
      data.batas_bawah_aqi,
      data.batas_atas_aqi,
      data.kategori_aqi,
      data.saran_aktivitas_luar,
      data.saran_perlindungan_diri,
      data.saran_kelompok_rentan,
      adminId,
      idRekomendasi,
    ]
  );
  return res?.rows?.[0] || null;
}

export async function deleteRekomendasiRepo(executor, idRekomendasi) {
  const res = await executor(
    `DELETE FROM rekomendasi_kesehatan WHERE id_rekomendasi = $1 RETURNING *`,
    [idRekomendasi]
  );
  return res?.rows?.[0] || null;
}

// ============================================================================
// D.1 UC-14 / FR-14 BAGIAN 1: MODERASI POSTINGAN KOMUNITAS
// ============================================================================
export async function listPostsModerasiRepo({
  search = '',
  status = '',
  antrean = '',
  limit = 100,
  offset = 0,
} = {}) {
  const conditions = [];
  const params = [];

  if (status && status !== 'SEMUA' && status !== 'Semua') {
    params.push(status.trim().toUpperCase());
    conditions.push(`p.status_moderasi::text = $${params.length}`);
  }
  if (antrean === 'true' || antrean === '1') {
    conditions.push(`(p.status_moderasi = 'AKTIF' AND p.moderated_at IS NULL)`);
  }
  if (search && search.trim()) {
    params.push(`%${search.trim()}%`);
    conditions.push(
      `(p.judul_post ILIKE $${params.length}
        OR p.isi_konten ILIKE $${params.length}
        OR COALESCE(a.nama_lengkap, '') ILIKE $${params.length}
        OR COALESCE(l.alamat_lokasi, p.lokasi_post, u.lokasi_default, '') ILIKE $${params.length})`
    );
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const safeLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 100));
  const safeOffset = Math.max(0, parseInt(offset, 10) || 0);

  const countRes = await query(
    `SELECT COUNT(*)::int AS total
     FROM post_komunitas p
     LEFT JOIN laporan_polusi l ON p.id_post = l.id_post
     LEFT JOIN akun a ON p.id_user = a.id_akun
     LEFT JOIN users u ON p.id_user = u.id_akun
     ${whereSql}`,
    params
  );

  params.push(safeLimit, safeOffset);
  const rowsRes = await query(
    `SELECT p.id_post, p.id_user, p.judul_post, p.isi_konten, p.jumlah_like,
            p.status_moderasi, p.status_moderasi_sebelumnya,
            p.moderated_by, p.moderated_at, p.catatan_moderasi, p.created_at,
            COALESCE(NULLIF(p.media_lampiran, ''), l.url_foto_bukti) AS photo_url,
            COALESCE(NULLIF(p.lokasi_post, ''), l.alamat_lokasi, u.lokasi_default, 'Samarinda') AS lokasi,
            COALESCE(a.nama_lengkap, 'Pengguna PoluSee') AS nama_pengguna,
            COALESCE(a.email, '') AS email_pengguna,
            u.foto_profil,
            adm_akun.nama_lengkap AS moderated_by_nama,
            l.id_laporan, l.nomor_tiket, l.kategori_polusi, l.status_verifikasi,
            (SELECT COUNT(*)::int FROM komentar_post kp WHERE kp.id_post = p.id_post) AS jumlah_komentar
     FROM post_komunitas p
     LEFT JOIN laporan_polusi l ON p.id_post = l.id_post
     LEFT JOIN akun a ON p.id_user = a.id_akun
     LEFT JOIN users u ON p.id_user = u.id_akun
     LEFT JOIN akun adm_akun ON p.moderated_by = adm_akun.id_akun
     ${whereSql}
     ORDER BY p.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return {
    total: countRes?.rows?.[0]?.total || 0,
    items: rowsRes?.rows || [],
  };
}

export async function getPostModerasiByIdRepo(idPost) {
  const res = await query(
    `SELECT p.id_post, p.id_user, p.judul_post, p.isi_konten, p.jumlah_like,
            p.status_moderasi, p.status_moderasi_sebelumnya,
            p.moderated_by, p.moderated_at, p.catatan_moderasi, p.created_at,
            COALESCE(NULLIF(p.media_lampiran, ''), l.url_foto_bukti) AS photo_url,
            COALESCE(NULLIF(p.lokasi_post, ''), l.alamat_lokasi, u.lokasi_default, 'Samarinda') AS lokasi,
            COALESCE(a.nama_lengkap, 'Pengguna PoluSee') AS nama_pengguna,
            COALESCE(a.email, '') AS email_pengguna,
            u.foto_profil,
            adm_akun.nama_lengkap AS moderated_by_nama,
            l.id_laporan, l.nomor_tiket, l.kategori_polusi, l.status_verifikasi,
            l.latitude, l.longitude
     FROM post_komunitas p
     LEFT JOIN laporan_polusi l ON p.id_post = l.id_post
     LEFT JOIN akun a ON p.id_user = a.id_akun
     LEFT JOIN users u ON p.id_user = u.id_akun
     LEFT JOIN akun adm_akun ON p.moderated_by = adm_akun.id_akun
     WHERE p.id_post = $1
     LIMIT 1`,
    [idPost]
  );

  const post = res?.rows?.[0] || null;
  if (!post) return null;

  const commentsRes = await query(
    `SELECT kp.id_komentar, kp.isi_komentar, kp.created_at,
            COALESCE(kp.nama_pengguna, a.nama_lengkap, 'Pengguna PoluSee') AS nama_pengguna
     FROM komentar_post kp
     LEFT JOIN akun a ON kp.id_user = a.id_akun
     WHERE kp.id_post = $1
     ORDER BY kp.created_at ASC`,
    [idPost]
  );

  const auditHistory = await getEntityAuditHistoryRepo('MODERASI_POST', idPost);

  return {
    ...post,
    komentar: commentsRes?.rows || [],
    riwayat_moderasi: auditHistory,
  };
}

export async function updatePostModerasiRepo(
  executor,
  idPost,
  { status_moderasi, status_sebelumnya, catatan_moderasi, adminId }
) {
  const res = await executor(
    `UPDATE post_komunitas
     SET status_moderasi = $1::status_moderasi_enum,
         status_moderasi_sebelumnya = $2,
         catatan_moderasi = $3,
         moderated_by = $4,
         moderated_at = CURRENT_TIMESTAMP
     WHERE id_post = $5
     RETURNING id_post, id_user, judul_post, isi_konten, status_moderasi,
               status_moderasi_sebelumnya, catatan_moderasi, moderated_by, moderated_at, created_at`,
    [status_moderasi, status_sebelumnya || null, catatan_moderasi || null, adminId, idPost]
  );
  return res?.rows?.[0] || null;
}

// ============================================================================
// D.2 UC-14 / FR-14 BAGIAN 2: VERIFIKASI LAPORAN POLUSI
// ============================================================================
export async function listLaporanPolusiRepo({
  search = '',
  status = '',
  kategori = '',
  limit = 100,
  offset = 0,
} = {}) {
  const conditions = [];
  const params = [];

  if (status && status !== 'SEMUA' && status !== 'Semua') {
    params.push(status.trim().toUpperCase());
    conditions.push(`l.status_verifikasi::text = $${params.length}`);
  }
  if (kategori && kategori !== 'SEMUA' && kategori !== 'Semua') {
    params.push(`%${kategori.trim()}%`);
    conditions.push(`l.kategori_polusi ILIKE $${params.length}`);
  }
  if (search && search.trim()) {
    params.push(`%${search.trim()}%`);
    conditions.push(
      `(l.nomor_tiket ILIKE $${params.length}
        OR l.deskripsi_kejadian ILIKE $${params.length}
        OR l.alamat_lokasi ILIKE $${params.length}
        OR COALESCE(a.nama_lengkap, '') ILIKE $${params.length})`
    );
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const safeLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 100));
  const safeOffset = Math.max(0, parseInt(offset, 10) || 0);

  const countRes = await query(
    `SELECT COUNT(*)::int AS total
     FROM laporan_polusi l
     LEFT JOIN akun a ON l.id_user = a.id_akun
     ${whereSql}`,
    params
  );

  params.push(safeLimit, safeOffset);
  const rowsRes = await query(
    `SELECT l.id_laporan, l.nomor_tiket, l.id_post, l.id_user,
            l.kategori_polusi, l.deskripsi_kejadian, l.alamat_lokasi,
            l.latitude, l.longitude,
            COALESCE(NULLIF(l.url_foto_bukti, ''), p.media_lampiran) AS foto_bukti,
            l.status_verifikasi, l.status_verifikasi_sebelumnya,
            l.verified_by, l.verified_at, l.catatan_verifikasi, l.waktu_lapor,
            COALESCE(a.nama_lengkap, 'Pengguna PoluSee') AS nama_pelapor,
            COALESCE(a.email, '') AS email_pelapor,
            adm_akun.nama_lengkap AS verified_by_nama,
            p.status_moderasi AS status_moderasi_post
     FROM laporan_polusi l
     LEFT JOIN post_komunitas p ON l.id_post = p.id_post
     LEFT JOIN akun a ON l.id_user = a.id_akun
     LEFT JOIN akun adm_akun ON l.verified_by = adm_akun.id_akun
     ${whereSql}
     ORDER BY
       CASE WHEN l.status_verifikasi = 'PENDING' THEN 0 ELSE 1 END ASC,
       l.waktu_lapor DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return {
    total: countRes?.rows?.[0]?.total || 0,
    items: rowsRes?.rows || [],
  };
}

export async function getLaporanPolusiByIdRepo(idOrTicket) {
  const cleanStr = String(idOrTicket || '').trim();
  const numId = Number(cleanStr);
  const isNum = !Number.isNaN(numId) && numId > 0 && /^\d+$/.test(cleanStr);

  const res = await query(
    `SELECT l.id_laporan, l.nomor_tiket, l.id_post, l.id_user,
            l.kategori_polusi, l.deskripsi_kejadian, l.alamat_lokasi,
            l.latitude, l.longitude,
            COALESCE(NULLIF(l.url_foto_bukti, ''), p.media_lampiran) AS foto_bukti,
            l.status_verifikasi, l.status_verifikasi_sebelumnya,
            l.verified_by, l.verified_at, l.catatan_verifikasi, l.waktu_lapor,
            COALESCE(a.nama_lengkap, 'Pengguna PoluSee') AS nama_pelapor,
            COALESCE(a.email, '') AS email_pelapor,
            adm_akun.nama_lengkap AS verified_by_nama,
            p.status_moderasi AS status_moderasi_post
     FROM laporan_polusi l
     LEFT JOIN post_komunitas p ON l.id_post = p.id_post
     LEFT JOIN akun a ON l.id_user = a.id_akun
     LEFT JOIN akun adm_akun ON l.verified_by = adm_akun.id_akun
     WHERE ${isNum ? 'l.id_laporan = $1' : 'l.nomor_tiket = $1'}
     LIMIT 1`,
    [isNum ? numId : cleanStr]
  );

  const laporan = res?.rows?.[0] || null;
  if (!laporan) return null;

  const history = await getEntityAuditHistoryRepo('VERIFIKASI_LAPORAN', laporan.id_laporan);

  return {
    ...laporan,
    riwayat_verifikasi: history,
  };
}

export async function updateLaporanVerifikasiRepo(
  executor,
  idLaporan,
  { status_verifikasi, status_sebelumnya, catatan_verifikasi, adminId }
) {
  const res = await executor(
    `UPDATE laporan_polusi
     SET status_verifikasi = $1::status_verifikasi_enum,
         status_verifikasi_sebelumnya = $2,
         catatan_verifikasi = $3,
         verified_by = $4,
         verified_at = CURRENT_TIMESTAMP
     WHERE id_laporan = $5
     RETURNING id_laporan, nomor_tiket, id_post, id_user, kategori_polusi, deskripsi_kejadian,
               alamat_lokasi, latitude, longitude, status_verifikasi, status_verifikasi_sebelumnya,
               verified_by, verified_at, catatan_verifikasi, waktu_lapor`,
    [status_verifikasi, status_sebelumnya || null, catatan_verifikasi || null, adminId, idLaporan]
  );
  return res?.rows?.[0] || null;
}

// ============================================================================
// E. UC-15 / FR-15: KELOLA & PUBLIKASI KONTEN EDUKASI
// ============================================================================
export async function listEdukasiAdminRepo({ search = '', kategori = '', status = '' } = {}) {
  const conditions = [];
  const params = [];

  if (status && status !== 'SEMUA' && status !== 'Semua') {
    params.push(status.trim().toUpperCase());
    conditions.push(`k.status_publikasi::text = $${params.length}`);
  }
  if (kategori && kategori !== 'SEMUA' && kategori !== 'Semua') {
    params.push(kategori.trim());
    conditions.push(`LOWER(k.kategori_topik) = LOWER($${params.length})`);
  }
  if (search && search.trim()) {
    params.push(`%${search.trim()}%`);
    conditions.push(
      `(k.judul_konten ILIKE $${params.length} OR k.kategori_topik ILIKE $${params.length} OR k.isi_materi ILIKE $${params.length})`
    );
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const res = await query(
    `SELECT k.id_konten, k.judul_konten, k.kategori_topik, k.isi_materi, k.media_url,
            k.ringkasan, COALESCE(k.estimasi_menit, 4) AS estimasi_menit,
            COALESCE(k.target_pembaca, 'Semua orang') AS target_pembaca,
            k.status_publikasi, k.id_admin, k.updated_by, k.published_at, k.updated_at,
            COALESCE(a_author.nama_lengkap, 'Admin PoluSee') AS nama_admin,
            a_upd.nama_lengkap AS updated_by_nama,
            (SELECT COUNT(*)::int FROM ulasan_edukasi u WHERE u.id_konten = k.id_konten) AS jumlah_ulasan,
            (SELECT ROUND(AVG(u.rating)::numeric, 1) FROM ulasan_edukasi u WHERE u.id_konten = k.id_konten) AS rata_rating
     FROM konten_edukasi k
     LEFT JOIN akun a_author ON k.id_admin = a_author.id_akun
     LEFT JOIN akun a_upd ON k.updated_by = a_upd.id_akun
     ${whereSql}
     ORDER BY COALESCE(k.updated_at, k.published_at) DESC, k.id_konten DESC`,
    params
  );

  return res?.rows || [];
}

export async function getEdukasiAdminByIdRepo(idKonten) {
  const res = await query(
    `SELECT k.id_konten, k.judul_konten, k.kategori_topik, k.isi_materi, k.media_url,
            k.ringkasan, COALESCE(k.estimasi_menit, 4) AS estimasi_menit,
            COALESCE(k.target_pembaca, 'Semua orang') AS target_pembaca,
            k.status_publikasi, k.id_admin, k.updated_by, k.published_at, k.updated_at,
            COALESCE(a_author.nama_lengkap, 'Admin PoluSee') AS nama_admin,
            a_upd.nama_lengkap AS updated_by_nama
     FROM konten_edukasi k
     LEFT JOIN akun a_author ON k.id_admin = a_author.id_akun
     LEFT JOIN akun a_upd ON k.updated_by = a_upd.id_akun
     WHERE k.id_konten = $1
     LIMIT 1`,
    [idKonten]
  );

  const item = res?.rows?.[0] || null;
  if (!item) return null;

  const ulasanRes = await query(
    `SELECT u.id_ulasan, u.isi_ulasan, u.rating, u.is_edited, u.created_at, a.nama_lengkap
     FROM ulasan_edukasi u
     LEFT JOIN akun a ON u.id_user = a.id_akun
     WHERE u.id_konten = $1
     ORDER BY u.created_at DESC`,
    [idKonten]
  );

  const history = await getEntityAuditHistoryRepo('EDUKASI', idKonten);

  return {
    ...item,
    ulasan: ulasanRes?.rows || [],
    riwayat_audit: history,
  };
}

export async function createEdukasiAdminRepo(executor, data, adminId) {
  const res = await executor(
    `INSERT INTO konten_edukasi (
       judul_konten, kategori_topik, isi_materi, media_url,
       ringkasan, estimasi_menit, target_pembaca,
       status_publikasi, id_admin, updated_by, published_at, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::status_publikasi_enum, $9, $9, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
     RETURNING *`,
    [
      data.judul_konten,
      data.kategori_topik,
      data.isi_materi,
      data.media_url || '',
      data.ringkasan || null,
      data.estimasi_menit || 4,
      data.target_pembaca || 'Semua orang',
      data.status_publikasi,
      adminId,
    ]
  );
  return res?.rows?.[0] || null;
}

export async function updateEdukasiAdminRepo(executor, idKonten, data, adminId, prevStatus = null) {
  const updatePublishedAt =
    data.status_publikasi === 'PUBLISHED' && prevStatus !== 'PUBLISHED';

  const res = await executor(
    `UPDATE konten_edukasi
     SET judul_konten = $1,
         kategori_topik = $2,
         isi_materi = $3,
         media_url = $4,
         ringkasan = $5,
         estimasi_menit = $6,
         target_pembaca = $7,
         status_publikasi = $8::status_publikasi_enum,
         id_admin = COALESCE(id_admin, $9),
         updated_by = $9,
         published_at = CASE WHEN $10 THEN CURRENT_TIMESTAMP ELSE published_at END,
         updated_at = CURRENT_TIMESTAMP
     WHERE id_konten = $11
     RETURNING *`,
    [
      data.judul_konten,
      data.kategori_topik,
      data.isi_materi,
      data.media_url || '',
      data.ringkasan || null,
      data.estimasi_menit || 4,
      data.target_pembaca || 'Semua orang',
      data.status_publikasi,
      adminId,
      updatePublishedAt,
      idKonten,
    ]
  );
  return res?.rows?.[0] || null;
}

export async function updateEdukasiStatusRepo(executor, idKonten, statusPublikasi, adminId, prevStatus = null) {
  const updatePublishedAt =
    statusPublikasi === 'PUBLISHED' && prevStatus !== 'PUBLISHED';

  const res = await executor(
    `UPDATE konten_edukasi
     SET status_publikasi = $1::status_publikasi_enum,
         id_admin = COALESCE(id_admin, $2),
         updated_by = $2,
         published_at = CASE WHEN $3 THEN CURRENT_TIMESTAMP ELSE published_at END,
         updated_at = CURRENT_TIMESTAMP
     WHERE id_konten = $4
     RETURNING *`,
    [statusPublikasi, adminId, updatePublishedAt, idKonten]
  );
  return res?.rows?.[0] || null;
}

export async function deleteEdukasiAdminRepo(executor, idKonten) {
  const res = await executor(`DELETE FROM konten_edukasi WHERE id_konten = $1 RETURNING *`, [idKonten]);
  return res?.rows?.[0] || null;
}

// ============================================================================
// F. PROFIL AKUN ADMIN YANG SEDANG LOGIN
// ============================================================================
export async function getAdminProfileRepo(adminId, executor = query) {
  const res = await executor(
    `SELECT a.id_akun, a.nama_lengkap, a.email, a.role, a.status_aktif,
            a.created_at, a.updated_at,
            adm.nip_admin, adm.departemen, adm.last_audit_log,
            (SELECT COUNT(*)::int FROM admin_audit_logs l WHERE l.id_admin = a.id_akun) AS total_aktivitas_audit,
            (SELECT COUNT(*)::int FROM konten_edukasi k WHERE k.id_admin = a.id_akun) AS total_konten_dibuat,
            (SELECT COUNT(*)::int FROM post_komunitas p WHERE p.moderated_by = a.id_akun) AS total_post_dimoderasi,
            (SELECT COUNT(*)::int FROM laporan_polusi lp WHERE lp.verified_by = a.id_akun) AS total_laporan_diverifikasi
     FROM akun a
     LEFT JOIN admins adm ON a.id_akun = adm.id_akun
     WHERE a.id_akun = $1
     LIMIT 1`,
    [adminId]
  );
  return res?.rows?.[0] || null;
}

export async function updateAdminProfileRepo(executor, adminId, { nama_lengkap, nip_admin, departemen }) {
  if (nama_lengkap && nama_lengkap.trim()) {
    await executor(
      `UPDATE akun SET nama_lengkap = $1, updated_at = CURRENT_TIMESTAMP WHERE id_akun = $2`,
      [nama_lengkap.trim(), adminId]
    );
  }

  await executor(
    `INSERT INTO admins (id_akun, nip_admin, departemen, last_audit_log)
     VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
     ON CONFLICT (id_akun) DO UPDATE
     SET nip_admin = COALESCE($2, admins.nip_admin),
         departemen = COALESCE(NULLIF($3, ''), admins.departemen),
         last_audit_log = CURRENT_TIMESTAMP`,
    [adminId, nip_admin ? nip_admin.trim() : null, departemen ? departemen.trim() : null]
  );

  return getAdminProfileRepo(adminId, executor);
}

