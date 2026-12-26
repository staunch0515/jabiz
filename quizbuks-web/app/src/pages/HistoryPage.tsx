import { i18n } from '@jabiz/client'
import { formatWhen } from '../qb/when'
import { AreaHeader } from '../frame/AreaHeader'
import { AnsweredTools } from './AnsweredTools'
import { EmptyState } from '../frame/EmptyState'
import { LoadMore } from '../frame/LoadMore'
import { AnsweredPlaceholder, Loading } from '../frame/Placeholder'
import { Alert, AlertDescription, Button, cn, Input, Label, PageState } from '@jabiz/ui'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Gift, Play, Search } from 'lucide-react'
import { dayText, daysLeft } from '../frame/days'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { sponsorShown } from '../qb/sponsorShown'
import '../frame/messages'
import { APP } from '../messages'
import { playProblemText } from '../play/busy'
import { useStartAttempt } from '../play/useStartAttempt'
import { formatKudos } from '../qb/kudos'
import { paysSomething, videoLength } from '../qb/view/FeedCard'
import { QB } from '../qb/messages'
import { readHistory, type HistoryCategory, type HistoryRow } from '../qb/play'
import { problemText } from '../qb/problems'
import { Link } from '../qb/router'
import { LazyImage } from '../qb/view/LazyImage'
import { ThumbBlank } from '../qb/view/ThumbBlank'
import { VideoPoster } from '../qb/view/VideoPoster'
import { minutesUntil } from './PublicationPage'
import { prizeNamed } from '../qb/view/prize'

/** Rows per page of the history. */
export const HISTORY_PAGE = 20

/** The history's two kinds (U-40) and both. */
type Show = 'all' | 'finished' | 'unfinished'

const CATEGORIES: Record<Show, HistoryCategory[] | undefined> = {
  all: undefined,
  // ⑥c ⑥d (Q121d review): an attempt whose time is up is handed in with its saved answers: it is finished, not open.
  finished: ['PASSED', 'FAILED', 'TIMED_OUT'],
  unfinished: ['IN_PROGRESS'],
}

/**
 * Q114 C5: where a prize has come to rest (collected, received, past, void): nothing is left for the taker to do. It is
 * then a grey line, no box; a prize still waiting is the box in the reward's colour.
 */
const SETTLED: Record<string, ReadonlySet<string>> = {
  CASH: new Set(['CONFIRMED', 'VOID']),
  REDEEM: new Set(['REDEEMED', 'EXPIRED', 'VOID']),
  DIGITAL: new Set(['CONFIRMED', 'VOID']),
}

/** Whether the row's prize is settled (`SETTLED`). */
export function prizeSettled(row: Pick<HistoryRow, 'rewardStatus' | 'cashStatus' | 'redeemStatus' | 'digitalStatus'>): boolean {
  const status = row.rewardStatus === 'CASH' ? row.cashStatus : row.rewardStatus === 'REDEEM' ? row.redeemStatus
    : row.rewardStatus === 'DIGITAL' ? row.digitalStatus : null
  return !!row.rewardStatus && !!status && (SETTLED[row.rewardStatus]?.has(status) ?? false)
}


/** The colour of a row's state line (⑥): passed in the main colour, in progress in the warning's, the rest grey. */
type Tone = 'primary' | 'warning' | 'muted'
const TONE: Record<Tone, string> = { primary: 'text-primary', warning: 'text-warning', muted: 'text-muted-foreground' }

/** The line under a row (⑥): what is left to do, in the reward's colour for a prize, with its pill. */
interface RowLine {
  text: string
  reward: boolean
  action: string
  /** A page to go to; else the button continues the attempt. */
  to?: string
}

/** The prize's status of a passed row, when its reward is a prize. */
function prizeStatus(row: HistoryRow): string | null {
  return row.rewardStatus === 'CASH' ? row.cashStatus : row.rewardStatus === 'REDEEM' ? row.redeemStatus ?? 'DUE'
    : row.rewardStatus === 'DIGITAL' ? row.digitalStatus ?? 'DUE' : null
}

/**
 * What a row of the answered list says (⑥, the table in docs/quizbuks/plans/impl/Q121d.md): the badge on the cover,
 * the state line and its colour, and the line under it with its pill. Kept apart from the markup for the tests.
 */
export function answeredRow(row: HistoryRow, at: string, t: (key: string, options?: Record<string, unknown>) => string,
  language: string) {
  const amount = formatKudos(row.reward)
  const survey = row.kind === 'SURVEY'
  const left = minutesUntil(row.deadline, Date.parse(at))
  const open = row.category === 'IN_PROGRESS' && left > 0
  const unfinished = row.category === 'IN_PROGRESS' || row.category === 'TIMED_OUT'
  const result = `/result/${row.attemptId}`
  const badge = survey ? t('history.row.survey')
    : unfinished ? t('history.row.questions', { answered: row.answeredCount ?? 0, total: row.questionTotal ?? 0 })
      : `${row.score ?? 0}/${row.fullScore}`
  let state: string
  let tone: Tone = 'muted'
  let line: RowLine | null = null
  if (open) {
    state = t('history.row.inProgress', { count: left })
    tone = 'warning'
    const worth = paysSomething(row.maxReward) ? formatKudos(row.maxReward) : ''
    // Q123e: the prize by its name (a publication from before it: the description's first sentence).
    const offer = row.offerRedeem || row.offerDigital ? prizeNamed(row.prizeName, row.offerRedeem ?? row.offerDigital) : null
    const text = offer && worth ? t('history.row.worth', { name: offer, amount: worth })
      : worth ? t('history.row.upTo', { amount: worth }) : ''
    line = { text, reward: false, action: t('history.row.actions.continue') }
  } else if (unfinished) {
    state = t('history.row.timedOut')
  } else if (row.category === 'FAILED') {
    state = survey ? t('history.surveyCategories.FAILED') : t('history.row.failed')
  } else if (survey) {
    tone = 'primary'
    state = row.rewardStatus === 'PAID' ? t('history.row.submittedPaid', { amount })
      : row.rewardStatus === 'PENDING' ? t('history.row.submittedPending', { amount }) : t('history.row.submitted')
  } else {
    tone = 'primary'
    const status = prizeStatus(row)
    state = t('history.row.passed')
    if (row.rewardStatus === 'PAID') state = t('history.row.passedPaid', { amount })
    else if (row.rewardStatus === 'PENDING') {
      state = t('history.row.passedPending', { amount })
      tone = 'warning'
    } else if (status && prizeSettled(row)) {
      state = status === 'EXPIRED' ? t('history.row.prizeExpired') : status === 'VOID' ? t('history.row.prizeVoid')
        : t('history.row.prizeTaken')
    } else if (status && row.rewardStatus === 'CASH') {
      line = { text: t('history.row.cash', { amount, code: row.cashCode ?? '' }), reward: true, to: result,
        action: status === 'DISPUTED' ? t('history.row.actions.view') : t('history.row.actions.confirm') }
    } else if (status && row.rewardStatus === 'REDEEM') {
      const worth = t('history.row.worth', { name: prizeNamed(row.prizeName, row.redeemDescription) ?? t('history.row.prize'), amount })
      line = status === 'CLAIMED'
        ? { text: `${worth} · ${t('history.row.withSponsor')}`, reward: true, to: result, action: t('history.row.actions.view') }
        : { text: `${worth} · ${t('history.row.daysLeft', { count: daysLeft(row.redeemExpiresAt, at) })}`, reward: true,
          to: result, action: t('history.row.actions.collect') }
    } else if (status && row.rewardStatus === 'DIGITAL') {
      const worth = t('history.row.worth', { name: prizeNamed(row.prizeName, row.digitalDescription) ?? t('history.row.digitalPrize'), amount })
      const when = status === 'DUE' && row.digitalSendBy
        ? t('history.row.sendBy', { date: dayText(row.digitalSendBy, at, language, t('history.row.today')) })
        : status === 'DELIVERED' ? t('history.row.delivered') : status === 'DISPUTED' ? t('history.row.disputed')
          : status === 'OVERDUE' ? t('history.row.overdue') : ''
      line = { text: when ? `${worth} · ${when}` : worth, reward: true, to: result, action: t('history.row.actions.view') }
    }
  }
  return { badge, state, tone, line, open, to: unfinished ? `/p/${row.publicationId}` : result }
}

/**
 * One attempt (⑥, Q121d): the cover (136 × 77) at the left with a badge in its corner (the score, how many answered,
 * or "survey"); at its right the name in bold, the sponsor and the day, and the state in its colour; all of it one
 * link, to the result (to the start page while unfinished). Under it, when something is left to do, a line in the
 * reward's colour (grey while answering) with a near-black pill: continue answering, collect, confirm, view.
 */
export function HistoryItem({ row, at, onContinue, starting }: { row: HistoryRow; at: string; onContinue: () => void; starting: boolean }) {
  const { t, i18n: { language } } = useTranslation(APP)
  const sponsor = sponsorShown(row)
  if (row.entry === 'VIEW') return <ViewedItem row={row} at={at} />
  const view = answeredRow(row, at, t, language)
  const line = view.line
  const day = dayText(row.submittedAt ?? row.startedAt, at, language, t('history.row.today'))
  const lineInside = line && (
    <>
      <Gift aria-hidden className="size-[18px] shrink-0" />
      {/* Q121d review: a long prize ("雪乡电子门票 1 张 · 值 120 学分 · 已发来") wraps, never cut off. */}
      <span className="min-w-0 flex-1 font-semibold break-words" data-testid="history-line-text">{line.text}</span>
      <span className="bg-foreground text-background flex h-8 shrink-0 items-center rounded-full px-3.5 text-sm font-bold"
        data-testid="history-action">{line.action}</span>
    </>
  )
  const lineClass = cn('flex items-center gap-2 text-left text-sm',
    line?.reward ? 'text-qb-reward-foreground' : 'text-muted-foreground')
  return (
    <li className="border-border flex flex-col gap-2.5 border-b px-3.5 py-3.5" data-testid="history-row"
      data-category={row.category} data-entry="ATTEMPT">
      <Link to={view.to} className="flex gap-3" data-testid="history-open">
        <span className="bg-muted border-qb-outline relative h-(--x-answered-cover-height) w-(--x-answered-cover-width) shrink-0 overflow-hidden rounded-(--x-answered-cover-radius) border"
          data-testid="history-cover">
          {row.cover
            ? <LazyImage fileId={row.cover} variant="w320" alt="" className="absolute inset-0 size-full" />
            : <ThumbBlank avatar={row.sponsorAvatar} name={sponsor || row.name} className="size-14 text-[22px]" />}
          <span className="absolute right-1.5 bottom-1.5 rounded-full bg-black/70 px-2 py-0.5 text-xs font-bold text-white"
            data-testid="history-badge">{view.badge}</span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <span className="line-clamp-2 text-[15px] leading-[1.4] font-bold" data-testid="history-name">{row.name}</span>
          <span className="text-muted-foreground truncate text-[13px]" data-testid="history-meta">
            {sponsor ? `${sponsor} · ${day}` : day}
          </span>
          <span className={cn('text-[13px] font-semibold', TONE[view.tone])} data-testid="history-state"
            data-tone={view.tone}>{view.state}</span>
        </span>
      </Link>
      {line && (line.to
        ? <Link to={line.to} className={lineClass} data-testid="history-line">{lineInside}</Link>
        : (
          <button type="button" className={lineClass} disabled={starting} onClick={onContinue} data-testid="history-line"
            aria-label={`${line.action}: ${row.name}`}>{lineInside}</button>
        ))}
    </li>
  )
}

/**
 * Q127 (⑥v): a video publication watched: its picture with ▶ at the left corner and its length at the right, the
 * title, the sponsor and the day it was watched, and "看过" in grey. One link, to the video (the video mode opens on
 * it; watching it again is not counted). No line under it: nothing is left to do.
 */
function ViewedItem({ row, at }: { row: HistoryRow; at: string }) {
  const { t, i18n: { language } } = useTranslation(APP)
  const sponsor = sponsorShown(row)
  const day = dayText(row.at, at, language, t('history.row.today'))
  const length = videoLength(row.videoDurationSec)
  return (
    <li className="border-border flex flex-col gap-2.5 border-b px-3.5 py-3.5" data-testid="history-row"
      data-category={row.category} data-entry="VIEW">
      <Link to={`/p/${encodeURIComponent(row.publicationId)}`} className="flex gap-3" data-testid="history-open">
        <span className="bg-muted border-qb-outline relative h-(--x-answered-cover-height) w-(--x-answered-cover-width) shrink-0 overflow-hidden rounded-(--x-answered-cover-radius) border"
          data-testid="history-cover">
          {row.cover
            ? <LazyImage fileId={row.cover} variant="w320" alt="" className="absolute inset-0 size-full" />
            : row.video ? <VideoPoster player={row.video} cover={null} frame />
            : <ThumbBlank avatar={row.sponsorAvatar} name={sponsor || row.name} className="size-14 text-[22px]" />}
          <span aria-hidden className="absolute bottom-1.5 left-1.5 flex size-6 items-center justify-center rounded-full bg-black/70 text-white"
            data-testid="history-play">
            <Play className="size-3 fill-current" />
          </span>
          {length && (
            <span className="absolute right-1.5 bottom-1.5 rounded-full bg-black/70 px-2 py-0.5 text-xs font-bold text-white tabular-nums"
              data-testid="history-badge">{length}</span>
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <span className="line-clamp-2 text-[15px] leading-[1.4] font-bold" data-testid="history-name">{row.name}</span>
          <span className="text-muted-foreground truncate text-[13px]" data-testid="history-meta">
            {sponsor ? `${sponsor} · ${day}` : day}
          </span>
          <span className={cn('text-[13px] font-semibold', TONE.muted)} data-testid="history-state"
            data-tone="muted">{t('history.row.viewed')}</span>
        </span>
      </Link>
    </li>
  )
}

/**
 * What became of an attempt's reward, however it is paid: paid or waiting for the sponsor, and where the cash, the
 * prize or the digital prize stands (also the wallet's list of a method's rewards, Q58).
 */
export function RewardLine({ row }: { row: HistoryRow }) {
  const { t, i18n: { language } } = useTranslation(APP)
  const amount = formatKudos(row.reward)
  // Q123e (boards ⑯e ⑯f): a prize says its name and worth first, "试饮装 · 值 100 学分 · 还剩 29 天".
  const prize = row.rewardStatus === 'REDEEM' ? prizeNamed(row.prizeName, row.redeemDescription)
    : row.rewardStatus === 'DIGITAL' ? prizeNamed(row.prizeName, row.digitalDescription) : null
  const at = new Date().toISOString()
  const redeemState = (status: string) => {
    const left = status === 'DUE' ? daysLeft(row.redeemExpiresAt, at) : null
    return left ? t('history.row.daysLeft', { count: left }) : t(`result.redeemState.${status}`)
  }
  const digitalState = (status: string) => status === 'DUE' && row.digitalSendBy
    ? t('history.row.sendBy', { date: dayText(row.digitalSendBy, at, language, t('history.row.today')) })
    : status === 'DELIVERED' ? t('history.row.delivered') : status === 'DISPUTED' ? t('history.row.disputed')
      : status === 'OVERDUE' ? t('history.row.overdue') : ''
  return (
    <>
      {row.rewardStatus === 'PAID' && <span>{t('history.paid', { amount })}</span>}
      {row.rewardStatus === 'PENDING' && (
        <span className="text-warning">{t('history.pending', { amount })}</span>
      )}
      {row.rewardStatus === 'CASH' && row.cashStatus && (
        <span data-testid="history-cash" data-status={row.cashStatus}>
          {t(`history.cash.${row.cashStatus}`, { amount, code: row.cashCode ?? '' })}
        </span>
      )}
      {row.rewardStatus === 'REDEEM' && (
        <span data-testid="history-redeem" data-status={row.redeemStatus ?? ''}>
          {prize
            ? [t('history.row.worth', { name: prize, amount }), redeemState(row.redeemStatus ?? 'DUE')].join(' · ')
            : t(`history.redeem.${row.redeemStatus ?? 'DUE'}`, { amount })}
        </span>
      )}
      {row.rewardStatus === 'DIGITAL' && (
        <span data-testid="history-digital" data-status={row.digitalStatus ?? ''}>
          {prize
            ? [t('history.row.worth', { name: prize, amount }), digitalState(row.digitalStatus ?? 'DUE')].filter(Boolean)
              .join(' · ')
            : t(`history.digital.${row.digitalStatus ?? 'DUE'}`, { amount,
              time: row.digitalSendBy ? formatWhen(row.digitalSendBy) : '' })}
        </span>
      )}
    </>
  )
}

/**
 * The taker's attempts (U-40 – U-42; template `qb.app.history`), newest first: finished (passed or not, score and
 * reward) and unfinished ones; one in progress and in time continues (`QB_ATTEMPT_START` resumes it at the question
 * and answers saved). Q113d-1: the area's tabs "All" and "Not finished" (the former filter, at its own address); Q114
 * C15: "Finished" a tab too (the switch under "All" before: one row of choices, not two); the search opens from the
 * header's button.
 */
export function HistoryPage({ tab }: { tab: 'answered' | 'finished' | 'unfinished' }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const id = useId()
  const [at] = useState(() => new Date().toISOString())
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  // An address with `?search=1` opens the answered list with its search open (kept for links made before ⑨'s change).
  const [searching, setSearching] = useState(() => new URLSearchParams(window.location.search).has('search'))
  const show: Show = tab === 'answered' ? 'all' : tab
  const start = useStartAttempt()
  const history = useInfiniteQuery({
    queryKey: ['qb', 'history', at, q, show, i18n.language],
    queryFn: ({ pageParam }) => readHistory({ at, q, categories: CATEGORIES[show], offset: pageParam,
      limit: HISTORY_PAGE }),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.items.length < HISTORY_PAGE ? undefined : last.offset + HISTORY_PAGE),
  })
  const rows = history.data?.pages.flatMap((page) => page.items) ?? []
  const search = (event: FormEvent) => {
    event.preventDefault()
    setQ(text.trim())
  }
  const searchOpen = searching || !!q
  return (
    <section className="flex flex-col gap-4" aria-labelledby="history-title" data-testid="history">
      <AreaHeader area="history" tab={tab} id="history-title" title={t('frame.areas.history')}
        actions={<AnsweredTools searchOpen={searchOpen} onSearch={() => setSearching(!searchOpen)} />} />
      {searchOpen && (
        <form role="search" onSubmit={search} className="flex gap-2">
          <Label htmlFor={`${id}-q`} className="sr-only">{t('history.search')}</Label>
          <Input id={`${id}-q`} type="search" value={text} maxLength={100} placeholder={t('history.search')} autoFocus
            className="rounded-full" data-testid="history-search" onChange={(event) => setText(event.target.value)} />
          <Button type="submit" variant="outline" size="icon" className="rounded-full" aria-label={t('feed.searchButton')}>
            <Search aria-hidden />
          </Button>
        </form>
      )}
      <p className="text-muted-foreground text-sm empty:hidden" role="status" data-testid="history-continue-busy">
        {start.busy ? t('play.busy') : ''}
      </p>
      {start.isError && (
        <Alert variant="destructive" data-testid="history-continue-error">
          <AlertDescription>{playProblemText(start.error)}</AlertDescription>
        </Alert>
      )}
      {history.isPending ? (
        // Q120a (⑦d): grey rows of the list's shape, not a spinner in the middle.
        <Loading><AnsweredPlaceholder /></Loading>
      ) : history.isError && !history.isFetchNextPageError ? (
        <PageState kind="error" description={problemText(history.error)}
          action={<Button variant="outline" onClick={() => void history.refetch()}>{tQb('retry')}</Button>} />
      ) : rows.length === 0 ? (
        // ⑥b; a search or a tab with nothing as ⑦c (Q121d, Q7): the sentence alone, the way on where there is one.
        q ? <EmptyState title={t('history.row.noResult', { q })} data-testid="history-empty" />
          : (
            <EmptyState data-testid="history-empty"
              title={show === 'finished' ? t('history.row.emptyDone') : show === 'unfinished' ? t('history.row.emptyOpen')
                : t('history.emptyTitle')}
              description={show === 'all' ? t('history.empty') : undefined}
              action={{ label: t('history.findQuiz'), to: '/', testId: 'empty-action' }} />
          )
      ) : (
        <>
          {/* ⑥: rows across the column, a divider under each. */}
          <ul className="-mx-4 -mt-4 flex flex-col" data-testid="history-list">
            {rows.map((row) => (
              <HistoryItem key={row.rowId} row={row} at={at} starting={start.isPending}
                onContinue={() => start.mutate(row.publicationId)} />
            ))}
          </ul>
          {/* Q120a (⑦): the list loads on as it is scrolled. */}
          <LoadMore hasMore={history.hasNextPage} loading={history.isFetchingNextPage} error={history.isFetchNextPageError} cause={history.error}
            onMore={() => void history.fetchNextPage()} />
        </>
      )}
    </section>
  )
}
