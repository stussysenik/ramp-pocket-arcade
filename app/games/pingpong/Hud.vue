<script setup lang="ts">
/**
 * Hud.vue — Ramp Ping-Pong's DOM overlay. The play area IS the controller: drag
 * to slide the paddle left/right, tap (or press space) to swing when the ball is
 * in the strike zone. Paints a rolling score, combo, lives, a timing ring that
 * fills as the ball approaches, a big TAP/RETURN prompt when the window is hot,
 * the beat pulse, event flashes, and the ready / game-over flows. Reads the same
 * store the Scene drives.
 */
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useEventListener } from '@vueuse/core'
import { usePingpongStore } from './store'
import { useSfx } from '~/composables/useSfx'

const store = usePingpongStore()
const sfx = useSfx()
const router = useRouter()

useEventListener(window, 'keydown', (e: KeyboardEvent) => {
  if (e.key === 'Escape') { router.push('/'); return }
  if ([' ', 'Enter', 'Backspace'].includes(e.key)) e.preventDefault()
  store.key(e.key)
})

// Pointer: drag steers the paddle, a press/tap swings.
const stage = ref<HTMLElement | null>(null)
let down = false
function nx(e: PointerEvent): number {
  const el = stage.value
  if (!el) return 0
  const r = el.getBoundingClientRect()
  return ((e.clientX - r.left) / r.width) * 2 - 1   // [-1, 1]
}
function onDown(e: PointerEvent) {
  if (store.phase === 'ready') { store.start(); return }
  if (store.phase !== 'playing') return
  down = true
  store.move(nx(e))
  ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
}
function onMove(e: PointerEvent) {
  if (!down) return
  store.move(nx(e))
}
function onUp() {
  if (!down) return
  down = false
  if (store.phase === 'playing') store.swing()
}

const beat = computed(() => sfx.beatTick.value)
const beatPulse = ref(false)
watch(beat, () => { beatPulse.value = true; setTimeout(() => (beatPulse.value = false), 130) })

// pop the stage on a miss for feedback
const shaking = ref(false)
watch(() => store.lives, (n, p) => { if (p != null && n < p) { shaking.value = true; setTimeout(() => (shaking.value = false), 240) } })

// ring geometry: a 64px-radius circle stroke whose dash reveals with approach
const R = 54
const CIRC = 2 * Math.PI * R
const dash = computed(() => CIRC * (1 - store.approach))
</script>

<template>
  <div
    ref="stage"
    class="hud"
    :class="{ shake: shaking, hot: store.hot }"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
  >
    <header class="topbar">
      <button class="back" @click="router.push('/')" aria-label="Back to arcade">‹ arcade</button>
      <div class="score-wrap">
        <div class="score"><ScoreCounter :value="store.score" /></div>
        <div class="score-label">score · best {{ store.best.toLocaleString('en-US') }}</div>
      </div>
      <div class="beatdot" :class="{ on: beatPulse }" aria-hidden="true" />
    </header>

    <!-- left rail: combo + level + lives -->
    <div class="rail">
      <div v-if="store.combo > 1" class="combo pop" :key="store.combo">
        <span class="x">×</span>{{ store.multiplier }}<span class="combo-label">rally</span>
      </div>
      <div class="level">lvl {{ store.level }}</div>
      <div class="lives">
        <span v-for="(alive, i) in store.lifeList" :key="i" class="life" :class="{ dead: !alive }">●</span>
      </div>
    </div>

    <!-- timing ring: fills as the ball approaches; lights + prompts when hot -->
    <div v-if="store.phase === 'playing'" class="timing" :class="{ live: store.leg === 'toPlayer' }">
      <svg class="ring" width="140" height="140" viewBox="0 0 140 140">
        <circle class="track" cx="70" cy="70" :r="R" />
        <circle
          class="fill"
          cx="70" cy="70" :r="R"
          :stroke-dasharray="CIRC"
          :stroke-dashoffset="dash"
        />
      </svg>
      <div class="prompt" :class="{ hot: store.hot }">{{ store.hot ? 'TAP' : store.leg === 'toPlayer' ? 'ready' : 'rally' }}</div>
    </div>

    <!-- flash banner on a return / miss -->
    <transition name="flash">
      <div v-if="store.flash" class="flash" :class="{ hot: store.flash.hot }">
        {{ store.flash.text }}
        <span v-if="store.flash.pts" class="gained">+{{ store.flash.pts.toLocaleString('en-US') }}</span>
      </div>
    </transition>

    <!-- READY screen -->
    <div v-if="store.phase === 'ready'" class="overlay">
      <div class="o-card">
        <div class="o-title">Ramp Ping-Pong</div>
        <p class="o-sub">slide to line up · tap to return on the beat</p>
        <Btn size="lg" @click="store.start()">tap to serve</Btn>
        <p class="o-tip">drag to move · space / tap to swing · esc to exit</p>
      </div>
    </div>

    <!-- GAME OVER screen -->
    <div v-if="store.phase === 'over'" class="overlay">
      <div class="o-card">
        <div class="o-title">rally over</div>
        <div class="o-score"><ScoreCounter :value="store.pendingScore" :duration="700" /></div>
        <div class="board">
          <div v-for="(s, i) in store.board" :key="i" class="row" :class="{ me: s.score === store.pendingScore }">
            <span class="rank">{{ i + 1 }}</span><span class="bn">{{ s.name }}</span>
            <span class="bs">{{ s.score.toLocaleString('en-US') }}</span>
          </div>
        </div>
        <div v-if="store.madeBoard" class="name-row">
          <input v-model="store.nameEntry" maxlength="12" placeholder="your name" class="name-in" @keydown.stop @pointerdown.stop />
          <Btn size="md" @click="store.commit()">save</Btn>
        </div>
        <Btn v-else tone="ghost" size="md" @click="store.start()">play again</Btn>
      </div>
    </div>
  </div>
</template>

<style scoped>
.hud { position: fixed; inset: 0; color: var(--ink); font-family: ui-monospace, monospace; user-select: none; touch-action: none; }
.hud.hot { box-shadow: inset 0 0 130px -24px color-mix(in oklab, var(--accent) 70%, transparent); }
.hud.shake { animation: hudshake .24s; }
@keyframes hudshake { 0%,100%{transform:translate(0,0)} 25%{transform:translate(-5px,2px)} 75%{transform:translate(5px,-2px)} }

.topbar { position: absolute; top: max(14px, env(safe-area-inset-top)); left: 0; right: 0; display: flex; align-items: center; justify-content: space-between; padding: 0 16px; pointer-events: none; }
.topbar > * { pointer-events: auto; }
.back { background: none; border: 0; color: var(--ink-soft); font: inherit; font-size: 13px; cursor: pointer; }
.back:hover { color: var(--ink); }
.score-wrap { text-align: center; }
.score { font-size: 30px; font-weight: 800; line-height: 1; color: var(--accent-text); }
.score-label { font-size: 10px; color: var(--ink-soft); letter-spacing: .1em; text-transform: uppercase; margin-top: 2px; }
.beatdot { width: 12px; height: 12px; border-radius: 999px; background: #cfcfca; transition: transform .1s, background .1s; }
.beatdot.on { background: var(--accent); transform: scale(1.6); }

.rail { position: absolute; left: 16px; top: 96px; display: flex; flex-direction: column; gap: 10px; }
.combo { font-size: 34px; font-weight: 900; color: var(--accent-text); line-height: .9; }
.combo .x { font-size: 20px; opacity: .7; }
.combo-label { display: block; font-size: 9px; letter-spacing: .2em; color: var(--ink-soft); text-transform: uppercase; }
.level { font-size: 12px; color: var(--ink-soft); letter-spacing: .1em; }
.lives { display: flex; gap: 4px; }
.life { color: var(--accent-text); font-size: 14px; transition: color .2s; }
.life.dead { color: #cfcfca; }

.timing { position: absolute; left: 50%; bottom: 16%; transform: translateX(-50%); width: 140px; height: 140px; display: grid; place-items: center; pointer-events: none; opacity: .55; transition: opacity .15s; }
.timing.live { opacity: 1; }
.ring { position: absolute; inset: 0; transform: rotate(-90deg); }
.ring .track { fill: none; stroke: rgba(20,19,26,.12); stroke-width: 8; }
.ring .fill { fill: none; stroke: var(--accent); stroke-width: 8; stroke-linecap: round; transition: stroke-dashoffset .06s linear; }
.prompt { position: relative; font-size: 18px; font-weight: 900; letter-spacing: .12em; color: var(--ink-soft); text-transform: uppercase; }
.prompt.hot { color: var(--accent-text); font-size: 30px; animation: pulse .4s ease-in-out infinite; }
@keyframes pulse { 0%,100%{transform:scale(1)} 50%{transform:scale(1.18)} }

.flash { position: absolute; top: 40%; left: 50%; transform: translateX(-50%); font-size: 30px; font-weight: 900; white-space: nowrap; color: var(--ink); }
.flash.hot { color: var(--accent-text); text-shadow: 0 4px 22px color-mix(in oklab, var(--accent) 50%, transparent); }
.flash .gained { color: var(--ink-soft); margin-left: 10px; font-size: 22px; }

.overlay { position: absolute; inset: 0; display: grid; place-items: center; background: color-mix(in oklab, var(--paper) 72%, transparent); backdrop-filter: blur(8px); }
.o-card { text-align: center; width: min(360px, 88vw); display: flex; flex-direction: column; align-items: center; gap: 12px; background: var(--surface); border: 1px solid var(--line); border-radius: 20px; padding: 26px 22px; box-shadow: 0 30px 60px -30px rgba(0,0,0,.35); }
.o-title { font-size: 30px; font-weight: 900; color: var(--accent-text); }
.o-sub { font-size: 13px; color: var(--ink-soft); margin: -4px 0 6px; }
.o-score { font-size: 44px; font-weight: 900; color: var(--accent-text); }
.o-tip { font-size: 11px; color: var(--ink-soft); }
.board { width: 100%; display: flex; flex-direction: column; gap: 2px; margin: 6px 0; }
.row { display: grid; grid-template-columns: 22px 1fr auto; gap: 8px; font-size: 13px; padding: 5px 8px; border-radius: 6px; color: var(--ink-soft); }
.row.me { background: color-mix(in oklab, var(--accent) 22%, transparent); color: var(--ink); }
.rank { color: #a6a6ae; }
.bs { color: var(--accent-text); font-weight: 700; }
.name-row { display: flex; gap: 8px; width: 100%; }
.name-in { flex: 1; background: var(--paper); border: 1px solid var(--line); border-radius: 99px; padding: 0 16px; height: 48px; color: var(--ink); font: inherit; }

.flash-enter-active, .flash-leave-active { transition: all .3s; }
.flash-enter-from { opacity: 0; transform: translate(-50%, 10px); }
.flash-leave-to { opacity: 0; transform: translate(-50%, -16px); }

.pop { animation: pop .2s cubic-bezier(.2,1.4,.3,1); }
@keyframes pop { from { transform: scale(.7); } to { transform: scale(1); } }
</style>
