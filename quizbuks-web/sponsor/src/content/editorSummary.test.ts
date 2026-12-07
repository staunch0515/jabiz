import { i18n } from '@jabiz/client'
import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import '../App'
import { SPONSOR } from '../messages'
import { spacedName } from '../ai/AiTranslatePanel'
import type { QuizChanges, QuestionSummary } from './api'
import {
  beforeVersionLine,
  headerState,
  headingSummary,
  materialsSummary,
  productsSummary,
  questionsLine,
  rateLine,
  topicsSummary,
  versionsSummary,
} from './editorSummary'
import { quizEditorMessages } from './editorMessages'
import { emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'

/** Q119o: the quiz editor says what board S9 (MoDRs 1796438545-b8a9) says, word for word. */

const zh = () => i18n.getFixedT('zh', SPONSOR) as TFunction

const changes = (values: Partial<QuizChanges>): QuizChanges => ({ quizId: 'q', versionLabel: 'v1.2', versionedAt: '',
  titleChanged: false, headingChanged: false, materialsChanged: false, changedNos: [], removedCount: 0, ...values })

const summary = (values: Partial<QuestionSummary> = {}): QuestionSummary => ({ questionCount: 10, fullScore: 50,
  single: 9, multiple: 1, unmarked: 0, firstUnmarked: null, minPoints: 5, maxPoints: 5, unexplained: 2, ...values })

describe('the quiz editor\'s words (board S9)', () => {
  it('has every text in each language', () => {
    const paths = keyPaths(quizEditorMessages.en)
    for (const language of LANGUAGES) {
      expect(keyPaths(quizEditorMessages[language])).toEqual(paths)
      expect(emptyTexts(SPONSOR, language).filter((key) => key.startsWith('quizEditor.'))).toEqual([])
    }
  })

  it('says the version in use and how many places the draft changed', () => {
    const t = zh()
    expect(headerState(t, { latestVersionNo: 3, changedSinceVersion: true }, changes({ changedNos: [7] })))
      .toBe('第 3 版在用 · 草稿改了 1 处')
    expect(headerState(t, { latestVersionNo: 3, changedSinceVersion: false }, undefined)).toBe('第 3 版在用')
    expect(headerState(t, { latestVersionNo: 0, changedSinceVersion: true }, undefined)).toBe('还没存成版本')
    expect(t('quizEditor.saveAs', { no: 4 })).toBe('存成第 4 版')
    expect(t('quizEditor.preview')).toBe('像学者一样答一遍')
  })

  it('says what the next version still lacks, then that the draft does not touch what runs', () => {
    const t = zh()
    expect(beforeVersionLine(t, 4, { questions: 10, summary: summary(), title: 'T',
      gaps: [{ language: 'en', count: 1, questionNos: [7] }] }))
      .toBe('存成第 4 版之前还差：英文的第 7 题。改草稿不影响正在进行的发布。')
    expect(beforeVersionLine(t, 4, { questions: 10, summary: summary(), title: 'T', gaps: [] }))
      .toBe('改草稿不影响正在进行的发布。')
    expect(beforeVersionLine(t, 1, { questions: 0, summary: summary({ questionCount: 0 }), title: 'T',
      gaps: [{ language: 'ja', count: 4, questionNos: [] }] }))
      .toBe('存成第 1 版之前还差：题目、日文的 4 处。改草稿不影响正在进行的发布。')
    expect(beforeVersionLine(t, 2, { questions: 3, title: 'T', gaps: [],
      summary: summary({ unmarked: 1, firstUnmarked: { questionId: 'k', no: 2 } }) }))
      .toBe('存成第 2 版之前还差：第 2 题的正确答案。改草稿不影响正在进行的发布。')
  })

  it('says each closed section in a line', () => {
    const t = zh()
    expect(headingSummary(t, { language: 'zh', translationLanguages: ['ja', 'en'], timeLimitSec: 300 }))
      .toBe('中文、日文、英文都有 · 答题限时 5 分钟')
    expect(materialsSummary(t, [{ kind: 'VIDEO_LINK', title: '一片叶子背后的山', durationSec: 380 },
      { kind: 'ARTICLE', title: 'a', durationSec: null }, { kind: 'ARTICLE', title: 'b', durationSec: null }]))
      .toBe('视频「一片叶子背后的山」6 分 20 秒 · 文章 2 篇')
    expect(productsSummary(t, ['古树普洱试饮装', '一叶一山礼盒'])).toBe('古树普洱试饮装 · 一叶一山礼盒（学者答完后看到）')
    expect(topicsSummary(t, ['茶', '普洱', '云南', '生物多样性'])).toBe('茶 · 普洱 · 云南 · 生物多样性')
    expect(versionsSummary(t, { latestVersionNo: 3, changedSinceVersion: true },
      [{ versionNo: 3, versionedAt: '2026-11-25T03:00:00Z' }, { versionNo: 2, versionedAt: '2026-11-20T03:00:00Z' },
        { versionNo: 1, versionedAt: '2026-11-10T03:00:00Z' }], changes({ changedNos: [7] }), 'zh'))
      .toBe('第 3 版（11月25日）在用 · 第 2 版、第 1 版 · 草稿比第 3 版改了第 7 题')
  })

  it('says the questions\' line and a question\'s share answered right', () => {
    const t = zh()
    expect(questionsLine(t, 10, summary(), false)).toBe('10 题 · 每题 5 分，满分 50 · 单选 9、多选 1 · 2 题还没写解析')
    expect(questionsLine(t, 3, summary({ minPoints: 1, maxPoints: 3, fullScore: 6, unexplained: 0 }), false))
      .toBe('3 题 · 满分 6 · 单选 9、多选 1')
    expect(questionsLine(t, 4, summary(), true)).toBe('4 题')
    // A count of none is left out (board S9).
    expect(questionsLine(t, 10, summary({ single: 10, multiple: 0, unexplained: 0 }), false))
      .toBe('10 题 · 每题 5 分，满分 50 · 单选 10')
    expect(questionsLine(t, 2, summary({ single: 0, multiple: 2, unexplained: 0, fullScore: 10 }), false))
      .toBe('2 题 · 每题 5 分，满分 10 · 多选 2')
    expect(rateLine(t, 0.18)).toBe('学者答对的只有 18%')
    expect(t('quizEditor.questions.ai', { count: 300 })).toBe('AI 出题 · 本月还能出约 300 题')
    expect(t('quizEditor.question.editing', { no: 7 })).toBe('第 7 题 · 正在改')
    expect(t('quizEditor.questions.fold', { from: 8, to: 10 })).toBe('第 8 – 10 题')
  })

  it('puts a space before a Latin language name in Chinese ("翻译成 English")', () => {
    expect(`翻译成${spacedName('English', 'zh')}`).toBe('翻译成 English')
    expect(`翻译成${spacedName('日本語', 'zh')}`).toBe('翻译成日本語')
    expect(spacedName('English', 'en')).toBe('English')
  })
})
