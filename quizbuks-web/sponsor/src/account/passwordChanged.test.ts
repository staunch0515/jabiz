import { describe, expect, it } from 'vitest'
import { passwordDay } from './passwordChanged'

describe('passwordDay (S38 ①)', () => {
  const now = new Date('2026-12-02T14:00:00+09:00')
  it('says month and day within the year, with the year before it', () => {
    expect(passwordDay('2026-10-03T01:00:00Z', 'zh', now)).toBe('10月3日')
    expect(passwordDay('2025-10-03T01:00:00Z', 'zh', now)).toBe('2025年10月3日')
    expect(passwordDay('2026-10-03T01:00:00Z', 'en', now)).toBe('October 3')
  })
  it('is empty when unknown', () => {
    expect(passwordDay(null, 'zh', now)).toBe('')
    expect(passwordDay('nonsense', 'zh', now)).toBe('')
  })
})
