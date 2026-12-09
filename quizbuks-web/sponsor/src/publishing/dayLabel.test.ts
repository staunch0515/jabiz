import { describe, expect, it } from 'vitest'
import { claimParts, dayLabel } from './LiveFigures'

describe('the live figures\' day labels (Q119v, board S12)', () => {
  it('writes a day as the board does: month/day without leading zeros', () => {
    expect(dayLabel('2026-12-02')).toBe('12/2')
    expect(dayLabel('2026-01-09')).toBe('1/9')
  })
})

describe('the prizes sent, split as board S12 writes them (P15)', () => {
  it('adds up to the prizes won and leaves out the parts that are zero', () => {
    expect(claimParts(3, { collected: 0, waiting: 0 })).toEqual([['unclaimed', 3]])
    expect(claimParts(12, { collected: 9, waiting: 3 })).toEqual([['collected', 9], ['waiting', 3]])
    expect(claimParts(10, { collected: 4, waiting: 1 })).toEqual([['collected', 4], ['unclaimed', 5], ['waiting', 1]])
    expect(claimParts(0, { collected: 0, waiting: 0 })).toEqual([])
  })
})
