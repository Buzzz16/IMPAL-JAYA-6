<script setup>
/**
 * ============================================================================
 * VIEW F: PROFIL ADMIN & RIWAYAT AKTIVITAS AUDIT LOG
 * File: src/features/admin/views/AdminProfileView.vue
 * Mengambil data akun Admin yang sedang login langsung dari database
 * serta menampilkan seluruh riwayat audit aktivitas Admin.
 * ============================================================================
 */
import { ref, reactive, onMounted, onBeforeUnmount } from 'vue';
import AppIcon from '../../../components/common/AppIcon.vue';
import { fetchAdminProfil, updateAdminProfil, fetchAdminAuditLogs } from '../adminApi';
import { userProfileStore } from '../../auth/authStore';
import { saveStoredUser } from '../../../services/apiClient';

const emit = defineEmits(['notify', 'profile-updated']);

const profile = ref(null);
const loadingProfile = ref(false);
const profileError = ref('');

const editing = ref(false);
const savingProfile = ref(false);
const editForm = reactive({
  nama_lengkap: '',
  nip_admin: '',
  departemen: '',
});

// Audit Logs State
const auditLogs = ref([]);
const totalAuditLogs = ref(0);
const loadingLogs = ref(false);
const selectedAuditDetail = ref(null);

const logFilters = reactive({
  modul: 'SEMUA',
  search: '',
});

function getInitials(name = '') {
  if (!name || !name.trim()) return 'AD';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.trim().slice(0, 2).toUpperCase();
}

async function loadProfile() {
  loadingProfile.value = true;
  profileError.value = '';
  try {
    const res = await fetchAdminProfil();
    const result = res?.data ?? res;
    const adminProfile = result?.profil ?? result;
    if (adminProfile) {
      profile.value = adminProfile;
      Object.assign(userProfileStore, {
        nama_lengkap: adminProfile.nama_lengkap,
        email: adminProfile.email,
        role: adminProfile.role,
        nip_admin: adminProfile.nip_admin,
        departemen: adminProfile.departemen,
      });
      saveStoredUser(userProfileStore);
    }
  } catch (err) {
    profileError.value = err.message || 'Gagal memuat profil Admin dari basis data.';
  } finally {
    loadingProfile.value = false;
  }
}

async function loadAuditLogs() {
  loadingLogs.value = true;
  try {
    const res = await fetchAdminAuditLogs({
      modul: logFilters.modul === 'SEMUA' ? '' : logFilters.modul,
      search: logFilters.search,
      limit: 80,
    });
    const result = res?.data ?? res;
    auditLogs.value = result?.logs || [];
    totalAuditLogs.value = Number(result?.total ?? auditLogs.value.length);
  } catch (err) {
    emit('notify', {
      type: 'error',
      title: 'Audit Log',
      message: err.message || 'Gagal memuat riwayat aktivitas Admin.',
    });
  } finally {
    loadingLogs.value = false;
  }
}

function startEdit() {
  if (!profile.value) return;
  editForm.nama_lengkap = profile.value.nama_lengkap || '';
  editForm.nip_admin = profile.value.nip_admin || '';
  editForm.departemen = profile.value.departemen || '';
  editing.value = true;
}

async function submitEditProfile() {
  if (!editForm.nama_lengkap.trim()) {
    emit('notify', {
      type: 'error',
      title: 'Validasi Profil',
      message: 'Nama lengkap Admin wajib diisi.',
    });
    return;
  }
  savingProfile.value = true;
  try {
    await updateAdminProfil({
      nama_lengkap: editForm.nama_lengkap.trim(),
      nip_admin: editForm.nip_admin.trim(),
      departemen: editForm.departemen.trim(),
    });
    editing.value = false;
    await Promise.all([loadProfile(), loadAuditLogs()]);
    emit('profile-updated', profile.value);
    emit('notify', {
      type: 'success',
      title: 'Profil Admin Diperbarui',
      message: 'Data identitas, NIP, dan departemen Admin berhasil disimpan ke basis data.',
    });
  } catch (err) {
    emit('notify', {
      type: 'error',
      title: 'Gagal Menyimpan Profil',
      message: err.message || 'Terjadi kesalahan saat menyimpan profil Admin.',
    });
  } finally {
    savingProfile.value = false;
  }
}

function formatDateTime(ts) {
  if (!ts) return 'Belum tercatat';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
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

let auditSearchTimer = null;

function debouncedLoadAuditLogs() {
  if (auditSearchTimer) clearTimeout(auditSearchTimer);
  auditSearchTimer = setTimeout(() => {
    loadAuditLogs();
  }, 300);
}

onMounted(async () => {
  logFilters.modul = 'SEMUA';
  logFilters.search = '';
  await Promise.all([loadProfile(), loadAuditLogs()]);
});

onBeforeUnmount(() => {
  if (auditSearchTimer) clearTimeout(auditSearchTimer);
});
</script>

<template>
  <div class="space-y-6">
    <!-- Error State -->
    <div v-if="profileError" class="border border-[#9b1c1c] bg-[#faebeb] p-4 text-xs text-[#9b1c1c]">
      {{ profileError }}
    </div>

    <!-- Loading Skeleton -->
    <div v-if="loadingProfile && !profile" class="h-56 border border-[#ced2c8] bg-[#fafaf5] p-6 animate-pulse" />

    <!-- Kartu Identitas Akun Admin Aktif -->
    <section
      v-else-if="profile"
      class="border border-[#263b3e] bg-[#fafaf5] p-6 sm:p-8 shadow-[5px_5px_0_#285765]"
    >
      <div class="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
        <div class="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
          <div
            class="flex h-20 w-20 shrink-0 items-center justify-center border-2 border-[#263b3e] bg-[#285765] font-['Manrope'] text-2xl font-extrabold text-[#edce7e]"
          >
            {{ getInitials(profile.nama_lengkap) }}
          </div>
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="bg-[#edce7e] px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#263b3e]">
                ROLE: {{ profile.role }}
              </span>
              <span
                :class="[
                  'border px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider',
                  profile.status_aktif
                    ? 'border-[#245e36]/40 bg-[#eef6ed] text-[#245e36]'
                    : 'border-[#9b1c1c]/40 bg-[#faebeb] text-[#9b1c1c]',
                ]"
              >
                STATUS AKUN: {{ profile.status_aktif ? 'AKTIF' : 'NONAKTIF' }}
              </span>
            </div>
            <h2 class="mt-2 font-['Manrope'] text-2xl font-bold text-[#263b3e]">
              {{ profile.nama_lengkap }}
            </h2>
            <p class="text-sm text-[#54615b]">{{ profile.email }}</p>
          </div>
        </div>

        <button
          v-if="!editing"
          type="button"
          class="inline-flex items-center gap-2 border border-[#285765] bg-white px-4 py-2.5 text-xs font-bold text-[#285765] hover:bg-[#285765] hover:text-[#f8f8f1] cursor-pointer self-start md:self-center"
          @click="startEdit"
        >
          <AppIcon name="edit" :size="15" />
          <span>Edit Identitas Admin</span>
        </button>
      </div>

      <!-- Form Edit Profil Admin -->
      <form
        v-if="editing"
        class="mt-6 border-t border-[#ced2c8] pt-6 grid grid-cols-1 gap-4 sm:grid-cols-3"
        @submit.prevent="submitEditProfile"
      >
        <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
          Nama Lengkap *
          <input
            v-model="editForm.nama_lengkap"
            required
            maxlength="100"
            class="border border-[#aeb9ae] bg-[#f8f8f1] p-2.5 text-sm font-normal text-[#263b3e]"
          />
        </label>
        <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
          NIP Admin
          <input
            v-model="editForm.nip_admin"
            maxlength="50"
            placeholder="Contoh: NIP-2025-001"
            class="border border-[#aeb9ae] bg-[#f8f8f1] p-2.5 text-sm font-mono font-normal text-[#263b3e]"
          />
        </label>
        <label class="flex flex-col gap-1 text-xs font-bold text-[#263b3e]">
          Departemen
          <input
            v-model="editForm.departemen"
            maxlength="80"
            placeholder="Pengelolaan Lingkungan & Kualitas Udara"
            class="border border-[#aeb9ae] bg-[#f8f8f1] p-2.5 text-sm font-normal text-[#263b3e]"
          />
        </label>
        <div class="sm:col-span-3 flex justify-end gap-2">
          <button
            type="button"
            class="border border-[#aeb9ae] bg-white px-4 py-2 text-xs font-bold text-[#263b3e] cursor-pointer"
            :disabled="savingProfile"
            @click="editing = false"
          >
            Batal
          </button>
          <button
            type="submit"
            class="primary-button !py-2 !px-5 !text-xs font-bold cursor-pointer"
            :disabled="savingProfile"
          >
            {{ savingProfile ? 'Menyimpan...' : 'Simpan Perubahan' }}
          </button>
        </div>
      </form>

      <!-- Detail Atribut Akun Admin -->
      <dl class="mt-6 grid grid-cols-1 gap-4 border-t border-[#ced2c8] pt-6 sm:grid-cols-2 lg:grid-cols-3 text-xs">
        <div class="border border-[#ced2c8] bg-[#f8f8f1] p-3.5">
          <dt class="eyebrow">NAMA LENGKAP</dt>
          <dd class="mt-1 text-sm font-bold text-[#263b3e]">{{ profile.nama_lengkap }}</dd>
        </div>
        <div class="border border-[#ced2c8] bg-[#f8f8f1] p-3.5">
          <dt class="eyebrow">ALAMAT EMAIL</dt>
          <dd class="mt-1 text-sm font-bold text-[#263b3e]">{{ profile.email }}</dd>
        </div>
        <div class="border border-[#ced2c8] bg-[#f8f8f1] p-3.5">
          <dt class="eyebrow">NIP ADMIN</dt>
          <dd class="mt-1 font-mono text-sm font-bold text-[#285765]">{{ profile.nip_admin || '-' }}</dd>
        </div>
        <div class="border border-[#ced2c8] bg-[#f8f8f1] p-3.5">
          <dt class="eyebrow">DEPARTEMEN</dt>
          <dd class="mt-1 text-sm font-bold text-[#263b3e]">{{ profile.departemen || '-' }}</dd>
        </div>
        <div class="border border-[#ced2c8] bg-[#f8f8f1] p-3.5">
          <dt class="eyebrow">ROLE &amp; STATUS AKUN</dt>
          <dd class="mt-1 text-sm font-bold text-[#263b3e]">
            {{ profile.role }} · {{ profile.status_aktif ? 'Aktif Terverifikasi' : 'Dinonaktifkan' }}
          </dd>
        </div>
        <div class="border border-[#ced2c8] bg-[#f8f8f1] p-3.5">
          <dt class="eyebrow">WAKTU TERAKHIR AKTIVITAS AUDIT</dt>
          <dd class="mt-1 text-sm font-bold text-[#285765]">
            {{ formatDateTime(profile.last_audit_log) }}
          </dd>
        </div>
      </dl>

      <!-- Ringkasan Kontribusi Akun Ini -->
      <div class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
        <div class="bg-[#f0f2e8] p-3 border border-[#ced2c8]">
          <span class="text-[#54615b]">Total Aktivitas Audit</span>
          <strong class="mt-1 block text-lg font-bold text-[#263b3e]">
            {{ profile.statistik_kontribusi?.total_aktivitas_audit ?? 0 }}
          </strong>
        </div>
        <div class="bg-[#f0f2e8] p-3 border border-[#ced2c8]">
          <span class="text-[#54615b]">Konten Edukasi Dikelola</span>
          <strong class="mt-1 block text-lg font-bold text-[#263b3e]">
            {{ profile.statistik_kontribusi?.total_konten_dibuat ?? 0 }}
          </strong>
        </div>
        <div class="bg-[#f0f2e8] p-3 border border-[#ced2c8]">
          <span class="text-[#54615b]">Postingan Dimoderasi</span>
          <strong class="mt-1 block text-lg font-bold text-[#263b3e]">
            {{ profile.statistik_kontribusi?.total_post_dimoderasi ?? 0 }}
          </strong>
        </div>
        <div class="bg-[#f0f2e8] p-3 border border-[#ced2c8]">
          <span class="text-[#54615b]">Laporan Diverifikasi</span>
          <strong class="mt-1 block text-lg font-bold text-[#263b3e]">
            {{ profile.statistik_kontribusi?.total_laporan_diverifikasi ?? 0 }}
          </strong>
        </div>
      </div>
    </section>

    <!-- Tabel Audit Log & Riwayat Aktivitas Admin Lengkap -->
    <section class="border border-[#aeb9ae] bg-[#fafaf5] p-5 sm:p-6">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#ced2c8] pb-4">
        <div>
          <span class="eyebrow">AUDIT LOG SISTEM POLUSEE</span>
          <h2 class="mt-1 text-lg font-bold text-[#263b3e]">
            Riwayat Aktivitas Admin ({{ totalAuditLogs }} Catatan)
          </h2>
        </div>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 border border-[#285765] bg-white px-3 py-1.5 text-xs font-bold text-[#285765] hover:bg-[#285765] hover:text-white cursor-pointer"
          @click="loadAuditLogs"
        >
          <AppIcon name="refresh" :size="14" />
          <span>Muat Ulang Log</span>
        </button>
      </div>

      <div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e] sm:col-span-2">
          Cari Aktivitas / Nama Admin / ID Entitas
          <input
            v-model="logFilters.search"
            type="search"
            placeholder="Cari deskripsi aktivitas, tiket, atau nama Admin..."
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-3 py-2 text-xs text-[#263b3e]"
            @input="debouncedLoadAuditLogs"
          />
        </label>
        <label class="flex flex-col gap-1 text-xs font-semibold text-[#263b3e]">
          Filter Modul
          <select
            v-model="logFilters.modul"
            class="border border-[#aeb9ae] bg-[#f8f8f1] px-2.5 py-2 text-xs text-[#263b3e]"
            @change="loadAuditLogs"
          >
            <option value="SEMUA">Semua Modul</option>
            <option value="AQI">Data AQI</option>
            <option value="REKOMENDASI">Rekomendasi Kesehatan</option>
            <option value="MODERASI_POST">Moderasi Postingan</option>
            <option value="VERIFIKASI_LAPORAN">Verifikasi Laporan Polusi</option>
            <option value="EDUKASI">Konten Edukasi</option>
            <option value="PROFIL">Profil Admin</option>
          </select>
        </label>
      </div>

      <div v-if="loadingLogs" class="mt-4 space-y-2">
        <div v-for="i in 4" :key="i" class="h-12 bg-[#e8ece3] animate-pulse" />
      </div>

      <div
        v-else-if="auditLogs.length === 0"
        class="mt-4 border border-dashed border-[#ced2c8] bg-[#f8f8f1] p-10 text-center text-sm text-[#54615b]"
      >
        Belum ada catatan audit log yang sesuai filter pencarian.
      </div>

      <div v-else class="mt-4 overflow-x-auto">
        <table class="w-full min-w-[820px] border-collapse text-left text-xs">
          <thead>
            <tr class="bg-[#edce7e] text-[11px] font-extrabold uppercase tracking-wider text-[#263b3e]">
              <th class="p-3">Waktu Aktivitas</th>
              <th class="p-3">Identitas Admin</th>
              <th class="p-3">Jenis &amp; Modul</th>
              <th class="p-3">Data yang Dipengaruhi</th>
              <th class="p-3">Status</th>
              <th class="p-3 text-right">Rincian</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[#ced2c8] bg-[#f8f8f1]">
            <tr v-for="log in auditLogs" :key="log.id_audit" class="hover:bg-[#f0f2e8]/75">
              <td class="p-3 whitespace-nowrap text-[#54615b]">
                {{ formatDateTime(log.created_at) }}
              </td>
              <td class="p-3">
                <strong class="block text-[#263b3e]">{{ log.nama_admin }}</strong>
                <small v-if="log.email_admin" class="text-[10px] text-[#54615b]">{{ log.email_admin }}</small>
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
                <small class="mt-0.5 block font-mono text-[10px] text-[#54615b]">{{ log.jenis_aktivitas }}</small>
              </td>
              <td class="p-3 max-w-md text-[#263b3e]">
                <span v-if="log.entitas_id" class="mr-1.5 bg-[#e4e7de] px-1.5 py-0.5 font-mono text-[10px] font-bold">
                  ID: {{ log.entitas_id }}
                </span>
                <span>{{ log.deskripsi_aktivitas }}</span>
              </td>
              <td class="p-3">
                <span
                  :class="[
                    'inline-block px-2 py-0.5 text-[10px] font-extrabold uppercase',
                    log.status_keberhasilan === 'GAGAL'
                      ? 'bg-[#faebeb] text-[#9b1c1c]'
                      : 'bg-[#eef6ed] text-[#245e36]',
                  ]"
                >
                  {{ log.status_keberhasilan || 'BERHASIL' }}
                </span>
              </td>
              <td class="p-3 text-right">
                <button
                  type="button"
                  class="border border-[#aeb9ae] bg-white px-2.5 py-1 text-[11px] font-bold text-[#263b3e] hover:border-[#285765] cursor-pointer"
                  @click="selectedAuditDetail = log"
                >
                  Detail
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Modal Rincian Payload Audit Log -->
    <div
      v-if="selectedAuditDetail"
      class="fixed inset-0 z-[1150] flex items-center justify-center bg-[#263b3e]/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Rincian Audit Log"
      @click.self="selectedAuditDetail = null"
    >
      <div class="w-full max-w-xl border border-[#263b3e] bg-[#f8f8f1] p-6 shadow-[6px_6px_0_#285765] max-h-[88vh] overflow-y-auto">
        <div class="flex items-start justify-between gap-3 border-b border-[#ced2c8] pb-3">
          <div>
            <span class="eyebrow text-[#285765]">AUDIT LOG #{{ selectedAuditDetail.id_audit }}</span>
            <h3 class="mt-1 text-lg font-bold text-[#263b3e]">{{ selectedAuditDetail.jenis_aktivitas }}</h3>
          </div>
          <button type="button" class="p-1 text-[#54615b] cursor-pointer" @click="selectedAuditDetail = null">
            <AppIcon name="close" :size="18" />
          </button>
        </div>

        <div class="mt-4 space-y-2 text-xs">
          <div><strong>Admin:</strong> {{ selectedAuditDetail.nama_admin }} ({{ selectedAuditDetail.email_admin || '-' }})</div>
          <div><strong>Waktu:</strong> {{ formatDateTime(selectedAuditDetail.created_at) }}</div>
          <div><strong>Modul / ID Entitas:</strong> {{ selectedAuditDetail.modul }} / {{ selectedAuditDetail.entitas_id || '-' }}</div>
          <div><strong>Deskripsi:</strong> {{ selectedAuditDetail.deskripsi_aktivitas }}</div>
          <div class="pt-2">
            <strong class="block mb-1">Payload Perubahan (JSON):</strong>
            <pre class="overflow-x-auto border border-[#263b3e] bg-[#263b3e] p-3 font-mono text-[11px] text-[#f8f8f1]">{{ JSON.stringify(selectedAuditDetail.detail_perubahan || {}, null, 2) }}</pre>
          </div>
        </div>

        <div class="mt-5 flex justify-end border-t border-[#ced2c8] pt-3">
          <button
            type="button"
            class="primary-button !py-2 !px-4 !text-xs font-bold cursor-pointer"
            @click="selectedAuditDetail = null"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

