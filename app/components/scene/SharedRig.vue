<script setup lang="ts">
/**
 * SharedRig.vue — the house style, mounted once inside the persistent canvas.
 * Every game's Scene renders through this same flattened 2.5D lens, lighting and
 * ground, so the whole roster reads as siblings. The active Scene goes in the slot.
 */
import { onMounted, watch } from 'vue'
import * as THREE from 'three'
import { useTres } from '@tresjs/core'
import { RIG } from '~/scene/rig'

const { camera, scene } = useTres()

function frame() {
  const cam = camera.value as THREE.PerspectiveCamera
  if (!cam) return
  cam.position.set(0, 2.6, 9.4)
  cam.fov = RIG.fov
  cam.near = 0.1
  cam.far = 60
  cam.lookAt(0, 1.15, 0)
  cam.updateProjectionMatrix()
  scene.value.fog = new THREE.Fog(RIG.fog, 11, 30)
}

onMounted(frame)
watch(camera, frame)
</script>

<template>
  <!-- Soft toon-friendly lighting: a fill ambient + a key from upper-right. -->
  <TresAmbientLight :intensity="1.05" color="#eaf1ff" />
  <TresHemisphereLight :args="['#ffffff', '#9fb0d8', 0.7]" />
  <TresDirectionalLight :position="[4, 7, 5]" :intensity="1.4" color="#fff7e8" />

  <!-- Ground: a single wide toon plane catches the diorama on a flat stage. -->
  <TresMesh :rotation="[-Math.PI / 2, 0, 0]" :position="[0, 0, 0]">
    <TresPlaneGeometry :args="[60, 60]" />
    <TresMeshToonMaterial color="#cdd9f2" />
  </TresMesh>

  <!-- The active game's world. -->
  <slot />
</template>
