import { describe, expect, it } from 'vitest'
import { adminBrand, BRAND_NAMES } from './brand'
import { messages } from './messages'

describe('the brand (Q55b)', () => {
  it('is QuizBuks unless the build chooses another profile', () => {
    expect(BRAND_NAMES).toEqual({ en: 'QuizBuks', zh: '好好学习吧', ja: 'クイズdeおトク' })
    // The platform shows the name in the interface's language (Q61).
    expect(adminBrand('sample')).toMatchObject({ name: { en: 'Sample Quiz', zh: '示例答题', ja: 'サンプルクイズ' } })
    expect(adminBrand('sample').logo).toMatch(/^data:image\/svg\+xml/)
    expect(adminBrand('sample').favicon).toMatch(/^data:image\/png;base64,/)
    // QuizBuks's tab icon is the logo set's favicon.svg (2026-12-14), its mark the set's three colours.
    expect(adminBrand('quizbuks').favicon).toMatch(/^data:image\/svg\+xml/)
    for (const colour of ['#264653', '#33b977', '#e9c46a']) {
      expect(decodeURIComponent(adminBrand('quizbuks').logo ?? '')).toContain(`fill="${colour}"`)
    }
    expect(() => adminBrand('nope')).toThrow('no brand profile')
  })

  it('names the brand in the menu in each language, as every text that named QuizBuks', () => {
    expect((messages.en as { menu: { group: string } }).menu.group).toBe(BRAND_NAMES.en)
    expect((messages.zh as { menu: { group: string } }).menu.group).toBe(BRAND_NAMES.zh)
    expect((messages.ja as { finance?: unknown; menu: { finance: string } }).menu.finance).toBe(`${BRAND_NAMES.ja}財務`)
  })
})
