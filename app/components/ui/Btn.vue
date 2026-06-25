<script setup lang="ts">
import { computed } from 'vue'
import { btn, type BtnProps } from './variants'

const props = defineProps<{ tone?: BtnProps['tone']; size?: BtnProps['size']; block?: boolean }>()
const cls = computed(() => btn({ tone: props.tone, size: props.size, block: props.block }))
</script>

<template>
  <button :class="cls"><slot /></button>
</template>
