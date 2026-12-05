import { query } from '../../config/db.js';

const ALLOWED_STATUS = new Set(['DRAFT', 'PUBLISHED']);

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function parseId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

// Public: hanya FAQ berstatus PUBLISHED yang dapat dilihat pengunjung.
export async function getPublicFaq(_req, res) {
  try {
    const result = await query(
      `SELECT id_faq, pertanyaan, jawaban, kategori, urutan, updated_at
       FROM faq_komunitas
       WHERE status_publikasi = 'PUBLISHED'
       ORDER BY urutan ASC, updated_at DESC, id_faq DESC`
    );
    return res.status(200).json({ faqs: result?.rows || [] });
  } catch (error) {
    console.error('[FAQ] Gagal memuat FAQ publik:', error.message);
    return res.status(500).json({ message: 'Gagal memuat FAQ.' });
  }
}

// Admin: menampilkan semua FAQ, termasuk draft.
export async function getAdminFaq(_req, res) {
  try {
    const result = await query(
      `SELECT id_faq, pertanyaan, jawaban, kategori, status_publikasi, urutan,
              created_at, updated_at
       FROM faq_komunitas
       ORDER BY updated_at DESC, id_faq DESC`
    );
    return res.status(200).json({ faqs: result?.rows || [] });
  } catch (error) {
    console.error('[FAQ] Gagal memuat FAQ admin:', error.message);
    return res.status(500).json({ message: 'Gagal memuat daftar FAQ.' });
  }
}

export async function createFaq(req, res) {
  const pertanyaan = cleanText(req.body?.pertanyaan);
  const jawaban = cleanText(req.body?.jawaban);
  const kategori = cleanText(req.body?.kategori) || 'Umum';
  const status = String(req.body?.status_publikasi || 'DRAFT').toUpperCase();
  const urutan = Number(req.body?.urutan ?? 0);

  if (!pertanyaan || !jawaban) {
    return res.status(400).json({ message: 'Pertanyaan dan jawaban wajib diisi.' });
  }
  if (pertanyaan.length > 250 || kategori.length > 80) {
    return res.status(400).json({ message: 'Pertanyaan maksimal 250 karakter dan kategori maksimal 80 karakter.' });
  }
  if (!ALLOWED_STATUS.has(status) || !Number.isInteger(urutan) || urutan < 0) {
    return res.status(400).json({ message: 'Status publikasi atau urutan tidak valid.' });
  }

  try {
    const result = await query(
      `INSERT INTO faq_komunitas
         (pertanyaan, jawaban, kategori, status_publikasi, urutan)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id_faq, pertanyaan, jawaban, kategori, status_publikasi, urutan,
                 created_at, updated_at`,
      [pertanyaan, jawaban, kategori, status, urutan]
    );
    return res.status(201).json({
      message: 'FAQ berhasil ditambahkan.',
      faq: result.rows[0],
    });
  } catch (error) {
    console.error('[FAQ] Gagal menambah FAQ:', error.message);
    return res.status(500).json({ message: 'Gagal menyimpan FAQ.' });
  }
}

export async function updateFaq(req, res) {
  const id = parseId(req.params.id);
  const pertanyaan = cleanText(req.body?.pertanyaan);
  const jawaban = cleanText(req.body?.jawaban);
  const kategori = cleanText(req.body?.kategori) || 'Umum';
  const status = String(req.body?.status_publikasi || 'DRAFT').toUpperCase();
  const urutan = Number(req.body?.urutan ?? 0);

  if (!id) return res.status(400).json({ message: 'ID FAQ tidak valid.' });
  if (!pertanyaan || !jawaban) {
    return res.status(400).json({ message: 'Pertanyaan dan jawaban wajib diisi.' });
  }
  if (pertanyaan.length > 250 || kategori.length > 80) {
    return res.status(400).json({ message: 'Pertanyaan maksimal 250 karakter dan kategori maksimal 80 karakter.' });
  }
  if (!ALLOWED_STATUS.has(status) || !Number.isInteger(urutan) || urutan < 0) {
    return res.status(400).json({ message: 'Status publikasi atau urutan tidak valid.' });
  }

  try {
    const result = await query(
      `UPDATE faq_komunitas
       SET pertanyaan = $1, jawaban = $2, kategori = $3,
           status_publikasi = $4, urutan = $5, updated_at = CURRENT_TIMESTAMP
       WHERE id_faq = $6
       RETURNING id_faq, pertanyaan, jawaban, kategori, status_publikasi, urutan,
                 created_at, updated_at`,
      [pertanyaan, jawaban, kategori, status, urutan, id]
    );
    if (!result.rows.length) return res.status(404).json({ message: 'FAQ tidak ditemukan.' });
    return res.status(200).json({ message: 'FAQ berhasil diperbarui.', faq: result.rows[0] });
  } catch (error) {
    console.error('[FAQ] Gagal mengubah FAQ:', error.message);
    return res.status(500).json({ message: 'Gagal memperbarui FAQ.' });
  }
}

export async function deleteFaq(req, res) {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ message: 'ID FAQ tidak valid.' });

  try {
    const result = await query(
      'DELETE FROM faq_komunitas WHERE id_faq = $1 RETURNING id_faq',
      [id]
    );
    if (!result.rows.length) return res.status(404).json({ message: 'FAQ tidak ditemukan.' });
    return res.status(200).json({ message: 'FAQ berhasil dihapus.' });
  } catch (error) {
    console.error('[FAQ] Gagal menghapus FAQ:', error.message);
    return res.status(500).json({ message: 'Gagal menghapus FAQ.' });
  }
}
