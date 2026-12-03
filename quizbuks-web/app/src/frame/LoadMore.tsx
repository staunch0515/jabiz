import { ApiError } from '@jabiz/client'
import { Button, Spinner } from '@jabiz/ui'
import { CircleAlert, WifiOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import './messages'
import { PILL } from './TopPill'

/** Why the next page did not come (⑦d 9): the server answered with an error, or no answer came (the network). */
export type LoadFailure = 'offline' | 'server'

/** The reason of a failed request: an answer of the server is its error; no answer, or the device offline, the network's. */
export function loadFailure(cause: unknown): LoadFailure {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline'
  return cause instanceof ApiError ? 'server' : 'offline'
}

/**
 * What a long list shows at its end (Q120a; ⑦ "长列表往下滑就接着加载，不分页", ⑦d 4 and 9): no "show more" button.
 * When the end comes near (a screen ahead) the next page is asked for, once; while it comes the last row says
 * "正在加载" with a small spinner. When it fails (⑦d 9; the requester, 2026-12-03) the rows shown stay, the last row says
 * why (the network, the server) with a "重试", and a notice floats at the top in the look of the home's pill
 * (`TopPill`), saying the same; a tap on it retries too. It goes when the next try starts. The end of
 * the list says "没有更多了" (⑦; the requester chose it over ⑦d's nothing, 2026-12-03); `end="none"` leaves it out.
 * Where the browser cannot tell when the end is in view, a button across the row loads the next page instead.
 */
export function LoadMore({ hasMore, loading, error = false, cause, onMore, onRetry, end = 'text' }: {
  hasMore: boolean
  /** The next page is on the way. */
  loading: boolean
  /** The last request for the next page failed. */
  error?: boolean
  /** What failed (the query's `error`), for the reason shown; without it the reason is the network's. */
  cause?: unknown
  onMore: () => void
  /** Asks again after a failure; `onMore` when not given. */
  onRetry?: () => void
  /** What the end of the list says: "没有更多了" (default), or nothing. */
  end?: 'none' | 'text'
}) {
  const { t } = useTranslation(APP)
  const sentinel = useRef<HTMLDivElement>(null)
  const [observable] = useState(() => typeof window !== 'undefined' && 'IntersectionObserver' in window)
  // The latest props, for the observer made once.
  const latest = useRef({ hasMore, loading, error, onMore })
  useEffect(() => {
    latest.current = { hasMore, loading, error, onMore }
  })

  useEffect(() => {
    const node = sentinel.current
    if (!observable || !node) return
    const observer = new IntersectionObserver((entries) => {
      const now = latest.current
      if (entries.some((entry) => entry.isIntersecting) && now.hasMore && !now.loading && !now.error) now.onMore()
    }, { rootMargin: '0px 0px 100% 0px' })
    observer.observe(node)
    return () => observer.disconnect()
    // Observed again when a page has come: the end may still be in view, and asks for the next one.
  }, [observable, hasMore, loading])

  const row = 'text-muted-foreground flex min-h-12 items-center justify-center gap-2 text-sm'
  let content = null
  // A retry is under way while the query still holds its error: it shows as loading, and the notice goes.
  if (error && !loading) {
    const failure = loadFailure(cause)
    const reason = t(`frame.list.reason.${failure}`)
    const retry = onRetry ?? onMore
    content = (
      <>
        <div className={row} role="alert" data-testid="load-more-error" data-reason={failure}>
          <span className="flex min-w-0 flex-col items-start text-left">
            <span className="text-foreground font-bold">{t('frame.list.error')}</span>
            <span data-testid="load-more-reason">{reason}</span>
          </span>
          <Button variant="outline" size="sm" className="shrink-0 rounded-full" onClick={retry} data-testid="load-more-retry">
            {t('frame.list.retry')}
          </Button>
        </div>
        <div className="pointer-events-none fixed inset-x-0 top-[4.25rem] z-30 flex justify-center" data-testid="load-more-notice-place">
          <button type="button" className={PILL} onClick={retry} data-testid="load-more-notice">
            {failure === 'offline' ? <WifiOff aria-hidden /> : <CircleAlert aria-hidden />}
            <span className="truncate">{t('frame.list.notice', { reason })}</span>
          </button>
        </div>
      </>
    )
  } else if (loading) {
    content = <div className={row} data-testid="load-more-loading"><Spinner label={t('frame.list.loading')} showLabel /></div>
  } else if (hasMore && !observable) {
    content = (
      <Button variant="outline" className="h-11 w-full rounded-full" onClick={onMore} data-testid="load-more-button">
        {t('frame.list.more')}
      </Button>
    )
  } else if (!hasMore && end === 'text') {
    content = <div className={row} data-testid="list-end">{t('frame.list.end')}</div>
  }
  return (
    <div data-testid="load-more" data-state={loading ? 'loading' : error ? 'error' : hasMore ? 'more' : 'end'}>
      <div ref={sentinel} aria-hidden className="h-px" />
      {content}
    </div>
  )
}
