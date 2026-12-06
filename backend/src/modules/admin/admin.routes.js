import { Router } from 'express';
import {
  getMonitoringAQI,
  simpanDataAQI,
  getAntreanModerasi,
  updateStatusModerasi,
  hapusPostModerasi,
} from './admin.controller.js';
import {
  getDashboardAdmin,
  getProfilAdmin,
  updateProfilAdmin,
  getAuditLogs,
  getDaftarLaporan,
  getDetailLaporan,
  updateStatusLaporan,
  getKomunitasPosts,
  getDetailKomunitasPost,
  moderasiKomunitasPost,
  getAqiLive,
  getDaftarAqi,
  getDetailAqi,
  buatDataAqi,
  ubahDataAqi,
  hapusDataAqi,
  getDaftarRekomendasi,
  getDetailRekomendasi,
  buatRekomendasi,
  ubahRekomendasi,
  hapusRekomendasi,
  getDaftarEdukasi,
  getDetailEdukasi,
  buatEdukasi,
  ubahEdukasi,
  ubahStatusEdukasi,
  hapusEdukasi,
} from './admin.extra.controller.js';
import { verifyToken, requireAdmin } from '../../middleware/authMiddleware.js';
import { ensureAdminSchema } from './admin.migration.js';

const router = Router();

// Pastikan kolom & tabel audit admin tersedia (idempotent IF NOT EXISTS, 1x per startup)
router.use(async (_req, _res, next) => {
  await ensureAdminSchema();
  next();
});

// Semua endpoint admin wajib login dan berperan ADMIN
router.use(verifyToken, requireAdmin);

// Dashboard Admin
router.get('/dashboard', getDashboardAdmin);

// UC-12: Monitoring Data AQI
router.get('/aqi-monitor', getMonitoringAQI);
router.post('/aqi-monitor', simpanDataAQI);
router.get('/aqi/live', getAqiLive); // harus sebelum /aqi/:id
router.get('/aqi', getDaftarAqi);
router.post('/aqi', buatDataAqi);
router.get('/aqi/:id', getDetailAqi);
router.put('/aqi/:id', ubahDataAqi);
router.delete('/aqi/:id', hapusDataAqi);

// UC-13: Kelola Rekomendasi Kesehatan
router.get('/rekomendasi', getDaftarRekomendasi);
router.post('/rekomendasi', buatRekomendasi);
router.get('/rekomendasi/:id', getDetailRekomendasi);
router.put('/rekomendasi/:id', ubahRekomendasi);
router.delete('/rekomendasi/:id', hapusRekomendasi);

// UC-14: Moderasi Konten Komunitas
router.get('/moderasi', getAntreanModerasi);
router.patch('/moderasi/:id', updateStatusModerasi);
router.delete('/moderasi/:id', hapusPostModerasi);

router.get('/komunitas/posts', getKomunitasPosts);
router.get('/komunitas/posts/:id', getDetailKomunitasPost);
router.patch('/komunitas/posts/:id', moderasiKomunitasPost);
router.patch('/komunitas/posts/:id/moderasi', moderasiKomunitasPost);
router.post('/komunitas/posts/:id/moderasi', moderasiKomunitasPost);

// UC-14: Verifikasi Laporan Polusi
router.get('/laporan', getDaftarLaporan);
router.get('/laporan/:id', getDetailLaporan);
router.patch('/laporan/:id', updateStatusLaporan);
router.patch('/laporan/:id/verifikasi', updateStatusLaporan);
router.post('/laporan/:id/verifikasi', updateStatusLaporan);

// UC-15: Konten Edukasi
router.get('/edukasi', getDaftarEdukasi);
router.post('/edukasi', buatEdukasi);
router.get('/edukasi/:id', getDetailEdukasi);
router.put('/edukasi/:id', ubahEdukasi);
router.patch('/edukasi/:id/status', ubahStatusEdukasi);
router.delete('/edukasi/:id', hapusEdukasi);

// Profil Admin & Audit Log
router.get('/profil', getProfilAdmin);
router.put('/profil', updateProfilAdmin);
router.get('/audit-logs', getAuditLogs);

export default router;