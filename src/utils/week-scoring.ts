import type { Game } from '@/types/nfl'

/**
 * Pure scoring math for a week of picks. Used by the stored week recap
 * (api/week-recap/calculate) and by the live "finished current week" stats,
 * so both always agree on what counts as correct.
 */

export type PickSide = 'home' | 'away'

/** A user's pick doc for one week: gameId -> { pickedTeam }. Other fields are ignored. */
export type WeekPicks = Record<string, { pickedTeam?: string } | undefined>

export type ScoredGame = Pick<Game, 'id' | 'status' | 'homeScore' | 'awayScore' | 'favoriteTeam'>

export type UserWeekScore = {
  correct: number
  /** Finished games with valid scores: the denominator for the week. */
  total: number
  /** Finished games (scored or not) the user picked. */
  gamesWithPicks: number
  /** Picks on the team that wasn't the favorite (only games with a favorite). */
  underdogPicks: number
  underdogCorrect: number
}

export function isGameFinished(game: Pick<Game, 'status'>): boolean {
  return game.status === 'final' || game.status === 'post'
}

function toScore(value: unknown): number | null {
  if (value == null) return null
  const n = Number(value)
  return Number.isNaN(n) ? null : n
}

/** Both scores present and numeric. */
export function hasValidScores(game: Pick<Game, 'homeScore' | 'awayScore'>): boolean {
  return toScore(game.homeScore) != null && toScore(game.awayScore) != null
}

/**
 * Whether a pick was right. The home team wins only on a strictly higher score,
 * so on a tie an "away" pick counts as correct (long-standing app behavior).
 */
export function isPickCorrect(
  pick: string | undefined | null,
  homeScore: number,
  awayScore: number
): boolean {
  const homeWon = homeScore > awayScore
  return (pick === 'home' && homeWon) || (pick === 'away' && !homeWon)
}

/** The underdog side for a game, or null when there's no favorite. */
export function getUnderdogSide(favoriteTeam: Game['favoriteTeam'] | undefined): PickSide | null {
  if (favoriteTeam === 'home') return 'away'
  if (favoriteTeam === 'away') return 'home'
  return null
}

/** Look a pick up by string game id, falling back to the numeric form (Firestore keys vary). */
export function getPickForGame(picks: WeekPicks, gameId: string | number): string | undefined {
  return picks[String(gameId)]?.pickedTeam ?? picks[String(Number(gameId))]?.pickedTeam
}

/**
 * Score one user's picks against a week's games. Unfinished games are ignored;
 * finished games without valid scores count toward gamesWithPicks but not
 * toward correct/total. A missing pick on a scored game counts as wrong.
 */
export function scoreUserWeek(games: ScoredGame[], picks: WeekPicks): UserWeekScore {
  const score: UserWeekScore = {
    correct: 0,
    total: 0,
    gamesWithPicks: 0,
    underdogPicks: 0,
    underdogCorrect: 0,
  }
  for (const game of games) {
    if (!isGameFinished(game)) continue
    const pick = getPickForGame(picks, game.id)
    if (pick) score.gamesWithPicks++

    const homeScore = toScore(game.homeScore)
    const awayScore = toScore(game.awayScore)
    if (homeScore == null || awayScore == null) continue

    score.total++
    const correct = isPickCorrect(pick, homeScore, awayScore)
    if (pick && correct) score.correct++

    const underdog = getUnderdogSide(game.favoriteTeam)
    if (underdog !== null && pick === underdog) {
      score.underdogPicks++
      if (correct) score.underdogCorrect++
    }
  }
  return score
}

export function percentageOf(correct: number, total: number): number {
  return total > 0 ? Math.round((correct / total) * 100) : 0
}

/** Mark everyone tied for the most correct picks (nobody wins a week with 0 correct). */
export function markTopScores<T extends { correct: number }>(
  stats: T[]
): Array<T & { isTopScore: boolean }> {
  const maxCorrect = Math.max(...stats.map((s) => s.correct), 0)
  return stats.map((s) => ({ ...s, isTopScore: maxCorrect > 0 && s.correct === maxCorrect }))
}
