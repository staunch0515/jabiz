import type { TFunction } from 'i18next'

/*
 * The counter's times (Q121e ㊱ ㊼): in the deployment's zone the server counts its days by (the totals' `zone`), not
 * the device's, so that "today" and its times agree. Without the zone yet, the device's.
 */

function at(value: string | null | undefined): Date | null {
  if (!value) return null
  const time = new Date(value)
  return Number.isNaN(time.getTime()) ? null : time
}

/** "14:12". */
export function timeOfDay(value: string | null | undefined, language: string, zone?: string): string {
  const time = at(value)
  if (!time) return ''
  return new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    ...(zone ? { timeZone: zone } : {}) }).format(time)
}

/** "12月2日 14:12". */
export function dayAndTime(value: string | null | undefined, language: string, zone?: string): string {
  const time = at(value)
  if (!time) return ''
  return new Intl.DateTimeFormat(language, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23', ...(zone ? { timeZone: zone } : {}) }).format(time)
}

/** The month a time is in, as a key ("2026-12") and as a heading ("12月"; with its year when not this year's). */
export function monthOf(value: string, language: string, zone: string | undefined, now: Date):
  { key: string; label: string } {
  const time = at(value) ?? now
  const parts = (date: Date) => {
    const p = new Intl.DateTimeFormat('en', { year: 'numeric', month: '2-digit', ...(zone ? { timeZone: zone } : {}) })
      .formatToParts(date)
    return { year: p.find((x) => x.type === 'year')!.value, month: p.find((x) => x.type === 'month')!.value }
  }
  const mine = parts(time)
  const thisYear = parts(now).year === mine.year
  const base = language.slice(0, 2)
  const label = new Intl.DateTimeFormat(language, {
    month: base === 'en' ? 'long' : 'short',
    ...(thisYear ? {} : { year: 'numeric' }),
    ...(zone ? { timeZone: zone } : {}),
  }).format(time)
  return { key: `${mine.year}-${mine.month}`, label }
}

/** The zone's name to read ("日本时间"): the app's own for the zones it knows, else the one `Intl` gives. */
export function zoneName(t: TFunction, zone: string, language: string): string {
  const own = t(`staff.handled.zoneNames.${zone.replace(/[^A-Za-z]/g, '_')}`, { defaultValue: '' })
  if (own) return own
  try {
    const part = new Intl.DateTimeFormat(language, { timeZone: zone, timeZoneName: 'long' }).formatToParts(new Date())
      .find((p) => p.type === 'timeZoneName')
    return part?.value ?? zone
  } catch {
    return zone
  }
}
