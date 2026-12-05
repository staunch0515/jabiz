import type { ReviewStatus } from '../qb/api'

export type SetupKey = 'review' | 'page' | 'products' | 'staff' | 'verification' | 'mailServer'

/** One line of "Setup progress" (Q119g, board S31): what it is, whether it is done, and the value it shows. */
export interface SetupItem {
  key: SetupKey
  done: boolean
}

export interface SetupFacts {
  review: ReviewStatus | null
  pagePublished: boolean
  listedProducts: number
  staff: number
  verified: boolean
  mailServerVerified: boolean
}

/** The board's six lines, in its order. */
export function setupItems(facts: SetupFacts): SetupItem[] {
  return [
    { key: 'review', done: facts.review === 'APPROVED' },
    { key: 'page', done: facts.pagePublished },
    { key: 'products', done: facts.listedProducts > 0 },
    { key: 'staff', done: facts.staff > 0 },
    { key: 'verification', done: facts.verified },
    { key: 'mailServer', done: facts.mailServerVerified },
  ]
}

/**
 * Where the browser remembers that this person saw the card with everything done ("下次打开这张卡就不再显示"): per
 * Sponsor, so another Sponsor signed in on the same browser still sees theirs.
 */
export const setupSeenKey = (sponsorKey: string) => `qb.sponsor.setup-done-seen:${sponsorKey}`
