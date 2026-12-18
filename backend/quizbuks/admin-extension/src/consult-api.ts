import { runProcess, runQuery } from '@jabiz/admin'
import { AI_CONSULT, PAGE_LIMIT } from './ids'

/*
 * Board B12's reads, typed by hand after the templates `qb.admin.ai-consult-week` / `qb.admin.ai-consults` and
 * `consult.ConsultUpkeep.OpenOutput`. The list never carries the conversation; opening one runs
 * `QB_AI_CONSULT_OPEN`, a recorded process (who, when, which). A visitor is a short tag only, never who it was.
 */

type Row = Record<string, unknown>

const str = (value: unknown): string | null => (value == null || value === '' ? null : String(value))
const num = (value: unknown): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

export interface ConsultWeek {
  total: number
  visitors: number
  sponsors: number
  industry: string | null
  industryCount: number
  pain: string | null
  painCount: number
  becameSponsor: number
}

export async function readConsultWeek(from: string, to: string): Promise<ConsultWeek> {
  const page = await runQuery<Row>(AI_CONSULT.week, { params: { from, to }, limit: 1 })
  const row = page.items[0] ?? {}
  return {
    total: num(row.total), visitors: num(row.visitors), sponsors: num(row.sponsors),
    industry: str(row.industry), industryCount: num(row.industryCount),
    pain: str(row.pain), painCount: num(row.painCount), becameSponsor: num(row.becameSponsor),
  }
}

export type ConsultChannel = 'VISITOR' | 'SPONSOR'

export interface ConsultRow {
  consultId: string
  channel: ConsultChannel
  sponsorId: string | null
  /** The Sponsor's company name (board B12 names the Sponsor by it). */
  company: string | null
  visitorTag: string | null
  language: string
  answers: number
  status: string
  industry: string | null
  pain: string | null
  summary: string | null
  becameSponsor: boolean
  otherRounds: number
  createdAt: string
  lastActivityAt: string
}

export async function readConsults(offset: number, channel: ConsultChannel | null) {
  const page = await runQuery<Row>(AI_CONSULT.recent, {
    params: channel ? { channel } : {}, offset, limit: PAGE_LIMIT,
  })
  return {
    ...page,
    items: page.items.map((row): ConsultRow => ({
      consultId: String(row.consultId),
      channel: row.channel === 'VISITOR' ? 'VISITOR' : 'SPONSOR',
      sponsorId: str(row.sponsorId),
      company: str(row.company),
      visitorTag: str(row.visitorTag),
      language: String(row.language ?? ''),
      answers: num(row.answers),
      status: String(row.status ?? ''),
      industry: str(row.industry),
      pain: str(row.pain),
      summary: str(row.summary),
      becameSponsor: row.becameSponsor === true,
      otherRounds: num(row.otherRounds),
      createdAt: String(row.createdAt ?? ''),
      lastActivityAt: String(row.lastActivityAt ?? ''),
    })),
  }
}

/** An AI turn as stored: a question with options, or the plan. */
export interface ConsultTurn {
  kind: 'QUESTION' | 'PLAN'
  text: string
  notAvailable: string | null
  options: string[]
  cases: string[]
  steps: { area: string; text: string }[]
}

export interface OpenedMessage {
  seq: number
  role: 'AI' | 'PERSON'
  text: string | null
  turn: ConsultTurn | null
  jobStatus: string | null
  createdAt: string
}

export interface OpenedConsult {
  consultId: string
  channel: ConsultChannel
  sponsorId: string | null
  language: string
  answers: number
  status: string
  industry: string | null
  becameSponsor: boolean
  createdAt: string
  messages: OpenedMessage[]
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item !== '') : []

export function parseTurn(body: unknown): ConsultTurn | null {
  if (typeof body !== 'string' || !body) return null
  try {
    const document = JSON.parse(body) as Row
    if (document.kind !== 'QUESTION' && document.kind !== 'PLAN') return null
    return {
      kind: document.kind,
      text: typeof document.text === 'string' ? document.text : '',
      notAvailable: str(document.notAvailable),
      options: strings(document.options),
      cases: strings(document.cases),
      steps: Array.isArray(document.steps) ? (document.steps as Row[])
        .filter((step) => typeof step.area === 'string' && typeof step.text === 'string')
        .map((step) => ({ area: String(step.area), text: String(step.text) })) : [],
    }
  } catch {
    return null
  }
}

/** Opens one conversation: recorded on the server as the opening of an administrator. */
export async function openConsult(consultId: string): Promise<OpenedConsult> {
  const row = await runProcess<Row>(AI_CONSULT.open, { consultId })
  const messages = Array.isArray(row.messages) ? (row.messages as Row[]) : []
  return {
    consultId: String(row.consultId),
    channel: row.channel === 'VISITOR' ? 'VISITOR' : 'SPONSOR',
    sponsorId: str(row.sponsorId),
    language: String(row.language ?? ''),
    answers: num(row.answers),
    status: String(row.status ?? ''),
    industry: str(row.industry),
    becameSponsor: row.becameSponsor === true,
    createdAt: String(row.createdAt ?? ''),
    messages: messages.map((m): OpenedMessage => {
      const ai = m.role === 'AI'
      return {
        seq: num(m.seq), role: ai ? 'AI' : 'PERSON',
        text: ai ? null : String(m.body ?? ''), turn: ai ? parseTurn(m.body) : null,
        jobStatus: str(m.jobStatus), createdAt: String(m.createdAt ?? ''),
      }
    }),
  }
}

/** This week in Japan (the default deployment's zone): Monday 00:00 to the next Monday, as instants. */
export function weekInJapan(now: Date = new Date()): { from: string; to: string } {
  const day = new Date(now.getTime() + 9 * 3600_000)
  const monday = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() - ((day.getUTCDay() + 6) % 7))
  const from = new Date(monday - 9 * 3600_000)
  return { from: from.toISOString(), to: new Date(from.getTime() + 7 * 86_400_000).toISOString() }
}

const JAPAN = 'Asia/Tokyo'
const dayOf = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: JAPAN }).format(at)

/**
 * When a consultation was, as board B12 says it (in Japan, as the week): today's and yesterday's are the recent ones,
 * by their time (yesterday's with "yesterday"); the earlier ones by their date and time.
 */
export function whenInJapan(iso: string, now: Date = new Date()): { recent: boolean; yesterday: boolean; time: string; date: string } {
  const at = new Date(iso)
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: JAPAN, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at)
  const day = dayOf(at)
  const today = dayOf(now)
  const yesterday = dayOf(new Date(now.getTime() - 86_400_000))
  return { recent: day === today || day === yesterday, yesterday: day === yesterday, time, date: day }
}

/** The day of `iso` in Japan in the reader's language (board B12's 「12月2日」, "December 2" in English). */
export function dayInJapan(iso: string, language: string): string {
  return new Intl.DateTimeFormat(language, { timeZone: JAPAN, month: 'long', day: 'numeric' }).format(new Date(iso))
}

/** The time of `iso` in Japan to the second (the separators between the turns). */
export function secondInJapan(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: JAPAN, hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23' }).format(new Date(iso))
}

/** Whether `answer` picked `option`: the same words, or the option with the person's own words after a colon. */
export function pickedOption(option: string, answer: string | null): boolean {
  if (!answer) return false
  return answer === option || answer.startsWith(`${option}：`) || answer.startsWith(`${option}:`)
}
