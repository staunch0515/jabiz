import { cn } from '@jabiz/ui'
import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from '../../qb/router'

/*
 * The rows of the settings and the account's pages (boards ㉖ ㉙ ㉚ ㉛ ㉜ of Q121f): the title of 16 px, a grey line of
 * 13 px under it, and at the right either the arrow (the whole row is the link: no loose text links) or a control.
 */

interface RowText {
  title: ReactNode
  hint?: ReactNode
  /** The hint in the main colour (㉙: two-step verification on, a password to set). */
  hintTone?: 'muted' | 'primary'
}

function Text({ title, hint, hintTone = 'muted', id, wrap = false }: RowText & { id?: string; wrap?: boolean }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="text-base leading-snug">{title}</span>
      {/* P23: a switch's hint says what it does, so it takes up to two lines in Japanese and English rather than being
          cut; a link row's stays one line (㉖: 58 px), its words short enough to fit. */}
      {hint && (
        <span id={id} className={cn(wrap ? 'line-clamp-2' : 'truncate', 'text-[13px] leading-snug',
          hintTone === 'primary' ? 'text-primary' : 'text-muted-foreground')} data-slot="row-hint">{hint}</span>
      )}
    </span>
  )
}

/**
 * A row that leads to a page: ㉖'s rows (46 px, 58 with a hint, no line between), or the rows of a page under it (60 px,
 * a line under each: `ruled`). `danger`: ㉖'s "Delete account", in red.
 */
export function LinkRow({ to, testId, ruled = false, danger = false, onNavigate, state, ...text }: RowText & {
  to: string
  testId: string
  ruled?: boolean
  danger?: boolean
  /** Told within the tap, just before the app goes to `to`. */
  onNavigate?: () => void
  /** The row's state for tests and styles (`data-state`; ㉙b's password row: `none`). */
  state?: string
}) {
  return (
    <Link to={to} data-testid={testId} data-state={state} onNavigate={onNavigate}
      className={cn('hover:bg-accent/60 -mx-4 flex items-center gap-3 px-4',
        ruled ? 'border-border min-h-[60px] border-b' : text.hint ? 'min-h-[58px]' : 'min-h-[46px]',
        danger && 'text-destructive')}>
      <Text {...text} />
      <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
    </Link>
  )
}

/** A row with a control at its right (a switch): the control names itself; the hint describes it. */
export function ControlRow({ control, testId, hintId, ...text }: RowText & {
  control: ReactNode
  testId: string
  /** The hint's id, for the control's `aria-describedby`. */
  hintId?: string
}) {
  return (
    <div data-testid={testId} className="border-border -mx-4 flex min-h-[68px] items-center gap-3 border-b px-4">
      <Text {...text} id={hintId} wrap />
      <span className="flex shrink-0">{control}</span>
    </div>
  )
}

/** A group's name over its rows (㉖ "账号 / 使用 / 关于"; ㉙ "最近的登录"). */
export function GroupTitle({ children, id }: { children: ReactNode; id?: string }) {
  return <h2 id={id} className="text-muted-foreground pt-3.5 pb-1 text-[13px] font-bold">{children}</h2>
}
