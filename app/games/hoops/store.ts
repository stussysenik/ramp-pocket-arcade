/**
 * store.ts — Ramp Hoops' brain (Pinia setup store; ported from the Svelte
 * original). Honest projectile motion in arena metres: you FLICK the ball, the
 * vertical reach sets power, the sideways lean steers, and a real parabola flies
 * into the hoop. Makes buy clock back; a hot streak compounds; the last-shot
 * CLUTCH drags you back from the buzzer. The Scene and the Hud read this one store.
 */
import { defineStore } from 'pinia'
import { ref, reactive, computed } from 'vue'
import { useSfx } from '~/composables/useSfx'
import { fetchBoard, submitScore, loadLocal, saveLocal, lastName, rememberName, type Score } from '~/games/leaderboard'

const GAME = 'hoops'
export interface Vec3 { x: number; y: number; z: number }
export type Phase = 'ready' | 'playing' | 'over'
export type BallState = 'held' | 'flying' | 'settling'

export const GRAVITY = 24
export const BALL_R = 0.42
export const RIM_Y = 5.2
export const RIM_R = 1.3
export const START: Vec3 = { x: 0, y: 1.5, z: 9 }
const THETA = (58 * Math.PI) / 180
const TAN = Math.tan(THETA)
const RISE = RIM_Y - START.y
const IDEAL_PX = 200
const START_TIME = 30
const MAKE_TIME = 1.6
const SWISH_BONUS = 1.4
const CLUTCH_TIME = 6
const REVIVE_TIME = 12
const SKILL_RISE = 0.28
const SKILL_DROP = 0.16
const LB_MAX = 10

export const useHoopsStore = defineStore('hoops', () => {
  const sfx = useSfx()

  const phase = ref<Phase>('ready')
  const ball = reactive<Vec3>({ ...START })
  const ballState = ref<BallState>('held')
  const hoopX = ref(0)
  const hoopZ = ref(-3)
  const score = ref(0)
  const combo = ref(0)
  const best = ref(0)
  const makes = ref(0)
  const attempts = ref(0)
  const timeLeft = ref(START_TIME)
  const clutch = ref(false)
  const clutchLeft = ref(0)
  const skill = ref(0)
  const flash = ref<{ text: string; pts: number; swish: boolean } | null>(null)
  const shake = ref(0)
  const aiming = ref(false)
  const preview = ref<Vec3[]>([])
  const board = ref<Score[]>(loadLocal(GAME))
  const nameEntry = ref('')
  const pendingScore = ref(0)

  // private loop state
  const vel: Vec3 = { x: 0, y: 0, z: 0 }
  let hoopBaseX = 0
  let driftPhase = 0
  let realClock = 0
  let rerackAt = 0
  let touchedRim = false
  let prevLevel = 1
  let flashClearAt = 0
  let makeCam = 0

  const multiplier = computed(() => Math.max(1, combo.value))
  const level = computed(() => 1 + Math.min(4, Math.floor(skill.value * 5)))
  const timeFrac = computed(() => Math.max(0, Math.min(1, timeLeft.value / START_TIME)))
  const madeBoard = computed(() => board.value.length < LB_MAX || pendingScore.value > (board.value[board.value.length - 1]?.score ?? 0))

  async function refresh() {
    const remote = await fetchBoard(GAME)
    if (remote) { board.value = remote.slice(0, LB_MAX); saveLocal(GAME, board.value) }
  }
  refresh()

  function rack() {
    ball.x = START.x; ball.y = START.y; ball.z = START.z
    vel.x = vel.y = vel.z = 0
    ballState.value = 'held'; touchedRim = false
    hoopZ.value = -3 - skill.value * 4.2          // racks deeper as you dial in
    hoopBaseX = (Math.random() * 2 - 1) * skill.value * 3
    hoopX.value = hoopBaseX
  }
  rack()

  function start() {
    phase.value = 'playing'
    score.value = 0; combo.value = 0; makes.value = 0; attempts.value = 0; skill.value = 0
    timeLeft.value = START_TIME; flash.value = null; shake.value = 0; makeCam = 0
    driftPhase = 0; prevLevel = 1; clutch.value = false; clutchLeft.value = 0
    rack(); sfx.play('start'); sfx.startBeat()
  }

  function key(k: string) {
    if (phase.value === 'ready') { if (k === 'Enter' || k === ' ' || k.length === 1) start(); return }
    if (phase.value === 'over') {
      if (k === 'Enter') commit()
      else if (k === 'Backspace') nameEntry.value = nameEntry.value.slice(0, -1)
      else if (k.length === 1 && /[a-z0-9 ]/i.test(k) && nameEntry.value.length < 12) nameEntry.value += k
    }
  }

  function idealVh() {
    const dz = START.z - hoopZ.value
    return Math.sqrt((GRAVITY * dz * dz) / (2 * (dz * TAN - RISE)))
  }
  function launchVel(dx: number, dy: number): Vec3 | null {
    const up = Math.max(0, -dy)
    if (up < 16) return null
    const ratio = up / IDEAL_PX
    const power = Math.min(1.3, Math.max(0.74, 1 + (ratio - 1) * 0.7))
    const vh = idealVh() * power
    return { x: (dx / 200) * 6, y: vh * TAN, z: -vh }
  }
  function sampleArc(v: Vec3, n: number): Vec3[] {
    const pts: Vec3[] = []
    let x = START.x, y = START.y, z = START.z, vy = v.y
    const dt = 0.06
    for (let i = 0; i < n; i++) {
      pts.push({ x, y, z })
      x += v.x * dt; z += v.z * dt; y += vy * dt; vy -= GRAVITY * dt
      if (y < 0.2 || z < hoopZ.value - 1.2) break
    }
    return pts
  }

  function aimStart() { if (phase.value === 'playing' && ballState.value === 'held') aiming.value = true }
  function aimMove(dx: number, dy: number) { if (!aiming.value) return; const v = launchVel(dx, dy); preview.value = v ? sampleArc(v, 16) : [] }
  function aimEnd(dx: number, dy: number) { aiming.value = false; preview.value = []; shoot(dx, dy) }
  function aimCancel() { aiming.value = false; preview.value = [] }

  function shoot(dx: number, dy: number) {
    if (phase.value === 'ready') { start(); return }
    if (phase.value !== 'playing' || ballState.value !== 'held') return
    const v = launchVel(dx, dy)
    if (!v) return
    vel.x = v.x; vel.y = v.y; vel.z = v.z
    ballState.value = 'flying'; touchedRim = false; attempts.value += 1
    sfx.play('flick')
  }

  function update(dt: number) {
    dt = Math.min(dt, 1 / 30)
    realClock += dt
    shake.value = Math.max(0, shake.value - dt * 2.4)
    makeCam = Math.max(0, makeCam - dt * 2)
    if (flash.value && realClock >= flashClearAt) flash.value = null

    if (phase.value === 'playing') {
      const amp = skill.value * (RIM_R * 2.6)
      const spd = 0.7 + skill.value * 1.7
      driftPhase += dt * spd
      hoopX.value = hoopBaseX + Math.sin(driftPhase) * amp
      if (level.value > prevLevel) sfx.play('levelup')
      prevLevel = level.value

      if (clutch.value) {
        clutchLeft.value -= dt
        if (clutchLeft.value <= 0 && ballState.value === 'held') { endRun(); return }
      } else {
        timeLeft.value -= dt
        if (timeLeft.value <= 0) {
          timeLeft.value = 0; clutch.value = true; clutchLeft.value = CLUTCH_TIME
          flash.value = { text: 'last shot', pts: 0, swish: true }; flashClearAt = realClock + 1.4
          sfx.play('levelup')
        }
      }
    }

    if (ballState.value === 'flying') {
      integrate(dt, true)
      if (ballState.value === 'flying' && (ball.y <= BALL_R || ball.z < hoopZ.value - 2)) resolveMiss()
    } else if (ballState.value === 'settling') {
      integrate(dt, false)
      if (ball.y <= BALL_R) { ball.y = BALL_R; vel.y *= -0.42; vel.x *= 0.7; vel.z *= 0.7 }
      if (realClock >= rerackAt) rack()
    }
  }

  function integrate(dt: number, checkRim: boolean) {
    const prevY = ball.y
    ball.x += vel.x * dt; ball.y += vel.y * dt; ball.z += vel.z * dt
    vel.y -= GRAVITY * dt
    if (!checkRim || vel.y >= 0) return
    if (prevY > RIM_Y && ball.y <= RIM_Y) {
      const ex = (ball.x - hoopX.value) / RIM_R
      const ez = (ball.z - hoopZ.value) / (RIM_R * 2.4)
      const norm = Math.hypot(ex, ez)
      if (norm <= 1) resolveMake(norm)
      else if (norm <= 1.6) { touchedRim = true; shake.value = Math.min(1, shake.value + 0.18); sfx.play('clank') }
    }
  }

  function resolveMake(norm: number) {
    const swish = !touchedRim && norm < 0.5
    makes.value += 1; combo.value += 1
    const sample = Math.min(1, 0.45 + (Math.min(combo.value, 10) / 10) * 0.55)
    skill.value += (sample - skill.value) * SKILL_RISE
    const onBeat = sfx.onBeat()
    const base = swish ? 3 : 2
    const gained = base * multiplier.value * (onBeat ? 2 : 1)
    score.value += gained
    best.value = Math.max(best.value, score.value)
    if (clutch.value) {
      clutch.value = false; timeLeft.value = REVIVE_TIME
      flash.value = { text: 'clutch! back in', pts: gained, swish: true }; sfx.play('levelup')
    } else {
      timeLeft.value = Math.min(START_TIME, timeLeft.value + (swish ? MAKE_TIME + SWISH_BONUS : MAKE_TIME))
      flash.value = { text: onBeat ? 'on beat!' : swish ? 'swish!' : 'bucket', pts: gained, swish: swish || onBeat }
    }
    flashClearAt = realClock + 1.1
    shake.value = Math.min(1, shake.value + (swish ? 0.5 : 0.32)); makeCam = 1
    sfx.play(swish ? 'swish' : 'bucket'); if (onBeat) sfx.play('onbeat')
    vel.x = 0; vel.y = -3; vel.z = 0
    ballState.value = 'settling'; rerackAt = realClock + 0.32
  }

  function resolveMiss() {
    combo.value = 0; skill.value = Math.max(0, skill.value - SKILL_DROP); sfx.play('miss')
    if (clutch.value) { ballState.value = 'settling'; endRun(); return }
    vel.x = 0; vel.y = Math.min(vel.y, -2); ballState.value = 'settling'; rerackAt = realClock + 0.45
  }

  function endRun() {
    phase.value = 'over'; pendingScore.value = score.value; nameEntry.value = lastName()
    sfx.stopBeat(); sfx.play('over'); refresh()
  }

  function commit() {
    const name = (nameEntry.value.trim() || 'anon').slice(0, 12)
    board.value = [...board.value, { name, score: pendingScore.value }].sort((a, b) => b.score - a.score).slice(0, LB_MAX)
    saveLocal(GAME, board.value); rememberName(name)
    submitScore(GAME, name, pendingScore.value).then(remote => { if (remote) { board.value = remote.slice(0, LB_MAX); saveLocal(GAME, board.value) } })
    phase.value = 'ready'
  }

  return {
    phase, ball, ballState, hoopX, hoopZ, score, combo, best, makes, attempts, timeLeft,
    clutch, clutchLeft, skill, flash, shake, aiming, preview, board, nameEntry, pendingScore,
    multiplier, level, timeFrac, madeBoard,
    start, key, aimStart, aimMove, aimEnd, aimCancel, shoot, update, commit, refresh,
  }
})
