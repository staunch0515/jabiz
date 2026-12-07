import { runQuery } from '@jabiz/client'
import type { I18nText } from '../qb/legal'

/*
 * What the taker's profile (T1, boards ⑮ ⑮e) reads besides the profile, the maps, the achievements and the history:
 * `qb.app.activity` (the four numbers' first two, the 12 weeks and the streak) and `qb.app.frequent-sponsors`.
 */

export const PROFILE_TEMPLATE = {
  activity: 'qb.app.activity',
  frequentSponsors: 'qb.app.frequent-sponsors',
} as const

/** One day of the 12 weeks with anything finished: its date (`yyyy-MM-dd`, the caller's zone) and how many. */
export interface ActiveDay {
  d: string
  n: number
}

/** A row of `qb.app.activity`. */
export interface Activity {
  answered: number
  passed: number
  activeDays: number
  streak: number
  days: ActiveDay[]
}

const num = (value: unknown) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

const str = (value: unknown) => (value == null || value === '' ? null : String(value))

function daysOf(value: unknown): ActiveDay[] {
  if (typeof value !== 'string') return []
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed)
      ? parsed.flatMap((day) => (day && typeof day === 'object' && typeof (day as ActiveDay).d === 'string'
        ? [{ d: (day as ActiveDay).d, n: num((day as ActiveDay).n) }] : []))
      : []
  } catch {
    return []
  }
}

/** The device's time zone (an IANA name), else UTC: the days of the 12 weeks are the taker's own days. */
export function deviceZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export async function readActivity(at: string, zone: string = deviceZone()): Promise<Activity> {
  const [row] = (await runQuery<Record<string, unknown>>(PROFILE_TEMPLATE.activity, { params: { at, zone }, limit: 1 }))
    .items
  return { answered: num(row?.answered), passed: num(row?.passed), activeDays: num(row?.activeDays),
    streak: num(row?.streak), days: daysOf(row?.days) }
}

/** A row of `qb.app.frequent-sponsors`: a Sponsor the taker answered, how often, and their tier there. */
export interface FrequentSponsor {
  sponsorId: string
  company: string
  avatar: string | null
  /** Their published page's handle; null when there is none (the row leads nowhere). */
  handle: string | null
  attempts: number
  tier: I18nText | null
}

function i18nOf(value: unknown): I18nText | null {
  if (typeof value !== 'string' || !value) return null
  try {
    const parsed: unknown = JSON.parse(value)
    return parsed && typeof parsed === 'object' ? parsed as I18nText : null
  } catch {
    return null
  }
}

/** The Sponsors answered most (at most `limit`), and how many there are in all. */
export async function readFrequentSponsors(limit = 20): Promise<{ items: FrequentSponsor[]; total: number }> {
  const page = await runQuery<Record<string, unknown>>(PROFILE_TEMPLATE.frequentSponsors, { params: {}, limit,
    count: true })
  const items = page.items.map((row) => ({
    sponsorId: String(row.sponsorId),
    company: String(row.company ?? ''),
    avatar: str(row.avatar),
    handle: str(row.handle),
    attempts: num(row.attempts),
    tier: i18nOf(row.tier),
  }))
  return { items, total: page.total ?? items.length }
}

/** The heat map's four steps: nothing, one, two, three or more finished that day. */
export type HeatLevel = 0 | 1 | 2 | 3

export const heatLevel = (count: number): HeatLevel => (count <= 0 ? 0 : count >= 3 ? 3 : (count as 1 | 2))

const isoDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/**
 * The 12 weeks as columns of 7 days, Monday first, the last column the week of `today` (its days after today, still
 * to come, are null). Each day carries its level.
 */
export function heatWeeks(days: readonly ActiveDay[], today: Date = new Date()): (HeatLevel | null)[][] {
  const counts = new Map(days.map((day) => [day.d, day.n]))
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const weekday = (end.getDay() + 6) % 7 // Monday 0 … Sunday 6
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - weekday - 7 * 11)
  return Array.from({ length: 12 }, (_, week) => Array.from({ length: 7 }, (_, day) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + week * 7 + day)
    return date > end ? null : heatLevel(counts.get(isoDay(date)) ?? 0)
  }))
}
