import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import {
  Alert,
  AlertDescription,
  ApiError,
  ApprovalPanel,
  Button,
  DescriptionList,
  EXTENSION_NAMESPACE,
  Input,
  Label,
  PageHeader,
  PageState,
  useAuth,
  type DescriptionItem,
} from '@jabiz/admin'
import { AfterDecision, LoadFailed, Section, StatusBadge } from './components'
import { readFeatureApplication, setCashLimit, type FeatureApplicationRow } from './feature-api'
import { QUEUE, useAfterDecision, useLabels, usePoints, when } from './hooks'
import { DICTIONARY, PATH, PERMISSION, SPONSOR_FEATURE_CASH, SPONSOR_FEATURE_PENDING } from './ids'

const problemOf = (e: unknown) => (e instanceof ApiError ? e.display : String(e))

/**
 * One application for a reward method or feature (Q125, board O2 「开通申请」) as the Sponsor's operator decides it:
 * the item, what the Sponsor wrote, and what the decision rests on (when they joined, whether their company is verified,
 * what is open to them, their publications, the Takers' reports, the last decision on the item). For cash the operator
 * sets the most one attempt may win before opening it. The decision is the platform's `ApprovalPanel`; a rejection
 * takes a reason, which the Sponsor reads and is mailed.
 */
export default function FeatureApplicationPage() {
  const { t, i18n } = useTranslation(EXTENSION_NAMESPACE)
  const { featureRowId = '' } = useParams()
  const { can } = useAuth()
  const queryClient = useQueryClient()
  const after = useAfterDecision()
  const featureLabel = useLabels(DICTIONARY.sponsorFeature)
  const statusLabel = useLabels(DICTIONARY.sponsorFeatureStatus)
  const points = usePoints()
  const application = useQuery({
    queryKey: ['qb-ext', 'feature-application', featureRowId],
    queryFn: () => readFeatureApplication(featureRowId),
    refetchInterval: (query) => after.interval(query.state.data?.status === SPONSOR_FEATURE_PENDING),
    refetchOnWindowFocus: false,
  })

  const back = (
    <Button variant="ghost" size="sm" asChild>
      <Link to={`${PATH.reviews}?tab=features`}><ArrowLeft aria-hidden />{t('featureApplications.back')}</Link>
    </Button>
  )
  if (application.isPending) return <PageState kind="loading" />
  if (application.isError) return <LoadFailed error={application.error} onRetry={() => void application.refetch()} />
  if (!application.data) {
    return (
      <div className="flex flex-col gap-4">{back}
        <PageState kind="notFound" description={t('featureApplications.notFound')} />
      </div>
    )
  }
  const a = application.data
  const pending = a.status === SPONSOR_FEATURE_PENDING && !!a.approvalRequestId
  const facts: DescriptionItem[] = [
    { key: 'approvedAt', label: t('featureApplications.approvedAt'), value: when(a.approvedAt) },
    { key: 'verified', label: t('featureApplications.verified'),
      value: t(a.verified ? 'featureApplications.verifiedYes' : 'featureApplications.verifiedNo') },
    { key: 'granted', label: t('featureApplications.granted'), value: a.granted.length === 0
      ? t('featureApplications.grantedNone')
      : new Intl.ListFormat(i18n.language, { type: 'unit' }).format(a.granted.map(featureLabel)) },
    { key: 'publications', label: t('featureApplications.publications'), value: t('featureApplications.publicationsValue',
      { running: a.runningPublications.toLocaleString(), ended: a.endedPublications.toLocaleString() }) },
    { key: 'reports', label: t('featureApplications.reports'), value: a.reports.toLocaleString() },
    { key: 'last', label: t('featureApplications.last'), value: a.rejectReason && a.decidedAt
      ? t('featureApplications.lastRejected', { at: when(a.decidedAt), reason: a.rejectReason })
      : t('featureApplications.lastNone') },
  ]
  const decided = (status: string) => {
    after.decide(status)
    void application.refetch()
    void queryClient.invalidateQueries({ queryKey: QUEUE.featureApplications })
  }
  const mayDecide = can(PERMISSION.reviewSponsor)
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
    decision = <p className="text-muted-foreground text-sm">{t('featureApplications.notAllowed')}</p>
  } else {
    decision = (
      <>
        <p className="text-muted-foreground text-sm">{t('featureApplications.decisionHint')}</p>
        <ApprovalPanel requestId={a.approvalRequestId!} onDecided={decided} />
      </>
    )
  }
  return (
    <div className="flex flex-col gap-4" data-testid="feature-application" data-status={a.status}>
      <div>{back}</div>
      <PageHeader title={t('featureApplications.title', { feature: featureLabel(a.feature) })} className="pb-0"
        description={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span data-testid="feature-application-sponsor">{a.company ?? ''}</span>
            <StatusBadge code={a.status} label={statusLabel(a.status)} testId="feature-application-status" />
            <span className="text-muted-foreground text-sm">{when(a.appliedAt)}</span>
          </span>
        } />
      <Section title={t('featureApplications.facts')} testId="feature-application-facts">
        <DescriptionList items={facts} columns={2} />
      </Section>
      <Section title={t('featureApplications.note')} testId="feature-application-note">
        {a.note ? <p className="whitespace-pre-wrap">{a.note}</p>
          : <p className="text-muted-foreground text-sm">{t('featureApplications.noteNone')}</p>}
      </Section>
      {a.feature === SPONSOR_FEATURE_CASH && (
        <Section title={t('featureApplications.limit')} testId="feature-application-limit">
          {pending && mayDecide
            ? <CashLimitForm application={a} onSaved={() => void application.refetch()} />
            : <p data-testid="feature-application-limit-value">
              {a.cashLimit ? points(a.cashLimit) : t('featureApplications.limitNone')}</p>}
        </Section>
      )}
      <Section title={t('featureApplications.decision')} testId="feature-application-decision">{decision}</Section>
    </div>
  )
}

/** The cash limit, saved on the application before it is opened (QB_SPONSOR_FEATURE_LIMIT_SET). */
function CashLimitForm({ application, onSaved }: { application: FeatureApplicationRow; onSaved: () => void }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const id = useId()
  const [value, setValue] = useState(application.cashLimit ?? '')
  const save = useMutation({ mutationFn: () => setCashLimit(application.featureRowId, value.trim()), onSuccess: onSaved })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }
  return (
    <form className="flex max-w-sm flex-col gap-2" onSubmit={submit} data-testid="feature-application-limit-form">
      <Label htmlFor={`${id}-limit`}>{t('featureApplications.limit')}</Label>
      <Input id={`${id}-limit`} value={value} required inputMode="numeric" maxLength={18} autoComplete="off"
        pattern="[0-9]+" data-testid="feature-application-limit-input"
        onChange={(event) => setValue(event.target.value)} />
      <p className="text-muted-foreground text-sm">{t('featureApplications.limitHint')}</p>
      {save.isError && (
        <Alert variant="destructive" data-testid="feature-application-limit-problem">
          <AlertDescription>{problemOf(save.error)}</AlertDescription>
        </Alert>
      )}
      {save.isSuccess && (
        <p role="status" className="text-sm" data-testid="feature-application-limit-saved">
          {t('featureApplications.limitSaved')}</p>
      )}
      <div>
        <Button type="submit" variant="outline" disabled={save.isPending} aria-busy={save.isPending || undefined}
          data-testid="feature-application-limit-save">{t('featureApplications.limitSave')}</Button>
      </div>
    </form>
  )
}
