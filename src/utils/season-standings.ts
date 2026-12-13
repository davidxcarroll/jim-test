/**
 * Pure season-standings math for the Stats page: combine week recaps into
 * per-user season totals and assign tie-aware ranks.
 */

export type StandingsRecapStat = {
  userId: string
  correct: number
  total: number
  isTopScore?: boolean
}

export type StandingsRecap<S extends StandingsRecapStat = StandingsRecapStat> = {
  weekId: string
  userStats?: S[]
}

export type StandingsUser = {
  id: string
  displayName: string
}

export type SeasonStanding = {
  userId: string
  userName: string
  totalCorrect: number
  totalGames: number
  /** Percent with one decimal place, e.g. 66.7. */
  overallPercentage: number
  weeksWon: number
  weeksPlayed: number
  weekIdsPresent: string[]
}

const POSTSEASON_ORDER: Record<string, number> = {
  'wild-card': 1,
  divisional: 2,
  conference: 3,
  'super-bowl': 4,
}

/** "2025_week-01" and "2025_week-1" are the same week. Other ids are returned as-is. */
export function canonicalWeekId(weekId: string): string {
  const [seasonStr = '', weekStr] = (weekId || '_').split('_')
  if (!weekStr) return weekId
  if (weekStr.startsWith('week-')) {
    const n = parseInt(weekStr.replace('week-', ''), 10)
    if (!Number.isNaN(n) && n >= 1 && n <= 18) return `${seasonStr}_week-${n}`
  }
  return weekId
}

/** Order key: preseason, then regular weeks 1-18, then postseason rounds. */
export function weekSortKey(weekId: string): number {
  const [, weekStr] = (weekId || '_').split('_')
  if (weekStr?.startsWith('preseason-')) {
    return -100 + parseInt(weekStr.replace('preseason-', ''), 10)
  }
  if (weekStr?.startsWith('week-')) return parseInt(weekStr.replace('week-', ''), 10)
  for (const k of ['super-bowl', 'conference', 'divisional', 'wild-card']) {
    if (weekStr === k || weekStr?.startsWith(k + '-')) return 100 + (POSTSEASON_ORDER[k] ?? 0)
  }
  return 0
}

/**
 * Keep one recap per week (legacy duplicates like week-01 vs week-1), preferring
 * the one with the most users, and return them in season order.
 */
export function dedupeAndSortWeekRecaps<R extends StandingsRecap<any>>(recaps: R[]): R[] {
  const byWeek = new Map<string, R>()
  recaps.forEach((recap) => {
    const key = canonicalWeekId(recap.weekId)
    const existing = byWeek.get(key)
    if (!existing || (recap.userStats?.length ?? 0) > (existing.userStats?.length ?? 0)) {
      byWeek.set(key, recap)
    }
  })
  return Array.from(byWeek.values()).sort((a, b) => weekSortKey(a.weekId) - weekSortKey(b.weekId))
}

/**
 * Sum each user's recaps into season totals. A recap row only counts when
 * `hasPickDoc(userId, weekId)` is true, which drops phantom 0/N rows for users
 * who never picked that week. Users with no counted weeks are left out.
 * Sorted by total correct, most first.
 */
export function aggregateSeasonStandings(
  recaps: StandingsRecap[],
  users: StandingsUser[],
  hasPickDoc: (userId: string, weekId: string) => boolean
): SeasonStanding[] {
  const byUser = new Map<string, SeasonStanding>()
  users.forEach((user) => {
    byUser.set(user.id, {
      userId: user.id,
      userName: user.displayName,
      totalCorrect: 0,
      totalGames: 0,
      overallPercentage: 0,
      weeksWon: 0,
      weeksPlayed: 0,
      weekIdsPresent: [],
    })
  })

  recaps.forEach((recap) => {
    recap.userStats?.forEach((stat) => {
      const standing = byUser.get(stat.userId)
      if (!standing) return
      if (!hasPickDoc(stat.userId, recap.weekId)) return
      standing.totalCorrect += stat.correct
      standing.totalGames += stat.total
      standing.weeksPlayed++
      standing.weekIdsPresent.push(recap.weekId)
      if (stat.isTopScore) standing.weeksWon++
    })
  })

  byUser.forEach((standing) => {
    if (standing.totalGames > 0) {
      standing.overallPercentage = Math.round((standing.totalCorrect / standing.totalGames) * 1000) / 10
    }
  })

  return Array.from(byUser.values())
    .filter((s) => s.weeksPlayed > 0)
    .sort((a, b) => b.totalCorrect - a.totalCorrect)
}

/**
 * Competition ranking ("1, 2, 2, 4") over a list already sorted by
 * totalCorrect, most first.
 */
export function rankStandings<T extends { totalCorrect: number }>(
  sorted: T[]
): Array<T & { rank: number }> {
  let rank = 1
  return sorted.map((s, i) => {
    if (i > 0 && s.totalCorrect !== sorted[i - 1].totalCorrect) rank = i + 1
    return { ...s, rank }
  })
}
