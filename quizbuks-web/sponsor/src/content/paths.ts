/** The content workshop's pages and the keys of what they read (invalidated together after an edit). */
export const QUIZZES_PATH = '/quizzes'
export const quizPath = (quizId: string) => `${QUIZZES_PATH}/${quizId}`
/** Q119o (S8, "用它发布"): a new publication with this quiz chosen (the wizard reads `?quiz=`). */
export const publishFromQuizPath = (quizId: string) => `/publications/new?quiz=${encodeURIComponent(quizId)}`

/** The quizzes' tabs under their address (Q119a): never a quiz's id. */
const RESERVED: readonly string[] = ['library', 'products']

/** The quiz of an editor's path (`/quizzes/<id>`), or null. */
export function quizIdOf(path: string): string | null {
  const match = /^\/quizzes\/([^/]+)\/?$/.exec(path)
  return match && !RESERVED.includes(match[1]) ? decodeURIComponent(match[1]) : null
}

export const QUIZZES_QUERY = ['qb', 'quizzes'] as const
export const draftQuery = (quizId: string) => [...QUIZZES_QUERY, 'draft', quizId] as const
export const versionsQuery = (quizId: string) => [...QUIZZES_QUERY, 'versions', quizId] as const
/** F-S6: the question bank's limits, the same for every quiz. */
export const BANK_LIMITS_QUERY = ['qb', 'bank-limits'] as const

/** QB2: a quiz's question bank page. */
export const bankPath = (quizId: string) => `${quizPath(quizId)}/questions`

/** The quiz of a bank page's path (`/quizzes/<id>/questions`), or null. */
export function bankQuizIdOf(path: string): string | null {
  const match = /^\/quizzes\/([^/]+)\/questions\/?$/.exec(path)
  return match && !RESERVED.includes(match[1]) ? decodeURIComponent(match[1]) : null
}

/** QB1, QB2: a quiz's question groups with their counts. */
export const groupsQuery = (quizId: string) => [...QUIZZES_QUERY, 'question-groups', quizId] as const
