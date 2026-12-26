/*
 * Q127 (docs/quizbuks/plans/impl/Q127.md §1 rule 3, §4.1): whether a taker's watching of a video publication counts,
 * as the server's `videoview.VideoViewRules` has it; both pass the cases of `video-view-cases.json`
 * (`videoview.test.ts`, `VideoViewRulesTest`). The server decides; the App applies the same rules to know when to
 * report, and takes the publication off the home once the server says it counted (or had).
 */
/** The full-screen video mode, or the video's own page. The home's previews and autoplay are neither. */
export const SURFACES = ['MODE', 'PAGE'] as const
export type Surface = (typeof SURFACES)[number]
/** The player's own clock (YouTube, Vimeo, video files) or the time on the screen with the page in front. */
export type Timer = 'PLAYER' | 'SCREEN'
export type Outcome = 'COUNTED' | 'ALREADY' | 'EXCLUDED' | 'NOT_LIVE' | 'NOT_VISIBLE' | 'WRONG_SURFACE' | 'TOO_SHORT'
  | 'DAILY_CAP' | 'NOT_VIDEO'

/** What of a publication the rules read. */
export interface RulesPublication {
  /** A video publication (`form = VIDEO`). */
  video: boolean
  publisherId: string | null
  live: boolean
  durationSec: number | null
}

/** Whether the viewer's watching never counts: the publisher or its staff. */
export function excluded(viewerId: string | null, staffOf: readonly string[], publication: RulesPublication): boolean {
  if (viewerId == null) return true
  return viewerId === publication.publisherId || staffOf.some((sponsor) => sponsor === publication.publisherId)
}

/** Whether a surface counts. */
export function fits(surface: string): boolean {
  return (SURFACES as readonly string[]).includes(surface)
}

/**
 * The seconds to watch without a break: `qb.exposure.seconds`; of a shorter video all of it, less a second (the
 * material's length is rounded, and a player's clock stops a little short of it: a video registered as 10 seconds
 * plays 9.9), at least one.
 */
export function neededSec(seconds: number, durationSec: number | null | undefined): number {
  return durationSec != null && durationSec > 0 ? Math.min(seconds, Math.max(1, durationSec - 1)) : seconds
}

/** The most `qb.video-view.daily-cap-per-user` is read as. */
export const MAX_DAILY_CAP = 10_000

/** `qb.video-view.daily-cap-per-user` as read: none, zero or less is no limit (0). */
export function dailyCap(parameter: number | null | undefined): number {
  return parameter == null || parameter <= 0 ? 0 : Math.min(parameter, MAX_DAILY_CAP)
}

/**
 * What becomes of a report (the server's `decide`). `visible` is the server's own answer to "may this taker see it"
 * (the same definition as starting an attempt); `cap` is `dailyCap`'s: 0 is no limit.
 */
export function decide(publication: RulesPublication, viewerId: string | null, staffOf: readonly string[],
  visible: boolean, surface: string | null, reportedSec: number, seconds: number, alreadyCounted: boolean,
  countedToday: number, cap: number): Outcome {
  if (!publication.video) return 'NOT_VIDEO'
  if (excluded(viewerId, staffOf, publication)) return 'EXCLUDED'
  if (alreadyCounted) return 'ALREADY'
  if (!publication.live) return 'NOT_LIVE'
  if (!visible) return 'NOT_VISIBLE'
  if (surface == null || !fits(surface)) return 'WRONG_SURFACE'
  if (reportedSec < neededSec(seconds, publication.durationSec)) return 'TOO_SHORT'
  if (cap > 0 && countedToday >= cap) return 'DAILY_CAP'
  return 'COUNTED'
}

/** Whether the publication leaves the taker's home and video mode: the server recorded the view, now or before. */
export function watched(outcome: string | null | undefined): boolean {
  return outcome === 'COUNTED' || outcome === 'ALREADY'
}
