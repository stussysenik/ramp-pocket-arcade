<script setup lang="ts">
/**
 * Scene.vue — Ramp Skate's 3D world (the Tres half). Builds the ramp, the
 * skater, and the neon ghost-trail, and drives the store's sim each frame. It
 * holds NO game logic — it reads the store's pose and renders it. The Hud (DOM)
 * is a sibling, not a child: Nuxt and Tres, different files.
 */
import { shallowRef, onUnmounted } from 'vue'
import * as THREE from 'three'
import { useLoop } from '@tresjs/core'
import { buildRampGeometry } from './halfpipe'
import { useSkateStore, trailPoints } from './store'

const store = useSkateStore()

const rampGeo = buildRampGeometry()

// Ghost trail: a single line whose positions we rewrite from the ring buffer.
const TRAIL_LEN = trailPoints.length
const trailGeo = new THREE.BufferGeometry()
trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_LEN * 3), 3))
const trailMat = new THREE.LineBasicMaterial({ color: '#d6fb51', transparent: true, opacity: 0.8 })
const trailLine = new THREE.Line(trailGeo, trailMat)

const skater = shallowRef<THREE.Group>()

const { onBeforeRender } = useLoop()
onBeforeRender(({ delta }) => {
  store.update(delta)

  // Drive the skater group from the pose.
  const g = skater.value
  if (g) {
    g.position.set(store.pose.x, store.pose.y + 0.55, store.pose.z)
    g.rotation.set(store.pose.shuv, store.pose.yaw, store.pose.slope * 0.6 + store.pose.roll)
    const sq = store.pose.squash
    g.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq))
  }

  // Rewrite the trail positions from the ring buffer (oldest → newest).
  const pos = trailGeo.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < TRAIL_LEN; i++) {
    const v = trailPoints[i]
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  pos.needsUpdate = true
  if (store.activeTrick) trailMat.color.set(store.activeTrick.color)
  else trailMat.color.set('#d6fb51')
})

onUnmounted(() => {
  rampGeo.dispose(); trailGeo.dispose(); trailMat.dispose()
})
</script>

<template>
  <!-- The ramp -->
  <TresMesh :geometry="rampGeo" :position="[0, 0, 0]">
    <TresMeshToonMaterial color="#3b3a48" />
  </TresMesh>

  <!-- Coping highlights at each lip -->
  <TresMesh :position="[13, 7, 0]">
    <TresBoxGeometry :args="[0.3, 0.3, 20]" />
    <TresMeshToonMaterial color="#d6fb51" />
  </TresMesh>
  <TresMesh :position="[-13, 7, 0]">
    <TresBoxGeometry :args="[0.3, 0.3, 20]" />
    <TresMeshToonMaterial color="#d6fb51" />
  </TresMesh>

  <!-- The neon ghost-trail -->
  <primitive :object="trailLine" />

  <!-- The skater: board + body, driven by the pose -->
  <TresGroup ref="skater">
    <TresMesh :position="[0, 0, 0]">
      <TresBoxGeometry :args="[1.5, 0.16, 0.5]" />
      <TresMeshToonMaterial color="#14131a" />
    </TresMesh>
    <TresMesh :position="[0, 0.7, 0]">
      <TresCapsuleGeometry :args="[0.28, 0.8, 4, 8]" />
      <TresMeshToonMaterial color="#f58426" />
    </TresMesh>
  </TresGroup>
</template>
