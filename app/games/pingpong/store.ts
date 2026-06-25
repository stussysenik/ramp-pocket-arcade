/**
 * store.ts — Ramp Ping-Pong's brain (Pinia setup store). A rally timing game:
 * a ball volleys between the PLAYER paddle (near camera, +z) and the OPPONENT
 * (far, -z) over a center net. As the ball approaches the player a TIMING WINDOW
 * opens — TAP (space / pointerdown) right as it reaches the strike band to return
 * it. A clean return scores + builds combo + speeds the rally up; on the musical
 * beat it doubles. Miss (tapped too early, or let it sail past the paddle) and
 * you lose a life. Three lives. The Scene drives the sim; the Hud reads it too.
 */
import { defineStore } from 'pinia'
import { ref, reactive, computed } from 'vue'
import { useSfx } from '~/composables/useSfx'
import { fetchBoard, submitScore, loadLocal, saveLocal, lastName, rememberName, type Score } from '~/games/leaderboard'

const GAME = 'pingpong'

// ── table geometry (arena metres, around origin) ───────────────────────────
export const PLAYER_Z = 8          // near camera (+z)
export const OPP_Z = -7            // far (-z)
export const NET_Z = 0
export const TABLE_HALF_X = 4.4    // ball wanders within ±this in x
export const STRIKE_BAND = 1.5     // how far in front of PLAYER_Z the window is "hot"
export const BOUNCE_H = 1.6        // peak of the ball's gentle y-arc at the net
export const REST_Y = 1.0          // ball height at the paddles

const START_LIVES = 3
const BASE_POINTS = 10
const TIGHT_X = 1.6                // paddle must be within this of ball.x to return
const SERVE_DELAY = 0.6            // pause before a fresh serve
const OPP_DELAY = 0.34            // opponent's reaction pause before sending it back
const SPEED_MIN = 1.0              // seconds-ish factor (lower = faster)
const SPEED_RISE = 0.05            // rally speeds up per successful return
const SPEED_FLOOR = 0.42          // fastest the leg can get
const SKILL_RISE = 0.22
const SKILL_DROP = 0.18
const LB_MAX = 10

export type Phase = 'ready' | 'playing' | 'over'
// 'toPlayer'  : ball travelling toward player, window logic live
// 'toOpp'     : ball travelling toward opponent (just returned)
// 'serveWait' : ball rests on the player's paddle, then opens a leg toward the opponent
// 'oppWait'   : ball rests at the opponent, then opens a leg toward the player
type Leg = 'toPlayer' | 'toOpp' | 'serveWait' | 'oppWait'

export interface BallPose { x: number; y: number; z: number }

export const usePingpongStore = defineStore('pingpong', () => {
  const sfx = useSfx()

  // ── reactive state (returned) ────────────────────────────────────
  const phase = ref<Phase>('ready')
  const ball = reactive<BallPose>({ x: 0, y: REST_Y, z: PLAYER_Z })
  const paddleX = ref(0)            // player paddle x (follows pointer)
  const oppX = ref(0)               // opponent paddle x
  const leg = ref<Leg>('serveWait')
  const score = ref(0)
  const combo = ref(0)
  const best = ref(0)
  const rally = ref(0)              // returns landed this run
  const lives = ref(START_LIVES)
  const skill = ref(0)
  const flash = ref<{ text: string; pts: number; hot: boolean } | null>(null)
  const board = ref<Score[]>(loadLocal(GAME))
  const nameEntry = ref('')
  const pendingScore = ref(0)

  // ── private (non-reactive) loop state ────────────────────────────
  let realClock = 0
  let legT = 0                      // progress through the current leg [0..1]
  let legDur = SPEED_MIN            // seconds for this leg
  let waitUntil = 0                 // realClock time a wait state opens its next leg
  let targetX = 0                   // x the ball is arriving at this leg
  let fromX = 0                     // x the ball departed from this leg
  let oppTargetX = 0                // x the opponent paddle eases toward
  let resolved = false              // did this toPlayer leg already resolve?
  let flashClearAt = 0
  let prevLevel = 1

  // ── derived ──────────────────────────────────────────────────────
  const multiplier = computed(() => Math.max(1, combo.value))
  const level = computed(() => 1 + Math.min(4, Math.floor(skill.value * 5)))
  const madeBoard = computed(() => board.value.length < LB_MAX || pendingScore.value > (board.value[board.value.length - 1]?.score ?? 0))
  // 0..1 fill as the ball approaches the strike band (for the Hud timing ring/bar)
  const approach = computed(() => {
    if (phase.value !== 'playing' || leg.value !== 'toPlayer') return 0
    return Math.max(0, Math.min(1, legT))
  })
  // window is "hot": ball is inside the strike band near the player paddle
  const hot = computed(() => phase.value === 'playing' && leg.value === 'toPlayer' && ball.z >= PLAYER_Z - STRIKE_BAND)
  const lifeList = computed(() => Array.from({ length: START_LIVES }, (_, i) => i < lives.value))

  // ── leaderboard ──────────────────────────────────────────────────
  async function refresh() {
    const remote = await fetchBoard(GAME)
    if (remote) { board.value = remote.slice(0, LB_MAX); saveLocal(GAME, board.value) }
  }
  refresh()

  // ── rally speed (lower legDur = faster) ──────────────────────────
  function legDuration(): number {
    return Math.max(SPEED_FLOOR, SPEED_MIN - rally.value * SPEED_RISE - skill.value * 0.3)
  }

  const spread = () => TABLE_HALF_X * Math.min(1, 0.3 + skill.value)

  // ── start a fresh leg toward the player (the opponent's return) ───
  function sendToPlayer() {
    leg.value = 'toPlayer'
    legT = 0; resolved = false
    legDur = legDuration()
    fromX = ball.x
    targetX = (Math.random() * 2 - 1) * spread()  // where it will arrive at +z
    oppTargetX = ball.x                            // opponent recoils to where it hit
  }

  // ── start a leg toward the opponent (the player's return / a serve) ─
  function sendToOpp() {
    leg.value = 'toOpp'
    legT = 0
    legDur = legDuration()
    fromX = ball.x
    targetX = (Math.random() * 2 - 1) * spread()   // where the opponent will meet it
    oppTargetX = targetX
  }

  // ── ball rests on the player's paddle before the serve ───────────
  function serve() {
    leg.value = 'serveWait'
    ball.z = PLAYER_Z; ball.x = paddleX.value; ball.y = REST_Y
    waitUntil = realClock + SERVE_DELAY
  }

  // ── lifecycle ────────────────────────────────────────────────────
  function start() {
    phase.value = 'playing'
    score.value = 0; combo.value = 0; rally.value = 0
    lives.value = START_LIVES; skill.value = 0
    flash.value = null; prevLevel = 1
    paddleX.value = 0; oppX.value = 0
    ball.x = 0; ball.y = REST_Y; ball.z = PLAYER_Z
    serve()
    sfx.play('start'); sfx.startBeat()
  }

  // ── input: position the paddle (pointer drag) ────────────────────
  /** nx in [-1, 1] across the play area → paddle x. */
  function move(nx: number) {
    paddleX.value = Math.max(-TABLE_HALF_X, Math.min(TABLE_HALF_X, nx * TABLE_HALF_X))
  }

  // ── input: the swing (space / tap) ───────────────────────────────
  function swing() {
    if (phase.value === 'ready') { start(); return }
    if (phase.value !== 'playing') return
    if (leg.value !== 'toPlayer' || resolved) {
      // a swing with nothing to hit: harmless whiff, light tick
      sfx.play('tap')
      return
    }
    const inBand = ball.z >= PLAYER_Z - STRIKE_BAND && ball.z <= PLAYER_Z + 0.6
    const lined = Math.abs(paddleX.value - ball.x) <= TIGHT_X
    if (inBand && lined) returnBall()
    else miss()                 // swung but not in the strike band / not lined up
  }

  function returnBall() {
    resolved = true
    rally.value += 1; combo.value += 1
    const sample = Math.min(1, 0.4 + (Math.min(combo.value, 12) / 12) * 0.6)
    skill.value += (sample - skill.value) * SKILL_RISE

    const onBeat = sfx.onBeat()
    const gained = BASE_POINTS * multiplier.value * (onBeat ? 2 : 1)
    score.value += gained
    best.value = Math.max(best.value, score.value)

    if (level.value > prevLevel) sfx.play('levelup')
    prevLevel = level.value

    sfx.play(onBeat ? 'swish' : 'bucket')
    if (onBeat) sfx.play('onbeat')

    const text = onBeat ? 'on beat!' : combo.value >= 2 ? `rally ×${multiplier.value}` : 'rally!'
    flash.value = { text, pts: gained, hot: onBeat }
    flashClearAt = realClock + 1.0

    sendToOpp()
  }

  function miss() {
    combo.value = 0
    skill.value = Math.max(0, skill.value - SKILL_DROP)
    lives.value -= 1
    sfx.play('miss')
    flash.value = { text: 'miss', pts: 0, hot: false }
    flashClearAt = realClock + 1.0
    resolved = true
    if (lives.value <= 0) { endRun(); return }
    serve()
  }

  // ── per-frame, called from the Scene's render loop ───────────────
  function update(delta: number) {
    const dt = Math.min(delta, 1 / 20)
    realClock += dt
    if (flash.value && realClock >= flashClearAt) flash.value = null

    if (phase.value !== 'playing') return

    // ── wait states: hold the ball, then open the next leg ─────────
    if (leg.value === 'serveWait') {
      ball.x = paddleX.value; ball.z = PLAYER_Z; ball.y = REST_Y
      oppX.value = approachLerp(oppX.value, 0, dt, 4)
      if (realClock >= waitUntil) sendToOpp()
      return
    }
    if (leg.value === 'oppWait') {
      ball.z = OPP_Z; ball.x = targetX; ball.y = REST_Y
      oppX.value = approachLerp(oppX.value, ball.x, dt, 8)
      if (realClock >= waitUntil) sendToPlayer()
      return
    }

    // ── travelling legs ────────────────────────────────────────────
    legT += dt / legDur
    const t = Math.max(0, Math.min(1, legT))

    if (leg.value === 'toPlayer') {
      ball.z = OPP_Z + (PLAYER_Z - OPP_Z) * t
      ball.x = fromX + (targetX - fromX) * t
      ball.y = arcY(ball.z)
      oppX.value = approachLerp(oppX.value, oppTargetX, dt, 6)
      // ball sailed past the paddle without a successful return → miss
      if (!resolved && legT >= 1) { miss(); return }
    } else { // toOpp
      ball.z = PLAYER_Z + (OPP_Z - PLAYER_Z) * t
      ball.x = fromX + (targetX - fromX) * t
      ball.y = arcY(ball.z)
      oppX.value = approachLerp(oppX.value, oppTargetX, dt, 8)
      if (legT >= 1) {
        // opponent meets the ball; pause, then volley it back to the player
        ball.x = targetX; ball.z = OPP_Z; ball.y = REST_Y
        leg.value = 'oppWait'
        waitUntil = realClock + OPP_DELAY
      }
    }
  }

  /** gentle y-arc: peaks at the net (z=0), rests at the paddles. */
  function arcY(z: number): number {
    const span = Math.max(PLAYER_Z, Math.abs(OPP_Z))
    const frac = 1 - Math.min(1, Math.abs(z - NET_Z) / span)  // 1 at net, 0 at paddles
    return REST_Y + Math.sin(frac * Math.PI * 0.5) * BOUNCE_H
  }
  function approachLerp(cur: number, to: number, dt: number, lambda: number): number {
    return cur + (to - cur) * (1 - Math.exp(-lambda * dt))
  }

  function endRun() {
    phase.value = 'over'; pendingScore.value = score.value; nameEntry.value = lastName()
    sfx.stopBeat(); sfx.play('over'); refresh()
  }

  // ── phase-aware key router for ready/over screens ────────────────
  function key(k: string) {
    if (phase.value === 'ready') { if (k === 'Enter' || k === ' ' || k.length === 1) start(); return }
    if (phase.value === 'playing') { if (k === ' ') swing(); return }
    if (k === 'Enter') commit()
    else if (k === 'Backspace') nameEntry.value = nameEntry.value.slice(0, -1)
    else if (k.length === 1 && /[a-z0-9 ]/i.test(k) && nameEntry.value.length < 12) nameEntry.value += k
  }

  function commit() {
    const name = (nameEntry.value.trim() || 'anon').slice(0, 12)
    board.value = [...board.value, { name, score: pendingScore.value }].sort((a, b) => b.score - a.score).slice(0, LB_MAX)
    saveLocal(GAME, board.value); rememberName(name)
    submitScore(GAME, name, pendingScore.value).then(remote => { if (remote) { board.value = remote.slice(0, LB_MAX); saveLocal(GAME, board.value) } })
    phase.value = 'ready'
  }

  return {
    phase, ball, paddleX, oppX, leg, score, combo, best, rally, lives, skill, flash,
    board, nameEntry, pendingScore,
    multiplier, level, madeBoard, approach, hot, lifeList,
    start, key, move, swing, update, commit, refresh,
  }
})
