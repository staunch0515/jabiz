import { runProcess, runQuery } from '@jabiz/client'
import { payInvoice, receiptLanguage, saveDocumentPdf, WALLET_QUERY } from '../wallet/api'
import { MONEY_QUERY } from './ids'

/*
 * S-3 (board S28 「账单」): the bills one row per month, `qb.sponsor.fee-months`, and the month's statement PDF,
 * `QB_FEE_STATEMENT_DOCUMENT` (issued once by the server, then always the archived bytes).
 */

export const BILLS_TEMPLATE = 'qb.sponsor.fee-months'
export const STATEMENT_PROCESS = 'QB_FEE_STATEMENT_DOCUMENT'
const INVOICES_TEMPLATE = 'qb.sponsor.fee-invoices'

export const BILLS_QUERY = [...MONEY_QUERY, 'bills'] as const
/** What paying a month changes: its row, the accounts' cards and the invoices. */
export const PAID_QUERIES = [BILLS_QUERY, WALLET_QUERY] as const

/** How a month stands: owed, paid by the Sponsor's own action, or paid without them. */
export type BillState = 'UNPAID' | 'PAID' | 'PAID_AUTO'

export interface BillMonth {
  /** `2026-11` */
  period: string
  total: number
  /** The month's sums by kind of fee, largest first. */
  kinds: { kind: string; total: number }[]
  state: BillState
  owed: number
  /** F-M16: the gift credit that paid the month's fees; the net is the total less it. */
  giftDeducted: number
  openInvoices: number
  /** The month's statement, once issued. */
  documentRunId: string | null
}

type Row = Record<string, unknown>

const num = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value ?? 0)
  return Number.isFinite(n) ? n : 0
}

const stateOf = (value: unknown): BillState => (value === 'UNPAID' || value === 'PAID' ? value : 'PAID_AUTO')

function kindsOf(value: unknown): { kind: string; total: number }[] {
  if (typeof value !== 'string' || value === '') return []
  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) return []
    return parsed.map((item: Row) => ({ kind: String(item.kind ?? ''), total: num(item.total) }))
  } catch {
    return []
  }
}

/** "2026-12" for a day: the month whose bills are not out yet (the page shows the months before it). */
export function monthOf(day: Date): string {
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}`
}

/** Every month before `before` that has platform fees, newest first. */
export async function readBillMonths(before: string): Promise<BillMonth[]> {
  const page = await runQuery<Row>(BILLS_TEMPLATE, { params: { before }, sorts: [{ field: 'period', asc: false }],
    limit: 240 })
  return page.items.map((row) => ({
    period: String(row.period ?? ''),
    total: num(row.total),
    kinds: kindsOf(row.kinds),
    state: stateOf(row.state),
    owed: num(row.owed),
    giftDeducted: num(row.giftDeducted),
    openInvoices: num(row.openInvoices),
    documentRunId: row.documentRunId == null ? null : String(row.documentRunId),
  }))
}

/** The month's statement: issued by the server the first time, then its PDF exactly as kept. */
export async function downloadStatement(period: string, language: string | undefined) {
  const issued = await runProcess<{ documentRunId: string; documentNo: string | null }>(STATEMENT_PROCESS,
    { period, language: receiptLanguage(language) })
  await saveDocumentPdf(issued.documentRunId, issued.documentNo ?? `statement-${period}`)
  return issued
}

/**
 * Pays what a month still owes: its open invoices one after another with `QB_FEE_INVOICE_PAY` (the server allocates
 * and pays what the account can). Stops at the first refusal.
 */
export async function payMonth(period: string): Promise<number> {
  const page = await runQuery<Row>(INVOICES_TEMPLATE, {
    filters: [{ field: 'period', op: 'eq', value: period }, { field: 'status', op: 'in', values: ['OPEN', 'PARTIAL', 'OVERDUE'] }],
    sorts: [{ field: 'issuedAt', asc: true }], limit: 100 })
  let paid = 0
  for (const row of page.items) {
    await payInvoice(String(row.invoiceId))
    paid += 1
  }
  return paid
}
