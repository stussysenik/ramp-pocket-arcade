<script setup lang="ts">
/**
 * Scene.vue — Ramp Billiards' 3D world (the Tres half). A felt table laid flat on
 * the ground, six rails, six dark pockets, the cue ball + colored object balls,
 * and a live aim line. Holds NO game logic: it drives the store's sim each frame
 * and renders every ball straight from store state. The Hud (DOM sibling) owns the
 * drag input. Geometries/materials are disposed on unmount.
 */
import { shallowRef, onUnmounted, watch } from 'vue'
import * as THREE from 'three'
import { useLoop } from '@tresjs/core'
import {
  useBilliardsStore, BALL_R, TABLE_Y, POCKET_R, POCKETS,
  TABLE_MINX, TABLE_MAXX, TABLE_MINZ, TABLE_MAXZ,
} from './store'

const store = useBilliardsStore()

const TABLE_W = TABLE_MAXX - TABLE_MINX
const TABLE_D = TABLE_MAXZ - TABLE_MINZ
const TABLE_CX = (TABLE_MINX + TABLE_MAXX) / 2
const TABLE_CZ = (TABLE_MINZ + TABLE_MAXZ) / 2
const RAIL_T = 0.36   // rail thickness
const RAIL_H = 0.5

// ── pooled ball meshes, kept in sync with store.balls by id ──────────
const MAX_BALLS = 16
const ballGeo = new THREE.SphereGeometry(BALL_R, 24, 24)
const ballMeshes: THREE.Mesh[] = []
const ballMats: THREE.MeshToonMaterial[] = []
const ballGroup = shallowRef<THREE.Group>()

function ensureMeshes() {
  const g = ballGroup.value
  if (!g) return
  while (ballMeshes.length < MAX_BALLS) {
    const mat = new THREE.MeshToonMaterial({ color: '#ffffff' })
    const mesh = new THREE.Mesh(ballGeo, mat)
    mesh.visible = false
    ballMats.push(mat); ballMeshes.push(mesh); g.add(mesh)
  }
}
watch(ballGroup, ensureMeshes, { immediate: true })

// ── aim line (a thin lime line from the cue ball in the shot dir) ────
const aimGeo = new THREE.BufferGeometry()
aimGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * 3), 3))
const aimMat = new THREE.LineBasicMaterial({ color: '#06231a', transparent: true, opacity: 0.85 })
const aimLine = new THREE.Line(aimGeo, aimMat)
aimLine.visible = false

const { onBeforeRender } = useLoop()
onBeforeRender(({ delta }: { delta: number }) => {
  store.update(delta)
  ensureMeshes()

  const list = store.balls
  for (let i = 0; i < MAX_BALLS; i++) {
    const mesh = ballMeshes[i]
    const mat = ballMats[i]
    if (!mesh || !mat) continue
    const b = list[i]
    if (b && b.live) {
      mesh.visible = true
      mesh.position.set(b.x, TABLE_Y, b.z)
      if (mat.color.getHexString() !== b.color.replace('#', '').toLowerCase()) mat.color.set(b.color)
    } else {
      mesh.visible = false
    }
  }

  // aim line: only while aiming, from the cue ball along aimDir, length ∝ power
  const cue = list.find(b => b.cue && b.live)
  if (store.aiming && cue && store.power > 0.01) {
    const len = 1 + store.power * 6
    const pos = aimGeo.getAttribute('position') as THREE.BufferAttribute
    pos.setXYZ(0, cue.x, TABLE_Y, cue.z)
    pos.setXYZ(1, cue.x + store.aimDir.x * len, TABLE_Y, cue.z + store.aimDir.z * len)
    pos.needsUpdate = true
    aimLine.visible = true
  } else {
    aimLine.visible = false
  }
})

onUnmounted(() => {
  ballGeo.dispose()
  ballMats.forEach(m => m.dispose())
  aimGeo.dispose(); aimMat.dispose()
})
</script>

<template>
  <!-- felt table top -->
  <TresMesh :position="[TABLE_CX, 0.01, TABLE_CZ]" :rotation="[-Math.PI / 2, 0, 0]">
    <TresPlaneGeometry :args="[TABLE_W + RAIL_T * 2, TABLE_D + RAIL_T * 2]" />
    <TresMeshToonMaterial color="#34d399" />
  </TresMesh>
  <!-- inner felt (slightly darker playfield) -->
  <TresMesh :position="[TABLE_CX, 0.02, TABLE_CZ]" :rotation="[-Math.PI / 2, 0, 0]">
    <TresPlaneGeometry :args="[TABLE_W, TABLE_D]" />
    <TresMeshToonMaterial color="#2bb583" />
  </TresMesh>

  <!-- rails (top / bottom / left / right) -->
  <TresMesh :position="[TABLE_CX, RAIL_H / 2, TABLE_MINZ - RAIL_T / 2]">
    <TresBoxGeometry :args="[TABLE_W + RAIL_T * 2, RAIL_H, RAIL_T]" />
    <TresMeshToonMaterial color="#0f7a57" />
  </TresMesh>
  <TresMesh :position="[TABLE_CX, RAIL_H / 2, TABLE_MAXZ + RAIL_T / 2]">
    <TresBoxGeometry :args="[TABLE_W + RAIL_T * 2, RAIL_H, RAIL_T]" />
    <TresMeshToonMaterial color="#0f7a57" />
  </TresMesh>
  <TresMesh :position="[TABLE_MINX - RAIL_T / 2, RAIL_H / 2, TABLE_CZ]">
    <TresBoxGeometry :args="[RAIL_T, RAIL_H, TABLE_D + RAIL_T * 2]" />
    <TresMeshToonMaterial color="#0f7a57" />
  </TresMesh>
  <TresMesh :position="[TABLE_MAXX + RAIL_T / 2, RAIL_H / 2, TABLE_CZ]">
    <TresBoxGeometry :args="[RAIL_T, RAIL_H, TABLE_D + RAIL_T * 2]" />
    <TresMeshToonMaterial color="#0f7a57" />
  </TresMesh>

  <!-- six pockets -->
  <TresMesh v-for="(p, i) in POCKETS" :key="i" :position="[p.x, 0.04, p.z]" :rotation="[-Math.PI / 2, 0, 0]">
    <TresCircleGeometry :args="[POCKET_R, 24]" />
    <TresMeshToonMaterial color="#06231a" />
  </TresMesh>

  <!-- balls (pooled meshes mutated each frame from store state) -->
  <TresGroup ref="ballGroup" />

  <!-- live aim line -->
  <primitive :object="aimLine" />
</template>
