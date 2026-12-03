import { Spinner } from '@jabiz/ui'
import { useRef, useState, type ReactNode, type TouchEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import './messages'

/** How far a finger pulls (in px, already halved as the content follows it) before letting go refreshes. */
export const PULL_THRESHOLD = 56
const PULL_MAX = 80

/**
 * Pull down at the top of a page to load it again (Q121a; ⑦d rule 5): while the finger pulls, a small spinner comes
 * down at the top; let go past the threshold and `onRefresh` runs, the spinner staying while `refreshing`. What is
 * shown stays where it is until the new content replaces it. Only at the top of the page (the window has not
 * scrolled), so a pull in the middle of the list scrolls as ever. Touch only: a mouse has the page's "重试".
 */
export function PullRefresh({ onRefresh, refreshing, children, 'data-testid': testId = 'pull-refresh' }: {
  onRefresh: () => void
  refreshing: boolean
  children: ReactNode
  'data-testid'?: string
}) {
  const { t } = useTranslation(APP)
  const start = useRef<number | null>(null)
  const [pull, setPull] = useState(0)
  const onTouchStart = (event: TouchEvent) => {
    start.current = window.scrollY <= 0 && !refreshing ? event.touches[0]?.clientY ?? null : null
  }
  const onTouchMove = (event: TouchEvent) => {
    if (start.current === null) return
    const moved = (event.touches[0]?.clientY ?? start.current) - start.current
    // Halved, so the spinner trails the finger as a page that resists.
    setPull(moved > 0 ? Math.min(PULL_MAX, moved / 2) : 0)
  }
  const onTouchEnd = () => {
    if (start.current !== null && pull >= PULL_THRESHOLD) onRefresh()
    start.current = null
    setPull(0)
  }
  const height = refreshing ? PULL_THRESHOLD : pull
  return (
    <div onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}
      data-testid={testId} data-state={refreshing ? 'refreshing' : pull >= PULL_THRESHOLD ? 'ready' : pull > 0 ? 'pulling' : 'idle'}>
      <div aria-hidden={!refreshing} className="flex items-center justify-center overflow-hidden"
        style={{ height, transition: pull > 0 ? 'none' : 'height 150ms ease-out' }} data-testid={`${testId}-indicator`}>
        {height > 0 && <Spinner label={t('frame.pull.refreshing')} />}
      </div>
      {children}
    </div>
  )
}
