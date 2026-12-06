<script setup>
/**
 * ============================================================================
 * VIEW B: MONITORING & INPUT DATA AQI (UC-12 / FR-12)
 * File: src/features/admin/views/AdminAqiMonitorView.vue
 * Membedakan data Sensor Eksternal (IQAir API) dengan Input Manual Admin,
 * mendukung CRUD penuh, pencarian lokasi, filter kategori & periode, serta sort.
 * ============================================================================
 */
import { ref, reactive, computed, onMounted, onBeforeUnmount } from 'vue';
import AppIcon from '../../../components/common/AppIcon.vue';
import OpenStreetMapCanvas from '../../../components/common/OpenStreetMapCanvas.vue';
import AdminConfirmDialog from '../components/AdminConfirmDialog.vue';
import { getAqiCategory, getAqiColor } from '../../aqi/aqiData';
import { CITY_COORDINATES } from '../../map/stationsData';
import {
  fetchAdminAqiList,
  fetchAdminLiveAqi,
  createAdminAqi,
  updateAdminAqi,
  deleteAdminAqi,
} from '../adminApi';

const emit = defineEmits(['notify', 'data-changed']);

const AQI_CATEGORIES = [
  'Baik',
  'Sedang',
  'Tidak sehat bagi kelompok sensitif',
  'Tidak sehat',
  'Sangat tidak sehat',
  'Berbahaya',
];

const items = ref([]);
const totalItems = ref(0);
const loading = ref(false);
const loadError = ref('');

// Filter, Search & Sort State
const filters = reactive({
  search: '',
  kategori: 'SEMUA',
  sumber: 'SEMUA',
  dari: '',
  sampai: '',
  sortBy: 'waktu_ukur',
  sortDir: 'desc',
});

// External Live API Monitor State
const liveCity = ref('Samarinda');
const liveData = ref(null);
const loadingLive = ref(false);
const liveError = ref('');
const syncingLive = ref(false);

let searchDebounceTimer = null;
let listRequestSeq = 0;

const quotaInfo = computed(() => liveData.value?.quota || null);

const quotaStatusBadge = computed(() => {
  const q = quotaInfo.value;
  if (!q) {
    return {
      text: 'MEMERIKSA STATUS API...',
      cls: 'bg-[#1d424e] text-[#e1ecee] border-[#f8f8f1]/30',
    };
  }
  if (q.exhausted || q.state === 'API_KEY_INVALID') {
    return {
      text: q.status_label?.toUpperCase() || 'KUOTA HABIS',
      cls: 'bg-[#b42318] text-white border-[#fca5a5]',
    };
  }
  if (q.state === 'RATE_LIMITED_MINUTE' && q.in_cooldown) {
    return {
      text: `LIMIT MENIT · COOLDOWN ${q.cooldown_remaining_sec}D`,
      cls: 'bg-[#b45309] text-white border-[#fcd34d]',
    };
  }
  if (q.state === 'LOW_QUOTA') {
    return {
      text: 'KUOTA MENIPIS',
      cls: 'bg-[#d97706] text-white border-[#fde68a]',
    };
  }
  if (q.state === 'ACTIVE') {
    return {
      text: 'AKTIF · KUOTA TERSEDIA',
      cls: 'bg-[#1f6f43] text-white border-[#86efac]',
    };
  }
  if (q.state === 'DISABLED') {
    return {
      text: 'IQAIR DINONAKTIFKAN',
      cls: 'bg-[#475569] text-white border-[#cbd5e1]',
    };
  }
  return {
    text: (q.status_label || 'BELUM DICEK').toUpperCase(),
    cls: 'bg-[#1d424e] text-[#edce7e] border-[#edce7e]/40',
  };
});

const quotaBarColor = computed(() => {
  const q = quotaInfo.value;
  if (!q || q.exhausted) return '#ef4444';
  if (q.percent_remaining != null && q.percent_remaining <= 10) return '#f59e0b';
  if (q.percent_remaining != null && q.percent_remaining <= 30) return '#edce7e';
  return '#4ade80';
});

// Modal Tambah / Edit State
const formModalOpen = ref(false);
const editingId = ref(null);
const savingForm = ref(false);
const formError = ref('');

function toLocalDatetimeInput(isoStr) {
  const d = isoStr ? new Date(isoStr) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const form = reactive({
  nama_lokasi: 'Samarinda',
  latitude: -0.5022,
  longitude: 117.1536,
  nilai_aqi: 75,
  kategori_level: 'Sedang',
  pm25: 23.8,
  pm10: 32.0,
  co: 825,
  o3: 28,
  waktu_ukur: toLocalDatetimeInput(),
  sumber_data: 'ADMIN_INPUT',
  autoCategory: true,
});

// Detail Modal State
const detailItem = ref(null);

// Delete Confirmation State
const deleteTarget = ref(null);
const deleting = ref(false);

const presetCities = computed(() => Object.keys(CITY_COORDINATES));

const expectedCategoryForForm = computed(() => {
  const n = Number(form.nilai_aqi);
  if (!Number.isFinite(n)) return 'Baik';
  return getAqiCategory(Math.max(0, Math.min(500, Math.round(n))));
});

function onAqiInputChanged() {
  if (form.autoCategory) {
    form.kategori_level = expectedCategoryForForm.value;
  }
}

function applyCityPreset(cityName) {
  const c = CITY_COORDINATES[cityName];
  if (!c) return;
  form.nama_lokasi = cityName;
  form.latitude = Number(c.lat.toFixed(6));
  form.longitude = Number(c.lon.toFixed(6));
}

async function loadAqiList() {
  const currentSeq = ++listRequestSeq;
  loading.value = true;
  loadError.value = '';
  try {
    const res = await fetchAdminAqiList({
      search: filters.search,
      kategori: filters.kategori === 'SEMUA' ? '' : filters.kategori,
      sumber: filters.sumber === 'SEMUA' ? '' : filters.sumber,
      dari: filters.dari,
      sampai: filters.sampai,
      sortBy: filters.sortBy,
      sortDir: filters.sortDir,
      limit: 150,
    });
    if (currentSeq !== listRequestSeq) return;
    const result = res?.data ?? res;
    const list = Array.isArray(result)
      ? result
      : result?.items ?? result?.list_data_aqi ?? [];
    items.value = list;
    totalItems.value = Number(result?.total ?? list.length);
  } catch (err) {
    if (currentSeq !== listRequestSeq) return;
    loadError.value = err.message || 'Gagal memuat daftar pengukuran AQI dari database.';
  } finally {
    if (currentSeq === listRequestSeq) {
      loading.value = false;
    }
  }
}

function handleSearchInput() {
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    loadAqiList();
  }, 300);
}

async function loadLiveExternalSensor(forceRefresh = false) {
  loadingLive.value = true;
  liveError.value = '';
  try {
    const res = await fetchAdminLiveAqi(liveCity.value, { refresh: forceRefresh });
    liveData.value = res?.data ?? res ?? null;
  } catch (err) {
    liveError.value = err.message || 'Gagal memuat status sensor eksternal.';
    emit('notify', {
      type: 'error',
      title: 'Sensor Eksternal',
      message: err.message || 'Gagal memuat status sensor eksternal.',
    });
  } finally {
    loadingLive.value = false;
  }
}

async function syncExternalToDatabase() {
  if (!liveData.value) return;
  syncingLive.value = true;
  try {
    const payload = {
      nama_lokasi: liveData.value.lokasi || liveCity.value,
      latitude: Number(liveData.value.latitude ?? -0.5022),
      longitude: Number(liveData.value.longitude ?? 117.1536),
      nilai_aqi: Number(liveData.value.nilai_aqi ?? 0),
      kategori_level: getAqiCategory(Number(liveData.value.nilai_aqi ?? 0)),
      pm25: Number(liveData.value.pm25 ?? 0),
      pm10: Number(liveData.value.pm10 ?? 0),
      co: Number(liveData.value.co ?? 0),
      o3: Number(liveData.value.o3 ?? 0),
      waktu_ukur: liveData.value.terakhir_disinkronkan || new Date().toISOString(),
      sumber_data: 'EXTERNAL_API',
    };
    await createAdminAqi(payload);
    emit('notify', {
      type: 'success',
      title: 'Sinkronisasi Berhasil',
      message: `Data sensor eksternal ${payload.nama_lokasi} (AQI ${payload.nilai_aqi}) tersimpan sebagai EXTERNAL_API.`,
    });
    await loadAqiList();
    emit('data-changed');
  } catch (err) {
    emit('notify', {
      type: 'error',
      title: 'Gagal Sinkronisasi',
      message: err.message || 'Gagal menyimpan snapshot sensor eksternal.',
    });
  } finally {
    syncingLive.value = false;
  }
}

function resetFilters() {
  filters.search = '';
  filters.kategori = 'SEMUA';
  filters.sumber = 'SEMUA';
  filters.dari = '';
  filters.sampai = '';
  filters.sortBy = 'waktu_ukur';
  filters.sortDir = 'desc';
  loadAqiList();
}

function openCreateModal() {
  editingId.value = null;
  formError.value = '';
  Object.assign(form, {
    nama_lokasi: 'Samarinda',
    latitude: -0.5022,
    longitude: 117.1536,
    nilai_aqi: 75,
    kategori_level: 'Sedang',
    pm25: 23.8,
    pm10: 32.0,
    co: 825,
    o3: 28,
    waktu_ukur: toLocalDatetimeInput(),
    sumber_data: 'ADMIN_INPUT',
    autoCategory: true,
  });
  formModalOpen.value = true;
}

function openEditModal(row) {
  editingId.value = row.id_aqi;
  formError.value = '';
  Object.assign(form, {
    nama_lokasi: row.nama_lokasi || '',
    latitude: Number(row.latitude ?? 0),
    longitude: Number(row.longitude ?? 0),
    nilai_aqi: Number(row.nilai_aqi ?? 0),
    kategori_level: row.kategori_level || getAqiCategory(Number(row.nilai_aqi ?? 0)),
    pm25: Number(row.pm25 ?? 0),
    pm10: Number(row.pm10 ?? 0),
    co: Number(row.co ?? 0),
    o3: Number(row.o3 ?? 0),
    waktu_ukur: toLocalDatetimeInput(row.waktu_ukur),
    sumber_data: row.sumber_data || 'ADMIN_INPUT',
    autoCategory: true,
  });
  formModalOpen.value = true;
}

function validateFormClient() {
  if (!form.nama_lokasi.trim()) {
    return 'Nama lokasi wajib diisi.';
  }
  const aqiNum = Number(form.nilai_aqi);
  if (!Number.isFinite(aqiNum) || !Number.isInteger(aqiNum) || aqiNum < 0 || aqiNum > 500) {
    return 'Nilai AQI harus berupa bilangan bulat dalam rentang 0–500.';
  }
  const lat = Number(form.latitude);
  const lon = Number(form.longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return 'Latitude harus berada pada rentang -90 hingga 90.';
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    return 'Longitude harus berada pada rentang -180 hingga 180.';
  }
  for (const [key, label] of [
    ['pm25', 'PM2.5'],
    ['pm10', 'PM10'],
    ['co', 'CO'],
    ['o3', 'O3'],
  ]) {
    const val = Number(form[key]);
    if (!Number.isFinite(val) || val < 0) {
      return `Nilai polutan ${label} harus berupa angka >= 0.`;
    }
  }
  const expectedCat = getAqiCategory(aqiNum);
  if (form.kategori_level.trim().toLowerCase() !== expectedCat.toLowerCase()) {
    return `Kategori "${form.kategori_level}" tidak sesuai dengan nilai AQI ${aqiNum} (seharusnya "${expectedCat}").`;
  }
  if (!form.waktu_ukur || Number.isNaN(new Date(form.waktu_ukur).getTime())) {
    return 'Waktu pengukuran wajib diisi dengan format yang valid.';
  }
  return '';
}

async function submitForm() {
  const validationMsg = validateFormClient();
  if (validationMsg) {
    formError.value = validationMsg;
    return;
  }

  savingForm.value = true;
  formError.value = '';
  const payload = {
    nama_lokasi: form.nama_lokasi.trim(),
    latitude: Number(form.latitude),
    longitude: Number(form.longitude),
    nilai_aqi: Number(form.nilai_aqi),
    kategori_level: form.kategori_level,
    pm25: Number(form.pm25),
    pm10: Number(form.pm10),
    co: Number(form.co),
    o3: Number(form.o3),
    waktu_ukur: new Date(form.waktu_ukur).toISOString(),
    sumber_data: editingId.value ? form.sumber_data : 'ADMIN_INPUT',
  };

  try {
    if (editingId.value) {
      await updateAdminAqi(editingId.value, payload);
      emit('notify', {
        type: 'success',
        title: 'Data AQI Diperbarui',
        message: `Pengukuran AQI #${editingId.value} (${payload.nama_lokasi}) berhasil diperbarui.`,
      });
    } else {
      await createAdminAqi(payload);
      emit('notify', {
        type: 'success',
        title: 'Data AQI Ditambahkan',
        message: `Pengukuran AQI lokasi ${payload.nama_lokasi} (AQI ${payload.nilai_aqi}) berhasil disimpan.`,
      });
    }
    formModalOpen.value = false;
    await loadAqiList();
    emit('data-changed');
  } catch (err) {
    formError.value = err.message || 'Gagal menyimpan data AQI ke database.';
  } finally {
    savingForm.value = false;
  }
}

async function confirmDeleteAqi() {
  if (!deleteTarget.value) return;
  deleting.value = true;
  try {
    await deleteAdminAqi(deleteTarget.value.id_aqi);
    emit('notify', {
      type: 'success',
      title: 'Data AQI Dihapus',
      message: `Data pengukuran AQI lokasi "${deleteTarget.value.nama_lokasi}" berhasil dihapus.`,
    });
    deleteTarget.value = null;
    await loadAqiList();
    emit('data-changed');
  } catch (err) {
    emit('notify', {
      type: 'error',
      title: 'Gagal Menghapus',
      message: err.message || 'Gagal menghapus data AQI.',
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

onMounted(async () => {
  await Promise.all([loadAqiList(), loadLiveExternalSensor(false)]);
});

onBeforeUnmount(() => {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = null;
  }
});
</script>

<template>
  <div class="space-y-6">
    <!-- Panel Integrasi Layanan Eksternal AQI (IQAir API) vs Data Input Admin -->
    <section class="border border-[#263b3e] bg-[#285765] p-5 sm:p-6 text-[#f8f8f1] shadow-[4px_4px_0_#edce7e]">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="inline-flex items-center gap-2 bg-[#edce7e] px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#263b3e]">
              INTEGRASI SENSOR EKSTERNAL · IQAIR LIVE API
            </span>
            <span
              :class="[
                'inline-flex items-center gap-1.5 border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider',
                quotaStatusBadge.cls,
              ]"
            >
              {{ quotaStatusBadge.text }}
            </span>
          </div>
          <h2 class="mt-2 text-xl font-bold text-[#f8f8f1]">
            Pemantauan Sensor Udara Eksternal &amp; Kalibrasi Basis Data
          </h2>
          <p class="mt-1 text-xs sm:text-sm text-[#e1ecee] max-w-2xl">
            Data live dari layanan eksternal (IQAir AirVisual) tetap berjalan untuk pemantauan real-time dan ditandai sebagai
            <strong class="text-[#edce7e]">EXTERNAL_API</strong>, terpisah dari data pengukuran manual Admin (<strong class="text-[#edce7e]">ADMIN_INPUT</strong>).
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          <select
            v-model="liveCity"
            aria-label="Pilih kota sensor eksternal"
            class="border border-[#f8f8f1]/40 bg-[#1d424e] px-3 py-2 text-xs font-semibold text-[#f8f8f1]"
            @change="loadLiveExternalSensor(false)"
          >
            <option v-for="c in presetCities" :key="c" :value="c">{{ c }}</option>
          </select>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 border border-[#f8f8f1]/50 bg-transparent px-3.5 py-2 text-xs font-bold text-[#f8f8f1] hover:bg-[#f8f8f1]/15 cursor-pointer"
            :disabled="loadingLive"
            title="Paksa pengecekan langsung ke IQAir API untuk melihat angka & sisa kuota terbaru"
            @click="loadLiveExternalSensor(true)"
          >
            <AppIcon name="refresh" :size="14" />
            <span>{{ loadingLive ? 'Memeriksa...' : 'Cek Sensor & Kuota' }}</span>
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 bg-[#edce7e] px-3.5 py-2 text-xs font-extrabold text-[#263b3e] hover:bg-[#f5dc98] cursor-pointer"
            :disabled="syncingLive || !liveData"
            @click="syncExternalToDatabase"
          >
            <AppIcon name="plus" :size="14" />
            <span>{{ syncingLive ? 'Menyimpan...' : 'Simpan Snapshot ke DB' }}</span>
          </button>
        </div>
      </div>

      <!-- Error Live Sensor -->
      <div
        v-if="liveError"
        class="mt-4 flex items-center gap-2 border border-[#fca5a5] bg-[#7f1d1d]/85 px-3.5 py-2.5 text-xs text-white"
        role="alert"
      >
        <AppIcon name="alert" :size="15" />
        <span>{{ liveError }}</span>
      </div>

      <!-- Banner Peringatan Jika Kuota Habis / Limit Menit / Mode Fallback -->
      <div
        v-else-if="liveData && (quotaInfo?.exhausted || quotaInfo?.in_cooldown || liveData.source !== 'IQAIR_LIVE_API')"
        :class="[
          'mt-4 flex flex-wrap items-center justify-between gap-2 border px-3.5 py-2.5 text-xs',
          quotaInfo?.exhausted || quotaInfo?.state === 'API_KEY_INVALID'
            ? 'border-[#fca5a5] bg-[#7f1d1d]/90 text-white'
            : 'border-[#edce7e] bg-[#17353f] text-[#fef3c7]',
        ]"
        role="status"
      >
        <div class="flex items-center gap-2">
          <AppIcon name="alert" :size="15" />
          <span>
            <strong>{{ liveData.status_sinkronisasi }}:</strong>
            {{
              quotaInfo?.last_error_message ||
              (liveData.source === 'DATABASE_LAST_VERIFIED'
                ? 'Menampilkan catatan terverifikasi terakhir dari database riwayat_aqi_log.'
                : 'Menampilkan data fallback terkalibrasi.')
            }}
          </span>
        </div>
        <span v-if="quotaInfo?.last_error_code" class="font-mono text-[10px] opacity-90">
          kode: {{ quotaInfo.last_error_code }}
        </span>
      </div>

      <!-- Status Kuota API IQAir (Real-Time dari Header x-ratelimit-*) -->
      <div
        v-if="quotaInfo"
        class="mt-4 border border-[#f8f8f1]/20 bg-[#17353f] p-3.5 text-xs"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-[10px] font-extrabold uppercase tracking-wider text-[#b7cfd3]">
              KUOTA API IQAIR:
            </span>
            <strong
              v-if="quotaInfo.limit != null && quotaInfo.remaining != null"
              class="font-mono text-sm text-[#edce7e]"
            >
              {{ quotaInfo.remaining.toLocaleString('id-ID') }} / {{ quotaInfo.limit.toLocaleString('id-ID') }} tersisa
            </strong>
            <strong v-else class="text-white">
              {{ quotaInfo.status_label }}
            </strong>
            <span
              v-if="quotaInfo.percent_remaining != null"
              class="text-[11px] text-[#d3e4e7]"
            >
              ({{ quotaInfo.percent_remaining }}% · terpakai {{ (quotaInfo.used ?? 0).toLocaleString('id-ID') }})
            </span>
          </div>
          <div class="text-[11px] text-[#b7cfd3]">
            <span v-if="quotaInfo.exhausted" class="font-bold text-[#fca5a5]">
              Kuota API sudah habis / tidak dapat dipakai
            </span>
            <span v-else-if="quotaInfo.in_cooldown" class="font-bold text-[#fde68a]">
              Jeda otomatis limit menit ({{ quotaInfo.cooldown_remaining_sec }} detik lagi)
            </span>
            <span v-else-if="quotaInfo.last_checked_at">
              Dicek: {{ formatDateTime(quotaInfo.last_checked_at) }}
            </span>
            <span v-else>
              Klik "Cek Sensor &amp; Kuota" untuk membaca sisa kuota terbaru
            </span>
          </div>
        </div>
        <div
          v-if="quotaInfo.limit != null && quotaInfo.remaining != null"
          class="mt-2 h-1.5 w-full bg-[#285765] overflow-hidden"
        >
          <div
            class="h-full transition-all duration-300"
            :style="{
              width: `${Math.min(100, Math.max(0, quotaInfo.percent_remaining ?? 0))}%`,
              backgroundColor: quotaBarColor,
            }"
          />
        </div>
      </div>

      <!-- Loading Skeleton Live Sensor -->
      <div
        v-if="loadingLive && !liveData"
        class="mt-4 grid grid-cols-2 gap-3 border-t border-[#f8f8f1]/20 pt-4 sm:grid-cols-5"
      >
        <div v-for="i in 5" :key="i" class="h-18 bg-[#1d424e] animate-pulse" />
      </div>

      <div
        v-else-if="liveData"
        class="mt-4 grid grid-cols-2 gap-3 border-t border-[#f8f8f1]/20 pt-4 sm:grid-cols-5 text-xs"
      >
        <div class="bg-[#1d424e] p-3">
          <span class="text-[10px] uppercase tracking-wider text-[#b7cfd3]">Lokasi Sensor</span>
          <strong class="mt-1 block text-sm text-white">{{ liveData.lokasi }}</strong>
          <small class="text-[#b7cfd3]">{{ liveData.source }}</small>
        </div>
        <div class="bg-[#1d424e] p-3">
          <span class="text-[10px] uppercase tracking-wider text-[#b7cfd3]">Indeks US AQI</span>
          <strong class="mt-1 block text-lg font-extrabold text-[#edce7e]">{{ liveData.nilai_aqi }}</strong>
          <small class="text-[#b7cfd3]">{{ liveData.kategori }}</small>
        </div>
        <div class="bg-[#1d424e] p-3">
          <span class="text-[10px] uppercase tracking-wider text-[#b7cfd3]">PM2.5 / PM10</span>
          <strong class="mt-1 block text-sm text-white">{{ liveData.pm25 }} / {{ liveData.pm10 }} µg/m³</strong>
          <small class="text-[#b7cfd3]">Partikulat halus</small>
        </div>
        <div class="bg-[#1d424e] p-3">
          <span class="text-[10px] uppercase tracking-wider text-[#b7cfd3]">CO / O3</span>
          <strong class="mt-1 block text-sm text-white">{{ liveData.co ?? 0 }} / {{ liveData.o3 ?? 0 }}</strong>
          <small class="text-[#b7cfd3]">Gas atmosferik</small>
        </div>
        <div class="bg-[#1d424e] p-3 col-span-2 sm:col-span-1">
          <span class="text-[10px] uppercase tracking-wider text-[#b7cfd3]">Respons API</span>
          <strong class="mt-1 block text-sm text-white">{{ liveData.latency_ms }} ms</strong>
          <small class="text-[#b7cfd3]">{{ formatDateTime(liveData.terakhir_disinkronkan) }}</small>
        </div>
      </div>
    </section>

    <!-- Toolbar Pencarian, Filter Kategori, Sumber, Periode, Urutan & Tombol Tambah -->
    <section class="border border-[#aeb9ae] bg-[#fafaf5] p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#ced2c8] pb-4">
        <div>
          <span class="eyebrow">BASIS DATA PENGUKURAN UDARA (TABEL DATA_AQI)</span>
          <h2 class="mt-1 text-lg font-bold text-[#263b3e]">
            Daftar Pengukuran Kualitas Udara ({{ totalItems }} Data)
          </h2>
        </div>
        <button
          type="button"
          class="primary-button !py-2.5 !px-4 !text-xs font-bold cursor-pointer"
          @click="openCreateModal"
        >
          <AppIcon name="plus" :size="15" />
          <span>Tambah Data AQI Manual</span>
        </button>
      </div>

      <form
        class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6"
        @submit.prevent="loadAqiList"
      >
        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e] lg:col-span-2">
          Cari Nama Lokasi
          <div class="relative flex items-center">
            <input
              v-model="filters.search"
              type="search"
              placeholder="Contoh: Samarinda, Jakarta..."
              class="w-full border border-[#aeb9ae] bg-[#f8f8f1] px-3 py-2 text-xs text-[#263b3e]"
              @input="handleSearchInput"
            />
          </div>
        </label>

        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e]">
          Kategori AQI
          <select
            v-model="filters.kategori"
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-2.5 py-2 text-xs text-[#263b3e]"
            @change="loadAqiList"
          >
            <option value="SEMUA">Semua Kategori</option>
            <option v-for="cat in AQI_CATEGORIES" :key="cat" :value="cat">{{ cat }}</option>
          </select>
        </label>

        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e]">
          Sumber Data
          <select
            v-model="filters.sumber"
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-2.5 py-2 text-xs text-[#263b3e]"
            @change="loadAqiList"
          >
            <option value="SEMUA">Semua Sumber</option>
            <option value="ADMIN_INPUT">Input Admin</option>
            <option value="EXTERNAL_API">Sensor Eksternal</option>
          </select>
        </label>

        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e]">
          Urutkan Berdasarkan
          <select
            v-model="filters.sortBy"
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-2.5 py-2 text-xs text-[#263b3e]"
            @change="loadAqiList"
          >
            <option value="waktu_ukur">Waktu Pengukuran</option>
            <option value="nilai_aqi">Nilai AQI</option>
          </select>
        </label>

        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e]">
          Arah Urutan
          <select
            v-model="filters.sortDir"
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-2.5 py-2 text-xs text-[#263b3e]"
            @change="loadAqiList"
          >
            <option value="desc">Terbaru / Tertinggi</option>
            <option value="asc">Terlama / Terendah</option>
          </select>
        </label>

        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e] sm:col-span-1 lg:col-span-2">
          Periode Dari Tanggal
          <input
            v-model="filters.dari"
            type="date"
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-2.5 py-2 text-xs text-[#263b3e]"
            @change="loadAqiList"
          />
        </label>

        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e] sm:col-span-1 lg:col-span-2">
          Sampai Tanggal
          <input
            v-model="filters.sampai"
            type="date"
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-2.5 py-2 text-xs text-[#263b3e]"
            @change="loadAqiList"
          />
        </label>

        <div class="flex items-end gap-2 lg:col-span-2">
          <button
            type="button"
            class="border border-[#aeb9ae] bg-white px-3.5 py-2 text-xs font-bold text-[#285765] hover:border-[#285765] cursor-pointer"
            @click="resetFilters"
          >
            Reset Filter
          </button>
        </div>
      </form>

      <!-- Error State -->
      <div
        v-if="loadError"
        class="mt-4 border border-[#9b1c1c] bg-[#faebeb] p-3.5 text-xs text-[#9b1c1c]"
        role="alert"
      >
        {{ loadError }}
      </div>

      <!-- Loading State -->
      <div v-if="loading" class="mt-4 space-y-2">
        <div v-for="i in 4" :key="i" class="h-12 bg-[#e8ece3] animate-pulse" />
      </div>

      <!-- Empty State -->
      <div
        v-else-if="items.length === 0"
        class="mt-4 border border-dashed border-[#ced2c8] bg-[#f8f8f1] p-10 text-center"
      >
        <p class="text-sm font-bold text-[#263b3e]">Tidak ada data pengukuran AQI yang cocok.</p>
        <p class="mt-1 text-xs text-[#54615b]">
          Ubah filter pencarian atau tambahkan pengukuran baru ke basis data.
        </p>
      </div>

      <!-- Data Table -->
      <div v-else class="mt-4 overflow-x-auto">
        <table class="w-full min-w-[880px] border-collapse text-left text-xs">
          <thead>
            <tr class="bg-[#edce7e] text-[11px] font-extrabold uppercase tracking-wider text-[#263b3e]">
              <th class="p-3">Lokasi &amp; Koordinat</th>
              <th class="p-3">Nilai AQI &amp; Kategori</th>
              <th class="p-3">Polutan (PM2.5 / PM10 / CO / O3)</th>
              <th class="p-3">Sumber</th>
              <th class="p-3">Waktu Pengukuran</th>
              <th class="p-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[#ced2c8] bg-[#f8f8f1]">
            <tr v-for="row in items" :key="row.id_aqi" class="hover:bg-[#f0f2e8]/75">
              <td class="p-3">
                <strong class="block text-sm text-[#263b3e]">{{ row.nama_lokasi }}</strong>
                <span class="font-mono text-[11px] text-[#54615b]">
                  {{ Number(row.latitude).toFixed(4) }}, {{ Number(row.longitude).toFixed(4) }}
                </span>
              </td>
              <td class="p-3">
                <div class="flex items-center gap-2">
                  <span
                    class="inline-flex min-w-[44px] items-center justify-center px-2 py-1 text-xs font-extrabold"
                    :style="{
                      backgroundColor: getAqiColor(row.nilai_aqi).bg,
                      color: getAqiColor(row.nilai_aqi).text,
                    }"
                  >
                    {{ row.nilai_aqi }}
                  </span>
                  <span class="font-semibold text-[#263b3e]">{{ row.kategori_level }}</span>
                </div>
              </td>
              <td class="p-3 font-mono text-[11px] text-[#263b3e]">
                <div>PM2.5: <strong>{{ row.pm25 }}</strong> · PM10: <strong>{{ row.pm10 }}</strong></div>
                <div class="text-[#54615b]">CO: {{ row.co ?? 0 }} · O3: {{ row.o3 ?? 0 }}</div>
              </td>
              <td class="p-3">
                <span
                  :class="[
                    'inline-block border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                    row.sumber_data === 'EXTERNAL_API'
                      ? 'border-[#285765]/40 bg-[#e3eef2] text-[#285765]'
                      : 'border-[#263b3e]/30 bg-[#edce7e]/45 text-[#263b3e]',
                  ]"
                >
                  {{ row.sumber_data === 'EXTERNAL_API' ? 'EXTERNAL API' : 'INPUT ADMIN' }}
                </span>
                <small v-if="row.admin_penanggung_jawab" class="mt-0.5 block text-[10px] text-[#54615b]">
                  Oleh: {{ row.admin_penanggung_jawab }}
                </small>
              </td>
              <td class="p-3 whitespace-nowrap text-[#54615b]">
                {{ formatDateTime(row.waktu_ukur) }}
              </td>
              <td class="p-3">
                <div class="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    class="border border-[#aeb9ae] bg-white px-2.5 py-1 text-[11px] font-bold text-[#263b3e] hover:border-[#285765] cursor-pointer"
                    @click="detailItem = row"
                  >
                    Detail
                  </button>
                  <button
                    type="button"
                    class="border border-[#285765] bg-white px-2.5 py-1 text-[11px] font-bold text-[#285765] hover:bg-[#285765] hover:text-white cursor-pointer"
                    @click="openEditModal(row)"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    class="border border-[#b42318] bg-white px-2.5 py-1 text-[11px] font-bold text-[#b42318] hover:bg-[#b42318] hover:text-white cursor-pointer"
                    @click="deleteTarget = row"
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

    <!-- Modal Tambah / Edit Data AQI -->
    <div
      v-if="formModalOpen"
      class="fixed inset-0 z-[1100] flex items-center justify-center bg-[#263b3e]/65 p-4 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      :aria-label="editingId ? 'Edit Data Pengukuran AQI' : 'Tambah Data Pengukuran AQI'"
      @click.self="!savingForm && (formModalOpen = false)"
    >
      <form
        class="my-auto w-full max-w-2xl border border-[#263b3e] bg-[#f8f8f1] p-6 sm:p-7 shadow-[6px_6px_0_#285765] max-h-[92vh] overflow-y-auto"
        @submit.prevent="submitForm"
      >
        <div class="flex items-start justify-between gap-3 border-b border-[#ced2c8] pb-4">
          <div>
            <span class="eyebrow text-[#285765]">UC-12 / PENGUKURAN KUALITAS UDARA</span>
            <h2 class="mt-1 text-xl font-bold text-[#263b3e]">
              {{ editingId ? `Edit Data AQI #${editingId}` : 'Tambah Pengukuran Data AQI Baru' }}
            </h2>
          </div>
          <button
            type="button"
            class="p-1 text-[#54615b] hover:text-[#263b3e] cursor-pointer"
            @click="formModalOpen = false"
          >
            <AppIcon name="close" :size="18" />
          </button>
        </div>

        <!-- Preset Kota Cepat -->
        <div class="mt-4 flex flex-wrap items-center gap-2 border border-[#ced2c8] bg-[#f0f2e8] p-3 text-xs">
          <span class="font-bold text-[#285765]">Isi koordinat cepat:</span>
          <button
            v-for="c in ['Samarinda', 'Balikpapan', 'Jakarta', 'Bandung', 'Surabaya', 'Yogyakarta']"
            :key="c"
            type="button"
            class="border border-[#aeb9ae] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#263b3e] hover:border-[#285765] hover:bg-[#edce7e]/40 cursor-pointer"
            @click="applyCityPreset(c)"
          >
            {{ c }}
          </button>
        </div>

        <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e] sm:col-span-2">
            Nama Lokasi *
            <input
              v-model="form.nama_lokasi"
              required
              maxlength="100"
              placeholder="Contoh: Samarinda Ulu / Samarinda"
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-normal text-[#263b3e]"
            />
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            Latitude (-90 s/d 90) *
            <input
              v-model.number="form.latitude"
              type="number"
              step="any"
              min="-90"
              max="90"
              required
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-mono font-normal text-[#263b3e]"
            />
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            Longitude (-180 s/d 180) *
            <input
              v-model.number="form.longitude"
              type="number"
              step="any"
              min="-180"
              max="180"
              required
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-mono font-normal text-[#263b3e]"
            />
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            Nilai AQI (0 – 500) *
            <input
              v-model.number="form.nilai_aqi"
              type="number"
              min="0"
              max="500"
              step="1"
              required
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-bold text-[#263b3e]"
              @input="onAqiInputChanged"
            />
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            <span class="flex items-center justify-between">
              <span>Kategori Kualitas Udara *</span>
              <span class="text-[10px] font-normal text-[#285765]">Sesuai AQI: {{ expectedCategoryForForm }}</span>
            </span>
            <select
              v-model="form.kategori_level"
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-normal text-[#263b3e]"
              @change="form.autoCategory = (form.kategori_level === expectedCategoryForForm)"
            >
              <option v-for="cat in AQI_CATEGORIES" :key="cat" :value="cat">{{ cat }}</option>
            </select>
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            PM2.5 (µg/m³) *
            <input
              v-model.number="form.pm25"
              type="number"
              step="0.01"
              min="0"
              required
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-mono font-normal text-[#263b3e]"
            />
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            PM10 (µg/m³) *
            <input
              v-model.number="form.pm10"
              type="number"
              step="0.01"
              min="0"
              required
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-mono font-normal text-[#263b3e]"
            />
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            CO (µg/m³)
            <input
              v-model.number="form.co"
              type="number"
              step="0.01"
              min="0"
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-mono font-normal text-[#263b3e]"
            />
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
            O3 (µg/m³)
            <input
              v-model.number="form.o3"
              type="number"
              step="0.01"
              min="0"
              class="border border-[#aeb9ae] bg-[#fafbf4] p-2.5 text-sm font-mono font-normal text-[#263b3e]"
            />
          </label>

          <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e] sm:col-span-2">
            Waktu Pengukuran *
            <input
              v-model="form.waktu_ukur"
              type="datetime-local"
              required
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
            :disabled="savingForm"
            @click="formModalOpen = false"
          >
            Batal
          </button>
          <button
            type="submit"
            class="primary-button !py-2.5 !px-5 !text-xs font-bold cursor-pointer"
            :disabled="savingForm"
          >
            {{ savingForm ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Data AQI' }}
          </button>
        </div>
      </form>
    </div>

    <!-- Modal Detail Pengukuran AQI + Peta Lokasi -->
    <div
      v-if="detailItem"
      class="fixed inset-0 z-[1100] flex items-center justify-center bg-[#263b3e]/65 p-4 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Detail Pengukuran AQI"
      @click.self="detailItem = null"
    >
      <div class="my-auto w-full max-w-2xl border border-[#263b3e] bg-[#f8f8f1] p-6 shadow-[6px_6px_0_#285765]">
        <div class="flex items-start justify-between gap-3 border-b border-[#ced2c8] pb-4">
          <div>
            <span class="eyebrow text-[#285765]">DETAIL PENGUKURAN KUALITAS UDARA #{{ detailItem.id_aqi }}</span>
            <h2 class="mt-1 text-xl font-bold text-[#263b3e]">{{ detailItem.nama_lokasi }}</h2>
          </div>
          <button
            type="button"
            class="p-1 text-[#54615b] hover:text-[#263b3e] cursor-pointer"
            @click="detailItem = null"
          >
            <AppIcon name="close" :size="18" />
          </button>
        </div>

        <div class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
          <div
            class="p-3 border border-[#263b3e]/20"
            :style="{
              backgroundColor: getAqiColor(detailItem.nilai_aqi).bg,
              color: getAqiColor(detailItem.nilai_aqi).text,
            }"
          >
            <span class="text-[10px] font-bold uppercase opacity-80">Nilai US AQI</span>
            <strong class="mt-1 block text-2xl font-extrabold">{{ detailItem.nilai_aqi }}</strong>
            <span class="text-[11px] font-semibold">{{ detailItem.kategori_level }}</span>
          </div>
          <div class="border border-[#ced2c8] bg-[#fafaf5] p-3">
            <span class="text-[10px] uppercase text-[#54615b]">PM2.5 &amp; PM10</span>
            <strong class="mt-1 block text-sm text-[#263b3e]">{{ detailItem.pm25 }} / {{ detailItem.pm10 }}</strong>
            <span class="text-[11px] text-[#54615b]">µg/m³</span>
          </div>
          <div class="border border-[#ced2c8] bg-[#fafaf5] p-3">
            <span class="text-[10px] uppercase text-[#54615b]">CO &amp; O3</span>
            <strong class="mt-1 block text-sm text-[#263b3e]">{{ detailItem.co ?? 0 }} / {{ detailItem.o3 ?? 0 }}</strong>
            <span class="text-[11px] text-[#54615b]">µg/m³</span>
          </div>
          <div class="border border-[#ced2c8] bg-[#fafaf5] p-3">
            <span class="text-[10px] uppercase text-[#54615b]">Sumber &amp; Waktu</span>
            <strong class="mt-1 block text-xs text-[#285765]">
              {{ detailItem.sumber_data === 'EXTERNAL_API' ? 'EXTERNAL API' : 'INPUT ADMIN' }}
            </strong>
            <span class="text-[11px] text-[#54615b]">{{ formatDateTime(detailItem.waktu_ukur) }}</span>
          </div>
        </div>

        <div class="mt-4 h-56 w-full border border-[#aeb9ae] overflow-hidden relative">
          <OpenStreetMapCanvas
            :city="detailItem.nama_lokasi"
            :stations="[
              {
                name: detailItem.nama_lokasi,
                lat: Number(detailItem.latitude),
                lon: Number(detailItem.longitude),
                aqi: Number(detailItem.nilai_aqi),
                category: detailItem.kategori_level,
                pm25: detailItem.pm25,
                isPrimary: true,
              },
            ]"
            :selected-station="detailItem.nama_lokasi"
            interactive
          />
        </div>

        <div class="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#54615b]">
          <span>
            Koordinat GPS: <strong class="font-mono text-[#263b3e]">{{ detailItem.latitude }}, {{ detailItem.longitude }}</strong>
          </span>
          <span v-if="detailItem.admin_penanggung_jawab">
            Dicatat oleh: <strong class="text-[#263b3e]">{{ detailItem.admin_penanggung_jawab }}</strong>
          </span>
        </div>

        <div class="mt-5 flex justify-end gap-2 border-t border-[#ced2c8] pt-4">
          <button
            type="button"
            class="border border-[#285765] bg-white px-4 py-2 text-xs font-bold text-[#285765] cursor-pointer"
            @click="
              const target = detailItem;
              detailItem = null;
              openEditModal(target);
            "
          >
            Edit Pengukuran Ini
          </button>
          <button
            type="button"
            class="primary-button !py-2 !px-4 !text-xs font-bold cursor-pointer"
            @click="detailItem = null"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>

    <!-- Konfirmasi Hapus Data AQI -->
    <AdminConfirmDialog
      :open="Boolean(deleteTarget)"
      eyebrow="KONFIRMASI HAPUS DATA AQI"
      title="Hapus Data Pengukuran AQI?"
      :message="
        deleteTarget
          ? `Anda akan menghapus data pengukuran AQI lokasi &quot;${deleteTarget.nama_lokasi}&quot; (Nilai AQI: ${deleteTarget.nilai_aqi}) secara permanen dari basis data.`
          : ''
      "
      confirm-label="Ya, Hapus Data"
      danger
      :loading="deleting"
      @cancel="deleteTarget = null"
      @confirm="confirmDeleteAqi"
    />
  </div>
</template>

