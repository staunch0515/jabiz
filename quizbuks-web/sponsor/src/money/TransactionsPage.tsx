import {
  Alert,
  AlertDescription,
  Button,
  cn,
  DataTable,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Skeleton,
  notify,
  type ColumnDef,
  type PaginationState,
  useIsMobile,
} from '@jabiz/ui'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, Download, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { formatKudos } from '../qb/kudos'
import { problemText } from '../qb/problems'
import { Link, navigate, useLocation } from '../qb/router'
import { FilterChips, RowsLoading } from '../rows/RowList'
import { AreaPageHeader } from '../shell/AreaPageHeader'
import { TRANSACTIONS_PATH } from '../shell/paths'
import { downloadReceipt, searchFeeCharges, WALLET_QUERY, type ChargeRow } from '../wallet/api'
import {
  ACCOUNT_FILTERS,
  exportLedger,
  ledgerFiltersOf,
  ledgerParams,
  monthOf,
  monthsUpTo,
  previousMonth,
  readLedgerSummary,
  searchLedger,
  searchOf,
  type AccountFilter,
  type ExportFormat,
  type LedgerFilters,
  type LedgerRow,
  type LedgerSummary,
} from './api'
import { chargeParts, useMonthLabel } from './AccountsPage'
import { formatSigned, formatYen, NUMERIC } from './format'
import { MONEY_QUERY } from './ids'
import './messages'

/** The whole month in one go (board S24 has no pages); a month with more rows than this gets pages. */
const PAGE_SIZE = 500

/** The kinds of the rewards: one row per publication and hour when several (the main session's answer 1). */
const REWARD_KINDS = new Set(['REWARD', 'REFERRAL'])

/**
 * The money area's transactions (Q119f, board S24): a month and an account, the month's four sums, then one row per
 * ledger transaction on an account, newest first, with the balance after it; "see the month before" at the end. The
 * address holds the choice (`?month=&account=`, and `?publication=` / `?user=` from a publication or a Taker), so it
 * can be shared and gone back to.
 */
export function TransactionsPage() {
  const { t, i18n } = useTranslation(SPONSOR)
  const { search } = useLocation()
  const now = useMemo(() => new Date(), [])
  const filters = ledgerFiltersOf(search, now)
  const params = ledgerParams(filters)
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: PAGE_SIZE })
  const mobile = useIsMobile()
  const go = (next: Partial<LedgerFilters>) =>
    navigate(`${TRANSACTIONS_PATH}${searchOf({ ...filters, ...next }, now)}`)
  const monthLabel = (month: string, current = false) => {
    const [year, m] = month.split('-').map(Number)
    // P22: English names the month ("December", not "12"); Chinese and Japanese write the number.
    const monthName = new Date(year, m - 1, 1).toLocaleString(i18n.language, { month: 'long' })
    if (current) return t('money.ledger.monthOptionCurrent', { month: m, monthName })
    return year === now.getFullYear() ? t('money.ledger.monthOption', { month: m, monthName })
      : t('money.ledger.monthOptionYear', { month: m, monthName, year })
  }

  const list = useQuery({
    queryKey: [...MONEY_QUERY, 'ledger', params, pagination.pageIndex],
    queryFn: () => searchLedger(params, pagination.pageIndex * PAGE_SIZE, PAGE_SIZE),
    placeholderData: keepPreviousData,
  })
  const summary = useQuery({ queryKey: [...MONEY_QUERY, 'summary', filters.month],
    queryFn: () => readLedgerSummary(params) })
  const exporting = useMutation({
    mutationFn: (format: ExportFormat) => exportLedger(format, params),
    onError: (error) => notify.error(problemText(error)),
  })

  const months = monthsUpTo(now)
  const earliest = months[months.length - 1]
  const before = previousMonth(filters.month)
  const lastPage = !list.data || (pagination.pageIndex + 1) * PAGE_SIZE >= (list.data.total ?? 0)
  const columns = useLedgerColumns()

  return (
    <section className="flex flex-col gap-5" data-testid="money-transactions">
      <AreaPageHeader title={t('money.title')} description={t('money.intro')} />
      <div className="flex flex-wrap items-center gap-3">
        <span id="ledger-month-label" className="text-sm font-bold">{t('money.ledger.month')}</span>
        {/* A menu that is not modal, not a Select: a Select hides the page with aria-hidden while it stays focusable
            (axe aria-hidden-focus; @jabiz/ui's DropdownMenu note). It looks the same as the board's chooser. */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            {/* The menu gives the trigger its own id: the name is the label and the month shown. */}
            <Button variant="outline" data-testid="ledger-month"
              aria-labelledby="ledger-month-label ledger-month-value"
              className="h-[38px] w-52 justify-between px-3 text-sm font-normal">
              <span id="ledger-month-value">{monthLabel(filters.month, filters.month === monthOf(now))}</span>
              <ChevronDown aria-hidden className="text-muted-foreground size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            <DropdownMenuRadioGroup value={filters.month} onValueChange={(month) => go({ month })}>
              {months.map((month) => (
                <DropdownMenuRadioItem key={month} value={month}>
                  {monthLabel(month, month === monthOf(now))}</DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {/* Board S24: the accounts as separate pills, as the lists' filters. */}
        <FilterChips<AccountFilter> value={filters.account} onChange={(account) => go({ account })} testId="ledger-account"
          chips={ACCOUNT_FILTERS.map((key) => ({ key, label: t(`money.ledger.filters.${key}`) }))} />
        <span className="flex-1" />
        {(['csv', 'xlsx'] as const).map((format) => (
          <Button key={format} variant="outline" className="h-[38px] rounded-full px-3.5 text-sm" disabled={exporting.isPending}
            data-testid={`ledger-export-${format}`} onClick={() => exporting.mutate(format)}>
            <Download aria-hidden />
            {format === 'csv' ? t('money.ledger.exportCsv') : t('money.ledger.exportXlsx')}
          </Button>
        ))}
      </div>
      <FilterNotes filters={filters} rows={list.data?.items ?? []} onClear={(next) => go(next)} />
      <Sums month={monthLabel(filters.month)} summary={summary.data ?? null} failed={summary.isError} />
      {list.isPending ? (
        <RowsLoading rows={5} label={t('money.ledger.table')} />
      ) : list.isError ? (
        <Alert variant="destructive" data-testid="ledger-failed">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {t('money.ledger.failed')}
            <Button size="sm" variant="outline" onClick={() => void list.refetch()}>{t('money.ledger.retry')}</Button>
          </AlertDescription>
        </Alert>
      ) : (
        <div className="flex flex-col gap-0">
          {mobile ? (
            // A phone (board S24): each row a plain card in the table's order (no table header).
            <LedgerCards rows={list.data.items} />
          ) : (
            <DataTable<LedgerRow> label={t('money.ledger.table')} columns={columns} data={list.data.items}
              getRowId={(row) => row.rowKey} stale={list.isPlaceholderData}
              className={'[&_[data-slot=data-table-toolbar]]:hidden [&>div.border]:bg-card [&>div.border]:overflow-hidden '
                + '[&>div.border]:rounded-2xl [&_[data-slot=table-container]]:rounded-2xl [&_th]:text-[13px] [&_th]:font-bold'}
              {...((list.data.total ?? 0) > PAGE_SIZE
                ? { pagination, onPaginationChange: setPagination, rowCount: list.data.total, pageSizeOptions: [PAGE_SIZE] }
                : {})}
              rowProps={(row) => ({ 'data-testid': 'ledger-row', 'data-kind': row.kind, 'data-account': row.account })}
              empty={<LedgerEmpty />} />
          )}
          {lastPage && filters.month > earliest && (
            <Link to={`${TRANSACTIONS_PATH}${searchOf({ ...filters, month: before }, now)}`} data-testid="ledger-more"
              className="hover:bg-accent/40 focus-visible:ring-ring bg-card mt-3 flex items-center rounded-2xl border px-5 py-3 text-sm font-bold outline-none focus-visible:ring-2">
              <span className="flex-1">{t('money.ledger.more', { month: monthLabel(before) })}</span>
              <ChevronRight aria-hidden className="text-muted-foreground size-4" />
            </Link>
          )}
        </div>
      )}
    </section>
  )
}

function LedgerEmpty() {
  const { t } = useTranslation(SPONSOR)
  return (
    <div className="flex flex-col items-center gap-1 py-8 text-center" data-testid="ledger-empty">
      <p className="font-bold">{t('money.ledger.empty')}</p>
      <p className="text-muted-foreground text-sm">{t('money.ledger.emptyHint')}</p>
    </div>
  )
}

/**
 * The rows on a phone (board S24), in the table's order (需求方 2026-12-20): the time, the account, the details, then
 * the amount and the balance after it, each figure right-aligned in tabular digits.
 */
function LedgerCards({ rows }: { rows: LedgerRow[] }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  if (rows.length === 0) return <div className="bg-card rounded-2xl border"><LedgerEmpty /></div>
  return (
    <ul className="flex flex-col gap-3" aria-label={t('money.ledger.table')}>
      {rows.map((row) => (
        <li key={row.rowKey} data-testid="ledger-row" data-kind={row.kind} data-account={row.account}
          className="bg-card flex flex-col gap-2 rounded-2xl border p-4">
          <time dateTime={row.occurredAt} className="text-muted-foreground text-sm">
            {boardTime(new Date(row.occurredAt))}</time>
          <span className="text-sm" data-testid="ledger-account">{t(`money.ledger.accounts.${row.account}`)}</span>
          <What row={row} />
          <dl className="flex flex-col gap-1.5 text-sm">
            <div className="flex items-baseline gap-2">
              <dt className="flex-1">{t('money.ledger.head.amount')}</dt>
              <dd data-testid="ledger-amount" className={cn('text-end font-bold whitespace-nowrap tabular-nums',
                row.amount > 0 && 'text-primary')}>{amountText(row, lang)}</dd>
            </div>
            <div className="flex items-baseline gap-2">
              <dt className="flex-1">{t('money.ledger.head.balance')}</dt>
              <dd className="text-muted-foreground text-end tabular-nums" data-testid="ledger-balance">
                {balanceText(row, lang)}</dd>
            </div>
          </dl>
        </li>
      ))}
    </ul>
  )
}

/** The publication or the Taker the list is narrowed to (from a publication's page or a reward's row), each with ×. */
function FilterNotes({ filters, rows, onClear }: { filters: LedgerFilters; rows: LedgerRow[];
  onClear: (next: Partial<LedgerFilters>) => void }) {
  const { t } = useTranslation(SPONSOR)
  if (!filters.publicationId && !filters.userKey) return null
  const publication = rows.find((row) => row.publicationId === filters.publicationId)?.publicationName
  const user = rows.find((row) => row.userKey === filters.userKey)?.userName
  return (
    <div className="flex flex-wrap gap-2" data-testid="ledger-narrowed">
      {filters.publicationId && (
        <Button variant="secondary" size="sm" className="rounded-full" data-testid="ledger-clear-publication"
          aria-label={t('money.ledger.clear', { name: publication ?? t('money.ledger.publication') })}
          onClick={() => onClear({ publicationId: null })}>
          {publication ?? t('money.ledger.publication')}<X aria-hidden />
        </Button>
      )}
      {filters.userKey && (
        <Button variant="secondary" size="sm" className="rounded-full" data-testid="ledger-clear-user"
          aria-label={t('money.ledger.clear', { name: user ?? t('money.ledger.someone') })}
          onClick={() => onClear({ userKey: null })}>
          {user ?? t('money.ledger.someone')}<X aria-hidden />
        </Button>
      )}
    </div>
  )
}

/** The month's four sums (board S24): in, rewards paid, platform fees paid (in yen), AI used; zero says its unit. */
function Sums({ month, summary, failed }: { month: string; summary: LedgerSummary | null; failed: boolean }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const items = [
    { key: 'incoming', value: summary && incomingText(summary, i18n.language) },
    { key: 'rewards', value: summary && formatKudos(summary.rewards) },
    { key: 'platformFees', value: summary && formatYen(summary.platformFees, i18n.language) },
    { key: 'aiUsage', value: summary && formatKudos(summary.aiUsage) },
  ] as const
  return (
    <dl aria-label={t('money.ledger.sums.label', { month })} data-testid="ledger-sums"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((item) => (
        <div key={item.key} className="bg-card flex flex-col gap-0.5 rounded-[14px] border px-4 py-3.5"
          data-testid={`ledger-sum-${item.key}`}>
          <dt className="text-muted-foreground text-sm">{t(`money.ledger.sums.${item.key}`, { month })}</dt>
          {/* One line of the figure's own size while it is read (2026-12-20: each card grew 9 px when it came). */}
          <dd className="flex min-h-[1lh] items-center text-[22px] font-extrabold">
            {item.value ?? (failed ? '—' : <Skeleton className="h-6 w-24" aria-hidden />)}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * What came in, each in its own unit (Q119n, S24): Kudos into the wallet and the AI credit, yen into the platform fee
 * account; both when both came in, else the one that did (Kudos when nothing did).
 */
function incomingText(summary: Pick<LedgerSummary, 'incoming' | 'incomingYen'>, language: string): string {
  const kudos = formatKudos(summary.incoming)
  if (summary.incomingYen === 0) return kudos
  const yen = formatYen(summary.incomingYen, language)
  return summary.incoming === 0 ? yen : `${kudos} · ${yen}`
}

/** Rows of the platform fee account (and what it set aside) are in yen; the others are Kudos, written as numbers. */
function isYen(row: LedgerRow): boolean {
  return row.account === 'FEE' || row.account === 'RESERVED'
}

/** A row's amount as board S24 writes it: signed, "¥" on the fee account's rows only. */
function amountText(row: LedgerRow, lang: string): string {
  const signed = formatSigned(row.amount, lang)
  if (!isYen(row)) return signed
  return row.amount === 0 ? formatYen(0, lang) : `${signed.slice(0, 1)}${formatYen(Math.abs(row.amount), lang)}`
}

/** The balance after a row: "¥" on the fee account's rows only. */
function balanceText(row: LedgerRow, lang: string): string {
  return isYen(row) ? formatYen(row.balance, lang) : Math.round(row.balance).toLocaleString(lang)
}


/** A row's time as board S24 writes it: "12/2 13:30". */
function boardTime(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${date.getMonth() + 1}/${date.getDate()} ${two(date.getHours())}:${two(date.getMinutes())}`
}

function useLedgerColumns(): ColumnDef<LedgerRow, unknown>[] {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  return useMemo(() => {
    return [
      {
        id: 'when', header: t('money.ledger.head.when'), meta: { className: 'w-36' },
        cell: ({ row }) => (
          <time dateTime={row.original.occurredAt} className="text-muted-foreground text-sm whitespace-nowrap">
            {boardTime(new Date(row.original.occurredAt))}
          </time>
        ),
      },
      // 需求方 2026-12-20: 时间 · 账户 · 明细, then the figures (the amount, and the balance after it).
      {
        id: 'account', header: t('money.ledger.head.account'),
        cell: ({ row }) => <span className="text-sm">{t(`money.ledger.accounts.${row.original.account}`)}</span>,
      },
      {
        id: 'what', header: t('money.ledger.head.what'),
        cell: ({ row }) => <What row={row.original} />,
      },
      {
        id: 'amount', header: t('money.ledger.head.amount'), meta: { className: NUMERIC },
        cell: ({ row }) => (
          <span data-testid="ledger-amount"
            className={row.original.amount > 0 ? 'text-primary font-bold whitespace-nowrap'
              : 'font-bold whitespace-nowrap'}>
            {amountText(row.original, lang)}
          </span>
        ),
      },
      {
        id: 'balance', header: t('money.ledger.head.balance'), meta: { className: NUMERIC },
        cell: ({ row }) => (
          <span className="text-muted-foreground whitespace-nowrap" data-testid="ledger-balance">
            {balanceText(row.original, lang)}
          </span>
        ),
      },
    ]
  }, [t, lang])
}

/** What a row is and its line under it (board S24). */
function What({ row }: { row: LedgerRow }) {
  const { t } = useTranslation(SPONSOR)
  const monthLabel = useMonthLabel()
  const kind = t(`money.ledger.kinds.${row.kind}`)
  const grouped = REWARD_KINDS.has(row.kind) && row.entries > 1
  const title = grouped ? t('money.ledger.grouped', { kind, count: row.entries })
    // "Paid the bill of the month" only once that month has a bill on the bills page (board S28: the months before
    // this one); a fee of the running month is a platform fee paid, and the line under it says which.
    : row.kind === 'FEE_PAID' && row.feePeriod && row.feePeriod < monthOf(new Date())
      ? t('money.ledger.paidBill', { month: monthLabel(row.feePeriod), period: row.feePeriod })
      : kind
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[15px] font-bold">{title}</span>
      <Sub row={row} grouped={grouped} />
    </span>
  )
}

function Sub({ row, grouped }: { row: LedgerRow; grouped: boolean }) {
  const { t } = useTranslation(SPONSOR)
  const muted = 'text-muted-foreground text-sm'
  if (REWARD_KINDS.has(row.kind) && row.publicationId) {
    if (grouped) {
      return <span className={muted}>{row.publicationName} · {t('money.ledger.sub.takers', { count: row.takers })}</span>
    }
    const name = row.userName ?? t('money.ledger.someone')
    return (
      <span className={muted}>
        {row.publicationName} · {name}
        {row.tierFrom !== null && <> · {t('money.ledger.sub.tier', { from: row.tierFrom })}</>}
      </span>
    )
  }
  if ((row.kind === 'TOP_UP') && row.topUpId && row.topUpStatus === 'PAID') {
    return (
      <span className={muted}>
        {row.topUpMethod && <>{t(`money.ledger.sub.methods.${row.topUpMethod}`)} · </>}
        <Receipt topUpId={row.topUpId} />
      </span>
    )
  }
  if (row.kind === 'FEE_PAID' && row.invoiceId) return <BillPaid row={row} />
  const text = subText(row, t)
  return text ? <span className={muted}>{text}</span> : null
}

/** A bill's payment: what the bill was for, then where it was paid from (board S24). */
function BillPaid({ row }: { row: LedgerRow }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const charges = useQuery({ queryKey: [...WALLET_QUERY, 'charges', 'latest'],
    queryFn: () => searchFeeCharges({ sorts: [{ field: 'chargedAt', asc: false }], offset: 0, limit: 200 }) })
  const mine: ChargeRow[] = (charges.data?.items ?? []).filter((charge) => charge.invoiceId === row.invoiceId)
  const parts = chargeParts(mine, t, i18n.language)
  const from = subText(row, t)
  return <span className="text-muted-foreground text-sm">{[parts, from].filter(Boolean).join(' · ')}</span>
}

function subText(row: LedgerRow, t: (key: string, options?: Record<string, unknown>) => string): string | null {
  switch (row.kind) {
    case 'TOP_UP':
    case 'TOP_UP_BACK':
      return row.topUpMethod ? t(`money.ledger.sub.methods.${row.topUpMethod}`) : null
    case 'KUDOS_BUY': return t('money.ledger.sub.buy')
    case 'KUDOS_SELL': return t('money.ledger.sub.sell')
    case 'AI_BUY': return t('money.ledger.sub.aiBuy')
    case 'AI_BACK': return t('money.ledger.sub.aiBack')
    case 'FEE_PAID': return row.account === 'RESERVED' ? t('money.ledger.sub.fromReserved')
      : t(row.invoiceAutoPaid ? 'money.ledger.sub.fromFeeAuto' : 'money.ledger.sub.fromFee')
    default: return null
  }
}

/** A paid top-up's "可以开收据" (board S24): downloads its receipt (the server issues it once, or refuses a refunded one). */
function Receipt({ topUpId }: { topUpId: string }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const receipt = useMutation({
    mutationFn: () => downloadReceipt(topUpId, i18n.language),
    onError: (error) => notify.error(problemText(error)),
  })
  return (
    <button type="button" data-testid="ledger-receipt" disabled={receipt.isPending} onClick={() => receipt.mutate()}
      className="hover:text-foreground focus-visible:ring-ring rounded-sm underline-offset-2 outline-none hover:underline focus-visible:ring-2">
      {t('money.ledger.sub.receipt')}
    </button>
  )
}
