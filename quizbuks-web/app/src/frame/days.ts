/**
 * Q121d (⑥ ⑨ ⑪): the day a row is of: `today` (the caller's word) on the same day, else the month and day (the
 * year too when not this one), as the boards write it ("11月27日").
 */
export function dayText(time: string, at: string, language: string, today: string): string {
  const day = new Date(time)
  const now = new Date(at)
  if (Number.isNaN(day.getTime())) return ''
  if (day.toDateString() === now.toDateString()) return today
  return new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric',
    ...(day.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) }).format(day)
}


/**
 * Q121d (⑥ ⑨ ⑪, review): how many days are left until a deadline, counted as the boards count them: days of the
 * calendar on this device, from today to the deadline's day ("12月4日" to "1月1日" is 28), never below 0; 0 when the
 * time cannot be read.
 */
export function daysLeft(time: string | null | undefined, at: string): number {
  if (!time) return 0
  const end = new Date(time)
  const now = new Date(at)
  if (Number.isNaN(end.getTime()) || Number.isNaN(now.getTime())) return 0
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  return Math.max(0, Math.round((day(end) - day(now)) / 86_400_000))
}
