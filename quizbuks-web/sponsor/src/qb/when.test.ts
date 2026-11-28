import { describe, expect, it } from 'vitest'
import { formatWhen } from './when'

describe('a point in time for people (Q113 P8)', () => {
  it('gives the date and the minute, never the second', () => {
    const local = new Date(2026, 0, 31, 14, 5, 9)
    expect(formatWhen(local.toISOString(), undefined)).toBe('2026-01-31 14:05')
    expect(formatWhen(local.toISOString(), 'en-US')).toBe('01/31/2026, 02:05 PM')
    expect(formatWhen('not a time', undefined)).toBe('not a time')
  })
})
