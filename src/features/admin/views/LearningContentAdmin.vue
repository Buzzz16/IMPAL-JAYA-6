<script setup>
import { computed, onMounted, ref } from 'vue';
import { apiRequest } from '../../../services/apiClient';

const items = ref([]);
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const notice = ref('');
const search = ref('');
const statusFilter = ref('SEMUA');
const editingId = ref(null);
const editorOpen = ref(false);

function blankForm() {
  return {
    judul: '',
    kategori: 'Kenali udara',
    isi_materi: '',
    media_url: '',
    status_publikasi: 'DRAFT',
  };
}
const form = ref(blankForm());

const filteredItems = computed(() => {
  const q = search.value.trim().toLowerCase();
  return items.value.filter((item) => {
    const textMatch = !q || `${item.judul_konten} ${item.kategori_topik} ${item.isi_materi}`.toLowerCase().includes(q);
    const statusMatch = statusFilter.value === 'SEMUA' || item.status_publikasi === statusFilter.value;
    return textMatch && statusMatch;
  });
});

async function loadItems() {
  loading.value = true;
  error.value = '';
  try {
    const result = await apiRequest('/admin/edukasi');
    const data = result?.data ?? result;
    items.value = Array.isArray(data) ? data : (data?.items ?? data?.list_edukasi ?? []);
  } catch (err) {
    error.value = err.message || 'Materi gagal dimuat. Pastikan admin sudah login.';
  } finally {
    loading.value = false;
  }
}

function createItem() {
  editingId.value = null;
  form.value = blankForm();
  editorOpen.value = true;
  error.value = '';
}

function editItem(item) {
  editingId.value = item.id_konten;
  form.value = {
    judul: item.judul_konten || '',
    kategori: item.kategori_topik || 'Kenali udara',
    isi_materi: item.isi_materi || '',
    media_url: item.media_url || '',
    status_publikasi: item.status_publikasi || 'DRAFT',
  };
  editorOpen.value = true;
  error.value = '';
}

async function saveItem() {
  if (!form.value.judul.trim() || !form.value.isi_materi.trim()) {
    error.value = 'Judul dan isi materi wajib diisi.';
    return;
  }
  saving.value = true;
  error.value = '';
  try {
    const payload = {
      ...(editingId.value ? { id_konten: editingId.value } : {}),
      judul: form.value.judul.trim(),
      kategori: form.value.kategori,
      isi_materi: form.value.isi_materi.trim(),
      media_url: form.value.media_url.trim(),
      status_publikasi: form.value.status_publikasi,
    };
    await apiRequest(editingId.value ? `/admin/edukasi/${editingId.value}` : '/admin/edukasi', {
      method: editingId.value ? 'PUT' : 'POST',
      body: JSON.stringify(payload),
    });
    notice.value = editingId.value ? 'Materi berhasil diperbarui.' : 'Materi berhasil ditambahkan.';
    editorOpen.value = false;
    await loadItems();
  } catch (err) {
    error.value = err.message || 'Materi gagal disimpan.';
  } finally {
    saving.value = false;
  }
}

async function deleteItem(item) {
  if (!window.confirm(`Hapus materi "${item.judul_konten}"?`)) return;
  error.value = '';
  notice.value = '';
  try {
    await apiRequest(`/admin/edukasi/${item.id_konten}`, { method: 'DELETE' });
    notice.value = 'Materi berhasil dihapus.';
    await loadItems();
  } catch (err) {
    error.value = err.message || 'Materi gagal dihapus.';
  }
}

onMounted(loadItems);
</script>

<template>
  <section class="learning-admin">
    <header class="head">
      <div>
        <span class="eyebrow">ADMIN / EDUKASI</span>
        <h1>Kelola Materi Belajar</h1>
        <p>Tambah, ubah, simpan sebagai draft, atau publikasikan materi PoluSee.</p>
      </div>
      <button class="primary" @click="createItem">+ Tambah materi</button>
    </header>

    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <p v-if="error && !editorOpen" class="error" role="alert">{{ error }}</p>

    <div class="toolbar">
      <input v-model="search" type="search" placeholder="Cari judul atau isi materi..." />
      <select v-model="statusFilter">
        <option value="SEMUA">Semua status</option>
        <option value="PUBLISHED">Dipublikasikan</option>
        <option value="DRAFT">Draft</option>
        <option value="ARCHIVED">Diarsipkan</option>
      </select>
      <button class="secondary" :disabled="loading" @click="loadItems">Muat ulang</button>
    </div>

    <form v-if="editorOpen" class="editor" @submit.prevent="saveItem">
      <div class="editor-head">
        <h2>{{ editingId ? 'Edit materi' : 'Materi baru' }}</h2>
        <button type="button" class="plain" @click="editorOpen = false">Tutup</button>
      </div>
      <label>Judul materi
        <input v-model="form.judul" maxlength="150" required />
      </label>
      <label>Kategori
        <select v-model="form.kategori">
          <option>Kenali udara</option>
          <option>Bahaya polusi</option>
          <option>Perlindungan diri</option>
          <option>Kesehatan</option>
          <option>Aktivitas sehari-hari</option>
          <option>Lingkungan</option>
        </select>
      </label>
      <label>Isi materi
        <textarea v-model="form.isi_materi" rows="9" required placeholder="Tulis materi edukasi di sini..." />
      </label>
      <label>URL cover (opsional)
        <input v-model="form.media_url" type="url" placeholder="https://..." />
      </label>
      <label>Status publikasi
        <select v-model="form.status_publikasi">
          <option value="DRAFT">Draft (belum terlihat publik)</option>
          <option value="PUBLISHED">Publikasikan</option>
          <option value="ARCHIVED">Arsipkan</option>
        </select>
      </label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="actions">
        <button type="button" class="secondary" @click="editorOpen = false">Batal</button>
        <button class="primary" :disabled="saving">{{ saving ? 'Menyimpan...' : 'Simpan materi' }}</button>
      </div>
    </form>

    <div v-if="loading" class="empty">Memuat materi...</div>
    <div v-else-if="!filteredItems.length" class="empty">Belum ada materi yang sesuai.</div>
    <div v-else class="table-wrap">
      <table>
        <thead><tr><th>Judul</th><th>Kategori</th><th>Status</th><th>Aksi</th></tr></thead>
        <tbody>
          <tr v-for="item in filteredItems" :key="item.id_konten">
            <td><strong>{{ item.judul_konten }}</strong><small>{{ (item.isi_materi || '').slice(0, 100) }}...</small></td>
            <td>{{ item.kategori_topik }}</td>
            <td><span :class="['status', item.status_publikasi === 'PUBLISHED' ? 'published' : 'draft']">{{ item.status_publikasi }}</span></td>
            <td><div class="actions-inline"><button class="secondary" @click="editItem(item)">Edit</button><button class="danger" @click="deleteItem(item)">Hapus</button></div></td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="hint">Materi berstatus PUBLISHED ditampilkan oleh endpoint publik edukasi PoluSee. Draft hanya terlihat di panel admin.</p>
  </section>
</template>

<style scoped>
.learning-admin{color:#263b3e}
.head{display:flex;justify-content:space-between;align-items:flex-start;gap:18px;margin-bottom:22px}
.eyebrow{font-size:12px;font-weight:600;letter-spacing:.06em;color:#54615b}
h1{font-family:Manrope,sans-serif;font-size:24px;font-weight:700;letter-spacing:-.04em;color:#263b3e;margin:8px 0}
.head p,.hint{color:#54615b;font-size:14px;line-height:1.6}
.primary,.secondary,.danger,.plain{border:1px solid #aeb9ae;border-radius:0;padding:9px 14px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.primary{background:#285765;border-color:#285765;color:#f8f8f1}
.secondary{background:#fff;border-color:#285765;color:#285765}
.danger{background:#fff;border-color:#9b1c1c;color:#9b1c1c}
.plain{background:transparent;border-color:transparent;color:#285765}
button.primary:hover:not(:disabled){background:#173f4d;border-color:#173f4d}
button.secondary:hover:not(:disabled){background:#285765;color:#f8f8f1}
button.danger:hover:not(:disabled){background:#9b1c1c;color:#fff}
button:disabled{opacity:.55;cursor:not-allowed}
.toolbar{display:flex;gap:10px;flex-wrap:wrap;margin:20px 0}
.toolbar input{flex:1;min-width:220px}
input,textarea,select{box-sizing:border-box;width:100%;border:1px solid #aeb9ae;border-radius:0;padding:10px 12px;background:#f8f8f1;color:#263b3e;font:inherit;font-size:14px}
.toolbar select{width:auto}
.editor{padding:20px;border:1px solid #aeb9ae;border-radius:0;background:#fafaf5;margin:18px 0}
.editor h2{font-family:Manrope,sans-serif;color:#263b3e}
.editor-head,.actions{display:flex;justify-content:space-between;align-items:center;gap:12px}
.editor label{display:block;font-size:13px;font-weight:700;color:#263b3e;margin:13px 0}
.editor label input,.editor label textarea,.editor label select{display:block;margin-top:7px;font-weight:400}
.actions{justify-content:flex-end;margin-top:15px}
.table-wrap{overflow:auto;border:1px solid #aeb9ae;border-radius:0}
table{width:100%;border-collapse:collapse;background:#f8f8f1;color:#263b3e}
th,td{text-align:left;padding:13px;border-bottom:1px solid #ced2c8;vertical-align:top}
th{background:#edce7e;color:#263b3e;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.04em}
td{font-size:14px}
td small{display:block;color:#54615b;margin-top:5px;max-width:380px;line-height:1.5}
.status{display:inline-block;font-size:11px;font-weight:800;padding:4px 8px;border:1px solid rgba(36,94,54,.4)}
.published{background:#eef6ed;color:#245e36}
.draft{background:#fdf4db;color:#855a10;border-color:#c79854}
.actions-inline{display:flex;gap:7px}
.empty{padding:28px;text-align:center;color:#54615b;border:1px dashed #ced2c8;border-radius:0;background:#f8f8f1}
.notice,.error{padding:11px 13px;border-radius:0;margin:12px 0;font-size:13px}
.notice{background:#eef6ed;color:#245e36;border:1px solid rgba(36,94,54,.4)}
.error{background:#faebeb;color:#9b1c1c;border:1px solid rgba(155,28,28,.4)}
.hint{margin-top:18px}
@media(max-width:650px){.head{flex-direction:column}.actions-inline{flex-direction:column}}
</style>
