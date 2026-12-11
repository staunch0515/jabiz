import { api, runProcess, runQuery, unwrap } from '@jabiz/client'
import { AUDIENCE } from './ids'

/*
 * Customer matching (docs/quizbuks/plans/Q47-audience.md): the criteria a taker may tell of themselves and a sponsor
 * may aim a publication at. The list mirrors `audience.AudienceCriteria.ALL` in backend/quizbuks (keys, options,
 * bounds); the server checks every value again, the pages only offer them. Labels are in `qb/messages.ts` under
 * `audience.<key>` and `audience.<key>Options.<option>`.
 */

export type CriterionKind = 'SET' | 'RANGE'

/**
 * Q119r (`AudienceCriterion.Source`): where a taker's value comes from. `ANSWER`: they tell it (the profile's questions);
 * `PROFILE`: the profile itself (the city picked from the list); `DERIVED`: worked out from the account and what they
 * did, never asked.
 */
export type CriterionSource = 'ANSWER' | 'PROFILE' | 'DERIVED'

/**
 * Board S11's group of 「＋ 加条件」 a built-in criterion is in: 学者资料, 在我这里 (P30: what they did with the
 * publication's Sponsor) or 在好好学习吧 (what they did on the platform).
 */
export type CriterionGroup = 'profile' | 'here' | 'platform'

export interface Criterion {
  key: string
  kind: CriterionKind
  /** The options of a set, in the order shown. */
  options: readonly string[]
  /** A taker may tell several options (interests); otherwise one. */
  multiple: boolean
  /** A range's bounds (an age). */
  min?: number
  max?: number
  /** Q119r: where the value comes from (absent: `ANSWER`; custom items are answers too). */
  source?: CriterionSource
  /** Q119r: the group of 「＋ 加条件」 (absent: `profile`). */
  group?: CriterionGroup
  /** Q119r: a set whose options are not a fixed list (cities, achievements): `options` is empty. */
  open?: boolean
  /** Q119r: a range a condition gives the least of (「至少 N 个月」), in this unit (`publishing.audience.<unit>`). */
  atLeast?: 'months' | 'times'
}

/** The youngest age a birth year may give (the terms' minimum) and the earliest birth year. */
export const MIN_AGE = 13
export const EARLIEST_BIRTH_YEAR = 1900

export const CRITERIA: readonly Criterion[] = [
  { key: 'gender', kind: 'SET', options: ['FEMALE', 'MALE', 'OTHER', 'NO_ANSWER'], multiple: false },
  // The profile keeps the birth year; a publication aims at ages.
  { key: 'age', kind: 'RANGE', options: [], multiple: false, min: MIN_AGE, max: 100 },
  {
    key: 'occupation', kind: 'SET', multiple: false,
    options: ['STUDENT', 'EMPLOYEE', 'CIVIL_SERVANT', 'SELF_EMPLOYED', 'PART_TIME', 'HOMEMAKER', 'RETIRED', 'OTHER'],
  },
  {
    key: 'interest', kind: 'SET', multiple: true,
    // Q119r: 茶 (board S11's 「兴趣 · 茶 旅行」), after 美食.
    options: ['FOOD', 'TEA', 'TRAVEL', 'TECHNOLOGY', 'CULTURE', 'SPORTS', 'FASHION', 'BEAUTY', 'FINANCE', 'PARENTING',
      'GAMES', 'MUSIC', 'BOOKS', 'OUTDOORS', 'PETS'],
  },
  // Q119r (board S11): the city picked from the list (`qb/cities.ts`, `cityKey`), written with the profile.
  { key: 'city', kind: 'SET', options: [], multiple: false, source: 'PROFILE', open: true },
  // The account's language (its mail language, else the default), never asked.
  { key: 'language', kind: 'SET', options: ['zh', 'ja', 'en'], multiple: false, source: 'DERIVED' },
  // 在好好学习吧: months since becoming a scholar, publications passed, the platform's achievements held.
  { key: 'tenure', kind: 'RANGE', options: [], multiple: false, min: 0, max: 120, source: 'DERIVED', group: 'platform',
    atLeast: 'months' },
  { key: 'passes', kind: 'RANGE', options: [], multiple: false, min: 0, max: 1000, source: 'DERIVED', group: 'platform',
    atLeast: 'times' },
  { key: 'platformAchievement', kind: 'SET', options: [], multiple: true, source: 'DERIVED', group: 'platform',
    open: true },
  // P30 在我这里 (only the publication's Sponsor's): the quizzes answered (a submitted attempt of their own) and passed,
  // how many attempts they submitted, the levels of the Sponsor's tier graphs they lit and the Sponsor's achievements
  // they hold. The options are the Sponsor's own (`qb.sponsor.audience-here-values`).
  { key: 'hereAnswered', kind: 'SET', options: [], multiple: true, source: 'DERIVED', group: 'here', open: true },
  { key: 'herePassed', kind: 'SET', options: [], multiple: true, source: 'DERIVED', group: 'here', open: true },
  { key: 'hereAnswers', kind: 'RANGE', options: [], multiple: false, min: 1, max: 1000, source: 'DERIVED', group: 'here',
    atLeast: 'times' },
  { key: 'hereTier', kind: 'SET', options: [], multiple: false, source: 'DERIVED', group: 'here', open: true },
  { key: 'hereAchievement', kind: 'SET', options: [], multiple: true, source: 'DERIVED', group: 'here', open: true },
]

/**
 * The rules' default order (`AudienceCriteria.RULE_KEYS`), board S11's 「＋ 加条件」: 城市 · 年龄 · 性别 · 使用的语言 · 职业 ·
 * 兴趣, 在我这里's five, 在好好学习吧's three, then the custom items. Headquarters' saved order comes first; this is the order
 * while the rules are not read (P30, S11-2).
 */
export const RULE_ORDER: readonly string[] = ['city', 'age', 'gender', 'language', 'occupation', 'interest',
  'hereAnswered', 'herePassed', 'hereAnswers', 'hereTier', 'hereAchievement', 'tenure', 'passes', 'platformAchievement',
  'custom']

/** A rule's place by default, as the server gives a rule without a record (its place × 10). */
export const defaultRuleOrder = (key: string) => {
  const index = RULE_ORDER.indexOf(key)
  return (index < 0 ? RULE_ORDER.length : index + 1) * 10
}

/** The criteria a taker answers themselves (`AudienceCriteria.ANSWERED_KEYS`): what their answers' page saves. */
export const ANSWERED_CRITERIA: readonly Criterion[] = CRITERIA.filter((criterion) => (criterion.source ?? 'ANSWER') === 'ANSWER')

export function criterionOf(key: string): Criterion | undefined {
  return CRITERIA.find((criterion) => criterion.key === key)
}

/** `AudienceCriteria.AnswerInput`: what a taker tells of one criterion, their options or their birth year. */
export interface Answer {
  key: string
  options?: string[] | null
  number?: number | null
}

/** `AudienceCriteria.ConditionInput`: a publication's options of a criterion, or the bounds of a range. */
export interface Condition {
  key: string
  options?: string[] | null
  min?: number | null
  max?: number | null
}

/** `ProfileAttributeProcesses.AttributesOutput`. */
export interface AttributesOutput {
  answered: number
}

type Row = Record<string, unknown>

/** Stored rows (one per option, or one number) gathered into one answer per criterion, in the criteria's order. */
export function answersOf(rows: readonly Row[]): Answer[] {
  const byKey = new Map<string, Answer>()
  for (const row of rows) {
    const key = String(row.criterionKey)
    const answer = byKey.get(key) ?? { key }
    if (row.valueCode != null) {
      answer.options = [...(answer.options ?? []), String(row.valueCode)]
    } else if (row.valueNumber != null) {
      answer.number = Number(row.valueNumber)
    }
    byKey.set(key, answer)
  }
  return ANSWERED_CRITERIA.flatMap((criterion) => {
    const answer = byKey.get(criterion.key)
    if (!answer) return []
    const options = answer.options
      ? criterion.options.filter((option) => answer.options!.includes(option))
      : undefined
    return [{ ...answer, ...(options ? { options } : {}) }]
  })
}

/** The caller's own answers to the built-in criteria (the `me:` dataset holds the caller's rows only). */
export async function readMyAnswers(): Promise<Answer[]> {
  const page = await unwrap(api.POST('/api/datasets/{resourceId}/query', {
    params: { path: { resourceId: AUDIENCE.myAttributes } },
    // Q119d: the built-in criteria only; the answers to Sponsors' custom items are in the same view.
    body: { filters: [{ field: 'criterionKey', op: 'in', values: ANSWERED_CRITERIA.map((criterion) => criterion.key) }],
      limit: 100 },
  }))
  return answersOf((page.items ?? []).map((item) => (item.attributes ?? {}) as Row))
}

/** Saves the whole of what the caller tells: a criterion left out is cleared. */
export const saveMyAnswers = (answers: Answer[]) =>
  runProcess<AttributesOutput>(AUDIENCE.attributesSave, { profileAnswers: answers })

/** Q119r: an achievement of the platform a condition 「有平台的某个成就」 may name (`qb.sponsor.platform-achievements`). */
export interface PlatformAchievement {
  achievementId: string
  name: Record<string, string>
}

function names(value: unknown): Record<string, string> {
  if (value && typeof value === 'object') return value as Record<string, string>
  try {
    const parsed: unknown = JSON.parse(String(value ?? '{}'))
    return parsed && typeof parsed === 'object' ? parsed as Record<string, string> : {}
  } catch {
    return {}
  }
}

/** The platform's achievements in use (the official Sponsor's); none while headquarters name no official Sponsor. */
export async function readPlatformAchievements(): Promise<PlatformAchievement[]> {
  return (await runQuery<Row>(AUDIENCE.platformAchievements, { params: {}, limit: 1000 })).items
    .map((row) => ({ achievementId: String(row.achievementId), name: names(row.name) }))
}
