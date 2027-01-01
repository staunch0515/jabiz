import type { I18nText } from './legal'
import { runProcess, runQuery, type Filter, type QueryPage } from '@jabiz/client'
import { FEED_SORTS, type FeedSort } from './feedSort'
import { trustedPlayer } from './video'
import { PLAY } from './ids'
import { i18nTextOf } from './text'

/** A text of the template as an I18n text (qb/text.ts), here for the pages that import it from here. */
export { i18nTextOf } from './text'

/*
 * Answering as the app calls it (docs/quizbuks/plans/QP-pages.md, QP2), typed by hand after the Java records and
 * templates of backend/quizbuks (`play.AttemptProcesses`, `play.AttemptFinishing`, `queries/qb/app/*.sql`), as
 * `api.ts` is for the accounts. The end-to-end test play.spec runs every call against the server.
 *
 * The templates answer numbers as JSON numbers or as decimal text (numeric columns); the readers below turn both
 * into numbers, and amounts stay as the server sent them for `formatKudos`.
 */

/** A number of a template's row (numeric columns may come as text); 0 when there is none. */
export function numberOf(value: unknown): number {
  const n = Number(value)
  return value === null || value === undefined || !Number.isFinite(n) ? 0 : n
}

function textOrNull(value: unknown): string | null {
  return value === null || value === undefined || value === '' ? null : String(value)
}

/**
 * A scored quiz or a survey (docs/quizbuks/plans/Q12-survey.md): a survey's questions have no correct options, every
 * one must be answered to submit, and a complete response earns the one reward.
 */
export type QuizKind = 'QUIZ' | 'SURVEY'

/** The kind a template or process gave; a scored quiz unless it says survey. */
export function kindOf(value: unknown): QuizKind {
  return value === 'SURVEY' ? 'SURVEY' : 'QUIZ'
}

/**
 * Q127: what a publication is: a scored quiz, a survey, or a video alone (a title, an optional line and one video; no
 * questions, no score, no reward). The answering's types keep `QuizKind`: a video is never answered.
 */
export type PublicationKind = QuizKind | 'VIDEO'

/** The kind a card or a publication's template gave (Q127 §2); a scored quiz unless it says otherwise. */
/** Q127: the feed's filter that keeps what is answered (a video is watched, not answered). */
export const ANSWERED_KINDS: Filter = { field: 'kind', op: 'in', values: ['QUIZ', 'SURVEY'] }

export function publicationKindOf(value: unknown): PublicationKind {
  return value === 'VIDEO' ? 'VIDEO' : kindOf(value)
}

/** How a survey's question is answered: exactly one option, or at least one. Null for a scored question. */
export type Selection = 'SINGLE' | 'MULTIPLE'

// ---- the feed (qb.app.feed) -------------------------------------------------------------------------------------

/**
 * `publishing.RewardMethod` (Q22): Kudos paid by QuizBuks, cash from the sponsor, a prize at the sponsor's place, or
 * (Q33) a digital prize: a code, a voucher number or a link the winner gets without going anywhere.
 */
export type RewardMethod = 'PLATFORM' | 'SPONSOR_CASH' | 'OFFLINE_REDEEM' | 'DIGITAL_PRIZE'
export const REWARD_METHODS: readonly RewardMethod[] = ['PLATFORM', 'SPONSOR_CASH', 'OFFLINE_REDEEM', 'DIGITAL_PRIZE']

/**
 * `publishing.DigitalDelivery` (Q33): how a digital prize reaches the winner: one code each from a pool the sponsor
 * loaded, one shared code or link for everyone, or sent by the sponsor by hand within some days.
 */
export type DigitalDelivery = 'POOL' | 'SHARED' | 'SPONSOR_SENT'
export const digitalDeliveryOf = (value: unknown): DigitalDelivery | null =>
  value === 'POOL' || value === 'SHARED' || value === 'SPONSOR_SENT' ? value : null
export const methodOf = (value: unknown): RewardMethod =>
  (REWARD_METHODS as readonly string[]).includes(String(value)) ? (value as RewardMethod) : 'PLATFORM'

/** A card of the feed: a publication the caller can answer now. */
export interface FeedCard {
  publicationId: string
  name: string
  quizTitle: string
  /**
   * Q113b-1: the beginning of the quiz's introduction as plain text (the card's, frozen with it: `IntroLeads`), in the
   * language shown; none without one, and on a preview's card.
   */
  introLead?: string | null
  /** A file of the policy `qb.content.image`. */
  cover: string | null
  /** Q19: the player of the video watching which is enough to answer (one of `qb/video.ts`), else null. */
  video: string | null
  /** Q75: whether that video must be watched before starting (D-Q75-4), and how long it is (seconds; null unknown). */
  watchRequired?: boolean
  videoDurationSec?: number | null
  /** F-S10: that video is vertical (a YouTube Shorts link, or marked so): the home's shelf of shorts shows it. */
  videoVertical?: boolean
  /**
   * F-S8: what of the card a taker can block besides the publication and its sponsor: the quiz it froze, and the
   * provider of the shared video it froze with the provider's company (none without a shared video).
   */
  quizId?: string | null
  videoProviderId?: string | null
  videoProviderName?: string | null
  /**
   * F-S13: its video is another's shared video (the provider is not the publisher): its exposures count, in the
   * vertical mode when vertical (where it stands as a push), on the start page otherwise.
   */
  exposed?: boolean
  /**
   * F-S13: a push's turn (its publisher's n-th push) and its place in the turn, as the server numbers them by the
   * publisher's id (which the App never gets); only on the vertical mode's pushes.
   */
  pushTurn?: number | null
  pushRank?: number | null
  /** Q127: a video alone has no reward, no questions and no attempt (`my*` are empty on it). */
  kind: PublicationKind
  /** Q127: when the caller watched this video publication (listed only with `includeAnswered`); null otherwise. */
  viewedAt?: string | null
  /** The language the quiz is written in (Q59a); a preview's card has none. */
  language?: string | null
  /** Q73b: the language the card is shown in (the first of the taker's it offers); Q113c starts an attempt in it. */
  displayLanguage?: string | null
  /** The highest reward, in Kudos. */
  maxReward: unknown
  /** How the reward reaches the taker (Q22). */
  rewardMethod: RewardMethod
  /** Q33: how a digital prize is delivered and what it is; null for the other methods. */
  digitalDelivery: DigitalDelivery | null
  digitalDescription: string | null
  /**
   * Q121a (①): what an offline prize is, in the language shown (null for the other methods); the card names the prize
   * by its first sentence.
   */
  redeemDescription?: string | null
  /** Q123e: the prize's name, in the language shown (none on publications from before it). */
  prizeName?: string | null
  /**
   * Q121a (①): what passing lights: the bound node when the caller has not lit it (1, else null), and the achievement
   * it grants (its certificate's name).
   */
  gainNodes?: number | null
  gainAchievement?: string | null
  completions: number
  /** 2026-12-15 (one-source audit §2.1): the Takers who passed it, the one number shown (「N 人合格」). */
  passes: number
  sponsorName: string | null
  sponsorCompany: string | null
  sponsorAvatar: string | null
  sponsorCountry: string | null
  startAt: string
  endAt: string
  timeLimitSec: number
  questionCount: number
  /** Q81: how many of them each taker is given, drawn at random; null asks all of them. */
  pickCount: number | null
  /** Q88b: the entry fee in Kudos the start charges (0: none); a preview's card has none. */
  entryFee?: number
  fullScore: number
  /** Q64: the sponsor's published page (its link name); none while it is not published, and on a preview's card. */
  sponsorHandle?: string | null
  /** Q64: the caller's own attempt at it, when they started one: its id, status and deadline. */
  myAttemptId?: string | null
  myStatus?: string | null
  myDeadline?: string | null
  /** Q120d: once answered (not while in progress), the caller's score and whether it passed (the video mode's "Passed 45/50"). */
  myScore?: number | null
  myPassed?: boolean | null
  /** Q120d: what the caller's answered attempt earned (the video mode's "You got 45 Kudos"); null before. */
  myReward?: number | null
  /** Q119d: with `prompts`, the Sponsor's custom items the taker has not answered that the publication asks for. */
  promptKeys?: string[]
  /** Q119d: with `customKeys`, every custom item among the publication's conditions. */
  customKeys?: string[]
}

export { DEFAULT_FEED_SORT, FEED_SORTS, feedSortOf, type FeedSort } from './feedSort'

export interface FeedRequest {
  /** The client's now (the template's `at`). */
  at: string
  /** The taker's country; without one only publications aimed at GLOBAL. */
  country: string | null
  q?: string
  /** Only publications whose reward comes this way (Q22); all when absent. */
  method?: RewardMethod | null
  /** Also the publications the taker answered (Q34); left out when absent. */
  includeAnswered?: boolean
  /** Q59a: only publications in these languages; all when absent. */
  languages?: readonly string[]
  /** F-S11: the browser's address is in mainland China (`useMainlandChina`): publications it cannot answer are left out. */
  mainlandChina?: boolean
  /** F-S10: only the publications whose video is vertical (the home's shelf of shorts). */
  shorts?: boolean
  /** F-S13: only the vertical mode's pushes (another's vertical shared video, never opened). */
  push?: boolean
  /**
   * Q119d: instead the publications the taker misses only for not having answered a Sponsor's custom items (the
   * home's line "Answer N questions of …"); each card's `promptKeys` names those items.
   */
  prompts?: boolean
  /** Q119d: also each card's `customKeys` (the page of a Sponsor's questions counts what its answers decide). */
  customKeys?: boolean
  /**
   * Q121c: only the other publications of the Sponsor of this one (the result page's "… still has N going"); the
   * Sponsor's id never reaches the page.
   */
  sameSponsorAs?: string
  /** T4 (㉑b): only the publications of the Sponsor whose page has this handle. */
  sponsor?: string
  sort?: FeedSort
  /** P14 (③b): the soonest to end first, in place of `sort` (not one of the home's choices). */
  endingFirst?: boolean
  filters?: Filter[]
  offset?: number
  limit?: number
  /** Q121c: also the number of all rows (`QueryPage.total`). */
  count?: boolean
}

/** A card of a row of the feed's template. */
export function feedCard(row: Record<string, unknown>): FeedCard {
  return {
    publicationId: String(row.publicationId),
    name: String(row.name ?? ''),
    quizTitle: String(row.quizTitle ?? ''),
    displayLanguage: textOrNull(row.displayLanguage),
    introLead: textOrNull(row.introLead),
    cover: textOrNull(row.cover),
    video: trustedPlayer(textOrNull(row.video)),
    watchRequired: row.watchRequired === true || row.watchRequired === 'true',
    videoDurationSec: row.videoDurationSec == null ? null : numberOf(row.videoDurationSec),
    videoVertical: row.videoVertical === true || row.videoVertical === 'true',
    quizId: textOrNull(row.quizId),
    videoProviderId: textOrNull(row.videoProviderId),
    videoProviderName: textOrNull(row.videoProviderName),
    exposed: row.exposed === true || row.exposed === 'true',
    pushTurn: row.pushTurn == null ? null : numberOf(row.pushTurn),
    pushRank: row.pushRank == null ? null : numberOf(row.pushRank),
    kind: publicationKindOf(row.kind),
    viewedAt: textOrNull(row.viewedAt),
    language: textOrNull(row.language),
    maxReward: row.maxReward,
    rewardMethod: methodOf(row.rewardMethod),
    digitalDelivery: digitalDeliveryOf(row.digitalDelivery),
    digitalDescription: textOrNull(row.digitalDescription),
    redeemDescription: textOrNull(row.redeemDescription),
    prizeName: textOrNull(row.prizeName),
    gainNodes: row.gainNodes == null ? null : numberOf(row.gainNodes),
    gainAchievement: textOrNull(row.gainAchievement),
    completions: numberOf(row.completions),
    passes: numberOf(row.passes),
    sponsorName: textOrNull(row.sponsorName),
    sponsorCompany: textOrNull(row.sponsorCompany),
    sponsorAvatar: textOrNull(row.sponsorAvatar),
    sponsorCountry: textOrNull(row.sponsorCountry),
    startAt: String(row.startAt ?? ''),
    endAt: String(row.endAt ?? ''),
    timeLimitSec: numberOf(row.timeLimitSec),
    questionCount: numberOf(row.questionCount),
    pickCount: row.pickCount == null ? null : numberOf(row.pickCount),
    entryFee: row.entryFee == null ? 0 : numberOf(row.entryFee),
    fullScore: numberOf(row.fullScore),
    sponsorHandle: textOrNull(row.sponsorHandle),
    myAttemptId: textOrNull(row.myAttemptId),
    myStatus: textOrNull(row.myStatus),
    myDeadline: textOrNull(row.myDeadline),
    myScore: row.myScore == null ? null : numberOf(row.myScore),
    myPassed: row.myPassed == null ? null : row.myPassed === true || row.myPassed === 'true',
    myReward: row.myReward == null ? null : numberOf(row.myReward),
    promptKeys: row.promptKeys ? String(row.promptKeys).split(',').filter(Boolean) : [],
    customKeys: row.customKeys ? String(row.customKeys).split(',').filter(Boolean) : [],
  }
}

/** Q64: where a card's start leads: the start page, back to answering, or the result. */
export type CardProgress = 'start' | 'resume' | 'done'

/** The caller's progress on a card at `now`: an attempt in progress and still in time resumes; any other is done. */
export function cardProgress(card: Pick<FeedCard, 'myAttemptId' | 'myStatus' | 'myDeadline'>, now: Date): CardProgress {
  if (!card.myAttemptId) return 'start'
  const inTime = card.myStatus === 'IN_PROGRESS' && !!card.myDeadline && Date.parse(card.myDeadline) > now.getTime()
  return inTime ? 'resume' : 'done'
}

/** One page of the feed (U-10 – U-14). */
export async function readFeed(request: FeedRequest): Promise<QueryPage<FeedCard>> {
  const page = await runQuery<Record<string, unknown>>(PLAY.feed, {
    params: { at: request.at, country: request.country, q: request.q?.trim() || null,
      method: request.method ?? null, includeAnswered: request.includeAnswered ?? false,
      languages: request.languages && request.languages.length > 0 ? request.languages.join(',') : null,
      mainlandChina: request.mainlandChina ?? false, ...(request.shorts ? { shorts: true } : {}),
      ...(request.push ? { push: true } : {}), ...(request.prompts ? { prompts: true } : {}),
      ...(request.customKeys ? { customKeys: true } : {}),
      ...(request.sameSponsorAs ? { sameSponsorAs: request.sameSponsorAs } : {}),
      ...(request.sponsor ? { sponsor: request.sponsor } : {}) },
    filters: request.filters,
    sorts: request.endingFirst ? [{ field: 'endAt', asc: true }]
      : request.sort ? [...FEED_SORTS[request.sort]] : undefined,
    offset: request.offset,
    limit: request.limit,
    ...(request.count ? { count: true } : {}),
  })
  return { ...page, items: page.items.map(feedCard) }
}

/** Q122a: a Sponsor found by the search (board ⑫'s tab "Sponsors"); its published page is `/s/{handle}`. */
export interface SponsorHit {
  /** T3: the Sponsor (found with or without a published page). */
  sponsorId: string
  /** Its published page's handle; null when it has none (its live quizzes are what found it). */
  handle: string | null
  company: string
  avatar: string | null
  /** Its public publications live now (that the caller's region can answer). */
  open: number
}

export interface SponsorSearchRequest {
  at: string
  q: string
  mainlandChina?: boolean
  offset?: number
  limit?: number
  count?: boolean
}

/** Q122a: the Sponsors whose company (or published page) matches the words, the most live publications first. */
export async function searchSponsors(request: SponsorSearchRequest): Promise<QueryPage<SponsorHit>> {
  const page = await runQuery<Record<string, unknown>>(PLAY.searchSponsors, {
    params: { at: request.at, q: request.q.trim(), mainlandChina: request.mainlandChina ?? false },
    offset: request.offset,
    limit: request.limit,
    count: request.count,
  })
  return {
    ...page,
    items: page.items.map((row) => ({
      sponsorId: String(row.sponsorId ?? row.handle),
      handle: textOrNull(row.handle),
      company: String(row.company ?? ''),
      avatar: textOrNull(row.avatar),
      open: numberOf(row.open),
    })),
  }
}

// ---- a publication's page (qb.app.publication, qb.app.publication-tiers) ---------------------------------------

export type MaterialKind = 'ARTICLE' | 'LINK' | 'VIDEO_LINK' | 'PDF' | 'IMAGES' | 'AUDIO'

/** One reference material of the version's snapshot (`QuizSnapshots`): its kind uses one content field. */
export interface Material {
  no: number
  kind: MaterialKind
  title: string | null
  description: string | null
  /** ARTICLE: Markdown. */
  body: string | null
  /** LINK, VIDEO_LINK: opened in a new tab (Q-3). */
  url: string | null
  /** PDF: a file of the policy `qb.content.pdf`. */
  pdf: string | null
  /** AUDIO: a file of the policy `qb.content.audio`. */
  audio: string | null
  images: { no: number; image: string; caption: string | null }[]
  /** VIDEO_LINK (Q19): watching it is enough to answer. */
  watchToAnswer: boolean
  /** Q75: how long the video to watch is, in seconds, as the sponsor gave it (null for other materials). */
  durationSec: number | null
}

/** The materials of the template's column (the snapshot's JSON); none when it cannot be read. */
export function parseMaterials(json: unknown): Material[] {
  if (typeof json !== 'string' || json.trim() === '') return []
  let list: unknown
  try {
    list = JSON.parse(json)
  } catch {
    return []
  }
  if (!Array.isArray(list)) return []
  return list.filter((m): m is Record<string, unknown> => typeof m === 'object' && m !== null).map((m) => ({
    no: numberOf(m.no),
    kind: String(m.kind) as MaterialKind,
    title: textOrNull(m.title),
    description: textOrNull(m.description),
    body: textOrNull(m.body),
    url: textOrNull(m.url),
    pdf: textOrNull(m.pdf),
    audio: textOrNull(m.audio),
    images: (Array.isArray(m.images) ? m.images : [])
      .filter((i): i is Record<string, unknown> => typeof i === 'object' && i !== null && !!i.image)
      .map((i) => ({ no: numberOf(i.no), image: String(i.image), caption: textOrNull(i.caption) })),
    watchToAnswer: m.watchToAnswer === true,
    durationSec: typeof m.durationSec === 'number' ? m.durationSec : null,
  }))
}

/** A publication as a taker sees it, with their own attempt if any. */
export interface PublicationView {
  publicationId: string
  name: string
  quizTitle: string
  cover: string | null
  /** Q75: the card's video must be watched before starting (the start waits for it), and its duration in seconds. */
  watchRequired: boolean
  videoDurationSec: number | null
  /**
   * F-S12: the card's video (one of `qb/video.ts`'s players), else null. A shared video the publication picked is no
   * material: the start page leads with it as the card plays it (`leadVideo`).
   */
  video?: string | null
  /**
   * Whether `video` is the shared video (no material). Otherwise it is the author's language's material, and in another
   * language shown the page leads with that language's own video of it (`leadVideo`). Unknown (an older server): as
   * before, a card video that is no material leads.
   */
  videoShared?: boolean
  /** F-S8: as the feed's card: its quiz, and its shared video's provider and the provider's company. */
  quizId?: string | null
  videoProviderId?: string | null
  videoProviderName?: string | null
  /** F-S13: as the feed's card: another's shared video, whose exposure counts on this page when horizontal. */
  exposed?: boolean
  videoVertical?: boolean
  /**
   * F-S8: the caller's blocks covering it (its publication, quiz, sponsor or video's provider), in that order; empty
   * when not blocked. The page then says so with a way to unblock each; the start is not offered.
   */
  blocks?: PublicationBlock[]
  /** Q127: a video alone is watched in the video mode; it has no start page (`canStart` is always false). */
  kind: PublicationKind
  /** Q127: when the caller watched this video publication, and whether they may watch it (in range, not blocked). */
  viewedAt?: string | null
  canView?: boolean
  /** Q127: a video publication's one line (the card's `introLead`). */
  introLead?: string | null
  /** Markdown. */
  intro: string | null
  materials: Material[]
  status: string
  startAt: string
  endAt: string
  timeLimitSec: number
  questionCount: number
  /** Q81: how many of them each taker is given, drawn at random; null asks all of them. */
  pickCount: number | null
  /** Q88b: the entry fee in Kudos the start charges (0: none); a preview's card has none. */
  entryFee?: number
  fullScore: number
  passScore: number
  maxReward: unknown
  /** How the reward reaches the taker (Q22), and the prize when it is collected at the sponsor's place. */
  rewardMethod: RewardMethod
  redeemDescription: string | null
  /** Q123e: the prize's name, in the language shown (none on publications from before it). */
  prizeName?: string | null
  /** Q33: how a digital prize is delivered and what it is; null for the other methods. */
  digitalDelivery: DigitalDelivery | null
  digitalDescription: string | null
  sponsorName: string | null
  sponsorCompany: string | null
  /** Q89b-1: the sponsor whose benefit the prize is, which hands it over (none: the publisher). */
  fulfillerCompany?: string | null
  sponsorIntro: string | null
  sponsorAvatar: string | null
  /** Q60a: the sponsor's published page (`/s/<handle>`), which the name links to; none while it is not published. */
  sponsorHandle?: string | null
  /** 2026-11-28: that page's headline, the sponsor's slogan, shown under the name; none without a published page. */
  sponsorHeadline?: string | null
  /** P25 (board ②): its series and issue, shown under the sponsor's name in place of the slogan; none in no series. */
  series?: string | null
  issueNo?: number | null
  sponsorCountry: string | null
  completions: number
  /** The Takers who passed it, as the home's card shows it. */
  passes: number
  last1h: number
  last24h: number
  last7d: number
  last30d: number
  /** When the windows' counts were taken (every ten minutes); null before the first run. */
  statsAt: string | null
  canStart: boolean
  /**
   * Q47: whether the caller's profile meets the publication's matching conditions (an invited one: always); when not,
   * the page asks for more of the profile instead of offering the start.
   */
  matched: boolean
  /**
   * F-S11: from mainland China (as the page asked), the publication has a video that cannot be played there and no
   * exception: the page says it is not available in the caller's region instead of showing it; it cannot be started.
   */
  regionBlocked: boolean
  /** IP-REGION: the publication is limited to some regions, and the browser's address is outside them or unknown. */
  addressBlocked?: boolean
  /** Q70: "referrals welcome" as frozen on the card (its JSON, `ReferralPolicy`); null when not welcome. */
  referral: ReferralPolicy | null
  /** Q70: the caller's own referral to this publication (a friend referred them), and until when it counts. */
  myReferralStatus: string | null
  myReferralExpiresAt: string | null
  myAttemptId: string | null
  myStatus: string | null
  myDeadline: string | null
  /** Q126: the caller's attempt is a fail that may be tried again ("再挑战"; `canStart` says whether now). */
  myRetakeable?: boolean
  /** Q126: a fail of this publication may be tried again, as often as wanted (the 机会 row says so). */
  retakes?: boolean
  /** Q25: who may answer, and whether the caller's account holds an invitation (claimed by `QB_VIEW` or a start). */
  audience: 'PUBLIC' | 'INVITED'
  invited: boolean
  /**
   * Q73b: the languages the publication offers, its main one first, and the one the page is in (the attempt's, else
   * the first of the asked ones it offers, else its main one): the language a start answers in.
   */
  languages: string[]
  displayLanguage: string | null
  /**
   * F-S2d: the knowledge map node the publication is bound to (its name in the version in effect), and whether the
   * caller has lit it. A publication they see has the node's prerequisites lit: the node is lit, or lit by passing.
   */
  nodeName?: I18nText | null
  nodeLit?: boolean
  /**
   * Q121b (board ②, the reward card): the bound node's map (its name in the version in effect), how many of its nodes
   * there are and how many the caller has lit; the node's achievement, its name and its awarder; how many won and how
   * many may; the points every question is worth (null when they differ); whether the questions are shuffled.
   */
  treeId?: string | null
  treeName?: I18nText | null
  nodesInTree?: number | null
  litInTree?: number | null
  /**
   * Q123a (boards ㊹b ㉕b ㊹c ㉕c): who owns the bound node's map (`PLATFORM` for the platform's own quizzes, laid out
   * as official), and the `qb.tree.gate.*` parameters that name the node (what lighting it opens).
   */
  treeOwnerKind?: 'PLATFORM' | 'OPERATOR' | 'SPONSOR' | null
  nodeGates?: string[]
  achievementId?: string | null
  achievementName?: I18nText | null
  achievementIssuer?: string | null
  /** The issuer's picture (its avatar file), beside its name (v277). */
  achievementIssuerAvatar?: string | null
  winners?: number | null
  maxWinners?: number | null
  pointsEach?: number | null
  shuffleQuestions?: boolean | null
}


function numberOrNull(value: unknown): number | null {
  return value == null || value === '' ? null : numberOf(value)
}

export interface Tier {
  seq: number
  fromScore: number
  toScore: number
  reward: unknown
}

export interface PublicationRequest {
  publicationId: string
  at: string
  country: string | null
  /** Q73b: the languages to read the page in, the preferred first (the publication's tiers have none). */
  languages?: readonly string[]
  /** F-S11: the browser's address is in mainland China (`useMainlandChina`). */
  mainlandChina?: boolean
  /** IP-REGION: the country of the browser's address (`useMainlandChina`); `ZZ` when the platform does not know it. */
  addressCountry?: string | null
}

/** F-S8: what a block blocks: a publication, a quiz, a sponsor or a video provider. */
export type BlockKind = 'PUBLICATION' | 'QUIZ' | 'SPONSOR' | 'PROVIDER'

export const BLOCK_KINDS: readonly BlockKind[] = ['PUBLICATION', 'QUIZ', 'SPONSOR', 'PROVIDER']

/** F-S8: one of the caller's blocks covering a publication (the page's `blocks`). */
export interface PublicationBlock {
  blockId: string
  kind: BlockKind
}

/** The page's `blocks` (a JSON array of `{blockId, kind}`); empty for none or anything else. */
export function publicationBlocks(value: unknown): PublicationBlock[] {
  if (typeof value !== 'string' || value === '') return []
  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap((item) => {
      const { blockId, kind } = (item ?? {}) as Record<string, unknown>
      return typeof blockId === 'string' && (BLOCK_KINDS as readonly unknown[]).includes(kind)
        ? [{ blockId, kind: kind as BlockKind }] : []
    })
  } catch {
    return []
  }
}

/**
 * Q127: a video publication's page as the card the video mode shows (the same words as the home's post): the mode is
 * the only place a signed-in taker watches it, from the home, the history, a sponsor's page or a shared link alike.
 */
export function videoCardOf(p: PublicationView): FeedCard {
  return {
    publicationId: p.publicationId, name: p.name, quizTitle: p.quizTitle, introLead: p.introLead ?? null, cover: p.cover,
    video: p.video ?? null, watchRequired: false, videoDurationSec: p.videoDurationSec,
    videoVertical: p.videoVertical === true, quizId: null, videoProviderId: null, videoProviderName: null, exposed: false,
    kind: 'VIDEO', viewedAt: p.viewedAt ?? null, displayLanguage: p.displayLanguage ?? null, maxReward: 0,
    rewardMethod: 'PLATFORM', digitalDelivery: null, digitalDescription: null, completions: 0, passes: 0,
    sponsorName: p.sponsorName, sponsorCompany: p.sponsorCompany, sponsorAvatar: p.sponsorAvatar,
    sponsorCountry: p.sponsorCountry, startAt: p.startAt, endAt: p.endAt, timeLimitSec: 0, questionCount: 0,
    pickCount: null, entryFee: 0, fullScore: 0, sponsorHandle: p.sponsorHandle ?? null,
  }
}

/** A publication's page; null when the caller cannot see it (not live for them and no attempt of theirs). */
export async function readPublication(request: PublicationRequest): Promise<PublicationView | null> {
  const { languages, mainlandChina, ...rest } = request
  const page = await runQuery<Record<string, unknown>>(PLAY.publication, { params: { ...rest,
    languages: languages && languages.length > 0 ? languages.join(',') : null, mainlandChina: mainlandChina ?? false },
  limit: 1 })
  const row = page.items[0]
  if (!row) return null
  return {
    publicationId: String(row.publicationId),
    name: String(row.name ?? ''),
    quizTitle: String(row.quizTitle ?? ''),
    cover: textOrNull(row.cover),
    watchRequired: row.watchRequired === true || row.watchRequired === 'true',
    videoDurationSec: row.videoDurationSec == null ? null : numberOf(row.videoDurationSec),
    video: trustedPlayer(textOrNull(row.video)),
    videoShared: row.videoShared == null ? undefined : row.videoShared === true || row.videoShared === 'true',
    quizId: textOrNull(row.quizId),
    videoProviderId: textOrNull(row.videoProviderId),
    videoProviderName: textOrNull(row.videoProviderName),
    exposed: row.exposed === true || row.exposed === 'true',
    videoVertical: row.videoVertical === true || row.videoVertical === 'true',
    blocks: publicationBlocks(row.blocks),
    kind: publicationKindOf(row.kind),
    viewedAt: textOrNull(row.viewedAt),
    // None from a template of before Q127 (which has no video publications).
    canView: row.canView == null ? undefined : row.canView === true || row.canView === 'true',
    introLead: textOrNull(row.introLead),
    intro: textOrNull(row.intro),
    materials: parseMaterials(row.materials),
    status: String(row.status ?? ''),
    startAt: String(row.startAt ?? ''),
    endAt: String(row.endAt ?? ''),
    timeLimitSec: numberOf(row.timeLimitSec),
    questionCount: numberOf(row.questionCount),
    pickCount: row.pickCount == null ? null : numberOf(row.pickCount),
    entryFee: row.entryFee == null ? 0 : numberOf(row.entryFee),
    fullScore: numberOf(row.fullScore),
    passScore: numberOf(row.passScore),
    maxReward: row.maxReward,
    rewardMethod: methodOf(row.rewardMethod),
    redeemDescription: textOrNull(row.redeemDescription),
    prizeName: textOrNull(row.prizeName),
    digitalDelivery: digitalDeliveryOf(row.digitalDelivery),
    digitalDescription: textOrNull(row.digitalDescription),
    sponsorName: textOrNull(row.sponsorName),
    fulfillerCompany: textOrNull(row.fulfillerCompany),
    sponsorCompany: textOrNull(row.sponsorCompany),
    sponsorIntro: textOrNull(row.sponsorIntro),
    sponsorAvatar: textOrNull(row.sponsorAvatar),
    sponsorHandle: textOrNull(row.sponsorHandle),
    sponsorHeadline: textOrNull(row.sponsorHeadline),
    series: textOrNull(row.series),
    issueNo: row.issueNo == null ? null : Number(row.issueNo),
    sponsorCountry: textOrNull(row.sponsorCountry),
    completions: numberOf(row.completions),
    passes: numberOf(row.passes),
    last1h: numberOf(row.last1h),
    last24h: numberOf(row.last24h),
    last7d: numberOf(row.last7d),
    last30d: numberOf(row.last30d),
    statsAt: textOrNull(row.statsAt),
    canStart: row.canStart === true || row.canStart === 'true',
    regionBlocked: row.regionBlocked === true || row.regionBlocked === 'true',
    addressBlocked: row.addressBlocked === true || row.addressBlocked === 'true',
    matched: row.matched !== false && row.matched !== 'false',
    referral: translatedReferral(referralPolicy(row.referral), row.referralDescription),
    myReferralStatus: textOrNull(row.myReferralStatus),
    myReferralExpiresAt: textOrNull(row.myReferralExpiresAt),
    myAttemptId: textOrNull(row.myAttemptId),
    myStatus: textOrNull(row.myStatus),
    myDeadline: textOrNull(row.myDeadline),
    myRetakeable: row.myRetakeable === true || row.myRetakeable === 'true',
    retakes: row.retakes === true || row.retakes === 'true',
    audience: row.audience === 'INVITED' ? 'INVITED' : 'PUBLIC',
    invited: row.invited === true || row.invited === 'true',
    languages: String(row.languages ?? '').split(',').map((l) => l.trim()).filter((l) => l !== ''),
    displayLanguage: textOrNull(row.displayLanguage),
    // The template gives it picked for the reader (package 3) as a plain string; an older one gave every language.
    nodeName: i18nTextOf(row.nodeName),
    nodeLit: row.nodeLit === true || row.nodeLit === 'true',
    treeId: textOrNull(row.treeId),
    treeName: i18nTextOf(row.treeName),
    nodesInTree: numberOrNull(row.nodesInTree),
    litInTree: numberOrNull(row.litInTree),
    treeOwnerKind: row.treeOwnerKind === 'PLATFORM' || row.treeOwnerKind === 'OPERATOR' || row.treeOwnerKind === 'SPONSOR'
      ? row.treeOwnerKind : null,
    nodeGates: typeof row.nodeGates === 'string' && row.nodeGates ? row.nodeGates.split(',') : [],
    achievementId: textOrNull(row.achievementId),
    achievementName: i18nTextOf(row.achievementName),
    achievementIssuer: textOrNull(row.achievementIssuer),
    achievementIssuerAvatar: textOrNull(row.achievementIssuerAvatar),
    winners: numberOrNull(row.winners),
    maxWinners: numberOrNull(row.maxWinners),
    pointsEach: numberOrNull(row.pointsEach),
    shuffleQuestions: row.shuffleQuestions == null ? null : row.shuffleQuestions === true || row.shuffleQuestions === 'true',
  }
}

/** Q121b: how many hold an achievement (anybody's lit records of it that are not revoked); null when unread. */
export async function readAchievementHolders(achievementId: string): Promise<number | null> {
  const page = await runQuery<Record<string, unknown>>(PLAY.achievementHolders, { params: { achievementId }, limit: 1 })
  const row = page.items[0]
  return row ? numberOrNull(row.holders) : null
}

/** Q73b: the referral offer with its description in the page's language, when the publication has it. */
function translatedReferral(policy: ReferralPolicy | null, description: unknown): ReferralPolicy | null {
  const text = textOrNull(description)
  return policy && text ? { ...policy, description: text } : policy
}

/** A publication's reward tiers, lowest first (U-20). */
export async function readTiers(request: PublicationRequest): Promise<Tier[]> {
  const { publicationId, at, country } = request
  const page = await runQuery<Record<string, unknown>>(PLAY.publicationTiers, { params: { publicationId, at, country },
    limit: 20 })
  return page.items.map((row) => ({
    seq: numberOf(row.seq),
    fromScore: numberOf(row.fromScore),
    toScore: numberOf(row.toScore),
    reward: row.reward,
  }))
}

/** `AttemptProcesses.ViewOutput`. */
export interface ViewOutput {
  publicationId: string
  firstView: boolean
}

/** Records the caller's first view of a publication (Q9's funnel; needs a verified address). */
export const recordView = (publicationId: string) => runProcess<ViewOutput>(PLAY.view, { publicationId })

// ---- answering (QB_ATTEMPT_START / SAVE / SUBMIT) ----------------------------------------------------------------

/** `AttemptProcesses.OptionView`: an option without saying whether it is correct. */
export interface OptionView {
  /** The option's number in the version (answers name it); shown in the attempt's own order. */
  no: number
  text: string | null
  image: string | null
}

/** `AttemptProcesses.QuestionView`. */
export interface QuestionView {
  no: number
  stem: string | null
  image: string | null
  points: number
  options: OptionView[]
  /**
   * One option or several: a survey's question as set, a scored one by how many options are correct (one: a single
   * choice); null only from a server before this was given for scored questions (then any number may be chosen).
   */
  selection: Selection | null
}

/** `Answers.Given`: the options chosen for one question. */
export interface Given {
  questionNo: number
  selected: number[]
}

/** `AttemptProcesses.StartOutput`: never the correct answers. */
export interface StartOutput {
  attemptId: string
  publicationId: string
  status: string
  startedAt: string
  /** When it must be submitted, by the server's clock. */
  deadline: string
  /** The server's clock when it answered: the countdown's offset from the device's. */
  serverTime: string
  timeLimitSec: number
  /** The question the taker is on, from 0. */
  currentIndex: number
  /** The attempt was already in progress (continued). */
  resumed: boolean
  questions: QuestionView[]
  answers: Given[]
  kind: QuizKind
}

/** Whether a choice answers a question: a survey's single choice takes exactly one option (Q12). */
export function answeredBy(question: Pick<QuestionView, 'selection'>, selected: readonly number[]): boolean {
  return question.selection === 'SINGLE' ? selected.length === 1 : selected.length > 0
}

/** The questions (their numbers) a choice does not answer yet, in order: a survey is submitted only without any. */
export function unanswered(questions: readonly QuestionView[], answers: ReadonlyMap<number, readonly number[]>): number[] {
  return questions.filter((q) => !answeredBy(q, answers.get(q.no) ?? [])).map((q) => q.no)
}

/**
 * Starts the caller's attempt of a publication, or continues the one in progress (U-23, U-41). Pass the same key when
 * retrying the same start (a busy answer, a lost one): the retry of one that went through returns its answer. Q73b: a
 * new attempt answers in `language` (one the publication offers; its main one when none); one in progress keeps its own.
 * Q124: the gate quiz of becoming a Sponsor takes the operator's push code the page came with (`pushCode`): a new
 * attempt records it (422 `QB_PUSH_CODE_STOPPED` once stopped); one in progress keeps its own.
 */
/**
 * `WatchRules.Playback` (Q75): what the App read from the video's player, sent with a start and recorded on the attempt
 * (Q121b, the requirement change of 2026-12: watching is no longer required before starting).
 */
export interface Playback {
  status: 'REPORTED' | 'UNKNOWN'
  watchedSec?: number
  ended?: boolean
  reportedDurationSec?: number
}

export const startAttempt = (publicationId: string, idempotencyKey?: string, language?: string | null,
  playback?: Playback | null, pushCode?: string | null, trialKey?: string | null) =>
  runProcess<StartOutput>(PLAY.start, { publicationId, ...(language ? { language } : {}),
    ...(playback ? { playback } : {}), ...(pushCode ? { pushCode } : {}), ...(trialKey ? { trialKey } : {}) },
  { idempotencyKey })

/** `AttemptProcesses.SaveInput`. */
export interface SaveInput {
  attemptId: string
  currentIndex?: number | null
  /** Each replaces that question's answer; an empty selection clears it. */
  answers?: Given[]
}

/** `AttemptProcesses.SaveOutput`. */
export interface SaveOutput {
  attemptId: string
  currentIndex: number
  answers: Given[]
  deadline: string
  serverTime: string
}

export const saveAttempt = (input: SaveInput) => runProcess<SaveOutput>(PLAY.save, { ...input })

/** `AttemptFinishing.QuestionOutput` (and a finished attempt's `result`): what was chosen and what is correct. */
export interface QuestionResult {
  no: number
  selected: number[]
  correct: number[]
  points: number
  earned: number
  /** Q119b: why the right answer is right (Markdown), in the attempt's language; only in a finished result. */
  explanation?: string | null
}

/**
 * `play.RewardStatus`: since Q22 also owed in cash by the sponsor (CASH) or a prize to collect (REDEEM); since Q33 a
 * digital prize (DIGITAL).
 */
export type RewardStatus = 'NONE' | 'PAID' | 'PENDING' | 'CASH' | 'REDEEM' | 'DIGITAL'

/** `AttemptFinishing.SubmitOutput` (U-33, U-34). */
export interface SubmitOutput {
  attemptId: string
  status: string
  score: number
  fullScore: number
  passScore: number
  passed: boolean
  reward: unknown
  rewardStatus: RewardStatus
  /** The notice of a pending reward in the caller's language; null otherwise. */
  message: string | null
  questions: QuestionResult[]
  kind: QuizKind
  /** Q126: how many questions were right (null for a survey): the only result of a fail that may be retaken. */
  rightCount?: number | null
  /**
   * Q126: a fail of a quiz that may be tried again (the official Sponsor's that gives nothing, or the Q124 gate): it
   * does not count, and the server gives no answers or explanations (`questions` is empty) until the pass.
   */
  retakeable?: boolean
  /** Q126: `retakeable` and the publication takes a new attempt now: 再挑战 is offered only then. */
  retakeOpen?: boolean
}

/**
 * `AttemptFinishing.SubmitInput`: the publication is the attempt's (the start's output gives it); the server queues the
 * submission by it before the publication's lock and refuses another one (`QB_ATTEMPT_PUBLICATION_MISMATCH`).
 */
export interface SubmitInput extends SaveInput {
  publicationId: string
}

/**
 * Submits the caller's attempt with its last answers (U-32). Pass the same key when retrying the same submission: the
 * server finishes an attempt once whatever the key, and the key makes a lost answer's retry return the first one.
 */
export const submitAttempt = (input: SubmitInput, idempotencyKey?: string) =>
  runProcess<SubmitOutput>(PLAY.submit, { ...input }, { idempotencyKey })

// ---- the caller's attempts ---------------------------------------------------------------------------------------

/**
 * `AttemptResults.ResultOutput` (Q20): one of the caller's attempts with, once finished, its questions as that attempt
 * showed them (options by position, as the start gives them) and its result by the same positions. In progress it
 * carries the state only; `passScore` is null for a survey.
 */
export interface AttemptResult {
  attemptId: string
  publicationId: string
  /** The publication's name, as its card has it. */
  name: string | null
  status: string
  kind: QuizKind
  deadline: string | null
  serverTime: string
  score: number | null
  fullScore: number | null
  passScore: number | null
  passed: boolean | null
  reward: unknown
  rewardStatus: RewardStatus | null
  questions: QuestionView[]
  result: QuestionResult[]
  /** Q22: how the reward reaches the taker, with the cash reward's or the prize's record when there is one. */
  rewardMethod: RewardMethod
  cash: CashView | null
  redeem: RedeemView | null
  /** Q33: the digital prize's record when there is one. */
  digital: DigitalView | null
  /** Q121c: when the attempt started and was submitted (null before it is). */
  startedAt: string | null
  submittedAt: string | null
  /** Q121c: what the pass lit (the bound node only); NONE for anything else. */
  lighting: LightingView
  /** Q126: how many questions were right, once finished (null for a survey or before). */
  rightCount?: number | null
  /** Q126: a fail that may be tried again, as {@link SubmitOutput.retakeable}: `result` is empty. */
  retakeable?: boolean
  /** Q126: `retakeable` and the publication takes a new attempt now: 再挑战 is offered only then. */
  retakeOpen?: boolean
}

/**
 * `AttemptResults.LightingView` (Q121c, plan §2a): a pass of a publication bound to a node that was not lit lights it
 * after the commit, so the result says PENDING until then and DONE with the node and its achievement after; NONE for
 * every other attempt (failed, not bound, the node lit before, or its condition does not hold).
 */
export interface LightingView {
  state: 'NONE' | 'PENDING' | 'DONE'
  treeId: string | null
  nodeId: string | null
  /** The node's name, an I18n JSON text. */
  nodeName: unknown
  achievementId: string | null
  /** The achievement's name, an I18n JSON text. */
  achievementName: unknown
  /**
   * The three languages, package 3: the language the map's owner writes its names in; a name with no text in the
   * interface language is shown in this one (qb/text.ts).
   */
  original?: string | null
  /**
   * Q123e (③): the lighting the pass started, the bound node with the nodes lit after it in every graph and through
   * achievements (`chainCount`), over how many levels (`chainDepth`, the bound node's the first); each node with its
   * level (0 for the bound node). Read once the node is lit (DONE).
   */
  chainCount?: number
  chainDepth?: number
  chain?: ChainNode[]
}

/** Q123e: a node of the lighting a pass started, `depth` 0 for the bound node. */
export interface ChainNode {
  treeId: string
  nodeId: string
  depth: number
  /** The node's name, an I18n JSON text. */
  nodeName: unknown
}

export const NO_LIGHTING: LightingView = {
  state: 'NONE', treeId: null, nodeId: null, nodeName: null, achievementId: null, achievementName: null,
}

/** `reward.CashRewardStatus` (dictionary `cash-reward-status`). */
export type CashStatus = 'DUE' | 'MARKED_PAID' | 'CONFIRMED' | 'DISPUTED' | 'OVERDUE' | 'VOID'

/** `AttemptResults.CashView` (Q22): where the cash reward stands. */
export interface CashView {
  cashRewardId: string
  status: CashStatus
  code: string
  amount: unknown
  markedPaidAt: string | null
  confirmBy: string | null
  sponsorCompany: string | null
  /** Q33b (taker canvas v250): what the sponsor wrote when marking it paid, shown as 发起方附注. */
  sponsorNote?: string | null
}

export type RedemptionStatus = 'DUE' | 'CLAIMED' | 'REDEEMED' | 'EXPIRED' | 'VOID'

/**
 * `AttemptResults.RedeemView` (Q22): the prize to collect and until when; a claim from the sponsor's printed code
 * waiting for the sponsor until `confirmBy` (Q22b).
 */
export interface RedeemView {
  redemptionId: string
  status: RedemptionStatus
  code: string
  amount: unknown
  description: string
  expiresAt: string | null
  sponsorCompany: string | null
  confirmBy: string | null
  redeemedAt: string | null
  /** Q123e: the prize's name (none on publications from before it). */
  prizeName?: string | null
}

/**
 * `reward.DigitalPrizeStatus` (Q33): the sponsor still has to send it (DUE, by `sendBy`), its content can be opened
 * (DELIVERED), the winner said it works (CONFIRMED) or reported a problem (DISPUTED), the sponsor is late (OVERDUE), or
 * QuizBuks voided it.
 */
export type DigitalStatus = 'DUE' | 'DELIVERED' | 'CONFIRMED' | 'DISPUTED' | 'OVERDUE' | 'VOID'

/**
 * `AttemptResults.DigitalView` (Q33): where the digital prize stands. Never its content: that comes only from
 * `openDigitalPrize`, once the winner asks for it (D-Q33-3). `hint` is the end of a pool's code when it is long enough.
 */
export interface DigitalView {
  digitalPrizeId: string
  status: DigitalStatus
  delivery: DigitalDelivery
  amount: unknown
  description: string
  hint: string | null
  deliveredAt: string | null
  sendBy: string | null
  confirmBy: string | null
  openedAt: string | null
  confirmedAt: string | null
  sponsorCompany: string | null
  /** Q123e: the prize's name (none on publications from before it). */
  prizeName?: string | null
  /** Q33b (taker canvas v250): what the sponsor wrote when sending it by hand, shown as 发起方附注. */
  sponsorNote?: string | null
}

/** `DigitalPrizeProcesses.OpenOutput` (Q33): the prize's content, read only when the winner taps "Show prize". */
export interface DigitalPrizeOpened {
  digitalPrizeId: string
  status: DigitalStatus
  description: string
  prizeContent: string
  openedAt: string
}

/** Opens one of the caller's digital prizes (`QB_DIGITAL_PRIZE_OPEN`); the first call records when it was opened. */
export const openDigitalPrize = (digitalPrizeId: string) =>
  runProcess<DigitalPrizeOpened>(PLAY.digitalOpen, { digitalPrizeId })

/** The winner says the digital prize works (`QB_DIGITAL_PRIZE_CONFIRM`). */
export const confirmDigitalPrize = (digitalPrizeId: string) =>
  runProcess<{ digitalPrizeId: string; status: DigitalStatus; revision: number }>(PLAY.digitalConfirm,
    { digitalPrizeId })

/** The winner says what is wrong with the digital prize (`QB_DIGITAL_PRIZE_DISPUTE`); an administrator decides. */
export const disputeDigitalPrize = (digitalPrizeId: string, note: string) =>
  runProcess<{ digitalPrizeId: string; status: DigitalStatus; revision: number }>(PLAY.digitalDispute,
    { digitalPrizeId, note: note.trim() })

/** What a scanned redeem code stands for (`QB_REDEEM_TOKEN_CHECK`, Q22b): the sponsor and the caller's prizes there. */
export interface RedeemCheck {
  sponsorCompany: string | null
  /** ROTATING (collected at once) or PRINTED (a claim the sponsor confirms). */
  kind: 'ROTATING' | 'PRINTED'
  prizes: RedeemPrize[]
  /** Q121e (⑩): the sponsor's picture and published page ("看它的发布"), when it has them. */
  sponsorAvatar: string | null
  sponsorHandle: string | null
}

export interface RedeemPrize {
  redemptionId: string
  /** The attempt the prize was won by: its result page. */
  attemptId: string
  code: string
  amount: unknown
  description: string
  publicationName: string | null
  status: RedemptionStatus
  expiresAt: string | null
  /** Q123e: the name the Sponsor gave the prize; none for a referral's or a publication from before it. */
  prizeName?: string | null
}

export const checkRedeemCode = (scannedKey: string) =>
  runProcess<RedeemCheck>(PLAY.redeemCheck, { scannedKey })

/** Collects one prize by the scanned code (`QB_REDEMPTION_CLAIM`): REDEEMED, or CLAIMED for the sponsor to confirm. */
export const claimRedemption = (scannedKey: string, redemptionId: string) =>
  runProcess<{ redemptionId: string; status: RedemptionStatus; revision: number }>(PLAY.redeemClaim,
    { scannedKey, redemptionId })

/** A row of `qb.app.redemptions`: one of the caller's prizes. */
export interface RedemptionRow {
  redemptionId: string
  attemptId: string
  /** Q70: what earned it; a referral's `attemptId` is the referral, which has no result. */
  sourceKind: 'ATTEMPT' | 'REFERRAL'
  code: string
  publicationId: string
  publicationName: string
  sponsorCompany: string | null
  amount: unknown
  description: string
  status: RedemptionStatus
  expiresAt: string | null
  confirmBy: string | null
}

/** The caller's prizes not collected yet (due, or claimed and waiting for the sponsor). */
export async function readOpenRedemptions(): Promise<RedemptionRow[]> {
  const page = await runQuery<Record<string, unknown>>(PLAY.redemptions, { params: { open: true }, limit: 50 })
  return page.items.map((row) => ({
    redemptionId: String(row.redemptionId),
    attemptId: String(row.attemptId ?? ''),
    sourceKind: row.sourceKind === 'REFERRAL' ? 'REFERRAL' : 'ATTEMPT',
    code: String(row.code ?? ''),
    publicationId: String(row.publicationId),
    publicationName: String(row.publicationName ?? ''),
    sponsorCompany: textOrNull(row.sponsorCompany),
    amount: row.amount,
    description: String(row.description ?? ''),
    status: String(row.status) as RedemptionStatus,
    expiresAt: textOrNull(row.expiresAt),
    confirmBy: textOrNull(row.confirmBy),
  }))
}

/** The taker confirms they received the cash (`QB_CASH_REWARD_CONFIRM`). */
export const confirmCashReward = (cashRewardId: string) =>
  runProcess<{ cashRewardId: string; status: CashStatus; revision: number }>(PLAY.cashConfirm, { cashRewardId })

/** The taker says what is wrong with the cash reward (`QB_CASH_REWARD_DISPUTE`); an administrator decides. */
export const disputeCashReward = (cashRewardId: string, note: string) =>
  runProcess<{ cashRewardId: string; status: CashStatus; revision: number }>(PLAY.cashDispute,
    { cashRewardId, note: note.trim() })

/** A row of `qb.app.cash-rewards`: one of the caller's cash rewards. */
export interface CashRewardRow {
  cashRewardId: string
  attemptId: string
  /** Q70: what earned it; a referral's `attemptId` is the referral, which has no result. */
  sourceKind: 'ATTEMPT' | 'REFERRAL'
  code: string
  publicationId: string
  publicationName: string
  sponsorCompany: string | null
  amount: unknown
  status: CashStatus
  dueAt: string
  markedPaidAt: string | null
  confirmBy: string | null
}

/** The caller's cash rewards that still need something of them or the sponsor (Q22), newest first. */
export async function readOpenCashRewards(): Promise<CashRewardRow[]> {
  const page = await runQuery<Record<string, unknown>>(PLAY.cashRewards, { params: { open: true }, limit: 50 })
  return page.items.map((row) => ({
    cashRewardId: String(row.cashRewardId),
    attemptId: String(row.attemptId ?? ''),
    sourceKind: row.sourceKind === 'REFERRAL' ? 'REFERRAL' : 'ATTEMPT',
    code: String(row.code ?? ''),
    publicationId: String(row.publicationId),
    publicationName: String(row.publicationName ?? ''),
    sponsorCompany: textOrNull(row.sponsorCompany),
    amount: row.amount,
    status: String(row.status) as CashStatus,
    dueAt: String(row.dueAt ?? ''),
    markedPaidAt: textOrNull(row.markedPaidAt),
    confirmBy: textOrNull(row.confirmBy),
  }))
}

/**
 * Where a reward record leads (Q70, D-Q70-20): its attempt's result, or for a referral's reward the referral's page.
 */
export function rewardPath(row: { attemptId: string; sourceKind?: string }): string {
  return row.sourceKind === 'REFERRAL' ? `/referral/${encodeURIComponent(row.attemptId)}`
    : `/result/${encodeURIComponent(row.attemptId)}`
}

/** The result of one of the caller's own attempts; an `ApiError` 404 when it is not theirs or does not exist. */
export const readAttemptResult = (attemptId: string) => runProcess<AttemptResult>(PLAY.result, { attemptId })

/** The history's categories (D-Q5-11); Q127: `VIEWED` is a video publication the caller watched. */
export type HistoryCategory = 'PASSED' | 'FAILED' | 'IN_PROGRESS' | 'TIMED_OUT' | 'VIEWED'

/** A row of `qb.app.history`: an attempt, or (Q127) a video publication watched. */
export interface HistoryRow {
  /** Q127: which of the two, the row's key (the attempt's id or the view's) and the moment it is sorted by. */
  entry: 'ATTEMPT' | 'VIEW'
  rowId: string
  at: string
  /** The attempt; empty on a row of a video watched. */
  attemptId: string
  /** Q127: a watched row's video (one of `qb/video.ts`'s players), its length and whether it is vertical. */
  video?: string | null
  videoDurationSec?: number | null
  videoVertical?: boolean
  publicationId: string
  name: string
  quizTitle: string
  cover: string | null
  kind: PublicationKind
  /** Q113d-1: who published it, as the home's posts show. */
  sponsorName?: string | null
  sponsorCompany?: string | null
  sponsorAvatar?: string | null
  /** T3: the owner of the quiz's map; `PLATFORM` for the platform's own (shown under the brand's name). */
  treeOwnerKind?: string | null
  status: string
  category: HistoryCategory
  passed: boolean | null
  score: number | null
  fullScore: number
  reward: unknown
  rewardStatus: RewardStatus | null
  /** Q22: how the reward reaches the taker, and where the cash reward or the prize stands. */
  rewardMethod: RewardMethod
  cashRewardId: string | null
  cashStatus: CashStatus | null
  cashCode: string | null
  /** Q33b (taker canvas v250): the sponsor's note when marking the cash paid. */
  cashNote?: string | null
  /** T1 ⑯e: the prize to collect (its pass is shown by it), and when it was collected. */
  redemptionId?: string | null
  redeemStatus: string | null
  redeemExpiresAt: string | null
  redeemedAt?: string | null
  /** Q33: the digital prize's record and where it stands; while DUE, when the sponsor must have sent it. */
  digitalPrizeId: string | null
  digitalStatus: DigitalStatus | null
  digitalSendBy: string | null
  /** Q33b (taker canvas v250): the sponsor's note when sending the prize. */
  digitalNote?: string | null
  /** Q121d: the prize's own description (to collect, digital); while answering, what passing offers. */
  redeemDescription?: string | null
  digitalDescription?: string | null
  maxReward?: number | null
  offerRedeem?: string | null
  offerDigital?: string | null
  /** Q123e: the prize's name, in the attempt's language (none on publications from before it). */
  prizeName?: string | null
  /** Q121d: how many questions have an answer, out of how many the attempt has. */
  answeredCount?: number
  questionTotal?: number
  startedAt: string
  submittedAt: string | null
  deadline: string
}

export interface HistoryRequest {
  at: string
  q?: string
  /** Only these categories; all when absent. */
  categories?: HistoryCategory[]
  /** Q127: only the attempts (what was answered), without the videos watched; both when absent. */
  attemptsOnly?: boolean
  /** Q58: only the rewards paid this way (a reward of nought is none). */
  method?: RewardMethod
  offset?: number
  limit?: number
  /** Q113d-2: also count them all (My page's "n answered"). */
  count?: boolean
}

/** How each method's rewards are recorded on the attempt (`rewardStatus`). */
const STATUSES_OF: Record<RewardMethod, RewardStatus[]> = {
  PLATFORM: ['PAID', 'PENDING'],
  SPONSOR_CASH: ['CASH'],
  OFFLINE_REDEEM: ['REDEEM'],
  DIGITAL_PRIZE: ['DIGITAL'],
}

function historyFilters(request: HistoryRequest) {
  const filters = []
  if (request.categories) filters.push({ field: 'category', op: 'in' as const, values: request.categories })
  if (request.attemptsOnly) filters.push({ field: 'entry', op: 'eq' as const, value: 'ATTEMPT' })
  if (request.method) filters.push({ field: 'rewardStatus', op: 'in' as const, values: STATUSES_OF[request.method] })
  return filters.length > 0 ? filters : undefined
}

/** One page of the caller's attempts and (Q127) watched videos, newest first (U-40 – U-42). */
export async function readHistory(request: HistoryRequest): Promise<QueryPage<HistoryRow>> {
  const page = await runQuery<Record<string, unknown>>(PLAY.history, {
    params: { at: request.at, q: request.q?.trim() || null },
    filters: historyFilters(request),
    offset: request.offset,
    limit: request.limit,
    count: request.count,
  })
  return {
    ...page,
    items: page.items.map((row) => ({
      entry: row.entry === 'VIEW' ? 'VIEW' as const : 'ATTEMPT' as const,
      // A template from before Q127 has attempts only, keyed by the attempt.
      rowId: String(row.rowId ?? row.attemptId ?? ''),
      at: String(row.at ?? row.startedAt ?? ''),
      attemptId: String(row.attemptId ?? ''),
      video: trustedPlayer(textOrNull(row.video)),
      videoDurationSec: row.videoDurationSec == null ? null : numberOf(row.videoDurationSec),
      videoVertical: row.videoVertical === true || row.videoVertical === 'true',
      publicationId: String(row.publicationId),
      name: String(row.name ?? ''),
      quizTitle: String(row.quizTitle ?? ''),
      cover: textOrNull(row.cover),
      kind: publicationKindOf(row.kind),
      sponsorName: textOrNull(row.sponsorName),
      sponsorCompany: textOrNull(row.sponsorCompany),
      sponsorAvatar: textOrNull(row.sponsorAvatar),
      treeOwnerKind: textOrNull(row.treeOwnerKind),
      status: String(row.status ?? ''),
      category: String(row.category) as HistoryCategory,
      passed: row.passed === null || row.passed === undefined ? null : row.passed === true || row.passed === 'true',
      score: row.score === null || row.score === undefined ? null : numberOf(row.score),
      fullScore: numberOf(row.fullScore),
      reward: row.reward,
      rewardStatus: textOrNull(row.rewardStatus) as RewardStatus | null,
      rewardMethod: methodOf(row.rewardMethod),
      cashRewardId: textOrNull(row.cashRewardId),
      cashStatus: textOrNull(row.cashStatus) as CashStatus | null,
      cashCode: textOrNull(row.cashCode),
      cashNote: textOrNull(row.cashNote),
      redemptionId: textOrNull(row.redemptionId),
      redeemStatus: textOrNull(row.redeemStatus),
      redeemExpiresAt: textOrNull(row.redeemExpiresAt),
      redeemedAt: textOrNull(row.redeemedAt),
      digitalPrizeId: textOrNull(row.digitalPrizeId),
      digitalStatus: textOrNull(row.digitalStatus) as DigitalStatus | null,
      digitalSendBy: textOrNull(row.digitalSendBy),
      digitalNote: textOrNull(row.digitalNote),
      redeemDescription: textOrNull(row.redeemDescription),
      digitalDescription: textOrNull(row.digitalDescription),
      maxReward: row.maxReward === null || row.maxReward === undefined ? null : numberOf(row.maxReward),
      offerRedeem: textOrNull(row.offerRedeem),
      prizeName: textOrNull(row.prizeName),
      offerDigital: textOrNull(row.offerDigital),
      answeredCount: numberOf(row.answeredCount ?? 0),
      questionTotal: numberOf(row.questionTotal ?? 0),
      startedAt: String(row.startedAt ?? ''),
      submittedAt: textOrNull(row.submittedAt),
      deadline: String(row.deadline ?? ''),
    })),
  }
}

/** Q70: how a referral reward reaches the referrer (`RewardMethod`). */
export type ReferralMethod = 'PLATFORM' | 'SPONSOR_CASH' | 'OFFLINE_REDEEM' | 'DIGITAL_PRIZE'

/** Q70 (D-Q70-10): a publication's "referrals welcome", as `ReferralPolicy` writes it. */
export interface ReferralPolicy {
  quota: number
  method: ReferralMethod
  amount: number
  description: string | null
  referrerRequires: 'NONE' | 'ANSWERED' | 'PASSED'
  refereeRules: string[]
  days: number
}

/** The policy of a template's `referral` column (its JSON), or null when there is none or it cannot be read. */
export function referralPolicy(value: unknown): ReferralPolicy | null {
  if (value === null || value === undefined || value === '') return null
  try {
    const raw = (typeof value === 'string' ? JSON.parse(value) : value) as Record<string, unknown>
    if (!raw || typeof raw !== 'object') return null
    return {
      quota: Number(raw.quota),
      method: String(raw.method) as ReferralMethod,
      amount: Number(raw.amount),
      description: typeof raw.description === 'string' ? raw.description : null,
      referrerRequires: (raw.referrerRequires ?? 'NONE') as ReferralPolicy['referrerRequires'],
      refereeRules: Array.isArray(raw.refereeRules) ? raw.refereeRules.map(String) : [],
      days: Number(raw.days),
    }
  } catch {
    return null
  }
}
