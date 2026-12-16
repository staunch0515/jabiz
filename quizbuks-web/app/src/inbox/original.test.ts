import { describe, expect, it } from 'vitest'
import { pickText } from '../qb/text'
import { inboxRow, inboxOriginal } from './api'

/*
 * The three languages: an inbox row's title and body in the interface language, else in the author's original (the
 * row's `original`; the platform's Chinese for its own messages), never the first written by code.
 */
const row = (extra: Record<string, unknown>) => inboxRow({
  itemKind: 'MESSAGE', itemId: 'm1', type: 'SYSTEM', category: 'SYSTEM', kind: null, sender: null, sponsorName: null,
  title: { en: 'Maintenance', zh: '维护' }, body: { en: 'On Sunday.', zh: '周日。' }, markdown: false,
  publicationId: null, action: null, actionId: null, at: '2026-12-01T00:00:00Z', expiresAt: null, readAt: null,
  clickedAt: null, unread: true, ...extra,
})

describe('the inbox in the interface language, else the author\'s', () => {
  it('shows the interface language when written', () => {
    const item = row({})
    expect(pickText(item.title, 'en', inboxOriginal(item)).text).toBe('Maintenance')
    expect(pickText(item.body, 'zh', inboxOriginal(item)).text).toBe('周日。')
  })

  it('falls back to the platform\'s Chinese for its own message, not the English first by code', () => {
    const item = row({})
    expect(inboxOriginal(item)).toBe('zh')
    expect(pickText(item.title, 'ja', inboxOriginal(item))).toEqual({ text: '维护', lang: 'zh' })
    expect(pickText(item.body, 'ja', inboxOriginal(item)).text).toBe('周日。')
  })

  it('falls back to the Sponsor\'s own language for their notice, as the row gives it', () => {
    const item = row({ itemKind: 'BROADCAST', sender: 'SPONSOR', original: 'ja',
      title: { en: 'New quiz', ja: '新しいクイズ', zh: '' }, body: { ja: '本文' } })
    expect(inboxOriginal(item)).toBe('ja')
    expect(pickText(item.title, 'zh', inboxOriginal(item))).toEqual({ text: '新しいクイズ', lang: 'ja' })
    expect(pickText(item.title, 'en', inboxOriginal(item)).text).toBe('New quiz')
    expect(pickText(item.body, 'en', inboxOriginal(item)).text).toBe('本文')
  })

  it('does not guess a Sponsor\'s language the row does not give', () => {
    expect(inboxOriginal(row({ itemKind: 'BROADCAST', sender: 'SPONSOR' }))).toBeNull()
    expect(inboxOriginal(row({ itemKind: 'BROADCAST', sender: 'PLATFORM' }))).toBe('zh')
  })
})
