/**
 * ============================================================================
 * SHARED VISUAL & TEXT HELPERS UNTUK MODUL EDUKASI POLUSEE
 * File: src/features/education/educationVisuals.js
 * Memastikan cover kartu & baca artikel konsisten antara Beranda dan Ruang Edukasi
 * ============================================================================
 */

export const DEFAULT_EDUCATION_COVER =
  'https://images.unsplash.com/photo-1476231682828-37e571bc172f?auto=format&fit=crop&w=1000&q=80';

export function cleanEducationText(str) {
  if (!str) return '';
  return String(str)
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n');
}

export function resolveEducationVisual(lesson = {}) {
  const rawCover = String(lesson.cover || lesson.media_url || '').trim();
  const titleLower = String(lesson.title || lesson.judul_konten || '').toLowerCase();

  let type = 'photo';
  if (!rawCover) {
    if (titleLower.includes('aqi')) {
      type = 'aqi';
    } else if (titleLower.includes('masker')) {
      type = 'mask';
    }
  }

  return {
    type,
    cover: rawCover || DEFAULT_EDUCATION_COVER,
  };
}
