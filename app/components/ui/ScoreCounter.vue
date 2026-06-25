<script setup lang="ts">
/**
 * ScoreCounter.vue — the responsive score incrementer. The displayed number
 * eases to the new value (it *rolls up*, never cuts) and punches a scale-pop on
 * every gain, so a point always FEELS earned. This juice is the whole brief.
 */
import { computed, ref, watch } from 'vue'
import { useTransition, TransitionPresets } from '@vueuse/core'

const props = withDefaults(defineProps<{
  value: number
  /** roll-up duration in ms */
  duration?: number
  /** fixed decimals */
  digits?: number
}>(), { duration: 420, digits: 0 })

const source = ref(props.value)
const output = useTransition(source, {
  duration: props.duration,
  transition: TransitionPresets.easeOutExpo,
})

const popping = ref(false)
let popTimer: ReturnType<typeof setTimeout> | null = null

watch(() => props.value, (next, prev) => {
  source.value = next
  if (next > (prev ?? 0)) {
    popping.value = false
    // restart the pop animation on every gain
    requestAnimationFrame(() => {
      popping.value = true
      if (popTimer) clearTimeout(popTimer)
      popTimer = setTimeout(() => (popping.value = false), 300)
    })
  }
})

const display = computed(() =>
  Math.round(output.value).toLocaleString('en-US', {
    minimumFractionDigits: props.digits,
    maximumFractionDigits: props.digits,
  }),
)
</script>

<template>
  <span class="tabular-nums" :class="{ pop: popping }">{{ display }}</span>
</template>

<style scoped>
.tabular-nums { font-variant-numeric: tabular-nums; display: inline-block; }
</style>
