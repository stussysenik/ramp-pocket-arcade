/**
 * arcade.ts — the shell brain (global, cross-game).
 * Owns sound state and the shared "juice bus" (screen-shake pulses any Hud can fire).
 * Per-game scores live in each game's own store; this one is game-agnostic.
 */
import { defineStore } from 'pinia'

export const useArcadeStore = defineStore('arcade', {
  state: () => ({
    soundOn: true,
    /** bumps to trigger a global screen shake; Huds watch this. */
    shakeTick: 0,
    /** the last game visited, for "continue" affordances. */
    lastGameId: '' as string,
  }),
  actions: {
    toggleSound() {
      this.soundOn = !this.soundOn
    },
    shake() {
      this.shakeTick++
    },
    visit(id: string) {
      this.lastGameId = id
    },
  },
})
