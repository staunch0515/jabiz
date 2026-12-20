import { cn, Skeleton } from '@jabiz/ui'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { QB } from '../qb/messages'

/*
 * Loading in the Sponsor app (the decided rule, board D1c): grey shapes where the page's own content will be, in the
 * page's layout (its head, its rows, its columns), never a spinner in the middle. Nothing is drawn for the first
 * 0.3 s, so content that comes quickly shows with no flash. The shapes are the platform's `Skeleton` (a theme token,
 * still for those who ask for less motion). `GatePlaceholder` is the same for the app's gates before any page.
 */

/** Nothing is drawn for this long: most reads answer before a placeholder could flash. */
export const PLACEHOLDER_DELAY_MS = 300

/** False for the first 0.3 s, then true. */
export function useShownAfterDelay(): boolean {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(true), PLACEHOLDER_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [])
  return shown
}

/**
 * A page's (or a block's) loading: one status named "Loading" for assistive technology, the shapes given after 0.3 s,
 * and `note` under them when the wait has something to say ("Confirming…", "Busy, retrying").
 */
export function Loading({ children, note, className, 'data-testid': testId = 'placeholder' }: {
  children: ReactNode
  note?: string
  className?: string
  'data-testid'?: string
}) {
  const { t } = useTranslation(QB)
  const shown = useShownAfterDelay()
  return (
    // The shapes take their place from the start, unseen for the first 0.3 s (2026-12-20: what comes under or instead
    // of a placeholder never moves when it shows).
    <div role="status" aria-busy="true" aria-label={t('loading')} data-testid={testId}
      data-shown={shown ? 'true' : 'false'} className={cn('flex flex-col gap-4', !shown && 'invisible', className)}>
      {children}
      {shown && note && <p className="text-muted-foreground text-sm" data-testid={`${testId}-note`}>{note}</p>}
    </div>
  )
}

const STILL = 'motion-reduce:animate-none'

/** A line of text: `width` as CSS (`'60%'`, `'12rem'`), `className` for its height (a 14 px line by default). */
export function Bar({ width = '100%', className, style }: { width?: string; className?: string; style?: CSSProperties }) {
  return <Skeleton data-bone="bar" className={cn(STILL, 'h-3.5 max-w-full', className)} style={{ width, ...style }} />
}

/** A block (a picture, a field, a chart, a button): its size as classes. */
export function Block({ className, style }: { className?: string; style?: CSSProperties }) {
  return <Skeleton data-bone="block" className={cn(STILL, 'rounded-md', className)} style={style} />
}

/**
 * The head of a page as the platform's `PageHeader` draws it: the breadcrumb, the 24 px title, the line under it,
 * and the actions at the end (round, as the boards draw them).
 */
export function HeadPlaceholder({ breadcrumb = false, description = true, actions = 0, tabs = false }: {
  breadcrumb?: boolean
  description?: boolean
  actions?: number
  tabs?: boolean
}) {
  return (
    <div className="flex flex-col gap-2 pb-4" data-testid="placeholder-head">
      {breadcrumb && <Bar width="6rem" className="h-3" />}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <Bar width="16rem" className="h-7" />
          {description && <Bar width="22rem" />}
        </div>
        {actions > 0 && (
          <div className="flex gap-2">
            {Array.from({ length: actions }, (_, i) => <Block key={i} className="h-9 w-28 rounded-full" />)}
          </div>
        )}
      </div>
      {tabs && (
        <div className="flex gap-5 pt-2">
          {[0, 1, 2].map((i) => <Bar key={i} width="4rem" className="h-4" />)}
        </div>
      )}
    </div>
  )
}

/** A section's title and the line under it (an h2 of the page). */
export function TitlePlaceholder({ width = '12rem', line = true }: { width?: string; line?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      <Bar width={width} className="h-5" />
      {line && <Bar width="20rem" className="h-3" />}
    </div>
  )
}

const ROW_WIDTHS: readonly (readonly [string, string])[] = [['62%', '34%'], ['48%', '30%'], ['55%', '38%'],
  ['44%', '26%'], ['58%', '32%']]

/**
 * Rows on a card, split by thin lines, as board D1c draws them: a 15 px line and a 12 px line under it; with a
 * `picture`, its 40 px square first; with `end`, a short figure at the end (on wide screens).
 */
export function RowsPlaceholder({ rows = 3, picture = false, end = false }: { rows?: number; picture?: boolean;
  end?: boolean }) {
  return (
    <div className="bg-card divide-border flex flex-col divide-y overflow-hidden rounded-xl border"
      data-testid="placeholder-rows">
      {Array.from({ length: rows }, (_, i) => {
        const [first, second] = ROW_WIDTHS[i % ROW_WIDTHS.length]
        return (
          <div key={i} className="flex items-center gap-3.5 px-[18px] py-4">
            {picture && <Block className="size-10 shrink-0" />}
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Bar width={first} className="h-[15px]" />
              <Bar width={second} className="h-3" />
            </div>
            {end && <Bar width="5rem" className="hidden h-4 sm:block" />}
          </div>
        )
      })}
    </div>
  )
}

/** Form fields: each its label and its 36 px box (`tall` for a text area). */
export function FieldsPlaceholder({ fields = 3, tall = false }: { fields?: number; tall?: boolean }) {
  return (
    <div className="flex flex-col gap-5" data-testid="placeholder-fields">
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <Bar width={i % 2 ? '5rem' : '7rem'} className="h-3.5" />
          <Block className={cn('w-full', tall && i === fields - 1 ? 'h-28' : 'h-9')} />
        </div>
      ))}
    </div>
  )
}

/** A chart's frame (the charts of statistics and analytics), with the line naming it above. */
export function ChartPlaceholder() {
  return (
    <div className="flex flex-col gap-2" data-testid="placeholder-chart">
      <Bar width="14rem" className="h-3.5" />
      <Block className="h-48 w-full rounded-xl" />
    </div>
  )
}

/** The phone on the right of the editors: what the Taker sees, in grey. */
function PhonePlaceholder() {
  return (
    <div className="bg-card border-qb-device-frame flex flex-col gap-3 rounded-[1.875rem] border-8 p-4" data-testid="placeholder-phone">
      <div className="flex items-center gap-2.5">
        <Block className="size-10 shrink-0 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <Bar width="60%" className="h-[15px]" />
          <Bar width="40%" className="h-3" />
        </div>
      </div>
      <Block className="aspect-video w-full rounded-xl" />
      <Bar width="85%" />
      <Bar width="65%" />
      <Block className="mt-2 h-11 w-full rounded-full" />
    </div>
  )
}

/**
 * The editors' three columns (S9, S11, S12): the sections' list on the left (chips on a phone), the sections in the
 * middle (the first open, the others one line each), what the Taker sees on the right. `phone` from `xl` up only on
 * the publication, from `lg` up on the quiz, as each page lays it out.
 */
export function EditorPlaceholder({ sections = 5, layout }: { sections?: number; layout: 'quiz' | 'publication' }) {
  return (
    <div data-testid="placeholder-editor" className={cn('flex flex-col gap-6 lg:grid lg:items-start',
      layout === 'quiz' ? 'lg:grid-cols-[13rem_minmax(0,1fr)_18rem] xl:grid-cols-[14rem_minmax(0,1fr)_20rem]'
        : 'lg:grid-cols-[14rem_minmax(0,1fr)] xl:grid-cols-[14rem_minmax(0,1fr)_18.75rem]')}>
      <div className="flex flex-row flex-wrap gap-2 lg:flex-col lg:gap-3 lg:px-3 lg:py-2">
        {Array.from({ length: sections }, (_, i) => (
          <span key={i} className="flex items-center gap-2.5">
            <Block className="size-4 shrink-0 rounded-full" />
            <Bar width={i % 2 ? '5rem' : '6.5rem'} className="h-3.5" />
          </span>
        ))}
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <div className="bg-card flex flex-col gap-4 rounded-2xl border p-5">
          <Bar width="10rem" className="h-5" />
          <FieldsPlaceholder fields={2} />
        </div>
        {Array.from({ length: sections - 1 }, (_, i) => (
          <div key={i} className="bg-card flex items-center gap-3 rounded-2xl border px-5 py-4">
            <Block className="size-5 shrink-0 rounded-full" />
            <Bar width={i % 2 ? '30%' : '42%'} className="h-4" />
            <Block className="ml-auto h-8 w-14 shrink-0 rounded-full" />
          </div>
        ))}
      </div>
      <div className={cn('hidden', layout === 'quiz' ? 'lg:block' : 'xl:block')}><PhonePlaceholder /></div>
    </div>
  )
}

/** Messages back and forth (a conversation): bubbles on both sides. */
export function MessagesPlaceholder({ count = 4 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-2" data-testid="placeholder-messages">
      {Array.from({ length: count }, (_, i) => (
        <Block key={i} className={cn('h-14 rounded-2xl', i % 2 ? 'ml-auto w-3/5' : 'w-2/3')} />
      ))}
    </div>
  )
}

/**
 * A detail page reached from a list (a top-up, a purchase): the way back, the title, and the facts as label and value
 * pairs.
 */
export function DetailPlaceholder({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-4" data-testid="placeholder-detail">
      <Bar width="6rem" className="h-4" />
      <Bar width="16rem" className="h-7" />
      <div className="grid max-w-2xl grid-cols-[8rem_minmax(0,1fr)] gap-x-6 gap-y-4">
        {Array.from({ length: rows }, (_, i) => [
          <Bar key={`l${i}`} width="80%" className="h-3.5" />,
          <Bar key={`v${i}`} width={i % 2 ? '45%' : '65%'} className="h-3.5" />,
        ])}
      </div>
    </div>
  )
}

/**
 * An account's figures: what it is, the large amount, and with `figures` the smaller figures under it as the page's
 * three-column list (each its label and value).
 */
export function FigurePlaceholder({ figures = 0 }: { figures?: number }) {
  return (
    <div className="flex flex-col gap-3" data-testid="placeholder-figure">
      <Bar width="8rem" className="h-5" />
      <Bar width="5rem" className="h-3.5" />
      <Block className="h-9 w-44" />
      {figures > 0 && (
        <div className="grid gap-x-6 gap-y-4 pt-2 sm:grid-cols-3" data-testid="placeholder-figures">
          {Array.from({ length: figures }, (_, i) => (
            <div key={i} className="flex flex-col gap-2">
              <Bar width="45%" className="h-3" />
              <Bar width={i % 2 ? '55%' : '70%'} className="h-4" />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
