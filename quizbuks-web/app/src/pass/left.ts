/*
 * Q121e (boards ⑩ ㊵): how long a prize can still be collected, as "还剩 N 天 / 小时 / 分钟"; under a day it is
 * shown in the warning colour (⑦). The server's `expiresAt`; `now` from the page (the server's clock, `minuteNow`).
 */

export type LeftUnit = 'days' | 'hours' | 'minutes'

export interface Left {
  unit: LeftUnit
  count: number
  /** Under a day: drawn in the warning colour. */
  soon: boolean
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** The time left until `expiresAt`, rounded up to its unit; null when there is no end or it has passed. */
export function leftOf(expiresAt: string | null | undefined, now: number): Left | null {
  if (!expiresAt) return null
  const ms = Date.parse(expiresAt) - now
  if (!Number.isFinite(ms) || ms <= 0) return null
  if (ms >= DAY) return { unit: 'days', count: Math.floor(ms / DAY), soon: false }
  if (ms >= HOUR) return { unit: 'hours', count: Math.floor(ms / HOUR), soon: true }
  return { unit: 'minutes', count: Math.max(1, Math.ceil(ms / MINUTE)), soon: true }
}
