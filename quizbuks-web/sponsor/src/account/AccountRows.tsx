import {
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Skeleton,
} from '@jabiz/ui'
import type { ReactNode } from 'react'
import './s38Messages'

/**
 * A group of the account page (Q119g, board S38): a card with its name on top and rows of name, value and button.
 * `id` is the anchor the page's outline (and, for the language and appearance, the name's menu) leads to.
 */
export function AccountGroup({ id, title, children, testId, className }: {
  id: string
  title: string
  children: ReactNode
  testId?: string
  className?: string
}) {
  return (
    <section aria-labelledby={id} data-testid={testId}
      className={cn('bg-card scroll-mt-20 overflow-hidden rounded-xl border', className)}>
      <h2 id={id} tabIndex={-1} className="border-qb-desk-divider border-b px-5 py-3.5 text-[18px] leading-6 font-extrabold outline-none">
        {title}
      </h2>
      <div className="divide-border flex flex-col divide-y">{children}</div>
    </section>
  )
}

/** One row: its name, what it is now (grey bars while read) and, when it can be changed, its button. */
export function AccountRow({ name, value, action, testId, loading }: {
  name: ReactNode
  value?: ReactNode
  action?: ReactNode
  testId?: string
  loading?: boolean
}) {
  return (
    <div className="flex min-h-[3.25rem] items-center gap-3 px-5 py-3" data-testid={testId}>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-4">
        <span className="shrink-0 text-[15px] font-bold sm:w-40" data-testid={testId && `${testId}-label`}>{name}</span>
        {loading
          ? <Skeleton className="h-3.5 w-48 max-w-full" />
          : value != null && (
            <span className="min-w-0 text-sm break-words" data-testid={testId && `${testId}-value`}>{value}</span>
          )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

/** The rows' small round button (改, 管理, 退出 …). */
export function RowButton({ children, testId, onClick, disabled, busy }: {
  children: ReactNode
  testId?: string
  onClick?: () => void
  disabled?: boolean
  busy?: boolean
}) {
  return (
    <Button type="button" variant="outline" size="sm" className="h-[38px] rounded-full px-3.5 text-sm font-bold"
      data-testid={testId} onClick={onClick} disabled={disabled} aria-busy={busy || undefined}>
      {children}
    </Button>
  )
}

/** A row's button that opens a dialog holding what changes it (most often one of the platform's blocks). */
export function RowDialog({ label, title, description, children, testId, open, onOpenChange, triggerClassName }: {
  label: ReactNode
  /** The button's look beyond the rows' own (the deletion's primary-coloured outline). */
  triggerClassName?: string
  title: string
  description?: string
  children: ReactNode
  testId: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm"
          className={cn('h-[38px] rounded-full px-3.5 text-sm font-bold', triggerClassName)} data-testid={testId}>{label}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" data-testid={`${testId}-dialog`}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className={description ? undefined : 'sr-only'}>{description ?? title}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}
