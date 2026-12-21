import { cn } from '@jabiz/ui'
import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { canGoBack, navigate } from '../qb/router'

/*
 * Board ⑦e2 (v292, the requester 2026-12-21): X's ←. Only the four pages of the bottom menu keep the avatar at the top
 * left (`topLeftOf` in `areas.ts`); every other page has this button in the very same 36 px slot, never on a row of its
 * own: in the page's top bar, at the left of its first row, or floating over its cover (the profile, ⑦e2a).
 */

/** Back to the page before within the app; the home when the page was opened first (a link, a code, a mail, a reload). */
export function historyBack() {
  if (canGoBack()) window.history.back()
  else navigate('/')
}

/**
 * The ← of ⑦e2: 36 px, the arrow 22 px in the text's colour. `floating` (⑦e2a): over a cover, a dark see-through
 * circle and a white arrow, the same in either appearance; `floating={false}` on the same button fades the circle out
 * (the profile scrolled), so the arrow never moves.
 */
export function BackButton({ floating, className, testId = 'head-back' }: {
  /** Over a cover (true), or the same button once the cover is scrolled away (false); none: in a bar or a row. */
  floating?: boolean
  className?: string
  testId?: string
}) {
  const { t } = useTranslation(APP)
  return (
    <button type="button" aria-label={t('nav.back')} data-testid={testId} onClick={historyBack}
      data-floating={floating === undefined ? undefined : String(floating)}
      className={cn('focus-visible:ring-ring flex size-(--x-avatar) shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2',
        'transition-colors duration-200 motion-reduce:transition-none',
        floating ? 'bg-black/55 text-white' : 'text-foreground hover:bg-accent/60 bg-transparent', className)}>
      <ArrowLeft aria-hidden strokeWidth={2.2} className="size-[22px]" />
    </button>
  )
}
