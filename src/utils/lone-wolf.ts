type PickMap = Record<string, { pickedTeam?: string } | undefined>

interface ScoredGame {
  id: string | number
  status?: string
  homeScore?: number | string | null
  awayScore?: number | string | null
}

/**
 * Lone Wolf: a game where exactly one person picked the winner.
 *
 * Returns, per user, how many finished games in the week they were the only
 * one to get right. Ties and games without valid scores have no winner and
 * are skipped. Only the users passed in are compared, so callers should pass
 * everyone who picked that week.
 */
export function countLoneWolfPicks(
  games: ScoredGame[],
  picksByUser: Record<string, PickMap>
): Record<string, number> {
  const counts: Record<string, number> = {}
  const userIds = Object.keys(picksByUser)

  for (const game of games) {
    if (game.status !== 'final' && game.status !== 'post') continue
    const homeScore = game.homeScore != null ? Number(game.homeScore) : NaN
    const awayScore = game.awayScore != null ? Number(game.awayScore) : NaN
    if (Number.isNaN(homeScore) || Number.isNaN(awayScore) || homeScore === awayScore) continue
    const winner = homeScore > awayScore ? 'home' : 'away'

    const key = String(game.id)
    const correctPickers = userIds.filter((userId) => {
      const picks = picksByUser[userId]
      const pick = picks?.[key]?.pickedTeam ?? picks?.[String(Number(game.id))]?.pickedTeam
      return pick === winner
    })
    if (correctPickers.length === 1) {
      const [userId] = correctPickers
      counts[userId] = (counts[userId] ?? 0) + 1
    }
  }

  return counts
}
