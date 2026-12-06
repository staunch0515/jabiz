import { afterEach, beforeEach, vi } from 'vitest'

/**
 * A day the tests that show dates are written for (Q123d): what they expect ("今天", "11月29日" without the year, a
 * month heading) holds on it whatever day they run. 11:00 in China, 03:00 UTC.
 */
export const FIXED_DAY = Date.parse('2026-12-05T03:00:00Z')

/**
 * Fixes the clock of every test of the file at `at`, and at once for what the file builds as it loads (call it before
 * such constants). Only `Date` is faked: timers stay real, so the pages' requests and retries run as usual; a test that
 * fakes the timers itself sets the time again after it.
 */
export function fixDay(at: number = FIXED_DAY) {
  const fix = () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(at)
  }
  fix()
  beforeEach(fix)
  afterEach(() => vi.useRealTimers())
}
