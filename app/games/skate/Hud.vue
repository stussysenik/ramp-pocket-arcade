<script setup lang="ts">
/**
 * Hud.vue — Ramp Skate's DOM overlay (the Nuxt half). Reads the same store the
 * Scene does and paints all the feedback: a rolling score, a punchy combo, the
 * beat pulse, the trick window bar + lit target, tappable chips, slow-mo
 * vignette, and the ready / game-over flows. No 3D here — that's the Scene's job.
 */
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useEventListener, useSwipe } from '@vueuse/core'
import { useSkateStore } from './store'
import { useSfx } from '~/composables/useSfx'

const store = useSkateStore()
const sfx = useSfx()
const router = useRouter()

// Keyboard routes through the store's phase-aware key handler.
useEventListener(window, 'keydown', (e: KeyboardEvent) => {
  if (e.key === 'Escape') { router.push('/'); return }
  if ([' ', 'Enter', 'Backspace'].includes(e.key)) e.preventDefault()
  store.key(e.key)
})

// Swipe-up anywhere on the play area commits the lit trick (touch path).
const stage = ref<HTMLElement | null>(null)
const { direction } = useSwipe(stage, {
  onSwipeEnd(_e, dir) { if (dir === 'up') store.flick() },
})

// Beat pulse — bumps with the audio transport.
const beat = computed(() => sfx.beatTick.value)
const beatPulse = ref(false)
watch(beat, () => { beatPulse.value = true; setTimeout(() => (beatPulse.value = false), 130) })

// Screen-shake on a bail.
const shaking = ref(false)
watch(() => store.bail, (b) => { if (b) { shaking.value = true; setTimeout(() => (shaking.value = false), 260) } })

const lives = computed(() => Array.from({ length: 3 }, (_, i) => i < store.lives))
</script>

<template>
  <div
    ref="stage"
    class="hud"
    :class="{ shake: shaking }"
    :style="{ '--slow': store.slowmo }"
  >
    <!-- slow-mo vignette: deepens as time dilates -->
    <div class="vignette" :style="{ opacity: store.slowmo * 0.55 }" />

    <!-- top bar: score + back -->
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
        <span class="x">×</span>{{ store.multiplier }}
        <span class="combo-label">combo</span>
      </div>
      <div class="level">lvl {{ store.level }}</div>
      <div class="lives">
        <span v-for="(alive, i) in lives" :key="i" class="life" :class="{ dead: !alive }">●</span>
      </div>
    </div>

    <!-- the trick window -->
    <transition name="pop">
      <div v-if="store.windowOpen && store.target" class="window">
        <div class="bar"><div class="bar-fill" :style="{ width: `${store.windowFrac * 100}%` }" /></div>
        <div class="target" :class="{ miss: store.inputStatus === 'miss' }">
          <span class="typed">{{ store.typed }}</span><span class="rest">{{ store.rest }}</span>
        </div>
        <div class="hint">tap the move · or swipe up · or type it</div>
      </div>
    </transition>

    <!-- flash banner on a land -->
    <transition name="flash">
      <div v-if="store.flash" class="flash" :style="{ color: store.flash.trick.color }">
        {{ store.flash.trick.label }}
        <span class="gained">+{{ store.flash.gained.toLocaleString('en-US') }}</span>
        <span v-if="store.flash.mult > 1" class="mult">×{{ store.flash.mult }}</span>
      </div>
    </transition>

    <!-- trick chip dock -->
    <div v-if="store.phase === 'playing'" class="dock">
      <button
        v-for="t in store.heroTricks"
        :key="t.name"
        class="chip"
        :class="{ lit: store.windowOpen && store.target?.name === t.name, [`tier${t.tier}`]: true }"
        :style="{ '--c': t.color }"
        @pointerdown.prevent="store.tap(t)"
      >{{ t.label }}</button>
    </div>

    <!-- READY screen -->
    <div v-if="store.phase === 'ready'" class="overlay">
      <div class="o-card">
        <div class="o-title">Ramp Skate</div>
        <p class="o-sub">ride the pipe · land the trick on the beat</p>
        <Btn size="lg" @click="store.start()">tap to drop in</Btn>
        <p class="o-tip">space / swipe up to land · esc to exit</p>
      </div>
    </div>

    <!-- GAME OVER screen -->
    <div v-if="store.phase === 'over'" class="overlay">
      <div class="o-card">
        <div class="o-title">run over</div>
        <div class="o-score"><ScoreCounter :value="store.pendingScore" :duration="700" /></div>
        <div class="board">
          <div v-for="(s, i) in store.board" :key="i" class="row" :class="{ me: s.score === store.pendingScore }">
            <span class="rank">{{ i + 1 }}</span><span class="bn">{{ s.name }}</span>
            <span class="bs">{{ s.score.toLocaleString('en-US') }}</span>
          </div>
        </div>
        <div v-if="store.madeBoard" class="name-row">
          <input v-model="store.nameEntry" maxlength="12" placeholder="your name" class="name-in" @keydown.stop />
          <Btn size="md" @click="store.commit()">save</Btn>
        </div>
        <Btn v-else tone="ghost" size="md" @click="store.start()">play again</Btn>
      </div>
    </div>
  </div>
</template>

<style scoped>
.hud { position: fixed; inset: 0; color: var(--ink); font-family: ui-monospace, monospace; user-select: none; }
.vignette { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(120% 90% at 50% 50%, transparent 45%, rgba(20,19,26,.28) 130%); transition: opacity .2s; }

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

.window { position: absolute; top: 28%; left: 50%; transform: translateX(-50%); text-align: center; width: min(420px, 86vw); }
.bar { height: 6px; border-radius: 99px; background: rgba(20,19,26,.12); overflow: hidden; }
.bar-fill { height: 100%; background: var(--accent); border-radius: 99px; transition: width .08s linear; }
.target { font-size: 40px; font-weight: 900; margin-top: 14px; letter-spacing: .02em; }
.target.miss { animation: nudge .26s; }
.typed { color: var(--accent-text); }
.rest { color: rgba(20,19,26,.32); }
.hint { font-size: 11px; color: var(--ink-soft); margin-top: 8px; letter-spacing: .06em; }
@keyframes nudge { 0%,100%{transform:translateX(0)} 25%{transform:translateX(-6px)} 75%{transform:translateX(6px)} }

.flash { position: absolute; top: 50%; left: 50%; transform: translateX(-50%); font-size: 28px; font-weight: 900; white-space: nowrap; text-shadow: 0 4px 18px color-mix(in oklab, currentColor 40%, transparent); }
.flash .gained { color: var(--ink); margin-left: 10px; }
.flash .mult { color: var(--ink-soft); margin-left: 6px; }

.dock { position: absolute; bottom: max(72px, calc(env(safe-area-inset-bottom) + 64px)); left: 0; right: 0; display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; padding: 0 12px; }
.chip { border: 1px solid color-mix(in oklab, var(--c) 45%, var(--line)); background: color-mix(in oklab, var(--c) 8%, var(--surface)); color: var(--ink); font: inherit; font-size: 12px; font-weight: 700; padding: 8px 12px; border-radius: 99px; cursor: pointer; transition: transform .1s, background .15s, box-shadow .15s; box-shadow: 0 4px 12px -8px rgba(0,0,0,.4); }
.chip:active { transform: scale(.94); }
.chip.lit { background: var(--c); color: #14131a; box-shadow: 0 0 0 3px color-mix(in oklab, var(--c) 35%, transparent), 0 10px 24px -8px var(--c); transform: translateY(-2px) scale(1.04); }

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

.pop-enter-active { transition: all .2s cubic-bezier(.2,1.4,.3,1); }
.pop-enter-from { opacity: 0; transform: translateX(-50%) scale(.8); }
.flash-enter-active, .flash-leave-active { transition: all .3s; }
.flash-enter-from { opacity: 0; transform: translate(-50%, 10px); }
.flash-leave-to { opacity: 0; transform: translate(-50%, -16px); }
</style>
