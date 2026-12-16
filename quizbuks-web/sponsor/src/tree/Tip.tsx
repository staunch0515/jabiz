import { cn, Tooltip, TooltipContent, TooltipTrigger } from '@jabiz/ui'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import './translateMessages'

/**
 * An explanation behind an ⓘ (boards S13t, S13bt): it opens when the pointer rests on it, on the keyboard's focus, or
 * when tapped. To give way to the shared `InfoTip` of board S0i once that is in this branch (same props).
 */
export function Tip({ label, children, testId, className }: {
  /** What it explains: read as 「说明：<label>」. */
  label: string
  children: ReactNode
  testId?: string
  className?: string
}) {
  const { t } = useTranslation(SPONSOR)
  const [open, setOpen] = useState(false)
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button type="button" data-testid={testId} aria-label={t('skillTexts.tipLabel', { label })}
          onClick={(event) => {
            event.preventDefault()
            setOpen((now) => !now)
          }}
          className={cn('border-muted-foreground text-muted-foreground relative ms-1.5 inline-flex size-[18px] shrink-0',
            'cursor-help items-center justify-center rounded-full border-[1.5px] p-0 align-middle',
            "before:font-serif before:text-[12px] before:leading-none before:font-bold before:italic before:content-['i']",
            'hover:border-primary hover:text-primary focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
            className)} />
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" sideOffset={8}
        className="max-w-80 rounded-[10px] px-3 py-2.5 text-[13px] leading-relaxed text-balance">
        {children}
      </TooltipContent>
    </Tooltip>
  )
}
