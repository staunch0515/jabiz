import { ChevronRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from '../qb/router'

/**
 * A titled list of entries, each leading to a page of its own (the account, Q56; My Kudos, Q62). Q113 X8 (2026-11-28):
 * x.com's settings rows, across the column under a 20 px heading, no box around them (P1), 1 px dividers.
 */
export function MenuList({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <nav aria-label={label} className="-mx-4 flex flex-col" data-testid={testId}>
      <h2 className="px-4 pt-3 pb-1 text-[20px] leading-6 font-extrabold">{label}</h2>
      <ul className="divide-border flex flex-col divide-y">{children}</ul>
    </nav>
  )
}

export function MenuItem({ to, icon: Icon, title, hint, testId, status }: {
  to: string
  icon: LucideIcon
  title: string
  hint?: string
  testId?: string
  /** The state the entry shows, for tests (`data-status`). */
  status?: string
}) {
  return (
    <li>
      <Link to={to} data-testid={testId} data-status={status}
        className="hover:bg-accent/60 flex min-h-[52px] items-center gap-3 px-4 py-2">
        <Icon aria-hidden className="text-muted-foreground size-5 shrink-0" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[15px] leading-5">{title}</span>
          {hint && <span className="text-muted-foreground text-[13px] leading-4">{hint}</span>}
        </span>
        <ChevronRight aria-hidden className="text-muted-foreground size-[19px] shrink-0" />
      </Link>
    </li>
  )
}
