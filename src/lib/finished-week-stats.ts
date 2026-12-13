import { doc, getDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { countLoneWolfPicks } from '@/utils/lone-wolf'

export interface FinishedWeekUserStat {
  userId: string
  correct: number
  total: number
  percentage: number
  underdogPicks: number
  underdogCorrect: number
  loneWolfCorrect: number
  isTopScore: boolean
}

/**
 * Live scores for a week whose games are all final.
 *
 * Stored weekRecaps for the current week are ignored elsewhere to avoid
 * mid-week partials, and the week stays "current" until the ESPN week rolls
 * over on Wednesday. This fills the gap between the last game ending and that
 * rollover, so a finished week counts right away.
 *
 * Returns null if the week has no games or any game isn't final yet.
 * Users with no pick doc for the week, or no picks on finished games, are
 * left out. isTopScore is computed across the users passed in.
 */
export async function getFinishedWeekStats(
  weekId: string,
  startDate: Date,
  endDate: Date,
  userIds: string[]
): Promise<FinishedWeekUserStat[] | null> {
  if (!db) return null
  const firestore = db

  const { espnApi } = await import('@/lib/espn-api')
  const games = await espnApi.getGamesForDateRange(startDate, endDate)
  const finished = games.filter((g) => g.status === 'final' || g.status === 'post')
  if (games.length === 0 || finished.length !== games.length) return null

  const picksByUser: Record<string, Record<string, { pickedTeam?: string } | undefined>> = {}
  const results = await Promise.all(
    userIds.map(async (userId): Promise<FinishedWeekUserStat | null> => {
      const pickDoc = await getDoc(doc(firestore, 'users', userId, 'picks', weekId))
      if (!pickDoc.exists()) return null
      const picks = pickDoc.data() as Record<string, { pickedTeam?: string } | undefined>
      let correct = 0
      let gamesWithPicks = 0
      let underdogPicks = 0
      let underdogCorrect = 0
      for (const game of finished) {
        const pick = picks[String(game.id)]?.pickedTeam ?? picks[String(Number(game.id))]?.pickedTeam
        if (pick) gamesWithPicks++
        const homeScore = Number(game.homeScore) || 0
        const awayScore = Number(game.awayScore) || 0
        const homeWon = homeScore > awayScore
        const pickCorrect = (pick === 'home' && homeWon) || (pick === 'away' && !homeWon)
        if (pick && pickCorrect) correct++
        const favorite = game.favoriteTeam
        const underdog = favorite === 'home' ? 'away' : favorite === 'away' ? 'home' : null
        if (underdog !== null && pick === underdog) {
          underdogPicks++
          if (pickCorrect) underdogCorrect++
        }
      }
      if (gamesWithPicks === 0) return null
      picksByUser[userId] = picks
      const total = finished.length
      return {
        userId,
        correct,
        total,
        percentage: total > 0 ? Math.round((correct / total) * 100) : 0,
        underdogPicks,
        underdogCorrect,
        loneWolfCorrect: 0,
        isTopScore: false,
      }
    })
  )

  const stats = results.filter((s): s is FinishedWeekUserStat => s !== null)
  const maxCorrect = Math.max(...stats.map((s) => s.correct), 0)
  const loneWolfByUser = countLoneWolfPicks(finished, picksByUser)
  stats.forEach((s) => {
    s.loneWolfCorrect = loneWolfByUser[s.userId] ?? 0
    s.isTopScore = s.correct === maxCorrect && maxCorrect > 0
  })
  return stats
}
