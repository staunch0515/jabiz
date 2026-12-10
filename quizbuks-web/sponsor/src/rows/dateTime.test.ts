import { describe, expect, it } from 'vitest'
import { dateTime } from './RowList'

/** Local times, as the pages show them (the browser's days). */
const at = (y: number, m: number, d: number, h: number, min: number) => new Date(y, m - 1, d, h, min)
const NOW = at(2026, 12, 10, 23, 0)
const plain = (text: string) => text.replace(/\u00a0/g, ' ')

describe('a moment as the boards write one (walk B S20-1)', () => {
  it('leave out the year in the current year', () => {
    expect(plain(dateTime(at(2026, 12, 10, 22, 8), 'zh', NOW))).toBe('12月10日 22:08')
    expect(plain(dateTime(at(2026, 12, 10, 22, 8), 'ja', NOW))).toBe('12月10日 22:08')
    expect(plain(dateTime(at(2026, 12, 10, 22, 8), 'en', NOW))).toMatch(/^Dec 10,? 22:08$/)
    expect(plain(dateTime(at(2026, 1, 3, 9, 5), 'zh', NOW))).toBe('1月3日 09:05')
  })

  it('write the year of another year', () => {
    expect(plain(dateTime(at(2025, 12, 31, 22, 8), 'zh', NOW))).toBe('2025年12月31日 22:08')
    expect(plain(dateTime(at(2025, 12, 31, 22, 8), 'ja', NOW))).toBe('2025年12月31日 22:08')
    expect(plain(dateTime(at(2025, 12, 31, 22, 8), 'en', NOW))).toMatch(/^Dec 31, 2025,? 22:08$/)
  })

  it('never the seconds, never the ISO form, and accept the server\'s text', () => {
    const text = plain(dateTime(at(2026, 12, 10, 17, 33).toISOString(), 'zh', NOW))
    expect(text).toBe('12月10日 17:33')
    expect(text).not.toMatch(/\d{1,2}:\d{2}:\d{2}|2026-/)
    expect(dateTime('not a time', 'zh', NOW)).toBe('not a time')
  })
})
