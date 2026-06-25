import { ref, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getGame, type GameDef } from '~/games/registry'

/**
 * The bridge between the URL and the registry. Subtlety: components inside
 * <TresCanvas> run in a SEPARATE Vue app context, so useRoute()/inject() don't
 * work there. We therefore keep the active game id in a module-level ref that
 * app.vue (which DOES have router context) syncs from the route, and the canvas
 * reads it injection-free. The route stays the only channel between the DOM and
 * 3D halves — it just travels through a shared singleton, not Vue provide.
 */
const activeId = ref<string | undefined>(undefined)

export function useActiveGame() {
  const activeGame = computed<GameDef | undefined>(() => getGame(activeId.value))
  const isHome = computed(() => !activeId.value)
  return { activeGame, isHome, activeId }
}

/** Call ONLY where router context exists (app.vue / pages). */
export function useSyncActiveGame() {
  const route = useRoute()
  watch(
    () => route.params.game,
    (g) => { activeId.value = (Array.isArray(g) ? g[0] : g) || undefined },
    { immediate: true },
  )
}
