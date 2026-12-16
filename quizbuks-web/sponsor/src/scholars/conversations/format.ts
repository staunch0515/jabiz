import type { TFunction } from 'i18next'
import type { ConversationRow } from '../../conversations/api'
import { issueNumber, withIssue } from '../../qb/issue'
import { pickText } from '../../qb/legal'
import { shortDate, shortTime } from '../../rows/RowList'

const dayOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()

/**
 * A moment as the board writes it (S18), to the minute and without a zone: today "13:55", yesterday "昨天" in the
 * list and "昨天 13:55" by a message, earlier "11月29日" (with the time by a message).
 */
export function when(iso: string, now: Date, language: string, t: TFunction, withTime: boolean): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const days = Math.round((dayOf(now) - dayOf(date)) / 86_400_000)
  if (days === 0) return shortTime(date, language)
  if (days === 1) {
    return withTime ? t('conversations.yesterdayAt', { time: shortTime(date, language) }) : t('conversations.yesterday')
  }
  return shortDate(date, language, withTime)
}

/**
 * The taker's tier as the template gives it: the graph's `{lang: text}` as JSON, or plain text. A level of the
 * Sponsor's own tier graph: in `language`, else as they wrote it (`original`, their language).
 */
export function tierText(raw: string | null, language: string, original?: string | null): string {
  if (!raw?.trim()) return ''
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') return pickText(parsed as Record<string, string>, language, original).text
    if (typeof parsed === 'string') return parsed
  } catch {
    // plain text
  }
  return raw
}

/** The list row's publication: "一片叶子背后的山 · 第 3 期" (P25, board S18), the name alone in no series. */
export function publicationLine(row: ConversationRow, t: TFunction): string {
  return row.publicationName ? withIssue(row.publicationName, row, t) : ''
}

/**
 * The thread's line under the name: "答「发布」第 3 期时问的 · 合格 45 分 · 中级茶客" (board S18), leaving out what is
 * unknown (the issue in no series, P25).
 */
export function aboutLine(row: ConversationRow, language: string, t: TFunction, original?: string | null): string {
  const parts: string[] = []
  const issue = issueNumber(row, t)
  if (row.publicationName) {
    parts.push(issue ? t('conversations.askedIssue', { publication: row.publicationName, issue })
      : t('conversations.asked', { publication: row.publicationName }))
  }
  if (row.score !== null && Number.isFinite(row.score)) {
    const score = row.score.toLocaleString(language)
    parts.push(row.passed === true ? t('conversations.passedScore', { score })
      : row.passed === false ? t('conversations.failedScore', { score }) : t('conversations.score', { score }))
  }
  const tier = tierText(row.tierName, language, original)
  if (tier) parts.push(tier)
  return parts.join(' · ')
}
