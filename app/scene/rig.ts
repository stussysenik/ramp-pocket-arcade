/**
 * rig.ts — the arcade's shared 2.5D lens + house-style helpers, ported from the
 * Svelte original. A low FOV flattens perspective so depth reads as stacked
 * parallax (a poster diorama you look *across*), not a deep hall — pocket-arcade
 * legibility with just enough dimension to feel premium. Every game frames its
 * world through this same lens so they read as siblings.
 */
import * as THREE from 'three'

export const RIG = {
  /** Flattened lens — the 2.5D tell. */
  fov: 34,
  sky: '#dfeaff',
  fog: '#e7f0ff',
} as const

let cachedGradient: THREE.DataTexture | null = null

/** A 4-step cel ramp for MeshToonMaterial — flat, poster-paint shading. */
export function toonGradient(): THREE.DataTexture {
  if (cachedGradient) return cachedGradient
  const steps = new Uint8Array([90, 160, 215, 255])
  const tex = new THREE.DataTexture(steps, steps.length, 1, THREE.RedFormat)
  tex.minFilter = THREE.NearestFilter
  tex.magFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  cachedGradient = tex
  return tex
}

export interface Vec3 { x: number; y: number; z: number }

/** Critically-damped, frame-rate-independent approach toward a goal. */
export function approach(current: number, goal: number, lambda: number, dt: number): number {
  return current + (goal - current) * (1 - Math.exp(-lambda * dt))
}

/** Clamp a frame delta so a stutter can't teleport the sim. */
export function frameDt(delta: number): number {
  return Math.min(delta, 1 / 20)
}

export interface Shot { pos: Vec3; target: Vec3; fov: number; shake?: number; clock?: number }
export interface CameraFrame { pos: Vec3; target: Vec3; fov: number; roll: Vec3 }

/**
 * Stateful camera director — authored once, every game frames the same way:
 * damp toward a position, look at a focus, ease the lens, kick on impact.
 * Engine-agnostic: pure {x,y,z} numbers, no three import needed at call sites.
 */
export class CameraDirector {
  private pos: Vec3
  private fov: number
  private readonly roll: Vec3 = { x: 0, y: 0, z: 0 }

  constructor(
    private readonly cfg: {
      posLambda: Vec3
      fovLambda: number
      shake?: { x?: { amp: number; freq: number; phase?: number }; y?: { amp: number; freq: number; phase?: number }; z?: { amp: number; freq: number; phase?: number } }
    },
    start: { pos: Vec3; fov: number },
  ) {
    this.pos = { ...start.pos }
    this.fov = start.fov
  }

  step(shot: Shot, dt: number): CameraFrame {
    const L = this.cfg.posLambda
    this.pos.x = approach(this.pos.x, shot.pos.x, L.x, dt)
    this.pos.y = approach(this.pos.y, shot.pos.y, L.y, dt)
    this.pos.z = approach(this.pos.z, shot.pos.z, L.z, dt)
    this.fov = approach(this.fov, shot.fov, this.cfg.fovLambda, dt)

    this.roll.x = this.roll.y = this.roll.z = 0
    const s = shot.shake ?? 0
    const sp = this.cfg.shake
    if (s > 0.001 && sp) {
      const k = s * s
      const t = shot.clock ?? 0
      if (sp.x) this.roll.x = Math.sin(t * sp.x.freq + (sp.x.phase ?? 0)) * k * sp.x.amp
      if (sp.y) this.roll.y = Math.sin(t * sp.y.freq + (sp.y.phase ?? 0)) * k * sp.y.amp
      if (sp.z) this.roll.z = Math.sin(t * sp.z.freq + (sp.z.phase ?? 0)) * k * sp.z.amp
    }
    return { pos: this.pos, target: shot.target, fov: this.fov, roll: this.roll }
  }
}
