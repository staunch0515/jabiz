import { cn, Tooltip, TooltipContent, TooltipTrigger } from '@jabiz/ui'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import './messages'

/** Closes every other ⓘ when one opens: only one explanation is shown at a time (board S0i). */
const closers = new Set<(except: string) => void>()

/**
 * An explanation behind an ⓘ (board S0i, the requester 2026-12-16: 「所有功能说明的部分都改成一个字母i图标，鼠标悬停再显示这个说明」).
 *
 * The ⓘ follows a page title, a section's heading, a field's name or a button on the same line. Its bubble opens when
 * the pointer rests on it, when it takes the keyboard's focus (Tab), or when it is tapped (a phone or a tablet); Esc,
 * a tap elsewhere or leaving it (pointer or Tab) closes it, and only one is open at a time. The bubble is the
 * platform's Tooltip (Radix: placement that flips above or shifts left where there is no room, Esc, `aria-describedby`)
 * in the board's shape: 8 px under the ⓘ, aligned to its left, at most 320 px, 13 px text, dark on the light page and
 * the other way round in the dark.
 *
 * Put it outside a field's `<label>`, so that clicking the name still focuses the field. The ⓘ draws its `i` with CSS,
 * so a heading that holds it keeps its own text.
 */
export function InfoTip({ label, children, testId, className, tone }: {
  /** What it explains (the title, the field's name or the button's text): read as 「说明：<label>」. */
  label?: string
  /** The explanation, word for word as it stood under the title or the field. */
  children: ReactNode
  testId?: string
  className?: string
  /** On a dark bar (the preview's head): S0i's dark ⓘ and bubble in either appearance. */
  tone?: 'dark'
}) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const [open, setOpen] = useState(false)
  const lastPointer = useRef<string>('mouse')
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const close = (except: string) => { if (except !== id) setOpen(false) }
    closers.add(close)
    return () => { closers.delete(close) }
  }, [id])

  const change = (next: boolean) => {
    if (next) closers.forEach((close) => close(id))
    setOpen(next)
  }

  return (
    <Tooltip open={open} onOpenChange={change}>
      <TooltipTrigger asChild>
        <button ref={trigger} type="button" data-slot="info-tip" data-testid={testId} data-state-open={open ? '' : undefined}
          data-tip-tone={tone}
          aria-label={label ? t('infoTip.label', { label }) : t('infoTip.fallback')}
          onPointerDown={(event) => {
            lastPointer.current = event.pointerType
            // The Tooltip closes on any press; a tap decides on click instead (open, or close if open).
            if (event.pointerType !== 'mouse') event.preventDefault()
          }}
          onClick={(event) => {
            // A tap opens and closes it; a mouse has opened it already by resting on it and keeps it open. The
            // Tooltip itself would close on any click, so its own handler is skipped.
            event.preventDefault()
            if (lastPointer.current === 'mouse') change(true)
            else change(!open)
          }}
          className={cn(
            // 18 px ring, 1.5 px, an italic serif i of 12 px; a 32 × 32 target around it (::after).
            'relative ms-1.5 inline-flex size-[18px] shrink-0 cursor-help items-center justify-center rounded-full',
            'border-[1.5px] border-qb-desk-tip-ring bg-transparent p-0 align-middle text-qb-desk-tip-icon',
            "before:[font-family:Georgia,'Times_New_Roman',serif] before:text-[12px] before:leading-none before:font-bold before:italic before:content-['i']",
            'after:absolute after:-inset-[7px] after:content-[""]',
            'hover:border-qb-desk-tip-active hover:bg-qb-desk-tip-active-bg hover:text-qb-desk-tip-active',
            'focus-visible:border-qb-desk-tip-active focus-visible:bg-qb-desk-tip-active-bg focus-visible:text-qb-desk-tip-active',
            'data-[state-open]:border-qb-desk-tip-active data-[state-open]:bg-qb-desk-tip-active-bg data-[state-open]:text-qb-desk-tip-active',
            'focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
            className,
          )} />
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" sideOffset={8} alignOffset={-12} collisionPadding={12}
        data-testid={testId ? `${testId}-bubble` : undefined} data-tip-tone={tone}
        // A press on the ⓘ itself is its own toggle, not a press elsewhere.
        onPointerDownOutside={(event) => { if (trigger.current?.contains(event.target as Node)) event.preventDefault() }}
        // The S0i pair; S0i draws no point, so the Tooltip's arrow (the span around an svg) is hidden. The words sit in
        // their own block, so that a line of them with an icon (「👁 学者在这里看到…」) is not taken for the arrow.
        className={cn('bg-qb-desk-tip text-qb-desk-tip-foreground [&>span:has(>svg)]:hidden',
          // `text-wrap` (not an arbitrary property) so that tailwind-merge drops the Tooltip's `text-balance`: a
          // balanced bubble broke its lines early and left the right side empty (prototype check, 4277).
          'max-w-[320px] rounded-[10px] px-3 py-2.5 text-[13px] leading-[1.6] font-normal text-wrap',
          'shadow-[0_6px_20px_rgb(0_0_0/0.18)] dark:shadow-[0_6px_20px_rgb(0_0_0/0.4)]')}>
        <span className="block" data-slot="info-tip-text">{children}</span>
      </TooltipContent>
    </Tooltip>
  )
}

/**
 * A field's name, a heading or a button with its ⓘ at the end of the same line (board S0i). The ⓘ sits beside the
 * `<label>`, not in it, so clicking the name still focuses the field.
 */
export function WithTip({ children, label, tip, testId, className }: {
  /** The name, heading or button the ⓘ follows. */
  children: ReactNode
  /** The words for screen readers (「说明：<label>」). */
  label?: string
  tip: ReactNode
  testId?: string
  className?: string
}) {
  return (
    <div className={cn('flex min-w-0 items-center', className)} data-slot="with-tip">
      {children}
      {/* The 18 px ring overhangs a 14 px name by 2 px above and below instead of making its row taller: a field with
          an ⓘ stays level with the one beside it (prototype check, 4277: 发件地址 and 发件人名字). */}
      <InfoTip label={label} testId={testId} className="-my-0.5">{tip}</InfoTip>
    </div>
  )
}

/**
 * A page title with its introduction behind an ⓘ (board S0i: 「页面、区块的介绍 → ⓘ 跟标题」), for a page head's
 * `title`; without an introduction the title as it is.
 */
export function titleWithTip(title: ReactNode, intro: ReactNode, testId = 'page-intro-tip'): ReactNode {
  if (intro === undefined || intro === null || intro === false || intro === '') return title
  return (
    <>
      {title}
      <InfoTip label={typeof title === 'string' ? title : undefined} testId={testId}>{intro}</InfoTip>
    </>
  )
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), '
  + 'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * A dialog's `onOpenAutoFocus` for a dialog with an ⓘ: when the first thing it would focus is an ⓘ (its title's, or a
 * field's name before the field), the dialog itself takes the focus instead. Otherwise the bubble opens with the
 * dialog, and Esc closes the bubble rather than the dialog (e2e, the printed code's dialog).
 */
export function tipFreeAutoFocus(event: Event): void {
  const content = event.currentTarget
  if (!(content instanceof HTMLElement)) return
  const first = content.querySelector(FOCUSABLE)
  if (!first?.matches('[data-slot="info-tip"]')) return
  event.preventDefault()
  content.focus()
}
