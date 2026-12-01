<script setup>
import AppIcon from '../../../components/common/AppIcon.vue';

defineProps({
  toasts: {
    type: Array,
    default: () => [],
  },
});

const emit = defineEmits(['dismiss']);
</script>

<template>
  <div
    v-if="toasts.length > 0"
    class="fixed top-5 right-5 z-[1200] flex max-w-sm flex-col gap-2.5 w-[calc(100vw-2.5rem)] sm:w-96 pointer-events-none"
    aria-live="polite"
  >
    <div
      v-for="item in toasts"
      :key="item.id"
      role="status"
      :class="[
        'pointer-events-auto flex items-start gap-3 border p-3.5 shadow-[4px_4px_0_#263b3e] transition-all',
        item.type === 'error'
          ? 'border-[#9b1c1c] bg-[#faebeb] text-[#7f1d1d]'
          : item.type === 'warning'
            ? 'border-[#263b3e] bg-[#fdf4db] text-[#263b3e]'
            : 'border-[#263b3e] bg-[#edf6f0] text-[#184930]',
      ]"
    >
      <div
        :class="[
          'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center border',
          item.type === 'error'
            ? 'border-[#9b1c1c] bg-[#9b1c1c] text-white'
            : item.type === 'warning'
              ? 'border-[#263b3e] bg-[#edce7e] text-[#263b3e]'
              : 'border-[#184930] bg-[#285765] text-[#f8f8f1]',
        ]"
      >
        <AppIcon :name="item.type === 'error' ? 'alert' : item.type === 'warning' ? 'bell' : 'check'" :size="14" />
      </div>
      <div class="min-w-0 flex-1">
        <strong class="block text-xs font-extrabold uppercase tracking-wider">
          {{ item.title || (item.type === 'error' ? 'Terjadi Kendala' : 'Berhasil') }}
        </strong>
        <p class="mt-0.5 text-xs leading-relaxed">{{ item.message }}</p>
      </div>
      <button
        type="button"
        class="p-1 opacity-70 hover:opacity-100 cursor-pointer"
        aria-label="Tutup notifikasi"
        @click="emit('dismiss', item.id)"
      >
        <AppIcon name="close" :size="14" />
      </button>
    </div>
  </div>
</template>

