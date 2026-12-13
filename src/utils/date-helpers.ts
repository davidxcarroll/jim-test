import { format, parseISO, isToday, isTomorrow, isYesterday, addDays, startOfWeek, endOfWeek } from 'date-fns'
import { utcToZonedTime, zonedTimeToUtc, format as formatTz } from 'date-fns-tz'

// NFL timezone (Pacific Time as default per user preference)
const NFL_TIMEZONE = 'America/Los_Angeles'

export type NflWeekType = 'preseason' | 'regular' | 'postseason' | 'pro-bowl'

export type NflCalendarWeek = {
  week: number
  season: number
  weekType: NflWeekType
  startDate: Date
  endDate: Date
  label?: string
}

export function calendarWeeksEqual(a: NflCalendarWeek, b: NflCalendarWeek): boolean {
  return a.week === b.week && a.weekType === b.weekType && a.season === b.season
}

function getPacificWeekday(date: Date): number {
  return utcToZonedTime(date, NFL_TIMEZONE).getDay()
}

/** Midnight Pacific of the next Wednesday (never today, even if today is Wednesday). */
export function startOfNextWednesdayPacific(now: Date = new Date()): Date {
  const zoned = utcToZonedTime(now, NFL_TIMEZONE)
  const daysUntilNextWed = ((3 - zoned.getDay() + 7) % 7) || 7
  const nextWed = addDays(zoned, daysUntilNextWed)
  nextWed.setHours(0, 0, 0, 0)
  return zonedTimeToUtc(nextWed, NFL_TIMEZONE)
}

export function getFirstWednesdayOnOrAfterPacific(date: Date): Date {
  const zoned = utcToZonedTime(date, NFL_TIMEZONE)
  const daysUntilWed = (3 - zoned.getDay() + 7) % 7
  const wed = addDays(zoned, daysUntilWed)
  wed.setHours(0, 0, 0, 0)
  return zonedTimeToUtc(wed, NFL_TIMEZONE)
}

export function formatPacificLongDate(date: Date): string {
  return format(utcToZonedTime(date, NFL_TIMEZONE), 'EEEE, MMMM d')
}

export function getFirstRegularSeasonWeek(
  allWeeks: NflCalendarWeek[]
): NflCalendarWeek | undefined {
  return [...allWeeks]
    .filter((w) => w.weekType === 'regular')
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())[0]
}

export function isFirstRegularSeasonWeek(
  week: NflCalendarWeek,
  allWeeks: NflCalendarWeek[]
): boolean {
  const first = getFirstRegularSeasonWeek(allWeeks)
  return !!first && calendarWeeksEqual(week, first)
}

/** Dress-rehearsal weeks: visible only while ESPN says we are still in preseason. */
export function isPreseasonVisibleInApp(
  currentWeekType: NflWeekType | null | undefined
): boolean {
  return currentWeekType === 'preseason'
}

/**
 * Week users should pick this Wednesday: ESPN current, or the next calendar week
 * if it starts before the following Wednesday (preseason Thursday starts, etc.).
 */
export function getPickableWeek(
  now: Date,
  currentWeek: NflCalendarWeek,
  allWeeks: NflCalendarWeek[]
): NflCalendarWeek {
  const sorted = [...allWeeks].sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
  const currentIndex = sorted.findIndex((w) => calendarWeeksEqual(w, currentWeek))
  if (currentIndex < 0) return currentWeek

  if (getPacificWeekday(now) === 3 && currentIndex + 1 < sorted.length) {
    const nextWeek = sorted[currentIndex + 1]
    if (nextWeek.startDate.getTime() < startOfNextWednesdayPacific(now).getTime()) {
      return nextWeek
    }
  }
  return currentWeek
}

/** Weeks shown in the picks selector (past + current/pickable + always Week 1). */
export function getSelectableWeeks(
  allWeeks: NflCalendarWeek[],
  currentWeek: NflCalendarWeek,
  now: Date = new Date()
): NflCalendarWeek[] {
  const currentIndex = allWeeks.findIndex((w) => calendarWeeksEqual(w, currentWeek))
  const pickable = getPickableWeek(now, currentWeek, allWeeks)
  const isWednesday = getPacificWeekday(now) === 3

  return allWeeks.filter((week, i) => {
    if (week.weekType === 'pro-bowl' || week.label?.toLowerCase().includes('pro bowl')) {
      return false
    }
    if (week.weekType === 'preseason' && !isPreseasonVisibleInApp(currentWeek.weekType)) {
      return false
    }
    const weekHasStarted = week.startDate <= now
    const isCurrent = i === currentIndex && (isWednesday || weekHasStarted)
    const isPast = currentIndex >= 0 && i < currentIndex && weekHasStarted
    const isPickable = calendarWeeksEqual(week, pickable)
    const isWeek1 = isFirstRegularSeasonWeek(week, allWeeks)
    return isCurrent || isPast || isPickable || isWeek1
  })
}

export const dateHelpers = {
  // Format game date for display
  formatGameDate(dateString: string): string {
    const date = parseISO(dateString)
    const zonedDate = utcToZonedTime(date, NFL_TIMEZONE)
    
    if (isToday(zonedDate)) {
      return `Today at ${format(zonedDate, 'h:mm a')}`
    } else if (isTomorrow(zonedDate)) {
      return `Tomorrow at ${format(zonedDate, 'h:mm a')}`
    } else if (isYesterday(zonedDate)) {
      return `Yesterday at ${format(zonedDate, 'h:mm a')}`
    } else {
      return format(zonedDate, 'MMM d, yyyy h:mm a')
    }
  },

  // Get relative time for live games
  getRelativeTime(dateString: string): string {
    const date = parseISO(dateString)
    const zonedDate = utcToZonedTime(date, NFL_TIMEZONE)
    const now = new Date()
    
    const diffInMinutes = Math.floor((now.getTime() - zonedDate.getTime()) / (1000 * 60))
    
    if (diffInMinutes < 1) {
      return 'Just started'
    } else if (diffInMinutes < 60) {
      return `${diffInMinutes}m ago`
    } else {
      const hours = Math.floor(diffInMinutes / 60)
      const minutes = diffInMinutes % 60
      return `${hours}h ${minutes}m ago`
    }
  },

  // Get week range for weekly picks (Wednesday-based to align with ESPN API)
  getWeekRange(date: Date = new Date()) {
    const start = startOfWeek(date, { weekStartsOn: 3 }) // Wednesday
    const end = endOfWeek(date, { weekStartsOn: 3 }) // Tuesday
    return { start, end }
  },

  // Format date range for display
  formatDateRange(start: Date, end: Date): string {
    return `${format(start, 'MMM d')} - ${format(end, 'MMM d, yyyy')}`
  },

  // Check if game is live
  isGameLive(startTime: string, status: string): boolean {
    if (status === 'live') return true
    
    const gameStart = parseISO(startTime)
    const zonedGameStart = utcToZonedTime(gameStart, NFL_TIMEZONE)
    const now = new Date()
    
    // Game is live if it started within the last 4 hours
    const fourHoursAgo = new Date(now.getTime() - 4 * 60 * 60 * 1000)
    return zonedGameStart > fourHoursAgo && zonedGameStart < now
  },

  // Get next game day
  getNextGameDay(): Date {
    const today = new Date()
    const tomorrow = addDays(today, 1)
    return tomorrow
  },

  // Format timezone-aware time
  formatTimeWithTimezone(dateString: string): string {
    const date = parseISO(dateString)
    // formatTz only applies timeZone to the zone token; the clock fields must come
    // from a zoned date, or viewers outside Pacific see their own time labeled PST.
    const zonedDate = utcToZonedTime(date, NFL_TIMEZONE)
    const formatted = formatTz(zonedDate, 'h:mm a zzz', { timeZone: NFL_TIMEZONE })
    if (!/GMT|UTC/i.test(formatted)) return formatted

    const tzName = new Intl.DateTimeFormat('en-US', {
      timeZone: NFL_TIMEZONE,
      timeZoneName: 'short',
    }).formatToParts(date).find((part) => part.type === 'timeZoneName')?.value
    const abbr = tzName === 'PST' || tzName === 'PDT'
      ? tzName
      : /[-−]7/.test(tzName || formatted) ? 'PDT' : 'PST'
    return `${format(zonedDate, 'h:mm a')} ${abbr}`
  },

  // Get week range starting on Sunday (legacy - keeping for backward compatibility)
  getSundayWeekRange(date: Date = new Date()) {
    const start = startOfWeek(date, { weekStartsOn: 0 }) // Sunday
    const end = endOfWeek(date, { weekStartsOn: 0 }) // Saturday
    return { start, end }
  },

  // Get Wednesday-based week range (aligns with ESPN API)
  getWednesdayWeekRange(date: Date = new Date()) {
    const start = startOfWeek(date, { weekStartsOn: 3 }) // Wednesday
    const end = endOfWeek(date, { weekStartsOn: 3 }) // Tuesday
    return { start, end }
  },

  // Check if today is Wednesday in Pacific Time (new week start day)
  isNewWeekDay(date: Date = new Date()): boolean {
    return getPacificWeekday(date) === 3
  },

  // Get the next Wednesday (next week start day)
  getNextWeekStartDay(date: Date = new Date()): Date {
    const today = date
    const daysUntilWednesday = (3 - today.getDay() + 7) % 7
    return addDays(today, daysUntilWednesday)
  },

  // Get the current Wednesday-based week start
  getCurrentWeekStart(date: Date = new Date()): Date {
    const { start } = this.getWednesdayWeekRange(date)
    return start
  },

  // Check if a date is in the current Wednesday-based week
  isInCurrentWeek(date: Date, currentDate: Date = new Date()): boolean {
    const { start, end } = this.getWednesdayWeekRange(currentDate)
    return date >= start && date <= end
  },

  // Compare calendar dates in NFL display timezone (Pacific)
  isSameCalendarDayInTimeZone(
    a: Date,
    b: Date,
    timeZone: string = NFL_TIMEZONE
  ): boolean {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    return fmt.format(a) === fmt.format(b)
  }
} 

// Result can be week data, off-season sentinel (so UI redirects instead of showing error), or null (API/network failure)
export type CurrentNFLWeekResult =
  | NflCalendarWeek
  | { offSeason: true }
  | null

// Get current NFL week from ESPN API (primary method - no hardcoded dates)
export async function getCurrentNFLWeekFromAPI(): Promise<CurrentNFLWeekResult> {
  try {
    // Import espnApi dynamically to avoid circular dependencies
    const { espnApi } = await import('@/lib/espn-api')
    const result = await espnApi.getCurrentNFLWeek()
    // Pass through week data or off-season; null stays null (failure)
    if (result && 'offSeason' in result) return { offSeason: true }
    return result
  } catch (error) {
    console.error('Error getting current NFL week from API:', error)
    return null
  }
}

// Get current week number using ESPN API (async version)
export async function getCurrentWeekNumberFromAPI(): Promise<number> {
  try {
    const result = await getCurrentNFLWeekFromAPI()
    if (result && 'week' in result) {
      const nflWeek = result
      // Return negative for preseason and pro bowl (excluded from stats), positive for regular/postseason
      if (nflWeek.weekType === 'preseason' || nflWeek.weekType === 'pro-bowl') {
        return -nflWeek.week
      } else {
        return nflWeek.week
      }
    }
  } catch (error) {
    console.error('Error getting week from API:', error)
  }
  
  // No fallback - we want to fail if API is unavailable or off-season
  throw new Error('Unable to determine current NFL week - ESPN API unavailable')
} 

// Returns { season, week } for any date using ESPN API
export async function getSeasonAndWeek(date: Date = new Date()) {
  try {
    const result = await getCurrentNFLWeekFromAPI()
    if (result && 'week' in result) {
      const nflWeek = result
      const season = String(nflWeek.season)
      const week = getWeekKey(nflWeek.weekType, nflWeek.week, nflWeek.label)
      return { season, week }
    }
  } catch (error) {
    console.error('Error getting season and week from API:', error)
  }
  
  // Fallback - this should rarely happen
  throw new Error('Unable to determine season and week - ESPN API unavailable')
}

// Check if a week is complete (all games finished)
export function isWeekComplete(games: any[]): boolean {
  if (!games || games.length === 0) return false
  
  // Check if all games are finished (final or post status)
  return games.every(game => game.status === 'final' || game.status === 'post')
}

// Get the most recent completed week
export function getMostRecentCompletedWeek(gamesByWeek: Record<string, any[]>): string | null {
  const weekKeys = Object.keys(gamesByWeek).sort().reverse()
  
  for (const weekKey of weekKeys) {
    const games = gamesByWeek[weekKey]
    if (isWeekComplete(games)) {
      return weekKey
    }
  }
  
  return null
}

// Check if we should wait until next morning before showing a completed week
export function shouldWaitUntilNextMorning(games: any[]): boolean {
  if (!games || games.length === 0) return false
  
  // Check if all games are finished
  const allFinished = isWeekComplete(games)
  if (!allFinished) return false
  
  // Get the latest game end time
  const latestGameEnd = games
    .filter(game => game.status === 'final' || game.status === 'post')
    .map(game => new Date(game.date))
    .sort((a, b) => b.getTime() - a.getTime())[0]
  
  if (!latestGameEnd) return false
  
  // Check if it's been less than 12 hours since the last game ended
  const now = new Date()
  const hoursSinceLastGame = (now.getTime() - latestGameEnd.getTime()) / (1000 * 60 * 60)
  
  return hoursSinceLastGame < 12
}

/**
 * Normalize NFL round names to short, consistent format
 * Converts ESPN API labels like "Wild Card Round", "Divisional Round", 
 * "Conference Championship" to short names: "wild card", "divisional", "conference", "super bowl"
 */
export function normalizeRoundName(label: string | undefined | null): string | undefined {
  if (!label) return undefined
  
  const normalized = label.toLowerCase().trim()
  
  // Match various ESPN API label formats and normalize to short names
  if (normalized.includes('wild card')) {
    return 'wild card'
  }
  if (normalized.includes('divisional')) {
    return 'divisional'
  }
  if (normalized.includes('conference')) {
    return 'conference'
  }
  if (normalized.includes('super bowl')) {
    return 'super bowl'
  }
  
  // Return original if no match (shouldn't happen for valid postseason rounds)
  return normalized
}

/**
 * Get display name for a round (uppercase for UI).
 * Pass `{ verbose: true }` for page titles (colloquial, slightly longer).
 */
export function getRoundDisplayName(
  label: string | undefined | null,
  weekType: 'preseason' | 'regular' | 'postseason' | 'pro-bowl',
  weekNumber: number,
  options?: { verbose?: boolean }
): string {
  const verbose = options?.verbose === true

  if (weekType === 'preseason') {
    return verbose ? `PRESEASON WEEK ${weekNumber}` : `PRESEASON ${weekNumber}`
  }
  // Pro bowl is excluded from UI/stats; display name not used in selectable weeks
  if (weekType === 'pro-bowl') {
    return `WEEK ${weekNumber}`
  }

  if (weekType === 'postseason' && label) {
    const normalized = normalizeRoundName(label)
    // Never show "Pro Bowl" in the UI
    if (normalized?.toLowerCase().includes('pro bowl')) return `WEEK ${weekNumber}`
    if (!normalized) return `POSTSEASON ${weekNumber}`
    if (verbose) {
      if (normalized === 'wild card') return 'WILD CARDS'
      if (normalized === 'divisional') return 'DIVISIONALS'
      if (normalized === 'conference') return 'CONF CHAMPIONSHIPS'
    }
    return normalized.toUpperCase()
  }

  // Regular season
  return `WEEK ${weekNumber}`
}

/**
 * Get week key for a round (used in database keys)
 */
export function getWeekKey(weekType: 'preseason' | 'regular' | 'postseason' | 'pro-bowl', weekNumber: number, label?: string | null): string {
  if (weekType === 'preseason') {
    return `preseason-${Math.abs(weekNumber)}`
  }
  if (weekType === 'pro-bowl') {
    return `pro-bowl-${Math.abs(weekNumber)}`
  }
  
  if (weekType === 'postseason' && label) {
    const normalized = normalizeRoundName(label)
    return normalized ? normalized.replace(/\s+/g, '-') : `postseason-${weekNumber}`
  }
  
  // Regular season (use Math.abs so negative week numbers from API never produce "week--17")
  return `week-${Math.abs(weekNumber)}`
} 