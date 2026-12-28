import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Skeleton,
} from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { BuyDialog, ReturnDialog } from '../aicredit/AiCreditPage'
import { AI_CREDIT_STANDING_QUERY, readAiCreditStanding } from '../aicredit/api'
import { formatKudos } from '../qb/kudos'
import { readToday, TODAY_QUERY } from '../today/api'
import { AreaPageHeader } from '../shell/AreaPageHeader'
import { useShellState } from '../shell/context'
import { Exchange, TopUpDialog } from '../wallet/WalletPage'
import {
  available,
  buyableCash,
  feeAccountAvailable,
  readCashSettings,
  readFeeAccountLots,
  readWallet,
  WALLET_QUERY,
  type ChargeRow,
  type SponsorWallet,
  type TopUpTarget,
} from '../wallet/api'
import { formatYen } from './format'
import { ledgerParams, monthOf, readLedgerSummary, readOutstanding } from './api'
import { BillsSection } from './BillsSection'
import { giftOf, giftText } from './gift'
import { MONEY_QUERY } from './ids'
import './messages'
import { InfoTip, tipFreeAutoFocus } from '../infotip/InfoTip'

/** How many publications the shortfall note names before "and N more" (board S25: two named). */
const NAMED = 3

/**
 * The money area's accounts (Q119f, board S25–28): the shortfall note, the three accounts as cards and the bills, one
 * row a month (S-3, board S28). The 「账单」 tab is this page scrolled to the bills (`focusBills`). Every figure is the
 * server's; the page changes nothing but through the dialogs' processes.
 */
export function AccountsPage({ focusBills = false }: { focusBills?: boolean }) {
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
      <section aria-label={t('money.accounts')} className="grid gap-4 lg:grid-cols-3" data-testid="money-cards">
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
      <BillsSection focus={focusBills} />
      <TopUpDialog open={topUp !== null} onOpenChange={(open) => { if (!open) setTopUp(null) }}
        preferred={topUp ?? undefined} />
    </section>
  )
}

/**
 * An account card in grey: the same frame, lines and buttons' row as `AccountCard` with three lines (the most a card
 * has, and the row's cards are as tall as the tallest), so the cards come in their places (2026-12-20: the grey ones
 * were half as tall and everything under them moved down).
 */
function CardPlaceholder() {
  const line = (width: string) => <span className="flex h-[1lh] items-center"><Skeleton className="h-3.5" style={{ width }} /></span>
  return (
    <div className="bg-card flex flex-col gap-2.5 rounded-2xl border p-5" aria-hidden data-testid="money-card-placeholder">
      <p className="text-[17px] font-extrabold">{line('35%')}</p>
      <p className="text-[30px] leading-tight font-extrabold">
        <span className="flex h-[1lh] items-center"><Skeleton className="h-8 w-1/2" /></span>
      </p>
      <div className="flex flex-col gap-1.5 text-sm">{line('85%')}{line('85%')}{line('85%')}</div>
      <div className="mt-auto flex flex-wrap gap-2 pt-1.5">
        <Skeleton className="h-[38px] w-16 rounded-full" />
        <Skeleton className="h-[38px] w-24 rounded-full" />
      </div>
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
  // The board's sentence: the most still to pay is more than the wallet holds.
  if (today.data.walletMaxOutstanding <= today.data.walletAvailable || !parts.data) return null
  const rows = parts.data ?? []
  const bounded = rows.filter((row) => !row.unbounded && row.outstanding > 0)
  const unbounded = rows.filter((row) => row.unbounded).length
  const named = bounded.slice(0, NAMED).map((row) => `${row.publicationName} ${row.outstanding.toLocaleString()}`)
  if (bounded.length > NAMED) named.push(t('money.short.more', { count: bounded.length - NAMED }))
  return (
    <Alert variant="warning" role="note" data-testid="money-short-note"
      className="bg-qb-desk-warn text-qb-desk-warn-foreground rounded-[14px] border-0 px-[18px] py-3.5">
      <AlertDescription className="text-qb-desk-warn-foreground flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px]">
        <span className="min-w-0 flex-[1_1_32rem] leading-relaxed">
          <b className="font-bold">{t('money.short.title')}</b>
          {t('money.short.text', { total: formatKudos(today.data.walletMaxOutstanding), list: named.join('、'),
            available: Math.round(today.data.walletAvailable).toLocaleString() })}
          {unbounded > 0 && <> {t('money.short.unbounded', { count: unbounded })}</>}
        </span>
        {/* Ink on the board too (S25): the one ink action, so it stands apart from the cards' outline buttons. */}
        <Button className="bg-foreground text-background hover:bg-foreground/90 h-10 rounded-full px-4 text-sm"
          data-testid="money-short-top-up" onClick={onTopUp}>{t('money.short.action')}</Button>
      </AlertDescription>
    </Alert>
  )
}

/** A line of an account: its name (with a note under it, such as when a credit expires) and its figure. */
interface AccountLine {
  key: string
  label: string
  note?: string | null
  value: ReactNode
}

/** One account (board S25–28): its name, what it is for, the amount, its lines and its buttons. */
function AccountCard({ id, amount, lines, actions }: {
  id: 'wallet' | 'fee' | 'ai'
  amount: ReactNode
  lines: AccountLine[]
  actions: ReactNode
}) {
  const { t } = useTranslation(SPONSOR)
  const name = t(`money.card.${id}.name`)
  return (
    <section aria-labelledby={`money-card-${id}-name`} data-testid={`money-card-${id}`}
      className="bg-card flex flex-col gap-2.5 rounded-2xl border p-5">
      <h2 className="flex items-center text-[17px] font-extrabold">
        <span id={`money-card-${id}-name`}>{name}</span>
        {/* S0i: what the account is for, behind an ⓘ after its name. */}
        <InfoTip label={name} testId={`money-card-${id}-what`}>{t(`money.card.${id}.what`)}</InfoTip>
      </h2>
      <p className="text-[30px] leading-tight font-extrabold" data-testid={`money-card-${id}-amount`}>{amount}</p>
      <dl className="flex flex-col gap-1.5 text-sm">
        {lines.map((line) => (
          <div key={line.key} className="flex items-baseline gap-3" data-testid={`money-card-${id}-${line.key}`}>
            {/* Money (8199): the label keeps its line; the value takes the rest, on the right. 需求方 2026-12-20: the
                value is the figure alone, right-aligned in tabular digits, so the lines' figures end on one edge; what
                qualifies it (when a credit expires, how many bills) is a small line under the label. */}
            <dt className="flex shrink-0 flex-col whitespace-nowrap">
              {line.label}
              {line.note && <span className="text-muted-foreground text-xs" data-testid={`money-card-${id}-${line.key}-note`}>
                {line.note}</span>}
            </dt>
            <dd className="min-w-0 flex-1 text-end font-bold tabular-nums">{line.value}</dd>
          </div>
        ))}
      </dl>
      {/* At least one button's height (38 px) whatever it holds, so a card shows the same height with its buttons or
          with the line said in their place (the AI card while the AI is free; no layout jump, 需求方 2026-12-19). */}
      <div className="mt-auto flex min-h-[calc(38px+0.375rem)] flex-wrap items-center gap-2 pt-1.5"
        data-testid={`money-card-${id}-actions`}>
        {actions}
      </div>
    </section>
  )
}

function CardButton({ testId, onClick, disabled, children }: { testId: string; onClick: () => void;
  disabled?: boolean; children: ReactNode }) {
  return (
    <Button variant="outline" className="h-[38px] rounded-full px-3.5 text-sm" disabled={disabled} data-testid={testId} onClick={onClick}>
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
      <AccountCard id="wallet" amount={formatKudos(available(wallet))}
        lines={[
          { key: 'pending', label: t('money.card.wallet.pending'), value: wallet.pendingAmount.toLocaleString() },
          { key: 'paid', label: t('money.card.wallet.paid'), value: paid === null ? '…' : paid.toLocaleString() },
        ]}
        actions={<>
          <CardButton testId="money-card-wallet-top-up" onClick={onTopUp}>{t('money.card.wallet.topUp')}</CardButton>
          {/* Board S25 draws it always; while selling back is off it cannot be pressed. */}
          <CardButton testId="money-card-wallet-sell" disabled={!settings.data?.sellEnabled}
            onClick={() => setSelling(true)}>{t('money.card.wallet.sell')}</CardButton>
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
  // The board's three lines, and no others (board S25); each value the figure alone.
  const lines: AccountLine[] = [
    { key: 'credit', label: t('money.card.fee.credit'), value: yen(wallet.feeCreditBalance),
      note: expiry ? t('money.card.fee.creditUntil',
        { date: new Date(expiry).toLocaleDateString(lang, { month: 'long', day: 'numeric' }) }) : null },
    { key: 'reserved', label: t('money.card.fee.reserved'), value: yen(wallet.prepaymentHeld) },
    { key: 'unpaid', label: t('money.card.fee.unpaid'),
      value: wallet.unpaidTotal > 0 ? yen(wallet.unpaidTotal) : t('money.card.fee.unpaidNone'),
      note: wallet.unpaidTotal > 0 ? t('money.card.fee.unpaidCount', { count: wallet.unpaidCount }) : null },
  ]
  return (
    <>
      <AccountCard id="fee" amount={yen(feeAccountAvailable(wallet))}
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
      <AccountCard id="ai" amount={formatKudos(held)}
        lines={[
          { key: 'used', label: t('money.card.ai.used'), value: used === null ? '…' : used.toLocaleString() },
          { key: 'reserved', label: t('money.card.ai.reserved'),
            value: standing.data ? standing.data.reserved.toLocaleString() : '…' },
        ]}
        // No button that cannot be pressed (需求方 2026-12-20): 买额度 only while the AI is charged, and while it is free
        // (`qb.ai.fee.enabled` off, as at first launch) the AI credit page's sentence in its place; 退回 only when
        // something can be given back. Nothing until the standing is read (the row keeps its height).
        actions={standing.data && <>
          {standing.data.feeOn ? (
            <CardButton testId="money-card-ai-buy" onClick={() => setOpen('buy')}>{t('money.card.ai.buy')}</CardButton>
          ) : (
            <p className="text-muted-foreground text-sm" data-testid="money-card-ai-free">{t('aiCredit.glance.off')}</p>
          )}
          {(standing.data.returnable ?? 0) > 0 && (
            <CardButton testId="money-card-ai-give-back" onClick={() => setOpen('giveBack')}>
              {t('money.card.ai.giveBack')}</CardButton>
          )}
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
      <DialogContent onOpenAutoFocus={tipFreeAutoFocus} data-testid={`money-exchange-${toKudos ? 'buy' : 'sell'}`}>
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
  const { t, i18n } = useTranslation(SPONSOR)
  return (period: string, key: 'money.bills' | 'money.ledger' = 'money.bills') => {
    const [year, month] = period.split('-').map(Number)
    if (!year || !month) return period
    const thisYear = new Date().getFullYear()
    const monthName = new Date(year, month - 1, 1).toLocaleString(i18n.language, { month: 'short' })
    return year === thisYear
      ? t(key === 'money.bills' ? 'money.bills.month' : 'money.ledger.monthOption', { month, monthName })
      : t(key === 'money.bills' ? 'money.bills.monthWithYear' : 'money.ledger.monthOptionYear', { month, monthName, year })
  }
}

/** An invoice's charges by kind: "配送费 ¥ 1,100 · 按条件计费 ¥ 100" (boards S24 and S25); null when none. */
export function chargeParts(charges: ChargeRow[], t: (key: string, options?: Record<string, unknown>) => string,
  lang: string): string | null {
  const byKind = new Map<string, number>()
  for (const charge of charges) byKind.set(charge.kindCode, (byKind.get(charge.kindCode) ?? 0) + charge.total)
  if (byKind.size === 0) return null
  const known = ['MONTHLY', 'MANUAL', 'AUDIENCE', 'DISTRIBUTION', 'EXPOSURE', 'AI']
  const parts = [...byKind].map(([kind, amount]) =>
    `${known.includes(kind) ? t(`money.bills.kinds.${kind}`) : t('money.bills.whatPlain')} ${formatYen(amount, lang)}`)
  // F-M16: what the fees list, then what gift credit took off and what is left to pay (only when it took any off).
  const total = charges.reduce((sum, charge) => sum + charge.total, 0)
  const gift = giftOf(charges)
  if (gift > 0) parts.push(giftText(gift, total, t, (value) => formatYen(value, lang)))
  return parts.join(' · ')
}
