<script setup lang="ts">
/**
 * Hud.vue — Ramp Soccer's DOM overlay. The flick IS the shot: drag up from the
 * play area to power it, lean left/right to bend it, release. Paints the shot
 * clock, rolling score, combo, the GOAL!/saved! flash, and the last-kick CLUTCH
 * tension. Reads the same store the Scene drives.
 */
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useEventListener } from '@vueuse/core'
import { useSoccerStore } from './store'
import { useSfx } from '~/composables/useSfx'

const store = useSoccerStore()
const sfx = useSfx()
const router = useRouter()

useEventListener(window, 'keydown', (e: KeyboardEvent) => {
  if (e.key === 'Escape') { router.push('/'); return }
  if (['Enter', 'Backspace', ' '].includes(e.key)) e.preventDefault()
  store.key(e.key)
})

// Flick gesture: track pointer delta and feed the store's aim lifecycle.
const stage = ref<HTMLElement | null>(null)
let startX = 0, startY = 0, down = false
function onDown(e: PointerEvent) {
  if (store.phase !== 'playing') { if (store.phase === 'ready') store.start(); return }
  down = true; startX = e.clientX; startY = e.clientY
  store.aimStart()
  ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
}
function onMove(e: PointerEvent) { if (down) store.aimMove(e.clientX - startX, e.clientY - startY) }
function onUp(e: PointerEvent) { if (down) { down = false; store.aimEnd(e.clientX - startX, e.clientY - startY) } }

const beat = computed(() => sfx.beatTick.value)
const beatPulse = ref(false)
watch(beat, () => { beatPulse.value = true; setTimeout(() => (beatPulse.value = false), 130) })

const shaking = ref(false)
watch(() => store.shake, (s, p) => { if (s > (p ?? 0) + 0.2) { shaking.value = true; setTimeout(() => (shaking.value = false), 220) } })

const clock = computed(() => store.clutch ? store.clutchLeft : store.timeLeft)
</script>

<template>
  <div
    ref="stage"
    class="hud"
    :class="{ shake: shaking, clutch: store.clutch }"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="store.aimCancel()"
  >
    <header class="topbar">
      <button class="back" @click="router.push('/')" aria-label="Back to arcade">‹ arcade</button>
      <div class="score-wrap">
        <div class="score"><ScoreCounter :value="store.score" /></div>
        <div class="score-label">score · best {{ store.best.toLocaleString('en-US') }}</div>
      </div>
      <div class="beatdot" :class="{ on: beatPulse }" aria-hidden="true" />
    </header>

    <!-- shot clock -->
    <div class="clockbar" :class="{ low: store.timeFrac < 0.25 && !store.clutch }">
      <div class="clockfill" :style="{ width: `${store.clutch ? (store.clutchLeft / 6) * 100 : store.timeFrac * 100}%` }" />
      <div class="clocknum">{{ store.clutch ? 'LAST' : Math.ceil(clock) }}</div>
    </div>

    <div class="rail">
      <div v-if="store.combo > 1" class="combo pop" :key="store.combo">
        <span class="x">×</span>{{ store.multiplier }}<span class="combo-label">streak</span>
      </div>
      <div class="level">lvl {{ store.level }}</div>
      <div class="stat">{{ store.goals }}/{{ store.attempts }}</div>
    </div>

    <transition name="flash">
      <div v-if="store.flash" class="flash" :class="{ good: store.flash.good }">
        {{ store.flash.text }}
        <span v-if="store.flash.pts" class="gained">+{{ store.flash.pts.toLocaleString('en-US') }}</span>
      </div>
    </transition>

    <div v-if="store.phase === 'playing' && store.ballState === 'held' && !store.aiming" class="hint">
      flick up to shoot · lean to bend
    </div>

    <div v-if="store.phase === 'ready'" class="overlay">
      <div class="o-card">
        <div class="o-title">Ramp Soccer</div>
        <p class="o-sub">bend it round the keeper · bury the corners · beat the clock</p>
        <Btn size="lg" @click="store.start()">tap to kick off</Btn>
        <p class="o-tip">drag up & lean · release · esc to exit</p>
      </div>
    </div>

    <div v-if="store.phase === 'over'" class="overlay">
      <div class="o-card">
        <div class="o-title">full time</div>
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
.hud.clutch { box-shadow: inset 0 0 120px -20px color-mix(in oklab, var(--accent) 60%, transparent); }

.topbar { position: absolute; top: max(14px, env(safe-area-inset-top)); left: 0; right: 0; display: flex; align-items: center; justify-content: space-between; padding: 0 16px; pointer-events: none; }
.topbar > * { pointer-events: auto; }
.back { background: none; border: 0; color: var(--ink-soft); font: inherit; font-size: 13px; cursor: pointer; }
.score-wrap { text-align: center; }
.score { font-size: 30px; font-weight: 800; line-height: 1; color: var(--accent-text); }
.score-label { font-size: 10px; color: var(--ink-soft); letter-spacing: .1em; text-transform: uppercase; margin-top: 2px; }
.beatdot { width: 12px; height: 12px; border-radius: 999px; background: #cfcfca; transition: transform .1s, background .1s; }
.beatdot.on { background: var(--accent); transform: scale(1.6); }

.clockbar { position: absolute; top: 86px; left: 50%; transform: translateX(-50%); width: min(360px, 80vw); height: 22px; background: rgba(20,19,26,.1); border-radius: 99px; overflow: hidden; display: flex; align-items: center; }
.clockfill { position: absolute; left: 0; top: 0; bottom: 0; background: var(--accent); border-radius: 99px; transition: width .15s linear; }
.clockbar.low .clockfill { background: #ff5a1f; }
.clocknum { position: relative; width: 100%; text-align: center; font-size: 12px; font-weight: 800; color: var(--ink); mix-blend-mode: difference; }

.rail { position: absolute; left: 16px; top: 122px; display: flex; flex-direction: column; gap: 8px; }
.combo { font-size: 32px; font-weight: 900; color: var(--accent-text); line-height: .9; }
.combo .x { font-size: 18px; opacity: .7; }
.combo-label { display: block; font-size: 9px; letter-spacing: .2em; color: var(--ink-soft); text-transform: uppercase; }
.level, .stat { font-size: 12px; color: var(--ink-soft); letter-spacing: .08em; }

.flash { position: absolute; top: 44%; left: 50%; transform: translateX(-50%); font-size: 30px; font-weight: 900; white-space: nowrap; color: var(--ink); }
.flash.good { color: var(--accent-text); text-shadow: 0 4px 22px color-mix(in oklab, var(--accent) 50%, transparent); }
.flash .gained { color: var(--ink-soft); margin-left: 10px; font-size: 22px; }

.hint { position: absolute; bottom: 84px; left: 50%; transform: translateX(-50%); font-size: 12px; color: var(--ink-soft); letter-spacing: .06em; animation: bob 1.8s ease-in-out infinite; }
@keyframes bob { 0%,100%{transform:translate(-50%,0)} 50%{transform:translate(-50%,-5px)} }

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
</style>
