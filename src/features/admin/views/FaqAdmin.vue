<script setup>
import { computed, onMounted, ref } from 'vue';
import { apiRequest } from '../../../services/apiClient';
import AdminConfirmDialog from '../components/AdminConfirmDialog.vue';

const emit = defineEmits(['notify']);

const faqs = ref([]);
const loading = ref(false);
const saving = ref(false);
const deleting = ref(false);
const deleteTarget = ref(null);
const error = ref('');
const notice = ref('');
const search = ref('');
const statusFilter = ref('SEMUA');
const editorOpen = ref(false);
const editingId = ref(null);
const form = ref(emptyForm());

function emptyForm() {
  return {
    pertanyaan: '',
    jawaban: '',
    kategori: 'Umum',
    status_publikasi: 'DRAFT',
    urutan: 0,
  };
}

const filteredFaqs = computed(() => {
  const q = search.value.trim().toLowerCase();
  return faqs.value.filter((item) => {
    const matchesText = !q ||
      `${item.pertanyaan} ${item.jawaban} ${item.kategori}`.toLowerCase().includes(q);
    const matchesStatus = statusFilter.value === 'SEMUA' ||
      item.status_publikasi === statusFilter.value;
    return matchesText && matchesStatus;
  });
});

async function loadFaqs() {
  loading.value = true;
  error.value = '';
  try {
    const result = await apiRequest('/admin/faq');
    faqs.value = Array.isArray(result.faqs) ? result.faqs : [];
  } catch (err) {
    error.value = err.message || 'FAQ gagal dimuat. Pastikan admin sudah login.';
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  editingId.value = null;
  form.value = emptyForm();
  error.value = '';
  notice.value = '';
  editorOpen.value = true;
}

function openEdit(item) {
  editingId.value = item.id_faq;
  form.value = {
    pertanyaan: item.pertanyaan,
    jawaban: item.jawaban,
    kategori: item.kategori || 'Umum',
    status_publikasi: item.status_publikasi,
    urutan: Number(item.urutan || 0),
  };
  error.value = '';
  notice.value = '';
  editorOpen.value = true;
}

async function saveFaq() {
  if (!form.value.pertanyaan.trim() || !form.value.jawaban.trim()) {
    error.value = 'Pertanyaan dan jawaban wajib diisi.';
    return;
  }
  saving.value = true;
  error.value = '';
  try {
    const payload = {
      ...form.value,
      pertanyaan: form.value.pertanyaan.trim(),
      jawaban: form.value.jawaban.trim(),
      kategori: form.value.kategori.trim() || 'Umum',
      urutan: Number(form.value.urutan || 0),
    };
    if (editingId.value) {
      await apiRequest(`/admin/faq/${editingId.value}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      notice.value = 'FAQ berhasil diperbarui.';
      emit('notify', { type: 'success', title: 'FAQ Diperbarui', message: 'FAQ berhasil diperbarui.' });
    } else {
      await apiRequest('/admin/faq', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      notice.value = 'FAQ berhasil ditambahkan.';
      emit('notify', { type: 'success', title: 'FAQ Ditambahkan', message: 'FAQ berhasil ditambahkan.' });
    }
    editorOpen.value = false;
    await loadFaqs();
  } catch (err) {
    error.value = err.message || 'FAQ gagal disimpan.';
  } finally {
    saving.value = false;
  }
}

function promptRemoveFaq(item) {
  deleteTarget.value = item;
  error.value = '';
  notice.value = '';
}

async function confirmRemoveFaq() {
  if (!deleteTarget.value) return;
  deleting.value = true;
  error.value = '';
  notice.value = '';
  try {
    await apiRequest(`/admin/faq/${deleteTarget.value.id_faq}`, { method: 'DELETE' });
    notice.value = 'FAQ berhasil dihapus.';
    emit('notify', { type: 'success', title: 'FAQ Dihapus', message: 'FAQ berhasil dihapus.' });
    deleteTarget.value = null;
    await loadFaqs();
  } catch (err) {
    error.value = err.message || 'FAQ gagal dihapus.';
    emit('notify', { type: 'error', title: 'Gagal Menghapus FAQ', message: error.value });
  } finally {
    deleting.value = false;
  }
}

onMounted(loadFaqs);
</script>

<template>
  <section class="faq-admin">
    <header class="page-head">
      <div>
        <span class="eyebrow">ADMIN / KOMUNITAS</span>
        <h1>Kelola FAQ Komunitas</h1>
        <p>Atur pertanyaan dan jawaban yang akan membantu pengguna PoluSee.</p>
      </div>
      <button class="primary" @click="openCreate">+ Tambah FAQ</button>
    </header>

    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <p v-if="error && !editorOpen" class="error" role="alert">{{ error }}</p>

    <div class="toolbar">
      <input v-model="search" type="search" placeholder="Cari pertanyaan, jawaban, kategori..." />
      <select v-model="statusFilter" aria-label="Filter status">
        <option value="SEMUA">Semua status</option>
        <option value="PUBLISHED">Dipublikasikan</option>
        <option value="DRAFT">Draft</option>
      </select>
      <button class="secondary" :disabled="loading" @click="loadFaqs">
        {{ loading ? 'Memuat...' : 'Muat ulang' }}
      </button>
    </div>

    <form v-if="editorOpen" class="editor" @submit.prevent="saveFaq">
      <div class="editor-title">
        <h2>{{ editingId ? 'Edit FAQ' : 'Tambah FAQ' }}</h2>
        <button type="button" class="plain" @click="editorOpen = false">Tutup</button>
      </div>
      <label>
        Pertanyaan
        <input v-model="form.pertanyaan" maxlength="250" required placeholder="Contoh: Apa itu AQI?" />
      </label>
      <label>
        Jawaban
        <textarea v-model="form.jawaban" rows="5" required placeholder="Tuliskan jawaban yang jelas dan mudah dipahami..." />
      </label>
      <div class="form-grid">
        <label>
          Kategori
          <input v-model="form.kategori" maxlength="80" placeholder="Umum, AQI, Akun..." />
        </label>
        <label>
          Urutan tampil
          <input v-model.number="form.urutan" type="number" min="0" step="1" />
        </label>
        <label>
          Status
          <select v-model="form.status_publikasi">
            <option value="DRAFT">Draft</option>
            <option value="PUBLISHED">Publikasikan</option>
          </select>
        </label>
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="actions">
        <button type="button" class="secondary" @click="editorOpen = false">Batal</button>
        <button class="primary" :disabled="saving">
          {{ saving ? 'Menyimpan...' : 'Simpan FAQ' }}
        </button>
      </div>
    </form>

    <div v-if="loading" class="empty">Memuat data FAQ...</div>
    <div v-else-if="!filteredFaqs.length" class="empty">
      Belum ada FAQ yang sesuai. Klik “Tambah FAQ” untuk membuat pertanyaan pertama.
    </div>

    <div v-else class="faq-list">
      <article v-for="item in filteredFaqs" :key="item.id_faq" class="faq-item">
        <div class="faq-item-main">
          <div class="meta">
            <span class="category">{{ item.kategori }}</span>
            <span :class="['status', item.status_publikasi === 'PUBLISHED' ? 'published' : 'draft']">
              {{ item.status_publikasi === 'PUBLISHED' ? 'Dipublikasikan' : 'Draft' }}
            </span>
          </div>
          <h3>{{ item.pertanyaan }}</h3>
          <p>{{ item.jawaban }}</p>
          <small>Urutan tampil: {{ item.urutan }}</small>
        </div>
        <div class="item-actions">
          <button class="secondary" @click="openEdit(item)">Edit</button>
          <button class="danger" @click="promptRemoveFaq(item)">Hapus</button>
        </div>
      </article>
    </div>

    <AdminConfirmDialog
      :open="Boolean(deleteTarget)"
      eyebrow="HAPUS FAQ KOMUNITAS"
      title="Hapus pertanyaan FAQ ini?"
      :message="deleteTarget ? `FAQ &quot;${deleteTarget.pertanyaan}&quot; akan dihapus permanen.` : ''"
      confirm-label="Ya, Hapus FAQ"
      danger
      :loading="deleting"
      @confirm="confirmRemoveFaq"
      @cancel="deleteTarget = null"
    />
  </section>
</template>

<style scoped>
.faq-admin{color:#263b3e}
.page-head{display:flex;justify-content:space-between;align-items:flex-start;gap:18px;margin-bottom:22px}
.eyebrow{font-size:12px;font-weight:600;letter-spacing:.06em;color:#54615b}
h1{font-family:Manrope,sans-serif;font-size:24px;font-weight:700;letter-spacing:-.04em;color:#263b3e;margin:8px 0}
.page-head p{color:#54615b;font-size:14px;margin:0;line-height:1.6}
.toolbar{display:flex;gap:10px;margin:20px 0;flex-wrap:wrap}
input,textarea,select{box-sizing:border-box;width:100%;border:1px solid #aeb9ae;border-radius:0;padding:10px 12px;background:#f8f8f1;color:#263b3e;font:inherit;font-size:14px}
.toolbar input{flex:1;min-width:220px}
.toolbar select{width:auto;min-width:150px}
button{border:1px solid #aeb9ae;border-radius:0;padding:9px 14px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
button:disabled{opacity:.55;cursor:not-allowed}
.primary{background:#285765;border-color:#285765;color:#f8f8f1}
.secondary{background:#fff;color:#285765;border-color:#285765}
.danger{background:#fff;color:#9b1c1c;border-color:#9b1c1c}
.plain{background:transparent;color:#285765;border-color:transparent}
button.primary:hover:not(:disabled){background:#173f4d;border-color:#173f4d}
button.secondary:hover:not(:disabled){background:#285765;color:#f8f8f1}
button.danger:hover:not(:disabled){background:#9b1c1c;color:#fff}
.editor{background:#fafaf5;border:1px solid #aeb9ae;border-radius:0;padding:20px;margin:18px 0}
.editor-title,.actions{display:flex;justify-content:space-between;align-items:center;gap:12px}
.editor h2{font-family:Manrope,sans-serif;color:#263b3e;margin:0 0 15px}
.editor label{display:block;font-size:13px;font-weight:700;color:#263b3e;margin:13px 0}
.editor label input,.editor label textarea,.editor label select{display:block;margin-top:7px;font-weight:400}
.form-grid{display:grid;grid-template-columns:2fr 1fr 1fr;gap:12px}
.actions{justify-content:flex-end;margin-top:15px}
.faq-list{display:grid;gap:0;border:1px solid #aeb9ae}
.faq-item{display:flex;justify-content:space-between;gap:18px;align-items:flex-start;border-bottom:1px solid #ced2c8;padding:16px;background:#f8f8f1}
.faq-item:last-child{border-bottom:0}
.meta{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.category,.status{font-size:11px;font-weight:800;border:1px solid #ced2c8;padding:4px 8px;background:#f0f2e8;color:#285765}
.status.published{border-color:rgba(36,94,54,.4);background:#eef6ed;color:#245e36}
.status.draft{border-color:#c79854;background:#fdf4db;color:#855a10}
.faq-item h3{font-family:Manrope,sans-serif;font-size:16px;color:#263b3e;margin:12px 0 7px}
.faq-item p{color:#54615b;font-size:14px;line-height:1.65;white-space:pre-line;margin:0 0 8px}
.faq-item small{color:#54615b}
.item-actions{display:flex;gap:7px;flex-shrink:0}
.empty{padding:28px;text-align:center;color:#54615b;border:1px dashed #ced2c8;border-radius:0;background:#f8f8f1}
.notice,.error{padding:11px 13px;border-radius:0;margin:12px 0;font-size:13px}
.notice{background:#eef6ed;color:#245e36;border:1px solid rgba(36,94,54,.4)}
.error{background:#faebeb;color:#9b1c1c;border:1px solid rgba(155,28,28,.4)}
@media(max-width:650px){.page-head,.faq-item{flex-direction:column}.form-grid{grid-template-columns:1fr}.item-actions{width:100%}.item-actions button{flex:1}}
</style>
