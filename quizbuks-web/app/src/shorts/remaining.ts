/**
 * Q120d (board ⑤): how long a publication is still open, as the video mode says it under the Sponsor ("6 days left",
 * "6 hours left", "20 minutes left"), and whether it is less than a day (said in the warning colour).
 */
export interface Remaining {
  unit: 'days' | 'hours' | 'minutes'
  count: number
  soon: boolean
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** What is left from `now` (the server's time) to `endAt`; null once it has ended or without a valid end. */
export function remaining(endAt: string | null | undefined, now: number): Remaining | null {
  const end = endAt ? Date.parse(endAt) : NaN
  if (!Number.isFinite(end) || end <= now) return null
  const left = end - now
  if (left >= DAY) return { unit: 'days', count: Math.floor(left / DAY), soon: false }
  if (left >= HOUR) return { unit: 'hours', count: Math.floor(left / HOUR), soon: true }
  return { unit: 'minutes', count: Math.max(1, Math.floor(left / MINUTE)), soon: true }
}

/** A playing time as "1:03" (minutes and seconds; hours first when there are any). */
export function clockOf(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}
