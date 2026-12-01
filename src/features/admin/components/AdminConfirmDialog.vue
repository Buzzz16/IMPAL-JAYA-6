<script setup>
import { ref, watch } from 'vue';
import AppIcon from '../../../components/common/AppIcon.vue';

const props = defineProps({
  open: {
    type: Boolean,
    default: false,
  },
  eyebrow: {
    type: String,
    default: 'KONFIRMASI TINDAKAN ADMIN',
  },
  title: {
    type: String,
    default: 'Konfirmasi Tindakan',
  },
  message: {
    type: String,
    default: '',
  },
  confirmLabel: {
    type: String,
    default: 'Ya, Lanjutkan',
  },
  cancelLabel: {
    type: String,
    default: 'Batal',
  },
  danger: {
    type: Boolean,
    default: false,
  },
  requireNote: {
    type: Boolean,
    default: false,
  },
  showNote: {
    type: Boolean,
    default: false,
  },
  noteLabel: {
    type: String,
    default: 'Catatan / Alasan Tindakan',
  },
  notePlaceholder: {
    type: String,
    default: 'Tuliskan alasan atau catatan audit tindakan ini...',
  },
  notePresets: {
    type: Array,
    default: () => [],
  },
  initialNote: {
    type: String,
    default: '',
  },
  extraCheckboxLabel: {
    type: String,
    default: '',
  },
  loading: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['confirm', 'cancel']);

const noteText = ref('');
const extraChecked = ref(false);
const localError = ref('');

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      noteText.value = props.initialNote || '';
      extraChecked.value = false;
      localError.value = '';
    }
  }
);

function submitConfirm() {
  if (props.requireNote && !noteText.value.trim()) {
    localError.value = 'Catatan atau alasan tindakan wajib diisi.';
    return;
  }
  localError.value = '';
  emit('confirm', {
    note: noteText.value.trim(),
    extraChecked: extraChecked.value,
  });
}
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-[1150] flex items-center justify-center bg-[#263b3e]/65 p-4 backdrop-blur-xs"
    role="dialog"
    aria-modal="true"
    :aria-label="title"
    @click.self="!loading && emit('cancel')"
  >
    <div class="w-full max-w-lg border border-[#263b3e] bg-[#f8f8f1] p-6 sm:p-7 shadow-[6px_6px_0_#285765]">
      <div class="flex items-start justify-between gap-3">
        <div>
          <span class="eyebrow text-[#285765]">{{ eyebrow }}</span>
          <h2 class="mt-1.5 text-xl font-bold text-[#263b3e]">{{ title }}</h2>
        </div>
        <button
          type="button"
          class="p-1.5 text-[#54615b] hover:text-[#263b3e] cursor-pointer"
          :disabled="loading"
          aria-label="Tutup dialog"
          @click="emit('cancel')"
        >
          <AppIcon name="close" :size="18" />
        </button>
      </div>

      <p v-if="message" class="mt-3 text-sm leading-relaxed text-[#54615b]">
        {{ message }}
      </p>

      <div v-if="showNote || requireNote" class="mt-4">
        <label class="block text-xs font-bold text-[#263b3e] mb-1.5">
          {{ noteLabel }} <span v-if="requireNote" class="text-[#b42318]">*</span>
        </label>
        <div v-if="notePresets.length > 0" class="mb-2 flex flex-wrap gap-1.5">
          <button
            v-for="preset in notePresets"
            :key="preset"
            type="button"
            class="border border-[#aeb9ae] bg-[#f0f2e8] px-2.5 py-1 text-[11px] font-medium text-[#285765] hover:border-[#285765] hover:bg-[#edce7e]/40 cursor-pointer"
            @click="noteText = preset"
          >
            {{ preset }}
          </button>
        </div>
        <textarea
          v-model="noteText"
          rows="3"
          class="w-full border border-[#aeb9ae] bg-[#fafbf4] p-3 text-sm text-[#263b3e] focus:border-[#285765]"
          :placeholder="notePlaceholder"
        />
      </div>

      <label
        v-if="extraCheckboxLabel"
        class="mt-3 flex items-center gap-2.5 text-xs font-medium text-[#263b3e] cursor-pointer"
      >
        <input v-model="extraChecked" type="checkbox" class="h-4 w-4 accent-[#285765]" />
        <span>{{ extraCheckboxLabel }}</span>
      </label>

      <p
        v-if="localError"
        class="mt-3 border border-[#e3a0a0] bg-[#faebeb] px-3 py-2 text-xs font-medium text-[#9b1c1c]"
        role="alert"
      >
        {{ localError }}
      </p>

      <div class="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-[#ced2c8] pt-4">
        <button
          type="button"
          class="border border-[#aeb9ae] bg-[#fafaf5] px-4 py-2.5 text-xs font-bold text-[#263b3e] hover:border-[#263b3e] cursor-pointer"
          :disabled="loading"
          @click="emit('cancel')"
        >
          {{ cancelLabel }}
        </button>
        <button
          type="button"
          :class="[
            'inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold transition cursor-pointer',
            danger
              ? 'border border-[#b42318] bg-[#b42318] text-white hover:bg-[#8e1b12]'
              : 'border border-[#285765] bg-[#285765] text-[#f8f8f1] hover:bg-[#173f4d]',
          ]"
          :disabled="loading"
          @click="submitConfirm"
        >
          <span>{{ loading ? 'Memproses...' : confirmLabel }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

