import { prizeName as firstSentence } from './timeLeft'

/**
 * Q123e (docs/quizbuks/plans/impl/Q123e.md §2): what a row knows of its prize. `prizeName` is the Sponsor's own name
 * for it (none on publications from before it); the descriptions are what the Sponsor wrote of it.
 */
export interface PrizeFacts {
  rewardMethod?: string | null
  prizeName?: string | null
  redeemDescription?: string | null
  digitalDescription?: string | null
}

/** Whether the method has a prize with a name: collected at the Sponsor's place, or digital. */
export function namedPrize(method: string | null | undefined): boolean {
  return method === 'OFFLINE_REDEEM' || method === 'DIGITAL_PRIZE'
}

/**
 * The prize's name ("奖品名 · 值 N 学分", board ⑦): the name the Sponsor gave it; on a publication from before the
 * name, the first sentence of its description. Null for the Kudos, cash, and a prize with neither (the page then
 * names the kind of prize).
 */
export function prizeOf(row: PrizeFacts): string | null {
  if (!namedPrize(row.rewardMethod)) return null
  return prizeNamed(row.prizeName, row.rewardMethod === 'OFFLINE_REDEEM' ? row.redeemDescription : row.digitalDescription)
}

/** A prize's name given apart: the name when there is one, else the description's first sentence. */
export function prizeNamed(name: string | null | undefined, description: string | null | undefined): string | null {
  const own = name?.trim()
  return own ? own : firstSentence(description)
}
