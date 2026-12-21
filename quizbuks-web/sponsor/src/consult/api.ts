import { runProcess, runQuery } from '@jabiz/client'
import { CONSULT_PROCESS, CONSULT_TEMPLATE, VISITOR_KEY, VISITOR_MARKED } from './ids'

/*
 * The AI consultation's calls (boards SAI, SAI-s; SAI-m withdrawn 2026-12-21), typed by hand after `content.ai.ConsultProcesses` and the
 * templates `qb.sponsor.ai-consults` / `qb.sponsor.ai-consult-messages`. The AI's turns are plain text: never Markdown
 * or links; the fees' words and the "do it" buttons are the page's own, never the AI's.
 */

export type ConsultArea = 'QUIZ' | 'PUBLICATION' | 'SKILLS' | 'REWARD' | 'AUDIENCE'

/** The AI's turn as stored: a question with its options, or the plan. */
export interface ConsultTurn {
  kind: 'QUESTION' | 'PLAN'
  text: string
  notAvailable: string | null
  options: string[]
  cases: string[]
  steps: { area: ConsultArea; text: string }[]
}

export type AnswerState = 'QUEUED' | 'ANSWERED' | 'FAILED'

export interface ConsultMessage {
  messageId: string
  seq: number
  role: 'AI' | 'PERSON'
  /** The person's words, or the AI's turn (null when it cannot be read). */
  text: string | null
  turn: ConsultTurn | null
  state: AnswerState | null
  /** What the answer cost, once its job ended (in Kudos, the AI credit's unit). */
  feeYen: number | null
}

export interface Consult {
  consultId: string
  language: string
  answers: number
  status: 'OPEN' | 'PLANNED'
}

type Row = Record<string, unknown>

const AREAS: readonly ConsultArea[] = ['QUIZ', 'PUBLICATION', 'SKILLS', 'REWARD', 'AUDIENCE']

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item !== '') : []

/** The stored turn (`ConsultMessages.toJson`); null when it cannot be read. */
export function parseTurn(body: unknown): ConsultTurn | null {
  if (typeof body !== 'string' || !body) return null
  try {
    const document = JSON.parse(body) as Row
    const kind = document.kind
    if (kind !== 'QUESTION' && kind !== 'PLAN') return null
    const steps = Array.isArray(document.steps) ? (document.steps as Row[])
      .filter((step) => AREAS.includes(step.area as ConsultArea) && typeof step.text === 'string')
      .map((step) => ({ area: step.area as ConsultArea, text: step.text as string })) : []
    return {
      kind,
      text: typeof document.text === 'string' ? document.text : '',
      notAvailable: typeof document.notAvailable === 'string' && document.notAvailable ? document.notAvailable : null,
      options: strings(document.options),
      cases: strings(document.cases),
      steps,
    }
  } catch {
    return null
  }
}

const num = (value: unknown): number | null => {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/** The Sponsor's latest consultation; none before the first answer. */
export async function readLatestConsult(): Promise<Consult | null> {
  const page = await runQuery<Row>(CONSULT_TEMPLATE.consults, { limit: 1 })
  const row = page.items[0]
  if (!row) return null
  return {
    consultId: String(row.consultId),
    language: String(row.language ?? 'en'),
    answers: num(row.answers) ?? 0,
    status: row.status === 'PLANNED' ? 'PLANNED' : 'OPEN',
  }
}

export async function readConsultMessages(consultId: string): Promise<ConsultMessage[]> {
  const page = await runQuery<Row>(CONSULT_TEMPLATE.messages, { params: { consultId }, limit: 100 })
  return page.items.map((row): ConsultMessage => {
    const ai = row.role === 'AI'
    return {
      messageId: String(row.messageId),
      seq: num(row.seq) ?? 0,
      role: ai ? 'AI' : 'PERSON',
      text: ai ? null : String(row.body ?? ''),
      turn: ai ? parseTurn(row.body) : null,
      state: row.jobStatus === 'QUEUED' || row.jobStatus === 'ANSWERED' || row.jobStatus === 'FAILED'
        ? row.jobStatus : null,
      feeYen: num(row.feeYen),
    }
  })
}

export type AskInput = {
  consultId: string | null
  answer?: string
  retry?: boolean
  language: string
  aiNoticeVersionNo: number | null
}

export interface AskOutput {
  consultId: string
  aiJobId: string
  status: string
}

export function askConsult(input: AskInput): Promise<AskOutput> {
  return runProcess<AskOutput>(CONSULT_PROCESS.ask, input)
}

/** Whether the AI is still answering the last answer (the drawer reads again until it is not). */
export function waiting(messages: readonly ConsultMessage[] | undefined): boolean {
  const last = messages?.at(-1)
  return !!last && last.role === 'PERSON' && last.state === 'QUEUED'
}

/**
 * Marks the rounds this browser had on the business site, before signing in, as "later became a Sponsor" (board
 * B12). Once per key: the note is kept after the server has it; no key, or storage refused, does nothing.
 */
export async function markVisitorSponsor(store: Storage | null = safeStorage()): Promise<boolean> {
  if (!store) return false
  let key: string | null
  try { key = store.getItem(VISITOR_KEY) } catch { return false }
  if (!key || !/^[0-9a-f-]{36}$/i.test(key)) return false
  try { if (store.getItem(VISITOR_MARKED) === key) return false } catch { return false }
  await runProcess<{ marked: number }>(CONSULT_PROCESS.becameSponsor, { visitorKey: key })
  try { store.setItem(VISITOR_MARKED, key) } catch { /* ignore */ }
  return true
}

function safeStorage(): Storage | null {
  try { return window.localStorage } catch { return null }
}
