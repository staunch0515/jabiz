import { runProcess, runQuery } from '@jabiz/client'
import { useQuery } from '@tanstack/react-query'
import { MY_SPONSOR_PROCESS, MY_SPONSOR_TEMPLATE } from './ids'

/*
 * The app's sponsor page (Q68): typed by hand after the templates `qb.app.my-sponsor`, `qb.app.sponsor-publications`,
 * `qb.sponsor.dashboard` and `qb.sponsor.analytics.trend`, and the processes QB_PUBLICATION_PAUSE / RESUME. The server
 * limits every one to the caller's own; the page only shows. Nothing here moves Kudos: that stays in the console.
 */

export const MY_SPONSOR_PATH = '/my-sponsor'
export const MY_SPONSOR_QUERY = ['qb', 'my-sponsor'] as const

export type ReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED'
export type OnStatus = 'SCHEDULED' | 'LIVE' | 'PAUSED' | 'FUNDS_SHORT'

export interface MySponsor {
  company: string | null
  contactName: string | null
  avatar: string | null
  reviewStatus: ReviewStatus
  /**
   * Whether the account holds the Sponsor entry's role, so that it signs in at the Sponsor app. An operator's own
   * sponsor and the first launch's are approved without it and join themselves (the platform's join).
   */
  joined: boolean
}

export interface Figures {
  live: number
  paused: number
  fundsShort: number
  answering: number
  spentToday: number
  available: number
  pendingCount: number
  pendingAmount: number
  budgetRemaining: number
  zone: string
  refreshedAt: string | null
}

export interface OnPublication {
  publicationId: string
  name: string
  cover: string | null
  status: OnStatus
  pausedBy: 'SPONSOR' | 'ADMIN' | null
  starts: number
  completions: number
  passes: number
  answering: number
  spent: number
  budgetCap: number | null
  startAt: string
  /** None for an exposure video with no end date (it ends when all the Takers booked have watched). */
  endAt: string | null
  /** Q127 (V6): an exposure video counts the Takers who watched against those booked. */
  video: boolean
  viewsPlanned: number
  views: number
}

export interface TrendDay {
  day: string
  completions: number
  passes: number
  spent: number
}

type Row = Record<string, unknown>
const num = (value: unknown) => (value == null ? 0 : Number(value))
const str = (value: unknown) => (value == null ? null : String(value))

/** The caller's sponsor account; null for a taker who is no sponsor. */
export async function readMySponsor(): Promise<MySponsor | null> {
  const row = (await runQuery<Row>(MY_SPONSOR_TEMPLATE.account, { params: {}, limit: 1 })).items[0]
  if (!row) return null
  return { company: str(row.company), contactName: str(row.contactName), avatar: str(row.avatar),
    reviewStatus: String(row.reviewStatus) as ReviewStatus, joined: row.joined !== false }
}

/** Whether the signed-in taker is a sponsor too (the header's entry, the inbox's category). */
export function useMySponsor() {
  return useQuery({ queryKey: [...MY_SPONSOR_QUERY, 'account'], queryFn: readMySponsor, staleTime: 5 * 60_000 })
}

/**
 * A Sponsor's figures for the frame (shared, five minutes): "进行中 N" on the drawer's Sponsor row, and whether a
 * publication is short of funds (board ⑦e / ⑭b, v291: a red dot on the top bar's avatar, 「资金不足」 on the row).
 * `enabled` false reads nothing; a taker who is no approved Sponsor never reads it.
 */
export function useSponsorFigures(enabled = true) {
  const approved = useMySponsor().data?.reviewStatus === 'APPROVED'
  return useQuery({ queryKey: [...MY_SPONSOR_QUERY, 'attention'], enabled: enabled && approved, staleTime: 5 * 60_000,
    queryFn: () => readFigures(new Date().toISOString()) })
}

export async function readFigures(at: string): Promise<Figures> {
  const row = (await runQuery<Row>(MY_SPONSOR_TEMPLATE.dashboard, { params: { at }, limit: 1 })).items[0] ?? {}
  return {
    live: num(row.live), paused: num(row.paused), fundsShort: num(row.fundsShort), answering: num(row.answering),
    spentToday: num(row.spentToday), available: num(row.available), pendingCount: num(row.pendingCount),
    pendingAmount: num(row.pendingAmount), budgetRemaining: num(row.budgetRemaining),
    zone: str(row.zone) ?? 'UTC', refreshedAt: str(row.refreshedAt),
  }
}

export async function readOnPublications(): Promise<OnPublication[]> {
  const page = await runQuery<Row>(MY_SPONSOR_TEMPLATE.publications, { params: {}, limit: 100 })
  return page.items.map((row) => ({
    publicationId: String(row.publicationId), name: String(row.name), cover: str(row.cover),
    status: String(row.status) as OnStatus, pausedBy: str(row.pausedBy) as OnPublication['pausedBy'],
    starts: num(row.starts), completions: num(row.completions), passes: num(row.passes),
    answering: num(row.answering), spent: num(row.spent),
    budgetCap: row.budgetCap == null ? null : num(row.budgetCap), startAt: String(row.startAt),
    endAt: str(row.endAt), video: row.kind === 'VIDEO', viewsPlanned: num(row.viewsPlanned), views: num(row.views),
  }))
}

/** One publication's last seven days, by the deployment's days (the trend's DAY buckets). */
export async function readWeek(publicationId: string, now: Date): Promise<TrendDay[]> {
  const from = new Date(now.getTime() - 6 * 24 * 3_600_000)
  const page = await runQuery<Row>(MY_SPONSOR_TEMPLATE.trend, {
    params: { publicationId, from: from.toISOString(), to: now.toISOString(), bucket: 'DAY' },
    limit: 10,
  })
  return page.items.map((row) => ({ day: String(row.day), completions: num(row.completions),
    passes: num(row.passes), spent: num(row.spent) }))
}

/** Q127 (V6): an exposure video's last seven days: the day and the Takers who watched, the newest first. */
export async function readVideoWeek(publicationId: string): Promise<{ day: string; views: number }[]> {
  const page = await runQuery<Row>(MY_SPONSOR_TEMPLATE.videoDaily, { params: { publicationId }, limit: 7 })
  return page.items.map((row) => ({ day: String(row.day).slice(0, 10), views: num(row.views) }))
}

export const pausePublication = (publicationId: string) =>
  runProcess<{ status: string }>(MY_SPONSOR_PROCESS.pause, { publicationId })

export const resumePublication = (publicationId: string) =>
  runProcess<{ status: string }>(MY_SPONSOR_PROCESS.resume, { publicationId })
