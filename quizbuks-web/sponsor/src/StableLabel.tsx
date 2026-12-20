import { cn, Skeleton } from '@jabiz/ui'
import type { ReactNode } from 'react'

/**
 * A label that can say one of several things (「AI 出题」, 「AI 出题 · 还能 20 题」, 「AI 已暂停」) as wide as the widest of
 * them from the start: the others are laid in the same cell, unseen, so a button does not grow or shrink and nothing
 * beside it moves when what it says is known (2026-12-20, the layout-stability rule). Only `shown` is read out.
 */
export function StableLabel({ shown, others, start = false }: {
  /** What it says now; `null` while that is being read: a grey bar as wide as the widest of `others`. */
  shown: ReactNode | null
  others: readonly ReactNode[]
  /** Its words at the start of the cell (a line of text) rather than in the middle (a button). */
  start?: boolean
}) {
  return (
    <span className={cn('grid', start ? 'justify-items-start' : 'justify-items-center')}>
      {shown === null
        ? <span className="col-start-1 row-start-1 flex w-full items-center"><Skeleton className="h-4 w-full" /></span>
        : <span className="col-start-1 row-start-1">{shown}</span>}
      {others.map((other, i) => (
        <span key={i} aria-hidden className="invisible col-start-1 row-start-1">{other}</span>
      ))}
    </span>
  )
}
