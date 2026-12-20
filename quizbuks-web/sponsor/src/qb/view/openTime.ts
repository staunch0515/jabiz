/**
 * Board ⑦e (v289, "开放时间三种写法"): how long a publication is open, said the same way on every page that shows it
 * (the home's card, the video mode, the start page, a skill map's node, a sponsor's page), so that a card and its
 * start page never disagree. Three forms:
 *
 * - no end: "长期开放" (`always`);
 * - ending within 7 days: "还剩 6 天 8 小时", under a day "还剩 6 小时" (in the warning colour), under an hour in
 *   minutes (`left`);
 * - ending later: "截止 12月14日" (`until`, the day in the reader's own time zone).
 *
 * Pure: the caller gives its now. Counts down, so a part is cut, never rounded up: 5 h 59 min left is "5 小时".
 */
export type OpenTime =
  | { form: 'always' }
  | { form: 'left'; days: number; hours: number; minutes: number; soon: boolean }
  | { form: 'until'; end: Date }

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** From this much time left on, the date is said instead of the time left. */
export const UNTIL_FROM = 7 * DAY

/** How long a publication ending at `endAt` (none: open without an end) is open at `now`; null once it has ended. */
export function openTime(endAt: string | null | undefined, now: string | number | Date): OpenTime | null {
  if (!endAt) return { form: 'always' }
  const end = Date.parse(endAt)
  const at = now instanceof Date ? now.getTime() : typeof now === 'number' ? now : Date.parse(now)
  if (!Number.isFinite(end) || !Number.isFinite(at)) return null
  const left = end - at
  if (left <= 0) return null
  if (left >= UNTIL_FROM) return { form: 'until', end: new Date(end) }
  const days = Math.floor(left / DAY)
  const hours = Math.floor((left % DAY) / HOUR)
  const minutes = days === 0 && hours === 0 ? Math.max(1, Math.floor(left / MINUTE)) : 0
  return { form: 'left', days, hours, minutes, soon: days === 0 }
}

/** The message key and values of a form, under the namespace's `open.*` (qb/view/messages.ts). */
export function openTimeText(open: OpenTime, language: string): { key: string; values: Record<string, unknown> } {
  if (open.form === 'always') return { key: 'open.always', values: {} }
  if (open.form === 'until') {
    const date = new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric' }).format(open.end)
    return { key: 'open.until', values: { date } }
  }
  if (open.days > 0) {
    return open.hours > 0
      ? { key: 'open.daysHours', values: { days: open.days, hours: open.hours } }
      : { key: 'open.days', values: { count: open.days } }
  }
  if (open.hours > 0) return { key: 'open.hours', values: { count: open.hours } }
  return { key: 'open.minutes', values: { count: open.minutes } }
}
