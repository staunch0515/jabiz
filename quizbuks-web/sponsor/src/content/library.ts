import type { TFunction } from 'i18next'
import { pickText } from '../qb/legal'
import { QBVIEW } from '../qb/view/messages'
import { shortDate } from '../rows/RowList'
import type { QuizChanges, QuizPublication, QuizRow } from './api'

/**
 * The words of a quiz's row in the library (Q119o, board S8): which version is in use and what the draft changed since,
 * its size, the publications using it, how many passed, and what the row's button does. Pure: the page only shows
 * them, the tests pin the board's sentences.
 */

/** "第 7 题", "2 题", "标题", "简介与封面", "资料": what the draft changed since its version; empty when nothing known. */
export function changedParts(t: TFunction, changes: QuizChanges | undefined): string[] {
  if (!changes) return []
  const parts: string[] = []
  if (changes.titleChanged) parts.push(t('rows.quizzes.parts.title'))
  if (changes.headingChanged) parts.push(t('rows.quizzes.parts.heading'))
  const questions = changes.changedNos.length + changes.removedCount
  if (questions === 1 && changes.changedNos.length === 1) {
    parts.push(t('rows.quizzes.parts.question', { no: changes.changedNos[0] }))
  } else if (questions > 0) {
    parts.push(t('rows.quizzes.parts.questions', { count: questions }))
  }
  if (changes.materialsChanged) parts.push(t('rows.quizzes.parts.materials'))
  return parts
}

/** How many places the draft changed (S9 "草稿改了 1 处"). */
export function changedCount(changes: QuizChanges | undefined): number {
  if (!changes) return 0
  return (changes.titleChanged ? 1 : 0) + (changes.headingChanged ? 1 : 0) + changes.changedNos.length
    + changes.removedCount + (changes.materialsChanged ? 1 : 0)
}

/** What a draft never saved as a version still lacks to be one ("还差资料"). */
export function missingParts(t: TFunction, quiz: Pick<QuizRow, 'questionCount' | 'materialCount'>): string[] {
  const parts: string[] = []
  if (quiz.questionCount === 0) parts.push(t('rows.quizzes.parts.questionsMissing'))
  if (quiz.materialCount === 0) parts.push(t('rows.quizzes.parts.materials'))
  return parts
}

/**
 * Parts joined by the language's separator. A part may lead with a space where it starts with a number ("改了 2 题",
 * the board's spacing between Chinese and digits); only the first keeps it ("改了标题、2 题").
 */
export function joinParts(t: TFunction, parts: readonly string[]): string {
  return parts.map((part, index) => (index === 0 ? part : part.trimStart())).join(t('rows.quizzes.and'))
}

/** Whether the draft has changes not yet saved as a version (a quiz never versioned has none to compare with). */
export function hasUnsavedChanges(quiz: Pick<QuizRow, 'latestVersionNo' | 'changedSinceVersion'>): boolean {
  return quiz.latestVersionNo > 0 && quiz.changedSinceVersion
}

/**
 * The state line: "第 3 版在用 · 草稿改了第 7 题，还没存成新版本", "第 1 版在用", "还没存成版本：草稿 6 题，还差资料".
 */
export function stateLine(t: TFunction, quiz: QuizRow, changes: QuizChanges | undefined): string {
  const list = (parts: string[]) => joinParts(t, parts)
  if (quiz.latestVersionNo === 0) {
    const missing = missingParts(t, quiz)
    return t('rows.quizzes.notVersioned', { count: quiz.questionCount })
      + (missing.length > 0 ? t('rows.quizzes.stillMissing', { what: list(missing) }) : '')
  }
  const inUse = t('rows.quizzes.versionInUse', { no: quiz.latestVersionNo })
  if (!hasUnsavedChanges(quiz)) return inUse
  const parts = changedParts(t, changes)
  return `${inUse} · ${parts.length > 0 ? t('rows.quizzes.draftChanged', { what: list(parts) })
    : t('rows.quizzes.changedSince')}`
}

/** "10 题 · 3 份资料"; "6 题" without materials. */
export function sizeLine(t: TFunction, quiz: Pick<QuizRow, 'questionCount' | 'materialCount'>): string {
  const questions = t('rows.quizzes.size', { count: quiz.questionCount })
  return quiz.materialCount > 0 ? `${questions} · ${t('rows.quizzes.materials', { count: quiz.materialCount })}`
    : questions
}

/** A publication's state in the "used" line: "进行中", "草稿", "12月5日开始". */
export function publicationState(t: TFunction, publication: QuizPublication, language: string): string {
  return publication.status === 'SCHEDULED' && publication.startAt
    ? t('rows.quizzes.states.starts', { date: shortDate(new Date(publication.startAt), language) })
    : t(`rows.quizzes.states.${publication.status}`, { defaultValue: publication.status })
}

/**
 * The "used" line: "还没发布过"; "1 个发布：进行中"; "2 个发布：第 3 期进行中、第 4 期草稿"; "2 个发布：都已结束"; and, once
 * all ended, the node their passing lights ("都已结束 · 点亮「初级茶客」"). Ended ones are left out while others run.
 */
export function usedLine(t: TFunction, publications: readonly QuizPublication[], language: string): string {
  if (publications.length === 0) return t('rows.quizzes.unused')
  const open = publications.filter((publication) => publication.status !== 'ENDED')
  let what: string
  if (open.length === 0) {
    what = t('rows.quizzes.allEnded')
    // In the interface language, else as the node's map was written (the Sponsor's language, or the platform's).
    const nodes = [...new Set(publications.map((publication) => pickText(publication.node, language,
      publication.original).text)
      .filter((name) => name !== ''))]
    if (nodes.length === 1) what = t('rows.quizzes.lights', { what, name: nodes[0] })
  } else if (publications.length === 1) {
    what = publicationState(t, open[0], language)
  } else {
    what = open.map((publication) => t('rows.quizzes.issue', { no: publication.no,
      state: publicationState(t, publication, language) })).join(t('rows.quizzes.and'))
  }
  return t('rows.quizzes.usedLine', { count: publications.length, what })
}

/** A publication's states once Takers could answer it. */
const STARTED = new Set(['LIVE', 'PAUSED', 'FUNDS_SHORT', 'ENDED'])

/**
 * Board S8 (2026-12-15): "—" for a quiz never published, "还没开始" while none of its publications has gone on, else
 * "312 人合格" (the Takers who passed its publications, the counter every page shows, summed) or "还没有人合格".
 */
export function passedLine(t: TFunction, quiz: Pick<QuizRow, 'passed' | 'publications' | 'publicationCount'>): string {
  if (quiz.publicationCount === 0) return '—'
  if (!quiz.publications.some((p) => STARTED.has(p.status))) return t('rows.publication.notStarted')
  return t('passed', { ns: QBVIEW, count: quiz.passed })
}

/** The row's button: a quiz with a version is published from it ("用它发布"), a draft never saved goes on ("接着写"). */
export function rowAction(quiz: Pick<QuizRow, 'latestVersionNo'>): 'publish' | 'continue' {
  return quiz.latestVersionNo > 0 ? 'publish' : 'continue'
}
