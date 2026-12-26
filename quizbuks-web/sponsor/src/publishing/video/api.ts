import { runProcess, runQuery } from '@jabiz/client'
import { CONTENT_LANGUAGES, type ContentLanguage } from '../../qb/api'
import type { QuizKind } from '../../content/api'
import type { Audience, Placement, Problem, Publication, PublicationOutput, PublicationStatus } from '../api'
import { PUBLISHING_TEMPLATE } from '../ids'

/**
 * Q127 (docs/quizbuks/plans/impl/Q127.md): a video publication (曝光视频) as the Sponsor's pages read and write it — one
 * video from the library, a title and an optional line in the three languages, who can see it, an optional end and the
 * Takers it is booked for. Its fee is the server's: the pages show what the processes and templates answer.
 */

/** Processes (`publishing.VideoPublicationProcesses`; the top-up and its quote are the billing's, 加上题目 is G's). */
export const VIDEO_PROCESS = {
  save: 'QB_VIDEO_PUBLICATION_SAVE',
  end: 'QB_PUBLICATION_END',
  topUp: 'QB_VIDEO_VIEWS_TOP_UP',
  topUpQuote: 'QB_VIDEO_VIEWS_TOP_UP_QUOTE',
  addQuestions: 'QB_VIDEO_PUBLICATION_ADD_QUESTIONS',
} as const

/** SQL templates (`queries/qb/sponsor`). */
export const VIDEO_TEMPLATE = {
  figures: 'qb.sponsor.video-publication',
  daily: 'qb.sponsor.video-views-daily',
} as const

/** Error codes the pages react to (contract §4.3). */
export const VIDEO_CODE = {
  endRequired: 'QB_PUBLICATION_END_REQUIRED',
  viewsChanged: 'QB_VIDEO_VIEWS_CHANGED',
  funds: 'QB_PUBLICATION_FUNDS',
  priceMissing: 'QB_PUBLICATION_VIDEO_PRICE_MISSING',
} as const

export const VIDEO_LIMITS = { title: 100, lead: 160 } as const

/** The languages in the order the page lists them (board V2: 中文 · 日本語 · English). */
export const VIDEO_LANGUAGES: readonly ContentLanguage[] = ['zh', 'ja', 'en']

export type Texts = Record<ContentLanguage, string>
export const NO_TEXTS: Texts = { zh: '', ja: '', en: '' }

/** The video a draft holds, as copied from the library. */
export interface DraftVideo {
  url: string
  durationSec: number | null
  vertical: boolean | null
  assetId: string | null
}

/** What the editor holds of a video draft. */
export interface VideoForm {
  /** The asset chosen since the last save (null: keep the copied video). */
  assetId: string | null
  video: DraftVideo | null
  titles: Texts
  leads: Texts
  regions: string[]
  audience: Audience
  placement: Placement
  endAt: string
  viewsPlanned: string
}

/** The form of a draft as read (a new one: nothing yet, public on the feed). */
export function videoFormOf(publication: Publication | null): VideoForm {
  if (!publication) {
    return { assetId: null, video: null, titles: { ...NO_TEXTS }, leads: { ...NO_TEXTS }, regions: [], audience: 'PUBLIC',
      placement: 'FEED', endAt: '', viewsPlanned: '' }
  }
  const base = publication.languages[0] ?? null
  const titles: Texts = { ...NO_TEXTS }
  const leads: Texts = { ...NO_TEXTS }
  for (const language of CONTENT_LANGUAGES) {
    titles[language] = language === base ? publication.name : publication.translations[language]?.name ?? ''
    leads[language] = language === base ? publication.lead ?? '' : publication.leads?.[language] ?? ''
  }
  // A draft saved before any title has no language yet: its name (empty) is nobody's.
  return {
    assetId: null,
    video: publication.video ? { url: publication.video, durationSec: publication.videoDurationSec ?? null,
      vertical: publication.videoVertical ?? null, assetId: publication.videoAssetId ?? null } : null,
    titles, leads, regions: publication.regions, audience: publication.audience, placement: publication.placement,
    endAt: publication.endAt ?? '', viewsPlanned: publication.viewsPlanned == null ? '' : String(publication.viewsPlanned),
  }
}

/** `QB_VIDEO_PUBLICATION_SAVE`'s input: the whole draft each time. */
export interface VideoSaveInput {
  publicationId: string | null
  baseRevision: number | null
  assetId: string | null
  titles: Partial<Texts>
  leads: Partial<Texts>
  regions: string[]
  audience: Audience
  placement: Placement
  endAt: string | null
  viewsPlanned: number | null
}

/** The whole number typed, or null when the field is empty; `NaN` when it is no whole number. */
export function wholeNumber(text: string): number | null {
  const typed = text.replace(/[,\s，]/g, '')
  if (typed === '') return null
  return /^\d{1,9}$/.test(typed) ? Number(typed) : NaN
}

/** The input for the form, or null when the number typed cannot be sent. */
export function videoInputOf(form: VideoForm, publicationId: string | null, baseRevision: number | null):
  VideoSaveInput | null {
  const views = wholeNumber(form.viewsPlanned)
  if (Number.isNaN(views)) return null
  const filled = (texts: Texts): Partial<Texts> => Object.fromEntries(VIDEO_LANGUAGES
    .filter((language) => texts[language].trim() !== '').map((language) => [language, texts[language].trim()]))
  return { publicationId, baseRevision, assetId: form.assetId, titles: filled(form.titles), leads: filled(form.leads),
    regions: form.regions, audience: form.audience, placement: form.placement, endAt: form.endAt || null,
    viewsPlanned: views }
}

/** `VideoSaveOutput`: the draft after a save (or its check), with what submitting would be refused for. */
export interface VideoSaveOutput {
  publicationId: string
  status: PublicationStatus
  revision: number
  editedAt: string
  video: DraftVideo | null
  languages: ContentLanguage[]
  /** `qb.exposure.seconds` now: how long a Taker watches before it counts. */
  exposureSeconds: number | null
  problems: Problem[]
}

type Row = Record<string, unknown>
const num = (value: unknown): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}
const numOrNull = (value: unknown): number | null => (value == null || value === '' ? null : num(value))
const str = (value: unknown): string | null => (value == null || value === '' ? null : String(value))

function toVideoOutput(out: Row): VideoSaveOutput {
  const video = out.video as Row | null | undefined
  return {
    publicationId: String(out.publicationId),
    status: (out.status as PublicationStatus) ?? 'DRAFT',
    revision: num(out.revision),
    editedAt: String(out.editedAt ?? ''),
    video: video?.url ? { url: String(video.url), durationSec: numOrNull(video.durationSec),
      vertical: video.vertical == null ? null : video.vertical === true, assetId: str(video.assetId) } : null,
    languages: (Array.isArray(out.languages) ? out.languages : [])
      .filter((l): l is ContentLanguage => (CONTENT_LANGUAGES as readonly unknown[]).includes(l)),
    exposureSeconds: numOrNull(out.exposureSeconds),
    problems: ((out.problems as Row[] | undefined) ?? []).map((p) => ({ field: (p.field as string | null) ?? null,
      code: String(p.code ?? ''), message: String(p.message ?? ''),
      params: (p.params as Record<string, unknown> | null) ?? null })),
  }
}

export const saveVideoPublication = async (input: VideoSaveInput): Promise<VideoSaveOutput> =>
  toVideoOutput(await runProcess<Row>(VIDEO_PROCESS.save, { ...input }))

/** A stored video draft's problems, as its save gives them, writing nothing (`QB_PUBLICATION_CHECK`). */
export const checkVideoPublication = async (publicationId: string): Promise<VideoSaveOutput> =>
  toVideoOutput(await runProcess<Row>('QB_PUBLICATION_CHECK', { publicationId }))

/** The Sponsor ends a running or paused video publication; what was not watched comes back within a day. */
export const endPublication = (publicationId: string) =>
  runProcess<PublicationOutput>(VIDEO_PROCESS.end, { publicationId })

/** `qb.sponsor.video-publication`: a submitted video publication's people and money. */
export interface VideoFigures {
  viewsPlanned: number
  views: number
  billable: number
  remaining: number
  endAt: string | null
  openEnded: boolean
  status: PublicationStatus
  endReason: string | null
  endedAt: string | null
  unit: number | null
  atFloor: boolean
  /** With tax: set aside at the submission (and each top-up), charged so far, given back. */
  frozen: number
  charged: number
  released: number
  releasedAt: string | null
  questionsQuizId: string | null
  /** False for a reader without `qb.sponsor.finance.read`: the people are known, the amounts are not shown. */
  amounts: boolean
}

/** The permission of the templates that tell a publication's money. */
export const FINANCE_READ = 'qb.sponsor.finance.read'

export const videoFiguresQuery = (publicationId: string) => ['qb', 'video-publication', publicationId] as const

export async function readVideoFigures(publicationId: string): Promise<VideoFigures | null> {
  const page = await runQuery<Row>(VIDEO_TEMPLATE.figures, { params: { publicationId }, limit: 1 })
  const row = page.items[0]
  if (!row) return null
  return {
    viewsPlanned: num(row.viewsPlanned), views: num(row.views), billable: num(row.billable),
    remaining: num(row.remaining), endAt: str(row.endAt), openEnded: row.openEnded === true,
    status: (row.status as PublicationStatus) ?? 'LIVE', endReason: str(row.endReason), endedAt: str(row.endedAt),
    unit: numOrNull(row.unit), atFloor: row.atFloor === true, frozen: num(row.frozen), charged: num(row.charged),
    released: num(row.released), releasedAt: str(row.releasedAt), questionsQuizId: str(row.questionsQuizId),
    amounts: true,
  }
}

/**
 * The same figures for a reader who may not read the money (a staff member without `qb.sponsor.finance.read`): the
 * publication as the page already holds it and the Takers who watched from the list's row of it; no amount at all.
 */
export async function readVideoPeople(publication: Publication): Promise<VideoFigures> {
  const page = await runQuery<Row>(PUBLISHING_TEMPLATE.publications, {
    filters: [{ field: 'publicationId', op: 'eq', value: publication.publicationId }], limit: 1 })
  const planned = num(publication.viewsPlanned)
  const views = num(page.items[0]?.views)
  const openEnded = !publication.endAt || (!!publication.startAt
    && new Date(publication.endAt).getTime() - new Date(publication.startAt).getTime() === 366 * 86_400_000)
  return {
    viewsPlanned: planned, views, billable: Math.min(views, planned), remaining: Math.max(planned - views, 0),
    endAt: openEnded ? null : publication.endAt, openEnded, status: publication.status,
    endReason: publication.endReason, endedAt: publication.endedAt, unit: null, atFloor: false, frozen: 0, charged: 0,
    released: 0, releasedAt: null, questionsQuizId: publication.questionsQuizId ?? null, amounts: false,
  }
}

/** A row of `qb.sponsor.video-views-daily`: the Takers who watched on a day (the newest first). */
export interface DailyViews {
  /** `YYYY-MM-DD`, a day of the platform's zone. */
  day: string
  views: number
  /** The day is today in that zone. */
  today: boolean
}

/** How many days the page lists (board V4). */
export const DAILY_ROWS = 7

/**
 * The newest days, the page's time now telling the server which one is today. A day nobody watched has no row of the
 * server's: the days between two that have one are filled in with 0, so the list reads day after day.
 */
export async function readDailyViews(publicationId: string, at: string, limit = DAILY_ROWS): Promise<DailyViews[]> {
  const page = await runQuery<Row>(VIDEO_TEMPLATE.daily, { params: { publicationId, at }, limit })
  return fillDays(page.items.map((row) => ({ day: String(row.day).slice(0, 10), views: num(row.views),
    today: row.today === true })), limit)
}

/** The rows, newest first, with the days between them that have none, cut to `limit`. */
export function fillDays(rows: DailyViews[], limit = DAILY_ROWS): DailyViews[] {
  const filled: DailyViews[] = []
  for (const row of rows) {
    const last = filled[filled.length - 1]
    if (last) {
      // Calendar days, counted in UTC so that no zone's clock change adds or drops one.
      let day = Date.parse(`${last.day}T00:00:00Z`) - 86_400_000
      const until = Date.parse(`${row.day}T00:00:00Z`)
      while (day > until && filled.length < limit) {
        filled.push({ day: new Date(day).toISOString().slice(0, 10), views: 0, today: false })
        day -= 86_400_000
      }
    }
    if (filled.length >= limit) break
    filled.push(row)
  }
  return filled
}

/** `QB_VIDEO_VIEWS_TOP_UP_QUOTE`'s answer: what booking more Takers sets aside, and whether the account holds it. */
export interface TopUpQuote {
  unit: number
  additional: number
  amount: number
  tax: number
  total: number
  available: number
  shortfall: number
}

export async function quoteViewsTopUp(publicationId: string, additional: number): Promise<TopUpQuote> {
  const out = await runProcess<Row>(VIDEO_PROCESS.topUpQuote, { publicationId, additional })
  return { unit: num(out.unit), additional: num(out.additional), amount: num(out.amount), tax: num(out.tax),
    total: num(out.total), available: num(out.available), shortfall: num(out.shortfall) }
}

/** Books more Takers, from the count the page saw (the server refuses when it changed meanwhile). */
export const topUpViews = (publicationId: string, viewsPlanned: number, additional: number) =>
  runProcess<{ publicationId: string; viewsPlanned: number; added: number; revision: number }>(VIDEO_PROCESS.topUp,
    { publicationId, viewsPlanned, additional })

/** 「给这条视频加上题目」: a quiz (or survey) draft with this video as its material and its titles and lines. */
export const addQuestions = (publicationId: string, title: string, kind: QuizKind) =>
  runProcess<{ quizId: string; created: boolean }>(VIDEO_PROCESS.addQuestions, { publicationId, title, kind })

/** A video's length as the lists write it (`0:48`, `12:05`). */
export function clock(seconds: number | null | undefined): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return null
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
