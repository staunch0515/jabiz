import { useEnvironment } from '@jabiz/client'
import { Badge, Button, Checkbox, Label, Skeleton, Textarea } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { readYourOperator, YOUR_OPERATOR_QUERY } from '../profile/api'
import { REWARD_SETTINGS_QUERY } from '../publishing/api'
import { isFirstLaunch, useRewardSettings } from '../publishing/useRewardSettings'
import { formatKudos } from '../qb/kudos'
import { problemText } from '../qb/problems'
import { applyForFeature, FEATURES_QUERY, NOTE_LENGTH, readFeatures, type Feature, type FeatureRow } from './features'
import './messages'

/** A day as the boards write it ("12月10日", "December 10"). */
const day = (iso: string, language: string) =>
  new Date(iso).toLocaleDateString(language, { month: 'long', day: 'numeric' })

/** How a row stands on the board: open, in review, not approved, or never applied for. */
type State = 'on' | 'wait' | 'no' | 'off'

const STATE_BADGE: Record<State, 'success' | 'warning' | 'outline' | 'secondary'> = {
  on: 'success', wait: 'warning', no: 'outline', off: 'secondary',
}

/** 「未通过」 is the boards' soft red pill (#fdecea / #9b1c1c, desk.css), like the other three states, not a solid one. */
const STATE_CLASS: Partial<Record<State, string>> = { no: 'bg-qb-desk-bad' }

/**
 * 「奖励方式与功能」 (Q125, boards S30–32): the seven items, each open (by default or by the operator: with the cap for
 * Kudos and cash, or the day it was opened), in review since a day, not approved with the operator's reason and 「再申请」,
 * or not open with 「申请开通」. Applying opens the form under the list (showApply): what the item is, a note for the
 * operator, and the box that the item's rules were read; the server decides (one in review at a time, none for an item
 * open already).
 */
export function FeaturesSection() {
  const { t, i18n } = useTranslation(SPONSOR)
  const firstLaunch = isFirstLaunch(useEnvironment())
  const features = useQuery({ queryKey: [...FEATURES_QUERY, firstLaunch], queryFn: () => readFeatures(firstLaunch) })
  const rewards = useRewardSettings()
  const operator = useQuery({ queryKey: YOUR_OPERATOR_QUERY, queryFn: readYourOperator, staleTime: 60_000 })
  const [applying, setApplying] = useState<Feature | null>(null)
  const operatorName = operator.data?.name || t('company.profile.features.yourOperator')
  const failed = features.isError || rewards.isError

  const stateOf = (row: FeatureRow): { state: State; label: string; note?: string; noteDanger?: boolean;
    action?: string } => {
    const given = row.status !== 'GRANTED' && (row.byDefault
      || (rewards.data?.methods as readonly string[] | undefined ?? []).includes(row.feature))
    if (row.status === 'GRANTED' || given) {
      const cap = row.feature === 'PLATFORM' ? rewards.data?.maxRewardPerAttempt
        : row.feature === 'SPONSOR_CASH' ? rewards.data?.maxCashPerAttempt : null
      const label = cap != null ? t('company.profile.features.openMax', { amount: formatKudos(cap) })
        : row.status === 'GRANTED' && row.source === 'APPLICATION' && row.decidedAt
          ? t('company.profile.features.openOn', { day: day(row.decidedAt, i18n.language) })
          : t('company.profile.features.open')
      return { state: 'on', label }
    }
    if (row.status === 'PENDING') {
      return { state: 'wait', note: t('company.profile.features.pendingNote'),
        label: row.appliedAt ? t('company.profile.features.pendingOn', { day: day(row.appliedAt, i18n.language) })
          : t('company.profile.features.pending') }
    }
    if (row.status === 'REJECTED') {
      return { state: 'no', action: t('company.profile.features.applyAgain'), noteDanger: true,
        note: row.rejectReason ? t('company.profile.features.reason', { reason: row.rejectReason }) : undefined,
        label: row.decidedAt ? t('company.profile.features.rejectedOn', { day: day(row.decidedAt, i18n.language) })
          : t('company.profile.features.rejected') }
    }
    return { state: 'off', label: t('company.profile.features.closed'), action: t('company.profile.features.apply') }
  }

  return (
    <>
      <section aria-labelledby="company-methods-title" data-testid="company-methods"
        className="bg-card flex flex-col rounded-xl border">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b px-5 py-4">
          <h2 id="company-methods-title" className="text-lg font-bold">{t('company.profile.features.title')}</h2>
          <p className="text-muted-foreground text-xs leading-relaxed" data-testid="company-methods-how">
            {t('company.profile.features.how', { operator: operatorName })}</p>
        </div>
        {features.isPending || rewards.isPending ? (
          <div className="flex flex-col gap-2 px-5 py-4" data-testid="company-methods-loading" aria-busy="true">
            <Skeleton className="h-4 w-3/4" /><Skeleton className="h-4 w-1/2" /><Skeleton className="h-4 w-2/3" />
          </div>
        ) : failed ? (
          <div role="status" className="flex items-center gap-3 px-5 py-4 text-sm" data-testid="company-methods-error">
            <span className="text-muted-foreground flex-1">{t('company.profile.failed')}</span>
            <Button variant="outline" size="sm" onClick={() => { void features.refetch(); void rewards.refetch() }}>
              {t('company.profile.retry')}</Button>
          </div>
        ) : (
          <ul className="flex flex-col divide-y">
            {features.data.map((row) => {
              const s = stateOf(row)
              return (
                <li key={row.feature} data-testid={`company-method-${row.feature}`} data-state={s.state}
                  className="grid gap-x-5 gap-y-1.5 px-5 py-3 md:grid-cols-[9rem_minmax(0,1fr)_12rem_8rem] md:items-center">
                  <span className="font-bold">{t(`company.profile.features.names.${row.feature}`)}</span>
                  <span className="flex flex-col gap-1">
                    <span className="text-sm">{t(`company.profile.features.what.${row.feature}`)}</span>
                    {s.note && (
                      <span className={s.noteDanger ? 'text-destructive text-[13px] leading-relaxed whitespace-pre-wrap'
                        : 'text-muted-foreground text-[13px] leading-relaxed'}
                      data-testid={`company-method-${row.feature}-note`}>{s.note}</span>
                    )}
                  </span>
                  <span>
                    <Badge variant={STATE_BADGE[s.state]} className={`text-xs font-bold ${STATE_CLASS[s.state] ?? ''}`}
                      data-testid={`company-method-${row.feature}-state`}>{s.label}</Badge>
                  </span>
                  <span className="flex md:justify-end">
                    {s.action && (
                      <Button variant="outline" size="sm" className="rounded-full"
                        data-testid={`company-method-${row.feature}-apply`} aria-expanded={applying === row.feature}
                        onClick={() => setApplying(row.feature)}>
                        {s.action}
                      </Button>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
      {applying && (
        <ApplyForm key={applying} feature={applying} operator={operatorName} onClose={() => setApplying(null)} />
      )}
    </>
  )
}

/** The application of one item (board S30–32 with showApply): under the list, opened by 「申请开通」 / 「再申请」. */
function ApplyForm({ feature, operator, onClose }: { feature: Feature; operator: string; onClose: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const client = useQueryClient()
  const heading = useRef<HTMLHeadingElement>(null)
  const [note, setNote] = useState('')
  const [read, setRead] = useState(false)
  const [unread, setUnread] = useState(false)
  const name = t(`company.profile.features.names.${feature}`)
  useEffect(() => {
    heading.current?.scrollIntoView?.({ block: 'nearest' })
    heading.current?.focus()
  }, [])
  const apply = useMutation({
    mutationFn: () => applyForFeature(feature, note, read),
    onSuccess: async () => {
      await Promise.all([client.invalidateQueries({ queryKey: FEATURES_QUERY }),
        client.invalidateQueries({ queryKey: REWARD_SETTINGS_QUERY })])
      onClose()
    },
  })
  const submit = () => {
    if (!read) {
      setUnread(true)
      return
    }
    apply.mutate()
  }
  return (
    <section aria-labelledby={`${id}-title`} data-testid="company-apply"
      className="bg-card border-primary flex flex-col gap-3.5 rounded-xl border-2 px-6 py-5">
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} ref={heading} tabIndex={-1} className="text-lg font-bold outline-none">
          {t('company.profile.features.applyTitle', { name })}</h2>
        <p className="text-muted-foreground text-[13px] leading-relaxed">
          {t('company.profile.features.applyHow', { operator })}</p>
      </div>
      <p className="bg-muted rounded-xl px-4 py-3.5 leading-relaxed" data-testid="company-apply-rules">
        {t(`company.profile.features.rules.${feature}`)}</p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-note`} className="font-bold">{t('company.profile.features.note')}</Label>
        <Textarea id={`${id}-note`} rows={3} maxLength={NOTE_LENGTH} value={note} data-testid="company-apply-note"
          onChange={(event) => setNote(event.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-start gap-3 rounded-xl border px-3.5 py-3">
          <Checkbox id={`${id}-read`} checked={read} className="mt-0.5" data-testid="company-apply-read"
            aria-invalid={unread || undefined} aria-describedby={unread ? `${id}-unread` : undefined}
            onCheckedChange={(checked) => { setRead(checked === true); setUnread(false) }} />
          <Label htmlFor={`${id}-read`} className="leading-relaxed font-normal">
            {t('company.profile.features.read', { name })}</Label>
        </div>
        {unread && <span id={`${id}-unread`} role="alert" className="text-destructive text-sm"
          data-testid="company-apply-unread">{t('company.profile.features.readFirst')}</span>}
      </div>
      {apply.isError && (
        <p role="alert" className="text-destructive text-sm" data-testid="company-apply-error">
          {problemText(apply.error)}</p>
      )}
      <div className="flex justify-end gap-2.5">
        <Button variant="outline" onClick={onClose} data-testid="company-apply-cancel">
          {t('company.profile.features.cancel')}</Button>
        <Button onClick={submit} disabled={apply.isPending} data-testid="company-apply-submit">
          {t('company.profile.features.submit')}</Button>
      </div>
    </section>
  )
}
