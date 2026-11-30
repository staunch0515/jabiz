import { cn } from '@jabiz/ui'
import type { ReactNode } from 'react'

/**
 * An empty page or list as x.com draws one (Q113 X12, P9; 2026-11-28 for every page of the app): at the left, a bold
 * title, one sentence, and one way on as a pill (an outline button, or a link); no icon or illustration. The look of
 * "My page"'s empty tabs (`MePage`), the platform's `PageState` aside.
 */
export function EmptyState({ title, description, action, titleAs = 'h2', className, 'data-testid': testId }: {
  title?: string
  description?: string
  /** The one way on: a pill button (`Button variant="outline"`), or a link. */
  action?: ReactNode
  /** `h1` where the empty state is the whole page. */
  titleAs?: 'h1' | 'h2'
  className?: string
  'data-testid'?: string
}) {
  const Title = titleAs
  return (
    <section className={cn('flex flex-col items-start py-8', className)} data-slot="empty-state" data-testid={testId}>
      {title && <Title className="text-[23px] leading-7 font-extrabold">{title}</Title>}
      {description && <p className={cn('text-muted-foreground text-[15px] leading-5', title && 'mt-2')}>{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </section>
  )
}
