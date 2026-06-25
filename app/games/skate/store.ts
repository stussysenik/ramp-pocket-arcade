/**
 * store.ts — Ramp Skate's reactive brain (Pinia setup store; the runes original
 * ported 1:1 in feel). Both the Tres Scene and the DOM Hud read this singleton,
 * so the world and the UI can never drift.
 *
 * THE LOOP: the skater auto-rides a pendulum across the half-pipe. As it climbs
 * toward a lip a TRICK WINDOW opens and time eases into slow-mo — tap the lit
 * trick chip / press space / swipe up to LAND before the bar empties. Land →
 * score + combo climb, hit-stop punch, camera kick. Land on the musical beat →
 * double. Miss → bail, lose a life. Three bails ends the run.
 */
import { defineStore } from 'pinia'
import { ref, computed, reactive } from 'vue'
import * as THREE from 'three'
import { surfacePoint } from './halfpipe'
import { TRICKS, type Trick } from './tricks'
import { useSfx } from '~/composables/useSfx'
import { fetchBoard, submitScore, loadLocal, saveLocal, lastName, rememberName, type Score } from '~/games/leaderboard'

const GAME = 'skate'
const POP_HEIGHT = 5.4
const BASE_SPEED = 1.0
const OPEN_AT = 0.46
const TRAIL_LEN = 72
const SKILL_RISE = 0.26
const SKILL_DROP = 0.2
const WINDOW_BASE = 2.4
const WINDOW_FLOOR = 1.05
const WINDOW_TIGHTEN = 1.0
const START_LIVES = 3
const SLOWMO_WINDOW = 0.66
const SLOWMO_TYPING = 0.52
const HITSTOP = 0.09
const LB_MAX = 10

export interface SkaterPose {
  x: number; y: number; z: number
  slope: number; facing: number
  roll: number; yaw: number; shuv: number
  squash: number; airing: boolean
}
export type Phase = 'ready' | 'playing' | 'over'

/** Non-reactive ring buffer of recent positions for the neon trail. */
export const trailPoints: THREE.Vector3[] = Array.from({ length: TRAIL_LEN }, () => new THREE.Vector3())
let trailHead = 0

export const useSkateStore = defineStore('skate', () => {
  const sfx = useSfx()

  // ── reactive state ───────────────────────────────────────────────
  const phase = ref<Phase>('ready')
  const clock = ref(0)
  const pose = reactive<SkaterPose>({ x: 0, y: 0, z: 0, slope: 0, facing: 1, roll: 0, yaw: 0, shuv: 0, squash: 1, airing: false })
  const timeScale = ref(1)
  const shake = ref(0)
  const activeTrick = ref<Trick | null>(null)
  const windowOpen = ref(false)
  const target = ref<Trick | null>(null)
  const matchLen = ref(0)
  const inputStatus = ref<'idle' | 'typing' | 'miss'>('idle')
  const skill = ref(0)
  const score = ref(0)
  const combo = ref(0)
  const best = ref(0)
  const landed = ref(0)
  const missed = ref(0)
  const lives = ref(START_LIVES)
  const board = ref<Score[]>(loadLocal(GAME))
  const nameEntry = ref('')
  const pendingScore = ref(0)
  const flash = ref<{ trick: Trick; gained: number; mult: number } | null>(null)
  const bail = ref(false)

  // ── private (non-reactive) loop state ────────────────────────────
  let realClock = 0
  let hitStopUntil = 0
  let trickStart = 0
  let squashPulse = 0
  let armed = true
  let openThresh = OPEN_AT
  let landedThisWindow = false
  let windowOpenedAt = 0
  let windowDur = 1
  let missClearAt = 0
  let flashClearAt = 0
  let bailClearAt = 0
  let prevLevel = 1

  // ── derived ──────────────────────────────────────────────────────
  const multiplier = computed(() => Math.max(1, combo.value))
  const speed = () => BASE_SPEED + Math.min(combo.value, 12) * 0.018 + skill.value * 0.5
  const level = computed(() => 1 + Math.min(4, Math.floor(skill.value * 5)))
  const typed = computed(() => (target.value ? target.value.name.slice(0, matchLen.value) : ''))
  const rest = computed(() => (target.value ? target.value.name.slice(matchLen.value) : ''))
  const windowFrac = computed(() => {
    if (!windowOpen.value) return 0
    return Math.max(0, Math.min(1, 1 - (clock.value - windowOpenedAt) / windowDur))
  })
  const slowmo = computed(() => Math.max(0, Math.min(1, (1 - timeScale.value) / (1 - SLOWMO_TYPING))))
  const madeBoard = computed(() => board.value.length < LB_MAX || pendingScore.value > (board.value[board.value.length - 1]?.score ?? 0))

  // ── leaderboard ──────────────────────────────────────────────────
  async function refresh() {
    const remote = await fetchBoard(GAME)
    if (remote) { board.value = remote.slice(0, LB_MAX); saveLocal(GAME, board.value) }
  }
  refresh()

  // ── lifecycle ────────────────────────────────────────────────────
  function start() {
    phase.value = 'playing'
    score.value = 0; combo.value = 0; landed.value = 0; missed.value = 0
    lives.value = START_LIVES; skill.value = 0
    activeTrick.value = null; flash.value = null; bail.value = false
    closeWindow(); armed = true; openThresh = OPEN_AT; timeScale.value = 1; prevLevel = 1
    sfx.play('start'); sfx.startBeat()
  }

  // ── input (touch-first; keyboard also routes here) ───────────────
  function tap(trick: Trick) {
    if (phase.value === 'ready') return start()
    if (phase.value !== 'playing' || !windowOpen.value || !target.value) return
    if (trick === target.value) { matchLen.value = target.value.name.length; land(target.value) }
    else { inputStatus.value = 'miss'; missClearAt = realClock + 0.3 }
  }
  /** Swipe-up / space: commit the lit trick outright. */
  function flick() {
    if (phase.value === 'ready') return start()
    if (phase.value !== 'playing' || !windowOpen.value || !target.value) return
    matchLen.value = target.value.name.length
    land(target.value)
  }
  function type(key: string) {
    if (key === 'Backspace') { if (matchLen.value > 0) matchLen.value -= 1; return }
    if (key.length !== 1 || !/[a-z0-9]/i.test(key)) return
    if (!windowOpen.value || !target.value) return
    const ch = key.toLowerCase()
    if (ch === target.value.name[matchLen.value]) {
      matchLen.value += 1; inputStatus.value = 'typing'
      if (matchLen.value >= target.value.name.length) land(target.value)
    } else { inputStatus.value = 'miss'; missClearAt = realClock + 0.3 }
  }
  /** Phase-aware key router for the over-screen name entry + start. */
  function key(k: string) {
    if (phase.value === 'ready') { if (k === 'Enter' || k === ' ' || k.length === 1) start(); return }
    if (phase.value === 'playing') { if (k === ' ') flick(); else type(k); return }
    if (k === 'Enter') commit()
    else if (k === 'Backspace') nameEntry.value = nameEntry.value.slice(0, -1)
    else if (k.length === 1 && /[a-z0-9 ]/i.test(k) && nameEntry.value.length < 12) nameEntry.value += k
  }

  // ── resolve a land ───────────────────────────────────────────────
  function land(trick: Trick) {
    const react = windowFrac.value
    const sample = Math.min(1, react * 0.78 + (Math.min(combo.value, 10) / 10) * 0.22)
    skill.value += (sample - skill.value) * SKILL_RISE
    sfx.play(react > 0.6 ? 'swish' : 'bucket')
    if (level.value > prevLevel) sfx.play('levelup')
    prevLevel = level.value
    const onBeat = sfx.onBeat()
    if (onBeat) sfx.play('onbeat')
    activeTrick.value = trick; trickStart = clock.value
    combo.value += 1
    const gained = trick.points * multiplier.value * (onBeat ? 2 : 1)
    score.value += gained
    best.value = Math.max(best.value, score.value)
    landed.value += 1
    flash.value = { trick, gained, mult: multiplier.value }
    flashClearAt = realClock + 1.5
    landedThisWindow = true
    squashPulse = 1
    hitStopUntil = realClock + HITSTOP
    kick(0.5 + Math.min(combo.value, 10) * 0.03)
    closeWindow()
  }

  function openWindow() {
    windowOpen.value = true; matchLen.value = 0; landedThisWindow = false
    target.value = pickTarget(); windowOpenedAt = clock.value
    const nameLen = target.value?.name.length ?? 8
    const lenBonus = Math.max(0, nameLen - 9) * 0.18
    const hang = Math.max(WINDOW_FLOOR, WINDOW_BASE - skill.value * WINDOW_TIGHTEN + lenBonus)
    const jitter = 0.88 + Math.random() * 0.24
    windowDur = (hang * jitter) / speed()
  }
  function closeWindow() { windowOpen.value = false; matchLen.value = 0; inputStatus.value = 'idle' }

  function pickTarget(): Trick {
    const maxTier = Math.min(3, 1 + Math.floor(combo.value / 4) + Math.round(skill.value * 1.4))
    let pool = TRICKS.filter(t => t.tier <= maxTier && t !== target.value)
    if (skill.value > 0.55) { const spicy = pool.filter(t => t.tier >= 2); if (spicy.length) pool = spicy }
    return pool[Math.floor(Math.random() * pool.length)] ?? TRICKS[0]
  }

  function kick(amount: number) { shake.value = Math.min(1, shake.value + amount) }

  // ── per-frame, called from the Scene's render loop ───────────────
  function update(delta: number) {
    const rdt = Math.min(delta, 1 / 20)
    realClock += rdt

    let tScale = 1
    if (phase.value === 'playing' && windowOpen.value) tScale = matchLen.value > 0 ? SLOWMO_TYPING : SLOWMO_WINDOW
    if (realClock < hitStopUntil) tScale = 0.02
    const lambda = tScale < timeScale.value ? 24 : 7
    timeScale.value += (tScale - timeScale.value) * (1 - Math.exp(-lambda * rdt))
    shake.value = Math.max(0, shake.value - rdt * 3.0)

    const dt = rdt * timeScale.value
    clock.value += dt
    const t = clock.value

    const phasePos = Math.sin(t * speed())
    const vel = Math.cos(t * speed())
    const absP = Math.abs(phasePos)
    const outward = Math.sign(phasePos) === Math.sign(vel)
    const s = surfacePoint(phasePos)

    if (absP < 0.25 && !armed) { armed = true; openThresh = OPEN_AT + (Math.random() - 0.5) * 0.12 }
    if (phase.value === 'playing' && armed && !windowOpen.value && outward && absP > openThresh) { armed = false; openWindow() }
    if (windowOpen.value && t - windowOpenedAt >= windowDur) { if (!landedThisWindow) miss(); closeWindow() }

    let popY = 0, roll = 0, yaw = 0, shuv = 0, airing = false
    if (activeTrick.value) {
      const k = (t - trickStart) / activeTrick.value.air
      if (k >= 1) { activeTrick.value = null; squashPulse = 1 }
      else {
        airing = true
        popY = Math.sin(k * Math.PI) * POP_HEIGHT
        const tau = Math.PI * 2
        roll = activeTrick.value.flip * tau * k
        yaw = activeTrick.value.spin * tau * k
        shuv = activeTrick.value.shuv * tau * k
      }
    }
    squashPulse = Math.max(0, squashPulse - dt * 4)
    const squash = airing ? 1.1 : 1 - squashPulse * 0.28
    const facing = absP < 0.02 ? pose.facing : (Math.sign(vel) || 1)

    pose.x = s.x; pose.y = s.y + popY; pose.z = 0
    pose.slope = s.slope; pose.facing = facing
    pose.roll = roll; pose.yaw = yaw; pose.shuv = shuv; pose.squash = squash; pose.airing = airing

    trailHead = (trailHead + 1) % TRAIL_LEN
    trailPoints[trailHead].set(pose.x, pose.y + 0.6, pose.z)

    if (inputStatus.value === 'miss' && realClock >= missClearAt) inputStatus.value = 'typing'
    if (flash.value && realClock >= flashClearAt) flash.value = null
    if (bail.value && realClock >= bailClearAt) bail.value = false
  }

  function miss() {
    skill.value = Math.max(0, skill.value - SKILL_DROP)
    combo.value = 0; bail.value = true; bailClearAt = realClock + 1.0
    missed.value += 1; kick(0.85); sfx.play('miss')
    lives.value -= 1
    if (lives.value <= 0) endRun()
  }

  function endRun() {
    phase.value = 'over'; pendingScore.value = score.value; nameEntry.value = lastName()
    activeTrick.value = null; closeWindow(); sfx.stopBeat(); sfx.play('over'); refresh()
  }

  function commit() {
    const name = (nameEntry.value.trim() || 'anon').slice(0, 12)
    board.value = [...board.value, { name, score: pendingScore.value }].sort((a, b) => b.score - a.score).slice(0, LB_MAX)
    saveLocal(GAME, board.value); rememberName(name)
    submitScore(GAME, name, pendingScore.value).then(remote => { if (remote) { board.value = remote.slice(0, LB_MAX); saveLocal(GAME, board.value) } })
    phase.value = 'ready'
  }

  return {
    phase, clock, pose, timeScale, shake, activeTrick, windowOpen, target, matchLen, inputStatus,
    skill, score, combo, best, landed, missed, lives, board, nameEntry, pendingScore, flash, bail,
    multiplier, level, typed, rest, windowFrac, slowmo, madeBoard,
    heroTricks: TRICKS,
    start, tap, flick, type, key, update, commit, refresh,
  }
})
