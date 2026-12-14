import { describe, expect, it } from 'vitest'
import { i18nTextOf, pickText, textIn } from './text'

describe('pickText', () => {
  const tea = { zh: '茶的成就', en: 'Tea', ja: ' ' }

  it("takes the reader's language, its base for a regional one", () => {
    expect(pickText(tea, 'en')).toEqual({ text: 'Tea' })
    expect(pickText(tea, 'zh-CN')).toEqual({ text: '茶的成就' })
  })

  it("falls back to the author's original language, not to English first", () => {
    expect(pickText(tea, 'ja', 'zh')).toEqual({ text: '茶的成就', lang: 'zh' })
    expect(pickText({ zh: '只有中文' }, 'en', 'zh')).toEqual({ text: '只有中文', lang: 'zh' })
  })

  it("takes the first written by code when the author's language is unknown or has none", () => {
    expect(pickText(tea, 'ja')).toEqual({ text: 'Tea', lang: 'en' })
    expect(pickText({ zh: '只有中文' }, 'en')).toEqual({ text: '只有中文', lang: 'zh' })
    expect(pickText({ zh: '中文', en: '' }, 'ja', 'en')).toEqual({ text: '中文', lang: 'zh' })
  })

  it('reads the JSON the templates give and a plain text, and is empty for none', () => {
    expect(textIn('{"zh":"怎样推荐朋友","en":"How to refer a friend"}', 'en')).toBe('How to refer a friend')
    expect(textIn('Plain', 'ja')).toBe('Plain')
    expect(pickText(null, 'en')).toEqual({ text: '' })
    expect(pickText('', 'en')).toEqual({ text: '' })
    expect(pickText({}, 'en')).toEqual({ text: '' })
  })
})

describe('i18nTextOf', () => {
  it('parses objects and JSON, gives a plain text in every language, and null for nothing', () => {
    expect(i18nTextOf({ en: 'A' })).toEqual({ en: 'A' })
    expect(i18nTextOf('{"ja":"あ"}')).toEqual({ ja: 'あ' })
    expect(i18nTextOf('x')).toEqual({ en: 'x', zh: 'x', ja: 'x' })
    expect(i18nTextOf('  ')).toBeNull()
    expect(i18nTextOf(['a'])).toBeNull()
  })
})
