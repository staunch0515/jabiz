import { cn } from '@jabiz/ui'
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { formatKudos } from '../qb/kudos'
import { PLACEMENTS, type Placement } from './api'

/**
 * S11q (PUB-LINK-ONLY): 「在哪里出现」, the first thing in 「谁能看、谁能答」: two full-width radio rows, each with its
 * description always shown, so choosing one changes only the background and the dot (the page does not jump).
 */
export function PlacementField({ value, onChange, disabled }: {
  value: Placement
  onChange: (placement: Placement) => void
  disabled?: boolean
}) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  return (
    <fieldset className="flex min-w-0 flex-col" data-testid="publication-placement">
      <legend className="mb-3 text-base font-extrabold">{t('publishing.audience.where')}</legend>
      <div className="flex flex-col overflow-hidden rounded-xl border">
        {PLACEMENTS.map((placement, i) => {
          const chosen = placement === value
          return (
            <label key={placement} data-testid={`publication-placement-${placement}`} data-chosen={chosen}
              className={cn('flex cursor-pointer items-start gap-3 px-4 py-3.5',
                i > 0 && 'border-t', chosen ? 'bg-primary/10' : 'hover:bg-accent',
                disabled && 'cursor-not-allowed opacity-60')}>
              {/* The radio itself is for the keyboard and screen readers; the dot is drawn (the board's), and the
                  whole row is what one taps. */}
              <input type="radio" name={`${id}-placement`} value={placement} checked={chosen} disabled={disabled}
                aria-describedby={`${id}-${placement}-hint`} className="peer sr-only"
                onChange={() => onChange(placement)} />
              <span aria-hidden className={cn('peer-focus-visible:ring-ring mt-0.5 flex size-5 shrink-0 items-center',
                'justify-center rounded-full border-2 peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2',
                chosen ? 'border-primary' : 'border-muted-foreground')}>
                <span className={cn('size-2.5 rounded-full', chosen ? 'bg-primary' : 'bg-transparent')} />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-bold">{t(`publishing.audience.places.${placement}`)}</span>
                <span id={`${id}-${placement}-hint`} className="text-muted-foreground text-sm leading-relaxed">
                  {t(`publishing.audience.placeHints.${placement}`)}</span>
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

/**
 * S11q: the green panel's first block. Both versions sit in the same grid cell and the one not shown is only hidden,
 * so the block is as tall in either placement: switching changes the words only.
 */
export function PlacementCountLine({ placement, count }: { placement: Placement; count: ReactNode }) {
  const { t } = useTranslation(SPONSOR)
  const linkOnly = placement === 'LINK_ONLY'
  return (
    <div className="grid min-w-0 flex-[1_1_16rem]" data-testid="placement-count">
      <div className={cn('[grid-area:1/1]', linkOnly && 'invisible')} aria-hidden={linkOnly || undefined}>{count}</div>
      <div className={cn('flex flex-col gap-1 [grid-area:1/1]', !linkOnly && 'invisible')}
        aria-hidden={!linkOnly || undefined} data-testid="audience-link-only">
        <p className="font-bold">{t('publishing.audience.linkOnlyCount')}</p>
        <p className="text-sm leading-relaxed">{t('publishing.audience.linkOnlyCountNote')}</p>
      </div>
    </div>
  )
}

/**
 * S11q: the fee rows that only by QR code or link changes: the distribution fee as usual and, with another Sponsor's
 * shared video, no exposure fee. Each row keeps two lines whatever it says.
 */
export function LinkOnlyFeeRows({ sharedVideo }: { sharedVideo: boolean }) {
  const { t } = useTranslation(SPONSOR)
  const row = (testId: string, title: string, note: string, value: string) => (
    <li className="flex items-start justify-between gap-4 border-t pt-3 first:border-t-0 first:pt-0" data-testid={testId}>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-muted-foreground text-sm">{note}</span>
      </span>
      <span className="shrink-0 text-sm font-bold tabular-nums">{value}</span>
    </li>
  )
  return (
    <ul className="flex flex-col gap-3 rounded-md border p-3" data-testid="publication-link-only-fees">
      {row('link-only-fee-distribution', t('publishing.funds.linkOnly.distribution'),
        t('publishing.funds.linkOnly.distributionNote'), t('publishing.funds.linkOnly.distributionValue'))}
      {sharedVideo && row('link-only-fee-exposure', t('publishing.funds.linkOnly.exposure'),
        t('publishing.funds.linkOnly.exposureNote'), formatKudos(0))}
    </ul>
  )
}
