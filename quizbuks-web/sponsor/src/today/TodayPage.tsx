import { Avatar, AvatarFallback, Button, cn, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AI_CREDIT_QUERY, readAiCreditMovements } from '../aicredit/api'
import { useTrend } from '../analytics/hooks'
import { QUIZZES_PATH } from '../content/paths'
import { SPONSOR } from '../messages'
import { PLATFORM_ORIGINAL, useMySponsor } from '../profile/api'
import { profilePath } from '../profile/paths'
import { searchPublications, type PublicationRow } from '../publishing/api'
import { PUBLICATIONS_PATH, PUBLICATIONS_QUERY, publicationPath } from '../publishing/paths'
import { useRewardMethodShort } from '../publishing/naming'
import { formatKudos, kudosName } from '../qb/kudos'
import { pickText } from '../qb/legal'
import { RowMeter, RowWhen, shortDate, shortTime } from '../rows/RowList'
import { usePublicationLeft, useWhenLabel } from '../rows/PublicationRow'
import { whenOf } from '../rows/when'
import { seriesIssue } from '../qb/issue'
import { useShellState } from '../shell/context'
import { NEW_PARAM, FEE_ACCOUNT_PATH, MONEY_PATH } from '../shell/paths'
import { spaLink } from '../shell/links'
import { initialOf } from '../shell/SponsorMenu'
import { feeAccountAvailable, readWallet, WALLET_QUERY, type SponsorWallet } from '../wallet/api'
import type { TodayReading } from './api'
import { aiCreditLeft, actionMessages, excerpt, waited, type TodoItem } from './todo'
import { useTodoItems, type TodoState } from './useTodo'
import './messages'
import { formatYen } from '../money/format'

/** The most running publications "Today" lists; the publications' page has them all. */
const LIVE_ON_TODAY = 10

/** An amount of the platform fee account in yen (S1): shared with the money pages (Q119f). */
export { formatYen }

/** The count after a title (「 · 3 件」): the counted title's words past the plain title, in every language. */
function countNote(counted: string, title: string): string {
  return counted.startsWith(title) ? counted.slice(title.length) : counted
}

/** A section of the page: its title and what it holds, a grey placeholder while loading, or its own failure. */
function Block({ title, note, testId, loading, failed, onRetry, failedText, placeholder, children }: {
  title: string
  /** What follows the title in the muted 14 px of a count (S7's 「4 件」). */
  note?: string
  testId: string
  loading: boolean
  failed: boolean
  onRetry: () => void
  failedText: string
  placeholder: ReactNode
  children?: ReactNode
}) {
  const { t } = useTranslation(SPONSOR)
  return (
    <section aria-labelledby={`${testId}-title`} className="flex flex-col gap-2.5" data-testid={testId}>
      <h2 id={`${testId}-title`} className="text-xl leading-7 font-extrabold">
        {title}{note && <span className="text-muted-foreground text-sm font-normal">{note}</span>}
      </h2>
      {failed ? (
        <div role="status" className="bg-card flex items-center gap-3.5 rounded-2xl border px-[18px] py-3.5"
          data-testid={`${testId}-error`}>
          <span className="text-muted-foreground flex-1">{failedText}</span>
          <Button variant="outline" onClick={onRetry} data-testid={`${testId}-retry`}>{t('today.retry')}</Button>
        </div>
      ) : loading ? placeholder : children}
    </section>
  )
}

/** A link of the page (any attributes; the SPA's navigation). */
function RowLink({ to, children, ...props }: { to: string; children: ReactNode; [key: string]: unknown }) {
  return spaLink(to, { children, ...props })
}

/** A card of rows with lines between them (the boards' white card). */
function Card({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div className="bg-card divide-qb-desk-divider flex flex-col divide-y overflow-hidden rounded-2xl border" data-testid={testId}>
      {children}
    </div>
  )
}

/** The grey placeholder of rows: a longer line and a shorter one under it (board D1c). */
function RowsPlaceholder({ widths, testId }: { widths: readonly [string, string][]
  /** The test id of the card of rows it stands for: the same card, first in grey, then with its rows. */
  testId: string }) {
  return (
    <Card testId={testId}>
      {widths.map(([first, second], i) => (
        <div key={i} className="flex flex-col gap-2 px-[18px] py-4">
          <Skeleton className="h-[15px]" style={{ width: first }} />
          <Skeleton className="h-3" style={{ width: second }} />
        </div>
      ))}
    </Card>
  )
}

const ROW = 'hover:bg-accent/40 focus-visible:ring-ring flex items-center gap-3.5 px-[18px] py-3.5 outline-none '
  + 'focus-visible:ring-2 focus-visible:ring-inset'

/**
 * The Sponsor app's "Today" (S1, boards D1, D1b, D1c of the Sponsor pages' prototype; F-F3, Q119a before it): who
 * the Sponsor is and the day, what needs them, the running publications with the count of the others, and the money.
 * A new Sponsor (approved, never submitted a publication) gets the first publication's three steps and, while their
 * public page has no introduction, the way to write one. Before the approval the application's one row. Each block
 * reads and shows on its own: grey placeholders while loading, and a failure only in its block, with "Try again".
 */
export function TodayPage() {
  const [now] = useState(() => new Date())
  const sponsor = useMySponsor()
  const todo = useTodoItems()
  const approved = todo.review === 'APPROVED'
  const fresh = approved && todo.today !== undefined && !todo.today.everSubmitted
  const live = useQuery({
    queryKey: [...PUBLICATIONS_QUERY, 'today-live'],
    enabled: approved,
    queryFn: () => searchPublications({ statuses: ['LIVE', 'PAUSED', 'FUNDS_SHORT'], offset: 0, limit: LIVE_ON_TODAY,
      // The soonest end first, on the server: a page sorted by hand could leave out one ending today.
      sorts: [{ field: 'endAt', asc: true }] }),
  })
  const wallet = useQuery({ queryKey: [...WALLET_QUERY, 'summary'], queryFn: readWallet, enabled: approved })
  const busy = sponsor.isPending || (approved && ((!todo.ready && !todo.failed) || live.isPending || wallet.isPending))
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-[34px] pt-4 pb-10" aria-busy={busy}
      data-testid="today">
      <TodayHead now={now} fresh={fresh || (sponsor.isSuccess && !approved)} />
      <TodoBlock todo={todo} now={now} loading={sponsor.isPending || !todo.ready} />
      {approved && fresh && <FirstSteps feeCredit={wallet.data?.feeCreditBalance ?? 0} />}
      {approved && fresh && !sponsor.data?.intro?.trim() && <IntroRow />}
      {approved && !fresh && <>
        <LiveBlock now={now} rows={live.data?.items} loading={live.isPending} failed={live.isError}
          onRetry={() => void live.refetch()} today={todo.today} />
        <MoneyBlock wallet={wallet.data} loading={wallet.isPending} failed={wallet.isError}
          onRetry={() => void wallet.refetch()} />
      </>}
    </div>
  )
}

/** The date as the head says it, in the interface's language. */
function useDateLine(now: Date) {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  return t('today.head.date', { date: new Intl.DateTimeFormat(lang, { month: 'long', day: 'numeric' }).format(now),
    weekday: new Intl.DateTimeFormat(lang, { weekday: 'long' }).format(now) })
}

/** The head (52 px avatar, the 19 px name): the date and the last seven days, or the welcome of a new Sponsor. */
function TodayHead({ now, fresh }: { now: Date; fresh: boolean }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const sponsor = useMySponsor()
  const date = useDateLine(now)
  const trend = useTrend('DAYS_7', null, sponsor.data?.reviewStatus === 'APPROVED' && !fresh)
  const totals = trend.data?.totals
  const n = (value: number) => value.toLocaleString(i18n.language)
  if (sponsor.isPending) {
    return (
      <div className="flex items-center gap-3.5" data-testid="today-head">
        <Skeleton className="size-[52px] rounded-full" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-[18px] w-[180px]" />
          <Skeleton className="h-3.5 w-[300px] max-w-[60vw]" />
        </div>
      </div>
    )
  }
  const name = sponsor.data?.company || sponsor.data?.contactName || ''
  const line = fresh ? t('today.head.welcome', { date })
    : totals ? t('today.head.week', { date, starts: n(totals.starts), passes: n(totals.passes) }) : date
  const week = t('today.head.week', { date, starts: n(0), passes: n(0) })
  const waiting = !fresh && (trend.isLoading || sponsor.isPending) && week.startsWith(date) ? week.slice(date.length) : null
  return (
    <div className="flex items-center gap-3.5" data-testid="today-head">
      <Avatar className="size-[52px]">
        <AvatarFallback aria-hidden className="bg-qb-desk-avatar text-qb-desk-avatar-foreground text-xl font-bold">
          {initialOf(name)}
        </AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col gap-0.5">
        {/* `today-status`: signed in and the Sponsor read, with its review state (the end-to-end tests wait for it). */}
        <h1 className="truncate text-[2rem] leading-tight font-extrabold outline-none" data-slot="page-title" tabIndex={-1}
          data-testid="today-status" data-status={sponsor.data?.reviewStatus ?? 'NONE'}>
          {/* A Sponsor not yet named (onboarding) still has a heading: an empty one is hidden and says nothing. */}
          {name || t('shell.areas.home')}
        </h1>
        <span className="text-muted-foreground text-sm" data-testid="today-head-line">{line}{waiting && (
          // The week's figures take their place unseen until read (2026-12-20: at 390 the line wrapped when they came
          // and everything under it moved down).
          <span className="invisible" aria-hidden>{waiting}</span>)}</span>
      </div>
    </div>
  )
}

/** "Needs you" (board D1): one row per thing, the dot coloured when somebody waits, the whole row a link. */
function TodoBlock({ todo, now, loading }: { todo: TodoState; now: Date; loading: boolean }) {
  const { t } = useTranslation(SPONSOR)
  const count = todo.items.length
  return (
    <Block title={t('today.todo.title')} note={count > 0 && !loading ? countNote(t('today.todo.titleCount', { count }),
      t('today.todo.title')) : undefined} testId="todo"
      loading={loading} failed={todo.failed} onRetry={todo.retry} failedText={t('today.todo.failed')}
      placeholder={<RowsPlaceholder testId="todo-rows" widths={[['60%', '40%'], ['52%', '36%']]} />}>
      {count === 0 ? (
        <p className="bg-card text-muted-foreground rounded-2xl border px-[18px] py-4" data-testid="todo-empty">
          {t('today.todo.empty')}
        </p>
      ) : (
        <Card testId="todo-rows">
          {todo.items.map((item) => <TodoRow key={item.key} item={item} todo={todo} now={now} />)}
        </Card>
      )}
    </Block>
  )
}

function TodoRow({ item, todo, now }: { item: TodoItem; todo: TodoState; now: Date }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  const n = (value: number) => value.toLocaleString(lang)
  const one = item.count === 1
  const key = `today.todo.items.${item.key}`
  let sentence = t(`${key}.${one ? 'one' : 'many'}`, { count: n(item.count) })
  let detail: string | null = null
  const today: TodayReading | undefined = todo.today
  if (item.key === 'claimsToConfirm' && today?.claimsOldestAt) {
    const w = waited(today.claimsOldestAt, now)
    const span = t(`today.todo.detail.waited.${w.unit}`, { count: w.count })
    detail = today.claimsPublicationName
      ? t('today.todo.detail.claimsOne', { name: today.claimsPublicationName, waited: span })
      : t('today.todo.detail.claimsMany', { count: n(today.claimsPublications), waited: span })
  } else if (item.key === 'unreadConversations') {
    const c = todo.conversation
    if (one) sentence = c?.takerName ? t(`${key}.one`, { name: c.takerName }) : t(`${key}.oneNoName`)
    if (c?.lastBody) {
      // The board quotes 12 characters of Chinese; a line of letters holds about twice as many.
      detail = t('today.todo.detail.message', { text: excerpt(c.lastBody, /^(zh|ja)/.test(lang) ? 12 : 28),
        time: timeOf(c.lastAt, now, lang) })
    }
  } else if (item.key === 'platformMessages') {
    const first = actionMessages(todo.inbox)[0]
    // The platform's messages: else as the platform wrote them.
    if (one && first) sentence = t(`${key}.one`, { title: pickText(first.title, lang, PLATFORM_ORIGINAL).text })
    if (first) detail = timeOf(first.at, now, lang)
  } else if (item.key === 'walletRunway' && today) {
    sentence = today.walletRunwayDays !== null
      ? t(`${key}.days`, { count: n(today.walletRunwayDays) }) : t(`${key}.short`)
    detail = t('today.todo.detail.walletRunway', { max: formatKudos(today.walletMaxOutstanding),
      available: n(today.walletAvailable) })
  }
  return (
    <RowLink to={item.path} className={ROW} data-testid={`todo-${item.key}`} data-count={item.count}>
      <span aria-hidden data-testid="todo-dot" data-waiting={item.waiting}
        className={cn('size-2 shrink-0 rounded-full', item.waiting ? 'bg-qb-desk-alert' : 'bg-muted-foreground/50')} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-bold">{sentence}</span>
        {/* P22: up to two lines, so a phone still shows the figures (the wallet's line lost them at 390 px, in English
            all of them); a wide screen shows it on one line as drawn. */}
        {detail && <span className="text-muted-foreground line-clamp-2 text-[13px]" data-testid="todo-detail">{detail}</span>}
      </span>
      {/* Board S7: the row's action as an outlined 40 px pill (the whole row stays the link; the owner's main session, 12-11). */}
      <span data-testid="todo-action" className="border-qb-outline bg-card text-foreground inline-flex h-10 shrink-0 items-center rounded-full border px-[18px] text-[0.9375rem] font-bold">
        {t(`today.todo.actions.${item.action}`)}</span>
    </RowLink>
  )
}

/** A time on the line under a row: the time of day today, else the date. */
function timeOf(at: string, now: Date, lang: string) {
  const date = new Date(at)
  return date.toDateString() === now.toDateString() ? shortTime(date, lang) : shortDate(date, lang)
}

/** "Running publications" (board D1): one row each, then the count of the others by state. */
function LiveBlock({ now, rows, loading, failed, onRetry, today }: {
  now: Date
  rows: PublicationRow[] | undefined
  loading: boolean
  failed: boolean
  onRetry: () => void
  today: TodayReading | undefined
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const n = (value: number) => value.toLocaleString(i18n.language)
  const rest = today ? (['inReview', 'scheduled', 'drafts', 'ended'] as const)
    .filter((key) => today[key] > 0).map((key) => t(`today.live.rest.${key}`, { count: n(today[key]) })) : []
  return (
    <Block title={t('today.live.title')} testId="today-live" loading={loading} failed={failed} onRetry={onRetry}
      failedText={t('today.live.failed')} placeholder={<RowsPlaceholder testId="today-live-rows" widths={[['45%', '70%'], ['40%', '64%']]} />}>
      {rows && rows.length > 0 ? (
        <Card testId="today-live-rows">
          {rows.map((row) => <LiveRow key={row.publicationId} row={row} now={now} />)}
        </Card>
      ) : (
        <p className="bg-card text-muted-foreground rounded-2xl border px-[18px] py-4" data-testid="today-live-none">
          {t('today.live.none')}
        </p>
      )}
      <RowLink to={PUBLICATIONS_PATH} data-testid="today-rest"
        className="text-muted-foreground hover:bg-accent/40 focus-visible:ring-ring flex justify-between rounded-2xl border px-[18px] py-3 text-sm outline-none focus-visible:ring-2">
        <span>{rest.length > 0 ? rest.join(' · ') : t('today.live.rest.all')}</span>
        <ChevronRight aria-hidden className="size-4" />
      </RowLink>
    </Block>
  )
}

/**
 * One running publication (board S7, 「进行中的发布」): its name and what it is (series and issue, the node it is bound
 * to, or the levels it is for; then how it rewards); the Takers who passed, the number large and 「人合格」 under it; what
 * is left of its prize or budget, with a bar of the share used; and when it ends. The words are S10's (`rows/`).
 */
function LiveRow({ row, now }: { row: PublicationRow; now: Date }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  const methodLabel = useRewardMethodShort()
  const leftOf = usePublicationLeft()
  const whenLabel = useWhenLabel()
  const when = whenOf(row, now)
  const left = leftOf(row)
  // In the interface language, else as the map's owner wrote it; the levels are the Sponsor's own (their language).
  const own = useMySponsor().data?.language ?? null
  const node = row.nodeName ? pickText(row.nodeName, lang, row.treeOriginal).text : ''
  // S7: 「一叶一山 · 第 3 期」, 「茶山 · 山头与产区」 or 「高级茶客专享」, else the quiz; then the reward method.
  const what = seriesIssue(row, t)
    || (node ? `${pickText(row.treeName, lang, row.treeOriginal).text} · ${node}` : '')
    || (row.tiers && row.tiers.length > 0
      ? t('rows.publication.tiersOnly', { tiers: row.tiers.map((name) => pickText(name, lang, own).text)
        .join(t('rows.publication.itemsJoin')) })
      : row.quizTitle ?? '')
  const sub = [what, methodLabel(row.rewardMethod)].filter(Boolean).join(' · ')
  return (
    <RowLink to={publicationPath(row.publicationId)} data-testid="today-live-row" data-publication={row.publicationId}
      className="hover:bg-accent/40 focus-visible:ring-ring flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-[18px] outline-none focus-visible:ring-2 focus-visible:ring-inset">
      <span className="flex min-w-0 flex-[1_1_10rem] flex-col gap-1">
        {/* S-4: narrow, the whole name on its lines (no 「…」 at 390). */}
        <span className="text-[17px] font-bold break-words" data-testid="today-live-name">{row.name}</span>
        <span className="text-muted-foreground text-sm" data-testid="today-live-method">{sub}</span>
      </span>
      {/* 2026-12-15 (S7): the Takers who passed, the one number every page shows (one-source audit §2.1). */}
      <span className="flex flex-[0_0_7.5rem] flex-col gap-0.5" data-testid="today-live-passes">
        <span className="text-xl font-extrabold tabular-nums">{row.passes.toLocaleString(lang)}</span>
        <span className="text-muted-foreground text-[13px]">{t('today.live.passes')}</span>
      </span>
      <RowMeter testId="today-live-left" text={left.text} used={left.used} />
      <RowWhen testId="today-live-ends" soon={when.soon}>{whenLabel(when)}</RowWhen>
    </RowLink>
  )
}

/** "Money" (board D1): the Kudos wallet (when the Sponsor may pay in Kudos), the fee account in yen, the AI credit. */
function MoneyBlock({ wallet, loading, failed, onRetry }: {
  wallet: SponsorWallet | undefined
  loading: boolean
  failed: boolean
  onRetry: () => void
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  const { kudos } = useShellState()
  const movements = useQuery({ queryKey: [...AI_CREDIT_QUERY, 'movements', 'today'], retry: false,
    queryFn: () => readAiCreditMovements(0, 50) })
  // P29 (S7-2, D1): no AI row for a Sponsor who never had AI credit; 「还剩 0%」 only once it ran out.
  const share = movements.data ? aiCreditLeft(movements.data.items) : null
  const n = (value: number) => value.toLocaleString(lang)
  return (
    <Block title={t('today.money.title')} testId="today-money" loading={loading} failed={failed} onRetry={onRetry}
      failedText={t('today.money.failed')}
      // The line's own height: one line of 14 px text between the same paddings (2026-12-20: it grew 3 px).
      placeholder={(
        <div className="bg-card rounded-2xl border px-[18px] py-3.5 text-sm" data-testid="today-money-placeholder">
          <span className="flex h-5 items-center"><Skeleton className="h-3.5 w-[58%]" /></span>
        </div>
      )}>
      {wallet && (
        <RowLink to={MONEY_PATH} data-testid="today-money-line"
          className="bg-card hover:bg-accent/40 focus-visible:ring-ring flex flex-wrap items-center gap-x-7 gap-y-1 rounded-2xl border px-[18px] py-3.5 text-sm outline-none focus-visible:ring-2">
          {kudos && (
            <span data-testid="today-money-wallet">{t('today.money.wallet')}{' '}
              <b className="font-semibold">{n(Math.max(0, wallet.balance - wallet.held))}</b> {kudosName(lang)}</span>
          )}
          <span data-testid="today-money-fee">{t('today.money.feeAccount')}{' '}
            <b className="font-semibold">{formatYen(feeAccountAvailable(wallet), lang)}</b></span>
          {share !== null && (
            <span data-testid="today-money-ai">{t('today.money.ai')}{' '}
              <b className="font-semibold">{t('today.money.aiLeft', { share })}</b></span>
          )}
          <ChevronRight aria-hidden className="text-muted-foreground ms-auto size-4" />
        </RowLink>
      )}
    </Block>
  )
}

/** "Your first publication, in three steps" (board D1b). */
function FirstSteps({ feeCredit }: { feeCredit: number }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const step = (number: number, active: boolean) => (
    <span aria-hidden className={cn('flex size-8 shrink-0 items-center justify-center rounded-full',
      active ? 'bg-primary text-primary-foreground font-bold' : 'text-muted-foreground border')}>{number}</span>
  )
  const text = (title: string, hint: string) => (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="text-foreground font-semibold">{title}</span>
      <span className="text-muted-foreground text-[13px]">{hint}</span>
    </span>
  )
  return (
    <section aria-labelledby="today-first-title" className="flex flex-col gap-2.5" data-testid="today-first">
      <h2 id="today-first-title" className="text-xl leading-7 font-extrabold">{t('today.first.title')}</h2>
      <Card>
        <RowLink to={`${QUIZZES_PATH}?${NEW_PARAM}=1`} className={cn(ROW, 'gap-4 py-4')} data-testid="today-first-1">
          {step(1, true)}
          {text(t('today.first.write.title'), t('today.first.write.hint'))}
          <span className="bg-primary text-primary-foreground flex h-10 items-center rounded-full px-4 text-[0.9375rem] font-bold">
            {t('today.first.write.go')}
          </span>
        </RowLink>
        <div className="flex items-center gap-4 px-[18px] py-4" data-testid="today-first-2">
          {step(2, false)}
          {text(t('today.first.publish.title'), t('today.first.publish.hint'))}
        </div>
        <RowLink to={FEE_ACCOUNT_PATH} className={cn(ROW, 'gap-4 py-4')} data-testid="today-first-3">
          {step(3, false)}
          {text(t('today.first.fee.title'), feeCredit > 0
            ? t('today.first.fee.hint', { amount: formatYen(feeCredit, i18n.language) }) : t('today.first.fee.hintNone'))}
          <ChevronRight aria-hidden className="text-muted-foreground size-4" />
        </RowLink>
      </Card>
    </section>
  )
}

/** "Let Takers know you" (board D1b): only while the public page has no introduction. */
function IntroRow() {
  const { t } = useTranslation(SPONSOR)
  return (
    <section aria-labelledby="today-intro-title" className="flex flex-col gap-2.5" data-testid="today-intro">
      <h2 id="today-intro-title" className="text-xl leading-7 font-extrabold">{t('today.intro.title')}</h2>
      <RowLink to={profilePath('basics')} className={cn(ROW, 'bg-card rounded-2xl border py-4')} data-testid="today-intro-row">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-semibold">{t('today.intro.row')}</span>
          <span className="text-muted-foreground text-[13px]">{t('today.intro.hint')}</span>
        </span>
        <ChevronRight aria-hidden className="text-muted-foreground size-4" />
      </RowLink>
    </section>
  )
}
