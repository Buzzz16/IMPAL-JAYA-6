/**
 * ============================================================================
 * KONFIGURASI KEAMANAN TERPUSAT (JWT SECRET, GOOGLE OAUTH, CORS ALLOWLIST)
 * File: backend/src/config/security.js
 * ============================================================================
 */

import './loadEnv.js';

const IS_PROD = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

export function getJwtSecret() {
  const secret = String(process.env.JWT_SECRET || '').trim();
  if (!secret) {
    throw new Error(
      '[Security Error] Variabel environment JWT_SECRET wajib diatur di file .env / environment server.'
    );
  }
  return secret;
}

export function getJwtExpiresIn() {
  return String(process.env.JWT_EXPIRES_IN || '7d').trim();
}

export function getGoogleClientId() {
  return String(process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
}

export function isProductionEnv() {
  return IS_PROD;
}

function normalizeOrigin(raw) {
  const val = String(raw || '').trim().replace(/\/+$/, '');
  if (!val) return '';
  if (/^https?:\/\//i.test(val)) return val;
  return `https://${val}`;
}

export function getAllowedCorsOrigins() {
  const fromEnv = String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);

  const defaults = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:4173',
    'http://127.0.0.1:4173',
    'http://localhost:5000',
    'http://127.0.0.1:5000',
    'https://polusee.vercel.app',
  ];

  for (const envHost of [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.FRONTEND_URL,
  ]) {
    const normalized = normalizeOrigin(envHost);
    if (normalized) defaults.push(normalized);
  }

  return new Set([...defaults, ...fromEnv]);
}

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
