import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { LOADING_DELAY_MS, LOADING_SLOW_MS } from './loadingTimes'
import { Loading, PostPlaceholder, RowPlaceholder } from './Placeholder'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('loading as ⑦d says (Q120a)', () => {
  it('keeps the shapes unseen for 0.3 s (their room taken), then shows them, and after 10 s says the network is slow', () => {
    expect(LOADING_DELAY_MS).toBe(300)
    expect(LOADING_SLOW_MS).toBe(10_000)
    render(<Loading><RowPlaceholder /></Loading>)
    const status = screen.getByRole('status', { name: 'Loading' })
    expect(status).toHaveAttribute('aria-busy', 'true')
    // 2026-12-20: the shapes are laid out from the start, so nothing under them moves when they show.
    expect(screen.getAllByTestId('row-placeholder')).toHaveLength(3)
    expect(status).toHaveClass('invisible')
    act(() => vi.advanceTimersByTime(LOADING_DELAY_MS - 1))
    expect(status).toHaveClass('invisible')
    act(() => vi.advanceTimersByTime(1))
    expect(status).not.toHaveClass('invisible')
    expect(screen.getAllByTestId('row-placeholder')).toHaveLength(3)
    expect(screen.queryByTestId('loading-slow')).toBeNull()
    act(() => vi.advanceTimersByTime(LOADING_SLOW_MS - LOADING_DELAY_MS))
    expect(screen.getByTestId('loading-slow')).toHaveTextContent('The network is slow; still loading.')
    // It hangs under the shapes and takes no room of its own.
    expect(screen.getByTestId('loading-slow')).toHaveClass('absolute', 'top-full')
    // The shapes stay under the line.
    expect(screen.getAllByTestId('row-placeholder')).toHaveLength(3)
  })

  it('leaves no timer behind when the content comes', () => {
    const { unmount } = render(<Loading><RowPlaceholder /></Loading>)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('draws the home\'s post as ①c: a round picture, three lines, a 16:9 frame, a last line; two of them', () => {
    render(<Loading><PostPlaceholder /></Loading>)
    act(() => vi.advanceTimersByTime(LOADING_DELAY_MS))
    const posts = screen.getAllByTestId('post-placeholder')
    expect(posts).toHaveLength(2)
    const post = posts[0]
    expect(post.querySelectorAll('[data-bone="circle"]')).toHaveLength(1)
    expect(post.querySelector('[data-bone="circle"]')).toHaveClass('rounded-full', 'size-(--x-bone-avatar)')
    const bars = [...post.querySelectorAll<HTMLElement>('[data-bone="bar"]')].map((bar) => bar.style.width)
    expect(bars).toEqual(['45%', '80%', '65%', '50%'])
    expect(post.querySelector('[data-bone="media"]')).toHaveClass('aspect-video', 'w-full')
    // The platform's Skeleton, still for those who ask for less motion.
    expect(post.querySelector('[data-bone="media"]')).toHaveAttribute('data-slot', 'skeleton')
    expect(post.querySelector('[data-bone="media"]')).toHaveClass('motion-reduce:animate-none')
  })
})
