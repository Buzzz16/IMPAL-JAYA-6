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

export function getAllowedCorsOrigins() {
  const fromEnv = String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const defaults = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:4173',
    'http://127.0.0.1:4173',
    'http://localhost:5000',
    'http://127.0.0.1:5000',
  ];

  if (process.env.VERCEL_URL) {
    defaults.push(`https://${process.env.VERCEL_URL}`);
  }
  if (process.env.FRONTEND_URL) {
    defaults.push(String(process.env.FRONTEND_URL).trim());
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
