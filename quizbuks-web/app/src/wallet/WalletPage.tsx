import { i18n } from '@jabiz/client'
import { Button, cn, PageState, SegmentedControl } from '@jabiz/ui'
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Banknote, ChevronRight, Gift, Landmark, Ticket, type LucideIcon } from 'lucide-react'
import { KudosIcon } from '../frame/icons'
import { TopBar } from '../frame/Header'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { LoadMore } from '../frame/LoadMore'
import '../frame/messages'
import { Bone, Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import { formatKudos } from '../qb/kudos'
import { QB } from '../qb/messages'
import type { RewardMethod } from '../qb/play'
import { problemText } from '../qb/problems'
import { Link } from '../qb/router'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import {
  BANK_PATH,
  BANK_QUERY,
  PAYOUT_PATH,
  TRANSFER_PATH,
  PAYOUT_QUERY,
  readBankSettings,
  readLedger,
  readPayoutAccount,
  readWallet,
  transferable,
  WALLET_QUERY,
  WALLET_SUMMARY_QUERY,
  type EntryType,
  type LedgerRow,
  type TakerWallet,
} from './api'
import { FULL_WIDTH_SEGMENTS, KUDOS_QUERY, PeriodSwitch, usePeriod } from './KudosMethodPage'
import { kudosPath, readKudos, totalOf, type KudosRow } from './kudos'
import './messages'
import './pageMessages'

/*
 * Kudos (T1, boards ⑯ and ⑯b, canvas v1796613468-6445; docs/quizbuks/plans/impl/T1.md): one page. The title; the
 * period; every reward in Kudos, how many and what is settled and still owed; the four ways a reward is paid, each a
 * row to its own page; under the platform's, what can be paid out now and the button; a word on what stays here; how
 * the taker is paid; and the records of the Kudos the platform paid, newest first, loading on as they scroll.
 * Everything is the server's record; the page changes nothing.
 */

/** Rows per page of the records. */
export const LEDGER_PAGE = 20

type Show = 'all' | EntryType

const ICONS: Record<RewardMethod, LucideIcon> = {
  PLATFORM: KudosIcon,
  SPONSOR_CASH: Banknote,
  OFFLINE_REDEEM: Gift,
  DIGITAL_PRIZE: Ticket,
}

const number = (value: number) => new Intl.NumberFormat(i18n.language).format(value)

/** "12月3日": a day as the boards write it, in the interface's language. */
function dayText(value: string | null | undefined): string {
  if (!value) return ''
  const at = new Date(value)
  if (Number.isNaN(at.getTime())) return ''
  return new Intl.DateTimeFormat(i18n.language, { month: 'long', day: 'numeric' }).format(at)
}

/**
 * The digits a masked account number still shows ("****1234" → "1234", a 7-digit number's "****567" → "567"); none
 * when the server masks all of it (a number shorter than 7), and then the row names the bank alone.
 */
const last4 = (masked: string | null) => (masked ?? '').replace(/\D/g, '').slice(-4)

/** "1,440 学分": the number large, the unit smaller, as ⑯ draws the total. */
function BigKudos({ value }: { value: number }) {
  const text = formatKudos(value)
  const amount = number(value)
  const unit = text.replace(amount, '').trim()
  const unitFirst = text.trim().startsWith(unit) && unit !== ''
  return (
    <span className="text-[40px] leading-[1.1] font-extrabold tabular-nums" data-testid="wallet-total">
      {unitFirst && <span className="text-xl font-bold">{unit} </span>}
      {amount}
      {!unitFirst && unit && <span className="text-xl font-bold"> {unit}</span>}
    </span>
  )
}

/** Under the platform's row, when payouts are open: what can go now, what is held, and the button. */
function PayoutLine({ wallet }: { wallet: TakerWallet }) {
  const { t } = useTranslation(APP)
  const now = transferable(wallet)
  const held = wallet.held ?? 0
  if (wallet.usable !== true || (now <= 0 && held <= 0)) return null
  const why = wallet.heldUntil ? t('kudosPage.heldFrom', { date: dayText(wallet.heldUntil) }) : t('kudosPage.heldWhy')
  const parts = [t('kudosPage.transferable', { amount: number(now) })]
  if (held > 0) parts.push(`${t('kudosPage.held', { amount: number(held) })}（${why}）`)
  return (
    <>
      <span className="text-muted-foreground text-[13px] leading-relaxed" data-testid="wallet-payout-line">
        {parts.join(' · ')}
      </span>
      {now > 0 && (
        <Link to={TRANSFER_PATH} data-testid="wallet-payout"
          className="bg-foreground text-background flex h-11 items-center justify-center rounded-full text-[15px] font-bold">
          {t('kudosPage.payout', { amount: number(now) })}
        </Link>
      )}
    </>
  )
}

/** Whether a method has had nothing at all. */
const empty = (row: KudosRow) =>
  row.rewards === 0 && row.earned === 0 && row.settled === 0 && row.balance === 0 && row.lapsed === 0

/** A method's row: a link to its page, or the same row standing still when there is nothing behind it. */
function Wrap({ to, testId, label, children }: { to: string | null; testId: string; label: string; children: ReactNode }) {
  const className = 'text-foreground flex items-center gap-3'
  return to
    ? <Link to={to} data-testid={testId} aria-label={label} className={className}>{children}</Link>
    : <div data-testid={testId} className={className}>{children}</div>
}

/** A way of being paid: its icon, its name, "获得 320 · 已转出 200 · 在这里 120" (⑯b: "暂无"), to its page. */
function MethodRow({ row, wallet }: { row: KudosRow; wallet: TakerWallet | undefined }) {
  const { t } = useTranslation(APP)
  const Icon = ICONS[row.method]
  const name = t(`kudosPage.methods.${row.method}`)
  const none = empty(row)
  return (
    <li className="border-border flex flex-col gap-2.5 border-b px-4 py-3" data-testid="wallet-method-row"
      data-none={none || undefined}>
      {/* Board ⑯b (v290): a way that has had nothing is not a row to open: no page behind it, no ›. */}
      <Wrap to={none ? null : kudosPath(row.method)} testId={`kudos-${row.method}`} label={t('kudosPage.open', { method: name })}>
        <span aria-hidden className="bg-qb-reward/15 text-qb-reward-foreground flex size-10 shrink-0 items-center justify-center rounded-full">
          <Icon className="size-5" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[15px] font-bold">{name}</span>
          {none
            ? <span className="text-muted-foreground text-[13px]" data-testid={`kudos-${row.method}-none`}>{t('kudosPage.none')}</span>
            : (
              <span className="text-muted-foreground text-[13px]" data-testid={`kudos-${row.method}-figures`}>
                {t('kudosPage.earned', { amount: number(row.earned) })}
                {' · '}{t(`kudosPage.settledBy.${row.method}`)} {number(row.settled)}
                {' · '}
                <b className={cn(row.balance > 0 ? 'text-foreground' : 'text-muted-foreground')}
                  data-testid={`kudos-${row.method}-owed`}>
                  {t(`kudosPage.owedBy.${row.method}`)} {number(row.balance)}
                </b>
              </span>
            )}
        </span>
        {!none && <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />}
      </Wrap>
      {row.method === 'PLATFORM' && wallet && <PayoutLine wallet={wallet} />}
    </li>
  )
}

/** How the taker is paid: a bank account, the Stripe account, or nothing yet; to where it is set. */
function MethodLink() {
  const { t } = useTranslation(APP)
  const bank = useQuery({ queryKey: BANK_QUERY, queryFn: readBankSettings })
  const payout = useQuery({ queryKey: PAYOUT_QUERY, queryFn: readPayoutAccount })
  const account = bank.data?.enabled && bank.data.method === 'BANK' ? bank.data.account : null
  const tail = account ? last4(account.accountNumber) : ''
  const sub = account
    ? t(tail ? 'kudosPage.method.bank' : 'kudosPage.method.bankOnly', { bank: account.bankName, last4: tail })
    : payout.data?.status === 'ENABLED' ? t('kudosPage.method.stripe') : t('kudosPage.method.none')
  const ready = !bank.isPending && !payout.isPending
  return (
    <Link to={bank.data?.enabled ? BANK_PATH : PAYOUT_PATH} data-testid="wallet-method"
      className="text-foreground border-border mx-4 mt-3 flex items-center gap-3 border-y py-2.5">
      <Landmark aria-hidden className="text-primary size-[22px] shrink-0" />
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-[15px]">{t('kudosPage.method.title')}</span>
        {ready
          ? <span className="text-muted-foreground text-[13px]" data-testid="wallet-method-sub">{sub}</span>
          : <Bone.Bar width={50} />}
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
    </Link>
  )
}

/** A record: who (the Sponsor's picture, a bank's mark), what, when and how it stands; the amount in or out. */
function Record({ row }: { row: LedgerRow }) {
  const { t } = useTranslation(APP)
  const out = row.type !== 'REWARD'
  const back = row.type === 'TRANSFER' && (row.status === 'FAILED' || row.status === 'REVERSED')
  const day = dayText(row.occurredAt)
  let title: string
  let sub: string
  if (row.type === 'TRANSFER') {
    title = row.method === 'BANK' && row.bankName
      ? t(last4(row.accountNumber) ? 'kudosPage.records.transferTo' : 'kudosPage.records.transferToBank',
        { bank: row.bankName, last4: last4(row.accountNumber) })
      : t('kudosPage.records.transferStripe')
    sub = `${day} · ${t(`kudosPage.records.statuses.${row.status}`)}`
  } else {
    title = row.name ?? row.quizTitle ?? ''
    const what = row.type === 'ENTRY_FEE' ? `${day} · ${t('kudosPage.records.entryFee')}`
      : row.status === 'PROCESSING' ? t('kudosPage.records.waiting') : t('kudosPage.records.arrived', { date: day })
    sub = row.sponsorCompany ? `${row.sponsorCompany} · ${what}` : what
  }
  return (
    <li className="border-border flex items-center gap-3 border-b px-3.5 py-2.5" data-testid="ledger-row"
      data-type={row.type} data-status={row.status}>
      {row.type === 'TRANSFER'
        ? (
          <span aria-hidden className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-full">
            <Landmark className="size-5" />
          </span>
        )
        : <SponsorPicture avatar={row.sponsorAvatar} name={row.sponsorCompany ?? title} />}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-semibold" data-testid="ledger-title">{title}</span>
        <span className="text-muted-foreground text-[13px]" data-testid="ledger-sub">{sub}</span>
      </span>
      <span className={cn('shrink-0 text-base font-extrabold tabular-nums', !out && 'text-primary',
        back && 'text-muted-foreground line-through')} data-testid="ledger-amount">
        {out ? '−' : '+'}{number(row.amount)}
      </span>
    </li>
  )
}

/** The records of the Kudos the platform paid: all, rewards or payouts, newest first, loading on as they scroll. */
function Records() {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const [show, setShow] = useState<Show>('all')
  const ledger = useInfiniteQuery({
    queryKey: [...WALLET_QUERY, 'ledger', show, i18n.language],
    queryFn: ({ pageParam }) => readLedger({ type: show === 'all' ? undefined : show, offset: pageParam,
      limit: LEDGER_PAGE }),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.items.length < LEDGER_PAGE ? undefined : last.offset + LEDGER_PAGE),
  })
  const rows = ledger.data?.pages.flatMap((page) => page.items) ?? []
  const noneAtAll = show === 'all' && ledger.isSuccess && rows.length === 0
  return (
    <section aria-labelledby="ledger-title" className="flex flex-col" data-testid="ledger">
      <h2 id="ledger-title" className="text-muted-foreground px-4 pt-[18px] pb-1 text-[13px] font-bold">
        {t('kudosPage.records.title')}
      </h2>
      {/* ⑯b: with no records at all there is nothing to choose between, so no choice is drawn. */}
      {!noneAtAll && <div className="mx-4 my-1">
        <SegmentedControl value={show} onChange={setShow} aria-label={t('kudosPage.records.show')} data-testid="ledger-show"
          className={FULL_WIDTH_SEGMENTS}
          options={[
            { value: 'all', label: t('kudosPage.records.all') },
            { value: 'REWARD', label: t('kudosPage.records.rewards') },
            { value: 'TRANSFER', label: t('kudosPage.records.transfers') },
          ]} />
      </div>}
      {ledger.isPending ? (
        <Loading data-testid="ledger-loading"><RecordBones /></Loading>
      ) : ledger.isError && rows.length === 0 ? (
        <PageState kind="error" description={problemText(ledger.error)}
          action={<Button variant="outline" onClick={() => void ledger.refetch()}>{tQb('retry')}</Button>} />
      ) : rows.length === 0 ? (
        <p className="text-muted-foreground px-4 py-1.5 text-[15px]" data-testid="ledger-empty">
          {t('kudosPage.records.empty')}
        </p>
      ) : (
        <>
          <ul className="flex flex-col" data-testid="ledger-list">
            {rows.map((row) => <Record key={`${row.type}:${row.entryId}`} row={row} />)}
          </ul>
          {ledger.hasNextPage && !ledger.isFetchingNextPage && !ledger.isFetchNextPageError && (
            <p className="text-muted-foreground pt-3.5 text-center text-[13px]" data-testid="ledger-scroll">
              {t('kudosPage.records.scroll')}
            </p>
          )}
          <LoadMore hasMore={ledger.hasNextPage} loading={ledger.isFetchingNextPage} error={ledger.isFetchNextPageError}
            cause={ledger.error} onMore={() => void ledger.fetchNextPage()} />
        </>
      )}
    </section>
  )
}

function RecordBones({ count = 3 }: { count?: number }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className="border-border flex items-center gap-3 border-b px-3.5 py-2.5">
      <Bone.Circle />
      <div className="flex flex-1 flex-col gap-2"><Bone.Bar width={70} title /><Bone.Bar width={45} /></div>
    </div>
  ))
}

/** The total, the four rows and three records in grey while the first reads come (⑦d). */
function WalletBones() {
  return (
    <Loading data-testid="wallet-loading" className="-mx-4">
      <div className="flex flex-col gap-3 px-4 pt-1">
        <Bone.Bar width={100} className="h-9 rounded-xl" />
        <Bone.Bar width={40} />
        <Bone.Bar width={55} className="h-11" />
        <Bone.Bar width={50} />
      </div>
      <div className="mt-3.5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="border-border flex items-center gap-3 border-b px-4 py-3">
            <Bone.Circle />
            <div className="flex flex-1 flex-col gap-2"><Bone.Bar width={45} title /><Bone.Bar width={70} /></div>
          </div>
        ))}
      </div>
      <RecordBones />
    </Loading>
  )
}

/** `/wallet`. The old parts' addresses (`/wallet/balance|rewards|history`) lead here (`LEGACY_APP_PATHS`). */
export function WalletPage() {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const [period, setPeriod] = usePeriod()
  // Another period keeps the last one's figures until its own are in (2026-12-20: the page went grey and changed shape
  // at each switch).
  const kudos = useQuery({ queryKey: [...KUDOS_QUERY, period], queryFn: () => readKudos(period),
    placeholderData: keepPreviousData })
  const wallet = useQuery({ queryKey: WALLET_SUMMARY_QUERY, queryFn: readWallet })
  const totals = kudos.data ? totalOf(kudos.data) : null
  return (
    <section className="flex flex-col" aria-labelledby="wallet-title" data-testid="wallet">
      {/* Board ⑦e (v289): the one top bar, the drawer's name for the page, nothing at the right. */}
      <div data-testid="wallet-title"><TopBar id="wallet-title" title={t('frame.drawer.items.kudos')} /></div>
      <div className="flex flex-col gap-2.5 pt-1">
        <PeriodSwitch period={period} onChange={setPeriod} />
      </div>
      {kudos.isPending ? <WalletBones /> : kudos.isError ? (
        <PageState kind="error" description={problemText(kudos.error)} data-testid="wallet-error"
          action={<Button variant="outline" onClick={() => void kudos.refetch()}>{tQb('retry')}</Button>} />
      ) : (
        <>
          <div className="flex flex-col gap-2.5 pt-2.5">
            <div className="flex items-baseline justify-between">
              <span className="text-[15px] font-bold">{t('kudosPage.total')}</span>
              <span className="text-muted-foreground text-[13px]" data-testid="wallet-rewards-count">
                {t('kudosPage.rewards', { count: totals!.rewards })}
              </span>
            </div>
            <BigKudos value={totals!.earned} />
            <span className="text-muted-foreground text-sm" data-testid="wallet-settled-line">
              {totals!.earned === 0 && totals!.rewards === 0 ? t('kudosPage.totalEmpty')
                : t('kudosPage.settledLine', { settled: number(totals!.settled), owed: number(totals!.balance) })}
            </span>
          </div>
          <ul className="border-border -mx-4 mt-3.5 flex flex-col border-t" data-testid="wallet-methods">
            {kudos.data.map((row) => <MethodRow key={row.method} row={row} wallet={wallet.data} />)}
          </ul>
          <div className="-mx-4 flex flex-col">
            {/* E-2: while Kudos cannot be moved out (the first launch) the words say so and how you are paid is
                not offered; until that is known, the hint waits in grey. */}
            {wallet.isPending ? (
              <div className="px-4 pt-3" data-testid="wallet-hint-loading"><Bone.Bar width={90} /></div>
            ) : (
              // Board ⑯ (v290): one short sentence at the body's size.
              <p className="text-foreground/85 px-4 pt-3.5 text-[15px] leading-relaxed" data-testid="wallet-hint"
                data-open={String(wallet.data?.usable === true)}>
                {t(wallet.data?.usable === true ? 'kudosPage.hint' : 'kudosPage.hintClosed')}
              </p>
            )}
            {wallet.data?.usable === true && <MethodLink />}
            <Records />
          </div>
        </>
      )}
    </section>
  )
}
