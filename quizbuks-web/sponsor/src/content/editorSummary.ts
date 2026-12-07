import type { TFunction } from 'i18next'
import type { ContentLanguage } from '../qb/api'
import { shortDate } from '../rows/RowList'
import type { Material, Quiz, QuizChanges, QuestionSummary, VersionRow } from './api'
import { changedCount, changedParts, joinParts } from './library'
import './editorMessages'

/**
 * The words of the quiz editor (Q119o, board S9): its header's state, what the next version still lacks, each closed
 * section's line and the questions' line. Pure: the page only shows them, the tests pin the board's sentences.
 */

/** A language as the editor's sentences name it ("英文"), not as the switch does ("English"). */
export const languageName = (t: TFunction, language: ContentLanguage) => t(`quizEditor.languageNames.${language}`)

/** "第 3 版在用 · 草稿改了 1 处"; "还没存成版本". */
export function headerState(t: TFunction, quiz: Pick<Quiz, 'latestVersionNo' | 'changedSinceVersion'>,
  changes: QuizChanges | undefined): string {
  if (quiz.latestVersionNo === 0) return t('quizEditor.notVersioned')
  const inUse = t('quizEditor.versionInUse', { no: quiz.latestVersionNo })
  if (!quiz.changedSinceVersion) return inUse
  const count = changedCount(changes)
  return `${inUse} · ${count > 0 ? t('quizEditor.changedPlaces', { count }) : t('quizEditor.changed')}`
}

/** Per other language, what it still lacks: the questions' numbers when only questions, else how many texts. */
export interface LanguageGap {
  language: ContentLanguage
  /** Texts missing or out of date, of any kind. */
  count: number
  /** The numbers of the questions holding them, when those are the whole gap and few (else empty). */
  questionNos: number[]
}

/**
 * What saving the next version still lacks (S9, under the sections): "存成第 4 版之前还差：英文的第 7 题。" then, always,
 * "改草稿不影响正在进行的发布。".
 */
export function beforeVersionLine(t: TFunction, next: number, { questions, summary, gaps, title }: {
  questions: number
  summary: Pick<QuestionSummary, 'unmarked' | 'firstUnmarked'> | undefined
  gaps: readonly LanguageGap[]
  title: string
}): string {
  const parts: string[] = []
  if (title.trim() === '') parts.push(t('quizEditor.missing.title'))
  if (questions === 0) parts.push(t('quizEditor.missing.questions'))
  if (summary && summary.unmarked === 1 && summary.firstUnmarked) {
    parts.push(t('quizEditor.missing.correct', { no: summary.firstUnmarked.no }))
  } else if (summary && summary.unmarked > 1) {
    parts.push(t('quizEditor.missing.correctMany', { count: summary.unmarked }))
  }
  for (const gap of gaps) {
    if (gap.count === 0) continue
    const language = languageName(t, gap.language)
    parts.push(gap.questionNos.length > 0
      ? t('quizEditor.missing.inLanguageQuestions', { language, nos: gap.questionNos.join(t('quizEditor.and')) })
      : t('quizEditor.missing.inLanguagePlaces', { language, count: gap.count }))
  }
  const before = parts.length > 0 ? t('quizEditor.before', { no: next, what: joinParts(t, parts) }) : ''
  return `${before}${t('quizEditor.note')}`
}

/** "中文、日文、英文都有 · 答题限时 5 分钟". */
export function headingSummary(t: TFunction, quiz: Pick<Quiz, 'language' | 'translationLanguages' | 'timeLimitSec'>):
  string {
  const languages = [quiz.language, ...quiz.translationLanguages.filter((l) => l !== quiz.language)]
  const said = languages.length > 1
    ? t('quizEditor.summary.languagesAll', { list: languages.map((l) => languageName(t, l)).join(t('quizEditor.and')) })
    : t('quizEditor.summary.languagesOne', { language: languageName(t, quiz.language) })
  const limit = quiz.timeLimitSec
  const time = limit == null || limit <= 0 ? t('quizEditor.summary.noLimit')
    : limit % 60 === 0 ? t('quizEditor.summary.limit', { minutes: limit / 60 })
      : t('quizEditor.summary.limitSeconds', { minutes: Math.floor(limit / 60), seconds: limit % 60 })
  return `${said} · ${time}`
}

/** "视频「一片叶子背后的山」6 分 20 秒 · 文章 2 篇": each video by its title and length, the others counted by kind. */
export function materialsSummary(t: TFunction, materials: readonly Pick<Material, 'kind' | 'title' | 'durationSec'>[]):
  string {
  if (materials.length === 0) return t('quizEditor.summary.noMaterials')
  const videos = materials.filter((m) => m.kind === 'VIDEO_LINK')
  const parts: string[] = []
  if (videos.length <= 2) {
    for (const video of videos) {
      const duration = video.durationSec ? t('quizEditor.summary.duration', {
        minutes: Math.floor(video.durationSec / 60), seconds: video.durationSec % 60 }) : ''
      parts.push((video.title
        ? t('quizEditor.summary.video', { title: video.title, duration })
        : t('quizEditor.summary.videoUntitled', { duration })).trim())
    }
  }
  const kinds = ['VIDEO_LINK', 'ARTICLE', 'LINK', 'PDF', 'IMAGES', 'AUDIO'] as const
  for (const kind of kinds) {
    if (kind === 'VIDEO_LINK' && videos.length <= 2) continue
    const count = materials.filter((m) => m.kind === kind).length
    if (count > 0) parts.push(t(`quizEditor.summary.kinds.${kind}`, { count }))
  }
  return parts.join(' · ')
}

/** "古树普洱试饮装 · 一叶一山礼盒（学者答完后看到）". */
export function productsSummary(t: TFunction, names: readonly string[]): string {
  return names.length === 0 ? t('quizEditor.summary.noProducts')
    : t('quizEditor.summary.products', { names: names.join(' · ') })
}

/** "茶 · 普洱 · 云南 · 生物多样性". */
export function topicsSummary(t: TFunction, names: readonly string[]): string {
  return names.length === 0 ? t('quizEditor.summary.noTopics') : names.join(' · ')
}

/** "第 3 版（11月25日）在用 · 第 2 版、第 1 版 · 草稿比第 3 版改了第 7 题". */
export function versionsSummary(t: TFunction, quiz: Pick<Quiz, 'latestVersionNo' | 'changedSinceVersion'>,
  versions: readonly Pick<VersionRow, 'versionNo' | 'versionedAt'>[], changes: QuizChanges | undefined,
  language: string): string {
  if (quiz.latestVersionNo === 0) return t('quizEditor.summary.noVersion')
  const latest = versions.find((v) => v.versionNo === quiz.latestVersionNo)
  const parts = [latest?.versionedAt
    ? t('quizEditor.summary.versionInUse', { no: quiz.latestVersionNo,
      date: shortDate(new Date(latest.versionedAt), language) })
    : t('quizEditor.versionInUse', { no: quiz.latestVersionNo })]
  const older = versions.filter((v) => v.versionNo < quiz.latestVersionNo).sort((a, b) => b.versionNo - a.versionNo)
  if (older.length > 0) {
    parts.push(older.map((v) => t('quizEditor.summary.version', { no: v.versionNo })).join(t('quizEditor.and')))
  }
  const changed = changedParts(t, changes)
  if (quiz.changedSinceVersion && changed.length > 0) {
    parts.push(t('quizEditor.summary.draftChanged', { no: quiz.latestVersionNo, what: joinParts(t, changed) }))
  }
  return parts.join(' · ')
}

/** "10 题 · 每题 5 分，满分 50 · 单选 9、多选 1 · 2 题还没写解析" (a survey: how many only). */
export function questionsLine(t: TFunction, count: number, summary: QuestionSummary | undefined, survey: boolean):
  string {
  const parts = [t('quizEditor.questions.count', { count })]
  if (!survey && summary && count > 0) {
    parts.push(summary.minPoints === summary.maxPoints
      ? t('quizEditor.questions.each', { points: summary.minPoints, score: summary.fullScore })
      : t('quizEditor.questions.full', { score: summary.fullScore }))
    // A count of none is left out (board S9): "单选 10", not "单选 10、多选 0".
    if (summary.single > 0 && summary.multiple > 0) {
      parts.push(t('quizEditor.questions.choices', { single: summary.single, multiple: summary.multiple }))
    } else if (summary.single > 0) parts.push(t('quizEditor.questions.singleOnly', { single: summary.single }))
    else if (summary.multiple > 0) parts.push(t('quizEditor.questions.multipleOnly', { multiple: summary.multiple }))
    if (summary.unexplained > 0) parts.push(t('quizEditor.questions.unexplained', { count: summary.unexplained }))
  }
  return parts.join(' · ')
}

/** "学者答对的只有 18%" (below half), "学者答对的有 72%". */
export function rateLine(t: TFunction, rate: number): string {
  const percent = Math.round(rate * 100)
  return percent < 50 ? t('quizEditor.question.rateLow', { rate: percent }) : t('quizEditor.question.rate', { rate: percent })
}

/** The letter of an option at its place (A, B, C…). */
export const optionLetter = (index: number) => String.fromCharCode(65 + index)
