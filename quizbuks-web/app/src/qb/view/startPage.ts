/**
 * Q121b (board ② Main): the start page's rules as pure functions, shared by the App's page and the sponsor console's
 * preview (part of the shared folder `src/qb`).
 */

/** A tier's score band as the tiers list orders it: the highest first. */
export interface ScoreBand {
  fromScore: number
  toScore: number
  /** null: the band below the lowest tier, which earns nothing. */
  reward: unknown
}

/**
 * The tiers, highest first, with the band under the lowest one ("0 – 35 分 / 没有奖励") when the lowest starts above 0:
 * it ends one question's points under it (`pointsEach`), else one point under it.
 */
export function scoreBands(tiers: { fromScore: number; toScore: number; reward: unknown }[],
  pointsEach: number | null | undefined): ScoreBand[] {
  if (tiers.length === 0) return []
  const sorted = [...tiers].sort((a, b) => b.fromScore - a.fromScore)
  const bands: ScoreBand[] = sorted.map((tier) => ({ fromScore: tier.fromScore, toScore: tier.toScore, reward: tier.reward }))
  const lowest = sorted[sorted.length - 1].fromScore
  if (lowest > 0) {
    const step = pointsEach && pointsEach > 0 ? pointsEach : 1
    bands.push({ fromScore: 0, toScore: Math.max(0, lowest - step), reward: null })
  }
  return bands
}
