/**
 * ============================================================================
 * MODUL BACKEND: KONTEN EDUKASI & ULASAN (UC-06 & UC-07 SKPL-1000)
 * File: backend/src/modules/edukasi/edukasi.controller.js
 * ============================================================================
 */

import { query, withTransaction } from '../../config/db.js';
import { serverCache, ONE_HOUR_MS, THIRTY_MINUTES_MS } from '../../utils/serverCache.js';

const EDUKASI_LIST_KEY = 'edukasi:list';

export function invalidateEdukasiCache() {
  serverCache.del(EDUKASI_LIST_KEY);
}

function parsePositiveInt(val) {
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function cleanEscapedNewlines(str) {
  return String(str || '')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n');
}

function mapKontenRow(row, idx = 0) {
  const rawMateri = cleanEscapedNewlines(row.isi_materi);
  const sections = rawMateri
    ? rawMateri
        .split(/\n{2,}|\n/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  const rawRingkasan = cleanEscapedNewlines(row.ringkasan).trim();
  const firstPara = sections[0] || rawMateri.trim();
  const summary =
    rawRingkasan ||
    (firstPara.length > 160 ? `${firstPara.slice(0, 160).trim()}...` : firstPara);

  return {
    ...row,
    isi_materi: rawMateri,
    id: row.id_konten || row.id || `edu-${idx}`,
    title: row.judul_konten || row.title || 'Materi Edukasi Udara',
    topic: row.kategori_topik || row.topic || 'Kenali udara',
    summary,
    sections: sections.length > 0 ? sections : [summary || rawMateri],
    cover: row.media_url || row.cover || '',
    minutes: Number(row.estimasi_menit || row.minutes) || 4,
    audience: row.target_pembaca || row.audience || 'Semua orang',
  };
}

// UC-06: Ambil daftar konten edukasi (Aggressive 1-Hour Cache hemat Egress)
export async function getDaftarEdukasi(_req, res) {
  try {
    const cached = serverCache.get(EDUKASI_LIST_KEY);
    if (cached) {
      res.locals.dbLog = `Cache hit (${cached.length} materi edukasi, 0 B egress)`;
      return res.status(200).json({ list_konten: cached });
    }

    const result = await query(
      `SELECT id_konten, judul_konten, kategori_topik, isi_materi, media_url,
              ringkasan, estimasi_menit, target_pembaca,
              status_publikasi, id_admin, published_at
       FROM konten_edukasi
       WHERE status_publikasi = 'PUBLISHED'
       ORDER BY published_at DESC
       LIMIT 30`
    );
    const rows = (result?.rows || []).map((row, idx) => mapKontenRow(row, idx));

    serverCache.set(EDUKASI_LIST_KEY, rows, ONE_HOUR_MS);

    res.locals.dbLog = `Ditemukan ${rows.length} materi edukasi (disimpan ke cache 1 jam)`;
    return res.status(200).json({ list_konten: rows });
  } catch (err) {
    console.error('[Edukasi list Error]:', err.message);
    return res.status(500).json({ message: 'Gagal memuat daftar edukasi.' });
  }
}

// UC-06: Ambil detail konten edukasi PUBLISHED beserta daftar ulasan
export async function getDetailEdukasi(req, res) {
  const kontenId = parsePositiveInt(req.params.id_konten);
  if (!kontenId) {
    return res.status(400).json({ message: 'ID konten edukasi tidak valid.' });
  }

  try {
    const cachedList = serverCache.get(EDUKASI_LIST_KEY);
    let detailRow = null;
    if (Array.isArray(cachedList)) {
      detailRow = cachedList.find((item) => Number(item.id_konten) === kontenId) || null;
    }

    if (!detailRow) {
      const kontenRes = await query(
        `SELECT id_konten, judul_konten, kategori_topik, isi_materi, media_url,
                ringkasan, estimasi_menit, target_pembaca,
                status_publikasi, id_admin, published_at
         FROM konten_edukasi
         WHERE id_konten = $1 AND status_publikasi = 'PUBLISHED'
         LIMIT 1`,
        [kontenId]
      );
      if (kontenRes && kontenRes.rows.length > 0) {
        detailRow = mapKontenRow(kontenRes.rows[0]);
      }
    }

    if (detailRow) {
      const ulasanKey = `edukasi:ulasan:${kontenId}`;
      let ulasanRows = serverCache.get(ulasanKey);
      if (!ulasanRows) {
        const ulasanRes = await query(
          `SELECT u.id_ulasan, u.id_konten, u.id_user, u.isi_ulasan, u.rating, u.is_edited,
                  u.created_at, u.updated_at, a.nama_lengkap, usr.username
           FROM ulasan_edukasi u
           JOIN akun a ON u.id_user = a.id_akun
           LEFT JOIN users usr ON u.id_user = usr.id_akun
           WHERE u.id_konten = $1
           ORDER BY u.created_at DESC
           LIMIT 50`,
          [kontenId]
        );
        ulasanRows = ulasanRes.rows || [];
        serverCache.set(ulasanKey, ulasanRows, THIRTY_MINUTES_MS);
      }
      return res.status(200).json({
        detail_konten: detailRow,
        ulasan: ulasanRows,
      });
    }
    return res.status(404).json({ message: 'Materi edukasi tidak ditemukan.' });
  } catch (err) {
    console.error('[Edukasi detail Error]:', err.message);
    return res.status(500).json({ message: 'Gagal memuat detail edukasi.' });
  }
}

// UC-06: Tambah ulasan & rating pada konten edukasi (Wajib Login)
export async function tambahUlasanEdukasi(req, res) {
  const kontenId = parsePositiveInt(req.params.id_konten);
  const { isi_ulasan, rating = 5 } = req.body || {};
  const idUser = req.user?.id_akun;

  if (!idUser) {
    return res.status(401).json({ message: 'Anda harus login untuk menulis ulasan.' });
  }
  if (!kontenId) {
    return res.status(400).json({ message: 'ID materi edukasi tidak valid.' });
  }

  const cleanIsi = typeof isi_ulasan === 'string' ? isi_ulasan.trim() : '';
  if (!cleanIsi) {
    return res.status(400).json({ message: 'Isi ulasan wajib diisi.' });
  }
  if (cleanIsi.length > 500) {
    return res.status(400).json({ message: 'Isi ulasan maksimal 500 karakter.' });
  }

  const ratingNum = Number(rating);
  if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    return res.status(400).json({ message: 'Rating harus berupa angka bulat antara 1 sampai 5.' });
  }

  try {
    const kontenCheck = await query(
      `SELECT id_konten FROM konten_edukasi WHERE id_konten = $1 AND status_publikasi = 'PUBLISHED' LIMIT 1`,
      [kontenId]
    );
    if (!kontenCheck || kontenCheck.rows.length === 0) {
      return res.status(404).json({ message: 'Materi edukasi tidak ditemukan atau belum dipublikasikan.' });
    }

    const saved = await withTransaction(async (txQuery) => {
      // Pastikan akun ADMIN/DEVELOPER yang mengulas juga memiliki baris di tabel users agar FK aman
      await txQuery(
        `INSERT INTO users (id_akun, lokasi_default) VALUES ($1, 'Samarinda') ON CONFLICT (id_akun) DO NOTHING`,
        [idUser]
      );
      const insertRes = await txQuery(
        `INSERT INTO ulasan_edukasi (id_konten, id_user, isi_ulasan, rating)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [kontenId, idUser, cleanIsi, ratingNum]
      );
      return insertRes.rows[0];
    });

    serverCache.del(`edukasi:ulasan:${kontenId}`);
    return res.status(201).json({
      ulasan_baru: {
        ...saved,
        nama_lengkap: req.user?.nama_lengkap || 'Pengguna PoluSee',
      },
    });
  } catch (err) {
    console.error('[Edukasi tambahUlasan Error]:', err.message);
    return res.status(500).json({ message: 'Gagal menyimpan ulasan.' });
  }
}

// UC-07: Edit Konten (Ulasan Edukasi — Wajib Login & Pemilik Ulasan)
export async function editUlasanEdukasi(req, res) {
  const ulasanId = parsePositiveInt(req.params.id_ulasan);
  const { isi_ulasan, rating = 5 } = req.body || {};
  const idUser = req.user?.id_akun;

  if (!idUser) {
    return res.status(401).json({ message: 'Anda harus login untuk mengubah ulasan.' });
  }
  if (!ulasanId) {
    return res.status(400).json({ message: 'ID ulasan tidak valid.' });
  }

  const cleanIsi = typeof isi_ulasan === 'string' ? isi_ulasan.trim() : '';
  if (!cleanIsi) {
    return res.status(400).json({ message: 'Konten ulasan tidak boleh kosong.' });
  }
  if (cleanIsi.length > 500) {
    return res.status(400).json({ message: 'Isi ulasan maksimal 500 karakter.' });
  }

  const ratingNum = Number(rating);
  if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    return res.status(400).json({ message: 'Rating harus berupa angka bulat antara 1 sampai 5.' });
  }

  try {
    const updateRes = await query(
      `UPDATE ulasan_edukasi
       SET isi_ulasan = $1, rating = $2, is_edited = TRUE, updated_at = CURRENT_TIMESTAMP
       WHERE id_ulasan = $3 AND id_user = $4
       RETURNING *`,
      [cleanIsi, ratingNum, ulasanId, idUser]
    );
    if (updateRes && updateRes.rows.length > 0) {
      serverCache.delByPrefix('edukasi:ulasan:');
      return res.status(200).json({
        ulasan_updated: {
          ...updateRes.rows[0],
          nama_lengkap: req.user?.nama_lengkap || 'Pengguna PoluSee',
        },
      });
    }
    return res
      .status(404)
      .json({ message: 'Ulasan tidak ditemukan atau Anda tidak berhak mengeditnya.' });
  } catch (err) {
    console.error('[Edukasi editUlasan Error]:', err.message);
    return res.status(500).json({ message: 'Gagal memperbarui ulasan.' });
  }
}
