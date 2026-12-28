import { runQuery } from '@jabiz/admin'
import { TEMPLATE } from './ids'

/*
 * F-S13: the suspicious inflation of exposures (template `qb.admin.exposure-suspicious`;
 * docs/quizbuks/plans/impl/F-S13.md), typed by hand after the template: the accounts the daily cap refused, by account.
 * An operator's session reads its own Sponsors' publications only (the server's scope).
 */

/** A row: a Taker the daily cap refused, how often and on how many publications, and what they counted. */
export interface SuspiciousExposure {
  userId: string
  /** The cap's refusals, a publication a UTC day each. */
  hits: number
  publications: number
  lastCappedOn: string | null
  successes: number
}

type Row = Record<string, unknown>
const num = (value: unknown): number => (value == null || value === '' ? 0 : Number(value))

/** The accounts the cap refused, most refusals first (at most `limit`). */
export async function readSuspiciousExposures(limit = 100): Promise<SuspiciousExposure[]> {
  const answer = await runQuery<Row>(TEMPLATE.exposureSuspicious, { params: {}, limit,
    sorts: [{ field: 'hits', asc: false }] })
  return answer.items.map((row) => ({
    userId: String(row.userId ?? ''),
    hits: num(row.hits),
    publications: num(row.publications),
    lastCappedOn: row.lastCappedOn == null || row.lastCappedOn === '' ? null : String(row.lastCappedOn),
    successes: num(row.successes),
  }))
}

/**
 * Q127 F: a Taker who watched many exposure videos on one day (template `qb.admin.video-view-suspicious`): the day (the
 * deployment's), the videos their watching counted that day and of how many Sponsors.
 */
export interface SuspiciousVideoViews {
  rowKey: string
  userId: string
  day: string
  views: number
  publishers: number
}

/** The days of the most videos first (at most `limit`); `least`: only the days of at least so many (the server's 2 when none). */
export async function readSuspiciousVideoViews(least: number | null, limit = 100): Promise<SuspiciousVideoViews[]> {
  const answer = await runQuery<Row>(TEMPLATE.videoViewSuspicious, { params: least == null ? {} : { least }, limit,
    sorts: [{ field: 'views', asc: false }] })
  return answer.items.map((row) => ({
    rowKey: String(row.rowKey ?? ''),
    userId: String(row.userId ?? ''),
    day: String(row.day ?? ''),
    views: num(row.views),
    publishers: num(row.publishers),
  }))
}
