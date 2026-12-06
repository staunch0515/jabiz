/**
 * The names the money pages call on the server (Q119f, docs/quizbuks/plans/impl/Q119f.md section 2; backend/quizbuks,
 * `queries/qb/sponsor`). Only the Sponsor app has them, so they live here rather than in the shared `src/qb/ids.ts`.
 */
export const MONEY_TEMPLATE = {
  ledger: 'qb.sponsor.money-ledger',
  summary: 'qb.sponsor.money-ledger-summary',
  outstanding: 'qb.sponsor.money-outstanding',
} as const

export const MONEY_QUERY = ['qb', 'sponsor-money'] as const
