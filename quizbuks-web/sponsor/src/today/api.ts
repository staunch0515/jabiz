import { runQuery } from '@jabiz/client'
import { minuteNow } from '../qb/legal'

/**
 * "Today"'s to-do counts (F-F3b, S1; template `qb.sponsor.todo`: one row, counts only). A column that is not a number
 * counts as none; the page adds nothing up itself except the prizes badge.
 */
export const TODO_QUERY = ['qb', 'sponsor-todo'] as const

export const TODO_TEMPLATE = 'qb.sponsor.todo'

/** The columns of the template, in the order the list shows them (the list's own order is `todo.ts`'s). */
export const TODO_COLUMNS = ['claimsToConfirm', 'digitalToSend', 'fundsShort', 'rewardsWaiting', 'invoicesOverdue',
  'feeInvoicesUncovered', 'publicationsInReview', 'pageInReview', 'sharedVideosInReview', 'videoUsesToConfirm', 'creditsExpiring', 'exposureLow'] as const
export type TodoColumn = (typeof TODO_COLUMNS)[number]
export type TodoCounts = Record<TodoColumn, number>

export const NO_TODO: TodoCounts = Object.fromEntries(TODO_COLUMNS.map((column) => [column, 0])) as TodoCounts

/** The counts and whether the AI credit's standing is worth reading (`aiCreditCheck`, never listed as an item). */
export interface TodoReading {
  counts: TodoCounts
  aiCreditCheck: boolean
}

export async function readTodo(at: string = minuteNow()): Promise<TodoReading> {
  const row = (await runQuery<Record<string, unknown>>(TODO_TEMPLATE, { params: { at }, limit: 1 })).items[0]
  const counts = { ...NO_TODO }
  for (const column of TODO_COLUMNS) {
    const n = Number(row?.[column] ?? 0)
    counts[column] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
  }
  return { counts, aiCreditCheck: Number(row?.aiCreditCheck) === 1 }
}

/** "Today"'s reading beyond the counts (S1, template `qb.sponsor.today`: one row). */
export const TODAY_QUERY = ['qb', 'sponsor-today'] as const

export const TODAY_TEMPLATE = 'qb.sponsor.today'

export interface TodayReading {
  /** The claims at the counter: since when the first waits, for how many publications, the name when one. */
  claimsOldestAt: string | null
  claimsPublications: number
  claimsPublicationName: string | null
  /** The Kudos wallet: what is available, the most the running ones may still pay, the last seven days' pace. */
  walletAvailable: number
  walletMaxOutstanding: number
  walletDailySpend: number
  /** How many days the wallet lasts at that pace; null without spending. */
  walletRunwayDays: number | null
  /** The server says to warn (`qb.sponsor.wallet-runway-notice-days`). */
  walletRunway: boolean
  /** The publications by state, for the line under the running ones. */
  inReview: number
  scheduled: number
  drafts: number
  ended: number
  /** The Sponsor ever submitted a publication (none: the first publication's three steps). */
  everSubmitted: boolean
}

const whole = (value: unknown): number => {
  const n = Number(value ?? 0)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

export async function readToday(at: string = minuteNow()): Promise<TodayReading> {
  const row = (await runQuery<Record<string, unknown>>(TODAY_TEMPLATE, { params: { at }, limit: 1 })).items[0] ?? {}
  const text = (value: unknown) => (value == null || value === '' ? null : String(value))
  return {
    claimsOldestAt: text(row.claimsOldestAt),
    claimsPublications: whole(row.claimsPublications),
    claimsPublicationName: text(row.claimsPublicationName),
    walletAvailable: whole(row.walletAvailable),
    walletMaxOutstanding: whole(row.walletMaxOutstanding),
    walletDailySpend: whole(row.walletDailySpend),
    walletRunwayDays: row.walletRunwayDays == null || row.walletRunwayDays === '' ? null : whole(row.walletRunwayDays),
    walletRunway: Number(row.walletRunway) === 1,
    inReview: whole(row.inReview),
    scheduled: whole(row.scheduled),
    drafts: whole(row.drafts),
    ended: whole(row.ended),
    everSubmitted: Number(row.everSubmitted) === 1,
  }
}
