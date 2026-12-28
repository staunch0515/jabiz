import type { Sort } from '@jabiz/client'

/**
 * Q127 H (boards ①s, ①s2): the orders of the home feed, by the codes the account remembers the choice with
 * (`settings.FeedSorts` on the server), each the template's columns and directions. The server sorts; the App only
 * names the order.
 */
export const FEED_SORTS = {
  // The highest reward first; a video (no reward) after what has one, the newer first among equals.
  REWARD: [{ field: 'maxReward', asc: false }, { field: 'videoLast', asc: true }, { field: 'startAt', asc: false }],
  // Quizzes and videos together by their start.
  NEWEST: [{ field: 'startAt', asc: false }],
  ENDING: [{ field: 'endAt', asc: true }, { field: 'startAt', asc: false }],
  // The most scholars passed; a video (nobody passes it) after the quizzes.
  PASSED: [{ field: 'passes', asc: false }, { field: 'videoLast', asc: true }, { field: 'startAt', asc: false }],
} as const satisfies Record<string, readonly Sort[]>

export type FeedSort = keyof typeof FEED_SORTS

/** The order of one who never chose (the requester, 2026-12-26: by reward). */
export const DEFAULT_FEED_SORT: FeedSort = 'REWARD'

/** A stored choice as an order: the default for none and for a value not offered. */
export function feedSortOf(value: unknown): FeedSort {
  return typeof value === 'string' && value in FEED_SORTS ? value as FeedSort : DEFAULT_FEED_SORT
}
