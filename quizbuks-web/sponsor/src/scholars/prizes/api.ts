import { runQuery } from '@jabiz/client'
import { searchRedemptions } from '../../publishing/api'
import type { PrizesFilter } from '../../shell/paths'
import { minuteNow } from '../../qb/legal'

/**
 * The prize claims' reads (Q119e, board S15–17): the queue of what waits for the Sponsor (`qb.sponsor.prize-queue`),
 * what was done (`qb.sponsor.prizes-done`) and the prizes left (`qb.sponsor.prize-stock`). The actions are the
 * existing processes (`publishing/api.ts`).
 */
export const PRIZE_QUEUE_QUERY = ['qb', 'prize-queue'] as const
export const PRIZES_DONE_QUERY = ['qb', 'prizes-done'] as const
export const PRIZE_STOCK_QUERY = ['qb', 'prize-stock'] as const

export type PrizeKind = 'STORE' | 'CASH' | 'DIGITAL'
export type DoneHow = 'SCANNED' | 'SELF' | 'STAFF' | 'PAID' | 'SENT'

/** The template's filter of each of the page's filters; waiting is all that waits. */
export const QUEUE_FILTER: Record<PrizesFilter, string | null> = {
  waiting: null,
  cash: 'CASH',
  digital: 'DIGITAL',
  disputes: 'DISPUTE',
}

/** A row of `qb.sponsor.prize-queue`. */
export interface QueueRow {
  itemId: string
  kind: PrizeKind
  status: string
  takerName: string | null
  description: string | null
  amount: number
  publicationId: string
  publicationName: string
  score: number | null
  passed: boolean | null
  requestedAt: string | null
  /** Until when the Sponsor may act: a claim's confirmBy, the cash's payBy, the digital prize's sendBy. */
  deadline: string | null
  disputed: boolean
  disputeNote: string | null
  /** Q89b-1: a claim of another Sponsor's benefit the Sponsor hands over. */
  provided?: boolean
  /** S15–17b: how a digital prize is delivered: SPONSOR_SENT (the Sponsor sends it), POOL (its pool ran dry). */
  delivery?: string | null
  /** The cash's code (领奖码). */
  cashCode?: string | null
  /** When the Sponsor last marked the cash paid (sent the digital prize): a dispute's 「你 X 标为已付」. */
  markedPaidAt?: string | null
  /** When the Taker disputed it: 「X 提出」. */
  disputedAt?: string | null
  /** The days the Taker has to confirm once marked paid or sent (`qb.reward.cash.confirm-days`). */
  confirmDays?: number | null
}

type Row = Record<string, unknown>
const str = (value: unknown) => (value == null ? null : String(value))
const num = (value: unknown) => (value == null || value === '' ? null : Number(value))

export async function readPrizeQueue(filter: PrizesFilter, at: string = minuteNow()): Promise<QueueRow[]> {
  const value = QUEUE_FILTER[filter]
  const page = await runQuery<Row>('qb.sponsor.prize-queue', { params: value ? { filter: value, at } : { at }, limit: 200 })
  return page.items.map((row) => ({
    itemId: String(row.itemId),
    kind: String(row.kind) as PrizeKind,
    status: String(row.status ?? ''),
    takerName: str(row.takerName),
    description: str(row.description),
    amount: Number(row.amount ?? 0),
    publicationId: String(row.publicationId),
    publicationName: String(row.publicationName ?? ''),
    score: num(row.score),
    passed: row.passed == null ? null : row.passed === true,
    requestedAt: str(row.requestedAt),
    deadline: str(row.deadline),
    disputed: row.disputed === true,
    disputeNote: str(row.disputeNote),
    delivery: str(row.delivery),
    cashCode: str(row.cashCode),
    markedPaidAt: str(row.markedPaidAt),
    disputedAt: str(row.disputedAt),
    confirmDays: num(row.confirmDays),
  }))
}

/** A row of `qb.sponsor.prizes-done`. */
export interface DoneRow {
  itemId: string
  kind: PrizeKind
  how: DoneHow
  handlerName: string | null
  takerName: string | null
  description: string | null
  amount: number
  publicationId: string
  publicationName: string
  doneAt: string
  /** S15–17b: the Taker confirmed the cash paid or the prize sent; else confirmBy is when they have until. */
  confirmed?: boolean
  confirmBy?: string | null
  /** A sent digital prize's last characters (「…7Q2M」), never its content. */
  hint?: string | null
}

export async function readPrizesDone({ since, q, handledBy, offset, limit }: {
  since?: string | null
  q?: string | null
  /** A staff member's user id, or SELF: only the store prizes they handed over. */
  handledBy?: string | null
  offset: number
  limit: number
}): Promise<{ items: DoneRow[]; total: number }> {
  const params: Row = {}
  if (since) params.since = since
  const text = q?.trim()
  if (text) params.q = text
  if (handledBy) params.handledBy = handledBy
  const page = await runQuery<Row>('qb.sponsor.prizes-done', { params, offset, limit, count: true })
  return {
    total: page.total ?? page.items.length,
    items: page.items.map((row) => ({
      itemId: String(row.itemId),
      kind: String(row.kind) as PrizeKind,
      how: String(row.how) as DoneHow,
      handlerName: str(row.handlerName),
      takerName: str(row.takerName),
      description: str(row.description),
      amount: Number(row.amount ?? 0),
      publicationId: String(row.publicationId),
      publicationName: String(row.publicationName ?? ''),
      doneAt: String(row.doneAt),
      confirmed: row.confirmed === true,
      confirmBy: str(row.confirmBy),
      hint: str(row.hint),
    })),
  }
}

/** A row of `qb.sponsor.prize-stock`: a live publication's limited prize and how many are taken. */
export interface StockRow {
  publicationId: string
  publicationName: string
  /** The prize's name (Q123e); none on a publication from before it. */
  prizeName: string | null
  /** The in-store or digital prize's description: its first sentence names a prize without a name. */
  prize: string | null
  winners: number
  maxWinners: number
}

export async function readPrizeStock(): Promise<StockRow[]> {
  const page = await runQuery<Row>('qb.sponsor.prize-stock', { params: {}, limit: 100 })
  return page.items.map((row) => ({
    publicationId: String(row.publicationId),
    publicationName: String(row.publicationName ?? ''),
    prizeName: str(row.prizeName),
    prize: str(row.prize),
    winners: Number(row.winners ?? 0),
    maxWinners: Number(row.maxWinners ?? 0),
  }))
}

/** The start of the device's day (as "Today" reads it): "done today" counts from there. */
export function startOfToday(now: Date = new Date()): string {
  const day = new Date(now)
  day.setHours(0, 0, 0, 0)
  return day.toISOString()
}

// ---- other Sponsors' benefits the Sponsor hands over (Q89b-1) ------------------------------------------------------

/**
 * The claims of other Sponsors' benefits the Sponsor provides (`qb.sponsor.benefit-redemptions`): not in the queue's
 * template (they are the fulfiller's), yet store claims waiting on the Sponsor all the same. The count's key is this
 * one; the list and what was done are under it, so invalidating it refreshes them all.
 */
export const PROVIDED_CLAIMS_QUERY = ['qb', 'provided-claims'] as const

/** How many claims of provided benefits wait for the Sponsor (the tab's count adds them). */
export async function readProvidedClaimCount(at = minuteNow()): Promise<number> {
  // S-5: counted by the queue's rule, so the chip and the tab agree with the rows (a claim past its time is not one).
  return (await readProvidedClaims(at)).length
}

/** The claims of provided benefits, as the queue's store rows (no score: the template has none). */
export async function readProvidedClaims(at = minuteNow()): Promise<QueueRow[]> {
  const page = await searchRedemptions({ provided: true, status: 'CLAIMED', offset: 0, limit: 50 })
  // S-5: the queue's rule for waiting: a claim past its time to confirm is due again, not waiting.
  const until = Date.parse(at)
  return page.items.filter((row) => !row.confirmBy || Date.parse(row.confirmBy) > until).map((row) => ({
    itemId: row.redemptionId, kind: 'STORE', status: row.status, takerName: row.takerName,
    description: row.description, amount: row.amount, publicationId: row.publicationId,
    publicationName: row.publicationName, score: null, passed: null, requestedAt: row.claimedAt,
    deadline: row.confirmBy, disputed: false, disputeNote: null, provided: true,
  }))
}

/** The provided benefits handed over (since a time, found by code or taker), as the done rows, newest first. */
export async function readProvidedDone({ since, q, handledBy, limit }: { since?: string | null; q?: string | null;
  handledBy?: string | null; limit: number }): Promise<{ items: DoneRow[]; total: number }> {
  const page = await searchRedemptions({ provided: true, status: 'REDEEMED', since, q: q ?? undefined, handledBy,
    offset: 0, limit })
  const items = page.items
    .filter((row) => row.redeemedAt && (!since || row.redeemedAt >= since))
    .map((row): DoneRow => ({
      itemId: row.redemptionId, kind: 'STORE', how: row.handledBySelf ? 'SELF' : 'STAFF',
      handlerName: row.handledBySelf ? null : row.redeemedByName, takerName: row.takerName,
      description: row.description, amount: row.amount, publicationId: row.publicationId,
      publicationName: row.publicationName, doneAt: row.redeemedAt!,
    }))
    .sort((a, b) => byTime(b.doneAt, a.doneAt))
  return { items, total: page.total ?? items.length }
}

/** Two times in order (ISO strings of any offset); a missing one last. */
export function byTime(a: string | null, b: string | null): number {
  if (!a) return b ? 1 : 0
  if (!b) return -1
  return new Date(a).getTime() - new Date(b).getTime()
}
