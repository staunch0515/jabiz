import type { TranslationInput } from '../tree/texts'
import { runProcess, runQuery } from '@jabiz/client'
import type { I18nText } from '../qb/legal'

/*
 * The achievement catalog's writes and the rule's preview (Q119j, board S13b), typed by hand after
 * `AchievementProcesses.SaveInput` / `RetireInput`, Q118d-2's `AchievementReawards.ReawardInput` and the template
 * `qb.sponsor.achievement-rule-preview`. Sponsor-only, so not in the shared `qb/`. The catalog itself is read by
 * `tree/skills.ts` (the skill page shows the same achievements).
 */

export const ACHIEVEMENT = {
  save: 'QB_ACHIEVEMENT_SAVE',
  retire: 'QB_ACHIEVEMENT_RETIRE',
  reaward: 'QB_ACHIEVEMENT_REAWARD',
  rulePreview: 'qb.sponsor.achievement-rule-preview',
  changedCode: 'QB_ACHIEVEMENT_CHANGED',
} as const

/** A rule on the answers (`RecordRule`): the items given; `treeId`, `since` and `averageMin` narrow them. */
export interface RecordRule {
  finished?: number | null
  passed?: number | null
  perfect?: number | null
  averagePercent?: number | null
  averageMin?: number | null
  kudos?: number | null
  treeId?: string | null
  since?: string | null
}

/** The rule's items the panel offers, in the board's order (答完 · 合格 · 满分 · 平均得分率 · 学分). */
export const RULE_ITEMS = ['finished', 'passed', 'perfect', 'averagePercent', 'kudos'] as const
export type RuleItem = (typeof RULE_ITEMS)[number]

/** What `averageMin` is when the rule asks for an average and none was set (not drawn; the plan's rule). */
export const DEFAULT_AVERAGE_MIN = 10

export interface AchievementOutput {
  achievementId: string
  status: string
  revision: number
}

export function saveAchievement(input: { achievementId: string | null; baseRevision: number | null; name: I18nText;
  description: I18nText | null; recordRule: RecordRule | null
  /** S13bt: translations changed on the translate view (`node` null), each made from the present original. */
  translations?: TranslationInput[] }): Promise<AchievementOutput> {
  return runProcess<AchievementOutput>(ACHIEVEMENT.save, input)
}

export function retireAchievement(achievementId: string, baseRevision: number): Promise<AchievementOutput> {
  return runProcess<AchievementOutput>(ACHIEVEMENT.retire, { achievementId, baseRevision })
}

export function reawardAchievement(achievementId: string): Promise<{ reawardId: string; status: string }> {
  return runProcess(ACHIEVEMENT.reaward, { achievementId })
}

/** How many meet a rule now; null under the minimum group or where the template does not give it. */
export async function previewRule(rule: RecordRule, achievementId: string | null): Promise<number | null> {
  const params: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(rule)) if (value != null) params[key] = value
  if (achievementId) params.achievementId = achievementId
  const row = (await runQuery<Record<string, unknown>>(ACHIEVEMENT.rulePreview, { params, limit: 1 })).items[0]
  return row?.meeting == null ? null : Number(row.meeting)
}

/** The quarter of the threshold the 「在路上」 line counts from (rounded up; the plan's rule). */
export const onRoadFrom = (threshold: number) => Math.max(1, Math.ceil(threshold / 4))
