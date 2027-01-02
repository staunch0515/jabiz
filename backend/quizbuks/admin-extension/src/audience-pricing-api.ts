import { runProcess, runQuery } from '@jabiz/admin'
import { AUDIENCE_PRICING } from './ids'

/*
 * The audience rules and their price lists (Q47c, backend `audience.AudiencePricingProcesses`), typed by hand after
 * the records. Headquarters add, open, close and charge for the conditions; each operator (headquarters has no list of
 * its own) prices them by the day with a least fee. What a publication pays is the server's alone (its quote).
 */

type Row = Record<string, unknown>

const str = (value: unknown): string | null => (value == null || value === '' ? null : String(value))
const num = (value: unknown): number => (value == null || value === '' ? 0 : Number(value))
const bool = (value: unknown): boolean => value === true || value === 'true'

/** A text by language (`zh`, `en`, `ja`). */
export type Texts = Record<string, string>

/** How a condition kept as data is answered; a year is only the built-in age. */
export const ANSWER_KINDS = ['SINGLE', 'MULTI', 'NUMBER', 'CODE'] as const
export type AnswerKind = (typeof ANSWER_KINDS)[number] | 'YEAR'

/** What a condition is (`audience/README.md`); the fields from `question` on are those of one kept as data. */
export interface Definition {
  name: Texts
  adminName?: Texts
  /** `ANSWER`: takers answer it in their profile, and it is edited here; the others are plugins. */
  source: 'ANSWER' | 'PROFILE' | 'COMPUTED' | 'CUSTOM'
  kind: string
  params?: unknown[]
  question?: Texts | null
  options?: { code: string; name: Texts }[]
  unit?: Texts | null
  min?: number | null
  max?: number | null
  codeChars?: 'DIGITS' | 'ALNUM' | null
}

/** A condition to price: which it is, and whether it is offered and charged for. */
export interface Condition {
  ruleKey: string
  definition: Definition
  enabled: boolean
  billable: boolean
}

/** A condition as managed; one without a record is open and charged for. */
export interface AudienceRule extends Condition {
  sortOrder: number
  updatedAt: string | null
  updatedBy: string | null
}

export const AUDIENCE_PRICING_KEY = ['qb-ext', 'audience-pricing'] as const

const MOST = 500

const conditionOf = (row: Row): Condition => ({ ruleKey: String(row.ruleKey),
  definition: JSON.parse(String(row.definition)) as Definition, enabled: bool(row.enabled), billable: bool(row.billable) })

/** Every condition in the managed order (the template's own). */
export async function readRules(): Promise<AudienceRule[]> {
  const answer = await runQuery<Row>(AUDIENCE_PRICING.rulesTemplate, { limit: MOST })
  return (answer.items ?? []).map((row) => ({ ...conditionOf(row), sortOrder: num(row.sortOrder),
    updatedAt: str(row.updatedAt), updatedBy: str(row.updatedBy) }))
}

/** The conditions an operator prices, in the managed order; `own`: read by the operator itself. */
export async function readConditions(own: boolean): Promise<Condition[]> {
  const answer = await runQuery<Row>(
    own ? AUDIENCE_PRICING.operatorCatalogTemplate : AUDIENCE_PRICING.catalogTemplate, { limit: MOST })
  return (answer.items ?? []).map(conditionOf)
}

/** `ConditionInput`: a condition takers answer, new (`ruleKey` null) or changed. */
export interface ConditionInput {
  ruleKey: string | null
  name: Texts
  question: Texts | null
  answerKind: AnswerKind
  options: { code: string | null; name: Texts }[] | null
  unit: Texts | null
  min: number | null
  max: number | null
  codeChars: 'DIGITS' | 'ALNUM' | null
  enabled: boolean
  billable: boolean
}

export const saveCondition = (input: ConditionInput) =>
  runProcess<{ ruleKey: string }>(AUDIENCE_PRICING.conditionSave, { ...input })

export const saveRules = (rules: readonly Pick<AudienceRule, 'ruleKey' | 'enabled' | 'billable' | 'sortOrder'>[]) =>
  runProcess<{ rules: AudienceRule[] }>(AUDIENCE_PRICING.rulesSet, { rules: rules.map((rule) => ({
    ruleKey: rule.ruleKey, enabled: rule.enabled, billable: rule.billable, sortOrder: rule.sortOrder })) })

/** An owner's price list: the least fee and the daily price of each rule (one without a price costs nothing). */
export interface PriceList {
  priceListId: string
  owner: string
  operatorName: string | null
  minimumFee: number
  dailyPrices: Record<string, number>
  reason: string | null
  updatedAt: string | null
  updatedBy: string | null
}

function priceListOf(row: Row, owner: string): PriceList {
  let parsed: Record<string, unknown>
  try {
    parsed = JSON.parse(String(row.prices ?? '{}')) as Record<string, unknown>
  } catch {
    parsed = {}
  }
  return {
    priceListId: String(row.priceListId),
    owner,
    operatorName: str(row.operatorName),
    minimumFee: num(row.minimumFee),
    dailyPrices: Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key, num(value)])),
    reason: str(row.reason),
    updatedAt: str(row.updatedAt),
    updatedBy: str(row.updatedBy),
  }
}

/** Every operator's list (headquarters). */
export async function readPriceLists(): Promise<PriceList[]> {
  const answer = await runQuery<Row>(AUDIENCE_PRICING.pricesTemplate, { params: { owner: null }, limit: 500 })
  return (answer.items ?? []).map((row) => priceListOf(row, String(row.owner)))
}

/** The caller operator's own list; null before its lead saved one. */
export async function readOwnPriceList(): Promise<PriceList | null> {
  const answer = await runQuery<Row>(AUDIENCE_PRICING.operatorPricesTemplate, { limit: 1 })
  const row = (answer.items ?? [])[0]
  return row ? priceListOf(row, '') : null
}

export interface PricesInput {
  minimumFee: number
  /** The rules priced; one left out costs nothing. */
  prices: { ruleKey: string; dailyPrice: number }[]
  reason: string
}

/** Saves an operator's whole list (headquarters; the owner is always an operator: headquarters has no list of its own). */
export const savePriceList = (owner: string, input: PricesInput) =>
  runProcess(AUDIENCE_PRICING.pricesSet, { owner, ...input })

/** Saves the caller operator's whole list (its lead only: the server refuses the other members). */
export const saveOwnPriceList = (input: PricesInput) =>
  runProcess(AUDIENCE_PRICING.operatorPricesSet, { owner: null, ...input })
