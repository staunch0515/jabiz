import { act, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  isVertical, knownVertical, noteVideoElement, noteVideoShape, probeVideoShape, PROBE_TIMEOUT_MS, resetVideoShapes,
  shapePending, useFirstVertical, useShapesReady, useVideoShapes,
} from './videoShape'

const FILE = 'https://videos.quizbuks.com/quizbuks/upright.mp4'
const OTHER = 'https://videos.quizbuks.com/quizbuks/across.mp4'
const YOUTUBE = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'

/** The probe's `<video>` answers as a file of this size would (jsdom loads no media). */
function filesAre(sizes: Record<string, [number, number] | 'error' | 'silent'>) {
  const load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(function (this: HTMLMediaElement) {
    const size = sizes[this.getAttribute('src') ?? '']
    if (size === 'silent') return
    queueMicrotask(() => {
      if (size === 'error' || !size) {
        this.dispatchEvent(new Event('error'))
        return
      }
      Object.defineProperty(this, 'videoWidth', { value: size[0], configurable: true })
      Object.defineProperty(this, 'videoHeight', { value: size[1], configurable: true })
      this.dispatchEvent(new Event('loadedmetadata'))
    })
  })
  return load
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  resetVideoShapes()
})

describe('a video\'s shape (2026-12-24: every place reads the video\'s orientation)', () => {
  it('takes a video file\'s own shape where known, else the stored flag; another site\'s player its flag alone', () => {
    expect(isVertical(FILE, false)).toBe(false)
    expect(isVertical(FILE, true)).toBe(true)
    noteVideoShape(FILE, 1080, 1920)
    expect(isVertical(FILE, false)).toBe(true)
    noteVideoShape(OTHER, 1920, 1080)
    // The Sponsor ticked an across file: its own shape wins.
    expect(isVertical(OTHER, true)).toBe(false)
    // A site's player cannot say its shape to the page: its flag (a Shorts link, the Sponsor's tick).
    noteVideoShape(YOUTUBE, 1080, 1920)
    expect(knownVertical(YOUTUBE)).toBeUndefined()
    expect(isVertical(YOUTUBE, false)).toBe(false)
    expect(isVertical(YOUTUBE, true)).toBe(true)
    expect(isVertical(null, true)).toBe(false)
  })

  it('counts a square file as across and says nothing without a picture size', () => {
    noteVideoShape(FILE, 0, 0)
    expect(knownVertical(FILE)).toBeUndefined()
    noteVideoShape(FILE, 1080, 1080)
    expect(knownVertical(FILE)).toBe(false)
  })

  it('keeps the shapes on the device, so the next visit knows them before anything is drawn', () => {
    noteVideoShape(FILE, 720, 1280)
    expect(JSON.parse(localStorage.getItem('qb.video-shapes')!)).toEqual({ [FILE]: true })
    // A new page load (the module's memory gone) reads them back.
    const saved = localStorage.getItem('qb.video-shapes')!
    resetVideoShapes()
    localStorage.setItem('qb.video-shapes', saved)
    expect(knownVertical(FILE)).toBe(true)
  })

  it('hears the shape from a <video> that loaded the file, its first-frame fragment left out', () => {
    const element = document.createElement('video')
    element.setAttribute('src', `${FILE}#t=0.1`)
    Object.defineProperty(element, 'videoWidth', { value: 1080 })
    Object.defineProperty(element, 'videoHeight', { value: 1920 })
    noteVideoElement(element)
    expect(knownVertical(FILE)).toBe(true)
  })

  it('reads a file\'s shape with a hidden <video> that is removed once it says', async () => {
    filesAre({ [FILE]: [1080, 1920], [OTHER]: [1920, 1080] })
    expect(shapePending(FILE)).toBe(true)
    const probe = probeVideoShape(FILE)
    const element = document.querySelector<HTMLVideoElement>('[data-testid="video-shape-probe"]')!
    expect(element.preload).toBe('metadata')
    expect(element.muted).toBe(true)
    expect(element.style.opacity).toBe('0')
    await expect(probe).resolves.toBe(true)
    await expect(probeVideoShape(OTHER)).resolves.toBe(false)
    expect(document.querySelector('[data-testid="video-shape-probe"]')).toBeNull()
    expect(shapePending(FILE)).toBe(false)
    // Not a file: nothing to read.
    await expect(probeVideoShape(YOUTUBE)).resolves.toBeUndefined()
    expect(shapePending(YOUTUBE)).toBe(false)
  })

  it('gives up on a file that fails or says nothing in time, and a page does not wait for it again', async () => {
    vi.useFakeTimers()
    filesAre({ [FILE]: 'error', [OTHER]: 'silent' })
    await expect(probeVideoShape(FILE)).resolves.toBeUndefined()
    expect(shapePending(FILE)).toBe(false)
    const late = probeVideoShape(OTHER)
    await vi.advanceTimersByTimeAsync(PROBE_TIMEOUT_MS - 1)
    expect(shapePending(OTHER)).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    await expect(late).resolves.toBeUndefined()
    expect(shapePending(OTHER)).toBe(false)
    expect(document.querySelector('[data-testid="video-shape-probe"]')).toBeNull()
    // The stored flag holds for it.
    expect(isVertical(OTHER, true)).toBe(true)
  })

  it('loads at most two probes at once and one per file', async () => {
    filesAre(Object.fromEntries([1, 2, 3].map((n) => [`https://v.example.com/${n}.mp4`, 'silent' as const])))
    vi.useFakeTimers()
    const first = probeVideoShape('https://v.example.com/1.mp4')
    expect(probeVideoShape('https://v.example.com/1.mp4')).toBe(first)
    void probeVideoShape('https://v.example.com/2.mp4')
    void probeVideoShape('https://v.example.com/3.mp4')
    expect(document.querySelectorAll('[data-testid="video-shape-probe"]')).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(PROBE_TIMEOUT_MS)
    expect(document.querySelectorAll('[data-testid="video-shape-probe"]')).toHaveLength(1)
  })

  it('lets a page draw once its files\' shapes are read, and never makes it wait again', async () => {
    filesAre({ [FILE]: [1080, 1920] })
    const { result, rerender } = renderHook(({ players, enabled }) => useShapesReady(players, enabled),
      { initialProps: { players: [] as string[], enabled: false } })
    // No data yet: not ready (an empty list would settle at once).
    expect(result.current).toBe(false)
    rerender({ players: [FILE, YOUTUBE], enabled: true })
    expect(result.current).toBe(false)
    await act(async () => {
      await probeVideoShape(FILE)
    })
    expect(result.current).toBe(true)
    // A refetch with a new file: it stays drawn.
    rerender({ players: [OTHER], enabled: true })
    expect(result.current).toBe(true)
  })

  it('keeps the shape a place was first drawn with while its player stays (no jump), a new player its own', () => {
    const { result, rerender } = renderHook(({ player, stored }) => useFirstVertical(player, stored),
      { initialProps: { player: FILE, stored: false } })
    expect(result.current).toBe(false)
    act(() => noteVideoShape(FILE, 1080, 1920))
    rerender({ player: FILE, stored: false })
    expect(result.current).toBe(false)
    noteVideoShape(OTHER, 1080, 1920)
    rerender({ player: OTHER, stored: false })
    expect(result.current).toBe(true)
  })

  it('re-renders the full-screen players when a shape becomes known', () => {
    function Shape() {
      useVideoShapes()
      return <span data-testid="shape">{isVertical(FILE, false) ? 'upright' : 'across'}</span>
    }
    render(<Shape />)
    expect(screen.getByTestId('shape')).toHaveTextContent('across')
    act(() => noteVideoShape(FILE, 1080, 1920))
    expect(screen.getByTestId('shape')).toHaveTextContent('upright')
  })
})
