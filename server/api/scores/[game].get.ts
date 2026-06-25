export default defineEventHandler(async (event) => {
  const game = getRouterParam(event, 'game') ?? ''
  return await getBoard(game)
})
