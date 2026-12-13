import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Game } from '@/types/nfl'
import { getFinishedWeekStats } from './finished-week-stats'

// vi.mock factories are hoisted above the imports, so the fake data they read lives in vi.hoisted.
const state = vi.hoisted(() => ({
  picksByUser: {} as Record<string, Record<string, { pickedTeam: string }> | undefined>,
  weekGames: [] as Partial<Game>[],
}))

vi.mock('@/lib/firebase', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => path,
  getDoc: async (path: string[]) => {
    const data = state.picksByUser[path[1]]
    return { exists: () => data !== undefined, data: () => data }
  },
}))
vi.mock('@/lib/espn-api', () => ({
  espnApi: { getGamesForDateRange: async () => state.weekGames },
}))

const { picksByUser } = state

const start = new Date('2025-09-03T07:00:00Z')
const end = new Date('2025-09-10T06:59:59Z')

beforeEach(() => {
  for (const k of Object.keys(picksByUser)) delete picksByUser[k]
  state.weekGames = [
    { id: '1', status: 'final', homeScore: 24, awayScore: 17, favoriteTeam: 'away' },
    { id: '2', status: 'post', homeScore: 10, awayScore: 21, favoriteTeam: 'away' },
  ]
})

describe('getFinishedWeekStats', () => {
  it('scores everyone with picks and marks the top score', async () => {
    picksByUser.ann = { '1': { pickedTeam: 'home' }, '2': { pickedTeam: 'away' } }
    picksByUser.bob = { '1': { pickedTeam: 'away' }, '2': { pickedTeam: 'away' } }
    const stats = await getFinishedWeekStats('2025_week-1', start, end, ['ann', 'bob'])
    expect(stats).toEqual([
      { userId: 'ann', correct: 2, total: 2, percentage: 100, underdogPicks: 1, underdogCorrect: 1, loneWolfCorrect: 1, isTopScore: true },
      { userId: 'bob', correct: 1, total: 2, percentage: 50, underdogPicks: 0, underdogCorrect: 0, loneWolfCorrect: 0, isTopScore: false },
    ])
  })

  it('leaves out users with no pick doc or no picks on these games', async () => {
    picksByUser.ann = { '1': { pickedTeam: 'home' } }
    picksByUser.bob = { '999': { pickedTeam: 'home' } }
    const stats = await getFinishedWeekStats('2025_week-1', start, end, ['ann', 'bob', 'cat'])
    expect(stats?.map((s) => s.userId)).toEqual(['ann'])
  })

  it('returns null until every game is final', async () => {
    state.weekGames.push({ id: '3', status: 'live', homeScore: 7, awayScore: 0 })
    picksByUser.ann = { '1': { pickedTeam: 'home' } }
    expect(await getFinishedWeekStats('2025_week-1', start, end, ['ann'])).toBeNull()
  })

  it('returns null for a week with no games', async () => {
    state.weekGames = []
    expect(await getFinishedWeekStats('2025_week-1', start, end, ['ann'])).toBeNull()
  })
})
