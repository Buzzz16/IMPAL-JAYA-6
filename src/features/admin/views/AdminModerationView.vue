<script setup>
/**
 * ============================================================================
 * VIEW D: MODERASI KOMUNITAS & VERIFIKASI LAPORAN POLUSI (UC-14 / FR-14)
 * File: src/features/admin/views/AdminModerationView.vue
 * Terdiri atas 2 bagian terintegrasi:
 *   1. Moderasi Postingan Komunitas (AKTIF, DISEMBUNYIKAN, DIHAPUS soft-delete)
 *   2. Verifikasi Laporan Polusi (PENDING, TERVERIFIKASI, DITOLAK + Peta Lokasi)
 * Mencatat moderated_by, moderated_at, verified_by, verified_at, dan riwayat audit.
 * ============================================================================
 */
import { ref, reactive, watch, onMounted, onBeforeUnmount } from 'vue';
import AppIcon from '../../../components/common/AppIcon.vue';
import OpenStreetMapCanvas from '../../../components/common/OpenStreetMapCanvas.vue';
import AdminConfirmDialog from '../components/AdminConfirmDialog.vue';
import {
  fetchAdminPosts,
  fetchAdminPostDetail,
  moderateAdminPost,
  fetchAdminLaporan,
  fetchAdminLaporanDetail,
  verifyAdminLaporan,
} from '../adminApi';

const props = defineProps({
  activeSection: {
    type: String,
    default: 'komunitas', // 'komunitas' | 'laporan'
  },
});

const emit = defineEmits(['switch-section', 'notify', 'moderation-updated']);

const currentTab = ref(props.activeSection === 'laporan' ? 'laporan' : 'komunitas');

watch(
  () => props.activeSection,
  (val) => {
    const target = val === 'laporan' ? 'laporan' : 'komunitas';
    if (currentTab.value !== target) {
      currentTab.value = target;
    }
  }
);

function selectTab(tab) {
  currentTab.value = tab;
  emit('switch-section', tab);
}

// ============================================================================
// BAGIAN 1: STATE MODERASI POSTINGAN KOMUNITAS
// ============================================================================
const posts = ref([]);
const totalPosts = ref(0);
const loadingPosts = ref(false);
const postError = ref('');

const postFilters = reactive({
  search: '',
  status: 'SEMUA',
  antrean: '',
});

const selectedPostDetail = ref(null);
const loadingPostDetail = ref(false);

// ============================================================================
// BAGIAN 2: STATE VERIFIKASI LAPORAN POLUSI
// ============================================================================
const reports = ref([]);
const totalReports = ref(0);
const loadingReports = ref(false);
const reportError = ref('');

const reportFilters = reactive({
  search: '',
  status: 'SEMUA',
  kategori: 'SEMUA',
});

const selectedLaporanDetail = ref(null);
const loadingLaporanDetail = ref(false);
const zoomPhotoUrl = ref('');

// ============================================================================
// DIALOG TINDAKAN MODERASI / VERIFIKASI TERPADU
// ============================================================================
const actionDialog = reactive({
  open: false,
  mode: '', // 'post' | 'laporan'
  targetId: null,
  targetLabel: '',
  nextStatus: '',
  eyebrow: '',
  title: '',
  message: '',
  confirmLabel: '',
  danger: false,
  requireNote: false,
  showNote: true,
  noteLabel: '',
  notePresets: [],
  extraCheckboxLabel: '',
  loading: false,
});

async function loadPosts() {
  loadingPosts.value = true;
  postError.value = '';
  try {
    const res = await fetchAdminPosts({
      search: postFilters.search,
      status: postFilters.status === 'SEMUA' ? '' : postFilters.status,
      antrean: postFilters.antrean,
      limit: 120,
    });
    const result = res?.data ?? res;
    posts.value = result?.items ?? result?.daftar_post ?? [];
    totalPosts.value = Number(result?.total ?? posts.value.length);
  } catch (err) {
    postError.value = err.message || 'Gagal memuat daftar postingan komunitas.';
  } finally {
    loadingPosts.value = false;
  }
}

async function openPostDetailModal(post) {
  loadingPostDetail.value = true;
  selectedPostDetail.value = { ...post, komentar: [], riwayat_moderasi: [] };
  try {
    const res = await fetchAdminPostDetail(post.id_post);
    const result = res?.data ?? res;
    if (result?.detail_post || result?.id_post) {
      selectedPostDetail.value = result.detail_post ?? result;
    }
  } catch (err) {
    emit('notify', {
      type: 'error',
      title: 'Detail Postingan',
      message: err.message || 'Gagal memuat riwayat detail postingan.',
    });
  } finally {
    loadingPostDetail.value = false;
  }
}

function promptModeratePost(post, nextStatus) {
  const isDelete = nextStatus === 'DIHAPUS';
  const isHide = nextStatus === 'DISEMBUNYIKAN';
  Object.assign(actionDialog, {
    open: true,
    mode: 'post',
    targetId: post.id_post,
    targetLabel: post.judul_post || post.isi_konten,
    nextStatus,
    eyebrow: 'UC-14 / MODERASI POSTINGAN KOMUNITAS',
    title: isDelete
      ? `Tandai Postingan #${post.id_post} sebagai DIHAPUS?`
      : isHide
        ? `Sembunyikan Postingan #${post.id_post}?`
        : post.status_moderasi !== 'AKTIF'
          ? `Aktifkan Kembali Postingan #${post.id_post}?`
          : `Konfirmasi Tinjauan Postingan #${post.id_post}?`,
    message: isDelete
      ? 'Postingan akan ditandai berstatus DIHAPUS (soft delete) sehingga tidak tampil di halaman User, namun riwayat audit tetap tersimpan di database.'
      : isHide
        ? 'Postingan akan disembunyikan sementara dari feed komunitas publik dan dapat diaktifkan kembali kapan saja.'
        : 'Postingan akan berstatus AKTIF pada feed komunitas dan tercatat telah ditinjau oleh Admin.',
    confirmLabel: isDelete
      ? 'Tandai DIHAPUS'
      : isHide
        ? 'Sembunyikan Postingan'
        : 'Simpan Status AKTIF',
    danger: isDelete,
    requireNote: isDelete || isHide,
    showNote: true,
    noteLabel: isDelete || isHide ? 'Alasan Moderasi (Wajib)' : 'Catatan Moderasi (Opsional)',
    notePresets:
      isDelete || isHide
        ? [
            'Melanggar pedoman komunitas PoluSee',
            'Informasi polusi tidak akurat / menyesatkan',
            'Mengandung spam atau promosi tidak relevan',
            'Memuat data pribadi warga tanpa izin',
          ]
        : ['Konten sesuai pedoman komunitas dan layak tayang'],
    extraCheckboxLabel: '',
    loading: false,
  });
}

async function loadReports() {
  loadingReports.value = true;
  reportError.value = '';
  try {
    const res = await fetchAdminLaporan({
      search: reportFilters.search,
      status: reportFilters.status === 'SEMUA' ? '' : reportFilters.status,
      kategori: reportFilters.kategori === 'SEMUA' ? '' : reportFilters.kategori,
      limit: 120,
    });
    const result = res?.data ?? res;
    reports.value = result?.items ?? result?.daftar_laporan ?? [];
    totalReports.value = Number(result?.total ?? reports.value.length);
  } catch (err) {
    reportError.value = err.message || 'Gagal memuat antrean laporan polusi.';
  } finally {
    loadingReports.value = false;
  }
}

async function openLaporanDetailModal(rep) {
  loadingLaporanDetail.value = true;
  selectedLaporanDetail.value = { ...rep, riwayat_verifikasi: [] };
  try {
    const res = await fetchAdminLaporanDetail(rep.id_laporan);
    const result = res?.data ?? res;
    if (result?.detail_laporan || result?.id_laporan) {
      selectedLaporanDetail.value = result.detail_laporan ?? result;
    }
  } catch (err) {
    emit('notify', {
      type: 'error',
      title: 'Detail Laporan',
      message: err.message || 'Gagal memuat riwayat verifikasi laporan.',
    });
  } finally {
    loadingLaporanDetail.value = false;
  }
}

function promptVerifyLaporan(rep, nextStatus) {
  const isReject = nextStatus === 'DITOLAK';
  Object.assign(actionDialog, {
    open: true,
    mode: 'laporan',
    targetId: rep.id_laporan,
    targetLabel: rep.nomor_tiket,
    nextStatus,
    eyebrow: 'UC-14 / VERIFIKASI LAPORAN POLUSI',
    title: isReject
      ? `Tolak Laporan ${rep.nomor_tiket}?`
      : nextStatus === 'TERVERIFIKASI'
        ? `Verifikasi Laporan ${rep.nomor_tiket}?`
        : `Kembalikan ${rep.nomor_tiket} ke PENDING?`,
    message: isReject
      ? `Laporan dari "${rep.nama_pelapor}" di ${rep.alamat_lokasi} akan ditandai DITOLAK beserta alasan penolakan.`
      : `Laporan kejadian polusi di ${rep.alamat_lokasi} akan ditandai ${nextStatus} dan dicatat atas akun Admin Anda.`,
    confirmLabel: isReject
      ? 'Tolak Laporan'
      : nextStatus === 'TERVERIFIKASI'
        ? 'Verifikasi Laporan'
        : 'Simpan Status PENDING',
    danger: isReject,
    requireNote: isReject,
    showNote: true,
    noteLabel: isReject ? 'Alasan Penolakan (Wajib)' : 'Catatan Verifikasi (Opsional)',
    notePresets: isReject
      ? [
          'Foto bukti tidak jelas atau tidak relevan dengan kejadian polusi',
          'Titik koordinat / alamat lokasi tidak valid',
          'Laporan duplikat dengan tiket yang sudah masuk',
          'Indikasi laporan palsu / tidak ditemukan kejadian di lokasi',
        ]
      : [
          'Foto bukti dan titik koordinat lokasi sesuai pengamatan lapangan',
          'Terkonfirmasi melalui pemantauan kualitas udara wilayah sekitar',
        ],
    extraCheckboxLabel:
      isReject && rep.id_post
        ? 'Sembunyikan juga postingan terkait dari Feed Komunitas publik'
        : '',
    loading: false,
  });
}

async function handleConfirmAction({ note, extraChecked }) {
  actionDialog.loading = true;
  try {
    if (actionDialog.mode === 'post') {
      await moderateAdminPost(actionDialog.targetId, {
        status_moderasi: actionDialog.nextStatus,
        catatan_moderasi: note,
      });
      emit('notify', {
        type: 'success',
        title: 'Moderasi Tersimpan',
        message: `Postingan #${actionDialog.targetId} diperbarui ke status ${actionDialog.nextStatus}.`,
      });
      await loadPosts();
      if (selectedPostDetail.value?.id_post === actionDialog.targetId) {
        await openPostDetailModal({ id_post: actionDialog.targetId });
      }
    } else {
      await verifyAdminLaporan(actionDialog.targetId, {
        status_verifikasi: actionDialog.nextStatus,
        catatan_verifikasi: note,
        sembunyikan_post: extraChecked,
      });
      emit('notify', {
        type: 'success',
        title: 'Verifikasi Tersimpan',
        message: `Laporan ${actionDialog.targetLabel} diperbarui ke status ${actionDialog.nextStatus}.`,
      });
      await Promise.all([loadReports(), loadPosts()]);
      if (selectedLaporanDetail.value?.id_laporan === actionDialog.targetId) {
        await openLaporanDetailModal({ id_laporan: actionDialog.targetId });
      }
    }
    actionDialog.open = false;
    emit('moderation-updated');
  } catch (err) {
    emit('notify', {
      type: 'error',
      title: 'Gagal Menyimpan Tindakan',
      message: err.message || 'Terjadi kesalahan saat menyimpan ke database.',
    });
  } finally {
    actionDialog.loading = false;
  }
}

function getModerasiBadgeClass(status) {
  const s = String(status || '').toUpperCase();
  if (s === 'AKTIF') return 'border-[#245e36]/40 bg-[#eef6ed] text-[#245e36]';
  if (s === 'DISEMBUNYIKAN') return 'border-[#b45309]/40 bg-[#fdf4db] text-[#92400e]';
  if (s === 'DIHAPUS') return 'border-[#9b1c1c]/40 bg-[#faebeb] text-[#9b1c1c]';
  return 'border-[#aeb9ae] bg-[#f0f2e8] text-[#263b3e]';
}

function getVerifikasiBadgeClass(status) {
  const s = String(status || '').toUpperCase();
  if (s === 'TERVERIFIKASI') return 'border-[#245e36]/40 bg-[#eef6ed] text-[#245e36]';
  if (s === 'PENDING') return 'border-[#b45309]/40 bg-[#fdf4db] text-[#92400e]';
  if (s === 'DITOLAK') return 'border-[#9b1c1c]/40 bg-[#faebeb] text-[#9b1c1c]';
  return 'border-[#aeb9ae] bg-[#f0f2e8] text-[#263b3e]';
}

function formatDateTime(ts) {
  if (!ts) return '-';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

let postSearchTimer = null;
let reportSearchTimer = null;

function debouncedLoadPosts() {
  if (postSearchTimer) clearTimeout(postSearchTimer);
  postSearchTimer = setTimeout(() => {
    loadPosts();
  }, 300);
}

function debouncedLoadReports() {
  if (reportSearchTimer) clearTimeout(reportSearchTimer);
  reportSearchTimer = setTimeout(() => {
    loadReports();
  }, 300);
}

onMounted(async () => {
  await Promise.all([loadPosts(), loadReports()]);
});

onBeforeUnmount(() => {
  if (postSearchTimer) clearTimeout(postSearchTimer);
  if (reportSearchTimer) clearTimeout(reportSearchTimer);
});
</script>

<template>
  <div class="space-y-6">
    <!-- Tab Switcher Dua Bagian UC-14 -->
    <div class="flex flex-wrap items-center justify-between gap-3 border border-[#263b3e] bg-[#fafaf5] p-4 shadow-[4px_4px_0_#285765]">
      <div class="flex flex-wrap gap-2" role="tablist" aria-label="Bagian Pengawasan Komunitas">
        <button
          type="button"
          role="tab"
          :aria-selected="currentTab === 'komunitas'"
          :class="[
            'inline-flex items-center gap-2 px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider border transition cursor-pointer',
            currentTab === 'komunitas'
              ? 'border-[#263b3e] bg-[#285765] text-[#f8f8f1]'
              : 'border-[#aeb9ae] bg-[#f8f8f1] text-[#263b3e] hover:border-[#285765]',
          ]"
          @click="selectTab('komunitas')"
        >
          <AppIcon name="users" :size="15" />
          <span>1. Moderasi Postingan Komunitas ({{ totalPosts }})</span>
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="currentTab === 'laporan'"
          :class="[
            'inline-flex items-center gap-2 px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider border transition cursor-pointer',
            currentTab === 'laporan'
              ? 'border-[#263b3e] bg-[#285765] text-[#f8f8f1]'
              : 'border-[#aeb9ae] bg-[#f8f8f1] text-[#263b3e] hover:border-[#285765]',
          ]"
          @click="selectTab('laporan')"
        >
          <AppIcon name="flag" :size="15" />
          <span>2. Verifikasi Laporan Polusi ({{ totalReports }})</span>
          <span
            v-if="reports.filter((r) => r.status_verifikasi === 'PENDING').length > 0"
            class="bg-[#edce7e] px-1.5 py-0.5 text-[10px] font-black text-[#263b3e]"
          >
            {{ reports.filter((r) => r.status_verifikasi === 'PENDING').length }} PENDING
          </span>
        </button>
      </div>
      <span class="text-xs text-[#54615b]">
        Seluruh tindakan mencatat <strong>Admin</strong> &amp; <strong>Waktu Audit</strong> ke database
      </span>
    </div>

    <!-- ====================================================================== -->
    <!-- BAGIAN 1: MODERASI POSTINGAN KOMUNITAS                                 -->
    <!-- ====================================================================== -->
    <section v-if="currentTab === 'komunitas'" class="border border-[#aeb9ae] bg-[#fafaf5] p-5">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-4 border-b border-[#ced2c8] pb-4">
        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e] sm:col-span-2">
          Cari Postingan / Pembuat / Lokasi
          <input
            v-model="postFilters.search"
            type="search"
            placeholder="Cari judul, isi konten, nama pengguna, atau lokasi..."
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-3 py-2 text-xs text-[#263b3e]"
            @input="debouncedLoadPosts"
          />
        </label>
        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e]">
          Status Moderasi
          <select
            v-model="postFilters.status"
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-2.5 py-2 text-xs text-[#263b3e]"
            @change="loadPosts"
          >
            <option value="SEMUA">Semua Status</option>
            <option value="AKTIF">AKTIF</option>
            <option value="DISEMBUNYIKAN">DISEMBUNYIKAN</option>
            <option value="DIHAPUS">DIHAPUS (Soft Delete)</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e]">
          Filter Tinjauan
          <select
            v-model="postFilters.antrean"
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-2.5 py-2 text-xs text-[#263b3e]"
            @change="loadPosts"
          >
            <option value="">Semua Postingan</option>
            <option value="true">Belum Ditinjau Admin</option>
          </select>
        </label>
      </div>

      <div v-if="postError" class="mt-4 border border-[#9b1c1c] bg-[#faebeb] p-3 text-xs text-[#9b1c1c]">
        {{ postError }}
      </div>

      <div v-if="loadingPosts" class="mt-4 space-y-3">
        <div v-for="i in 4" :key="i" class="h-20 bg-[#e8ece3] animate-pulse" />
      </div>

      <div
        v-else-if="posts.length === 0"
        class="mt-4 border border-dashed border-[#ced2c8] bg-[#f8f8f1] p-10 text-center text-sm text-[#54615b]"
      >
        Tidak ada postingan komunitas yang sesuai filter pencarian.
      </div>

      <div v-else class="mt-4 overflow-x-auto">
        <table class="w-full min-w-[920px] border-collapse text-left text-xs">
          <thead>
            <tr class="bg-[#edce7e] text-[11px] font-extrabold uppercase tracking-wider text-[#263b3e]">
              <th class="p-3">Media &amp; Konten Postingan</th>
              <th class="p-3">Pembuat &amp; Lokasi</th>
              <th class="p-3">Waktu Dibuat</th>
              <th class="p-3">Status Moderasi &amp; Riwayat</th>
              <th class="p-3 text-right">Aksi Moderasi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[#ced2c8] bg-[#f8f8f1]">
            <tr v-for="post in posts" :key="post.id_post" class="hover:bg-[#f0f2e8]/75">
              <td class="p-3 max-w-md">
                <div class="flex items-start gap-3">
                  <img
                    v-if="post.photo_url"
                    :src="post.photo_url"
                    :alt="post.judul_post"
                    class="h-14 w-18 shrink-0 border border-[#aeb9ae] object-cover bg-[#263b3e] cursor-pointer"
                    @click="zoomPhotoUrl = post.photo_url"
                    @error="$event.target.style.display = 'none'"
                  />
                  <div
                    v-else
                    class="flex h-14 w-18 shrink-0 items-center justify-center border border-[#ced2c8] bg-[#edf0e5] text-[10px] text-[#54615b]"
                  >
                    Tanpa Foto
                  </div>
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                      <span class="font-mono text-[10px] text-[#54615b]">#{{ post.id_post }}</span>
                      <span
                        v-if="post.nomor_tiket"
                        class="bg-[#e3eef2] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#285765]"
                      >
                        {{ post.nomor_tiket }}
                      </span>
                    </div>
                    <strong class="mt-0.5 block truncate text-sm text-[#263b3e]">
                      {{ post.judul_post }}
                    </strong>
                    <p class="mt-0.5 line-clamp-2 text-[#54615b]">{{ post.isi_konten }}</p>
                    <small class="mt-1 block text-[10px] text-[#54615b]">
                      {{ post.jumlah_like || 0 }} suka · {{ post.jumlah_komentar || 0 }} komentar
                    </small>
                  </div>
                </div>
              </td>
              <td class="p-3">
                <strong class="block text-[#263b3e]">{{ post.nama_pengguna }}</strong>
                <span v-if="post.email_pengguna" class="block text-[11px] text-[#54615b]">
                  {{ post.email_pengguna }}
                </span>
                <span class="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#285765]">
                  <AppIcon name="pin" :size="11" />
                  <span>{{ post.lokasi }}</span>
                </span>
              </td>
              <td class="p-3 whitespace-nowrap text-[#54615b]">
                {{ formatDateTime(post.created_at) }}
              </td>
              <td class="p-3">
                <span
                  :class="[
                    'inline-block border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider',
                    getModerasiBadgeClass(post.status_moderasi),
                  ]"
                >
                  {{ post.status_moderasi }}
                </span>
                <div
                  v-if="post.status_moderasi_sebelumnya"
                  class="mt-1 text-[10px] text-[#54615b]"
                >
                  Sebelumnya: <strong>{{ post.status_moderasi_sebelumnya }}</strong>
                </div>
                <div v-if="post.moderated_at" class="mt-0.5 text-[10px] text-[#285765]">
                  Oleh {{ post.moderated_by_nama || 'Admin' }} · {{ formatDateTime(post.moderated_at) }}
                </div>
                <div v-else class="mt-0.5 text-[10px] font-semibold text-[#b45309]">
                  ● Belum ditinjau Admin
                </div>
              </td>
              <td class="p-3">
                <div class="flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    class="border border-[#aeb9ae] bg-white px-2.5 py-1 text-[11px] font-bold text-[#263b3e] hover:border-[#285765] cursor-pointer"
                    @click="openPostDetailModal(post)"
                  >
                    Detail
                  </button>
                  <button
                    v-if="post.status_moderasi === 'AKTIF' && !post.moderated_at"
                    type="button"
                    class="border border-[#245e36] bg-[#eef6ed] px-2.5 py-1 text-[11px] font-bold text-[#245e36] hover:bg-[#245e36] hover:text-white cursor-pointer"
                    @click="promptModeratePost(post, 'AKTIF')"
                  >
                    Setujui
                  </button>
                  <button
                    v-if="post.status_moderasi !== 'AKTIF'"
                    type="button"
                    class="border border-[#245e36] bg-white px-2.5 py-1 text-[11px] font-bold text-[#245e36] hover:bg-[#245e36] hover:text-white cursor-pointer"
                    @click="promptModeratePost(post, 'AKTIF')"
                  >
                    Aktifkan
                  </button>
                  <button
                    v-if="post.status_moderasi !== 'DISEMBUNYIKAN'"
                    type="button"
                    class="border border-[#b45309] bg-white px-2.5 py-1 text-[11px] font-bold text-[#b45309] hover:bg-[#b45309] hover:text-white cursor-pointer"
                    @click="promptModeratePost(post, 'DISEMBUNYIKAN')"
                  >
                    Sembunyikan
                  </button>
                  <button
                    v-if="post.status_moderasi !== 'DIHAPUS'"
                    type="button"
                    class="border border-[#b42318] bg-white px-2.5 py-1 text-[11px] font-bold text-[#b42318] hover:bg-[#b42318] hover:text-white cursor-pointer"
                    @click="promptModeratePost(post, 'DIHAPUS')"
                  >
                    Hapus
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- ====================================================================== -->
    <!-- BAGIAN 2: VERIFIKASI LAPORAN POLUSI                                    -->
    <!-- ====================================================================== -->
    <section v-else class="border border-[#aeb9ae] bg-[#fafaf5] p-5">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-4 border-b border-[#ced2c8] pb-4">
        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e] sm:col-span-2">
          Cari Nomor Tiket / Pelapor / Lokasi / Deskripsi
          <input
            v-model="reportFilters.search"
            type="search"
            placeholder="Contoh: POL-2025, #TKT, Sungai Karang Mumus..."
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-3 py-2 text-xs text-[#263b3e]"
            @input="debouncedLoadReports"
          />
        </label>
        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e]">
          Status Verifikasi
          <select
            v-model="reportFilters.status"
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-2.5 py-2 text-xs text-[#263b3e]"
            @change="loadReports"
          >
            <option value="SEMUA">Semua Status</option>
            <option value="PENDING">PENDING</option>
            <option value="TERVERIFIKASI">TERVERIFIKASI</option>
            <option value="DITOLAK">DITOLAK</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e]">
          Kategori Polusi
          <select
            v-model="reportFilters.kategori"
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-2.5 py-2 text-xs text-[#263b3e]"
            @change="loadReports"
          >
            <option value="SEMUA">Semua Kategori</option>
            <option value="Pembakaran sampah">Pembakaran sampah</option>
            <option value="Asap kendaraan">Asap kendaraan</option>
            <option value="Asap industri">Asap industri</option>
            <option value="Debu jalan atau konstruksi">Debu jalan atau konstruksi</option>
            <option value="Asap & Debu">Asap &amp; Debu</option>
            <option value="Kondisi Udara">Kondisi Udara</option>
          </select>
        </label>
      </div>

      <div v-if="reportError" class="mt-4 border border-[#9b1c1c] bg-[#faebeb] p-3 text-xs text-[#9b1c1c]">
        {{ reportError }}
      </div>

      <div v-if="loadingReports" class="mt-4 space-y-3">
        <div v-for="i in 4" :key="i" class="h-20 bg-[#e8ece3] animate-pulse" />
      </div>

      <div
        v-else-if="reports.length === 0"
        class="mt-4 border border-dashed border-[#ced2c8] bg-[#f8f8f1] p-10 text-center text-sm text-[#54615b]"
      >
        Tidak ada laporan kejadian polusi yang sesuai filter pencarian.
      </div>

      <div v-else class="mt-4 overflow-x-auto">
        <table class="w-full min-w-[960px] border-collapse text-left text-xs">
          <thead>
            <tr class="bg-[#edce7e] text-[11px] font-extrabold uppercase tracking-wider text-[#263b3e]">
              <th class="p-3">Tiket &amp; Pelapor</th>
              <th class="p-3">Bukti &amp; Kejadian Polusi</th>
              <th class="p-3">Alamat &amp; Koordinat</th>
              <th class="p-3">Waktu Lapor</th>
              <th class="p-3">Status Verifikasi</th>
              <th class="p-3 text-right">Aksi Verifikasi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[#ced2c8] bg-[#f8f8f1]">
            <tr v-for="rep in reports" :key="rep.id_laporan" class="hover:bg-[#f0f2e8]/75">
              <td class="p-3 whitespace-nowrap">
                <strong class="block font-mono text-xs text-[#285765]">{{ rep.nomor_tiket }}</strong>
                <span class="mt-0.5 block font-semibold text-[#263b3e]">{{ rep.nama_pelapor }}</span>
                <small v-if="rep.email_pelapor" class="text-[10px] text-[#54615b]">{{ rep.email_pelapor }}</small>
              </td>
              <td class="p-3 max-w-sm">
                <div class="flex items-start gap-3">
                  <img
                    v-if="rep.foto_bukti"
                    :src="rep.foto_bukti"
                    :alt="rep.deskripsi_kejadian"
                    class="h-14 w-18 shrink-0 border border-[#aeb9ae] object-cover bg-[#263b3e] cursor-pointer"
                    title="Klik untuk memperbesar foto bukti"
                    @click="zoomPhotoUrl = rep.foto_bukti"
                    @error="$event.target.style.display = 'none'"
                  />
                  <div class="min-w-0">
                    <span class="inline-block bg-[#e3eef2] px-2 py-0.5 text-[10px] font-bold text-[#285765]">
                      {{ rep.kategori_polusi }}
                    </span>
                    <p class="mt-1 line-clamp-2 text-[#263b3e]">{{ rep.deskripsi_kejadian }}</p>
                  </div>
                </div>
              </td>
              <td class="p-3 max-w-[210px]">
                <div class="font-medium text-[#263b3e]">{{ rep.alamat_lokasi }}</div>
                <div v-if="rep.latitude != null && rep.longitude != null" class="mt-0.5 font-mono text-[10px] text-[#54615b]">
                  {{ Number(rep.latitude).toFixed(5) }}, {{ Number(rep.longitude).toFixed(5) }}
                </div>
              </td>
              <td class="p-3 whitespace-nowrap text-[#54615b]">
                {{ formatDateTime(rep.waktu_lapor) }}
              </td>
              <td class="p-3">
                <span
                  :class="[
                    'inline-block border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider',
                    getVerifikasiBadgeClass(rep.status_verifikasi),
                  ]"
                >
                  {{ rep.status_verifikasi }}
                </span>
                <div v-if="rep.status_verifikasi_sebelumnya" class="mt-1 text-[10px] text-[#54615b]">
                  Sebelumnya: <strong>{{ rep.status_verifikasi_sebelumnya }}</strong>
                </div>
                <div v-if="rep.verified_at" class="mt-0.5 text-[10px] text-[#285765]">
                  Oleh {{ rep.verified_by_nama || 'Admin' }} · {{ formatDateTime(rep.verified_at) }}
                </div>
                <div v-if="rep.catatan_verifikasi" class="mt-0.5 max-w-[180px] truncate text-[10px] italic text-[#54615b]" :title="rep.catatan_verifikasi">
                  "{{ rep.catatan_verifikasi }}"
                </div>
              </td>
              <td class="p-3">
                <div class="flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    class="border border-[#aeb9ae] bg-white px-2.5 py-1 text-[11px] font-bold text-[#263b3e] hover:border-[#285765] cursor-pointer"
                    @click="openLaporanDetailModal(rep)"
                  >
                    Detail &amp; Peta
                  </button>
                  <button
                    v-if="rep.status_verifikasi !== 'TERVERIFIKASI'"
                    type="button"
                    class="border border-[#245e36] bg-[#245e36] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#1b4628] cursor-pointer"
                    @click="promptVerifyLaporan(rep, 'TERVERIFIKASI')"
                  >
                    Verifikasi
                  </button>
                  <button
                    v-if="rep.status_verifikasi !== 'DITOLAK'"
                    type="button"
                    class="border border-[#b42318] bg-white px-2.5 py-1 text-[11px] font-bold text-[#b42318] hover:bg-[#b42318] hover:text-white cursor-pointer"
                    @click="promptVerifyLaporan(rep, 'DITOLAK')"
                  >
                    Tolak
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- ====================================================================== -->
    <!-- MODAL DETAIL POSTINGAN KOMUNITAS + RIWAYAT MODERASI                    -->
    <!-- ====================================================================== -->
    <div
      v-if="selectedPostDetail"
      class="fixed inset-0 z-[1100] flex items-center justify-center bg-[#263b3e]/65 p-4 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Detail Postingan Komunitas"
      @click.self="selectedPostDetail = null"
    >
      <div class="my-auto w-full max-w-3xl border border-[#263b3e] bg-[#f8f8f1] p-6 shadow-[6px_6px_0_#285765] max-h-[92vh] overflow-y-auto">
        <div class="flex items-start justify-between gap-3 border-b border-[#ced2c8] pb-4">
          <div>
            <span class="eyebrow text-[#285765]">DETAIL POSTINGAN KOMUNITAS #{{ selectedPostDetail.id_post }}</span>
            <h2 class="mt-1 text-xl font-bold text-[#263b3e]">{{ selectedPostDetail.judul_post }}</h2>
            <p class="mt-0.5 text-xs text-[#54615b]">
              Oleh <strong>{{ selectedPostDetail.nama_pengguna }}</strong> · {{ selectedPostDetail.lokasi }} · {{ formatDateTime(selectedPostDetail.created_at) }}
            </p>
          </div>
          <button type="button" class="p-1 text-[#54615b] cursor-pointer" @click="selectedPostDetail = null">
            <AppIcon name="close" :size="18" />
          </button>
        </div>

        <div class="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
          <div>
            <img
              v-if="selectedPostDetail.photo_url"
              :src="selectedPostDetail.photo_url"
              :alt="selectedPostDetail.judul_post"
              class="max-h-72 w-full border border-[#aeb9ae] object-contain bg-[#263b3e]"
            />
            <div v-else class="flex h-44 items-center justify-center border border-dashed border-[#ced2c8] text-xs text-[#54615b]">
              Tidak ada lampiran foto
            </div>

            <div class="mt-3 border border-[#ced2c8] bg-[#fafaf5] p-3.5 text-xs">
              <div class="flex items-center justify-between">
                <span class="font-bold text-[#263b3e]">Status Saat Ini:</span>
                <span
                  :class="[
                    'border px-2 py-0.5 text-[10px] font-extrabold uppercase',
                    getModerasiBadgeClass(selectedPostDetail.status_moderasi),
                  ]"
                >
                  {{ selectedPostDetail.status_moderasi }}
                </span>
              </div>
              <div v-if="selectedPostDetail.status_moderasi_sebelumnya" class="mt-1.5 text-[#54615b]">
                Status Sebelumnya: <strong>{{ selectedPostDetail.status_moderasi_sebelumnya }}</strong>
              </div>
              <div v-if="selectedPostDetail.moderated_at" class="mt-1 text-[#54615b]">
                Dimoderasi oleh: <strong>{{ selectedPostDetail.moderated_by_nama || 'Admin' }}</strong> ({{ formatDateTime(selectedPostDetail.moderated_at) }})
              </div>
              <div v-if="selectedPostDetail.catatan_moderasi" class="mt-1.5 border-t border-[#ced2c8] pt-1.5 text-[#263b3e]">
                <strong>Catatan:</strong> {{ selectedPostDetail.catatan_moderasi }}
              </div>
            </div>
          </div>

          <div class="space-y-4">
            <div class="border border-[#ced2c8] bg-[#fafaf5] p-3.5">
              <strong class="block text-xs uppercase tracking-wider text-[#285765]">Isi Postingan</strong>
              <p class="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-[#263b3e]">
                {{ selectedPostDetail.isi_konten }}
              </p>
            </div>

            <div class="border border-[#ced2c8] bg-[#fafaf5] p-3.5">
              <strong class="block text-xs uppercase tracking-wider text-[#285765]">
                Komentar Warga ({{ selectedPostDetail.komentar?.length || 0 }})
              </strong>
              <p v-if="!selectedPostDetail.komentar?.length" class="mt-1.5 text-xs text-[#54615b]">
                Belum ada komentar pada postingan ini.
              </p>
              <ul v-else class="mt-2 max-h-36 overflow-y-auto space-y-2 text-xs">
                <li v-for="c in selectedPostDetail.komentar" :key="c.id_komentar" class="border-b border-[#ced2c8] pb-1.5 last:border-0">
                  <strong>{{ c.nama_pengguna }}:</strong> {{ c.isi_komentar }}
                </li>
              </ul>
            </div>

            <div class="border border-[#ced2c8] bg-[#fafaf5] p-3.5">
              <strong class="block text-xs uppercase tracking-wider text-[#285765]">
                Riwayat Audit Moderasi
              </strong>
              <p v-if="loadingPostDetail" class="mt-1.5 text-xs text-[#54615b]">Memuat riwayat...</p>
              <p v-else-if="!selectedPostDetail.riwayat_moderasi?.length" class="mt-1.5 text-xs text-[#54615b]">
                Belum ada riwayat perubahan moderasi pada postingan ini.
              </p>
              <ul v-else class="mt-2 max-h-40 overflow-y-auto space-y-2 text-xs">
                <li
                  v-for="h in selectedPostDetail.riwayat_moderasi"
                  :key="h.id_audit"
                  class="border-l-2 border-[#285765] pl-2.5"
                >
                  <div class="font-semibold text-[#263b3e]">{{ h.deskripsi_aktivitas }}</div>
                  <div class="text-[10px] text-[#54615b]">
                    {{ h.nama_admin }} · {{ formatDateTime(h.created_at) }}
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div class="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#ced2c8] pt-4">
          <div class="flex flex-wrap gap-2">
            <button
              v-if="selectedPostDetail.status_moderasi !== 'AKTIF'"
              type="button"
              class="border border-[#245e36] bg-[#245e36] px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
              @click="promptModeratePost(selectedPostDetail, 'AKTIF')"
            >
              Aktifkan Kembali
            </button>
            <button
              v-if="selectedPostDetail.status_moderasi !== 'DISEMBUNYIKAN'"
              type="button"
              class="border border-[#b45309] bg-white px-3.5 py-2 text-xs font-bold text-[#b45309] cursor-pointer"
              @click="promptModeratePost(selectedPostDetail, 'DISEMBUNYIKAN')"
            >
              Sembunyikan
            </button>
            <button
              v-if="selectedPostDetail.status_moderasi !== 'DIHAPUS'"
              type="button"
              class="border border-[#b42318] bg-white px-3.5 py-2 text-xs font-bold text-[#b42318] cursor-pointer"
              @click="promptModeratePost(selectedPostDetail, 'DIHAPUS')"
            >
              Tandai DIHAPUS
            </button>
          </div>
          <button
            type="button"
            class="primary-button !py-2 !px-4 !text-xs font-bold cursor-pointer"
            @click="selectedPostDetail = null"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>

    <!-- ====================================================================== -->
    <!-- MODAL DETAIL LAPORAN POLUSI + PETA KEJADIAN + RIWAYAT VERIFIKASI       -->
    <!-- ====================================================================== -->
    <div
      v-if="selectedLaporanDetail"
      class="fixed inset-0 z-[1100] flex items-center justify-center bg-[#263b3e]/65 p-4 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Detail Laporan Polusi"
      @click.self="selectedLaporanDetail = null"
    >
      <div class="my-auto w-full max-w-4xl border border-[#263b3e] bg-[#f8f8f1] p-6 shadow-[6px_6px_0_#285765] max-h-[92vh] overflow-y-auto">
        <div class="flex items-start justify-between gap-3 border-b border-[#ced2c8] pb-4">
          <div>
            <div class="flex items-center gap-2">
              <span class="eyebrow text-[#285765]">TIKET LAPORAN {{ selectedLaporanDetail.nomor_tiket }}</span>
              <span
                :class="[
                  'border px-2 py-0.5 text-[10px] font-extrabold uppercase',
                  getVerifikasiBadgeClass(selectedLaporanDetail.status_verifikasi),
                ]"
              >
                {{ selectedLaporanDetail.status_verifikasi }}
              </span>
            </div>
            <h2 class="mt-1 text-xl font-bold text-[#263b3e]">{{ selectedLaporanDetail.kategori_polusi }}</h2>
            <p class="mt-0.5 text-xs text-[#54615b]">
              Dilaporkan oleh <strong>{{ selectedLaporanDetail.nama_pelapor }}</strong> pada {{ formatDateTime(selectedLaporanDetail.waktu_lapor) }}
            </p>
          </div>
          <button type="button" class="p-1 text-[#54615b] cursor-pointer" @click="selectedLaporanDetail = null">
            <AppIcon name="close" :size="18" />
          </button>
        </div>

        <div class="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <!-- Kolom Kiri: Foto Bukti & Peta Lokasi Kejadian -->
          <div class="space-y-4">
            <div>
              <strong class="mb-1.5 block text-xs uppercase tracking-wider text-[#285765]">Foto Bukti Kejadian</strong>
              <img
                v-if="selectedLaporanDetail.foto_bukti"
                :src="selectedLaporanDetail.foto_bukti"
                :alt="selectedLaporanDetail.deskripsi_kejadian"
                class="max-h-60 w-full border border-[#aeb9ae] object-contain bg-[#263b3e] cursor-pointer"
                @click="zoomPhotoUrl = selectedLaporanDetail.foto_bukti"
              />
              <div v-else class="flex h-40 items-center justify-center border border-dashed border-[#ced2c8] text-xs text-[#54615b]">
                Pelapor tidak melampirkan foto bukti
              </div>
            </div>

            <div>
              <div class="mb-1.5 flex items-center justify-between text-xs">
                <strong class="uppercase tracking-wider text-[#285765]">Peta Titik Lokasi Kejadian</strong>
                <span v-if="selectedLaporanDetail.latitude != null" class="font-mono text-[11px] text-[#54615b]">
                  {{ Number(selectedLaporanDetail.latitude).toFixed(5) }}, {{ Number(selectedLaporanDetail.longitude).toFixed(5) }}
                </span>
              </div>
              <div class="h-52 w-full border border-[#aeb9ae] overflow-hidden relative">
                <OpenStreetMapCanvas
                  city="Samarinda"
                  :stations="[
                    {
                      name: `${selectedLaporanDetail.nomor_tiket} · ${selectedLaporanDetail.alamat_lokasi}`,
                      lat: Number(selectedLaporanDetail.latitude || -0.5022),
                      lon: Number(selectedLaporanDetail.longitude || 117.1536),
                      aqi: 155,
                      category: selectedLaporanDetail.kategori_polusi,
                      isPrimary: true,
                    },
                  ]"
                  :selected-station="`${selectedLaporanDetail.nomor_tiket} · ${selectedLaporanDetail.alamat_lokasi}`"
                  interactive
                />
              </div>
            </div>
          </div>

          <!-- Kolom Kanan: Rincian Kejadian, Audit Verifikasi & Riwayat Status -->
          <div class="space-y-4">
            <div class="border border-[#ced2c8] bg-[#fafaf5] p-4 text-xs space-y-2">
              <div>
                <span class="font-bold text-[#285765] uppercase">Alamat Lokasi:</span>
                <p class="mt-0.5 text-sm font-semibold text-[#263b3e]">{{ selectedLaporanDetail.alamat_lokasi }}</p>
              </div>
              <div>
                <span class="font-bold text-[#285765] uppercase">Deskripsi Kejadian:</span>
                <p class="mt-0.5 whitespace-pre-wrap text-sm leading-relaxed text-[#263b3e]">
                  {{ selectedLaporanDetail.deskripsi_kejadian }}
                </p>
              </div>
            </div>

            <div class="border border-[#ced2c8] bg-[#fafaf5] p-4 text-xs space-y-1.5">
              <strong class="block uppercase tracking-wider text-[#285765]">Informasi Audit Verifikasi</strong>
              <div>
                Status Saat Ini: <strong>{{ selectedLaporanDetail.status_verifikasi }}</strong>
                <span v-if="selectedLaporanDetail.status_verifikasi_sebelumnya" class="text-[#54615b]">
                  (Sebelumnya: {{ selectedLaporanDetail.status_verifikasi_sebelumnya }})
                </span>
              </div>
              <div v-if="selectedLaporanDetail.verified_at">
                Diverifikasi oleh: <strong>{{ selectedLaporanDetail.verified_by_nama || 'Admin PoluSee' }}</strong>
                pada {{ formatDateTime(selectedLaporanDetail.verified_at) }}
              </div>
              <div v-else class="text-[#b45309] font-semibold">
                Laporan ini menunggu tindak lanjut verifikasi Admin.
              </div>
              <div v-if="selectedLaporanDetail.catatan_verifikasi" class="border-t border-[#ced2c8] pt-2 mt-2">
                <strong>Catatan / Alasan:</strong> {{ selectedLaporanDetail.catatan_verifikasi }}
              </div>
            </div>

            <div class="border border-[#ced2c8] bg-[#fafaf5] p-4 text-xs">
              <strong class="block uppercase tracking-wider text-[#285765]">Riwayat Status Verifikasi</strong>
              <p v-if="loadingLaporanDetail" class="mt-2 text-[#54615b]">Memuat riwayat...</p>
              <p v-else-if="!selectedLaporanDetail.riwayat_verifikasi?.length" class="mt-2 text-[#54615b]">
                Belum ada riwayat perubahan verifikasi.
              </p>
              <ul v-else class="mt-2 max-h-40 overflow-y-auto space-y-2">
                <li
                  v-for="item in selectedLaporanDetail.riwayat_verifikasi"
                  :key="item.id_audit"
                  class="border-l-2 border-[#285765] pl-2.5"
                >
                  <div class="font-semibold text-[#263b3e]">{{ item.deskripsi_aktivitas }}</div>
                  <div v-if="item.detail_perubahan?.catatan" class="italic text-[#54615b]">
                    Catatan: "{{ item.detail_perubahan.catatan }}"
                  </div>
                  <div class="text-[10px] text-[#54615b]">
                    {{ item.nama_admin }} · {{ formatDateTime(item.created_at) }}
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div class="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#ced2c8] pt-4">
          <div class="flex flex-wrap gap-2">
            <button
              v-if="selectedLaporanDetail.status_verifikasi !== 'TERVERIFIKASI'"
              type="button"
              class="border border-[#245e36] bg-[#245e36] px-4 py-2 text-xs font-bold text-white cursor-pointer"
              @click="promptVerifyLaporan(selectedLaporanDetail, 'TERVERIFIKASI')"
            >
              ✓ Verifikasi Laporan Ini
            </button>
            <button
              v-if="selectedLaporanDetail.status_verifikasi !== 'DITOLAK'"
              type="button"
              class="border border-[#b42318] bg-[#b42318] px-4 py-2 text-xs font-bold text-white cursor-pointer"
              @click="promptVerifyLaporan(selectedLaporanDetail, 'DITOLAK')"
            >
              ✕ Tolak Laporan
            </button>
          </div>
          <button
            type="button"
            class="primary-button !py-2 !px-4 !text-xs font-bold cursor-pointer"
            @click="selectedLaporanDetail = null"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>

    <!-- Lightbox Foto Bukti -->
    <div
      v-if="zoomPhotoUrl"
      class="fixed inset-0 z-[1200] flex items-center justify-center bg-black/80 p-4"
      @click="zoomPhotoUrl = ''"
    >
      <img :src="zoomPhotoUrl" alt="Perbesar foto bukti" class="max-h-[90vh] max-w-[92vw] object-contain border border-white/30" />
    </div>

    <!-- Dialog Konfirmasi Moderasi / Verifikasi -->
    <AdminConfirmDialog
      :open="actionDialog.open"
      :eyebrow="actionDialog.eyebrow"
      :title="actionDialog.title"
      :message="actionDialog.message"
      :confirm-label="actionDialog.confirmLabel"
      :danger="actionDialog.danger"
      :require-note="actionDialog.requireNote"
      :show-note="actionDialog.showNote"
      :note-label="actionDialog.noteLabel"
      :note-presets="actionDialog.notePresets"
      :extra-checkbox-label="actionDialog.extraCheckboxLabel"
      :loading="actionDialog.loading"
      @cancel="actionDialog.open = false"
      @confirm="handleConfirmAction"
    />
  </div>
</template>

