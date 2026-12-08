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
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { formatKudos } from '../../qb/kudos'
import { problemText } from '../../qb/problems'
import { playSound } from '../../qb/sound'
import { confirmRedemption, declineRedemption, markCashPaid } from '../../publishing/api'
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
import { prizeText, whenText } from './format'
import { PRIZES_IDS } from './ids'
import './messages'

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
    if (!data || (benefits && provided.isPending)) return '…'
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
          children: t(`prizes.filters.${key}`, { count: count(key) }),
        })
      })}
    </nav>
  )
}

/** The grey placeholder of the rows (boards ⑦c, ⑦d). */
export function RowsPlaceholder({ rows = 3 }: { rows?: number }) {
  return (
    <div className="bg-card divide-border flex flex-col divide-y overflow-hidden rounded-xl border" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-[55%]" />
            <Skeleton className="h-3 w-[40%]" />
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * What waits for the Sponsor (board S15–17, plan §2.1 and §4.1–4.2): one row a prize, the oldest request first. A
 * claim in store is handed over or declined; cash is marked paid; a digital prize whose pool ran dry gets codes; one
 * disputed with the platform says so. A claim past its time to confirm waits on no page (S-5): the reads leave it out.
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
      {filter === 'waiting' && <Lapsed />}
    </div>
  )
}

/**
 * S-5: the counter claims that were not confirmed within their 10 minutes and went back to the Taker, as one grey line
 * under the list (they wait on no page, so no row). Shares the chips' read.
 */
function Lapsed() {
  const { t } = useTranslation(SPONSOR)
  const counts = useQuery({ queryKey: PRIZE_COUNTS_QUERY, queryFn: () => readPrizeCounts(), staleTime: 30_000 })
  const lapsed = counts.data?.lapsed ?? 0
  if (lapsed === 0) return null
  return (
    <p className="text-muted-foreground px-1 text-sm" data-testid={PRIZES_IDS.lapsed}>
      {t('prizes.lapsed', { count: lapsed })}
    </p>
  )
}

/** A row of the queue: the initial, "who · prize", "publication · 合格 N 分", the kind and time, the buttons. */
function PrizeRow({ row, now }: { row: QueueRow; now: number }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  const who = row.takerName ?? t('prizes.taker')
  const from = row.passed && row.score !== null
    ? t('prizes.from', { publication: row.publicationName, score: row.score.toLocaleString(lang) })
    : row.publicationName
  const time = row.requestedAt
    ? t(row.kind === 'STORE' ? 'prizes.requested' : 'prizes.won',
      { time: whenText(row.requestedAt, new Date(now), lang, t) })
    : ''
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-2.5 px-5 py-4" data-testid={PRIZES_IDS.row}
      data-kind={row.kind} data-id={row.itemId} data-status={row.status} data-disputed={row.disputed} data-provided={row.provided || undefined}>
      <Avatar className="size-10 shrink-0">
        <AvatarFallback aria-hidden className="bg-qb-desk-avatar text-qb-desk-avatar-foreground font-bold">
          {initialOf(row.takerName)}
        </AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-0.5">
        <span className="font-bold break-words">{who} · {prizeText(row.kind, row.description, row.amount, t)}</span>
        <span className="text-muted-foreground text-sm break-words">{from}</span>
        {row.disputed && row.disputeNote && (
          <span className="text-sm break-words" data-testid={PRIZES_IDS.disputeNote}>
            {t('prizes.disputeNote', { note: row.disputeNote })}
          </span>
        )}
      </div>
      <span className="flex flex-[0_0_120px] flex-col gap-0.5">
        <span className="text-sm font-bold">
          {row.disputed ? `${t(`prizes.kind.${row.kind}`)} · ${t('prizes.disputed')}` : t(`prizes.kind.${row.kind}`)}
        </span>
        <span className="text-muted-foreground text-[13px]">{time}</span>
      </span>
      <RowActions row={row} />
    </li>
  )
}

function RowActions({ row }: { row: QueueRow }) {
  const { t } = useTranslation(SPONSOR)
  if (row.kind === 'STORE') {
    return <StoreActions redemptionId={row.itemId} taker={row.takerName ?? t('prizes.taker')} />
  }
  if (row.kind === 'CASH') return <CashAction row={row} />
  if (row.disputed) {
    return <span className="text-muted-foreground text-sm" data-testid={PRIZES_IDS.platform}>{t('prizes.platform')}</span>
  }
  return <CodesAction row={row} />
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
      <Button className="bg-foreground text-background hover:bg-foreground/90 h-10 rounded-full font-bold"
        disabled={answer.isPending} aria-busy={answer.isPending || undefined} data-testid={PRIZES_IDS.handed}
        onClick={() => answer.mutate(true)}>
        {t('prizes.handed')}
      </Button>
    </span>
  )
}

/** "已付…": the Sponsor handed over the cash (`QB_CASH_REWARD_MARK_PAID`), with a note for the record (plan §4.1). */
function CashAction({ row }: { row: QueueRow }) {
  const { t } = useTranslation(SPONSOR)
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" className="h-10 rounded-full" data-testid={PRIZES_IDS.paid} onClick={() => setOpen(true)}>
        {t('prizes.paid')}
      </Button>
      {open && <MarkPaidDialog row={row} onClose={() => setOpen(false)} />}
    </>
  )
}

function MarkPaidDialog({ row, onClose }: { row: QueueRow; onClose: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const queryClient = useQueryClient()
  const [note, setNote] = useState('')
  const mark = useMutation({
    mutationFn: () => markCashPaid(row.itemId, note),
    onSuccess: async () => {
      notify.success(t('prizes.done.how.PAID'))
      playSound('success')
      await refreshPrizes(queryClient)
      onClose()
    },
  })
  const taker = row.takerName ?? t('prizes.taker')
  return (
    <Dialog open onOpenChange={(open) => {
      if (!open && !mark.isPending) onClose()
    }}>
      <DialogContent data-testid="prize-paid-dialog">
        <form noValidate className="flex flex-col gap-4" onSubmit={(event: FormEvent) => {
          event.preventDefault()
          if (!mark.isPending) mark.mutate()
        }}>
          <DialogHeader>
            <DialogTitle>{`${taker} · ${t('prizes.cash', { amount: formatKudos(row.amount) })}`}</DialogTitle>
            <DialogDescription>
              {t('publishing.cash.markText', { amount: formatKudos(row.amount), taker })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-note`}>{t('publishing.cash.note')}</Label>
            <Input id={`${id}-note`} value={note} maxLength={200} autoComplete="off" data-testid="prize-paid-note"
              aria-describedby={`${id}-note-hint`} onChange={(event) => setNote(event.target.value)} />
            <p id={`${id}-note-hint`} className="text-muted-foreground text-sm">{t('publishing.cash.noteHint')}</p>
          </div>
          {mark.isError && <p className="text-destructive text-sm" role="alert">{problemText(mark.error)}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={mark.isPending} onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={mark.isPending} aria-busy={mark.isPending || undefined}
              data-testid="prize-paid-confirm">
              {t('publishing.cash.mark')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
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
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl" data-testid="prize-codes-dialog">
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
