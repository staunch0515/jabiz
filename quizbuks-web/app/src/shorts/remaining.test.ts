import { describe, expect, it } from 'vitest'
import { clockOf, remaining } from './remaining'

const NOW = Date.parse('2026-12-02T14:00:00Z')

describe('how long a publication is still open (board ⑤: "还剩…")', () => {
  it('counts whole days from a day on, not soon', () => {
    expect(remaining('2026-12-08T20:00:00Z', NOW)).toEqual({ unit: 'days', count: 6, soon: false })
    expect(remaining('2026-12-03T14:00:00Z', NOW)).toEqual({ unit: 'days', count: 1, soon: false })
  })

  it('counts hours, then minutes, under a day, soon (said in the warning colour)', () => {
    expect(remaining('2026-12-02T20:00:00Z', NOW)).toEqual({ unit: 'hours', count: 6, soon: true })
    expect(remaining('2026-12-03T13:59:00Z', NOW)).toEqual({ unit: 'hours', count: 23, soon: true })
    expect(remaining('2026-12-02T14:20:00Z', NOW)).toEqual({ unit: 'minutes', count: 20, soon: true })
    expect(remaining('2026-12-02T14:00:10Z', NOW)).toEqual({ unit: 'minutes', count: 1, soon: true })
  })

  it('says nothing once ended, or without a valid end', () => {
    expect(remaining('2026-12-02T14:00:00Z', NOW)).toBeNull()
    expect(remaining('2026-12-01T00:00:00Z', NOW)).toBeNull()
    expect(remaining(null, NOW)).toBeNull()
    expect(remaining('', NOW)).toBeNull()
    expect(remaining('soon', NOW)).toBeNull()
  })
})

describe('a playing time ("-1:03")', () => {
  it('is minutes and seconds, with hours first when there are any', () => {
    expect(clockOf(0)).toBe('0:00')
    expect(clockOf(63.9)).toBe('1:03')
    expect(clockOf(600)).toBe('10:00')
    expect(clockOf(3723)).toBe('1:02:03')
    expect(clockOf(-5)).toBe('0:00')
  })
})
