<script setup>
import { onMounted, ref } from 'vue';
import { apiRequest } from '../../services/apiClient';

const faqs = ref([]);
const loading = ref(false);
const error = ref('');
const openedId = ref(null);

async function loadFaqs() {
  loading.value = true;
  error.value = '';
  try {
    const result = await apiRequest('/faq');
    faqs.value = Array.isArray(result.faqs) ? result.faqs : [];
  } catch (err) {
    error.value = err.message || 'FAQ belum dapat dimuat.';
  } finally {
    loading.value = false;
  }
}

function toggle(id) {
  openedId.value = openedId.value === id ? null : id;
}

onMounted(loadFaqs);
</script>

<template>
  <section class="faq-section">
    <div class="faq-heading">
      <span class="eyebrow">PUSAT BANTUAN</span>
      <h2>Pertanyaan yang Sering Ditanyakan</h2>
      <p>Temukan jawaban seputar PoluSee dan kualitas udara.</p>
    </div>
    <p v-if="loading" class="state">Memuat FAQ...</p>
    <p v-else-if="error" class="state error">{{ error }}</p>
    <p v-else-if="!faqs.length" class="state">Belum ada pertanyaan yang dipublikasikan.</p>
    <div v-else class="faq-accordion">
      <article v-for="item in faqs" :key="item.id_faq" class="faq-row">
        <button class="question" :aria-expanded="openedId === item.id_faq" @click="toggle(item.id_faq)">
          <span>{{ item.pertanyaan }}</span>
          <span class="chevron">{{ openedId === item.id_faq ? '−' : '+' }}</span>
        </button>
        <div v-if="openedId === item.id_faq" class="answer">
          <span class="category">{{ item.kategori }}</span>
          <p>{{ item.jawaban }}</p>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
.faq-section{max-width:900px;margin:0 auto;padding:35px 20px;color:#263b35}.faq-heading{text-align:center;margin-bottom:25px}.eyebrow{font-size:11px;font-weight:800;letter-spacing:1.3px;color:#23845b}.faq-heading h2{font-size:clamp(24px,4vw,34px);margin:9px 0}.faq-heading p,.answer p{color:#687970;line-height:1.7}.faq-accordion{display:grid;gap:10px}.faq-row{border:1px solid #e1eae4;border-radius:12px;background:white;overflow:hidden}.question{width:100%;display:flex;justify-content:space-between;align-items:center;gap:16px;text-align:left;padding:17px 19px;background:white;border:0;color:#263b35;font:inherit;font-weight:700;cursor:pointer}.chevron{font-size:22px;color:#23845b}.answer{padding:0 19px 18px}.answer p{white-space:pre-line;margin:8px 0 0}.category{font-size:11px;font-weight:800;color:#23845b}.state{text-align:center;padding:25px;color:#718078}.error{color:#a9322b}
</style>
