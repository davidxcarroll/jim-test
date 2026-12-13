import { doc, getDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { countLoneWolfPicks } from '@/utils/lone-wolf'
import { isGameFinished, markTopScores, percentageOf, scoreUserWeek, WeekPicks } from '@/utils/week-scoring'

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
  const finished = games.filter(isGameFinished)
  if (games.length === 0 || finished.length !== games.length) return null

  const picksByUser: Record<string, WeekPicks> = {}
  const results = await Promise.all(
    userIds.map(async (userId): Promise<FinishedWeekUserStat | null> => {
      const pickDoc = await getDoc(doc(firestore, 'users', userId, 'picks', weekId))
      if (!pickDoc.exists()) return null
      const { correct, total, gamesWithPicks, underdogPicks, underdogCorrect } = scoreUserWeek(
        finished,
        pickDoc.data() as WeekPicks
      )
      if (gamesWithPicks === 0) return null
      picksByUser[userId] = pickDoc.data() as WeekPicks
      return {
        userId,
        correct,
        total,
        percentage: percentageOf(correct, total),
        underdogPicks,
        underdogCorrect,
        loneWolfCorrect: 0,
        isTopScore: false,
      }
    })
  )

  const stats = markTopScores(results.filter((s): s is FinishedWeekUserStat => s !== null))
  const loneWolfByUser = countLoneWolfPicks(finished, picksByUser)
  stats.forEach((s) => {
    s.loneWolfCorrect = loneWolfByUser[s.userId] ?? 0
  })
  return stats
}
