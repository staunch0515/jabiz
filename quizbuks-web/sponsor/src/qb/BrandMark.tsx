import { cn } from '@jabiz/ui'
import { useState } from 'react'
import mark from '@qb-brand/mark.svg?raw'

/*
 * The platform's own mark (Q54: the brand profile's mark.svg, inlined so that it takes the brand tokens) and the
 * wordmark. Only these: QuizBuks uses no illustrations (the requester on 2026-12-16; docs/quizbuks/plans/
 * Q32-visual-refresh.md), so empty lists have words and a button and a missing cover is a still block (`CoverBlank`).
 * `noIllustrations.test.ts` keeps it so. The platform's mark is square; a sponsor's picture is round (SponsorPicture).
 */

/** The wordmark: the brand's mark, then the name. */
export function Wordmark({ className, name, compact }: { className?: string; name: string; compact?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)} data-testid="wordmark">
      <BrandMark className={compact ? 'size-7' : 'size-9'} />
      <span className={cn('font-semibold tracking-tight', compact ? 'text-base' : 'text-2xl')}>{name}</span>
    </span>
  )
}

let marks = 0

/**
 * The mark with ids of its own (its gradient's): a page shows it several times, some copies hidden at a width, and
 * two elements with one id would let a hidden copy's gradient blank the others.
 */
export function markWithIds(suffix: string) {
  const ids = [...mark.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => id)
  return ids.reduce((svg, id) =>
    svg.replaceAll(`id="${id}"`, `id="${id}-${suffix}"`).replaceAll(`url(#${id})`, `url(#${id}-${suffix})`), mark)
}

/** The brand profile's mark (its own SVG, written at build time, never anyone's input). */
export function BrandMark({ className }: { className?: string }) {
  const [svg] = useState(() => markWithIds(`m${++marks}`))
  return (
    <span aria-hidden className={cn('block [&>svg]:size-full', className)} data-testid="brand-mark"
      dangerouslySetInnerHTML={{ __html: svg }} />
  )
}
