/**
 * Q121a (①): how long a quiz is still open, as the home's card says it ("还剩 2天5小时"; under a day in hours, under an
 * hour in minutes), and whether that is under a day (the card says it in the warning colour). Pure: the caller gives
 * its now (the home's `at`). Counts down, so a part is cut, never rounded up: 5 h 59 min left is "5小时".
 */
export type TimeLeft =
  | { unit: 'daysHours'; days: number; hours: number; soon: false }
  | { unit: 'days'; count: number; soon: false }
  | { unit: 'hours' | 'minutes'; count: number; soon: true }

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** What is left of a quiz ending at `endAt` seen at `now`; null when either is not a time, or it has ended. */
export function timeLeft(endAt: string | null | undefined, now: string | Date | undefined): TimeLeft | null {
  if (!endAt || !now) return null
  const end = new Date(endAt)
  const at = now instanceof Date ? now : new Date(now)
  if (Number.isNaN(end.getTime()) || Number.isNaN(at.getTime())) return null
  const left = end.getTime() - at.getTime()
  if (left <= 0) return null
  if (left >= DAY) {
    const days = Math.floor(left / DAY)
    const hours = Math.floor((left % DAY) / HOUR)
    return hours > 0 ? { unit: 'daysHours', days, hours, soon: false } : { unit: 'days', count: days, soon: false }
  }
  if (left >= HOUR) return { unit: 'hours', count: Math.floor(left / HOUR), soon: true }
  return { unit: 'minutes', count: Math.max(1, Math.floor(left / MINUTE)), soon: true }
}

/**
 * Q121a (①, decision 1 of 2026-12-03): the prize's name on the card, the first sentence of what the sponsor wrote of
 * it (a line, or up to the first full stop), until the publication has a prize name of its own. Null for nothing.
 */
export function prizeName(description: string | null | undefined): string | null {
  const text = description?.trim()
  if (!text) return null
  const line = text.split(/\r?\n/, 1)[0].trim()
  // A Chinese or Japanese stop ends a sentence wherever it is; a Latin one only before a space or the end (not "1.5").
  const stop = line.search(/[。！？]|[.!?](?=\s|$)/)
  const first = (stop >= 0 ? line.slice(0, stop) : line).trim()
  return first || null
}
