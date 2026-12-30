import { i18n } from '@jabiz/client'
import { describe, expect, it } from 'vitest'
import { questionsLine } from './content/editorSummary'
import type { QuestionSummary } from './content/api'
import { SPONSOR } from './messages'
import { shortDate } from './rows/RowList'
import './App'
import './account/s38Messages'
import './assets/libraryMessages'
import './content/editorMessages'
import './preview/previewMessages'
import './page/s33Messages'
import './help/centreMessages'
import './publishing/s34s35Messages'

// P22 (the Sponsor app walked in Japanese and English on the real jar): what the walk found in the words, written
// down so it stays fixed. Chinese and Japanese read as they did.
const t = (lng: string) => i18n.getFixedT(lng, SPONSOR)
const summary = (points: number): QuestionSummary => ({ questionCount: 5, fullScore: 5 * points, single: 5, multiple: 0,
  unmarked: 0, firstUnmarked: null, minPoints: points, maxPoints: points, unexplained: 0 })
const NBSP = ' '

describe('points per question (S9, S11, S12, S14)', () => {
  it('say one point in English, and as before in Chinese and Japanese', () => {
    expect(questionsLine(t('en'), 5, summary(1), false)).toContain('1 point each, full score 5')
    expect(questionsLine(t('en'), 5, summary(2), false)).toContain('2 points each, full score 10')
    expect(questionsLine(t('zh'), 5, summary(1), false)).toContain('每题 1 分，满分 5')
    expect(questionsLine(t('ja'), 5, summary(1), false)).toContain('各 1 点、満点 5')
    const line = (lng: string, count: number, points: number) => t(lng)('publishing.sectionLine.questionsPoints',
      { count, points: t(lng)('publishing.sectionLine.pointsEach', { count: points }) })
    expect(line('en', 5, 1)).toBe('5 questions, 1 point each')
    expect(line('en', 1, 3)).toBe('1 question, 3 points each')
    expect(line('zh', 5, 1)).toBe('5 题、每题 1 分')
    expect(line('ja', 5, 1)).toBe('5 問・各 1 点')
    expect(t('en')('previewPage.source.pointsEach', { count: 1 })).toBe('1 point each')
  })
})

describe('English', () => {
  it('has no Chinese brackets or full-width signs (S12 「···」, the library\'s ＋ Tag)', () => {
    expect(t('en')('publishing.detail.frozen')).toBe(
      'Once submitted, the content no longer changes. To change it, copy it into a new publication from the "<0>···</0>" menu.')
    expect(t('en')('assets.library.panel.addTag')).toBe('+ Tag')
  })

  it('calls the address field E-mail on the account page, as everywhere else (S38)', () => {
    expect(t('en')('s38.email.label')).toBe('E-mail')
  })
})

describe('figures that never break inside (S10 at 390 px)', () => {
  it('keeps 「47 / 50」 and a date together', () => {
    expect(t('ja')('rows.publication.namedLeft', { prize: '試飲セット', left: 47, max: 50 })).toBe(`試飲セットの残り 47${NBSP}/${NBSP}50`)
    expect(t('en')('rows.publication.budgetLeft', { left: '3,880', max: '4,000 Kudos' })).toBe(`3,880${NBSP}/${NBSP}4,000 Kudos budget left`)
    expect(shortDate(new Date('2026-12-10T03:00:00Z'), 'en')).toBe(`Dec${NBSP}10`)
    expect(shortDate(new Date('2026-12-10T03:00:00Z'), 'en', true)).not.toContain(' ')
  })
})

describe('the same words for the same thing on every tab', () => {
  it('describes the Learners area alike on each of its tabs (S15–S19c), as the Chinese does', () => {
    const data = (i18n as unknown as { store: { data: Record<string, Record<string, unknown>> } }).store.data
    const flat = (texts: unknown, prefix = ''): [string, unknown][] => typeof texts === 'object' && texts !== null
      ? Object.entries(texts).flatMap(([key, value]) => flat(value, prefix ? `${prefix}.${key}` : key)) : [[prefix, texts]]
    const keys = flat(data.zh[SPONSOR]).filter(([, text]) => text === '答过你的知识问答的人：他们领的奖、问的问题、你发给他们的通知。')
      .map(([key]) => key)
    expect(keys.length).toBeGreaterThanOrEqual(5)
    expect(new Set(keys.map((key) => t('ja')(key)))).toEqual(new Set(['あなたのクイズに答えた人：受け取る賞品、寄せられた質問、あなたが送るお知らせ。']))
    expect(new Set(keys.map((key) => t('en')(key)))).toEqual(
      new Set(['People who took your quizzes: the prizes they claim, the questions they ask, the notices you send them.']))
  })
})

describe('the public page\'s line (S33)', () => {
  it('leaves a space after the full stop in English, before the page\'s state', () => {
    expect(t('en')('s33.lead', { name: 'Yunling Tea House' })).toBe(
      'What Learners see of Yunling Tea House in the App: the name, logo and introduction on every quiz, and your page. ')
    expect(t('en')('s33.leadNoName')).toMatch(/\. $/)
  })
})

describe('search boxes at 390 px (S3, S20)', () => {
  it('give an example short enough to show whole in the help centre', () => {
    expect(t('en')('helpCentre.placeholder')).toBe('Find a question, e.g. short of Kudos')
    expect(t('ja')('helpCentre.placeholder')).toBe('質問を探す（例：クドス不足）')
    expect(t('zh')('helpCentre.placeholder')).toBe('找问题，比如：学分不够怎么办')
  })
})

describe('the in-store prize, as the glossary and the Learner app name it (到店 = 店頭 / In store)', () => {
  it('is never "at your place", "at the shop" or 店舗 / お店', () => {
    const data = (i18n as unknown as { store: { data: Record<string, Record<string, unknown>> } }).store.data
    const texts = (value: unknown): string[] => typeof value === 'object' && value !== null
      ? Object.values(value).flatMap(texts) : typeof value === 'string' ? [value] : []
    expect(texts(data.en[SPONSOR]).filter((text) => /at your place|at the shop/i.test(text))).toEqual([])
    expect(texts(data.ja[SPONSOR]).filter((text) => /店舗|お店で/.test(text))).toEqual([])
    // 奖品 is 賞品 in Japanese everywhere (the main session, 12/10), never 景品.
    expect(texts(data.ja[SPONSOR]).filter((text) => text.includes('景品'))).toEqual([])
  })
})
