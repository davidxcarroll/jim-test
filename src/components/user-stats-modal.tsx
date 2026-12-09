'use client'

import { Fragment, useState, useEffect, useRef, useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getTeamLogo, getTeamBackgroundAndLogo } from '@/utils/team-utils'
import { notoEmoji } from '@/utils/noto-emoji'
import { loadTeamColorMappings } from '@/store/team-color-mapping-store'
import { useCurrentWeek } from '@/hooks/use-current-week'
import { PinGloss, PIN_SHADOW } from '@/components/pin-gloss'
import {
  moviePostersQuery,
  prefetchUserStats,
  userStatsQuery,
} from '@/lib/user-stats-queries'


interface UserStatsModalProps {
  isOpen: boolean
  onClose: () => void
  userId: string
  userName: string
  /** Everyone in the viewer's People tab order; prev/next stop at either end (no wrap-around). */
  people?: Array<{ id: string; name: string }>
  onNavigate?: (user: { id: string; name: string }) => void
}

/** Prev/next animation timing: `slide` below lg, `carousel` (peek cards move into place) at lg+. */
const SLIDE_MS = 220
const CAROUSEL_MS = 380
const SWIPE_THRESHOLD_PX = 60
const EASE_IN_OUT = 'cubic-bezier(0.4, 0, 0.2, 1)'
const NEUTRAL_100 = '#f5f5f5'
const NEUTRAL_400 = '#a3a3a3' // peek card background
// Heavy drop shadow shared by the open modal and the peek cards.
const CARD_SHADOW = 'shadow-[0_30px_60px_-10px_rgba(0,0,0,0.6),0_18px_36px_-18px_rgba(0,0,0,0.5)]'

// out → (slide) in-start → in → idle, or out → (carousel) settle → idle
type SlidePhase = 'idle' | 'out' | 'in-start' | 'in' | 'settle'

export function UserStatsModal({
  isOpen,
  onClose,
  userId,
  userName,
  people = [],
  onNavigate,
}: UserStatsModalProps) {
  const [mappingsLoaded, setMappingsLoaded] = useState(false)
  const { weekInfo } = useCurrentWeek()
  const queryClient = useQueryClient()

  // Shared season data is cached across users, so later modals and prev/next are instant.
  const statsQuery = useQuery({
    ...userStatsQuery(queryClient, userId, weekInfo),
    enabled: isOpen && !!userId && !!weekInfo,
  })
  const stats = statsQuery.data?.stats ?? null
  const superBowlTeam = statsQuery.data?.superBowlTeam ?? null
  const overallRank = statsQuery.data?.overallRank ?? null
  const loading = statsQuery.isPending
  const postersQuery = useQuery({
    ...moviePostersQuery(userId, stats),
    enabled: !!stats && stats.movies.length > 0,
  })
  const moviePosters = postersQuery.data ?? []
  const postersLoading = postersQuery.isPending

  useEffect(() => {
    if (!isOpen) return
    const scrollX = window.scrollX
    const scrollY = window.scrollY
    const html = document.documentElement
    const body = document.body
    const prev = {
      htmlOverflow: html.style.overflow,
      bodyOverflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      width: body.style.width,
    }
    html.style.overflow = 'hidden'
    body.style.overflow = 'hidden'
    body.style.position = 'fixed'
    body.style.top = `-${scrollY}px`
    body.style.left = `-${scrollX}px`
    body.style.width = '100%'
    return () => {
      html.style.overflow = prev.htmlOverflow
      body.style.overflow = prev.bodyOverflow
      body.style.position = prev.position
      body.style.top = prev.top
      body.style.left = prev.left
      body.style.width = prev.width
      window.scrollTo(scrollX, scrollY)
    }
  }, [isOpen])


  useEffect(() => {
    loadTeamColorMappings().then(() => setMappingsLoaded(true))
  }, [])

  // ---- Prev/next navigation (buttons, keyboard, swipe, peeking cards) ----
  const peopleIndex = people.findIndex((p) => p.id === userId)
  const personAt = (offset: number) => {
    const i = peopleIndex + offset
    return peopleIndex >= 0 && i >= 0 && i < people.length ? people[i] : null
  }
  const prevUser = personAt(-1)
  const nextUser = personAt(1)
  const prevUser2 = personAt(-2)
  const nextUser2 = personAt(2)

  // Once this person is showing, warm the cache for whoever's either side.
  const statsLoaded = statsQuery.isSuccess
  useEffect(() => {
    if (!isOpen || !weekInfo || !statsLoaded) return
    if (prevUser) prefetchUserStats(queryClient, prevUser.id, weekInfo)
    if (nextUser) prefetchUserStats(queryClient, nextUser.id, weekInfo)
  }, [isOpen, weekInfo, statsLoaded, prevUser?.id, nextUser?.id, queryClient]) // eslint-disable-line react-hooks/exhaustive-deps

  const [slidePhase, setSlidePhase] = useState<SlidePhase>('idle')
  const [slideMode, setSlideMode] = useState<'slide' | 'carousel'>('slide')
  const [slideDir, setSlideDir] = useState<1 | -1>(1) // 1 = next: content exits left, enters from right
  const [dragX, setDragX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const touchRef = useRef<{ x: number; y: number; t: number; axis: 'x' | 'y' | null } | null>(null)
  const slideTimeoutRef = useRef<number>()

  const navigate = useCallback(
    (dir: 1 | -1) => {
      const target = dir === 1 ? nextUser : prevUser
      if (!target || !onNavigate || slidePhase !== 'idle') return
      const carousel = window.matchMedia('(min-width: 1024px)').matches
      setSlideMode(carousel ? 'carousel' : 'slide')
      setSlideDir(dir)
      setSlidePhase('out')
      slideTimeoutRef.current = window.setTimeout(() => {
        onNavigate(target)
        setDragX(0)
        // Carousel: the moved cards now look exactly like the rest layout, so snap back without animating.
        setSlidePhase(carousel ? 'settle' : 'in-start')
      }, carousel ? CAROUSEL_MS : SLIDE_MS)
    },
    [nextUser, prevUser, onNavigate, slidePhase]
  )

  // After swapping users: slide parks the new panel off-screen then slides it in;
  // carousel holds one frame with transitions off so nothing animates back.
  useEffect(() => {
    if (slidePhase === 'in-start' || slidePhase === 'settle') {
      if (panelRef.current) panelRef.current.scrollTop = 0
      const nextPhase: SlidePhase = slidePhase === 'in-start' ? 'in' : 'idle'
      let raf2 = 0
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setSlidePhase(nextPhase))
      })
      return () => {
        cancelAnimationFrame(raf1)
        cancelAnimationFrame(raf2)
      }
    }
    if (slidePhase === 'in') {
      slideTimeoutRef.current = window.setTimeout(() => setSlidePhase('idle'), SLIDE_MS)
    }
  }, [slidePhase])

  useEffect(() => () => window.clearTimeout(slideTimeoutRef.current), [])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') navigate(-1)
      else if (e.key === 'ArrowRight') navigate(1)
      else if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, navigate, onClose])

  const handleTouchStart = (e: React.TouchEvent) => {
    if (slidePhase !== 'idle' || e.touches.length !== 1) return
    const t = e.touches[0]
    touchRef.current = { x: t.clientX, y: t.clientY, t: Date.now(), axis: null }
  }

  const handleTouchMove = (e: React.TouchEvent) => {
    const start = touchRef.current
    if (!start) return
    const t = e.touches[0]
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    if (!start.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
      start.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
    }
    if (start.axis !== 'x') return
    setDragging(true)
    // Rubber-band when there's nobody further in that direction.
    const blocked = (dx > 0 && !prevUser) || (dx < 0 && !nextUser)
    setDragX(blocked ? dx * 0.25 : dx)
  }

  const handleTouchEnd = () => {
    const start = touchRef.current
    touchRef.current = null
    if (!start || start.axis !== 'x') return
    setDragging(false)
    const isFlick = Date.now() - start.t < 250 && Math.abs(dragX) > 30
    if ((dragX < -SWIPE_THRESHOLD_PX || (isFlick && dragX < 0)) && nextUser) navigate(1)
    else if ((dragX > SWIPE_THRESHOLD_PX || (isFlick && dragX > 0)) && prevUser) navigate(-1)
    else setDragX(0)
  }

  if (!isOpen || !mappingsLoaded || !weekInfo) return null

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }

  const carouselOut = slideMode === 'carousel' && slidePhase === 'out'
  const transitionsOff = dragging || slidePhase === 'in-start' || slidePhase === 'settle'
  const carouselTransition = transitionsOff
    ? 'none'
    : ['transform', 'height', 'background-color'].map((prop) => `${prop} ${CAROUSEL_MS}ms ${EASE_IN_OUT}`).join(', ')

  let panelTransform = `translateX(${dragX}px)`
  if (carouselOut) {
    // Shrink into the peek slot on the side we're leaving.
    panelTransform = slideDir === 1 ? 'translateX(calc(8rem - 50vw - 50%))' : 'translateX(calc(50vw + 50% - 8rem))'
  } else if (slidePhase === 'out') {
    panelTransform = `translateX(${-slideDir * 100}vw)`
  } else if (slidePhase === 'in-start') {
    panelTransform = `translateX(${slideDir * 100}vw)`
  }
  const panelTransition = transitionsOff
    ? 'none'
    : carouselOut
      ? carouselTransition
      : `transform ${SLIDE_MS}ms ${slidePhase === 'out' ? 'cubic-bezier(0.4, 0, 1, 1)' : 'cubic-bezier(0, 0, 0.2, 1)'}`

  // Peek cards (lg+). Each has a rest pose and, while the carousel moves, a target pose per direction.
  const PEEK_LEFT = 'translate(calc(-100% + 8rem), -50%)'
  const PEEK_RIGHT = 'translate(calc(100% - 8rem), -50%)'
  const OFF_LEFT = 'translate(-100%, -50%)'
  const OFF_RIGHT = 'translate(100%, -50%)'
  // Name in a peek card's visible 8rem strip: rotated 90° on the left, -90° on the right,
  // at the same size as the open modal's name.
  const peekName = (name: string, side: 'left' | 'right', visible: boolean, style?: React.CSSProperties) => (
    <span
      aria-hidden
      className={`pointer-events-none absolute inset-y-0 ${side === 'left' ? 'right-0' : 'left-0'} flex w-32 items-center justify-center overflow-hidden`}
      style={{
        opacity: visible ? 1 : 0,
        transition: transitionsOff ? 'none' : `opacity ${CAROUSEL_MS / 2}ms ease-out`,
        ...style,
      }}
    >
      <span
        className={`font-jim xl:text-7xl lg:text-6xl leading-10 capitalize whitespace-nowrap ${side === 'left' ? 'rotate-90' : '-rotate-90'}`}
      >
        {name}
      </span>
    </span>
  )

  const peekCard = (
    key: string,
    side: 'left' | 'right',
    name: string,
    rest: string,
    moving: { dir: 1 | -1; transform: string; toCenter?: boolean }[],
    onClick?: () => void,
    label?: string
  ) => {
    const move = carouselOut ? moving.find((m) => m.dir === slideDir) : undefined
    const style: React.CSSProperties = {
      transform: move?.transform ?? rest,
      transition: carouselTransition,
      // Grows into the full modal as it reaches the center.
      ...(move?.toCenter ? { height: 'calc(100% - 1rem)', backgroundColor: NEUTRAL_100 } : {}),
    }
    const className = `absolute ${side === 'left' ? 'left-0' : 'right-0'} top-1/2 hidden lg:block h-[50vh] w-[42rem] overflow-hidden bg-neutral-400 text-black ${CARD_SHADOW}`
    // The name fades out on the card that's becoming the open modal.
    const nameLabel = peekName(name, side, !move?.toCenter)
    return onClick ? (
      <button key={key} type="button" aria-label={label} onClick={onClick} className={className} style={style}>
        {nameLabel}
      </button>
    ) : (
      <div key={key} aria-hidden className={`pointer-events-none ${className}`} style={style}>
        {nameLabel}
      </div>
    )
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-hidden overscroll-none bg-black/50 p-2"
      onClick={handleBackdropClick}
    >
      {/* Incoming cards wait just off-screen and slide into the peek slot */}
      {prevUser2 && peekCard('prev2', 'left', prevUser2.name, OFF_LEFT, [{ dir: -1, transform: PEEK_LEFT }])}
      {nextUser2 && peekCard('next2', 'right', nextUser2.name, OFF_RIGHT, [{ dir: 1, transform: PEEK_RIGHT }])}

      {prevUser &&
        peekCard(
          'prev',
          'left',
          prevUser.name,
          PEEK_LEFT,
          [
            { dir: 1, transform: OFF_LEFT },
            { dir: -1, transform: 'translate(calc(50vw - 50%), -50%)', toCenter: true },
          ],
          () => navigate(-1),
          `Previous: ${prevUser.name}`
        )}
      {nextUser &&
        peekCard(
          'next',
          'right',
          nextUser.name,
          PEEK_RIGHT,
          [
            { dir: -1, transform: OFF_RIGHT },
            { dir: 1, transform: 'translate(calc(-50vw + 50%), -50%)', toCenter: true },
          ],
          () => navigate(1),
          `Next: ${nextUser.name}`
        )}

      <div
        ref={panelRef}
        className={`relative bg-neutral-100 max-w-2xl w-full h-full overscroll-contain ${CARD_SHADOW} ${carouselOut ? 'overflow-hidden' : 'overflow-y-auto'}`}
        style={{
          transform: panelTransform,
          transition: panelTransition,
          touchAction: 'pan-y',
          // Shrinks into a peek card as it leaves the center.
          ...(carouselOut ? { height: '50vh', backgroundColor: NEUTRAL_400 } : {}),
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
      {/* As the open modal shrinks into a peek slot, its name fades in on the strip that stays visible. */}
      <span className="hidden lg:contents">
        {peekName(userName, slideDir === 1 ? 'left' : 'right', carouselOut, {
          // Absolute inside a scroll container: offset by the scroll so it covers the visible box.
          top: carouselOut ? panelRef.current?.scrollTop ?? 0 : 0,
          bottom: 'auto',
          height: '100%',
          zIndex: 20,
        })}
      </span>
      <div
        style={{
          opacity: carouselOut ? 0 : 1,
          transition: transitionsOff ? 'none' : `opacity ${CAROUSEL_MS / 2}ms ease-out`,
        }}
      >

        {/* Header */}
        <div className="sticky top-0 z-10 bg-neutral-100 shadow-[0_1px_0_#000000] p-1">
          <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-2">

            {(() => {
              const teamStyle = superBowlTeam ? getTeamBackgroundAndLogo(superBowlTeam) : null
              return (
                <div
                  className={`relative justify-self-start xl:w-20 xl:h-20 w-10 h-10 flex items-center justify-center p-1 aspect-square rounded-full ${PIN_SHADOW}`}
                  style={{
                    backgroundColor: teamStyle ? teamStyle.background : (superBowlTeam?.color ? `#${superBowlTeam.color}` : '#1a1a1a')
                  }}
                >
                  <PinGloss />
                  {superBowlTeam && (
                    <img
                      src={getTeamLogo(superBowlTeam, teamStyle?.logoType || 'dark')}
                      alt={superBowlTeam.name}
                      className="w-[90%] h-[90%] object-contain"
                      onError={(e) => {
                        console.error('❌ Failed to load team logo:', superBowlTeam.name, e)
                      }}
                    />
                  )}
                </div>
              )
            })()}

            <h2 className="min-w-0 font-jim xl:text-7xl lg:text-6xl md:text-5xl text-4xl text-center leading-10 capitalize">
              {userName}
            </h2>

            {/* <div className="xl:text-4xl sm:text-2xl whitespace-nowrap">
            🔥🔥🔥
            </div> */}

            <div className="justify-self-end flex shrink-0 items-center xl:gap-0.5">
              <button
                type="button"
                onClick={() => navigate(-1)}
                disabled={!prevUser}
                aria-label={prevUser ? `Previous: ${prevUser.name}` : 'Previous'}
                className="w-7 h-7 md:w-8 md:h-8 xl:w-10 xl:h-10 flex items-center justify-center disabled:opacity-20 disabled:cursor-default"
              >
                <span className="material-symbols-sharp !text-[20px] md:!text-[24px] xl:!text-[28px]">keyboard_arrow_left</span>
              </button>
              <button
                type="button"
                onClick={() => navigate(1)}
                disabled={!nextUser}
                aria-label={nextUser ? `Next: ${nextUser.name}` : 'Next'}
                className="w-7 h-7 md:w-8 md:h-8 xl:w-10 xl:h-10 flex items-center justify-center disabled:opacity-20 disabled:cursor-default"
              >
                <span className="material-symbols-sharp !text-[20px] md:!text-[24px] xl:!text-[28px]">keyboard_arrow_right</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="w-7 h-7 md:w-8 md:h-8 xl:w-10 xl:h-10 flex items-center justify-center"
              >
                <span className="material-symbols-sharp !text-[20px] md:!text-[24px] xl:!text-[28px]">close</span>
              </button>
            </div>

          </div>
        </div>

        {/* Content */}
        <div className="xl:p-6 p-4 xl:space-y-3 space-y-2">
          {loading ? (
            <div className="text-center py-6">
              <div className="text-xl max-xl:text-sm font-bold uppercase">Loading...</div>
            </div>
          ) : stats ? (
            <>
              {/* Overall Success Rate - only show if there are picks */}
              {stats?.overall && stats.overall.total > 0 && (
                <>
                  <div className="flex flex-row items-center justify-center gap-1 max-xl:text-sm font-bold uppercase">
                    <div className="w-full text-left">
                      {overallRank ? `#${overallRank} Overall` : 'Overall'}
                    </div>
                    <div className="w-full text-left leading-none">
                      {stats.overall.correct}/{stats.overall.total}
                    </div>
                    <div className="w-full text-left">
                      {stats.overall.percentage}%
                    </div>
                  </div>
                  <hr className="border-t-[1px] border-black" />
                </>
              )}

              {/* Weekly Breakdown */}
              {stats && stats.weekly.some(week => week.total > 0) && (
              <div className="xl:space-y-2 space-y-1">
              {stats.weekly.filter(week => week.total > 0).map((week, index) => (
                <Fragment key={index}>
                {index > 0 && <hr className="border-t-[1px] border-black/10" />}
                <div className="flex flex-row items-center justify-center gap-1 max-xl:text-sm font-bold uppercase">
                  <div className="w-full text-left">
                    {week.week}
                  </div>
                  <div className="w-full text-left leading-none">
                    {week.correct}/{week.total}
                  </div>
                  <div className="w-full text-left">
                    <span className="inline-flex items-center justify-center gap-1">
                      {week.percentage}%
                      {week.isTopScore && (
                        <span title="Top Score" className="ml-0.5 text-orange-600" role="img">{notoEmoji('🔥')}</span>
                      )}
                    </span>
                  </div>
                </div>
                </Fragment>
              ))}
              </div>
              )}
              {stats && stats.weekly.filter(week => week.total > 0).length === 0 && (
                <div className="text-center py-4 text-black/50 max-xl:text-sm font-bold uppercase">
                  No picks recorded yet
                </div>
              )}

              {/* Top 10 Movies */}
              {stats?.movies && stats.movies.length > 0 && (
                <>
                  <hr className="border-t-[1px] border-black" />

                  {/* <h2 className="font-jim xl:text-7xl lg:text-6xl md:text-5xl text-4xl text-center leading-10">Top 10 Movies</h2> */}

                  <h2 className="font-bold uppercase text-left max-xl:text-sm">Top 10 Movies</h2>



                  {/* Image list */}
                  {/* {postersLoading ? (
                    <div className="text-center py-4">
                      <div className="text-sm font-bold uppercase">Loading...</div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-5 gap-2 max-xl:gap-1">
                      {Array.from({ length: 10 }).map((_, index) => {
                        // Find the movie poster whose position matches (index + 1)
                        const poster = moviePosters.find(p => p.position === index + 1)
                        if (poster && poster.title && poster.title.trim() !== '') {
                          return (
                            <div key={index} className="relative">
                              <div className="aspect-[2/3] shadow-[0_0_0_1px_#000000] overflow-hidden flex items-center justify-center">
                                {poster.posterUrl ? (
                                  <img
                                    src={poster.posterUrl}
                                    alt={poster.title}
                                    className="w-full h-full object-cover"
                                    loading="lazy"
                                  />
                                ) : (
                                  <span className="material-symbols-sharp text-6xl text-black/30">screenshot_frame</span>
                                )}
                              </div>
                            </div>
                          )
                        } else {
                          // Empty slot placeholder with position number (index + 1)
                          return (
                            <div key={index} className="relative">
                              <div className="aspect-[2/3] shadow-[0_0_0_1px_#000000] overflow-hidden flex items-center justify-center">
                                <span className="text-3xl font-bold text-black/20 select-none">{index + 1}</span>
                              </div>
                            </div>
                          )
                        }
                      })}
                    </div>
                  )} */}

                  <div className="grid lg:grid-cols-3 grid-cols-2 xl:gap-2 gap-1">
                    {stats.movies.map((movie, index) => {
                      const poster = moviePosters.find(p => p.position === stats.moviePositions[index])

                      return (
                        <div
                          key={index}
                          tabIndex={0}
                          className="group relative aspect-[2/3] overflow-hidden shadow-[0_0_0_1px_#000000] bg-gray-200 outline-none"
                        >
                          {postersLoading ? (
                            <div className="w-full h-full flex items-center justify-center">
                              <span className="material-symbols-sharp text-4xl text-black/30">hourglass_empty</span>
                            </div>
                          ) : poster && poster.posterUrl ? (
                            <img
                              src={poster.posterUrl}
                              alt={movie}
                              className="w-full h-full object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <span className="material-symbols-sharp text-4xl text-black/30">screenshot_frame</span>
                            </div>
                          )}

                          <div className="absolute inset-0 flex items-center justify-center p-2 bg-black/50 text-white font-chakra font-bold leading-none text-center text-balance xl:text-base text-sm opacity-0 group-hover:opacity-100 group-focus:opacity-100">
                            <span>
                              #{stats.moviePositions[index]}
                              <br />
                              {movie}
                            </span>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                </>
              )}
            </>
          ) : (
            <div className="text-center py-6">
              <div className="text-xl max-xl:text-sm font-bold uppercase">No data available</div>
            </div>
          )}
        </div>
      </div>
      </div>
    </div>
  )
}
