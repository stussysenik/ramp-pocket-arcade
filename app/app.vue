<script setup lang="ts">
/**
 * app.vue — the arcade shell. Two layers, two responsibilities:
 *
 *   1) The 3D world  — ONE persistent <TresCanvas> that survives every route
 *      change. The active game's Scene mounts inside it; the WebGL context is
 *      never torn down, so games cross-fade as one continuous world.
 *   2) The DOM world — <NuxtPage>, the picker or a game's Hud, transitioning on
 *      its own track (the `view` CSS transition).
 *
 * The two layers talk only through the route (useActiveGame). That separation is
 * the whole point: Tres owns the canvas, Nuxt owns the DOM.
 */
import { watch } from 'vue'
import { useActiveGame, useSyncActiveGame } from '~/composables/useActiveGame'
import { useArcadeStore } from '~/stores/arcade'

// app.vue has router context: keep the shared active-game id in step with the URL
// so the canvas (separate Vue app context) can read it without inject/useRoute.
useSyncActiveGame()
const { activeGame } = useActiveGame()
const arcade = useArcadeStore()

// The accent track: when the active game changes, re-theme the whole chrome.
// The @property transition in app.css eases the colour rather than cutting.
watch(activeGame, (g) => {
  if (typeof document === 'undefined') return
  const root = document.documentElement.style
  root.setProperty('--accent', g?.accent ?? '#d6fb51')
  root.setProperty('--accent-ink', g?.ink ?? '#14131a')
  if (g) arcade.visit(g.id)
}, { immediate: true })
</script>

<template>
  <div class="fill-screen">
    <!-- 3D layer: persistent across navigation -->
    <TresCanvas
      class="fill-screen"
      window-size
      clear-color="#eef1f6"
      :shadows="false"
      :dpr="[1, 2]"
    >
      <SharedRig>
        <SceneHost />
      </SharedRig>
    </TresCanvas>

    <!-- DOM layer: picker / Hud, above the canvas, transitioning independently -->
    <div class="dom-layer">
      <NuxtPage />
    </div>

    <SoundToggle />
  </div>
</template>

<style>
.dom-layer {
  position: fixed;
  inset: 0;
  z-index: 10;
  /* let clicks fall through to the canvas where the Hud doesn't paint */
  pointer-events: none;
}
.dom-layer > * { pointer-events: auto; }
</style>
