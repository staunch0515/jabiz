import { runProcess, runQuery } from '@jabiz/admin'
import { OPERATOR_PROCESS, TEMPLATE } from './ids'

/*
 * Q124 (board O1, docs/quizbuks/plans/Q124-become-sponsor-push.md §1.9): what the operator's page "Recruit Sponsors"
 * reads and runs, typed by hand after `qb.operator.recruit` and `OperatorRecruits`. The server decides who the caller's
 * operator is and the list's window; the page gives neither.
 */

type Row = Record<string, unknown>

const str = (value: unknown): string | null => (value == null || value === '' ? null : String(value))
const num = (value: unknown): number => {
  const n = Number(value ?? 0)
  return Number.isFinite(n) ? n : 0
}

/** The code in use (none before the first is made) and the figures of every code the operator had, every day. */
export interface Recruiting {
  code: string | null
  createdAt: string | null
  opens: number
  passes: number
  applied: number
  approved: number
}

export async function readRecruiting(): Promise<Recruiting> {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  // No period: the board's "all".
  const page = await runQuery<Row>(TEMPLATE.operatorRecruit, { params: { zone }, limit: 1 })
  const row = page.items[0] ?? {}
  return {
    code: str(row.code),
    createdAt: str(row.createdAt),
    opens: num(row.opens),
    passes: num(row.passes),
    applied: num(row.applied),
    approved: num(row.approved),
  }
}

/** A review's state once they applied (`QbSponsor.reviewStatus`); null before. */
export type RecruitReview = 'PENDING' | 'APPROVED' | 'REJECTED'

/** One person a code brought: the profile's name; the rest only once they applied to this operator. */
export interface Recruit {
  name: string | null
  passedAt: string
  appliedAt: string | null
  review: RecruitReview | null
  company: string | null
  /** For "Review": the review page of the Sponsor. */
  sponsorId: string | null
}

export interface Recruits {
  days: number
  recruits: Recruit[]
  /** More passed than the page lists. */
  more: boolean
}

const REVIEWS: readonly string[] = ['PENDING', 'APPROVED', 'REJECTED']

export async function readRecruits(): Promise<Recruits> {
  const output = await runProcess<Row>(OPERATOR_PROCESS.recruits, {})
  const rows = Array.isArray(output.recruits) ? (output.recruits as Row[]) : []
  return {
    days: num(output.days),
    more: output.more === true,
    recruits: rows.map((row) => {
      const review = str(row.reviewStatus)
      return {
        name: str(row.name),
        passedAt: String(row.passedAt ?? ''),
        appliedAt: str(row.appliedAt),
        review: review && REVIEWS.includes(review) ? (review as RecruitReview) : null,
        company: str(row.company),
        sponsorId: str(row.sponsorId),
      }
    }),
  }
}

/** Makes the code, or stops the one in use and makes a new one (`replace`); the new code. */
export async function issueCode(replace: boolean): Promise<string> {
  const output = await runProcess<Row>(OPERATOR_PROCESS.pushCodeIssue, { replace })
  return String(output.code)
}

/** The short link a phone opens (`/r/<code>` on this site, plan §1.9). */
export function recruitLink(code: string, origin: string = window.location.origin): string {
  return `${origin}/r/${encodeURIComponent(code)}`
}
