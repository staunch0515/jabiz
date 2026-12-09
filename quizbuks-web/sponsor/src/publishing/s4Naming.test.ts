import { describe, expect, it } from 'vitest'
import { scoreRange } from './draftSummaries'
import { timeLeft } from './LiveFigures'
import { versionNo } from './naming'

/** S-4: the numbers the Sponsor pages write as the boards do (S10–S12). */
describe('S-4 numbers as the boards write them', () => {
  it('names a version by its number, not the server label (「第 3 版」)', () => {
    expect(versionNo('v1.0')).toBe('1')
    expect(versionNo('v1.2')).toBe('3')
    expect(versionNo('v1.10')).toBe('11')
    expect(versionNo('第 3 版')).toBe('第 3 版')
  })

  it('writes a tier of one score as one number, a range with an en dash (「4 分」, 「40–50 分」)', () => {
    expect(scoreRange('4', '4')).toBe('4')
    expect(scoreRange(40, 50)).toBe('40–50')
  })

  it('says hours under a day, never 「0 天」 (S12 「6 小时 / 后截止」)', () => {
    const now = new Date('2026-12-02T05:00:00Z')
    const at = (hours: number) => ({ status: 'LIVE' as const, endAt: new Date(now.getTime() + hours * 3_600_000).toISOString() })
    expect(timeLeft(at(6), now)).toEqual({ unit: 'hours', count: 6 })
    expect(timeLeft(at(23.6), now)).toEqual({ unit: 'hours', count: 23 })
    // P15: whole hours as the start page's 「还剩 5 小时」 beside it, not rounded to 6.
    expect(timeLeft(at(5.9), now)).toEqual({ unit: 'hours', count: 5 })
    expect(timeLeft(at(25), now)).toEqual({ unit: 'days', count: 1 })
    expect(timeLeft(at(0.5), now)).toEqual({ unit: 'minutes', count: 30 })
  })
})
