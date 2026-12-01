<script setup>
/**
 * ============================================================================
 * VIEW C: KELOLA REKOMENDASI KESEHATAN (UC-13 / FR-13)
 * File: src/features/admin/views/AdminHealthRulesView.vue
 * Mengelola tabel rekomendasi_kesehatan dengan validasi anti-overlap rentang AQI
 * dan tersinkron langsung dengan fitur Rekomendasi Kesehatan pada halaman USER.
 * ============================================================================
 */
import { ref, reactive, computed, onMounted } from 'vue';
import AppIcon from '../../../components/common/AppIcon.vue';
import AdminConfirmDialog from '../components/AdminConfirmDialog.vue';
import { getAqiColor } from '../../aqi/aqiData';
import {
  fetchAdminRekomendasi,
  createAdminRekomendasi,
  updateAdminRekomendasi,
  deleteAdminRekomendasi,
} from '../adminApi';

const emit = defineEmits(['notify', 'rules-updated']);

const rules = ref([]);
const loading = ref(false);
const loadError = ref('');
const searchQuery = ref('');
const viewMode = ref('table'); // 'table' | 'cards'

// Modal Tambah / Edit
const modalOpen = ref(false);
const editingId = ref(null);
const saving = ref(false);
const formError = ref('');

const form = reactive({
  batas_bawah_aqi: 0,
  batas_atas_aqi: 50,
  kategori_aqi: 'Baik',
  saran_aktivitas_luar: '',
  saran_perlindungan_diri: '',
  saran_kelompok_rentan: '',
});

// Detail & Delete Modal
const detailRule = ref(null);
const deleteTarget = ref(null);
const deleting = ref(false);

const filteredRules = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return rules.value;
  return rules.value.filter((r) =>
    `${r.kategori_aqi} ${r.saran_aktivitas_luar} ${r.saran_perlindungan_diri} ${r.saran_kelompok_rentan}`
      .toLowerCase()
      .includes(q)
  );
});

// Cek cakupan 0–500 untuk indikator kelengkapan aturan
const coverageGaps = computed(() => {
  if (!rules.value.length) return ['0–500'];
  const sorted = [...rules.value].sort((a, b) => Number(a.batas_bawah_aqi) - Number(b.batas_bawah_aqi));
  const gaps = [];
  let cursor = 0;
  for (const r of sorted) {
    const min = Number(r.batas_bawah_aqi);
    const max = Number(r.batas_atas_aqi);
    if (min > cursor) {
      gaps.push(cursor === min - 1 ? `${cursor}` : `${cursor}–${min - 1}`);
    }
    cursor = Math.max(cursor, max + 1);
  }
  if (cursor <= 500) {
    gaps.push(cursor === 500 ? '500' : `${cursor}–500`);
  }
  return gaps;
});

const liveOverlapWarning = computed(() => {
  const min = Number(form.batas_bawah_aqi);
  const max = Number(form.batas_atas_aqi);
  if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) return '';
  const conflict = rules.value.find((r) => {
    if (editingId.value != null && Number(r.id_rekomendasi) === Number(editingId.value)) {
      return false;
    }
    return min <= Number(r.batas_atas_aqi) && max >= Number(r.batas_bawah_aqi);
  });
  if (conflict) {
    return `Rentang ${min}–${max} tumpang tindih dengan "${conflict.kategori_aqi}" (${conflict.batas_bawah_aqi}–${conflict.batas_atas_aqi}).`;
  }
  return '';
});

async function loadRules() {
  loading.value = true;
  loadError.value = '';
  try {
    const res = await fetchAdminRekomendasi();
    const result = res?.data ?? res;
    rules.value = Array.isArray(result)
      ? result
      : result?.list_rekomendasi ?? result?.items ?? [];
  } catch (err) {
    loadError.value = err.message || 'Gagal memuat daftar rekomendasi kesehatan.';
  } finally {
    loading.value = false;
  }
}

function openCreateModal() {
  editingId.value = null;
  formError.value = '';
  // Cari batas bawah kosong berikutnya jika ada
  const maxCurrent = rules.value.reduce((m, r) => Math.max(m, Number(r.batas_atas_aqi || 0)), -1);
  const nextMin = maxCurrent < 500 ? maxCurrent + 1 : 0;
  const nextMax = Math.min(500, nextMin + 49);

  Object.assign(form, {
    batas_bawah_aqi: nextMin,
    batas_atas_aqi: nextMax,
    kategori_aqi: '',
    saran_aktivitas_luar: '',
    saran_perlindungan_diri: '',
    saran_kelompok_rentan: '',
  });
  modalOpen.value = true;
}

function openEditModal(rule) {
  editingId.value = rule.id_rekomendasi;
  formError.value = '';
  Object.assign(form, {
    batas_bawah_aqi: Number(rule.batas_bawah_aqi),
    batas_atas_aqi: Number(rule.batas_atas_aqi),
    kategori_aqi: rule.kategori_aqi || '',
    saran_aktivitas_luar: rule.saran_aktivitas_luar || '',
    saran_perlindungan_diri: rule.saran_perlindungan_diri || '',
    saran_kelompok_rentan: rule.saran_kelompok_rentan || '',
  });
  modalOpen.value = true;
}

async function submitRule() {
  const min = Number(form.batas_bawah_aqi);
  const max = Number(form.batas_atas_aqi);
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max > 500 || min > max) {
    formError.value = 'Rentang AQI harus bilangan bulat valid antara 0–500 dan batas bawah <= batas atas.';
    return;
  }
  if (!form.kategori_aqi.trim()) {
    formError.value = 'Nama kategori AQI wajib diisi.';
    return;
  }
  if (
    !form.saran_aktivitas_luar.trim() ||
    !form.saran_perlindungan_diri.trim() ||
    !form.saran_kelompok_rentan.trim()
  ) {
    formError.value = 'Seluruh kolom saran kesehatan (aktivitas luar, perlindungan diri, kelompok rentan) wajib diisi.';
    return;
  }
  if (liveOverlapWarning.value) {
    formError.value = liveOverlapWarning.value;
    return;
  }

  saving.value = true;
  formError.value = '';
  const payload = {
    batas_bawah_aqi: min,
    batas_atas_aqi: max,
    kategori_aqi: form.kategori_aqi.trim(),
    saran_aktivitas_luar: form.saran_aktivitas_luar.trim(),
    saran_perlindungan_diri: form.saran_perlindungan_diri.trim(),
    saran_kelompok_rentan: form.saran_kelompok_rentan.trim(),
  };

  try {
    if (editingId.value) {
      await updateAdminRekomendasi(editingId.value, payload);
      emit('notify', {
        type: 'success',
        title: 'Rekomendasi Diperbarui',
        message: `Aturan rekomendasi "${payload.kategori_aqi}" (${min}–${max}) berhasil diperbarui & aktif di halaman User.`,
      });
    } else {
      await createAdminRekomendasi(payload);
      emit('notify', {
        type: 'success',
        title: 'Rekomendasi Ditambahkan',
        message: `Aturan rekomendasi baru "${payload.kategori_aqi}" (${min}–${max}) berhasil ditambahkan.`,
      });
    }
    modalOpen.value = false;
    await loadRules();
    emit('rules-updated');
  } catch (err) {
    formError.value = err.message || 'Gagal menyimpan rekomendasi kesehatan.';
  } finally {
    saving.value = false;
  }
}

async function confirmDeleteRule() {
  if (!deleteTarget.value) return;
  deleting.value = true;
  try {
    await deleteAdminRekomendasi(deleteTarget.value.id_rekomendasi);
    emit('notify', {
      type: 'success',
      title: 'Rekomendasi Dihapus',
      message: `Kategori "${deleteTarget.value.kategori_aqi}" berhasil dihapus.`,
    });
    deleteTarget.value = null;
    await loadRules();
    emit('rules-updated');
  } catch (err) {
    emit('notify', {
      type: 'error',
      title: 'Gagal Menghapus',
      message: err.message || 'Gagal menghapus rekomendasi kesehatan.',
    });
  } finally {
    deleting.value = false;
  }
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

onMounted(loadRules);
</script>

<template>
  <div class="space-y-6">
    <!-- Banner Peta Cakupan Rentang AQI 0–500 -->
    <section class="border border-[#263b3e] bg-[#fafaf5] p-5 sm:p-6 shadow-[4px_4px_0_#285765]">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span class="eyebrow !text-[11px] !font-normal !tracking-[0.08em] !text-[#54615b]">RULE-BASED HEALTH ENGINE · SINKRON HALAMAN USER</span>
          <h2 class="mt-1 text-lg font-bold text-[#263b3e]">
            Peta Cakupan Rentang AQI (0 – 500)
          </h2>
          <p class="mt-0.5 text-xs text-[#54615b]">
            Setiap pembaruan langsung digunakan oleh fitur Rekomendasi Kesehatan pada Beranda &amp; Halaman Detail Kesehatan User.
          </p>
        </div>
        <button
          type="button"
          class="primary-button !py-2.5 !px-4 !text-xs font-bold cursor-pointer"
          @click="openCreateModal"
        >
          <AppIcon name="plus" :size="15" />
          <span>Tambah Rekomendasi</span>
        </button>
      </div>

      <!-- Visual Range Bar 0..500 -->
      <div class="mt-4">
        <div class="relative h-7 w-full border border-[#263b3e] bg-[#e9ece3] overflow-hidden">
          <div
            v-for="rule in rules"
            :key="rule.id_rekomendasi"
            class="absolute top-0 bottom-0 flex items-center justify-center overflow-hidden border-r border-[#263b3e]/30 text-[10px] font-extrabold transition-all"
            :style="{
              left: `${(Number(rule.batas_bawah_aqi) / 500) * 100}%`,
              width: `${((Number(rule.batas_atas_aqi) - Number(rule.batas_bawah_aqi) + 1) / 501) * 100}%`,
              backgroundColor: getAqiColor(Math.round((Number(rule.batas_bawah_aqi) + Number(rule.batas_atas_aqi)) / 2)).bg,
              color: getAqiColor(Math.round((Number(rule.batas_bawah_aqi) + Number(rule.batas_atas_aqi)) / 2)).text,
            }"
            :title="`${rule.kategori_aqi}: ${rule.batas_bawah_aqi}–${rule.batas_atas_aqi}`"
          >
            <span class="truncate px-1">{{ rule.batas_bawah_aqi }}–{{ rule.batas_atas_aqi }}</span>
          </div>
        </div>
        <div class="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span class="text-[#54615b]">Skala Indeks AQI: 0 hingga 500</span>
          <span
            v-if="coverageGaps.length === 0"
            class="font-bold text-[#245e36]"
          >
            ✓ Seluruh rentang AQI 0–500 tercakup lengkap tanpa celah
          </span>
          <span v-else class="font-semibold text-[#b45309]">
            Rentang belum memiliki aturan: {{ coverageGaps.join(', ') }}
          </span>
        </div>
      </div>
    </section>

    <!-- Kontrol Pencarian & Mode Tampilan (Tabel / Kartu) -->
    <section class="border border-[#aeb9ae] bg-[#fafaf5] p-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <label class="flex-1 min-w-[220px] max-w-md">
          <span class="sr-only">Cari kategori rekomendasi</span>
          <input
            v-model="searchQuery"
            type="search"
            placeholder="Cari berdasarkan kategori AQI atau isi saran..."
            class="w-full border border-[#aeb9ae] bg-[#f8f8f1] px-3.5 py-2 text-xs text-[#263b3e]"
          />
        </label>

        <div class="flex items-center gap-2">
          <span class="text-xs text-[#54615b]">{{ filteredRules.length }} kategori</span>
          <div class="segmented">
            <button
              type="button"
              :class="viewMode === 'table' ? 'selected' : ''"
              @click="viewMode = 'table'"
            >
              Tabel
            </button>
            <button
              type="button"
              :class="viewMode === 'cards' ? 'selected' : ''"
              @click="viewMode = 'cards'"
            >
              Kartu
            </button>
          </div>
        </div>
      </div>

      <div
        v-if="loadError"
        class="mt-4 border border-[#9b1c1c] bg-[#faebeb] p-3 text-xs text-[#9b1c1c]"
      >
        {{ loadError }}
      </div>

      <div v-if="loading" class="mt-4 space-y-3">
        <div v-for="i in 4" :key="i" class="h-16 bg-[#e8ece3] animate-pulse" />
      </div>

      <div
        v-else-if="filteredRules.length === 0"
        class="mt-4 border border-dashed border-[#ced2c8] bg-[#f8f8f1] p-10 text-center text-sm text-[#54615b]"
      >
        Tidak ada rekomendasi kesehatan yang sesuai pencarian.
      </div>

      <!-- Mode Tabel -->
      <div v-else-if="viewMode === 'table'" class="mt-4 overflow-x-auto">
        <table class="w-full min-w-[860px] border-collapse text-left text-xs">
          <thead>
            <tr class="bg-[#edce7e] text-[11px] font-extrabold uppercase tracking-wider text-[#263b3e]">
              <th class="p-3">ID &amp; Rentang AQI</th>
              <th class="p-3">Kategori AQI</th>
              <th class="p-3">Saran Aktivitas &amp; Perlindungan</th>
              <th class="p-3">Saran Kelompok Rentan</th>
              <th class="p-3">Terakhir Diperbarui</th>
              <th class="p-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[#ced2c8] bg-[#f8f8f1]">
            <tr v-for="rule in filteredRules" :key="rule.id_rekomendasi" class="hover:bg-[#f0f2e8]/75">
              <td class="p-3 whitespace-nowrap">
                <span class="text-[10px] text-[#54615b] block">#{{ rule.id_rekomendasi }}</span>
                <span
                  class="mt-1 inline-block px-2.5 py-1 font-mono text-xs font-extrabold"
                  :style="{
                    backgroundColor: getAqiColor(Math.round((Number(rule.batas_bawah_aqi) + Number(rule.batas_atas_aqi)) / 2)).bg,
                    color: getAqiColor(Math.round((Number(rule.batas_bawah_aqi) + Number(rule.batas_atas_aqi)) / 2)).text,
                  }"
                >
                  {{ rule.batas_bawah_aqi }} – {{ rule.batas_atas_aqi }}
                </span>
              </td>
              <td class="p-3 font-bold text-sm text-[#263b3e]">
                {{ rule.kategori_aqi }}
              </td>
              <td class="p-3 max-w-xs">
                <p class="text-[#263b3e] font-medium">{{ rule.saran_aktivitas_luar }}</p>
                <p class="mt-1 text-[11px] text-[#54615b]">
                  <strong>Perlindungan:</strong> {{ rule.saran_perlindungan_diri }}
                </p>
              </td>
              <td class="p-3 max-w-xs text-[#263b3e]">
                {{ rule.saran_kelompok_rentan }}
              </td>
              <td class="p-3 whitespace-nowrap text-[11px] text-[#54615b]">
                <div>{{ formatDateTime(rule.updated_at) }}</div>
                <div v-if="rule.updated_by_nama" class="font-semibold text-[#285765]">
                  Oleh: {{ rule.updated_by_nama }}
                </div>
              </td>
              <td class="p-3">
                <div class="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    class="border border-[#aeb9ae] bg-white px-2.5 py-1 text-[11px] font-bold text-[#263b3e] cursor-pointer"
                    @click="detailRule = rule"
                  >
                    Detail
                  </button>
                  <button
                    type="button"
                    class="border border-[#285765] bg-white px-2.5 py-1 text-[11px] font-bold text-[#285765] hover:bg-[#285765] hover:text-white cursor-pointer"
                    @click="openEditModal(rule)"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    class="border border-[#b42318] bg-white px-2.5 py-1 text-[11px] font-bold text-[#b42318] hover:bg-[#b42318] hover:text-white cursor-pointer"
                    @click="deleteTarget = rule"
                  >
                    Hapus
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Mode Kartu -->
      <div v-else class="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <article
          v-for="rule in filteredRules"
          :key="rule.id_rekomendasi"
          class="flex flex-col justify-between border border-[#263b3e] bg-[#f8f8f1] p-5"
        >
          <div>
            <div class="flex items-center justify-between gap-2">
              <span
                class="px-2.5 py-1 font-mono text-xs font-extrabold"
                :style="{
                  backgroundColor: getAqiColor(Math.round((Number(rule.batas_bawah_aqi) + Number(rule.batas_atas_aqi)) / 2)).bg,
                  color: getAqiColor(Math.round((Number(rule.batas_bawah_aqi) + Number(rule.batas_atas_aqi)) / 2)).text,
                }"
              >
                AQI {{ rule.batas_bawah_aqi }} – {{ rule.batas_atas_aqi }}
              </span>
              <span class="text-[11px] font-mono text-[#54615b]">ID #{{ rule.id_rekomendasi }}</span>
            </div>
            <h3 class="mt-3 text-base font-bold text-[#263b3e]">{{ rule.kategori_aqi }}</h3>
            <dl class="mt-3 space-y-2 text-xs">
              <div>
                <dt class="font-bold text-[#285765]">Saran Aktivitas Luar:</dt>
                <dd class="text-[#263b3e]">{{ rule.saran_aktivitas_luar }}</dd>
              </div>
              <div>
                <dt class="font-bold text-[#285765]">Saran Perlindungan Diri:</dt>
                <dd class="text-[#263b3e]">{{ rule.saran_perlindungan_diri }}</dd>
              </div>
              <div>
                <dt class="font-bold text-[#285765]">Saran Kelompok Rentan:</dt>
                <dd class="text-[#263b3e]">{{ rule.saran_kelompok_rentan }}</dd>
              </div>
            </dl>
          </div>
          <div class="mt-4 flex items-center justify-between border-t border-[#ced2c8] pt-3 text-[11px] text-[#54615b]">
            <span>{{ rule.updated_by_nama || 'Admin' }} · {{ formatDateTime(rule.updated_at) }}</span>
            <div class="flex gap-2">
              <button type="button" class="font-bold text-[#285765] underline cursor-pointer" @click="openEditModal(rule)">Edit</button>
              <button type="button" class="font-bold text-[#b42318] underline cursor-pointer" @click="deleteTarget = rule">Hapus</button>
            </div>
          </div>
        </article>
      </div>
    </section>

    <!-- Modal Tambah / Edit Rekomendasi -->
    <div
      v-if="modalOpen"
      class="fixed inset-0 z-[1100] flex items-center justify-center bg-[#263b3e]/65 p-4 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      :aria-label="editingId ? 'Edit Rekomendasi Kesehatan' : 'Tambah Rekomendasi Kesehatan'"
      @click.self="!saving && (modalOpen = false)"
    >
      <form
        class="my-auto w-full max-w-2xl border border-[#263b3e] bg-[#f8f8f1] p-6 sm:p-7 shadow-[6px_6px_0_#285765] max-h-[92vh] overflow-y-auto"
        @submit.prevent="submitRule"
      >
        <div class="flex items-start justify-between gap-3 border-b border-[#ced2c8] pb-4">
          <div>
            <span class="eyebrow text-[#285765]">UC-13 / ATURAN REKOMENDASI KESEHATAN</span>
            <h2 class="mt-1 text-xl font-bold text-[#263b3e]">
              {{ editingId ? `Edit Rekomendasi #${editingId}` : 'Tambah Rekomendasi Kesehatan Baru' }}
            </h2>
          </div>
          <button type="button" class="p-1 text-[#54615b] cursor-pointer" @click="modalOpen = false">
            <AppIcon name="close" :size="18" />
          </button>
        </div>

        <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            Batas Bawah AQI (0–500) *
            <input
              v-model.number="form.batas_bawah_aqi"
              type="number"
              min="0"
              max="500"
              step="1"
              required
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-mono text-[#263b3e]"
            />
          </label>
          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            Batas Atas AQI (0–500) *
            <input
              v-model.number="form.batas_atas_aqi"
              type="number"
              min="0"
              max="500"
              step="1"
              required
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-mono text-[#263b3e]"
            />
          </label>
          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            Kategori AQI *
            <input
              v-model="form.kategori_aqi"
              required
              maxlength="40"
              placeholder="Contoh: Sangat tidak sehat"
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-normal text-[#263b3e]"
            />
          </label>
        </div>

        <div
          v-if="liveOverlapWarning"
          class="mt-3 border border-[#b45309] bg-[#fdf4db] p-2.5 text-xs font-semibold text-[#92400e]"
        >
          ⚠️ {{ liveOverlapWarning }}
        </div>

        <div class="mt-4 space-y-4">
          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            Saran Aktivitas Luar Ruangan *
            <textarea
              v-model="form.saran_aktivitas_luar"
              rows="2"
              required
              placeholder="Panduan aktivitas olahraga atau kegiatan luar ruangan..."
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-normal text-[#263b3e]"
            />
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            Saran Perlindungan Diri (Masker &amp; Ventilasi) *
            <textarea
              v-model="form.saran_perlindungan_diri"
              rows="2"
              required
              placeholder="Panduan pemakaian respirator N95/KN95, ventilasi, atau penyaring udara..."
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-normal text-[#263b3e]"
            />
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            Saran Kelompok Rentan (Anak, Lansia, Asma, Ibu Hamil) *
            <textarea
              v-model="form.saran_kelompok_rentan"
              rows="2"
              required
              placeholder="Panduan khusus pencegahan gejala bagi kelompok sensitif/rentan..."
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-normal text-[#263b3e]"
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

        <div class="mt-6 flex items-center justify-end gap-3 border-t border-[#ced2c8] pt-4">
          <button
            type="button"
            class="border border-[#aeb9ae] bg-white px-4 py-2.5 text-xs font-bold text-[#263b3e] cursor-pointer"
            :disabled="saving"
            @click="modalOpen = false"
          >
            Batal
          </button>
          <button
            type="submit"
            class="primary-button !py-2.5 !px-5 !text-xs font-bold cursor-pointer"
            :disabled="saving || Boolean(liveOverlapWarning)"
          >
            {{ saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Tambahkan Rekomendasi' }}
          </button>
        </div>
      </form>
    </div>

    <!-- Modal Detail Rekomendasi -->
    <div
      v-if="detailRule"
      class="fixed inset-0 z-[1100] flex items-center justify-center bg-[#263b3e]/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Detail Rekomendasi Kesehatan"
      @click.self="detailRule = null"
    >
      <div class="w-full max-w-xl border border-[#263b3e] bg-[#f8f8f1] p-6 shadow-[6px_6px_0_#285765]">
        <div class="flex items-start justify-between gap-3 border-b border-[#ced2c8] pb-4">
          <div>
            <span class="eyebrow text-[#285765]">DETAIL REKOMENDASI #{{ detailRule.id_rekomendasi }}</span>
            <h2 class="mt-1 text-xl font-bold text-[#263b3e]">{{ detailRule.kategori_aqi }}</h2>
            <span class="mt-1 inline-block bg-[#edce7e] px-2 py-0.5 font-mono text-xs font-bold text-[#263b3e]">
              Rentang AQI: {{ detailRule.batas_bawah_aqi }} – {{ detailRule.batas_atas_aqi }}
            </span>
          </div>
          <button type="button" class="p-1 text-[#54615b] cursor-pointer" @click="detailRule = null">
            <AppIcon name="close" :size="18" />
          </button>
        </div>

        <div class="mt-4 space-y-3 text-sm">
          <div class="border border-[#ced2c8] bg-[#fafaf5] p-3.5">
            <strong class="block text-xs uppercase tracking-wider text-[#285765]">Saran Aktivitas Luar</strong>
            <p class="mt-1 text-[#263b3e]">{{ detailRule.saran_aktivitas_luar }}</p>
          </div>
          <div class="border border-[#ced2c8] bg-[#fafaf5] p-3.5">
            <strong class="block text-xs uppercase tracking-wider text-[#285765]">Saran Perlindungan Diri</strong>
            <p class="mt-1 text-[#263b3e]">{{ detailRule.saran_perlindungan_diri }}</p>
          </div>
          <div class="border border-[#ced2c8] bg-[#fafaf5] p-3.5">
            <strong class="block text-xs uppercase tracking-wider text-[#285765]">Saran Kelompok Rentan</strong>
            <p class="mt-1 text-[#263b3e]">{{ detailRule.saran_kelompok_rentan }}</p>
          </div>
        </div>

        <div class="mt-4 text-xs text-[#54615b]">
          Diperbarui oleh: <strong class="text-[#263b3e]">{{ detailRule.updated_by_nama || detailRule.updated_by || 'Admin PoluSee' }}</strong>
          pada {{ formatDateTime(detailRule.updated_at) }}
        </div>

        <div class="mt-5 flex justify-end gap-2 border-t border-[#ced2c8] pt-4">
          <button
            type="button"
            class="border border-[#285765] bg-white px-4 py-2 text-xs font-bold text-[#285765] cursor-pointer"
            @click="
              const r = detailRule;
              detailRule = null;
              openEditModal(r);
            "
          >
            Edit Rekomendasi
          </button>
          <button
            type="button"
            class="primary-button !py-2 !px-4 !text-xs font-bold cursor-pointer"
            @click="detailRule = null"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>

    <!-- Konfirmasi Hapus Rekomendasi -->
    <AdminConfirmDialog
      :open="Boolean(deleteTarget)"
      eyebrow="KONFIRMASI HAPUS REKOMENDASI"
      title="Hapus Rekomendasi Kesehatan?"
      :message="
        deleteTarget
          ? `Anda akan menghapus aturan rekomendasi kategori &quot;${deleteTarget.kategori_aqi}&quot; (Rentang AQI ${deleteTarget.batas_bawah_aqi}–${deleteTarget.batas_atas_aqi}). Pastikan rentang AQI tersebut tetap memiliki panduan pengganti.`
          : ''
      "
      confirm-label="Ya, Hapus Rekomendasi"
      danger
      :loading="deleting"
      @cancel="deleteTarget = null"
      @confirm="confirmDeleteRule"
    />
  </div>
</template>

