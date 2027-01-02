import { runProcess, runQuery } from '@jabiz/client'
import { useQuery } from '@tanstack/react-query'
import type { Criterion } from '../qb/audience'
import { pickText } from '../qb/legal'

/*
 * The Sponsor's custom items (Q119d, docs/quizbuks/plans/impl/Q119d.md): questions of their own that takers answer
 * once for them, used only to decide who sees and answers a publication. The items are read through the template
 * `qb.sponsor.criteria` (the Sponsor's own, with their daily figures) and changed by `QB_SPONSOR_CRITERION_*`; the
 * server checks every rule again ("options only added once answered", the bounds set when made).
 */

export const CRITERIA_IDS = {
  list: 'qb.sponsor.criteria',
  save: 'QB_SPONSOR_CRITERION_SAVE',
  disable: 'QB_SPONSOR_CRITERION_DISABLE',
  enable: 'QB_SPONSOR_CRITERION_ENABLE',
} as const

export { CUSTOM_ITEMS_PATH } from '../shell/paths'
export const CUSTOM_ITEMS_QUERY = ['qb', 'custom-items'] as const

/** A custom item's key starts so (`criterion.QbSponsorCriteria.KEY_PREFIX`); the built-in criteria's never do. */
export const isCustomKey = (key: string) => key.startsWith('c-')

/** `CriterionRules`: from 2 to 20 options, up to 5 breaks, bounds within 0–999999. */
export const ITEM_LIMITS = { minOptions: 2, maxOptions: 20, maxBreaks: 5, maxNumber: 999_999, question: 200,
  option: 60, unit: 20, name: 30 } as const

export type ItemKind = 'SINGLE' | 'MULTI' | 'NUMBER'
export const ITEM_KINDS: readonly ItemKind[] = ['MULTI', 'SINGLE', 'NUMBER']
export type Texts = Record<string, string>

export interface ItemOption {
  code: string
  name: Texts
}

/** A publication of the Sponsor's whose conditions use an item (Q119q, board S19c names each with its condition). */
export interface ItemUse {
  id: string
  name: string
  status: string
  /** The options the condition chose (an item of options). */
  codes: string[]
  /** The range the condition chose (a number). */
  min: number | null
  max: number | null
}

export interface CustomItem {
  itemId: string
  criterionKey: string
  answerKind: ItemKind
  /** The short name the Sponsor knows the item by (Q119q); the question is what Takers are asked. */
  name: Texts
  question: Texts
  unit: Texts | null
  options: ItemOption[]
  min: number | null
  max: number | null
  breaks: number[]
  status: 'ACTIVE' | 'DISABLED'
  sortOrder: number
  revision: number
  /** The daily figures by bucket (an option's code, a range b0…, * for all who answered); null under five. */
  figures: Record<string, number | null> | null
  countedAt: string | null
  /** The Sponsor's publications whose conditions use it (drafts too), by name. */
  usedBy: ItemUse[]
}

type Row = Record<string, unknown>

const json = <T>(value: unknown, fallback: T): T => {
  if (value == null || value === '') return fallback
  try {
    return JSON.parse(String(value)) as T
  } catch {
    return fallback
  }
}

const num = (value: unknown): number | null => {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function itemOf(row: Row): CustomItem {
  return {
    itemId: String(row.itemId),
    criterionKey: String(row.criterionKey),
    answerKind: String(row.answerKind) as ItemKind,
    name: json<Texts>(row.name, {}),
    question: json<Texts>(row.question, {}),
    unit: json<Texts | null>(row.unit, null),
    options: json<ItemOption[]>(row.options, []),
    min: num(row.minValue),
    max: num(row.maxValue),
    breaks: json<number[]>(row.breaks, []),
    status: row.status === 'DISABLED' ? 'DISABLED' : 'ACTIVE',
    sortOrder: num(row.sortOrder) ?? 0,
    revision: num(row.revision) ?? 0,
    figures: json<Record<string, number | null> | null>(row.figures, null),
    countedAt: row.countedAt == null ? null : String(row.countedAt),
    usedBy: json<Partial<ItemUse>[]>(row.usedBy, []).map((use) => ({ id: String(use.id ?? ''),
      name: String(use.name ?? ''), status: String(use.status ?? ''), codes: use.codes ?? [],
      min: num(use.min), max: num(use.max) })),
  }
}

export async function readItems(): Promise<CustomItem[]> {
  const page = await runQuery<Row>(CRITERIA_IDS.list, { limit: 100 })
  return page.items.map(itemOf).sort((a, b) => a.sortOrder - b.sortOrder)
}

/** The Sponsor's items, read once and shared by the pages that name them (the builder, the summaries). */
export function useCustomItems(enabled = true) {
  return useQuery({ queryKey: CUSTOM_ITEMS_QUERY, queryFn: readItems, enabled, staleTime: 60_000 })
}

export interface OptionInput {
  code: string | null
  name: Texts
}

/** `CriterionProcesses.SaveInput`: an existing item's id and revision, or none for a new one. */
export interface ItemInput {
  itemId: string | null
  baseRevision: number | null
  answerKind: ItemKind
  name: Texts
  question: Texts
  unit: Texts | null
  options: OptionInput[]
  min: number | null
  max: number | null
  breaks: number[]
}

export interface ItemOutput {
  itemId: string
  criterionKey: string
  status: string
  revision: number
}

export const saveItem = (input: ItemInput) => runProcess<ItemOutput>(CRITERIA_IDS.save, { ...input })
export const disableItem = (item: CustomItem) =>
  runProcess<ItemOutput>(CRITERIA_IDS.disable, { itemId: item.itemId, baseRevision: item.revision })
export const enableItem = (item: CustomItem) =>
  runProcess<ItemOutput>(CRITERIA_IDS.enable, { itemId: item.itemId, baseRevision: item.revision })

/** The criterion an item is to the condition builder: options with their names, or a number within its bounds. */
export function criterionOfItem(item: CustomItem): Criterion {
  const number = item.answerKind === 'NUMBER'
  return { key: item.criterionKey, group: 'custom', kind: number ? 'RANGE' : 'SET', atLeast: false, year: false, params: [],
    // Called by its short name, or its question while it has none (`itemName`).
    name: Object.values(item.name ?? {}).some((text) => text) ? item.name! : item.question,
    options: number ? [] : item.options, multiple: item.answerKind === 'MULTI',
    ...(number ? { min: item.min ?? 0, max: item.max ?? ITEM_LIMITS.maxNumber, ...(item.unit ? { unit: item.unit } : {}) } : {}) }
}

/**
 * A text of the Sponsor's own (an item's name, question, unit or option): in `language`, else in the Sponsor's own
 * language as they wrote it (`original`, `QbSponsor.language`), never a fixed order of languages.
 */
export const textIn = (texts: Texts | null | undefined, language: string, original?: string | null) =>
  pickText(texts ?? null, language, original).text

/**
 * What a custom item is called on the Sponsor's pages (Q119q, board S11's 「每周喝几次茶」 / 「常买的茶」): its short name, or
 * its question while it has none in the language.
 */
export function itemName(item: Pick<CustomItem, 'name' | 'question'>, language: string, original?: string | null): string {
  return textIn(item.name, language, original) || textIn(item.question, language, original)
}

export function optionName(item: CustomItem, code: string, language: string, original?: string | null): string {
  const option = item.options.find((o) => o.code === code)
  return option ? textIn(option.name, language, original) || code : code
}

/**
 * The figures' buckets: the options, or the ranges of the breaks (`start`–`end`; the last has no end: "7 or more").
 */
export function bucketsOf(item: CustomItem, language: string, original?: string | null): { key: string; label: string
  start?: number; end?: number | null }[] {
  if (item.answerKind !== 'NUMBER') {
    return item.options.map((option) => ({ key: option.code, label: textIn(option.name, language, original) || option.code }))
  }
  const starts = [item.min ?? 0, ...item.breaks]
  return starts.map((start, i) => ({ key: `b${i}`, label: '', start,
    end: i + 1 < starts.length ? starts[i + 1] - 1 : null }))
}

/**
 * The buckets as the board shows them (Q119q, S19c): options by how many chose them, most first (a count under five,
 * then one never counted, last; ties in the item's order); a number's ranges in their order.
 */
export function shownBuckets<B extends { key: string }>(item: CustomItem, buckets: readonly B[]): B[] {
  if (item.answerKind === 'NUMBER') return [...buckets]
  const rank = (key: string) => {
    const n = item.figures?.[key]
    return typeof n === 'number' ? n : n === null ? -1 : -2
  }
  return buckets.map((bucket, i) => ({ bucket, i }))
    .sort((a, b) => rank(b.bucket.key) - rank(a.bucket.key) || a.i - b.i).map(({ bucket }) => bucket)
}

/**
 * A bucket's bar as the share of the people who answered (board S19c: 红茶 340 of 610 = 56%); a count under five a
 * sliver (1%); none when not counted.
 */
export function barShare(item: CustomItem, key: string): number {
  const answered = answeredOf(item)
  const n = item.figures?.[key]
  if (n === null && item.figures != null && key in item.figures) return 1
  if (typeof n !== 'number' || !answered) return 0
  return Math.min(100, Math.round((n / answered) * 100))
}

/**
 * Whether a saved item may change kind (`CriterionRules.kindChange`): one option to several always, several to one
 * while nobody answered, a number never to options nor back.
 */
export function kindChange(from: ItemKind, to: ItemKind, answered: boolean): boolean {
  if (from === to) return true
  if (from === 'SINGLE' && to === 'MULTI') return true
  return from === 'MULTI' && to === 'SINGLE' && !answered
}

/** How many took part at the last count (null under five, or never counted). */
export const answeredOf = (item: CustomItem): number | null => item.figures?.['*'] ?? null
/** Whether anybody answered at the last count (a row for everybody, shown or not). */
export const anyAnswered = (item: CustomItem) => item.figures != null && '*' in item.figures
