/**
 * The names the AI consultation's drawer calls on the server (boards SAI, SAI-s, SAI-m; backend/quizbuks, package
 * `content.ai.ConsultProcesses` and the templates `queries/qb/sponsor/ai-consult*.sql`).
 */

/** The Sponsor's own consultation (not a clerk's: clerks do not hold it). */
export const CONSULT_PERMISSION = 'qb.ai-consult.use'

export const CONSULT_PROCESS = {
  ask: 'QB_AI_CONSULT_ASK',
} as const

export const CONSULT_TEMPLATE = {
  consults: 'qb.sponsor.ai-consults',
  messages: 'qb.sponsor.ai-consult-messages',
} as const

/** Error codes the drawer reacts to (the server words them itself). */
export const CONSULT_CODE = {
  noticeRequired: 'QB_AI_NOTICE_REQUIRED',
  busy: 'QB_AI_CONSULT_BUSY',
  tooLong: 'QB_AI_CONSULT_TOO_LONG',
  creditShort: 'QB_AI_CREDIT_SHORT',
} as const

/** The longest answer the server takes (`QbConsult.ANSWER_LENGTH`). */
export const ANSWER_LENGTH = 500
