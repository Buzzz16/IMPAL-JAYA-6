<script setup>
/**
 * ============================================================================
 * VIEW E: KELOLA & PUBLIKASI KONTEN EDUKASI (UC-15 / FR-15)
 * File: src/features/admin/views/AdminEducationView.vue
 * Mengelola tabel konten_edukasi dengan status DRAFT, PUBLISHED, ARCHIVED,
 * pratinjau tampilan User sebelum publikasi, serta sinkron langsung ke halaman User.
 * ============================================================================
 */
import { ref, reactive, computed, onMounted } from 'vue';
import AppIcon from '../../../components/common/AppIcon.vue';
import AdminConfirmDialog from '../components/AdminConfirmDialog.vue';
import { cleanEducationText } from '../../education/educationVisuals';
import {
  fetchAdminEdukasi,
  createAdminEdukasi,
  updateAdminEdukasi,
  changeAdminEdukasiStatus,
  deleteAdminEdukasi,
} from '../adminApi';

const emit = defineEmits(['notify', 'education-updated']);

const TOPICS = [
  'Kenali udara',
  'Bahaya polusi',
  'Perlindungan diri',
  'Kesehatan',
  'Aktivitas sehari-hari',
  'Lingkungan',
];

const items = ref([]);
const loading = ref(false);
const loadError = ref('');

const filters = reactive({
  search: '',
  kategori: 'SEMUA',
  status: 'SEMUA',
});

// Modal Form Tambah / Edit
const editorOpen = ref(false);
const editingId = ref(null);
const saving = ref(false);
const uploadingCover = ref(false);
const formError = ref('');

const form = reactive({
  judul_konten: '',
  kategori_topik: 'Kenali udara',
  ringkasan: '',
  isi_materi: '',
  media_url: '',
  estimasi_menit: 4,
  target_pembaca: 'Semua orang',
  status_publikasi: 'PUBLISHED',
});

// Modal Preview Konten
const previewItem = ref(null);

// Modal Hapus Konten
const deleteTarget = ref(null);
const deleting = ref(false);

const availableTopics = computed(() => {
  const set = new Set([...TOPICS, ...items.value.map((i) => i.kategori_topik).filter(Boolean)]);
  return Array.from(set);
});

const statusCounts = computed(() => {
  const counts = { ALL: items.value.length, PUBLISHED: 0, DRAFT: 0, ARCHIVED: 0 };
  items.value.forEach((item) => {
    const s = String(item.status_publikasi || 'PUBLISHED').toUpperCase();
    if (counts[s] !== undefined) counts[s] += 1;
  });
  return counts;
});

const filteredItems = computed(() => {
  return items.value.filter((item) => {
    if (filters.status !== 'SEMUA' && item.status_publikasi !== filters.status) return false;
    if (filters.kategori !== 'SEMUA' && item.kategori_topik !== filters.kategori) return false;
    const q = filters.search.trim().toLowerCase();
    if (!q) return true;
    return `${item.judul_konten} ${item.kategori_topik} ${item.isi_materi}`
      .toLowerCase()
      .includes(q);
  });
});

function normalizeEdukasiItem(raw) {
  return {
    ...raw,
    id_konten: raw.id_konten ?? raw.id,
    judul_konten: raw.judul_konten ?? raw.judul ?? raw.title ?? '',
    kategori_topik: raw.kategori_topik ?? raw.kategori ?? raw.topic ?? 'Kenali udara',
    ringkasan: raw.ringkasan ?? raw.summary ?? '',
    isi_materi:
      raw.isi_materi ??
      (Array.isArray(raw.sections) ? raw.sections.join('\n\n') : raw.body ?? ''),
    media_url: raw.media_url ?? raw.cover ?? '',
    estimasi_menit: Number(raw.estimasi_menit ?? raw.minutes ?? 4),
    target_pembaca: raw.target_pembaca ?? raw.audience ?? 'Semua orang',
    status_publikasi: String(raw.status_publikasi ?? raw.status ?? 'PUBLISHED').toUpperCase(),
  };
}

async function loadEdukasi() {
  loading.value = true;
  loadError.value = '';
  try {
    const res = await fetchAdminEdukasi();
    const rawList = Array.isArray(res?.data) ? res.data : (res?.data?.items ?? res?.list_edukasi ?? []);
    items.value = rawList.map(normalizeEdukasiItem);
    const publishedForUser = items.value
      .filter((item) => item.status_publikasi === 'PUBLISHED')
      .map((item) => {
        const cleanBody = cleanEducationText(item.isi_materi || '');
        const sections = cleanBody
          .split(/\n{2,}|\r?\n/)
          .map((p) => p.trim())
          .filter(Boolean);
        const cleanSummary = cleanEducationText(item.ringkasan || '').trim().replace(/\n+/g, ' ');
        return {
          id: item.id_konten,
          title: item.judul_konten,
          topic: item.kategori_topik,
          summary: cleanSummary || sections[0] || '',
          sections,
          cover: item.media_url || '',
          minutes: item.estimasi_menit || 4,
          audience: item.target_pembaca || 'Semua orang',
        };
      });
    emit('education-updated', publishedForUser);
  } catch (err) {
    loadError.value = err.message || 'Gagal memuat daftar konten edukasi.';
  } finally {
    loading.value = false;
  }
}

function openCreateEditor() {
  editingId.value = null;
  formError.value = '';
  Object.assign(form, {
    judul_konten: '',
    kategori_topik: 'Kenali udara',
    ringkasan: '',
    isi_materi: '',
    media_url: '',
    estimasi_menit: 4,
    target_pembaca: 'Semua orang',
    status_publikasi: 'DRAFT',
  });
  editorOpen.value = true;
}

function openEditEditor(item) {
  editingId.value = item.id_konten;
  formError.value = '';
  Object.assign(form, {
    judul_konten: item.judul_konten || item.title || '',
    kategori_topik: item.kategori_topik || item.topic || 'Kenali udara',
    ringkasan: item.ringkasan || item.summary || '',
    isi_materi: item.isi_materi || (Array.isArray(item.sections) ? item.sections.join('\n\n') : ''),
    media_url: item.media_url || item.cover || '',
    estimasi_menit: Number(item.estimasi_menit || item.minutes || 4),
    target_pembaca: item.target_pembaca || item.audience || 'Semua orang',
    status_publikasi: item.status_publikasi || 'PUBLISHED',
  });
  editorOpen.value = true;
}

function handleFileUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.size > 5 * 1024 * 1024 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    formError.value = 'File gambar harus berformat JPG, PNG, atau WebP (maksimal 5 MB).';
    return;
  }
  uploadingCover.value = true;
  formError.value = '';
  const reader = new FileReader();
  reader.onerror = () => {
    uploadingCover.value = false;
    formError.value = 'Gagal membaca file gambar.';
  };
  reader.onload = (e) => {
    const img = new Image();
    img.onerror = () => {
      uploadingCover.value = false;
      formError.value = 'Gagal memproses gambar.';
    };
    img.onload = () => {
      let width = img.width;
      let height = img.height;
      const maxWidth = 720;
      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      form.media_url = canvas.toDataURL('image/jpeg', 0.68);
      uploadingCover.value = false;
    };
    img.src = String(e.target?.result || '');
  };
  reader.readAsDataURL(file);
}

function openPreviewFromForm() {
  if (!form.judul_konten.trim() || !form.isi_materi.trim()) {
    formError.value = 'Isi judul dan materi terlebih dahulu untuk melihat pratinjau.';
    return;
  }
  formError.value = '';
  previewItem.value = {
    judul_konten: form.judul_konten.trim(),
    kategori_topik: form.kategori_topik,
    ringkasan: form.ringkasan.trim() || form.isi_materi.trim().split(/\n+/)[0],
    isi_materi: form.isi_materi.trim(),
    media_url: form.media_url.trim(),
    estimasi_menit: form.estimasi_menit,
    target_pembaca: form.target_pembaca,
    status_publikasi: form.status_publikasi,
  };
}

function openPreviewFromRow(item) {
  previewItem.value = {
    judul_konten: item.judul_konten,
    kategori_topik: item.kategori_topik,
    ringkasan: item.ringkasan || item.summary,
    isi_materi: item.isi_materi,
    media_url: item.media_url,
    estimasi_menit: item.estimasi_menit || item.minutes || 4,
    target_pembaca: item.target_pembaca || item.audience || 'Semua orang',
    status_publikasi: item.status_publikasi,
    nama_admin: item.nama_admin,
    published_at: item.published_at,
  };
}

const previewParagraphs = computed(() => {
  if (!previewItem.value?.isi_materi) return [];
  return String(previewItem.value.isi_materi)
    .split(/\n{2,}|\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);
});

async function saveWithStatus(overrideStatus = null) {
  if (overrideStatus) {
    form.status_publikasi = overrideStatus;
  }
  if (!form.judul_konten.trim() || !form.isi_materi.trim()) {
    formError.value = 'Judul konten dan isi materi edukasi wajib diisi.';
    return;
  }

  saving.value = true;
  formError.value = '';
  const payload = {
    judul_konten: form.judul_konten.trim(),
    kategori_topik: form.kategori_topik.trim(),
    ringkasan: form.ringkasan.trim(),
    isi_materi: form.isi_materi.trim(),
    media_url: form.media_url.trim(),
    estimasi_menit: Number(form.estimasi_menit) || 4,
    target_pembaca: form.target_pembaca,
    status_publikasi: form.status_publikasi,
  };

  try {
    if (editingId.value) {
      await updateAdminEdukasi(editingId.value, payload);
      emit('notify', {
        type: 'success',
        title: 'Konten Edukasi Diperbarui',
        message: `"${payload.judul_konten}" berhasil disimpan dengan status ${payload.status_publikasi}.`,
      });
    } else {
      await createAdminEdukasi(payload);
      emit('notify', {
        type: 'success',
        title: 'Konten Edukasi Dibuat',
        message: `"${payload.judul_konten}" berhasil dibuat dengan status ${payload.status_publikasi}.`,
      });
    }
    editorOpen.value = false;
    await loadEdukasi();
  } catch (err) {
    formError.value = err?.message || 'Gagal menyimpan konten edukasi.';
  } finally {
    saving.value = false;
  }
}

async function quickChangeStatus(item, nextStatus) {
  try {
    await changeAdminEdukasiStatus(item.id_konten, nextStatus);
    emit('notify', {
      type: 'success',
      title: 'Status Publikasi Diperbarui',
      message: `"${item.judul_konten}" kini berstatus ${nextStatus}.`,
    });
    await loadEdukasi();
  } catch (err) {
    emit('notify', {
      type: 'error',
      title: 'Gagal Mengubah Status',
      message: err?.message || 'Gagal memperbarui status publikasi.',
    });
  }
}

async function confirmDeleteEdukasi() {
  if (!deleteTarget.value) return;
  deleting.value = true;
  try {
    await deleteAdminEdukasi(deleteTarget.value.id_konten);
    emit('notify', {
      type: 'success',
      title: 'Konten Dihapus',
      message: `"${deleteTarget.value.judul_konten}" berhasil dihapus dari basis data.`,
    });
    deleteTarget.value = null;
    await loadEdukasi();
  } catch (err) {
    emit('notify', {
      type: 'error',
      title: 'Gagal Menghapus',
      message: err?.message || 'Gagal menghapus konten edukasi.',
    });
  } finally {
    deleting.value = false;
  }
}

function getStatusBadgeClass(status) {
  const s = String(status || '').toUpperCase();
  if (s === 'PUBLISHED') return 'border-[#245e36]/40 bg-[#eef6ed] text-[#245e36]';
  if (s === 'DRAFT') return 'border-[#b45309]/40 bg-[#fdf4db] text-[#92400e]';
  if (s === 'ARCHIVED') return 'border-[#54615b]/40 bg-[#e4e7de] text-[#54615b]';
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

onMounted(loadEdukasi);
</script>

<template>
  <div class="space-y-6">
    <!-- Ringkasan Status Publikasi -->
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <button
        type="button"
        :class="[
          'border p-4 text-left transition cursor-pointer',
          filters.status === 'SEMUA' ? 'border-[#263b3e] bg-[#edce7e]/55 shadow-[3px_3px_0_#285765]' : 'border-[#aeb9ae] bg-[#fafaf5]',
        ]"
        @click="filters.status = 'SEMUA'"
      >
        <span class="eyebrow">TOTAL MATERI</span>
        <strong class="mt-1 block font-['Manrope'] text-2xl font-bold text-[#263b3e]">{{ statusCounts.ALL }}</strong>
      </button>
      <button
        type="button"
        :class="[
          'border p-4 text-left transition cursor-pointer',
          filters.status === 'PUBLISHED' ? 'border-[#245e36] bg-[#eef6ed] shadow-[3px_3px_0_#245e36]' : 'border-[#aeb9ae] bg-[#fafaf5]',
        ]"
        @click="filters.status = 'PUBLISHED'"
      >
        <span class="eyebrow text-[#245e36]">PUBLISHED (TAMPIL DI USER)</span>
        <strong class="mt-1 block font-['Manrope'] text-2xl font-bold text-[#245e36]">{{ statusCounts.PUBLISHED }}</strong>
      </button>
      <button
        type="button"
        :class="[
          'border p-4 text-left transition cursor-pointer',
          filters.status === 'DRAFT' ? 'border-[#b45309] bg-[#fdf4db] shadow-[3px_3px_0_#b45309]' : 'border-[#aeb9ae] bg-[#fafaf5]',
        ]"
        @click="filters.status = 'DRAFT'"
      >
        <span class="eyebrow text-[#92400e]">DRAFT (BELUM TERBIT)</span>
        <strong class="mt-1 block font-['Manrope'] text-2xl font-bold text-[#92400e]">{{ statusCounts.DRAFT }}</strong>
      </button>
      <button
        type="button"
        :class="[
          'border p-4 text-left transition cursor-pointer',
          filters.status === 'ARCHIVED' ? 'border-[#54615b] bg-[#e4e7de] shadow-[3px_3px_0_#54615b]' : 'border-[#aeb9ae] bg-[#fafaf5]',
        ]"
        @click="filters.status = 'ARCHIVED'"
      >
        <span class="eyebrow text-[#54615b]">ARCHIVED (DIARSIPKAN)</span>
        <strong class="mt-1 block font-['Manrope'] text-2xl font-bold text-[#54615b]">{{ statusCounts.ARCHIVED }}</strong>
      </button>
    </div>

    <!-- Tabel & Kontrol Konten Edukasi -->
    <section class="border border-[#aeb9ae] bg-[#fafaf5] p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#ced2c8] pb-4">
        <div>
          <span class="eyebrow">UC-15 / MANAJEMEN PERPUSTAKAAN EDUKASI</span>
          <h2 class="mt-1 text-lg font-bold text-[#263b3e]">
            Daftar Konten Edukasi PoluSee ({{ filteredItems.length }} Materi)
          </h2>
          <p class="text-xs text-[#54615b]">
            Hanya materi berstatus <strong>PUBLISHED</strong> yang ditampilkan pada Beranda dan Ruang Edukasi User.
          </p>
        </div>
        <button
          type="button"
          class="primary-button !py-2.5 !px-4 !text-xs font-bold cursor-pointer"
          @click="openCreateEditor"
        >
          <AppIcon name="plus" :size="15" />
          <span>Tambah Konten Baru</span>
        </button>
      </div>

      <div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e]">
          Cari Judul / Materi
          <input
            v-model="filters.search"
            type="search"
            placeholder="Cari topik PM2.5, AQI, masker..."
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-3 py-2 text-xs text-[#263b3e]"
          />
        </label>
        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e]">
          Kategori Topik
          <select
            v-model="filters.kategori"
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-2.5 py-2 text-xs text-[#263b3e]"
          >
            <option value="SEMUA">Semua Kategori Topik</option>
            <option v-for="t in availableTopics" :key="t" :value="t">{{ t }}</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e]">
          Status Publikasi
          <select
            v-model="filters.status"
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-2.5 py-2 text-xs text-[#263b3e]"
          >
            <option value="SEMUA">Semua Status</option>
            <option value="PUBLISHED">PUBLISHED</option>
            <option value="DRAFT">DRAFT</option>
            <option value="ARCHIVED">ARCHIVED</option>
          </select>
        </label>
      </div>

      <div v-if="loadError" class="mt-4 border border-[#9b1c1c] bg-[#faebeb] p-3 text-xs text-[#9b1c1c]">
        {{ loadError }}
      </div>

      <div v-if="loading" class="mt-4 space-y-2">
        <div v-for="i in 4" :key="i" class="h-16 bg-[#e8ece3] animate-pulse" />
      </div>

      <div
        v-else-if="filteredItems.length === 0"
        class="mt-4 border border-dashed border-[#ced2c8] bg-[#f8f8f1] p-10 text-center text-sm text-[#54615b]"
      >
        Belum ada konten edukasi yang cocok dengan filter ini.
      </div>

      <div v-else class="mt-4 overflow-x-auto">
        <table class="w-full min-w-[920px] border-collapse text-left text-xs">
          <thead>
            <tr class="bg-[#edce7e] text-[11px] font-extrabold uppercase tracking-wider text-[#263b3e]">
              <th class="p-3">ID &amp; Judul Konten</th>
              <th class="p-3">Kategori Topik</th>
              <th class="p-3">Status Publikasi</th>
              <th class="p-3">Penanggung Jawab &amp; Waktu</th>
              <th class="p-3">Ulasan User</th>
              <th class="p-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[#ced2c8] bg-[#f8f8f1]">
            <tr v-for="item in filteredItems" :key="item.id_konten" class="hover:bg-[#f0f2e8]/75">
              <td class="p-3 max-w-sm">
                <div class="flex items-start gap-3">
                  <img
                    v-if="item.media_url"
                    :src="item.media_url"
                    :alt="item.judul_konten"
                    class="h-12 w-16 shrink-0 border border-[#aeb9ae] object-cover bg-[#263b3e]"
                    @error="$event.target.style.display = 'none'"
                  />
                  <div class="min-w-0">
                    <span class="font-mono text-[10px] text-[#54615b]">#{{ item.id_konten }}</span>
                    <strong class="block text-sm text-[#263b3e]">{{ item.judul_konten }}</strong>
                    <p class="mt-0.5 truncate text-[11px] text-[#54615b]">
                      {{ item.ringkasan || item.summary }}
                    </p>
                  </div>
                </div>
              </td>
              <td class="p-3">
                <span class="bg-[#e3eef2] px-2 py-0.5 text-[11px] font-bold text-[#285765]">
                  {{ item.kategori_topik }}
                </span>
                <small class="mt-1 block text-[10px] text-[#54615b]">
                  {{ item.estimasi_menit || 4 }} mnt · {{ item.target_pembaca || 'Semua orang' }}
                </small>
              </td>
              <td class="p-3">
                <span
                  :class="[
                    'inline-block border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider',
                    getStatusBadgeClass(item.status_publikasi),
                  ]"
                >
                  {{ item.status_publikasi }}
                </span>
              </td>
              <td class="p-3 whitespace-nowrap text-[11px] text-[#54615b]">
                <div class="font-semibold text-[#263b3e]">
                  {{ item.updated_by_nama || item.nama_admin || 'Admin PoluSee' }}
                </div>
                <div>{{ formatDateTime(item.published_at) }}</div>
              </td>
              <td class="p-3 whitespace-nowrap text-[11px] text-[#263b3e]">
                <strong>{{ item.jumlah_ulasan || 0 }}</strong> ulasan
                <span v-if="item.rata_rating" class="text-[#b45309]">· ★ {{ item.rata_rating }}</span>
              </td>
              <td class="p-3">
                <div class="flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    class="border border-[#aeb9ae] bg-white px-2.5 py-1 text-[11px] font-bold text-[#263b3e] hover:border-[#285765] cursor-pointer"
                    @click="openPreviewFromRow(item)"
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    class="border border-[#285765] bg-white px-2.5 py-1 text-[11px] font-bold text-[#285765] hover:bg-[#285765] hover:text-white cursor-pointer"
                    @click="openEditEditor(item)"
                  >
                    Edit
                  </button>
                  <button
                    v-if="item.status_publikasi !== 'PUBLISHED'"
                    type="button"
                    class="border border-[#245e36] bg-[#245e36] px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                    @click="quickChangeStatus(item, 'PUBLISHED')"
                  >
                    Publish
                  </button>
                  <button
                    v-if="item.status_publikasi !== 'DRAFT'"
                    type="button"
                    class="border border-[#b45309] bg-white px-2.5 py-1 text-[11px] font-bold text-[#92400e] cursor-pointer"
                    @click="quickChangeStatus(item, 'DRAFT')"
                  >
                    Draft
                  </button>
                  <button
                    v-if="item.status_publikasi !== 'ARCHIVED'"
                    type="button"
                    class="border border-[#54615b] bg-white px-2.5 py-1 text-[11px] font-bold text-[#54615b] cursor-pointer"
                    @click="quickChangeStatus(item, 'ARCHIVED')"
                  >
                    Arsipkan
                  </button>
                  <button
                    type="button"
                    class="border border-[#b42318] bg-white px-2.5 py-1 text-[11px] font-bold text-[#b42318] hover:bg-[#b42318] hover:text-white cursor-pointer"
                    @click="deleteTarget = item"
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
    <!-- MODAL FORM TAMBAH / EDIT KONTEN EDUKASI                                -->
    <!-- ====================================================================== -->
    <div
      v-if="editorOpen"
      class="fixed inset-0 z-[1100] flex items-center justify-center bg-[#263b3e]/65 p-4 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      :aria-label="editingId ? 'Edit Konten Edukasi' : 'Tambah Konten Edukasi Baru'"
      @click.self="!saving && (editorOpen = false)"
    >
      <form
        class="my-auto w-full max-w-3xl border border-[#263b3e] bg-[#f8f8f1] p-6 sm:p-7 shadow-[6px_6px_0_#285765] max-h-[92vh] overflow-y-auto"
        @submit.prevent="saveWithStatus(null)"
      >
        <div class="flex flex-wrap items-start justify-between gap-3 border-b border-[#ced2c8] pb-4">
          <div>
            <span class="eyebrow text-[#285765]">UC-15 / EDITOR MATERI EDUKASI</span>
            <h2 class="mt-1 text-xl font-bold text-[#263b3e]">
              {{ editingId ? `Edit Konten Edukasi #${editingId}` : 'Buat Konten Edukasi Baru' }}
            </h2>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 border border-[#285765] bg-white px-3 py-1.5 text-xs font-bold text-[#285765] hover:bg-[#edce7e]/40 cursor-pointer"
              @click="openPreviewFromForm"
            >
              <AppIcon name="eye" :size="14" />
              <span>Preview Konten</span>
            </button>
            <button type="button" class="p-1 text-[#54615b] cursor-pointer" @click="editorOpen = false">
              <AppIcon name="close" :size="18" />
            </button>
          </div>
        </div>

        <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e] sm:col-span-2">
            Judul Konten *
            <input
              v-model="form.judul_konten"
              required
              maxlength="150"
              placeholder="Contoh: Panduan ventilasi sehat saat kabut asap meningkat"
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-normal text-[#263b3e]"
            />
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            Kategori Topik *
            <select
              v-model="form.kategori_topik"
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-normal text-[#263b3e]"
            >
              <option v-for="t in availableTopics" :key="t" :value="t">{{ t }}</option>
            </select>
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            Status Publikasi *
            <select
              v-model="form.status_publikasi"
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-bold text-[#263b3e]"
            >
              <option value="DRAFT">DRAFT (Simpan konsep internal)</option>
              <option value="PUBLISHED">PUBLISHED (Terbitkan ke halaman User)</option>
              <option value="ARCHIVED">ARCHIVED (Arsipkan dari publik)</option>
            </select>
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            Target Pembaca
            <select
              v-model="form.target_pembaca"
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-normal text-[#263b3e]"
            >
              <option value="Semua orang">Semua orang</option>
              <option value="Kelompok sensitif">Kelompok sensitif</option>
            </select>
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            Estimasi Waktu Baca (Menit)
            <input
              v-model.number="form.estimasi_menit"
              type="number"
              min="1"
              max="60"
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-normal text-[#263b3e]"
            />
          </label>

          <div class="sm:col-span-2 border border-[#ced2c8] bg-[#fafaf5] p-3.5 space-y-2">
            <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
              URL Gambar atau Media (Opsional)
              <input
                v-model="form.media_url"
                type="text"
                placeholder="https://images.unsplash.com/... atau unggah gambar di bawah"
                class="border border-[#aeb9ae] bg-[#fafbf4] p-2 text-xs font-normal text-[#263b3e]"
              />
            </label>
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label class="inline-flex items-center gap-2 border border-[#285765] bg-white px-3 py-1.5 font-bold text-[#285765] cursor-pointer hover:bg-[#285765] hover:text-white">
                <span>{{ uploadingCover ? 'Mengompresi...' : 'Unggah Gambar Cover' }}</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" @change="handleFileUpload" />
              </label>
              <button
                v-if="form.media_url"
                type="button"
                class="text-xs font-semibold text-[#b42318] underline cursor-pointer"
                @click="form.media_url = ''"
              >
                Hapus Media
              </button>
            </div>
            <img
              v-if="form.media_url"
              :src="form.media_url"
              alt="Pratinjau media edukasi"
              class="mt-2 max-h-44 w-full border border-[#aeb9ae] object-contain bg-[#263b3e]"
              @error="$event.target.style.display = 'none'"
            />
          </div>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e] sm:col-span-2">
            Ringkasan Singkat (Lead Paragraph)
            <input
              v-model="form.ringkasan"
              maxlength="280"
              placeholder="Intisari singkat materi edukasi yang tampil pada kartu artikel..."
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-normal text-[#263b3e]"
            />
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e] sm:col-span-2">
            Isi Materi Edukasi * (Pisahkan antar bagian/paragraf dengan baris kosong)
            <textarea
              v-model="form.isi_materi"
              rows="8"
              required
              placeholder="Paragraf 1: Penjelasan konsep kualitas udara...&#10;&#10;Paragraf 2: Dampak kesehatan...&#10;&#10;Paragraf 3: Langkah perlindungan..."
              class="border border-[#aeb9ae] bg-[#fafbf4] p-3 text-sm font-normal leading-relaxed text-[#263b3e]"
            />
          </label>
        </div>

        <p
          v-if="formError"
          class="mt-4 border border-[#9b1c1c] bg-[#faebeb] p-3 text-xs font-semibold text-[#9b1c1c]"
          role="alert"
        >
          {{ formError }}
        </p>

        <div class="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[#ced2c8] pt-4">
          <button
            type="button"
            class="border border-[#aeb9ae] bg-white px-4 py-2.5 text-xs font-bold text-[#263b3e] cursor-pointer"
            :disabled="saving"
            @click="editorOpen = false"
          >
            Batal
          </button>

          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="border border-[#b45309] bg-[#fdf4db] px-3.5 py-2.5 text-xs font-bold text-[#92400e] hover:bg-[#fae8b6] cursor-pointer"
              :disabled="saving || uploadingCover"
              @click="saveWithStatus('DRAFT')"
            >
              Simpan sebagai Draft
            </button>
            <button
              type="button"
              class="border border-[#54615b] bg-[#e4e7de] px-3.5 py-2.5 text-xs font-bold text-[#263b3e] hover:bg-[#d5d9ce] cursor-pointer"
              :disabled="saving || uploadingCover"
              @click="saveWithStatus('ARCHIVED')"
            >
              Simpan &amp; Arsipkan
            </button>
            <button
              type="button"
              class="primary-button !py-2.5 !px-5 !text-xs font-bold cursor-pointer"
              :disabled="saving || uploadingCover"
              @click="saveWithStatus('PUBLISHED')"
            >
              {{ saving ? 'Menyimpan...' : 'Publikasikan Sekarang' }}
            </button>
          </div>
        </div>
      </form>
    </div>

    <!-- ====================================================================== -->
    <!-- MODAL PREVIEW KONTEN EDUKASI (IDENTIK TAMPILAN HALAMAN USER)           -->
    <!-- ====================================================================== -->
    <div
      v-if="previewItem"
      class="fixed inset-0 z-[1180] flex items-center justify-center bg-[#263b3e]/70 p-4 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Pratinjau Konten Edukasi"
      @click.self="previewItem = null"
    >
      <article class="my-auto w-full max-w-2xl border border-[#263b3e] bg-[#f8f8f1] shadow-[8px_8px_0_#edce7e] max-h-[90vh] overflow-y-auto">
        <div class="flex items-center justify-between border-b border-[#ced2c8] bg-[#285765] px-5 py-3 text-xs text-[#f8f8f1]">
          <div class="flex items-center gap-2">
            <strong>PRATINJAU TAMPILAN HALAMAN EDUKASI USER</strong>
            <span class="bg-[#edce7e] px-2 py-0.5 text-[10px] font-black text-[#263b3e]">
              {{ previewItem.status_publikasi }}
            </span>
          </div>
          <button type="button" class="text-[#f8f8f1] hover:text-[#edce7e] cursor-pointer" @click="previewItem = null">
            <AppIcon name="close" :size="17" />
          </button>
        </div>

        <img
          v-if="previewItem.media_url"
          :src="previewItem.media_url"
          :alt="previewItem.judul_konten"
          class="max-h-64 w-full object-cover border-b border-[#ced2c8]"
        />

        <div class="p-6 sm:p-8">
          <span class="eyebrow text-[#285765]">
            {{ (previewItem.kategori_topik || 'KENALI UDARA').toUpperCase() }} / {{ previewItem.estimasi_menit || 4 }} MENIT BACA · {{ previewItem.target_pembaca }}
          </span>
          <h1 class="mt-2 font-['Manrope'] text-2xl sm:text-3xl font-bold text-[#263b3e] leading-tight">
            {{ previewItem.judul_konten }}
          </h1>

          <p
            v-if="previewItem.ringkasan"
            class="mt-4 border-l-4 border-[#285765] bg-[#edf1ea] p-3.5 text-sm font-semibold text-[#285765]"
          >
            {{ previewItem.ringkasan }}
          </p>

          <div class="mt-5 space-y-4">
            <section
              v-for="(para, idx) in previewParagraphs"
              :key="idx"
              class="border-t border-[#ced2c8] pt-4"
            >
              <span class="eyebrow">
                {{ String(idx + 1).padStart(2, '0') }} / {{ ['PAHAMI', 'KENALI', 'AMBIL LANGKAH'][idx] || 'PEMBAHASAN' }}
              </span>
              <p class="mt-2 text-sm sm:text-base leading-relaxed text-[#263b3e]">{{ para }}</p>
            </section>
          </div>

          <div class="mt-6 flex items-center justify-end border-t border-[#ced2c8] pt-4">
            <button
              type="button"
              class="primary-button !py-2 !px-4 !text-xs font-bold cursor-pointer"
              @click="previewItem = null"
            >
              Tutup Pratinjau
            </button>
          </div>
        </div>
      </article>
    </div>

    <!-- ====================================================================== -->
    <!-- MODAL KONFIRMASI HAPUS KONTEN EDUKASI                                   -->
    <!-- ====================================================================== -->
    <AdminConfirmDialog
      :open="Boolean(deleteTarget)"
      title="Hapus Konten Edukasi?"
      :message="
        deleteTarget
          ? `Materi &quot;${deleteTarget.judul_konten}&quot; akan dihapus secara permanen dari basis data dan tidak lagi tampil di halaman User.`
          : ''
      "
      confirm-label="Ya, Hapus Konten"
      :loading="deleting"
      @confirm="confirmDeleteEdukasi"
      @cancel="deleteTarget = null"
    />
  </div>
</template>