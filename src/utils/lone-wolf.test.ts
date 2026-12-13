import { describe, expect, it } from 'vitest'
import { countLoneWolfPicks } from './lone-wolf'

describe('countLoneWolfPicks', () => {
  const games = [
    { id: '1', status: 'final', homeScore: 20, awayScore: 10 },
    { id: '2', status: 'post', homeScore: 7, awayScore: 14 },
    { id: '3', status: 'final', homeScore: 3, awayScore: 3 },
    { id: '4', status: 'in', homeScore: 9, awayScore: 0 },
  ]

  it('credits only a pick nobody else got right', () => {
    const counts = countLoneWolfPicks(games, {
      ann: { '1': { pickedTeam: 'home' }, '2': { pickedTeam: 'away' } },
      bob: { '1': { pickedTeam: 'away' }, '2': { pickedTeam: 'away' } },
      cat: { '1': { pickedTeam: 'away' } },
    })
    expect(counts).toEqual({ ann: 1 })
  })

  it('skips ties and unfinished games', () => {
    const counts = countLoneWolfPicks(games, {
      ann: { '3': { pickedTeam: 'home' }, '4': { pickedTeam: 'home' } },
      bob: { '3': { pickedTeam: 'away' }, '4': { pickedTeam: 'away' } },
    })
    expect(counts).toEqual({})
  })
})
