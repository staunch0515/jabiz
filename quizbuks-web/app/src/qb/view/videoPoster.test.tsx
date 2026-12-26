import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FRAME_AT_SEC, VideoPoster } from './VideoPoster'

const FILE = 'https://videos.example.com/roast.mp4'
const YOUTUBE = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'

/** The observer of the place, driven by the test. */
let seen: ((inView: boolean) => void) | null = null
function observed() {
  vi.stubGlobal('IntersectionObserver', class {
    private readonly callback: (entries: { isIntersecting: boolean }[]) => void
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
      this.callback = callback
    }
    observe() {
      seen = (inView) => this.callback([{ isIntersecting: inView }])
    }
    disconnect() {
      seen = null
    }
  })
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  seen = null
})

describe('a video file without a cover shows a frame of its own where nothing plays (Q127, 2026-12-27)', () => {
  it('asks for the file only near the window: muted, never playing, no controls, hidden until it has a frame', () => {
    observed()
    render(<VideoPoster player={FILE} cover={null} frame />)
    expect(screen.getByTestId('video-frame-place')).toBeTruthy()
    expect(screen.queryByTestId('video-frame')).toBeNull()
    act(() => seen!(true))
    const video = screen.getByTestId('video-frame') as HTMLVideoElement
    expect(video.getAttribute('src')).toBe(`${FILE}#t=${FRAME_AT_SEC}`)
    expect(video.muted).toBe(true)
    expect(video.autoplay).toBe(false)
    expect(video.controls).toBe(false)
    expect(video.getAttribute('preload')).toBe('metadata')
    expect(video.getAttribute('aria-hidden')).toBe('true')
    expect(video.tabIndex).toBe(-1)
    expect(video.className).toContain('opacity-0')
    // The same box before and after: it fills its place.
    expect(video.className).toContain('absolute inset-0 size-full')
    fireEvent.loadedData(video)
    expect(video.className).toContain('opacity-100')
    // Out of the window again, the file is let go.
    act(() => seen!(false))
    expect(screen.queryByTestId('video-frame')).toBeNull()
  })

  it('keeps the place\'s ground when the file fails', () => {
    observed()
    render(<VideoPoster player={FILE} cover={null} frame />)
    act(() => seen!(true))
    fireEvent.error(screen.getByTestId('video-frame'))
    expect(screen.queryByTestId('video-frame')).toBeNull()
    expect(screen.getByTestId('video-frame-place')).toBeTruthy()
  })

  it('is not used on the pages that play (no `frame`), nor for a site\'s player', () => {
    observed()
    const { container, rerender } = render(<VideoPoster player={FILE} cover={null} />)
    expect(container.querySelector('video')).toBeNull()
    rerender(<VideoPoster player={YOUTUBE} cover={null} frame />)
    expect(container.querySelector('video')).toBeNull()
    expect(screen.getByTestId('video-poster')).toBeTruthy()
  })
})
