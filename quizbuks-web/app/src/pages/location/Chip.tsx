import { cn } from '@jabiz/ui'
import type { ComponentProps } from 'react'

/**
 * An option as a pill of 34 px (boards ㉗ ㉛ ㉟b ㉟d): outlined, or filled in the text's colour once chosen
 * (`aria-pressed`); without `on`, a plain button (㉟d's popular cities).
 */
export function Chip({ on, className, children, ...props }: ComponentProps<'button'> & { on?: boolean }) {
  return (
    <button type="button" aria-pressed={on} {...props}
      className={cn('focus-visible:ring-ring inline-flex h-[34px] items-center gap-1 rounded-full border px-3.5 text-sm',
        'outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-60',
        on ? 'border-foreground bg-foreground text-background' : 'border-border bg-background text-foreground hover:bg-accent/60',
        className)}>
      {children}
    </button>
  )
}
