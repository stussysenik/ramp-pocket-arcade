<script setup lang="ts">
/**
 * Scene.vue — Ramp Ping-Pong's 3D world. A table top, a center net, two paddles
 * (player near +z, opponent far -z), and the ball. It drives the store's sim each
 * frame and renders ball + paddles straight from store state. No game logic here —
 * the Hud owns the swing input.
 */
import { shallowRef, onUnmounted } from 'vue'
import * as THREE from 'three'
import { useLoop } from '@tresjs/core'
import { usePingpongStore, PLAYER_Z, OPP_Z, NET_Z, REST_Y } from './store'

const store = usePingpongStore()

const ballRef = shallowRef<THREE.Mesh>()
const playerRef = shallowRef<THREE.Mesh>()
const oppRef = shallowRef<THREE.Mesh>()
const ballGlow = shallowRef<THREE.Mesh>()

// table surface dimensions
const TABLE_W = 11   // x span
const TABLE_L = 17   // z span (z ~ ±8.5)
const TABLE_Y = 0.45

const { onBeforeRender } = useLoop()
let t = 0
onBeforeRender(({ delta }) => {
  store.update(delta)
  t += delta

  const b = ballRef.value
  if (b) b.position.set(store.ball.x, TABLE_Y + store.ball.y, store.ball.z)
  if (ballGlow.value) ballGlow.value.position.set(store.ball.x, TABLE_Y + 0.05, store.ball.z) // shadow dot on the table

  if (playerRef.value) playerRef.value.position.set(store.paddleX, TABLE_Y + REST_Y, PLAYER_Z)
  // opponent bobs a touch for life
  if (oppRef.value) oppRef.value.position.set(store.oppX, TABLE_Y + REST_Y + Math.sin(t * 3) * 0.08, OPP_Z)
})

onUnmounted(() => { /* primitives below own no manual geometry/material */ })
</script>

<template>
  <!-- table top: a thin accent-tinted box on the ground -->
  <TresMesh :position="[0, TABLE_Y, 0]">
    <TresBoxGeometry :args="[TABLE_W, 0.5, TABLE_L]" />
    <TresMeshToonMaterial color="#1f9d7a" />
  </TresMesh>

  <!-- center line down the table (z axis) -->
  <TresMesh :position="[0, TABLE_Y + 0.26, 0]" :rotation="[-Math.PI / 2, 0, 0]">
    <TresPlaneGeometry :args="[0.12, TABLE_L - 0.4]" />
    <TresMeshToonMaterial color="#eafff7" />
  </TresMesh>

  <!-- table edge lines (white border, drawn as four thin boxes) -->
  <TresMesh :position="[0, TABLE_Y + 0.26, (TABLE_L - 0.3) / 2]" :rotation="[-Math.PI / 2, 0, 0]">
    <TresPlaneGeometry :args="[TABLE_W - 0.4, 0.18]" />
    <TresMeshToonMaterial color="#eafff7" />
  </TresMesh>
  <TresMesh :position="[0, TABLE_Y + 0.26, -(TABLE_L - 0.3) / 2]" :rotation="[-Math.PI / 2, 0, 0]">
    <TresPlaneGeometry :args="[TABLE_W - 0.4, 0.18]" />
    <TresMeshToonMaterial color="#eafff7" />
  </TresMesh>

  <!-- the net at center -->
  <TresMesh :position="[0, TABLE_Y + 0.5, NET_Z]">
    <TresBoxGeometry :args="[TABLE_W + 0.6, 1.0, 0.1]" />
    <TresMeshToonMaterial color="#ffffff" :transparent="true" :opacity="0.55" />
  </TresMesh>
  <!-- net top tape -->
  <TresMesh :position="[0, TABLE_Y + 1.0, NET_Z]">
    <TresBoxGeometry :args="[TABLE_W + 0.6, 0.12, 0.16]" />
    <TresMeshToonMaterial color="#ff5d9e" />
  </TresMesh>

  <!-- soft shadow dot under the ball -->
  <TresMesh ref="ballGlow" :rotation="[-Math.PI / 2, 0, 0]">
    <TresCircleGeometry :args="[0.34, 20]" />
    <TresMeshToonMaterial color="#0c5a45" :transparent="true" :opacity="0.45" />
  </TresMesh>

  <!-- player paddle (near camera, +z) -->
  <TresMesh ref="playerRef">
    <TresBoxGeometry :args="[1.8, 1.7, 0.3]" />
    <TresMeshToonMaterial color="#ff5d9e" />
  </TresMesh>

  <!-- opponent paddle (far, -z) -->
  <TresMesh ref="oppRef">
    <TresBoxGeometry :args="[1.8, 1.7, 0.3]" />
    <TresMeshToonMaterial color="#2e0820" />
  </TresMesh>

  <!-- the ball -->
  <TresMesh ref="ballRef">
    <TresSphereGeometry :args="[0.34, 20, 20]" />
    <TresMeshToonMaterial color="#fff6d6" />
  </TresMesh>
</template>
