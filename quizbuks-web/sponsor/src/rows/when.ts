import type { PublicationStatus } from '../publishing/api'

/** How many whole days before the end a running publication says "N days left" rather than its date. */
export const DAYS_LEFT_UNTIL = 30

/**
 * What a publication's row says about its time (Q119a, S7 and S10): a running one when it ends ("today at 20:00",
 * "3 days left", its date), a scheduled one when it starts, an ended one when it ended, a draft when it last changed.
 * `soon` marks an end within the day, drawn as a warning. Days are the browser's: the times shown to the minute, with
 * no zone's name (Q119 section 2.2).
 */
export type WhenText =
  | { key: 'endsToday'; time: Date; soon: true }
  | { key: 'endsInDays'; count: number; soon: false }
  | { key: 'endsOn' | 'startsOn' | 'endedOn' | 'changedOn'; date: Date; soon: false }
  | { key: 'open'; soon: false }

const RUNNING: readonly PublicationStatus[] = ['LIVE', 'PAUSED', 'FUNDS_SHORT']

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())

export function whenOf({ status, startAt, endAt, editedAt }: { status: PublicationStatus; startAt: string | null;
  endAt: string | null; editedAt: string | null }, now: Date): WhenText {
  const date = (value: string | null) => (value ? new Date(value) : null)
  if (status === 'DRAFT') {
    const edited = date(editedAt)
    return edited ? { key: 'changedOn', date: edited, soon: false } : { key: 'open', soon: false }
  }
  if (status === 'ENDED') {
    const ended = date(endAt)
    return ended ? { key: 'endedOn', date: ended, soon: false } : { key: 'open', soon: false }
  }
  if (!RUNNING.includes(status)) {
    const start = date(startAt)
    return start ? { key: 'startsOn', date: start, soon: false } : { key: 'open', soon: false }
  }
  const end = date(endAt)
  if (!end) return { key: 'open', soon: false }
  const days = Math.round((startOfDay(end).getTime() - startOfDay(now).getTime()) / 86_400_000)
  if (days <= 0) return { key: 'endsToday', time: end, soon: true }
  if (days <= DAYS_LEFT_UNTIL) return { key: 'endsInDays', count: days, soon: false }
  return { key: 'endsOn', date: end, soon: false }
}
