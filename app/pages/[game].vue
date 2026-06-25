<script setup lang="ts">
/**
 * [game].vue — the Hud host. Renders ONLY the active game's DOM overlay; the 3D
 * Scene is mounted independently by the persistent canvas (SceneHost reads the
 * same route). Unknown or locked slugs bounce home. This page is the cleanest
 * statement of the split: a game route is a Hud, nothing more.
 */
import { computed, defineAsyncComponent, watchEffect, type Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getGame } from '~/games/registry'

const route = useRoute()
const router = useRouter()

const game = computed(() => getGame(route.params.game as string))

watchEffect(() => {
  if (!game.value || game.value.status !== 'live') router.replace('/')
})

const HudComp = computed<Component | null>(() =>
  game.value?.status === 'live' && game.value.Hud ? defineAsyncComponent(game.value.Hud) : null,
)
</script>

<template>
  <component :is="HudComp" v-if="HudComp" />
</template>
