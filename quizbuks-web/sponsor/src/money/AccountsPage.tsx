import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Skeleton,
  notify,
} from '@jabiz/ui'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ChevronRight, FileDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { BuyDialog, ReturnDialog } from '../aicredit/AiCreditPage'
import { AI_CREDIT_STANDING_QUERY, readAiCreditStanding } from '../aicredit/api'
import { formatKudos } from '../qb/kudos'
import { problemText } from '../qb/problems'
import { Link } from '../qb/router'
import { readToday, TODAY_QUERY } from '../today/api'
import { AreaPageHeader } from '../shell/AreaPageHeader'
import { useShellState } from '../shell/context'
import { AI_CREDIT_PATH, BILLS_PATH, FEE_ACCOUNT_PATH, TRANSACTIONS_PATH, WALLET_PATH } from '../shell/paths'
import { Exchange, TopUpDialog } from '../wallet/WalletPage'
import {
  available,
  buyableCash,
  downloadInvoiceDocument,
  feeAccountAvailable,
  readCashSettings,
  readFeeAccountLots,
  readWallet,
  searchFeeCharges,
  searchFeeInvoices,
  WALLET_QUERY,
  type ChargeRow,
  type InvoiceRow,
  type SponsorWallet,
  type TopUpTarget,
} from '../wallet/api'
import { formatYen } from './format'
import { ledgerParams, monthOf, readLedgerSummary, readOutstanding, type AccountFilter } from './api'
import { MONEY_QUERY } from './ids'
import './messages'

/** How many publications the shortfall note names before "and N more" (board S25: two named). */
const NAMED = 3
/** The latest bills on the page; the rest on the bills tab (Q119f, the main session's answer 2). */
const LATEST_BILLS = 3

/** The transactions of one account, this month. */
export const accountTransactions = (account: AccountFilter) => `${TRANSACTIONS_PATH}?account=${account}`

/**
 * The money area's accounts (Q119f, board S25–28): the shortfall note, the three accounts as cards and the latest
 * bills. Every figure is the server's; the page changes nothing but through the dialogs' processes.
 */
export function AccountsPage() {
  const { t } = useTranslation(SPONSOR)
  const { kudos } = useShellState()
  const wallet = useQuery({ queryKey: [...WALLET_QUERY, 'summary'], queryFn: readWallet })
  const month = monthOf(new Date())
  const summary = useQuery({ queryKey: [...MONEY_QUERY, 'summary', month],
    queryFn: () => readLedgerSummary(ledgerParams({ month, account: 'ALL', publicationId: null, userKey: null })) })
  const [topUp, setTopUp] = useState<TopUpTarget | null>(null)
  return (
    <section className="flex flex-col gap-6" data-testid="money-accounts">
      <AreaPageHeader title={t('money.title')} description={t('money.intro')} />
      {kudos && <ShortNote onTopUp={() => setTopUp('KUDOS')} />}
      <section aria-label={t('money.accounts')} className="grid gap-4 lg:grid-cols-3">
        {wallet.isPending ? (
          [0, 1, 2].map((i) => <CardPlaceholder key={i} />)
        ) : wallet.isError || !wallet.data ? (
          <Alert variant="destructive" className="lg:col-span-3" data-testid="money-accounts-failed">
            <AlertDescription className="flex flex-wrap items-center gap-3">
              {t('money.ledger.failed')}
              <Button size="sm" variant="outline" onClick={() => void wallet.refetch()}>{t('money.ledger.retry')}</Button>
            </AlertDescription>
          </Alert>
        ) : (
          <>
            {kudos && <WalletCard wallet={wallet.data} paid={summary.data?.rewards ?? null}
              onTopUp={() => setTopUp('KUDOS')} />}
            <FeeCard wallet={wallet.data} onTopUp={() => setTopUp('CASH')} />
            <AiCard held={wallet.data.aiCreditHeld} used={summary.data?.aiUsage ?? null} />
          </>
        )}
      </section>
      <LatestBills />
      <TopUpDialog open={topUp !== null} onOpenChange={(open) => { if (!open) setTopUp(null) }}
        preferred={topUp ?? undefined} />
    </section>
  )
}

function CardPlaceholder() {
  return (
    <div className="bg-card flex flex-col gap-3 rounded-2xl border p-5" aria-hidden>
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-3.5 w-5/6" />
      <Skeleton className="h-8 w-1/2" />
      <Skeleton className="h-3.5 w-2/3" />
    </div>
  )
}

/**
 * "The Kudos wallet may run short" (board S25): only when the server warns (`qb.sponsor.today`'s walletRunway), its
 * figure the parts of `qb.sponsor.money-outstanding`; publications without a ceiling left out and said so.
 */
function ShortNote({ onTopUp }: { onTopUp: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const today = useQuery({ queryKey: [...TODAY_QUERY, 'money'], queryFn: () => readToday() })
  const warn = today.data?.walletRunway === true
  const parts = useQuery({ queryKey: [...MONEY_QUERY, 'outstanding'], queryFn: readOutstanding, enabled: warn })
  if (!warn || !today.data) return null
  const byDays = today.data.walletMaxOutstanding <= today.data.walletAvailable && today.data.walletRunwayDays !== null
  if (!byDays && !parts.data) return null
  const rows = parts.data ?? []
  const bounded = rows.filter((row) => !row.unbounded && row.outstanding > 0)
  const unbounded = rows.filter((row) => row.unbounded).length
  const named = bounded.slice(0, NAMED).map((row) => `${row.publicationName} ${row.outstanding.toLocaleString()}`)
  if (bounded.length > NAMED) named.push(t('money.short.more', { count: bounded.length - NAMED }))
  return (
    <Alert variant="warning" role="note" data-testid="money-short-note">
      <AlertDescription className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="min-w-0 flex-[1_1_32rem] leading-relaxed">
          <b className="font-semibold">{t('money.short.title')}</b>
          {byDays ? t('money.short.days', { count: today.data.walletRunwayDays ?? 0 }) : t('money.short.text', { total: formatKudos(today.data.walletMaxOutstanding), list: named.join('、'),
            available: formatKudos(today.data.walletAvailable) })}
          {!byDays && unbounded > 0 && <> {t('money.short.unbounded', { count: unbounded })}</>}
        </span>
        <Button className="bg-foreground text-background hover:bg-foreground/90 rounded-full"
          data-testid="money-short-top-up" onClick={onTopUp}>{t('money.short.action')}</Button>
      </AlertDescription>
    </Alert>
  )
}

/** One account (board S25–28): its name, what it is for, the amount, its lines and its buttons. */
function AccountCard({ id, account, amount, lines, actions, details }: {
  id: 'wallet' | 'fee' | 'ai'
  account: AccountFilter
  amount: ReactNode
  lines: { key: string; label: string; value: ReactNode }[]
  actions: ReactNode
  details: string
}) {
  const { t } = useTranslation(SPONSOR)
  const name = t(`money.card.${id}.name`)
  return (
    <section aria-labelledby={`money-card-${id}-name`} data-testid={`money-card-${id}`}
      className="bg-card flex flex-col gap-2.5 rounded-2xl border p-5">
      <h2 id={`money-card-${id}-name`} className="text-[17px] font-bold">
        <Link to={accountTransactions(account)} aria-label={t('money.card.transactions', { name })}
          className="hover:text-primary focus-visible:ring-ring rounded-sm outline-none focus-visible:ring-2"
          data-testid={`money-card-${id}-transactions`}>{name}</Link>
      </h2>
      <p className="text-muted-foreground text-sm leading-relaxed">{t(`money.card.${id}.what`)}</p>
      <p className="text-3xl font-bold" data-testid={`money-card-${id}-amount`}>{amount}</p>
      <dl className="flex flex-col gap-1.5 text-sm">
        {lines.map((line) => (
          <div key={line.key} className="flex gap-2" data-testid={`money-card-${id}-${line.key}`}>
            <dt className="flex-1">{line.label}</dt>
            <dd className="font-semibold">{line.value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto flex flex-wrap gap-2 pt-1.5">
        {actions}
        <Button asChild variant="ghost" className="text-muted-foreground rounded-full">
          <Link to={details} data-testid={`money-card-${id}-details`}>{t('money.card.details')}</Link>
        </Button>
      </div>
    </section>
  )
}

function CardButton({ testId, onClick, disabled, children }: { testId: string; onClick: () => void;
  disabled?: boolean; children: ReactNode }) {
  return (
    <Button variant="outline" className="rounded-full" disabled={disabled} data-testid={testId} onClick={onClick}>
      {children}
    </Button>
  )
}

function WalletCard({ wallet, paid, onTopUp }: { wallet: SponsorWallet; paid: number | null; onTopUp: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const [selling, setSelling] = useState(false)
  const settings = useQuery({ queryKey: [...WALLET_QUERY, 'cash-settings'], queryFn: readCashSettings })
  return (
    <>
      <AccountCard id="wallet" account="WALLET" details={WALLET_PATH} amount={formatKudos(available(wallet))}
        lines={[
          { key: 'pending', label: t('money.card.wallet.pending'), value: wallet.pendingAmount.toLocaleString() },
          { key: 'paid', label: t('money.card.wallet.paid'), value: paid === null ? '…' : paid.toLocaleString() },
        ]}
        actions={<>
          <CardButton testId="money-card-wallet-top-up" onClick={onTopUp}>{t('money.card.wallet.topUp')}</CardButton>
          {settings.data?.sellEnabled && (
            <CardButton testId="money-card-wallet-sell" onClick={() => setSelling(true)}>
              {t('money.card.wallet.sell')}</CardButton>
          )}
        </>} />
      <ExchangeDialog open={selling} onOpenChange={setSelling} toKudos={false} max={available(wallet)} />
    </>
  )
}

function FeeCard({ wallet, onTopUp }: { wallet: SponsorWallet; onTopUp: () => void }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  const { kudos } = useShellState()
  const [buying, setBuying] = useState(false)
  const settings = useQuery({ queryKey: [...WALLET_QUERY, 'cash-settings'], queryFn: readCashSettings })
  const lots = useQuery({ queryKey: [...WALLET_QUERY, 'fee-lots', 'money'], queryFn: () => readFeeAccountLots(0, 100),
    enabled: wallet.feeCreditBalance > 0 })
  const expiry = lots.data?.items.filter((lot) => lot.subAccount === 'FEE_CREDIT' && lot.expiresAt)
    .map((lot) => lot.expiresAt as string).sort()[0] ?? null
  const yen = (value: number) => formatYen(value, lang)
  const credit = expiry
    ? t('money.card.fee.creditValue', { amount: yen(wallet.feeCreditBalance),
      date: new Date(expiry).toLocaleDateString(lang, { month: 'long', day: 'numeric' }) })
    : yen(wallet.feeCreditBalance)
  // The board's three lines; the others only when they are not zero (filling in what the board does not show).
  const lines = [
    { key: 'credit', label: t('money.card.fee.credit'), value: credit },
    { key: 'reserved', label: t('money.card.fee.reserved'), value: yen(wallet.prepaymentHeld) },
    { key: 'unpaid', label: t('money.card.fee.unpaid'), value: wallet.unpaidTotal > 0
      ? t('money.card.fee.unpaidValue', { amount: yen(wallet.unpaidTotal), count: wallet.unpaidCount })
      : t('money.card.fee.unpaidNone') },
    ...(wallet.cashFromOperator > 0
      ? [{ key: 'from-operator', label: t('money.card.fee.fromOperator'), value: yen(wallet.cashFromOperator) }] : []),
    ...(wallet.entryFeesUnsettled > 0
      ? [{ key: 'entry-fees', label: t('money.card.fee.entryFees'), value: yen(wallet.entryFeesUnsettled) }] : []),
    ...(wallet.creditNoteCredit > 0
      ? [{ key: 'credit-note', label: t('money.card.fee.creditNote'), value: yen(wallet.creditNoteCredit) }] : []),
  ]
  return (
    <>
      <AccountCard id="fee" account="FEE" details={FEE_ACCOUNT_PATH} amount={yen(feeAccountAvailable(wallet))}
        lines={lines}
        actions={<>
          <CardButton testId="money-card-fee-top-up" onClick={onTopUp}>{t('money.card.fee.topUp')}</CardButton>
          {kudos && settings.data?.buyEnabled && (
            <CardButton testId="money-card-fee-buy" onClick={() => setBuying(true)}>{t('money.card.fee.buy')}</CardButton>
          )}
        </>} />
      <ExchangeDialog open={buying} onOpenChange={setBuying} toKudos max={buyableCash(wallet)} />
    </>
  )
}

function AiCard({ held, used }: { held: number; used: number | null }) {
  const { t } = useTranslation(SPONSOR)
  const [open, setOpen] = useState<'buy' | 'giveBack' | null>(null)
  const standing = useQuery({ queryKey: AI_CREDIT_STANDING_QUERY, queryFn: readAiCreditStanding })
  return (
    <>
      <AccountCard id="ai" account="AI" details={AI_CREDIT_PATH} amount={formatKudos(held)}
        lines={[
          { key: 'used', label: t('money.card.ai.used'), value: used === null ? '…' : used.toLocaleString() },
          { key: 'reserved', label: t('money.card.ai.reserved'),
            value: standing.data ? standing.data.reserved.toLocaleString() : '…' },
        ]}
        actions={<>
          <CardButton testId="money-card-ai-buy" disabled={!standing.data?.feeOn} onClick={() => setOpen('buy')}>
            {t('money.card.ai.buy')}</CardButton>
          <CardButton testId="money-card-ai-give-back" disabled={!standing.data?.returnable}
            onClick={() => setOpen('giveBack')}>{t('money.card.ai.giveBack')}</CardButton>
        </>} />
      {standing.data && (
        <>
          <BuyDialog open={open === 'buy'} onOpenChange={(next) => setOpen(next ? 'buy' : null)}
            standing={standing.data} />
          <ReturnDialog open={open === 'giveBack'} onOpenChange={(next) => setOpen(next ? 'giveBack' : null)}
            standing={standing.data} />
        </>
      )}
    </>
  )
}

/** Kudos bought with the fee account's cash, or moved back to it: the wallet page's form in a dialog. */
function ExchangeDialog({ open, onOpenChange, toKudos, max }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  toKudos: boolean
  max: number
}) {
  const { t } = useTranslation(SPONSOR)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid={`money-exchange-${toKudos ? 'buy' : 'sell'}`}>
        <DialogHeader>
          <DialogTitle>{toKudos ? t('money.exchange.buyTitle') : t('money.exchange.sellTitle')}</DialogTitle>
        </DialogHeader>
        <Exchange toKudos={toKudos} max={max} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

/** "2026-11" as the board writes it: "11 月", with the year when it is not this year's. */
export function useMonthLabel() {
  const { t } = useTranslation(SPONSOR)
  return (period: string, key: 'money.bills' | 'money.ledger' = 'money.bills') => {
    const [year, month] = period.split('-').map(Number)
    if (!year || !month) return period
    const thisYear = new Date().getFullYear()
    return year === thisYear
      ? t(key === 'money.bills' ? 'money.bills.month' : 'money.ledger.monthOption', { month })
      : t(key === 'money.bills' ? 'money.bills.monthWithYear' : 'money.ledger.monthOptionYear', { month, year })
  }
}

/** What an invoice billed (board S25: "平台费：配送费 1,100 · 按条件计费 100"), from its charges. */
function whatOf(charges: ChargeRow[], t: (key: string, options?: Record<string, unknown>) => string, lang: string) {
  const byKind = new Map<string, number>()
  for (const charge of charges) byKind.set(charge.kindCode, (byKind.get(charge.kindCode) ?? 0) + charge.total)
  if (byKind.size === 0) return t('money.bills.whatPlain')
  const known = ['MONTHLY', 'MANUAL', 'AUDIENCE', 'DISTRIBUTION', 'EXPOSURE', 'AI']
  const parts = [...byKind].map(([kind, amount]) =>
    `${known.includes(kind) ? t(`money.bills.kinds.${kind}`) : t('money.bills.whatPlain')} ${formatYen(amount, lang)}`)
  return t('money.bills.what', { parts: parts.join(' · ') })
}

/** The latest bills (board S25: month, what, amount, state, PDF), then a row to all of them. */
function LatestBills() {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  const monthLabel = useMonthLabel()
  const invoices = useQuery({ queryKey: [...WALLET_QUERY, 'invoices', 'latest'],
    queryFn: () => searchFeeInvoices({ sorts: [{ field: 'issuedAt', asc: false }], offset: 0, limit: LATEST_BILLS }) })
  const charges = useQuery({ queryKey: [...WALLET_QUERY, 'charges', 'latest'],
    queryFn: () => searchFeeCharges({ sorts: [{ field: 'chargedAt', asc: false }], offset: 0, limit: 200 }),
    enabled: (invoices.data?.items.length ?? 0) > 0 })
  const download = useMutation({
    mutationFn: (invoiceId: string) => downloadInvoiceDocument(invoiceId, lang),
    onError: (error) => notify.error(problemText(error)),
  })
  const rows = invoices.data?.items ?? []
  const stateOf = (invoice: InvoiceRow) => t(`money.bills.states.${invoice.status}`)
  return (
    <section aria-labelledby="money-bills-title" className="bg-card overflow-hidden rounded-2xl border"
      data-testid="money-bills">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b px-5 py-4">
        <h2 id="money-bills-title" className="font-desk-serif flex-1 text-[22px] leading-7 font-bold">
          {t('money.bills.title')}</h2>
        <span className="text-muted-foreground text-sm">{t('money.bills.hint')}</span>
      </div>
      {invoices.isPending ? (
        <div className="flex flex-col gap-3 px-5 py-4" aria-hidden>
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-4 w-full" />)}
        </div>
      ) : rows.length === 0 ? (
        <p className="text-muted-foreground px-5 py-4 text-sm" data-testid="money-bills-none">{t('money.bills.none')}</p>
      ) : (
        <ul className="divide-y">
          {rows.map((invoice) => (
            <li key={invoice.invoiceId} data-testid="money-bill" data-status={invoice.status}
              className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3.5">
              <span className="flex-[0_0_7.5rem] font-semibold">{monthLabel(invoice.period)}</span>
              <span className="min-w-0 flex-[1_1_17rem] text-sm">
                {whatOf((charges.data?.items ?? []).filter((c) => c.invoiceId === invoice.invoiceId), t, lang)}</span>
              <span className="flex-[0_0_7.5rem] text-end font-semibold">{formatYen(invoice.total, lang)}</span>
              <span className={invoice.status === 'PAID' ? 'text-primary flex-[0_0_7.5rem] text-sm font-semibold'
                : 'flex-[0_0_7.5rem] text-sm font-semibold'} data-testid="money-bill-state">{stateOf(invoice)}</span>
              <Button variant="ghost" size="sm" className="rounded-full" disabled={download.isPending}
                data-testid="money-bill-pdf" onClick={() => download.mutate(invoice.invoiceId)}>
                <FileDown aria-hidden />{t('money.bills.pdf')}</Button>
            </li>
          ))}
        </ul>
      )}
      <Link to={BILLS_PATH} data-testid="money-bills-all"
        className="hover:bg-accent/40 focus-visible:ring-ring flex items-center border-t px-5 py-3 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-inset">
        <span className="flex-1">{t('money.bills.all')}</span>
        <ChevronRight aria-hidden className="text-muted-foreground size-4" />
      </Link>
    </section>
  )
}
