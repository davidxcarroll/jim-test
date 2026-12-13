import { describe, expect, it } from 'vitest'
import {
  aggregateSeasonStandings,
  canonicalWeekId,
  dedupeAndSortWeekRecaps,
  rankStandings,
  weekSortKey,
} from './season-standings'
import { computeSeasonChampionNames, getLikelyCompletedSeasonYear } from './season-champions'

const users = [
  { id: 'ann', displayName: 'Ann' },
  { id: 'bob', displayName: 'Bob' },
  { id: 'cat', displayName: 'Cat' },
]
const everyonePicked = () => true

describe('canonicalWeekId / weekSortKey', () => {
  it('treats zero-padded regular weeks as the same week', () => {
    expect(canonicalWeekId('2025_week-01')).toBe('2025_week-1')
    expect(canonicalWeekId('2025_week-12')).toBe('2025_week-12')
    expect(canonicalWeekId('2025_wild-card')).toBe('2025_wild-card')
    expect(canonicalWeekId('2025_week-19')).toBe('2025_week-19')
  })

  it('orders preseason, regular season, then playoff rounds', () => {
    const ids = ['2025_super-bowl', '2025_week-10', '2025_preseason-2', '2025_wild-card', '2025_week-2', '2025_divisional', '2025_conference']
    expect([...ids].sort((a, b) => weekSortKey(a) - weekSortKey(b))).toEqual([
      '2025_preseason-2',
      '2025_week-2',
      '2025_week-10',
      '2025_wild-card',
      '2025_divisional',
      '2025_conference',
      '2025_super-bowl',
    ])
  })
})

describe('dedupeAndSortWeekRecaps', () => {
  it('keeps the duplicate with the most users', () => {
    const result = dedupeAndSortWeekRecaps([
      { weekId: '2025_week-3', userStats: [{ userId: 'ann', correct: 1, total: 1 }] },
      {
        weekId: '2025_week-03',
        userStats: [
          { userId: 'ann', correct: 1, total: 1 },
          { userId: 'bob', correct: 0, total: 1 },
        ],
      },
      { weekId: '2025_week-1', userStats: [] },
    ])
    expect(result.map((r) => r.weekId)).toEqual(['2025_week-1', '2025_week-03'])
  })
})

describe('aggregateSeasonStandings', () => {
  const recaps = [
    {
      weekId: '2025_week-1',
      userStats: [
        { userId: 'ann', correct: 10, total: 16, isTopScore: true },
        { userId: 'bob', correct: 8, total: 16, isTopScore: false },
      ],
    },
    {
      weekId: '2025_week-2',
      userStats: [
        { userId: 'ann', correct: 9, total: 16, isTopScore: false },
        { userId: 'bob', correct: 12, total: 16, isTopScore: true },
        { userId: 'cat', correct: 12, total: 16, isTopScore: true },
      ],
    },
  ]

  it('sums correct picks, games, weeks played and weeks won per user', () => {
    const standings = aggregateSeasonStandings(recaps, users, everyonePicked)
    expect(standings).toEqual([
      {
        userId: 'bob',
        userName: 'Bob',
        totalCorrect: 20,
        totalGames: 32,
        overallPercentage: 62.5,
        weeksWon: 1,
        weeksPlayed: 2,
        weekIdsPresent: ['2025_week-1', '2025_week-2'],
      },
      {
        userId: 'ann',
        userName: 'Ann',
        totalCorrect: 19,
        totalGames: 32,
        overallPercentage: 59.4,
        weeksWon: 1,
        weeksPlayed: 2,
        weekIdsPresent: ['2025_week-1', '2025_week-2'],
      },
      {
        userId: 'cat',
        userName: 'Cat',
        totalCorrect: 12,
        totalGames: 16,
        overallPercentage: 75,
        weeksWon: 1,
        weeksPlayed: 1,
        weekIdsPresent: ['2025_week-2'],
      },
    ])
  })

  it('skips phantom rows for weeks the user has no pick doc for', () => {
    const phantom = [{ weekId: '2025_week-1', userStats: [{ userId: 'cat', correct: 0, total: 16 }] }]
    const standings = aggregateSeasonStandings(phantom, users, (userId) => userId !== 'cat')
    expect(standings).toEqual([])
  })

  it('ignores stats for users who are not in the list (hidden users)', () => {
    const standings = aggregateSeasonStandings(
      [{ weekId: '2025_week-1', userStats: [{ userId: 'ghost', correct: 16, total: 16 }] }],
      users,
      everyonePicked
    )
    expect(standings).toEqual([])
  })
})

describe('rankStandings', () => {
  it('gives tied users the same rank and skips the next ones', () => {
    const ranked = rankStandings([
      { totalCorrect: 20 },
      { totalCorrect: 18 },
      { totalCorrect: 18 },
      { totalCorrect: 15 },
    ])
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 2, 4])
  })

  it('ranks everyone first when all are tied', () => {
    expect(rankStandings([{ totalCorrect: 5 }, { totalCorrect: 5 }]).map((r) => r.rank)).toEqual([1, 1])
  })
})

describe('computeSeasonChampionNames', () => {
  const recaps = [
    { weekId: '2025_week-1', userStats: [{ userId: 'ann', correct: 10, total: 16 }, { userId: 'bob', correct: 9, total: 16 }] },
    { weekId: '2025_super-bowl', userStats: [{ userId: 'bob', correct: 1, total: 1 }] },
    // Not counted: preseason, pro bowl, other season, out-of-range week
    { weekId: '2025_preseason-1', userStats: [{ userId: 'bob', correct: 16, total: 16 }] },
    { weekId: '2025_pro-bowl-1', userStats: [{ userId: 'bob', correct: 16, total: 16 }] },
    { weekId: '2024_week-1', userStats: [{ userId: 'bob', correct: 16, total: 16 }] },
    { weekId: '2025_week-19', userStats: [{ userId: 'bob', correct: 16, total: 16 }] },
  ]

  it('returns every user tied for the most correct, alphabetically', () => {
    expect(computeSeasonChampionNames(recaps, users, 2025)).toEqual(['Ann', 'Bob'])
  })

  it('ignores weeks with no games and unknown users', () => {
    const names = computeSeasonChampionNames(
      [
        { weekId: '2025_week-1', userStats: [{ userId: 'ann', correct: 3, total: 16 }] },
        { weekId: '2025_week-2', userStats: [{ userId: 'bob', correct: 9, total: 0 }] },
        { weekId: '2025_week-3', userStats: [{ userId: 'ghost', correct: 16, total: 16 }] },
      ],
      users,
      2025
    )
    expect(names).toEqual(['Ann'])
  })

  it('has no champion when nobody got a pick right', () => {
    expect(computeSeasonChampionNames([{ weekId: '2025_week-1', userStats: [{ userId: 'ann', correct: 0, total: 16 }] }], users, 2025)).toEqual([])
  })
})

describe('getLikelyCompletedSeasonYear', () => {
  it('uses the previous year from January through July', () => {
    expect(getLikelyCompletedSeasonYear(new Date('2027-02-10T12:00:00Z'))).toBe(2026)
    expect(getLikelyCompletedSeasonYear(new Date('2027-07-31T12:00:00Z'))).toBe(2026)
  })

  it('uses the current year from August on', () => {
    expect(getLikelyCompletedSeasonYear(new Date('2026-08-01T12:00:00Z'))).toBe(2026)
    expect(getLikelyCompletedSeasonYear(new Date('2026-12-13T12:00:00Z'))).toBe(2026)
  })
})
