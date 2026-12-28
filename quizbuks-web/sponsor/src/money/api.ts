import { fileNameOf, runQuery, sessionFetch, toApiError } from '@jabiz/client'
import { MONEY_TEMPLATE } from './ids'

/*
 * The money pages' calls, typed by hand after the templates `qb.sponsor.money-ledger`, `-summary` and
 * `qb.sponsor.money-outstanding`. The list, the totals and the export are asked with the same parameters.
 */

type Row = Record<string, unknown>

const num = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value ?? 0)
  return Number.isFinite(n) ? n : 0
}
const str = (value: unknown): string | null => (value == null || value === '' ? null : String(value))

/** The four accounts of the ledger: `RESERVED` (set aside for a publication) shows with the fee account. */
export type LedgerAccount = 'WALLET' | 'FEE' | 'RESERVED' | 'AI'
/** The filters of the page: all, or one of the three accounts (the fee account includes what is set aside). */
export type AccountFilter = 'ALL' | 'WALLET' | 'FEE' | 'AI'
export const ACCOUNT_FILTERS: readonly AccountFilter[] = ['ALL', 'WALLET', 'FEE', 'AI']

export type LedgerKind =
  | 'REWARD' | 'REFERRAL' | 'REWARD_BACK' | 'TOP_UP' | 'TOP_UP_BACK' | 'KUDOS_BUY' | 'KUDOS_SELL'
  | 'AI_BUY' | 'AI_BACK' | 'AI_USE' | 'AI_USE_BACK' | 'RESERVE' | 'RELEASE' | 'FEE_PAID' | 'FEE_BACK'
  | 'CREDIT_GRANTED' | 'CREDIT_EXPIRED' | 'ENTRY_FEES' | 'OPERATOR_IN' | 'OTHER_IN' | 'OTHER_OUT'

export const LEDGER_KINDS: readonly LedgerKind[] = ['REWARD', 'REFERRAL', 'REWARD_BACK', 'TOP_UP', 'TOP_UP_BACK',
  'KUDOS_BUY', 'KUDOS_SELL', 'AI_BUY', 'AI_BACK', 'AI_USE', 'AI_USE_BACK', 'RESERVE', 'RELEASE', 'FEE_PAID', 'FEE_BACK',
  'CREDIT_GRANTED', 'CREDIT_EXPIRED', 'ENTRY_FEES', 'OPERATOR_IN', 'OTHER_IN', 'OTHER_OUT']

const kindOf = (value: unknown): LedgerKind =>
  LEDGER_KINDS.includes(value as LedgerKind) ? value as LedgerKind : 'OTHER_IN'
const accountOf = (value: unknown): LedgerAccount =>
  value === 'FEE' || value === 'RESERVED' || value === 'AI' ? value : 'WALLET'

export interface LedgerRow {
  rowKey: string
  kind: LedgerKind
  account: LedgerAccount
  occurredAt: string
  amount: number
  balance: number
  entries: number
  takers: number
  publicationId: string | null
  publicationName: string | null
  userKey: string | null
  userName: string | null
  score: number | null
  fullScore: number | null
  tierFrom: number | null
  topUpId: string | null
  topUpMethod: string | null
  topUpStatus: string | null
  feeKind: string | null
  feePeriod: string | null
  invoiceId: string | null
  /** Q119f: the bill was paid by the automatic payment ("自动从平台费账户付", board S24). */
  invoiceAutoPaid: boolean
}

export function toLedgerRow(row: Row): LedgerRow {
  return {
    rowKey: String(row.rowKey ?? ''),
    kind: kindOf(row.kind),
    account: accountOf(row.account),
    occurredAt: String(row.occurredAt ?? ''),
    amount: num(row.amount),
    balance: num(row.balance),
    entries: num(row.entries) || 1,
    takers: num(row.takers),
    publicationId: str(row.publicationId),
    publicationName: str(row.publicationName),
    userKey: str(row.userKey),
    userName: str(row.userName),
    score: row.score == null ? null : num(row.score),
    fullScore: row.fullScore == null ? null : num(row.fullScore),
    tierFrom: row.tierFrom == null ? null : num(row.tierFrom),
    topUpId: str(row.topUpId),
    topUpMethod: str(row.topUpMethod),
    topUpStatus: str(row.topUpStatus),
    feeKind: str(row.feeKind),
    feePeriod: str(row.feePeriod),
    invoiceId: str(row.invoiceId),
    invoiceAutoPaid: row.invoiceAutoPaid === true || row.invoiceAutoPaid === 'true',
  }
}

/** The month in the device's zone: `YYYY-MM`, the default this month. */
export interface LedgerFilters {
  month: string
  account: AccountFilter
  publicationId: string | null
  userKey: string | null
}

export function monthOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

/** The month before (`2026-01` → `2025-12`). */
export function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return monthOf(new Date(y, m - 2, 1))
}

/** The months offered: this one and the eleven before it, newest first. */
export function monthsUpTo(now: Date, count = 12): string[] {
  const months = [monthOf(now)]
  while (months.length < count) months.push(previousMonth(months[months.length - 1]))
  return months
}

/** The month's start and the next month's start, in the device's zone, as instants. */
export function periodOf(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number)
  return { from: new Date(y, m - 1, 1).toISOString(), to: new Date(y, m, 1).toISOString() }
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The filters an address asks for (`?month=&account=&publication=&user=`); anything else is ignored. */
export function ledgerFiltersOf(search: string, now: Date): LedgerFilters {
  const params = new URLSearchParams(search)
  const month = params.get('month') ?? ''
  const account = params.get('account') ?? ''
  const publication = params.get('publication')?.trim() ?? ''
  const user = params.get('user')?.trim() ?? ''
  const months = monthsUpTo(now)
  return {
    month: MONTH.test(month) && month <= months[0] ? month : months[0],
    account: ACCOUNT_FILTERS.includes(account as AccountFilter) ? account as AccountFilter : 'ALL',
    publicationId: UUID.test(publication) ? publication.toLowerCase() : null,
    userKey: /^[0-9a-f]{32}$/i.test(user) ? user.toLowerCase() : null,
  }
}

/** The address of the filters (the current month and all accounts are left out). */
export function searchOf(filters: LedgerFilters, now: Date): string {
  const params = new URLSearchParams()
  if (filters.month !== monthOf(now)) params.set('month', filters.month)
  if (filters.account !== 'ALL') params.set('account', filters.account)
  if (filters.publicationId) params.set('publication', filters.publicationId)
  if (filters.userKey) params.set('user', filters.userKey)
  const text = params.toString()
  return text ? `?${text}` : ''
}

/** The templates' parameters for the filters: the list, the totals and the export use the same. */
export function ledgerParams(filters: LedgerFilters): Record<string, string> {
  const params: Record<string, string> = { ...periodOf(filters.month) }
  if (filters.account !== 'ALL') params.account = filters.account
  if (filters.publicationId) params.publicationId = filters.publicationId
  if (filters.userKey) params.userKey = filters.userKey
  return params
}

export async function searchLedger(params: Record<string, string>, offset: number, limit: number) {
  const page = await runQuery<Row>(MONEY_TEMPLATE.ledger, {
    params, sorts: [{ field: 'occurredAt', asc: false }], offset, limit, count: true })
  return { total: page.total, items: page.items.map(toLedgerRow) }
}

export interface LedgerSummary {
  /** Came in to the Kudos accounts. */
  incoming: number
  /** Q119n (S24): came in to the platform fee account; the page adds it to `incoming` (2026-12-28: no yen sign). */
  incomingYen: number
  rewards: number
  platformFees: number
  aiUsage: number
}

export async function readLedgerSummary(params: Record<string, string>): Promise<LedgerSummary> {
  const { from, to } = params
  const row = (await runQuery<Row>(MONEY_TEMPLATE.summary, { params: { from, to }, limit: 1 })).items[0] ?? {}
  return { incoming: num(row.incoming), incomingYen: num(row.incomingYen), rewards: num(row.rewards), platformFees: num(row.platformFees),
    aiUsage: num(row.aiUsage) }
}

/** A running or scheduled publication that pays from the Kudos wallet, with the most it may still pay. */
export interface OutstandingRow {
  publicationId: string
  publicationName: string
  outstanding: number
  unbounded: boolean
}

export async function readOutstanding(): Promise<OutstandingRow[]> {
  const page = await runQuery<Row>(MONEY_TEMPLATE.outstanding, { limit: 200 })
  return page.items.map((row) => ({ publicationId: String(row.publicationId ?? ''),
    publicationName: String(row.publicationName ?? ''), outstanding: num(row.outstanding),
    unbounded: num(row.unbounded) === 1 }))
}

export type ExportFormat = 'csv' | 'xlsx'

/** Exports the rows the parameters list, newest first, through the platform's endpoint. */
export async function exportLedger(format: ExportFormat, params: Record<string, string>) {
  const response = await sessionFetch(
    `/api/queries/${encodeURIComponent(MONEY_TEMPLATE.ledger)}/export?format=${format}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ params, sorts: [{ field: 'occurredAt', asc: false }] }),
    })
  if (!response.ok) throw await toApiError(response)
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = fileNameOf(response.headers.get('Content-Disposition')) ?? `${MONEY_TEMPLATE.ledger}.${format}`
    link.rel = 'noopener'
    link.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }
}
