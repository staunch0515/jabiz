import { i18n } from '@jabiz/client'
import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import '../App'
import { SPONSOR } from '../messages'
import type { QuizChanges } from '../content/api'
import { emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { questionRuns } from './model'
import { previewPageMessages } from './previewMessages'
import { clockOf, headerLine, keepBracketsWhole, materialsScreen, runName, warnings } from './words'

/** Q119o: the preview says what board S14 (MoDRs 1796438545-b8a9) says, word for word. */

const zh = () => i18n.getFixedT('zh', SPONSOR) as TFunction
const own = (language: string) => ({ zh: '中文', ja: '日本語', en: 'English' })[language]!

const changes = (values: Partial<QuizChanges>): QuizChanges => ({ quizId: 'q', versionLabel: 'v1.2', versionedAt: '',
  titleChanged: false, headingChanged: false, materialsChanged: false, changedNos: [], removedCount: 0, ...values })

describe('the preview\'s words (board S14)', () => {
  it('has every text in each language', () => {
    const paths = keyPaths(previewPageMessages.en)
    for (const language of LANGUAGES) {
      expect(keyPaths(previewPageMessages[language])).toEqual(paths)
      expect(emptyTexts(SPONSOR, language).filter((key) => key.startsWith('previewPage.'))).toEqual([])
    }
  })

  it('heads the page with the draft\'s line and the languages', () => {
    const t = zh()
    expect(t('previewPage.close')).toBe('关闭预览')
    expect(t('previewPage.title', { name: '一片叶子背后的山' })).toBe('预览 · 一片叶子背后的山')
    expect(headerLine(t, { latestVersionNo: 3, changedSinceVersion: true }, changes({ changedNos: [7] })))
      .toBe('草稿（比第 3 版改了第 7 题）· 用学者端自己的部件画 · 不算答题，学者看不到')
    expect(headerLine(t, { latestVersionNo: 0, changedSinceVersion: true }, undefined))
      .toBe('草稿 · 用学者端自己的部件画 · 不算答题，学者看不到')
    expect(headerLine(t, null, undefined)).toBe('用学者端自己的部件画 · 不算答题，学者看不到')
    expect(t('previewPage.languageLeft', { name: 'English', count: 1 })).toBe('English · 差 1 处')
    expect([t('previewPage.phone'), t('previewPage.tablet')]).toEqual(['手机', '平板'])
  })

  it('lists the screens as the board does, the questions in runs split at the changed one', () => {
    const t = zh()
    expect([t('previewPage.groups.before'), t('previewPage.groups.answering', { count: 10 }),
      t('previewPage.groups.after')]).toEqual(['答题之前', '答题 · 10 题', '答完之后'])
    expect([t('previewPage.screen.home'), t('previewPage.screen.page')]).toEqual(['首页的卡片', '开始挑战页'])
    expect(materialsScreen(t, [{ kind: 'VIDEO_LINK' }, { kind: 'ARTICLE' }, { kind: 'ARTICLE' }]))
      .toBe('资料：视频与 2 篇文章')
    const runs = questionRuns(10, [7])
    expect(runs).toEqual([{ from: 1, to: 6, changed: false }, { from: 7, to: 7, changed: true },
      { from: 8, to: 10, changed: false }])
    expect(runs.map((run) => runName(t, run))).toEqual(['第 1–6 题', '第 7 题', '第 8–10 题'])
    expect(questionRuns(3, [])).toEqual([{ from: 1, to: 3, changed: false }])
    expect(questionRuns(3, [1, 3, 9])).toEqual([{ from: 1, to: 1, changed: true }, { from: 2, to: 2, changed: false },
      { from: 3, to: 3, changed: true }])
    expect([t('previewPage.unexplained', { count: 2 }), t('previewPage.changed')]).toEqual(['2 题没解析', '改过'])
    expect(t('previewPage.screen.result', { outcome: t('previewPage.outcomeNames.pass') })).toBe('结果：合格')
    expect([t('previewPage.screen.why'), t('previewPage.screen.reward')]).toEqual(['答案解析', '奖励与点亮的技能'])
    // Q119v check: under 点亮的技能 the value names the map and the points, without 点亮 again.
    expect(t('previewPage.reward.skill')).toBe('点亮的技能')
    expect(t('previewPage.reward.skillValue', { tree: '茶山', nodes: '「遮阴树与生物多样性」' }))
      .toBe('「茶山」的「遮阴树与生物多样性」')
    expect(t('previewPage.shuffled')).toBe('学者看到的题目顺序每人不同；这里按知识问答里的顺序。')
  })

  it('says the question on the phone and the panel on the right', () => {
    const t = zh()
    expect(clockOf(192)).toBe('3:12')
    expect(clockOf(null)).toBeNull()
    expect(t('previewPage.points', { kind: t('previewPage.kind.SINGLE'), count: 5 })).toBe('单选 · 5 分')
    expect([t('previewPage.next'), t('previewPage.previous', { no: 6 }), t('previewPage.following', { no: 8 })])
      .toEqual(['下一题', '‹ 第 6 题', '第 8 题 ›'])
    // Decision 6 (aced): 「（学者看不到）」 is behind an ⓘ after the box's name.
    expect([t('previewPage.viewAs'), t('previewPage.markCorrect'), t('previewPage.markCorrectHint'), t('previewPage.outcome')])
      .toEqual(['当作哪种学者看', '标出正确答案', '学者看不到。', '结果页按'])
    expect([t('previewPage.outcomes.pass', { score: 45 }), t('previewPage.outcomes.fail', { score: 30 }),
      t('previewPage.outcomes.full', { score: 50 })]).toEqual(['合格 · 45 分', '不合格 · 30 分', '满分 · 50 分'])
    expect(t('previewPage.sources')).toBe('这一屏的文字从哪里来')
    expect(t('previewPage.source.questionTexts', { count: 4 })).toBe('题目和 4 个选项')
    expect(t('previewPage.source.questionTextsDraft', { no: 7 })).toBe('知识问答 › 题目 › 第 7 题（草稿）')
    expect(t('previewPage.source.points', { points: t('previewPage.source.pointsEach', { count: 5 }) }))
      .toBe('知识问答 › 题目：每题 5 分')
    expect(t('previewPage.source.limit', { clock: '3:12' })).toBe('限时 3:12')
    expect(t('previewPage.source.limitFrom', { limit: t('quizEditor.summary.limit', { minutes: 5 }) }))
      .toBe('知识问答 › 名称、简介与封面：答题限时 5 分钟')
    expect([t('previewPage.source.inLanguage', { language: '英文' }), t('previewPage.notWritten'), t('previewPage.edit')])
      .toEqual(['英文的题目', '还没写', '去改'])
  })

  it('says what Learners will meet, counting places', () => {
    const t = zh()
    const met = warnings(t, own, 'zh',
      [{ screen: 'why', kind: 'explanation', question: 3 }, { screen: 'why', kind: 'explanation', question: 6 }],
      [{ language: 'en', gaps: [{ screen: 'questions', kind: 'translation', question: 7 },
        { screen: 'why', kind: 'explanation', question: 3 }] }])
    expect(met.count).toBe(3)
    expect(t('previewPage.warnings', { count: met.count })).toBe('学者会碰到的 3 处')
    // The board's order: the language's line first, then the explanations.
    expect(met.lines).toEqual(['英文的第 7 题没写：选 English 的学者在这一题看到中文。',
      '第 3、6 题没写解析：答案解析里这两题只有对错。'])
  })
})

describe('the reward line (Q119v, S14 check)', () => {
  it('keeps the worth in its brackets on one line', () => {
    expect(keepBracketsWhole('古树普洱试饮装 1 份（值 30 学分）')).toBe('古树普洱试饮装 1 份（值\u00a030\u00a0学分）')
    expect(keepBracketsWhole('Tea ×1 (worth 30 Kudos)')).toBe('Tea ×1 (worth\u00a030\u00a0Kudos)')
  })
})
