import { describe, expect, it } from 'vitest'
import { openTime, openTimeText } from './openTime'
import '@jabiz/client'
import i18next from 'i18next'
import { QBVIEW } from './messages'

const NOW = Date.parse('2026-12-02T14:00:00Z')

/** The sentence in a language (board ⑦e's table). */
function say(endAt: string | null, language: string, now = NOW): string | null {
  const open = openTime(endAt, now)
  if (!open) return null
  const { key, values } = openTimeText(open, language)
  return i18next.getFixedT(language, QBVIEW)(key, values)
}

describe('the open time, one sentence on every page (board ⑦e)', () => {
  it('has no end: 长期开放', () => {
    expect(openTime(null, NOW)).toEqual({ form: 'always' })
    expect(openTime('', NOW)).toEqual({ form: 'always' })
    expect(say(null, 'zh')).toBe('长期开放')
    expect(say(null, 'ja')).toBe('期限なし')
    expect(say(null, 'en')).toBe('Always open')
  })

  it('ends within 7 days: days and hours, cut and never rounded up', () => {
    expect(openTime('2026-12-08T22:59:00Z', NOW)).toEqual({ form: 'left', days: 6, hours: 8, minutes: 0, soon: false })
    expect(say('2026-12-08T22:59:00Z', 'zh')).toBe('还剩 6 天 8 小时')
    expect(say('2026-12-08T22:59:00Z', 'ja')).toBe('残り 6日 8時間')
    expect(say('2026-12-08T22:59:00Z', 'en')).toBe('6d 8h left')
    expect(say('2026-12-04T14:30:00Z', 'zh')).toBe('还剩 2 天')
  })

  it('under a day: hours, then minutes, soon (the warning colour)', () => {
    expect(openTime('2026-12-02T20:00:00Z', NOW)).toMatchObject({ form: 'left', days: 0, hours: 6, soon: true })
    expect(say('2026-12-02T20:00:00Z', 'zh')).toBe('还剩 6 小时')
    expect(say('2026-12-02T20:00:00Z', 'ja')).toBe('残り 6時間')
    expect(say('2026-12-02T20:00:00Z', 'en')).toBe('6h left')
    expect(say('2026-12-02T14:20:00Z', 'zh')).toBe('还剩 20 分钟')
    expect(say('2026-12-02T14:00:10Z', 'zh')).toBe('还剩 1 分钟')
  })

  it('ends later: the day it ends', () => {
    expect(openTime('2026-12-09T14:00:00Z', NOW)?.form).toBe('until')
    expect(openTime('2026-12-09T13:59:00Z', NOW)?.form).toBe('left')
    expect(say('2026-12-14T03:00:00Z', 'zh')).toBe('截止 12月14日')
    expect(say('2026-12-14T03:00:00Z', 'ja')).toBe('12月14日まで')
    expect(say('2026-12-14T03:00:00Z', 'en')).toBe('Ends Dec 14')
  })

  it('says nothing once ended or for a time that is none', () => {
    expect(openTime('2026-12-02T14:00:00Z', NOW)).toBeNull()
    expect(openTime('2026-12-01T00:00:00Z', NOW)).toBeNull()
    expect(openTime('soon', NOW)).toBeNull()
    expect(openTime('2026-12-08T00:00:00Z', 'not a time')).toBeNull()
  })
})
