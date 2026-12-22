import { useLayoutEffect, useState, type RefObject } from 'react'

/**
 * How much of the header's row is spelled out (board SAI-h, "页头在 1440 以下"; the header is always one line):
 * - `full`: at 1440 px and wider, the areas' full names, the Sponsor's name beside its avatar, 「AI 咨询」 with its words;
 * - `short`: below 1440, or when `full` does not fit (English at 1440 in wider fonts): the areas' short names (the
 *   phone's bottom menu's), the avatar and ▾ alone (the name stays in its label, tooltip and open menu);
 * - `tight`: only where `short` still does not fit in a language and font: 「AI 咨询」 as its sparkle alone.
 */
export type HeaderFit = 'full' | 'short' | 'tight'

/** The width from which the header spells everything out (SAI-h rule 1). */
export const FULL_FROM = 1440

const NEXT: Record<HeaderFit, HeaderFit | null> = { full: 'short', short: 'tight', tight: null }

/** Where a row of this width starts: everything spelled out from 1440 px, the short names below (SAI-h 1–2). */
export function startFit(width: number): HeaderFit {
  return width >= FULL_FROM ? 'full' : 'short'
}

/** The next, narrower way of drawing the row when this one does not fit; null at the narrowest. */
export function narrower(fit: HeaderFit): HeaderFit | null {
  return NEXT[fit]
}

/** Whether something in the row is wider than its place: the row, the areas' menu or the brand's words. */
export function overflows(row: HTMLElement): boolean {
  const over = (node: Element | null) => !!node && node.scrollWidth > node.clientWidth + 1
  return over(row) || over(row.querySelector('[data-header-fit="menu"]'))
    || over(row.querySelector('[data-header-fit="brand"]'))
}

/**
 * The header's fit: from the window's width (SAI-h), then narrower before the row is painted while anything in it
 * does not fit (measured, so the fonts of every machine and every language and Sponsor's name are covered: the
 * header never wraps). Measured again when the row's width, the fonts or anything in `deps` change.
 */
export function useHeaderFit(row: RefObject<HTMLElement | null>, enabled: boolean, deps: readonly unknown[]): HeaderFit {
  const key = JSON.stringify([enabled, ...deps])
  const [state, setState] = useState(() => ({ fit: startFit(window.innerWidth), key, round: 0 }))
  // Start over at the window's width whenever what is drawn changes (during render, so nothing is painted first).
  if (state.key !== key) setState({ fit: startFit(window.innerWidth), key, round: state.round + 1 })
  // ... and whenever the row's width or the fonts change.
  useLayoutEffect(() => {
    if (!enabled) return
    const restart = () => setState((current) => ({ ...current, fit: startFit(window.innerWidth), round: current.round + 1 }))
    const element = row.current
    let width = element?.clientWidth
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (element && element.clientWidth !== width) {
        width = element.clientWidth
        restart()
      }
    })
    if (element) observer?.observe(element)
    let live = true
    void document.fonts?.ready.then(() => { if (live) restart() })
    return () => {
      live = false
      observer?.disconnect()
    }
  }, [enabled, row])
  // Narrower, before paint, while it does not fit.
  useLayoutEffect(() => {
    if (!enabled || !row.current || !overflows(row.current)) return
    const next = narrower(state.fit)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- measured layout: one step narrower before paint
    if (next) setState((current) => ({ ...current, fit: next }))
  }, [enabled, row, state])
  return state.fit
}
