import { cn, Input, Label, Skeleton } from '@jabiz/ui'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { formatKudos } from '../../qb/kudos'
import { FEE_ACCOUNT_PATH } from '../../shell/paths'
import { spaLink } from '../../shell/links'
import type { AudienceCount, FundsCheck } from '../api'
import { formatUnit } from '../FundsPanel'
import './messages'

/** What the booked number is set against: the Takers matching now, the invited list, or nothing (by link only). */
export type Reach = { kind: 'count'; count: AudienceCount | null; pending: boolean }
  | { kind: 'invited'; total: number | null }
  | { kind: 'linkOnly' }

/**
 * Q127 (boards V2, V2b): 「人数与费用」 — how many Takers the video is booked for and what submitting sets aside for
 * it, as the server works it out for the saved draft (`QB_PUBLICATION_FUNDS_CHECK`; the page adds nothing up itself
 * except the tax, the total less the items before tax). Every row keeps its place and height in every state: a figure
 * not known yet is a grey bar, the account's line turns into the shortfall with 「去充值」 in the same box.
 */
export function ViewsFees({ id, value, onChange, disabled, problem, planned, typedWrong, seconds, funds, billable,
  endMissing, reach }: {
  id: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  problem?: string
  /** The whole number typed; none while empty or not a number. */
  planned: number | null
  typedWrong: boolean
  /** `qb.exposure.seconds` as the save told it; none until a save or a check answered. */
  seconds: number | null
  /** The funds check of the saved draft; null while there is no draft yet. */
  funds: { data: FundsCheck | undefined; failed: boolean; stale: boolean } | null
  /** The names of the conditions charged per day that the draft uses. */
  billable: string[]
  endMissing: boolean
  reach: Reach
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const n = (count: number) => count.toLocaleString(i18n.language)
  const check = funds?.data
  // The fee per Taker who watched: the exposure fee (its amount the distribution fee's floor), whichever purpose the
  // server books it under.
  const distribution = check?.items.find((item) => item.purpose === 'EXPOSURE' || item.purpose === 'DISTRIBUTION') ?? null
  const audience = check?.items.find((item) => item.purpose === 'AUDIENCE') ?? null
  // Before tax: the server sets the exposure fee aside whole (its `amount` is with tax and nothing is charged from it
  // until Takers watch, so `chargeAmount` is 0) and tells the amount per Taker and how many were bought.
  const beforeTax = (item: FundsCheck['items'][number]) => item.purpose === 'EXPOSURE' && item.unit != null
    && item.purchased != null ? Math.min(item.amount, Math.floor(item.purchased * item.unit)) : item.chargeAmount
  const tax = check ? check.total - check.items.reduce((sum, item) => sum + beforeTax(item), 0) : null
  const figure = (amount: number | null | undefined, testId: string) => (
    <span className={cn('shrink-0 font-bold tabular-nums', funds?.stale && 'opacity-60')} data-testid={testId}>
      {amount == null ? <Skeleton className="inline-block h-4 w-20 align-middle" /> : formatKudos(amount)}
    </span>
  )
  const short = check !== undefined && !check.enough && check.total > 0
  const reachLine = (() => {
    if (planned === null) return t('videoPub.views.reachNone')
    if (reach.kind === 'linkOnly') return t('videoPub.views.reachLinkOnly', { planned: n(planned) })
    if (reach.kind === 'invited') return t('videoPub.views.reachInvited', { n: reach.total === null ? '…' : n(reach.total) })
    const count = reach.count
    if (!count) return t('videoPub.views.reachNone')
    if (count.count === null) {
      return count.fewerThan === null ? t('videoPub.views.reachNone')
        : t('videoPub.views.reachFewer', { n: n(count.fewerThan), planned: n(planned) })
    }
    if (planned > count.count) return t('videoPub.views.reachOver', { n: n(count.count) })
    return t('videoPub.views.reach', { n: n(count.count), planned: n(planned) })
  })()
  const over = planned !== null && reach.kind === 'count' && reach.count?.count != null && planned > reach.count.count
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[0.9375rem]" data-testid="video-views-intro">
        {seconds == null ? t('videoPub.views.introPlain') : t('videoPub.views.intro', { seconds })}</p>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-3">
          <Label htmlFor={`${id}-views`} className="text-[0.9375rem] font-bold">{t('videoPub.views.field')}</Label>
          <Input id={`${id}-views`} value={value} inputMode="numeric" autoComplete="off" maxLength={9} disabled={disabled}
            className="h-10 w-36 text-right text-base font-bold tabular-nums" data-testid="video-views"
            aria-invalid={typedWrong || problem ? true : undefined} aria-describedby={`${id}-views-note`}
            onChange={(event) => onChange(event.target.value)} />
          <span className="text-[0.9375rem]">{t('videoPub.views.people')}</span>
        </div>
        {/* One line kept for what is wrong with the number, so its appearing moves nothing. */}
        <p id={`${id}-views-note`} className="text-destructive min-h-5 text-sm" data-testid="video-views-problem">
          {typedWrong ? t('videoPub.views.wholeNumber') : problem ?? ''}</p>
      </div>

      {funds === null ? (
        <p className="text-muted-foreground rounded-xl border px-[18px] py-4 text-sm" data-testid="video-fees-none">
          {t('videoPub.views.afterSave')}</p>
      ) : funds.failed && !check ? (
        <p className="text-muted-foreground rounded-xl border px-[18px] py-4 text-sm" role="alert"
          data-testid="video-fees-failed">{t('videoPub.views.failed')}</p>
      ) : (
        <dl className="flex flex-col rounded-xl border px-[18px] py-2" data-testid="video-fees" aria-busy={!check}>
          <div className="flex items-start justify-between gap-4 py-2.5" data-testid="video-fee-distribution">
            <dt className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[0.9375rem]">
                {distribution && distribution.unit != null && planned !== null
                  ? t(distribution.atFloor ? 'videoPub.views.distributionFloor' : 'videoPub.views.distribution',
                    { count: n(planned), unit: formatUnit(distribution.unit) })
                  : t('videoPub.views.distributionPlain')}
              </span>
              <span className="text-muted-foreground text-sm">{t('videoPub.views.distributionNote')}</span>
            </dt>
            <dd className="shrink-0 whitespace-nowrap">{figure(check ? (distribution ? beforeTax(distribution) : 0) : null, 'video-fee-distribution-amount')}</dd>
          </div>
          {/* The row of the conditions charged per day is there whenever the draft uses one, its amount a note until the
              end date is given (board V2b). */}
          {(billable.length > 0 || audience) && (
            <div className="flex items-start justify-between gap-4 py-2.5" data-testid="video-fee-audience">
              <dt className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[0.9375rem]">
                  {billable.length > 0 ? t('videoPub.views.audience', { items: billable.join(t('rows.publication.itemsJoin')) })
                    : t('videoPub.views.audiencePlain')}
                </span>
                <span className="text-muted-foreground text-sm">
                  {t(endMissing ? 'videoPub.views.audiencePendingNote' : 'videoPub.views.audienceNote')}</span>
              </dt>
              <dd className="shrink-0 whitespace-nowrap">{endMissing
                ? <span className="text-muted-foreground shrink-0 text-[0.9375rem]" data-testid="video-fee-audience-pending">
                  {t('videoPub.views.audiencePending')}</span>
                : figure(check ? audience?.chargeAmount ?? 0 : null, 'video-fee-audience-amount')}</dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-4 py-2.5" data-testid="video-fee-tax">
            <dt className="text-[0.9375rem]">{t('videoPub.views.tax')}</dt>
            <dd className="shrink-0 whitespace-nowrap">{figure(tax, 'video-fee-tax-amount')}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 border-t py-3" data-testid="video-fee-total">
            <dt className="font-extrabold">{t('videoPub.views.total')}</dt>
            <dd className="shrink-0 text-base whitespace-nowrap">{figure(check?.total, 'video-fee-total-amount')}</dd>
          </div>
        </dl>
      )}

      {/* The account's line: the same box, as high, whether it is enough or not (board V2b): room for the two lines
          the short account's sentence takes beside its button. */}
      {funds !== null && (
        <div data-testid="video-funds" data-short={short ? 'true' : 'false'} role={short ? 'status' : undefined}
          className={cn('flex min-h-[4.0625rem] items-center justify-between gap-3 rounded-xl px-[18px] py-2.5 text-[0.9375rem]',
            short ? 'bg-warning/15' : 'bg-muted/60')}>
          <span className="min-w-0">
            {!check ? <Skeleton className="inline-block h-4 w-56 align-middle" />
              : short ? t('videoPub.views.short', { available: formatKudos(check.available), shortfall: formatKudos(check.shortfall) })
                : t(check.billingMode === 'POSTPAID' ? 'videoPub.views.availablePostpaid' : 'videoPub.views.available',
                  { amount: formatKudos(check.available) })}
          </span>
          {short && check?.billingMode === 'PREPAID' && spaLink(FEE_ACCOUNT_PATH, {
            'data-testid': 'video-funds-topup',
            className: 'bg-foreground text-background focus-visible:ring-ring inline-flex h-10 shrink-0 items-center '
              + 'rounded-full px-4 font-bold outline-none focus-visible:ring-2',
            children: t('videoPub.views.topUp'),
          })}
        </div>
      )}
      <p className={cn('min-h-5 text-sm', over ? 'text-warning' : 'text-muted-foreground')} data-testid="video-reach"
        data-over={over ? 'true' : 'false'}>
        {reach.kind === 'count' && reach.pending && planned !== null
          ? <Skeleton className="inline-block h-3.5 w-72 align-middle" /> : reachLine}</p>
      <p className="text-muted-foreground text-sm">{t('videoPub.views.refund')}</p>
    </div>
  )
}
