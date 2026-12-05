/*
 * "今天还能发 N 封" (Q119e §3.0): the day's allowance is the SPA's index value `invitation-sends-per-day`
 * (quizbuks.invitations.sends-per-day), the day the quota counts in is today in the zone of `fiscal-zone`
 * (jabiz.fiscal-year-zone). In development the index page carries the `{{jabiz:…}}` placeholders: then nothing is
 * said about the quota (the send still checks it).
 */

function meta(name: string): string | null {
  return document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content?.trim() ?? null
}

/** The mails a Sponsor may queue per day, or null when the page does not say. */
export function sendsPerDay(): number | null {
  const value = meta('invitation-sends-per-day')
  return value && /^\d+$/.test(value) ? Number(value) : null
}

/** The zone the quota's day is counted in, or null when the page does not name a valid one. */
export function quotaZone(): string | null {
  const value = meta('fiscal-zone')
  if (!value || !/^[A-Za-z0-9_+\-/]+$/.test(value)) return null
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return value
  } catch {
    return null
  }
}

/** The date of an instant in a zone, `YYYY-MM-DD`. */
export function dayIn(now: Date, zone: string): string {
  const parts = new Intl.DateTimeFormat('en', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now)
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}
