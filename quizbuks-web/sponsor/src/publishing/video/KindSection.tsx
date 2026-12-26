import { cn, ConfirmDialog, Skeleton } from '@jabiz/ui'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { PUBLICATION_KINDS, type PublicationKind } from '../api'
import './messages'

/**
 * Q127 (board V1): 「发布什么」, the first section of a draft publication — a quiz, a survey or one video, each row with
 * its line always shown, so choosing one changes only the background and the dot. A new draft shows the three rows; a
 * saved one a line with 「改」 that opens them. A quiz and a survey are the same kind of draft (its quiz version decides),
 * so they change in place; a video is another kind of draft (`form` never changes), so going to or from it asks first
 * and starts a new draft, leaving this one among the drafts.
 */
export function KindSection({ kind, saved, pending = false, disabled, onChange, onOtherForm }: {
  kind: PublicationKind
  /** The draft exists on the server: closed to one line until 「改」. */
  saved: boolean
  /** The kind of a saved draft is still read (its quiz version tells a survey from a quiz). */
  pending?: boolean
  disabled?: boolean
  /** A kind of the same form was chosen (quiz ↔ survey). */
  onChange: (kind: PublicationKind) => void
  /** A kind of the other form was confirmed for a saved draft: the page opens a new draft of it. */
  onOtherForm: (kind: PublicationKind) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const [open, setOpen] = useState(!saved)
  const [asking, setAsking] = useState<PublicationKind | null>(null)
  const sameForm = (next: PublicationKind) => (next === 'VIDEO') === (kind === 'VIDEO')
  const choose = (next: PublicationKind) => {
    if (next === kind) return
    if (saved && !sameForm(next)) setAsking(next)
    else onChange(next)
  }
  if (!open) {
    return (
      <section aria-labelledby={`${id}-title`} data-testid="publication-kind" data-kind={kind} data-open="false"
        className="bg-card scroll-mt-24 rounded-2xl border" id="section-kind">
        <h2 id={`${id}-title`} className="text-base">
          <button type="button" aria-expanded={false} disabled={disabled} data-testid="publication-kind-change"
            aria-label={t('videoPub.kind.changeFor')} onClick={() => setOpen(true)}
            className={cn('hover:bg-accent/40 flex w-full items-center gap-3 rounded-2xl px-5 py-4 text-left',
              'focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset')}>
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-bold">{t('videoPub.kind.title')}</span>
              <span className="text-muted-foreground min-w-0 flex-[1_1_16rem] text-sm font-normal"
                data-testid="publication-kind-value">
                {pending ? <Skeleton className="inline-block h-3.5 w-20 align-middle" /> : t(`videoPub.kind.names.${kind}`)}
              </span>
            </span>
            <span aria-hidden className="text-primary inline-flex shrink-0 items-center text-[0.9375rem] font-bold">
              {t('videoPub.kind.change')}
            </span>
          </button>
        </h2>
      </section>
    )
  }
  return (
    <section aria-labelledby={`${id}-title`} data-testid="publication-kind" data-kind={kind} data-open="true"
      className="bg-card border-primary scroll-mt-24 rounded-2xl border-2 px-5 pt-5 pb-5" id="section-kind">
      <fieldset className="flex min-w-0 flex-col" disabled={disabled}>
        <legend id={`${id}-title`} className="mb-4 text-lg font-extrabold">{t('videoPub.kind.title')}</legend>
        <div className="flex flex-col overflow-hidden rounded-xl border">
          {PUBLICATION_KINDS.map((option, i) => {
            const chosen = option === kind
            return (
              <label key={option} data-testid={`publication-kind-${option}`} data-chosen={chosen}
                className={cn('flex cursor-pointer items-start gap-3 px-4 py-3.5', i > 0 && 'border-t',
                  chosen ? 'bg-primary/10' : 'hover:bg-accent', disabled && 'cursor-not-allowed opacity-60')}>
                <input type="radio" name={`${id}-kind`} value={option} checked={chosen} disabled={disabled}
                  aria-describedby={`${id}-${option}-hint`} className="peer sr-only" onChange={() => choose(option)} />
                <span aria-hidden className={cn('peer-focus-visible:ring-ring mt-0.5 flex size-5 shrink-0 items-center',
                  'justify-center rounded-full border-2 peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2',
                  chosen ? 'border-primary' : 'border-muted-foreground')}>
                  <span className={cn('size-2.5 rounded-full', chosen ? 'bg-primary' : 'bg-transparent')} />
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-bold">{t(`videoPub.kind.names.${option}`)}</span>
                  <span id={`${id}-${option}-hint`} className="text-muted-foreground text-sm leading-relaxed">
                    {t(`videoPub.kind.hints.${option}`)}</span>
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>
      <ConfirmDialog open={asking !== null} onOpenChange={(next) => { if (!next) setAsking(null) }}
        title={t('videoPub.kind.switchTitle', { kind: asking ? t(`videoPub.kind.names.${asking}`) : '' })}
        description={t('videoPub.kind.switchText')} confirmLabel={t('videoPub.kind.switchConfirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          const next = asking
          setAsking(null)
          if (next) onOtherForm(next)
        }} />
    </section>
  )
}
