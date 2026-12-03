import { Button, Spinner } from '@jabiz/ui'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import './messages'

/**
 * What a long list shows at its end (Q120a; ⑦ "长列表往下滑就接着加载，不分页", ⑦d 4 and 9): no "show more" button.
 * When the end comes near (a screen ahead) the next page is asked for, once; while it comes the last row says
 * "正在加载" with a small spinner; when it fails, the rows shown stay and the last row offers to retry. The end of
 * the list says "没有更多了" (⑦; the requester chose it over ⑦d's nothing, 2026-12-03); `end="none"` leaves it out.
 * Where the browser cannot tell when the end is in view, a button across the row loads the next page instead.
 */
export function LoadMore({ hasMore, loading, error = false, onMore, onRetry, end = 'text' }: {
  hasMore: boolean
  /** The next page is on the way. */
  loading: boolean
  /** The last request for the next page failed. */
  error?: boolean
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
  if (error) {
    content = (
      <div className={row} role="alert">
        <span>{t('frame.list.error')}</span>
        <Button variant="outline" size="sm" className="rounded-full" onClick={onRetry ?? onMore} data-testid="load-more-retry">
          {t('frame.list.retry')}
        </Button>
      </div>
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
    <div data-testid="load-more" data-state={error ? 'error' : loading ? 'loading' : hasMore ? 'more' : 'end'}>
      <div ref={sentinel} aria-hidden className="h-px" />
      {content}
    </div>
  )
}
