import { api, runProcess, runQuery, unwrap, type Filter } from '@jabiz/admin'
import type { Page, SortSpec } from './api'
import { APPROVAL_PROCESS, FEATURE_PROCESS, SPONSOR_FEATURE_PENDING, TEMPLATE } from './ids'

/**
 * A row of `qb.operator.feature-applications` (Q125, board O2 「开通申请」): a Sponsor's application for a reward method
 * or feature, with what the operator decides it by.
 */
export interface FeatureApplicationRow {
  featureRowId: string
  userId: string
  feature: string
  status: string
  note: string | null
  appliedAt: string | null
  approvalRequestId: string | null
  cashLimit: string | null
  /** Q125b2: a change of open cash's limit in review (PENDING) or sent back (REJECTED); null: an application. */
  changeStatus: string | null
  /** The limit the operator set for the change in review (cashLimit stays in force until it is approved). */
  proposedCashLimit: string | null
  /** What the Sponsor would like the limit changed to (board O2b 「发起方想改成」; optional). */
  requestedCashLimit: string | null
  /** When the limit in force was set (opened with it, or its last change approved; null: before Q125b2). */
  cashLimitSetAt: string | null
  /** The last decision on the item (a PENDING row keeps the one before the new application). */
  decidedAt: string | null
  rejectReason: string | null
  company: string | null
  approvedAt: string | null
  verified: boolean
  /** The domain of the company's verification (the latest approved). */
  verifiedDomain: string | null
  /**
   * What the Sponsor may use now (board O2 「已开通」): the reward methods given by default, by their own setting or by
   * the operator, and the features the operator opened, in the order of the seven items.
   */
  usable: string[]
  runningPublications: number
  endedPublications: number
  reports: number
  /** The Sponsor's operator: the platform's read-only view across operators only. */
  operatorId: string | null
  operatorName: string | null
}

type Row = Record<string, unknown>
const str = (value: unknown): string | null => (value == null || value === '' ? null : String(value))
const num = (value: unknown): number => (value == null || value === '' ? 0 : Number(value))

export function featureRowOf(row: Row): FeatureApplicationRow {
  return {
    featureRowId: String(row.featureRowId ?? ''),
    userId: String(row.userId ?? ''),
    feature: String(row.feature ?? ''),
    status: String(row.status ?? ''),
    note: str(row.note),
    appliedAt: str(row.appliedAt),
    approvalRequestId: str(row.approvalRequestId),
    cashLimit: str(row.cashLimit),
    changeStatus: str(row.changeStatus),
    proposedCashLimit: str(row.proposedCashLimit),
    requestedCashLimit: str(row.requestedCashLimit),
    cashLimitSetAt: str(row.cashLimitSetAt),
    decidedAt: str(row.decidedAt),
    rejectReason: str(row.rejectReason),
    company: str(row.company),
    approvedAt: str(row.approvedAt),
    verified: row.verified === true || row.verified === 'true',
    verifiedDomain: str(row.verifiedDomain),
    usable: (str(row.usable) ?? '').split(',').filter(Boolean),
    runningPublications: num(row.runningPublications),
    endedPublications: num(row.endedPublications),
    reports: num(row.reports),
    operatorId: str(row.operatorId),
    operatorName: str(row.operatorName),
  }
}

/**
 * The template read: the operator's own Sponsors' (deciding them), or the platform's view across operators (reading,
 * by the operator chosen; F-S1b).
 */
const templateOf = (across: boolean) => (across ? TEMPLATE.featureApplicationsAcross : TEMPLATE.featureApplications)

/** The review queue: the applications waiting for a decision, the longest waiting first. */
export async function readPendingFeatureApplications(offset: number, limit: number, sorts?: SortSpec[],
  more?: Filter[], across = false): Promise<Page<FeatureApplicationRow>> {
  const answer = await runQuery<Row>(templateOf(across), {
    params: { status: SPONSOR_FEATURE_PENDING, firstLaunch: false },
    filters: more,
    sorts: sorts ?? [{ field: 'appliedAt', asc: true }],
    offset,
    limit,
    count: true,
  })
  return { items: answer.items.map(featureRowOf), total: answer.total }
}

/** One application; null when there is none (or it is not one of the caller's operator's Sponsors'). */
export async function readFeatureApplication(featureRowId: string, across = false, firstLaunch = false):
  Promise<FeatureApplicationRow | null> {
  const answer = await runQuery<Row>(templateOf(across), { params: { featureRowId, firstLaunch }, offset: 0, limit: 1 })
  return answer.items.length === 0 ? null : featureRowOf(answer.items[0])
}

/**
 * Sets the most one attempt may win in cash, before the application for cash is opened. Q125b: the review is asked
 * again with the limit in it (the approval binds it), so the answer names the request to decide now.
 */
export const setCashLimit = (featureRowId: string, cashLimit: string) =>
  runProcess<{ featureRowId: string; status: string; approvalRequestId: string }>(FEATURE_PROCESS.limitSet,
    { featureRowId, cashLimit })

/**
 * Decides the application's approval request at the current level: the platform's `APPROVAL_DECIDE`, as its
 * `ApprovalPanel` would, with the board's two buttons (O2) in its place. A rejection carries the reason the Sponsor
 * reads. Answers the request's state: APPROVED or REJECTED closes it, PENDING waits for the next level.
 */
export const decideFeatureApplication = (requestId: string, decision: 'APPROVE' | 'REJECT', reason?: string) =>
  runProcess<{ status: string }>(APPROVAL_PROCESS, { requestId, decision, reason })

/** 「开通」: the cash limit saved first (for cash), then the approval of the request that binds it. */
export async function grantFeatureApplication(application: FeatureApplicationRow, cashLimit: string | null) {
  const requestId = cashLimit != null
    ? (await setCashLimit(application.featureRowId, cashLimit)).approvalRequestId
    : application.approvalRequestId!
  return decideFeatureApplication(requestId, 'APPROVE')
}

/**
 * Whether the system proposes the first launch's values (production, staging; F-F10a), as the sponsor app's
 * `isFirstLaunch`: the Kudos switch and the default methods not published then count as off and none, so 「已开通」 does
 * not list what the server would refuse. Read from the entry's public settings (`jabiz.web.environment`).
 */
export async function readFirstLaunch(entry: string): Promise<boolean> {
  const info = (await unwrap(api.GET('/api/auth/entries/{name}', { params: { path: { name: entry } } }))) as
    { environment?: string | null }
  const name = (info.environment ?? '').trim().toLowerCase()
  return name === 'production' || name === 'staging'
}
