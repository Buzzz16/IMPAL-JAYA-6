import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Muat semua file .env yang tersedia sesuai urutan prioritas tanpa menimpa variabel yang sudah ada
const candidatePaths = [
  path.resolve(__dirname, '../../../.env.local'), // 1. Root .env.local
  path.resolve(__dirname, '../../../.env'),       // 2. Root .env
  path.resolve(__dirname, '../.env.local'),       // 3. backend/src/.env.local
  path.resolve(__dirname, '../../.env.local'),    // 4. backend/.env.local
  path.resolve(__dirname, '../../.env'),          // 5. backend/.env
  path.resolve(process.cwd(), '.env.local'),      // 6. Current working dir .env.local
  path.resolve(process.cwd(), '.env'),            // 7. Current working dir .env
];

const seen = new Set();
let dotenvMod = null;
try {
  dotenvMod = (await import('dotenv')).default;
} catch {
  dotenvMod = null;
}

for (const p of candidatePaths) {
  if (seen.has(p) || !fs.existsSync(p)) continue;
  seen.add(p);
  if (dotenvMod) {
    dotenvMod.config({ path: p, quiet: true });
  } else if (typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(p);
    } catch {
      // Abaikan jika sudah dimuat
    }
  }
}
