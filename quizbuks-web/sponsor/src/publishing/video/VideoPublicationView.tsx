import { Button, cn, ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
  Input, Label, notify, PageHeader, Skeleton } from '@jabiz/ui'
import { useAuth } from '@jabiz/client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NewQuizDialog } from '../../content/NewQuizDialog'
import { quizPath } from '../../content/paths'
import { useCustomItems } from '../../criteria/api'
import { SPONSOR } from '../../messages'
import { formatKudos, kudosName } from '../../qb/kudos'
import { problemText } from '../../qb/problems'
import { navigate } from '../../qb/router'
import { dateTime, shortDate } from '../../rows/RowList'
import { InvitationsRow } from '../../scholars/invitations/InvitationsRow'
import { spaLink } from '../../shell/links'
import { FEE_ACCOUNT_PATH } from '../../shell/paths'
import { conditionsQuery, copyPublication, isStale, pausePublication, prepaymentsQuery, readConditions,
  readPublicationPrepayments, resumePublication, withdrawPublication, type Publication, type PublicationDetail,
} from '../api'
import { useConditionLine } from '../AudienceConditions'
import { formatUnit } from '../FundsPanel'
import { publicationPath, PUBLICATIONS_QUERY } from '../paths'
import { StatusBadge } from '../shared'
import { addQuestions, clock, endPublication, FINANCE_READ, quoteViewsTopUp, readDailyViews, readVideoFigures,
  readVideoPeople, topUpViews, VIDEO_LANGUAGES, videoFiguresQuery, type VideoFigures } from './api'
import './messages'

/** One of the figures at the top (board V4): the number, and under it what it is. The box is as high with a grey bar. */
function Figure({ value, label, testId, warn }: { value: ReactNode | undefined; label: ReactNode; testId: string
  warn?: boolean }) {
  return (
    <div className="bg-card flex min-h-[5.875rem] flex-col justify-center gap-1 rounded-2xl border px-[18px] py-4"
      data-testid={testId}>
      <span className={cn('text-[1.625rem] leading-8 font-extrabold tabular-nums', warn && 'text-warning')}
        data-testid={`${testId}-value`}>
        {value === undefined ? <Skeleton className="inline-block h-6 w-24 align-middle" /> : value}</span>
      <span className="text-muted-foreground text-sm">{label}</span>
    </div>
  )
}

/** A read-only line of what was submitted (board V4): the section's name, then what it holds. */
function Line({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  return (
    <div className="bg-card flex min-h-[3.25rem] items-center gap-4 rounded-2xl border px-[18px] py-3 text-[0.9375rem]"
      data-testid={testId}>
      <span className="w-28 shrink-0 font-extrabold">{title}</span>
      <span className="min-w-0">{children}</span>
    </div>
  )
}

/** The titles and lines of a video publication by language, the main language's from the publication itself. */
function textsOf(publication: Publication) {
  const base = publication.languages[0] ?? 'zh'
  const titled = VIDEO_LANGUAGES.filter((language) => language === base
    ? publication.name.trim() !== '' : (publication.translations[language]?.name ?? '').trim() !== '')
  const led = VIDEO_LANGUAGES.filter((language) => language === base
    ? (publication.lead ?? '').trim() !== '' : (publication.leads?.[language] ?? '').trim() !== '')
  return { titled, led }
}

/**
 * Q127 (board V5, 「被退回」): a draft the operator sent back — the reason in its words and that the prepayment came
 * back whole, the number booked, and 「改了再提交」, which opens the editor with everything as it was.
 */
export function VideoSentBack({ publication, breadcrumb, onEdit }: { publication: Publication; breadcrumb: ReactNode
  onEdit: () => void }) {
  const { t, i18n } = useTranslation(SPONSOR)
  return (
    <section className="flex flex-col gap-4" data-testid="video-sent-back">
      <PageHeader breadcrumb={breadcrumb}
        title={<span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span data-testid="publication-title">{publication.name}</span>
          <span className="bg-warning/15 text-warning inline-flex h-6 items-center rounded-full px-2.5 text-xs font-bold"
            data-testid="publication-status">{t('videoPub.detail.sentBackBadge')}</span>
        </span>} />
      <div className="bg-warning/15 flex min-h-[4.25rem] items-center justify-between gap-4 rounded-xl border px-[18px] py-3"
        role="status" data-testid="video-sent-back-reason">
        <span className="text-warning text-[0.9375rem]">
          {publication.rejectReason ? t('videoPub.detail.sentBack', { reason: publication.rejectReason })
            : t('videoPub.detail.sentBackPlain')}</span>
        <Button type="button" className="shrink-0" data-testid="video-resubmit" onClick={onEdit}>
          {t('videoPub.detail.resubmit')}</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Figure testId="video-planned" label={t('videoPub.detail.planned')}
          value={(publication.viewsPlanned ?? 0).toLocaleString(i18n.language)} />
        <Figure testId="video-frozen" label={t('videoPub.detail.frozenBack')} value="0" />
        <Figure testId="video-days" label={t('videoPub.detail.notStarted')} value="—" />
      </div>
    </section>
  )
}

/** Whole days left until `endAt`, a started day counting as one. */
function daysLeft(endAt: string, now: number): number {
  return Math.max(0, Math.ceil((new Date(endAt).getTime() - now) / 86_400_000))
}

/**
 * Q127 (boards V4, V5): a submitted video publication, read only — the Takers booked, those who watched, those left
 * and the time left; who watched each day; what was submitted in five lines; and what its state allows: 「追加人数」,
 * 「给这条视频加上题目」, pause / resume and 「结束」 while it runs, 「撤回」 in review, 「复制成新发布」 once it ended. Every
 * number is the server's (`qb.sponsor.video-publication`, `qb.sponsor.video-views-daily`). A reader who may not read
 * the money (no `qb.sponsor.finance.read`) sees the same page with the people and without the amounts: 「—」 where a
 * figure is an amount, no line of fees.
 */
export function VideoPublicationView({ detail, stale, onStale, breadcrumb }: { detail: PublicationDetail
  stale: boolean; onStale: () => void; breadcrumb: ReactNode }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const { publication } = detail
  const id = publication.publicationId
  const [now] = useState(Date.now)
  const money = useAuth().permissions.has(FINANCE_READ)
  const figures = useQuery({ queryKey: [...videoFiguresQuery(id), money ? 'money' : 'people'],
    queryFn: () => (money ? readVideoFigures(id) : readVideoPeople(publication)) })
  const status = publication.status
  const running = status === 'LIVE' || status === 'PAUSED'
  const ended = status === 'ENDED'
  const reviewing = status === 'PENDING_REVIEW'
  const daily = useQuery({ queryKey: [...videoFiguresQuery(id), 'daily'],
    queryFn: () => readDailyViews(id, new Date(now).toISOString()), enabled: !reviewing })
  const conditions = useQuery({ queryKey: conditionsQuery(id), queryFn: () => readConditions(id),
    enabled: publication.audience === 'PUBLIC' })
  const prepayments = useQuery({ queryKey: prepaymentsQuery(id), queryFn: () => readPublicationPrepayments(id),
    enabled: money })
  const customItems = useCustomItems()
  const conditionLine = useConditionLine(customItems.data)
  const [toppingUp, setToppingUp] = useState(false)
  const [adding, setAdding] = useState(false)
  const n = (count: number) => count.toLocaleString(i18n.language)
  const f: VideoFigures | undefined = figures.data ?? undefined
  const planned = f?.viewsPlanned ?? publication.viewsPlanned ?? undefined

  const change = (run: () => Promise<unknown>, done: string) => run().then(
    async () => {
      notify.success(done)
      await Promise.all([queryClient.invalidateQueries({ queryKey: PUBLICATIONS_QUERY }),
        queryClient.invalidateQueries({ queryKey: videoFiguresQuery(id) })])
    },
    (error: unknown) => {
      if (isStale(error)) {
        onStale()
        return
      }
      notify.error(problemText(error))
      throw error
    },
  )
  const copy = useMutation({
    mutationFn: () => copyPublication(id),
    onSuccess: async (out) => {
      notify.success(t('videoPub.detail.copied'))
      await queryClient.invalidateQueries({ queryKey: PUBLICATIONS_QUERY })
      navigate(publicationPath(out.publicationId))
    },
    onError: (error) => notify.error(problemText(error)),
  })

  const name = publication.name
  const actions = (
    <div className="flex flex-wrap items-center gap-2" data-testid="publication-head-actions">
      {running && (
        <>
          <Button type="button" disabled={stale || !f} data-testid="video-top-up" onClick={() => setToppingUp(true)}>
            {t('videoPub.detail.topUp')}</Button>
          <Button type="button" variant="outline" disabled={stale || !f} data-testid="video-add-questions"
            onClick={() => (f?.questionsQuizId ? navigate(quizPath(f.questionsQuizId)) : setAdding(true))}>
            {t(f?.questionsQuizId ? 'videoPub.detail.openQuestions' : 'videoPub.detail.addQuestions')}</Button>
          {status === 'LIVE' ? (
            <ConfirmDialog title={t('videoPub.detail.pauseTitle', { name })} description={t('videoPub.detail.pauseText')}
              confirmLabel={t('publishing.actions.pause')} cancelLabel={t('common.cancel')}
              onConfirm={() => change(() => pausePublication(id), t('publishing.actions.paused'))}
              trigger={<Button type="button" variant="outline" disabled={stale} data-testid="publication-pause">
                {t('publishing.actions.pause')}</Button>} />
          ) : (
            <ConfirmDialog title={t('videoPub.detail.resumeTitle', { name })} description={t('videoPub.detail.resumeText')}
              confirmLabel={t('publishing.actions.resume')} cancelLabel={t('common.cancel')}
              onConfirm={() => change(() => resumePublication(id), t('publishing.actions.resumed'))}
              trigger={<Button type="button" variant="outline" disabled={stale} data-testid="publication-resume">
                {t('publishing.actions.resume')}</Button>} />
          )}
          <ConfirmDialog destructive title={t('videoPub.detail.endTitle', { name })}
            description={t('videoPub.detail.endText')} confirmLabel={t('videoPub.detail.end')}
            cancelLabel={t('common.cancel')}
            onConfirm={() => change(() => endPublication(id), t('videoPub.detail.ended'))}
            trigger={<Button type="button" variant="outline" disabled={stale} data-testid="publication-end-now"
              className="text-warning">{t('videoPub.detail.end')}</Button>} />
        </>
      )}
      {reviewing && (
        <ConfirmDialog title={t('publishing.actions.withdrawTitle')} description={t('publishing.actions.withdrawText')}
          confirmLabel={t('publishing.actions.withdraw')} cancelLabel={t('common.cancel')}
          onConfirm={() => change(() => withdrawPublication(id), t('publishing.actions.withdrawn'))}
          trigger={<Button type="button" variant="outline" disabled={stale} data-testid="publication-withdraw">
            {t('publishing.actions.withdraw')}</Button>} />
      )}
      {ended && (
        <Button type="button" variant="outline" disabled={stale || copy.isPending} data-testid="publication-copy"
          onClick={() => copy.mutate()}>{t('videoPub.detail.copy')}</Button>
      )}
    </div>
  )

  // What the state says in a sentence (board V5); none while it runs.
  const endedAt = f?.endedAt ?? publication.endedAt
  const unseen = f ? Math.max(0, f.viewsPlanned - f.billable) : null
  const notice = reviewing ? t('videoPub.detail.inReview') : !ended ? null : !f || !endedAt ? undefined : [
    t(f.endReason === 'VIEWS' ? 'videoPub.detail.endedViews' : f.endReason === 'END_AT' || f.endReason === 'TIME'
      ? 'videoPub.detail.endedDate' : f.endReason === 'SPONSOR' || f.endReason === 'PUBLISHER'
        ? 'videoPub.detail.endedPublisher' : 'videoPub.detail.endedOther',
    { time: dateTime(endedAt, i18n.language, new Date(now)), planned: n(f.viewsPlanned) }),
    unseen && unseen > 0 ? (f.releasedAt
      ? t('videoPub.detail.refunded', { n: n(unseen), date: shortDate(new Date(f.releasedAt), i18n.language) })
      : t('videoPub.detail.refundDue', { n: n(unseen) })) : null,
  ].filter(Boolean).join('')

  // No end given: the server keeps the longest run as its end (openEnded), which the page does not show as a date.
  const ends = f && !f.openEnded ? f.endAt : null
  const lowLeft = f !== undefined && f.viewsPlanned > 0 && f.remaining * 10 < f.viewsPlanned
  const timeFigure = !f ? { value: undefined, label: <Skeleton className="inline-block h-3.5 w-32 align-middle" /> }
    : status === 'PAUSED' ? { value: ends ? t('videoPub.detail.days', { count: daysLeft(ends, now) }) : '—',
      label: t('videoPub.detail.paused') }
      : ends && f.endAt ? { value: t('videoPub.detail.days', { count: daysLeft(f.endAt, now) }),
        label: t('videoPub.detail.autoEnd', { time: dateTime(f.endAt, i18n.language, new Date(now)) }) }
        : { value: '—', label: t('videoPub.detail.openEnded') }

  const { titled, led } = textsOf(publication)
  const languageNames = (languages: readonly string[]) => languages
    .map((language) => t(`videoPub.languageNames.${language}`)).join(t('rows.publication.itemsJoin'))
  const vertical = publication.videoVertical === true
  const audiencePrepaid = prepayments.data?.find((row) => row.purpose === 'AUDIENCE') ?? null
  const dot = ' · '

  return (
    <section className="flex flex-col gap-4" data-testid="video-publication" data-status={status}>
      <PageHeader breadcrumb={breadcrumb}
        title={<span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span data-testid="publication-title">{name}</span>
          <StatusBadge status={status} startAt={publication.startAt} endAt={publication.endAt} when="" />
        </span>}
        actions={actions} />
      {notice !== null && (
        <p className="bg-card min-h-[3.25rem] rounded-xl border px-[18px] py-3.5 text-[0.9375rem]" role="status"
          data-testid="video-state-notice">
          {notice === undefined ? <Skeleton className="inline-block h-4 w-96 max-w-full align-middle" /> : notice}</p>
      )}
      {figures.isError && <p className="text-destructive text-sm" role="alert">{t('videoPub.detail.figuresFailed')}</p>}

      {reviewing ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Figure testId="video-planned" label={t('videoPub.detail.planned')} value={planned === undefined ? undefined : n(planned)} />
          <Figure testId="video-frozen" label={t('videoPub.detail.frozenTaxed', { kudos: kudosName() })}
            value={!f ? undefined : f.amounts ? n(f.frozen) : '—'} />
          <Figure testId="video-days" label={t('videoPub.detail.afterReview')} value="—" />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Figure testId="video-planned" label={t('videoPub.detail.planned')} value={planned === undefined ? undefined : n(planned)} />
          <Figure testId="video-watched" label={t('videoPub.detail.watched')} value={f ? n(f.views) : undefined} />
          {ended ? (
            <>
              <Figure testId="video-left" value={unseen === null ? undefined : n(unseen)}
                label={t(unseen ? 'videoPub.detail.unseen' : 'videoPub.detail.leftPlain')} />
              <Figure testId="video-refund" value={!f ? undefined : f.amounts ? n(f.released) : '—'}
                label={!f ? <Skeleton className="inline-block h-3.5 w-24 align-middle" />
                  : f.released > 0 && f.releasedAt ? t('videoPub.detail.refundOn', { kudos: kudosName(),
                    date: shortDate(new Date(f.releasedAt), i18n.language) })
                    : t('videoPub.detail.refund', { kudos: kudosName() })} />
            </>
          ) : (
            <>
              <Figure testId="video-left" label={t('videoPub.detail.left')} warn={lowLeft}
                value={f ? n(f.remaining) : undefined} />
              <Figure testId="video-days" value={timeFigure.value} label={timeFigure.label} />
            </>
          )}
        </div>
      )}

      {!reviewing && (
        <>
          <p className="text-[0.9375rem]">{t('videoPub.detail.once')}</p>
          <section className="bg-card overflow-hidden rounded-2xl border" aria-labelledby="video-daily-title"
            data-testid="video-daily">
            <h2 id="video-daily-title" className="border-b px-4 py-3.5 text-base font-extrabold">
              {t('videoPub.detail.daily')}</h2>
            {daily.isPending ? (
              <div className="flex flex-col gap-px" aria-busy="true">
                {[0, 1, 2].map((i) => <div key={i} className="flex h-10 items-center px-4"><Skeleton className="h-3.5 w-full" /></div>)}
              </div>
            ) : daily.isError ? <p className="text-destructive px-4 py-3 text-sm" role="alert">{problemText(daily.error)}</p>
              : daily.data.length === 0 ? (
                <p className="text-muted-foreground flex h-10 items-center px-4 text-[0.9375rem]" data-testid="video-daily-none">
                  {t('videoPub.detail.dailyNone')}</p>
              ) : (
                <ul className="divide-border flex flex-col divide-y">
                  {daily.data.map((row) => {
                    const date = shortDate(new Date(`${row.day}T00:00:00`), i18n.language)
                    return (
                      <li key={row.day} className="flex h-10 items-center justify-between px-4 text-[0.9375rem]"
                        data-testid="video-daily-row" data-day={row.day}>
                        <span>{row.today ? t('videoPub.detail.dailyToday', { date }) : date}</span>
                        <span className="font-bold tabular-nums">{t('videoPub.detail.dailyPeople', { n: n(row.views) })}</span>
                      </li>
                    )
                  })}
                </ul>
              )}
          </section>
        </>
      )}

      <div className="flex flex-col gap-3" data-testid="video-submitted">
        <Line title={t('videoPub.detail.rows.video')} testId="video-line-video">
          {[name, t(`videoPub.shapesShort.${vertical ? 'vertical' : 'horizontal'}`), clock(publication.videoDurationSec)]
            .filter(Boolean).join(dot)}
        </Line>
        <Line title={t('videoPub.detail.rows.titles')} testId="video-line-titles">
          {titled.length === VIDEO_LANGUAGES.length ? t('videoPub.detail.titlesAll', { languages: languageNames(titled) })
            : t('videoPub.detail.titlesIn', { languages: languageNames(titled) })}
          {dot}
          {led.length === 0 ? t('videoPub.detail.leadNone') : t('videoPub.detail.leadLine', { lead: publication.lead ?? '',
            note: led.length === VIDEO_LANGUAGES.length ? t('videoPub.detail.leadAll')
              : t('videoPub.detail.leadIn', { languages: languageNames(led) }) })}
        </Line>
        <Line title={t('videoPub.detail.rows.audience')} testId="video-line-audience">
          {publication.audience === 'INVITED' ? t('videoPub.detail.invited') : (
            <>
              {t(`publishing.audience.places.${publication.placement}`)}{dot}
              {conditions.isPending ? <Skeleton className="inline-block h-3.5 w-48 align-middle" />
                : (conditions.data ?? []).length === 0 ? t('videoPub.detail.noConditions')
                  : t('videoPub.detail.conditions', { count: conditions.data!.length,
                    items: conditions.data!.map((condition) => conditionLine(condition).split(/[:：]/)[0])
                      .join(t('rows.publication.itemsJoin')) })}
            </>
          )}
        </Line>
        <Line title={t('videoPub.detail.rows.time')} testId="video-line-time">
          {publication.startAt && !reviewing
            ? t('videoPub.detail.started', { time: dateTime(publication.startAt, i18n.language, new Date(now)) })
            : t('videoPub.detail.notStartedLine')}
          {dot}
          {!f ? <Skeleton className="inline-block h-3.5 w-40 align-middle" />
            : ends ? t('videoPub.detail.endsAt', { time: dateTime(ends, i18n.language, new Date(now)) })
              : t('videoPub.detail.endsWhenFull')}
        </Line>
        {money && (
          <Line title={t('videoPub.detail.rows.fees')} testId="video-line-fees">
            {!f ? <Skeleton className="inline-block h-3.5 w-80 max-w-full align-middle" /> : [
              f.unit == null ? null : t(f.atFloor ? 'videoPub.detail.feeUnitFloor' : 'videoPub.detail.feeUnit',
                { unit: formatUnit(f.unit) }),
              audiencePrepaid ? t('videoPub.detail.feeAudience', { amount: formatKudos(audiencePrepaid.amount) }) : null,
              t('videoPub.detail.feeFrozen', { amount: formatKudos(f.frozen) }),
            ].filter(Boolean).join(dot)}
          </Line>
        )}
        {publication.audience === 'INVITED' && <InvitationsRow publicationId={id} />}
      </div>

      {toppingUp && f && <TopUpDialog publicationId={id} figures={f} onClose={() => setToppingUp(false)} />}
      {adding && (
        <NewQuizDialog open onOpenChange={(open) => { if (!open) setAdding(false) }}
          from={{ title: name, note: t('videoPub.addQuestions.carries'),
            create: async (title, kind) => {
              const out = await addQuestions(id, title, kind)
              void queryClient.invalidateQueries({ queryKey: videoFiguresQuery(id) })
              // Made before (another tab, a second click): the title and type asked now changed nothing, so say
              // which draft this is as the page lands on it.
              if (!out.created) notify.info(t('videoPub.addQuestions.existing'))
              return out
            } }} />
      )}
    </section>
  )
}


/** The most Takers the top-up's field takes (nine digits). */
const MOST_PEOPLE = 999_999_999
/** The most an amount here can be (under what any fee may be, `FeeProcesses.MAX_AMOUNT`). */
const MOST_KUDOS = 999_999_999_999
/** A row of the quote: the sentence, and the amounts' column as wide in every row and every state. */
const QUOTE_ROW = 'grid grid-cols-[minmax(0,1fr)_11.5rem] items-center gap-4'
const ACCOUNT_LINK = 'hover:bg-accent focus-visible:ring-ring inline-flex h-10 shrink-0 items-center rounded-full '
  + 'border px-4 text-[0.9375rem] font-bold outline-none focus-visible:ring-2'

/**
 * Words in a box as large as the largest of `reserve` (the other things this place can say, laid over one another
 * unseen): what is said changes, its box does not, at any width and in any font.
 */
function Roomy({ reserve, nowrap = false, children }: { reserve: string[]; nowrap?: boolean; children: ReactNode }) {
  return (
    <span className={cn('grid', nowrap && 'whitespace-nowrap')}>
      <span className="[grid-area:1/1]">{children}</span>
      {reserve.map((text, index) => (
        // Drawn by the style sheet, so that it is no text of the page (to a reader, a search or a test).
        <span key={index} aria-hidden data-reserve={text}
          className="invisible [grid-area:1/1] after:content-[attr(data-reserve)]" />
      ))}
    </span>
  )
}

/**
 * Q127 (board V4b): 「追加人数」 — more Takers booked at the price fixed at the submission. What it sets aside is the
 * server's (`QB_VIDEO_VIEWS_TOP_UP_QUOTE`, asked a moment after the typing stops); the rows and the line under them
 * keep their place whether a number is typed, the account covers it, or not.
 */
function TopUpDialog({ publicationId, figures, onClose }: { publicationId: string; figures: VideoFigures
  onClose: () => void }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const id = useId()
  const [text, setText] = useState('')
  const typed = text.trim().replace(/[,，]/g, '')
  const additional = /^\d+$/.test(typed) && Number(typed) > 0 ? Number(typed) : null
  const n = (count: number) => count.toLocaleString(i18n.language)
  const [asked, setAsked] = useState<number | null>(null)
  useEffect(() => {
    const timer = setTimeout(() => setAsked(additional), 400)
    return () => clearTimeout(timer)
  }, [additional])
  const quote = useQuery({ queryKey: [...videoFiguresQuery(publicationId), 'quote', figures.viewsPlanned, asked],
    queryFn: () => quoteViewsTopUp(publicationId, asked ?? 0), enabled: asked !== null && asked === additional,
    staleTime: 30_000, retry: false })
  const q = asked === additional && additional !== null ? quote.data : undefined
  const waiting = additional !== null && !q && !quote.isError
  const add = useMutation({
    mutationFn: () => topUpViews(publicationId, figures.viewsPlanned, additional ?? 0),
    onSuccess: async (out) => {
      notify.success(t('videoPub.topUp.done', { n: n(out.added) }))
      await Promise.all([queryClient.invalidateQueries({ queryKey: videoFiguresQuery(publicationId) }),
        queryClient.invalidateQueries({ queryKey: PUBLICATIONS_QUERY }),
        queryClient.invalidateQueries({ queryKey: prepaymentsQuery(publicationId) })])
      onClose()
    },
    // The number booked changed meanwhile, or the account is short: the page reads it again.
    onError: () => queryClient.invalidateQueries({ queryKey: videoFiguresQuery(publicationId) }),
  })
  const short = q !== undefined && q.shortfall > 0
  const unit = formatUnit(q?.unit ?? figures.unit ?? 0)
  // The most a number or an amount here can be (the field takes nine digits): what each line is given room for from
  // the moment the dialog opens, so that nothing in it changes its size as a number is typed and priced.
  const most = n(MOST_PEOPLE)
  const mostKudos = formatKudos(MOST_KUDOS)
  const amount = (value: number | undefined) => (
    <span className="shrink-0 font-bold tabular-nums">
      {value !== undefined ? formatKudos(value) : waiting ? <Skeleton className="inline-block h-4 w-20 align-middle" /> : '—'}
    </span>
  )
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !add.isPending) onClose() }}>
      <DialogContent data-testid="video-top-up-dialog">
        <form noValidate className="flex flex-col gap-4" onSubmit={(event) => {
          event.preventDefault()
          if (q && !short) add.mutate()
        }}>
          <DialogHeader>
            <DialogTitle>{t('videoPub.topUp.title')}</DialogTitle>
            <DialogDescription>{t('videoPub.topUp.text', { left: n(figures.remaining), unit })}</DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-3">
            <Label htmlFor={`${id}-additional`} className="text-[0.9375rem] font-bold">{t('videoPub.topUp.field')}</Label>
            <Input id={`${id}-additional`} inputMode="numeric" autoComplete="off" value={text} maxLength={9} autoFocus
              disabled={add.isPending} className="h-11 w-36 text-right text-base font-bold tabular-nums"
              data-testid="video-top-up-additional" onChange={(event) => setText(event.target.value)} />
            <span className="text-[0.9375rem]">{t('videoPub.views.people')}</span>
          </div>
          {/* Two columns: the sentence, and the amounts in a column as wide whatever they are (never wrapped). Each
              sentence is as high as its longest form in this language, whether or not a number is in it yet. */}
          <dl className="flex flex-col rounded-xl border px-[18px] py-2" data-testid="video-top-up-quote">
            <div className={cn(QUOTE_ROW, 'py-2')}>
              <dt className="text-[0.9375rem]">
                <Roomy reserve={[t(figures.atFloor ? 'videoPub.topUp.distributionFloor' : 'videoPub.topUp.distribution',
                  { count: most, unit })]}>
                  {t(figures.atFloor ? 'videoPub.topUp.distributionFloor' : 'videoPub.topUp.distribution',
                    { count: additional === null ? '—' : n(additional), unit })}
                </Roomy>
              </dt>
              <dd className="text-right whitespace-nowrap">{amount(q?.amount)}</dd>
            </div>
            <div className={cn(QUOTE_ROW, 'py-2')}>
              <dt className="text-[0.9375rem]">{t('videoPub.views.tax')}</dt>
              <dd className="text-right whitespace-nowrap">{amount(q?.tax)}</dd>
            </div>
            <div className={cn(QUOTE_ROW, 'border-t py-3')}>
              <dt className="font-extrabold">{t('videoPub.topUp.frozen')}</dt>
              <dd className="text-right text-base whitespace-nowrap" data-testid="video-top-up-total">{amount(q?.total)}</dd>
            </div>
          </dl>
          {/* What the account holds: as high as the longest of its sentences, and the place of 「去充值」 kept beside it
              whether or not the account is short. */}
          <div className="flex min-h-10 items-center justify-between gap-3 text-sm" data-testid="video-top-up-account"
            data-short={short ? 'true' : 'false'}>
            <span className={cn('min-w-0', short ? 'text-warning' : 'text-muted-foreground')}
              role={short || quote.isError || add.isError ? 'alert' : undefined}>
              <Roomy reserve={[t('videoPub.topUp.idle'),
                t('videoPub.topUp.short', { available: mostKudos, shortfall: mostKudos }),
                t('videoPub.topUp.after', { available: mostKudos, total: most, left: most })]}>
                {add.isError ? problemText(add.error) : quote.isError && asked === additional ? problemText(quote.error)
                  : !q ? t('videoPub.topUp.idle')
                    : short ? t('videoPub.topUp.short', { available: formatKudos(q.available), shortfall: formatKudos(q.shortfall) })
                      : t('videoPub.topUp.after', { available: formatKudos(q.available),
                        total: n(figures.viewsPlanned + q.additional), left: n(figures.remaining + q.additional) })}
              </Roomy>
            </span>
            {short ? spaLink(FEE_ACCOUNT_PATH, { 'data-testid': 'video-top-up-account-link', className: ACCOUNT_LINK,
              children: t('videoPub.views.topUp') })
              : <span aria-hidden className={cn(ACCOUNT_LINK, 'invisible')}>{t('videoPub.views.topUp')}</span>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={add.isPending} onClick={onClose}>{t('common.cancel')}</Button>
            {/* As wide whatever the number, so typing does not move 「取消」. */}
            <Button type="submit" disabled={!q || short || add.isPending}
              aria-busy={add.isPending || undefined} data-testid="video-top-up-confirm">
              <Roomy nowrap reserve={[t('videoPub.topUp.confirmPlain'), t('videoPub.topUp.confirm', { n: most })]}>
                {additional === null ? t('videoPub.topUp.confirmPlain') : t('videoPub.topUp.confirm', { n: n(additional) })}
              </Roomy>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
