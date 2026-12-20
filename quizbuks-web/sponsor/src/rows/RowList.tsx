import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  Skeleton,
} from '@jabiz/ui'
import { ChevronLeft, ChevronRight, Ellipsis } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import './messages'
import { Phrases } from '../qb/phrases/Phrases'

/**
 * The lists of the Sponsor app drawn one row per item (Q119a, docs/quizbuks/plans/Q119-sponsor-pages.md section 2.2):
 * on a card, rows split by thin lines; each row its picture, its name and a line under it, its figures, and its
 * actions at the end ("···" for the rest). No gallery of cards and no table page.
 */
export function RowList({ label, children, testId, className }: { label: string; children: ReactNode; testId?: string;
  className?: string }) {
  return (
    <ul aria-label={label} data-testid={testId}
      className={cn('bg-card divide-qb-desk-divider flex flex-col divide-y overflow-hidden rounded-2xl border', className)}>
      {children}
    </ul>
  )
}

/**
 * One row. Its name is a link that covers the whole row (`after:absolute`); what else can be pressed sits above it
 * (`relative z-10`).
 */
export function Row({ children, testId, data, className }: { children: ReactNode; testId?: string;
  data?: Record<string, string>; className?: string }) {
  const attributes = Object.fromEntries(Object.entries(data ?? {}).map(([key, value]) => [`data-${key}`, value]))
  return (
    <li data-testid={testId} {...attributes}
      className={cn('hover:bg-accent/40 relative flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4 sm:px-5',
        'max-sm:has-[[data-row-menu]]:pe-16', className)}>
      {children}
    </li>
  )
}

/** The row's name and the line under it, taking the room the figures leave. */
export function RowMain({ title, sub, badges }: { title: ReactNode; sub?: ReactNode; badges?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-[1_1_18rem] flex-col gap-1">
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="min-w-0 text-base font-bold">{typeof title === 'string' ? <Phrases>{title}</Phrases> : title}</span>
        {badges}
      </span>
      {sub && <span className="text-muted-foreground text-sm">{sub}</span>}
    </div>
  )
}

/** A figure of the row: the number large, what it counts under it. */
export function RowFigure({ value, label, className, testId }: { value: ReactNode; label?: ReactNode;
  className?: string; testId?: string }) {
  return (
    <div className={cn('flex flex-[0_0_8rem] flex-col gap-0.5', className)} data-testid={testId}>
      <span className="text-xl font-extrabold tabular-nums">{value}</span>
      {label && <span className="text-muted-foreground text-xs">{label}</span>}
    </div>
  )
}

/** What is left of something (prizes, budget): the words, and a bar of how much is used (the words say it all). */
export function RowMeter({ text, used, testId }: { text: ReactNode; used: number | null; testId?: string }) {
  const share = used === null ? null : Math.max(0, Math.min(1, used))
  return (
    <div className="flex flex-[0_0_14rem] flex-col gap-1.5" data-testid={testId}>
      <span className="text-sm">{text}</span>
      {share !== null && (
        <span aria-hidden className="bg-muted block h-1.5 overflow-hidden rounded-full">
          <span className="bg-primary block h-1.5 rounded-full" style={{ width: `${Math.round(share * 100)}%` }} />
        </span>
      )}
    </div>
  )
}

/** The row's time at its end; `soon` (an end within the day) in the warning colour. */
export function RowWhen({ children, soon, testId }: { children: ReactNode; soon?: boolean; testId?: string }) {
  return (
    <span data-testid={testId} data-soon={soon ? 'true' : undefined}
      className={cn('flex-[0_0_8.5rem] text-sm font-medium sm:text-right', soon ? 'text-warning font-bold' : 'text-muted-foreground')}>
      {children}
    </span>
  )
}

/** The row's "···": the actions it does not show (export, …), named with the row's item. */
export function RowMenu({ name, children, testId }: { name: string; children: ReactNode; testId?: string }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* Boards S10, S2: a round outlined 40px button; on a phone it keeps its place at the row's top right. */}
        <Button variant="outline" size="icon" data-row-menu
          className="z-10 size-10 shrink-0 rounded-full max-sm:absolute max-sm:top-3.5 max-sm:right-4 sm:relative"
          aria-label={t('rows.moreFor', { name })} data-testid={testId}>
          <Ellipsis aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Grey rows in place of the list while it loads (no spinner in the middle; `loading-placeholders`). */
export function RowsLoading({ rows = 3, label }: { rows?: number; label: string }) {
  return (
    <div aria-busy="true" aria-label={label} role="status" data-testid="rows-loading"
      className="bg-card divide-border flex flex-col divide-y overflow-hidden rounded-2xl border">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-6 px-5 py-4">
          <Skeleton className="h-[54px] w-24 rounded-[10px]" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="hidden h-4 w-24 sm:block" />
        </div>
      ))}
    </div>
  )
}

export interface FilterChip<K extends string> {
  key: K
  label: string
  /** Q119p (S10 「全部 20」): how many the chip shows, after its name; none while unknown. */
  count?: number | null
  /** P28 (⑦c): the count is on its way: a grey placeholder where the number goes. */
  pending?: boolean
}

/** The list's filters as a row of chips, the current one pressed. */
export function FilterChips<K extends string>({ chips, value, onChange, testId }: { chips: readonly FilterChip<K>[];
  value: K; onChange: (key: K) => void; testId?: string }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <div role="group" aria-label={t('rows.filters')} className="flex flex-wrap gap-2" data-testid={testId}>
      {chips.map((chip) => (
        <Button key={chip.key} type="button" size="sm" aria-pressed={chip.key === value}
          variant="outline"
          // Boards S8, S10, S15: 38 px pills, 14 / 700; the chosen one filled with ink, the others outlined.
          className={cn('h-[38px] rounded-full px-4 text-sm font-bold', chip.key === value
            // The outline variant's own dark fill (dark:bg-input/30) would cover the ink in the dark look.
            && 'bg-foreground text-background border-foreground hover:bg-foreground/90 hover:text-background dark:bg-foreground dark:hover:bg-foreground/90')}
          data-testid={`${testId ?? 'filter'}-${chip.key}`} onClick={() => onChange(chip.key)}>
          {chip.label}
          {/* The number's place is kept from the start, as wide as two digits (2026-12-20: the chips and those after
              them grew or shrank when the counts came); a chip without a number has none. */}
          {(chip.count != null || chip.pending) && (
            <span className="inline-flex h-5 min-w-[2ch] items-center font-normal tabular-nums">
              {chip.count == null ? (
                <Skeleton aria-label={t('rows.publications.countLoading')} role="status"
                  className="h-3 w-[2ch]" data-testid={`${testId ?? 'filter'}-${chip.key}-count-loading`} />
              ) : (
                <span className="opacity-80" data-testid={`${testId ?? 'filter'}-${chip.key}-count`}>
                  {chip.count.toLocaleString()}
                </span>
              )}
            </span>
          )}
        </Button>
      ))}
    </div>
  )
}

/** The pages of a list: back, where, forward; nothing for one page. */
export function RowPager({ pageIndex, pageSize, total, onPage }: { pageIndex: number; pageSize: number;
  total: number | undefined; onPage: (index: number) => void }) {
  const { t } = useTranslation(SPONSOR)
  const pages = Math.max(1, Math.ceil((total ?? 0) / pageSize))
  if (pages <= 1) return null
  return (
    <nav aria-label={t('lists.pages')} className="flex items-center justify-end gap-2" data-testid="row-pager">
      <Button variant="outline" size="icon" aria-label={t('lists.previous')} disabled={pageIndex === 0}
        onClick={() => onPage(pageIndex - 1)}>
        <ChevronLeft aria-hidden />
      </Button>
      <span className="text-muted-foreground text-sm" aria-live="polite">
        {t('lists.page', { page: pageIndex + 1, pages })}
      </span>
      <Button variant="outline" size="icon" aria-label={t('lists.next')} disabled={pageIndex + 1 >= pages}
        onClick={() => onPage(pageIndex + 1)}>
        <ChevronRight aria-hidden />
      </Button>
    </nav>
  )
}

/** A date as a person says it, to the minute when asked (`12月5日 10:00`, `Dec 5, 10:00`). */
export function shortDate(date: Date, language: string, withTime = false): string {
  // P22: non-breaking spaces, so a narrow column never splits a date ("Last changed Dec ⏎ 10" in English at 390 px).
  return new Intl.DateTimeFormat(language, {
    month: language.startsWith('en') ? 'short' : 'long', day: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
  }).format(date).replace(/ /g, '\u00a0')
}

/**
 * A moment as the boards write one (「12月10日 22:08」, `Dec 10, 22:08`, 「12月10日 22:08」): the date and the minute as
 * `shortDate`, with the year only when it is not `now`'s (「2025年12月10日 22:08」).
 */
export function dateTime(value: string | Date, language: string, now: Date = new Date()): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  if (date.getFullYear() === now.getFullYear()) return shortDate(date, language, true)
  return new Intl.DateTimeFormat(language, {
    year: 'numeric', month: language.startsWith('en') ? 'short' : 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(date).replace(/ /g, '\u00a0')
}

/** A time of day to the minute (`20:00`). */
export function shortTime(date: Date, language: string): string {
  return new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hour12: false }).format(date)
}
