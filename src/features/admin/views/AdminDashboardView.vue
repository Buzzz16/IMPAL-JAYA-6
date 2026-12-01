<script setup>
/**
 * ============================================================================
 * VIEW A: ADMIN DASHBOARD UTAMA — RINGKASAN AKTIVITAS & KONDISI SISTEM POLUSEE
 * File: src/features/admin/views/AdminDashboardView.vue
 * Seluruh metrik, kategori, antrean tindak lanjut, dan grafik bersumber dari DB.
 * ============================================================================
 */
import { ref, computed } from 'vue';
import AppIcon from '../../../components/common/AppIcon.vue';
import { getAqiColor } from '../../aqi/aqiData';

const props = defineProps({
  dashboard: {
    type: Object,
    default: null,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  error: {
    type: String,
    default: '',
  },
});

const emit = defineEmits(['navigate', 'refresh']);

const selectedCityFilter = ref('SEMUA');
const hoveredPointIdx = ref(null);

const kpi = computed(() => props.dashboard?.kpi || {});
const categorySummary = computed(() => props.dashboard?.ringkasan_kategori_aqi || []);
const tindakLanjut = computed(() => props.dashboard?.tindak_lanjut || { laporan_baru: [], postingan_perlu_moderasi: [] });
const recentActivities = computed(() => props.dashboard?.aktivitas_terbaru || []);

const kpiCards = computed(() => [
  {
    id: 'aqi',
    eyebrow: 'PENGUKURAN UDARA',
    label: 'Total Data Pengukuran AQI',
    value: kpi.value.total_pengukuran_aqi ?? 0,
    sub: `${(kpi.value.total_riwayat_otomatis ?? 0).toLocaleString('id-ID')} log sensor per jam`,
    icon: 'activity',
    target: 'aqi',
    accent: 'bg-[#edce7e]/45 border-[#263b3e]',
  },
  {
    id: 'users',
    eyebrow: 'KOMUNITAS WARGA',
    label: 'Pengguna Terdaftar',
    value: kpi.value.jumlah_pengguna_terdaftar ?? 0,
    sub: `${kpi.value.jumlah_admin ?? 1} akun pengelola Admin`,
    icon: 'users',
    target: null,
    accent: 'bg-[#fafaf5] border-[#aeb9ae]',
  },
  {
    id: 'posts',
    eyebrow: 'DISKUSI & CERITA',
    label: 'Postingan Komunitas',
    value: kpi.value.jumlah_postingan_komunitas ?? 0,
    sub: `${kpi.value.post_aktif ?? 0} aktif · ${kpi.value.post_disembunyikan ?? 0} disembunyikan`,
    icon: 'book',
    target: 'komunitas',
    accent: 'bg-[#fafaf5] border-[#aeb9ae]',
  },
  {
    id: 'pending-reports',
    eyebrow: 'ANTREAN VERIFIKASI',
    label: 'Laporan Menunggu Verifikasi',
    value: kpi.value.laporan_menunggu_verifikasi ?? 0,
    sub: `${kpi.value.laporan_terverifikasi ?? 0} terverifikasi · ${kpi.value.laporan_ditolak ?? 0} ditolak`,
    icon: 'flag',
    target: 'laporan',
    urgent: (kpi.value.laporan_menunggu_verifikasi ?? 0) > 0,
    accent:
      (kpi.value.laporan_menunggu_verifikasi ?? 0) > 0
        ? 'bg-[#fdf4db] border-[#c79854]'
        : 'bg-[#fafaf5] border-[#aeb9ae]',
  },
  {
    id: 'pending-posts',
    eyebrow: 'ANTREAN MODERASI',
    label: 'Postingan Menunggu Moderasi',
    value: kpi.value.postingan_menunggu_moderasi ?? 0,
    sub: 'Postingan baru yang belum ditinjau Admin',
    icon: 'shield',
    target: 'komunitas',
    urgent: (kpi.value.postingan_menunggu_moderasi ?? 0) > 0,
    accent:
      (kpi.value.postingan_menunggu_moderasi ?? 0) > 0
        ? 'bg-[#fdf4db] border-[#c79854]'
        : 'bg-[#fafaf5] border-[#aeb9ae]',
  },
  {
    id: 'edukasi',
    eyebrow: 'PERPUSTAKAAN EDUKASI',
    label: 'Konten Edukasi Dipublikasikan',
    value: kpi.value.konten_edukasi_dipublikasikan ?? 0,
    sub: `${kpi.value.konten_edukasi_draft ?? 0} draft · ${kpi.value.konten_edukasi_archived ?? 0} diarsipkan`,
    icon: 'file-text',
    target: 'edukasi',
    accent: 'bg-[#fafaf5] border-[#aeb9ae]',
  },
]);

const totalCategoryCount = computed(() => {
  const sum = categorySummary.value.reduce((acc, item) => acc + Number(item.jumlah || 0), 0);
  return sum > 0 ? sum : 1;
});

const categoryTierSampleAqi = {
  Baik: 30,
  Sedang: 75,
  'Tidak sehat bagi kelompok sensitif': 125,
  'Tidak sehat': 175,
  'Sangat tidak sehat': 250,
  Berbahaya: 350,
};

const rawTrendSeries = computed(() => props.dashboard?.grafik_perkembangan_aqi || []);
const hasLiveAqi = computed(() => props.dashboard?.aqi_live?.source === 'IQAIR_LIVE_API');

const availableTrendLocations = computed(() => {
  const locs = new Set(rawTrendSeries.value.map((d) => d.nama_lokasi).filter(Boolean));
  return ['SEMUA', ...Array.from(locs)];
});

const filteredTrendSeries = computed(() => {
  const list =
    selectedCityFilter.value === 'SEMUA'
      ? rawTrendSeries.value
      : rawTrendSeries.value.filter((d) => d.nama_lokasi === selectedCityFilter.value);
  return list.slice(-16);
});

const chartGeometry = computed(() => {
  const items = filteredTrendSeries.value;
  if (!items.length) return { points: [], polyline: '', areaPath: '', maxVal: 200 };

  const width = 640;
  const height = 200;
  const padX = 36;
  const padTop = 20;
  const padBottom = 32;
  const usableW = width - padX * 2;
  const usableH = height - padTop - padBottom;

  const maxRaw = Math.max(...items.map((i) => Number(i.nilai_aqi || 0)), 150);
  const maxVal = Math.min(500, Math.ceil(maxRaw / 50) * 50);

  const points = items.map((item, idx) => {
    const x =
      items.length === 1
        ? width / 2
        : padX + (idx / (items.length - 1)) * usableW;
    const val = Number(item.nilai_aqi || 0);
    const y = padTop + usableH - (Math.min(maxVal, val) / maxVal) * usableH;
    return {
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
      val,
      lokasi: item.nama_lokasi,
      kategori: item.kategori_level,
      sumber: item.sumber_data,
      waktu: formatShortDateTime(item.waktu_ukur),
      color: getAqiColor(val).bg,
    };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
  const baselineY = padTop + usableH;
  const areaPath =
    points.length > 1
      ? `M ${points[0].x},${baselineY} L ${points.map((p) => `${p.x},${p.y}`).join(' L ')} L ${points[points.length - 1].x},${baselineY} Z`
      : '';

  return { points, polyline, areaPath, maxVal, baselineY };
});

const activeChartPoint = computed(() => {
  const pts = chartGeometry.value.points;
  if (!pts.length) return null;
  if (hoveredPointIdx.value != null && pts[hoveredPointIdx.value]) {
    return pts[hoveredPointIdx.value];
  }
  return pts[pts.length - 1];
});

function formatShortDateTime(ts) {
  if (!ts) return '-';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getModulBadge(modul) {
  const m = String(modul || '').toUpperCase();
  if (m === 'AQI') return 'bg-[#e3eef2] text-[#285765] border-[#285765]/30';
  if (m === 'REKOMENDASI') return 'bg-[#eef6ed] text-[#245e36] border-[#245e36]/30';
  if (m === 'VERIFIKASI_LAPORAN') return 'bg-[#fdf4db] text-[#855a10] border-[#c79854]/40';
  if (m === 'MODERASI_POST') return 'bg-[#f4e8f4] text-[#69306d] border-[#69306d]/30';
  if (m === 'EDUKASI') return 'bg-[#edce7e]/45 text-[#263b3e] border-[#263b3e]/30';
  return 'bg-[#f0f2e8] text-[#263b3e] border-[#aeb9ae]';
}
</script>

<template>
  <div class="space-y-6">
    <!-- Error State -->
    <div
      v-if="error"
      class="flex flex-wrap items-center justify-between gap-4 border border-[#9b1c1c] bg-[#faebeb] p-4 text-sm text-[#7f1d1d]"
      role="alert"
    >
      <div class="flex items-center gap-2.5">
        <AppIcon name="alert" :size="18" />
        <span>{{ error }}</span>
      </div>
      <button
        type="button"
        class="border border-[#9b1c1c] bg-white px-3 py-1.5 text-xs font-bold text-[#9b1c1c] hover:bg-[#9b1c1c] hover:text-white cursor-pointer"
        @click="emit('refresh')"
      >
        Muat Ulang Data
      </button>
    </div>

    <!-- Loading Skeleton -->
    <div v-if="loading && !dashboard" class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <div
        v-for="i in 6"
        :key="i"
        class="h-32 border border-[#ced2c8] bg-[#fafaf5] p-5 animate-pulse"
      >
        <div class="h-3 w-28 bg-[#ced2c8]" />
        <div class="mt-4 h-8 w-20 bg-[#ced2c8]" />
        <div class="mt-3 h-3 w-44 bg-[#ced2c8]/70" />
      </div>
    </div>

    <template v-else>
      <!-- 6 KPI Cards -->
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <component
          :is="card.target ? 'button' : 'div'"
          v-for="card in kpiCards"
          :key="card.id"
          :type="card.target ? 'button' : undefined"
          :class="[
            'flex flex-col justify-between border p-5 text-left transition',
            card.accent,
            card.target
              ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-[4px_4px_0_#285765]'
              : '',
          ]"
          @click="card.target && emit('navigate', card.target)"
        >
          <div class="flex w-full items-center justify-between gap-2">
            <span class="eyebrow">{{ card.eyebrow }}</span>
            <span
              class="flex h-8 w-8 items-center justify-center border border-[#263b3e]/20 bg-[#f8f8f1] text-[#285765]"
            >
              <AppIcon :name="card.icon" :size="16" />
            </span>
          </div>
          <div class="mt-2 text-sm font-bold text-[#263b3e]">
            {{ card.label }}
          </div>
          <div class="my-2.5 flex items-baseline gap-2.5">
            <strong class="font-['Manrope'] text-3xl sm:text-4xl font-bold tracking-tight text-[#263b3e]">
              {{ Number(card.value).toLocaleString('id-ID') }}
            </strong>
            <span
              v-if="card.urgent"
              class="bg-[#b42318] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white"
            >
              Perlu Tindakan
            </span>
          </div>
          <div class="flex w-full items-center justify-between gap-2 border-t border-[#263b3e]/10 pt-2.5 text-xs text-[#54615b]">
            <span>{{ card.sub }}</span>
            <span v-if="card.target" class="font-bold text-[#285765]">Buka →</span>
          </div>
        </component>
      </div>

      <!-- Notifikasi & Pekerjaan yang Perlu Ditindaklanjuti Admin -->
      <section class="border border-[#263b3e] bg-[#fafaf5] p-5 sm:p-6 shadow-[4px_4px_0_#edce7e]">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#ced2c8] pb-4">
          <div>
            <span class="eyebrow text-[#285765]">NOTIFIKASI &amp; ANTREAN TINDAK LANJUT ADMIN</span>
            <h2 class="mt-1 text-lg font-bold text-[#263b3e]">
              Pekerjaan yang Memerlukan Verifikasi &amp; Moderasi
            </h2>
          </div>
          <span
            :class="[
              'px-3 py-1 text-xs font-bold border',
              (tindakLanjut.total_perlu_tindakan || 0) > 0
                ? 'border-[#b45309] bg-[#fdf4db] text-[#92400e]'
                : 'border-[#245e36] bg-[#eef6ed] text-[#245e36]',
            ]"
          >
            {{
              (tindakLanjut.total_perlu_tindakan || 0) > 0
                ? `${tindakLanjut.total_perlu_tindakan} antrean menunggu tindakan`
                : 'Seluruh antrean telah tertangani'
            }}
          </span>
        </div>

        <div class="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <!-- Antrean Laporan Polusi Baru (PENDING) -->
          <div class="border border-[#ced2c8] bg-[#f8f8f1] p-4">
            <div class="mb-3 flex items-center justify-between">
              <strong class="text-xs font-extrabold uppercase tracking-wider text-[#285765]">
                Laporan Polusi Menunggu Verifikasi ({{ tindakLanjut.laporan_baru?.length || 0 }})
              </strong>
              <button
                type="button"
                class="text-xs font-bold text-[#285765] underline cursor-pointer"
                @click="emit('navigate', 'laporan')"
              >
                Lihat Semua
              </button>
            </div>
            <div v-if="!tindakLanjut.laporan_baru?.length" class="py-6 text-center text-xs text-[#54615b]">
              Tidak ada laporan polusi berstatus PENDING saat ini.
            </div>
            <ul v-else class="divide-y divide-[#ced2c8]">
              <li
                v-for="rep in tindakLanjut.laporan_baru"
                :key="rep.id_laporan"
                class="py-2.5 first:pt-0 last:pb-0"
              >
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="font-mono text-[11px] font-bold text-[#285765]">{{ rep.nomor_tiket }}</span>
                      <span class="bg-[#fdf4db] px-1.5 py-0.5 text-[10px] font-bold text-[#92400e]">
                        PENDING
                      </span>
                    </div>
                    <p class="mt-1 truncate text-xs font-semibold text-[#263b3e]">
                      {{ rep.deskripsi_kejadian }}
                    </p>
                    <small class="text-[11px] text-[#54615b]">
                      {{ rep.nama_pelapor }} · {{ rep.alamat_lokasi }} · {{ formatShortDateTime(rep.waktu_lapor) }}
                    </small>
                  </div>
                  <button
                    type="button"
                    class="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-[#285765] bg-[#285765] text-[#f8f8f1] hover:bg-[#173f4d] cursor-pointer"
                    :aria-label="`Buka verifikasi laporan ${rep.nomor_tiket || rep.id_laporan}`"
                    :title="`Buka verifikasi laporan ${rep.nomor_tiket || rep.id_laporan}`"
                    @click="emit('navigate', 'laporan')"
                  >
                    <AppIcon name="arrow" :size="14" />
                  </button>
                </div>
              </li>
            </ul>
          </div>

          <!-- Antrean Postingan Komunitas Belum Ditinjau -->
          <div class="border border-[#ced2c8] bg-[#f8f8f1] p-4">
            <div class="mb-3 flex items-center justify-between">
              <strong class="text-xs font-extrabold uppercase tracking-wider text-[#285765]">
                Postingan Komunitas Perlu Tinjauan ({{ tindakLanjut.postingan_perlu_moderasi?.length || 0 }})
              </strong>
              <button
                type="button"
                class="text-xs font-bold text-[#285765] underline cursor-pointer"
                @click="emit('navigate', 'komunitas')"
              >
                Buka Moderasi
              </button>
            </div>
            <div v-if="!tindakLanjut.postingan_perlu_moderasi?.length" class="py-6 text-center text-xs text-[#54615b]">
              Seluruh postingan aktif telah ditinjau oleh Admin.
            </div>
            <ul v-else class="divide-y divide-[#ced2c8]">
              <li
                v-for="post in tindakLanjut.postingan_perlu_moderasi"
                :key="post.id_post"
                class="py-2.5 first:pt-0 last:pb-0"
              >
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <p class="truncate text-xs font-semibold text-[#263b3e]">
                      {{ post.judul_post || post.isi_konten }}
                    </p>
                    <small class="text-[11px] text-[#54615b]">
                      Oleh {{ post.nama_pengguna }} · {{ post.lokasi }} · {{ formatShortDateTime(post.created_at) }}
                    </small>
                  </div>
                  <button
                    type="button"
                    class="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-[#285765] bg-white text-[#285765] hover:bg-[#285765] hover:text-white cursor-pointer"
                    :aria-label="`Buka moderasi postingan ${post.judul_post || post.id_post}`"
                    :title="`Buka moderasi postingan ${post.judul_post || post.id_post}`"
                    @click="emit('navigate', 'komunitas')"
                  >
                    <AppIcon name="arrow" :size="14" />
                  </button>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <!-- Grafik Perkembangan Data AQI & Ringkasan Kategori Kualitas Udara -->
      <div class="grid grid-cols-1 gap-6 xl:grid-cols-[1.45fr_1fr]">
        <!-- Grafik Perkembangan Data AQI -->
        <section class="border border-[#aeb9ae] bg-[#fafaf5] p-5 sm:p-6">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span class="eyebrow">LIVE SENSOR &amp; RIWAYAT</span>
              <h2 class="mt-1 text-lg font-bold text-[#263b3e]">Grafik Perkembangan Data AQI</h2>
            </div>
            <div class="flex items-center gap-2">
              <label class="text-xs text-[#54615b]" for="dash-city-filter">Lokasi:</label>
              <span
                v-if="props.dashboard?.aqi_live"
                :class="[
                  'border px-2 py-1 text-[10px] font-bold uppercase tracking-wide',
                  hasLiveAqi
                    ? 'border-[#245e36]/40 bg-[#eef6ed] text-[#245e36]'
                    : 'border-[#c79854] bg-[#fdf4db] text-[#855a10]',
                ]"
              >
                {{ hasLiveAqi ? 'LIVE IQAIR' : 'DATA TERAKHIR' }}
              </span>
              <select
                id="dash-city-filter"
                v-model="selectedCityFilter"
                class="border border-[#aeb9ae] bg-[#f8f8f1] px-2.5 py-1.5 text-xs font-semibold text-[#263b3e]"
              >
                <option v-for="loc in availableTrendLocations" :key="loc" :value="loc">
                  {{ loc === 'SEMUA' ? 'Semua Lokasi' : loc }}
                </option>
              </select>
            </div>
          </div>

          <div v-if="!chartGeometry.points.length" class="mt-6 border border-dashed border-[#ced2c8] py-12 text-center text-sm text-[#54615b]">
            Belum ada titik pengukuran AQI tersimpan untuk filter ini.
          </div>

          <div v-else class="mt-4">
            <!-- Inspector bar -->
            <div
              v-if="activeChartPoint"
              class="mb-3 flex flex-wrap items-center justify-between gap-2 border border-[#ced2c8] bg-[#f0f2e8] px-3.5 py-2 text-xs"
            >
              <div class="flex items-center gap-2">
                <span
                  class="inline-block h-3 w-3 border border-[#263b3e]/30"
                  :style="{ backgroundColor: activeChartPoint.color }"
                />
                <strong class="text-[#263b3e]">{{ activeChartPoint.lokasi }}</strong>
                <span class="font-bold text-[#285765]">AQI {{ activeChartPoint.val }}</span>
                <span class="text-[#54615b]">({{ activeChartPoint.kategori }})</span>
              </div>
              <div class="text-[11px] text-[#54615b]">
                {{ activeChartPoint.waktu }} ·
                <span class="font-semibold">
                  {{ activeChartPoint.sumber === 'IQAIR_LIVE_API'
                    ? 'IQAir Live'
                    : activeChartPoint.sumber === 'EXTERNAL_API'
                      ? 'Riwayat Sensor API'
                      : activeChartPoint.sumber === 'DATABASE_LAST_VERIFIED'
                        ? 'Data terakhir tersimpan'
                        : 'Input Admin' }}
                </span>
              </div>
            </div>

            <div class="overflow-x-auto">
              <svg
                viewBox="0 0 640 200"
                class="w-full min-w-[480px] h-52"
                role="img"
                aria-label="Grafik tren perkembangan nilai AQI"
              >
                <!-- Grid horizontal -->
                <line x1="36" y1="20" x2="604" y2="20" stroke="#ced2c8" stroke-dasharray="3 4" />
                <line x1="36" y1="94" x2="604" y2="94" stroke="#ced2c8" stroke-dasharray="3 4" />
                <line x1="36" y1="168" x2="604" y2="168" stroke="#aeb9ae" />
                <text x="6" y="24" fill="#54615b" font-size="10">{{ chartGeometry.maxVal }}</text>
                <text x="6" y="98" fill="#54615b" font-size="10">{{ Math.round(chartGeometry.maxVal / 2) }}</text>
                <text x="16" y="172" fill="#54615b" font-size="10">0</text>

                <!-- Area & Line -->
                <path
                  v-if="chartGeometry.areaPath"
                  :d="chartGeometry.areaPath"
                  fill="#285765"
                  fill-opacity="0.1"
                />
                <polyline
                  v-if="chartGeometry.points.length > 1"
                  :points="chartGeometry.polyline"
                  fill="none"
                  stroke="#285765"
                  stroke-width="2.5"
                />

                <!-- Data points -->
                <g v-for="(pt, idx) in chartGeometry.points" :key="idx">
                  <circle
                    :cx="pt.x"
                    :cy="pt.y"
                    :r="hoveredPointIdx === idx ? 6 : 4.5"
                    :fill="pt.color"
                    stroke="#263b3e"
                    stroke-width="1.5"
                    class="cursor-pointer"
                    @mouseenter="hoveredPointIdx = idx"
                    @focus="hoveredPointIdx = idx"
                  />
                  <text
                    v-if="chartGeometry.points.length <= 8 || idx % 2 === 0 || idx === chartGeometry.points.length - 1"
                    :x="pt.x"
                    y="190"
                    text-anchor="middle"
                    fill="#54615b"
                    font-size="9.5"
                  >
                    {{ pt.lokasi.slice(0, 9) }}
                  </text>
                </g>
              </svg>
            </div>
          </div>
        </section>

        <!-- Ringkasan Kategori Kualitas Udara -->
        <section class="border border-[#aeb9ae] bg-[#fafaf5] p-5 sm:p-6">
          <div class="flex items-center justify-between gap-2">
            <div>
              <span class="eyebrow">DISTRIBUSI KATEGORI</span>
              <h2 class="mt-1 text-lg font-bold text-[#263b3e]">Ringkasan Kategori Kualitas Udara</h2>
            </div>
            <button
              type="button"
              class="text-xs font-bold text-[#285765] underline cursor-pointer"
              @click="emit('navigate', 'rekomendasi')"
            >
              Aturan Kesehatan
            </button>
          </div>

          <div class="mt-4 space-y-3">
            <div
              v-for="cat in categorySummary"
              :key="cat.kategori"
              class="border border-[#ced2c8] bg-[#f8f8f1] p-3"
            >
              <div class="flex items-center justify-between gap-2 text-xs">
                <div class="flex items-center gap-2">
                  <span
                    class="inline-block h-3 w-3 shrink-0 border border-[#263b3e]/25"
                    :style="{ backgroundColor: getAqiColor(categoryTierSampleAqi[cat.kategori] || 50).bg }"
                  />
                  <strong class="text-[#263b3e]">{{ cat.kategori }}</strong>
                  <span class="text-[11px] text-[#54615b]">({{ cat.rentang }})</span>
                </div>
                <span class="font-mono font-bold text-[#285765]">{{ cat.jumlah }} data</span>
              </div>
              <div class="mt-2 h-2 w-full bg-[#e4e7de] overflow-hidden">
                <div
                  class="h-full transition-all duration-300"
                  :style="{
                    width: `${Math.min(100, Math.round((cat.jumlah / totalCategoryCount) * 100))}%`,
                    backgroundColor: getAqiColor(categoryTierSampleAqi[cat.kategori] || 50).bg,
                  }"
                />
              </div>
            </div>
          </div>
        </section>
      </div>

      <!-- Aktivitas Admin Terbaru (Audit Log) -->
      <section class="border border-[#aeb9ae] bg-[#fafaf5] p-5 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#ced2c8] pb-4">
          <div>
            <span class="eyebrow">JEJAK AUDIT SISTEM</span>
            <h2 class="mt-1 text-lg font-bold text-[#263b3e]">Aktivitas Admin Terbaru</h2>
          </div>
          <button
            type="button"
            class="border border-[#285765] bg-white px-3.5 py-1.5 text-xs font-bold text-[#285765] hover:bg-[#285765] hover:text-white cursor-pointer"
            @click="emit('navigate', 'profil')"
          >
            Lihat Seluruh Audit Log →
          </button>
        </div>

        <div v-if="!recentActivities.length" class="py-8 text-center text-sm text-[#54615b]">
          Belum ada aktivitas audit Admin yang tercatat. Setiap tindakan CRUD, moderasi, dan verifikasi akan tercatat otomatis di sini.
        </div>

        <div v-else class="mt-4 overflow-x-auto">
          <table class="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr class="bg-[#edce7e] text-[11px] font-bold uppercase tracking-wider text-[#263b3e]">
                <th class="p-3">Waktu</th>
                <th class="p-3">Admin</th>
                <th class="p-3">Modul</th>
                <th class="p-3">Deskripsi Aktivitas</th>
                <th class="p-3">Status</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[#ced2c8]">
              <tr v-for="log in recentActivities" :key="log.id_audit" class="hover:bg-[#f0f2e8]/60">
                <td class="p-3 whitespace-nowrap text-[#54615b]">
                  {{ formatShortDateTime(log.created_at) }}
                </td>
                <td class="p-3 font-semibold text-[#263b3e]">
                  {{ log.nama_admin || 'Admin PoluSee' }}
                </td>
                <td class="p-3">
                  <span
                    :class="[
                      'inline-block border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                      getModulBadge(log.modul),
                    ]"
                  >
                    {{ log.modul }}
                  </span>
                </td>
                <td class="p-3 text-[#263b3e]">
                  {{ log.deskripsi_aktivitas }}
                </td>
                <td class="p-3">
                  <span
                    :class="[
                      'inline-block px-2 py-0.5 text-[10px] font-bold uppercase',
                      log.status_keberhasilan === 'GAGAL'
                        ? 'bg-[#faebeb] text-[#9b1c1c]'
                        : 'bg-[#eef6ed] text-[#245e36]',
                    ]"
                  >
                    {{ log.status_keberhasilan || 'BERHASIL' }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>
