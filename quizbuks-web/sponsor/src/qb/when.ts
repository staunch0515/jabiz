import { appRegion } from '@jabiz/client'

/**
 * A point in time as people read one (Q113 P8, 2026-11-28): the date and the minute, never the second
 * (`2026-01-31 14:05`; `01/31/2026, 02:05 PM` in en-US). In place of the platform's `formatDateTime`, which gives the
 * seconds a record needs.
 */
export function formatWhen(value: unknown, region: string | undefined = appRegion): string {
  const time = new Date(String(value))
  if (value == null || Number.isNaN(time.getTime())) return String(value)
  if (!region) {
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())} ${pad(time.getHours())}:${pad(time.getMinutes())}`
  }
  return new Intl.DateTimeFormat(region, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
    minute: '2-digit' }).format(time)
}
