import type { TFunction } from 'i18next'
import '../share/site/messages'

/**
 * An achievement's rule on the answers (`QbAchievement.recordRule`): its counted items (`finished`, `passed`,
 * `perfect`, `averagePercent`, `kudos`) and where and since when the answers count: any Sponsor's quizzes
 * (`allPublishers`, only the official Sponsor's achievements) or the issuer's, and only those after becoming a Taker
 * (`sinceScholar`).
 */
export interface RecordRule {
  items: Record<string, number>
  allPublishers: boolean
  sinceScholar: boolean
}

const ITEMS = ['finished', 'passed', 'perfect', 'averagePercent', 'kudos'] as const

/** The rule from a template's column (JSON text or object); null when it counts nothing. */
export function recordRuleOf(value: unknown): RecordRule | null {
  let rule: unknown = value
  if (typeof value === 'string') {
    try {
      rule = JSON.parse(value)
    } catch {
      return null
    }
  }
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return null
  const raw = rule as Record<string, unknown>
  const items = Object.fromEntries(Object.entries(raw).filter(([, n]) => typeof n === 'number')) as Record<string, number>
  if (Object.keys(items).length === 0) return null
  return { items, allPublishers: raw.allPublishers === true, sinceScholar: raw.sinceScholar === true }
}

/**
 * How an achievement on the answers is earned, as one line (boards ⑲c and BadgePublic, "怎么得到的"):
 * 「答题记录：在<issuer>合格 2 次」, or at any Sponsor, and「（成为学者之后）」 when only those count. `t` is the app's.
 */
export function recordRuleText(rule: RecordRule, company: string, t: TFunction): string {
  const items = ITEMS.filter((item) => rule.items[item] != null)
    .map((item) => t(`site.system.rule.${item}`, { n: rule.items[item], count: Number(rule.items[item]) }))
    .join(t('site.system.and'))
  const line = rule.allPublishers || !company
    ? t('site.system.how.ruleAny', { items })
    : t('site.system.how.rule', { company, items })
  return rule.sinceScholar ? t('site.system.how.sinceScholar', { rule: line }) : line
}
