import { i18n } from '@jabiz/client'
import { describe, expect, it } from 'vitest'
import { hasIssue, issueNumber, seriesIssue, withIssue } from './issue'
import { QB } from './messages'

/** P25: the boards' words for an issue of a series (S18, S19, S33; ② ⑱). */
describe('issue', () => {
  const t = (lng: string) => i18n.getFixedT(lng, QB)
  const third = { series: '一叶一山', issueNo: 3 }

  it('is an issue only with both a series and a number', () => {
    expect(hasIssue(third)).toBe(true)
    expect(hasIssue({ series: '一叶一山', issueNo: null })).toBe(false)
    expect(hasIssue({ series: '  ', issueNo: 3 })).toBe(false)
    expect(hasIssue(null)).toBe(false)
  })

  it('writes the boards’ lines in Chinese', () => {
    const zh = t('zh')
    expect(issueNumber(third, zh)).toBe('第 3 期')
    // S18 list, S19 row, S33 preview: "<publication> · 第 3 期".
    expect(withIssue('一片叶子背后的山', third, zh)).toBe('一片叶子背后的山 · 第 3 期')
    // ②: the sponsor row's second line.
    expect(seriesIssue(third, zh)).toBe('一叶一山 · 第 3 期')
  })

  it('says it in Japanese and English too, and nothing in no series', () => {
    expect(issueNumber(third, t('ja'))).toBe('第3回')
    const en = t('en')
    expect(withIssue('Leaf', third, en)).toBe('Leaf · Issue 3')
    expect(withIssue('Leaf', {}, en)).toBe('Leaf')
    expect(seriesIssue({}, en)).toBe('')
    expect(issueNumber(undefined, en)).toBe('')
  })
})
