/**
 * registry.ts — THE SPINE.
 *
 * A game is three concerns in three files:
 *   • Scene  → a TresJS component mounted inside the shared persistent <TresCanvas> (the 3D world)
 *   • Hud    → a Vue DOM component rendered by the page (the overlay/UI)
 *   • store  → a Pinia store (auto-imported as use<Id>Store) — the reactive brain
 *
 * The shell is a thin router over this list. Adding a game is purely additive:
 * register it here and it appears in the picker, gets a route, and a leaderboard
 * namespace — without touching any other game. Scene/Hud are lazy imports so the
 * picker stays three-free and each game's heavy 3D code is its own chunk.
 *
 * This file is the proof of the thesis: Nuxt and Tres make you focus on
 * different things — DOM lives in Hud, the world lives in Scene.
 */
import type { Component } from 'vue'

export type GameStatus = 'live' | 'locked'
export type Loader = () => Promise<{ default: Component }>

export interface GameDef {
  /** Stable id — also the route slug and the leaderboard namespace ([a-z0-9-]{1,16}). */
  id: string
  /** Picker tile title / marquee name. */
  label: string
  /** The Ramp product this event winks at. */
  product: string
  /** One-line hook under the title. */
  tag: string
  /** Single glyph for instant recognition in the tile chip. */
  glyph: string
  /** Signature colour — drives the whole game's chrome via --accent. */
  accent: string
  /** Readable ink colour on the accent. */
  ink: string
  /** The CS primitive this game makes playable (the thesis annotation). */
  primitive: string
  /** live = playable; locked = visible in the lineup but not yet selectable. */
  status: GameStatus
  /** Lazy 3D scene, mounted inside the shared canvas. Required for `live`. */
  Scene?: Loader
  /** Lazy DOM overlay. Required for `live`. */
  Hud?: Loader
}

/** The roster — order here is the order on the home marquee.
 *  One coherent OKLCH-ish accent family so the lineup reads as a designed set. */
export const GAMES: GameDef[] = [
  {
    id: 'skate',
    label: 'Ramp Skate',
    product: 'time is money',
    tag: 'ride the pipe · land the trick on the beat',
    glyph: '🛹',
    accent: '#d6fb51',
    ink: '#14131a',
    primitive: 'timing · completion',
    status: 'live',
    Scene: () => import('./skate/Scene.vue'),
    Hud: () => import('./skate/Hud.vue'),
  },
  {
    id: 'hoops',
    label: 'Ramp Hoops',
    product: 'ramp bill pay',
    tag: 'flick the shot · drain the net · clutch the buzzer',
    glyph: '🏀',
    accent: '#f58426',
    ink: '#14131a',
    primitive: 'probability · power',
    status: 'live',
    Scene: () => import('./hoops/Scene.vue'),
    Hud: () => import('./hoops/Hud.vue'),
  },
  {
    id: 'billiards',
    label: 'Ramp Billiards',
    product: 'ramp treasury',
    tag: 'line the angle · sink the run · manage the risk',
    glyph: '🎱',
    accent: '#34d399',
    ink: '#06231a',
    primitive: 'geometry · risk',
    status: 'live',
    Scene: () => import('./billiards/Scene.vue'),
    Hud: () => import('./billiards/Hud.vue'),
  },
  {
    id: 'soccer',
    label: 'Ramp Soccer',
    product: 'ramp travel',
    tag: 'bend the path · beat the keeper',
    glyph: '⚽',
    accent: '#5b8cff',
    ink: '#08122e',
    primitive: 'pathing · curve',
    status: 'live',
    Scene: () => import('./soccer/Scene.vue'),
    Hud: () => import('./soccer/Hud.vue'),
  },
  {
    id: 'pingpong',
    label: 'Ramp Ping-Pong',
    product: 'ramp expense',
    tag: 'rally the rhythm · never miss the beat',
    glyph: '🏓',
    accent: '#ff5d9e',
    ink: '#2e0820',
    primitive: 'rhythm · reflex',
    status: 'live',
    Scene: () => import('./pingpong/Scene.vue'),
    Hud: () => import('./pingpong/Hud.vue'),
  },
]

export const GAME_IDS = GAMES.map(g => g.id)
export const liveGames = () => GAMES.filter(g => g.status === 'live')
export const getGame = (id?: string | string[]): GameDef | undefined =>
  GAMES.find(g => g.id === (Array.isArray(id) ? id[0] : id))
export const isPlayable = (id?: string | string[]): boolean => getGame(id)?.status === 'live'
