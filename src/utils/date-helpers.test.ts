import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  NflCalendarWeek,
  calendarWeeksEqual,
  dateHelpers,
  getFirstRegularSeasonWeek,
  getFirstWednesdayOnOrAfterPacific,
  getPickableWeek,
  getRoundDisplayName,
  getSelectableWeeks,
  getWeekKey,
  isFirstRegularSeasonWeek,
  isPreseasonVisibleInApp,
  isWeekComplete,
  normalizeRoundName,
  shouldWaitUntilNextMorning,
  startOfNextWednesdayPacific,
} from './date-helpers'

const utc = (iso: string) => new Date(iso)

/** A Wednesday-to-Tuesday NFL week starting at midnight Pacific (PDT in Aug-Oct). */
function week(
  weekType: NflCalendarWeek['weekType'],
  n: number,
  startIso: string,
  label?: string
): NflCalendarWeek {
  const startDate = utc(startIso)
  const endDate = new Date(startDate.getTime() + 7 * 24 * 60 * 60 * 1000 - 1)
  return { week: n, season: 2026, weekType, startDate, endDate, label }
}

// 2026 season fixtures (midnight PDT = 07:00 UTC).
const pre1 = week('preseason', 1, '2026-08-12T07:00:00Z')
const pre2 = week('preseason', 2, '2026-08-19T07:00:00Z')
const pre3 = week('preseason', 3, '2026-08-26T07:00:00Z')
const reg1 = week('regular', 1, '2026-09-09T07:00:00Z')
const reg2 = week('regular', 2, '2026-09-16T07:00:00Z')
const reg3 = week('regular', 3, '2026-09-23T07:00:00Z')
const reg4 = week('regular', 4, '2026-09-30T07:00:00Z')
const proBowl = week('pro-bowl', 1, '2027-02-03T08:00:00Z', 'Pro Bowl')
const allWeeks = [pre1, pre2, pre3, reg1, reg2, reg3, reg4, proBowl]

describe('startOfNextWednesdayPacific', () => {
  it('returns midnight Pacific of the coming Wednesday', () => {
    // Sunday Dec 13, 2026, 4am PST
    expect(startOfNextWednesdayPacific(utc('2026-12-13T12:00:00Z')).toISOString()).toBe(
      '2026-12-16T08:00:00.000Z'
    )
  })

  it('skips to the following week when it is already Wednesday in Pacific', () => {
    // Wednesday Dec 16, noon PST
    expect(startOfNextWednesdayPacific(utc('2026-12-16T20:00:00Z')).toISOString()).toBe(
      '2026-12-23T08:00:00.000Z'
    )
  })

  it('uses the Pacific day, not the UTC day', () => {
    // Wednesday 06:00 UTC is still Tuesday 10pm PST, so the next Wednesday is a few hours away
    expect(startOfNextWednesdayPacific(utc('2026-12-16T06:00:00Z')).toISOString()).toBe(
      '2026-12-16T08:00:00.000Z'
    )
  })

  it('handles the switch to daylight time', () => {
    // Thursday Mar 5, 2026 (PST) -> Wednesday Mar 11 (PDT, UTC-7)
    expect(startOfNextWednesdayPacific(utc('2026-03-05T20:00:00Z')).toISOString()).toBe(
      '2026-03-11T07:00:00.000Z'
    )
  })
})

describe('getFirstWednesdayOnOrAfterPacific', () => {
  it('returns the same day when it is Wednesday in Pacific', () => {
    expect(getFirstWednesdayOnOrAfterPacific(utc('2026-12-16T20:00:00Z')).toISOString()).toBe(
      '2026-12-16T08:00:00.000Z'
    )
  })

  it('rolls forward to the next Wednesday otherwise', () => {
    expect(getFirstWednesdayOnOrAfterPacific(utc('2026-12-17T20:00:00Z')).toISOString()).toBe(
      '2026-12-23T08:00:00.000Z'
    )
  })
})

describe('first regular season week', () => {
  it('finds the earliest regular week regardless of input order', () => {
    expect(getFirstRegularSeasonWeek([reg3, pre1, reg1, reg2])).toBe(reg1)
  })

  it('is undefined with no regular weeks', () => {
    expect(getFirstRegularSeasonWeek([pre1, pre2])).toBeUndefined()
  })

  it('matches week 1 by week, type and season', () => {
    expect(isFirstRegularSeasonWeek({ ...reg1 }, allWeeks)).toBe(true)
    expect(isFirstRegularSeasonWeek(reg2, allWeeks)).toBe(false)
    expect(isFirstRegularSeasonWeek({ ...reg1, season: 2025 }, allWeeks)).toBe(false)
  })

  it('compares calendar weeks by identity fields only', () => {
    expect(calendarWeeksEqual(reg1, { ...reg1, startDate: new Date(0) })).toBe(true)
    expect(calendarWeeksEqual(reg1, pre1)).toBe(false)
  })
})

describe('isPreseasonVisibleInApp', () => {
  it('shows preseason only while ESPN says it is preseason', () => {
    expect(isPreseasonVisibleInApp('preseason')).toBe(true)
    expect(isPreseasonVisibleInApp('regular')).toBe(false)
    expect(isPreseasonVisibleInApp(null)).toBe(false)
  })
})

describe('getPickableWeek', () => {
  // Week 1 kicks off on a Thursday that is before the next Wednesday
  const thursdayKickoff = { ...reg1, startDate: utc('2026-09-10T07:00:00Z') }
  const weeks = [pre3, thursdayKickoff, reg2]

  it('jumps ahead on Wednesday when the next week starts before the following Wednesday', () => {
    // Wednesday Sep 9, noon PDT
    expect(getPickableWeek(utc('2026-09-09T19:00:00Z'), pre3, weeks)).toBe(thursdayKickoff)
  })

  it('stays on the current week on other days', () => {
    // Tuesday Sep 8, noon PDT
    expect(getPickableWeek(utc('2026-09-08T19:00:00Z'), pre3, weeks)).toBe(pre3)
  })

  it('stays on the current week when the next week starts a week or more away', () => {
    // Wednesday Sep 2: Week 1 (Sep 10) is not before next Wednesday (Sep 9)
    expect(getPickableWeek(utc('2026-09-02T19:00:00Z'), pre3, [pre3, reg1])).toBe(pre3)
  })

  it('returns the current week when it is not in the list', () => {
    expect(getPickableWeek(utc('2026-09-09T19:00:00Z'), reg4, weeks)).toBe(reg4)
  })

  it('returns the current week when it is the last week', () => {
    expect(getPickableWeek(utc('2026-09-16T19:00:00Z'), reg2, weeks)).toBe(reg2)
  })
})

describe('getSelectableWeeks', () => {
  const labels = (weeks: NflCalendarWeek[]) => weeks.map((w) => `${w.weekType}-${w.week}`)

  it('in the regular season shows past and current weeks, never preseason, future or Pro Bowl', () => {
    // Saturday Sep 26 during Week 3
    const result = getSelectableWeeks(allWeeks, reg3, utc('2026-09-26T19:00:00Z'))
    expect(labels(result)).toEqual(['regular-1', 'regular-2', 'regular-3'])
  })

  it('during preseason shows preseason weeks plus Week 1 ahead of time', () => {
    // Saturday Aug 29 during Preseason 3
    const result = getSelectableWeeks(allWeeks, pre3, utc('2026-08-29T19:00:00Z'))
    expect(labels(result)).toEqual(['preseason-1', 'preseason-2', 'preseason-3', 'regular-1'])
  })

  it('drops weeks whose label says Pro Bowl even if typed postseason', () => {
    const mislabeled = week('postseason', 5, '2027-02-03T08:00:00Z', 'Pro Bowl')
    const result = getSelectableWeeks([reg1, mislabeled], mislabeled, utc('2027-02-05T19:00:00Z'))
    expect(labels(result)).toEqual(['regular-1'])
  })
})

describe('getWeekKey', () => {
  it('builds keys for each week type', () => {
    expect(getWeekKey('regular', 7)).toBe('week-7')
    expect(getWeekKey('preseason', 2)).toBe('preseason-2')
    expect(getWeekKey('pro-bowl', 4)).toBe('pro-bowl-4')
  })

  it('never produces a double dash from negative ESPN week numbers', () => {
    expect(getWeekKey('regular', -17)).toBe('week-17')
    expect(getWeekKey('preseason', -2)).toBe('preseason-2')
  })

  it('uses the normalized round name for postseason', () => {
    expect(getWeekKey('postseason', 1, 'Wild Card Round')).toBe('wild-card')
    expect(getWeekKey('postseason', 2, 'Divisional Round')).toBe('divisional')
    expect(getWeekKey('postseason', 3, 'Conference Championship')).toBe('conference')
    expect(getWeekKey('postseason', 5, 'Super Bowl LXI')).toBe('super-bowl')
  })

  it('falls back to week-N for postseason without a label', () => {
    expect(getWeekKey('postseason', 1)).toBe('week-1')
  })
})

describe('normalizeRoundName', () => {
  it('shortens ESPN round labels', () => {
    expect(normalizeRoundName('Wild Card Round')).toBe('wild card')
    expect(normalizeRoundName('  DIVISIONAL ROUND ')).toBe('divisional')
    expect(normalizeRoundName('AFC Conference Championship')).toBe('conference')
    expect(normalizeRoundName('Super Bowl')).toBe('super bowl')
  })

  it('passes unknown labels through lowercased and empty labels as undefined', () => {
    expect(normalizeRoundName('Pro Bowl')).toBe('pro bowl')
    expect(normalizeRoundName('')).toBeUndefined()
    expect(normalizeRoundName(null)).toBeUndefined()
  })
})

describe('getRoundDisplayName', () => {
  it('labels regular and preseason weeks', () => {
    expect(getRoundDisplayName(undefined, 'regular', 4)).toBe('WEEK 4')
    expect(getRoundDisplayName(undefined, 'preseason', 2)).toBe('PRESEASON 2')
    expect(getRoundDisplayName(undefined, 'preseason', 2, { verbose: true })).toBe('PRESEASON WEEK 2')
  })

  it('labels postseason rounds, with longer page titles when verbose', () => {
    expect(getRoundDisplayName('Wild Card Round', 'postseason', 1)).toBe('WILD CARD')
    expect(getRoundDisplayName('Wild Card Round', 'postseason', 1, { verbose: true })).toBe('WILD CARDS')
    expect(getRoundDisplayName('Divisional Round', 'postseason', 2, { verbose: true })).toBe('DIVISIONALS')
    expect(getRoundDisplayName('Conference Championship', 'postseason', 3, { verbose: true })).toBe(
      'CONF CHAMPIONSHIPS'
    )
    expect(getRoundDisplayName('Super Bowl', 'postseason', 5, { verbose: true })).toBe('SUPER BOWL')
  })

  it('never shows Pro Bowl', () => {
    expect(getRoundDisplayName('Pro Bowl', 'postseason', 4)).toBe('WEEK 4')
    expect(getRoundDisplayName('Pro Bowl', 'pro-bowl', 1)).toBe('WEEK 1')
  })
})

describe('isWeekComplete', () => {
  it('is true only when every game is final or post', () => {
    expect(isWeekComplete([{ status: 'final' }, { status: 'post' }])).toBe(true)
    expect(isWeekComplete([{ status: 'final' }, { status: 'live' }])).toBe(false)
    expect(isWeekComplete([])).toBe(false)
  })
})

describe('shouldWaitUntilNextMorning', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('waits for 12 hours after the last game of a finished week', () => {
    vi.useFakeTimers()
    vi.setSystemTime(utc('2026-12-15T10:00:00Z'))
    const games = [
      { status: 'final', date: '2026-12-13T18:00:00Z' },
      { status: 'final', date: '2026-12-15T01:15:00Z' }, // MNF, under 9 hours ago
    ]
    expect(shouldWaitUntilNextMorning(games)).toBe(true)

    vi.setSystemTime(utc('2026-12-15T14:00:00Z'))
    expect(shouldWaitUntilNextMorning(games)).toBe(false)
  })

  it('does not wait while games are still in progress', () => {
    expect(shouldWaitUntilNextMorning([{ status: 'live', date: new Date().toISOString() }])).toBe(false)
  })
})

describe('dateHelpers', () => {
  it('treats Wednesday in Pacific as the new week day', () => {
    expect(dateHelpers.isNewWeekDay(utc('2026-12-16T20:00:00Z'))).toBe(true)
    // Wednesday in UTC, still Tuesday night in Pacific
    expect(dateHelpers.isNewWeekDay(utc('2026-12-16T06:00:00Z'))).toBe(false)
  })

  it('compares calendar days in Pacific', () => {
    // 11pm Tuesday vs 1am Wednesday Pacific: different days, even though both are Dec 16 in UTC
    expect(
      dateHelpers.isSameCalendarDayInTimeZone(utc('2026-12-16T07:00:00Z'), utc('2026-12-16T09:00:00Z'))
    ).toBe(false)
    // 1am and 11:59pm Wednesday Pacific: same day, even though the UTC dates differ
    expect(
      dateHelpers.isSameCalendarDayInTimeZone(utc('2026-12-16T09:00:00Z'), utc('2026-12-17T07:59:00Z'))
    ).toBe(true)
  })

  it('formats kickoff times with the Pacific abbreviation', () => {
    expect(dateHelpers.formatTimeWithTimezone('2026-12-14T01:20:00Z')).toBe('5:20 PM PST')
    expect(dateHelpers.formatTimeWithTimezone('2026-09-11T00:20:00Z')).toBe('5:20 PM PDT')
  })

  it('builds Wednesday-to-Tuesday week ranges', () => {
    const { start, end } = dateHelpers.getWednesdayWeekRange(utc('2026-12-13T12:00:00Z'))
    expect(start.toISOString()).toBe('2026-12-09T00:00:00.000Z')
    expect(end.toISOString()).toBe('2026-12-15T23:59:59.999Z')
  })
})
