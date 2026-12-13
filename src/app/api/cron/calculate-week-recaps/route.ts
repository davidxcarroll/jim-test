import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/firebase'
import { collection, getDocs, doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore'
import { espnApi } from '@/lib/espn-api'
import { getWeekKey } from '@/utils/date-helpers'
import { assertCronAuthorized } from '@/lib/api-auth'
import { resolveRecapSeasonContext } from '@/utils/recap-season'
import { isHiddenUser } from '@/utils/hidden-user'
import { countLoneWolfPicks } from '@/utils/lone-wolf'

export async function POST(request: NextRequest) {
  const authError = assertCronAuthorized(request)
  if (authError) return authError

  try {
    console.log('📊 Starting automatic week recap calculation (checking for missing/incorrect weeks)...')

    const seasonCtx = await resolveRecapSeasonContext()
    if (!seasonCtx) {
      console.error('❌ Could not resolve NFL season for week recaps')
      return NextResponse.json(
        { error: 'Could not resolve NFL season for week recaps' },
        { status: 500 }
      )
    }

    const season = seasonCtx.season
    console.log(
      `📅 Recap season: ${season}${seasonCtx.offSeason ? ' (off-season finalize)' : ''}`
    )

    const allWeeks = await espnApi.getAllAvailableWeeks(season)
    console.log(`📅 Found ${allWeeks.length} weeks for season ${season}`)

    // Get all existing week recaps
    const weekRecapsSnapshot = await getDocs(collection(db, 'weekRecaps'))
    const existingRecaps = new Map(
      weekRecapsSnapshot.docs.map(doc => [doc.id, doc.data()])
    )
    console.log(`💾 Found ${existingRecaps.size} existing week recaps`)

    // Get all users
    const usersSnapshot = await getDocs(collection(db, 'users'))
    const users = usersSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    } as any)).filter((user: any) => user.displayName && !isHiddenUser(user))
    console.log(`👥 Found ${users.length} users`)

    const results: Array<{ weekId: string; success: boolean; message: string; userCount?: number; recalculated?: boolean }> = []
    const today = new Date()

    // Process each week that's in the past
    for (const week of allWeeks) {
      // Skip current week and future weeks
      if (week.endDate > today) {
        continue
      }

      // Use getWeekKey to ensure consistent formatting with how picks are stored
      const weekKey = getWeekKey(week.weekType, week.week, week.label)
      
      const weekId = `${week.season}_${weekKey}`
      const existingRecap = existingRecaps.get(weekId)

      // Skip if recap already exists, unless it might be incorrect
      if (existingRecap) {
        // Check if recap might be incorrect (calculated before week ended)
        const recapCalculatedAt = existingRecap.calculatedAt?.toDate?.() || new Date(existingRecap.calculatedAt || 0)
        const weekEnded = week.endDate < today
        
        // If week ended after recap was calculated, it might be incorrect - recalculate it
        if (weekEnded && recapCalculatedAt < week.endDate) {
          console.log(`⚠️  ${weekId} - recap calculated before week ended, will recalculate`)
        } else {
          console.log(`⏭️  Skipping ${weekId} - recap already exists and appears correct`)
          continue
        }
      }

      console.log(`🔄 Calculating recap for ${weekId}...`)

      try {
        // Fetch games for this week
        const weekGames = await espnApi.getGamesForDateRange(week.startDate, week.endDate)
        console.log(`🎮 Found ${weekGames.length} games for ${weekId}`)

        // Only calculate if there are finished games
        const finishedGames = weekGames.filter(g => g.status === 'final' || g.status === 'post')
        if (finishedGames.length === 0) {
          console.log(`⏭️  Skipping ${weekId} - no finished games yet`)
          results.push({ weekId, success: false, message: 'No finished games' })
          continue
        }

        // Calculate stats for each user
        // ⚠️ CRITICAL: We ONLY READ user picks here - NEVER modify them
        // User picks are sacred and must never be changed by automated processes
        const userStats = []
        const picksByUser: Record<string, any> = {}
        for (const user of users) {
          try {
            // READ ONLY - getDoc is read-only, never use setDoc/updateDoc/deleteDoc on picks
            const userPicksDoc = await getDoc(doc(db, 'users', user.id, 'picks', weekId))
            const userPicks = userPicksDoc.exists() ? userPicksDoc.data() : {}
            let correct = 0
            let gamesWithPicks = 0
            let underdogPicks = 0
            let underdogCorrect = 0

            // For each finished game, check if user picked and if correct (string key to match storage); track underdog picks
            for (const game of finishedGames) {
              const gameKey = String(game.id)
              const pick = userPicks[gameKey]?.pickedTeam ?? userPicks[game.id as any]?.pickedTeam
              if (pick) gamesWithPicks++
              const homeScore = Number(game.homeScore) || 0
              const awayScore = Number(game.awayScore) || 0
              const homeWon = homeScore > awayScore
              const pickCorrect = (pick === 'home' && homeWon) || (pick === 'away' && !homeWon)
              if (pick && pickCorrect) correct++

              const favorite = game.favoriteTeam
              const underdog = favorite === 'home' ? 'away' : favorite === 'away' ? 'home' : null
              if (underdog !== null && pick === underdog) {
                underdogPicks++
                if (pickCorrect) underdogCorrect++
              }
            }

            const total = finishedGames.length
            // Only include user in this week's recap if they made at least one pick — otherwise they "missed" the week (asterisk / missing weeks on /stats).
            if (total > 0 && gamesWithPicks > 0) {
              picksByUser[user.id] = userPicks
              const percentage = Math.round((correct / total) * 100)
              userStats.push({
                userId: user.id,
                correct,
                total,
                percentage,
                underdogPicks,
                underdogCorrect
              })
            }
          } catch (error) {
            console.error(`❌ Error calculating stats for user ${user.id} in week ${weekId}:`, error)
          }
        }

        // Find top score
        const maxCorrect = Math.max(...userStats.map(s => s.correct), 0)
        const winnerIds = userStats.filter(s => s.correct === maxCorrect && maxCorrect > 0).map(s => s.userId)

        // Add isTopScore flag to each user's stats
        const loneWolfByUser = countLoneWolfPicks(weekGames, picksByUser)
        const userStatsWithTopScore = userStats.map(stat => ({
          ...stat,
          loneWolfCorrect: loneWolfByUser[stat.userId] ?? 0,
          isTopScore: winnerIds.includes(stat.userId)
        }))

        // Save to Firestore - ONLY writing to weekRecaps collection, NEVER touching user picks
        const weekRecapData = {
          weekId,
          season: String(week.season),
          week: weekKey,
          calculatedAt: serverTimestamp(),
          userStats: userStatsWithTopScore
        }

        await setDoc(doc(db, 'weekRecaps', weekId), weekRecapData)
        const wasRecalculated = !!existingRecap
        console.log(`✅ ${wasRecalculated ? 'Recalculated' : 'Saved'} week recap for ${weekId}: ${userStatsWithTopScore.length} users`)

        results.push({
          weekId,
          success: true,
          message: wasRecalculated ? 'Recalculated and updated' : 'Calculated and saved',
          userCount: userStatsWithTopScore.length,
          recalculated: wasRecalculated
        })
      } catch (error) {
        console.error(`❌ Error calculating recap for ${weekId}:`, error)
        results.push({
          weekId,
          success: false,
          message: error instanceof Error ? error.message : 'Unknown error'
        })
      }
    }

    const successCount = results.filter(r => r.success).length
    const failCount = results.filter(r => !r.success).length

    console.log(`📊 Week recap calculation complete: ${successCount} succeeded, ${failCount} failed`)

    return NextResponse.json({
      success: true,
      message: `Processed ${results.length} weeks: ${successCount} succeeded, ${failCount} failed`,
      results,
      summary: {
        total: results.length,
        succeeded: successCount,
        failed: failCount
      }
    })

  } catch (error) {
    console.error('❌ Error in automatic week recap calculation:', error)
    return NextResponse.json(
      { 
        error: 'Failed to calculate week recaps',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    )
  }
}

