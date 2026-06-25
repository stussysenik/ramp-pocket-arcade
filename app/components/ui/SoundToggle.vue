<script setup lang="ts">
/**
 * SoundToggle.vue — the arcade's one always-accessible control, mounted in
 * app.vue outside the router so it's the same button on every screen.
 */
import { useSfx } from '~/composables/useSfx'
const sfx = useSfx()
</script>

<template>
  <button
    class="snd"
    :aria-pressed="!sfx.muted.value"
    :aria-label="sfx.muted.value ? 'Turn sound on' : 'Turn sound off'"
    @click="sfx.toggle()"
  >
    <span aria-hidden="true">{{ sfx.muted.value ? '🔇' : '🔊' }}</span>
  </button>
</template>

<style scoped>
.snd {
  position: fixed;
  right: max(14px, env(safe-area-inset-right));
  bottom: max(14px, env(safe-area-inset-bottom));
  z-index: 50;
  width: 44px; height: 44px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: color-mix(in oklab, var(--surface) 82%, transparent);
  backdrop-filter: blur(8px);
  color: var(--ink);
  font-size: 18px;
  box-shadow: 0 6px 18px -10px rgba(0,0,0,.4);
  cursor: pointer;
  display: grid; place-items: center;
  transition: transform .12s ease, background .2s ease;
}
.snd:hover { transform: scale(1.08); }
.snd:active { transform: scale(.92); }
</style>
