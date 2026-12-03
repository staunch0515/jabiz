import { ApiError } from '@jabiz/client'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { LoadMore, loadFailure } from './LoadMore'

type Callback = (entries: { isIntersecting: boolean }[]) => void
let observed: Callback[] = []

function inView() {
  for (const callback of observed) callback([{ isIntersecting: true }])
}

beforeEach(() => {
  observed = []
  vi.stubGlobal('IntersectionObserver', class {
    private readonly callback: Callback
    constructor(callback: Callback) { this.callback = callback }
    observe() { observed.push(this.callback) }
    disconnect() { observed = observed.filter((c) => c !== this.callback) }
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('a list that loads on as it is scrolled (Q120a; ⑦, ⑦d 4 and 9)', () => {
  it('asks for the next page when its end comes into view, and not again while it comes', () => {
    const more = vi.fn()
    const { rerender } = render(<LoadMore hasMore loading={false} onMore={more} />)
    expect(screen.queryByRole('button')).toBeNull()
    inView()
    expect(more).toHaveBeenCalledOnce()
    rerender(<LoadMore hasMore loading onMore={more} />)
    inView()
    expect(more).toHaveBeenCalledOnce()
    expect(screen.getByTestId('load-more-loading')).toHaveTextContent('Loading')
  })

  it('says "No more" at the end by default (⑦, the requester 2026-12-03), and nothing when asked not to', () => {
    const more = vi.fn()
    const { rerender } = render(<LoadMore hasMore={false} loading={false} onMore={more} />)
    inView()
    expect(more).not.toHaveBeenCalled()
    expect(screen.getByTestId('list-end')).toHaveTextContent('No more')
    expect(screen.getByTestId('load-more')).toHaveAttribute('data-state', 'end')
    rerender(<LoadMore hasMore={false} loading={false} onMore={more} end="none" />)
    expect(screen.queryByTestId('list-end')).toBeNull()
  })

  it('says why the next page failed once, in a notice at the top; the last row only retries (⑦d 9)', async () => {
    const more = vi.fn()
    const retry = vi.fn()
    render(<LoadMore hasMore loading={false} error cause={new TypeError('Failed to fetch')} onMore={more} onRetry={retry} />)
    inView()
    expect(more).not.toHaveBeenCalled()
    const notice = screen.getByTestId('load-more-notice')
    expect(screen.getByRole('alert')).toContainElement(notice)
    expect(notice).toHaveTextContent('Could not load more: The network seems to be down')
    expect(screen.getByTestId('load-more-notice-place')).toHaveClass('fixed', 'top-[4.25rem]')
    const row = screen.getByTestId('load-more-error')
    expect(row).toHaveAttribute('data-reason', 'offline')
    expect(row).toHaveTextContent(/^Retry$/)
    expect(screen.getAllByText(/network/)).toHaveLength(1)
    await userEvent.click(screen.getByTestId('load-more-retry'))
    await userEvent.click(notice)
    expect(retry).toHaveBeenCalledTimes(2)
    expect(more).not.toHaveBeenCalled()
  })

  it('names the server when it answered with an error', () => {
    render(<LoadMore hasMore loading={false} error cause={new ApiError(500, { title: 'Internal' })} onMore={vi.fn()} />)
    expect(screen.getByTestId('load-more-notice')).toHaveTextContent('Could not load more: The server had a problem')
    expect(screen.getByTestId('load-more-error')).toHaveTextContent(/^Retry$/)
  })

  it('shows the retry under way as loading, and the notice goes (the query keeps its error meanwhile)', () => {
    render(<LoadMore hasMore loading error onMore={vi.fn()} />)
    expect(screen.getByTestId('load-more-loading')).toBeInTheDocument()
    expect(screen.queryByTestId('load-more-notice')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByTestId('load-more')).toHaveAttribute('data-state', 'loading')
  })

  it('takes the network for the reason when the device is offline, whatever failed', () => {
    vi.stubGlobal('navigator', { ...navigator, onLine: false })
    expect(loadFailure(new ApiError(503, undefined))).toBe('offline')
    vi.stubGlobal('navigator', { ...navigator, onLine: true })
    expect(loadFailure(new ApiError(503, undefined))).toBe('server')
    expect(loadFailure(undefined)).toBe('offline')
  })

  it('falls back to a button across the row where the browser cannot tell the end is in view', async () => {
    vi.unstubAllGlobals()
    const saved = (window as { IntersectionObserver?: unknown }).IntersectionObserver
    delete (window as { IntersectionObserver?: unknown }).IntersectionObserver
    try {
      const more = vi.fn()
      render(<LoadMore hasMore loading={false} onMore={more} />)
      await userEvent.click(screen.getByTestId('load-more-button'))
      expect(more).toHaveBeenCalledOnce()
      expect(screen.getByTestId('load-more-button')).toHaveClass('w-full')
    } finally {
      if (saved) (window as { IntersectionObserver?: unknown }).IntersectionObserver = saved
    }
  })
})
