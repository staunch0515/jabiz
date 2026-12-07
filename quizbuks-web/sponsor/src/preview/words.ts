import type { TFunction } from 'i18next'
import type { ContentLanguage } from '../qb/api'
import type { QuizChanges } from '../content/api'
import { changedParts, joinParts } from '../content/library'
import '../content/editorMessages'
import type { Gap } from './model'
import './previewMessages'

/**
 * The words of the preview (Q119o, board S14): the header's line, the screens' names, and what Takers will meet. Pure:
 * the page only shows them, the tests pin the board's sentences.
 */

/** A list as the language says it: "视频与 2 篇文章", "a video, 2 articles and 1 PDF". */
export function listOf(t: TFunction, parts: readonly string[]): string {
  if (parts.length <= 1) return parts.join('')
  const last = parts[parts.length - 1]
  // A digit after "与" keeps a space ("视频与 2 篇文章"); after "、" or at the start it does not.
  const spaced = /^\d/.test(last) && /\p{Script=Han}$/u.test(t('previewPage.listLast')) ? ` ${last}` : last
  return parts.slice(0, -1).join(t('previewPage.listAnd')) + t('previewPage.listLast') + spaced
}

/** A sentence of one thing or of several (the content's languages have no plural forms in Chinese and Japanese). */
const many = (key: string, count: number) => `${key}${count === 1 ? 'One' : 'Many'}`

const KINDS = ['VIDEO_LINK', 'ARTICLE', 'LINK', 'PDF', 'IMAGES', 'AUDIO'] as const

/** The materials' screen, "资料：视频与 2 篇文章": each kind counted, in a fixed order. */
export function materialsScreen(t: TFunction, materials: readonly { kind: string }[]): string {
  const parts = KINDS.map((kind) => [kind, materials.filter((m) => m.kind === kind).length] as const)
    .filter(([, count]) => count > 0).map(([kind, count]) => t(many(`previewPage.kinds.${kind}`, count), { count }))
  return t('previewPage.screen.materials', { what: listOf(t, parts) })
}

/**
 * The header's line under the title: "草稿（比第 3 版改了第 7 题）· 用学者端自己的部件画 · 不算答题，学者看不到"; a
 * publication's without the draft's part.
 */
export function headerLine(t: TFunction, draft: { latestVersionNo: number; changedSinceVersion: boolean } | null,
  changes: QuizChanges | undefined): string {
  const fixed = [t('previewPage.drawn'), t('previewPage.notCounted')]
  if (!draft) return fixed.join(' · ')
  const parts = changedParts(t, changes)
  const state = draft.latestVersionNo === 0 ? t('previewPage.draft')
    : !draft.changedSinceVersion ? t('previewPage.draftSame', { no: draft.latestVersionNo })
      : parts.length > 0 ? t('previewPage.draftChanged', { no: draft.latestVersionNo, what: joinParts(t, parts) })
        : t('previewPage.draft')
  // After a full-width bracket no space before the dot (the board's "（比第 3 版改了第 7 题）· 用学者端…").
  return [state, ...fixed].join(' · ').replace('） · ', '）· ')
}

/** "第 1–6 题", "第 7 题". */
export function runName(t: TFunction, run: { from: number; to: number }): string {
  return run.from === run.to ? t('previewPage.screen.question', { no: run.from })
    : t('previewPage.screen.questions', { from: run.from, to: run.to })
}

/** The gaps of each other language, beside the base language's own (the missing explanations). */
export interface LanguageGaps {
  language: ContentLanguage
  gaps: Gap[]
}

/**
 * What Takers will meet (S14 "学者会碰到的 3 处"): per other language its title, introduction, questions and
 * explanations not written, then the questions without an explanation in one line, each naming whom it affects and what they
 * see instead. The count is of places, not lines.
 */
export function warnings(t: TFunction, ownName: (language: ContentLanguage) => string, base: ContentLanguage,
  baseGaps: readonly Gap[], others: readonly LanguageGaps[]): { count: number; lines: string[] } {
  const nos = (gaps: readonly Gap[]) => gaps.map((gap) => gap.question).join(t('previewPage.nos'))
  const name = (language: ContentLanguage) => t(`quizEditor.languageNames.${language}`)
  const lines: string[] = []
  // The board's order: each other language's gaps first, then the questions without an explanation.
  let count = 0
  for (const { language, gaps } of others) {
    const translation = gaps.filter((gap) => gap.kind === 'translation')
    count += translation.length
    const words = { language: name(language), own: ownName(language), base: name(base) }
    if (translation.some((gap) => gap.screen === 'home')) lines.push(t('previewPage.warn.title', words))
    if (translation.some((gap) => gap.screen === 'page')) lines.push(t('previewPage.warn.intro', words))
    const questions = translation.filter((gap) => gap.screen === 'questions')
    if (questions.length > 0) {
      lines.push(t(many('previewPage.warn.question', questions.length), { ...words, count: questions.length, nos: nos(questions) }))
    }
    const explanations = translation.filter((gap) => gap.screen === 'why')
    if (explanations.length > 0) {
      lines.push(t(many('previewPage.warn.explanationText', explanations.length), { ...words, count: explanations.length, nos: nos(explanations) }))
    }
  }
  const unexplained = baseGaps.filter((gap) => gap.kind === 'explanation')
  if (unexplained.length > 0) {
    lines.push(t(many('previewPage.warn.explanation', unexplained.length), { count: unexplained.length, nos: nos(unexplained),
      these: unexplained.length === 2 ? '两' : ` ${unexplained.length} ` }))
  }
  count += unexplained.length
  return { count, lines }
}

/** "5:00" for 300 seconds; null without a limit. */
export function clockOf(seconds: number | null | undefined): string | null {
  if (!seconds || seconds <= 0) return null
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** 「（值 30 学分）」 stays on one line (S14 check): the spaces inside a bracket become non-breaking. */
export function keepBracketsWhole(text: string): string {
  return text.replace(/[（(][^）)]*[）)]/g, (part) => part.replace(/ /g, '\u00a0'))
}
