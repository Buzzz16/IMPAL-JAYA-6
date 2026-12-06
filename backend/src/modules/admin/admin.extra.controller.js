import {
  getAdminDashboardService,
  getAdminProfileService,
  updateAdminProfileService,
  listAuditLogsService,
  listLaporanPolusiService,
  getDetailLaporanPolusiService,
  verifyLaporanPolusiService,
  listPostsModerasiService,
  getDetailPostModerasiService,
  moderatePostService,
  getLiveExternalAqiPreviewService,
  listDataAqiService,
  getDetailDataAqiService,
  createDataAqiService,
  updateDataAqiService,
  deleteDataAqiService,
  listRekomendasiService,
  getDetailRekomendasiService,
  createRekomendasiService,
  updateRekomendasiService,
  deleteRekomendasiService,
  listEdukasiAdminService,
  getDetailEdukasiAdminService,
  createEdukasiAdminService,
  updateEdukasiAdminService,
  changeEdukasiStatusService,
  deleteEdukasiAdminService,
} from './admin.service.js';

function handle(fn) {
  return async (req, res) => {
    try {
      const data = await fn(req);
      return res.status(200).json({ success: true, data });
    } catch (err) {
      console.error(`[Admin Error] ${req.method} ${req.originalUrl} ->`, err);
      const status = err.status || err.statusCode || 500;
      const safeMessage =
        status >= 500
          ? 'Terjadi kesalahan pada server saat memproses permintaan Admin.'
          : err.message || 'Permintaan tidak valid.';
      return res.status(status).json({
        success: false,
        message: safeMessage,
        ...(status < 500 && Array.isArray(err.errors) && err.errors.length > 0
          ? { errors: err.errors }
          : {}),
      });
    }
  };
}

const adminOf = (req) => req.user || req.admin || null;

// Dashboard
export const getDashboardAdmin = handle(() => getAdminDashboardService());

// Profil & Audit Log
export const getProfilAdmin = handle((req) => getAdminProfileService(adminOf(req)));
export const updateProfilAdmin = handle((req) =>
  updateAdminProfileService(req.body, adminOf(req), req.ip)
);
export const getAuditLogs = handle((req) => listAuditLogsService(req.query));

// Laporan Polusi
export const getDaftarLaporan = handle((req) => listLaporanPolusiService(req.query));
export const getDetailLaporan = handle((req) => getDetailLaporanPolusiService(req.params.id));
export const updateStatusLaporan = handle((req) =>
  verifyLaporanPolusiService(req.params.id, req.body, adminOf(req), req.ip)
);

// Komunitas
export const getKomunitasPosts = handle((req) => listPostsModerasiService(req.query));
export const getDetailKomunitasPost = handle((req) => getDetailPostModerasiService(req.params.id));
export const moderasiKomunitasPost = handle((req) =>
  moderatePostService(req.params.id, req.body, adminOf(req), req.ip)
);

// Data AQI
export const getAqiLive = handle((req) =>
  getLiveExternalAqiPreviewService(req.query.lokasi, {
    forceRefresh: req.query.refresh === 'true' || req.query.refresh === '1',
  })
);
export const getDaftarAqi = handle((req) => listDataAqiService(req.query));
export const getDetailAqi = handle((req) => getDetailDataAqiService(req.params.id));
export const buatDataAqi = handle((req) => createDataAqiService(req.body, adminOf(req), req.ip));
export const ubahDataAqi = handle((req) =>
  updateDataAqiService(req.params.id, req.body, adminOf(req), req.ip)
);
export const hapusDataAqi = handle((req) =>
  deleteDataAqiService(req.params.id, adminOf(req), req.ip)
);

// Rekomendasi
export const getDaftarRekomendasi = handle((req) => listRekomendasiService(req.query));
export const getDetailRekomendasi = handle((req) => getDetailRekomendasiService(req.params.id));
export const buatRekomendasi = handle((req) =>
  createRekomendasiService(req.body, adminOf(req), req.ip)
);
export const ubahRekomendasi = handle((req) =>
  updateRekomendasiService(req.params.id, req.body, adminOf(req), req.ip)
);
export const hapusRekomendasi = handle((req) =>
  deleteRekomendasiService(req.params.id, adminOf(req), req.ip)
);

// Edukasi
export const getDaftarEdukasi = handle((req) => listEdukasiAdminService(req.query));
export const getDetailEdukasi = handle((req) => getDetailEdukasiAdminService(req.params.id));
export const buatEdukasi = handle((req) =>
  createEdukasiAdminService(req.body, adminOf(req), req.ip)
);
export const ubahEdukasi = handle((req) =>
  updateEdukasiAdminService(req.params.id, req.body, adminOf(req), req.ip)
);
export const ubahStatusEdukasi = handle((req) =>
  changeEdukasiStatusService(
    req.params.id,
    req.body?.status_publikasi ?? req.body?.status,
    adminOf(req),
    req.ip
  )
);
export const hapusEdukasi = handle((req) =>
  deleteEdukasiAdminService(req.params.id, adminOf(req), req.ip)
);