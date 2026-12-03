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

