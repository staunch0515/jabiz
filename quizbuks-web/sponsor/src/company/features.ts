import { runProcess, runQuery } from '@jabiz/client'

/**
 * Q125 (boards S30–32 「奖励方式与功能」): the seven items a Sponsor applies for, in the board's order (the server's
 * `QbSponsorFeatures.FEATURES`), each opened by their operator on application.
 */
export const FEATURES = ['PLATFORM', 'OFFLINE_REDEEM', 'DIGITAL_PRIZE', 'SPONSOR_CASH', 'BENEFIT_SPONSOR',
  'BENEFIT_PROVIDER', 'AI'] as const
export type Feature = (typeof FEATURES)[number]

/** What the Sponsor tells their operator, at most (`QbSponsorFeatures.NOTE_LENGTH`). */
export const NOTE_LENGTH = 500

export const FEATURES_TEMPLATE = 'qb.sponsor.features'
export const FEATURE_APPLY_PROCESS = 'QB_SPONSOR_FEATURE_APPLY'
export const FEATURES_QUERY = ['qb', 'sponsor', 'features'] as const

/** The Sponsor's row of an item (`qb.sponsor.features`); status null: never applied for. */
export interface FeatureRow {
  feature: Feature
  status: 'PENDING' | 'GRANTED' | 'REJECTED' | null
  /** APPLICATION or CARRIED (opened by the carry-over when applications came in). */
  source: string | null
  /** The default parameter gives it: open without an application (the server refuses one). */
  byDefault: boolean
  appliedAt: string | null
  decidedAt: string | null
  /** The operator's reason, with REJECTED only (or a change of open cash's limit sent back). */
  rejectReason: string | null
  cashLimit: number | null
  /** Q125b2, open cash only: a change of its limit in review (PENDING) or sent back (REJECTED); null: none. */
  changeStatus: 'PENDING' | 'REJECTED' | null
  /** What the Sponsor asked the limit changed to (board S32b, optional), while the change is in review. */
  requestedCashLimit: number | null
  /** When the limit in force was set: cash opened with it, or its last change approved (null: before Q125b2). */
  cashLimitSetAt: string | null
}

const text = (value: unknown) => (value == null || value === '' ? null : String(value))
const positive = (value: unknown) => {
  const n = value == null || value === '' ? NaN : Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** The seven rows, in the board's order; an item the server does not list reads as never applied for. */
export async function readFeatures(firstLaunch: boolean): Promise<FeatureRow[]> {
  const page = await runQuery<Record<string, unknown>>(FEATURES_TEMPLATE, { limit: FEATURES.length,
    params: { firstLaunch } })
  const byFeature = new Map(page.items.map((row) => [String(row.feature), row]))
  return FEATURES.map((feature) => {
    const row = byFeature.get(feature) ?? {}
    const status = text(row.status)
    const limit = row.cashLimit == null || row.cashLimit === '' ? null : Number(row.cashLimit)
    return {
      feature,
      status: status === 'PENDING' || status === 'GRANTED' || status === 'REJECTED' ? status : null,
      source: text(row.source),
      byDefault: row.byDefault === true || row.byDefault === 'true',
      appliedAt: text(row.appliedAt),
      decidedAt: text(row.decidedAt),
      rejectReason: text(row.rejectReason),
      cashLimit: limit != null && Number.isFinite(limit) && limit > 0 ? limit : null,
      changeStatus: row.changeStatus === 'PENDING' || row.changeStatus === 'REJECTED' ? row.changeStatus : null,
      requestedCashLimit: positive(row.requestedCashLimit),
      cashLimitSetAt: text(row.cashLimitSetAt),
    }
  })
}

/**
 * Applies for an item; the Sponsor ticked that they read its rules. To change open cash's limit (Q125b2, board S32b)
 * there is no box to tick, and `wantedCashLimit` is what they would like (optional).
 */
export const applyForFeature = (feature: Feature, note: string, rulesRead: boolean, wantedCashLimit?: string) =>
  runProcess<{ featureRowId: string; status: string }>(FEATURE_APPLY_PROCESS,
    { feature, note: note.trim() === '' ? null : note.trim(), rulesRead,
      ...(wantedCashLimit != null && wantedCashLimit.trim() !== '' ? { wantedCashLimit: wantedCashLimit.trim() } : {}) })
