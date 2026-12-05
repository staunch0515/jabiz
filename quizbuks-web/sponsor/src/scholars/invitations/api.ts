import { runQuery } from '@jabiz/client'
import { PUBLISHING_TEMPLATE } from '../../publishing/ids'
import { methodOf, type InvitationGroup, type InvitationSummary, type PublicationStatus,
  type RewardMethod } from '../../publishing/api'
import type { FilterKey } from './ids'

/** The key of everything this page reads (invalidated together after a change). */
export const INVITATIONS_PAGE_QUERY = ['qb', 'invitations-page'] as const
export const invitedPublicationsQuery = [...INVITATIONS_PAGE_QUERY, 'publications'] as const
export const invitationSummaryQuery = (publicationId: string) =>
  [...INVITATIONS_PAGE_QUERY, 'summary', publicationId] as const

/** A row of `qb.sponsor.invited-publications`: an invited-only publication and its list's size. */
export interface InvitedPublication {
  publicationId: string
  name: string
  status: PublicationStatus
  startAt: string | null
  endAt: string | null
  rewardMethod: RewardMethod
  /** The in-store or digital prize's description; null for the other rewards. */
  prize: string | null
  winners: number
  maxWinners: number | null
  listed: number
  answered: number
  passed: number
}

type Row = Record<string, unknown>
const num = (value: unknown) => (value == null || value === '' ? 0 : Number(value))
const str = (value: unknown) => (value == null ? null : String(value))

/** All of them at once (a Sponsor has a handful); live first, as the template orders them. */
export async function readInvitedPublications(): Promise<InvitedPublication[]> {
  const page = await runQuery<Row>(PUBLISHING_TEMPLATE.invitedPublications, { params: {}, limit: 200 })
  return page.items.map((row) => ({
    publicationId: String(row.publicationId),
    name: String(row.name ?? ''),
    status: String(row.status) as PublicationStatus,
    startAt: str(row.startAt),
    endAt: str(row.endAt),
    rewardMethod: methodOf(row.rewardMethod),
    prize: str(row.prize),
    winners: num(row.winners),
    maxWinners: row.maxWinners == null ? null : num(row.maxWinners),
    listed: num(row.listed),
    answered: num(row.answered),
    passed: num(row.passed),
  }))
}

/** How many invitation mails the Sponsor queued on a day (`YYYY-MM-DD` in the quota's zone). */
export async function readInvitationsSentOn(day: string): Promise<number> {
  const page = await runQuery<Row>(PUBLISHING_TEMPLATE.invitationQuota, { params: { day }, limit: 1 })
  return num(page.items[0]?.sent)
}

/** The template's `group` of a filter (none for "all"). */
export const GROUP_OF: Record<FilterKey, InvitationGroup | null> = {
  all: null, unsent: 'UNSENT', sent: 'SENT', started: 'STARTED', bounced: 'BOUNCED',
}

/** The count of each filter, from the summary. */
export function filterCounts(summary: InvitationSummary): Record<FilterKey, number> {
  return {
    all: summary.total,
    unsent: summary.added + summary.queued,
    sent: summary.sent,
    started: summary.started + summary.answered,
    bounced: summary.bounced,
  }
}

/** How the board names a publication's prize ("礼盒还剩 16 份"): the description's first sentence, at most 24 characters. */
export function prizeName(prize: string | null): string | null {
  const first = prize?.split(/[。！？!?\n]|\.\s/)[0]?.trim()
  if (!first) return null
  return first.length > 24 ? `${first.slice(0, 23)}…` : first
}
