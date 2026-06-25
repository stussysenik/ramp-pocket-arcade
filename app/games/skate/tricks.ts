/**
 * tricks.ts — the trick dictionary. Pure data so the Hud chips, the matcher, and
 * the 3D animation all read one source of truth. Tier drives heat colour; `hero`
 * tricks are the tappable chips. Ported (trimmed to the hero canon) from the
 * Svelte original's 31-trick set.
 */
export interface Trick {
  name: string   // what you type / the chip id
  label: string  // how it reads on the Hud
  points: number // base score before the combo multiplier
  flip: number   // board roll rotations over the air
  spin: number   // body vertical rotations
  shuv: number   // board yaw rotations
  air: number    // seconds of air the animation lasts
  color: string  // accent for flash + trail tint
  tier: 1 | 2 | 3
}

const BLUE = '#1d8fe1'   // tier 1 — glide / control
const ORANGE = '#f58426' // tier 2 — pop / rising energy
const FLAME = '#ff5a1f'  // tier 3 — peak burn

export const TRICKS: Trick[] = [
  { name: 'ollie',    label: 'Ollie',    points: 100, flip: 0, spin: 0,   shuv: 0,  air: 0.6, color: BLUE,   tier: 1 },
  { name: 'shuvit',   label: 'Shuv-it',  points: 220, flip: 0, spin: 0,   shuv: 1,  air: 0.7, color: BLUE,   tier: 1 },
  { name: 'fs180',    label: 'FS 180',   points: 280, flip: 0, spin: 0.5, shuv: 0,  air: 0.7, color: BLUE,   tier: 1 },
  { name: 'kickflip', label: 'Kickflip', points: 420, flip: 1, spin: 0,   shuv: 0,  air: 0.8, color: ORANGE, tier: 2 },
  { name: 'heelflip', label: 'Heelflip', points: 440, flip: -1, spin: 0,  shuv: 0,  air: 0.8, color: ORANGE, tier: 2 },
  { name: 'treflip',  label: 'Tre Flip', points: 620, flip: 1, spin: 0,   shuv: 1,  air: 0.9, color: ORANGE, tier: 2 },
  { name: 'bigspin',  label: 'Bigspin',  points: 680, flip: 0, spin: 1,   shuv: 1,  air: 0.9, color: ORANGE, tier: 2 },
  { name: 'laserflip', label: 'Laser Flip', points: 900, flip: -1, spin: 0.5, shuv: -1, air: 1.0, color: FLAME, tier: 3 },
  { name: 'hardflip', label: 'Hardflip', points: 860, flip: 1, spin: 0,   shuv: 0.5, air: 1.0, color: FLAME, tier: 3 },
  { name: '360flip',  label: '360 Flip', points: 1000, flip: 1, spin: 1,  shuv: 1,  air: 1.05, color: FLAME, tier: 3 },
]
