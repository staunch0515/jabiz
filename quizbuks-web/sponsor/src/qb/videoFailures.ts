import { useSyncExternalStore } from 'react'

/*
 * F-S15 (docs/quizbuks/plans/impl/F-S15.md): the video files whose `<video>` failed (no such file, not a video, a
 * format the browser does not play), by the address played, for as long as the app is open. A card, the vertical mode
 * and the start page then show the cover and a link to the file instead of a player that stays black. A page framed
 * from another site that refuses to be framed cannot be told (the browser fires `load` all the same): the help and
 * troubleshooting say so.
 */

const failed = new Set<string>()
const listeners = new Set<() => void>()
let version = 0

/** Marks a video file's address as not playing. */
export function markVideoFailed(player: string) {
  if (failed.has(player)) return
  failed.add(player)
  version += 1
  listeners.forEach((listener) => listener())
}

/*
 * 2026-12-16 (an Android phone's browser showed the cover and link for a normal faststart mp4): not every `error` is
 * the file's. An aborted load, or an error that belongs to the address the element had before (the stage changes its
 * `<video>`'s address from file to file), says nothing about this file. A network error on a slow or changing mobile
 * connection is retried a few times before the file is given up. Only a file the browser cannot play (not supported,
 * not decodable) is marked at once. Stalling or waiting for data is never a failure.
 */

/** HTML's `MediaError` codes (`MediaError` itself is not in every environment). */
const MEDIA_ERR_ABORTED = 1
const MEDIA_ERR_NETWORK = 2

/** The waits before each new try after a network error; after the last the file is marked. */
export const VIDEO_RETRY_DELAYS_MS = [1_000, 3_000, 8_000] as const

const retries = new WeakMap<HTMLVideoElement, { player: string; tries: number; timer: ReturnType<typeof setTimeout> | null }>()

/** An address as the element resolves it (`currentSrc` is absolute). */
function absolute(address: string): string {
  try {
    return new URL(address, document.baseURI).href
  } catch {
    return address
  }
}

/** Whether the element is (still) on the player's file. */
function playing(element: HTMLVideoElement, player: string): boolean {
  const address = element.currentSrc || element.getAttribute('src') || ''
  return !!address && absolute(address) === absolute(player)
}

/**
 * F-S15: a `<video>`'s `error` event, for the file `player` it should be showing. Marks the file failed only when the
 * error is that file's own and is not an aborted load; a network error loads the file again (at the same position,
 * playing or paused as it was) up to `VIDEO_RETRY_DELAYS_MS.length` times first.
 */
export function videoError(element: HTMLVideoElement, player: string) {
  const code = element.error?.code
  if (!code || code === MEDIA_ERR_ABORTED || !playing(element, player)) return
  if (code === MEDIA_ERR_NETWORK) {
    const known = retries.get(element)
    const state = known && known.player === player ? known : { player, tries: 0, timer: null }
    if (state.timer) return
    if (state.tries < VIDEO_RETRY_DELAYS_MS.length) {
      const at = element.currentTime
      const paused = element.paused
      state.timer = setTimeout(() => {
        state.timer = null
        // Moved on to another file meanwhile: this one is no longer asked for.
        if (!playing(element, player)) return
        reload(element, at, paused)
      }, VIDEO_RETRY_DELAYS_MS[state.tries])
      state.tries += 1
      retries.set(element, state)
      return
    }
  }
  retries.delete(element)
  markVideoFailed(player)
}

/** Loads the file again and, once it is known again, goes back to the position and to playing or paused. */
function reload(element: HTMLVideoElement, at: number, paused: boolean) {
  const resume = () => {
    element.removeEventListener('loadedmetadata', resume)
    if (at > 0 && Number.isFinite(at)) {
      try {
        element.currentTime = at
      } catch {
        // A position the file no longer has: from the start.
      }
    }
    // `load()` pauses; `autoplay` would start the file again even if the viewer had paused it.
    if (paused) element.pause()
    else void element.play()?.catch(() => undefined)
  }
  element.addEventListener('loadedmetadata', resume)
  element.load()
}

/** Whether a video's address was found not to play. */
export function videoFailed(player: string | null | undefined): boolean {
  return !!player && failed.has(player)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** `videoFailed`, kept up to date. */
export function useVideoFailed(player: string | null | undefined): boolean {
  useSyncExternalStore(subscribe, () => version, () => version)
  return videoFailed(player)
}

/** Forgets every failure (tests). */
export function resetVideoFailures() {
  failed.clear()
  version += 1
  listeners.forEach((listener) => listener())
}
