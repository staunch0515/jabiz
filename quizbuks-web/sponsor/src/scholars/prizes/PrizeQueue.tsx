import {
  Avatar,
  AvatarFallback,
  Button,
  cn,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  notify,
  Skeleton,
  Textarea,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { initialBackground } from '../../qb/avatarColour'
import { SPONSOR } from '../../messages'
import { formatKudos } from '../../qb/kudos'
import { problemText } from '../../qb/problems'
import { playSound } from '../../qb/sound'
import { confirmRedemption, declineRedemption, markCashPaid, sendDigitalPrize } from '../../publishing/api'
import { DigitalPoolSection } from '../../publishing/DigitalPool'
import { spaLink } from '../../shell/links'
import { prizesPath, type PrizesFilter } from '../../shell/paths'
import { useShellState } from '../../shell/context'
import { initialOf } from '../../shell/SponsorMenu'
import { PRIZE_COUNTS_QUERY, readPrizeCounts } from '../badges'
import {
  byTime,
  PRIZE_QUEUE_QUERY,
  PRIZE_STOCK_QUERY,
  PRIZES_DONE_QUERY,
  PROVIDED_CLAIMS_QUERY,
  readPrizeQueue,
  readProvidedClaimCount,
  readProvidedClaims,
  type QueueRow,
} from './api'
import { shortDate } from '../../rows/RowList'
import { prizeText, whenText } from './format'
import { PRIZES_IDS } from './ids'
import './messages'
import { InfoTip, tipFreeAutoFocus, WithTip } from '../../infotip/InfoTip'

/** How often the queue is read while the page is open: a claim at the counter shows within seconds. */
export const POLL_EVERY = 5_000
const FILTERS: readonly PrizesFilter[] = ['waiting', 'cash', 'digital', 'disputes']

/** After an action: the queue, what was done, the prizes left and the tab's count follow at once. */
export function refreshPrizes(queryClient: QueryClient) {
  return Promise.all([PRIZE_QUEUE_QUERY, PRIZES_DONE_QUERY, PRIZE_STOCK_QUERY, PRIZE_COUNTS_QUERY,
    PROVIDED_CLAIMS_QUERY, ['qb', 'redemptions'] as const].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
}

/** The filters (board S15–17): "等你处理 N · 现金待付 N · 电子待发 N · 有争议 N", each an address of its own. */
function Filters({ current }: { current: PrizesFilter }) {
  const { t } = useTranslation(SPONSOR)
  const { benefits } = useShellState()
  const counts = useQuery({ queryKey: PRIZE_COUNTS_QUERY, queryFn: () => readPrizeCounts(), staleTime: 30_000,
    refetchInterval: POLL_EVERY, refetchIntervalInBackground: false })
  // Q89b-1: the claims of provided benefits wait too (not in the counts' template).
  const provided = useQuery({ queryKey: PROVIDED_CLAIMS_QUERY, queryFn: () => readProvidedClaimCount(), enabled: benefits,
    staleTime: 30_000, refetchInterval: POLL_EVERY, refetchIntervalInBackground: false })
  const count = (key: PrizesFilter) => {
    const data = counts.data
    if (!data || (benefits && provided.isPending)) return null
    return String(key === 'waiting' ? data.waiting + (benefits ? provided.data ?? 0 : 0) : key === 'cash' ? data.cash : key === 'digital' ? data.digital
      : data.disputes)
  }
  return (
    <nav aria-label={t('prizes.queueLabel')} className="flex flex-wrap items-center gap-2">
      {FILTERS.map((key) => {
        const on = key === current
        return spaLink(prizesPath(key), {
          key,
          'aria-current': on ? 'page' : undefined,
          'data-testid': PRIZES_IDS.filter(key),
          className: cn('focus-visible:ring-ring flex h-9 items-center rounded-full border px-3.5 text-sm font-bold',
            'outline-none focus-visible:ring-2',
            on ? 'bg-foreground text-background border-foreground' : 'bg-card text-foreground hover:bg-accent/40'),
          children: <FilterLabel text={t(`prizes.filters.${key}`, { count: COUNT_MARK })} count={count(key)} />,
        })
      })}
    </nav>
  )
}

/** Where the number goes in a filter's label (the messages put it by the language's order). */
const COUNT_MARK = '\u2063#\u2063'

/**
 * A filter's label with its number in a slot of its own, two digits wide from the start: a grey bar while it is read
 * (2026-12-20: 「…」 gave way to 「0」 and every filter after it moved).
 */
function FilterLabel({ text, count }: { text: string; count: string | null }) {
  const [before, after = ''] = text.split(COUNT_MARK)
  return (
    <>
      {before}
      <span className="inline-flex h-5 min-w-[2ch] items-center justify-center tabular-nums">
        {count ?? <Skeleton aria-hidden className="h-3 w-[2ch]" />}
      </span>
      {after}
    </>
  )
}

/** The grey placeholder of the rows (boards ⑦c, ⑦d). */
export function RowsPlaceholder({ rows = 1 }: { rows?: number }) {
  // A line each, as tall as the "none" line in the same card (2026-12-20: three grey rows gave way to one line and
  // everything under them rose); rows that come grow the card downwards.
  return (
    <div className="bg-card divide-border flex flex-col divide-y overflow-hidden rounded-xl border" aria-hidden
      data-testid="rows-placeholder">
      {Array.from({ length: rows }, (_, i) => <PlaceholderLine key={i} />)}
    </div>
  )
}

/** One grey line between the rows' paddings, the height of a line of the card's text. */
export function PlaceholderLine() {
  return (
    <div className="px-5 py-4" data-testid="row-placeholder">
      <span className="flex h-6 items-center"><Skeleton className="h-4 w-[55%]" /></span>
    </div>
  )
}

/**
 * What waits for the Sponsor (board S15–17, plan §2.1 and §4.1–4.2): one row a prize, the oldest request first. A
 * claim in store is handed over or declined; cash is marked paid; a digital prize whose pool ran dry gets codes; one
 * disputed with the platform says so. A claim past its time to confirm waits on no page (S-5): the reads leave it out,
 * so the 「已过期」 state below is no longer reached (kept until the requester decides whether it goes).
 */
export function PrizeQueue({ filter }: { filter: PrizesFilter }) {
  const { t } = useTranslation(SPONSOR)
  const { benefits } = useShellState()
  const own = useQuery({ queryKey: [...PRIZE_QUEUE_QUERY, filter], queryFn: () => readPrizeQueue(filter),
    refetchInterval: POLL_EVERY, refetchIntervalInBackground: false })
  // Q89b-1: the claims of other Sponsors' benefits the Sponsor hands over are store claims waiting like the rest.
  const withProvided = benefits && filter === 'waiting'
  const provided = useQuery({ queryKey: [...PROVIDED_CLAIMS_QUERY, 'list'], queryFn: () => readProvidedClaims(),
    enabled: withProvided, refetchInterval: POLL_EVERY, refetchIntervalInBackground: false })
  const queue = withProvided && !own.isError && !own.isPending ? provided.isError ? provided
    : provided.isPending ? provided
      : { ...own, data: [...own.data, ...provided.data].sort((a, b) => byTime(a.requestedAt, b.requestedAt)) }
    : own
  // The time is the reading's, so the rows are pure in the render and move with each poll.
  const now = Math.max(own.dataUpdatedAt, withProvided ? provided.dataUpdatedAt : 0)
  return (
    <div className="flex flex-col gap-3">
      <Filters current={filter} />
      {queue.isError ? (
        <div role="status" className="bg-card flex items-center gap-3.5 rounded-xl border px-5 py-4">
          <span className="text-muted-foreground flex-1">{problemText(queue.error) || t('prizes.failed')}</span>
          <Button variant="outline" onClick={() => void queue.refetch()}>{t('prizes.retry')}</Button>
        </div>
      ) : queue.isPending ? <RowsPlaceholder /> : queue.data.length === 0 ? (
        <p className="bg-card text-muted-foreground rounded-xl border px-5 py-4" data-testid={PRIZES_IDS.queueEmpty}>
          {t(`prizes.empty.${filter}`)}
        </p>
      ) : (
        <ul className="bg-card divide-border flex flex-col divide-y overflow-hidden rounded-xl border"
          data-testid={PRIZES_IDS.queue}>
          {queue.data.map((row) => <PrizeRow key={`${row.kind}-${row.itemId}`} row={row} now={now} />)}
        </ul>
      )}
    </div>
  )
}

/** What a row's form is: none, or the inline panel under it (board S15–17b). */
type Panel = 'paid' | 'send' | null

/** Whether the time on the row has passed: a claim's to confirm, or the Sponsor's to pay or send (「已过期」). */
function pastDeadline(row: QueueRow, now: number): boolean {
  return row.deadline !== null && new Date(row.deadline).getTime() <= now
}

/** The day the Taker has until to confirm, were the Sponsor to mark it paid or send it now. */
function confirmDay(row: QueueRow, now: number, lang: string): string | null {
  if (row.confirmDays == null) return null
  return shortDate(new Date(now + row.confirmDays * 86_400_000), lang)
}

/** What the queue's row names: the cash, a digital prize with its worth (「茶会线上课 1 节（值 120 学分）」), a store prize. */
function queuePrizeText(row: QueueRow, t: TFunction, lang: string): string {
  if (row.kind !== 'DIGITAL') return prizeText(row.kind, row.description, row.amount, t, lang)
  return t('prizes.digitalWorth', { prize: (row.description ?? '').split('\n')[0], amount: formatKudos(row.amount) })
}

/**
 * A row of the queue: the initial, "who · prize", "publication · 合格 N 分", the kind and time, the buttons. Cash and a
 * digital prize the Sponsor sends open their form under the row (board S15–17b), the row then on the page's ground.
 */
function PrizeRow({ row, now }: { row: QueueRow; now: number }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  const [panel, setPanel] = useState<Panel>(null)
  const who = row.takerName ?? t('prizes.taker')
  const expired = row.kind === 'STORE' && pastDeadline(row, now)
  const late = row.kind !== 'STORE' && !row.disputed && row.status === 'DUE' && pastDeadline(row, now)
  const cashDispute = row.kind === 'CASH' && row.disputed
  const from = cashDispute
    ? row.markedPaidAt
      ? t('prizes.cashDisputeMarked', { note: row.disputeNote ?? '', date: shortDate(new Date(row.markedPaidAt), lang) })
      : t('prizes.cashDispute', { note: row.disputeNote ?? '' })
    : [row.passed && row.score !== null
      ? t('prizes.from', { publication: row.publicationName, score: row.score.toLocaleString(lang) })
      : row.publicationName,
    // Walk B S15-4: the code stays whole at 390 (「C-DE488BA3」 broke at its hyphen).
    row.kind === 'CASH' && row.cashCode
      ? <span key="code" className="whitespace-nowrap">{t('prizes.cashCode', { code: row.cashCode })}</span> : null]
      .filter(Boolean).flatMap((part, i) => (i === 0 ? [part] : [' · ', part]))
  const time = row.kind === 'STORE'
    ? row.requestedAt ? t('prizes.requested', { time: whenText(row.requestedAt, new Date(now), lang, t) }) : ''
    : cashDispute
      ? row.disputedAt ? t('prizes.raised', { date: shortDate(new Date(row.disputedAt), lang) }) : ''
      : row.disputed || row.status !== 'DUE' || !row.deadline
        ? row.requestedAt ? t('prizes.won', { time: whenText(row.requestedAt, new Date(now), lang, t) }) : ''
        : t(late ? 'prizes.lateBy' : row.kind === 'CASH' ? 'prizes.payBy' : 'prizes.sendBy',
          { date: shortDate(new Date(row.deadline), lang) })
  const kind = row.kind === 'DIGITAL' && row.delivery === 'SPONSOR_SENT' && !row.disputed ? t('prizes.kindSponsorSent')
    : row.disputed && !cashDispute ? `${t(`prizes.kind.${row.kind}`)} · ${t('prizes.disputed')}`
      : t(`prizes.kind.${row.kind}`)
  return (
    <li className={cn('flex flex-col', panel && 'bg-background')} data-testid={PRIZES_IDS.row}
      data-kind={row.kind} data-id={row.itemId} data-status={row.status} data-disputed={row.disputed}
      data-expired={expired} data-late={late || undefined} data-delivery={row.delivery ?? undefined}
      data-provided={row.provided || undefined}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 px-5 py-4">
        <Avatar className="size-10 shrink-0">
          {/* Board S15: each Taker in a deep tone of their own (qb/avatarColour), not the Sponsor's colour. */}
          <AvatarFallback aria-hidden className={cn(initialBackground(row.takerName), 'text-qb-avatar-foreground font-bold')}>
            {initialOf(row.takerName)}
          </AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-0.5">
          <span className="font-bold break-words">{who} · {queuePrizeText(row, t, lang)}</span>
          <span className={cn('text-sm break-words', cashDispute ? 'text-warning' : 'text-muted-foreground')}
            data-testid={cashDispute ? PRIZES_IDS.disputeNote : 'prize-from'}>{from}</span>
          {row.disputed && !cashDispute && row.disputeNote && (
            <span className="text-sm break-words" data-testid={PRIZES_IDS.disputeNote}>
              {t('prizes.disputeNote', { note: row.disputeNote })}
            </span>
          )}
        </div>
        <span className="flex flex-[0_0_120px] flex-col gap-0.5">
          <span className="text-sm font-bold" data-testid="prize-kind">{kind}</span>
          <span className={cn('text-[13px]', late ? 'text-warning' : 'text-muted-foreground')}
            data-testid="prize-when">{time}</span>
        </span>
        <RowActions row={row} expired={expired} panel={panel} onPanel={setPanel} />
      </div>
      {panel === 'paid' && <MarkPaidPanel row={row} now={now} onClose={() => setPanel(null)} />}
      {panel === 'send' && <SendPanel row={row} now={now} onClose={() => setPanel(null)} />}
    </li>
  )
}

/** The button that opens a row's form: outlined while closed, filled while its form is open (board S15–17b). */
function PanelToggle({ open, label, testId, onClick }: { open: boolean; label: string; testId: string;
  onClick: () => void }) {
  return (
    <Button variant="outline" aria-expanded={open} data-testid={testId} onClick={onClick}
      className={cn('border-foreground h-10 rounded-full px-4 font-bold',
        open && 'bg-foreground text-background hover:bg-foreground/90 hover:text-background dark:bg-foreground dark:hover:bg-foreground/90')}>
      {label}
    </Button>
  )
}

function RowActions({ row, expired, panel, onPanel }: { row: QueueRow; expired: boolean; panel: Panel;
  onPanel: (panel: Panel) => void }) {
  const { t } = useTranslation(SPONSOR)
  if (row.kind === 'STORE') {
    if (expired) {
      return (
        <span className="text-muted-foreground text-sm" data-testid={PRIZES_IDS.expired}>
          {t('prizes.expired')}
        </span>
      )
    }
    return <StoreActions redemptionId={row.itemId} taker={row.takerName ?? t('prizes.taker')} />
  }
  if (row.kind === 'CASH') {
    // Marked paid and not confirmed in time: the Taker's to confirm or dispute, nothing to mark again yet.
    if (row.status !== 'DUE' && row.status !== 'DISPUTED') {
      return <span className="text-muted-foreground text-sm" data-testid={PRIZES_IDS.awaitTaker}>{t('prizes.awaitTaker')}</span>
    }
    return <PanelToggle open={panel === 'paid'} testId={PRIZES_IDS.paid}
      label={t(row.disputed ? 'prizes.paidAgain' : 'prizes.paid')} onClick={() => onPanel(panel === 'paid' ? null : 'paid')} />
  }
  if (row.disputed) {
    return <span className="text-muted-foreground text-sm" data-testid={PRIZES_IDS.platform}>{t('prizes.platform')}</span>
  }
  const send = <PanelToggle open={panel === 'send'} testId={PRIZES_IDS.send} label={t('prizes.send')}
    onClick={() => onPanel(panel === 'send' ? null : 'send')} />
  // A pool that ran dry: codes for the winners to come, and this winner's prize sent by hand.
  return row.delivery === 'POOL' ? <span className="flex flex-wrap gap-2"><CodesAction row={row} />{send}</span> : send
}

/** "拒绝…" (asks first) and "已交给学者": `QB_REDEMPTION_DECLINE` / `QB_REDEMPTION_CONFIRM`. */
function StoreActions({ redemptionId, taker }: { redemptionId: string; taker: string }) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const answer = useMutation({
    mutationFn: (confirm: boolean) => confirm ? confirmRedemption(redemptionId) : declineRedemption(redemptionId),
    onSuccess: async (_output, confirm) => {
      notify.success(t(confirm ? 'prizes.handedDone' : 'prizes.declined'))
      if (confirm) playSound('reward')
      await refreshPrizes(queryClient)
    },
    onError: async (error) => {
      notify.error(problemText(error))
      await refreshPrizes(queryClient)
    },
  })
  return (
    <span className="flex flex-wrap gap-2">
      <ConfirmDialog title={t('prizes.declineTitle')} description={t('prizes.declineText', { taker })}
        confirmLabel={t('prizes.declineConfirm')} cancelLabel={t('common.cancel')} destructive
        onConfirm={() => answer.mutateAsync(false)}
        trigger={<Button variant="outline" className="h-10 rounded-full" disabled={answer.isPending}
          data-testid={PRIZES_IDS.decline}>{t('prizes.decline')}</Button>} />
      <Button className="h-10 rounded-full font-bold"
        disabled={answer.isPending} aria-busy={answer.isPending || undefined} data-testid={PRIZES_IDS.handed}
        onClick={() => answer.mutate(true)}>
        {t('prizes.handed')}
      </Button>
    </span>
  )
}

/** The form under a row (board S15–17b): white, indented to the text, its fields, then the line and the buttons. */
function PanelForm({ label, onSubmit, children, testId }: { label: string; onSubmit: () => void; children: ReactNode;
  testId: string }) {
  return (
    <form noValidate aria-label={label} data-testid={testId}
      className="bg-card mx-5 mb-4 flex flex-col gap-2.5 rounded-xl border px-4 py-3.5 sm:ml-20"
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        onSubmit()
      }}>
      {children}
    </form>
  )
}

function PanelFooter({ line, kind, submit, pending, onCancel, submitTestId }: { line: string; kind: 'cash' | 'digital'
  submit: string; pending: boolean; onCancel: () => void; submitTestId: string }) {
  const { t } = useTranslation(SPONSOR)
  // Board S15 (8199): what follows the button behind an ⓘ after it: the line, this kind's three steps of the right
  // column's card 「标了以后」 (gone) and the overdue sentence, as one bubble with no heading.
  return (
    <div className="flex flex-wrap items-center justify-end gap-2.5">
      <Button type="button" variant="outline" className="h-[38px] rounded-full font-bold" disabled={pending}
        onClick={onCancel}>
        {t('common.cancel')}
      </Button>
      <Button type="submit" className="h-[38px] rounded-full font-bold" disabled={pending}
        aria-busy={pending || undefined} data-testid={submitTestId}>
        {submit}
      </Button>
      <InfoTip label={submit} testId="prize-panel-line">
        {line}
        <ol className="mt-1.5 list-decimal ps-4">
          {[1, 2, 3].map((n) => <li key={n}>{t(`prizes.howTo.${kind}${n}`)}</li>)}
        </ol>
        <span className="mt-1 block">{t('prizes.howTo.late')}</span>
      </InfoTip>
    </div>
  )
}

/**
 * 「标为已付…」 opened (board S15–17b): the note the Taker sees, then 「标为已付」 (`QB_CASH_REWARD_MARK_PAID`); the line
 * says when the Taker confirms by and that the platform does not handle cash disputes (F-S1).
 */
function MarkPaidPanel({ row, now, onClose }: { row: QueueRow; now: number; onClose: () => void }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const id = useId()
  const queryClient = useQueryClient()
  const [note, setNote] = useState('')
  const mark = useMutation({
    mutationFn: () => markCashPaid(row.itemId, note),
    onSuccess: async () => {
      notify.success(t('prizes.paidDone'))
      playSound('success')
      onClose()
      await refreshPrizes(queryClient)
    },
  })
  const taker = row.takerName ?? t('prizes.taker')
  const date = confirmDay(row, now, i18n.language)
  return (
    <PanelForm label={t('prizes.paid')} testId="prize-paid-panel" onSubmit={() => {
      if (!mark.isPending) mark.mutate()
    }}>
      <div className="flex flex-col gap-1.5">
        {/* Decision 6 (12-16): the bracket 「（可不写，学者看得到）」 and the hint behind one ⓘ after 「附注」. */}
        <WithTip label={t('prizes.note')} testId="prize-paid-note-hint"
          tip={<>{t('prizes.noteSeen')}{t('prizes.noteHint')}</>}>
          <Label htmlFor={`${id}-note`} className="text-sm font-bold">{t('prizes.note')}</Label>
        </WithTip>
        <Input id={`${id}-note`} value={note} maxLength={200} autoComplete="off" data-testid="prize-paid-note"
          className="h-10" onChange={(event) => setNote(event.target.value)} />
      </div>
      {mark.isError && <p className="text-destructive text-sm" role="alert">{problemText(mark.error)}</p>}
      <PanelFooter kind="cash" line={date ? t('prizes.paidLine', { taker, date }) : t('prizes.paidLineNoDate', { taker })}
        submit={t('prizes.paidConfirm')} pending={mark.isPending} onCancel={onClose} submitTestId="prize-paid-confirm" />
    </PanelForm>
  )
}

/**
 * 「发送…」 opened (board S15–17b): the prize's content (sealed on the server; only its last four characters stay for
 * the Sponsor) and a note, then 「发送给 <学者>」 (`QB_DIGITAL_PRIZE_SEND`).
 */
function SendPanel({ row, now, onClose }: { row: QueueRow; now: number; onClose: () => void }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const id = useId()
  const queryClient = useQueryClient()
  const [content, setContent] = useState('')
  const [note, setNote] = useState('')
  const [missing, setMissing] = useState(false)
  const send = useMutation({
    mutationFn: () => sendDigitalPrize(row.itemId, content, note),
    onSuccess: async () => {
      notify.success(t('prizes.sentDone'))
      playSound('success')
      onClose()
      await refreshPrizes(queryClient)
    },
  })
  const taker = row.takerName ?? t('prizes.taker')
  const date = confirmDay(row, now, i18n.language)
  return (
    <PanelForm label={t('prizes.send')} testId="prize-send-panel" onSubmit={() => {
      if (send.isPending) return
      if (!content.trim()) {
        setMissing(true)
        return
      }
      send.mutate()
    }}>
      <div className="flex flex-col gap-1.5">
        <WithTip label={t('prizes.content')} tip={t('prizes.contentHint')} testId="prize-send-content-hint">
          <Label htmlFor={`${id}-content`} className="text-sm font-bold">{t('prizes.content')}</Label>
        </WithTip>
        <Textarea id={`${id}-content`} value={content} rows={3} maxLength={500} autoComplete="off" spellCheck={false}
          data-testid="prize-send-content" aria-invalid={missing || undefined}
          aria-describedby={missing ? `${id}-content-missing` : undefined}
          className="text-[15px] leading-relaxed"
          onChange={(event) => {
            setContent(event.target.value)
            if (event.target.value.trim()) setMissing(false)
          }} />
        {missing && (
          <p id={`${id}-content-missing`} className="text-destructive text-sm" role="alert">{t('prizes.contentMissing')}</p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <WithTip label={t('prizes.note')} tip={t('prizes.noteOptional')} testId="prize-send-note-hint">
          <Label htmlFor={`${id}-note`} className="text-sm font-bold">{t('prizes.note')}</Label>
        </WithTip>
        <Input id={`${id}-note`} value={note} maxLength={200} autoComplete="off" data-testid="prize-send-note"
          className="h-10" placeholder={t('prizes.sendNotePlaceholder')} onChange={(event) => setNote(event.target.value)} />
      </div>
      {send.isError && <p className="text-destructive text-sm" role="alert">{problemText(send.error)}</p>}
      <PanelFooter kind="digital" line={date ? t('prizes.sendLine', { taker, date }) : t('prizes.sendLineNoDate', { taker })}
        submit={t('prizes.sendTo', { taker })} pending={send.isPending} onCancel={onClose}
        submitTestId="prize-send-confirm" />
    </PanelForm>
  )
}

/** "补充兑换码…": the publication's code pool, to load codes into (plan §4.2). */
function CodesAction({ row }: { row: QueueRow }) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" className="h-10 rounded-full" data-testid={PRIZES_IDS.codes} onClick={() => setOpen(true)}>
        {t('prizes.codes')}
      </Button>
      <Dialog open={open} onOpenChange={(next) => {
        setOpen(next)
        if (!next) void refreshPrizes(queryClient)
      }}>
        <DialogContent onOpenAutoFocus={tipFreeAutoFocus} className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl" data-testid="prize-codes-dialog">
          <DialogHeader>
            <DialogTitle>{t('prizes.codesTitle', { publication: row.publicationName })}</DialogTitle>
            <DialogDescription>{t('prizes.codesText')}</DialogDescription>
          </DialogHeader>
          {/* A publication with winners waiting runs (or ended): taking codes back stays on its own page. */}
          {open && <DigitalPoolSection publicationId={row.publicationId} status="LIVE" />}
          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setOpen(false)
              void refreshPrizes(queryClient)
            }}>{t('prizes.close')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
