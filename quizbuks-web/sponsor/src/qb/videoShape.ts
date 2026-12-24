import { useEffect, useState, useSyncExternalStore } from 'react'
import { videoKind } from './video'

/**
 * A video's real orientation (2026-12-24, the requester: 「让所有的视频播放的地方都读取视频的方向」). The card's
 * `videoVertical` (F-S10) is frozen from a YouTube Shorts link or the Sponsor's tick, so a portrait video file whose
 * material was not ticked (the official quizzes' files, before the editor ticked it by itself) said "landscape" and
 * played in a 16:9 box. A video file says its own shape in its metadata: this module reads it (`probeVideoShape`, a
 * hidden `<video preload="metadata">`) or hears it from any `<video>` that loaded it (`noteVideoShape`), and keeps it
 * on the device (`localStorage`), so that the next time the shape is known before anything is drawn.
 *
 * The rule (`isVertical`): a video file's own shape where known, else the stored flag; another site's player cannot
 * tell its shape to the page, so its flag alone. Pages never jump (memory rule, 2026-12-19): a page waits for the
 * shapes of its file videos before its first paint (`useVideoShapesSettled`, at most `PROBE_TIMEOUT_MS`, then the
 * stored flag; the home waits for its first posts), every place keeps the shape it was first drawn with
 * (`useFirstVertical`), and only the full-screen players (the video mode, the sign-in video), whose box covers nothing
 * else, follow a shape the stage's `<video>` says while they are open (with the file's metadata, before its first
 * frame fades in).
 */

/** How long a page waits for a file's metadata before going on with the stored flag. */
export const PROBE_TIMEOUT_MS = 2500
/** At most this many probes load at once (a home of many file videos does not open them all together). */
const PROBES_AT_ONCE = 2
/** The device keeps the shapes of at most this many videos (the newest). */
const KEPT = 300
const STORAGE_KEY = 'qb.video-shapes'

/** true: portrait (taller than wide); false: landscape or square. */
const shapes = new Map<string, boolean>()
/** Files whose probe ended without a shape (failed or timed out): a page does not wait for them again. */
const unknown = new Set<string>()
const running = new Map<string, Promise<boolean | undefined>>()
const queue: (() => void)[] = []
let active = 0
let version = 0
const listeners = new Set<() => void>()
let loaded = false

function load() {
  if (loaded) return
  loaded = true
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
    const saved = raw ? JSON.parse(raw) as Record<string, unknown> : {}
    for (const [player, value] of Object.entries(saved)) {
      if (typeof value === 'boolean') shapes.set(player, value)
    }
  } catch {
    // A device that keeps nothing (private mode, a full storage) learns the shapes again.
  }
}

function save() {
  try {
    const entries = [...shapes.entries()].slice(-KEPT)
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)))
  } catch {
    // As above.
  }
}

function changed() {
  version += 1
  for (const listener of listeners) listener()
}

/** The shape a video file is known to have (true: portrait); undefined when not known (or not a file). */
export function knownVertical(player: string | null | undefined): boolean | undefined {
  if (!player || videoKind(player) !== 'file') return undefined
  load()
  return shapes.get(player)
}

/** Whether a video shows upright: a file's own shape where known, else the stored flag (F-S10's `videoVertical`). */
export function isVertical(player: string | null | undefined, stored: boolean | null | undefined): boolean {
  if (!player) return false
  return knownVertical(player) ?? stored === true
}

/** Whether a video's shape is still to be read before a page may draw it: a file not known and not given up on. */
export function shapePending(player: string | null | undefined): boolean {
  if (!player || videoKind(player) !== 'file') return false
  load()
  return !shapes.has(player) && !unknown.has(player)
}

/**
 * What a `<video>` that loaded a file's metadata says of its shape (the stage's element, a player's, a still's, the
 * editor's preview). A file without a picture's size (audio only, not yet known) says nothing.
 */
export function noteVideoShape(player: string | null | undefined, width: number, height: number) {
  if (!player || videoKind(player) !== 'file' || !(width > 0) || !(height > 0)) return
  load()
  const vertical = height > width
  unknown.delete(player)
  if (shapes.get(player) === vertical) return
  shapes.delete(player)
  shapes.set(player, vertical)
  save()
  changed()
}

/** `noteVideoShape` from a `<video>` element's `loadedmetadata` (its address taken as the player when none given). */
export function noteVideoElement(element: HTMLVideoElement, player?: string | null) {
  noteVideoShape(player ?? element.getAttribute('src')?.replace(/#.*$/, ''), element.videoWidth, element.videoHeight)
}

function next() {
  while (active < PROBES_AT_ONCE && queue.length > 0) {
    active += 1
    queue.shift()!()
  }
}

/**
 * Reads a video file's shape from its metadata: a hidden, muted `<video preload="metadata">` in the document (an
 * iPhone loads the metadata of an element in the document; it is never painted, so nothing else of the page changes),
 * removed once it says or after `PROBE_TIMEOUT_MS`. Resolves to the shape, or undefined when it could not be read.
 */
export function probeVideoShape(player: string | null | undefined): Promise<boolean | undefined> {
  if (!player || videoKind(player) !== 'file') return Promise.resolve(undefined)
  load()
  if (shapes.has(player)) return Promise.resolve(shapes.get(player))
  const pending = running.get(player)
  if (pending) return pending
  const promise = new Promise<boolean | undefined>((resolve) => {
    queue.push(() => {
      let element: HTMLVideoElement | null = null
      const wait: { timer?: ReturnType<typeof setTimeout> } = {}
      let done = false
      const finish = () => {
        if (done) return
        done = true
        if (wait.timer) clearTimeout(wait.timer)
        if (element) {
          element.removeAttribute('src')
          element.remove()
        }
        running.delete(player!)
        if (!shapes.has(player!)) {
          unknown.add(player!)
          changed()
        }
        active -= 1
        next()
        resolve(shapes.get(player!))
      }
      if (typeof document === 'undefined') {
        finish()
        return
      }
      const probe = document.createElement('video')
      element = probe
      probe.muted = true
      probe.playsInline = true
      probe.preload = 'metadata'
      probe.setAttribute('playsinline', '')
      probe.setAttribute('aria-hidden', 'true')
      probe.dataset.testid = 'video-shape-probe'
      Object.assign(probe.style, { position: 'fixed', left: '-9999px', top: '0', width: '1px', height: '1px',
        opacity: '0', pointerEvents: 'none' })
      probe.addEventListener('loadedmetadata', () => {
        noteVideoShape(player, probe.videoWidth, probe.videoHeight)
        finish()
      }, { once: true })
      probe.addEventListener('error', () => finish(), { once: true })
      wait.timer = setTimeout(finish, PROBE_TIMEOUT_MS)
      probe.src = player!
      document.body.appendChild(probe)
      probe.load()
    })
    next()
  })
  running.set(player, promise)
  return promise
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Re-renders when a shape becomes known (the full-screen video mode follows it); the count of changes. */
export function useVideoShapes(): number {
  return useSyncExternalStore(subscribe, () => version, () => version)
}

/**
 * Whether the shapes of these videos are settled for a page's first paint: every video file among them known or given
 * up on. Starts their probes. Not a file (or none): settled at once.
 */
export function useVideoShapesSettled(players: readonly (string | null | undefined)[]): boolean {
  useVideoShapes()
  const key = players.filter((player): player is string => !!player && videoKind(player) === 'file').join('\n')
  useEffect(() => {
    for (const player of key ? key.split('\n') : []) void probeVideoShape(player)
  }, [key])
  return !players.some(shapePending)
}

/**
 * `useVideoShapesSettled` for a page's first paint, held once true: the page waits (its grey placeholder) until the
 * shapes of its videos are settled, and never goes back to waiting (a refetch, a shape learned later). `enabled`: the
 * page has its data (an empty list before it would settle at once).
 */
export function useShapesReady(players: readonly (string | null | undefined)[], enabled = true): boolean {
  const settled = useVideoShapesSettled(players)
  const [ready, setReady] = useState(false)
  if (enabled && settled && !ready) setReady(true)
  return ready || (enabled && settled)
}

/**
 * A video's shape as it is when its place is first drawn (`isVertical`), kept while the player stays the same (a page
 * never jumps when the stage's `<video>` later says the shape); a new player takes its own. Starts no probe: probes
 * run only before a page's first paint (`useShapesReady`), never beside a playing video (2026-11-28: on an iPhone
 * other `<video>` elements kept the playing one from showing); the players that load a file tell its shape anyway.
 */
export function useFirstVertical(player: string | null | undefined, stored: boolean | null | undefined): boolean {
  const [held, setHeld] = useState(() => ({ player, vertical: isVertical(player, stored) }))
  if (held.player !== player) {
    const next = { player, vertical: isVertical(player, stored) }
    setHeld(next)
    return next.vertical
  }
  return held.vertical
}

/** For tests: forgets every shape, probe and listener's count. */
export function resetVideoShapes() {
  shapes.clear()
  unknown.clear()
  running.clear()
  queue.length = 0
  active = 0
  loaded = false
  try {
    globalThis.localStorage?.removeItem(STORAGE_KEY)
  } catch {
    // Nothing kept.
  }
  changed()
}
