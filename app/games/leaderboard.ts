/**
 * leaderboard.ts — the client side of the per-game board. Talks to the Nitro
 * routes (server/api/scores/[game]); each game passes its own id as the
 * namespace. Always keeps a localStorage cache so the board shows offline and
 * the run-over screen never blanks. Server is authoritative when it answers.
 */
export interface Score { name: string; score: number }

const LB_MAX = 10
const keyFor = (game: string) => `rpa.lb.${game}.v1`
const nameKey = 'rpa.name.v1'

export function loadLocal(game: string): Score[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = JSON.parse(localStorage.getItem(keyFor(game)) ?? '[]')
    if (!Array.isArray(raw)) return []
    return raw
      .filter((e): e is Score => typeof e?.name === 'string' && typeof e?.score === 'number')
      .sort((a, b) => b.score - a.score)
      .slice(0, LB_MAX)
  } catch { return [] }
}

export function saveLocal(game: string, board: Score[]) {
  if (typeof localStorage === 'undefined') return
  try { localStorage.setItem(keyFor(game), JSON.stringify(board.slice(0, LB_MAX))) } catch { /* non-fatal */ }
}

export function lastName(): string {
  if (typeof localStorage === 'undefined') return ''
  return localStorage.getItem(nameKey) ?? ''
}
export function rememberName(name: string) {
  if (typeof localStorage === 'undefined') return
  try { localStorage.setItem(nameKey, name) } catch { /* non-fatal */ }
}

export async function fetchBoard(game: string): Promise<Score[] | null> {
  try {
    const data = await $fetch<Score[]>(`/api/scores/${game}`)
    return Array.isArray(data) ? data.slice(0, LB_MAX) : null
  } catch { return null }
}

export async function submitScore(game: string, name: string, score: number): Promise<Score[] | null> {
  try {
    const data = await $fetch<Score[]>(`/api/scores/${game}`, { method: 'POST', body: { name, score } })
    return Array.isArray(data) ? data.slice(0, LB_MAX) : null
  } catch { return null }
}
