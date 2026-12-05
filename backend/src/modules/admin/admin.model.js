/**
 * ============================================================================
 * MODEL & VALIDATOR DOMAIN ADMIN POLUSEE
 * File: backend/src/modules/admin/admin.model.js
 * Mengacu pada: Class Diagram, SKPL-1000 Revisi C & DPPL (UC-12 s/d UC-15)
 * ============================================================================
 */

export const MODERATION_STATUSES = ['AKTIF', 'DISEMBUNYIKAN', 'DIHAPUS'];
export const VERIFICATION_STATUSES = ['PENDING', 'TERVERIFIKASI', 'DITOLAK'];
export const PUBLICATION_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'];
export const AQI_SOURCES = ['ADMIN_INPUT', 'EXTERNAL_API', 'SEEDER'];

export const AQI_CATEGORY_RANGES = [
  { min: 0, max: 50, label: 'Baik', aliases: ['baik'] },
  { min: 51, max: 100, label: 'Sedang', aliases: ['sedang'] },
  {
    min: 101,
    max: 150,
    label: 'Tidak sehat bagi kelompok sensitif',
    aliases: ['tidak sehat bagi kelompok sensitif', 'sensitif'],
  },
  { min: 151, max: 200, label: 'Tidak sehat', aliases: ['tidak sehat'] },
  {
    min: 201,
    max: 300,
    label: 'Sangat tidak sehat',
    aliases: ['sangat tidak sehat', 'sangat tidak sehat / berbahaya'],
  },
  {
    min: 301,
    max: 500,
    label: 'Berbahaya',
    aliases: ['berbahaya', 'sangat tidak sehat / berbahaya'],
  },
];

export function resolveAqiCategory(aqi) {
  const num = Number(aqi);
  if (num > 300) return 'Berbahaya';
  if (num > 200) return 'Sangat tidak sehat';
  if (num > 150) return 'Tidak sehat';
  if (num > 100) return 'Tidak sehat bagi kelompok sensitif';
  if (num > 50) return 'Sedang';
  return 'Baik';
}

export function isCategoryConsistentWithAqi(aqi, categoryInput) {
  if (!categoryInput || !String(categoryInput).trim()) return true;
  const expected = resolveAqiCategory(aqi);
  const normalizedInput = String(categoryInput).trim().toLowerCase();
  if (normalizedInput === expected.toLowerCase()) return true;

  const num = Number(aqi);
  const bucket = AQI_CATEGORY_RANGES.find((b) => num >= b.min && num <= b.max);
  if (!bucket) return false;
  return bucket.aliases.includes(normalizedInput);
}

/**
 * Validasi payload pengukuran Data AQI (UC-12 / FR-12)
 */
export function validateAqiPayload(payload = {}) {
  const errors = [];

  const nama_lokasi = String(payload.nama_lokasi || payload.lokasi || '').trim();
  if (!nama_lokasi) {
    errors.push('Nama lokasi wajib diisi.');
  } else if (nama_lokasi.length > 100) {
    errors.push('Nama lokasi maksimal 100 karakter.');
  }

  const nilaiRaw = payload.nilai_aqi;
  const nilai_aqi = nilaiRaw === '' || nilaiRaw === null || nilaiRaw === undefined ? NaN : Number(nilaiRaw);
  if (!Number.isFinite(nilai_aqi) || !Number.isInteger(Math.round(nilai_aqi)) || nilai_aqi < 0 || nilai_aqi > 500) {
    errors.push('Nilai AQI harus berupa angka dalam rentang 0–500.');
  }
  const roundedAqi = Number.isFinite(nilai_aqi) ? Math.round(nilai_aqi) : 0;

  const latRaw = payload.latitude;
  const lonRaw = payload.longitude;
  const latitude = latRaw === '' || latRaw === null || latRaw === undefined ? NaN : Number(latRaw);
  const longitude = lonRaw === '' || lonRaw === null || lonRaw === undefined ? NaN : Number(lonRaw);

  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    errors.push('Latitude harus berupa koordinat valid (-90 sampai 90).');
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    errors.push('Longitude harus berupa koordinat valid (-180 sampai 180).');
  }

  const parsePollutant = (val, label, maxVal = 9999.99) => {
    if (val === undefined || val === null || val === '') return 0;
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0 || num > maxVal) {
      errors.push(`Nilai polutan ${label} harus berupa angka valid (0 – ${maxVal}).`);
      return 0;
    }
    return Number(num.toFixed(2));
  };

  const pm25 = parsePollutant(payload.pm25, 'PM2.5');
  const pm10 = parsePollutant(payload.pm10, 'PM10');
  const co = parsePollutant(payload.co, 'CO');
  const o3 = parsePollutant(payload.o3, 'O3');

  const expectedCategory = resolveAqiCategory(roundedAqi);
  if (
    payload.kategori_level &&
    String(payload.kategori_level).trim() &&
    !isCategoryConsistentWithAqi(roundedAqi, payload.kategori_level)
  ) {
    errors.push(
      `Kategori kualitas udara "${payload.kategori_level}" tidak sesuai dengan nilai AQI ${roundedAqi} (seharusnya "${expectedCategory}").`
    );
  }

  let waktu_ukur = new Date();
  if (payload.waktu_ukur) {
    const parsedDate = new Date(payload.waktu_ukur);
    if (Number.isNaN(parsedDate.getTime())) {
      errors.push('Format waktu pengukuran (waktu_ukur) tidak valid.');
    } else {
      waktu_ukur = parsedDate;
    }
  }

  const rawSource = String(payload.sumber_data || 'ADMIN_INPUT').trim().toUpperCase();
  const sumber_data = AQI_SOURCES.includes(rawSource) ? rawSource : 'ADMIN_INPUT';

  return {
    valid: errors.length === 0,
    errors,
    data: {
      nama_lokasi,
      latitude: Number.isFinite(latitude) ? Number(latitude.toFixed(6)) : 0,
      longitude: Number.isFinite(longitude) ? Number(longitude.toFixed(6)) : 0,
      nilai_aqi: roundedAqi,
      kategori_level: expectedCategory,
      pm25,
      pm10,
      co,
      o3,
      waktu_ukur: waktu_ukur.toISOString(),
      sumber_data,
    },
  };
}

/**
 * Validasi payload Rekomendasi Kesehatan & anti-tumpang tindih rentang AQI (UC-13 / FR-13)
 */
export function validateRekomendasiPayload(payload = {}, existingRules = [], currentId = null) {
  const errors = [];

  const bawahRaw = payload.batas_bawah_aqi;
  const atasRaw = payload.batas_atas_aqi;
  const batas_bawah_aqi = bawahRaw === '' || bawahRaw === null || bawahRaw === undefined ? NaN : Number(bawahRaw);
  const batas_atas_aqi = atasRaw === '' || atasRaw === null || atasRaw === undefined ? NaN : Number(atasRaw);

  if (!Number.isInteger(batas_bawah_aqi) || batas_bawah_aqi < 0 || batas_bawah_aqi > 500) {
    errors.push('Batas bawah AQI harus berupa bilangan bulat antara 0 dan 500.');
  }
  if (!Number.isInteger(batas_atas_aqi) || batas_atas_aqi < 0 || batas_atas_aqi > 500) {
    errors.push('Batas atas AQI harus berupa bilangan bulat antara 0 dan 500.');
  }
  if (
    Number.isInteger(batas_bawah_aqi) &&
    Number.isInteger(batas_atas_aqi) &&
    batas_bawah_aqi > batas_atas_aqi
  ) {
    errors.push('Batas bawah AQI tidak boleh lebih besar dari batas atas AQI.');
  }

  const kategori_aqi = String(payload.kategori_aqi || '').trim();
  if (!kategori_aqi) {
    errors.push('Nama kategori AQI wajib diisi.');
  } else if (kategori_aqi.length > 40) {
    errors.push('Nama kategori AQI maksimal 40 karakter.');
  }

  const saran_aktivitas_luar = String(payload.saran_aktivitas_luar || '').trim();
  const saran_perlindungan_diri = String(payload.saran_perlindungan_diri || '').trim();
  const saran_kelompok_rentan = String(payload.saran_kelompok_rentan || '').trim();

  if (!saran_aktivitas_luar) {
    errors.push('Saran aktivitas luar ruangan wajib diisi.');
  }
  if (!saran_perlindungan_diri) {
    errors.push('Saran perlindungan diri wajib diisi.');
  }
  if (!saran_kelompok_rentan) {
    errors.push('Saran kelompok rentan wajib diisi.');
  }

  // Validasi tumpang tindih (overlap) dengan aturan rekomendasi lain
  if (
    Number.isInteger(batas_bawah_aqi) &&
    Number.isInteger(batas_atas_aqi) &&
    batas_bawah_aqi <= batas_atas_aqi &&
    Array.isArray(existingRules)
  ) {
    const overlapping = existingRules.find((r) => {
      if (currentId != null && Number(r.id_rekomendasi) === Number(currentId)) {
        return false;
      }
      const rMin = Number(r.batas_bawah_aqi);
      const rMax = Number(r.batas_atas_aqi);
      return batas_bawah_aqi <= rMax && batas_atas_aqi >= rMin;
    });

    if (overlapping) {
      errors.push(
        `Rentang AQI ${batas_bawah_aqi}–${batas_atas_aqi} tumpang tindih dengan kategori "${overlapping.kategori_aqi}" (${overlapping.batas_bawah_aqi}–${overlapping.batas_atas_aqi}).`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    data: {
      batas_bawah_aqi,
      batas_atas_aqi,
      kategori_aqi,
      saran_aktivitas_luar,
      saran_perlindungan_diri,
      saran_kelompok_rentan,
    },
  };
}

/**
 * Validasi payload Konten Edukasi (UC-15 / FR-15)
 */
export function validateEdukasiPayload(payload = {}) {
  const errors = [];

  const judul_konten = String(payload.judul_konten || payload.judul || payload.title || '').trim();
  const kategori_topik = String(payload.kategori_topik || payload.kategori || payload.topic || 'Kenali udara').trim();

  let isi_materi = String(payload.isi_materi || '').trim();
  if (!isi_materi && Array.isArray(payload.sections)) {
    isi_materi = payload.sections.map((s) => String(s || '').trim()).filter(Boolean).join('\n\n');
  }

  const media_url = String(payload.media_url ?? payload.cover ?? '').trim();
  const ringkasan = String(
    payload.ringkasan ||
      payload.summary ||
      (isi_materi ? isi_materi.split(/\n+/)[0].slice(0, 280) : '')
  ).trim();
  const estimasi_menit = Math.min(60, Math.max(1, parseInt(payload.estimasi_menit || payload.minutes || '4', 10) || 4));
  const target_pembaca = String(payload.target_pembaca || payload.audience || 'Semua orang').trim();

  const rawStatus = String(payload.status_publikasi || 'PUBLISHED').trim().toUpperCase();
  if (!PUBLICATION_STATUSES.includes(rawStatus)) {
    errors.push('Status publikasi harus salah satu dari: DRAFT, PUBLISHED, ARCHIVED.');
  }

  if (!judul_konten) {
    errors.push('Judul konten edukasi wajib diisi.');
  } else if (judul_konten.length > 150) {
    errors.push('Judul konten edukasi maksimal 150 karakter.');
  }

  if (!kategori_topik) {
    errors.push('Kategori topik wajib diisi.');
  } else if (kategori_topik.length > 60) {
    errors.push('Kategori topik maksimal 60 karakter.');
  }

  if (!isi_materi) {
    errors.push('Isi materi edukasi wajib diisi.');
  }

  return {
    valid: errors.length === 0,
    errors,
    data: {
      judul_konten,
      kategori_topik,
      isi_materi,
      media_url,
      ringkasan,
      estimasi_menit,
      target_pembaca,
      status_publikasi: PUBLICATION_STATUSES.includes(rawStatus) ? rawStatus : 'DRAFT',
    },
  };
}

