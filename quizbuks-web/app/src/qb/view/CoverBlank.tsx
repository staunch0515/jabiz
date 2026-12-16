import { cn } from '@jabiz/ui'

/**
 * Where a publication or quiz has no cover: a still block of one colour (the brand token `--qb-cover-blank`), the
 * cover's own size and corners from the caller. No shape, check or initial in it: the requester on 2026-12-16 ("不用
 * 插画", docs/quizbuks/plans/Q32-visual-refresh.md). It never moves, unlike the grey placeholder of something still
 * loading (⑦d, `Skeleton`), so the two stay apart.
 */
export function CoverBlank({ className }: { className?: string }) {
  return <span aria-hidden className={cn('bg-qb-cover-blank block', className)} data-testid="cover-blank" />
}
