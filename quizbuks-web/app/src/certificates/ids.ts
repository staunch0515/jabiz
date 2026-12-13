/**
 * The names the app's certificate pages call on the server (Q77, docs/quizbuks/plans/Q77-certificates.md): the two
 * public templates anybody reads. The caller's own certificates and their processes are `qb/certificates.ts` (shared
 * with the Sponsor app).
 */

export const CERTIFICATE_TEMPLATE = {
  verify: 'qb.public.certificate',
  /** T1 ⑮d: how the achievement of a shared node or record certificate is earned (catalog only). */
  earned: 'qb.public.certificate-earned',
  takerPage: 'qb.public.taker-page',
  /** D-Q77-5b (board ⑮b): the head of a taker's public page (name, month joined, passes). */
  takerProfile: 'qb.public.taker-profile',
  /** D-Q77-5b (board ⑮b): the graphs a taker lit a node of, how many of how many. */
  takerSkills: 'qb.public.taker-skills',
} as const

/** Q123b (boards ⑲, ⑲c): the caller's achievements and those they are closest to (Q118d's shape). */
export const ACHIEVEMENT_TEMPLATE = 'qb.app.achievements'
