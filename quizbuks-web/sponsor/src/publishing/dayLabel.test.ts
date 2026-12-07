import { describe, expect, it } from 'vitest'
import { dayLabel } from './LiveFigures'

describe('the live figures\' day labels (Q119v, board S12)', () => {
  it('writes a day as the board does: month/day without leading zeros', () => {
    expect(dayLabel('2026-12-02')).toBe('12/2')
    expect(dayLabel('2026-01-09')).toBe('1/9')
  })
})
