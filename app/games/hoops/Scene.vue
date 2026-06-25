<script setup lang="ts">
/**
 * Scene.vue — Ramp Hoops' 3D world. Backboard, rim, net, the ball, and your live
 * shot-arc preview. Drives the store's physics each frame and renders ball + hoop
 * straight from store state. No game logic here — the Hud owns the flick input.
 */
import { shallowRef, onUnmounted } from 'vue'
import * as THREE from 'three'
import { useLoop } from '@tresjs/core'
import { useHoopsStore, BALL_R, RIM_Y, RIM_R } from './store'

const store = useHoopsStore()

const ballRef = shallowRef<THREE.Mesh>()
const hoopRef = shallowRef<THREE.Group>()

// Live arc preview line (lime dots) — rebuilt from store.preview each frame.
const ARC_MAX = 16
const arcGeo = new THREE.BufferGeometry()
arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_MAX * 3), 3))
const arcMat = new THREE.PointsMaterial({ color: '#f58426', size: 0.18, transparent: true, opacity: 0.9 })
const arcPoints = new THREE.Points(arcGeo, arcMat)

const { onBeforeRender } = useLoop()
onBeforeRender(({ delta }) => {
  store.update(delta)
  if (ballRef.value) ballRef.value.position.set(store.ball.x, store.ball.y, store.ball.z)
  if (hoopRef.value) hoopRef.value.position.set(store.hoopX, RIM_Y, store.hoopZ)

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
  <!-- court key line -->
  <TresMesh :rotation="[-Math.PI / 2, 0, 0]" :position="[0, 0.02, 0]">
    <TresRingGeometry :args="[5.2, 5.4, 48]" />
    <TresMeshToonMaterial color="#f58426" />
  </TresMesh>

  <!-- hoop assembly: backboard + rim + net -->
  <TresGroup ref="hoopRef">
    <!-- backboard -->
    <TresMesh :position="[0, 1.1, -0.7]">
      <TresBoxGeometry :args="[3.2, 2.2, 0.12]" />
      <TresMeshToonMaterial color="#ffffff" />
    </TresMesh>
    <!-- backboard target square -->
    <TresMesh :position="[0, 0.7, -0.63]">
      <TresRingGeometry :args="[0.5, 0.58, 4]" />
      <TresMeshToonMaterial color="#f58426" />
    </TresMesh>
    <!-- rim -->
    <TresMesh :rotation="[Math.PI / 2, 0, 0]">
      <TresTorusGeometry :args="[RIM_R, 0.09, 10, 28]" />
      <TresMeshToonMaterial color="#ff5a1f" />
    </TresMesh>
    <!-- net: a translucent cone -->
    <TresMesh :position="[0, -0.7, 0]">
      <TresConeGeometry :args="[RIM_R * 0.92, 1.3, 16, 1, true]" />
      <TresMeshBasicMaterial color="#aaaab2" :transparent="true" :opacity="0.4" :side="2" :wireframe="true" />
    </TresMesh>
  </TresGroup>

  <!-- the ball -->
  <TresMesh ref="ballRef">
    <TresSphereGeometry :args="[BALL_R, 24, 24]" />
    <TresMeshToonMaterial color="#f58426" />
  </TresMesh>

  <!-- shot-arc preview -->
  <primitive :object="arcPoints" />
</template>
