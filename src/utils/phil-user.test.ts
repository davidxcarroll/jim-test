import { describe, expect, it, vi } from 'vitest'
import type { Game, Team } from '@/types/nfl'
import { PHIL_USER, getPhilPicks, isPhil } from './phil-user'
import { generatePhilPicks } from './team-utils'
import { getSuperBowlPickForSeason } from './super-bowl-picks'

const team = (abbreviation: string): Team => ({
  id: abbreviation,
  name: abbreviation,
  abbreviation,
  city: '',
  division: '',
  conference: '',
})

const game = (id: string, favoriteTeam?: 'home' | 'away'): Game => ({
  id,
  date: '2026-12-13T18:00:00Z',
  homeTeam: team('HOM'),
  awayTeam: team('AWY'),
  status: 'scheduled',
  favoriteTeam,
})

describe("Phil's picks", () => {
  it('always takes the favorite', () => {
    const picks = generatePhilPicks([game('1', 'home'), game('2', 'away')])
    expect(picks['1'].pickedTeam).toBe('home')
    expect(picks['2'].pickedTeam).toBe('away')
  })

  it('skips games with no favorite instead of defaulting to home', () => {
    const picks = generatePhilPicks([game('1', 'home'), game('2')])
    expect(Object.keys(picks)).toEqual(['1'])
  })

  it('stamps each pick with a time', () => {
    const picks = generatePhilPicks([game('1', 'away')])
    expect(picks['1'].pickedAt).toBeInstanceOf(Date)
  })

  it('returns nothing for an empty week', () => {
    expect(generatePhilPicks([])).toEqual({})
  })

  it('getPhilPicks matches generatePhilPicks for the same games', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const games = [game('1', 'home'), game('2', 'away'), game('3')]
    const picks = getPhilPicks(games, '2026_week-15')
    expect(Object.fromEntries(Object.entries(picks).map(([id, p]) => [id, p.pickedTeam]))).toEqual({
      '1': 'home',
      '2': 'away',
    })
  })
})

describe('Phil the user', () => {
  it('is recognized by id only', () => {
    expect(isPhil(PHIL_USER.id)).toBe(true)
    expect(isPhil('Phil')).toBe(false)
  })

  it('has a Super Bowl pick for each app season', () => {
    expect(getSuperBowlPickForSeason(PHIL_USER, 2025)).toBe('CAR')
    expect(getSuperBowlPickForSeason(PHIL_USER, 2026)).toBe('CAR')
  })
})
