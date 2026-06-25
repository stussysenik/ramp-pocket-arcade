/**
 * store.ts — Ramp Billiards' brain (Pinia setup store). A cue-shot pool loop on a
 * felt table viewed from the arcade's fixed 2.5D camera. Drag-aim a slingshot
 * pull, release to strike, watch honest 2D ball physics resolve, and sink object
 * balls into six forgiving pockets for points. On-beat strikes double the shot.
 * Combos climb per ball sunk; a scratch resets the combo; running the table
 * re-racks an escalating set; out of shots ends the run. The Scene drives this
 * store's update() each frame and renders ball positions straight from it; the
 * Hud owns the drag input and the DOM overlay. One store, no drift.
 */
import { defineStore } from 'pinia'
import { ref, reactive, computed } from 'vue'
import { useSfx } from '~/composables/useSfx'
import { fetchBoard, submitScore, loadLocal, saveLocal, lastName, rememberName, type Score } from '~/games/leaderboard'

const GAME = 'billiards'
export type Phase = 'ready' | 'playing' | 'over'

export interface Ball {
  id: number
  x: number
  z: number
  vx: number
  vz: number
  live: boolean
  cue: boolean
  color: string
}

// ── table geometry (table laid flat on the ground, read from the 2.5D cam) ──
export const BALL_R = 0.34
export const TABLE_MINX = -7
export const TABLE_MAXX = 7
export const TABLE_MINZ = -5.5
export const TABLE_MAXZ = 4.5
export const TABLE_Y = BALL_R // balls roll at this fixed y
export const POCKET_R = 0.72  // forgiving capture radius

// The six pockets: 4 corners + 2 side midpoints (on the long X rails).
const MIDZ = (TABLE_MINZ + TABLE_MAXZ) / 2
export const POCKETS: { x: number; z: number }[] = [
  { x: TABLE_MINX, z: TABLE_MINZ },
  { x: TABLE_MAXX, z: TABLE_MINZ },
  { x: TABLE_MINX, z: TABLE_MAXZ },
  { x: TABLE_MAXX, z: TABLE_MAXZ },
  { x: TABLE_MINX, z: MIDZ },
  { x: TABLE_MAXX, z: MIDZ },
]

const OBJECT_COLORS = ['#f4b400', '#0f9d58', '#db4437', '#4285f4', '#ab47bc', '#ff7043', '#26c6da', '#ec407a', '#9ccc65']
const CUE_SPOT = { x: 0, z: 3.4 } // head spot, toward the camera

const FRICTION = 0.62        // velocity multiplier per second (exponential decay)
const STOP_SPEED = 0.16      // below this speed a ball is parked
const RESTITUTION = 0.82     // rail bounce energy
const MAX_SPEED = 26
const MAX_POWER = 1
const POWER_SCALE = 240      // drag px → power normaliser
const SHOT_SPEED = 22        // cue speed at full power
const START_SHOTS = 12
const BASE_POINTS = 100
const LB_MAX = 10

export const useBilliardsStore = defineStore('billiards', () => {
  const sfx = useSfx()

  // ── reactive state (read by Scene/Hud) ───────────────────────────
  const phase = ref<Phase>('ready')
  const balls = reactive<Ball[]>([])
  const score = ref(0)
  const combo = ref(0)
  const best = ref(0)
  const shotsLeft = ref(START_SHOTS)
  const sunk = ref(0)
  const skill = ref(0)
  const settled = ref(true)
  const aiming = ref(false)
  const power = ref(0)
  const aimDir = reactive({ x: 0, z: -1 })
  const flash = ref<{ text: string; pts: number; good: boolean } | null>(null)
  const board = ref<Score[]>(loadLocal(GAME))
  const nameEntry = ref('')
  const pendingScore = ref(0)

  // ── private loop state ───────────────────────────────────────────
  let realClock = 0
  let nextId = 1
  let flashClearAt = 0
  let prevLevel = 1
  let shotOnBeat = false
  let shotSunkCount = 0
  let scratchedThisShot = false

  // ── derived ──────────────────────────────────────────────────────
  const multiplier = computed(() => Math.max(1, combo.value))
  const level = computed(() => 1 + Math.min(4, Math.floor(skill.value * 5)))
  const madeBoard = computed(() => board.value.length < LB_MAX || pendingScore.value > (board.value[board.value.length - 1]?.score ?? 0))
  const objectsLeft = computed(() => balls.filter(b => b.live && !b.cue).length)

  // ── leaderboard ──────────────────────────────────────────────────
  async function refresh() {
    const remote = await fetchBoard(GAME)
    if (remote) { board.value = remote.slice(0, LB_MAX); saveLocal(GAME, board.value) }
  }
  refresh()

  // ── racking ──────────────────────────────────────────────────────
  function cueBall(): Ball | undefined { return balls.find(b => b.cue) }

  function spawnCue() {
    balls.push({ id: nextId++, x: CUE_SPOT.x, z: CUE_SPOT.z, vx: 0, vz: 0, live: true, cue: true, color: '#ffffff' })
  }

  function rack() {
    balls.length = 0
    spawnCue()
    // count grows with level; lay a loose triangle in the far half of the table.
    const count = Math.min(OBJECT_COLORS.length, 5 + Math.min(4, Math.floor(skill.value * 5)))
    const apexZ = -2.2
    const spacing = BALL_R * 2.15
    let row = 0, placed = 0, inRow = 0
    while (placed < count) {
      const rowLen = row + 1
      const z = apexZ - row * spacing * 0.92
      const x0 = -(rowLen - 1) * spacing * 0.5
      const x = x0 + inRow * spacing
      // tiny jitter so racks never sit perfectly symmetric
      const jx = (Math.random() - 0.5) * 0.05
      const jz = (Math.random() - 0.5) * 0.05
      const color = OBJECT_COLORS[placed % OBJECT_COLORS.length] ?? '#f4b400'
      balls.push({ id: nextId++, x: x + jx, z: z + jz, vx: 0, vz: 0, live: true, cue: false, color })
      placed++; inRow++
      if (inRow > row) { row++; inRow = 0 }
    }
  }

  function start() {
    phase.value = 'playing'
    score.value = 0; combo.value = 0; sunk.value = 0; skill.value = 0
    shotsLeft.value = START_SHOTS; settled.value = true
    aiming.value = false; power.value = 0; flash.value = null; prevLevel = 1
    aimDir.x = 0; aimDir.z = -1
    rack()
    sfx.play('start'); sfx.startBeat()
  }

  // ── aiming (driven by the Hud's drag; Scene reads aimDir/power/aiming) ──
  function canAim() { return phase.value === 'playing' && settled.value }

  function aimStart() { if (canAim()) { aiming.value = true; power.value = 0 } }

  /** dx,dz are the drag delta in TABLE space (Hud maps screen → table). The
   *  player pulls BACK like a slingshot; the cue shoots OPPOSITE the drag. */
  function aimMove(dx: number, dz: number) {
    if (!aiming.value) return
    const len = Math.hypot(dx, dz)
    if (len < 0.001) { power.value = 0; return }
    aimDir.x = -dx / len
    aimDir.z = -dz / len
    power.value = Math.min(MAX_POWER, len / POWER_SCALE)
  }

  function aimEnd() {
    if (!aiming.value) return
    aiming.value = false
    if (power.value > 0.05) strike()
    power.value = 0
  }

  function aimCancel() { aiming.value = false; power.value = 0 }

  function strike() {
    const cue = cueBall()
    if (!cue || !canAim()) return
    const speed = SHOT_SPEED * power.value
    cue.vx = aimDir.x * speed
    cue.vz = aimDir.z * speed
    settled.value = false
    shotsLeft.value -= 1
    shotSunkCount = 0
    scratchedThisShot = false
    shotOnBeat = sfx.onBeat(0.13)
    sfx.play('flick')
  }

  // ── keyboard router (ready→start; over→name entry) ───────────────
  function key(k: string) {
    if (phase.value === 'ready') { if (k === 'Enter' || k === ' ' || k.length === 1) start(); return }
    if (phase.value === 'over') {
      if (k === 'Enter') commit()
      else if (k === 'Backspace') nameEntry.value = nameEntry.value.slice(0, -1)
      else if (k.length === 1 && /[a-z0-9 ]/i.test(k) && nameEntry.value.length < 12) nameEntry.value += k
    }
  }

  function showFlash(text: string, pts: number, good: boolean) {
    flash.value = { text, pts, good }
    flashClearAt = realClock + 1.1
  }

  // ── per-frame sim (called by the Scene's render loop) ────────────
  function update(delta: number) {
    const dt = Math.min(delta, 1 / 30)
    realClock += dt
    if (flash.value && realClock >= flashClearAt) flash.value = null
    if (phase.value !== 'playing') return

    // integrate every live ball
    const decay = Math.pow(FRICTION, dt)
    let anyMoving = false
    for (const b of balls) {
      if (!b.live) continue
      // friction
      b.vx *= decay; b.vz *= decay
      // clamp speed (never NaN / runaway)
      const sp = Math.hypot(b.vx, b.vz)
      if (sp > MAX_SPEED) { const k = MAX_SPEED / sp; b.vx *= k; b.vz *= k }
      // stop threshold
      if (sp < STOP_SPEED) { b.vx = 0; b.vz = 0 }
      // move
      b.x += b.vx * dt
      b.z += b.vz * dt
      railBounce(b)
      if (b.vx !== 0 || b.vz !== 0) anyMoving = true
    }

    // ball-ball collisions (equal mass, elastic along the normal)
    resolveCollisions()

    // pockets
    checkPockets()

    // settle → resolve the shot's outcome once everything is at rest
    if (!settled.value && !anyMoving) {
      settled.value = true
      resolveShot()
    }
  }

  function railBounce(b: Ball) {
    if (b.x < TABLE_MINX + BALL_R) { b.x = TABLE_MINX + BALL_R; b.vx = Math.abs(b.vx) * RESTITUTION; rail() }
    else if (b.x > TABLE_MAXX - BALL_R) { b.x = TABLE_MAXX - BALL_R; b.vx = -Math.abs(b.vx) * RESTITUTION; rail() }
    if (b.z < TABLE_MINZ + BALL_R) { b.z = TABLE_MINZ + BALL_R; b.vz = Math.abs(b.vz) * RESTITUTION; rail() }
    else if (b.z > TABLE_MAXZ - BALL_R) { b.z = TABLE_MAXZ - BALL_R; b.vz = -Math.abs(b.vz) * RESTITUTION; rail() }
  }
  function rail() { if (realClock - lastRail > 0.04) { sfx.play('clank'); lastRail = realClock } }
  let lastRail = 0
  let lastHit = 0

  function resolveCollisions() {
    const live = balls.filter(b => b.live)
    const minDist = BALL_R * 2
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i], b = live[j]
        if (!a || !b) continue
        let nx = b.x - a.x, nz = b.z - a.z
        let dist = Math.hypot(nx, nz)
        if (dist >= minDist || dist === 0) {
          if (dist === 0) { nx = 0.001; nz = 0; dist = 0.001 } else continue
        }
        // normalise
        nx /= dist; nz /= dist
        // separate (push apart so they no longer overlap)
        const overlap = (minDist - dist) / 2
        a.x -= nx * overlap; a.z -= nz * overlap
        b.x += nx * overlap; b.z += nz * overlap
        // relative velocity along normal
        const rvx = b.vx - a.vx, rvz = b.vz - a.vz
        const vn = rvx * nx + rvz * nz
        if (vn > 0) continue // already separating
        // equal-mass elastic: exchange the normal component
        const imp = vn
        a.vx += imp * nx; a.vz += imp * nz
        b.vx -= imp * nx; b.vz -= imp * nz
        if (Math.abs(vn) > 1.2 && realClock - lastHit > 0.03) { sfx.play('clank'); lastHit = realClock }
      }
    }
  }

  function checkPockets() {
    for (const b of balls) {
      if (!b.live) continue
      for (const p of POCKETS) {
        if (Math.hypot(b.x - p.x, b.z - p.z) < POCKET_R) { sinkBall(b); break }
      }
    }
  }

  function sinkBall(b: Ball) {
    b.live = false; b.vx = 0; b.vz = 0
    if (b.cue) {
      // SCRATCH
      scratchedThisShot = true
      combo.value = 0
      skill.value = Math.max(0, skill.value - 0.16)
      sfx.play('miss')
      showFlash('scratch!', 0, false)
    } else {
      shotSunkCount += 1
      sunk.value += 1
      combo.value += 1
      const onBeat = shotOnBeat
      const gained = Math.round(BASE_POINTS * multiplier.value * (onBeat ? 2 : 1))
      score.value += gained
      best.value = Math.max(best.value, score.value)
      skill.value = Math.min(1, skill.value + 0.06)
      sfx.play(onBeat ? 'swish' : 'bucket')
      if (onBeat) sfx.play('onbeat')
      showFlash(onBeat ? 'on beat!' : 'sink!', gained, true)
    }
  }

  /** Called once all balls rest after a strike: respawn cue if scratched,
   *  refund a shot for making, re-rack if the table is clear, end if out. */
  function resolveShot() {
    if (scratchedThisShot) {
      // respawn cue at the head spot (or nearest clear-ish point)
      const cue = balls.find(b => b.cue)
      if (cue) { cue.live = true; cue.x = CUE_SPOT.x; cue.z = CUE_SPOT.z; cue.vx = 0; cue.vz = 0 }
      else spawnCue()
    }
    if (shotSunkCount > 0 && !scratchedThisShot) {
      // reward making: refund a shot to keep a hot run going
      shotsLeft.value += 1
    }
    if (level.value > prevLevel) { sfx.play('levelup'); prevLevel = level.value }

    if (objectsLeft.value === 0) {
      // ran the table → escalating re-rack
      skill.value = Math.min(1, skill.value + 0.1)
      sfx.play('levelup')
      showFlash('re-rack!', 0, true)
      rack()
    }

    if (shotsLeft.value <= 0) endRun()
  }

  function endRun() {
    phase.value = 'over'
    pendingScore.value = score.value
    nameEntry.value = lastName()
    aiming.value = false; power.value = 0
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
    phase, balls, score, combo, best, shotsLeft, sunk, skill, settled,
    aiming, power, aimDir, flash, board, nameEntry, pendingScore,
    multiplier, level, madeBoard, objectsLeft,
    start, key, aimStart, aimMove, aimEnd, aimCancel, strike, update, commit, refresh,
  }
})
