/**
 * store.ts — Ramp Soccer's brain (Pinia setup store; modelled on Ramp Hoops).
 * A bend-it free-kick loop: the ball sits on the ground near you, a GOAL with a
 * sliding KEEPER waits ahead. You FLICK — upward reach sets POWER (forward
 * depth), horizontal drag sets AIM, and the lateral velocity feeds a Magnus
 * CURVE that bends the ball in flight so you can wrap it around the keeper into a
 * corner. Goals buy clock back; a hot streak compounds; the keeper LEARNS you and
 * gets faster the better you do. The Scene drives the sim; the Hud owns the flick.
 */
import { defineStore } from 'pinia'
import { ref, reactive, computed } from 'vue'
import { useSfx } from '~/composables/useSfx'
import { fetchBoard, submitScore, loadLocal, saveLocal, lastName, rememberName, type Score } from '~/games/leaderboard'

const GAME = 'soccer'
export interface Vec3 { x: number; y: number; z: number }
export type Phase = 'ready' | 'playing' | 'over'
export type BallState = 'held' | 'flying' | 'settling'

export const GRAVITY = 18
export const BALL_R = 0.34
export const START: Vec3 = { x: 0, y: BALL_R, z: 7 }
export const GOAL_Z = -7
export const GOAL_HALF_W = 3.2     // posts at x = ±GOAL_HALF_W
export const CROSSBAR_Y = 2.4      // under-bar height
export const KEEPER_W = 1.5        // keeper half-width of x coverage
export const KEEPER_Y = 1.0        // keeper centre height
export const POST_R = 0.12

const THETA = (34 * Math.PI) / 180  // launch elevation
const TAN = Math.tan(THETA)
const RISE = -BALL_R                 // ball lands back near ground height at goal
const IDEAL_PX = 200
const START_TIME = 30
const GOAL_TIME = 2.0
const CORNER_BONUS_TIME = 0.8
const CLUTCH_TIME = 6
const REVIVE_TIME = 12
const SKILL_RISE = 0.26
const SKILL_DROP = 0.16
const CURVE_GAIN = 9                 // sideways accel per unit lateral velocity
const LB_MAX = 10

export const useSoccerStore = defineStore('soccer', () => {
  const sfx = useSfx()

  // ── reactive state ───────────────────────────────────────────────
  const phase = ref<Phase>('ready')
  const ball = reactive<Vec3>({ ...START })
  const ballState = ref<BallState>('held')
  const keeperX = ref(0)
  const score = ref(0)
  const combo = ref(0)
  const best = ref(0)
  const goals = ref(0)
  const attempts = ref(0)
  const timeLeft = ref(START_TIME)
  const clutch = ref(false)
  const clutchLeft = ref(0)
  const skill = ref(0)
  const flash = ref<{ text: string; pts: number; good: boolean } | null>(null)
  const shake = ref(0)
  const aiming = ref(false)
  const preview = ref<Vec3[]>([])
  const board = ref<Score[]>(loadLocal(GAME))
  const nameEntry = ref('')
  const pendingScore = ref(0)

  // ── private (non-reactive) loop state ────────────────────────────
  const vel: Vec3 = { x: 0, y: 0, z: 0 }
  let curveAcc = 0          // sideways acceleration applied while flying (Magnus)
  let crossed = false       // already resolved this shot at the goal plane
  let keeperBaseX = 0
  let keeperDir = 1
  let driftPhase = 0
  let realClock = 0
  let rerackAt = 0
  let prevLevel = 1
  let flashClearAt = 0

  // ── derived ──────────────────────────────────────────────────────
  const multiplier = computed(() => Math.max(1, combo.value))
  const level = computed(() => 1 + Math.min(4, Math.floor(skill.value * 5)))
  const timeFrac = computed(() => Math.max(0, Math.min(1, timeLeft.value / START_TIME)))
  const madeBoard = computed(() => board.value.length < LB_MAX || pendingScore.value > (board.value[board.value.length - 1]?.score ?? 0))

  // ── leaderboard ──────────────────────────────────────────────────
  async function refresh() {
    const remote = await fetchBoard(GAME)
    if (remote) { board.value = remote.slice(0, LB_MAX); saveLocal(GAME, board.value) }
  }
  refresh()

  // keeper coverage half-width grows a touch with skill (harder to beat)
  function keeperReach() { return KEEPER_W + skill.value * 0.7 }

  function rack() {
    ball.x = START.x; ball.y = START.y; ball.z = START.z
    vel.x = vel.y = vel.z = 0
    curveAcc = 0; crossed = false
    ballState.value = 'held'
    // keeper paces wider & faster as you heat up
    keeperBaseX = (Math.random() * 2 - 1) * (GOAL_HALF_W - keeperReach()) * 0.6
    keeperDir = Math.random() < 0.5 ? 1 : -1
    keeperX.value = keeperBaseX
  }
  rack()

  function start() {
    phase.value = 'playing'
    score.value = 0; combo.value = 0; goals.value = 0; attempts.value = 0; skill.value = 0
    timeLeft.value = START_TIME; flash.value = null; shake.value = 0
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

  // ── flick → launch math (hoops style, plus lateral curve) ────────
  function idealVh() {
    // forward+vertical speed so the parabola lands ~ground at the goal plane
    const dz = START.z - GOAL_Z
    return Math.sqrt((GRAVITY * dz * dz) / (2 * (dz * TAN - RISE)))
  }
  /** Returns {vel, curve} or null if the flick is too weak to count. */
  function launch(dx: number, dy: number): { vel: Vec3; curve: number } | null {
    const up = Math.max(0, -dy)
    if (up < 16) return null
    const ratio = up / IDEAL_PX
    // power "bite": weak flicks fall short, big flicks sail long/over
    const power = Math.min(1.34, Math.max(0.72, 1 + (ratio - 1) * 0.72))
    const vh = idealVh() * power
    const vx = (dx / 200) * 5.2
    // Magnus: lateral accel proportional to lateral velocity, opposing it so the
    // ball bends back across goal — wrap it around the keeper into the far corner.
    const curve = -vx * CURVE_GAIN
    return { vel: { x: vx, y: vh * TAN, z: -vh }, curve }
  }
  function sampleArc(v: Vec3, curve: number, n: number): Vec3[] {
    const pts: Vec3[] = []
    let x = START.x, y = START.y, z = START.z
    let vx = v.x, vy = v.y
    const dt = 0.05
    for (let i = 0; i < n; i++) {
      pts.push({ x, y, z })
      x += vx * dt; z += v.z * dt; y += vy * dt
      vx += curve * dt; vy -= GRAVITY * dt
      if (y < 0.05 || z < GOAL_Z - 0.5) break
    }
    return pts
  }

  function aimStart() { if (phase.value === 'playing' && ballState.value === 'held') aiming.value = true }
  function aimMove(dx: number, dy: number) {
    if (!aiming.value) return
    const l = launch(dx, dy)
    preview.value = l ? sampleArc(l.vel, l.curve, 26) : []
  }
  function aimEnd(dx: number, dy: number) { aiming.value = false; preview.value = []; shoot(dx, dy) }
  function aimCancel() { aiming.value = false; preview.value = [] }

  function shoot(dx: number, dy: number) {
    if (phase.value === 'ready') { start(); return }
    if (phase.value !== 'playing' || ballState.value !== 'held') return
    const l = launch(dx, dy)
    if (!l) return
    vel.x = l.vel.x; vel.y = l.vel.y; vel.z = l.vel.z
    curveAcc = l.curve; crossed = false
    ballState.value = 'flying'; attempts.value += 1
    sfx.play('flick')
  }

  // ── per-frame, called from the Scene's render loop ───────────────
  function update(dt: number) {
    dt = Math.min(dt, 1 / 30)
    realClock += dt
    shake.value = Math.max(0, shake.value - dt * 2.4)
    if (flash.value && realClock >= flashClearAt) flash.value = null

    if (phase.value === 'playing') {
      // keeper slides across the mouth; speed & range scale with skill
      const span = Math.max(0.2, GOAL_HALF_W - keeperReach())
      const spd = 1.4 + skill.value * 3.4
      driftPhase += dt * spd * keeperDir
      keeperX.value = keeperBaseX + Math.sin(driftPhase) * span * (0.5 + skill.value * 0.5)
      if (level.value > prevLevel) sfx.play('levelup')
      prevLevel = level.value

      if (clutch.value) {
        clutchLeft.value -= dt
        if (clutchLeft.value <= 0 && ballState.value === 'held') { endRun(); return }
      } else {
        timeLeft.value -= dt
        if (timeLeft.value <= 0) {
          timeLeft.value = 0; clutch.value = true; clutchLeft.value = CLUTCH_TIME
          flash.value = { text: 'last kick', pts: 0, good: true }; flashClearAt = realClock + 1.4
          sfx.play('levelup')
        }
      }
    }

    if (ballState.value === 'flying') {
      integrate(dt)
      if (ballState.value === 'flying' && (ball.y <= BALL_R - 0.001 || ball.z < GOAL_Z - 1.5)) resolveMiss()
    } else if (ballState.value === 'settling') {
      integrate(dt)
      if (ball.y <= BALL_R) { ball.y = BALL_R; vel.y *= -0.4; vel.x *= 0.7; vel.z *= 0.7 }
      if (realClock >= rerackAt) rack()
    }
  }

  function integrate(dt: number) {
    const prevZ = ball.z
    ball.x += vel.x * dt; ball.y += vel.y * dt; ball.z += vel.z * dt
    vel.x += curveAcc * dt
    vel.y -= GRAVITY * dt
    // resolve once when we cross the goal plane
    if (!crossed && ballState.value === 'flying' && prevZ > GOAL_Z && ball.z <= GOAL_Z) {
      crossed = true
      resolveAtGoal()
    }
  }

  function resolveAtGoal() {
    const x = ball.x, y = ball.y
    const reach = keeperReach()
    const insidePosts = Math.abs(x) < GOAL_HALF_W - POST_R
    const underBar = y < CROSSBAR_Y && y > 0
    const onPost = !insidePosts && Math.abs(Math.abs(x) - GOAL_HALF_W) < 0.45 && y < CROSSBAR_Y + 0.3

    if (!insidePosts || !underBar) {
      if (onPost) { sfx.play('clank'); shake.value = Math.min(1, shake.value + 0.3) }
      resolveMiss(onPost)
      return
    }
    // inside the frame — does the keeper get a glove on it?
    const saved = Math.abs(x - keeperX.value) < reach && y < KEEPER_Y + 1.0
    if (saved) {
      combo.value = 0
      skill.value = Math.max(0, skill.value - SKILL_DROP)
      sfx.play('clank')
      shake.value = Math.min(1, shake.value + 0.35)
      flash.value = { text: 'saved!', pts: 0, good: false }; flashClearAt = realClock + 1.1
      if (clutch.value) { settle(); endRun(); return }
      settle(); return
    }
    resolveGoal(x)
  }

  function resolveGoal(x: number) {
    const corner = Math.abs(x) > GOAL_HALF_W - 1.1   // tucked near a post
    goals.value += 1; combo.value += 1
    const sample = Math.min(1, 0.45 + (Math.min(combo.value, 10) / 10) * 0.55)
    skill.value += (sample - skill.value) * SKILL_RISE
    const onBeat = sfx.onBeat()
    const base = corner ? 3 : 2
    const gained = base * multiplier.value * (onBeat ? 2 : 1)
    score.value += gained
    best.value = Math.max(best.value, score.value)
    if (clutch.value) {
      clutch.value = false; timeLeft.value = REVIVE_TIME
      flash.value = { text: 'clutch! back in', pts: gained, good: true }; sfx.play('levelup')
    } else {
      timeLeft.value = Math.min(START_TIME, timeLeft.value + (corner ? GOAL_TIME + CORNER_BONUS_TIME : GOAL_TIME))
      flash.value = { text: onBeat ? 'on beat!' : corner ? 'top corner!' : 'GOAL!', pts: gained, good: true }
    }
    flashClearAt = realClock + 1.1
    shake.value = Math.min(1, shake.value + (corner ? 0.5 : 0.34))
    sfx.play(corner ? 'swish' : 'bucket'); if (onBeat) sfx.play('onbeat')
    settle()
  }

  function resolveMiss(soft = false) {
    if (!soft) {
      combo.value = 0; skill.value = Math.max(0, skill.value - SKILL_DROP)
      if (!flash.value || realClock >= flashClearAt) { flash.value = { text: 'wide!', pts: 0, good: false }; flashClearAt = realClock + 0.9 }
      sfx.play('miss')
    }
    if (clutch.value) { settle(); endRun(); return }
    settle()
  }

  function settle() {
    vel.y = Math.min(vel.y, -1)
    curveAcc *= 0.4
    ballState.value = 'settling'
    rerackAt = realClock + 0.5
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
    phase, ball, ballState, keeperX, score, combo, best, goals, attempts, timeLeft,
    clutch, clutchLeft, skill, flash, shake, aiming, preview, board, nameEntry, pendingScore,
    multiplier, level, timeFrac, madeBoard,
    start, key, aimStart, aimMove, aimEnd, aimCancel, shoot, update, commit, refresh,
  }
})
