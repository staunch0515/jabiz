import { Button, cn } from '@jabiz/ui'
import { OUTLINE_PILL } from '../share/site/style'
import { isValidElement, type ReactNode } from 'react'
import { FrameLink } from './FrameLink'
import { Phrases } from '../qb/phrases/Phrases'

/** The one way on of an empty page: a full-width pill to where the missing things come from (⑦c rule 1). */
export interface EmptyAction {
  label: string
  /** A page of the app to go to; or `onClick` (clear the filters). */
  to?: string
  onClick?: () => void
  testId?: string
}

/**
 * An empty page or list as the board ⑦c draws one (Q120a, rule 1; the look of ⑨b): in the middle, a title that says
 * how things are, one sentence on when there will be something, and at most one button across the row to where it
 * comes from; no picture (2026-11-30). The pages still giving their own button or link as `action` have it stretched
 * across the row the same way, until their packages give the object.
 */
export function EmptyState({ title, description, action, titleAs = 'h2', className, 'data-testid': testId }: {
  /** Words, or words with a marked part (the words searched, Q121a). */
  title?: ReactNode
  description?: string
  /** The one way on. */
  action?: EmptyAction | ReactNode
  /** `h1` where the empty state is the whole page. */
  titleAs?: 'h1' | 'h2'
  className?: string
  'data-testid'?: string
}) {
  const Title = titleAs
  // ⑨b: 24 px from the screen's sides, the page's own 16 and 8 more; the button 342 px wide on a phone of 390.
  return (
    <section className={cn('flex flex-col items-center gap-2 px-2 pt-(--x-empty-top) text-center', className)}
      data-slot="empty-state" data-testid={testId}>
      {title && <Title className="text-xl leading-7 font-extrabold">{typeof title === 'string' ? <Phrases>{title}</Phrases> : title}</Title>}
      {description && <p className="text-muted-foreground text-[15px] leading-relaxed">{description}</p>}
      {action != null && action !== false && (
        <div className={cn('mt-2.5 flex self-stretch [&>*]:w-full', !isAction(action) && LEGACY)} data-testid="empty-action-row">
          {isAction(action) ? <ActionButton action={action} /> : action}
        </div>
      )}
    </section>
  )
}

/** A button a page still gives itself takes the same look: 44 px high, a pill, 15 px bold (⑨b). */
const LEGACY = '[&>*]:h-11 [&>*]:rounded-full [&>*]:text-[15px] [&>*]:font-bold'

function isAction(action: EmptyAction | ReactNode): action is EmptyAction {
  return typeof action === 'object' && action !== null && !isValidElement(action) && 'label' in action
}

function ActionButton({ action }: { action: EmptyAction }) {
  // The boards' outline pill: a line and no fill, in the dark appearance too (the platform's fills itself there).
  const classes = cn(OUTLINE_PILL, 'w-full')
  const testId = action.testId ?? 'empty-action'
  return action.to ? (
    <Button asChild variant="outline" className={classes}>
      <FrameLink to={action.to} data-testid={testId}>{action.label}</FrameLink>
    </Button>
  ) : (
    <Button variant="outline" className={classes} onClick={action.onClick} data-testid={testId}>{action.label}</Button>
  )
}
