<script setup>
/**
 * ============================================================================
 * KARTU RINGKASAN GRAFIK & RIWAYAT AQI BERANDA (FR-04 / UC-04 SKPL)
 * File: src/features/history/HistorySummaryCard.vue
 * 100% Dinamis: Skala Y Otomatis, Titik Pulsa Real-Time, Tooltip Interaktif, & Data Terverifikasi
 * ============================================================================
 */
import { ref, computed } from 'vue';
import AppIcon from '../../components/common/AppIcon.vue';
import { getAqiCategory } from '../aqi/aqiData';

const props = defineProps({
  period: {
    type: String,
    default: '24 jam',
  },
  historyData: {
    type: Object,
    default: null,
  },
  loading: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['update:period', 'open-history']);

const periods = ['24 jam', '7 hari', '30 hari'];
const hoverPoint = ref(null);
const hoverCoords = ref({ x: 0, y: 0 });
const svgContainer = ref(null);

const isLoading = computed(() => {
  return (
    props.loading ||
    !props.historyData ||
    !Array.isArray(props.historyData?.series) ||
    props.historyData.series.length === 0
  );
});

// Ambil deret data dinamis dari backend hanya ketika data asli telah selesai dimuat
const activeSeries = computed(() => {
  if (isLoading.value) return [];
  if (props.historyData?.series && props.historyData.series.length > 0) {
    return props.historyData.series;
  }
  return [];
});

const values = computed(() => activeSeries.value.map((s) => Number(s.nilai_aqi || 0)));

// Skala dinamis batas atas Y (Ceiling)
const ceiling = computed(() => {
  if (isLoading.value || values.value.length === 0) return 150;
  const max = Math.max(...values.value, 60);
  if (max <= 90) return 100;
  if (max <= 140) return 150;
  if (max <= 185) return 200;
  if (max <= 235) return 250;
  if (max <= 285) return 300;
  return Math.ceil((max + 20) / 50) * 50;
});

// 5 Ticks sumbu Y dinamis
const yTicks = computed(() => {
  const c = ceiling.value;
  return [c, Math.round(c * 0.75), Math.round(c * 0.5), Math.round(c * 0.25), 0];
});

// Area tinggi grafik di SVG
const svgWidth = 650;
const chartTop = 15;
const chartBottom = 165;
const chartRangeY = chartBottom - chartTop;

function getY(val) {
  const clamped = Math.max(0, Math.min(val, ceiling.value));
  return chartBottom - (clamped / ceiling.value) * chartRangeY;
}

function getX(index) {
  const len = activeSeries.value.length;
  if (len <= 1) return 0;
  return Math.round((index / (len - 1)) * svgWidth);
}

// Koordinat batas aman (AQI 50)
const safeY = computed(() => Math.round(getY(50)));

// Titik koordinat jalur garis
const linePath = computed(() => {
  if (isLoading.value) return '';
  const pts = activeSeries.value;
  if (!pts || pts.length === 0) return '';
  if (pts.length === 1) {
    const y = Math.round(getY(pts[0].nilai_aqi));
    return `M0 ${y} L${svgWidth} ${y}`;
  }
  return pts
    .map((p, idx) => {
      const x = getX(idx);
      const y = Math.round(getY(p.nilai_aqi));
      return `${idx === 0 ? 'M' : 'L'}${x} ${y}`;
    })
    .join(' ');
});

const areaPath = computed(() => {
  if (isLoading.value || !linePath.value) return '';
  return `${linePath.value} L${svgWidth} ${chartBottom} L0 ${chartBottom} Z`;
});

// Titik data terakhir (titik real-time berdenyut)
const lastPoint = computed(() => {
  if (isLoading.value || activeSeries.value.length === 0) return null;
  return activeSeries.value[activeSeries.value.length - 1];
});

const lastPointCoords = computed(() => {
  if (!lastPoint.value) return { x: svgWidth, y: chartBottom };
  return {
    x: svgWidth,
    y: Math.round(getY(lastPoint.value.nilai_aqi)),
  };
});

// Label sumbu X
const xLabels = computed(() => {
  if (isLoading.value) return [];
  const pts = activeSeries.value;
  if (pts.length === 0) return [];
  if (props.period === '24 jam') {
    const step = Math.ceil(pts.length / 6);
    const labels = pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map((s) => s.label);
    return Array.from(new Set(labels));
  }
  if (props.period === '7 hari') {
    return pts.map((s) => s.label);
  }
  const step = Math.ceil(pts.length / 6);
  const labels = pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map((s) => s.label);
  return Array.from(new Set(labels));
});

// Statistik Ringkasan Dinamis (Menampilkan '--' saat loading seperti kartu kualitas udara)
const avgAqi = computed(() => {
  if (isLoading.value || values.value.length === 0) return '--';
  return Math.round(values.value.reduce((a, b) => a + b, 0) / values.value.length);
});

const maxAqi = computed(() => {
  if (isLoading.value || values.value.length === 0) return '--';
  return Math.max(...values.value);
});

const minAqi = computed(() => {
  if (isLoading.value || values.value.length === 0) return '--';
  return Math.min(...values.value);
});

// Warna tema grafik dinamis sesuai nilai AQI rata-rata
const chartTheme = computed(() => {
  const aqi = typeof avgAqi.value === 'number' ? avgAqi.value : 75;
  if (aqi <= 50) {
    return {
      stroke: '#589b63',
      areaStart: '#7fc48c',
      legend: '#589b63',
    };
  }
  if (aqi <= 100) {
    return {
      stroke: '#b7842d',
      areaStart: '#e7b954',
      legend: '#c3984e',
    };
  }
  if (aqi <= 150) {
    return {
      stroke: '#c7742a',
      areaStart: '#f3a05c',
      legend: '#c7742a',
    };
  }
  if (aqi <= 200) {
    return {
      stroke: '#c25740',
      areaStart: '#e88470',
      legend: '#c25740',
    };
  }
  if (aqi <= 300) {
    return {
      stroke: '#8d4b80',
      areaStart: '#bd83af',
      legend: '#8d4b80',
    };
  }
  return {
    stroke: '#743b49',
    areaStart: '#a86776',
    legend: '#743b49',
  };
});

function handleMouseMove(event) {
  if (isLoading.value || !svgContainer.value || activeSeries.value.length === 0) return;
  const clientX = event.touches?.[0]?.clientX ?? event.clientX;
  if (clientX == null || Number.isNaN(clientX)) return;
  const rect = svgContainer.value.getBoundingClientRect();
  if (!rect.width) return;
  const mouseX = Math.max(0, Math.min(clientX - rect.left, rect.width));
  const ratio = mouseX / rect.width;
  const index = Math.round(ratio * (activeSeries.value.length - 1));
  const pt = activeSeries.value[index];
  if (pt) {
    hoverPoint.value = pt;
    hoverCoords.value = {
      x: getX(index),
      y: Math.round(getY(pt.nilai_aqi)),
    };
  }
}

function handleMouseLeave() {
  hoverPoint.value = null;
}

function handleCardClick(event) {
  if (!event.target.closest('button') && !event.target.closest('.chart-tooltip-floating')) {
    emit('open-history');
  }
}
</script>

<template>
  <section
    class="chart-card history-panel"
    tabindex="0"
    role="button"
    aria-label="Buka detail riwayat kualitas udara"
    @click="handleCardClick"
    @keydown.enter.self="emit('open-history')"
    @keydown.space.self.prevent="emit('open-history')"
  >
    <div class="panel-top">
      <div>
        <span class="eyebrow">Riwayat kualitas udara</span>
        <h2>Setiap perubahan berarti.</h2>
      </div>
      <AppIcon name="wind" />
    </div>

    <div class="chart-toolbar">
      <div class="chart-legend">
        <i :style="{ backgroundColor: chartTheme.legend }" /> US AQI <span aria-hidden="true">·</span> <small>Batas aman 50</small>
      </div>
      <div class="segmented">
        <button
          v-for="p in periods"
          :key="p"
          :class="period === p ? 'selected' : ''"
          @click.stop="emit('update:period', p)"
        >
          {{ p }}
        </button>
      </div>
    </div>

    <div class="chart">
      <!-- Sumbu Y Dinamis -->
      <div class="chart-y">
        <span v-for="tick in yTicks" :key="tick">{{ tick }}</span>
      </div>

      <!-- Area Interaktif SVG Grafik -->
      <div
        ref="svgContainer"
        class="svg-wrap"
        @mousemove="handleMouseMove"
        @mouseleave="handleMouseLeave"
        @touchstart.passive="handleMouseMove"
        @touchmove.passive="handleMouseMove"
      >
        <!-- Overlay status saat memuat data (mencegah kedipan data dummy / angka palsu) -->
        <div v-if="isLoading" class="chart-loading-overlay">
          <div class="chart-loading-indicator">
            <span class="mini-spinner" />
            <span>Memuat riwayat kualitas udara…</span>
          </div>
        </div>

        <svg viewBox="0 0 650 180" preserveAspectRatio="none" role="img" :aria-label="`Grafik AQI ${period}`">
          <defs>
            <linearGradient id="area-dyn" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" :stop-color="chartTheme.areaStart" stop-opacity=".38" />
              <stop offset="100%" :stop-color="chartTheme.areaStart" stop-opacity="0" />
            </linearGradient>
          </defs>

          <!-- Garis Grid Horizontal Dinamis -->
          <line
            v-for="tick in yTicks"
            :key="tick"
            x1="0"
            x2="650"
            :y1="Math.round(getY(tick))"
            :y2="Math.round(getY(tick))"
            stroke="#dcded6"
            stroke-dasharray="3 4"
          />

          <!-- Garis Batas Aman 50 (Akurat sesuai skala Y) -->
          <line
            x1="0"
            x2="650"
            :y1="safeY"
            :y2="safeY"
            stroke="#658864"
            stroke-width="1.2"
            stroke-dasharray="6 4"
          />

          <!-- Area & Garis Grafik Tren (Hanya jika data asli telah selesai dimuat) -->
          <template v-if="!isLoading && linePath">
            <path :d="areaPath" fill="url(#area-dyn)" />
            <path
              :d="linePath"
              fill="none"
              :stroke="chartTheme.stroke"
              stroke-width="2.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />

            <!-- Titik Terakhir dengan Animasi Denyut (Live Pulse) -->
            <g v-if="lastPoint">
              <circle
                :cx="lastPointCoords.x"
                :cy="lastPointCoords.y"
                r="9"
                class="pulse-ring"
                :stroke="chartTheme.stroke"
              />
              <circle
                :cx="lastPointCoords.x"
                :cy="lastPointCoords.y"
                r="4.5"
                :fill="chartTheme.stroke"
                stroke="#faf9f3"
                stroke-width="2"
              />
            </g>

            <!-- Titik & Garis Indikator Hover Interaktif -->
            <g v-if="hoverPoint">
              <line
                :x1="hoverCoords.x"
                :x2="hoverCoords.x"
                y1="15"
                y2="165"
                stroke="var(--ink)"
                stroke-opacity="0.3"
                stroke-dasharray="3 3"
              />
              <circle
                :cx="hoverCoords.x"
                :cy="hoverCoords.y"
                r="5.5"
                :fill="chartTheme.stroke"
                stroke="#ffffff"
                stroke-width="2.5"
              />
            </g>
          </template>
        </svg>

        <!-- Tooltip Popover Mengikuti Kursor -->
        <div
          v-if="!isLoading && hoverPoint"
          class="chart-tooltip-floating"
          :style="{
            left: `${(hoverCoords.x / 650) * 100}%`,
            top: `${Math.max(10, (hoverCoords.y / 180) * 100 - 32)}%`,
          }"
        >
          <div class="tooltip-time">{{ hoverPoint.label }}</div>
          <div class="tooltip-val">
            <strong>{{ hoverPoint.nilai_aqi }}</strong>
            <small>AQI ({{ hoverPoint.kategori_level || getAqiCategory(hoverPoint.nilai_aqi) }})</small>
          </div>
          <div v-if="hoverPoint.pm25" class="tooltip-pm25">PM2.5: {{ hoverPoint.pm25 }} µg/m³</div>
        </div>
      </div>

      <!-- Sumbu X Dinamis -->
      <div class="chart-x">
        <template v-if="isLoading">
          <span class="opacity-20">--:--</span>
          <span class="opacity-20">--:--</span>
          <span class="opacity-20">--:--</span>
          <span class="opacity-20">--:--</span>
          <span class="opacity-20">--:--</span>
        </template>
        <template v-else>
          <span v-for="x in xLabels" :key="x">{{ x }}</span>
        </template>
      </div>
    </div>

    <!-- Ringkasan Statistik Dinamis -->
    <div class="chart-summary">
      <span><strong>{{ avgAqi }}</strong> Rata-rata AQI</span>
      <span><strong>{{ maxAqi }}</strong> AQI tertinggi</span>
      <span><strong>{{ minAqi }}</strong> AQI terendah</span>
    </div>
  </section>
</template>

<style scoped>
.svg-wrap {
  position: relative;
  width: 100%;
  height: 100%;
  cursor: crosshair;
}
.svg-wrap svg {
  width: 100%;
  height: 100%;
  display: block;
  overflow: visible;
}
.pulse-ring {
  fill: none;
  stroke-width: 1.5;
  opacity: 0.35;
}
@keyframes chart-ping {
  0% {
    r: 4.5;
    opacity: 0.9;
  }
  75%, 100% {
    r: 14;
    opacity: 0;
  }
}
.chart-tooltip-floating {
  position: absolute;
  transform: translate(-50%, -100%);
  background: var(--paper);
  border: 1px solid var(--ink);
  box-shadow: 2px 2px 0 rgba(0, 0, 0, 0.15);
  padding: 5px 8px;
  border-radius: 4px;
  pointer-events: none;
  white-space: nowrap;
  z-index: 10;
  font-family: inherit;
  font-size: 11px;
}
.tooltip-time {
  font-size: 10px;
  color: var(--muted);
  font-weight: 600;
  letter-spacing: 0.3px;
}
.tooltip-val {
  display: flex;
  align-items: baseline;
  gap: 4px;
  color: var(--ink);
}
.tooltip-val strong {
  font-size: 14px;
  font-weight: 700;
}
.tooltip-val small {
  font-size: 10px;
  color: var(--muted);
}
.tooltip-pm25 {
  font-size: 9.5px;
  color: #556b2f;
  margin-top: 1px;
}
.chart-loading-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 5;
  pointer-events: none;
}
.chart-loading-indicator {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background: rgba(248, 248, 241, 0.9);
  padding: 5px 12px;
  border-radius: 20px;
  border: 1px solid var(--line);
  font-size: 11.5px;
  font-weight: 600;
  color: var(--muted);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}
.mini-spinner {
  width: 9px;
  height: 9px;
  border: 2px solid var(--muted);
  border-top-color: var(--blue);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>
