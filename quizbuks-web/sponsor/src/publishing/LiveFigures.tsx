import { Button, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { ANALYTICS_QUERY, percent, readOverview, readQuestions } from '../analytics/api'
import { useTrend } from '../analytics/hooks'
import { SPONSOR } from '../messages'
import { QB } from '../qb/messages'
import { useWhenLabel } from '../rows/PublicationRow'
import { shortDate, shortTime } from '../rows/RowList'
import { whenOf } from '../rows/when'
import { formatKudos, kudosName } from '../qb/kudos'
import { publicationPrizesQuery, readPublicationPrizes, type Publication } from './api'
import './messages'

/** How often the live figures are read again (the analytics job counts every few minutes). */
const LIVE_REFRESH_MS = 60_000

function Figure({ value, label, sub, subComing, testId }: { value: string | undefined; label: ReactNode; sub?: string
  /**
   * It will have a second line once read, worded like this: held unseen with a grey bar over it meanwhile, so it wraps
   * as the real one will (2026-12-20: the row grew when it came).
   */
  subComing?: string
  testId: string }) {
  return (
    <div className="flex flex-col gap-0.5" data-testid={testId}>
      {value === undefined ? <Skeleton className="h-8 w-16" />
        // Breaks only at spaces: 「今天 20:00 截止」 never leaves 「止」 alone on a line at 390 (S12).
        : <span className="text-2xl font-semibold break-keep tabular-nums" data-testid={`${testId}-value`}>{value}</span>}
      <span className="text-sm">{label}</span>
      {sub ? <span className="text-muted-foreground text-xs">{sub}</span>
        : subComing && value === undefined && (
          <span className="relative text-xs" aria-hidden>
            <span className="invisible">{subComing}</span>
            <span className="absolute inset-x-0 top-0 flex h-4 items-center"><Skeleton className="h-3 w-20 max-w-full" /></span>
          </span>
        )}
    </div>
  )
}

/** A day of the chart as the board writes it, month and day without a leading zero ("2026-12-02" → "12/2", S12). */
export function dayLabel(day: string): string {
  const [, month, date] = day.split('-')
  return `${Number(month)}/${Number(date)}`
}

/**
 * P15 (S12 「已送出」): the prizes won (one per pass) split into handed over, not yet claimed and claims waiting for the
 * sponsor, in that order, the ones that are not zero only; the parts add up to the prizes won.
 */
export function claimParts(won: number, counts: { collected: number; waiting: number }):
  ['collected' | 'unclaimed' | 'waiting', number][] {
  const unclaimed = Math.max(0, won - counts.collected - counts.waiting)
  return ([['collected', counts.collected], ['unclaimed', unclaimed], ['waiting', counts.waiting]] as
    ['collected' | 'unclaimed' | 'waiting', number][]).filter(([, count]) => count > 0)
}

/** How long a running publication has left: minutes under an hour, hours under a day, otherwise days. */
export function timeLeft(publication: Pick<Publication, 'status' | 'endAt'>, now: Date):
  { unit: 'minutes' | 'hours' | 'days'; count: number } | null {
  const running = publication.status === 'LIVE' || publication.status === 'PAUSED' || publication.status === 'FUNDS_SHORT'
  if (!running || !publication.endAt) return null
  const ms = new Date(publication.endAt).getTime() - now.getTime()
  if (ms <= 0) return null
  const minutes = Math.max(1, Math.floor(ms / 60_000))
  if (minutes < 60) return { unit: 'minutes', count: minutes }
  // P15: whole hours, as the start page Takers see (App ②, `qb/view/startPage.ts`) and its picture on the right
  // count them: 5 h 53 min left is 「5 小时」 in both, never 「6 小时」 beside 「还剩 5 小时」. Never 「0 天」 (S-4).
  if (ms < 86_400_000) return { unit: 'hours', count: Math.floor(ms / 3_600_000) }
  return { unit: 'days', count: Math.floor(ms / 86_400_000) }
}

/**
 * The live figures of a submitted publication (Q119c, S12): how many answered (and saw it), passed (and the rate),
 * the prizes given of the most, and when it ends; the Takers answering each of the last seven days; and the three
 * questions answered right the least (only those over the minimum group, as the analytics show them).
 */
/**
 * Q119p, P28 (S12-3): when the live figures were read (「14:00 更新」), at the 实况 card's top right; the same query as
 * the figures, so it follows each reading.
 */
export function LiveUpdated({ publicationId: id }: { publicationId: string }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const overview = useQuery({ queryKey: [...ANALYTICS_QUERY, 'overview', id], queryFn: () => readOverview(id),
    refetchInterval: LIVE_REFRESH_MS })
  // A grey bar of its size until the figures are first read (2026-12-20: it appeared beside the title).
  if (overview.dataUpdatedAt <= 0) {
    return (
      <span className="relative text-xs font-normal tabular-nums" aria-hidden data-testid="live-updated">
        <span className="invisible">{t('publishing.live.updated', { time: shortTime(new Date(2000, 0, 1, 12, 0), i18n.language) })}</span>
        <span className="absolute inset-0 flex items-center"><Skeleton className="h-3 w-full" /></span>
      </span>
    )
  }
  return (
    // Figures of one width: the time read each minute never moves the words beside it.
    <span className="text-muted-foreground text-xs font-normal tabular-nums" data-testid="live-updated">
      {t('publishing.live.updated', { time: shortTime(new Date(overview.dataUpdatedAt), i18n.language) })}
    </span>
  )
}

export function LiveFigures({ publication, now: opened }: { publication: Publication; now: Date }) {
  // The time left follows the clock, read again as often as the figures are.
  const [now, setNow] = useState(opened)
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), LIVE_REFRESH_MS)
    return () => clearInterval(timer)
  }, [])
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const whenLabel = useWhenLabel()
  const lang = i18n.language
  const id = publication.publicationId
  const overview = useQuery({ queryKey: [...ANALYTICS_QUERY, 'overview', id], queryFn: () => readOverview(id),
    refetchInterval: LIVE_REFRESH_MS })
  const trend = useTrend('DAYS_7', id)
  const questions = useQuery({ queryKey: [...ANALYTICS_QUERY, 'questions', id, null],
    queryFn: () => readQuestions(id) })
  // Q119s (S12): of a prize collected at the counter, how many were handed over, not yet claimed and waiting for the
  // sponsor (「9 份已领 · 3 份等你确认」); read as often as the figures.
  const atCounter = publication.rewardMethod === 'OFFLINE_REDEEM'
  const prizes = useQuery({ queryKey: publicationPrizesQuery(id), queryFn: () => readPublicationPrizes(id),
    enabled: atCounter, refetchInterval: LIVE_REFRESH_MS })
  const o = overview.data
  // P28 (⑦d): a figure that could not be read is a dash beside the error line, not a grey bar for ever.
  const missing = overview.isError ? '—' : undefined
  const n = (value: number) => value.toLocaleString(lang)
  const kudos = publication.rewardMethod === 'PLATFORM'
  const cap = publication.budgetCap ?? publication.maxSpend
  const budget = cap !== null && cap !== undefined && Number(cap) > 0 ? Number(cap) : null
  const when = whenOf(publication, now)
  const left = timeLeft(publication, now)
  const end = publication.endAt ? new Date(publication.endAt) : null
  // Q119p (S12): a whole percent (「合格率 29%」).
  const rate = (value: number) => new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 }).format(value)
  const days = trend.data?.points ?? []
  const most = Math.max(1, ...days.map((d) => d.completions))
  // P28 (⑦c ⑦d): the chart and the hardest questions are grey placeholders until read, and say nothing (—) when they
  // could not be read or the figures beside them failed: never seven 0 bars or 「答的人还不够多。」 that are not known.
  const overviewFailed = overview.isError && !o
  const daysFailed = overviewFailed || (trend.isError && !trend.data)
  const hardFailed = overviewFailed || (questions.isError && !questions.data)
  const failed = daysFailed || hardFailed
  const retry = () => {
    if (overview.isError) void overview.refetch()
    if (trend.isError) void trend.refetch()
    if (questions.isError) void questions.refetch()
  }
  const hardest = (questions.data ?? []).filter((q) => !q.suppressed && q.correctRate !== null)
    .sort((a, b) => (a.correctRate ?? 1) - (b.correctRate ?? 1)).slice(0, 3)
  return (
    <div className="flex flex-col gap-6" data-testid="publication-live">
      {/* P28 (⑦d): figures that could not be read say so with a retry, not a grey bar for ever. */}
      {failed && (
        <div role="alert" data-testid="live-error" className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-muted-foreground text-sm">{t('publishing.live.failed')}</span>
          <Button variant="outline" size="sm" className="rounded-full" onClick={retry}>
            {tQb('retry')}</Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Figure testId="live-answered" value={o ? n(o.completions) : missing} label={t('publishing.live.answered')}
          subComing={t('publishing.live.viewed', { count: 0, formatted: n(0) })}
          sub={o ? t('publishing.live.viewed', { count: o.funnelViews, formatted: n(o.funnelViews) }) : undefined} />
        <Figure testId="live-passed" value={o ? n(o.passed) : missing} label={t('publishing.live.passed')}
          sub={o && o.completions > 0 ? t('publishing.live.passRate', { rate: rate(o.passes / o.completions) })
            : undefined} />
        {kudos
          // S-4: a reward in Kudos is counted against its budget (as S10's 「预算还剩 4,580 / 5,000 学分」), not in copies.
          ? <Figure testId="live-prizes" label={t('publishing.live.kudosPaid', { unit: kudosName(lang) })}
            value={o ? (budget !== null ? `${n(Number(o.spent))} / ${n(budget)}` : n(Number(o.spent))) : missing}
            sub={o && budget !== null
              ? t('publishing.live.budgetLeft', { amount: formatKudos(Math.max(0, budget - Number(o.spent))) }) : undefined}
            // The budget is known before the figures: the line as it reads with nothing spent, held while they are read.
            subComing={budget !== null ? t('publishing.live.budgetLeft', { amount: formatKudos(budget) }) : undefined} />
          // S-4: 「已送出」 stays whole at 390 (the line breaks before it, never leaving 「出」 alone).
          : <Figure testId="live-prizes" label={<Trans t={t} i18nKey={publication.prizeName?.trim()
            ? 'publishing.live.prizesNamed' : 'publishing.live.prizes'} values={{ prize: publication.prizeName?.trim() }}
            components={{ keep: <span className="whitespace-nowrap" /> }} />}
            value={o ? (publication.maxWinners !== null ? `${n(o.winners)} / ${n(publication.maxWinners)}` : n(o.winners))
              : missing}
            // P15 (S12): the parts add up to the prizes won (one per pass): handed over, not yet claimed, and claims
            // waiting on the sponsor; only those that are not zero (3 / 50 with none claimed: 「3 份待领」).
            sub={o && prizes.data ? claimParts(o.winners, prizes.data).map(([key, count]) =>
              t(`publishing.live.claims.${key}`, { n: n(count) })).join(' · ') || undefined : undefined} />}
        {/* Q119p (S12): running, how long is left and when it ends (「6 小时 / 后截止 / 今天 20:00」). */}
        {left && end
          ? <Figure testId="live-when" value={t(`publishing.live.${left.unit}Left`, { count: left.count })}
            label={t('publishing.live.endsAfter')}
            sub={when.key === 'endsToday' ? t('publishing.live.today', { time: shortTime(end, lang) })
              : shortDate(end, lang, true)} />
          : <Figure testId="live-when" value={whenLabel(when)} label={t('publishing.live.time')} />}
      </div>
      <div className="flex flex-col gap-6">
        <section aria-labelledby="live-days-title" className="flex min-w-0 flex-col gap-2"
          data-testid="live-days">
          <h3 id="live-days-title" className="text-sm font-semibold">{t('publishing.live.days')}</h3>
          {/* The numbers are in the bars' names; the heights only draw them. */}
          {daysFailed ? <p className="text-muted-foreground text-sm" data-testid="live-days-missing">—</p>
            : trend.isPending ? (
              <div role="status" aria-label={t('publishing.sectionLine.reading')} className="flex h-28 items-end gap-2"
                data-testid="live-days-loading">
                {[40, 64, 52, 72, 36, 56, 48].map((h, i) => <Skeleton key={i} className="flex-1 rounded-t" style={{ height: h }} />)}
              </div>
            ) : (
          <ol className="flex h-28 items-end gap-2">
            {days.map((d, i) => (
              <li key={d.bucketStart} className="flex flex-1 flex-col items-center gap-1"
                aria-label={t('publishing.live.day', { day: dayLabel(d.day), count: d.completions })}>
                <span aria-hidden className="text-xs tabular-nums">{d.completions}</span>
                <span aria-hidden className={i === days.length - 1 ? 'bg-primary w-full rounded-t' : 'bg-primary/40 w-full rounded-t'}
                  style={{ height: `${Math.round((d.completions / most) * 72)}px` }} />
                <span aria-hidden className="text-muted-foreground text-[0.6875rem]">{dayLabel(d.day)}</span>
              </li>
            ))}
          </ol>
            )}
        </section>
        <section aria-labelledby="live-hard-title" className="flex min-w-0 flex-col gap-1.5"
          data-testid="live-hardest">
          <h3 id="live-hard-title" className="text-sm font-semibold">{t('publishing.live.hardest')}</h3>
          {hardFailed ? <p className="text-muted-foreground text-sm" data-testid="live-hardest-missing">—</p>
            : questions.isPending ? (
              // One line, as 「答的人还不够多。」 (2026-12-20: three grey lines gave way to it and every section under the
              // figures rose 52 px); the questions that come grow the list downwards.
              <p role="status" aria-label={t('publishing.sectionLine.reading')} className="text-sm"
                data-testid="live-hardest-loading">
                <span className="flex h-[1lh] items-center"><Skeleton className="h-3.5 w-1/2" /></span>
              </p>
            )
            : hardest.length === 0
            ? <p className="text-muted-foreground text-sm">{t('publishing.live.hardestNone')}</p>
            : (
              <ul className="flex flex-col">
                {hardest.map((q) => (
                  <li key={q.questionNo} className="flex items-center gap-3 border-t py-2 text-sm" data-testid="live-hard-question">
                    <span className="min-w-0 flex-1 break-words">{t('publishing.live.question', { no: q.questionNo, stem: q.stem })}</span>
                    <span className="text-warning shrink-0 font-semibold tabular-nums">
                      {t('publishing.live.rightRate', { rate: percent(q.correctRate, lang) })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </div>
    </div>
  )
}
