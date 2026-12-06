import { useServiceWorkerUpdate } from '@jabiz/client'
import { RefreshCw } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'

/**
 * 2026-11-28 (the requester: the bands at the top of the home were a nuisance): x.com's "Show new posts", a pill that
 * floats under the header in the middle of the column, takes no room of the page and goes once tapped. One at a time:
 * a new version of the app, else what waits for the taker on the home (`HomeNotice`).
 */
export function TopPill({ icon, label, onClick, testId }: {
  icon: ReactNode
  label: string
  onClick: () => void
  testId: string
}) {
  // Q114 M1: over the first post it hid its Sponsor and its name and stayed there as the page scrolled on: it goes
  // once the page is scrolled down and comes back at the top (a tap still makes it go for good, `HomeNotice`).
  if (useScrolledDown()) return null
  return (
    <div role="status" className="pointer-events-none sticky top-[4.25rem] z-20 flex h-0 justify-center"
      data-testid={`${testId}-place`}>
      <button type="button" onClick={onClick} data-testid={testId}
        className={PILL}>
        {icon}
        <span className="truncate">{label}</span>
      </button>
    </div>
  )
}

/** The pill's look, shared with the notice of a list that could not load more (`LoadMore`, ⑦d 9). */
export const PILL = 'bg-primary text-primary-foreground focus-visible:ring-ring pointer-events-auto flex h-9 max-w-[calc(100%-2rem)] items-center gap-2 rounded-full px-4 text-[15px] leading-5 font-bold shadow-md outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-offset-2 [&_svg]:size-4 [&_svg]:shrink-0'

/** How far down the page is scrolled before the pill goes: past the head's own 20 px (§9.1a), a scroll meant. */
export const PILL_SCROLL_AWAY = 80

/** Whether the document is scrolled down past {@link PILL_SCROLL_AWAY}. */
function useScrolledDown(): boolean {
  const [down, setDown] = useState(() => typeof window !== 'undefined' && window.scrollY > PILL_SCROLL_AWAY)
  useEffect(() => {
    const update = () => setDown(window.scrollY > PILL_SCROLL_AWAY)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])
  return down
}

/** A new version of the app is waiting: a tap takes it (the platform's Service Worker, updated with consent). */
export function UpdatePill() {
  const { t } = useTranslation(APP)
  const update = useServiceWorkerUpdate()
  if (!update) return null
  return <TopPill icon={<RefreshCw aria-hidden />} label={t('notices.update')} onClick={() => update()}
    testId="app-update" />
}

/** Whether a new version waits (the home then keeps its own pill back: one at a time). */
export function useUpdateWaiting(): boolean {
  return !!useServiceWorkerUpdate()
}
