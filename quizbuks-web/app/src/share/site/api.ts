import { runQuery } from '@jabiz/client'
import type { RewardMethod, QuizKind } from '../../qb/play'

/*
 * What a taker's view of one Sponsor's site reads (T4, boards ㉑ ㉑b), by the page's handle; the Sponsor's id never
 * reaches the page. The live publications are the feed's (`qb.app.feed` with `sponsor`, the same rules as the home).
 */

export const SITE_TEMPLATE = {
  record: 'qb.app.sponsor-record',
  events: 'qb.app.sponsor-events',
  past: 'qb.app.sponsor-past-publications',
  replyTime: 'qb.app.sponsor-reply-time',
} as const

const num = (value: unknown) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

const str = (value: unknown) => (value == null || value === '' ? null : String(value))

/** ㉑'s numbers: the caller's record with the Sponsor. */
export interface SponsorRecord {
  /** The caller's first attempt there; null: never answered there (㉑g). */
  firstAt: string | null
  answered: number
  passed: number
  kudos: number
  prizesGot: number
  prizesOpen: number
  achievements: number
  /** The caller's conversation about one of the Sponsor's quizzes with the latest message (㉑f 发消息); null: none. */
  conversationId: string | null
}

export async function readSponsorRecord(handle: string): Promise<SponsorRecord> {
  const [row] = (await runQuery<Record<string, unknown>>(SITE_TEMPLATE.record, { params: { handle }, limit: 1 })).items
  return { firstAt: str(row?.firstAt), answered: num(row?.answered), passed: num(row?.passed), kudos: num(row?.kudos),
    prizesGot: num(row?.prizesGot), prizesOpen: num(row?.prizesOpen), achievements: num(row?.achievements),
    conversationId: str(row?.conversationId) }
}

export type SponsorEventKind = 'MESSAGE' | 'RESULT' | 'PRIZE' | 'COLLECTED' | 'ACHIEVEMENT'

/** One of ㉑'s 往来. */
export interface SponsorEvent {
  kind: SponsorEventKind
  /** MESSAGE: `<conversation>:<message>`; RESULT: the attempt; PRIZE: `REDEEM:<id>` / `DIGITAL:<id>`; COLLECTED: the redemption; ACHIEVEMENT: the award. */
  ref: string
  at: string
  /** RESULT: the publication's name; PRIZE / COLLECTED: the prize's; ACHIEVEMENT: its name ({language: text} as JSON). */
  title: string | null
  /** MESSAGE: the Sponsor's text (null once erased). */
  body: string | null
  passed: boolean | null
  score: number | null
  fullScore: number | null
  amount: number | null
}

export async function readSponsorEvents(handle: string, limit: number): Promise<{ items: SponsorEvent[]; total: number }> {
  const page = await runQuery<Record<string, unknown>>(SITE_TEMPLATE.events, { params: { handle }, limit,
    count: true })
  const items = page.items.map((row) => ({
    kind: String(row.kind) as SponsorEventKind,
    ref: String(row.ref ?? ''),
    at: String(row.at ?? ''),
    title: str(row.title),
    body: str(row.body),
    passed: row.passed == null ? null : row.passed === true || row.passed === 'true',
    score: row.score == null ? null : num(row.score),
    fullScore: row.fullScore == null ? null : num(row.fullScore),
    amount: row.amount == null ? null : num(row.amount),
  }))
  return { items, total: page.total ?? items.length }
}

/** An ended publication of ㉑b. */
export interface PastPublication {
  publicationId: string
  name: string
  cover: string | null
  kind: QuizKind
  endAt: string
  maxReward: unknown
  rewardMethod: RewardMethod
  prizeName: string | null
  redeemDescription: string | null
  gainNodes: number | null
  gainAchievement: string | null
  myPassed: boolean
  answered: boolean
}

export async function readPastPublications(handle: string, at: string, language: string, offset: number,
  limit: number): Promise<{ items: PastPublication[]; total: number }> {
  const page = await runQuery<Record<string, unknown>>(SITE_TEMPLATE.past, { params: { handle, at,
    language: language.slice(0, 2) }, offset, limit, count: true })
  const items = page.items.map((row) => ({
    publicationId: String(row.publicationId),
    name: String(row.name ?? ''),
    cover: str(row.cover),
    kind: String(row.kind ?? 'QUIZ') as QuizKind,
    endAt: String(row.endAt ?? ''),
    maxReward: row.maxReward,
    rewardMethod: String(row.rewardMethod ?? 'PLATFORM') as RewardMethod,
    prizeName: str(row.prizeName),
    redeemDescription: str(row.redeemDescription),
    gainNodes: row.gainNodes == null ? null : num(row.gainNodes),
    gainAchievement: str(row.gainAchievement),
    myPassed: row.myPassed === true || row.myPassed === 'true',
    answered: row.answered === true || row.answered === 'true',
  }))
  return { items, total: page.total ?? items.length }
}

/** ㉑f's "一般…内回复": how soon the Sponsor usually answers (the server says nothing below 5 answered waits). */
export type ReplyBucket = 'HOUR' | 'DAY' | 'DAYS'

export async function readReplyTime(handle: string, at: string): Promise<ReplyBucket | null> {
  const [row] = (await runQuery<Record<string, unknown>>(SITE_TEMPLATE.replyTime, { params: { handle, at },
    limit: 1 })).items
  const bucket = row?.bucket
  return bucket === 'HOUR' || bucket === 'DAY' || bucket === 'DAYS' ? bucket : null
}
