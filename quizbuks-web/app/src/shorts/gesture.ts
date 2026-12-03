/**
 * Q120d: the video mode's swipes, as board ⑤c (ShortsRules) asks and board ⑤ (Shorts) draws them, as plain numbers:
 * the screens follow the finger, a fifth of the height or a quick flick turns the page, the first one pulled down
 * shrinks to show the home, the last one pushed up resists. `ShortsViewer` only feeds it the pointer's moves.
 */

/** A finger that moved this far (px) drags; less is a tap (⑤c rule 8). */
export const TAP_SLOP_PX = 6
/** The share of the screen's height a drag turns the page at (⑤c rule 3). */
export const TURN_SHARE = 1 / 5
/** A drag faster than this (px a millisecond) turns the page whatever its length (⑤c rule 3: "quickly swiped"). */
export const FLICK_SPEED = 0.5
/** How long the screens take to settle (ms), slowing at the end (⑤c rule 3). */
export const SETTLE_MS = 300
export const SETTLE_EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
/** With less motion asked for: a quick fade instead of the slide (⑤c rule 10), out and in. */
export const FADE_MS = 150
/** The last screen pushed up moves a third of the finger's way (⑤c rule 6). */
export const END_RESISTANCE = 1 / 3
/** A wheel or touchpad: one page a gesture, at least this strong and this far apart (⑤c rule 9). */
export const WHEEL_MIN_DELTA = 20
export const WHEEL_GAP_MS = 600

/** Whether a move of `dy` px is a drag rather than a tap. */
export function isDrag(dy: number): boolean {
  return Math.abs(dy) >= TAP_SLOP_PX
}

/**
 * Where a drag of `dy` px (down positive) puts the screens: `track`, the screens' own offset, and `pull`, how far the
 * whole mode is pulled down off the home (only the first screen pulled down).
 */
export function dragOffset(dy: number, { first, last }: { first: boolean; last: boolean }): { track: number; pull: number } {
  if (first && dy > 0) return { track: 0, pull: dy }
  if (last && dy < 0) return { track: dy * END_RESISTANCE, pull: 0 }
  return { track: dy, pull: 0 }
}

/** The mode pulled down by `pull` px: it moves with the finger (a little less), shrinks and rounds its corners. */
export function pullStyle(pull: number): { translate: number; scale: number; radius: number } {
  if (!(pull > 0)) return { translate: 0, scale: 1, radius: 0 }
  return {
    translate: Math.round(pull * 0.8),
    scale: Number((1 - Math.min(pull, 400) / 2500).toFixed(3)),
    radius: Math.min(24, Math.round(pull / 6)),
  }
}

/** The mode leaving for the home (as board ⑤ draws it). */
export const LEAVING = { translate: 180, scale: 0.84, radius: 24 }

/**
 * What a drag that ended after `dy` px in `ms` does on a screen `height` px high: 1 the next page, -1 the one before,
 * 0 back where it was.
 */
export function releaseOf(dy: number, ms: number, height: number): -1 | 0 | 1 {
  const fast = Math.abs(dy) / Math.max(1, ms) > FLICK_SPEED
  if (dy < -height * TURN_SHARE || (fast && dy < 0)) return 1
  if (dy > height * TURN_SHARE || (fast && dy > 0)) return -1
  return 0
}

/** A wheel's turn: 1 next, -1 before, 0 nothing (too weak, or too soon after the last page it turned). */
export function wheelStep(deltaY: number, now: number, last: number): -1 | 0 | 1 {
  if (Math.abs(deltaY) < WHEEL_MIN_DELTA || now - last < WHEEL_GAP_MS) return 0
  return deltaY > 0 ? 1 : -1
}
