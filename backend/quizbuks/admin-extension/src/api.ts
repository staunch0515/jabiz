import { api, ApiError, runProcess, runQuery, unwrap, type Filter } from '@jabiz/admin'
import { APPROVAL_PROCESS, DATASET, PAGE_LIMIT, SPONSOR_KIND, TEMPLATE, TRANSLATION_CHECK_PROCESS } from './ids'
import { parseSnapshot, type Snapshot } from './snapshot'

/*
 * What the review and user pages read, typed by hand after the entities and templates of backend/quizbuks (QuizBuks
 * has no endpoints of its own, so there are no generated types; docs/quizbuks/plans/Q9a-admin-extension.md).
 * Everything is read only: the one decision the pages take is the platform's APPROVAL_DECIDE.
 */

type Row = Record<string, unknown>

const str = (value: unknown): string | null => (value == null || value === '' ? null : String(value))
const num = (value: unknown): number | null => {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}
/** Amounts stay text: the server's decimals, formatted by `formatAmount`. */
const amount = (value: unknown): string | null => (value == null || value === '' ? null : String(value))
const bool = (value: unknown): boolean => value === true || value === 'true'
/** A multilingual text (`{language: text}`, the platform's I18nText, such as a country's name); null when there is none. */
const texts = (value: unknown): Record<string, string> | null => {
  if (value == null || typeof value !== 'object') return null
  const entries = Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
  return entries.length > 0 ? Object.fromEntries(entries) : null
}

/** The most rows the pages ask for at once (the platform's page limit). */
export const PAGE = PAGE_LIMIT

/** A sort of a template's rows: one of the fields its `list.sorts` declares. */
export type SortSpec = { field: string; asc: boolean }

/** One page of a list; `total` when the server counted all rows. */
export interface Page<Row> {
  items: Row[]
  total?: number
}

/** One page of a template's rows, mapped, counting all of them when `count`. */
async function page<T>(template: string, map: (row: Row) => T, options: {
  params?: Record<string, unknown>
  filters?: Filter[]
  sorts?: { field: string; asc: boolean }[]
  offset: number
  limit: number
  count?: boolean
}): Promise<Page<T>> {
  const answer = await runQuery<Row>(template, options)
  return { items: answer.items.map(map), total: answer.total }
}

/** A row of `qb.admin.publications`: the review queue, and a publication's counts and its sponsor's funds. */
export interface PublicationRow {
  publicationId: string
  /** Who published (S0): the kind (SPONSOR, SHOPIFY_SHOP) and the publisher's id in that system. */
  publisherKind: string
  publisherId: string
  name: string
  quizTitle: string | null
  versionLabel: string | null
  status: string
  regions: string | null
  budgetCap: string | null
  maxSpend: string | null
  maxWinners: number | null
  startAt: string | null
  endAt: string | null
  approvalRequestId: string | null
  submittedAt: string | null
  rejectReason: string | null
  /** Q51: a switch to another version in review (its label and request), and since when the row waits for review. */
  pendingVersionLabel: string | null
  pendingRequestId: string | null
  waitingSince: string | null
  /** F-S1b: the Sponsor's operator now (the platform's lists). */
  operatorId?: string | null
  operatorName?: string | null
  /** Q127: a quiz, a survey or an exposure video (a video publication: no quiz, no version, no reward). */
  kind: PublicationKind
  /** Of an exposure video: the Takers planned and those who watched, its video, length and shape, its lead. */
  viewsPlanned: number | null
  views: number | null
  video: string | null
  videoDurationSec: number | null
  videoVertical: boolean
  lead: string | null
  /** A video that gave no end date: its `endAt` is the longest run, never shown as a date. */
  openEnded: boolean
  /** The Sponsor's company as Takers read it (the reader's language, else as written). */
  sponsorCompany: string | null
}

/** Q127: what a publication is, as the Sponsors', administrators' and operators' pages name it. */
export type PublicationKind = 'QUIZ' | 'SURVEY' | 'VIDEO'
export const PUBLICATION_KINDS: readonly PublicationKind[] = ['QUIZ', 'SURVEY', 'VIDEO']
export const VIDEO_KIND: PublicationKind = 'VIDEO'
const kindOf = (value: unknown): PublicationKind =>
  (value === 'VIDEO' || value === 'SURVEY' ? value : 'QUIZ')

export function toPublicationRow(row: Row): PublicationRow {
  return {
    publicationId: String(row.publicationId),
    publisherKind: String(row.publisherKind ?? SPONSOR_KIND),
    publisherId: String(row.publisherId ?? ''),
    name: String(row.name ?? ''),
    quizTitle: str(row.quizTitle),
    versionLabel: str(row.versionLabel),
    status: String(row.status ?? ''),
    regions: str(row.regions),
    budgetCap: amount(row.budgetCap),
    maxSpend: amount(row.maxSpend),
    maxWinners: num(row.maxWinners),
    startAt: str(row.startAt),
    endAt: str(row.endAt),
    approvalRequestId: str(row.approvalRequestId),
    submittedAt: str(row.submittedAt),
    rejectReason: str(row.rejectReason),
    pendingVersionLabel: str(row.pendingVersionLabel),
    pendingRequestId: str(row.pendingRequestId),
    waitingSince: str(row.waitingSince),
    operatorId: str(row.operatorId),
    operatorName: str(row.operatorName),
    kind: kindOf(row.kind),
    viewsPlanned: num(row.viewsPlanned),
    views: num(row.views),
    video: str(row.video),
    videoDurationSec: num(row.videoDurationSec),
    videoVertical: bool(row.videoVertical),
    lead: str(row.lead),
    openEnded: bool(row.openEnded),
    sponsorCompany: str(row.sponsorCompany),
  }
}

/**
 * A page of the publications waiting for review, the longest waiting first, with their count: those submitted and
 * those running that asked to switch their version (Q51).
 */
export const readPendingPublications = (offset: number, limit: number, sorts?: SortSpec[], more?: Filter[]) =>
  page(TEMPLATE.publications, toPublicationRow, {
    params: { inReview: true },
    filters: more,
    sorts: sorts ?? [{ field: 'waitingSince', asc: true }],
    offset,
    limit,
    count: true,
  })

/** One publication's row of the queue template (its counts and its sponsor's funds); null when there is none. */
export async function readPublicationRow(publicationId: string): Promise<PublicationRow | null> {
  const answer = await runQuery<Row>(TEMPLATE.publications, {
    filters: [{ field: 'publicationId', op: 'eq', value: publicationId }],
    limit: 1,
  })
  return answer.items[0] ? toPublicationRow(answer.items[0]) : null
}

/** A publication's sponsor's funds (`qb.admin.publication-funds`, finance only). */
export interface PublicationFunds {
  fundsShort: boolean
  pendingCount: number
  pendingAmount: string | null
}

export async function readPublicationFunds(publicationId: string): Promise<PublicationFunds | null> {
  const answer = await runQuery<Row>(TEMPLATE.publicationFunds, {
    filters: [{ field: 'publicationId', op: 'eq', value: publicationId }], limit: 1 })
  const row = answer.items[0]
  if (!row) return null
  return { fundsShort: bool(row.fundsShort), pendingCount: num(row.pendingCount) ?? 0,
    pendingAmount: amount(row.pendingAmount) }
}

/** A row of `qb.admin.sponsors`. */
export interface SponsorRow {
  onboardingId: string
  userId: string
  company: string | null
  contactName: string | null
  email: string | null
  reviewStatus: string
  submittedAt: string | null
  approvalRequestId: string | null
  /** Q119k: waiting with a change of profile (approved already), not an application. */
  change?: boolean
  /** Since when they wait: the change's submission, else the application's. */
  waitingSince?: string | null
  /** F-S1b: the Sponsor's operator now (the platform's lists). */
  operatorId?: string | null
  operatorName?: string | null
}

/** A page of the sponsor applications waiting for review, the longest waiting first, with their count. */
export const readPendingSponsors = (offset: number, limit: number, sorts?: SortSpec[], more?: Filter[]) =>
  page(TEMPLATE.sponsors, (row): SponsorRow => ({
    onboardingId: String(row.onboardingId),
    userId: String(row.userId ?? ''),
    company: str(row.company),
    contactName: str(row.contactName),
    email: str(row.email),
    reviewStatus: String(row.reviewStatus ?? ''),
    submittedAt: str(row.submittedAt),
    approvalRequestId: str(row.approvalRequestId),
    operatorId: str(row.operatorId),
    operatorName: str(row.operatorName),
    change: row.reviewStatus === 'APPROVED' && row.changeStatus === 'PENDING',
    waitingSince: str(row.waitingSince),
  }), {
    // Q119k: applications and approved sponsors' changes of profile, the longest waiting first.
    params: { waiting: true },
    filters: more ?? [],
    sorts: sorts ?? [{ field: 'waitingSince', asc: true }],
    offset,
    limit,
    count: true,
  })

/** One instance of an administrators' dataset; null when there is none (404). */
async function readEntity(dataset: string, id: string): Promise<Row | null> {
  try {
    const instance = await unwrap(api.GET('/api/datasets/{resourceId}/entities/{id}', {
      params: { path: { resourceId: dataset, id } },
    }))
    return (instance.attributes ?? null) as Row | null
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}

/** The rows of an administrators' dataset that match, in the dataset's order (at most {@link PAGE}). */
async function readRows(dataset: string, filters: Filter[]): Promise<Row[]> {
  const answer = await unwrap(api.POST('/api/datasets/{resourceId}/query', {
    params: { path: { resourceId: dataset } },
    body: { offset: 0, limit: PAGE, filters },
  }))
  return (answer.items ?? []).map((item) => (item.attributes ?? {}) as Row)
}

/** A publication as it was submitted (frozen from then on), with the facts of its review. */
export interface Publication {
  publicationId: string
  /** Who published (S0): the kind (SPONSOR, SHOPIFY_SHOP) and the publisher's id in that system. */
  publisherKind: string
  publisherId: string
  /** Its quiz: a publication of a quiz taken down goes to a person's review (Q10b, M-d). */
  quizId: string | null
  versionId: string | null
  versionLabel: string | null
  name: string
  /** Q64: the publication's own cover (reviewed with it); none shows the version's cover. */
  cover: string | null
  /** Q98b: its own cover in languages it offers besides its base (reviewed with it). */
  covers: Record<string, string>
  regions: string[]
  /** IP-REGION: the address (IP) must be in the regions too. */
  regionsByAddress?: boolean
  /** Q25: everybody in the regions (PUBLIC) or the invitation list only (INVITED). */
  audience: string
  startAt: string | null
  endAt: string | null
  timeLimitSec: number | null
  passScore: number | null
  /** Q81: the questions drawn per taker; null asks all of the version's. */
  pickCount: number | null
  /** F-S7: drawn by difficulty, how many of each (pickCount is their sum); null: not by difficulty. */
  pickByDifficulty: Partial<Record<'EASY' | 'MEDIUM' | 'HARD', number>> | null
  fullScore: number | null
  budgetCap: string | null
  maxReward: string | null
  maxSpend: string | null
  maxWinners: number | null
  status: string
  approvalRequestId: string | null
  submittedAt: string | null
  rejectReason: string | null
  /** Q10b: who paused it (SPONSOR or ADMIN) and the reason an administrator gave. */
  pausedBy: string | null
  adminReason: string | null
  /** Q48a: the operator whose member took it down; null when headquarters did, or nobody. */
  takedownOperatorId: string | null
  /** Q51: a switch of the running publication to another version, in review: that version and its request. */
  pendingVersionId: string | null
  pendingVersionLabel: string | null
  pendingRequestId: string | null
  pendingSince: string | null
  /**
   * Q73b: the languages it offers, the main one first (none: its version's base only), and its own texts: in the base
   * (`texts`) and translated into each other language offered (`translations`, by language and field).
   */
  languages: string[]
  texts: Partial<Record<PublicationTextField, string>>
  translations: Record<string, Partial<Record<PublicationTextField, string>>>
  /**
   * Q127: an exposure video (a video publication) has no quiz, version, tiers or reward: one video copied from the
   * Sponsor's library, a title (its name) and a line under it per language, and the Takers it plans to reach. The
   * amount of the exposure fee for each Taker is frozen at its submission (none: it pays no exposure fee).
   */
  video: boolean
  videoUrl: string | null
  videoDurationSec: number | null
  videoVertical: boolean
  viewsPlanned: number | null
  exposureUnit: string | null
}

/** Q73b: the publication's own texts that are translated (`PublicationLanguages.FIELDS`). */
export type PublicationTextField = 'name' | 'lead' | 'redeemDescription' | 'digitalDescription' | 'referralDescription'
export const PUBLICATION_TEXT_FIELDS: readonly PublicationTextField[] = ['name', 'lead', 'redeemDescription',
  'digitalDescription', 'referralDescription']

/** The stored translations (`{lang: {field: {text, hash}}}`): their texts. */
export function publicationTranslations(value: unknown): Record<string, Partial<Record<PublicationTextField, string>>> {
  if (value == null || value === '') return {}
  try {
    const parsed = JSON.parse(String(value)) as Record<string, Record<string, { text?: unknown }>>
    const out: Record<string, Partial<Record<PublicationTextField, string>>> = {}
    for (const [language, fields] of Object.entries(parsed ?? {})) {
      const texts: Partial<Record<PublicationTextField, string>> = {}
      for (const field of PUBLICATION_TEXT_FIELDS) {
        const text = fields?.[field]?.text
        if (typeof text === 'string' && text !== '') texts[field] = text
      }
      out[language] = texts
    }
    return out
  } catch {
    return {}
  }
}

/** The referral offer's description (`ReferralPolicy` JSON); none when there is no offer. */
function referralDescription(value: unknown): string | null {
  if (value == null || value === '') return null
  try {
    const parsed = JSON.parse(String(value)) as { description?: unknown }
    return typeof parsed?.description === 'string' && parsed.description !== '' ? parsed.description : null
  } catch {
    return null
  }
}

/** F-S7: a stored draw by difficulty (`{"EASY":2,...}`); null when none or unreadable. */
export function quotasOf(value: unknown): Partial<Record<'EASY' | 'MEDIUM' | 'HARD', number>> | null {
  if (typeof value !== 'string' || !value) return null
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>
    const quotas: Partial<Record<'EASY' | 'MEDIUM' | 'HARD', number>> = {}
    for (const level of ['EASY', 'MEDIUM', 'HARD'] as const) {
      const n = Number(parsed[level])
      if (Number.isInteger(n) && n > 0) quotas[level] = n
    }
    return Object.keys(quotas).length ? quotas : null
  } catch {
    return null
  }
}

export async function readPublication(publicationId: string): Promise<Publication | null> {
  const row = await readEntity(DATASET.publication, publicationId)
  if (!row) return null
  return {
    publicationId: String(row.publicationId ?? publicationId),
    publisherKind: String(row.publisherKind ?? SPONSOR_KIND),
    publisherId: String(row.publisherId ?? ''),
    quizId: str(row.quizId),
    versionId: str(row.versionId),
    versionLabel: str(row.versionLabel),
    name: String(row.name ?? ''),
    cover: str(row.cover),
    covers: Object.fromEntries((['ja', 'zh', 'en'] as const)
      .map((language) => [language, str(row[`cover${language[0].toUpperCase()}${language[1]}`])] as const)
      .filter((entry): entry is readonly ['ja' | 'zh' | 'en', string] => entry[1] !== null)),
    regions: (str(row.regions) ?? '').split(',').map((r) => r.trim()).filter(Boolean),
    regionsByAddress: row.regionsByAddress === true || row.regionsByAddress === 'true',
    audience: str(row.audience) ?? 'PUBLIC',
    startAt: str(row.startAt),
    endAt: str(row.endAt),
    timeLimitSec: num(row.timeLimitSec),
    passScore: num(row.passScore),
    pickCount: num(row.pickCount),
    pickByDifficulty: quotasOf(row.pickByDifficulty),
    fullScore: num(row.fullScore),
    budgetCap: amount(row.budgetCap),
    maxReward: amount(row.maxReward),
    maxSpend: amount(row.maxSpend),
    maxWinners: num(row.maxWinners),
    status: String(row.status ?? ''),
    approvalRequestId: str(row.approvalRequestId),
    submittedAt: str(row.submittedAt),
    rejectReason: str(row.rejectReason),
    pausedBy: str(row.pausedBy),
    adminReason: str(row.adminReason),
    takedownOperatorId: str(row.takedownOperatorId),
    pendingVersionId: str(row.pendingVersionId),
    pendingVersionLabel: str(row.pendingVersionLabel),
    pendingRequestId: str(row.pendingRequestId),
    pendingSince: str(row.pendingSince),
    languages: (str(row.languages) ?? '').split(',').map((l) => l.trim()).filter(Boolean),
    texts: Object.fromEntries(([
      ['name', str(row.name)],
      // Q127: the line under an exposure video's title.
      ['lead', str(row.lead)],
      ['redeemDescription', str(row.redeemDescription)],
      ['digitalDescription', str(row.digitalDescription)],
      ['referralDescription', referralDescription(row.referral)],
    ] as [PublicationTextField, string | null][]).filter(([, text]) => text != null)),
    translations: publicationTranslations(row.translations),
    video: row.form === 'VIDEO',
    videoUrl: str(row.video),
    videoDurationSec: num(row.videoDurationSec),
    videoVertical: bool(row.videoVertical),
    viewsPlanned: num(row.viewsPlanned),
    exposureUnit: amount(row.exposureUnit),
  }
}

/**
 * Q127 F: one exposure video in figures (`qb.admin.video-publication`): the Takers who watched, whether it gave an end,
 * the amount each Taker costs, the operator whose distribution floor that is, and whether its Sponsor pays none.
 */
export interface VideoPublicationFigures {
  viewsPlanned: number | null
  views: number
  remaining: number
  openEnded: boolean
  unit: string | null
  free: boolean
  operatorName: string | null
}

export async function readVideoPublication(publicationId: string): Promise<VideoPublicationFigures | null> {
  const answer = await runQuery<Row>(TEMPLATE.videoPublication, { params: { publicationId }, limit: 1 })
  const row = answer.items[0]
  if (!row) return null
  return { viewsPlanned: num(row.viewsPlanned), views: num(row.views) ?? 0, remaining: num(row.remaining) ?? 0,
    openEnded: bool(row.openEnded), unit: amount(row.unit), free: bool(row.free), operatorName: str(row.operatorName) }
}

/** Q127 F: an exposure video's exposure fee in amounts (`qb.admin.video-publication-fee`, finance only), with tax. */
export interface VideoPublicationFee {
  frozen: string | null
  charged: string | null
  released: string | null
  releasedAt: string | null
}

export async function readVideoPublicationFee(publicationId: string): Promise<VideoPublicationFee | null> {
  const answer = await runQuery<Row>(TEMPLATE.videoPublicationFee, { params: { publicationId }, limit: 1 })
  const row = answer.items[0]
  if (!row) return null
  return { frozen: amount(row.frozen), charged: amount(row.charged), released: amount(row.released),
    releasedAt: str(row.releasedAt) }
}

/**
 * Q127 rule 7: approves one publication's review request, as the platform's `ApprovalPanel` would (`APPROVAL_DECIDE`);
 * the queue runs it for each exposure video ticked, one after another.
 */
export const approveRequest = (requestId: string) =>
  runProcess<{ status: string }>(APPROVAL_PROCESS, { requestId, decision: 'APPROVE' })

/** A publication of the same quiz an administrator took down (`qb.admin.quiz-takedowns`, Q10b review M-d). */
export interface Takedown {
  publicationId: string
  name: string
  status: string
  pausedBy: string | null
  endReason: string | null
  adminReason: string | null
  /** When it was paused or ended. */
  at: string | null
}

export async function readTakedowns(publisherId: string, quizId: string): Promise<Takedown[]> {
  const answer = await runQuery<Row>(TEMPLATE.quizTakedowns, { params: { publisherId, quizId }, limit: 100 })
  return answer.items.map((row) => ({
    publicationId: String(row.publicationId ?? ''),
    name: String(row.name ?? ''),
    status: String(row.status ?? ''),
    pausedBy: str(row.pausedBy),
    endReason: str(row.endReason),
    adminReason: str(row.adminReason),
    at: str(row.endReason === 'ADMIN' ? row.endedAt : row.pausedAt),
  }))
}

export interface Tier {
  seq: number
  fromScore: number
  toScore: number
  reward: string | null
}

/** A publication's reward tiers, in their order. */
export async function readTiers(publicationId: string): Promise<Tier[]> {
  const rows = await readRows(DATASET.tier, [{ field: 'publicationId', op: 'eq', value: publicationId }])
  return rows
    .map((row) => ({ seq: num(row.seq) ?? 0, fromScore: num(row.fromScore) ?? 0, toScore: num(row.toScore) ?? 0,
      reward: amount(row.reward) }))
    .sort((a, b) => a.fromScore - b.fromScore || a.seq - b.seq)
}

/** A version with its whole frozen content; `content` is null when it cannot be read as a snapshot. */
export interface Version {
  versionId: string
  label: string
  title: string
  contentHash: string
  versionedAt: string | null
  content: Snapshot | null
}

export async function readVersion(versionId: string): Promise<Version | null> {
  const row = await readEntity(DATASET.version, versionId)
  if (!row) return null
  let content: Snapshot | null
  try {
    content = parseSnapshot(row.content)
  } catch {
    content = null
  }
  return {
    versionId: String(row.versionId ?? versionId),
    label: String(row.label ?? ''),
    title: String(row.title ?? ''),
    contentHash: String(row.contentHash ?? ''),
    versionedAt: str(row.versionedAt),
    content,
  }
}

/** A sponsor's onboarding: what the review of an application is bound to. */
export interface Sponsor {
  userId: string
  contactName: string | null
  company: string | null
  intro: string | null
  /** Q73c: the introduction in other languages, reviewed with it. */
  introTranslations: Record<string, Record<string, string>>
  /** Three languages, package 2 (boards S33i, S5bi): the company in the other languages, reviewed with it. */
  companyNames?: CompanyNames
  avatar: string | null
  reviewStatus: string
  termsAcceptedAt: string | null
  approvalRequestId: string | null
  submittedAt: string | null
  approvedAt: string | null
  rejectReason: string | null
  /** Q119k (board S33): an approved sponsor's change of name, logo and introduction, waiting or sent back. */
  change?: SponsorChange | null
}

/** Q119k: the proposed values of a change, and where its review stands (`PENDING` or `REJECTED`). */
export interface SponsorChange {
  company: string | null
  intro: string | null
  introTranslations: Record<string, Record<string, string>>
  companyNames?: CompanyNames
  avatar: string | null
  status: string
  requestId: string | null
  submittedAt: string | null
  rejectReason: string | null
}

/** The change a row of the onboarding holds (`change*`), or null when none. */
export function changeOf(row: Record<string, unknown>): SponsorChange | null {
  if (!row.changeStatus) return null
  return {
    company: str(row.changeCompany),
    intro: str(row.changeIntro),
    introTranslations: storedTexts(row.changeIntroTranslations),
    companyNames: storedNames(row.changeCompanyLanguage ?? row.companyLanguage, row.changeCompanyTranslations,
      row.changeCompanyUntranslated),
    avatar: str(row.changeAvatar),
    status: String(row.changeStatus),
    requestId: str(row.changeRequestId),
    submittedAt: str(row.changeSubmittedAt),
    rejectReason: str(row.changeRejectReason),
  }
}

/** A user's onboarding; null when they never applied. */
export async function readSponsor(userId: string): Promise<Sponsor | null> {
  const row = (await readRows(DATASET.sponsor, [{ field: 'userId', op: 'eq', value: userId }]))[0]
  if (!row) return null
  return {
    userId: String(row.userId ?? userId),
    contactName: str(row.contactName),
    company: str(row.company),
    intro: str(row.intro),
    introTranslations: storedTexts(row.introTranslations),
    companyNames: storedNames(row.companyLanguage, row.companyTranslations, row.companyUntranslated),
    avatar: str(row.avatar),
    reviewStatus: String(row.reviewStatus ?? ''),
    termsAcceptedAt: str(row.termsAcceptedAt),
    approvalRequestId: str(row.approvalRequestId),
    submittedAt: str(row.submittedAt),
    approvedAt: str(row.approvedAt),
    rejectReason: str(row.rejectReason),
    change: changeOf(row),
  }
}

/** A user's ban; null when they were never banned. */
export interface Ban {
  banned: boolean
  reason: string | null
  bannedAt: string | null
  bannedBy: string | null
  liftedAt: string | null
  liftedBy: string | null
}

export async function readBan(userId: string): Promise<Ban | null> {
  const row = (await readRows(DATASET.ban, [{ field: 'userId', op: 'eq', value: userId }]))[0]
  if (!row) return null
  return { banned: bool(row.banned), reason: str(row.reason), bannedAt: str(row.bannedAt),
    bannedBy: str(row.bannedBy), liftedAt: str(row.liftedAt), liftedBy: str(row.liftedBy) }
}

/** A row of `qb.admin.users`: the platform's user with their profile, onboarding and ban. */
export interface UserRow {
  userId: string
  userName: string
  email: string | null
  emailVerified: boolean
  enabled: boolean
  displayName: string | null
  countryCode: string | null
  /** The country's name in each language (`QbCountry.name`). */
  countryName: Record<string, string> | null
  city: string | null
  registeredAt: string | null
  sponsorStatus: string | null
  company: string | null
  banned: boolean
}

function toUserRow(row: Row): UserRow {
  return {
    userId: String(row.userId),
    userName: String(row.userName ?? ''),
    email: str(row.email),
    emailVerified: bool(row.emailVerified),
    enabled: bool(row.enabled),
    displayName: str(row.displayName),
    countryCode: str(row.countryCode),
    countryName: texts(row.countryName),
    city: str(row.city),
    registeredAt: str(row.registeredAt),
    sponsorStatus: str(row.sponsorStatus),
    company: str(row.company),
    banned: bool(row.banned),
  }
}

/** One user by key; null when there is none. */
export async function readUser(userId: string): Promise<UserRow | null> {
  const answer = await runQuery<Row>(TEMPLATE.users, { params: { userId }, limit: 1 })
  return answer.items[0] ? toUserRow(answer.items[0]) : null
}

/** One page of users whose user name, address, name or company contains `q` (all users without it). */
export async function searchUsers(q: string, offset: number, limit: number, sorts?: SortSpec[], more?: Filter[]): Promise<UserRow[]> {
  const answer = await runQuery<Row>(TEMPLATE.users, { params: { q: q.trim() || null }, filters: more, sorts, offset, limit })
  return answer.items.map(toUserRow)
}

/** A row of `qb.admin.consents`: one acceptance of a version of the terms or the privacy policy (Q7b). */
export interface ConsentRow {
  consentId: string
  kind: string
  versionNo: number | null
  acceptedAt: string | null
  /** The front end it was given in (`app`, `sponsor`), if known. */
  entry: string | null
  source: string
  effectiveAt: string | null
}

/** A page of the user's acceptances, newest first. */
export const readConsents = (userId: string, offset: number, limit: number, sorts?: SortSpec[]) =>
  page(TEMPLATE.consents, (row): ConsentRow => ({
    consentId: String(row.consentId),
    kind: String(row.kind ?? ''),
    versionNo: num(row.versionNo),
    acceptedAt: str(row.acceptedAt),
    entry: str(row.entry),
    source: String(row.source ?? ''),
    effectiveAt: str(row.effectiveAt),
  }), { params: { userId }, sorts, offset, limit })

/**
 * A row of `qb.admin.certificates` / `qb.operator.certificates` (Q77, F-S5b): a certificate of a lit node or of Q77's
 * certification, with its number (the verify key). The operator's template gives only a node's certificates (and no
 * certification, end or language).
 */
export interface CertificateRow {
  certificateId: string
  userId: string
  /** `NODE` (a lit node's) or `CERTIFICATION` (Q77's). */
  source: string
  /** Whose lighting: `USER` (a Taker) or `SPONSOR`. */
  subjectKind: string
  certification: string
  litId: string | null
  treeId: string | null
  nodeId: string | null
  /** A node's certificate's names by language, as JSON. */
  certificateNames: string | null
  issuerName: string | null
  /** Whether its verify page shows (the holder may turn the link off). */
  shared: boolean
  holderName: string
  heldFrom: string | null
  validUntil: string | null
  verifyKey: string
  language: string
  issuedAt: string | null
  /** When the lighting it came from was revoked. */
  revokedAt: string | null
}

function certificateRow(row: Row): CertificateRow {
  return {
    certificateId: String(row.certificateId),
    userId: String(row.userId ?? ''),
    source: String(row.source ?? 'NODE'),
    subjectKind: String(row.subjectKind ?? 'USER'),
    certification: String(row.certification ?? ''),
    litId: str(row.litId),
    treeId: str(row.treeId),
    nodeId: str(row.nodeId),
    certificateNames: str(row.certificateNames),
    issuerName: str(row.issuerName),
    shared: row.shared !== false,
    holderName: String(row.holderName ?? ''),
    heldFrom: str(row.heldFrom),
    validUntil: str(row.validUntil),
    verifyKey: String(row.verifyKey ?? ''),
    language: String(row.language ?? ''),
    issuedAt: str(row.issuedAt),
    revokedAt: str(row.revokedAt),
  }
}

export const readCertificates = (userId: string, offset: number, limit: number, sorts?: SortSpec[]) =>
  page(TEMPLATE.certificates, certificateRow, { params: { userId }, sorts, offset, limit })

/**
 * F-S5b: the lookup, by holder and/or by certificate number: the platform's reads every certificate
 * (`qb.admin.certificates`), an operator's member those of the maps its operator looks after
 * (`qb.operator.certificates`).
 */
export const readCertificateLookup = (operator: boolean, search: { userId?: string | null; verifyKey?: string | null },
  offset: number, limit: number, sorts?: SortSpec[]) =>
  page(operator ? TEMPLATE.operatorCertificates : TEMPLATE.certificates, certificateRow, {
    params: search.userId ? { userId: search.userId } : {},
    filters: search.verifyKey ? [{ field: 'verifyKey', op: 'eq', value: search.verifyKey }] : undefined,
    sorts, offset, limit,
  })

/** A row of `qb.admin.attempts`. */
export interface AttemptRow {
  attemptId: string
  publicationId: string
  name: string | null
  status: string
  startedAt: string | null
  submittedAt: string | null
  score: number | null
  fullScore: number | null
  passed: boolean
  rewardStatus: string | null
}

/** A page of the user's attempts, newest first (no amounts: those are finance's, {@link readAttemptRewards}). */
export const readAttempts = (userId: string, offset: number, limit: number, sorts?: SortSpec[]) =>
  page(TEMPLATE.attempts, (row): AttemptRow => ({
    attemptId: String(row.attemptId),
    publicationId: String(row.publicationId ?? ''),
    name: str(row.name),
    status: String(row.status ?? ''),
    startedAt: str(row.startedAt),
    submittedAt: str(row.submittedAt),
    score: num(row.score),
    fullScore: num(row.fullScore),
    passed: bool(row.passed),
    rewardStatus: str(row.rewardStatus),
  }), { filters: [{ field: 'userId', op: 'eq', value: userId }], sorts, offset, limit })

/** A row of `qb.admin.attempt-rewards` (finance only): the money of a submitted attempt. */
export interface AttemptRewardRow {
  attemptId: string
  name: string | null
  submittedAt: string | null
  reward: string | null
  fee: string | null
  rewardStatus: string | null
  rewardPaidAt: string | null
}

export const readAttemptRewards = (userId: string, offset: number, limit: number, sorts?: SortSpec[]) =>
  page(TEMPLATE.attemptRewards, (row): AttemptRewardRow => ({
    attemptId: String(row.attemptId),
    name: str(row.name),
    submittedAt: str(row.submittedAt),
    reward: amount(row.reward),
    fee: amount(row.fee),
    rewardStatus: str(row.rewardStatus),
    rewardPaidAt: str(row.rewardPaidAt),
  }), { filters: [{ field: 'userId', op: 'eq', value: userId }], sorts, offset, limit })

/** A row of `qb.admin.transfers` (finance only). */
export interface TransferRow {
  transferId: string
  amount: string | null
  fee: string | null
  net: string | null
  status: string
  createdAt: string | null
  sentAt: string | null
  reversedAmount: string | null
}

export const readTransfers = (userId: string, offset: number, limit: number, sorts?: SortSpec[]) =>
  page(TEMPLATE.transfers, (row): TransferRow => ({
    transferId: String(row.transferId),
    amount: amount(row.amount),
    fee: amount(row.fee),
    net: amount(row.net),
    status: String(row.status ?? ''),
    createdAt: str(row.createdAt),
    sentAt: str(row.sentAt),
    reversedAmount: amount(row.reversedAmount),
  }), { filters: [{ field: 'userId', op: 'eq', value: userId }], sorts, offset, limit })

/** A row of `qb.admin.topups` (finance only): a sponsor's top-ups. */
export interface TopUpRow {
  topUpId: string
  amount: string | null
  status: string
  createdAt: string | null
  paidAt: string | null
  refundedAmount: string | null
}

export const readTopUps = (sponsorId: string, offset: number, limit: number, sorts?: SortSpec[]) =>
  page(TEMPLATE.topUps, (row): TopUpRow => ({
    topUpId: String(row.topUpId),
    amount: amount(row.amount),
    status: String(row.status ?? ''),
    createdAt: str(row.createdAt),
    paidAt: str(row.paidAt),
    refundedAmount: amount(row.refundedAmount),
  }), { filters: [{ field: 'sponsorId', op: 'eq', value: sponsorId }], sorts, offset, limit })

/** The user's payout account (finance only); only the last four characters of Stripe's account are shown. */
export interface PayoutAccount {
  /** Stripe's account (only compared, never shown: the last four characters are). */
  accountId: string | null
  status: string
  payoutsEnabled: boolean
  accountLast4: string | null
  country: string | null
  createdAt: string | null
}

export async function readPayoutAccount(userId: string): Promise<PayoutAccount | null> {
  const answer = await runQuery<Row>(TEMPLATE.payoutAccounts, {
    filters: [{ field: 'userId', op: 'eq', value: userId }], limit: 1 })
  const row = answer.items[0]
  if (!row) return null
  const account = str(row.externalAccountId)
  return {
    accountId: account,
    status: String(row.status ?? ''),
    payoutsEnabled: bool(row.payoutsEnabled),
    accountLast4: account ? account.slice(-4) : null,
    country: str(row.country),
    createdAt: str(row.createdAt),
  }
}

export interface DictionaryItem {
  code: string
  label: string
}

/** A dictionary's items in the request's language. */
export async function readDictionary(urn: string): Promise<DictionaryItem[]> {
  const items = await unwrap(api.GET('/api/dictionaries/{urn}', { params: { path: { urn } } }))
  return (items ?? []).map((item) => ({ code: String(item.code), label: String(item.label ?? item.code) }))
}

/** The counts of an invited publication's list (`qb.admin.invitation-summary`, Q25): never the addresses. */
export interface InvitationSummary {
  total: number
  added: number
  queued: number
  sent: number
  started: number
  answered: number
}

export async function readInvitationSummary(publicationId: string): Promise<InvitationSummary> {
  const answer = await runQuery<Row>(TEMPLATE.invitationSummary, { params: { publicationId }, limit: 1 })
  const row = answer.items[0] ?? {}
  const count = (value: unknown) => num(value) ?? 0
  return { total: count(row.total), added: count(row.added), queued: count(row.queued), sent: count(row.sent),
    started: count(row.started), answered: count(row.answered) }
}

/** Q73d-2: the AI's verdict on one translated text (its key in the version, or `publication.<field>`). */
export interface CheckVerdict {
  key: string
  consistent: boolean
  note: string
}

/** The latest AI comparison of a publication's translations into one language (`qb.admin.ai-translation-check`). */
export interface TranslationCheck {
  aiJobId: string
  status: string
  verdicts: CheckVerdict[]
  failureCode: string | null
  requestedAt: string
}

function verdictsOf(value: unknown): CheckVerdict[] {
  if (typeof value !== 'string' || !value) return []
  try {
    const document = JSON.parse(value) as { verdicts?: { key?: unknown; consistent?: unknown; note?: unknown }[] }
    return (document.verdicts ?? []).map((v) => ({ key: String(v.key ?? ''), consistent: v.consistent === true,
      note: String(v.note ?? '') })).filter((v) => v.key !== '')
  } catch {
    return []
  }
}

export async function readTranslationCheck(publicationId: string, language: string): Promise<TranslationCheck | null> {
  const page = await runQuery<Record<string, unknown>>(TEMPLATE.translationCheck,
    { params: { publicationId, language }, limit: 1 })
  const row = page.items[0]
  return row ? { aiJobId: String(row.aiJobId), status: String(row.status ?? ''), verdicts: verdictsOf(row.candidates),
    failureCode: str(row.failureCode), requestedAt: String(row.requestedAt ?? '') } : null
}

export const requestTranslationCheck = (publicationId: string, language: string) =>
  runProcess<{ aiJobId: string; status: string }>(TRANSLATION_CHECK_PROCESS, { publicationId, language })

/** Q73c: a sponsor's stored translations (`{language: {field: {text, hash}}}`): their texts by language and field. */
/**
 * Three languages, package 2: a Sponsor's company in the other languages, as stored (`{language: {company: {text,
 * hash, origin, confirmed}}}`); a row the AI wrote and the Sponsor did not tick is marked `ai`.
 */
export interface CompanyNames {
  /** The language of the name the Sponsor wrote; null on an onboarding of before (its main language). */
  language: string | null
  rows: { language: string; text: string; ai: boolean }[]
  /** "名字不翻译": every language shows the name as written. */
  untranslated: boolean
}

export function storedNames(language: unknown, value: unknown, untranslated: unknown): CompanyNames {
  const rows: CompanyNames['rows'] = []
  if (value != null && value !== '') {
    try {
      const parsed = JSON.parse(String(value)) as Record<string, { company?: { text?: unknown; origin?: unknown;
        confirmed?: unknown } }>
      for (const lang of ['ja', 'zh', 'en']) {
        const entry = parsed?.[lang]?.company
        if (typeof entry?.text === 'string') {
          rows.push({ language: lang, text: entry.text, ai: entry.origin === 'AI' && entry.confirmed !== true })
        }
      }
    } catch {
      // Unreadable: shown as no other languages.
    }
  }
  return { language: language == null || language === '' ? null : String(language), rows,
    untranslated: untranslated === true || untranslated === 'true' }
}

export function storedTexts(value: unknown): Record<string, Record<string, string>> {
  if (value == null || value === '') return {}
  try {
    const parsed = JSON.parse(String(value)) as Record<string, Record<string, { text?: unknown }>>
    const out: Record<string, Record<string, string>> = {}
    for (const [language, fields] of Object.entries(parsed ?? {})) {
      out[language] = {}
      for (const [field, entry] of Object.entries(fields ?? {})) {
        if (typeof entry?.text === 'string') out[language][field] = entry.text
      }
    }
    return out
  } catch {
    return {}
  }
}

/** Q73e-1: one answer language's figures of a publication (`qb.admin.publication-languages`). */
export interface LanguageFigures {
  language: string
  starts: number
  completions: number
  passRate: number | null
  averageScore: number | null
  minGroup: number
}

export async function readPublicationLanguages(publicationId: string): Promise<LanguageFigures[]> {
  const page = await runQuery<Record<string, unknown>>(TEMPLATE.publicationLanguages,
    { params: { publicationId }, limit: 10 })
  return page.items.map((row) => ({
    language: String(row.language ?? ''),
    starts: Number(row.starts) || 0,
    completions: Number(row.completions) || 0,
    passRate: row.passRate == null ? null : Number(row.passRate),
    averageScore: row.averageScore == null ? null : Number(row.averageScore),
    minGroup: Number(row.minGroup) || 0,
  }))
}
