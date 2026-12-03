import { describe, expect, it } from 'vitest'
import { dragOffset, END_RESISTANCE, isDrag, pullStyle, releaseOf, TAP_SLOP_PX, wheelStep, WHEEL_GAP_MS } from './gesture'

// Board ⑤c (ShortsRules), rule by rule.
describe('the video mode\'s swipes (⑤c)', () => {
  it('takes a move under 6px as a tap, from 6px a drag (rule 8)', () => {
    expect(isDrag(TAP_SLOP_PX - 1)).toBe(false)
    expect(isDrag(-(TAP_SLOP_PX - 1))).toBe(false)
    expect(isDrag(TAP_SLOP_PX)).toBe(true)
    expect(isDrag(-TAP_SLOP_PX)).toBe(true)
  })

  it('moves the screens with the finger in the middle (rule 2)', () => {
    expect(dragOffset(-120, { first: false, last: false })).toEqual({ track: -120, pull: 0 })
    expect(dragOffset(80, { first: false, last: false })).toEqual({ track: 80, pull: 0 })
  })

  it('pulls the whole mode off the home on the first screen pulled down, the screens staying (rule 5)', () => {
    expect(dragOffset(100, { first: true, last: false })).toEqual({ track: 0, pull: 100 })
    expect(dragOffset(-100, { first: true, last: false })).toEqual({ track: -100, pull: 0 })
  })

  it('moves the last screen pushed up a third of the finger\'s way (rule 6)', () => {
    expect(dragOffset(-90, { first: false, last: true })).toEqual({ track: -90 * END_RESISTANCE, pull: 0 })
    expect(dragOffset(90, { first: false, last: true })).toEqual({ track: 90, pull: 0 })
  })

  it('shrinks and rounds the mode as it is pulled down, never past a limit', () => {
    expect(pullStyle(0)).toEqual({ translate: 0, scale: 1, radius: 0 })
    expect(pullStyle(-10)).toEqual({ translate: 0, scale: 1, radius: 0 })
    expect(pullStyle(100)).toEqual({ translate: 80, scale: 0.96, radius: 17 })
    const far = pullStyle(2000)
    expect(far.scale).toBe(0.84)
    expect(far.radius).toBe(24)
  })

  it('turns the page past a fifth of the height, or on a quick flick, else goes back (rule 3)', () => {
    const height = 800
    expect(releaseOf(-161, 1000, height)).toBe(1)
    expect(releaseOf(161, 1000, height)).toBe(-1)
    expect(releaseOf(-159, 1000, height)).toBe(0)
    expect(releaseOf(159, 1000, height)).toBe(0)
    // 60px in 100ms is 0.6px/ms: a flick.
    expect(releaseOf(-60, 100, height)).toBe(1)
    expect(releaseOf(60, 100, height)).toBe(-1)
    // 40px in 100ms is 0.4px/ms: not one.
    expect(releaseOf(-40, 100, height)).toBe(0)
    expect(releaseOf(0, 0, height)).toBe(0)
  })

  it('turns one page a wheel gesture: strong enough, and apart from the last (rule 9)', () => {
    expect(wheelStep(19, 10_000, 0)).toBe(0)
    expect(wheelStep(20, 10_000, 0)).toBe(1)
    expect(wheelStep(-40, 10_000, 0)).toBe(-1)
    expect(wheelStep(100, 10_000, 10_000 - WHEEL_GAP_MS + 1)).toBe(0)
    expect(wheelStep(100, 10_000, 10_000 - WHEEL_GAP_MS)).toBe(1)
  })
})
