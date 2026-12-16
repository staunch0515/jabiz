import { runProcess, runQuery } from '@jabiz/client'
import { pickText } from './legal'

/*
 * A Sponsor's custom items as a taker answers them (Q119d, docs/quizbuks/plans/impl/Q119d.md §3.3): questions of the
 * Sponsor's own, answered once and only used to decide which of their publications the taker can see and answer. A
 * taker never sees a Sponsor's id: the Sponsor is named by their page's handle or one of their publications, so the
 * page of questions is `/questions/s/<handle>` or `/questions/p/<publication>`.
 */

export const CUSTOM_ITEM_IDS = {
  /** The Sponsor's active items with the caller's own answers. */
  items: 'qb.app.sponsor-criteria',
  /** The Sponsors whose items the caller answered (the profile's list). */
  sponsors: 'qb.app.criterion-sponsors',
  save: 'QB_CRITERION_ANSWERS_SAVE',
  clear: 'QB_CRITERION_ANSWERS_CLEAR',
} as const

/** How a Sponsor is named to the server: their page's handle, else one of their publications. */
export type SponsorRef = { handle: string } | { publicationId: string }

export const QUESTIONS_PATH = '/questions'

/** The page of a Sponsor's questions. */
export function questionsPath(ref: SponsorRef): string {
  return 'handle' in ref ? `${QUESTIONS_PATH}/s/${encodeURIComponent(ref.handle)}`
    : `${QUESTIONS_PATH}/p/${encodeURIComponent(ref.publicationId)}`
}

const QUESTIONS_PAGE = /^\/questions\/(s|p)\/([^/]+)$/

/** The Sponsor a page of questions is for, or null for any other path. */
export function questionsOf(path: string): SponsorRef | null {
  const match = QUESTIONS_PAGE.exec(path)
  if (!match) return null
  try {
    const value = decodeURIComponent(match[2])
    return match[1] === 's' ? { handle: value.toLowerCase() } : { publicationId: value }
  } catch {
    return null
  }
}

/** The key of a ref, for a query's key. */
export const refKey = (ref: SponsorRef) => ('handle' in ref ? `s:${ref.handle}` : `p:${ref.publicationId}`)

export type ItemKind = 'SINGLE' | 'MULTI' | 'NUMBER'
export type Texts = Record<string, string>
/**
 * A text of the Sponsor's: the server gives it already in the caller's interface language, else the Sponsor's original
 * (qb.app.sponsor-criteria, qb_text); a page drawing a draft gives it by language.
 */
export type ItemText = Texts | string

export interface AskedItem {
  key: string
  kind: ItemKind
  question: ItemText
  unit: ItemText | null
  options: { code: string; name: ItemText }[]
  min: number
  max: number
  /**
   * Whether it is asked now; a disabled item comes only when the caller answered it (shown read-only: the answer still
   * decides the publications that froze it, and can be cleared).
   */
  active: boolean
  /** The caller's own answer: the options' codes, or the number. */
  myOptions: string[]
  myNumber: number | null
}

export interface AskingSponsor {
  company: string | null
  avatar: string | null
  handle: string | null
  items: AskedItem[]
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

const numberOrNull = (value: unknown): number | null => {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

const textOrNull = (value: unknown): string | null => (value == null || value === '' ? null : String(value))

export function askedItemOf(row: Row): AskedItem {
  const kind = row.answerKind === 'SINGLE' || row.answerKind === 'NUMBER' ? row.answerKind : 'MULTI'
  return {
    key: String(row.criterionKey),
    kind,
    question: textOrNull(row.question) ?? '',
    unit: textOrNull(row.unit),
    options: json<{ code: string; name: ItemText }[]>(row.options, []),
    min: numberOrNull(row.minValue) ?? 0,
    max: numberOrNull(row.maxValue) ?? 999_999,
    active: row.status !== 'DISABLED',
    myOptions: row.myOptions ? String(row.myOptions).split(',').filter(Boolean) : [],
    myNumber: numberOrNull(row.myNumber),
  }
}

/** Whether the caller has an answer to the item. */
export const hasAnswer = (item: AskedItem) => item.myOptions.length > 0 || item.myNumber != null

/** The caller's answer to an item as text: the options' names, or the number with its unit. */
export function answerText(item: AskedItem, language: string): string {
  if (item.kind === 'NUMBER') {
    const unit = textIn(item.unit, language)
    return item.myNumber == null ? '' : `${item.myNumber}${unit ? ` ${unit}` : ''}`
  }
  return item.myOptions.map((code) => textIn(item.options.find((o) => o.code === code)?.name, language) || code)
    .join(', ')
}

/**
 * A Sponsor's active items with the caller's answers, and the disabled ones the caller answered; the Sponsor's name
 * from the first row (none: no items).
 */
export async function readAskingSponsor(ref: SponsorRef): Promise<AskingSponsor> {
  const page = await runQuery<Row>(CUSTOM_ITEM_IDS.items, { params: { ...ref }, limit: 50 })
  const first = page.items[0]
  return {
    company: textOrNull(first?.sponsorCompany),
    avatar: textOrNull(first?.sponsorAvatar),
    handle: textOrNull(first?.sponsorHandle),
    items: page.items.map(askedItemOf),
  }
}

/** One answer as `CriterionRules.AnswerInput`. */
export interface CustomAnswer {
  key: string
  options: string[] | null
  number: number | null
}

/** Whether an item has an answer in a set of them. */
export function answered(answer: CustomAnswer | undefined): boolean {
  return !!answer && (answer.number != null || (answer.options?.length ?? 0) > 0)
}

/** The caller's answers as the page starts with them. */
export function answersOf(items: readonly AskedItem[]): Record<string, CustomAnswer> {
  return Object.fromEntries(items.map((item) => [item.key, item.kind === 'NUMBER'
    ? { key: item.key, options: null, number: item.myNumber }
    : { key: item.key, options: item.myOptions, number: null }]))
}

/** Saves every answered item of the Sponsor; the others of theirs are cleared (the process's rule). */
export const saveCustomAnswers = (ref: SponsorRef, answers: readonly CustomAnswer[]) =>
  runProcess<{ answered: number }>(CUSTOM_ITEM_IDS.save, { ...ref, customAnswers: answers.filter(answered) })

export const clearCustomAnswers = (ref: SponsorRef) => runProcess<{ answered: number }>(CUSTOM_ITEM_IDS.clear, { ...ref })

/** A Sponsor the caller answered, with the way to their questions (none when they have neither page nor card). */
export interface AnsweredSponsor {
  company: string
  avatar: string | null
  ref: SponsorRef | null
  answered: number
  active: number
}

export async function readAnsweredSponsors(): Promise<AnsweredSponsor[]> {
  const page = await runQuery<Row>(CUSTOM_ITEM_IDS.sponsors, { limit: 100 })
  return page.items.map((row) => {
    const handle = textOrNull(row.sponsorHandle)
    const publicationId = textOrNull(row.publicationId)
    return {
      company: String(row.sponsorCompany ?? ''),
      avatar: textOrNull(row.sponsorAvatar),
      ref: handle ? { handle } : publicationId ? { publicationId } : null,
      answered: numberOrNull(row.answered) ?? 0,
      active: numberOrNull(row.active) ?? 0,
    }
  })
}

/**
 * A text in the language shown, else its author's (`original`: the Sponsor's language), else the first written; a plain
 * text (as the Takers' templates give it, already picked) is the same in every language.
 */
export const textIn = (texts: ItemText | null | undefined, language: string, original?: string | null) =>
  pickText(texts ?? null, language, original).text

/** The query keys, so that a save refreshes what depends on the answers. */
export const CUSTOM_QUERIES = {
  sponsor: (ref: SponsorRef) => ['qb', 'custom-items', refKey(ref)] as const,
  sponsors: ['qb', 'custom-items', 'answered'] as const,
  all: ['qb', 'custom-items'] as const,
}
