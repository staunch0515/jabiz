import { ApiError, runProcess, runQuery } from '@jabiz/client'
import { minuteNow } from '../qb/legal'
import { hrefOf } from '../qb/router'
import { PASS_PROCESS, STAFF_CODE, STAFF_PROCESS, STAFF_TEMPLATE } from './ids'

/*
 * The staff pages' calls (Q39), typed by hand after the Java records of backend/quizbuks `reward.StaffProcesses`.
 */

/** The staff desk. */
export const STAFF_PATH = '/staff'
/** Q74: what the staff member handed over, with its totals. */
export const HANDLED_PATH = '/staff/handled'
export const HANDLED_QUERY = ['qb', 'staff-handled'] as const
/** The caller's place on a staff; the counter's lists; the rotating code (renewed on its own clock, never with them). */
export const STAFF_QUERY = ['qb', 'staff-place'] as const
export const COUNTER_QUERY = ['qb', 'staff-counter'] as const
export const CODE_QUERY = ['qb', 'staff-code'] as const

/** The address of the App's page a redeem code leads to (`/redeem/<key>`, under the app's base). */
export function redeemLink(redeemKey: string, origin: string = window.location.origin): string {
  return origin + hrefOf(`/redeem/${encodeURIComponent(redeemKey)}`)
}

/** A row of `qb.app.staff-of`. */
export interface StaffOf {
  sponsorId: string
  sponsorCompany: string | null
  /** Q121e (㉝): the sponsor's picture and published page. */
  sponsorAvatar: string | null
  sponsorHandle: string | null
  addedAt: string
}

type Row = Record<string, unknown>
const text = (value: unknown) => (value == null ? null : String(value))

/** The sponsor whose staff the caller is on, or null. */
export async function readStaffOf(): Promise<StaffOf | null> {
  const row = (await runQuery<Row>(STAFF_TEMPLATE.staffOf, { limit: 1 })).items[0]
  return row ? { sponsorId: String(row.sponsorId), sponsorCompany: text(row.sponsorCompany),
    sponsorAvatar: text(row.sponsorAvatar), sponsorHandle: text(row.sponsorHandle),
    addedAt: String(row.addedAt) } : null
}

/** `RedemptionProcesses.IssueOutput`. */
export interface RedeemCode {
  redeemKey: string
  kind: 'ROTATING'
  issuedAt: string
  expiresAt: string | null
}

export const issueCode = () => runProcess<RedeemCode>(STAFF_PROCESS.issue, {})

export type CounterStatus = 'CLAIMED' | 'REDEEMED' | 'DUE' | 'EXPIRED' | 'VOID'

/** A row of `qb.app.staff-redemptions`: a claim to answer, or a prize the caller handed over. */
export interface CounterPrize {
  redemptionId: string
  code: string
  publicationName: string | null
  takerName: string | null
  description: string
  /** Q123e: the name the Sponsor gave the prize; none for a referral's or a publication from before it. */
  prizeName: string | null
  status: CounterStatus
  claimedAt: string | null
  confirmBy: string | null
  redeemedAt: string | null
}

export async function readCounter({ status, since }: { status: CounterStatus; since?: string }):
  Promise<CounterPrize[]> {
  const page = await runQuery<Row>(STAFF_TEMPLATE.redemptions, {
    params: since ? { since } : {},
    filters: [{ field: 'status', op: 'eq', value: status }],
    limit: 50,
  })
  return page.items.map((row) => ({
    redemptionId: String(row.redemptionId),
    code: String(row.code ?? ''),
    publicationName: text(row.publicationName),
    takerName: text(row.takerName),
    description: String(row.description ?? ''),
    prizeName: text(row.prizeName),
    status: String(row.status) as CounterStatus,
    claimedAt: text(row.claimedAt),
    confirmBy: text(row.confirmBy),
    redeemedAt: text(row.redeemedAt),
  }))
}

type RedemptionOutput = { redemptionId: string; status: CounterStatus; revision: number }

export const confirmClaim = (redemptionId: string) =>
  runProcess<RedemptionOutput>(STAFF_PROCESS.confirm, { redemptionId })

export const declineClaim = (redemptionId: string) =>
  runProcess<RedemptionOutput>(STAFF_PROCESS.decline, { redemptionId })

export const leaveStaff = () => runProcess<{ userId: string; changed: boolean }>(STAFF_PROCESS.leave, {})

/** Whether the server refused because the caller is on no sponsor's staff (any more). */
export function notStaff(error: unknown): boolean {
  return error instanceof ApiError && error.violations.some((v) => v.ruleCode === STAFF_CODE.notStaff)
}

/** Q74: a period of the deployment's days, as `qb.app.staff-handled` takes it. */
export type HandledPeriod = 'TODAY' | 'WEEK' | 'MONTH' | 'ALL'
export const HANDLED_PERIODS: readonly HandledPeriod[] = ['TODAY', 'WEEK', 'MONTH', 'ALL']

/** A row of `qb.app.staff-handled`: a prize the caller handed over. */
export interface HandledPrize {
  redemptionId: string
  code: string
  publicationName: string | null
  takerName: string | null
  description: string
  /** Q123e: the name the Sponsor gave the prize. */
  prizeName: string | null
  amount: unknown
  redeemedAt: string
}

/** One page of what the caller handed over in the period, newest first, counted. */
export async function readHandled(period: HandledPeriod, offset: number, limit: number):
  Promise<{ items: HandledPrize[]; total: number }> {
  const page = await runQuery<Row>(STAFF_TEMPLATE.handled, {
    params: { at: minuteNow(), period }, offset, limit, count: true,
  })
  return {
    total: Number(page.total ?? page.items.length),
    items: page.items.map((row) => ({
      redemptionId: String(row.redemptionId),
      code: String(row.code ?? ''),
      publicationName: text(row.publicationName),
      takerName: text(row.takerName),
      description: String(row.description ?? ''),
      prizeName: text(row.prizeName),
      amount: row.amount,
      redeemedAt: String(row.redeemedAt ?? ''),
    })),
  }
}

/** `qb.app.staff-handled-totals`: how many and what value today, in the last 7 days and this month. */
export interface HandledTotals {
  todayCount: number
  todayValue: unknown
  weekCount: number
  weekValue: unknown
  monthCount: number
  monthValue: unknown
  /** The deployment's zone the days are of. */
  zone: string
}

/** The caller's totals; null when they are on no staff. */
export async function readHandledTotals(): Promise<HandledTotals | null> {
  const row = (await runQuery<Row>(STAFF_TEMPLATE.handledTotals, { params: { at: minuteNow() }, limit: 1 })).items[0]
  return row ? {
    todayCount: Number(row.todayCount ?? 0), todayValue: row.todayValue,
    weekCount: Number(row.weekCount ?? 0), weekValue: row.weekValue,
    monthCount: Number(row.monthCount ?? 0), monthValue: row.monthValue,
    zone: String(row.zone ?? 'UTC'),
  } : null
}

/** Q89c: the App's page a taker's pass leads to (`/pass/<key>`, under the app's base), which the counter scans. */
export function passLink(passKey: string, origin: string = window.location.origin): string {
  return origin + hrefOf(`/pass/${encodeURIComponent(passKey)}`)
}

/** `PassProcesses.IssueOutput`: the QR's key and the digits, good for a minute. */
export interface IssuedPass {
  redemptionId: string
  passKey: string
  passDigits: string
  expiresAt: string
}

export const issuePass = (redemptionId: string) => runProcess<IssuedPass>(PASS_PROCESS.issue, { redemptionId })

/** What the counter read: by the QR's key or by the digits, one of them. */
export type PassRead = { scannedPass: string } | { typedDigits: string }

/** `PassProcesses.CheckOutput`: the prize a pass is for, before handing it over. */
export interface PassPrize {
  passId: string
  redemptionId: string
  publicationName: string | null
  description: string | null
  amount: unknown
  /** A staff member sees only its first character and "**" (Q121e). */
  takerName: string | null
  status: CounterStatus
  passExpiresAt: string
  /** The score of the answering that won it (㊱b); none for a referral's prize. */
  score: unknown
  /** Q123e: the name the Sponsor gave the prize; none for a referral's. */
  prizeName?: string | null
}

export const checkPass = (read: PassRead) => runProcess<PassPrize>(STAFF_PROCESS.passCheck, read)

export const redeemPass = (passId: string) => runProcess<RedemptionOutput>(STAFF_PROCESS.passRedeem, { passId })

/** Six digits as typed: spaces and dashes dropped; null unless exactly six digits are left. */
export function digitsOf(text: string): string | null {
  const digits = text.replace(/[\s-]/g, '')
  return /^\d{6}$/.test(digits) ? digits : null
}

/** Q121e (㉝): the caller's staff code, `ST-XXXX-XX`, which a sponsor names them to their staff by; made the first time. */
export const STAFF_CODE_QUERY = ['qb', 'staff-own-code'] as const
export const readStaffCode = () => runProcess<{ code: string }>(STAFF_PROCESS.code, {}).then((out) => out.code)
