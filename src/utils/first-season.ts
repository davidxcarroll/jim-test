/** The app's first official season. Data from earlier seasons is never shown. */
export const FIRST_SEASON = 2025

export function isAppSeason(season: number): boolean {
  return Number.isFinite(season) && season >= FIRST_SEASON
}

/** Clamp a season year so it never falls before the app's first season. */
export function clampToAppSeason(season: number): number {
  return Math.max(FIRST_SEASON, season)
}

/** Season years from the latest back to FIRST_SEASON, newest first. */
export function appSeasonsThrough(latest: number): number[] {
  const years: number[] = []
  for (let y = latest; y >= FIRST_SEASON; y--) years.push(y)
  return years
}
