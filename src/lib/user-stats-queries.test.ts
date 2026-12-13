import { describe, expect, it } from 'vitest'
import { computeOverallRank, toWeeklyRows, SharedSeasonData } from './user-stats-queries'

const stat = (userId: string, correct: number, total = 16) => ({ userId, correct, total, isTopScore: false })

function shared(recapsById: SharedSeasonData['recapsById'], eligibleIds = ['ann', 'bob', 'cat']): SharedSeasonData {
  return { usersById: {}, eligibleIds, recapsById }
}

describe('computeOverallRank', () => {
  const currentWeekId = '2025_week-4'

  it('ranks by season total with ties sharing a rank', () => {
    const data = shared({
      '2025_week-1': [stat('ann', 10), stat('bob', 12), stat('cat', 12)],
      '2025_week-2': [stat('ann', 11), stat('bob', 9), stat('cat', 9)],
    })
    // ann 21, bob 21, cat 21 -> all first
    expect(computeOverallRank('ann', 2025, currentWeekId, data, null)).toBe(1)

    data.recapsById['2025_week-3'] = [stat('ann', 1), stat('bob', 5), stat('cat', 3)]
    // bob 26, cat 24, ann 22
    expect(computeOverallRank('bob', 2025, currentWeekId, data, null)).toBe(1)
    expect(computeOverallRank('cat', 2025, currentWeekId, data, null)).toBe(2)
    expect(computeOverallRank('ann', 2025, currentWeekId, data, null)).toBe(3)
  })

  it('leaves out preseason, Pro Bowl, out-of-range weeks and the stored current-week recap', () => {
    const data = shared({
      '2025_week-1': [stat('ann', 10), stat('bob', 9)],
      '2025_preseason-1': [stat('bob', 16)],
      '2025_pro-bowl-1': [stat('bob', 16)],
      '2025_week-19': [stat('bob', 16)],
      [currentWeekId]: [stat('bob', 16)],
    })
    expect(computeOverallRank('ann', 2025, currentWeekId, data, null)).toBe(1)
    expect(computeOverallRank('bob', 2025, currentWeekId, data, null)).toBe(2)
  })

  it('adds the finished current week from live scores', () => {
    const data = shared({ '2025_week-1': [stat('ann', 10), stat('bob', 9)] })
    const live = [
      { ...stat('ann', 5), percentage: 31, underdogPicks: 0, underdogCorrect: 0, loneWolfCorrect: 0 },
      { ...stat('bob', 8), percentage: 50, underdogPicks: 0, underdogCorrect: 0, loneWolfCorrect: 0 },
    ]
    expect(computeOverallRank('bob', 2025, currentWeekId, data, live)).toBe(1)
  })

  it('counts legacy duplicate week ids once, keeping the fuller recap', () => {
    const data = shared({
      '2025_week-1': [stat('ann', 10)],
      '2025_week-01': [stat('ann', 10), stat('bob', 12)],
    })
    expect(computeOverallRank('ann', 2025, currentWeekId, data, null)).toBe(2)
  })

  it('is null for users who are not eligible or have no recaps', () => {
    const data = shared({ '2025_week-1': [stat('ann', 10), stat('hidden', 16)] })
    expect(computeOverallRank('hidden', 2025, currentWeekId, data, null)).toBeNull()
    expect(computeOverallRank('cat', 2025, currentWeekId, data, null)).toBeNull()
  })
})

describe('toWeeklyRows', () => {
  it('labels weeks and sorts the most recent first, playoffs after week 18', () => {
    const rows = toWeeklyRows({
      '2025_week-2': { correct: 10, total: 16, isTopScore: false },
      '2025_wild-card': { correct: 4, total: 6, isTopScore: true },
      '2025_week-18': { correct: 12, total: 16, isTopScore: false },
      '2025_super-bowl': { correct: 1, total: 1, isTopScore: true },
    })
    expect(rows).toEqual([
      { week: 'SUPER BOWL', correct: 1, total: 1, percentage: 100, isTopScore: true },
      { week: 'WILD CARD', correct: 4, total: 6, percentage: 67, isTopScore: true },
      { week: 'Week 18', correct: 12, total: 16, percentage: 75, isTopScore: false },
      { week: 'Week 2', correct: 10, total: 16, percentage: 63, isTopScore: false },
    ])
  })
})
