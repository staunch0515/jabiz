import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  DescriptionList,
  Label,
  PageHeader,
  PageState,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { publicationPath } from '../publishing/paths'
import { StatusBadge } from '../publishing/shared'
import { PublicationTabs } from '../publishing/PublicationTabs'
import { formatKudos } from '../qb/kudos'
import { QB } from '../qb/messages'
import { Link, navigate } from '../qb/router'
import { PUBLICATIONS_PATH } from '../publishing/paths'
import {
  ANALYTICS_QUERY,
  percent,
  readOverview,
  readLanguages,
  rateByDifficulty,
  readQuestions,
  readVersions,
  REFRESH_MS,
  TREND_RANGES,
  zoneTime,
  type AnalyticsVersion,
  type Difficulty,
  type LanguageFigures,
  type Overview,
  type QuestionFigures,
  type TrendRange,
} from './api'
import { ScrollRegion, TrendCharts } from './charts'
import { UpdatedNote } from './UpdatedNote'
import { ExportButtons } from './ExportButtons'
import { Funnel } from './Funnel'
import { useTrend } from './hooks'
import { Metric } from './Metric'
import './messages'
import { Block, ChartPlaceholder, HeadPlaceholder, Loading, RowsPlaceholder, TitlePlaceholder } from '../shell/Placeholder'

const live = { refetchInterval: REFRESH_MS, refetchOnWindowFocus: true } as const

const DIFFICULTY_BADGE: Record<Difficulty, 'success' | 'secondary' | 'warning'> = {
  EASY: 'success',
  MEDIUM: 'secondary',
  HARD: 'warning',
}

/**
 * The publication's figures (M-40): counts, the completion rate, and the average time and timeouts over k. Every
 * figure is the job's snapshot (Q9e1 review M1), labelled with the run it holds for, in the zone the template gives.
 */
function OverviewSection({ o }: { o: Overview }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const locale = i18n.language
  const n = (value: number) => value.toLocaleString(locale)
  const asOf = o.refreshedAt
    ? t('analytics.asOf', { time: zoneTime(o.refreshedAt, o.zone, locale), zone: o.zone }) : null
  const hidden = <span className="text-muted-foreground text-base font-normal">{t('analytics.publication.hidden')}</span>
  // Over k completions the average time may still wait for k submitted in time (Q9e1: it moves only in steps of k).
  const timeHint = !o.suppressed && o.avgDurationSec === null
    ? t('analytics.publication.avgDurationWaiting', { k: o.minGroup }) : t('analytics.publication.avgDurationHint')
  return (
    <section className="flex flex-col gap-3" aria-labelledby="overview-title" data-testid="analytics-overview">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="overview-title" className="text-base font-semibold">{t('analytics.publication.overview')}</h2>
        {asOf && <span className="text-muted-foreground text-sm" data-testid="overview-as-of">{asOf}</span>}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric testId="overview-views" label={t('analytics.publication.views')} value={n(o.views)}
          hint={t('analytics.publication.viewsHint')} />
        <Metric testId="overview-starts" label={t('analytics.publication.starts')} value={n(o.starts)} />
        <Metric testId="overview-completions" label={t('analytics.publication.completions')} value={n(o.completions)}
          hint={t('analytics.publication.completionsHint')} />
        <Metric testId="overview-in-progress" label={t('analytics.publication.inProgress')} value={n(o.inProgress)}
          hint={asOf ?? undefined} />
        <Metric testId="overview-passes" label={t('analytics.publication.passes')} value={n(o.passes)} />
        <Metric testId="overview-winners" label={t('analytics.publication.winners')} value={n(o.winners)} />
        <Metric testId="overview-spent" label={t('analytics.publication.spent')} value={formatKudos(o.spent)}
          hint={t('analytics.publication.spentHint')} />
        <Metric testId="overview-completion-rate" label={t('analytics.publication.completionRate')}
          value={percent(o.completionRate, locale)} />
        <Metric testId="overview-avg-duration" label={t('analytics.publication.avgDuration')}
          value={o.avgDurationSec === null ? hidden
            : t('analytics.publication.seconds', { value: o.avgDurationSec.toLocaleString(locale) })}
          hint={timeHint} />
        <Metric testId="overview-timeouts" label={t('analytics.publication.timeouts')}
          value={o.timeouts === null ? hidden : n(o.timeouts)} />
      </div>
      <p className="text-muted-foreground text-sm" data-testid="overview-k" data-suppressed={o.suppressed}>
        {o.suppressed
          ? t('analytics.publication.suppressed', { k: o.minGroup, n: n(o.basedOn), count: o.basedOn })
          : t('analytics.publication.basedOn', { n: n(o.basedOn), count: o.basedOn })}
      </p>
    </section>
  )
}

/** The App's own rolling counts (U-22), shown as they are beside the trend (M-43). */
function AppWindows({ o }: { o: Overview }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const locale = i18n.language
  const n = (value: number | null) => (value === null ? '—' : value.toLocaleString(locale))
  return (
    <div className="flex flex-col gap-2" data-testid="app-windows">
      <h3 className="text-sm font-medium">{t('analytics.app.title')}</h3>
      <DescriptionList columns={2} items={(['last1h', 'last24h', 'last7d', 'last30d'] as const).map((key) => ({
        key,
        label: t(`analytics.app.${key}`),
        value: <span data-testid={`app-${key}`}>{n(o[key])}</span>,
      }))} />
      <p className="text-muted-foreground text-xs" data-testid="app-counted">
        {t('analytics.app.hint')}
        {o.appCountedAt && <> {t('analytics.app.countedAt', { time: zoneTime(o.appCountedAt, o.zone, locale),
          zone: o.zone })}</>}
      </p>
    </div>
  )
}

/** The trend of the last 24 hours by the hour or the last 7 days by the day, with the App's windows beside it. */
function TrendSection({ o, range, onRange, trend }: {
  o: Overview
  range: TrendRange
  onRange: (range: TrendRange) => void
  trend: ReturnType<typeof useTrend>
}) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  return (
    <section className="flex flex-col gap-3" aria-labelledby="trend-title" data-testid="analytics-trend">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="trend-title" className="text-base font-semibold">{t('analytics.trend.title')}</h2>
        <SegmentedControl<TrendRange> aria-label={t('analytics.trend.range')} value={range} onChange={onRange}
          data-testid="trend-range"
          options={TREND_RANGES.map((value) => ({ value, label: t(`analytics.trend.${value}`) }))} />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
        <div className="min-w-0">
          {trend.isPending && <Loading data-testid="analytics-trend-placeholder"><ChartPlaceholder /><ChartPlaceholder /></Loading>}
          {trend.isError && <PageState kind="error" description={t('analytics.failed')}
            action={<Button variant="outline" onClick={() => void trend.refetch()}>{tQb('retry')}</Button>} />}
          {trend.isSuccess && <TrendCharts points={trend.data.points} totals={trend.data.totals} range={range}
            zone={trend.data.zone} />}
        </div>
        <AppWindows o={o} />
      </div>
    </section>
  )
}

/** A question's right rate as a bar beside its number (the number is the value; the bar only draws it). */
function RateBar({ rate }: { rate: number }) {
  return (
    <span className="bg-muted relative inline-block h-2 w-20 overflow-hidden rounded-sm align-middle" aria-hidden="true">
      <span className="bg-chart-1 absolute inset-y-0 left-0 rounded-sm"
        style={{ width: `${Math.max(0, Math.min(100, rate * 100))}%` }} />
    </span>
  )
}

/**
 * Which version's questions are shown (Q51b), when the publication switched its version: each version's answers are
 * counted apart. The one it runs on first.
 */
function VersionPicker({ versions, value, onChange }: {
  versions: AnalyticsVersion[]
  value: string
  onChange: (versionId: string) => void
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const id = useId()
  return (
    <div className="flex flex-col gap-2" data-testid="questions-versions">
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={`${id}-version`}>{t('analytics.questions.version')}</Label>
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger id={`${id}-version`} className="w-72" data-testid="questions-version">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {versions.map((v) => (
              <SelectItem key={v.versionId} value={v.versionId}>
                {v.current
                  ? t('analytics.questions.versionCurrent', { label: v.label })
                  : t('analytics.questions.versionPast', { label: v.label,
                    time: v.replacedAt ? new Date(v.replacedAt).toLocaleDateString(i18n.language) : '' })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <p className="text-muted-foreground text-sm">{t('analytics.questions.versionHint')}</p>
    </div>
  )
}

/**
 * Q73e-1: the publication by answer language, shown when it offers several: the counts of each, and its rates and
 * average score once at least k have finished in it (the server holds them back below).
 */
function LanguagesSection({ rows }: { rows: LanguageFigures[] }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const locale = i18n.language
  const k = rows[0]?.minGroup ?? 0
  const hidden = <span className="text-muted-foreground">{t('analytics.languages.hidden', { k })}</span>
  return (
    <section className="flex flex-col gap-3" aria-labelledby="languages-title" data-testid="analytics-languages">
      <h2 id="languages-title" className="text-base font-semibold">{t('analytics.languages.title')}</h2>
      <p className="text-muted-foreground text-sm">{t('analytics.languages.hint', { k })}</p>
      <Table aria-labelledby="languages-title">
        <TableHeader>
          <TableRow>
            <TableHead>{t('analytics.languages.language')}</TableHead>
            <TableHead className="text-right">{t('analytics.languages.starts')}</TableHead>
            <TableHead className="text-right">{t('analytics.languages.completions')}</TableHead>
            <TableHead className="text-right">{t('analytics.languages.completionRate')}</TableHead>
            <TableHead className="text-right">{t('analytics.languages.passRate')}</TableHead>
            <TableHead className="text-right">{t('analytics.languages.averageScore')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.language} data-testid="analytics-language" data-language={row.language}
              data-suppressed={row.suppressed}>
              <TableCell>{tQb(`languages.${row.language}`, { defaultValue: row.language })}</TableCell>
              <TableCell className="text-right tabular-nums">{row.starts.toLocaleString(locale)}</TableCell>
              <TableCell className="text-right tabular-nums">{row.completions.toLocaleString(locale)}</TableCell>
              <TableCell className="text-right tabular-nums">
                {row.completionRate === null ? hidden : percent(row.completionRate, locale)}</TableCell>
              <TableCell className="text-right tabular-nums">
                {row.passRate === null ? hidden : percent(row.passRate, locale)}</TableCell>
              <TableCell className="text-right tabular-nums">
                {row.averageScore === null ? hidden : row.averageScore.toLocaleString(locale)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  )
}

/** Each question's right rate and difficulty (M-42), or that it is shown once at least k people have answered. */
function QuestionsSection({ questions, o, picker }: {
  questions: QuestionFigures[]
  o: Overview
  picker?: ReactNode
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const locale = i18n.language
  const k = questions[0]?.minGroup ?? o.minGroup
  const basedOn = questions[0]?.basedOn ?? 0
  const allSuppressed = questions.length > 0 && questions.every((q) => q.suppressed)
  return (
    <section className="flex flex-col gap-3" aria-labelledby="questions-title" data-testid="analytics-questions">
      <h2 id="questions-title" className="text-base font-semibold">{t('analytics.questions.title')}</h2>
      {picker}
      {questions.length === 0 && (
        <p className="text-muted-foreground text-sm" data-testid="questions-empty">{t('analytics.questions.empty')}</p>
      )}
      {allSuppressed && (
        <Alert data-testid="questions-suppressed">
          <AlertDescription>
            {t('analytics.questions.suppressedAll', { k, n: basedOn.toLocaleString(locale), count: basedOn })}
          </AlertDescription>
        </Alert>
      )}
      {questions.length > 0 && !allSuppressed && (
        <p className="text-muted-foreground text-sm" data-testid="questions-based-on">
          {t('analytics.questions.basedOn', { n: basedOn.toLocaleString(locale), count: basedOn, k })}
        </p>
      )}
      {questions.length > 0 && (
        <ScrollRegion label={t('analytics.questions.label')}>
          <Table aria-label={t('analytics.questions.label')}>
            <TableHeader>
              <TableRow>
                <TableHead scope="col" className="w-12">{t('analytics.questions.no')}</TableHead>
                <TableHead scope="col">{t('analytics.questions.stem')}</TableHead>
                <TableHead scope="col" className="text-right">{t('analytics.questions.points')}</TableHead>
                <TableHead scope="col" className="text-right">{t('analytics.questions.answered')}</TableHead>
                <TableHead scope="col">{t('analytics.questions.correctRate')}</TableHead>
                <TableHead scope="col">{t('analytics.questions.difficulty')}</TableHead>
                <TableHead scope="col">{t('analytics.questions.setDifficulty')}</TableHead>
                <TableHead scope="col" className="text-right">
                  {t('analytics.questions.drawn')}
                  {/* F-S7 (controller 2026-11-09): only finished attempts are counted. */}
                  <span className="text-muted-foreground block text-xs font-normal" data-testid="question-drawn-note">
                    {t('analytics.questions.drawnNote')}
                  </span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {questions.map((q) => (
                <TableRow key={q.questionNo} data-testid="question-row" data-suppressed={q.suppressed}>
                  <TableCell>{q.questionNo}</TableCell>
                  <TableCell className="max-w-md whitespace-normal">
                    <span className="line-clamp-2">{q.stem}</span>
                  </TableCell>
                  <TableCell className="text-right">{q.points}</TableCell>
                  {q.suppressed ? (
                    <TableCell colSpan={3} className="text-muted-foreground whitespace-normal"
                      data-testid="question-suppressed">
                      {t('analytics.questions.suppressed', { k })}
                    </TableCell>
                  ) : (
                    <>
                      <TableCell className="text-right">{q.completions?.toLocaleString(locale) ?? '—'}</TableCell>
                      <TableCell>
                        <span className="flex items-center gap-2">
                          {q.correctRate !== null && <RateBar rate={q.correctRate} />}
                          <span data-testid="question-rate">{percent(q.correctRate, locale)}</span>
                        </span>
                      </TableCell>
                      <TableCell>
                        {q.observedDifficulty && <Badge variant={DIFFICULTY_BADGE[q.observedDifficulty]}
                          data-testid="question-difficulty" data-difficulty={q.observedDifficulty}>
                          {t(`analytics.questions.${q.observedDifficulty}`)}</Badge>}
                      </TableCell>
                    </>
                  )}
                  <TableCell data-testid="question-set-difficulty">
                    {q.difficulty ? t(`analytics.questions.${q.difficulty}`) : '—'}
                  </TableCell>
                  <TableCell className="text-right" data-testid="question-drawn">
                    {q.drawn?.toLocaleString(locale) ?? '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ScrollRegion>
      )}
      <p className="text-muted-foreground text-xs">{t('analytics.questions.difficultyHint')}</p>
      {questions.length > 0 && (
        <p className="text-muted-foreground text-xs" data-testid="question-drawn-hint">
          {t('analytics.questions.drawnHint')}
        </p>
      )}
      <ByDifficulty questions={questions} />
    </section>
  )
}

/** F-S7: the right rate of the questions of each difficulty the sponsor set (shown questions only). */
function ByDifficulty({ questions }: { questions: QuestionFigures[] }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const rows = rateByDifficulty(questions)
  if (rows.length === 0) return null
  return (
    <div className="flex flex-col gap-2" data-testid="questions-by-difficulty">
      <h3 className="text-sm font-medium">{t('analytics.questions.byDifficulty')}</h3>
      <ul className="flex flex-wrap gap-4 text-sm">
        {rows.map((row) => (
          <li key={row.difficulty} data-testid="by-difficulty" data-difficulty={row.difficulty}>
            {t('analytics.questions.byDifficultyValue', { level: t(`analytics.questions.${row.difficulty}`),
              rate: percent(row.rate, i18n.language), count: row.questions })}
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * A publication's analytics (`/publications/<id>/analytics`; M-40 – M-43): the overview, the funnel with its largest
 * drop, the trend by the hour or by the day beside the App's own counts, each question's right rate over the minimum
 * group, and the export. Only the sponsor's own publications are found; anything else is "does not exist".
 */
export function PublicationAnalyticsPage({ publicationId }: { publicationId: string }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const [range, setRange] = useState<TrendRange>('HOURS_24')
  const overview = useQuery({
    queryKey: [...ANALYTICS_QUERY, 'overview', publicationId],
    queryFn: () => readOverview(publicationId),
    ...live,
  })
  const found = overview.isSuccess && overview.data !== null
  const versions = useQuery({
    queryKey: [...ANALYTICS_QUERY, 'versions', publicationId],
    queryFn: () => readVersions(publicationId),
    enabled: found,
  })
  // Q51b: the version whose questions are shown; none chosen: the one the publication runs on.
  const [chosen, setChosen] = useState<string | null>(null)
  const versionId = chosen ?? versions.data?.find((v) => v.current)?.versionId ?? null
  const questions = useQuery({
    queryKey: [...ANALYTICS_QUERY, 'questions', publicationId, chosen],
    queryFn: () => readQuestions(publicationId, chosen),
    enabled: found,
    ...live,
  })
  const trend = useTrend(range, publicationId, found)
  // Q73e-1: by answer language (shown for a publication of several).
  const languages = useQuery({
    queryKey: [...ANALYTICS_QUERY, 'languages', publicationId],
    queryFn: () => readLanguages(publicationId),
    enabled: found,
    ...live,
  })

  if (overview.isPending) {
    return (
      <Loading data-testid="publication-analytics-placeholder" className="gap-8">
        <HeadPlaceholder breadcrumb tabs />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <Block key={i} className="h-20 rounded-xl" />)}
        </div>
        <ChartPlaceholder />
      </Loading>
    )
  }
  if (overview.isError) {
    return <PageState kind="error" titleAs="h1" description={t('analytics.failed')}
      action={<Button variant="outline" onClick={() => void overview.refetch()}>{tQb('retry')}</Button>} />
  }
  const o = overview.data
  if (!o) {
    return <PageState kind="notFound" titleAs="h1" description={t('analytics.publication.notFound')}
      action={<Button variant="outline" onClick={() => navigate(PUBLICATIONS_PATH)}>
        {t('publishing.detail.backToList')}
      </Button>} />
  }
  return (
    <div className="flex flex-col gap-8" data-testid="publication-analytics" data-publication={publicationId}>
      <PageHeader
        breadcrumb={
          <nav aria-label={t('analytics.publication.breadcrumb')} className="text-sm">
            <Link to={publicationPath(publicationId)}
              className="text-muted-foreground underline-offset-4 hover:underline">{o.name}</Link>
          </nav>
        }
        title={<span data-testid="analytics-title">{t('analytics.publication.title', { name: o.name })}</span>}
        description={<StatusBadge status={o.status} startAt={null} endAt={null} />}
        tabs={<PublicationTabs publicationId={publicationId} current="analytics" />}
        className="pb-0" />
      <UpdatedNote refreshedAt={o.refreshedAt} zone={o.zone} />
      <OverviewSection o={o} />
      <section className="flex flex-col gap-3" aria-labelledby="funnel-title">
        <h2 id="funnel-title" className="text-base font-semibold">{t('analytics.funnel.title')}</h2>
        <Funnel overview={o} />
      </section>
      <TrendSection o={o} range={range} onRange={setRange} trend={trend} />
      {languages.isSuccess && languages.data.length > 1 && <LanguagesSection rows={languages.data} />}
      {questions.isPending && (
        <Loading data-testid="analytics-questions-placeholder"><TitlePlaceholder /><RowsPlaceholder rows={4} end /></Loading>
      )}
      {questions.isError && <PageState kind="error" description={t('analytics.failed')}
        action={<Button variant="outline" onClick={() => void questions.refetch()}>{tQb('retry')}</Button>} />}
      {questions.isSuccess && <QuestionsSection questions={questions.data} o={o}
        picker={versions.data && versions.data.length > 1 && versionId
          ? <VersionPicker versions={versions.data} value={versionId} onChange={setChosen} />
          : undefined} />}
      <ExportButtons params={{
        trend: trend.data?.params ?? null,
        overview: { publicationId },
        questions: chosen ? { publicationId, versionId: chosen } : { publicationId },
      }} />
    </div>
  )
}
