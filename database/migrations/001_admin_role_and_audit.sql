-- ============================================================================
-- MIGRASI AMAN (NON-DESTRUCTIVE): FITUR ADMIN, AUDIT TRAIL, & SINKRONISASI SKEMA
-- File: database/migrations/001_admin_role_and_audit.sql
-- Mengacu pada: SKPL-1000 Revisi C & DPPL PoluSee (UC-12, UC-13, UC-14, UC-15)
-- Catatan Keamanan:
--   - Menggunakan IF NOT EXISTS pada seluruh operasi.
--   - TIDAK menghapus tabel, kolom, tipe ENUM, maupun data existing.
--   - Aman dijalankan berulang kali (idempotent) pada PostgreSQL / Supabase.
-- ============================================================================

BEGIN;

-- 1. Sinkronisasi kolom tambahan tabel users (agar selaras dengan auth & profil)
ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(60);
ALTER TABLE users ADD COLUMN IF NOT EXISTS umur INTEGER DEFAULT 25;
ALTER TABLE users ADD COLUMN IF NOT EXISTS peringatan_aqi_100 BOOLEAN DEFAULT FALSE;

-- 2. Pastikan tabel riwayat_aqi_log tersedia untuk histori per jam (IQAir & Dashboard)
CREATE TABLE IF NOT EXISTS riwayat_aqi_log (
    id_log SERIAL PRIMARY KEY,
    lokasi VARCHAR(100) NOT NULL,
    nilai_aqi INTEGER NOT NULL CHECK (nilai_aqi BETWEEN 0 AND 500),
    pm25 DECIMAL(6,2),
    pm10 DECIMAL(6,2),
    suhu DECIMAL(5,2),
    kelembaban DECIMAL(5,2),
    kategori VARCHAR(50),
    waktu_catat TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_riwayat_aqi_lokasi_waktu ON riwayat_aqi_log(lokasi, waktu_catat DESC);

-- 3. Atribut pembeda sumber data & jejak Admin pada data_aqi (UC-12 / FR-12)
ALTER TABLE data_aqi ADD COLUMN IF NOT EXISTS sumber_data VARCHAR(40) NOT NULL DEFAULT 'ADMIN_INPUT';
ALTER TABLE data_aqi ADD COLUMN IF NOT EXISTS id_admin UUID REFERENCES admins(id_akun) ON DELETE SET NULL;
ALTER TABLE data_aqi ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES admins(id_akun) ON DELETE SET NULL;
ALTER TABLE data_aqi ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX IF NOT EXISTS idx_data_aqi_kategori ON data_aqi(kategori_level);
CREATE INDEX IF NOT EXISTS idx_data_aqi_sumber ON data_aqi(sumber_data);

-- 4. Atribut audit moderasi pada post_komunitas (UC-14 / FR-14 Bagian 1)
ALTER TABLE post_komunitas ADD COLUMN IF NOT EXISTS lokasi_post VARCHAR(150);
ALTER TABLE post_komunitas ADD COLUMN IF NOT EXISTS moderated_by UUID REFERENCES admins(id_akun) ON DELETE SET NULL;
ALTER TABLE post_komunitas ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMP;
ALTER TABLE post_komunitas ADD COLUMN IF NOT EXISTS catatan_moderasi TEXT;
ALTER TABLE post_komunitas ADD COLUMN IF NOT EXISTS status_moderasi_sebelumnya VARCHAR(30);
CREATE INDEX IF NOT EXISTS idx_post_komunitas_status_moderasi ON post_komunitas(status_moderasi, created_at DESC);

-- 5. Atribut audit verifikasi pada laporan_polusi (UC-14 / FR-14 Bagian 2)
ALTER TABLE laporan_polusi ADD COLUMN IF NOT EXISTS verified_by UUID REFERENCES admins(id_akun) ON DELETE SET NULL;
ALTER TABLE laporan_polusi ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP;
ALTER TABLE laporan_polusi ADD COLUMN IF NOT EXISTS catatan_verifikasi TEXT;
ALTER TABLE laporan_polusi ADD COLUMN IF NOT EXISTS status_verifikasi_sebelumnya VARCHAR(30);
CREATE INDEX IF NOT EXISTS idx_laporan_polusi_status_verifikasi ON laporan_polusi(status_verifikasi, waktu_lapor DESC);

-- 6. Atribut tambahan manajemen konten edukasi (UC-15 / FR-15)
ALTER TABLE konten_edukasi ADD COLUMN IF NOT EXISTS ringkasan TEXT;
ALTER TABLE konten_edukasi ADD COLUMN IF NOT EXISTS estimasi_menit INTEGER DEFAULT 4;
ALTER TABLE konten_edukasi ADD COLUMN IF NOT EXISTS target_pembaca VARCHAR(60) DEFAULT 'Semua orang';
ALTER TABLE konten_edukasi ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES admins(id_akun) ON DELETE SET NULL;
ALTER TABLE konten_edukasi ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX IF NOT EXISTS idx_konten_edukasi_status ON konten_edukasi(status_publikasi, published_at DESC);

-- 7. Tabel Audit Log & Riwayat Aktivitas Admin
CREATE TABLE IF NOT EXISTS admin_audit_logs (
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
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_waktu ON admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_modul ON admin_audit_logs(modul, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_admin ON admin_audit_logs(id_admin, created_at DESC);

COMMIT;

