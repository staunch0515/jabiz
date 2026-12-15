import { cn } from '@jabiz/ui'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { QBVIEW } from './messages'

/**
 * The prize's notes under its row in the reward card (board ②d PrizeNotes, taker canvas v283; requester 2026-12-16
 * "要显示"): a white block with a thin edge and 12 px corners, in the prize's column. Its title names what the Sponsor
 * wrote ("领取地点与说明" for a prize collected in person, "使用说明" for a digital one); the text is the Sponsor's
 * own, line breaks kept, never a link. Up to three lines it is all shown; longer, three lines and "展开全文 ⌄", the
 * whole block a button that shows the rest in place and ends with "收起 ⌃" (no other page, no dialog).
 */
export function PrizeNotes({ kind, text }: { kind: 'redeem' | 'digital'; text: string }) {
  const { t } = useTranslation(QBVIEW)
  const body = useRef<HTMLSpanElement>(null)
  const [long, setLong] = useState(false)
  const [open, setOpen] = useState(false)
  // Whether the text runs past three lines is only known once laid out; measured while clamped, again on resize. The
  // block becomes a button when long, which renders a new text element: the effect runs again for it (`long`), and a
  // measure of an element no longer in the page (its size 0) is ignored, or it would flip the block back.
  useLayoutEffect(() => {
    const element = body.current
    if (!element || open) return
    const measure = () => {
      if (element.isConnected) setLong(element.scrollHeight > element.clientHeight + 1)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [text, open, long])
  const title = <span className="text-qb-reward-foreground text-[13px] leading-[18px] font-bold">{t(`start.notes.${kind}`)}</span>
  const words = (
    <span ref={body} className={cn('text-foreground/85 text-[14px] leading-[1.6] whitespace-pre-line', !open && 'line-clamp-3')}
      data-testid="detail-prize-notes-text">{text}</span>
  )
  const block = 'bg-background border-qb-reward/30 mt-2 flex w-full flex-col gap-1 rounded-[12px] border px-3 py-2.5 text-left'
  if (!long) return <div className={block} data-testid="detail-prize-notes" data-kind={kind}>{title}{words}</div>
  return (
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="detail-prize-notes"
      data-kind={kind} className={cn(block, 'focus-visible:ring-ring cursor-pointer outline-none focus-visible:ring-2')}>
      {title}{words}
      <span className="text-primary flex items-center gap-1 pt-0.5 text-[14px] font-semibold" data-testid="detail-prize-notes-toggle">
        {open ? t('start.notes.collapse') : t('start.notes.expand')}
        {open ? <ChevronUp aria-hidden className="size-4" strokeWidth={2.2} />
          : <ChevronDown aria-hidden className="size-4" strokeWidth={2.2} />}
      </span>
    </button>
  )
}
