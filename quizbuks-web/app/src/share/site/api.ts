import { runQuery } from '@jabiz/client'
import type { I18nText } from '../../qb/legal'
import { i18nTextOf, publicationKindOf, type PublicationKind, type RewardMethod } from '../../qb/play'

/*
 * What a taker's view of one Sponsor's site reads (T4, boards ㉑ ㉑b), by the page's handle; the Sponsor's id never
 * reaches the page. The live publications are the feed's (`qb.app.feed` with `sponsor`, the same rules as the home).
 */

export const SITE_TEMPLATE = {
  record: 'qb.app.sponsor-record',
  events: 'qb.app.sponsor-events',
  past: 'qb.app.sponsor-past-publications',
  replyTime: 'qb.app.sponsor-reply-time',
  contrib: 'qb.app.sponsor-contrib',
  achievements: 'qb.app.sponsor-achievements',
  tierLocked: 'qb.app.sponsor-tier-locked',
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
  /** Q127: a video publication has no reward and no attempt: its length, and when the caller watched it (null: not). */
  kind: PublicationKind
  videoDurationSec: number | null
  viewedAt: string | null
  /** A video publication's player (its thumbnail is the video's own picture, as a live one's). */
  video: string | null
  /** When it ended: the day it was ended, when before its planned end. */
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
  limit: number, kind?: PublicationKind): Promise<{ items: PastPublication[]; total: number }> {
  const page = await runQuery<Record<string, unknown>>(SITE_TEMPLATE.past, { params: { handle, at,
    language: language.slice(0, 2) }, offset, limit, count: true,
  // ㉑b2: the chip 「视频」 lists and counts the ended videos alone.
  ...(kind ? { filters: [{ field: 'kind', op: 'in' as const, values: [kind] }] } : {}) })
  const items = page.items.map((row) => ({
    publicationId: String(row.publicationId),
    name: String(row.name ?? ''),
    cover: str(row.cover),
    kind: publicationKindOf(row.kind),
    videoDurationSec: row.videoDurationSec == null ? null : num(row.videoDurationSec),
    viewedAt: str(row.viewedAt),
    endAt: String(row.endAt ?? ''), video: typeof row.video === 'string' && row.video ? row.video : null,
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

/** ㉑c 贡献: the Sponsor's totals over every 学者 (only totals leave the server). */
export interface SponsorContrib {
  joinedAt: string | null
  publications: number
  attempts: number
  passes: number
  kudos: number
  prizes: number
  achievements: number
  lit: number
  /** The 12 months before this one, oldest first (`YYYY-MM`). */
  months: { month: string; count: number }[]
  /** The three publications answered most. */
  top: { publicationId: string; name: string; cover: string | null; attempts: number; passes: number }[]
}

function list<T>(value: unknown, map: (row: Record<string, unknown>) => T): T[] {
  try {
    const rows = typeof value === 'string' ? JSON.parse(value) : value
    return Array.isArray(rows) ? rows.map((row) => map(row as Record<string, unknown>)) : []
  } catch {
    return []
  }
}

export async function readSponsorContrib(handle: string, at: string, zone: string): Promise<SponsorContrib> {
  const [row] = (await runQuery<Record<string, unknown>>(SITE_TEMPLATE.contrib, { params: { handle, at, zone },
    limit: 1 })).items
  return {
    joinedAt: str(row?.joinedAt), publications: num(row?.publications), attempts: num(row?.attempts),
    passes: num(row?.passes), kudos: num(row?.kudos), prizes: num(row?.prizes), achievements: num(row?.achievements),
    lit: num(row?.lit),
    months: list(row?.months, (m) => ({ month: String(m.month ?? ''), count: num(m.count) })),
    top: list(row?.top, (p) => ({ publicationId: String(p.publicationId ?? ''), name: String(p.name ?? ''),
      cover: str(p.cover), attempts: num(p.attempts), passes: num(p.passes) })),
  }
}

/** A node of a map in effect, as `qb.app.sponsor-achievements` names it (where an achievement comes from or is asked). */
export interface AchievementNode {
  treeId: string
  treeName: I18nText | null
  nodeId: string
  nodeName: I18nText | null
}

/** ㉑d 成就: one of the Sponsor's achievements as the caller sees it. */
export interface SiteAchievement {
  achievementId: string
  name: I18nText | null
  held: boolean
  holders: number
  /** The nodes lighting which grants it. */
  grantedBy: AchievementNode[]
  /** Its rule on the answers here (`{finished, passed, perfect, averagePercent, kudos}`); null: none. */
  recordRule: Record<string, number> | null
  /** The caller's progress on the rule, item by item; empty: not started. */
  progress: { item: string; done: number; need: number }[]
  /** The nodes whose condition names it ("中级茶客的条件"). */
  conditionOf: AchievementNode[]
}

const nodeOf = (row: Record<string, unknown>): AchievementNode => ({ treeId: String(row.tree ?? ''),
  treeName: i18nTextOf(row.treeName), nodeId: String(row.node ?? ''), nodeName: i18nTextOf(row.nodeName) })

function ruleOf(value: unknown): Record<string, number> | null {
  try {
    const rule = typeof value === 'string' ? JSON.parse(value) : value
    if (!rule || typeof rule !== 'object') return null
    const numbers: Record<string, number> = {}
    for (const [key, item] of Object.entries(rule as Record<string, unknown>)) {
      if (typeof item === 'number') numbers[key] = item
    }
    return numbers
  } catch {
    return null
  }
}

/** The Sponsor's achievements in use (and a retired one the caller holds), oldest first. */
export async function readSiteAchievements(handle: string): Promise<SiteAchievement[]> {
  const rows = (await runQuery<Record<string, unknown>>(SITE_TEMPLATE.achievements, { params: { handle },
    limit: 200 })).items
  return rows.map((row) => ({
    achievementId: String(row.achievementId),
    name: i18nTextOf(row.name),
    held: row.held === true,
    holders: num(row.holders),
    grantedBy: list(row.grantedBy, nodeOf),
    recordRule: ruleOf(row.recordRule),
    progress: list(row.progress, (p) => ({ item: String(p.item ?? ''), done: num(p.done), need: num(p.need) })),
    conditionOf: list(row.conditionOf, nodeOf),
  }))
}

/** ㉑d: what a level opens, as two numbers only (the quizzes in progress that want it lit before answering, their highest reward). */
export interface LevelQuizzes {
  going: number
  topReward: number
}

/** ㉑d: by node of one of the Sponsor's maps, the quizzes in progress it opens, counted on the server. */
export async function readLevelQuizzes(request: { handle: string; treeId: string; at: string
  country: string | null }): Promise<Map<string, LevelQuizzes>> {
  const rows = (await runQuery<Record<string, unknown>>(SITE_TEMPLATE.tierLocked, { params: { handle: request.handle,
    treeId: request.treeId, at: request.at, country: request.country }, limit: 200 })).items
  return new Map(rows.map((row) => [String(row.nodeId), { going: num(row.going), topReward: num(row.topReward) }]))
}
