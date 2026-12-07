/*
 * Q122d-2 / T2 (⑱d ⑱d2): dragging and zooming the whole map, pure. A view is the map's offset and scale on the screen
 * (screen = map × k + offset). Zoom keeps the point under the fingers (or the wheel) still; the map can never be
 * dragged wholly out of sight.
 */

export interface View {
  x: number
  y: number
  k: number
}

export interface Size {
  w: number
  h: number
}

export const MIN_K = 0.4
export const MAX_K = 2.5
/** How much of the map stays in sight at the edges. */
const KEEP = 48

export function clampK(k: number): number {
  return Math.min(MAX_K, Math.max(MIN_K, k))
}

/** The view keeping some of the map in sight whichever way it was dragged. */
export function clampPan(view: View, content: Size, viewport: Size): View {
  const w = content.w * view.k
  const h = content.h * view.k
  const x = Math.min(viewport.w - Math.min(KEEP, w), Math.max(Math.min(KEEP, w) - w, view.x))
  const y = Math.min(viewport.h - Math.min(KEEP, h), Math.max(Math.min(KEEP, h) - h, view.y))
  return { x, y, k: view.k }
}

/** The first view: from the top (as the boards), the whole map when it fits at a readable size, else its start. */
export function fit(content: Size, viewport: Size): View {
  const k = clampK(Math.max(0.6, Math.min(1, viewport.w / content.w, viewport.h / content.h)))
  const x = content.w * k < viewport.w ? (viewport.w - content.w * k) / 2 : 0
  return { x, y: 0, k }
}

/** Zoom to `k` keeping the screen point (px, py) on the same place of the map. */
export function zoomAt(view: View, k: number, px: number, py: number): View {
  const next = clampK(k)
  const mx = (px - view.x) / view.k
  const my = (py - view.y) / view.k
  return { x: px - mx * next, y: py - my * next, k: next }
}

export interface Point {
  x: number
  y: number
}

/** Two fingers moved from (a0, b0) to (a1, b1) since `start`: scale by their distance, move with their middle. */
export function pinch(start: View, a0: Point, b0: Point, a1: Point, b1: Point): View {
  const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1
  const d1 = Math.hypot(b1.x - a1.x, b1.y - a1.y)
  const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 }
  const m1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 }
  const zoomed = zoomAt(start, start.k * (d1 / d0), m0.x, m0.y)
  return { x: zoomed.x + (m1.x - m0.x), y: zoomed.y + (m1.y - m0.y), k: zoomed.k }
}

/** ⑱g: the push-in toward a tapped skill, ending with it in the middle at twice the scale. */
export function pushIn(view: View, point: Point, viewport: Size, k = Math.min(MAX_K, view.k * 2)): View {
  return { x: viewport.w / 2 - point.x * k, y: viewport.h / 2 - point.y * k, k }
}

/** The view a share `t` (0–1) of the way from `a` to `b`, eased in and out. */
export function between(a: View, b: View, t: number): View {
  const s = t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
  return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s, k: a.k + (b.k - a.k) * s }
}

/** ⑱g: the whole change of view takes 0.6 s (0.3 s push-in, 0.3 s the centre view rising); none with less motion. */
export const MORPH_MS = 600
export function pushInMs(reduced: boolean): number {
  return reduced ? 0 : MORPH_MS / 2
}

export function prefersLessMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
