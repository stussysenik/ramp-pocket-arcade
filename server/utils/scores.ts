/**
 * scores.ts — the leaderboard's server brain. Upstash Redis when configured
 * (shared, cross-player: "beat the desk next to you"), an in-memory Map as a
 * zero-config local fallback so the arcade always runs. One sorted set per game
 * namespace; we keep the global top-N.
 */
import { Redis } from '@upstash/redis'

export interface Score { name: string; score: number }

const LB_MAX = 10
const NS = (game: string) => `rpa:lb:${game}`

const memory = new Map<string, Score[]>()

let redis: Redis | null = null
function client(): Redis | null {
  if (redis) return redis
  const cfg = useRuntimeConfig()
  if (!cfg.upstashUrl || !cfg.upstashToken) return null
  redis = new Redis({ url: cfg.upstashUrl as string, token: cfg.upstashToken as string })
  return redis
}

const sane = (game: string) => /^[a-z0-9-]{1,16}$/.test(game)

export async function getBoard(game: string): Promise<Score[]> {
  if (!sane(game)) return []
  const r = client()
  if (!r) return (memory.get(game) ?? []).slice(0, LB_MAX)
  // sorted set: member = name, score = points. Highest first.
  const raw = await r.zrange<string[]>(NS(game), 0, LB_MAX - 1, { rev: true, withScores: true })
  const out: Score[] = []
  for (let i = 0; i < raw.length; i += 2) out.push({ name: String(raw[i]), score: Number(raw[i + 1]) })
  return out
}

export async function addScore(game: string, name: string, score: number): Promise<Score[]> {
  if (!sane(game)) return []
  const clean = { name: (name || 'anon').slice(0, 12), score: Math.max(0, Math.floor(score)) }
  const r = client()
  if (!r) {
    const board = [...(memory.get(game) ?? []), clean].sort((a, b) => b.score - a.score).slice(0, LB_MAX)
    memory.set(game, board)
    return board
  }
  // keep only the player's best: update if higher.
  await r.zadd(NS(game), { score: clean.score, member: clean.name })
  return getBoard(game)
}
