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
  option: 60, unit: 20 } as const

export type ItemKind = 'SINGLE' | 'MULTI' | 'NUMBER'
export const ITEM_KINDS: readonly ItemKind[] = ['MULTI', 'SINGLE', 'NUMBER']
export type Texts = Record<string, string>

export interface ItemOption {
  code: string
  name: Texts
}

export interface CustomItem {
  itemId: string
  criterionKey: string
  answerKind: ItemKind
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
  /** The Sponsor's publications whose conditions use it (drafts too). */
  usedBy: string[]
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
    usedBy: row.usedBy ? String(row.usedBy).split(',').filter(Boolean) : [],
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

/** The criterion an item is to the condition builder: options by their codes, or a number within its bounds. */
export function criterionOfItem(item: CustomItem): Criterion {
  return item.answerKind === 'NUMBER'
    ? { key: item.criterionKey, kind: 'RANGE', options: [], multiple: false, min: item.min ?? 0,
        max: item.max ?? ITEM_LIMITS.maxNumber }
    : { key: item.criterionKey, kind: 'SET', options: item.options.map((o) => o.code),
        multiple: item.answerKind === 'MULTI' }
}

export const textIn = (texts: Texts | null | undefined, language: string) => pickText(texts ?? null, language).text

export function optionName(item: CustomItem, code: string, language: string): string {
  const option = item.options.find((o) => o.code === code)
  return option ? textIn(option.name, language) || code : code
}

/** The figures' buckets in the order shown: the options, or the ranges of the breaks ("0–2", "3–6", "7–"). */
export function bucketsOf(item: CustomItem, language: string, unit: string): { key: string; label: string }[] {
  if (item.answerKind !== 'NUMBER') {
    return item.options.map((option) => ({ key: option.code, label: textIn(option.name, language) || option.code }))
  }
  const starts = [item.min ?? 0, ...item.breaks]
  return starts.map((start, i) => {
    const next = i + 1 < starts.length ? starts[i + 1] - 1 : item.max
    return { key: `b${i}`, label: `${start}–${next ?? ''}${unit ? ` ${unit}` : ''}` }
  })
}

/** How many took part at the last count (null under five, or never counted). */
export const answeredOf = (item: CustomItem): number | null => item.figures?.['*'] ?? null
/** Whether anybody answered at the last count (a row for everybody, shown or not). */
export const anyAnswered = (item: CustomItem) => item.figures != null && '*' in item.figures
