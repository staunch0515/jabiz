import { Button } from '@jabiz/ui'
import { Phrases } from './qb/phrases/Phrases'

/** The one way on of an empty list: a full-width button to where its things are made, or "clear the filters". */
export interface EmptyAction {
  label: string
  onClick: () => void
  testId?: string
  /** A list empty only by its filters: "clear the filters", a quiet outline button (S8e). */
  quiet?: boolean
}

/**
 * An empty list as board S8e draws it (the sponsor canvas, 2026-12-16; the taker's ⑦c rule 1): in a white card, left
 * aligned, one sentence on how things are, one on when there will be something, and at most one green button across
 * the card's whole width to where it is made. Empty only by its filters, it says "no … matches" with "clear the filters" instead (never "not
 * yet"). No picture: the requester on 2026-12-16 ("不用插画", docs/quizbuks/plans/Q32-visual-refresh.md).
 * Goes into a DataTable's `empty` too, so it is a block of its own inside the table's one cell.
 */
export function EmptyState({ title, description, action, testId }: {
  title: string
  description?: string
  action?: EmptyAction
  testId?: string
}) {
  return (
    <span className="bg-card text-card-foreground flex w-full flex-col items-stretch gap-2 rounded-2xl border px-6 py-6
      text-left" data-slot="empty-state" data-testid={testId}>
      <span className="text-foreground text-[17px] leading-7 font-bold" data-testid="empty-title"><Phrases>{title}</Phrases></span>
      {description && (
        <span className="text-muted-foreground text-sm leading-relaxed" data-testid="empty-text">{description}</span>
      )}
      {action && (
        <Button variant={action.quiet ? 'outline' : 'default'}
          className="mt-3 h-11 w-full rounded-full text-[15px] font-bold"
          data-testid={action.testId ?? 'empty-action'} onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </span>
  )
}
