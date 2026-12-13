'use client'

import { useLiveGame } from '@/hooks/use-live-game'
import { format } from 'date-fns'
import { getTeamDisplayName } from '@/utils/team-names'
import { formatHexColor, getTeamLogo, getTeamBackgroundAndLogo, getTeamDisplayNameWithFavorite } from '@/utils/team-utils'
import React, { useEffect, useState } from 'react'
import { subscribeToTeamColorMappingChanges, loadTeamColorMappings } from '@/store/team-color-mapping-store'
import { Game } from '@/types/nfl'
import { dateHelpers } from '@/utils/date-helpers'

interface LiveGameDisplayProps {
  gameId: string
  game?: Game
  /** CSS width for each team block (e.g. to line up with a table column). The middle block takes the rest. */
  teamBlockWidth?: string
}

function formatTeamRecord(team: { wins?: number; losses?: number; ties?: number }): string | null {
  if (team.wins == null || team.losses == null) return null
  const wins = Number(team.wins)
  const losses = Number(team.losses)
  if (Number.isNaN(wins) || Number.isNaN(losses)) return null
  const ties = team.ties == null ? 0 : Number(team.ties)
  if (!Number.isNaN(ties) && ties > 0) return `${wins}-${losses}-${ties}`
  return `${wins}-${losses}`
}

export function LiveGameDisplay({ gameId, game: fallbackGame, teamBlockWidth }: LiveGameDisplayProps) {
  const isLive = !fallbackGame || fallbackGame.status === 'live'
  const { game: liveGame, situation, loading, error } = useLiveGame({
    gameId,
    autoRefresh: isLive,
    refreshInterval: 5000,
    enabled: isLive
  })
  const game = (!isLive && fallbackGame) ? fallbackGame : (liveGame ?? fallbackGame ?? null)
  const [awayTeamStyle, setAwayTeamStyle] = useState<{ background: string; logoType: 'default' | 'dark' | 'scoreboard' | 'darkScoreboard' }>({ background: '#1a1a1a', logoType: 'dark' })
  const [homeTeamStyle, setHomeTeamStyle] = useState<{ background: string; logoType: 'default' | 'dark' | 'scoreboard' | 'darkScoreboard' }>({ background: '#1a1a1a', logoType: 'dark' })

  // Use mapping synchronously and subscribe to changes
  useEffect(() => {
    const loadMappingsAndUpdateStyles = async () => {
      // Ensure mappings are loaded
      await loadTeamColorMappings()

      if (game) {
        setAwayTeamStyle(getTeamBackgroundAndLogo(game.awayTeam))
        setHomeTeamStyle(getTeamBackgroundAndLogo(game.homeTeam))
      }
    }

    loadMappingsAndUpdateStyles()

    const unsubscribe = subscribeToTeamColorMappingChanges(() => {
      if (game) {
        setAwayTeamStyle(getTeamBackgroundAndLogo(game.awayTeam))
        setHomeTeamStyle(getTeamBackgroundAndLogo(game.homeTeam))
      }
    })
    return unsubscribe
  }, [game])

  // Debug logging to understand what data we're getting
  useEffect(() => {
    if (game) {
      console.log('🏈 LiveGameDisplay - Game data:', {
        gameId,
        awayTeam: game.awayTeam.abbreviation,
        homeTeam: game.homeTeam.abbreviation,
        awayScore: game.awayScore,
        homeScore: game.homeScore,
        status: game.status,
        quarter: game.quarter
      })
    }
    if (situation) {
      console.log('🏈 LiveGameDisplay - Situation data:', {
        quarter: situation.quarter,
        timeRemaining: situation.timeRemaining,
        down: situation.down,
        distance: situation.distance,
        fieldPosition: situation.fieldPosition
      })
    }
  }, [game, situation, gameId])

  if (!game) {
    if (loading && !error) {
      return <div className="hidden h-24 bg-gray-100 animate-pulse" />
    }
    return <div className="hidden h-24 bg-red-100 flex items-center justify-center text-red-600">Error loading game</div>
  }

  const isScheduled = game.status === 'scheduled'
  const isFinal = game.status === 'final' || game.status === 'post'
  const awayRecord = isScheduled ? formatTeamRecord(game.awayTeam) : null
  const homeRecord = isScheduled ? formatTeamRecord(game.homeTeam) : null
  const possessionId = situation?.possession ? String(situation.possession) : undefined
  const awayHasPossession = possessionId === String(game.awayTeam.id)
  const homeHasPossession = possessionId === String(game.homeTeam.id)

  // For NFL, we don't need line score calculation
  // Just show teams and scores

  // Note: This component now uses intelligent background and logo selection
  // to avoid white logos on white backgrounds
  // Available logo variations from ESPN API:
  // - default: Standard team logo
  // - dark: Dark version for light backgrounds
  // - scoreboard: Optimized for scoreboard displays
  // - darkScoreboard: Dark version optimized for scoreboard displays



  // On phones, lock team blocks to teamBlockWidth; from sm up, use the original proportional layout
  const teamBlockClass = teamBlockWidth ? 'flex-none w-[var(--team-block-w)] sm:flex-initial sm:w-full' : 'w-full'
  const teamBlockSizing = teamBlockWidth ? ({ '--team-block-w': teamBlockWidth } as React.CSSProperties) : undefined

  // Main layout
  return (
    <div className="flex flex-row overflow-hidden bg-gradient-to-b from-neutral-100 via-50 via-neutral-100 to-white">

      {/* Away Team Block */}
      <div
        className={`${teamBlockClass} flex flex-row justify-end items-center gap-4 xl:px-6 xl:py-4 px-4 py-2 text-white`}
        style={{ ...teamBlockSizing, background: awayTeamStyle.background }}
      >
        {awayRecord && (
          <span className="xl:text-base text-sm font-bold leading-none text-white">{awayRecord}</span>
        )}
        {getTeamLogo(game.awayTeam, awayTeamStyle.logoType) ? (
          <img src={getTeamLogo(game.awayTeam, awayTeamStyle.logoType)} alt={game.awayTeam.abbreviation} className="aspect-square xl:w-12 w-8 z-20 relative" />
        ) : (
          <div className="aspect-square xl:w-12 w-8 z-20 relative" />
        )}
        {!isScheduled && (
          <span className="xl:text-4xl text-2xl font-bold z-20 relative">{game.awayScore}</span>
        )}
      </div>

      {/* Date and Time Block */}
      <div className={`${teamBlockWidth ? 'flex-1 min-w-0 sm:flex-initial sm:w-1/2 sm:min-w-[auto]' : 'w-1/2'} flex flex-row items-center justify-center lg:gap-x-8 gap-x-4 lg:px-8 px-4 font-mono leading-none`}>

        {isScheduled && (
          <div className="uppercase xl:text-base sm:text-sm text-[10px] font-bold text-center leading-tight text-balance">
            {dateHelpers.formatTimeWithTimezone(game.date)}
          </div>
        )}

        {isFinal && (
          <div className="uppercase xl:text-base sm:text-sm text-[10px] font-bold text-center leading-none">FINAL</div>
        )}

        {!isScheduled && !isFinal && (
          <>
            {awayHasPossession && (
              <span className="material-symbols-sharp xl:!text-base !text-sm leading-none" aria-label="Away team has possession">sports_football</span>
            )}

            <div className="flex sm:flex-row flex-col items-center justify-center lg:gap-x-8 gap-x-4">
              {/* Quarter Display */}
              {(situation?.quarter || game?.quarter) && (

                <div className="uppercase xl:text-base sm:text-sm text-[10px] font-bold text-center leading-none">
                  {(() => {
                    const quarter = situation?.quarter || game?.quarter
                    if (quarter === 1) return '1ST'
                    if (quarter === 2) return '2ND'
                    if (quarter === 3) return '3RD'
                    if (quarter === 4) return '4TH'
                    if (quarter && quarter > 4) return 'OT'
                    return quarter ? 'Q' + quarter : 'VS'
                  })()}
                </div>
              )}

              {/* Time Remaining */}
              {situation?.timeRemaining && (
                <div className="uppercase xl:text-base sm:text-sm text-[10px] font-bold text-center leading-none">{situation.timeRemaining}</div>
              )}
            </div>

            {homeHasPossession && (
              <span className="material-symbols-sharp xl:!text-base !text-sm leading-none" aria-label="Home team has possession">sports_football</span>
            )}
          </>
        )}

      </div>


      {/* Home Team Block */}
      <div
        className={`${teamBlockClass} flex flex-row justify-start items-center gap-4 xl:px-6 xl:py-4 px-4 py-2 text-white`}
        style={{ ...teamBlockSizing, background: homeTeamStyle.background }}
      >
        {!isScheduled && (
          <span className="xl:text-4xl text-2xl font-bold z-20 relative">{game.homeScore}</span>
        )}
        {/* <div className="flex flex-col justify-center items-center z-20 relative">
          <span className="xl:text-3xl max-md:text-sm font-bold text-center uppercase leading-none max-md:mt-2">{getTeamDisplayNameWithFavorite(game.homeTeam, game, true)}</span>
        </div> */}
        {getTeamLogo(game.homeTeam, homeTeamStyle.logoType) ? (
          <img src={getTeamLogo(game.homeTeam, homeTeamStyle.logoType)} alt={game.homeTeam.abbreviation} className="aspect-square xl:w-12 w-8 z-20 relative" />
        ) : (
          <div className="aspect-square xl:w-12 w-8 z-20 relative" />
        )}
        {homeRecord && (
          <span className="xl:text-base text-sm font-bold leading-none text-white">{homeRecord}</span>
        )}
      </div>

    </div>
  );
}
