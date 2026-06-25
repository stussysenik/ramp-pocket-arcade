<script setup lang="ts">
import { computed } from 'vue'
import { panel, type PanelProps } from './variants'
const props = defineProps<{ pad?: PanelProps['pad']; blur?: boolean }>()
const cls = computed(() => panel({ pad: props.pad, blur: props.blur }))
</script>

<template>
  <div :class="cls"><slot /></div>
</template>
