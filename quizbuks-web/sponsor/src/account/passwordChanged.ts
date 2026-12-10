/**
 * S38 ①: the day the password was last set, as the row says it ("10月3日改过"): month and day within the current
 * year, with the year before it. From the session's `passwordChangedAt` (platform D97); empty when unknown.
 */
export function passwordDay(at: string | null | undefined, language: string, now: Date = new Date()): string {
  if (!at) return ''
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ''
  const sameYear = date.getFullYear() === now.getFullYear()
  return new Intl.DateTimeFormat(language,
    sameYear ? { month: 'long', day: 'numeric' } : { year: 'numeric', month: 'long', day: 'numeric' }).format(date)
}
