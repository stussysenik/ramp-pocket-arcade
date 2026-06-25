<script setup lang="ts">
/**
 * Scene.vue — Ramp Soccer's 3D world. A goal frame (posts + crossbar + net) sits
 * ahead, a keeper slides across the mouth, the ball waits near the player, and a
 * live bend-it arc preview curls during the drag. Drives the store's physics each
 * frame and renders ball + keeper straight from store state. No game logic here —
 * the Hud owns the flick input.
 */
import { shallowRef, onUnmounted } from 'vue'
import * as THREE from 'three'
import { useLoop } from '@tresjs/core'
import { useSoccerStore, BALL_R, GOAL_Z, GOAL_HALF_W, CROSSBAR_Y, POST_R, KEEPER_Y } from './store'

const store = useSoccerStore()

const ballRef = shallowRef<THREE.Mesh>()
const keeperRef = shallowRef<THREE.Group>()

// Live arc preview (curling accent dots) — rebuilt from store.preview each frame.
const ARC_MAX = 26
const arcGeo = new THREE.BufferGeometry()
arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_MAX * 3), 3))
const arcMat = new THREE.PointsMaterial({ color: '#5b8cff', size: 0.16, transparent: true, opacity: 0.92 })
const arcPoints = new THREE.Points(arcGeo, arcMat)

const { onBeforeRender } = useLoop()
onBeforeRender(({ delta }) => {
  store.update(delta)
  if (ballRef.value) ballRef.value.position.set(store.ball.x, store.ball.y, store.ball.z)
  if (keeperRef.value) keeperRef.value.position.set(store.keeperX, KEEPER_Y, GOAL_Z + 0.2)

  const pos = arcGeo.getAttribute('position') as THREE.BufferAttribute
  const pv = store.preview
  for (let i = 0; i < ARC_MAX; i++) {
    const p = pv[i]
    if (p) pos.setXYZ(i, p.x, p.y, p.z)
    else pos.setXYZ(i, 0, -100, 0) // park unused points off-screen
  }
  pos.needsUpdate = true
  arcGeo.setDrawRange(0, pv.length)
})

onUnmounted(() => { arcGeo.dispose(); arcMat.dispose() })
</script>

<template>
  <!-- penalty-spot ring near the ball -->
  <TresMesh :rotation="[-Math.PI / 2, 0, 0]" :position="[0, 0.02, 7]">
    <TresRingGeometry :args="[0.5, 0.62, 32]" />
    <TresMeshToonMaterial color="#5b8cff" />
  </TresMesh>

  <!-- goal-line marker -->
  <TresMesh :rotation="[-Math.PI / 2, 0, 0]" :position="[0, 0.02, GOAL_Z]">
    <TresPlaneGeometry :args="[GOAL_HALF_W * 2 + 0.6, 0.12]" />
    <TresMeshToonMaterial color="#5b8cff" />
  </TresMesh>

  <!-- goal frame: left post + right post + crossbar -->
  <TresMesh :position="[-GOAL_HALF_W, CROSSBAR_Y / 2, GOAL_Z]">
    <TresBoxGeometry :args="[POST_R * 2, CROSSBAR_Y, POST_R * 2]" />
    <TresMeshToonMaterial color="#ffffff" />
  </TresMesh>
  <TresMesh :position="[GOAL_HALF_W, CROSSBAR_Y / 2, GOAL_Z]">
    <TresBoxGeometry :args="[POST_R * 2, CROSSBAR_Y, POST_R * 2]" />
    <TresMeshToonMaterial color="#ffffff" />
  </TresMesh>
  <TresMesh :position="[0, CROSSBAR_Y, GOAL_Z]">
    <TresBoxGeometry :args="[GOAL_HALF_W * 2 + POST_R * 2, POST_R * 2, POST_R * 2]" />
    <TresMeshToonMaterial color="#ffffff" />
  </TresMesh>

  <!-- net: a translucent wireframe plane behind the frame -->
  <TresMesh :position="[0, CROSSBAR_Y / 2, GOAL_Z - 0.9]">
    <TresPlaneGeometry :args="[GOAL_HALF_W * 2, CROSSBAR_Y, 12, 8]" />
    <TresMeshBasicMaterial color="#aab2cc" :transparent="true" :opacity="0.4" :side="2" :wireframe="true" />
  </TresMesh>
  <!-- net roof -->
  <TresMesh :rotation="[Math.PI / 2, 0, 0]" :position="[0, CROSSBAR_Y, GOAL_Z - 0.45]">
    <TresPlaneGeometry :args="[GOAL_HALF_W * 2, 0.9, 12, 4]" />
    <TresMeshBasicMaterial color="#aab2cc" :transparent="true" :opacity="0.3" :side="2" :wireframe="true" />
  </TresMesh>

  <!-- keeper: a box that slides across the mouth -->
  <TresGroup ref="keeperRef">
    <TresMesh>
      <TresBoxGeometry :args="[1.0, 1.9, 0.5]" />
      <TresMeshToonMaterial color="#2f3d66" />
    </TresMesh>
    <!-- jersey accent -->
    <TresMesh :position="[0, 0.2, 0.27]">
      <TresBoxGeometry :args="[1.0, 0.6, 0.04]" />
      <TresMeshToonMaterial color="#5b8cff" />
    </TresMesh>
  </TresGroup>

  <!-- the ball -->
  <TresMesh ref="ballRef">
    <TresSphereGeometry :args="[BALL_R, 24, 24]" />
    <TresMeshToonMaterial color="#ffffff" />
  </TresMesh>

  <!-- bend-it arc preview -->
  <primitive :object="arcPoints" />
</template>
