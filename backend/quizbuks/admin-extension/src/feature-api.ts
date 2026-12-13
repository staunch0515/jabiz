import { runProcess, runQuery, type Filter } from '@jabiz/admin'
import type { Page, SortSpec } from './api'
import { FEATURE_PROCESS, SPONSOR_FEATURE_PENDING, TEMPLATE } from './ids'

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
  /** The last decision on the item (a PENDING row keeps the one before the new application). */
  decidedAt: string | null
  rejectReason: string | null
  company: string | null
  approvedAt: string | null
  verified: boolean
  /** The items open to the Sponsor now. */
  granted: string[]
  runningPublications: number
  endedPublications: number
  reports: number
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
    decidedAt: str(row.decidedAt),
    rejectReason: str(row.rejectReason),
    company: str(row.company),
    approvedAt: str(row.approvedAt),
    verified: row.verified === true || row.verified === 'true',
    granted: (str(row.granted) ?? '').split(',').filter(Boolean),
    runningPublications: num(row.runningPublications),
    endedPublications: num(row.endedPublications),
    reports: num(row.reports),
  }
}

/** The review queue: the applications waiting for a decision, the longest waiting first. */
export async function readPendingFeatureApplications(offset: number, limit: number, sorts?: SortSpec[],
  more?: Filter[]): Promise<Page<FeatureApplicationRow>> {
  const answer = await runQuery<Row>(TEMPLATE.featureApplications, {
    params: { status: SPONSOR_FEATURE_PENDING },
    filters: more,
    sorts: sorts ?? [{ field: 'appliedAt', asc: true }],
    offset,
    limit,
    count: true,
  })
  return { items: answer.items.map(featureRowOf), total: answer.total }
}

/** One application; null when there is none (or it is not one of the caller's operator's Sponsors'). */
export async function readFeatureApplication(featureRowId: string): Promise<FeatureApplicationRow | null> {
  const answer = await runQuery<Row>(TEMPLATE.featureApplications, { params: { featureRowId }, offset: 0, limit: 1 })
  return answer.items.length === 0 ? null : featureRowOf(answer.items[0])
}

/** Sets the most one attempt may win in cash, before the application for cash is opened. */
export const setCashLimit = (featureRowId: string, cashLimit: string) =>
  runProcess<{ featureRowId: string; status: string }>(FEATURE_PROCESS.limitSet, { featureRowId, cashLimit })
