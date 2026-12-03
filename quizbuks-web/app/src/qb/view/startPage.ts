/**
 * Q121b (board ② Main): the start page's rules as pure functions, shared by the App's page and the sponsor console's
 * preview (part of the shared folder `src/qb`).
 */

/** How long a publication is still open (the same rule as the video mode's `shorts/remaining.ts`, board ⑤). */
export interface TimeLeft {
  unit: 'days' | 'hours' | 'minutes'
  count: number
  /** Less than a day: said in the warning colour. */
  soon: boolean
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** What is left from `now` to `endAt`; null once it has ended or without a valid end. */
export function timeLeft(endAt: string | null | undefined, now: number): TimeLeft | null {
  const end = endAt ? Date.parse(endAt) : NaN
  if (!Number.isFinite(end) || end <= now) return null
  const left = end - now
  if (left >= DAY) return { unit: 'days', count: Math.floor(left / DAY), soon: false }
  if (left >= HOUR) return { unit: 'hours', count: Math.floor(left / HOUR), soon: true }
  return { unit: 'minutes', count: Math.max(1, Math.floor(left / MINUTE)), soon: true }
}

/** The longest prize name the reward card shows before cutting it with an ellipsis. */
export const PRIZE_NAME_LENGTH = 24

/**
 * The prize's name as the reward card and the tiers say it (decision of 2026-12-03): the first sentence of the
 * Sponsor's description (cut at a full stop, an exclamation or question mark, or a line break, in any of the three
 * languages), shortened with an ellipsis when long; null without a description.
 */
export function prizeName(description: string | null | undefined): string | null {
  const text = (description ?? '').trim()
  if (text === '') return null
  const first = (/^[^\n。！？!?]*?(?:[.](?=\s|$)|[。！？!?\n]|$)/.exec(text)?.[0] ?? text)
    .replace(/[\s。！？!?.]+$/u, '').trim()
  const name = first === '' ? text : first
  const chars = Array.from(name)
  return chars.length > PRIZE_NAME_LENGTH ? `${chars.slice(0, PRIZE_NAME_LENGTH - 1).join('')}…` : name
}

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
