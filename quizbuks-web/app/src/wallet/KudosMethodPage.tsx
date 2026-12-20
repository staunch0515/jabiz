import { i18n } from '@jabiz/client'
import { Button, cn, notify, PageState, SegmentedControl } from '@jabiz/ui'
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Banknote, Gift, Ticket, type LucideIcon } from 'lucide-react'
import { KudosIcon } from '../frame/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { dayText, daysLeft } from '../frame/days'
import { EmptyState } from '../frame/EmptyState'
import { LoadMore } from '../frame/LoadMore'
import { TitleLead } from '../frame/PageLead'
import { Bone, Loading } from '../frame/Placeholder'
import { PRIZES_QUERY } from '../frame/prizes'
import { passShowPath } from '../frame/areas'
import { APP } from '../messages'
import { formatKudos } from '../qb/kudos'
import { QB } from '../qb/messages'
import { confirmCashReward, readHistory, type HistoryRow, type RewardMethod } from '../qb/play'
import { problemText } from '../qb/problems'
import { formatPrice } from '../qb/products'
import { Link } from '../qb/router'
import { prizeNamed } from '../qb/view/prize'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { readWallet, TRANSFER_PATH, transferable, WALLET_SUMMARY_QUERY, type TakerWallet } from './api'
import { PERIODS, readKudos, readPlatformRewards, type KudosRow, type Period, type PlatformReward } from './kudos'
import './messages'
import './methodMessages'
import './pageMessages'

/*
 * A way of being paid (T1, boards ⑯c ⑯d ⑯e ⑯f, canvas v1796613468-6445; docs/quizbuks/plans/impl/T1.md): what ⑯'s
 * four rows open. The method's name; the period; earned, settled and still owed; the method's one sentence; for the
 * platform's Kudos, the button to pay out; then which rewards, newest first, each to its result, with where it stands
 * and, when the taker has something to do, its button: confirm the cash received, show the prize code.
 * Everything is the server's record; the one change made here is the cash confirmed (`QB_CASH_REWARD_CONFIRM`, the
 * result page's own).
 */

/** The wallet's queries of the Kudos by method. */
export const KUDOS_QUERY = ['qb', 'wallet', 'kudos'] as const

const ICONS: Record<RewardMethod, LucideIcon> = {
  PLATFORM: KudosIcon,
  SPONSOR_CASH: Banknote,
  OFFLINE_REDEEM: Gift,
  DIGITAL_PRIZE: Ticket,
}

/** The period chosen on the wallet, shared with a method's page while the app is open. */
let chosen: Period = 'all'

export function usePeriod(): [Period, (period: Period) => void] {
  const [period, setPeriod] = useState<Period>(chosen)
  return [period, (next) => {
    chosen = next
    setPeriod(next)
  }]
}

/**
 * ⑯'s segmented controls: across the column in equal parts (#925 review), not a small group at the left. Their corners
 * are the App's `--segmented-radius` (index.css), not a class here.
 */
export const FULL_WIDTH_SEGMENTS = 'grid w-full auto-cols-fr grid-flow-col'

export function PeriodSwitch({ period, onChange }: { period: Period; onChange: (period: Period) => void }) {
  const { t } = useTranslation(APP)
  return (
    <SegmentedControl value={period} onChange={onChange} aria-label={t('kudos.period')} data-testid="kudos-period"
      className={FULL_WIDTH_SEGMENTS}
      options={PERIODS.map((value) => ({ value, label: t(`kudos.periods.${value}`) }))} />
  )
}

const PAGE = 20

const number = (value: number) => new Intl.NumberFormat(i18n.language).format(value)

/** How a row's third line is coloured: owed or held (gold), free to use (green), done (grey). */
type Tone = 'owed' | 'free' | 'done' | 'sent'

const TONE: Record<Tone, string> = {
  owed: 'text-qb-reward-foreground',
  free: 'text-primary',
  done: 'text-muted-foreground',
  // ⑯f (v250): a digital prize the Sponsor has sent reads in the page's own colour.
  sent: 'text-foreground',
}

/** "获得 320 · 已转出 200 · 在这里 120", large, in a row of three (the boards' figures). */
/**
 * The three figures; while they are read (no `row`) the same frame with grey numbers: the words do not wait for the
 * figures, and the frame is the same height either way (2026-12-20: the note under it moved).
 */
function Figures({ method, row }: { method: RewardMethod; row?: KudosRow }) {
  const { t } = useTranslation(APP)
  const figure = (key: string, label: string, value: number | undefined, className?: string) => (
    <div className="flex flex-col gap-0.5" key={key}>
      <dt className="text-muted-foreground text-[13px]">{label}</dt>
      {value === undefined
        ? <dd className="text-[22px] leading-7" aria-hidden><Bone.Line width={60} /></dd>
        : <dd className={cn('text-[22px] leading-7 font-extrabold tabular-nums', className)}
          data-testid={`kudos-method-${key}`}>{number(value)}</dd>}
    </div>
  )
  const figures = (
    <>
      {figure('earned', t('kudosMethod.earned'), row?.earned)}
      {figure('settled', t(`kudosPage.settledBy.${method}`), row?.settled)}
      {figure('balance', t(`kudosPage.owedBy.${method}`), row?.balance,
        method === 'PLATFORM' ? 'text-primary' : 'text-qb-reward-foreground')}
    </>
  )
  return row
    ? <dl className="grid grid-cols-3 gap-2 pt-3.5" data-testid="kudos-method-figures">{figures}</dl>
    : <Loading data-testid="kudos-method-loading"><dl className="grid grid-cols-3 gap-2 pt-3.5">{figures}</dl></Loading>
}

/** ⑯c: "转出 70 学分到银行", when payouts are open and something can go now (as under ⑯'s platform row). */
function PayoutButton({ wallet }: { wallet: TakerWallet | undefined }) {
  const { t } = useTranslation(APP)
  const now = wallet ? transferable(wallet) : 0
  if (wallet?.usable !== true || now <= 0) return null
  return (
    <Link to={TRANSFER_PATH} data-testid="kudos-method-payout"
      className="bg-foreground text-background mt-3 flex h-11 items-center justify-center rounded-full text-[15px] font-bold">
      {t('kudosPage.payout', { amount: number(now) })}
    </Link>
  )
}

/**
 * Parts joined by " · ", with no space after a full-width closing mark: 「老街面馆（样板）· 11月29日」 (⑯d), as the
 * bracket already carries its own space.
 */
export function dotted(parts: (string | null | undefined)[]): string {
  return parts.filter((p): p is string => !!p)
    .reduce((joined, part) => (joined === '' ? part : `${joined}${/[）」』】〉》]$/.test(joined) ? '' : ' '}· ${part}`), '')
}

/** A reward's third line: what it is worth and where it stands, as each board writes it. */
function rewardLine(item: HistoryRow, method: RewardMethod, platform: PlatformReward | undefined,
  wallet: TakerWallet | undefined, at: string, t: (key: string, options?: Record<string, unknown>) => string):
  { text: string; tone: Tone; tail?: string } {
  const language = i18n.language
  const day = (time: string) => dayText(time, at, language, t('history.row.today'))
  const reward = Number(item.reward ?? 0)
  const amount = formatKudos(reward)
  if (method === 'PLATFORM') {
    if (item.rewardStatus === 'PENDING') return { text: t('kudosMethod.platform.PENDING', { amount }), tone: 'owed' }
    if (!platform) return { text: t('kudosMethod.platform.HERE', { amount }), tone: 'free' }
    const own = formatKudos(platform.amount)
    if (platform.state === 'HELD') {
      return platform.freeFrom
        ? { text: t('kudosMethod.platform.HELD', { amount: own, date: day(platform.freeFrom) }), tone: 'owed' }
        : { text: t('kudosMethod.platform.HELD_OPEN', { amount: own }), tone: 'owed' }
    }
    if (platform.state === 'TRANSFERRED') return { text: t('kudosMethod.platform.TRANSFERRED', { amount: own }), tone: 'done' }
    // Free money is "可转出" only while payouts are open; else it is simply here.
    return { text: t(wallet?.usable ? 'kudosMethod.platform.TRANSFERABLE' : 'kudosMethod.platform.HERE', { amount: own }),
      tone: 'free' }
  }
  if (method === 'SPONSOR_CASH') {
    // A cash reward is as many yen as it is worth in Kudos (the Sponsor's page: "金额即奖励的学分数").
    const cash = formatPrice(reward, 'JPY', language, true)
    const status = item.cashStatus ?? 'DUE'
    if (status === 'CONFIRMED') return { text: t('kudosMethod.cash.CONFIRMED', { cash, amount }), tone: 'done' }
    if (status === 'VOID') return { text: t('kudosMethod.cash.VOID', { cash, amount }), tone: 'done' }
    if (status === 'DISPUTED') return { text: t('kudosMethod.cash.DISPUTED', { cash, amount }), tone: 'owed' }
    return { text: t('kudosMethod.cash.OWED', { cash, amount }), tone: 'owed',
      tail: item.cashCode ? t('kudosMethod.cash.OWED_CODE', { code: item.cashCode }) : undefined }
  }
  const redeem = method === 'OFFLINE_REDEEM'
  const name = prizeNamed(item.prizeName, redeem ? item.redeemDescription : item.digitalDescription)
  const worth = name ? t('kudosMethod.worth', { name, amount }) : t('kudosMethod.worthOnly', { amount })
  const line = (state: string, tone: Tone) => ({ text: `${worth} · ${state}`, tone })
  if (redeem) {
    const status = item.redeemStatus ?? 'DUE'
    if (status === 'DUE') {
      const left = daysLeft(item.redeemExpiresAt, at)
      return line(left > 0 ? t('kudosMethod.redeem.daysLeft', { count: left }) : t('kudosMethod.redeem.lastDay'), 'owed')
    }
    if (status === 'CLAIMED') return line(t('kudosMethod.redeem.CLAIMED'), 'owed')
    if (status === 'REDEEMED') {
      return line(item.redeemedAt ? t('kudosMethod.redeem.collectedOn', { date: day(item.redeemedAt) })
        : t('kudosMethod.redeem.REDEEMED'), 'done')
    }
    if (status === 'EXPIRED') {
      return line(item.redeemExpiresAt ? t('kudosMethod.redeem.expiredOn', { date: day(item.redeemExpiresAt) })
        : t('kudosMethod.redeem.EXPIRED'), 'done')
    }
    return line(t('kudosMethod.redeem.VOID'), 'done')
  }
  const status = item.digitalStatus ?? 'DUE'
  const tone: Tone = status === 'DELIVERED' ? 'sent' : status === 'CONFIRMED' || status === 'VOID' ? 'done' : 'owed'
  return line(t(`kudosMethod.digital.${status}`), tone)
}

/** "确认收到" on an owed cash reward (the result page's confirm). */
function ConfirmCash({ item }: { item: HistoryRow }) {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const confirm = useMutation({
    mutationFn: () => confirmCashReward(item.cashRewardId!),
    onSuccess: async () => {
      notify.success(t('kudosMethod.confirmed'))
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: KUDOS_QUERY }),
        queryClient.invalidateQueries({ queryKey: ['qb', 'cash-rewards'] }),
        queryClient.invalidateQueries({ queryKey: PRIZES_QUERY }),
        queryClient.invalidateQueries({ queryKey: ['qb', 'attempt-result', item.attemptId] }),
      ])
    },
    onError: (error) => notify.error(problemText(error)),
  })
  return (
    <button type="button" disabled={confirm.isPending} aria-busy={confirm.isPending || undefined}
      data-testid="kudos-reward-confirm" onClick={() => confirm.mutate()}
      className="bg-foreground text-background flex h-8 shrink-0 items-center rounded-full px-3.5 text-sm font-bold disabled:opacity-60">
      {t('kudosMethod.confirm')}<span className="sr-only">: {item.name}</span>
    </button>
  )
}

/** A reward: the Sponsor's picture, the quiz, "Sponsor · day", where it stands; the row opens its result. */
function Reward({ item, method, platform, wallet, at, ready }: { item: HistoryRow; method: RewardMethod;
  platform: PlatformReward | undefined; wallet: TakerWallet | undefined; at: string; ready: boolean }) {
  const { t } = useTranslation(APP)
  const when = item.submittedAt ?? item.startedAt
  const sub = dotted([item.sponsorCompany, when ? dayText(when, at, i18n.language, t('history.row.today')) : ''])
  const line = ready ? rewardLine(item, method, platform, wallet, at, t) : null
  // ⑯d (v226): an owed reward has "确认收到" whether or not the Sponsor has marked it paid (they pay outside the app).
  const canConfirm = method === 'SPONSOR_CASH' && item.cashRewardId
    && ['DUE', 'MARKED_PAID', 'OVERDUE'].includes(item.cashStatus ?? 'DUE')
  const showCode = method === 'OFFLINE_REDEEM' && item.redemptionId && (item.redeemStatus ?? 'DUE') === 'DUE'
  // ⑯d ⑯f (taker canvas v250): what the Sponsor wrote when marking the cash paid or sending the prize.
  const note = method === 'SPONSOR_CASH' ? item.cashNote : method === 'DIGITAL_PRIZE' ? item.digitalNote : null
  return (
    <li className="border-border flex items-center gap-3 border-b px-3.5 py-2.5" data-testid="kudos-reward"
      data-state={method === 'PLATFORM' ? platform?.state ?? item.rewardStatus ?? '' : (item.cashStatus ?? item.redeemStatus
        ?? item.digitalStatus ?? '')}>
      <Link to={`/result/${item.attemptId}`} className="text-foreground flex min-w-0 flex-1 items-center gap-3"
        data-testid="kudos-reward-open">
        <SponsorPicture avatar={item.sponsorAvatar} name={item.sponsorCompany ?? item.name} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[15px] font-semibold" data-testid="kudos-reward-title">{item.name}</span>
          <span className="text-muted-foreground truncate text-[13px]" data-testid="kudos-reward-sub">{sub}</span>
          {line
            ? <span className={cn('text-[13px] font-semibold', TONE[line.tone])} data-testid="kudos-reward-line"
              data-tone={line.tone}>
              {line.tail ? <>{line.text} <span className="whitespace-nowrap" data-testid="kudos-reward-code-text">{line.tail}</span></>
                : line.text}
            </span>
            : <Bone.Bar width={55} />}
          {line && note && (
            <span className="text-muted-foreground text-[13px] leading-normal break-words" data-testid="kudos-reward-note">
              {t('kudosMethod.sponsorNote', { note })}
            </span>
          )}
        </span>
      </Link>
      {canConfirm && <ConfirmCash item={item} />}
      {showCode && (
        <Link to={passShowPath(item.redemptionId!)} data-testid="kudos-reward-code"
          className="bg-foreground text-background flex h-8 shrink-0 items-center rounded-full px-3.5 text-sm font-bold">
          {t('kudosMethod.code')}<span className="sr-only">: {item.name}</span>
        </Link>
      )}
    </li>
  )
}

function RewardBones() {
  return Array.from({ length: 3 }, (_, i) => (
    <div key={i} className="border-border flex items-center gap-3 border-b px-3.5 py-2.5">
      <Bone.Circle />
      <div className="flex flex-1 flex-col gap-2"><Bone.Bar width={70} title /><Bone.Bar width={45} /><Bone.Bar width={55} /></div>
    </div>
  ))
}

/** `/wallet/kudos/<METHOD>`: one way of being paid (⑯c–⑯f). */
export function KudosMethodPage({ method }: { method: RewardMethod }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const [period, setPeriod] = usePeriod()
  const [at] = useState(() => new Date().toISOString())
  // Another period keeps the last one's figures until its own are in (2026-12-20).
  const kudos = useQuery({ queryKey: [...KUDOS_QUERY, period], queryFn: () => readKudos(period),
    placeholderData: keepPreviousData })
  const wallet = useQuery({ queryKey: WALLET_SUMMARY_QUERY, queryFn: readWallet })
  const row = kudos.data?.find((item) => item.method === method)
  const rewards = useInfiniteQuery({
    queryKey: [...KUDOS_QUERY, 'rewards', method, i18n.language],
    queryFn: ({ pageParam }) => readHistory({ at, method, offset: pageParam, limit: PAGE }),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.items.length < PAGE ? undefined : last.offset + PAGE),
  })
  const items = rewards.data?.pages.flatMap((page) => page.items) ?? []
  const paid = method === 'PLATFORM' ? items.filter((item) => item.rewardStatus === 'PAID').map((item) => item.attemptId) : []
  const states = useQuery({
    queryKey: [...KUDOS_QUERY, 'platform-states', paid],
    queryFn: () => readPlatformRewards(paid, at),
    enabled: paid.length > 0,
  })
  const platformOf = (item: HistoryRow) => states.data?.get(item.attemptId)
  // A paid reward's line waits for its state (a grey bar), unless the states could not be read: then "在这里".
  const ready = (item: HistoryRow) => method !== 'PLATFORM' || item.rewardStatus !== 'PAID' || !states.isPending
    || paid.length === 0
  return (
    <section className="flex flex-col" aria-labelledby="kudos-method-title" data-testid="kudos-method" data-method={method}>
      <TitleLead icon={ICONS[method]} id="kudos-method-title" title={t(`kudosPage.methods.${method}`)} />
      <div className="pt-1"><PeriodSwitch period={period} onChange={setPeriod} /></div>
      {kudos.isPending ? <Figures method={method} /> : kudos.isError || !row ? (
        <PageState kind="error" description={problemText(kudos.error)} data-testid="kudos-method-error"
          action={<Button variant="outline" onClick={() => void kudos.refetch()}>{tQb('retry')}</Button>} />
      ) : <Figures method={method} row={row} />}
      <p className="text-muted-foreground pt-3 text-[13px] leading-relaxed" data-testid="kudos-method-note">
        {t(`kudosMethod.note.${method}`)}
      </p>
      {method === 'PLATFORM' && <PayoutButton wallet={wallet.data} />}
      <section aria-labelledby="kudos-list-title" className="-mx-4 flex flex-col">
        <h2 id="kudos-list-title" className="text-muted-foreground px-4 pt-5 pb-1.5 text-[13px] font-bold">
          {t('kudosMethod.list')}
        </h2>
        {rewards.isPending ? (
          <Loading data-testid="kudos-rewards-loading" className="border-border border-t"><RewardBones /></Loading>
        ) : rewards.isError && items.length === 0 ? (
          <PageState kind="error" description={problemText(rewards.error)}
            action={<Button variant="outline" onClick={() => void rewards.refetch()}>{tQb('retry')}</Button>} />
        ) : items.length === 0 ? (
          <EmptyState title={t(`kudosMethod.empty.${method}`)} description={t('kudosMethod.emptyWhen')}
            data-testid="kudos-empty" />
        ) : (
          <>
            <ul className="border-border flex flex-col border-t" data-testid="kudos-rewards">
              {items.map((item) => (
                <Reward key={item.attemptId} item={item} method={method} platform={platformOf(item)}
                  wallet={wallet.data} at={at} ready={ready(item)} />
              ))}
            </ul>
            <LoadMore hasMore={rewards.hasNextPage} loading={rewards.isFetchingNextPage}
              error={rewards.isFetchNextPageError} cause={rewards.error} onMore={() => void rewards.fetchNextPage()} />
          </>
        )}
      </section>
    </section>
  )
}
