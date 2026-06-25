/**
 * halfpipe.ts — the ramp geometry, expressed twice from one cross-section:
 * surfacePoint() places the skater/trail (pure math), buildRampGeometry() builds
 * the visible solid. Ported verbatim from the Svelte original.
 */
import * as THREE from 'three'

export const R = 7
export const FLAT_HALF = 6
export const WIDTH = 20
export const LIP_X = FLAT_HALF + R
export const LIP_Y = R
const HALF_ARC = FLAT_HALF + (R * Math.PI) / 2

export interface SurfaceSample { x: number; y: number; slope: number }

/** Map ride parameter p ∈ [-1,1] (0 = centre, ±1 = lips) to a surface point. */
export function surfacePoint(p: number): SurfaceSample {
  const arc = p * HALF_ARC
  const sign = Math.sign(arc) || 1
  const a = Math.abs(arc)
  if (a <= FLAT_HALF) return { x: arc, y: 0, slope: 0 }
  const ang = (a - FLAT_HALF) / R
  return { x: sign * (FLAT_HALF + R * Math.sin(ang)), y: R * (1 - Math.cos(ang)), slope: sign * ang }
}

export function buildRampGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  const deck = 1.4
  const floor = -3
  const N = 60
  for (let i = 0; i <= N; i++) {
    const p = -1 + (2 * i) / N
    const s = surfacePoint(p)
    if (i === 0) shape.moveTo(s.x, s.y)
    else shape.lineTo(s.x, s.y)
  }
  shape.lineTo(LIP_X + deck, LIP_Y)
  shape.lineTo(LIP_X + deck, floor)
  shape.lineTo(-(LIP_X + deck), floor)
  shape.lineTo(-(LIP_X + deck), LIP_Y)
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, { depth: WIDTH, bevelEnabled: false, curveSegments: 24 })
  geo.translate(0, 0, -WIDTH / 2)
  geo.computeVertexNormals()
  return geo
}
