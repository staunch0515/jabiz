import { api, ApiError, runProcess, runQuery, sessionFetch, unwrap, type Filter } from '@jabiz/admin'
import { ATTENTION_CHECKS, NOTE_CHECKS, PAGE_LIMIT, PROCESS, STALE_AFTER_MS, TEMPLATE, type ReconLevel,
  type ReportId } from './ids'
import type { SortSpec } from './api'

/*
 * What the finance pages read and run (docs/quizbuks/plans/Q9c-admin-finance.md), typed by hand after the templates of
 * backend/quizbuks (`queries/qb/admin`). Every call is the platform's: templates, their export
 * (`POST /api/queries/{id}/export`), the report archive (`REPORT_ISSUE`, `GET /api/reports/runs`) and the one QuizBuks
 * process finance runs here (`QB_TRANSFER_HOLD_RELEASE`). Amounts stay as the server sends them (exact decimals).
 */

type Row = Record<string, unknown>

const str = (value: unknown): string | null => (value == null || value === '' ? null : String(value))
const num = (value: unknown): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}
const amount = (value: unknown): string => (value == null || value === '' ? '0' : String(value))
const bool = (value: unknown): boolean => value === true || value === 'true'

/** One page of a list; `total` when the server counted all rows. */
export interface Page<T> {
  items: T[]
  total?: number
}

/** The time before which a transfer still sending is in doubt. */
export const staleBefore = (now: number = Date.now()) => new Date(now - STALE_AFTER_MS).toISOString()

/** The row of `qb.admin.finance-summary`: the wallets' totals and the transfers that wait for finance. */
export interface FinanceSummary {
  sponsorBalance: string
  sponsorHeld: string
  sponsorPendingCount: number
  sponsorPendingAmount: string
  takerBalance: string
  takerPendingOut: string
  transfersInReview: number
  transfersInDoubt: number
  heldTakers: number
  /** Q88b: the entry fees paid and not yet settled into the sponsors' cash accounts (2170). */
  entryFeesUnsettled: string
}

export async function readFinanceSummary(): Promise<FinanceSummary> {
  const row = (await runQuery<Row>(TEMPLATE.financeSummary, { params: { staleBefore: staleBefore() }, limit: 1 }))
    .items[0] ?? {}
  return {
    sponsorBalance: amount(row.sponsorBalance),
    sponsorHeld: amount(row.sponsorHeld),
    sponsorPendingCount: num(row.sponsorPendingCount),
    sponsorPendingAmount: amount(row.sponsorPendingAmount),
    takerBalance: amount(row.takerBalance),
    takerPendingOut: amount(row.takerPendingOut),
    transfersInReview: num(row.transfersInReview),
    transfersInDoubt: num(row.transfersInDoubt),
    heldTakers: num(row.heldTakers),
    entryFeesUnsettled: amount(row.entryFeesUnsettled),
  }
}

/** The row of `qb.admin.recon-summary` (`qb.reconcile` and `task.read`): the latest run and the open money tasks. */
export interface ReconSummary {
  lastRunId: string | null
  lastRunAt: string | null
  lastRunStatus: string | null
  lastRunItems: number
  /** The run's summary: JSON of the number found by each check (F-M14: for the counts by level). */
  lastRunSummary: string | null
  openTasks: number
}

export async function readReconSummary(): Promise<ReconSummary> {
  const row = (await runQuery<Row>(TEMPLATE.reconSummary, { limit: 1 })).items[0] ?? {}
  return {
    lastRunId: str(row.lastRunId),
    lastRunAt: str(row.lastRunAt),
    lastRunStatus: str(row.lastRunStatus),
    lastRunItems: num(row.lastRunItems),
    lastRunSummary: str(row.lastRunSummary),
    openTasks: num(row.openTasks),
  }
}

/** An account's balance now (the platform's `jabiz.ledger.account_balances`: debit less credit). */
export interface AccountBalance {
  code: string
  name: string
  type: string
  balance: string
}

export async function readAccountBalances(): Promise<AccountBalance[]> {
  const page = await runQuery<Row>(TEMPLATE.accountBalances, { params: { asOf: new Date().toISOString() },
    limit: 100 })
  return page.items.map((row) => ({ code: String(row.accountCode ?? ''), name: String(row.accountName ?? ''),
    type: String(row.accountType ?? ''), balance: amount(row.balance) }))
}

/** A row of `qb.admin.transfers` as finance sees it. */
export interface FinanceTransfer {
  transferId: string
  userId: string
  /** The Stripe account the transfer is bound to (only compared, never shown). */
  accountId: string | null
  /** The last four characters of the Stripe account: the page never shows more. */
  accountLast4: string | null
  amount: string
  fee: string
  net: string
  status: string
  approvalRequestId: string | null
  stripeTransferId: string | null
  reversedAmount: string
  failureCode: string | null
  createdAt: string | null
  sentAt: string | null
  stale: boolean
  held: boolean
  releasedAt: string | null
}

function toTransfer(row: Row): FinanceTransfer {
  const account = str(row.externalAccountId)
  return {
    transferId: String(row.transferId),
    userId: String(row.userId ?? ''),
    accountId: account,
    accountLast4: account ? account.slice(-4) : null,
    amount: amount(row.amount),
    fee: amount(row.fee),
    net: amount(row.net),
    status: String(row.status ?? ''),
    approvalRequestId: str(row.approvalRequestId),
    stripeTransferId: str(row.stripeTransferId),
    reversedAmount: amount(row.reversedAmount),
    failureCode: str(row.failureCode),
    createdAt: str(row.createdAt),
    sentAt: str(row.sentAt),
    stale: bool(row.stale),
    held: bool(row.held),
    releasedAt: str(row.releasedAt),
  }
}

/** What the transfer list is filtered by (from the address, so that the overview links to a filtered list). */
export interface TransferFilter {
  status: string | null
  userId: string | null
  transferId: string | null
  /** Created on or after this day (`YYYY-MM-DD`, UTC). */
  from: string | null
  /** Created on or before this day (`YYYY-MM-DD`, UTC). */
  to: string | null
  stale: boolean
  held: boolean
}

/** The first instant of a day (`YYYY-MM-DD`) in UTC, `days` later; null when it is not a day. */
export function dayStart(day: string | null, days = 0): string | null {
  const match = day ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) : null
  if (!match) return null
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days)).toISOString()
}

function periodFilters(field: string, from: string | null, to: string | null): Filter[] {
  const filters: Filter[] = []
  const start = dayStart(from)
  const end = dayStart(to, 1)
  if (start) filters.push({ field, op: 'gte', value: start })
  if (end) filters.push({ field, op: 'lt', value: end })
  return filters
}

export function transferFilters(filter: TransferFilter): Filter[] {
  const filters: Filter[] = []
  if (filter.transferId) filters.push({ field: 'transferId', op: 'eq', value: filter.transferId })
  if (filter.userId) filters.push({ field: 'userId', op: 'eq', value: filter.userId })
  if (filter.status) filters.push({ field: 'status', op: 'eq', value: filter.status })
  if (filter.stale) filters.push({ field: 'stale', op: 'eq', value: true })
  if (filter.held) filters.push({ field: 'held', op: 'eq', value: true })
  return [...filters, ...periodFilters('createdAt', filter.from, filter.to)]
}

/** A page of transfers, newest first, counted. */
export async function readFinanceTransfers(filter: TransferFilter, offset: number, limit: number, sorts?: SortSpec[], more?: Filter[]):
  Promise<Page<FinanceTransfer>> {
  const page = await runQuery<Row>(TEMPLATE.transfers, { params: { staleBefore: staleBefore() },
    filters: [...transferFilters(filter), ...(more ?? [])], sorts, offset, limit, count: true })
  return { items: page.items.map(toTransfer), total: page.total }
}

/** One transfer by its key; null when there is none. */
export async function readTransfer(transferId: string): Promise<FinanceTransfer | null> {
  const page = await runQuery<Row>(TEMPLATE.transfers, { params: { staleBefore: staleBefore() },
    filters: [{ field: 'transferId', op: 'eq', value: transferId }], limit: 1 })
  return page.items[0] ? toTransfer(page.items[0]) : null
}

/** A taker's wallet (the cache of 2120 and 2130 for them); null without one. */
export interface TakerWallet {
  balance: string
  pendingOut: string
}

export async function readTakerWallet(userId: string): Promise<TakerWallet | null> {
  const page = await runQuery<Row>(TEMPLATE.wallets, { params: { kind: 'TAKER' },
    filters: [{ field: 'ownerId', op: 'eq', value: userId }], limit: 1 })
  const row = page.items[0]
  return row ? { balance: amount(row.balance), pendingOut: amount(row.pendingOut) } : null
}

/** Lets a held taker's transfers go on. */
export async function releaseHold(userId: string) {
  return runProcess(PROCESS.holdRelease, { userId })
}

/** A row of `qb.admin.topups`. */
export interface FinanceTopUp {
  topUpId: string
  sponsorId: string
  company: string | null
  amount: string
  status: string
  createdAt: string | null
  paidAt: string | null
  paymentIntentId: string | null
  stripeFee: string | null
  netAmount: string | null
  presentmentCurrency: string | null
  presentmentAmount: string | null
  refundedAmount: string
  refundShortfall: string
  disputeStatus: string | null
  disputeClawback: string
  disputeShortfall: string
  checkReason: string | null
}

export interface TopUpFilter {
  status: string | null
  sponsorId: string | null
  topUpId: string | null
  from: string | null
  to: string | null
}

export function topUpFilters(filter: TopUpFilter): Filter[] {
  const filters: Filter[] = []
  if (filter.topUpId) filters.push({ field: 'topUpId', op: 'eq', value: filter.topUpId })
  if (filter.sponsorId) filters.push({ field: 'sponsorId', op: 'eq', value: filter.sponsorId })
  if (filter.status) filters.push({ field: 'status', op: 'eq', value: filter.status })
  return [...filters, ...periodFilters('createdAt', filter.from, filter.to)]
}

export async function readFinanceTopUps(filter: TopUpFilter, offset: number, limit: number, sorts?: SortSpec[]):
  Promise<Page<FinanceTopUp>> {
  const page = await runQuery<Row>(TEMPLATE.topUps, { filters: topUpFilters(filter), sorts, offset, limit, count: true })
  return {
    total: page.total,
    items: page.items.map((row) => ({
      topUpId: String(row.topUpId),
      sponsorId: String(row.sponsorId ?? ''),
      company: str(row.company),
      amount: amount(row.amount),
      status: String(row.status ?? ''),
      createdAt: str(row.createdAt),
      paidAt: str(row.paidAt),
      paymentIntentId: str(row.paymentIntentId),
      stripeFee: str(row.stripeFee),
      netAmount: str(row.netAmount),
      presentmentCurrency: str(row.presentmentCurrency),
      presentmentAmount: str(row.presentmentAmount),
      refundedAmount: amount(row.refundedAmount),
      refundShortfall: amount(row.refundShortfall),
      disputeStatus: str(row.disputeStatus),
      disputeClawback: amount(row.disputeClawback),
      disputeShortfall: amount(row.disputeShortfall),
      checkReason: str(row.checkReason),
    })),
  }
}

/** A run of the daily reconciliation (`qb.admin.recon-runs`). */
export interface ReconRun {
  runId: string
  scheduledTime: string | null
  status: string
  itemCount: number
  checkedAt: string | null
  /** Every check's count as JSON (the run's summary), for the counts by level. */
  summary: string | null
}

export async function readReconRuns(offset: number, limit: number, sorts?: SortSpec[], more?: Filter[]): Promise<Page<ReconRun>> {
  const page = await runQuery<Row>(TEMPLATE.reconRuns, { filters: more, sorts, offset, limit, count: true })
  return {
    total: page.total,
    items: page.items.map((row) => ({ runId: String(row.runId), scheduledTime: str(row.scheduledTime),
      status: String(row.status ?? ''), itemCount: num(row.itemCount), checkedAt: str(row.checkedAt),
      summary: str(row.summary) })),
  }
}

/** A difference a run found (`qb.admin.recon-items`). */
export interface ReconItem {
  itemId: string
  checkCode: string
  partyId: string | null
  /** The name of the operator the item is about, when its party is an operator (none for a user). */
  operatorName: string | null
  reference: string | null
  expected: string
  actual: string
  difference: string
}

/** A page of a run's differences, by check (then by how much they differ), counted. */
export async function readReconItems(runId: string, offset: number, limit: number, level?: ReconLevel | null):
  Promise<Page<ReconItem>> {
  const page = await runQuery<Row>(TEMPLATE.reconItems, { params: { runId }, filters: levelFilters(level),
    sorts: [{ field: 'checkCode', asc: true }, { field: 'difference', asc: false }], offset, limit, count: true })
  return {
    total: page.total,
    items: page.items.map((row) => ({ itemId: String(row.itemId), checkCode: String(row.checkCode ?? ''),
      partyId: str(row.partyId), operatorName: str(row.operatorName), reference: str(row.reference), expected: amount(row.expected),
      actual: amount(row.actual), difference: amount(row.difference) })),
  }
}

/**
 * F-M14b: the items of one level, asked of the server (a page holds at most {@link PAGE_LIMIT} items, so a level is
 * not picked out of the first page): attention and notes by their checks, differences as every other check (one `ne`
 * a check, the filters joined by AND: the list has no `notIn`).
 */
export function levelFilters(level?: ReconLevel | null): Filter[] {
  if (!level) return []
  return level === 'DIFFERENCE'
    ? [...ATTENTION_CHECKS, ...NOTE_CHECKS].map((check) => ({ field: 'checkCode', op: 'ne', value: check }))
    : [{ field: 'checkCode', op: 'in', values: [...(level === 'ATTENTION' ? ATTENTION_CHECKS : NOTE_CHECKS)] }]
}

/**
 * F-M14: for how many days an item for attention of a run has been found in a row, by check and object (the item's
 * reference, else its party, else '-'); the page looks an item up by {@link attentionKey}.
 */
export async function readAttentionDays(runId: string): Promise<Map<string, number>> {
  const page = await runQuery<Row>(TEMPLATE.reconAttentionDays,
    { params: { runId, checks: [...ATTENTION_CHECKS] }, limit: PAGE_LIMIT })
  return new Map(page.items.map((row) => [`${String(row.checkCode)}:${String(row.objectKey)}`, num(row.days)]))
}

/** The key of an item in {@link readAttentionDays}. */
export function attentionKey(item: Pick<ReconItem, 'checkCode' | 'reference' | 'partyId'>): string {
  return `${item.checkCode}:${item.reference ?? item.partyId ?? '-'}`
}

/** A report's period: the month's first instant and the next month's, in UTC (the reports' zone). */
export interface Period {
  from: string
  to: string
}

/** The period of a month (`YYYY-MM`); null when it is not one. */
export function monthPeriod(month: string): Period | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month)
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) return null
  const year = Number(match[1])
  const index = Number(match[2]) - 1
  return { from: new Date(Date.UTC(year, index, 1)).toISOString(),
    to: new Date(Date.UTC(year, index + 1, 1)).toISOString() }
}

/** The month before the one of `now` (`YYYY-MM`, UTC): the one a monthly report is usually made for. */
export function previousMonth(now: Date = new Date()): string {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

/** A row of `qb.admin.monthly`: one kind of transaction in the month. */
export interface MonthlyRow {
  category: string
  transactionCount: number
  amount: string
  /** What the kind moved on each account (debit less credit), by account code. */
  moves: Record<string, string>
}

/** The monthly report's account columns, by account code. */
export const MONTHLY_COLUMNS: Record<string, string> = {
  '1110': 'stripeBalance',
  '1120': 'bank',
  '2110': 'sponsorWallets',
  '2120': 'takerWallets',
  '2130': 'inTransit',
  '4110': 'revenue',
  '5110': 'paymentFees',
  '5120': 'promotion',
  '2140': 'operatorPayable',
  '5130': 'operatorShares',
  /** Q87a: the sponsors' cash accounts. */
  '2160': 'sponsorCash',
  // Q87b: the fees receivable, the fee revenue and the tax on it.
  '1130': 'feesReceivable',
  '4120': 'feeRevenue',
  '2150': 'taxPayable',
  /** Q88b: the entry fees unsettled. */
  '2170': 'entryFeesUnsettled',
  /** F-M5: the platform fees prepaid when a publication is submitted (2180). */
  '2180': 'feePrepayments',
  /** F-M16: the allowance against granted credit that is a discount, and the discount against the fee revenue. */
  '2195': 'feeCreditAllowance',
  '4125': 'feeGiftDiscount',
}

export async function readMonthly(period: Period): Promise<MonthlyRow[]> {
  const page = await runQuery<Row>(TEMPLATE.monthly, { params: { ...period }, limit: 100 })
  return page.items.map((row) => ({
    category: String(row.category ?? ''),
    transactionCount: num(row.transactionCount),
    amount: amount(row.amount),
    moves: Object.fromEntries(Object.entries(MONTHLY_COLUMNS).map(([code, column]) => [code, amount(row[column])])),
  }))
}

/** A row of `qb.admin.balances`: an account, or a check. */
export interface BalanceRow {
  rowKind: 'ACCOUNT' | 'CHECK'
  code: string
  name: string
  opening: string
  debit: string
  credit: string
  closing: string
  partyTotal: string | null
  matches: boolean | null
}

export async function readBalances(period: Period): Promise<BalanceRow[]> {
  const page = await runQuery<Row>(TEMPLATE.balances, { params: { ...period }, limit: 100 })
  return page.items.map((row) => ({
    rowKind: row.rowKind === 'CHECK' ? 'CHECK' : 'ACCOUNT',
    code: String(row.code ?? ''),
    name: String(row.name ?? ''),
    opening: amount(row.opening),
    debit: amount(row.debit),
    credit: amount(row.credit),
    closing: amount(row.closing),
    partyTotal: str(row.partyTotal),
    matches: row.matches == null ? null : bool(row.matches),
  }))
}

/** The formats the platform exports a report in. */
export const EXPORT_FORMATS = ['csv', 'xlsx', 'pdf'] as const
export type ExportFormat = (typeof EXPORT_FORMATS)[number]

/** The file name of a `Content-Disposition` header (`filename="…"`); null without one. */
export function fileNameOf(disposition: string | null): string | null {
  const match = disposition ? /filename="?([^";]+)"?/i.exec(disposition) : null
  return match ? match[1] : null
}

/**
 * Exports every row of a report for a period through the platform's endpoint
 * (`POST /api/queries/{id}/export?format=`) and hands the file to the browser under the server's name. Throws an
 * `ApiError` when the server refuses (`REPORT_TOO_LARGE` beyond its row limit: never cut short).
 */
export async function exportReport(id: ReportId, period: Period, format: ExportFormat) {
  await exportTemplate(id, { ...period }, format)
}

/**
 * Exports every row of a template with its parameters through the platform's endpoint, as {@link exportReport} does
 * for a report (F-C2: the usage by month, too).
 */
export async function exportTemplate(id: string, params: Record<string, unknown>, format: ExportFormat) {
  const response = await sessionFetch(`/api/queries/${encodeURIComponent(id)}/export?format=${format}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ params }),
  })
  if (!response.ok) {
    let problem: Record<string, unknown> | undefined
    try {
      problem = (await response.json()) as Record<string, unknown>
    } catch {
      problem = undefined
    }
    throw new ApiError(response.status, problem)
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = fileNameOf(response.headers.get('Content-Disposition')) ?? `${id}.${format}`
    link.rel = 'noopener'
    link.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }
}

/** What `REPORT_ISSUE` answers. */
export interface Issued {
  runId: string
  contentHash: string
  rowCount: number
}

/** Issues a report for a period: the platform archives every row with the content hash (only appended to). */
export async function issueReport(id: ReportId, period: Period, supersedes?: string | null): Promise<Issued> {
  const output = await runProcess<Row>(PROCESS.reportIssue, { templateId: id, params: { ...period },
    ...(supersedes ? { supersedes } : {}) })
  return { runId: String(output.runId), contentHash: String(output.contentHash ?? ''),
    rowCount: num(output.rowCount) }
}

/** An issued run of a report, as the archive lists it. */
export interface IssuedRun {
  runId: string
  period: string | null
  /** The period it was issued for (its parameters). */
  from: string | null
  to: string | null
  rowCount: number
  contentHash: string
  issuedBy: string | null
  issuedTime: string | null
  supersededBy: string | null
}

/** Whether two instants are the same (the archive may write them in another form). */
const sameInstant = (a: string | null, b: string) => a != null && Date.parse(a) === Date.parse(b)

/**
 * The latest issued runs of a report the caller may read (`report.archive.read`) that were issued for the period,
 * newest first: the archive lists the latest runs of the template, each run's own parameters say its period.
 */
export async function readIssuedRuns(id: ReportId, period: Period): Promise<IssuedRun[]> {
  const runs = await unwrap(api.GET('/api/reports/runs', { params: { query: { template: id, limit: 50 } } }))
  const all = await Promise.all((runs ?? []).map(async (run) => {
    const detail = await unwrap(api.GET('/api/reports/runs/{runId}', { params: { path: { runId: String(run.runId) } } }))
    const params = (detail?.params ?? {}) as Row
    return { run, from: str(params.from), to: str(params.to) }
  }))
  return all.filter(({ from, to }) => sameInstant(from, period.from) && sameInstant(to, period.to)).map(({ run, from, to }) => ({
    runId: String(run.runId),
    period: str(run.period),
    from,
    to,
    rowCount: num(run.rowCount),
    contentHash: String(run.contentHash ?? ''),
    issuedBy: str(run.issuedBy),
    issuedTime: str(run.issuedTime),
    supersededBy: str(run.supersededBy),
  }))
}

/** A row of `qb.admin.bank-topups` (Q13a). */
export interface BankTopUp {
  topUpId: string
  sponsorId: string
  company: string | null
  transferCode: string | null
  requestedAmount: string
  /** What is credited: the amount asked for until finance records what arrived. */
  amount: string
  status: string
  createdAt: string | null
  payerName: string | null
  transferDate: string | null
  reportedAt: string | null
  receivedOn: string | null
  bankReference: string | null
  recordedBy: string | null
  recordedAt: string | null
  approvalRequestId: string | null
  paidAt: string | null
}

function toBankTopUp(row: Row): BankTopUp {
  return {
    topUpId: String(row.topUpId),
    sponsorId: String(row.sponsorId ?? ''),
    company: str(row.company),
    transferCode: str(row.transferCode),
    requestedAmount: amount(row.requestedAmount),
    amount: amount(row.amount),
    status: String(row.status ?? ''),
    createdAt: str(row.createdAt),
    payerName: str(row.payerName),
    transferDate: str(row.transferDate),
    reportedAt: str(row.reportedAt),
    receivedOn: str(row.receivedOn),
    bankReference: str(row.bankReference),
    recordedBy: str(row.recordedBy),
    recordedAt: str(row.recordedAt),
    approvalRequestId: str(row.approvalRequestId),
    paidAt: str(row.paidAt),
  }
}

/** The bank top-ups, newest first, of a state (all when null) or with a transfer code. */
export async function readBankTopUps(status: string | null, code: string | null, offset: number, limit: number, sorts?: SortSpec[], more?: Filter[]):
  Promise<Page<BankTopUp>> {
  const filters: Filter[] = []
  if (status) filters.push({ field: 'status', op: 'eq', value: status })
  if (code) filters.push({ field: 'transferCode', op: 'eq', value: code })
  const page = await runQuery<Row>(TEMPLATE.bankTopUps, { filters: [...filters, ...(more ?? [])], sorts, offset, limit, count: true })
  return { total: page.total, items: page.items.map(toBankTopUp) }
}

/** One bank top-up; null when there is none. */
export async function readBankTopUp(topUpId: string): Promise<BankTopUp | null> {
  const page = await runQuery<Row>(TEMPLATE.bankTopUps, { filters: [{ field: 'topUpId', op: 'eq', value: topUpId }],
    limit: 1 })
  return page.items[0] ? toBankTopUp(page.items[0]) : null
}

/** `BankTopUps.RecordInput`: what the statement shows; `receivedOn` is a day (`YYYY-MM-DD`) in Japan. */
export type BankRecordInput = {
  topUpId: string
  amount: number
  receivedOn: string
  bankReference: string
}

/** Records the money for another administrator's approval; the output names the request. */
export const recordBankTopUp = (input: BankRecordInput) =>
  runProcess<{ topUpId: string; status: string; approvalRequestId: string | null }>(PROCESS.bankRecord, input)

/** Today in Japan (`YYYY-MM-DD`), where the bank is: the server checks the day against it. */
export function todayInJapan(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit',
    day: '2-digit' }).format(now)
}

/** A row of `qb.admin.investor-metrics` (Q27): the platform's figures of one UTC month. */
export interface InvestorMonth {
  month: string
  newSponsors: number
  activeSponsors: number
  retainedSponsors: number
  publicationsWentOn: number
  newTakers: number
  activeTakers: number
  attempts: number
  completions: number
  passes: number
  prizesWon: number
  prizesClaimed: number
  prizesRedeemed: number
  invitationsSent: number
  invitationsAnswered: number
  topUps: number
  topUpAmount: string
  rewardsPaid: string
  commission: string
}

/** A row of `qb.admin.investor-sponsors` (Q27): one sponsor's figures over the period. */
export interface InvestorSponsor {
  /** The sponsor's key: a sponsor's user id (S0: the publisher's id). */
  publisherId: string
  company: string
  takers: number
  attempts: number
  completions: number
  passes: number
  prizesWon: number
  prizesRedeemed: number
  invitationsSent: number
  invitationsAnswered: number
}

/** The longest period the investors' report takes (its template stops there too). */
export const INVESTOR_MAX_MONTHS = 36

/**
 * The period of the months `from` to `to` (both `YYYY-MM`, UTC, the end's next month excluded); null when either is
 * not a month, the first is after the last, or the period is longer than {@link INVESTOR_MAX_MONTHS}.
 */
export function monthRange(from: string, to: string): Period | null {
  const first = monthPeriod(from)
  const last = monthPeriod(to)
  if (!first || !last || first.from > last.from) return null
  const months = (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5)) - Number(from.slice(5)) + 1
  if (months > INVESTOR_MAX_MONTHS) return null
  return { from: first.from, to: last.to }
}

export async function readInvestorMetrics(period: Period): Promise<InvestorMonth[]> {
  const page = await runQuery<Row>(TEMPLATE.investorMetrics, { params: { ...period }, limit: INVESTOR_MAX_MONTHS })
  return page.items.map((row) => ({
    month: String(row.month ?? ''),
    newSponsors: num(row.newSponsors),
    activeSponsors: num(row.activeSponsors),
    retainedSponsors: num(row.retainedSponsors),
    publicationsWentOn: num(row.publicationsWentOn),
    newTakers: num(row.newTakers),
    activeTakers: num(row.activeTakers),
    attempts: num(row.attempts),
    completions: num(row.completions),
    passes: num(row.passes),
    prizesWon: num(row.prizesWon),
    prizesClaimed: num(row.prizesClaimed),
    prizesRedeemed: num(row.prizesRedeemed),
    invitationsSent: num(row.invitationsSent),
    invitationsAnswered: num(row.invitationsAnswered),
    topUps: num(row.topUps),
    topUpAmount: amount(row.topUpAmount),
    rewardsPaid: amount(row.rewardsPaid),
    commission: amount(row.commission),
  }))
}

export async function readInvestorSponsors(period: Period): Promise<InvestorSponsor[]> {
  const page = await runQuery<Row>(TEMPLATE.investorSponsors, { params: { ...period }, limit: 500 })
  return page.items.map((row) => ({
    publisherId: String(row.publisherId ?? ''),
    company: String(row.company ?? ''),
    takers: num(row.takers),
    attempts: num(row.attempts),
    completions: num(row.completions),
    passes: num(row.passes),
    prizesWon: num(row.prizesWon),
    prizesRedeemed: num(row.prizesRedeemed),
    invitationsSent: num(row.invitationsSent),
    invitationsAnswered: num(row.invitationsAnswered),
  }))
}
