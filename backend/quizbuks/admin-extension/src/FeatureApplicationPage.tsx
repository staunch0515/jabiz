import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import {
  Alert,
  AlertDescription,
  ApiError,
  Button,
  EXTENSION_NAMESPACE,
  Input,
  Label,
  PageState,
  Textarea,
  useAuth,
  type Filter,
} from '@jabiz/admin'
import { AfterDecision, LoadFailed } from './components'
import {
  decideFeatureApplication,
  grantFeatureApplication,
  readFeatureApplication,
  readFirstLaunch,
  readPendingFeatureApplications,
  type FeatureApplicationRow,
} from './feature-api'
import { QUEUE, useAfterDecision, useLabels, usePoints } from './hooks'
import { DICTIONARY, PATH, PERMISSION, SPONSOR_FEATURE_CASH, SPONSOR_FEATURE_PENDING } from './ids'

const problemOf = (e: unknown) => (e instanceof ApiError ? e.display : String(e))
const PAGE = 50
/** The most a reason may say (the column of `QbSponsorFeature.rejectReason`). */
const REASON_MAX = 500

/** A day as the board writes it ("9月3日", "September 3"), with the time when asked ("12月10日 09:40"). */
function useDates() {
  const { i18n } = useTranslation(EXTENSION_NAMESPACE)
  const language = i18n.language
  return (value: string | null | undefined, withTime = false) => {
    if (!value) return ''
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return ''
    return new Intl.DateTimeFormat(language, withTime
      ? { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
      : { month: 'long', day: 'numeric' }).format(date)
  }
}

function withItem(search: URLSearchParams, featureRowId: string) {
  const next = new URLSearchParams(search)
  next.set('item', featureRowId)
  return next.toString()
}

/**
 * Board O2 「开通申请」 (Q125, sponsor canvas 1797166659-0d83): the queue of the Sponsors' applications for reward
 * methods and features on the left, the first to arrive at the top, and the application chosen (`?item=`, the first by
 * default) on the right with what the decision rests on. The Sponsor's operator decides with the board's two buttons:
 * 「开通」 (for cash with the most per attempt, saved first) and 「不通过…」, which asks for the reason the Sponsor reads
 * and is mailed. Both are the platform's `APPROVAL_DECIDE`. The platform reads every operator's, by the operator
 * chosen, and decides none (F-S1b).
 */
export function FeatureReview({ filters, across }: { filters: Filter[]; across: boolean }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const featureLabel = useLabels(DICTIONARY.sponsorFeature)
  const date = useDates()
  const [search, setSearch] = useSearchParams()
  const queue = useInfiniteQuery({
    queryKey: [...QUEUE.featureApplications, 'list', across, filters],
    queryFn: ({ pageParam }) => readPendingFeatureApplications(pageParam, PAGE, undefined, filters, across),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const read = pages.reduce((n, page) => n + page.items.length, 0)
      return last.total != null && read < last.total ? read : undefined
    },
  })
  const rows = queue.data?.pages.flatMap((page) => page.items) ?? []
  const chosen = search.get('item') ?? rows[0]?.featureRowId ?? null

  let list
  if (queue.isPending) {
    list = <PageState kind="loading" />
  } else if (queue.isError) {
    list = <LoadFailed error={queue.error} onRetry={() => void queue.refetch()} />
  } else if (rows.length === 0) {
    list = <p className="text-muted-foreground border-t px-5 py-6" data-testid="feature-queue-empty">
      {t('featureApplications.nonePending')}</p>
  } else {
    list = (
      <ul className="m-0 list-none p-0">
        {rows.map((row) => {
          const current = row.featureRowId === chosen
          const joined = across && row.operatorName
            ? t('featureApplications.joinedAt', { date: date(row.approvedAt), operator: row.operatorName })
            : t('featureApplications.joined', { date: date(row.approvedAt) })
          return (
            <li key={row.featureRowId} data-testid="queue-feature" data-id={row.featureRowId}>
              <Link to={`?${withItem(search, row.featureRowId)}`} replace
                aria-current={current ? 'true' : undefined} data-testid="queue-feature-link"
                aria-label={t('featureApplications.open', { name: row.company ?? '',
                  feature: featureLabel(row.feature) })}
                className={`flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-l-4 px-5 py-3.5 text-inherit no-underline ${
                  current ? 'border-l-primary bg-muted' : 'hover:bg-muted/60 border-l-transparent'}`}
                onClick={(event) => {
                  event.preventDefault()
                  setSearch(new URLSearchParams(withItem(search, row.featureRowId)), { replace: true })
                }}>
                <span className="flex min-w-52 flex-[1_1_13rem] flex-col gap-0.5">
                  <strong className="text-[15px]">{row.company ?? ''}</strong>
                  <span className="text-muted-foreground text-[13px]">{row.approvedAt ? joined : ''}</span>
                </span>
                <span className="min-w-28 flex-none text-[15px] font-bold">{featureLabel(row.feature)}
                  {row.changeStatus === SPONSOR_FEATURE_PENDING && <span data-testid="queue-feature-change">
                    {` · ${t('featureApplications.changeTag')}`}</span>}</span>
                <span className="text-muted-foreground w-28 flex-none text-sm">{date(row.appliedAt)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <div className="flex flex-wrap items-start gap-5" data-testid="feature-review">
      <section aria-labelledby="feature-queue-h"
        className="bg-card min-w-0 flex-[1_1_32rem] overflow-hidden rounded-2xl border">
        <div className="flex items-baseline gap-3 px-5 py-4">
          <h2 id="feature-queue-h" className="m-0 flex-1 text-lg font-extrabold">{t(across ? 'featureApplications.queueTitleAcross' : 'featureApplications.queueTitle')}</h2>
          <span className="text-muted-foreground text-[13px]">{t('featureApplications.queueHint')}</span>
        </div>
        {list}
        {queue.hasNextPage && (
          <div className="border-t px-5 py-3">
            <Button variant="outline" size="sm" onClick={() => void queue.fetchNextPage()}
              disabled={queue.isFetchingNextPage} data-testid="feature-queue-more">{t('featureApplications.more')}</Button>
          </div>
        )}
      </section>
      <section aria-label={t('featureApplications.applicationRegion')}
        className="bg-card flex min-w-0 flex-[1_1_35rem] flex-col gap-4 rounded-2xl border p-6">
        {chosen
          ? <Application key={chosen} featureRowId={chosen} across={across} />
          : <p className="text-muted-foreground" data-testid="feature-application-pick">
            {queue.isPending ? '' : t('featureApplications.pick')}</p>}
      </section>
    </div>
  )
}

/** The application chosen: what it is, what the decision rests on, and the decision. */
function Application({ featureRowId, across }: { featureRowId: string; across: boolean }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const { can, entry } = useAuth()
  const queryClient = useQueryClient()
  const after = useAfterDecision()
  const featureLabel = useLabels(DICTIONARY.sponsorFeature)
  const statusLabel = useLabels(DICTIONARY.sponsorFeatureStatus)
  const points = usePoints()
  const date = useDates()
  const id = useId()
  const firstLaunch = useQuery({
    queryKey: ['qb-ext', 'first-launch', entry],
    queryFn: () => readFirstLaunch(entry),
    staleTime: Infinity,
  })
  const application = useQuery({
    queryKey: ['qb-ext', 'feature-application', featureRowId, across, firstLaunch.data],
    queryFn: () => readFeatureApplication(featureRowId, across, firstLaunch.data),
    enabled: firstLaunch.data !== undefined,
    refetchInterval: (query) => after.interval(query.state.data?.status === SPONSOR_FEATURE_PENDING
      || query.state.data?.changeStatus === SPONSOR_FEATURE_PENDING),
    refetchOnWindowFocus: false,
  })
  const [limit, setLimit] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [missing, setMissing] = useState<'limit' | 'reason' | null>(null)
  const reasonBox = useRef<HTMLTextAreaElement>(null)
  const decided = (status: string) => {
    after.decide(status)
    void application.refetch()
    void queryClient.invalidateQueries({ queryKey: QUEUE.featureApplications })
  }
  const grant = useMutation({
    mutationFn: ({ row, cashLimit }: { row: FeatureApplicationRow; cashLimit: string | null }) =>
      grantFeatureApplication(row, cashLimit),
    onSuccess: (output) => decided(output.status),
  })
  const reject = useMutation({
    mutationFn: (row: FeatureApplicationRow) => decideFeatureApplication(row.approvalRequestId!, 'REJECT', reason.trim()),
    onSuccess: (output) => decided(output.status),
  })

  if (firstLaunch.isError) return <LoadFailed error={firstLaunch.error} onRetry={() => void firstLaunch.refetch()} />
  if (application.isPending) return <PageState kind="loading" />
  if (application.isError) return <LoadFailed error={application.error} onRetry={() => void application.refetch()} />
  const a = application.data
  if (!a) return <PageState kind="notFound" description={t('featureApplications.notFound')} />

  // Q125b2: open cash applied for again to change its limit; the limit in force stays until the change is approved.
  const change = a.changeStatus === SPONSOR_FEATURE_PENDING
  const pending = (a.status === SPONSOR_FEATURE_PENDING || change) && !!a.approvalRequestId
  const mayDecide = !across && can(PERMISSION.reviewSponsor)
  const cash = a.feature === SPONSOR_FEATURE_CASH
  // A change starts from what the Sponsor would like (board O2b); the operator decides.
  const cashValue = limit ?? (change ? a.proposedCashLimit ?? a.requestedCashLimit : a.cashLimit) ?? ''
  const now = a.cashLimit ? Number(a.cashLimit).toLocaleString('en-US') : '—'
  const busy = grant.isPending || reject.isPending
  const facts: { key: string; label: string; value: string }[] = [
    { key: 'approvedAt', label: t('featureApplications.approvedAt'), value: !a.approvedAt
      ? t('featureApplications.approvedNot')
      : across
        ? t('featureApplications.approvedBy', { date: date(a.approvedAt), operator: a.operatorName ?? '' })
        : t('featureApplications.approvedYours', { date: date(a.approvedAt) }) },
    { key: 'verified', label: t('featureApplications.verified'), value: !a.verified
      ? t('featureApplications.verifiedNo')
      : a.verifiedDomain ? t('featureApplications.verifiedDomain', { domain: a.verifiedDomain })
        : t('featureApplications.verifiedYes') },
    // Board O2b: a change of open cash's limit, the limit in force and what the Sponsor would like.
    ...(change ? [
      { key: 'current', label: t('featureApplications.currentLimit'), value: !a.cashLimit
        ? t('featureApplications.limitNone')
        : a.cashLimitSetAt
          ? t('featureApplications.currentLimitSince', { limit: points(a.cashLimit), date: date(a.cashLimitSetAt) })
          : t('featureApplications.currentLimitPlain', { limit: points(a.cashLimit) }) },
      { key: 'wanted', label: t('featureApplications.wantedLimit'), value: a.requestedCashLimit
        ? t('featureApplications.wantedLimitValue', { limit: points(a.requestedCashLimit) })
        : t('featureApplications.wantedNone') },
    ] : []),
    { key: 'granted', label: t('featureApplications.granted'), value: a.usable.length === 0
      ? t('featureApplications.grantedNone')
      : a.usable.map(featureLabel).join(t('featureApplications.grantedSeparator')) },
    { key: 'publications', label: t('featureApplications.publications'), value: t('featureApplications.publicationsValue',
      { running: a.runningPublications.toLocaleString(), ended: a.endedPublications.toLocaleString() }) },
    { key: 'reports', label: t('featureApplications.reports'), value: a.reports === 0
      ? t('featureApplications.reportsNone') : t('featureApplications.reportsValue', { n: a.reports.toLocaleString() }) },
    { key: 'last', label: t(change ? 'featureApplications.lastChange' : 'featureApplications.last'), value: a.rejectReason && a.decidedAt
      ? t('featureApplications.lastRejected', { date: date(a.decidedAt), reason: a.rejectReason })
      : t('featureApplications.lastNone') },
  ]

  const onGrant = () => {
    setMissing(null)
    if (cash && !/^[0-9]+$/.test(cashValue.trim())) {
      setMissing('limit')
      return
    }
    grant.mutate({ row: a, cashLimit: cash ? cashValue.trim() : null })
  }
  const onReject = () => {
    setMissing(null)
    if (!rejecting) {
      setRejecting(true)
      return
    }
    if (!reason.trim()) {
      setMissing('reason')
      reasonBox.current?.focus()
      return
    }
    reject.mutate(a)
  }

  let decision
  if (after.decided && (pending || after.levelOnly)) {
    decision = <AfterDecision after={after} onRetry={() => {
      after.retry()
      void application.refetch()
    }} />
  } else if (!pending) {
    decision = (
      <p data-testid="feature-application-not-pending">
        {t('featureApplications.notPending', { status: statusLabel(a.status) })}
      </p>
    )
  } else if (!mayDecide) {
    decision = <p className="text-muted-foreground text-sm" data-testid="feature-application-read-only">
      {t('featureApplications.readOnly')}</p>
  } else {
    const problem = grant.error ?? reject.error
    decision = (
      <>
        {rejecting && (
          <div className="border-destructive/40 flex flex-col gap-1.5 rounded-xl border px-4 py-3.5">
            <Label htmlFor={`${id}-reason`} className="text-sm font-bold">{t('featureApplications.reason')}</Label>
            <Textarea ref={reasonBox} id={`${id}-reason`} value={reason} rows={3} maxLength={REASON_MAX} autoFocus
              aria-invalid={missing === 'reason' || undefined} data-testid="feature-application-reason"
              aria-describedby={missing === 'reason' ? `${id}-reason-required` : undefined}
              onChange={(event) => {
                setReason(event.target.value)
                if (missing === 'reason' && event.target.value.trim()) setMissing(null)
              }} />
            {missing === 'reason' && <span id={`${id}-reason-required`} className="text-destructive text-sm"
              role="alert" data-testid="feature-application-reason-required">
              {t('featureApplications.reasonRequired')}</span>}
            <span className="text-muted-foreground text-[13px] leading-relaxed">
              {change ? t('featureApplications.changeReasonHint', { now }) : t('featureApplications.reasonHint')}</span>
          </div>
        )}
        {problem && (
          <Alert variant="destructive" data-testid="feature-application-problem">
            <AlertDescription>{problemOf(problem)}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap justify-end gap-2.5">
          <Button variant="outline" className="text-destructive" onClick={onReject} disabled={busy}
            aria-busy={reject.isPending || undefined} data-testid="feature-application-reject">
            {t('featureApplications.reject')}</Button>
          <Button onClick={onGrant} disabled={busy} aria-busy={grant.isPending || undefined}
            data-testid="feature-application-grant">
            {grant.isPending ? t('featureApplications.granting')
              : t(change ? 'featureApplications.changeGrant' : 'featureApplications.grant')}</Button>
        </div>
      </>
    )
  }

  return (
    <div className="flex flex-col gap-4" data-testid="feature-application" data-status={a.status}
      data-id={a.featureRowId}>
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground text-[13px] font-bold" data-testid="feature-application-sponsor">
          {t('featureApplications.applied', { company: a.company ?? '', at: date(a.appliedAt, true) })}</span>
        <h2 className="m-0 text-[22px] font-extrabold">{t(change ? 'featureApplications.changeTitle'
          : 'featureApplications.title', { feature: featureLabel(a.feature) })}</h2>
        <span className="text-[15px] leading-relaxed" data-testid="feature-application-what">
          {change ? t('featureApplications.changeWhat')
            : t(`featureApplications.what.${a.feature}`, { defaultValue: '' })}</span>
      </div>
      <dl className="m-0 grid grid-cols-[150px_1fr]" data-testid="feature-application-facts">
        {facts.map((fact) => (
          <div key={fact.key} className="contents" data-testid={`feature-fact-${fact.key}`}>
            <dt className="text-muted-foreground border-t py-2.5 text-sm">{fact.label}</dt>
            <dd className="m-0 border-t py-2.5 text-[15px]">{fact.value}</dd>
          </div>
        ))}
      </dl>
      {a.note && (
        <div className="bg-muted flex flex-col gap-1 rounded-xl px-4 py-3.5" data-testid="feature-application-note">
          <span className="text-muted-foreground text-[13px] font-bold">{t('featureApplications.note')}</span>
          <span className="text-[15px] leading-relaxed whitespace-pre-wrap">{a.note}</span>
        </div>
      )}
      {cash && (pending && mayDecide ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-limit`} className="text-sm font-bold">
            {t(change ? 'featureApplications.newLimit' : 'featureApplications.limit')}</Label>
          <Input id={`${id}-limit`} value={cashValue} inputMode="numeric" maxLength={18} autoComplete="off"
            className="w-50" aria-invalid={missing === 'limit' || undefined} data-testid="feature-application-limit-input"
            onChange={(event) => setLimit(event.target.value)} />
          <span className="text-muted-foreground text-[13px] leading-relaxed">
            {change ? t(a.requestedCashLimit ? 'featureApplications.newLimitHint'
              : 'featureApplications.newLimitHintPlain', { now }) : t('featureApplications.limitHint')}</span>
          {missing === 'limit' && <span className="text-destructive text-sm" role="alert">
            {t('featureApplications.limitRequired')}</span>}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-bold">{t('featureApplications.limit')}</span>
          <span data-testid="feature-application-limit-value">
            {a.cashLimit ? points(a.cashLimit) : t('featureApplications.limitNone')}</span>
        </div>
      ))}
      {decision}
    </div>
  )
}

/** The page an application had of its own before O2 drew it beside the queue: its links open it there. */
export default function FeatureApplicationPage() {
  const { featureRowId = '' } = useParams()
  return <Navigate to={PATH.featureApplication(featureRowId)} replace />
}
