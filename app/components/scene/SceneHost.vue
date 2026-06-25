<script setup lang="ts">
/**
 * SceneHost.vue — mounts the active game's 3D Scene inside the shared rig, or the
 * idle "attract" scene on home. Driven purely by the route via useActiveGame, so
 * the canvas reacts to navigation without the pages ever touching it.
 */
import { computed, defineAsyncComponent, type Component } from 'vue'
import { useActiveGame } from '~/composables/useActiveGame'
import AttractScene from './AttractScene.vue'

const { activeGame } = useActiveGame()

const SceneComp = computed<Component>(() => {
  const g = activeGame.value
  if (g?.status === 'live' && g.Scene) return defineAsyncComponent(g.Scene)
  return AttractScene
})
</script>

<template>
  <component :is="SceneComp" />
</template>
