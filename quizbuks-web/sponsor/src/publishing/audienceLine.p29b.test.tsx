// P29b (S11, S11c, S12): who a publication is for, one rule on both boards.
//  - no other condition, regions 全球: 「所有学者」 (全球 is everyone and is not printed);
//  - no other condition, chosen countries: 「所有学者 · 居住的国家或地区：日本、中国」 (S12);
//  - any other condition: 「按条件 N 条：居住在日本或中国 · 20–45 岁」 (S11c), the countries one of the N unless 全球.
import { renderHook } from '@testing-library/react'
import i18next from 'i18next'
import { afterEach, describe, expect, it } from 'vitest'
import '../messages'
import { formOf } from './api'
import { useDraftSummaries, type SummaryFacts } from './draftSummaries'

const AGE = { key: 'age', min: 20, max: 45 }
const TEA = { key: 'custom:tea', options: ['green'] }
const LINES: Record<string, string> = { age: '20–45 岁', 'custom:tea': '最常喝：绿茶' }

function audienceOf(regions: string[], regionNames: string[], conditions: SummaryFacts['conditions'], language = 'zh') {
  void i18next.changeLanguage(language)
  const { result } = renderHook(() => useDraftSummaries())
  const facts: SummaryFacts = {
    form: { ...formOf(null), audience: 'PUBLIC', regions }, rewardMethod: 'PLATFORM', quizTitle: null, versionLabel: null,
    questionCount: null, points: null, fullScore: null, missing: [], node: null, waiting: null, conditions,
    conditionLine: (condition) => LINES[condition.key], regions: regionNames.join('、'), regionNames, sharedVideo: false, billable: [],
    charged: false,
  }
  return result.current(facts).audience
}

describe('the audience line (P29b, one rule for S11, S11c and S12)', () => {
  afterEach(() => { void i18next.changeLanguage('en') })

  it('is 「所有学者」 with no condition and the regions 全球, which is not printed', () => {
    expect(audienceOf(['GLOBAL'], ['全球'], [])).toBe('所有学者')
  })

  it('is 「所有学者」 with no condition and no regions chosen yet', () => {
    expect(audienceOf([], [], [])).toBe('所有学者')
  })

  it('names the countries after 「所有学者」 when they are chosen and nothing else is (S12)', () => {
    expect(audienceOf(['JP', 'CN'], ['日本', '中国'], [])).toBe('所有学者 · 居住的国家或地区：日本、中国')
  })

  it('counts the countries as one of the conditions, written 「居住在…」 (S11c)', () => {
    expect(audienceOf(['JP', 'CN'], ['日本', '中国'], [AGE, TEA])).toBe('按条件 3 条：居住在日本或中国 · 20–45 岁 · 最常喝：绿茶')
    expect(audienceOf(['JP'], ['日本'], [AGE])).toBe('按条件 2 条：居住在日本 · 20–45 岁')
  })

  it('does not count or print 全球 among the conditions', () => {
    expect(audienceOf(['GLOBAL'], ['全球'], [AGE])).toBe('按条件 1 条：20–45 岁')
    expect(audienceOf(['GLOBAL'], ['全球'], [AGE])).not.toMatch(/全球/)
  })

  it.each([
    ['ja', '条件 2 件：日本または中国在住 · 20–45 岁', 'すべてのテイカー'],
    ['en', 'By 2 conditions: Living in 日本 or 中国 · 20–45 岁', 'All Takers'],
  ])('says the same in %s', (language, counted, everyone) => {
    expect(audienceOf(['JP', 'CN'], ['日本', '中国'], [AGE], language)).toBe(counted)
    expect(audienceOf(['GLOBAL'], ['Worldwide'], [], language)).toBe(everyone)
  })

  it('is 「只给我邀请的人」 for an invited publication, whatever the regions', () => {
    void i18next.changeLanguage('zh')
    const { result } = renderHook(() => useDraftSummaries())
    expect(result.current({
      form: { ...formOf(null), audience: 'INVITED', regions: ['JP'] }, rewardMethod: 'PLATFORM', quizTitle: null,
      versionLabel: null, questionCount: null, points: null, fullScore: null, missing: [], node: null, waiting: null,
      conditions: [], conditionLine: () => '', regions: '日本', sharedVideo: false, billable: [], charged: false,
    }).audience).toBe('只给我邀请的人')
  })
})
