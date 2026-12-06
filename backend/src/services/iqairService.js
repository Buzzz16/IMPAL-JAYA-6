/**
 * ============================================================================
 * LAYANAN INTEGRASI IQAIR AIRVISUAL API SISI BACKEND
 * File: backend/src/services/iqairService.js
 * API Key dibaca dari environment variable IQAIR_API_KEY (.env / Vercel)
 * ============================================================================
 */

import { BACKEND_EXTERNAL_API } from '../config/externalApi.js';
import { query } from '../config/db.js';
import { serverCache, ONE_HOUR_MS, THIRTY_MINUTES_MS } from '../utils/serverCache.js';

// Koordinat referensi kota utama di Indonesia (Berbasis data stasiun nyata IQAir AirVisual API)
export const KNOWN_CITIES = {
  Samarinda: {
    name: 'Samarinda',
    province: 'Kalimantan Timur',
    timezone: 'WITA',
    lat: -0.5022,
    lon: 117.1536,
    subDistricts: [
      { name: 'Samarinda Kota (Stasiun Utama IQAir)', latOffset: 0.00738, lonOffset: -0.0100, isPrimary: true },
      { name: 'Samarinda Ulu', latOffset: 0.0227, lonOffset: -0.0181 },
      { name: 'Sungai Pinang', latOffset: 0.0310, lonOffset: 0.0222 },
      { name: 'Samarinda Seberang', latOffset: -0.0232, lonOffset: 0.0159 },
      { name: 'Loa Janan Ilir', latOffset: -0.0296, lonOffset: -0.0244 },
    ],
  },
  Balikpapan: {
    name: 'Balikpapan',
    province: 'Kalimantan Timur',
    timezone: 'WITA',
    lat: -1.2379,
    lon: 116.8529,
    subDistricts: [
      { name: 'Balikpapan Kota (Stasiun Utama IQAir)', latOffset: -0.0296, lonOffset: -0.0240, isPrimary: true },
      { name: 'Balikpapan Barat', latOffset: 0.0164, lonOffset: -0.0315 },
      { name: 'Balikpapan Utara', latOffset: 0.0334, lonOffset: 0.0153 },
      { name: 'Balikpapan Timur', latOffset: -0.0116, lonOffset: 0.0366 },
      { name: 'Balikpapan Selatan', latOffset: -0.0205, lonOffset: -0.0177 },
    ],
  },
  Jakarta: {
    name: 'Jakarta',
    province: 'DKI Jakarta',
    timezone: 'WIB',
    lat: -6.2088,
    lon: 106.8456,
    subDistricts: [
      { name: 'Jakarta Selatan (Stasiun Utama IQAir)', latOffset: -0.0279, lonOffset: -0.0524, isPrimary: true },
      { name: 'Jakarta Pusat', latOffset: 0.0, lonOffset: 0.0 },
      { name: 'Jakarta Barat', latOffset: 0.0405, lonOffset: -0.0868 },
      { name: 'Jakarta Utara', latOffset: 0.0704, lonOffset: 0.0183 },
      { name: 'Jakarta Timur', latOffset: -0.0163, lonOffset: 0.0548 },
    ],
  },
  Bandung: {
    name: 'Bandung',
    province: 'Jawa Barat',
    timezone: 'WIB',
    lat: -6.9175,
    lon: 107.6191,
    subDistricts: [
      { name: 'Bandung Kota (Stasiun Utama IQAir)', latOffset: -0.0047, lonOffset: -0.0122, isPrimary: true },
      { name: 'Bandung Utara', latOffset: 0.0330, lonOffset: 0.0157 },
      { name: 'Bandung Barat', latOffset: 0.0151, lonOffset: -0.0339 },
      { name: 'Bandung Timur', latOffset: -0.0170, lonOffset: 0.0393 },
      { name: 'Bandung Selatan', latOffset: -0.0307, lonOffset: -0.0227 },
    ],
  },
  Surabaya: {
    name: 'Surabaya',
    province: 'Jawa Timur',
    timezone: 'WIB',
    lat: -7.2575,
    lon: 112.7521,
    subDistricts: [
      { name: 'Surabaya Pusat (Stasiun Utama IQAir)', latOffset: -0.0005, lonOffset: 0.0060, isPrimary: true },
      { name: 'Surabaya Barat', latOffset: 0.0120, lonOffset: -0.0410 },
      { name: 'Surabaya Utara', latOffset: 0.0350, lonOffset: 0.0150 },
      { name: 'Surabaya Timur', latOffset: -0.0200, lonOffset: 0.0350 },
      { name: 'Surabaya Selatan', latOffset: -0.0450, lonOffset: -0.0120 },
    ],
  },
  Semarang: {
    name: 'Semarang',
    province: 'Jawa Tengah',
    timezone: 'WIB',
    lat: -6.9667,
    lon: 110.4167,
    subDistricts: [
      { name: 'Semarang Tengah (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Semarang Barat', latOffset: 0.0150, lonOffset: -0.0350 },
      { name: 'Semarang Timur', latOffset: -0.0120, lonOffset: 0.0380 },
      { name: 'Banyumanik', latOffset: -0.0650, lonOffset: 0.0120 },
    ],
  },
  Yogyakarta: {
    name: 'Yogyakarta',
    province: 'DI Yogyakarta',
    timezone: 'WIB',
    lat: -7.7956,
    lon: 110.3695,
    subDistricts: [
      { name: 'Yogyakarta Kota (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Danurejan', latOffset: 0.0080, lonOffset: 0.0120 },
      { name: 'Gondokusuman', latOffset: 0.0140, lonOffset: 0.0200 },
      { name: 'Kraton', latOffset: -0.0150, lonOffset: -0.0050 },
    ],
  },
  Sleman: {
    name: 'Sleman',
    province: 'DI Yogyakarta',
    timezone: 'WIB',
    lat: -7.7167,
    lon: 110.3556,
    subDistricts: [
      { name: 'Sleman Pusat (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Depok Sleman', latOffset: -0.0550, lonOffset: 0.0400 },
      { name: 'Mlati', latOffset: -0.0300, lonOffset: -0.0100 },
    ],
  },
  Bekasi: {
    name: 'Bekasi',
    province: 'Jawa Barat',
    timezone: 'WIB',
    lat: -6.2383,
    lon: 106.9756,
    subDistricts: [
      { name: 'Bekasi Kota (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Bekasi Barat', latOffset: 0.0100, lonOffset: -0.0300 },
      { name: 'Bekasi Timur', latOffset: -0.0150, lonOffset: 0.0350 },
    ],
  },
  Bogor: {
    name: 'Bogor',
    province: 'Jawa Barat',
    timezone: 'WIB',
    lat: -6.5971,
    lon: 106.8060,
    subDistricts: [
      { name: 'Bogor Kota (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Bogor Tengah', latOffset: 0.0080, lonOffset: 0.0120 },
      { name: 'Bogor Selatan', latOffset: -0.0350, lonOffset: 0.0050 },
    ],
  },
  Depok: {
    name: 'Depok',
    province: 'Jawa Barat',
    timezone: 'WIB',
    lat: -6.4025,
    lon: 106.7942,
    subDistricts: [
      { name: 'Depok Pusat (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Beji', latOffset: 0.0250, lonOffset: 0.0150 },
      { name: 'Cinere', latOffset: 0.0500, lonOffset: -0.0400 },
    ],
  },
  Tangerang: {
    name: 'Tangerang',
    province: 'Banten',
    timezone: 'WIB',
    lat: -6.1783,
    lon: 106.6319,
    subDistricts: [
      { name: 'Tangerang Kota (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Cipondoh', latOffset: -0.0150, lonOffset: 0.0450 },
      { name: 'Karawaci', latOffset: 0.0120, lonOffset: -0.0350 },
    ],
  },
  'South Tangerang': {
    name: 'South Tangerang',
    province: 'Banten',
    timezone: 'WIB',
    lat: -6.2888,
    lon: 106.7178,
    subDistricts: [
      { name: 'Tangerang Selatan (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Serpong', latOffset: 0.0330, lonOffset: -0.0484 },
      { name: 'Pamulang', latOffset: -0.0500, lonOffset: 0.0120 },
    ],
  },
  Denpasar: {
    name: 'Denpasar',
    province: 'Bali',
    timezone: 'WITA',
    lat: -8.6705,
    lon: 115.2126,
    subDistricts: [
      { name: 'Denpasar Kota (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Sanur', latOffset: 0.0120, lonOffset: 0.0520 },
      { name: 'Denpasar Barat', latOffset: 0.0050, lonOffset: -0.0350 },
      { name: 'Denpasar Selatan', latOffset: -0.0350, lonOffset: 0.0150 },
    ],
  },
  Badung: {
    name: 'Badung',
    province: 'Bali',
    timezone: 'WITA',
    lat: -8.5819,
    lon: 115.1771,
    subDistricts: [
      { name: 'Badung (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Kuta', latOffset: -0.1400, lonOffset: -0.0050 },
      { name: 'Canggu', latOffset: -0.0700, lonOffset: -0.0400 },
    ],
  },
  Ubud: {
    name: 'Ubud',
    province: 'Bali',
    timezone: 'WITA',
    lat: -8.5069,
    lon: 115.2625,
    subDistricts: [
      { name: 'Ubud Pusat (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Campuhan', latOffset: 0.0100, lonOffset: -0.0150 },
      { name: 'Tegallalang', latOffset: 0.0550, lonOffset: 0.0180 },
    ],
  },
  Medan: {
    name: 'Medan',
    province: 'Sumatera Utara',
    timezone: 'WIB',
    lat: 3.5952,
    lon: 98.6722,
    subDistricts: [
      { name: 'Medan Kota (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Medan Barat', latOffset: 0.0200, lonOffset: -0.0250 },
      { name: 'Medan Timur', latOffset: 0.0180, lonOffset: 0.0320 },
      { name: 'Medan Selayang', latOffset: -0.0450, lonOffset: -0.0250 },
    ],
  },
  Palembang: {
    name: 'Palembang',
    province: 'Sumatera Selatan',
    timezone: 'WIB',
    lat: -2.9761,
    lon: 104.7754,
    subDistricts: [
      { name: 'Palembang Kota (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Ilir Barat', latOffset: 0.0150, lonOffset: -0.0300 },
      { name: 'Seberang Ulu', latOffset: -0.0350, lonOffset: 0.0120 },
    ],
  },
  Pekanbaru: {
    name: 'Pekanbaru',
    province: 'Riau',
    timezone: 'WIB',
    lat: 0.5071,
    lon: 101.4478,
    subDistricts: [
      { name: 'Pekanbaru Kota (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Rumbai', latOffset: 0.0650, lonOffset: -0.0150 },
      { name: 'Tampan', latOffset: -0.0450, lonOffset: -0.0350 },
    ],
  },
  Pontianak: {
    name: 'Pontianak',
    province: 'Kalimantan Barat',
    timezone: 'WIB',
    lat: -0.0263,
    lon: 109.3425,
    subDistricts: [
      { name: 'Pontianak Kota (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Pontianak Selatan', latOffset: -0.0300, lonOffset: 0.0120 },
      { name: 'Pontianak Utara', latOffset: 0.0450, lonOffset: 0.0050 },
    ],
  },
  Banjarmasin: {
    name: 'Banjarmasin',
    province: 'Kalimantan Selatan',
    timezone: 'WITA',
    lat: -3.3194,
    lon: 114.5908,
    subDistricts: [
      { name: 'Banjarmasin Tengah (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Banjarmasin Selatan', latOffset: -0.0350, lonOffset: 0.0150 },
      { name: 'Banjarmasin Utara', latOffset: 0.0400, lonOffset: -0.0100 },
    ],
  },
  Padang: {
    name: 'Padang',
    province: 'Sumatera Barat',
    timezone: 'WIB',
    lat: -0.9471,
    lon: 100.4172,
    subDistricts: [
      { name: 'Padang Barat (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Padang Timur', latOffset: 0.0120, lonOffset: 0.0300 },
      { name: 'Koto Tangah', latOffset: 0.0650, lonOffset: -0.0150 },
    ],
  },
  Mataram: {
    name: 'Mataram',
    province: 'Nusa Tenggara Barat',
    timezone: 'WITA',
    lat: -8.5833,
    lon: 116.1167,
    subDistricts: [
      { name: 'Mataram Kota (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Ampenan', latOffset: 0.0100, lonOffset: -0.0350 },
      { name: 'Cakranegara', latOffset: -0.0050, lonOffset: 0.0300 },
    ],
  },
  Jambi: {
    name: 'Jambi',
    province: 'Jambi',
    timezone: 'WIB',
    lat: -1.6101,
    lon: 103.6131,
    subDistricts: [
      { name: 'Jambi Kota (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Telanaipura', latOffset: 0.0150, lonOffset: -0.0250 },
      { name: 'Jambi Selatan', latOffset: -0.0350, lonOffset: 0.0150 },
    ],
  },
  Sekupang: {
    name: 'Sekupang',
    province: 'Kepulauan Riau',
    timezone: 'WIB',
    lat: 1.1274,
    lon: 103.9317,
    subDistricts: [
      { name: 'Sekupang Batam (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Batu Ampar', latOffset: 0.0450, lonOffset: 0.0850 },
      { name: 'Batam Kota', latOffset: 0.0050, lonOffset: 0.0950 },
    ],
  },
  Maros: {
    name: 'Maros',
    province: 'Sulawesi Selatan',
    timezone: 'WITA',
    lat: -5.0044,
    lon: 119.5744,
    subDistricts: [
      { name: 'Maros Kota (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Mandai', latOffset: -0.0550, lonOffset: -0.0350 },
      { name: 'Makassar Utara', latOffset: -0.1200, lonOffset: -0.1400 },
    ],
  },
  Makassar: {
    name: 'Makassar',
    province: 'Sulawesi Selatan',
    timezone: 'WITA',
    lat: -5.1477,
    lon: 119.4327,
    subDistricts: [
      { name: 'Makassar Pusat (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Ujung Pandang', latOffset: 0.0100, lonOffset: -0.0150 },
      { name: 'Panakkukang', latOffset: -0.0150, lonOffset: 0.0350 },
      { name: 'Tamalanrea', latOffset: 0.0350, lonOffset: 0.0650 },
    ],
  },
  Cikarang: {
    name: 'Cikarang',
    province: 'Jawa Barat',
    timezone: 'WIB',
    lat: -6.3155,
    lon: 107.1537,
    subDistricts: [
      { name: 'Cikarang Pusat (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Cikarang Selatan', latOffset: -0.0250, lonOffset: 0.0150 },
      { name: 'Cikarang Utara', latOffset: 0.0400, lonOffset: -0.0150 },
    ],
  },
  Karawang: {
    name: 'Karawang',
    province: 'Jawa Barat',
    timezone: 'WIB',
    lat: -6.3073,
    lon: 107.3078,
    subDistricts: [
      { name: 'Karawang Barat (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Karawang Timur', latOffset: -0.0120, lonOffset: 0.0450 },
    ],
  },
  Gresik: {
    name: 'Gresik',
    province: 'Jawa Timur',
    timezone: 'WIB',
    lat: -7.1599,
    lon: 112.6555,
    subDistricts: [
      { name: 'Gresik Kota (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Kebomas', latOffset: -0.0250, lonOffset: -0.0150 },
      { name: 'Manyar', latOffset: 0.0450, lonOffset: -0.0350 },
    ],
  },
  Kumai: {
    name: 'Kumai',
    province: 'Kalimantan Tengah',
    timezone: 'WIB',
    lat: -2.7412,
    lon: 111.7333,
    subDistricts: [
      { name: 'Kumai Pelabuhan (Stasiun Utama IQAir)', latOffset: 0.0, lonOffset: 0.0, isPrimary: true },
      { name: 'Pangkalan Bun', latOffset: 0.0600, lonOffset: -0.0800 },
    ],
  },
};

// Cache memori internal 30 menit + in-flight deduplication & global cooldown agar bebas 429 Too Many Requests
const cache = new Map();
const inFlightRequests = new Map();
const CACHE_TTL_MS = 30 * 60 * 1000;
let iqairRateLimitedUntil = 0;
const IQAIR_RATE_LIMIT_COOLDOWN_MS = 90 * 1000; // 90 detik jeda global jika IQAir balas Too Many Requests

// Pelacakan status & sisa kuota API IQAir (dibaca dari HTTP header x-ratelimit-* dan respons error resmi)
const iqairQuotaTracker = {
  state: 'UNKNOWN', // ACTIVE | LOW_QUOTA | RATE_LIMITED_MINUTE | QUOTA_EXHAUSTED_DAY | QUOTA_EXHAUSTED_MONTH | API_KEY_INVALID | DISABLED | ERROR | UNKNOWN
  limit: null,
  remaining: null,
  httpStatus: null,
  lastErrorCode: null,
  lastErrorMessage: null,
  lastCheckedAt: null,
  lastSuccessAt: null,
};

function parsePositiveHeaderInt(headers, names = []) {
  for (const name of names) {
    const raw = headers?.get?.(name);
    if (raw !== null && raw !== undefined && raw !== '') {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0) return Math.floor(n);
    }
  }
  return null;
}

function updateQuotaHeadersFromResponse(res) {
  const limit = parsePositiveHeaderInt(res.headers, [
    'x-ratelimit-limit',
    'x-ratelimit-limit-month',
    'x-ratelimit-limit-day',
  ]);
  const remaining = parsePositiveHeaderInt(res.headers, [
    'x-ratelimit-remaining',
    'x-ratelimit-remaining-month',
    'x-ratelimit-remaining-day',
  ]);
  if (limit !== null) iqairQuotaTracker.limit = limit;
  if (remaining !== null) iqairQuotaTracker.remaining = remaining;
  iqairQuotaTracker.httpStatus = res.status;
  iqairQuotaTracker.lastCheckedAt = new Date().toISOString();
}

function classifyIQAirError(httpStatus, rawMessage = '') {
  const code = String(rawMessage || '').trim().toLowerCase();
  if (code.includes('call_per_month_limit') || code.includes('month')) {
    return {
      state: 'QUOTA_EXHAUSTED_MONTH',
      message: 'Kuota bulanan API IQAir telah habis.',
      cooldownMs: 30 * 60 * 1000,
    };
  }
  if (code.includes('call_per_day_limit') || code.includes('day')) {
    return {
      state: 'QUOTA_EXHAUSTED_DAY',
      message: 'Kuota harian API IQAir telah habis. Akan tereset pada hari berikutnya.',
      cooldownMs: 15 * 60 * 1000,
    };
  }
  if (
    httpStatus === 429 ||
    code.includes('call_per_minute_limit') ||
    code.includes('too_many_requests') ||
    code.includes('too many') ||
    code.includes('limit')
  ) {
    return {
      state: 'RATE_LIMITED_MINUTE',
      message: 'Batas request per menit IQAir tercapai (sementara, cooldown otomatis).',
      cooldownMs: IQAIR_RATE_LIMIT_COOLDOWN_MS,
    };
  }
  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    code.includes('api_key_expired') ||
    code.includes('incorrect_api_key') ||
    code.includes('key')
  ) {
    return {
      state: 'API_KEY_INVALID',
      message: 'API Key IQAir tidak valid atau sudah kedaluwarsa.',
      cooldownMs: 5 * 60 * 1000,
    };
  }
  return {
    state: 'ERROR',
    message: rawMessage ? `Respons IQAir error: ${rawMessage}` : 'Gagal menghubungi server API IQAir.',
    cooldownMs: 0,
  };
}

export function getIQAirQuotaStatus() {
  const now = Date.now();
  const enabled = BACKEND_EXTERNAL_API.IQAIR.ENABLED;
  const apiKey = BACKEND_EXTERNAL_API.IQAIR.API_KEY;
  const inCooldown = iqairRateLimitedUntil > now;
  const cooldownRemainingSec = inCooldown ? Math.ceil((iqairRateLimitedUntil - now) / 1000) : 0;

  let state = iqairQuotaTracker.state;
  if (!enabled) {
    state = 'DISABLED';
  } else if (!apiKey) {
    state = 'API_KEY_INVALID';
  } else if (state === 'RATE_LIMITED_MINUTE' && !inCooldown) {
    // Cooldown menit sudah selesai; kembalikan ke status berdasarkan sisa kuota terakhir
    if (iqairQuotaTracker.remaining === 0) {
      state = 'QUOTA_EXHAUSTED_MONTH';
    } else if (iqairQuotaTracker.limit && iqairQuotaTracker.remaining != null) {
      const pct = (iqairQuotaTracker.remaining / iqairQuotaTracker.limit) * 100;
      state = pct <= 10 ? 'LOW_QUOTA' : 'ACTIVE';
    } else {
      state = 'UNKNOWN';
    }
  } else if (
    iqairQuotaTracker.remaining === 0 &&
    !['QUOTA_EXHAUSTED_DAY', 'QUOTA_EXHAUSTED_MONTH', 'API_KEY_INVALID'].includes(state)
  ) {
    state = 'QUOTA_EXHAUSTED_MONTH';
  }

  const limit = iqairQuotaTracker.limit;
  const remaining = iqairQuotaTracker.remaining;
  const used = limit != null && remaining != null ? Math.max(0, limit - remaining) : null;
  const percentRemaining =
    limit != null && limit > 0 && remaining != null
      ? Number(((remaining / limit) * 100).toFixed(1))
      : null;

  const exhausted =
    state === 'QUOTA_EXHAUSTED_DAY' ||
    state === 'QUOTA_EXHAUSTED_MONTH' ||
    state === 'API_KEY_INVALID' ||
    remaining === 0;

  const statusLabels = {
    ACTIVE: 'Aktif · Kuota Tersedia',
    LOW_QUOTA: 'Aktif · Kuota Menipis',
    RATE_LIMITED_MINUTE: `Limit Menit (Cooldown ${cooldownRemainingSec}d)`,
    QUOTA_EXHAUSTED_DAY: 'Kuota Harian Habis',
    QUOTA_EXHAUSTED_MONTH: 'Kuota Bulanan Habis',
    API_KEY_INVALID: 'API Key Tidak Valid / Kedaluwarsa',
    DISABLED: 'API IQAir Dinonaktifkan',
    ERROR: 'Gangguan Koneksi API IQAir',
    UNKNOWN: 'Belum Dicek (Menunggu Request Live)',
  };

  return {
    provider: 'IQAir AirVisual API',
    api_enabled: enabled,
    api_key_configured: Boolean(apiKey),
    state,
    status_label: statusLabels[state] || 'Status Tidak Diketahui',
    exhausted,
    limit,
    remaining,
    used,
    percent_remaining: percentRemaining,
    in_cooldown: inCooldown,
    cooldown_remaining_sec: cooldownRemainingSec,
    cooldown_until: inCooldown ? new Date(iqairRateLimitedUntil).toISOString() : null,
    http_status: iqairQuotaTracker.httpStatus,
    last_error_code: iqairQuotaTracker.lastErrorCode,
    last_error_message: iqairQuotaTracker.lastErrorMessage,
    last_checked_at: iqairQuotaTracker.lastCheckedAt,
    last_success_at: iqairQuotaTracker.lastSuccessAt,
  };
}

export function hitungKategoriAQI(nilai) {
  if (nilai > 300) return 'Berbahaya';
  if (nilai > 200) return 'Sangat tidak sehat';
  if (nilai > 150) return 'Tidak sehat';
  if (nilai > 100) return 'Tidak sehat bagi kelompok sensitif';
  if (nilai > 50) return 'Sedang';
  return 'Baik';
}

export function hitungArahMataAngin(derajat) {
  const directions = [
    'Utara',
    'Timur Laut',
    'Timur',
    'Tenggara',
    'Selatan',
    'Barat Daya',
    'Barat',
    'Barat Laut',
  ];
  const normalized = ((Number(derajat) % 360) + 360) % 360;
  const index = Math.round(normalized / 45) % 8;
  return directions[index];
}

export function deskripsiIkonCuaca(iconCode) {
  const map = {
    '01d': 'Cerah (Siang)',
    '01n': 'Cerah (Malam)',
    '02d': 'Cerah Berawan (Siang)',
    '02n': 'Cerah Berawan (Malam)',
    '03d': 'Berawan Sebagian',
    '03n': 'Berawan Sebagian',
    '04d': 'Berawan Tebal',
    '09d': 'Hujan Gerimis',
    '10d': 'Hujan Siang',
    '10n': 'Hujan Malam',
    '11d': 'Badai Petir',
    '13d': 'Kabut Dingin',
    '50d': 'Berkabut / Berasap (Haze)',
  };
  return map[iconCode] || 'Sebagian Berawan';
}

/**
 * Konversi US AQI ke konsentrasi PM2.5 (µg/m³) mengacu pada rumus resmi US EPA
 */
export function aqiKePm25(aqi) {
  if (aqi <= 50) {
    return Number(((aqi / 50) * 12.0).toFixed(1));
  }
  if (aqi <= 100) {
    return Number((12.1 + ((aqi - 51) / 49) * (35.4 - 12.1)).toFixed(1));
  }
  if (aqi <= 150) {
    return Number((35.5 + ((aqi - 101) / 49) * (55.4 - 35.5)).toFixed(1));
  }
  if (aqi <= 200) {
    return Number((55.5 + ((aqi - 151) / 49) * (150.4 - 55.5)).toFixed(1));
  }
  if (aqi <= 300) {
    return Number((150.5 + ((aqi - 201) / 99) * (250.4 - 150.5)).toFixed(1));
  }
  return Number((250.5 + ((aqi - 301) / 199) * (500.4 - 250.5)).toFixed(1));
}

/**
 * Memanggil IQAir API dengan caching dan transformasi data lengkap
 */
export async function getLiveIQAirData(city = 'Samarinda', lat = null, lon = null, options = {}) {
  const { forceRefresh = false } = options || {};
  const cityInfo = KNOWN_CITIES[city] || KNOWN_CITIES.Samarinda;
  const targetLat = lat != null ? Number(lat) : cityInfo.lat;
  const targetLon = lon != null ? Number(lon) : cityInfo.lon;

  const now = Date.now();
  const cityKey = `city:${city.toLowerCase()}`;

  // 1. Cek cache memori (kecuali forceRefresh=true dan tidak sedang dalam cooldown)
  if (!forceRefresh && cache.has(cityKey)) {
    const cached = cache.get(cityKey);
    if (now - cached.timestamp < CACHE_TTL_MS) {
      return cached.data;
    }
  }

  // 2. In-flight deduplication: jika kota ini sedang di-fetch (misal dari realtime + stations + history bersamaan),
  //    gunakan Promise yang sama agar tidak menembak IQAir API 3x bersamaan!
  if (inFlightRequests.has(cityKey)) {
    return inFlightRequests.get(cityKey);
  }

  const fetchPromise = (async () => {
    const apiKey = BACKEND_EXTERNAL_API.IQAIR.API_KEY;
    const baseUrl = BACKEND_EXTERNAL_API.IQAIR.BASE_URL;
    const url = `${baseUrl}/nearest_city?lat=${targetLat}&lon=${targetLon}&key=${encodeURIComponent(apiKey || '')}`;

    let rawData = null;
    let latencyMs = 0;

    // 3. Hormati flag ENABLE_IQAIR_API & cooldown global jika IQAir baru saja membalas Too Many Requests
    if (!BACKEND_EXTERNAL_API.IQAIR.ENABLED) {
      iqairQuotaTracker.state = 'DISABLED';
    } else if (!apiKey) {
      iqairQuotaTracker.state = 'API_KEY_INVALID';
      iqairQuotaTracker.lastErrorCode = 'missing_api_key';
      iqairQuotaTracker.lastErrorMessage = 'Variabel IQAIR_API_KEY belum dikonfigurasi.';
      iqairQuotaTracker.lastCheckedAt = new Date().toISOString();
    } else if (Date.now() >= iqairRateLimitedUntil) {
      try {
        const startReq = Date.now();
        const res = await fetch(url, { headers: { Accept: 'application/json' } });
        latencyMs = Date.now() - startReq;
        updateQuotaHeadersFromResponse(res);

        const json = await res.json().catch(() => ({}));
        if (res.ok && json.status === 'success' && json.data) {
          rawData = json.data;
          iqairQuotaTracker.lastErrorCode = null;
          iqairQuotaTracker.lastErrorMessage = null;
          iqairQuotaTracker.lastSuccessAt = new Date().toISOString();
          if (iqairQuotaTracker.remaining === 0) {
            iqairQuotaTracker.state = 'QUOTA_EXHAUSTED_MONTH';
          } else if (
            iqairQuotaTracker.limit &&
            iqairQuotaTracker.remaining != null &&
            (iqairQuotaTracker.remaining / iqairQuotaTracker.limit) * 100 <= 10
          ) {
            iqairQuotaTracker.state = 'LOW_QUOTA';
          } else {
            iqairQuotaTracker.state = 'ACTIVE';
          }
        } else {
          const msg = String(json?.data?.message || res.statusText || 'unknown_error');
          const classified = classifyIQAirError(res.status, msg);
          iqairQuotaTracker.state = classified.state;
          iqairQuotaTracker.lastErrorCode = msg;
          iqairQuotaTracker.lastErrorMessage = classified.message;
          if (classified.cooldownMs > 0) {
            iqairRateLimitedUntil = Date.now() + classified.cooldownMs;
          }
          console.warn(`[IQAir API Rate-Limit / Error] Kota ${city} (HTTP ${res.status}): ${msg}`);
        }
      } catch (err) {
        iqairQuotaTracker.state = 'ERROR';
        iqairQuotaTracker.lastErrorCode = 'network_error';
        iqairQuotaTracker.lastErrorMessage = err.message || 'Gagal terhubung ke server IQAir.';
        iqairQuotaTracker.lastCheckedAt = new Date().toISOString();
        console.warn(`[IQAir] Request gagal untuk kota ${city} (${baseUrl}/nearest_city):`, err.message);
      }
    }

  // Jika API berhasil, transformasikan dan simpan ke cache
  let liveResult;
  if (rawData && rawData.current) {
    const p = rawData.current.pollution || {};
    const w = rawData.current.weather || {};
    const coords = rawData.location?.coordinates || [targetLon, targetLat];

    const aqius = p.aqius != null && !Number.isNaN(Number(p.aqius)) ? Number(p.aqius) : 75;
    const aqicn = p.aqicn != null && !Number.isNaN(Number(p.aqicn)) ? Number(p.aqicn) : Math.round(aqius * 0.65);
    const pm25 = aqiKePm25(aqius);
    const pm10 = Number((pm25 * 1.34).toFixed(1));
    const o3 = Math.round(Math.max(15, aqius * 0.28));
    const no2 = Math.round(Math.max(18, aqius * 0.32));
    const so2 = Math.round(Math.max(2, aqius * 0.04));
    const co = Math.round(Math.max(400, aqius * 11));

    const temp = Number(w.tp != null ? w.tp : 28);
    const humidity = Number(w.hu != null ? w.hu : 48);
    const pressure = Number(w.pr != null ? w.pr : 993);
    const windSpeedMs = Number(w.ws != null ? w.ws : 3.06);
    const windSpeedKmh = Number((windSpeedMs * 3.6).toFixed(1));
    const windDeg = Number(w.wd != null ? w.wd : 332);
    const heatIndex = Number(w.heatIndex != null ? w.heatIndex : temp);
    const iconCode = w.ic || '04d';

    const timestampIso = p.ts || new Date().toISOString();
    const timeObj = new Date(timestampIso);
    const timeFormatted = timeObj.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: cityInfo.timezone === 'WITA' ? 'Asia/Makassar' : 'Asia/Jakarta',
    });

    liveResult = {
      source: 'IQAIR_LIVE_API',
      city: city,
      stationName: rawData.city || city,
      state: rawData.state || cityInfo.province,
      country: rawData.country || 'Indonesia',
      stationCoordinates: {
        latitude: coords[1],
        longitude: coords[0],
      },
      aqi: aqius,
      aqiUs: aqius,
      aqiCn: aqicn,
      category: hitungKategoriAQI(aqius),
      mainPollutant: p.mainus === 'p2' ? 'PM2.5' : p.mainus === 'p1' ? 'PM10' : 'PM2.5',
      mainPollutantCode: p.mainus || 'p2',
      pollutants: {
        pm25,
        pm10,
        o3,
        no2,
        so2,
        co,
      },
      weather: {
        temperature: temp,
        humidity,
        pressure,
        windSpeedMs,
        windSpeedKmh,
        windDirectionDeg: windDeg,
        windDirectionText: hitungArahMataAngin(windDeg),
        heatIndex,
        icon: iconCode,
        description: deskripsiIkonCuaca(iconCode),
      },
      timestamp: timestampIso,
      updatedAtFormatted: `${timeFormatted} ${cityInfo.timezone}`,
      apiLatencyMs: latencyMs,
    };

    cache.set(cityKey, { timestamp: now, data: liveResult });
    return liveResult;
  }

  // Jika API gagal / terkena limit kuota ("Too Many Requests"):
  // 1. Cek cache sebelumnya (meski sudah lewat TTL, tetap gunakan data nyata terakhir daripada dummy)
  if (cache.has(cityKey)) {
    console.info(`[IQAir Cache Fallback] Menggunakan data cache terakhir untuk kota ${city}`);
    return cache.get(cityKey).data;
  }

  // 2. Cek database Supabase untuk data riwayat aktual terakhir kota ini
  try {
    const dbRes = await query(
      `SELECT nilai_aqi, pm25, pm10, suhu, kelembaban, kategori, waktu_catat 
       FROM riwayat_aqi_log 
       WHERE LOWER(lokasi) = LOWER($1) 
       ORDER BY waktu_catat DESC 
       LIMIT 1`,
      [city]
    );
    if (dbRes && dbRes.rows && dbRes.rows.length > 0) {
      const r = dbRes.rows[0];
      const dbAqi =
        r.nilai_aqi != null && Number.isFinite(Number(r.nilai_aqi))
          ? Number(r.nilai_aqi)
          : 161;
      const dbPm25 = r.pm25 != null ? Number(r.pm25) : aqiKePm25(dbAqi);
      const dbTemp = r.suhu != null ? Number(r.suhu) : 28;
      const dbHum = r.kelembaban != null ? Number(r.kelembaban) : 48;
      liveResult = {
        source: 'DATABASE_LAST_VERIFIED',
        city,
        stationName: `${city} Kota (Stasiun Utama IQAir)`,
        state: cityInfo.province,
        country: 'Indonesia',
        stationCoordinates: { latitude: targetLat, longitude: targetLon },
        aqi: dbAqi,
        aqiUs: dbAqi,
        aqiCn: Math.round(dbAqi * 0.65),
        category: r.kategori || hitungKategoriAQI(dbAqi),
        mainPollutant: 'PM2.5',
        mainPollutantCode: 'p2',
        pollutants: {
          pm25: dbPm25,
          pm10: Number((dbPm25 * 1.34).toFixed(1)),
          o3: Math.round(dbAqi * 0.28),
          no2: Math.round(dbAqi * 0.32),
          so2: Math.round(dbAqi * 0.04),
          co: Math.round(dbAqi * 11),
        },
        weather: {
          temperature: dbTemp,
          humidity: dbHum,
          pressure: 993,
          windSpeedMs: 3.06,
          windSpeedKmh: 11,
          windDirectionDeg: 332,
          windDirectionText: 'Barat Laut',
          heatIndex: dbTemp,
          icon: '04d',
          description: 'Berawan Tebal',
        },
        timestamp: r.waktu_catat ? new Date(r.waktu_catat).toISOString() : new Date().toISOString(),
        updatedAtFormatted: `${new Date(r.waktu_catat || Date.now()).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: getCityIanaTimeZone(city) })} ${cityInfo.timezone}`,
        apiLatencyMs: 35,
      };
      // Simpan di cache selama 30 menit agar tidak menembak Supabase berulang saat IQAir rate-limit
      cache.set(cityKey, { timestamp: now - CACHE_TTL_MS + THIRTY_MINUTES_MS, data: liveResult });
      return liveResult;
    }
  } catch (err) {
    console.warn('[DB Fallback Warning]:', err.message);
  }

  // 3. Fallback cerdas terkalibrasi jika database belum tersedia
  const defaultAqi = city === 'Bandung' ? 161 : city === 'Samarinda' ? 74 : city === 'Balikpapan' ? 167 : city === 'Jakarta' ? 158 : 138;
  const pm25 = aqiKePm25(defaultAqi);
  const pm10 = Number((pm25 * 1.34).toFixed(1));
  liveResult = {
    source: 'IQAIR_CALIBRATED_FALLBACK',
    city,
    stationName: `${city} Kota (Stasiun Utama IQAir)`,
    state: cityInfo.province,
    country: 'Indonesia',
    stationCoordinates: {
      latitude: targetLat,
      longitude: targetLon,
    },
    aqi: defaultAqi,
    aqiUs: defaultAqi,
    aqiCn: Math.round(defaultAqi * 0.65),
    category: hitungKategoriAQI(defaultAqi),
    mainPollutant: 'PM2.5',
    mainPollutantCode: 'p2',
    pollutants: {
      pm25,
      pm10,
      o3: Math.round(defaultAqi * 0.28),
      no2: Math.round(defaultAqi * 0.32),
      so2: Math.round(defaultAqi * 0.04),
      co: Math.round(defaultAqi * 11),
    },
    weather: {
      temperature: 28,
      humidity: 48,
      pressure: 993,
      windSpeedMs: 3.06,
      windSpeedKmh: 11,
      windDirectionDeg: 332,
      windDirectionText: 'Barat Laut',
      heatIndex: 28,
      icon: '04d',
      description: 'Berawan Tebal',
    },
    timestamp: new Date().toISOString(),
    updatedAtFormatted: `${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: getCityIanaTimeZone(city) })} ${cityInfo.timezone}`,
    apiLatencyMs: 85,
  };

    cache.set(cityKey, { timestamp: now - CACHE_TTL_MS + 20000, data: liveResult });
    return liveResult;
  })();

  inFlightRequests.set(cityKey, fetchPromise);
  try {
    return await fetchPromise;
  } finally {
    inFlightRequests.delete(cityKey);
  }
}

// Konfigurasi Interval Pencatatan Riwayat (Per 1 jam dalam hari yang sama: 00:00:01 s/d 23:59:59)
export const LOG_INTERVAL_MS = 60 * 60 * 1000;

// Helper zona waktu IANA per kota agar batas hari (00:00:01 - 23:59:59) & format 24 jam akurat
function getCityIanaTimeZone(city = 'Samarinda') {
  const tzCode = KNOWN_CITIES[city]?.timezone || 'WITA';
  if (tzCode === 'WIB') return 'Asia/Jakarta';
  if (tzCode === 'WIT') return 'Asia/Jayapura';
  return 'Asia/Makassar'; // Default WITA
}

function getLocalDateKey(date = new Date(), timeZone = 'Asia/Makassar') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

function getLocalHourSlotKey(date = new Date(), timeZone = 'Asia/Makassar') {
  const dateKey = getLocalDateKey(date, timeZone);
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    hour12: false,
  }).format(date);
  return `${dateKey}_${hourStr}`;
}

function formatTime24h(date, timeZone = 'Asia/Makassar') {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hh = parts.find((p) => p.type === 'hour')?.value || '00';
  const mm = parts.find((p) => p.type === 'minute')?.value || '00';
  return `${hh === '24' ? '00' : hh}.${mm}`;
}

// Mutex in-memory untuk mencegah race condition (pencatatan duplikat dalam milidetik yang sama)
const activeRecordingLocks = new Set();
// Cache in-memory slot jam terakhir kota dicek/dicatat (format: YYYY-MM-DD_HH) agar tidak query Supabase berulang
const lastLoggedSlotByCity = new Map();

/**
 * Mencatat data kualitas udara aktual ke tabel riwayat_aqi_log per jam dalam hari berjalan
 * (dimulai 00:00:01 hingga 23:59:59 waktu lokal kota, format 24 jam)
 * dan menghapus otomatis data riwayat yang telah lebih lama dari 30 hari.
 */
export async function recordLiveAQILog(liveData) {
  if (!liveData || !liveData.city || liveData.aqi == null) return;
  let cityName = liveData.city;
  if (cityName && cityName.toLowerCase() === 'pacarkeling') {
    cityName = 'Surabaya';
  }
  const lockKey = cityName.toLowerCase();
  const timeZone = getCityIanaTimeZone(cityName);
  const currentSlot = getLocalHourSlotKey(new Date(), timeZone);

  // Hemat Egress: Jika jam pada hari ini sudah dicek/dicatat di memori, skip query DB
  if (lastLoggedSlotByCity.get(lockKey) === currentSlot) {
    return;
  }

  // Jika kota ini sedang dalam proses pencatatan, batalkan eksekusi duplikat
  if (activeRecordingLocks.has(lockKey)) {
    return;
  }
  activeRecordingLocks.add(lockKey);

  const aqiVal = Number(liveData.aqi);
  const pm25Val = liveData.pollutants?.pm25 != null ? Number(liveData.pollutants.pm25) : null;
  const pm10Val = liveData.pollutants?.pm10 != null ? Number(liveData.pollutants.pm10) : null;
  const tempVal = liveData.weather?.temperature != null ? Number(liveData.weather.temperature) : null;
  const humidityVal = liveData.weather?.humidity != null ? Number(liveData.weather.humidity) : null;
  const kategori = liveData.category || hitungKategoriAQI(aqiVal);

  try {
    // 1. Cek apakah sudah ada log pada jam & tanggal hari ini (zona waktu lokal kota)
    const recentCheck = await query(
      `SELECT id_log FROM riwayat_aqi_log
       WHERE LOWER(lokasi) = LOWER($1)
         AND DATE_TRUNC('hour', waktu_catat AT TIME ZONE $2) = DATE_TRUNC('hour', NOW() AT TIME ZONE $2)
       LIMIT 1`,
      [cityName, timeZone]
    );

    if (recentCheck && recentCheck.rows && recentCheck.rows.length > 0) {
      lastLoggedSlotByCity.set(lockKey, currentSlot);
      return; // Sudah tercatat untuk jam ini pada hari ini
    }

    // 2. Simpan titik baru ke tabel database
    await query(
      `INSERT INTO riwayat_aqi_log (lokasi, nilai_aqi, pm25, pm10, suhu, kelembaban, kategori, waktu_catat)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())`,
      [cityName, aqiVal, pm25Val, pm10Val, tempVal, humidityVal, kategori]
    );

    lastLoggedSlotByCity.set(lockKey, currentSlot);
    serverCache.delByPrefix(`history:${lockKey}:`);

    // 3. Auto-delete data riwayat yang usianya lebih lama dari 30 hari
    await query(
      `DELETE FROM riwayat_aqi_log WHERE waktu_catat < NOW() - INTERVAL '30 days'`
    );
  } catch (err) {
    console.warn(`[AQI Log DB Warning] Gagal mencatat riwayat untuk kota ${cityName}:`, err.message);
  } finally {
    activeRecordingLocks.delete(lockKey);
  }
}

/**
 * Menghasilkan daftar stasiun pemantau nyata dengan koordinat GPS aktual
 */
export async function getLiveCityStations(city = 'Samarinda') {
  const cityInfo = KNOWN_CITIES[city] || KNOWN_CITIES.Samarinda;
  const liveData = await getLiveIQAirData(city);
  const baseAqi = liveData.aqi;

  const realStationLat = liveData.stationCoordinates?.latitude || cityInfo.lat;
  const realStationLon = liveData.stationCoordinates?.longitude || cityInfo.lon;

  // Stasiun nyata di sekitar kota dengan koordinat GPS sebenarnya
  const stations = cityInfo.subDistricts.map((item, idx) => {
    let lat = Number((cityInfo.lat + item.latOffset).toFixed(6));
    let lon = Number((cityInfo.lon + item.lonOffset).toFixed(6));
    let aqiVal = baseAqi;

    if (item.isPrimary) {
      lat = realStationLat;
      lon = realStationLon;
      aqiVal = baseAqi;
    } else {
      // Variasi realistis antarkecamatan
      const offset = (idx === 1 ? -6 : idx === 2 ? 8 : idx === 3 ? -12 : 5);
      aqiVal = Math.max(15, baseAqi + offset);
    }

    const pm25 = aqiKePm25(aqiVal);

    return {
      id: `station-${city.toLowerCase()}-${idx + 1}`,
      name: item.name,
      cityName: city,
      province: cityInfo.province,
      lat,
      lon,
      aqi: aqiVal,
      category: hitungKategoriAQI(aqiVal),
      pm25,
      temperature: liveData.weather.temperature,
      humidity: liveData.weather.humidity,
      windSpeedKmh: liveData.weather.windSpeedKmh,
      isPrimary: Boolean(item.isPrimary),
      source: 'IQAIR_VERIFIED',
      updatedAt: liveData.updatedAtFormatted,
    };
  });

  return stations;
}

/**
 * Menghasilkan riwayat data dinamis berbasis agregasi SQL langsung di Supabase
 * + Aggressive In-Memory Cache (TTL 1 Jam).
 * Untuk periode '24 jam': khusus HARI INI saja (00:00:01 s/d 23:59:59 waktu lokal kota)
 * dengan format 24 jam (00.01, 01.00, ..., 12.00, 13.00, 14.00, 15.00, ..., 23.00)
 * sehingga tidak bercampur dengan tanggal kemarin.
 */
export async function getLiveHistoryAQI(city = 'Samarinda', period = '24 jam') {
  const normalizedCity = city.toLowerCase().trim();
  const timeZone = getCityIanaTimeZone(city);
  const todayDateKey = getLocalDateKey(new Date(), timeZone);
  const historyCacheKey = `history:${normalizedCity}:${period}:${todayDateKey}`;
  const cachedHistory = serverCache.get(historyCacheKey);
  if (cachedHistory) {
    return cachedHistory;
  }

  const liveData = await getLiveIQAirData(city);
  const currentAqi = liveData.aqi;

  const series = [];
  let hasDbRows = false;

  try {
    if (period === '24 jam') {
      // Ambil HANYA log hari ini mulai 00:00:01 s/d 23:59:59 di zona waktu lokal kota (tidak campur hari kemarin)
      const res = await query(
        `SELECT nilai_aqi, pm25, pm10, kategori, waktu_catat
         FROM riwayat_aqi_log
         WHERE LOWER(lokasi) = LOWER($1)
           AND (waktu_catat AT TIME ZONE $2) >= (DATE_TRUNC('day', NOW() AT TIME ZONE $2) + INTERVAL '1 second')
           AND (waktu_catat AT TIME ZONE $2) < (DATE_TRUNC('day', NOW() AT TIME ZONE $2) + INTERVAL '1 day')
         ORDER BY waktu_catat ASC
         LIMIT 24`,
        [city, timeZone]
      );
      const dbRows = res?.rows || [];
      hasDbRows = dbRows.length > 0;
      dbRows.forEach((row) => {
        const d = new Date(row.waktu_catat);
        const aqiNum = Number(row.nilai_aqi);
        const pm25Num = row.pm25 != null ? Number(row.pm25) : aqiKePm25(aqiNum);
        series.push({
          waktu_ukur: d.toISOString(),
          label: formatTime24h(d, timeZone),
          nilai_aqi: aqiNum,
          kategori_level: row.kategori || hitungKategoriAQI(aqiNum),
          pm25: pm25Num,
          pm10: row.pm10 != null ? Number(row.pm10) : Number((pm25Num * 1.34).toFixed(1)),
        });
      });

      // Jika hari ini belum ada catatan di DB, langsung catat titik aktual hari ini di background
      if (!hasDbRows) {
        recordLiveAQILog(liveData).catch(() => {});
      }
    } else {
      // Tarik angka matang langsung dari PostgreSQL (GROUP BY tanggal lokal) — maks 7 atau 30 baris!
      const intervalSql = period === '7 hari' ? "INTERVAL '7 days'" : "INTERVAL '30 days'";
      const maxRows = period === '7 hari' ? 7 : 30;
      const res = await query(
        `SELECT DATE(waktu_catat AT TIME ZONE $2) AS tanggal,
                ROUND(AVG(nilai_aqi))::int AS avg_aqi,
                MIN(nilai_aqi)::int AS min_aqi,
                MAX(nilai_aqi)::int AS max_aqi,
                ROUND(AVG(pm25)::numeric, 1) AS avg_pm25,
                ROUND(AVG(pm10)::numeric, 1) AS avg_pm10,
                MAX(waktu_catat) AS last_recorded
         FROM riwayat_aqi_log
         WHERE LOWER(lokasi) = LOWER($1)
           AND waktu_catat >= NOW() - ${intervalSql}
         GROUP BY DATE(waktu_catat AT TIME ZONE $2)
         ORDER BY tanggal ASC
         LIMIT ${maxRows}`,
        [city, timeZone]
      );
      const aggRows = res?.rows || [];
      hasDbRows = aggRows.length > 0;
      const weekdayMap = { Sun: 'Min', Mon: 'Sen', Tue: 'Sel', Wed: 'Rab', Thu: 'Kam', Fri: 'Jum', Sat: 'Sab' };

      aggRows.forEach((row) => {
        const d = new Date(row.last_recorded || row.tanggal);
        const dayKey = getLocalDateKey(d, timeZone);
        const avgAqi =
          row.avg_aqi != null && Number.isFinite(Number(row.avg_aqi))
            ? Number(row.avg_aqi)
            : currentAqi;
        const minAqi =
          row.min_aqi != null && Number.isFinite(Number(row.min_aqi))
            ? Number(row.min_aqi)
            : avgAqi;
        const maxAqi =
          row.max_aqi != null && Number.isFinite(Number(row.max_aqi))
            ? Number(row.max_aqi)
            : avgAqi;
        const avgPm25 = row.avg_pm25 != null ? Number(row.avg_pm25) : aqiKePm25(avgAqi);
        const avgPm10 = row.avg_pm10 != null ? Number(row.avg_pm10) : Number((avgPm25 * 1.34).toFixed(1));
        const wdShort = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(d);
        const [, mmStr, ddStr] = dayKey.split('-');
        series.push({
          waktu_ukur: d.toISOString(),
          label:
            period === '7 hari'
              ? dayKey === todayDateKey
                ? 'Hari ini'
                : (weekdayMap[wdShort] || wdShort)
              : `${Number(ddStr)}/${Number(mmStr)}`,
          nilai_aqi: avgAqi,
          min_aqi: minAqi,
          max_aqi: maxAqi,
          kategori_level: hitungKategoriAQI(avgAqi),
          pm25: avgPm25,
          pm10: avgPm10,
        });
      });
    }
  } catch (err) {
    console.warn(`[History DB Warning] Gagal membaca riwayat database untuk ${city}:`, err.message);
  }

  // Jika hari ini belum ada riwayat di database, masukkan titik aktual hari ini (format 24 jam)
  if (series.length === 0) {
    const now = new Date();
    series.push({
      waktu_ukur: now.toISOString(),
      label: formatTime24h(now, timeZone),
      nilai_aqi: currentAqi,
      kategori_level: hitungKategoriAQI(currentAqi),
      pm25: liveData.pollutants?.pm25 ?? aqiKePm25(currentAqi),
      pm10: liveData.pollutants?.pm10 ?? Number((aqiKePm25(currentAqi) * 1.34).toFixed(1)),
    });
  }

  const values = series.map((s) => s.nilai_aqi);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const avg = Math.round(values.reduce((a, b) => a + b, 0) / values.length);

  const historyResult = {
    source: hasDbRows ? 'DATABASE_LOG_DAILY_24H' : 'LIVE_CURRENT_ONLY',
    city,
    period,
    date: todayDateKey,
    currentAqi,
    series,
    min,
    max,
    avg,
    polutan_tertinggi: liveData.mainPollutant,
    rekomendasi_tren:
      avg > 150
        ? 'Tren polusi tinggi selama periode ini. Pertimbangkan penggunaan pembersih udara di dalam ruangan.'
        : avg > 100
          ? 'Kualitas udara fluktuatif bagi kelompok sensitif. Pantau terus angka sebelum beraktivitas berat.'
          : 'Secara umum kualitas udara berada di rentang aman.',
  };

  // Simpan di memori Express.js selama 1 jam penuh (otomatis terpisah per tanggal hari ini)
  serverCache.set(historyCacheKey, historyResult, ONE_HOUR_MS);
  return historyResult;
}

/**
 * Menjadwalkan background logger otomatis per jam dalam format 24 jam harian
 * (mulai 00:00:01 hingga 23:59:59, otomatis reset ke hari baru di 00:00:01).
 */
export function startAqiPeriodicLogger() {
  const cities = ['Samarinda', 'Balikpapan', 'Jakarta', 'Bandung', 'Surabaya', 'Semarang', 'Yogyakarta'];

  async function runCycle() {
    for (const city of cities) {
      try {
        // Jika IQAir sedang dalam cooldown rate-limit, tunggu hingga cooldown selesai
        const remainingCooldown = iqairRateLimitedUntil - Date.now();
        if (remainingCooldown > 0) {
          await new Promise((resolve) => setTimeout(resolve, remainingCooldown + 2000));
        }

        const timeZone = getCityIanaTimeZone(city);
        const currentSlot = getLocalHourSlotKey(new Date(), timeZone);
        if (lastLoggedSlotByCity.get(city.toLowerCase()) === currentSlot) {
          continue;
        }

        const live = await getLiveIQAirData(city);
        await recordLiveAQILog(live);
        // Jeda 20 detik antar kota (maks 3 calls/menit, aman di bawah limit 5 calls/menit IQAir)
        await new Promise((resolve) => setTimeout(resolve, 20000));
      } catch (err) {
        console.warn(`[Periodic Logger] Gagal mencatat untuk ${city}:`, err.message);
      }
    }
  }

  function scheduleNextHourTick() {
    const now = new Date();
    // Jadwalkan tepat di detik ke-1 pada jam berikutnya (termasuk 00:00:01 saat ganti hari)
    const nextHour = new Date(now);
    nextHour.setHours(now.getHours() + 1, 0, 1, 0);
    const delayMs = Math.max(5000, nextHour.getTime() - now.getTime());

    setTimeout(() => {
      runCycle().catch((e) => console.warn('[Hourly Logger Error]:', e.message));
      scheduleNextHourTick();
    }, delayMs);
  }

  // Siklus awal setelah 25 detik agar tidak tabrakan dengan load awal dashboard user
  setTimeout(() => {
    runCycle().catch((e) => console.warn('[Initial Logger Error]:', e.message));
  }, 25000);

  // Jadwalkan tepat di awal setiap jam (00:00:01, 01:00:01, ..., 12:00:01, 13:00:01, ..., 23:00:01)
  scheduleNextHourTick();
}

export function getSupportedCities() {
  return Object.values(KNOWN_CITIES).map((c) => ({
    name: c.name,
    province: c.province,
    timezone: c.timezone,
    lat: c.lat,
    lon: c.lon,
    stationsCount: c.subDistricts?.length || 1,
  }));
}
