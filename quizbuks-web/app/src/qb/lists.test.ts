import { describe, expect, it } from 'vitest'
import { joinList } from './lists'
import { PLATFORM_ORIGINAL } from './text'

describe('joinList: a list in the reader\'s language', () => {
  it('joins Chinese with 、 as the boards do', () => {
    expect(joinList(['A', 'B', 'C'], 'zh')).toBe('A、B、C')
    expect(joinList(['A', 'B'], 'zh-CN')).toBe('A、B')
  })

  it('joins English and Japanese as each language does, never with 、 in English', () => {
    expect(joinList(['Google', 'Facebook', 'LINE'], 'en')).toBe('Google, Facebook, and LINE')
    expect(joinList(['Google', 'LINE'], 'en')).toBe('Google and LINE')
    expect(joinList(['A', 'B', 'C'], 'ja')).toBe('A、B、C')
  })

  it('says one name as itself and none as nothing', () => {
    expect(joinList(['A'], 'en')).toBe('A')
    expect(joinList([], 'en')).toBe('')
  })

  it('names the platform\'s original language (as the server\'s QbTexts.PLATFORM_ORIGINAL)', () => {
    expect(PLATFORM_ORIGINAL).toBe('zh')
  })
})
