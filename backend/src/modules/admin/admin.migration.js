/**
 * ============================================================================
 * MIGRASI SKEMA OTOMATIS & IDEMPOTENT FITUR ADMIN
 * File: backend/src/modules/admin/admin.migration.js
 * Menjamin seluruh kolom audit & tabel admin_audit_logs tersedia di PostgreSQL /
 * Supabase tanpa menghapus tabel, kolom, ataupun data existing.
 * ============================================================================
 */

import { pool } from '../../config/db.js';

let migrationPromise = null;
let migrationDone = false;

const MIGRATION_STATEMENTS = [
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(60)`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS umur INTEGER DEFAULT 25`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS peringatan_aqi_100 BOOLEAN DEFAULT FALSE`,

  `CREATE TABLE IF NOT EXISTS riwayat_aqi_log (
      id_log SERIAL PRIMARY KEY,
      lokasi VARCHAR(100) NOT NULL,
      nilai_aqi INTEGER NOT NULL CHECK (nilai_aqi BETWEEN 0 AND 500),
      pm25 DECIMAL(6,2),
      pm10 DECIMAL(6,2),
      suhu DECIMAL(5,2),
      kelembaban DECIMAL(5,2),
      kategori VARCHAR(50),
      waktu_catat TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_riwayat_aqi_lokasi_waktu ON riwayat_aqi_log(lokasi, waktu_catat DESC)`,

  `ALTER TABLE data_aqi ADD COLUMN IF NOT EXISTS sumber_data VARCHAR(40) NOT NULL DEFAULT 'ADMIN_INPUT'`,
  `ALTER TABLE data_aqi ADD COLUMN IF NOT EXISTS id_admin UUID REFERENCES admins(id_akun) ON DELETE SET NULL`,
  `ALTER TABLE data_aqi ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES admins(id_akun) ON DELETE SET NULL`,
  `ALTER TABLE data_aqi ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`,
  `CREATE INDEX IF NOT EXISTS idx_data_aqi_kategori ON data_aqi(kategori_level)`,
  `CREATE INDEX IF NOT EXISTS idx_data_aqi_sumber ON data_aqi(sumber_data)`,

  `ALTER TABLE post_komunitas ADD COLUMN IF NOT EXISTS lokasi_post VARCHAR(150)`,
  `ALTER TABLE post_komunitas ADD COLUMN IF NOT EXISTS moderated_by UUID REFERENCES admins(id_akun) ON DELETE SET NULL`,
  `ALTER TABLE post_komunitas ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMP`,
  `ALTER TABLE post_komunitas ADD COLUMN IF NOT EXISTS catatan_moderasi TEXT`,
  `ALTER TABLE post_komunitas ADD COLUMN IF NOT EXISTS status_moderasi_sebelumnya VARCHAR(30)`,
  `CREATE INDEX IF NOT EXISTS idx_post_komunitas_status_moderasi ON post_komunitas(status_moderasi, created_at DESC)`,

  `ALTER TABLE laporan_polusi ADD COLUMN IF NOT EXISTS verified_by UUID REFERENCES admins(id_akun) ON DELETE SET NULL`,
  `ALTER TABLE laporan_polusi ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP`,
  `ALTER TABLE laporan_polusi ADD COLUMN IF NOT EXISTS catatan_verifikasi TEXT`,
  `ALTER TABLE laporan_polusi ADD COLUMN IF NOT EXISTS status_verifikasi_sebelumnya VARCHAR(30)`,
  `CREATE INDEX IF NOT EXISTS idx_laporan_polusi_status_verifikasi ON laporan_polusi(status_verifikasi, waktu_lapor DESC)`,

  `ALTER TABLE konten_edukasi ADD COLUMN IF NOT EXISTS ringkasan TEXT`,
  `ALTER TABLE konten_edukasi ADD COLUMN IF NOT EXISTS estimasi_menit INTEGER DEFAULT 4`,
  `ALTER TABLE konten_edukasi ADD COLUMN IF NOT EXISTS target_pembaca VARCHAR(60) DEFAULT 'Semua orang'`,
  `ALTER TABLE konten_edukasi ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES admins(id_akun) ON DELETE SET NULL`,
  `ALTER TABLE konten_edukasi ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`,
  `CREATE INDEX IF NOT EXISTS idx_konten_edukasi_status ON konten_edukasi(status_publikasi, published_at DESC)`,

  `CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id_audit SERIAL PRIMARY KEY,
      id_admin UUID REFERENCES admins(id_akun) ON DELETE SET NULL,
      nama_admin VARCHAR(100),
      email_admin VARCHAR(120),
      jenis_aktivitas VARCHAR(80) NOT NULL,
      modul VARCHAR(50) NOT NULL,
      entitas_id VARCHAR(80),
      deskripsi_aktivitas TEXT NOT NULL,
      detail_perubahan JSONB DEFAULT '{}'::jsonb,
      status_keberhasilan VARCHAR(20) NOT NULL DEFAULT 'BERHASIL',
      ip_address VARCHAR(64),
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_waktu ON admin_audit_logs(created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_modul ON admin_audit_logs(modul, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_admin ON admin_audit_logs(id_admin, created_at DESC)`,
];

export async function ensureAdminSchema() {
  if (migrationDone) return true;
  if (migrationPromise) return migrationPromise;

  migrationPromise = (async () => {
    try {
      for (const sql of MIGRATION_STATEMENTS) {
        await pool.query(sql);
      }
      migrationDone = true;
      return true;
    } catch (err) {
      console.warn('[Admin Schema Migration Warning]:', err.message);
      return false;
    } finally {
      migrationPromise = null;
    }
  })();

  return migrationPromise;
}

