import { runProcess } from '@jabiz/client'
import { useSyncExternalStore } from 'react'
import { PLAY } from '../qb/ids'
import { watched, type Outcome, type Surface, type Timer } from './rules'

/*
 * Q127 §4.1: a video publication watched long enough is reported with `QB_VIDEO_VIEW_REPORT`, one publication a call,
 * once per publication in this tab (the server records one view per taker and publication anyway). The calls go one at
 * a time. A call that failed for no fault of the report (no network, a 5xx, a 429) is made again, later and when the
 * page goes to the background; one the server refused (any other 4xx) is dropped. What is not answered yet is also
 * kept in this tab's sessionStorage: a call cut short by leaving the page (a reload, a link, the screen locked) is
 * made by the next page. Storage can be missing or refuse: every access is guarded.
 *
 * Once the server says the view counted (or had before), the publication is one of `useWatchedVideos()`: the home and
 * the video mode leave it out from then on, without reading the feed again.
 */

export interface VideoViewReport {
  publicationId: string
  surface: Surface
  seconds: number
  timer: Timer
}

/** `QB_VIDEO_VIEW_REPORT`'s output. */
export interface VideoViewOutput {
  outcome: Outcome
  viewedAt: string | null
}

const KEY = 'qb.video-view.pending'
/** The most kept from an earlier page. */
const MAX_KEPT = 50
/** The waits before a failed call is made again; the last one repeats. */
const RETRY_MS = [5_000, 15_000, 60_000] as const
/** How long after a page opens what the page before left is reported. */
const RESUME_MS = 3_000

const queue: VideoViewReport[] = []
const made = new Set<string>()
let inFlight: VideoViewReport | null = null
let sending: Promise<void> | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let failures = 0
let listening = false

let watchedIds: ReadonlySet<string> = new Set()
const listeners = new Set<() => void>()

function save() {
  try {
    const pending = [...(inFlight ? [inFlight] : []), ...queue]
    if (pending.length === 0) window.sessionStorage.removeItem(KEY)
    else window.sessionStorage.setItem(KEY, JSON.stringify(pending))
  } catch {
    // Kept in memory only.
  }
}

function restore(): VideoViewReport[] {
  try {
    const text = window.sessionStorage.getItem(KEY)
    const kept = text ? JSON.parse(text) as unknown : null
    return Array.isArray(kept) ? kept.filter((r): r is VideoViewReport => typeof r === 'object' && r !== null
      && typeof (r as VideoViewReport).publicationId === 'string'
      && ((r as VideoViewReport).surface === 'MODE' || (r as VideoViewReport).surface === 'PAGE')
      && Number.isFinite((r as VideoViewReport).seconds)).slice(0, MAX_KEPT) : []
  } catch {
    return []
  }
}

/** The publication was watched (the server said so): the home and the video mode leave it out. */
export function markWatched(publicationId: string) {
  if (watchedIds.has(publicationId)) return
  watchedIds = new Set([...watchedIds, publicationId])
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
const snapshot = () => watchedIds

/** The video publications this tab's reports got recorded (or found recorded) since it opened. */
export function useWatchedVideos(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

/** Whether this tab reported the publication already. */
export function viewReported(publicationId: string): boolean {
  return made.has(publicationId)
}

/** Reports a view; false when this tab did already. */
export function queueView(report: VideoViewReport): boolean {
  if (made.has(report.publicationId)) return false
  made.add(report.publicationId)
  queue.push(report)
  save()
  listen()
  void flushViews()
  return true
}

function retryLater() {
  if (timer || queue.length === 0) return
  const wait = RETRY_MS[Math.min(failures, RETRY_MS.length) - 1] ?? RETRY_MS[0]
  timer = setTimeout(() => {
    timer = null
    void flushViews()
  }, wait)
}

/** Makes the calls waiting, one at a time; stops at the first that failed (made again later). */
export async function flushViews(): Promise<void> {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  if (sending) {
    await sending
    return
  }
  sending = (async () => {
    while (queue.length > 0) {
      const report = queue[0]!
      inFlight = report
      queue.shift()
      try {
        const output = await runProcess<VideoViewOutput>(PLAY.videoView, { ...report })
        failures = 0
        if (watched(output?.outcome)) markWatched(report.publicationId)
      } catch (error) {
        const status = (error as { status?: number } | null)?.status
        if (status == null || status >= 500 || status === 429) {
          queue.unshift(report)
          failures += 1
          return
        }
        // Refused (not found, not allowed, not valid): nothing to gain from repeating.
      } finally {
        inFlight = null
        save()
      }
    }
  })().finally(() => {
    sending = null
    retryLater()
  })
  await sending
}

/** Forgets every report and what was watched (on signing out, and between tests). */
export function forgetViews() {
  queue.length = 0
  inFlight = null
  sending = null
  failures = 0
  made.clear()
  if (timer) clearTimeout(timer)
  timer = null
  save()
  if (watchedIds.size > 0) {
    watchedIds = new Set()
    for (const listener of listeners) listener()
  }
}

/** What is waiting to be sent (for tests). */
export function pendingViews(): readonly VideoViewReport[] {
  return [...queue]
}

function listen() {
  if (listening || typeof document === 'undefined') return
  listening = true
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushViews()
  })
  window.addEventListener('pagehide', () => void flushViews())
}

/** What an earlier page of this tab left unanswered is reported now. */
export function resumeViews() {
  const kept = restore()
  if (kept.length === 0) return
  for (const report of kept) {
    if (!made.has(report.publicationId)) {
      made.add(report.publicationId)
      queue.push(report)
    }
  }
  listen()
  // Not at once: the page's session is still being restored.
  if (!timer) {
    timer = setTimeout(() => {
      timer = null
      void flushViews()
    }, RESUME_MS)
  }
}

if (typeof window !== 'undefined') resumeViews()
