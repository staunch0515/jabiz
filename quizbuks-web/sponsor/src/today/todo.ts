import { APPLY_PATH } from '../apply/paths'
import type { Announcement } from '../notices/api'
import { PROFILE_PATH } from '../profile/paths'
import { PUBLICATIONS_PATH } from '../publishing/paths'
import {
  AI_CREDIT_PATH,
  ASSETS_PATH,
  BILLS_PATH,
  CONVERSATIONS_PATH,
  FEE_ACCOUNT_PATH,
  INBOX_PATH,
  prizesPath,
  WALLET_PATH,
} from '../shell/paths'
import { NO_TODO, type TodayReading, type TodoCounts } from './api'

/**
 * What "Today"'s "Needs you" is made of (S1, board D1; F-F3b before it): each row is a count, a sentence, sometimes a
 * line under it, an action word and the page that handles it. The server's counts come from `qb.sponsor.todo` and
 * `qb.sponsor.today`; the unread conversations, the platform's messages that ask for something, the application and
 * the profile's missing parts are what the frame and the hub already read. A row with none is not shown. What is in
 * review is not here (it asks nothing of the Sponsor): the publications' count is on the line under the running ones.
 */
export type TodoKey = 'claimsToConfirm' | 'unreadConversations' | 'digitalToSend' | 'platformMessages'
  | 'walletRunway' | 'fundsShort' | 'rewardsWaiting' | 'invoicesOverdue' | 'feeInvoicesUncovered' | 'creditsExpiring'
  | 'aiCreditLow' | 'exposureLow' | 'videoUsesToConfirm' | 'profileMissing'
  | 'onboardingApply' | 'onboardingInReview' | 'onboardingRejected'

/** The word at the right of a row: what the Sponsor does there. */
export type TodoAction = 'confirm' | 'reply' | 'send' | 'open' | 'topUp' | 'pay' | 'buy' | 'complete'

/** The first unread conversation (`qb.sponsor.conversations`), for the line under "a Taker wrote". */
export interface ConversationDetail {
  takerName: string | null
  lastBody: string | null
  lastAt: string
}

export interface TodoItem {
  key: TodoKey
  count: number
  /** The page that handles it, straight away. */
  path: string
  action: TodoAction
  /** Somebody waits (a Taker at the counter, a message, a prize): the dot is the primary colour, else quiet. */
  waiting: boolean
}

/** The places the rows lead to. */
export const TODO_PATH: Record<TodoKey, string> = {
  claimsToConfirm: prizesPath(),
  unreadConversations: CONVERSATIONS_PATH,
  digitalToSend: prizesPath('digital'),
  platformMessages: INBOX_PATH,
  walletRunway: WALLET_PATH,
  fundsShort: WALLET_PATH,
  rewardsWaiting: WALLET_PATH,
  invoicesOverdue: BILLS_PATH,
  feeInvoicesUncovered: BILLS_PATH,
  creditsExpiring: FEE_ACCOUNT_PATH,
  aiCreditLow: AI_CREDIT_PATH,
  exposureLow: `${PUBLICATIONS_PATH}?exposureLow=1`,
  videoUsesToConfirm: `${ASSETS_PATH}/media`,
  profileMissing: PROFILE_PATH,
  onboardingApply: APPLY_PATH,
  onboardingInReview: APPLY_PATH,
  onboardingRejected: APPLY_PATH,
}

export const TODO_ACTION: Record<TodoKey, TodoAction> = {
  claimsToConfirm: 'confirm',
  unreadConversations: 'reply',
  digitalToSend: 'send',
  platformMessages: 'open',
  walletRunway: 'topUp',
  fundsShort: 'topUp',
  rewardsWaiting: 'topUp',
  invoicesOverdue: 'pay',
  feeInvoicesUncovered: 'pay',
  creditsExpiring: 'open',
  aiCreditLow: 'buy',
  exposureLow: 'open',
  videoUsesToConfirm: 'confirm',
  profileMissing: 'complete',
  onboardingApply: 'complete',
  onboardingInReview: 'open',
  onboardingRejected: 'complete',
}

/** The rows where a person waits for the Sponsor. */
const WAITING: ReadonlySet<TodoKey> = new Set(['claimsToConfirm', 'unreadConversations', 'digitalToSend'])

/**
 * The order: who waits (the counter, a message, a prize), then what the platform asks, then money, then the rest
 * (S1 plan section 2).
 */
export const TODO_ORDER: readonly TodoKey[] = ['claimsToConfirm', 'unreadConversations', 'digitalToSend',
  'platformMessages', 'walletRunway', 'fundsShort', 'rewardsWaiting', 'invoicesOverdue', 'feeInvoicesUncovered',
  'creditsExpiring', 'aiCreditLow', 'exposureLow', 'videoUsesToConfirm', 'profileMissing', 'onboardingApply',
  'onboardingInReview', 'onboardingRejected']

/** Where the Sponsor's application stands (the hub's `reviewStatus`). */
export type ReviewStatus = 'NONE' | 'PENDING' | 'REJECTED' | 'APPROVED'

export interface TodoInput {
  review: ReviewStatus
  /** The server's counts; none until they are read (or when they could not be). */
  counts: TodoCounts | undefined
  /** `qb.sponsor.today`: the wallet's warning. */
  today: TodayReading | undefined
  unreadConversations: number
  /** The platform's unread messages; those with an action ask the Sponsor for something. */
  inbox: readonly Announcement[]
  /** The AI credit is running low (the server's `low`; false until it is read, or when it could not be). */
  aiCreditLow: boolean
  /** The profile's parts still missing that are needed to publish (none until the checklist is read). */
  profileMissing: number
}

/** The platform's messages that ask for something: unread, with a page to go to. */
export const actionMessages = (inbox: readonly Announcement[]) =>
  inbox.filter((item) => item.unread && item.action !== null)

/**
 * The rows to show, in order; those with nothing to do are left out. Before the approval only one row: apply, the
 * application in review, or sent back (board D1b; the requester, S1 section 6 item 8).
 */
export function todoItems(input: TodoInput): TodoItem[] {
  const item = (key: TodoKey, count: number): TodoItem =>
    ({ key, count, path: TODO_PATH[key], action: TODO_ACTION[key], waiting: WAITING.has(key) })
  if (input.review !== 'APPROVED') {
    return [item(input.review === 'PENDING' ? 'onboardingInReview'
      : input.review === 'REJECTED' ? 'onboardingRejected' : 'onboardingApply', 1)]
  }
  const counts = { ...NO_TODO, ...input.counts }
  const count: Partial<Record<TodoKey, number>> = {
    claimsToConfirm: counts.claimsToConfirm,
    unreadConversations: input.unreadConversations,
    digitalToSend: counts.digitalToSend,
    platformMessages: actionMessages(input.inbox).length,
    walletRunway: input.today?.walletRunway ? 1 : 0,
    fundsShort: counts.fundsShort,
    rewardsWaiting: counts.rewardsWaiting,
    invoicesOverdue: counts.invoicesOverdue,
    feeInvoicesUncovered: counts.feeInvoicesUncovered,
    creditsExpiring: counts.creditsExpiring,
    aiCreditLow: input.aiCreditLow ? 1 : 0,
    exposureLow: counts.exposureLow,
    videoUsesToConfirm: counts.videoUsesToConfirm,
    profileMissing: input.profileMissing,
  }
  return TODO_ORDER.filter((key) => (count[key] ?? 0) > 0).map((key) => item(key, count[key]!))
}

/** How long somebody has waited, as the line under a row says it: minutes, then hours, then days. */
export type Waited = { unit: 'minutes' | 'hours' | 'days'; count: number }

export function waited(since: string, now: Date): Waited {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(since).getTime()) / 60_000))
  if (minutes < 60) return { unit: 'minutes', count: Math.max(1, minutes) }
  if (minutes < 24 * 60) return { unit: 'hours', count: Math.floor(minutes / 60) }
  return { unit: 'days', count: Math.floor(minutes / (24 * 60)) }
}

/** The start of a message as the line quotes it: one line, at most `max` characters, "…" when cut. */
export function excerpt(text: string | null, max: number): string {
  const line = (text ?? '').replace(/\s+/g, ' ').trim()
  const chars = Array.from(line)
  return chars.length > max ? `${chars.slice(0, max).join('')}……` : line
}

/** Calendar days from today to the end's day (the device's days); 0 on its last day. */
export function daysLeft(endAt: string, now: Date): number {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return Math.max(0, Math.round((day(new Date(endAt)) - day(now)) / 86_400_000))
}

/**
 * The share of the AI credit left (S1, the requester: what is left over what was bought this period), from the
 * credit's movements newest first: the purchases since the credit was last empty. Null when nothing was bought.
 */
export function aiCreditShare(movements: readonly { kind: string; amount: number; balance: number }[]): number | null {
  if (movements.length === 0) return null
  let bought = 0
  for (let i = 0; i < movements.length; i += 1) {
    const m = movements[i]
    if (i > 0 && m.balance <= 0) break
    if (m.kind === 'BUY') bought += m.amount
  }
  if (bought <= 0) return null
  return Math.min(100, Math.max(0, Math.round((movements[0].balance / bought) * 100)))
}

/**
 * P29 (S7-2, board D1): what the money line says of the AI credit, newest movement first. None when the Sponsor never
 * had AI credit (D1 draws no row for them) or when its purchase is out of reach; 0 only once the credit ran out.
 */
export function aiCreditLeft(movements: readonly { kind: string; amount: number; balance: number }[]): number | null {
  if (movements.length === 0) return null
  const share = aiCreditShare(movements)
  if (share !== null) return share
  return movements[0].balance <= 0 ? 0 : null
}
