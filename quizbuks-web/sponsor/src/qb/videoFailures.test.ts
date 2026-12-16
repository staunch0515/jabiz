import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetVideoFailures, VIDEO_RETRY_DELAYS_MS, videoError, videoFailed } from './videoFailures'

const FILE = 'https://videos.example.com/kinujo/46cc73b02907432a.mp4'
const OTHER = 'https://videos.example.com/kinujo/portrait.mp4'

/** A `<video>` on `address` whose last error has `code` (HTML's `MediaError` codes). */
function video(address: string, code: number | null, values: { currentTime?: number; paused?: boolean } = {}) {
  const element = document.createElement('video')
  element.setAttribute('src', address)
  Object.defineProperty(element, 'currentSrc', { value: address, configurable: true })
  Object.defineProperty(element, 'error', { value: code == null ? null : { code }, configurable: true, writable: true })
  Object.defineProperty(element, 'currentTime', { value: values.currentTime ?? 0, configurable: true, writable: true })
  Object.defineProperty(element, 'paused', { value: values.paused ?? false, configurable: true })
  const load = vi.fn()
  const play = vi.fn(() => Promise.resolve())
  const pause = vi.fn()
  Object.assign(element, { load, play, pause })
  return { element, load, play, pause }
}

beforeEach(() => {
  vi.useFakeTimers()
  resetVideoFailures()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('videoError (F-S15: which errors mark a file as not playing)', () => {
  it('marks a file the browser cannot play at once', () => {
    videoError(video(FILE, 4).element, FILE)
    expect(videoFailed(FILE)).toBe(true)
  })

  it('marks a file that cannot be decoded at once', () => {
    videoError(video(FILE, 3).element, FILE)
    expect(videoFailed(FILE)).toBe(true)
  })

  it('ignores an aborted load', () => {
    const { element, load } = video(FILE, 1)
    videoError(element, FILE)
    vi.runAllTimers()
    expect(videoFailed(FILE)).toBe(false)
    expect(load).not.toHaveBeenCalled()
  })

  it('ignores an event with no error on the element', () => {
    videoError(video(FILE, null).element, FILE)
    expect(videoFailed(FILE)).toBe(false)
  })

  it('ignores an error from the address the element had before (the stage reuses its <video>)', () => {
    // The element still on the file before; the stage already names the next file.
    videoError(video(OTHER, 4).element, FILE)
    expect(videoFailed(FILE)).toBe(false)
    expect(videoFailed(OTHER)).toBe(false)
  })

  it('compares the absolute address the element resolved', () => {
    const { element } = video('/files/clip.mp4', 4)
    Object.defineProperty(element, 'currentSrc', { value: new URL('/files/clip.mp4', document.baseURI).href })
    videoError(element, '/files/clip.mp4')
    expect(videoFailed('/files/clip.mp4')).toBe(true)
  })

  it('loads the file again after a network error, at the same position and playing', () => {
    const { element, load, play, pause } = video(FILE, 2, { currentTime: 12.5, paused: false })
    videoError(element, FILE)
    expect(videoFailed(FILE)).toBe(false)
    expect(load).not.toHaveBeenCalled()
    vi.advanceTimersByTime(VIDEO_RETRY_DELAYS_MS[0])
    expect(load).toHaveBeenCalledTimes(1)
    element.currentTime = 0
    element.dispatchEvent(new Event('loadedmetadata'))
    expect(element.currentTime).toBe(12.5)
    expect(play).toHaveBeenCalledTimes(1)
    expect(pause).not.toHaveBeenCalled()
  })

  it('keeps a paused video paused after the new try', () => {
    const { element, play, pause } = video(FILE, 2, { paused: true })
    videoError(element, FILE)
    vi.advanceTimersByTime(VIDEO_RETRY_DELAYS_MS[0])
    element.dispatchEvent(new Event('loadedmetadata'))
    expect(pause).toHaveBeenCalledTimes(1)
    expect(play).not.toHaveBeenCalled()
  })

  it('marks the file once the network tries run out', () => {
    const { element, load } = video(FILE, 2)
    for (const delay of VIDEO_RETRY_DELAYS_MS) {
      videoError(element, FILE)
      expect(videoFailed(FILE)).toBe(false)
      vi.advanceTimersByTime(delay)
    }
    expect(load).toHaveBeenCalledTimes(VIDEO_RETRY_DELAYS_MS.length)
    videoError(element, FILE)
    expect(videoFailed(FILE)).toBe(true)
  })

  it('does not count a second error while a try is waiting', () => {
    const { element, load } = video(FILE, 2)
    videoError(element, FILE)
    videoError(element, FILE)
    vi.advanceTimersByTime(VIDEO_RETRY_DELAYS_MS[0])
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('does not load again once the element has moved on to another file', () => {
    const { element, load } = video(FILE, 2)
    videoError(element, FILE)
    Object.defineProperty(element, 'currentSrc', { value: OTHER })
    vi.runAllTimers()
    expect(load).not.toHaveBeenCalled()
    expect(videoFailed(FILE)).toBe(false)
  })
})
