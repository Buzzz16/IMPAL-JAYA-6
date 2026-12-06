/**
 * ============================================================================
 * MODUL BACKEND: FORUM KOMUNITAS & LAPOR KEJADIAN POLUSI (UC-08, UC-09, UC-10)
 * File: backend/src/modules/komunitas/komunitas.controller.js
 * ============================================================================
 */

import crypto from 'node:crypto';
import { query, withTransaction } from '../../config/db.js';

const DEFAULT_AVATAR_URL =
  'https://images.unsplash.com/photo-1630678334641-0c5339dfd1a7?auto=format&fit=crop&w=500&q=85';
const DEFAULT_REPORT_PHOTO =
  'https://images.unsplash.com/photo-1555066657-4ea53882eaba?auto=format&fit=crop&w=1200&q=85';

function sanitizeImageInput(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

function generateTicketNumber() {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `#TKT-${year}-${suffix}`;
}

const VALID_CONDITIONS = new Set(['bagus', 'normal', 'buruk']);

function buildKategoriPolusi(condition, source, fallbackKategori = '') {
  const cleanCond = String(condition || '').trim().toLowerCase();
  const cleanSource = String(source || '').trim();
  const cleanFallback = String(fallbackKategori || '').trim();

  if (VALID_CONDITIONS.has(cleanCond) && cleanSource) {
    return `${cleanCond} · ${cleanSource}`.slice(0, 60);
  }
  if (cleanSource) return cleanSource.slice(0, 60);
  if (VALID_CONDITIONS.has(cleanCond)) return cleanCond;
  if (cleanFallback) return cleanFallback.slice(0, 60);
  return 'Asap & Debu';
}

function parseKategoriPolusi(rawKategori = '') {
  const raw = String(rawKategori || '').trim();
  if (!raw) return { condition: 'normal', source: '' };

  if (raw.includes(' · ')) {
    const [firstPart, ...rest] = raw.split(' · ');
    const condCandidate = firstPart.trim().toLowerCase();
    const restText = rest.join(' · ').trim();
    if (VALID_CONDITIONS.has(condCandidate)) {
      return { condition: condCandidate, source: restText };
    }
  }

  const lower = raw.toLowerCase();
  if (VALID_CONDITIONS.has(lower)) {
    return { condition: lower, source: '' };
  }

  return { condition: '', source: raw };
}

function stripTrailingCityFromArea(rawAddress = '', cityPart = '') {
  const addr = String(rawAddress || '').trim();
  const city = String(cityPart || '').trim();
  if (!addr || !city) return addr;
  const suffix = `, ${city}`;
  if (addr.toLowerCase().endsWith(suffix.toLowerCase())) {
    return addr.slice(0, -suffix.length).trim();
  }
  return addr;
}

function splitCaptionAndSuggestion(rawText = '') {
  const text = String(rawText || '').trim();
  const match = text.match(/^([\s\S]*?)\r?\n\r?\nSaran:\s*([\s\S]+)$/);
  if (!match) {
    return { caption: text, suggestion: '' };
  }
  return {
    caption: match[1].trim(),
    suggestion: match[2].trim(),
  };
}

export function mapSupabaseRowToReport(row, currentUserId = null) {
  const photo = row.photo_url || row.url_foto_bukti || row.media_lampiran || '';
  const parsedLikes =
    typeof row.likes_count === 'number'
      ? row.likes_count
      : parseInt(row.likes_count || '0', 10);
  const parsedComments = Array.isArray(row.comments) ? row.comments : [];
  const likedByArr = Array.isArray(row.liked_by) ? row.liked_by : [];
  const isLiked =
    typeof row.liked === 'boolean'
      ? row.liked
      : Boolean(currentUserId && likedByArr.includes(String(currentUserId)));

  const rawAddress = row.alamat_lokasi || 'Samarinda';
  const cityPart = rawAddress.includes(',')
    ? rawAddress.split(',').pop()?.trim() || 'Samarinda'
    : rawAddress;
  const cleanArea = stripTrailingCityFromArea(rawAddress, cityPart);
  const { condition, source } = parseKategoriPolusi(row.kategori_polusi);
  const { caption, suggestion } = splitCaptionAndSuggestion(
    row.isi_konten || row.deskripsi_kejadian || row.judul_post || ''
  );

  return {
    id: `post-${row.id_post}`,
    id_post: row.id_post,
    id_user: row.id_user || null,
    userId: row.id_user || null,
    ticket: row.nomor_tiket || `#TKT-${row.id_post}`,
    author: row.nama_lengkap || 'Pengguna PoluSee',
    user:
      row.username ||
      `@${(row.nama_lengkap || 'pengguna').toLowerCase().replace(/\s+/g, '')}`,
    avatar: row.foto_profil || DEFAULT_AVATAR_URL,
    city: cityPart,
    area: cleanArea || rawAddress,
    address: rawAddress,
    condition,
    source,
    category: row.kategori_polusi || 'Asap & Debu',
    caption,
    suggestion,
    time: row.created_at ? new Date(row.created_at).toLocaleDateString('id-ID') : 'Baru saja',
    date: row.created_at || new Date().toISOString(),
    status: row.status_verifikasi || 'PENDING',
    badge: row.status_verifikasi || 'PENDING',
    status_verifikasi: row.status_verifikasi || 'PENDING',
    status_moderasi: row.status_moderasi || 'AKTIF',
    photo: photo || DEFAULT_REPORT_PHOTO,
    image: photo || DEFAULT_REPORT_PHOTO,
    url_foto_bukti: photo,
    lat: row.latitude != null ? Number(row.latitude) : -0.5022,
    lon: row.longitude != null ? Number(row.longitude) : 117.1536,
    likes: parsedLikes,
    liked: isLiked,
    comments: parsedComments,
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Cache global lintas-pengguna (TTL 1 jam) untuk menekan Egress Supabase
let sharedFeedRowsCache = null;
let sharedFeedCacheTimestamp = 0;
const FEED_CACHE_TTL = 60 * 60 * 1000;

export function invalidateFeedCache() {
  sharedFeedRowsCache = null;
  sharedFeedCacheTimestamp = 0;
}

export function removePostFromFeedCache(postId) {
  if (Array.isArray(sharedFeedRowsCache)) {
    const numId = Number(postId);
    sharedFeedRowsCache = sharedFeedRowsCache.filter(
      (r) => r.id_post !== numId && r.nomor_tiket !== String(postId)
    );
  }
}

export function isValidUuid(id) {
  return typeof id === 'string' && UUID_REGEX.test(id.trim());
}

async function ensureUserRow(executor, idUser, defaultCity = 'Samarinda') {
  const check = await executor('SELECT id_akun FROM users WHERE id_akun = $1', [idUser]);
  if (!check || check.rows.length === 0) {
    await executor(
      'INSERT INTO users (id_akun, lokasi_default) VALUES ($1, $2) ON CONFLICT (id_akun) DO NOTHING',
      [idUser, defaultCity || 'Samarinda']
    );
  }
}

const FEED_SELECT_SQL = `
  SELECT p.id_post, p.id_user, p.judul_post, p.isi_konten,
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
`;

// UC-08: Ambil Feed Komunitas (tanpa membocorkan email pengguna)
export async function getFeedKomunitas(req, res) {
  try {
    const rawUserId = req.user?.id_akun || null;
    const currentUserId = isValidUuid(rawUserId) ? rawUserId : null;

    const now = Date.now();
    if (sharedFeedRowsCache && now - sharedFeedCacheTimestamp < FEED_CACHE_TTL) {
      res.locals.dbLog = `Cache hit (${sharedFeedRowsCache.length} postingan, 0 B egress)`;
      const reports = sharedFeedRowsCache.map((r) => mapSupabaseRowToReport(r, currentUserId));
      return res.status(200).json({
        feed_komunitas: reports,
        reports,
      });
    }

    const result = await query(
      `${FEED_SELECT_SQL}
       WHERE p.status_moderasi = 'AKTIF'
       ORDER BY p.created_at DESC
       LIMIT 25`
    );

    const rows = result?.rows || [];
    sharedFeedRowsCache = rows;
    sharedFeedCacheTimestamp = Date.now();

    res.locals.dbLog = `Ditemukan ${rows.length} postingan (disimpan ke shared cache)`;
    const reports = rows.map((r) => mapSupabaseRowToReport(r, currentUserId));
    return res.status(200).json({
      feed_komunitas: reports,
      reports,
    });
  } catch (err) {
    console.error('[Komunitas getFeed Error]:', err.message);
    res.locals.dbLog = `Gagal query: ${err.message}`;
    return res.status(500).json({
      message: 'Gagal memuat feed komunitas.',
    });
  }
}

// UC-08: Buat Postingan Diskusi Baru (Wajib Login)
export async function createPostKomunitas(req, res) {
  try {
    const idUser = req.user?.id_akun;
    if (!idUser || !isValidUuid(idUser)) {
      return res.status(401).json({ message: 'Anda harus login untuk membuat postingan.' });
    }

    const { judul_post, isi_konten, media_lampiran } = req.body || {};
    const cleanJudul = typeof judul_post === 'string' ? judul_post.trim() : '';
    const cleanIsi = typeof isi_konten === 'string' ? isi_konten.trim() : '';
    const safeMedia = sanitizeImageInput(media_lampiran) || null;

    if (!cleanJudul || !cleanIsi) {
      return res.status(400).json({ message: 'Judul dan isi post wajib diisi.' });
    }

    const created = await withTransaction(async (txQuery) => {
      await ensureUserRow(txQuery, idUser, 'Samarinda');
      const insertRes = await txQuery(
        `INSERT INTO post_komunitas (id_user, judul_post, isi_konten, media_lampiran, status_moderasi, jumlah_like, liked_by)
         VALUES ($1, $2, $3, $4, 'AKTIF', 0, '{}')
         RETURNING id_post, id_user, judul_post, isi_konten, status_moderasi, jumlah_like, liked_by, created_at`,
        [idUser, cleanJudul.slice(0, 150), cleanIsi, safeMedia]
      );
      return insertRes.rows[0];
    });

    const fullRow = {
      ...created,
      media_lampiran: safeMedia,
      photo_url: safeMedia || '',
      nama_lengkap: req.user?.nama_lengkap || 'Pengguna PoluSee',
      username: req.user?.username || null,
      foto_profil: req.user?.foto_profil || '',
      likes_count: 0,
      liked_by: [],
      comments: [],
    };

    if (Array.isArray(sharedFeedRowsCache)) {
      sharedFeedRowsCache = [fullRow, ...sharedFeedRowsCache].slice(0, 35);
    }

    res.locals.dbLog = `Post #${created.id_post} berhasil dibuat`;
    return res.status(201).json({ post_baru: fullRow });
  } catch (err) {
    console.error('[Komunitas createPost Error]:', err.message);
    res.locals.dbLog = `Gagal buat post: ${err.message}`;
    return res.status(500).json({ message: 'Gagal membuat post di database.' });
  }
}

// UC-09: Lapor Kejadian Polusi (Wajib Login, Transaksi Atomik, Status Awal PENDING)
export async function createLaporanPolusi(req, res) {
  const idUser = req.user?.id_akun;
  if (!idUser || !isValidUuid(idUser)) {
    return res.status(401).json({ message: 'Silakan login terlebih dahulu untuk melapor.' });
  }

  const {
    caption,
    deskripsi_kejadian,
    suggestion,
    source,
    kategori_polusi,
    condition,
    city,
    area,
    address,
    alamat_lokasi,
    latitude,
    longitude,
    image,
    url_foto_bukti,
  } = req.body || {};

  const baseDesc = String(deskripsi_kejadian || caption || '').trim();
  const cleanSuggestion = String(suggestion || '').trim();
  const deskripsi =
    cleanSuggestion && !baseDesc.includes(cleanSuggestion)
      ? `${baseDesc}\n\nSaran: ${cleanSuggestion}`
      : baseDesc;

  const kategori = buildKategoriPolusi(condition, source, kategori_polusi);
  const kota = String(city || 'Samarinda').trim();
  const rawArea = String(alamat_lokasi || address || area || '').trim();
  const alamat = rawArea
    ? rawArea.toLowerCase().includes(kota.toLowerCase())
      ? rawArea.slice(0, 150)
      : `${rawArea}, ${kota}`.slice(0, 150)
    : `Pusat Kota, ${kota}`.slice(0, 150);

  const foto = sanitizeImageInput(url_foto_bukti || image);
  const nomorTiket = generateTicketNumber();
  const latNum = latitude != null && !Number.isNaN(Number(latitude)) ? Number(latitude) : null;
  const lonNum = longitude != null && !Number.isNaN(Number(longitude)) ? Number(longitude) : null;

  if (!baseDesc) {
    return res.status(400).json({ message: 'Deskripsi kejadian polusi wajib diisi.' });
  }

  try {
    const { newPost, newLaporan } = await withTransaction(async (txQuery) => {
      await ensureUserRow(txQuery, idUser, kota);

      const postRes = await txQuery(
        `INSERT INTO post_komunitas (id_user, judul_post, isi_konten, media_lampiran, status_moderasi, jumlah_like, liked_by)
         VALUES ($1, $2, $3, $4, 'AKTIF', 0, '{}')
         RETURNING id_post, id_user, judul_post, isi_konten, status_moderasi, jumlah_like, liked_by, created_at`,
        [idUser, baseDesc.slice(0, 140), deskripsi, foto || null]
      );
      const postRow = postRes.rows[0];

      // Hindari duplikasi string Base64 di dua tabel berbeda
      const urlFotoBukti = foto && !foto.startsWith('data:') ? foto : null;
      const laporRes = await txQuery(
        `INSERT INTO laporan_polusi (
           nomor_tiket, id_post, id_user, kategori_polusi, deskripsi_kejadian,
           alamat_lokasi, latitude, longitude, url_foto_bukti, status_verifikasi
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PENDING')
         RETURNING id_laporan, nomor_tiket, id_post, id_user, kategori_polusi, deskripsi_kejadian, alamat_lokasi, latitude, longitude, status_verifikasi, waktu_lapor`,
        [
          nomorTiket,
          postRow.id_post,
          idUser,
          kategori,
          deskripsi,
          alamat,
          latNum,
          lonNum,
          urlFotoBukti,
        ]
      );

      return { newPost: postRow, newLaporan: laporRes.rows[0] };
    });

    const fullRow = {
      ...newPost,
      ...newLaporan,
      media_lampiran: foto,
      photo_url: foto,
      url_foto_bukti: foto,
      nama_lengkap: req.user?.nama_lengkap || 'Pengguna PoluSee',
      username: req.user?.username || null,
      foto_profil: req.user?.foto_profil || '',
      likes_count: 0,
      liked_by: [],
      liked: false,
      comments: [],
    };
    const mappedReport = mapSupabaseRowToReport(fullRow, idUser);
    if (Array.isArray(sharedFeedRowsCache)) {
      sharedFeedRowsCache = [fullRow, ...sharedFeedRowsCache].slice(0, 35);
    } else {
      invalidateFeedCache();
    }
    res.locals.dbLog = `Laporan ${nomorTiket} berhasil disimpan (status PENDING)`;

    return res.status(201).json({
      nomor_tiket: nomorTiket,
      status: 'PENDING',
      laporan: mappedReport,
      report: mappedReport,
    });
  } catch (err) {
    console.error('[Komunitas createLaporan Error]:', err.message);
    res.locals.dbLog = `Gagal simpan laporan: ${err.message}`;
    return res.status(500).json({
      message: 'Gagal menyimpan laporan polusi ke database.',
    });
  }
}

// UC-10: Melihat Detail Konten Komunitas (Hanya status_moderasi = 'AKTIF')
export async function getDetailPostKomunitas(req, res) {
  try {
    const { id_post } = req.params;
    const cleanId = String(id_post).replace(/^post-/, '').replace(/^rep-/, '');
    const rawUserId = req.user?.id_akun || null;
    const currentUserId = isValidUuid(rawUserId) ? rawUserId : null;

    const numId = /^\d+$/.test(cleanId) ? Number(cleanId) : -1;
    if (Array.isArray(sharedFeedRowsCache)) {
      const cachedRow = sharedFeedRowsCache.find(
        (r) =>
          (r.id_post === numId || r.nomor_tiket === String(id_post)) &&
          r.status_moderasi === 'AKTIF'
      );
      if (cachedRow) {
        res.locals.dbLog = `Detail post #${cleanId} dari cache (0 B egress)`;
        return res.status(200).json({
          detail_post: mapSupabaseRowToReport(cachedRow, currentUserId),
        });
      }
    }

    const result = await query(
      `${FEED_SELECT_SQL}
       WHERE p.status_moderasi = 'AKTIF'
         AND (p.id_post = $1 OR l.nomor_tiket = $2)
       LIMIT 1`,
      [numId, String(id_post)]
    );

    if (result && result.rows.length > 0) {
      res.locals.dbLog = `Detail post #${cleanId} ditemukan`;
      return res.status(200).json({
        detail_post: mapSupabaseRowToReport(result.rows[0], currentUserId),
      });
    }
    return res.status(404).json({ message: 'Konten tidak ditemukan atau telah dihapus.' });
  } catch (err) {
    console.error('[Komunitas getDetail Error]:', err.message);
    res.locals.dbLog = `Gagal ambil detail: ${err.message}`;
    return res.status(500).json({ message: 'Gagal mengambil detail konten.' });
  }
}

// Toggle Like secara atomik dalam 1 query SQL (Wajib Login, Anti Race Condition & Anti Spoofing)
export async function toggleLikePost(req, res) {
  try {
    const { id_post } = req.params;
    const cleanId = String(id_post).replace(/^post-/, '').replace(/^rep-/, '');
    const postId = Number(cleanId);

    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ message: 'ID post tidak valid.' });
    }

    const userIdentifier = String(req.user?.id_akun || '');
    if (!isValidUuid(userIdentifier)) {
      return res.status(401).json({ message: 'Silakan login terlebih dahulu untuk menyukai postingan.' });
    }

    const updatedRes = await query(
      `UPDATE post_komunitas
       SET liked_by = CASE
             WHEN $1 = ANY(COALESCE(liked_by, '{}'))
               THEN array_remove(COALESCE(liked_by, '{}'), $1)
             ELSE array_append(COALESCE(liked_by, '{}'), $1)
           END,
           jumlah_like = CASE
             WHEN $1 = ANY(COALESCE(liked_by, '{}'))
               THEN GREATEST(0, COALESCE(cardinality(array_remove(COALESCE(liked_by, '{}'), $1)), 0))
             ELSE COALESCE(cardinality(array_append(COALESCE(liked_by, '{}'), $1)), 1)
           END
       WHERE id_post = $2 AND status_moderasi = 'AKTIF'
       RETURNING jumlah_like, liked_by`,
      [userIdentifier, postId]
    );

    if (!updatedRes || updatedRes.rows.length === 0) {
      return res.status(404).json({ message: 'Post tidak ditemukan atau tidak aktif.' });
    }

    const totalLikes = Number(updatedRes.rows[0]?.jumlah_like || 0);
    const updatedLikedBy = Array.isArray(updatedRes.rows[0]?.liked_by)
      ? updatedRes.rows[0].liked_by
      : [];
    const liked = updatedLikedBy.includes(userIdentifier);

    res.locals.dbLog = `Post #${postId} ${liked ? 'disukai' : 'batal disukai'} (${totalLikes} suka)`;

    if (Array.isArray(sharedFeedRowsCache)) {
      const targetRow = sharedFeedRowsCache.find((r) => r.id_post === postId);
      if (targetRow) {
        targetRow.likes_count = totalLikes;
        targetRow.jumlah_like = totalLikes;
        targetRow.liked_by = updatedLikedBy;
      }
    }

    return res.status(200).json({
      success: true,
      liked,
      likes: totalLikes,
      id_post: postId,
    });
  } catch (err) {
    console.error('[Komunitas toggleLike Error]:', err.message);
    res.locals.dbLog = `Gagal update like: ${err.message}`;
    return res.status(500).json({
      message: 'Gagal memperbarui status suka.',
    });
  }
}

// Tambah Komentar pada Post Komunitas (Wajib Login, Tanpa Spoofing Nama)
export async function addCommentToPost(req, res) {
  try {
    const { id_post } = req.params;
    const cleanId = String(id_post).replace(/^post-/, '').replace(/^rep-/, '');
    const postId = Number(cleanId);

    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ message: 'ID post tidak valid.' });
    }

    const currentUserId = req.user?.id_akun;
    if (!currentUserId || !isValidUuid(currentUserId)) {
      return res.status(401).json({ message: 'Silakan login terlebih dahulu untuk berkomentar.' });
    }

    const { text, isi_komentar } = req.body || {};
    const isi = String(text || isi_komentar || '').trim();
    if (!isi) {
      return res.status(400).json({ message: 'Komentar tidak boleh kosong.' });
    }
    if (isi.length > 500) {
      return res.status(400).json({ message: 'Komentar maksimal 500 karakter.' });
    }

    // Pastikan post ada dan aktif (tidak disembunyikan/dihapus)
    const postCheck = await query(
      `SELECT id_post FROM post_komunitas WHERE id_post = $1 AND status_moderasi = 'AKTIF'`,
      [postId]
    );
    if (!postCheck || postCheck.rows.length === 0) {
      return res.status(404).json({ message: 'Post tidak ditemukan atau telah disembunyikan.' });
    }

    const authorName = String(req.user?.nama_lengkap || 'Pengguna PoluSee').trim().slice(0, 100);

    const saved = await withTransaction(async (txQuery) => {
      await ensureUserRow(txQuery, currentUserId, 'Samarinda');
      const insertRes = await txQuery(
        `INSERT INTO komentar_post (id_post, id_user, nama_pengguna, isi_komentar)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [postId, currentUserId, authorName, isi]
      );
      return insertRes.rows[0];
    });

    const commentObj = {
      id: `c-${saved.id_komentar}`,
      id_komentar: saved.id_komentar,
      name: authorName,
      author: authorName,
      text: saved.isi_komentar,
      isi: saved.isi_komentar,
      created_at: saved.created_at,
      time: 'Baru saja',
    };

    res.locals.dbLog = `Komentar baru pada post #${postId} oleh "${authorName}"`;

    const allCommentsRes = await query(
      `SELECT kp.*, COALESCE(a.nama_lengkap, kp.nama_pengguna, 'Pengguna PoluSee') as display_author
       FROM komentar_post kp
       LEFT JOIN akun a ON kp.id_user = a.id_akun
       WHERE kp.id_post = $1
       ORDER BY kp.created_at ASC`,
      [postId]
    );

    const allComments = (allCommentsRes.rows || []).map((row) => ({
      id: `c-${row.id_komentar}`,
      id_komentar: row.id_komentar,
      name: row.display_author || row.nama_pengguna || 'Pengguna PoluSee',
      author: row.display_author || row.nama_pengguna || 'Pengguna PoluSee',
      text: row.isi_komentar,
      isi: row.isi_komentar,
      created_at: row.created_at,
      time: new Date(row.created_at).toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    }));

    if (Array.isArray(sharedFeedRowsCache)) {
      const targetRow = sharedFeedRowsCache.find((r) => r.id_post === postId);
      if (targetRow) {
        targetRow.comments = allComments;
      }
    }

    return res.status(201).json({
      success: true,
      comment: commentObj,
      comments: allComments,
      total_comments: allComments.length,
    });
  } catch (err) {
    console.error('[Komunitas addComment Error]:', err.message);
    res.locals.dbLog = `Gagal tambah komentar: ${err.message}`;
    return res.status(500).json({
      message: 'Gagal menambahkan komentar.',
    });
  }
}

// UC-09 & UC-10: Memperbarui / Mengedit Konten Post & Laporan Komunitas
export async function updatePostKomunitas(req, res) {
  try {
    const { id_post } = req.params;
    const cleanId = Number(String(id_post).replace(/^post-/, '').replace(/^rep-/, ''));

    if (!Number.isInteger(cleanId) || cleanId <= 0) {
      return res.status(400).json({ message: 'ID post tidak valid.' });
    }

    const currentUserId = req.user?.id_akun || null;
    const isUserAdmin = String(req.user?.role || '').toUpperCase() === 'ADMIN';

    const checkPostRes = await query(
      'SELECT id_post, id_user FROM post_komunitas WHERE id_post = $1',
      [cleanId]
    );

    if (!checkPostRes || checkPostRes.rows.length === 0) {
      return res.status(404).json({ message: 'Post tidak ditemukan di database.' });
    }

    const existingPost = checkPostRes.rows[0];
    if (!isUserAdmin) {
      if (!currentUserId) {
        return res.status(401).json({ message: 'Silakan login terlebih dahulu untuk mengedit post.' });
      }
      if (!existingPost.id_user || String(existingPost.id_user) !== String(currentUserId)) {
        return res.status(403).json({
          message: 'Akses ditolak: Anda hanya dapat mengedit post yang Anda unggah sendiri.',
        });
      }
    }

    const {
      caption,
      deskripsi_kejadian,
      suggestion,
      area,
      address,
      alamat_lokasi,
      city,
      condition,
      category,
      kategori_polusi,
      source,
      image,
      photo,
      url_foto_bukti,
      latitude,
      longitude,
    } = req.body || {};

    const rawBaseCaption = String(caption ?? deskripsi_kejadian ?? '').trim();
    const { caption: strippedCaption, suggestion: inlineSuggestion } =
      splitCaptionAndSuggestion(rawBaseCaption);
    const cleanSuggestion = String(suggestion ?? inlineSuggestion ?? '').trim();
    const fullCaption = strippedCaption
      ? cleanSuggestion
        ? `${strippedCaption}\n\nSaran: ${cleanSuggestion}`
        : strippedCaption
      : '';

    const kota = String(city || '').trim();
    const rawArea = stripTrailingCityFromArea(String(area ?? address ?? alamat_lokasi ?? '').trim(), kota);
    const finalAddress = rawArea
      ? kota
        ? `${rawArea}, ${kota}`.slice(0, 150)
        : rawArea.slice(0, 150)
      : null;
    const hasKategoriUpdate =
      condition !== undefined || source !== undefined || kategori_polusi !== undefined || category !== undefined;
    const newKategori = hasKategoriUpdate
      ? buildKategoriPolusi(condition, source, kategori_polusi || category)
      : null;
    const rawPhoto = url_foto_bukti || image || photo || '';
    const newPhoto = rawPhoto ? sanitizeImageInput(rawPhoto) || null : null;
    const latNum = latitude != null && !Number.isNaN(Number(latitude)) ? Number(latitude) : null;
    const lonNum = longitude != null && !Number.isNaN(Number(longitude)) ? Number(longitude) : null;

    await withTransaction(async (txQuery) => {
      await txQuery(
        `UPDATE post_komunitas
         SET isi_konten = COALESCE(NULLIF($1, ''), isi_konten),
             judul_post = COALESCE(NULLIF($2, ''), judul_post),
             media_lampiran = COALESCE($3, media_lampiran)
         WHERE id_post = $4`,
        [fullCaption || null, strippedCaption ? strippedCaption.slice(0, 140) : null, newPhoto, cleanId]
      );

      const urlFotoBukti = newPhoto && !newPhoto.startsWith('data:') ? newPhoto : null;
      await txQuery(
        `UPDATE laporan_polusi
         SET deskripsi_kejadian = COALESCE(NULLIF($1, ''), deskripsi_kejadian),
             kategori_polusi = COALESCE($2, kategori_polusi),
             alamat_lokasi = COALESCE(NULLIF($3, ''), alamat_lokasi),
             url_foto_bukti = CASE WHEN $4::text IS NOT NULL AND $4::text LIKE 'data:%' THEN NULL ELSE COALESCE($5, url_foto_bukti) END,
             latitude = COALESCE($6, latitude),
             longitude = COALESCE($7, longitude)
         WHERE id_post = $8`,
        [
          fullCaption || null,
          newKategori,
          finalAddress,
          newPhoto,
          urlFotoBukti,
          latNum,
          lonNum,
          cleanId,
        ]
      );
    });

    const result = await query(`${FEED_SELECT_SQL} WHERE p.id_post = $1 LIMIT 1`, [cleanId]);
    const fullRow = result.rows[0];
    if (fullRow && Array.isArray(sharedFeedRowsCache)) {
      sharedFeedRowsCache = sharedFeedRowsCache.map((r) => (r.id_post === cleanId ? fullRow : r));
    }

    const mapped = mapSupabaseRowToReport(fullRow, currentUserId);
    res.locals.dbLog = `Post #${cleanId} berhasil diperbarui`;
    return res.status(200).json({
      success: true,
      message: 'Post berhasil diperbarui.',
      post: mapped,
      report: mapped,
      laporan: mapped,
    });
  } catch (err) {
    console.error('[Komunitas updatePost Error]:', err.message);
    res.locals.dbLog = `Gagal update post: ${err.message}`;
    return res.status(500).json({
      message: 'Gagal memperbarui post di database.',
    });
  }
}

// Menghapus Post & Laporan Komunitas
export async function deletePostKomunitas(req, res) {
  try {
    const { id_post } = req.params;
    const cleanId = Number(String(id_post).replace(/^post-/, '').replace(/^rep-/, ''));

    if (!Number.isInteger(cleanId) || cleanId <= 0) {
      return res.status(400).json({ message: 'ID post tidak valid.' });
    }

    const currentUserId = req.user?.id_akun || null;
    const isUserAdmin = String(req.user?.role || '').toUpperCase() === 'ADMIN';

    const checkPostRes = await query(
      'SELECT id_post, id_user FROM post_komunitas WHERE id_post = $1',
      [cleanId]
    );

    if (!checkPostRes || checkPostRes.rows.length === 0) {
      return res.status(404).json({ message: 'Post tidak ditemukan di database.' });
    }

    const existingPost = checkPostRes.rows[0];
    if (!isUserAdmin) {
      if (!currentUserId) {
        return res.status(401).json({ message: 'Silakan login terlebih dahulu untuk menghapus post.' });
      }
      if (!existingPost.id_user || String(existingPost.id_user) !== String(currentUserId)) {
        return res.status(403).json({
          message: 'Akses ditolak: Anda hanya dapat menghapus post yang Anda unggah sendiri.',
        });
      }
    }

    const deleteRes = await query(
      'DELETE FROM post_komunitas WHERE id_post = $1 RETURNING id_post',
      [cleanId]
    );

    if (!deleteRes || deleteRes.rows.length === 0) {
      return res.status(404).json({ message: 'Post tidak ditemukan.' });
    }

    removePostFromFeedCache(cleanId);
    res.locals.dbLog = `Post #${cleanId} berhasil dihapus`;
    return res.status(200).json({
      success: true,
      message: 'Post berhasil dihapus.',
      id_post: cleanId,
    });
  } catch (err) {
    console.error('[Komunitas deletePost Error]:', err.message);
    res.locals.dbLog = `Gagal hapus post: ${err.message}`;
    return res.status(500).json({
      message: 'Gagal menghapus post dari database.',
    });
  }
}
