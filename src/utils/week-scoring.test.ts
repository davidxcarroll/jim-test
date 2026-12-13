import { describe, expect, it } from 'vitest'
import {
  ScoredGame,
  getPickForGame,
  getUnderdogSide,
  hasValidScores,
  isPickCorrect,
  markTopScores,
  percentageOf,
  scoreUserWeek,
} from './week-scoring'

function game(
  id: string,
  homeScore: number | undefined,
  awayScore: number | undefined,
  opts: Partial<ScoredGame> = {}
): ScoredGame {
  return { id, status: 'final', homeScore, awayScore, ...opts }
}

describe('isPickCorrect', () => {
  it('rewards picking the team with more points', () => {
    expect(isPickCorrect('home', 24, 17)).toBe(true)
    expect(isPickCorrect('away', 24, 17)).toBe(false)
    expect(isPickCorrect('away', 10, 31)).toBe(true)
    expect(isPickCorrect('home', 10, 31)).toBe(false)
  })

  it('counts no pick as wrong', () => {
    expect(isPickCorrect(undefined, 24, 17)).toBe(false)
    expect(isPickCorrect(null, 17, 24)).toBe(false)
  })

  it('treats a tie as an away win (current behavior)', () => {
    expect(isPickCorrect('away', 20, 20)).toBe(true)
    expect(isPickCorrect('home', 20, 20)).toBe(false)
  })
})

describe('getUnderdogSide', () => {
  it('is the side opposite the favorite', () => {
    expect(getUnderdogSide('home')).toBe('away')
    expect(getUnderdogSide('away')).toBe('home')
    expect(getUnderdogSide(undefined)).toBeNull()
  })
})

describe('getPickForGame', () => {
  it('finds picks by string id', () => {
    expect(getPickForGame({ '401': { pickedTeam: 'home' } }, '401')).toBe('home')
  })

  it('falls back to the numeric form of the id', () => {
    expect(getPickForGame({ '401': { pickedTeam: 'away' } }, '0401')).toBe('away')
  })

  it('is undefined when there is no pick', () => {
    expect(getPickForGame({}, '401')).toBeUndefined()
  })
})

describe('hasValidScores', () => {
  it('accepts zero but not missing or non-numeric scores', () => {
    expect(hasValidScores({ homeScore: 0, awayScore: 0 })).toBe(true)
    expect(hasValidScores({ homeScore: undefined, awayScore: 3 })).toBe(false)
    expect(hasValidScores({ homeScore: 'abc' as unknown as number, awayScore: 3 })).toBe(false)
  })
})

describe('scoreUserWeek', () => {
  const games: ScoredGame[] = [
    game('1', 24, 17, { favoriteTeam: 'home' }), // home wins, favorite wins
    game('2', 10, 21, { favoriteTeam: 'home' }), // away (underdog) wins
    game('3', 13, 20, { favoriteTeam: 'away' }), // away (favorite) wins
    game('4', 27, 3), // no favorite
  ]

  it('counts correct picks over all scored finished games', () => {
    const result = scoreUserWeek(games, {
      '1': { pickedTeam: 'home' }, // right
      '2': { pickedTeam: 'away' }, // right, underdog
      '3': { pickedTeam: 'home' }, // wrong, underdog
      // 4 not picked
    })
    expect(result).toEqual({
      correct: 2,
      total: 4,
      gamesWithPicks: 3,
      underdogPicks: 2,
      underdogCorrect: 1,
    })
  })

  it('ignores games that are not finished', () => {
    const result = scoreUserWeek(
      [game('1', 24, 17), game('2', 7, 0, { status: 'live' }), game('3', undefined, undefined, { status: 'scheduled' })],
      { '1': { pickedTeam: 'home' }, '2': { pickedTeam: 'home' }, '3': { pickedTeam: 'home' } }
    )
    expect(result.correct).toBe(1)
    expect(result.total).toBe(1)
    expect(result.gamesWithPicks).toBe(1)
  })

  it('treats "post" status as finished', () => {
    const result = scoreUserWeek([game('1', 24, 17, { status: 'post' })], { '1': { pickedTeam: 'home' } })
    expect(result.correct).toBe(1)
    expect(result.total).toBe(1)
  })

  it('leaves finished games without scores out of the total but still counts the pick as made', () => {
    const result = scoreUserWeek([game('1', 24, 17), game('2', undefined, undefined)], {
      '1': { pickedTeam: 'home' },
      '2': { pickedTeam: 'away' },
    })
    expect(result).toMatchObject({ correct: 1, total: 1, gamesWithPicks: 2 })
  })

  it('scores a week with no picks as 0 of N', () => {
    const result = scoreUserWeek(games, {})
    expect(result).toEqual({ correct: 0, total: 4, gamesWithPicks: 0, underdogPicks: 0, underdogCorrect: 0 })
  })

  it('ignores extra fields in the pick doc', () => {
    const picks = { '1': { pickedTeam: 'home' }, pickedAt: undefined } as Record<string, { pickedTeam?: string } | undefined>
    expect(scoreUserWeek(games, picks).correct).toBe(1)
  })
})

describe('percentageOf', () => {
  it('rounds to a whole percent and handles empty weeks', () => {
    expect(percentageOf(2, 3)).toBe(67)
    expect(percentageOf(10, 16)).toBe(63)
    expect(percentageOf(0, 0)).toBe(0)
  })
})

describe('markTopScores', () => {
  it('marks every user tied for the most correct', () => {
    const result = markTopScores([
      { userId: 'a', correct: 10 },
      { userId: 'b', correct: 12 },
      { userId: 'c', correct: 12 },
    ])
    expect(result.map((s) => s.isTopScore)).toEqual([false, true, true])
  })

  it('gives nobody the week when the best score is 0', () => {
    const result = markTopScores([
      { userId: 'a', correct: 0 },
      { userId: 'b', correct: 0 },
    ])
    expect(result.every((s) => !s.isTopScore)).toBe(true)
  })

  it('handles an empty week', () => {
    expect(markTopScores([])).toEqual([])
  })
})
