import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@jabiz/ui'
import type { ReactNode } from 'react'
import { BRAND } from '../brand'
import { StateIcon } from './NodeGlyph'
import { useSay } from './say'
import { LEGEND_ORDER } from './StateLegend'

/*
 * Q122d-2 / T2 (board ⑱e): "图上的记号", opened by the "?" beside the view switch: the five states, then the marks on
 * skills and on lines, twelve rows in the board's order, each its mark and what it means.
 */

/** The marks are drawn 34 px, as the board's. */
const MARK = 34

export const MARK_ROWS = [...LEGEND_ORDER, 'auto', 'medal', 'gold', 'atLeast', 'any', 'lock', 'lines'] as const

function Mark({ row }: { row: (typeof MARK_ROWS)[number] }): ReactNode {
  if ((LEGEND_ORDER as readonly string[]).includes(row)) {
    const state = row as (typeof LEGEND_ORDER)[number]
    return <StateIcon state={state} size={MARK} r={11} missing={state === 'MISSING' ? 1 : 0} />
  }
  if (row === 'auto') return <StateIcon state="LIT" size={MARK} r={11} auto />
  if (row === 'gold') return <StateIcon state="LIT" size={MARK} r={11} gold />
  const svg = (children: ReactNode) => (
    <svg width={MARK} height={MARK} viewBox="0 0 28 28" aria-hidden className="shrink-0 overflow-visible">{children}</svg>
  )
  if (row === 'medal') {
    return svg(
      <>
        <circle cx={14} cy={14} r={11} strokeWidth={2} className="fill-qb-reward/15 stroke-qb-reward" />
        <g transform="translate(5.6 5.6) scale(0.7)" fill="none" strokeWidth={2.2} strokeLinecap="round"
          strokeLinejoin="round" className="stroke-qb-reward">
          <circle cx="12" cy="9" r="6" />
          <path d="M9 14l-2 7 5-3 5 3-2-7" />
        </g>
      </>,
    )
  }
  if (row === 'lock') {
    return svg(
      <>
        <circle cx={14} cy={14} r={8.5} strokeWidth={1.2} className="fill-background stroke-primary" />
        <path d="M10.5 14h7v5.5h-7zM11.8 14v-1.7a2.2 2.2 0 0 1 4.4 0v1.7" fill="none" strokeWidth={1.3}
          className="stroke-primary" />
      </>,
    )
  }
  if (row === 'lines') {
    return svg(
      <>
        <path d="M2 10h24" strokeWidth={2} className="stroke-primary/50" />
        <path d="M2 18h24" strokeWidth={1.5} className="stroke-border" />
      </>,
    )
  }
  return null
}

export function MarksHelp({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { say, language } = useSay()
  const brand = BRAND.names[language.split('-')[0] as 'en' | 'zh' | 'ja'] ?? BRAND.name
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {/* The board's bottom sheet: a rounded top with a handle, closed by a swipe or a tap outside (no ×). */}
      {/* It scrolls on a short screen with nothing focusable in it: the sheet itself takes the keyboard (axe). */}
      <SheetContent side="bottom" showCloseButton={false} tabIndex={0}
        className="max-h-[85dvh] gap-0 overflow-y-auto outline-none rounded-t-[20px] border-t-0 pb-[calc(1rem+env(safe-area-inset-bottom))]"
        data-testid="marks-help">
        <div aria-hidden className="bg-border mx-auto mt-2 h-1 w-10 shrink-0 rounded-full" data-testid="marks-handle" />
        <SheetTitle className="px-4 pt-3 pb-1 text-lg font-extrabold">{say({ key: 'marks.title' })}</SheetTitle>
        <SheetDescription className="sr-only">{say({ key: 'marks.description' })}</SheetDescription>
        <ul className="divide-border flex flex-col divide-y px-4">
          {MARK_ROWS.map((row) => (
            <li key={row} className="flex min-h-[52px] items-center gap-3 py-2 text-[14px] leading-5" data-testid="marks-row"
              data-mark={row}>
              <span className="flex w-[42px] shrink-0 justify-center">
                {row === 'atLeast' || row === 'any' ? (
                  <span className="border-primary text-primary rounded-full border px-1.5 text-[11px] leading-[18px] font-extrabold whitespace-nowrap">
                    {say({ key: row === 'any' ? 'edge.any' : 'edge.atLeast', params: { n: 2 } })}</span>
                ) : <Mark row={row} />}
              </span>
              <span>
                <b>{say({ key: `marks.${row}.name` })}</b>
                {say({ key: `marks.${row}.text`, params: { brand } })}
              </span>
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  )
}
