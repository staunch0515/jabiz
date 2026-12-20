import { describe, expect, it } from 'vitest'
import { clockOf } from './remaining'

describe('a playing time ("-1:03")', () => {
  it('is minutes and seconds, with hours first when there are any', () => {
    expect(clockOf(0)).toBe('0:00')
    expect(clockOf(63.9)).toBe('1:03')
    expect(clockOf(600)).toBe('10:00')
    expect(clockOf(3723)).toBe('1:02:03')
    expect(clockOf(-5)).toBe('0:00')
  })
})
