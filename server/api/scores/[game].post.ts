export default defineEventHandler(async (event) => {
  const game = getRouterParam(event, 'game') ?? ''
  const body = await readBody<{ name?: string; score?: number }>(event)
  return await addScore(game, body?.name ?? 'anon', Number(body?.score ?? 0))
})
