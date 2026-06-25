/**
 * useSfx.ts — the arcade's sound, synthesised (no audio files), ported from the
 * Svelte original. Every cue is WebAudio oscillators + envelopes, so the arcade
 * is dependency-free, loads instantly, and always plays (even offline). A 4/4
 * transport drives a visual beat + an on-beat reward window. `muted` and
 * `beatTick` are Vue refs so the always-visible sound button and Huds react.
 */
import { ref } from 'vue'

export type Cue =
  | 'tap' | 'start' | 'flick' | 'bucket' | 'swish'
  | 'clank' | 'miss' | 'levelup' | 'onbeat' | 'over'

const MUTE_KEY = 'rpa.muted.v1'

function loadMuted(): boolean {
  if (typeof localStorage === 'undefined') return false
  return localStorage.getItem(MUTE_KEY) === '1'
}

class Sfx {
  muted = ref(loadMuted())
  /** bumps on every quarter beat so the HUD can pulse in time. */
  beatTick = ref(0)

  private ctx: AudioContext | null = null
  private master: GainNode | null = null

  private ready(): AudioContext | null {
    if (typeof window === 'undefined') return null
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AC) return null
      this.ctx = new AC()
      this.master = this.ctx.createGain()
      this.master.gain.value = 0.42
      this.master.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
    return this.ctx
  }

  toggle() {
    this.muted.value = !this.muted.value
    try { localStorage.setItem(MUTE_KEY, this.muted.value ? '1' : '0') } catch { /* non-fatal */ }
    if (!this.muted.value) this.play('tap')
  }

  // ── the beat ───────────────────────────────────────────────────────────
  private readonly bpm = 112
  private readonly beatLen = 60 / 112
  private playing = false
  private nextStepTime = 0
  private step = 0
  private anchor = 0
  private schedTimer: ReturnType<typeof setTimeout> | null = null

  startBeat() {
    const ctx = this.ready()
    if (!ctx || this.playing) return
    this.playing = true
    this.step = 0
    this.nextStepTime = ctx.currentTime + 0.08
    this.anchor = this.nextStepTime
    this.scheduler()
  }

  stopBeat() {
    this.playing = false
    if (this.schedTimer) { clearTimeout(this.schedTimer); this.schedTimer = null }
  }

  private scheduler() {
    if (!this.playing || !this.ctx) return
    const stepLen = this.beatLen / 4
    while (this.nextStepTime < this.ctx.currentTime + 0.12) {
      if (!this.muted.value) this.scheduleStep(this.step, this.nextStepTime)
      if (this.step % 4 === 0) {
        const ms = Math.max(0, (this.nextStepTime - this.ctx.currentTime) * 1000)
        setTimeout(() => { this.beatTick.value++ }, ms)
      }
      this.nextStepTime += stepLen
      this.step = (this.step + 1) % 16
    }
    this.schedTimer = setTimeout(() => this.scheduler(), 25)
  }

  private scheduleStep(step: number, t: number) {
    if (step % 8 === 0) this.kick(t)
    if (step === 4 || step === 12) this.snare(t)
    if (step % 2 === 0) this.hat(t, step % 4 === 0 ? 0.04 : 0.025)
  }

  private kick(t: number) { this.tone(150, t, 0.13, { type: 'sine', gain: 0.34, glideTo: 48 }) }
  private snare(t: number) { this.noise(t, 0.12, 1900, 0.7, 0.07); this.tone(220, t, 0.08, { type: 'triangle', gain: 0.08 }) }
  private hat(t: number, gain: number) { this.noise(t, 0.03, 9000, 2.0, gain) }

  private beatPhase(): number {
    if (!this.ctx || !this.playing) return this.beatLen
    const p = (this.ctx.currentTime - this.anchor) % this.beatLen
    return p < 0 ? p + this.beatLen : p
  }

  /** Did the player act on the beat? `window` is the forgiveness each side (s). */
  onBeat(window = 0.13): boolean {
    const p = this.beatPhase()
    return Math.min(p, this.beatLen - p) <= window
  }

  // ── voices ───────────────────────────────────────────────────────────
  private tone(freq: number, when: number, dur: number, opts: { type?: OscillatorType; gain?: number; glideTo?: number; attack?: number } = {}) {
    const ctx = this.ctx!
    const { type = 'sine', gain = 0.3, glideTo, attack = 0.006 } = opts
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, when)
    if (glideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, glideTo), when + dur)
    g.gain.setValueAtTime(0.0001, when)
    g.gain.exponentialRampToValueAtTime(gain, when + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur)
    osc.connect(g); g.connect(this.master!)
    osc.start(when); osc.stop(when + dur + 0.02)
  }

  private noise(when: number, dur: number, freq: number, q: number, gain: number) {
    const ctx = this.ctx!
    const n = Math.floor(ctx.sampleRate * dur)
    const buf = ctx.createBuffer(1, n, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n)
    const src = ctx.createBufferSource()
    src.buffer = buf
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q
    const g = ctx.createGain(); g.gain.value = gain
    src.connect(bp); bp.connect(g); g.connect(this.master!)
    src.start(when)
  }

  private arp(freqs: number[], when: number, step: number, dur: number, type: OscillatorType, gain: number) {
    freqs.forEach((f, i) => this.tone(f, when + i * step, dur, { type, gain }))
  }

  play(cue: Cue) {
    if (this.muted.value) return
    const ctx = this.ready()
    if (!ctx || !this.master) return
    const t = ctx.currentTime + 0.001
    switch (cue) {
      case 'tap': this.tone(660, t, 0.07, { type: 'triangle', gain: 0.18 }); break
      case 'start': this.arp([523, 784], t, 0.08, 0.16, 'triangle', 0.22); break
      case 'flick': this.tone(240, t, 0.13, { type: 'sawtooth', gain: 0.12, glideTo: 520 }); this.noise(t, 0.1, 1400, 1.2, 0.05); break
      case 'bucket': this.tone(520, t, 0.1, { type: 'sine', gain: 0.28 }); this.tone(780, t + 0.05, 0.12, { type: 'sine', gain: 0.24 }); this.noise(t + 0.02, 0.16, 5200, 1.4, 0.06); break
      case 'swish': this.arp([659, 880, 1175], t, 0.055, 0.16, 'triangle', 0.26); this.noise(t + 0.02, 0.22, 6000, 1.0, 0.1); break
      case 'clank': this.tone(1300, t, 0.06, { type: 'square', gain: 0.12 }); this.tone(1340, t + 0.005, 0.05, { type: 'square', gain: 0.1 }); break
      case 'miss': this.tone(300, t, 0.18, { type: 'sine', gain: 0.12, glideTo: 170 }); break
      case 'levelup': this.arp([523, 659, 784, 1046], t, 0.06, 0.2, 'triangle', 0.24); break
      case 'onbeat': this.tone(1568, t, 0.16, { type: 'triangle', gain: 0.26 }); this.tone(2349, t + 0.005, 0.12, { type: 'sine', gain: 0.14 }); break
      case 'over': this.arp([659, 523, 392], t, 0.12, 0.26, 'sine', 0.2); break
    }
  }
}

// One shared instance across the whole app (persists with the canvas).
const sfx = new Sfx()
export function useSfx() { return sfx }
