import { QueryClient, queryOptions } from '@tanstack/react-query'
import { collection, getDocs } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { espnApi } from '@/lib/espn-api'
import { tmdbApi } from '@/lib/tmdb-api'
import { getFinishedWeekStats, FinishedWeekUserStat } from '@/lib/finished-week-stats'
import { getWeekKey, normalizeRoundName } from '@/utils/date-helpers'
import { isHiddenUser } from '@/utils/hidden-user'
import { PHIL_USER, isPhil } from '@/utils/phil-user'
import { getTeamByAbbreviation } from '@/utils/team-utils'
import { getActiveSuperBowlSeasonYear, getSuperBowlPickForSeason } from '@/utils/super-bowl-picks'
import { Team } from '@/types/nfl'

/**
 * Data for the user stats modal, as React Query queries.
 *
 * Every modal reads the same shared season data (all user docs + all week
 * recaps, plus the current week once its games are final); only the picks
 * collection is per user. Fetching those in parallel and caching them means
 * the first modal costs ~2 round trips and later ones (or prev/next) are
 * served from cache.
 */

export interface CurrentWeekInfo {
  week: number
  season: number
  weekType: 'preseason' | 'regular' | 'postseason' | 'pro-bowl'
  startDate: Date
  endDate: Date
  label?: string
}

export interface UserStats {
  overall: { correct: number; total: number; percentage: number }
  weekly: Array<{ week: string; correct: number; total: number; percentage: number; isTopScore: boolean }>
  movies: string[]
  moviePositions: number[]
  movieData?: Array<{ title: string; tmdbId?: number; posterPath?: string }>
}

export interface UserStatsResult {
  stats: UserStats
  superBowlTeam: Team | null
  overallRank: number | null
}

export interface MoviePoster {
  title: string
  posterUrl: string
  position: number
}

interface RecapStat {
  userId: string
  correct: number
  total: number
  isTopScore: boolean
}

interface SharedSeasonData {
  usersById: Record<string, any>
  /** Users who appear on leaderboards: have a display name and aren't hidden. */
  eligibleIds: string[]
  /** This season's week recaps, keyed by doc id (e.g. "2025_week-3"). */
  recapsById: Record<string, RecapStat[]>
}

interface ProcessedMovie {
  title: string
  position: number
  tmdbId?: number
  posterPath?: string
}

// Fresh for a minute (prev/next and reopening are instant); after that the
// cached data still shows immediately while it refetches in the background.
const STALE_MS = 60 * 1000

export const currentWeekId = (weekInfo: CurrentWeekInfo) =>
  `${weekInfo.season}_${getWeekKey(weekInfo.weekType, weekInfo.week, weekInfo.label)}`

const countsInStats = (weekInfo: CurrentWeekInfo) =>
  weekInfo.weekType === 'regular' || weekInfo.weekType === 'postseason'

// ---------------------------------------------------------------------------
// Shared season data
// ---------------------------------------------------------------------------

export const sharedSeasonQuery = (season: number) =>
  queryOptions({
    queryKey: ['userStats', 'shared', season],
    staleTime: STALE_MS,
    queryFn: async (): Promise<SharedSeasonData> => {
      if (!db) throw new Error('Firebase not initialized')
      const [usersSnap, recapsSnap] = await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'weekRecaps')),
      ])
      const usersById: Record<string, any> = {}
      const eligibleIds: string[] = []
      usersSnap.docs.forEach((d) => {
        const data = d.data()
        usersById[d.id] = data
        if (data.displayName && !isHiddenUser(data)) eligibleIds.push(d.id)
      })
      const recapsById: Record<string, RecapStat[]> = {}
      recapsSnap.docs.forEach((d) => {
        if (parseInt(d.id.split('_')[0], 10) !== season) return
        recapsById[d.id] = d.data().userStats || []
      })
      return { usersById, eligibleIds, recapsById }
    },
  })

/**
 * Current week's scores for everyone, once every game is final (null until
 * then, or when the week doesn't count toward stats).
 */
export const liveWeekQuery = (qc: QueryClient, weekInfo: CurrentWeekInfo) =>
  queryOptions({
    queryKey: ['userStats', 'liveWeek', currentWeekId(weekInfo)],
    staleTime: STALE_MS,
    queryFn: async (): Promise<FinishedWeekUserStat[] | null> => {
      if (!countsInStats(weekInfo)) return null
      try {
        const shared = await qc.ensureQueryData(sharedSeasonQuery(weekInfo.season))
        const userIds = Array.from(new Set([...Object.keys(shared.usersById), PHIL_USER.id]))
        return await getFinishedWeekStats(currentWeekId(weekInfo), weekInfo.startDate, weekInfo.endDate, userIds)
      } catch (err) {
        console.error('Error loading finished current week:', err)
        return null
      }
    },
  })

// ---------------------------------------------------------------------------
// Per-user stats
// ---------------------------------------------------------------------------

export const userStatsQuery = (qc: QueryClient, userId: string, maybeWeekInfo: CurrentWeekInfo | null) =>
  queryOptions({
    // weekInfo is null until the current week loads; callers keep the query disabled until then.
    queryKey: ['userStats', 'user', userId, maybeWeekInfo ? currentWeekId(maybeWeekInfo) : null],
    staleTime: STALE_MS,
    queryFn: async (): Promise<UserStatsResult> => {
      if (!db) throw new Error('Firebase not initialized')
      if (!maybeWeekInfo) throw new Error('Current week not loaded')
      const weekInfo = maybeWeekInfo
      const weekId = currentWeekId(weekInfo)
      // Everything starts at once; shared pieces are deduped/cached across users.
      const [shared, picksSnap, live] = await Promise.all([
        qc.ensureQueryData(sharedSeasonQuery(weekInfo.season)),
        getDocs(collection(db, 'users', userId, 'picks')),
        qc.ensureQueryData(liveWeekQuery(qc, weekInfo)),
      ])

      const userData = isPhil(userId) ? PHIL_USER : shared.usersById[userId] || {}
      const processedMovies = processMovies((userData as any).moviePicks || [])
      const superBowlPick = getSuperBowlPickForSeason(userData, getActiveSuperBowlSeasonYear(weekInfo.season))

      const [superBowlTeam, weeklyStats] = await Promise.all([
        superBowlPick ? getTeamByAbbreviation(superBowlPick).catch(() => null) : Promise.resolve(null),
        computeWeeklyStats(userId, picksSnap.docs, shared.recapsById, weekInfo),
      ])

      // Past weeks skip the current week; count it once all its games are final.
      const myLive = live?.find((s) => s.userId === userId)
      if (myLive && !weeklyStats[weekId]) {
        const topPool = new Set([...shared.eligibleIds, userId])
        const maxCorrect = Math.max(0, ...live!.filter((s) => topPool.has(s.userId)).map((s) => s.correct))
        weeklyStats[weekId] = {
          correct: myLive.correct,
          total: myLive.total,
          isTopScore: maxCorrect > 0 && myLive.correct === maxCorrect,
        }
      }

      let overallCorrect = 0
      let overallTotal = 0
      Object.values(weeklyStats).forEach((w) => {
        overallCorrect += w.correct
        overallTotal += w.total
      })

      return {
        stats: {
          overall: {
            correct: overallCorrect,
            total: overallTotal,
            percentage: overallTotal > 0 ? Math.round((overallCorrect / overallTotal) * 100) : 0,
          },
          weekly: toWeeklyRows(weeklyStats),
          movies: processedMovies.map((m) => m.title),
          moviePositions: processedMovies.map((m) => m.position),
          movieData: processedMovies.map((m) => ({ title: m.title, tmdbId: m.tmdbId, posterPath: m.posterPath })),
        },
        superBowlTeam,
        overallRank: computeOverallRank(userId, weekInfo.season, weekId, shared, live),
      }
    },
  })

/** Warm the cache for a user (e.g. prev/next neighbours), posters included. */
export function prefetchUserStats(qc: QueryClient, userId: string, weekInfo: CurrentWeekInfo) {
  return qc
    .fetchQuery(userStatsQuery(qc, userId, weekInfo))
    .then((result) => {
      if (result.stats.movies.length > 0) return qc.prefetchQuery(moviePostersQuery(userId, result.stats))
    })
    .catch(() => {})
}

function processMovies(movies: any[]): ProcessedMovie[] {
  // Handles both the old format (string[]) and the new one ({ title, tmdbId, posterPath }[]).
  return movies
    .map((movie: any, index: number): ProcessedMovie => {
      if (typeof movie === 'string') return { title: movie.trim(), position: index + 1 }
      if (movie && typeof movie === 'object') {
        return { title: movie.title?.trim() || '', position: index + 1, tmdbId: movie.tmdbId, posterPath: movie.posterPath }
      }
      return { title: '', position: index + 1 }
    })
    .filter((m) => m.title !== '')
}

type WeeklyStats = Record<string, { correct: number; total: number; isTopScore: boolean }>

/**
 * Past weeks of this season the user has picks for, read from week recaps.
 * Weeks without a recap entry fall back to scoring against ESPN results (in parallel).
 */
async function computeWeeklyStats(
  userId: string,
  pickDocs: Array<{ id: string; data: () => any }>,
  recapsById: Record<string, RecapStat[]>,
  weekInfo: CurrentWeekInfo
): Promise<WeeklyStats> {
  const weeklyStats: WeeklyStats = {}
  const fallbacks: Promise<void>[] = []

  for (const pickDoc of pickDocs) {
    const weekId = pickDoc.id // e.g. "2024_week-1", "2024_wild-card"
    const [season, weekStr = ''] = weekId.split('_')
    if (parseInt(season) !== weekInfo.season) continue
    if (weekStr.startsWith('preseason-') || weekStr.startsWith('pro-bowl-')) continue

    let weekType: CurrentWeekInfo['weekType'] = 'regular'
    let weekNumber = 0
    let weekLabel: string | undefined
    if (weekStr.startsWith('week-')) {
      weekNumber = parseInt(weekStr.replace('week-', ''))
    } else if (/wild-card|divisional|conference|super-bowl/.test(weekStr)) {
      weekType = 'postseason'
      weekLabel = normalizeRoundName(weekStr.replace(/-/g, ' '))
    } else {
      weekNumber = parseInt(weekStr) || 0
      if (weekNumber === 0) {
        console.warn(`⚠️ Unknown week format: ${weekStr}, skipping week ${weekId}`)
        continue
      }
    }

    // The current week is skipped here; it's added from live scores once final.
    if (weekType === weekInfo.weekType) {
      const isCurrent =
        weekType === 'postseason'
          ? !!weekLabel && !!weekInfo.label && normalizeRoundName(weekLabel) === normalizeRoundName(weekInfo.label)
          : weekNumber === weekInfo.week
      if (isCurrent) continue
    }

    const userRecap = recapsById[weekId]?.find((s) => s.userId === userId)
    if (userRecap && userRecap.total > 0) {
      weeklyStats[weekId] = { correct: userRecap.correct, total: userRecap.total, isTopScore: userRecap.isTopScore }
      continue
    }

    fallbacks.push(
      scoreWeekFromEspn(weekId, pickDoc.data(), weekInfo.season, weekType, weekNumber, weekLabel).then((result) => {
        if (result) weeklyStats[weekId] = result
      })
    )
  }

  await Promise.all(fallbacks)
  return weeklyStats
}

async function scoreWeekFromEspn(
  weekId: string,
  weekData: any,
  season: number,
  weekType: CurrentWeekInfo['weekType'],
  weekNumber: number,
  weekLabel: string | undefined
): Promise<WeeklyStats[string] | null> {
  console.warn(`⚠️ No week recap entry for ${weekId}, scoring from ESPN results`)
  try {
    let range: { startDate: Date; endDate: Date } | null = null
    const allWeeks = await espnApi.getAllAvailableWeeks(season)
    const match =
      weekType === 'postseason' && weekLabel
        ? allWeeks.find((w) => w.weekType === weekType && !!w.label && normalizeRoundName(w.label) === normalizeRoundName(weekLabel))
        : allWeeks.find((w) => w.week === weekNumber && w.weekType === weekType)
    if (match) {
      range = { startDate: match.startDate, endDate: match.endDate }
    } else if (weekType !== 'postseason' && weekNumber > 0) {
      const info = await espnApi.getWeekInfo(season, weekNumber)
      if (info && info.weekType === weekType) range = { startDate: info.startDate, endDate: info.endDate }
    }
    if (!range) {
      console.warn(`⚠️ Could not get week info for ${weekId}, skipping`)
      return null
    }

    const games = await espnApi.getGamesForDateRange(range.startDate, range.endDate)
    const played = games.filter((g) => g.status === 'final' || g.status === 'post')
    let correct = 0
    played.forEach((game) => {
      const pick = weekData[game.id]?.pickedTeam
      if (!pick) return
      const homeWon = (Number(game.homeScore) || 0) > (Number(game.awayScore) || 0)
      if ((pick === 'home' && homeWon) || (pick === 'away' && !homeWon)) correct++
    })
    // Top score would need every user's picks, so it isn't known here.
    return { correct, total: played.length, isTopScore: false }
  } catch (error) {
    console.error(`❌ Error scoring ${weekId} from ESPN:`, error)
    return null
  }
}

function toWeeklyRows(weeklyStats: WeeklyStats): UserStats['weekly'] {
  return Object.entries(weeklyStats)
    .map(([weekId, s]) => {
      const weekStr = weekId.split('_')[1] || ''
      let week: string
      let sortKey: number
      if (/wild-card|divisional|conference|super-bowl/.test(weekStr)) {
        const normalized = normalizeRoundName(weekStr.replace(/-/g, ' '))
        week = (normalized || weekStr).toUpperCase()
        // Postseason sorts after the regular season.
        sortKey = weekStr.includes('wild-card') ? 100 : weekStr.includes('divisional') ? 200 : weekStr.includes('conference') ? 300 : 400
      } else {
        const n = parseInt(weekStr.match(/(\d+)/)?.[1] || '0')
        week = `Week ${n}`
        sortKey = n
      }
      return {
        week,
        correct: s.correct,
        total: s.total,
        percentage: s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0,
        isTopScore: s.isTopScore,
        sortKey,
      }
    })
    .sort((a, b) => b.sortKey - a.sortKey) // most recent first
    .map(({ sortKey, ...row }) => row)
}

/**
 * Season rank by total correct picks, tie-aware (same rule as the Stats page),
 * over this season's past regular and postseason weeks plus the current week
 * once all its games are final. Null when the user isn't ranked.
 */
function computeOverallRank(
  userId: string,
  season: number,
  weekId: string,
  shared: SharedSeasonData,
  live: FinishedWeekUserStat[] | null
): number | null {
  const eligible = new Set(shared.eligibleIds)
  // Keep one recap per week (legacy duplicates like week-01 vs week-1).
  const recapByWeek = new Map<string, RecapStat[]>()
  Object.entries(shared.recapsById).forEach(([id, userStats]) => {
    const weekStr = id.split('_')[1] || ''
    if (id === weekId) return
    if (weekStr.startsWith('preseason-') || weekStr.startsWith('pro-bowl')) return
    let key = id
    if (weekStr.startsWith('week-')) {
      const n = parseInt(weekStr.replace('week-', ''), 10)
      if (Number.isNaN(n) || n < 1 || n > 18) return
      key = `${season}_week-${n}`
    }
    const existing = recapByWeek.get(key)
    if (!existing || userStats.length > existing.length) recapByWeek.set(key, userStats)
  })
  if (live) recapByWeek.set(weekId, live)

  const totals = new Map<string, number>()
  recapByWeek.forEach((userStats) => {
    userStats.forEach((stat) => {
      if (!eligible.has(stat.userId)) return
      totals.set(stat.userId, (totals.get(stat.userId) || 0) + (stat.correct || 0))
    })
  })
  const mine = totals.get(userId)
  if (mine === undefined) return null
  let better = 0
  totals.forEach((correct) => {
    if (correct > mine) better++
  })
  return better + 1
}

// ---------------------------------------------------------------------------
// Movie posters
// ---------------------------------------------------------------------------

export const moviePostersQuery = (userId: string, stats: UserStats | null) =>
  queryOptions({
    queryKey: ['userStats', 'posters', userId, stats?.movies ?? []],
    staleTime: 60 * 60 * 1000, // posters don't change
    queryFn: async (): Promise<MoviePoster[]> => {
      if (!stats) return []
      const posters = await Promise.all(
        stats.movies.map((title, i) => resolvePoster(title, stats.moviePositions[i], stats.movieData?.find((m) => m.title === title)))
      )
      return posters.filter((p): p is MoviePoster => p !== null)
    },
  })

async function resolvePoster(
  title: string,
  position: number,
  movieData: { tmdbId?: number; posterPath?: string } | undefined
): Promise<MoviePoster | null> {
  if (!title.trim()) return null
  try {
    if (movieData?.tmdbId) {
      if (movieData.posterPath) {
        return { title, position, posterUrl: tmdbApi.getPosterUrl(movieData.posterPath, 'w342') }
      }
      try {
        const details = await tmdbApi.getMovieDetails(movieData.tmdbId)
        if (details) return { title, position, posterUrl: tmdbApi.getPosterUrl(details.poster_path || null, 'w342') }
      } catch {
        // fall back to search
      }
    }

    const results = await tmdbApi.searchMovies(title, 1)
    if (results.length === 0) return { title, position, posterUrl: '' }
    const lower = title.toLowerCase()
    const selected =
      results.find((m) => m.title.toLowerCase() === lower) ||
      results.find((m) => m.title.toLowerCase().includes(lower) || lower.includes(m.title.toLowerCase())) ||
      results[0]
    return { title, position, posterUrl: tmdbApi.getPosterUrl(selected.poster_path || null, 'w342') }
  } catch (error) {
    console.error(`[TMDB] Error fetching poster for '${title}':`, error)
    return { title, position, posterUrl: '' }
  }
}
