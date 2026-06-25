<script setup lang="ts">
/**
 * AttractScene.vue — the home marquee's idle 3D backdrop. A slow carousel of the
 * roster's signature shapes orbiting on the shared stage: the village, breathing,
 * before you pick a cabinet. Lives in the persistent canvas so entering a game
 * feels like the same world continuing.
 */
import { shallowRef } from 'vue'
import * as THREE from 'three'
import { useLoop } from '@tresjs/core'
import { GAMES } from '~/games/registry'

const group = shallowRef<THREE.Group>()

// One floating token per game, ringed around the stage in registry order.
const tokens = GAMES.map((g, i) => {
  const a = (i / GAMES.length) * Math.PI * 2
  return { id: g.id, accent: g.accent, angle: a, radius: 3.1, phase: i * 1.3 }
})

const { onBeforeRender } = useLoop()
onBeforeRender(({ elapsed }) => {
  if (group.value) group.value.rotation.y = elapsed * 0.25
})
</script>

<template>
  <TresGroup ref="group" :position="[0, 1.25, 0]">
    <TresMesh
      v-for="t in tokens"
      :key="t.id"
      :position="[Math.cos(t.angle) * t.radius, 0, Math.sin(t.angle) * t.radius]"
    >
      <TresIcosahedronGeometry :args="[0.62, 0]" />
      <TresMeshToonMaterial :color="t.accent" />
    </TresMesh>

    <!-- Centre marquee token. -->
    <TresMesh :position="[0, 0, 0]">
      <TresTorusGeometry :args="[0.9, 0.18, 12, 32]" />
      <TresMeshToonMaterial color="#d6fb51" />
    </TresMesh>
  </TresGroup>
</template>
