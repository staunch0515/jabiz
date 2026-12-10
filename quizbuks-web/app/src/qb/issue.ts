import type { TFunction } from 'i18next'

/**
 * P25: a publication's issue of its series (`series` / `issueNo` of the templates; both or neither), as the boards
 * write it: "第 3 期" alone, "一叶一山 · 第 3 期" with the series, "一片叶子背后的山 · 第 3 期" after the publication's
 * name. Shared by both SPAs (sponsor boards S10–S12, S18, S19, S33; taker boards ② ⑱).
 */
export interface Issue {
  series?: string | null
  issueNo?: number | null
}

/** Whether the publication is an issue of a series. */
export function hasIssue(issue: Issue | null | undefined): issue is { series: string; issueNo: number } {
  return !!issue?.series?.trim() && issue.issueNo != null && Number.isFinite(issue.issueNo)
}

/** "第 3 期" ("Issue 3", "第3回"); '' in no series. `t` is any translator (the key is the `qb` namespace's). */
export function issueNumber(issue: Issue | null | undefined, t: TFunction): string {
  return hasIssue(issue) ? t('issue.number', { n: issue.issueNo, ns: 'qb' }) : ''
}

/** "<name> · 第 3 期", or the name alone in no series. */
export function withIssue(name: string, issue: Issue | null | undefined, t: TFunction): string {
  const number = issueNumber(issue, t)
  return number ? `${name} · ${number}` : name
}

/** "一叶一山 · 第 3 期": the series and the issue; '' in no series. */
export function seriesIssue(issue: Issue | null | undefined, t: TFunction): string {
  return hasIssue(issue) ? withIssue(issue.series.trim(), issue, t) : ''
}
