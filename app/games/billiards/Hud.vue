<script setup lang="ts">
/**
 * Hud.vue — Ramp Billiards' DOM overlay. The drag IS the shot: pull back like a
 * slingshot anywhere on the felt and release — the cue fires opposite your pull,
 * length sets power. Paints the rolling score, combo, shots-left tension, the
 * sink / scratch / on-beat flash, the beat dot, and the ready / over cards with
 * the leaderboard. Reads the same store the Scene drives.
 */
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useEventListener } from '@vueuse/core'
import { useBilliardsStore } from './store'
import { useSfx } from '~/composables/useSfx'

const store = useBilliardsStore()
const sfx = useSfx()
const router = useRouter()

useEventListener(window, 'keydown', (e: KeyboardEvent) => {
  if (e.key === 'Escape') { router.push('/'); return }
  if (['Enter', 'Backspace', ' '].includes(e.key)) e.preventDefault()
  store.key(e.key)
})

// Drag gesture: map screen delta → table-space pull. Screen-down (dy>0) reads as
// pulling toward the camera (+z); screen-right (dx>0) as +x. The store shoots the
// cue OPPOSITE the pull (slingshot).
const stage = ref<HTMLElement | null>(null)
let startX = 0, startY = 0, down = false
function onDown(e: PointerEvent) {
  if (store.phase !== 'playing') { if (store.phase === 'ready') store.start(); return }
  if (!store.settled) return
  down = true; startX = e.clientX; startY = e.clientY
  store.aimStart()
  ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
}
function onMove(e: PointerEvent) {
  if (!down) return
  store.aimMove(e.clientX - startX, e.clientY - startY)
}
function onUp() { if (down) { down = false; store.aimEnd() } }

const beat = computed(() => sfx.beatTick.value)
const beatPulse = ref(false)
watch(beat, () => { beatPulse.value = true; setTimeout(() => (beatPulse.value = false), 130) })

const shots = computed(() => store.shotsLeft)
</script>

<template>
  <div
    ref="stage"
    class="hud"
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

    <!-- shots left -->
    <div class="shotsbar" :class="{ low: shots <= 3 }">
      <span class="shots-n">{{ shots }}</span>
      <span class="shots-l">shots</span>
    </div>

    <div class="rail">
      <div v-if="store.combo > 1" class="combo pop" :key="store.combo">
        <span class="x">×</span>{{ store.multiplier }}<span class="combo-label">streak</span>
      </div>
      <div class="level">lvl {{ store.level }}</div>
      <div class="stat">sunk {{ store.sunk }}</div>
    </div>

    <transition name="flash">
      <div v-if="store.flash" class="flash" :class="{ good: store.flash.good }">
        {{ store.flash.text }}
        <span v-if="store.flash.pts" class="gained">+{{ store.flash.pts.toLocaleString('en-US') }}</span>
      </div>
    </transition>

    <div v-if="store.phase === 'playing' && store.settled && !store.aiming" class="hint">
      drag back to aim · release to strike
    </div>

    <div v-if="store.phase === 'ready'" class="overlay">
      <div class="o-card">
        <div class="o-title">Ramp Billiards</div>
        <p class="o-sub">pull back · strike · sink the run on beat</p>
        <Btn size="lg" @click="store.start()">tap to break</Btn>
        <p class="o-tip">drag & release · esc to exit</p>
      </div>
    </div>

    <div v-if="store.phase === 'over'" class="overlay">
      <div class="o-card">
        <div class="o-title">rack over</div>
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

.topbar { position: absolute; top: max(14px, env(safe-area-inset-top)); left: 0; right: 0; display: flex; align-items: center; justify-content: space-between; padding: 0 16px; pointer-events: none; }
.topbar > * { pointer-events: auto; }
.back { background: none; border: 0; color: var(--ink-soft); font: inherit; font-size: 13px; cursor: pointer; }
.score-wrap { text-align: center; }
.score { font-size: 30px; font-weight: 800; line-height: 1; color: var(--accent-text); }
.score-label { font-size: 10px; color: var(--ink-soft); letter-spacing: .1em; text-transform: uppercase; margin-top: 2px; }
.beatdot { width: 12px; height: 12px; border-radius: 999px; background: #cfcfca; transition: transform .1s, background .1s; }
.beatdot.on { background: var(--accent); transform: scale(1.6); }

.shotsbar { position: absolute; top: 84px; left: 50%; transform: translateX(-50%); display: flex; align-items: baseline; gap: 8px; padding: 6px 18px; background: rgba(20,19,26,.06); border: 1px solid var(--line); border-radius: 99px; }
.shotsbar.low { background: color-mix(in oklab, #ff5a1f 18%, transparent); border-color: color-mix(in oklab, #ff5a1f 40%, transparent); }
.shots-n { font-size: 20px; font-weight: 900; color: var(--accent-text); }
.shotsbar.low .shots-n { color: #ff5a1f; }
.shots-l { font-size: 10px; letter-spacing: .14em; text-transform: uppercase; color: var(--ink-soft); }

.rail { position: absolute; left: 16px; top: 122px; display: flex; flex-direction: column; gap: 8px; }
.combo { font-size: 32px; font-weight: 900; color: var(--accent-text); line-height: .9; }
.combo .x { font-size: 18px; opacity: .7; }
.combo-label { display: block; font-size: 9px; letter-spacing: .2em; color: var(--ink-soft); text-transform: uppercase; }
.level, .stat { font-size: 12px; color: var(--ink-soft); letter-spacing: .08em; }
.pop { animation: pop .25s ease-out; }
@keyframes pop { 0% { transform: scale(1.5); } 100% { transform: scale(1); } }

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
