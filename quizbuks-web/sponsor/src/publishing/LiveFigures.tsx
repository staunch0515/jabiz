import { Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ANALYTICS_QUERY, percent, readOverview, readQuestions } from '../analytics/api'
import { useTrend } from '../analytics/hooks'
import { SPONSOR } from '../messages'
import { useWhenLabel } from '../rows/PublicationRow'
import { whenOf } from '../rows/when'
import type { Publication } from './api'
import './messages'

/** How often the live figures are read again (the analytics job counts every few minutes). */
const LIVE_REFRESH_MS = 60_000

function Figure({ value, label, sub, testId }: { value: string | undefined; label: string; sub?: string
  testId: string }) {
  return (
    <div className="flex flex-col gap-0.5" data-testid={testId}>
      {value === undefined ? <Skeleton className="h-8 w-16" />
        // Breaks only at spaces: 「今天 20:00 截止」 never leaves 「止」 alone on a line at 390 (S12).
        : <span className="text-2xl font-semibold break-keep tabular-nums" data-testid={`${testId}-value`}>{value}</span>}
      <span className="text-sm">{label}</span>
      {sub && <span className="text-muted-foreground text-xs">{sub}</span>}
    </div>
  )
}

/**
 * The live figures of a submitted publication (Q119c, S12): how many answered (and saw it), passed (and the rate),
 * the prizes given of the most, and when it ends; the Takers answering each of the last seven days; and the three
 * questions answered right the least (only those over the minimum group, as the analytics show them).
 */
export function LiveFigures({ publication, now: opened }: { publication: Publication; now: Date }) {
  // The time left follows the clock, read again as often as the figures are.
  const [now, setNow] = useState(opened)
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), LIVE_REFRESH_MS)
    return () => clearInterval(timer)
  }, [])
  const { t, i18n } = useTranslation(SPONSOR)
  const whenLabel = useWhenLabel()
  const lang = i18n.language
  const id = publication.publicationId
  const overview = useQuery({ queryKey: [...ANALYTICS_QUERY, 'overview', id], queryFn: () => readOverview(id),
    refetchInterval: LIVE_REFRESH_MS })
  const trend = useTrend('DAYS_7', id)
  const questions = useQuery({ queryKey: [...ANALYTICS_QUERY, 'questions', id, null],
    queryFn: () => readQuestions(id) })
  const o = overview.data
  const n = (value: number) => value.toLocaleString(lang)
  const when = whenOf(publication, now)
  const days = trend.data?.points ?? []
  const most = Math.max(1, ...days.map((d) => d.completions))
  const hardest = (questions.data ?? []).filter((q) => !q.suppressed && q.correctRate !== null)
    .sort((a, b) => (a.correctRate ?? 1) - (b.correctRate ?? 1)).slice(0, 3)
  return (
    <div className="flex flex-col gap-6" data-testid="publication-live">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Figure testId="live-answered" value={o ? n(o.completions) : undefined} label={t('publishing.live.answered')}
          sub={o ? t('publishing.live.viewed', { count: o.funnelViews, formatted: n(o.funnelViews) }) : undefined} />
        <Figure testId="live-passed" value={o ? n(o.passes) : undefined} label={t('publishing.live.passed')}
          sub={o && o.completions > 0 ? t('publishing.live.passRate', { rate: percent(o.passes / o.completions, lang) })
            : undefined} />
        <Figure testId="live-prizes" label={t('publishing.live.prizes')}
          value={o ? (publication.maxWinners !== null ? `${n(o.winners)} / ${n(publication.maxWinners)}` : n(o.winners))
            : undefined} />
        <Figure testId="live-when" value={whenLabel(when)} label={t('publishing.live.time')} />
      </div>
      <div className="flex flex-wrap gap-6">
        <section aria-labelledby="live-days-title" className="flex min-w-0 flex-[1_1_18rem] flex-col gap-2"
          data-testid="live-days">
          <h3 id="live-days-title" className="text-sm font-semibold">{t('publishing.live.days')}</h3>
          {/* The numbers are in the bars' names; the heights only draw them. */}
          <ol className="flex h-28 items-end gap-2">
            {days.map((d, i) => (
              <li key={d.bucketStart} className="flex flex-1 flex-col items-center gap-1"
                aria-label={t('publishing.live.day', { day: d.day.slice(5).replace('-', '/'), count: d.completions })}>
                <span aria-hidden className="text-xs tabular-nums">{d.completions}</span>
                <span aria-hidden className={i === days.length - 1 ? 'bg-primary w-full rounded-t' : 'bg-primary/40 w-full rounded-t'}
                  style={{ height: `${Math.round((d.completions / most) * 72)}px` }} />
                <span aria-hidden className="text-muted-foreground text-[0.6875rem]">{d.day.slice(5).replace('-', '/')}</span>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="live-hard-title" className="flex min-w-0 flex-[1_1_18rem] flex-col gap-2"
          data-testid="live-hardest">
          <h3 id="live-hard-title" className="text-sm font-semibold">{t('publishing.live.hardest')}</h3>
          {hardest.length === 0
            ? <p className="text-muted-foreground text-sm">{t('publishing.live.hardestNone')}</p>
            : (
              <ul className="flex flex-col divide-y">
                {hardest.map((q) => (
                  <li key={q.questionNo} className="flex items-baseline gap-3 py-2 text-sm" data-testid="live-hard-question">
                    <span className="min-w-0 flex-1 truncate">{t('publishing.live.question', { no: q.questionNo, stem: q.stem })}</span>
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
