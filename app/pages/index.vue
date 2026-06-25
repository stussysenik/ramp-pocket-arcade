<script setup lang="ts">
/**
 * index.vue — the arcade marquee (DOM only; the 3D attract scene lives behind it
 * in the persistent canvas). Pick a cabinet and the same world continues into it.
 */
import { useRouter } from 'vue-router'
import { GAMES, type GameDef } from '~/games/registry'
import { useSfx } from '~/composables/useSfx'

const router = useRouter()
const sfx = useSfx()

function pick(g: GameDef) {
  if (g.status !== 'live') { sfx.play('miss'); return }
  sfx.play('tap')
  router.push(`/${g.id}`)
}
</script>

<template>
  <div class="home flex-center">
    <div class="home-inner">
      <header class="tc mb4">
        <div class="brand flex-center gap-2">
          <span class="wordmark">ramp</span>
          <span class="arcade">arcade</span>
        </div>
        <p class="hook">pocket finance games for the five-minute break —
          <b>beat the desk next to you.</b></p>
      </header>

      <div class="grid">
        <button
          v-for="(g, i) in GAMES"
          :key="g.id"
          class="tile"
          :class="{ locked: g.status !== 'live' }"
          :style="{ '--accent': g.accent, '--accent-ink': g.ink, '--d': `${i * 70}ms` }"
          @click="pick(g)"
        >
          <span class="glyph">{{ g.glyph }}</span>
          <span class="body">
            <span class="title">{{ g.label }}</span>
            <span class="tag">{{ g.tag }}</span>
            <span class="prim">{{ g.primitive }}</span>
          </span>
          <span class="go">{{ g.status === 'live' ? 'play ›' : 'soon' }}</span>
        </button>
      </div>

      <footer class="foot tc mt4">
        <span>a creative-producer audition · nuxt owns the dom · tres owns the world</span>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.home { width: 100%; height: 100%; padding: 28px 24px; overflow-y: auto; }
.home-inner { width: min(560px, 100%); margin: auto; }

.wordmark {
  font-weight: 800; font-size: 36px; letter-spacing: -.03em;
  color: var(--ink); line-height: 1;
}
.wordmark::after { content: ''; }
.arcade {
  font-weight: 700; font-size: 15px; text-transform: uppercase; letter-spacing: .28em;
  color: var(--ink-soft); align-self: center; padding-top: 8px;
}
.hook { color: var(--ink-soft); font-size: 13.5px; margin-top: 10px; }
.hook b { color: var(--ink); }

.grid { display: grid; gap: 12px; }

.tile {
  display: grid;
  grid-template-columns: 56px 1fr auto;
  align-items: center;
  gap: 14px;
  text-align: left;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background:
    radial-gradient(130% 150% at 0% 0%, color-mix(in oklab, var(--accent) 16%, transparent), transparent 58%),
    var(--surface);
  color: var(--ink);
  cursor: pointer;
  box-shadow: 0 1px 0 rgba(0,0,0,.02), 0 10px 24px -20px rgba(0,0,0,.4);
  transition: transform .18s cubic-bezier(.2,.8,.2,1), border-color .2s, box-shadow .2s;
  animation: rise .5s both;
  animation-delay: var(--d);
}
@keyframes rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
.tile:hover { transform: translateY(-3px); border-color: color-mix(in oklab, var(--accent) 55%, var(--line)); box-shadow: 0 18px 36px -22px color-mix(in oklab, var(--accent) 80%, black); }
.tile:active { transform: translateY(0) scale(.99); }
.tile.locked { cursor: not-allowed; opacity: .62; filter: saturate(.55); }

.glyph {
  width: 56px; height: 56px; border-radius: 14px;
  display: grid; place-items: center; font-size: 28px;
  background: var(--accent); color: var(--accent-ink);
  box-shadow: 0 6px 16px -8px color-mix(in oklab, var(--accent) 90%, black);
}
.body { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.title { font-weight: 800; font-size: 17px; }
.tag { font-size: 12px; color: var(--ink-soft); }
.prim { font-size: 10.5px; letter-spacing: .12em; text-transform: uppercase; color: var(--accent-text); }
.go { font-weight: 800; font-size: 13px; color: var(--accent-text); white-space: nowrap; }
.tile.locked .go { color: #a6a6ae; }

.foot { color: var(--ink-soft); font-size: 10.5px; letter-spacing: .04em; opacity: .8; }
</style>
