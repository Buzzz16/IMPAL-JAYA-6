/**
 * ============================================================================
 * MIDDLEWARE KEAMANAN HTTP (SECURITY HEADERS & RATE LIMITER)
 * File: backend/src/middleware/securityMiddleware.js
 * ============================================================================
 */

import { isProductionEnv } from '../config/security.js';

/**
 * Menambahkan HTTP Security Headers standar (pengganti ringan Helmet tanpa dependensi tambahan)
 */
export function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  if (isProductionEnv()) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

/**
 * Factory Rate Limiter berbasis sliding window di memori per IP + key opsional.
 * Di mode development batas dilonggarkan agar tidak menghambat pengujian lokal.
 */
export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 30,
  devMax = null,
  keyPrefix = 'rl',
  message = 'Terlalu banyak permintaan. Silakan coba lagi beberapa saat.',
} = {}) {
  const hits = new Map();
  const effectiveMax = !isProductionEnv() && devMax != null ? devMax : max;

  // Pembersihan berkala entri kedaluwarsa agar tidak bocor memori
  const prune = () => {
    const now = Date.now();
    for (const [k, entry] of hits.entries()) {
      if (now >= entry.resetAt) {
        hits.delete(k);
      }
    }
  };

  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 2000) prune();

    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    let entry = hits.get(key);

    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, effectiveMax - entry.count);
    res.setHeader('X-RateLimit-Limit', String(effectiveMax));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > effectiveMax) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        message,
        retry_after_seconds: retryAfterSec,
      });
    }

    return next();
  };
}
