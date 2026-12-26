/*
 * Q127 (docs/quizbuks/plans/impl/Q127.md §1 rule 3, §4.1): whether a taker's watching of a video publication counts,
 * as the server's `videoview.VideoViewRules` has it; both pass the cases of `video-view-cases.json`
 * (`videoview.test.ts`, `VideoViewRulesTest`). The server decides; the App applies the same rules to know when to
 * report, and takes the publication off the home once the server says it counted (or had).
 */
import { neededSec } from '../exposure/rules'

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

/** The seconds to watch without a break: `qb.exposure.seconds`, or the whole video when it is shorter. */
export { neededSec }

/**
 * What becomes of a report (the server's `decide`). `visible` is the server's own answer to "may this taker see it"
 * (the same definition as starting an attempt); `cap` null is no daily cap.
 */
export function decide(publication: RulesPublication, viewerId: string | null, staffOf: readonly string[],
  visible: boolean, surface: string, reportedSec: number, seconds: number, alreadyViewed: boolean, countedToday: number,
  cap: number | null): Outcome {
  if (!publication.video) return 'NOT_VIDEO'
  if (excluded(viewerId, staffOf, publication)) return 'EXCLUDED'
  if (alreadyViewed) return 'ALREADY'
  if (!publication.live) return 'NOT_LIVE'
  if (!visible) return 'NOT_VISIBLE'
  if (!fits(surface)) return 'WRONG_SURFACE'
  if (reportedSec < neededSec(seconds, publication.durationSec)) return 'TOO_SHORT'
  if (cap != null && countedToday >= cap) return 'DAILY_CAP'
  return 'COUNTED'
}

/** Whether the publication leaves the taker's home and video mode: the server recorded the view, now or before. */
export function watched(outcome: string | null | undefined): boolean {
  return outcome === 'COUNTED' || outcome === 'ALREADY'
}
