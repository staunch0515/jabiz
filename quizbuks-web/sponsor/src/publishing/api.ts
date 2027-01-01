import { api, ApiError, runProcess, runQuery, toApiError, unwrap, type Filter, type Sort } from '@jabiz/client'
import { CONTENT_LANGUAGES, readDictionary, type ContentLanguage, type DictionaryItem } from '../qb/api'
import { minuteNow, type I18nText } from '../qb/legal'
import { i18nTextOf } from '../qb/text'
import { CRITERIA, type Condition } from '../qb/audience'
import { AUDIENCE } from '../qb/ids'
import { referralPolicy, type ReferralPolicy } from '../qb/play'
import { BENEFIT_TEMPLATE } from '../benefits/ids'
import { DIFFICULTIES, type Difficulty } from '../content/api'
import { PUBLISHING_CODE, PUBLISHING_DATASET, PUBLISHING_DICTIONARY, PUBLISHING_PROCESS, PUBLISHING_TEMPLATE } from './ids'

/*
 * The publishing pages' calls, typed by hand after the Java records of backend/quizbuks `publishing` (processes have
 * no OpenAPI types of their own). The end-to-end test `sponsor.spec.ts` runs every one of them against the server.
 */

/** `publishing.RewardMethod` (Q22, Q33, dictionary `reward-method`): how the reward reaches the taker. */
export type RewardMethod = 'PLATFORM' | 'SPONSOR_CASH' | 'OFFLINE_REDEEM' | 'DIGITAL_PRIZE'
export const REWARD_METHODS: readonly RewardMethod[] = ['PLATFORM', 'SPONSOR_CASH', 'OFFLINE_REDEEM', 'DIGITAL_PRIZE']
export const REDEEM_DESCRIPTION_LENGTH = 500
/** Q123e: the longest prize name (`PrizeNames.LENGTH`). */
export const PRIZE_NAME_LENGTH = 40

/** Q123e: whether the method has a prize with a name of its own: collected at the Sponsor's place, or digital. */
export function namedPrizeMethod(method: RewardMethod): boolean {
  return method === 'OFFLINE_REDEEM' || method === 'DIGITAL_PRIZE'
}

/**
 * `publishing.DigitalDelivery` (Q33, dictionary `digital-delivery`): how a digital prize reaches the winner. A pool
 * of one-time codes the sponsor loads (one each), one code or link every winner gets, or the sponsor sends it by
 * hand within a number of days.
 */
export type DigitalDelivery = 'POOL' | 'SHARED' | 'SPONSOR_SENT'
export const DIGITAL_DELIVERIES: readonly DigitalDelivery[] = ['POOL', 'SHARED', 'SPONSOR_SENT']
export const DIGITAL_DESCRIPTION_LENGTH = 500
export const DIGITAL_CONTENT_LENGTH = 500
export const deliveryOf = (value: unknown): DigitalDelivery | null =>
  (DIGITAL_DELIVERIES as readonly string[]).includes(String(value)) ? (value as DigitalDelivery) : null

/**
 * `publishing.Audience` (Q25, dictionary `publication-audience`): everybody in the regions, or the invitation list
 * only (then the regions are not asked and the publication is reached from its mail alone).
 */
export type Audience = 'PUBLIC' | 'INVITED'
export const AUDIENCES: readonly Audience[] = ['PUBLIC', 'INVITED']
export const audienceOf = (value: unknown): Audience => (value === 'INVITED' ? 'INVITED' : 'PUBLIC')

/**
 * `publishing.Placement` (S11q 「在哪里出现」, dictionary `publication-placement`): the home feed, search and the maps,
 * or only by its QR code or link (a queue at a shop). The conditions apply either way; none (a row from before) is the
 * feed.
 */
export type Placement = 'FEED' | 'LINK_ONLY'
export const PLACEMENTS: readonly Placement[] = ['FEED', 'LINK_ONLY']
export const placementOf = (value: unknown): Placement => (value === 'LINK_ONLY' ? 'LINK_ONLY' : 'FEED')

/** `publishing.PublicationStatus` (dictionary `publication-status`). */
export type PublicationStatus = 'DRAFT' | 'PENDING_REVIEW' | 'SCHEDULED' | 'LIVE' | 'PAUSED' | 'FUNDS_SHORT' | 'ENDED'
export const PUBLICATION_STATUSES: readonly PublicationStatus[] = ['DRAFT', 'PENDING_REVIEW', 'SCHEDULED', 'LIVE',
  'PAUSED', 'FUNDS_SHORT', 'ENDED']

/** `country.Regions.ALL`: the regions a publication is aimed at, in the order the server writes them. */
export const REGIONS = ['GLOBAL', 'JP', 'CN', 'US', 'EUROPE', 'ASIA', 'NORTH_AMERICA', 'SOUTH_AMERICA'] as const

/** The limits of `publishing.PublishingLimits` the pages use to stop typing early and to say them. */
export const PUBLISHING_LIMITS = {
  name: 100,
  /** P25: `PublishingLimits.SERIES_LENGTH` and `MAX_ISSUE`. */
  series: 40,
  maxIssue: 999,
  tiers: 20,
  minTimeLimitSec: 30,
  maxTimeLimitSec: 7_200,
  maxScore: 999_999,
  maxWinners: 999_999_999,
} as const

/** A reward tier: the scores from and to (both included) and the reward, an amount of the ledger as decimal text. */
export interface Tier {
  tierId: string | null
  fromScore: number
  toScore: number
  reward: string
}

/** A publication as the sponsor's dataset has it (`QbPublication`). Amounts are decimal text. */
export interface Publication {
  publicationId: string
  name: string
  /** Q64: the publication's own cover; none shows the quiz version's. */
  cover: string | null
  /** Q98b: its own cover in languages it offers besides its base (`coverJa`, `coverZh`, `coverEn`). */
  covers: Partial<Record<ContentLanguage, string>>
  quizId: string | null
  versionId: string | null
  versionLabel: string | null
  regions: string[]
  startAt: string | null
  endAt: string | null
  timeLimitSec: number | null
  passScore: number | null
  /** Q81: how many of the version's questions each taker is given, drawn at the start; null asks all of them. */
  pickCount: number | null
  /** F-S7: drawn by difficulty, how many of each (pickCount is their sum); null: from the whole version. */
  pickByDifficulty: Partial<Record<Difficulty, number>> | null
  /** QB5: drawn by group, how many of each group (`UNGROUPED` for none; pickCount is their sum); null: not by group. */
  pickByGroup?: Record<string, number> | null
  /** Q88b: the entry fee in Kudos a taker pays at the start (0: none). */
  entryFee: number
  budgetCap: string | null
  maxWinners: number | null
  /** F-M8: the exposures of another's shared video the draft asks to buy (none: not asked). */
  exposureRequested: number | null
  /** How the reward reaches the taker (Q22); a prize at the sponsor's place is described. */
  rewardMethod: RewardMethod
  redeemDescription: string | null
  /** Q123e: the prize's name the takers see ("古树普洱试饮装 1 份"); none for the Kudos and cash. */
  prizeName: string | null
  /** P25: the series it is an issue of and its number (「一叶一山 · 第 3 期」); both or neither. */
  series: string | null
  issueNo: number | null
  /** Q89b-1: the confirmed purchase of another sponsor's goods the prize is (none: the sponsor's own prize). */
  benefitPurchaseId: string | null
  /** A digital prize (Q33): how it reaches the winner, what it is, and the days a sponsor has to send one by hand. */
  digitalDelivery: DigitalDelivery | null
  digitalDescription: string | null
  digitalSendDays: number | null
  /** Who may answer (Q25). */
  audience: Audience
  /** S11q: where it appears. */
  placement: Placement
  /** IP-REGION: the address (IP) must be in the regions too, to start and to open a digital prize. */
  regionsByAddress?: boolean
  /** Q70: "referrals welcome"; null when not. */
  referral: ReferralPolicy | null
  /** Q73b: the languages offered, the main one first (none: the version's base only), and the texts in them. */
  languages: ContentLanguage[]
  translations: Partial<Record<ContentLanguage, Partial<Record<PublicationTextField, string>>>>
  /** Q73c: the hash of the base text each stored translation was made from. */
  translationHashes?: Partial<Record<ContentLanguage, Partial<Record<PublicationTextField, string>>>>
  fullScore: number | null
  maxReward: string | null
  maxSpend: string | null
  status: PublicationStatus
  rejectReason: string | null
  rejectCode: string | null
  submittedAt: string | null
  approvedAt: string | null
  pausedAt: string | null
  /** Who paused it: 'SPONSOR' or 'ADMIN' (Q10b: only an administrator resumes what an administrator paused). */
  pausedBy: string | null
  /** The reason an administrator gave for pausing, resuming or ending it. */
  adminReason: string | null
  endedAt: string | null
  endReason: string | null
  /** A switch to another version of the quiz in review (Q51): the version, its label and since when; none without. */
  pendingVersionId: string | null
  pendingVersionLabel: string | null
  pendingSince: string | null
  /** Why the last switch did not happen: the reviewer's reason, or a code when it was dropped (ended, taken down). */
  switchRejectReason: string | null
  switchRejectCode: string | null
  /** The number of changes; sent back as `baseRevision`. */
  revision: number
  editedAt: string
  copiedFrom: string | null
  /** F-S9: what it adds to and removes from its version's topics. */
  topicChanges?: TopicChanges
  /** F-S12: the video another Sponsor shares that it picked; null: none. */
  sharedVideoId?: string | null
  /** F-S2b1: the knowledge map and node it is bound to; null: none (F-C4 carries them in a sponsor package). */
  treeId?: string | null
  treeNodeId?: string | null
  /** Q127: what it publishes: a quiz or survey version (`QUIZ`, also when the column is empty) or one video. */
  form?: PublicationForm_
  /** Q127 (a video publication): the video copied from the library, its length and shape, and the asset it came from. */
  video?: string | null
  videoDurationSec?: number | null
  videoVertical?: boolean | null
  videoAssetId?: string | null
  /** Q127: the one line under the title, in the base language and (`leads`) in the others. */
  lead?: string | null
  leads?: Partial<Record<ContentLanguage, string>>
  /** Q127: the Takers it is booked for. */
  viewsPlanned?: number | null
  /** Q127 (G): the quiz draft 「给这条视频加上题目」 made. */
  questionsQuizId?: string | null
}

/** Q127: `QbPublication.form`. */
export type PublicationForm_ = 'QUIZ' | 'VIDEO'
/** Q127 (contract §2): the three kinds every list tells apart. */
export type PublicationKind = 'QUIZ' | 'SURVEY' | 'VIDEO'
export const PUBLICATION_KINDS: readonly PublicationKind[] = ['QUIZ', 'SURVEY', 'VIDEO']
export const kindOfPublication = (value: unknown): PublicationKind =>
  PUBLICATION_KINDS.find((kind) => kind === value) ?? 'QUIZ'

/** F-S9: a publication's changes of its version's topics (backend `TopicRules.Changes`). */
export interface TopicChanges {
  add: string[]
  remove: string[]
  customAdd: string[]
  customRemove: string[]
}

export const NO_TOPIC_CHANGES: TopicChanges = { add: [], remove: [], customAdd: [], customRemove: [] }

/** The changes a column holds (a JSON object of lists); none when absent or unreadable. */
export function topicChangesOf(value: unknown): TopicChanges {
  if (typeof value !== 'string' || value === '') return NO_TOPIC_CHANGES
  try {
    const parsed = JSON.parse(value) as Partial<Record<keyof TopicChanges, unknown>>
    const list = (key: keyof TopicChanges) => (Array.isArray(parsed[key]) ? (parsed[key] as unknown[]).map(String) : [])
    return { add: list('add'), remove: list('remove'), customAdd: list('customAdd'), customRemove: list('customRemove') }
  } catch {
    return NO_TOPIC_CHANGES
  }
}

/** F-S9: all a draft's changes of its version's topics (at the revision the page edited). */
export const setPublicationTopics = (publicationId: string, baseRevision: number | null, changes: TopicChanges) =>
  runProcess<PublicationOutput>(PUBLISHING_PROCESS.topicsSet, { publicationId, baseRevision, ...changes })


/** A publication with its tiers in their order. */
export interface PublicationDetail {
  publication: Publication
  tiers: Tier[]
}

/** A row of `qb.sponsor.publications` (M-34). */
export interface PublicationRow {
  publicationId: string
  name: string
  quizTitle: string | null
  /** The quiz's cover as its version keeps it (Q34b); none for a draft without a version. */
  cover: string | null
  versionLabel: string | null
  status: PublicationStatus
  rewardMethod: RewardMethod
  audience: Audience
  /** S11q: 「仅扫码/链接」 and the row's QR code button. */
  placement: Placement
  regions: string[]
  starts: number
  completions: number
  /**
   * Q119a: the completions that passed; one attempt per Taker, so the Takers who passed it: 2026-12-15 (one-source
   * audit §2.1) the one number every page shows of it (「N 人合格」), the preview too.
   */
  passes: number
  winners: number
  maxWinners: number | null
  /** S1: what one winner's reward is worth (the publication's highest reward); absent where not read. */
  rewardValue?: string | null
  /** P29 (S7-3): the smallest reward a tier pays (tiers paying nothing left out); absent where not read. */
  minReward?: string | null
  /** Q119p (S10): the prize's name (「试饮装还剩 38 / 50 份」); none for points or cash. */
  prizeName?: string | null
  /** P25 (S10-S12, S33): its series and issue (「… · 第 4 期」); none in no series. */
  series?: string | null
  issueNo?: number | null
  /** Q119p: the graph and node it is bound to, in each language (「绑定茶山「遮阴树与生物多样性」」). */
  treeName?: I18nText | null
  nodeName?: I18nText | null
  /** The language the bound map was written in (the three languages): what its names fall back to; null: unknown. */
  treeOriginal?: string | null
  /** Q119p: how many answered and have not lit its node (the daily count, the caller's own graph, from the minimum group). */
  waiting?: number | null
  /** P30 (S10 「高级茶客专享」): the tier levels its 「是我的哪一层」 condition names, in each language; none without one. */
  tiers?: I18nText[] | null
  spent: string
  /** Q88b: the entry fees its takers paid. */
  entryFees: string
  budgetCap: string | null
  maxSpend: string | null
  /** Live but the sponsor's wallet cannot pay the highest reward (or rewards are pending), or underfunded. */
  fundsShort: boolean
  startAt: string | null
  endAt: string | null
  rejectReason: string | null
  rejectCode: string | null
  editedAt: string
  /** Q127 (contract §2): a quiz, a survey or one video; a draft with no version yet is a quiz. */
  kind?: PublicationKind
  /** Q127 (a video publication): the Takers booked and those who watched it, and its video. */
  viewsPlanned?: number | null
  views?: number
  video?: string | null
  videoDurationSec?: number | null
  videoVertical?: boolean | null
  submittedAt?: string | null
  /** Q127: a video that gave no end date (its `endAt` is then the longest run, never shown as a date). */
  openEnded?: boolean
  /** When it did end. */
  endedAt?: string | null
}

/** `PublicationProcesses.TierInput`: an existing tier by `tierId`, a new one without. */
export interface TierInput {
  tierId: string | null
  fromScore: number
  toScore: number
  reward: number
}

/** `PublicationProcesses.SaveInput`: every field is written as given (empty clears it; the time limit is then the version's). */
export interface SaveInput {
  /** Q89b-1: the purchase a prize collected at a provider's place is (none: the sponsor's own). */
  benefitPurchaseId?: string | null
  publicationId: string | null
  versionId: string | null
  name: string
  /** Q64: the publication's own cover (a `qb.content.image` file); null shows the version's. Sent with each save. */
  cover: string | null
  /** Q98b: its own cover in languages it offers besides its base, the whole set. */
  covers?: Partial<Record<ContentLanguage, string>>
  regions: string[]
  startAt: string | null
  endAt: string | null
  timeLimitSec: number | null
  passScore: number | null
  /** Q81: the questions drawn per taker; null asks all of them. */
  pickCount: number | null
  /** F-S7: drawn by difficulty, how many of each; the server then draws their sum. Not given: not by difficulty. */
  pickByDifficulty?: Partial<Record<Difficulty, number>>
  /** QB5: drawn by group, how many of each; the server then draws their sum. Not given: not by group. */
  pickByGroup?: Record<string, number>
  /** Q88b: the entry fee (0: none); the server refuses one while the switch is off. */
  entryFee: number
  budgetCap: number | null
  maxWinners: number | null
  /** F-M8: the exposures to buy with another's shared video (none: not asked); the server checks the least. */
  exposureRequested?: number | null
  /** The whole list in its order. */
  tiers: TierInput[]
  baseRevision: number | null
  rewardMethod: RewardMethod
  redeemDescription: string | null
  /** Q123e: the prize's name, with a prize collected at the Sponsor's place or a digital one only. */
  prizeName?: string | null
  /** P25: the series it is an issue of and its number, both or neither (the whole draft is saved: always sent). */
  series?: string | null
  issueNo?: number | null
  /**
   * Q33, with a digital prize only. The shared content is a secret the server seals and never reads back: left out
   * (blank in the form), the one saved stays.
   */
  digitalDelivery?: DigitalDelivery | null
  digitalDescription?: string | null
  digitalSendDays?: number | null
  digitalContent?: string
  audience: Audience
  /** S11q: where it appears; left out is the feed. */
  placement?: Placement
  /** IP-REGION: also want the address in the regions; left out is no. */
  regionsByAddress?: boolean
  /** Q70: "referrals welcome", whole; null for not welcome. */
  referral?: ReferralInput | null
  /** Q73b: the languages offered, the main one first (none: the version's base only). */
  languages?: ContentLanguage[] | null
  /** Q73b: the publication's texts in each offered language other than the base, the whole set. */
  translations?: Partial<Record<ContentLanguage, Partial<Record<PublicationTextField, string>>>> | null
  /** F-S3d (F-S2b1): the knowledge map node it is bound to, both or neither (`PublicationNodes`). */
  treeId?: string | null
  treeNodeId?: string | null
  /** F-C1b: the assets of the library parts of the draft are still copies of (`PublicationAssets`); none: none changes. */
  assets?: PublicationAssets
}

/** `PublicationProcesses.PublicationAssets`: each place's asset, or none. */
export interface PublicationAssets {
  coverAssetId?: string | null
  redeemAssetId?: string | null
  digitalAssetId?: string | null
  referralAssetId?: string | null
  prizeAssetId?: string | null
}

/** Q73b: the publication's own texts that are translated (`PublicationLanguages.FIELDS`). */
export type PublicationTextField = 'name' | 'redeemDescription' | 'digitalDescription' | 'referralDescription'
  | 'prizeName' | 'series'
export const PUBLICATION_TEXT_FIELDS: readonly PublicationTextField[] = ['name', 'redeemDescription',
  'digitalDescription', 'referralDescription', 'prizeName', 'series']

/** The languages of a column (`zh,en`), the platform's only, in its order. */
export function languagesOf(value: unknown): ContentLanguage[] {
  return String(value ?? '').split(',').map((l) => l.trim())
    .filter((l): l is ContentLanguage => (CONTENT_LANGUAGES as readonly string[]).includes(l))
}

/** Q73c: the stored translations' hashes of the base texts they translate, by language and field. */
export function translationHashesOf(value: unknown):
  Partial<Record<ContentLanguage, Partial<Record<PublicationTextField, string>>>> {
  if (value == null || value === '') return {}
  try {
    const parsed = JSON.parse(String(value)) as Record<string, Record<string, { hash?: string }>>
    const out: Partial<Record<ContentLanguage, Partial<Record<PublicationTextField, string>>>> = {}
    for (const [language, fields] of Object.entries(parsed)) {
      if (!(CONTENT_LANGUAGES as readonly string[]).includes(language)) continue
      const hashes: Partial<Record<PublicationTextField, string>> = {}
      for (const [field, entry] of Object.entries(fields ?? {})) {
        if ((PUBLICATION_TEXT_FIELDS as readonly string[]).includes(field) && entry?.hash) {
          hashes[field as PublicationTextField] = entry.hash
        }
      }
      out[language as ContentLanguage] = hashes
    }
    return out
  } catch {
    return {}
  }
}

/** The stored translations' texts (`{lang: {field: {text, hash}}}`), by language and field. */
export function translationsOf(value: unknown):
  Partial<Record<ContentLanguage, Partial<Record<PublicationTextField, string>>>> {
  if (value == null || value === '') return {}
  try {
    const parsed = JSON.parse(String(value)) as Record<string, Record<string, { text?: string }>>
    const out: Partial<Record<ContentLanguage, Partial<Record<PublicationTextField, string>>>> = {}
    for (const [language, fields] of Object.entries(parsed)) {
      if (!(CONTENT_LANGUAGES as readonly string[]).includes(language)) continue
      const texts: Partial<Record<PublicationTextField, string>> = {}
      for (const [field, text] of Object.entries(fields)) {
        if ((PUBLICATION_TEXT_FIELDS as readonly string[]).includes(field) && text?.text) {
          texts[field as PublicationTextField] = text.text
        }
      }
      out[language as ContentLanguage] = texts
    }
    return out
  } catch {
    return {}
  }
}

/** Q70: `PublicationProcesses.ReferralInput`. */
export interface ReferralInput {
  quota: number | null
  method: RewardMethod
  amount: number | null
  description: string | null
  referrerRequires: ReferrerRequirement
  refereeRules: string[]
  days: number | null
}

export type ReferrerRequirement = 'NONE' | 'ANSWERED' | 'PASSED'
export const REFERRER_REQUIREMENTS: readonly ReferrerRequirement[] = ['NONE', 'ANSWERED', 'PASSED']
/** `publishing.RefereeRules.ALL`, in its order; a new referral ticks `NOT_REGULAR` (only a default). */
export const REFEREE_RULES = ['NOT_REGULAR', 'NEW_TO_PLATFORM', 'MATCHES_AUDIENCE', 'SAME_REGION_AS_REFERRER'] as const
export const DEFAULT_REFEREE_RULES = ['NOT_REGULAR']

/** One problem submitting would be refused for, in the caller's language (`SaveOutput.Problem`). */
export interface Problem {
  field: string | null
  code: string
  message: string
  params: Record<string, unknown> | null
}

/** `SaveOutput`: the draft after a save or a copy, with what the wizard's last step shows. */
export interface SaveOutput {
  publicationId: string
  status: PublicationStatus
  revision: number
  editedAt: string
  fullScore: number | null
  maxReward: string | null
  maxSpend: string | null
  tierIds: string[]
  /** Empty when the publication can be submitted. */
  problems: Problem[]
}

/** `PublicationOutput`: a publication after a process moved it. */
export interface PublicationOutput {
  publicationId: string
  status: PublicationStatus
  revision: number
  /** `PENDING`, `APPROVED` or `NOT_REQUIRED` when submitting asked for a review. */
  approval: string | null
  approvalRequestId: string | null
}

type Row = Record<string, unknown>

const num = (value: unknown): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}
const numOrNull = (value: unknown): number | null => (value == null || value === '' ? null : num(value))
const str = (value: unknown): string | null => (value == null ? null : String(value))
const bool = (value: unknown): boolean => value === true || value === 'true'

/** A reward method as the server writes it; the platform's for a row from before Q22. */
export const methodOf = (value: unknown): RewardMethod =>
  (REWARD_METHODS as readonly string[]).includes(String(value)) ? (value as RewardMethod) : 'PLATFORM'

/**
 * IP-REGION: whether looking at the address means anything (`region.AddressRegions.applies`): a public publication whose
 * regions are not everyone's.
 */
export const addressCounts = (audience: Audience, regions: readonly string[]): boolean =>
  audience === 'PUBLIC' && regions.length > 0 && !regions.includes('GLOBAL')

/** The regions of their written form (`GLOBAL,JP`). */
export const regionsOf = (value: unknown): string[] => (value == null || value === '' ? [] : String(value).split(','))

/** Q98b: the publication's own covers per language, as its fields hold them. */
export function coversOf(row: Row): Partial<Record<ContentLanguage, string>> {
  const covers: Partial<Record<ContentLanguage, string>> = {}
  for (const [language, field] of [['ja', 'coverJa'], ['zh', 'coverZh'], ['en', 'coverEn']] as const) {
    const file = str(row[field])
    if (file) covers[language] = file
  }
  return covers
}

export function toPublication(row: Row): Publication {
  return {
    publicationId: String(row.publicationId),
    name: String(row.name ?? ''),
    cover: str(row.cover),
    covers: coversOf(row),
    quizId: str(row.quizId),
    versionId: str(row.versionId),
    versionLabel: str(row.versionLabel),
    regions: regionsOf(row.regions),
    startAt: str(row.startAt),
    endAt: str(row.endAt),
    timeLimitSec: numOrNull(row.timeLimitSec),
    passScore: numOrNull(row.passScore),
    pickCount: numOrNull(row.pickCount),
    pickByDifficulty: quotasOf(row.pickByDifficulty),
    pickByGroup: groupQuotasOf(row.pickByGroup),
    entryFee: numOrNull(row.entryFee) ?? 0,
    budgetCap: str(row.budgetCap),
    maxWinners: numOrNull(row.maxWinners),
    exposureRequested: numOrNull(row.exposureRequested),
    rewardMethod: methodOf(row.rewardMethod),
    redeemDescription: str(row.redeemDescription),
    prizeName: str(row.prizeName),
    series: str(row.series),
    issueNo: numOrNull(row.issueNo),
    benefitPurchaseId: str(row.benefitPurchaseId),
    digitalDelivery: deliveryOf(row.digitalDelivery),
    digitalDescription: str(row.digitalDescription),
    digitalSendDays: numOrNull(row.digitalSendDays),
    audience: audienceOf(row.audience),
    placement: placementOf(row.placement),
    regionsByAddress: row.regionsByAddress === true || row.regionsByAddress === 'true',
    referral: referralPolicy(row.referral),
    languages: languagesOf(row.languages),
    translations: translationsOf(row.translations),
    translationHashes: translationHashesOf(row.translations),
    fullScore: numOrNull(row.fullScore),
    maxReward: str(row.maxReward),
    maxSpend: str(row.maxSpend),
    status: (row.status as PublicationStatus) ?? 'DRAFT',
    rejectReason: str(row.rejectReason),
    rejectCode: str(row.rejectCode),
    submittedAt: str(row.submittedAt),
    approvedAt: str(row.approvedAt),
    pausedAt: str(row.pausedAt),
    pausedBy: str(row.pausedBy),
    adminReason: str(row.adminReason),
    endedAt: str(row.endedAt),
    endReason: str(row.endReason),
    pendingVersionId: str(row.pendingVersionId),
    pendingVersionLabel: str(row.pendingVersionLabel),
    pendingSince: str(row.pendingSince),
    switchRejectReason: str(row.switchRejectReason),
    switchRejectCode: str(row.switchRejectCode),
    revision: num(row.revision),
    editedAt: String(row.editedAt ?? ''),
    copiedFrom: str(row.copiedFrom),
    topicChanges: topicChangesOf(row.topicChanges),
    sharedVideoId: str(row.sharedVideoId),
    treeId: str(row.treeId),
    treeNodeId: str(row.treeNodeId),
    form: row.form === 'VIDEO' ? 'VIDEO' : 'QUIZ',
    video: str(row.video),
    videoDurationSec: numOrNull(row.videoDurationSec),
    videoVertical: row.videoVertical == null ? null : bool(row.videoVertical),
    videoAssetId: str(row.videoAssetId),
    lead: str(row.lead),
    leads: leadsOf(row.translations),
    viewsPlanned: numOrNull(row.viewsPlanned),
    questionsQuizId: str(row.questionsQuizId),
  }
}

/** Q127: a video publication's one-line descriptions in the languages besides its base (`translations.<lang>.lead`). */
function leadsOf(value: unknown): Partial<Record<ContentLanguage, string>> {
  if (value == null || value === '') return {}
  try {
    const parsed = (typeof value === 'string' ? JSON.parse(value) : value) as Record<string, { lead?: { text?: string } }>
    const out: Partial<Record<ContentLanguage, string>> = {}
    for (const language of CONTENT_LANGUAGES) {
      const text = parsed?.[language]?.lead?.text
      if (text) out[language] = text
    }
    return out
  } catch {
    return {}
  }
}

export function toTiers(rows: Row[]): Tier[] {
  return [...rows].sort((a, b) => num(a.seq) - num(b.seq)).map((row) => ({
    tierId: String(row.tierId),
    fromScore: num(row.fromScore),
    toScore: num(row.toScore),
    reward: String(row.reward ?? '0'),
  }))
}

/** The most rows a dataset answers at once (the platform's page limit); a publication has at most 20 tiers. */
const PAGE = 100

/**
 * A publication with its tiers, from the sponsor's datasets; null when it is not theirs (or deleted): the datasets
 * show only the sponsor's own rows.
 */
export async function readPublication(publicationId: string): Promise<PublicationDetail | null> {
  const [publication, tiers] = await Promise.all([readPublicationRow(publicationId), readTierRows(publicationId)])
  return publication ? { publication: toPublication(publication), tiers: toTiers(tiers) } : null
}

/**
 * S14: the latest publication made from a quiz (its key is a UUIDv7, so the largest is the newest), with its tiers; null
 * when the quiz was never published. A quiz draft's preview takes its pass mark and what a pass earns from it.
 */
export async function readLatestPublicationOf(quizId: string): Promise<PublicationDetail | null> {
  const page = await unwrap(api.POST('/api/datasets/{resourceId}/query', {
    params: { path: { resourceId: PUBLISHING_DATASET.publication } },
    body: { limit: 10, filters: [{ field: 'quizId', op: 'eq', value: quizId }],
      sorts: [{ field: 'publicationId', asc: false }] },
  }))
  // S-4 (A14): the newest one that has a pass mark (a newer draft may not have one yet), else the newest.
  const items = page.items ?? []
  const row = items.find((item) => (item.attributes as Row | undefined)?.passScore != null) ?? items[0]
  if (!row) return null
  return { publication: toPublication((row.attributes ?? {}) as Row), tiers: toTiers(await readTierRows(String(row.id))) }
}

/** The publication's own row by its key; null when the sponsor's dataset does not have it. */
async function readPublicationRow(publicationId: string): Promise<Row | null> {
  const { data, error, response } = await api.GET('/api/datasets/{resourceId}/entities/{id}', {
    params: { path: { resourceId: PUBLISHING_DATASET.publication, id: publicationId } },
  })
  if (response.status === 404) return null
  if (error !== undefined || !data) throw await toApiError(response, error)
  return (data.attributes ?? {}) as Row
}

async function readTierRows(publicationId: string): Promise<Row[]> {
  const page = await unwrap(api.POST('/api/datasets/{resourceId}/query', {
    params: { path: { resourceId: PUBLISHING_DATASET.tier } },
    body: { limit: PAGE, filters: [{ field: 'publicationId', op: 'eq', value: publicationId }],
      sorts: [{ field: 'seq', asc: true }] },
  }))
  return (page.items ?? []).map((item) => (item.attributes ?? {}) as Row)
}

export interface PublicationSearch {
  q?: string
  status?: PublicationStatus | null
  /** Q119a: only these states (a group of the list: running, scheduled and in review, …); with `status`, both apply. */
  statuses?: readonly PublicationStatus[]
  /** Only the running publications whose exposures bought are running low (the home's to-do item). */
  exposureLow?: boolean
  sorts?: Sort[]
  offset: number
  limit: number
  /** Q119p: only this publication. */
  publicationId?: string
  /** Q127 (V3): only this kind. */
  kind?: PublicationKind | null
}

/** A text in each language as a template gives it (JSON as text, or the object); null when none. */
/** P30: the levels' names, a JSON array of names by language (none: no 「是我的哪一层」 condition). */
function tiersOf(value: unknown): I18nText[] | null {
  if (value == null) return null
  try {
    const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed.filter((name) => name && typeof name === 'object') as I18nText[] : null
  } catch {
    return null
  }
}


/** The sponsor's publications, one page, counted. */
export async function searchPublications({ q, status, statuses, exposureLow, sorts, offset, limit,
  publicationId, kind }: PublicationSearch) {
  const text = q?.trim()
  const filters: Filter[] = status ? [{ field: 'status', op: 'eq', value: status }] : []
  // Q119p: one publication's row (the draft page's 「（23 人在等）」).
  if (publicationId) filters.push({ field: 'publicationId', op: 'eq', value: publicationId })
  if (statuses) filters.push({ field: 'status', op: 'in', values: [...statuses] })
  if (kind) filters.push({ field: 'kind', op: 'eq', value: kind })
  const page = await runQuery<Row>(PUBLISHING_TEMPLATE.publications, {
    params: { ...(text ? { q: text } : {}), ...(exposureLow ? { exposureLow: true } : {}) },
    filters,
    sorts,
    offset,
    limit,
    count: true,
  })
  return {
    total: page.total,
    items: page.items.map((row): PublicationRow => ({
      publicationId: String(row.publicationId),
      name: String(row.name ?? ''),
      quizTitle: str(row.quizTitle),
      cover: str(row.cover),
      versionLabel: str(row.versionLabel),
      status: (row.status as PublicationStatus) ?? 'DRAFT',
      rewardMethod: methodOf(row.rewardMethod),
      audience: audienceOf(row.audience),
      placement: placementOf(row.placement),
      regions: regionsOf(row.regions),
      starts: num(row.starts),
      completions: num(row.completions),
      passes: num(row.passes),
      winners: num(row.winners),
      maxWinners: numOrNull(row.maxWinners),
      rewardValue: str(row.rewardValue),
      minReward: str(row.minReward),
      prizeName: str(row.prizeName),
      series: str(row.series),
      issueNo: numOrNull(row.issueNo),
      treeName: i18nTextOf(row.treeName),
      nodeName: i18nTextOf(row.nodeName),
      treeOriginal: str(row.treeOriginal),
      waiting: numOrNull(row.waiting),
      tiers: tiersOf(row.tiers),
      spent: String(row.spent ?? '0'),
      entryFees: String(row.entryFees ?? '0'),
      budgetCap: str(row.budgetCap),
      maxSpend: str(row.maxSpend),
      fundsShort: bool(row.fundsShort),
      startAt: str(row.startAt),
      endAt: str(row.endAt),
      rejectReason: str(row.rejectReason),
      rejectCode: str(row.rejectCode),
      editedAt: String(row.editedAt ?? ''),
      kind: kindOfPublication(row.kind),
      viewsPlanned: numOrNull(row.viewsPlanned),
      views: num(row.views),
      video: str(row.video),
      videoDurationSec: numOrNull(row.videoDurationSec),
      videoVertical: row.videoVertical == null ? null : bool(row.videoVertical),
      submittedAt: str(row.submittedAt),
      openEnded: row.openEnded === true,
      endedAt: str(row.endedAt),
    })),
  }
}

/** The labels of publication states, end reasons and regions, in the request's language. */
export const readPublicationStatuses = (): Promise<DictionaryItem[]> => readDictionary(PUBLISHING_DICTIONARY.status)
export const readEndReasons = (): Promise<DictionaryItem[]> => readDictionary(PUBLISHING_DICTIONARY.endReason)
export const readRegions = (): Promise<DictionaryItem[]> => readDictionary(PUBLISHING_DICTIONARY.region)
export const readRewardMethods = (): Promise<DictionaryItem[]> => readDictionary(PUBLISHING_DICTIONARY.rewardMethod)
export const readCashStatuses = (): Promise<DictionaryItem[]> => readDictionary(PUBLISHING_DICTIONARY.cashStatus)
export const readDigitalDeliveries = (): Promise<DictionaryItem[]> =>
  readDictionary(PUBLISHING_DICTIONARY.digitalDelivery)
export const readDigitalStatuses = (): Promise<DictionaryItem[]> => readDictionary(PUBLISHING_DICTIONARY.digitalStatus)
export const readDigitalCodeStatuses = (): Promise<DictionaryItem[]> =>
  readDictionary(PUBLISHING_DICTIONARY.digitalCodeStatus)
export const readAudiences = (): Promise<DictionaryItem[]> => readDictionary(PUBLISHING_DICTIONARY.audience)
export const readInvitationStatuses = (): Promise<DictionaryItem[]> =>
  readDictionary(PUBLISHING_DICTIONARY.invitationStatus)

/** What the sponsor may publish with now (Q22, Q28), from `qb.sponsor.reward-methods`. */
export interface RewardSettings {
  /** The methods, in the fixed order; empty when nothing is allowed yet. */
  methods: RewardMethod[]
  /** Whether an administrator set them for this sponsor (otherwise the platform's default applies). */
  own: boolean
  /** The highest reward one attempt may win, in Kudos; null for no cap. */
  maxRewardPerAttempt: number | null
  /** Q125: the cap of a cash reward, the lower of the above and the limit the operator set; null for no cap. */
  maxCashPerAttempt: number | null
  /** Q88b: whether a quiz may charge an entry fee now (the switch); the server refuses one otherwise. */
  entryFeeEnabled: boolean
}

/**
 * The reward methods the sponsor may publish with (Q22): their own row of the setting, or without one the platform's
 * default parameter (Q28), and the highest reward per attempt. The server checks again when a draft is saved and
 * submitted.
 */
export async function readRewardSettings(firstLaunch = false): Promise<RewardSettings> {
  // F-F10a: on production and staging the Kudos reward switch not published counts as off; the server says it to the
  // template only through this parameter (what the console offers; the processes decide from their own environment).
  const row = (await runQuery<Row>(PUBLISHING_TEMPLATE.rewardMethods, { limit: 1, params: { firstLaunch } }))
    .items[0] ?? {}
  // Names that are no method are dropped, as the server drops them (a typo allows less, never more).
  const named = String(row.methods ?? '').split(',').map((name) => name.trim())
  const max = row.maxRewardPerAttempt == null || row.maxRewardPerAttempt === '' ? null : Number(row.maxRewardPerAttempt)
  const cash = row.maxCashPerAttempt == null || row.maxCashPerAttempt === '' ? null : Number(row.maxCashPerAttempt)
  return {
    methods: REWARD_METHODS.filter((method) => named.includes(method)),
    own: row.own === true || row.own === 'true',
    maxRewardPerAttempt: max != null && Number.isFinite(max) && max > 0 ? max : null,
    maxCashPerAttempt: cash != null && Number.isFinite(cash) && cash > 0 ? cash : null,
    entryFeeEnabled: row.entryFeeEnabled === true || row.entryFeeEnabled === 'true',
  }
}

/**
 * 2026-12-15 (one-source audit §2.1): how many Takers passed the publication, from the list's row of it (the counter
 * every page reads); 0 for one not on the list (a draft has no counter yet).
 */
export async function readPassed(publicationId: string): Promise<number> {
  const page = await runQuery<Row>(PUBLISHING_TEMPLATE.publications, {
    filters: [{ field: 'publicationId', op: 'eq', value: publicationId }], limit: 1 })
  return num(page.items[0]?.passes)
}

/** Q88b: the entry fees a publication's takers paid, from the list's row of it. */
export async function readEntryFeesCollected(publicationId: string): Promise<string> {
  const page = await runQuery<Row>(PUBLISHING_TEMPLATE.publications, {
    filters: [{ field: 'publicationId', op: 'eq', value: publicationId }], limit: 1 })
  return String(page.items[0]?.entryFees ?? '0')
}

/** The query key of {@link readRewardSettings}: the wizard and the console's frame share one read. */
export const REWARD_SETTINGS_QUERY = ['qb', 'reward-methods', 'allowed'] as const

// ---- cash rewards (Q22) -------------------------------------------------------------------------------------------

/** `reward.CashRewardStatus` (dictionary `cash-reward-status`). */
export type CashStatus = 'DUE' | 'MARKED_PAID' | 'CONFIRMED' | 'DISPUTED' | 'OVERDUE' | 'VOID'
export const CASH_STATUSES: readonly CashStatus[] = ['DUE', 'MARKED_PAID', 'CONFIRMED', 'DISPUTED', 'OVERDUE', 'VOID']

/** A row of `qb.sponsor.cash-rewards`: what the sponsor owes a taker for one attempt, and where it stands. */
export interface CashRewardRow {
  cashRewardId: string
  code: string
  publicationId: string
  publicationName: string
  takerName: string | null
  amount: string
  status: CashStatus
  dueAt: string
  payBy: string | null
  markedPaidAt: string | null
  markedPaidNote: string | null
  confirmBy: string | null
  confirmedAt: string | null
  disputedAt: string | null
  disputeNote: string | null
  resolution: string | null
  resolveNote: string | null
}

export interface CashRewardSearch {
  q?: string
  status?: CashStatus | null
  offset: number
  limit: number
}

export async function searchCashRewards({ q, status, offset, limit }: CashRewardSearch) {
  const text = q?.trim()
  const page = await runQuery<Row>(PUBLISHING_TEMPLATE.cashRewards, {
    params: text ? { q: text } : {},
    filters: status ? [{ field: 'status', op: 'eq', value: status }] : [],
    offset,
    limit,
    count: true,
  })
  return {
    total: page.total,
    items: page.items.map((row): CashRewardRow => ({
      cashRewardId: String(row.cashRewardId),
      code: String(row.code ?? ''),
      publicationId: String(row.publicationId),
      publicationName: String(row.publicationName ?? ''),
      takerName: str(row.takerName),
      amount: String(row.amount ?? '0'),
      status: (CASH_STATUSES as readonly string[]).includes(String(row.status)) ? (row.status as CashStatus) : 'DUE',
      dueAt: String(row.dueAt ?? ''),
      payBy: str(row.payBy),
      markedPaidAt: str(row.markedPaidAt),
      markedPaidNote: str(row.markedPaidNote),
      confirmBy: str(row.confirmBy),
      confirmedAt: str(row.confirmedAt),
      disputedAt: str(row.disputedAt),
      disputeNote: str(row.disputeNote),
      resolution: str(row.resolution),
      resolveNote: str(row.resolveNote),
    })),
  }
}

/** The sponsor handed the taker the cash: `QB_CASH_REWARD_MARK_PAID`, with a note for the record. */
export const markCashPaid = (cashRewardId: string, note: string) =>
  runProcess<{ cashRewardId: string; status: CashStatus; revision: number }>(PUBLISHING_PROCESS.cashMarkPaid,
    { cashRewardId, note: note.trim() || null })

// ---- digital prizes (Q33) -----------------------------------------------------------------------------------------

/** `reward.DigitalPrizeStatus` (dictionary `digital-prize-status`). */
export type DigitalStatus = 'DUE' | 'DELIVERED' | 'CONFIRMED' | 'DISPUTED' | 'OVERDUE' | 'VOID'
export const DIGITAL_STATUSES: readonly DigitalStatus[] = ['DUE', 'DELIVERED', 'CONFIRMED', 'DISPUTED', 'OVERDUE', 'VOID']

/** `reward.DigitalCodeStatus` (dictionary `digital-code-status`): a code of a pool. */
export type DigitalCodeStatus = 'AVAILABLE' | 'ISSUED' | 'REVOKED'
export const DIGITAL_CODE_STATUSES: readonly DigitalCodeStatus[] = ['AVAILABLE', 'ISSUED', 'REVOKED']

/** How many codes one call of `QB_DIGITAL_CODES_LOAD` takes, and how long each may be. */
export const DIGITAL_CODES_PER_LOAD = 1000
export const DIGITAL_CODE_LENGTH = 200

/** The counts of a publication's code pool (`qb.sponsor.digital-pool-summary`). */
export interface DigitalPoolSummary {
  available: number
  issued: number
  revoked: number
}

/**
 * A row of `qb.sponsor.digital-codes`: a code of the pool without the code itself, which is sealed on the server;
 * the hint is its last four characters (none for a short code).
 */
export interface DigitalCodeRow {
  codeId: string
  seq: number
  hint: string | null
  status: DigitalCodeStatus
  loadedAt: string
  issuedAt: string | null
  revokedAt: string | null
}

/** A row of `qb.sponsor.digital-prizes`: what a taker won from the sponsor, and where it stands. */
export interface DigitalPrizeRow {
  digitalPrizeId: string
  publicationId: string
  publicationName: string
  takerName: string | null
  amount: string
  description: string | null
  delivery: DigitalDelivery | null
  hint: string | null
  status: DigitalStatus
  dueAt: string
  sendBy: string | null
  deliveredAt: string | null
  /** 'SYSTEM' when the platform handed over a code, 'SPONSOR' when the sponsor sent it. */
  deliveredBy: string | null
  openedAt: string | null
  confirmBy: string | null
  confirmedAt: string | null
  disputedAt: string | null
  disputeNote: string | null
  resolution: string | null
  resolveNote: string | null
}

/**
 * Q89b-2: the provider of another sponsor's digital product reads the pool through its own templates (`provided`);
 * the publisher through the sponsor's.
 */
const poolTemplates = (provided: boolean) => provided
  ? { summary: BENEFIT_TEMPLATE.digitalPoolSummary, codes: BENEFIT_TEMPLATE.digitalCodes }
  : { summary: PUBLISHING_TEMPLATE.digitalPoolSummary, codes: PUBLISHING_TEMPLATE.digitalCodes }

export async function readDigitalPoolSummary(publicationId: string, provided = false): Promise<DigitalPoolSummary> {
  const page = await runQuery<Row>(poolTemplates(provided).summary, { params: { publicationId }, limit: 1 })
  const row = page.items[0] ?? {}
  return { available: num(row.available), issued: num(row.issued), revoked: num(row.revoked) }
}

export interface DigitalCodeSearch {
  publicationId: string
  status?: DigitalCodeStatus | null
  offset: number
  limit: number
  provided?: boolean
}

export async function searchDigitalCodes({ publicationId, status, offset, limit, provided = false }: DigitalCodeSearch) {
  const page = await runQuery<Row>(poolTemplates(provided).codes, {
    params: { publicationId },
    filters: status ? [{ field: 'status', op: 'eq', value: status }] : [],
    offset,
    limit,
    count: true,
  })
  return {
    total: page.total,
    items: page.items.map((row): DigitalCodeRow => ({
      codeId: String(row.codeId),
      seq: num(row.seq),
      hint: str(row.hint),
      status: (DIGITAL_CODE_STATUSES as readonly string[]).includes(String(row.status))
        ? (row.status as DigitalCodeStatus) : 'AVAILABLE',
      loadedAt: String(row.loadedAt ?? ''),
      issuedAt: str(row.issuedAt),
      revokedAt: str(row.revokedAt),
    })),
  }
}

/** The codes typed or pasted, one a line; the server drops blank lines and repeats. */
export const countCodeLines = (lines: string): number => lines.split(/\r?\n/).filter((line) => line.trim()).length

export interface LoadDigitalCodesOutput { publicationId: string; loaded: number; available: number }
export interface RevokeDigitalCodesOutput { publicationId: string; revoked: number; available: number }

/** Adds codes to the pool (`QB_DIGITAL_CODES_LOAD`): the lines as one text, which the server seals one by one. */
export const loadDigitalCodes = (publicationId: string, lines: string) =>
  runProcess<LoadDigitalCodesOutput>(PUBLISHING_PROCESS.digitalCodesLoad, { publicationId, pastedCodes: lines })

/** Takes back every code not yet handed to a winner (`QB_DIGITAL_CODES_REVOKE`). */
export const revokeDigitalCodes = (publicationId: string) =>
  runProcess<RevokeDigitalCodesOutput>(PUBLISHING_PROCESS.digitalCodesRevoke, { publicationId })

/**
 * Sends a digital prize the Sponsor owes (`QB_DIGITAL_PRIZE_SEND`, board S15–17b): the content is sealed on the
 * server and only its last four characters come back in the lists; the note is for the Taker.
 */
export const sendDigitalPrize = (digitalPrizeId: string, content: string, note: string) =>
  runProcess<{ digitalPrizeId: string; status: DigitalStatus; revision: number }>(PUBLISHING_PROCESS.digitalPrizeSend,
    { digitalPrizeId, sentPrizeContent: content.trim(), note: note.trim() || null })

export interface DigitalPrizeSearch {
  q?: string
  status?: DigitalStatus | null
  offset: number
  limit: number
}

export async function searchDigitalPrizes({ q, status, offset, limit }: DigitalPrizeSearch) {
  const text = q?.trim()
  const page = await runQuery<Row>(PUBLISHING_TEMPLATE.digitalPrizes, {
    params: text ? { q: text } : {},
    filters: status ? [{ field: 'status', op: 'eq', value: status }] : [],
    offset,
    limit,
    count: true,
  })
  return {
    total: page.total,
    items: page.items.map((row): DigitalPrizeRow => ({
      digitalPrizeId: String(row.digitalPrizeId),
      publicationId: String(row.publicationId),
      publicationName: String(row.publicationName ?? ''),
      takerName: str(row.takerName),
      amount: String(row.amount ?? '0'),
      description: str(row.description),
      delivery: deliveryOf(row.delivery),
      hint: str(row.hint),
      status: (DIGITAL_STATUSES as readonly string[]).includes(String(row.status)) ? (row.status as DigitalStatus) : 'DUE',
      dueAt: String(row.dueAt ?? ''),
      sendBy: str(row.sendBy),
      deliveredAt: str(row.deliveredAt),
      deliveredBy: str(row.deliveredBy),
      openedAt: str(row.openedAt),
      confirmBy: str(row.confirmBy),
      confirmedAt: str(row.confirmedAt),
      disputedAt: str(row.disputedAt),
      disputeNote: str(row.disputeNote),
      resolution: str(row.resolution),
      resolveNote: str(row.resolveNote),
    })),
  }
}

function toSaveOutput(output: Row): SaveOutput {
  return {
    publicationId: String(output.publicationId),
    status: (output.status as PublicationStatus) ?? 'DRAFT',
    revision: num(output.revision),
    editedAt: String(output.editedAt ?? ''),
    fullScore: numOrNull(output.fullScore),
    maxReward: str(output.maxReward),
    maxSpend: str(output.maxSpend),
    tierIds: ((output.tierIds as unknown[] | undefined) ?? []).map(String),
    problems: ((output.problems as Row[] | undefined) ?? []).map((p) => ({
      field: str(p.field),
      code: String(p.code ?? ''),
      message: String(p.message ?? ''),
      params: (p.params as Record<string, unknown> | null) ?? null,
    })),
  }
}

/** Creates a draft (without `publicationId`) or changes one. */
export const savePublication = async (input: SaveInput): Promise<SaveOutput> =>
  toSaveOutput(await runProcess<Row>(PUBLISHING_PROCESS.save, { ...input }))

/** What a copy may change (Q102): another version (of any of the sponsor's quizzes) and other times. */
export interface CopyChanges {
  versionId?: string | null
  startAt?: string | null
  endAt?: string | null
}

/**
 * A new draft with a publication's policy and tiers; `name` is the server's "… (copy)" when not given, and the
 * version and times are the source's unless `changes` gives others. The tiers are copied as they are: a version with
 * another full score needs them rescaled (`settings.rescaleForm`) and saved again.
 */
export const copyPublication = async (publicationId: string, name?: string | null, changes: CopyChanges = {}):
  Promise<SaveOutput> => toSaveOutput(await runProcess<Row>(PUBLISHING_PROCESS.copy, {
  publicationId,
  name: name?.trim() || null,
  versionId: changes.versionId ?? null,
  startAt: changes.startAt ?? null,
  endAt: changes.endAt ?? null,
}))

/**
 * Q119p (S10, S11): what a stored draft would be refused for, as its save says it, without saving (so its "last
 * changed" stays): the list's 「还差 N 项」 and the editor's marks when it opens.
 */
export const checkPublication = async (publicationId: string): Promise<SaveOutput> =>
  toSaveOutput(await runProcess<Row>(PUBLISHING_PROCESS.check, { publicationId }))

export const deletePublication = (publicationId: string, baseRevision: number) =>
  runProcess<PublicationOutput>(PUBLISHING_PROCESS.delete, { publicationId, baseRevision })

/** Submits a draft: every problem at once (422), or in review, or on at once when no review is needed. */
export const submitPublication = (publicationId: string, baseRevision: number) =>
  runProcess<PublicationOutput>(PUBLISHING_PROCESS.submit, { publicationId, baseRevision })

export const withdrawPublication = (publicationId: string) =>
  runProcess<PublicationOutput>(PUBLISHING_PROCESS.withdraw, { publicationId })

/**
 * Asks to switch a publication that went on to another version of its quiz (Q51): reviewed again while it runs on its
 * version; made at once when no review is needed.
 */
export const switchVersion = (publicationId: string, versionId: string, baseRevision: number) =>
  runProcess<PublicationOutput>(PUBLISHING_PROCESS.switchVersion, { publicationId, versionId, baseRevision })

/** Withdraws the switch in review; the publication keeps its version. */
export const withdrawSwitch = (publicationId: string, baseRevision: number) =>
  runProcess<PublicationOutput>(PUBLISHING_PROCESS.switchWithdraw, { publicationId, baseRevision })

export const pausePublication = (publicationId: string) =>
  runProcess<PublicationOutput>(PUBLISHING_PROCESS.pause, { publicationId })

export const resumePublication = (publicationId: string) =>
  runProcess<PublicationOutput>(PUBLISHING_PROCESS.resume, { publicationId })

/**
 * Whether a refusal means the page is out of date: the publication changed since it was read
 * (`QB_PUBLICATION_CHANGED`) or is no draft any more (`QB_PUBLICATION_NOT_DRAFT`). The page then offers to reload.
 */
export function isStale(error: unknown): boolean {
  return error instanceof ApiError && error.violations.some((v) =>
    v.ruleCode === PUBLISHING_CODE.changed || v.ruleCode === PUBLISHING_CODE.notDraft)
}

/**
 * What can be done with a publication in a state (the processes' `actsOn`); the server decides all the same. A
 * publication an administrator paused is not the sponsor's to resume, and one an administrator paused or ended is not
 * copied (Q10b, review M-d).
 */
export function actionsOf(status: PublicationStatus, pausedBy: string | null = null,
  endReason: string | null = null) {
  // Paused by an administrator stays so when it ends afterwards (verification of review M-d).
  const takenDown = pausedBy === 'ADMIN' || endReason === 'ADMIN'
  return {
    edit: status === 'DRAFT',
    submit: status === 'DRAFT',
    delete: status === 'DRAFT',
    withdraw: status === 'PENDING_REVIEW',
    pause: status === 'SCHEDULED' || status === 'LIVE' || status === 'FUNDS_SHORT',
    resume: status === 'PAUSED' && pausedBy !== 'ADMIN',
    copy: !takenDown,
    /** Q51: one that went on, has not ended and was not taken down switches its version. */
    switchVersion: !takenDown && (status === 'SCHEDULED' || status === 'LIVE' || status === 'FUNDS_SHORT'
      || status === 'PAUSED'),
  }
}

/**
 * What the time says beyond the state (the state follows the times within a minute, docs/quizbuks/plans/
 * Q4-publishing.md): a scheduled publication whose start has come is about to go live, one that is on after its end is
 * about to end. Whether it takes attempts is always the times' answer.
 */
export function timeNote(status: PublicationStatus, startAt: string | null, endAt: string | null,
  now: number): 'starting' | 'ending' | null {
  const start = startAt ? Date.parse(startAt) : NaN
  const end = endAt ? Date.parse(endAt) : NaN
  if ((status === 'SCHEDULED' || status === 'LIVE' || status === 'PAUSED' || status === 'FUNDS_SHORT') && end <= now) {
    return 'ending'
  }
  if (status === 'SCHEDULED' && start <= now) return 'starting'
  return null
}

// ---- the wizard's form ---------------------------------------------------------------------------------------------

/** A tier as typed: numbers as text, a key of its own for React. */
export interface TierDraft {
  key: string
  tierId: string | null
  fromScore: string
  toScore: string
  reward: string
}

/** The wizard's form: the policy as typed. Blank numbers are none (the time limit: the version's). */
export interface PublicationForm {
  name: string
  cover: string | null
  /** Q98b: the covers per language as chosen (a language not offered any more is not sent). */
  covers: Partial<Record<ContentLanguage, string | null>>
  quizId: string | null
  versionId: string | null
  regions: string[]
  startAt: string | null
  endAt: string | null
  timeLimitSec: string
  passScore: string
  /** Q81: the questions drawn per taker; empty asks all of them. */
  pickCount: string
  /** QB5: which questions each Taker answers: all, k at random, by difficulty or by group. */
  draw: DrawMode
  /** F-S7: how many of each difficulty as typed (empty is none). */
  quotas: Record<Difficulty, string>
  /** QB5: how many of each group (`UNGROUPED` for none) as typed (empty is none). */
  groupQuotas: Record<string, string>
  /** Q88b: the entry fee as typed; empty is none. */
  entryFee: string
  budgetCap: string
  maxWinners: string
  /** F-M8: the exposures to buy with another's shared video, as typed; empty is none. */
  exposureRequested: string
  tiers: TierDraft[]
  rewardMethod: RewardMethod
  redeemDescription: string
  /** Q123e: the prize's name as typed. */
  prizeName: string
  /** P25: the series and its issue number as typed ('' for none). */
  series: string
  issueNo: string
  /** Q89b-1: the purchase the prize is ('' for the sponsor's own prize). */
  benefitPurchaseId: string
  /** Q33: the digital prize's delivery, description and send days as typed; the shared content as typed now only. */
  digitalDelivery: DigitalDelivery | null
  digitalDescription: string
  digitalSendDays: string
  /** Never filled from the server (it is sealed there); blank keeps the one saved. */
  digitalContent: string
  audience: Audience
  placement: Placement
  /** IP-REGION: as ticked; sent only while the regions are narrower than everyone (`addressCounts`). */
  regionsByAddress: boolean
  /** Q70: "referrals welcome" as typed; its fields keep what was typed while switched off, but are not sent. */
  referralEnabled: boolean
  referralQuota: string
  referralMethod: RewardMethod
  referralAmount: string
  referralDescription: string
  referrerRequires: ReferrerRequirement
  refereeRules: string[]
  referralDays: string
  /** Q73b: the languages offered, the main one first (none: the version's base only), and the texts typed in them. */
  languages: ContentLanguage[]
  translations: Partial<Record<ContentLanguage, Partial<Record<PublicationTextField, string>>>>
  /**
   * Q73c: the translations as stored, with the hash of the base text each was made from, and those the sponsor
   * confirms still right for a changed base text (`<language>.<field>`).
   */
  storedTranslations?: Partial<Record<ContentLanguage, Partial<Record<PublicationTextField, string>>>>
  translationHashes?: Partial<Record<ContentLanguage, Partial<Record<PublicationTextField, string>>>>
  confirmed?: string[]
  /** F-S3d: the knowledge map node it is bound to (none: not bound); sent with every save, as the server writes it. */
  treeNode?: { treeId: string; nodeId: string } | null
}

let keys = 0
/** A key of a tier being edited. */
export const tierKey = () => `tier-${++keys}`

const text = (value: number | string | null | undefined) => (value == null ? '' : String(value))

/** The form of a publication as read; an empty form for a new one. */
export function formOf(detail: PublicationDetail | null): PublicationForm {
  const p = detail?.publication
  return {
    name: p?.name ?? '',
    cover: p?.cover ?? null,
    covers: p?.covers ?? {},
    quizId: p?.quizId ?? null,
    versionId: p?.versionId ?? null,
    regions: p?.regions ?? [],
    startAt: p?.startAt ?? null,
    endAt: p?.endAt ?? null,
    timeLimitSec: text(p?.timeLimitSec),
    passScore: text(p?.passScore),
    pickCount: text(p?.pickCount),
    draw: drawOf(p),
    groupQuotas: Object.fromEntries(Object.entries(p?.pickByGroup ?? {}).map(([k, v]) => [k, String(v)])),
    quotas: { EASY: text(p?.pickByDifficulty?.EASY), MEDIUM: text(p?.pickByDifficulty?.MEDIUM),
      HARD: text(p?.pickByDifficulty?.HARD) },
    entryFee: p?.entryFee ? String(p.entryFee) : '',
    budgetCap: text(p?.budgetCap),
    maxWinners: text(p?.maxWinners),
    exposureRequested: text(p?.exposureRequested),
    rewardMethod: p?.rewardMethod ?? 'PLATFORM',
    redeemDescription: p?.redeemDescription ?? '',
    prizeName: p?.prizeName ?? '',
    series: p?.series ?? '',
    issueNo: text(p?.issueNo),
    benefitPurchaseId: p?.benefitPurchaseId ?? '',
    digitalDelivery: p?.digitalDelivery ?? null,
    digitalDescription: p?.digitalDescription ?? '',
    digitalSendDays: text(p?.digitalSendDays),
    digitalContent: '',
    audience: p?.audience ?? 'PUBLIC',
    placement: p?.placement ?? 'FEED',
    regionsByAddress: p?.regionsByAddress ?? false,
    referralEnabled: !!p?.referral,
    referralQuota: text(p?.referral?.quota),
    referralMethod: (p?.referral?.method as RewardMethod | undefined) ?? 'PLATFORM',
    referralAmount: text(p?.referral?.amount),
    referralDescription: p?.referral?.description ?? '',
    referrerRequires: p?.referral?.referrerRequires ?? 'NONE',
    refereeRules: p?.referral ? p.referral.refereeRules : DEFAULT_REFEREE_RULES,
    referralDays: p?.referral ? String(p.referral.days) : '7',
    languages: p?.languages ?? [],
    translations: p?.translations ?? {},
    storedTranslations: p?.translations ?? {},
    translationHashes: p?.translationHashes ?? {},
    confirmed: [],
    treeNode: p?.treeId && p?.treeNodeId ? { treeId: p.treeId, nodeId: p.treeNodeId } : null,
    tiers: (detail?.tiers ?? []).map((tier) => ({ key: tierKey(), tierId: tier.tierId,
      fromScore: String(tier.fromScore), toScore: String(tier.toScore), reward: tier.reward })),
  }
}

/** QB5: the four ways of choosing each Taker's questions. */
export type DrawMode = 'all' | 'random' | 'difficulty' | 'group'
export const DRAW_MODES: readonly DrawMode[] = ['all', 'random', 'difficulty', 'group']

/** QB5: how a saved publication draws its questions. */
export function drawOf(p: Pick<Publication, 'pickCount' | 'pickByDifficulty' | 'pickByGroup'> | null | undefined): DrawMode {
  if (p?.pickByGroup) return 'group'
  if (p?.pickByDifficulty) return 'difficulty'
  return p?.pickCount != null ? 'random' : 'all'
}

/** QB5: a stored draw by group (`{"<group>":5,...}`); null when none or unreadable. Zero counts are kept. */
export function groupQuotasOf(value: unknown): Record<string, number> | null {
  if (typeof value !== 'string' || !value) return null
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>
    const quotas: Record<string, number> = {}
    for (const [key, raw] of Object.entries(parsed)) {
      const n = Number(raw)
      if (Number.isInteger(n) && n >= 0) quotas[key] = n
    }
    return Object.keys(quotas).length ? quotas : null
  } catch {
    return null
  }
}

/** QB5: a group of a version's questions (`qb.sponsor.publication-version-groups`). */
export interface VersionGroup {
  groupId: string
  name: string
  questionCount: number
}

export async function readVersionGroups(versionId: string): Promise<VersionGroup[]> {
  const page = await runQuery<Record<string, unknown>>(PUBLISHING_TEMPLATE.versionGroups, { params: { versionId },
    limit: 200 })
  return page.items.map((row) => ({ groupId: String(row.groupId), name: String(row.name ?? ''),
    questionCount: Number(row.questionCount) || 0 }))
}

/** F-S7: a stored draw by difficulty (`{"EASY":2,...}`); null when none or unreadable. */
export function quotasOf(value: unknown): Partial<Record<Difficulty, number>> | null {
  if (typeof value !== 'string' || !value) return null
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>
    const quotas: Partial<Record<Difficulty, number>> = {}
    for (const level of DIFFICULTIES) {
      const n = Number(parsed[level])
      if (Number.isInteger(n) && n > 0) quotas[level] = n
    }
    return Object.keys(quotas).length ? quotas : null
  } catch {
    return null
  }
}

/** A whole number typed into a field: null when blank, NaN when not a whole number of at least 0. */
function whole(value: string): number | null {
  if (value.trim() === '') return null
  const n = Number(value.trim())
  return Number.isInteger(n) && n >= 0 ? n : Number.NaN
}

/** Why a typed value cannot be sent, by field path (`passScore`, `tiers[1].reward`): message keys of the page. */
export type FormErrors = Record<string, 'wholeNumber' | 'required'>

/**
 * The input of `QB_PUBLICATION_SAVE` for the form, or what is typed wrong. Only the form's own shapes are checked
 * here (whole numbers, a tier's three values); the server checks everything else and lists it as problems.
 * F-LAUNCH Q1: a package's draft (`formOfSettings` + this) is made on the server by
 * `sponsorpackage.PublicationSettingsFile.saveInput`: a change to what is sent here is made there too (the package
 * plan's shared cases compare the two).
 */
export function inputOf(form: PublicationForm, publicationId: string | null, baseRevision: number | null):
  { input: SaveInput; errors?: undefined } | { input?: undefined; errors: FormErrors } {
  const errors: FormErrors = {}
  const read = (field: string, value: string) => {
    const n = whole(value)
    if (Number.isNaN(n)) errors[field] = 'wholeNumber'
    return n
  }
  const timeLimitSec = read('timeLimitSec', form.timeLimitSec)
  const passScore = read('passScore', form.passScore)
  // F-S7: a draw by difficulty sends each level's count (the server draws their sum), not the count.
  const quotas: Partial<Record<Difficulty, number>> = {}
  if (form.draw === 'difficulty') {
    for (const level of DIFFICULTIES) {
      const n = read(`pickByDifficulty.${level}`, form.quotas[level])
      if (n) quotas[level] = n
    }
  }
  // QB5: a draw by group sends each group's count, 0 included (the server draws their sum).
  const groupQuotas: Record<string, number> = {}
  if (form.draw === 'group') {
    for (const [group, value] of Object.entries(form.groupQuotas)) {
      const n = read(`pickByGroup.${group}`, value)
      if (n !== null && !Number.isNaN(n)) groupQuotas[group] = n
    }
  }
  const pickCount = form.draw === 'random' ? read('pickCount', form.pickCount) : null
  const entryFee = read('entryFee', form.entryFee) ?? 0
  const budgetCap = read('budgetCap', form.budgetCap)
  const maxWinners = read('maxWinners', form.maxWinners)
  const exposureRequested = read('exposureRequested', form.exposureRequested)
  // P25: the issue number of the series ('' none).
  const issueNo = read('issueNo', form.issueNo)
  const digital = form.rewardMethod === 'DIGITAL_PRIZE'
  const digitalSendDays = digital && form.digitalDelivery === 'SPONSOR_SENT'
    ? read('digitalSendDays', form.digitalSendDays) : null
  // Q70: only when welcome; an invited publication sends it too, and the server says why it cannot.
  const referral: ReferralInput | null = form.referralEnabled ? {
    quota: read('referral.quota', form.referralQuota),
    method: form.referralMethod,
    amount: read('referral.amount', form.referralAmount),
    description: form.referralDescription.trim() || null,
    referrerRequires: form.referrerRequires,
    refereeRules: REFEREE_RULES.filter((rule) => form.refereeRules.includes(rule)),
    days: read('referral.days', form.referralDays),
  } : null
  const tiers: TierInput[] = form.tiers.map((tier, i) => {
    const values = (['fromScore', 'toScore', 'reward'] as const).map((part) => {
      const field = `tiers[${i}].${part}`
      const n = read(field, tier[part])
      if (n === null) errors[field] = 'required'
      return n ?? 0
    })
    return { tierId: tier.tierId, fromScore: values[0], toScore: values[1], reward: values[2] }
  })
  if (Object.keys(errors).length > 0) return { errors }
  return {
    input: {
      publicationId,
      versionId: form.versionId,
      name: form.name.trim(),
      cover: form.cover,
      // An invited publication has no regions: its list stands in for them (Q25).
      regions: form.audience === 'INVITED' ? [] : REGIONS.filter((region) => form.regions.includes(region)),
      startAt: form.startAt,
      endAt: form.endAt,
      timeLimitSec,
      passScore,
      pickCount,
      ...(form.draw === 'difficulty' ? { pickByDifficulty: quotas } : {}),
      ...(form.draw === 'group' ? { pickByGroup: groupQuotas } : {}),
      entryFee,
      budgetCap,
      maxWinners,
      exposureRequested,
      tiers,
      baseRevision,
      rewardMethod: form.rewardMethod,
      redeemDescription: form.rewardMethod === 'OFFLINE_REDEEM' && form.redeemDescription.trim()
        ? form.redeemDescription.trim() : null,
      // Q123e: the name travels only with a prize that has one; blank is none (the server then takes the description's
      // first sentence, and asks for it on submitting).
      ...(namedPrizeMethod(form.rewardMethod) ? { prizeName: form.prizeName.trim() || null } : {}),
      // P25: blank is none; the server checks that the two go together.
      series: form.series.trim() || null,
      issueNo,
      // Q89b-1, Q89b-2: a prize collected at a provider's place or a digital prize draws on a purchase.
      ...((form.rewardMethod === 'OFFLINE_REDEEM' || form.rewardMethod === 'DIGITAL_PRIZE') && form.benefitPurchaseId
        ? { benefitPurchaseId: form.benefitPurchaseId } : {}),
      // The digital fields travel only with a digital prize; what another method left behind is not sent (Q33).
      ...(digital ? {
        digitalDelivery: form.digitalDelivery,
        digitalDescription: form.digitalDescription.trim() || null,
        digitalSendDays,
        ...(form.digitalDelivery === 'SHARED' && form.digitalContent.trim()
          ? { digitalContent: form.digitalContent.trim() } : {}),
      } : {}),
      audience: form.audience,
      placement: form.placement,
      ...(form.regionsByAddress && addressCounts(form.audience, form.regions) ? { regionsByAddress: true } : {}),
      referral,
      // F-S3d: the node, or none; the server writes what is given (leaving it out unbinds).
      treeId: form.treeNode?.treeId ?? null,
      treeNodeId: form.treeNode?.nodeId ?? null,
      // Q73b: the texts of the languages offered only; neither for a publication of its version's base only.
      ...(form.languages.length > 0 ? {
        languages: form.languages,
        translations: Object.fromEntries(form.languages
          .filter((language) => form.translations[language])
          .map((language) => [language, Object.fromEntries(Object.entries(form.translations[language] ?? {})
            .filter(([, text]) => text && text.trim() !== '').map(([field, text]) => [field, text!.trim()]))])),
        // Q73c: translations still right for a changed base text.
        ...(form.confirmed && form.confirmed.length > 0 ? { confirmed: form.confirmed } : {}),
        // Q98b: the covers of the languages offered (the base's is cover; the server refuses one for it).
        covers: Object.fromEntries(form.languages.filter((language) => form.covers?.[language])
          .map((language) => [language, form.covers[language]!])),
      } : {}),
    },
  }
}

/** A survey's one reward as typed: its full score's tier's (Q12). */
export const surveyReward = (form: PublicationForm): string => form.tiers.at(-1)?.reward ?? ''

/**
 * The form of a survey's publication (Q12, D-Q12-4): its pass mark is the full score (every question answered, a
 * point each) and its tiers are nothing below it and the one reward at it. The tiers keep their keys, so the next save
 * sends them as the same tiers; the server checks the shape. A survey charges no entry fee (Q88b, D-Q88-9): one typed
 * before the version turned out a survey is dropped, as the field is not shown.
 */
export function asSurvey(form: PublicationForm, fullScore: number, reward: string): PublicationForm {
  const tier = (i: number, from: number, to: number, value: string): TierDraft => ({ key: form.tiers[i]?.key ?? tierKey(),
    tierId: form.tiers[i]?.tierId ?? null, fromScore: String(from), toScore: String(to), reward: value })
  // Before the reward is typed (the first step saves a draft) there are no tiers yet: a blank one would be refused as
  // typed wrong on a step that does not show it. The check before submitting asks for the tiers.
  if (reward.trim() === '') return { ...form, passScore: String(fullScore), entryFee: '', tiers: [] }
  return { ...form, passScore: String(fullScore), entryFee: '',
    tiers: [tier(0, 0, Math.max(fullScore - 1, 0), '0'), tier(1, fullScore, fullScore, reward)] }
}

/**
 * A new tier after the last: from the score after the last one's end (0 for the first) to the full score, without a
 * reward yet.
 */
export function nextTier(tiers: readonly TierDraft[], fullScore: number | null): TierDraft {
  const last = tiers.at(-1)
  const end = last ? whole(last.toScore) : null
  const from = last ? (end !== null && !Number.isNaN(end) ? end + 1 : '') : 0
  return { key: tierKey(), tierId: null, fromScore: String(from), toScore: fullScore === null ? '' : String(fullScore),
    reward: '' }
}

/** The fields of the publication the pages name (`entity.QbPublication.<field>` on the server). */
export const PUBLICATION_FIELDS = ['name', 'versionId', 'regions', 'startAt', 'endAt', 'timeLimitSec', 'passScore',
  'pickCount', 'pickByDifficulty', 'pickByGroup', 'entryFee', 'budgetCap', 'maxWinners', 'rewardMethod', 'redeemDescription', 'prizeName', 'digitalDelivery', 'digitalDescription',
  'digitalSendDays', 'digitalContent', 'audience', 'placement', 'referral', 'benefitPurchaseId', 'series', 'issueNo'] as const
export type PublicationField = (typeof PUBLICATION_FIELDS)[number]

/**
 * The part of the form a problem is about, for its label: a field of the publication, the reward tiers (the server's
 * message names the tier itself) or the content of the quiz version; null when it names none of them (the sponsor's
 * own approval, for instance).
 */
export function problemPlace(field: string | null): PublicationField | 'tiers' | 'version' | null {
  if (!field) return null
  if (field === 'tiers' || field.startsWith('tiers[')) return 'tiers'
  if (field === 'version' || field.startsWith('version.')) return 'version'
  if (field.startsWith('referral.')) return 'referral'
  return (PUBLICATION_FIELDS as readonly string[]).includes(field) ? (field as PublicationField) : null
}

// ---- prizes collected at the sponsor's place (Q22b) ------------------------------------------------------------------

export type RedemptionStatus = 'DUE' | 'CLAIMED' | 'REDEEMED' | 'EXPIRED' | 'VOID'
export const REDEMPTION_STATUSES: readonly RedemptionStatus[] = ['DUE', 'CLAIMED', 'REDEEMED', 'EXPIRED', 'VOID']
export type RedeemKind = 'ROTATING' | 'PRINTED'

/** A code issued by `QB_REDEEM_CODE_ISSUE`: the secret for the QR's link, and when a rotating one stops working. */
export interface RedeemCode {
  redeemKey: string
  kind: RedeemKind
  issuedAt: string
  expiresAt: string | null
}

/**
 * Issues a code. Without an idempotency key on purpose: the platform keeps the output of a keyed call for replays,
 * and the key in the QR is a secret that should live nowhere but in the console's memory (and the token table).
 */
export const issueRedeemCode = async (kind: RedeemKind, renew = false): Promise<RedeemCode> => {
  const answer = await unwrap(api.POST('/api/processes/{name}/{version}', {
    params: { path: { name: PUBLISHING_PROCESS.redeemIssue, version: 'latest' } },
    body: renew ? { kind, renew: true } : { kind },
  }))
  return (answer as { output?: RedeemCode }).output as RedeemCode
}

export const readRedemptionStatuses = (): Promise<DictionaryItem[]> =>
  readDictionary(PUBLISHING_DICTIONARY.redemptionStatus)

/** A row of `qb.sponsor.redemptions`. */
export interface RedemptionRow {
  redemptionId: string
  code: string
  publicationId: string
  publicationName: string
  takerName: string | null
  amount: number
  description: string
  status: RedemptionStatus
  dueAt: string
  expiresAt: string | null
  claimKind: RedeemKind | null
  claimedAt: string | null
  confirmBy: string | null
  redeemedAt: string | null
  /** Who handed it over when one of the sponsor's staff did (Q39); null when the sponsor did. */
  redeemedByName: string | null
  /** Q74: the user who handed it over (the sponsor or one of their staff), and whether it was the sponsor. */
  redeemedBy: string | null
  handledBySelf: boolean
}

export interface RedemptionSearch {
  q?: string
  status?: RedemptionStatus | null
  /** Only prizes claimed or collected at or after this time (the redeem page's recent list). */
  since?: string | null
  /** Q74: only those handed over by this user (a handler's `handlerId`), or `SELF` for the sponsor's own. */
  handledBy?: string | null
  offset: number
  limit: number
  provided?: boolean
}

/**
 * Q89b-1: `provided` reads the prizes of other sponsors' benefits the caller hands over
 * (`qb.sponsor.benefit-redemptions`), the same rows as its own.
 */
export async function searchRedemptions({ q, status, since, handledBy, offset, limit, provided }: RedemptionSearch) {
  const text = q?.trim()
  const params: Record<string, unknown> = {}
  if (text) params.q = text
  if (since) params.since = since
  if (handledBy) params.handledBy = handledBy
  const page = await runQuery<Row>(provided ? 'qb.sponsor.benefit-redemptions' : PUBLISHING_TEMPLATE.redemptions, {
    params,
    filters: status ? [{ field: 'status', op: 'eq', value: status }] : [],
    offset,
    limit,
    count: true,
  })
  return {
    total: page.total,
    items: page.items.map((row): RedemptionRow => ({
      redemptionId: String(row.redemptionId),
      code: String(row.code ?? ''),
      publicationId: String(row.publicationId),
      publicationName: String(row.publicationName ?? ''),
      takerName: row.takerName == null ? null : String(row.takerName),
      amount: Number(row.amount ?? 0),
      description: String(row.description ?? ''),
      status: String(row.status) as RedemptionStatus,
      dueAt: String(row.dueAt),
      expiresAt: row.expiresAt == null ? null : String(row.expiresAt),
      claimKind: row.claimKind == null ? null : (String(row.claimKind) as RedeemKind),
      claimedAt: row.claimedAt == null ? null : String(row.claimedAt),
      confirmBy: row.confirmBy == null ? null : String(row.confirmBy),
      redeemedAt: row.redeemedAt == null ? null : String(row.redeemedAt),
      redeemedByName: row.redeemedByName == null ? null : String(row.redeemedByName),
      redeemedBy: row.redeemedBy == null ? null : String(row.redeemedBy),
      handledBySelf: row.handledBySelf === true,
    })),
  }
}

/** A row of `qb.sponsor.redemption-handlers` (Q74): one who handed over the sponsor's prizes, and their figures. */
export interface RedemptionHandler {
  handlerId: string
  self: boolean
  name: string | null
  todayCount: number
  todayValue: number
  weekCount: number
  weekValue: number
  monthCount: number
  monthValue: number
  totalCount: number
  totalValue: number
  /** The deployment's zone the days are of. */
  zone: string
}

/** Everyone who ever handed over one of the sponsor's prizes, staff that left included, most first. */
export async function readRedemptionHandlers(): Promise<RedemptionHandler[]> {
  const page = await runQuery<Row>(PUBLISHING_TEMPLATE.redemptionHandlers, { params: { at: minuteNow() },
    limit: 100 })
  return page.items.map((row) => ({
    handlerId: String(row.handlerId),
    self: row.self === true,
    name: row.name == null ? null : String(row.name),
    todayCount: Number(row.todayCount ?? 0), todayValue: Number(row.todayValue ?? 0),
    weekCount: Number(row.weekCount ?? 0), weekValue: Number(row.weekValue ?? 0),
    monthCount: Number(row.monthCount ?? 0), monthValue: Number(row.monthValue ?? 0),
    totalCount: Number(row.totalCount ?? 0), totalValue: Number(row.totalValue ?? 0),
    zone: String(row.zone ?? 'UTC'),
  }))
}

type RedemptionOutput = { redemptionId: string; status: RedemptionStatus; revision: number }

/** The claim at the counter is the person: collected. */
export const confirmRedemption = (redemptionId: string) =>
  runProcess<RedemptionOutput>(PUBLISHING_PROCESS.redemptionConfirm, { redemptionId })

/** The claim is not the person at the counter: the prize is due again. */
export const declineRedemption = (redemptionId: string) =>
  runProcess<RedemptionOutput>(PUBLISHING_PROCESS.redemptionDecline, { redemptionId })

// ---- the staff (Q39) ------------------------------------------------------------------------------------------------

/** `StaffProcesses.Candidate`: who an ID is before naming them. */
export interface StaffCandidate {
  userId: string
  displayName: string | null
  onStaff: boolean
}

/** A row of `qb.sponsor.staff`. */
export interface StaffMember {
  userId: string
  displayName: string | null
  addedAt: string
  /** Q119g (S34): the sponsor's prizes they handed over this month (the deployment's zone), and when they last did. */
  monthCount: number
  lastRedeemedAt: string | null
  /** The month monthCount counts (1–12, the deployment's zone). */
  month: number
}

type StaffOutput = { userId: string; changed: boolean }

/** Who the ID a taker gave is (refused when it is not a taker's who may be named). */
export const findStaff = (userId: string) => runProcess<StaffCandidate>(PUBLISHING_PROCESS.staffFind, { userId })

export const addStaff = (userId: string) => runProcess<StaffOutput>(PUBLISHING_PROCESS.staffAdd, { userId })

export const removeStaff = (userId: string) => runProcess<StaffOutput>(PUBLISHING_PROCESS.staffRemove, { userId })

/** The counts cover the month of the server's now (`minuteNow()`). */
export async function readStaff(): Promise<StaffMember[]> {
  const page = await runQuery<Row>(PUBLISHING_TEMPLATE.staff, { params: { at: minuteNow() }, limit: 100 })
  return page.items.map((row) => ({
    userId: String(row.userId),
    displayName: row.displayName == null ? null : String(row.displayName),
    addedAt: String(row.addedAt),
    monthCount: Number(row.monthCount ?? 0),
    lastRedeemedAt: row.lastRedeemedAt == null ? null : String(row.lastRedeemedAt),
    month: Number(row.month),
  }))
}

// ---- the invitation list (Q25) -------------------------------------------------------------------------------------

/** `invitation.InvitationStatus` (Q119e B1: `BOUNCED`, the mail came back). */
export type InvitationStatus = 'ADDED' | 'QUEUED' | 'SENT' | 'STARTED' | 'ANSWERED' | 'BOUNCED'
export const INVITATION_STATUSES: readonly InvitationStatus[] = ['ADDED', 'QUEUED', 'SENT', 'STARTED', 'ANSWERED',
  'BOUNCED']
/**
 * The list's filters (Q119e, board S19b; the template's `group`): not sent yet (added or sending), sent and not
 * started, started or answered, came back.
 */
export type InvitationGroup = 'UNSENT' | 'SENT' | 'STARTED' | 'BOUNCED'
/** How many addresses one call of `QB_INVITATION_ADD` takes (`QbInvitations.MAX_PER_CALL`). */
export const INVITATIONS_PER_CALL = 500

/** A row of `qb.sponsor.invitations`. */
export interface InvitationRow {
  invitationId: string
  email: string
  status: InvitationStatus
  addedAt: string
  sentCount: number
  lastSentAt: string | null
  startedAt: string | null
  answeredAt: string | null
  score: number | null
  reward: string | null
  /** Q119e: whether the answer passed, and whether its prize was collected. */
  passed: boolean | null
  prizeTaken: boolean
  /** Q119e B1: when and why the mail came back. */
  bouncedAt: string | null
  bounceReason: string | null
}

export interface InvitationSummary {
  total: number
  added: number
  queued: number
  sent: number
  started: number
  answered: number
  /** Q119e: of the answered, how many passed; how many mails came back. */
  passed: number
  bounced: number
}

export interface InvitationSearch {
  publicationId: string
  q?: string
  status?: InvitationStatus | null
  group?: InvitationGroup | null
  offset: number
  limit: number
}

export async function searchInvitations({ publicationId, q, status, group, offset, limit }: InvitationSearch) {
  const params: Record<string, unknown> = { publicationId }
  const text = q?.trim()
  if (text) params.q = text
  if (status) params.status = status
  if (group) params.group = group
  const page = await runQuery<Row>(PUBLISHING_TEMPLATE.invitations, { params, offset, limit, count: true })
  return {
    total: page.total,
    items: page.items.map((row): InvitationRow => ({
      invitationId: String(row.invitationId),
      email: String(row.email ?? ''),
      status: String(row.status) as InvitationStatus,
      addedAt: String(row.addedAt),
      sentCount: num(row.sentCount),
      lastSentAt: str(row.lastSentAt),
      startedAt: str(row.startedAt),
      answeredAt: str(row.answeredAt),
      score: numOrNull(row.score),
      reward: str(row.reward),
      passed: row.passed == null ? null : bool(row.passed),
      prizeTaken: bool(row.prizeTaken),
      bouncedAt: str(row.bouncedAt),
      bounceReason: str(row.bounceReason),
    })),
  }
}

export async function readInvitationSummary(publicationId: string): Promise<InvitationSummary> {
  const page = await runQuery<Row>(PUBLISHING_TEMPLATE.invitationSummary, { params: { publicationId }, limit: 1 })
  const row = page.items[0] ?? {}
  return { total: num(row.total), added: num(row.added), queued: num(row.queued), sent: num(row.sent),
    started: num(row.started), answered: num(row.answered), passed: num(row.passed), bounced: num(row.bounced) }
}

/** The addresses typed or pasted, one per line or separated by commas, semicolons or spaces; duplicates kept once. */
export function splitAddresses(text: string): string[] {
  return [...new Set(text.split(/[\s,;]+/).map((part) => part.trim()).filter(Boolean))]
}

export interface AddInvitationsOutput { publicationId: string; added: number; skipped: number; total: number }
export interface SendInvitationsOutput { publicationId: string; queued: number; remainingToday: number }

export const addInvitations = (publicationId: string, emails: string[]) =>
  runProcess<AddInvitationsOutput>(PUBLISHING_PROCESS.invitationAdd, { publicationId, emails })
export const removeInvitation = (invitationId: string) =>
  runProcess<{ invitationId: string }>(PUBLISHING_PROCESS.invitationRemove, { invitationId })
export const sendInvitations = (publicationId: string) =>
  runProcess<SendInvitationsOutput>(PUBLISHING_PROCESS.invitationSend, { publicationId })
/**
 * Q119e §3 B3: one sent invitation's mail once more. The server refuses it within 24 hours of the last mail
 * (`QB_INVITATION_RESEND_TOO_SOON`), after three mails (`QB_INVITATION_RESEND_LIMIT`) or past the day's quota.
 */
export const resendInvitation = (invitationId: string) =>
  runProcess<SendInvitationsOutput>(PUBLISHING_PROCESS.invitationResend, { invitationId })

// ---- the sponsor's own mail server (Q29) -----------------------------------------------------------------------------

export type MailServerTls = 'SMTPS' | 'STARTTLS'
export const MAIL_SERVER_TLS: readonly MailServerTls[] = ['SMTPS', 'STARTTLS']

/** A row of `qb.sponsor.mail-server`: the settings without the password, and whether the last test mail left. */
export interface MailServer {
  host: string
  port: number
  tls: MailServerTls
  username: string
  fromAddress: string
  fromName: string | null
  /** Set while the server is verified: the invitations leave through it. */
  verifiedAt: string | null
  testedAt: string | null
  /** The server's or the connection's answer when the last test mail did not leave. */
  lastError: string | null
}

/** `MailServerProcesses.SetInput`: the password is blank to keep the stored one. */
export interface MailServerInput {
  host: string
  port: number
  tls: MailServerTls
  username: string
  password: string | null
  fromAddress: string
  fromName: string | null
}

/** `MailServerProcesses.SetOutput`. */
export interface MailServerOutput {
  sponsorId: string
  verified: boolean
  error: string | null
  testedAt: string
  sentTo: string | null
}

/** The sponsor's server, or null before one is saved. */
export async function readMailServer(): Promise<MailServer | null> {
  const row = (await runQuery<Row>(PUBLISHING_TEMPLATE.mailServer, { limit: 1 })).items[0]
  if (!row) return null
  return {
    host: String(row.host ?? ''),
    port: num(row.port),
    tls: (String(row.tls ?? 'SMTPS') as MailServerTls),
    username: String(row.username ?? ''),
    fromAddress: String(row.fromAddress ?? ''),
    fromName: row.fromName == null ? null : String(row.fromName),
    verifiedAt: row.verifiedAt == null ? null : String(row.verifiedAt),
    testedAt: row.testedAt == null ? null : String(row.testedAt),
    lastError: row.lastError == null ? null : String(row.lastError),
  }
}

/** Saves the server after a test mail through it; the output says whether the mail left. */
export const saveMailServer = (input: MailServerInput) =>
  runProcess<MailServerOutput>(PUBLISHING_PROCESS.mailServerSet, { ...input })

export const removeMailServer = () =>
  runProcess<{ sponsorId: string }>(PUBLISHING_PROCESS.mailServerRemove, {})

/** `AudienceCount`: never a small number; under the threshold only that it is fewer (Q47, D-Q47-5). */
export interface AudienceCount {
  /** The count rounded down to tens; null when fewer than `fewerThan`. */
  count: number | null
  fewerThan: number | null
  /** Q119d: with the order given, the takers meeting each condition and those before it, rounded the same way. */
  steps?: AudienceStep[]
  /** Q119p: the takers the regions reach before any condition (the regions' row's "N left"). */
  reached?: AudienceStep | null
}

export interface AudienceStep {
  key: string
  count: number | null
  fewerThan: number | null
}

/** The query of a publication's conditions: apart from the publications' (a draft's save sets it from what it sent). */
export const conditionsQuery = (publicationId: string | null) => ['qb', 'publication-conditions', publicationId] as const

/** A draft's (or a frozen publication's) matching conditions, one per criterion, in the criteria's order. */
export async function readConditions(publicationId: string): Promise<Condition[]> {
  const page = await unwrap(api.POST('/api/datasets/{resourceId}/query', {
    params: { path: { resourceId: AUDIENCE.sponsorConditions } },
    body: { limit: PAGE, filters: [{ field: 'publicationId', op: 'eq', value: publicationId }] },
  }))
  return conditionsOf((page.items ?? []).map((item) => (item.attributes ?? {}) as Row))
}

/** Stored rows (an option each, or a range) gathered into one condition per criterion. */
export function conditionsOf(rows: readonly Row[]): Condition[] {
  const byKey = new Map<string, Condition>()
  for (const row of rows) {
    const key = String(row.criterionKey)
    const condition = byKey.get(key) ?? { key }
    if (row.valueCode != null) condition.options = [...(condition.options ?? []), String(row.valueCode)]
    else {
      condition.min = numOrNull(row.minValue)
      condition.max = numOrNull(row.maxValue)
    }
    byKey.set(key, condition)
  }
  const builtIn = CRITERIA.flatMap((criterion) => {
    const condition = byKey.get(criterion.key)
    if (!condition) return []
    // Q119r: an open set's options (cities, achievements) as stored, in a steady order.
    return [condition.options
      ? { ...condition, options: criterion.open ? [...condition.options].sort()
        : criterion.options.filter((option) => condition.options!.includes(option)) }
      : condition]
  })
  // Q119d: the Sponsor's custom items' conditions (c-…), after the built-in ones; their options as stored.
  const custom = [...byKey.values()].filter((condition) => condition.key.startsWith('c-'))
    .map((condition) => (condition.options ? { ...condition, options: [...condition.options].sort() } : condition))
  return [...builtIn, ...custom]
}

/** Replaces a draft's conditions with these (none: everybody in its regions). */
export const saveConditions = (publicationId: string, baseRevision: number | null, criteria: Condition[]) =>
  runProcess<PublicationOutput>(AUDIENCE.conditionsSave, { publicationId, baseRevision, criteria })

/** How many takers the saved regions and conditions reach now, rounded. */
export const countAudience = (publicationId: string, order: readonly string[] = []) =>
  runProcess<AudienceCount>(AUDIENCE.count, { publicationId, order: [...order] })

// ---- Q47c: rule fees ----------------------------------------------------------------------------------------------

/**
 * `AudienceBilling.Item`: a charged criterion the draft uses, at its rule's daily price for the sponsor. Each custom
 * item is a line of its own (Q119d §9), priced as the rule `custom`.
 */
export interface FeeItem {
  ruleKey: string
  /** Absent in a quote made before Q119d §9 (a rule's line). */
  criterionKey?: string
  dailyPrice: number
}

/** `AudienceBilling.Quote`: what the saved conditions cost over the run (0 while charging is off). */
export interface FeeQuote {
  enabled: boolean
  /** Whose price list applies (`direct` or an operator); null when none does: free. */
  owner: string | null
  days: number
  items: FeeItem[]
  subtotal: number
  minimumFee: number
  fee: number
}

/** `AudiencePricingProcesses.RulePrice`: a rule as headquarters manage it and its daily price for this sponsor. */
export interface RulePrice {
  ruleKey: string
  enabled: boolean
  billable: boolean
  sortOrder: number
  dailyPrice: number
}

export interface FeeQuoteOutput {
  quote: FeeQuote
  rules: RulePrice[]
}

/** The query of a draft's quote: read again after each save (the server quotes what is stored). */
export const feeQuoteQuery = (publicationId: string | null) => ['qb', 'publication-fee-quote', publicationId] as const

/** The rule fee of a publication's saved conditions and run, and every rule's state and daily price. */
export const readFeeQuote = (publicationId: string) =>
  runProcess<FeeQuoteOutput>(AUDIENCE.feeQuote, { publicationId })

// ---- F-M5: funds at submission and the prepayments ------------------------------------------------------------------

/** `QbPrepayment.purpose`: what a sum set aside is for. */
export type PrepaymentPurpose = 'AUDIENCE' | 'DISTRIBUTION' | 'EXPOSURE' | 'AI'
export const PREPAYMENT_PURPOSES: readonly PrepaymentPurpose[] = ['AUDIENCE', 'DISTRIBUTION', 'EXPOSURE', 'AI']
const purposeOf = (value: unknown): PrepaymentPurpose =>
  PREPAYMENT_PURPOSES.find((p) => p === value) ?? 'AUDIENCE'

/**
 * One item submitting sets aside: `amount` is with tax, `chargeAmount` before it; F-M6: the distribution fee's price
 * per start (`unit`, four decimals) and whether it is the operator's floor (null for the other purposes).
 */
export interface FundsItem {
  purpose: PrepaymentPurpose
  amount: number
  chargeAmount: number
  unit: number | null
  atFloor: boolean | null
  /** F-M8: the exposure fee's exposures bought and the fewest a submission buys (null for the other purposes). */
  purchased: number | null
  least: number | null
}

/** `QB_PUBLICATION_FUNDS_CHECK`'s answer: what submitting would set aside and whether the account holds it. */
export interface FundsCheck {
  items: FundsItem[]
  total: number
  available: number
  shortfall: number
  billingMode: 'PREPAID' | 'POSTPAID'
  enough: boolean
}

/** The query of a draft's funds check: read again after each save (the server checks what is stored). */
export const fundsCheckQuery = (publicationId: string | null, revision: number | null) =>
  ['qb', 'publication-funds', publicationId, revision] as const

export async function readFundsCheck(publicationId: string): Promise<FundsCheck> {
  const out = await runProcess<Row>(PUBLISHING_PROCESS.fundsCheck, { publicationId })
  return {
    items: ((out.items as Row[] | undefined) ?? []).map((item) => ({ purpose: purposeOf(item.purpose),
      amount: Number(item.amount ?? 0), chargeAmount: Number(item.chargeAmount ?? 0),
      unit: item.unit == null ? null : Number(item.unit),
      atFloor: item.atFloor == null ? null : item.atFloor === true,
      purchased: item.purchased == null ? null : Number(item.purchased),
      least: item.least == null ? null : Number(item.least) })),
    total: Number(out.total ?? 0),
    available: Number(out.available ?? 0),
    shortfall: Number(out.shortfall ?? 0),
    billingMode: out.billingMode === 'POSTPAID' ? 'POSTPAID' : 'PREPAID',
    enough: out.enough === true,
  }
}

/** `QbPrepayment.releaseReason`: why a sum was given back. */
export type ReleaseReason = 'WITHDRAWN' | 'REJECTED' | 'REVIEW_EXPIRED' | 'ENDED'

/** A row of `qb.sponsor.publication-prepayments`. */
export interface PublicationPrepayment {
  prepaymentId: string
  purpose: PrepaymentPurpose
  mode: 'PREPAID' | 'POSTPAID'
  amount: number
  remaining: number
  /** What was taken from it for its fee; null for one given back before the amount was kept (not known). */
  charged: number | null
  status: 'OPEN' | 'RELEASED'
  frozenAt: string | null
  chargedAt: string | null
  releasedAt: string | null
  releaseReason: ReleaseReason | null
}

export const prepaymentsQuery = (publicationId: string) => ['qb', 'publication-prepayments', publicationId] as const

export async function readPublicationPrepayments(publicationId: string): Promise<PublicationPrepayment[]> {
  const page = await runQuery<Row>(PUBLISHING_TEMPLATE.prepayments,
    { params: { publicationId }, limit: 100 })
  return page.items.map((row) => ({
    prepaymentId: String(row.prepaymentId),
    purpose: purposeOf(row.purpose),
    mode: row.mode === 'POSTPAID' ? 'POSTPAID' : 'PREPAID',
    amount: Number(row.amount ?? 0),
    remaining: Number(row.remaining ?? 0),
    charged: row.charged == null ? null : Number(row.charged),
    status: row.status === 'RELEASED' ? 'RELEASED' : 'OPEN',
    frozenAt: str(row.frozenAt),
    chargedAt: str(row.chargedAt),
    releasedAt: str(row.releasedAt),
    releaseReason: row.releaseReason == null ? null : (String(row.releaseReason) as ReleaseReason),
  }))
}

// ---- F-M6: the distribution fee -------------------------------------------------------------------------------------

/** `qb.sponsor.publication-distribution`: the price per start, the starts and what those since the last settlement come to. */
export interface PublicationDistribution {
  unit: number | null
  atFloor: boolean
  starts: number
  settledStarts: number
  pendingStarts: number
  charged: number
  pendingEstimate: number
  settlements: number
  finalSettled: boolean
}

/** A row of `qb.sponsor.publication-distribution-settlements`: one month's settlement. */
export interface DistributionSettlement {
  settlementId: string
  period: string
  starts: number
  unit: number
  atFloor: boolean
  amount: number
  tax: number
  total: number
  final: boolean
  settledAt: string | null
}

export const distributionQuery = (publicationId: string) => ['qb', 'publication-distribution', publicationId] as const

export async function readPublicationDistribution(publicationId: string): Promise<PublicationDistribution | null> {
  const page = await runQuery<Row>(PUBLISHING_TEMPLATE.distribution, { params: { publicationId }, limit: 1 })
  const row = page.items[0]
  if (!row) return null
  return {
    unit: row.unit == null ? null : Number(row.unit),
    atFloor: row.atFloor === true,
    starts: Number(row.starts ?? 0),
    settledStarts: Number(row.settledStarts ?? 0),
    pendingStarts: Number(row.pendingStarts ?? 0),
    charged: Number(row.charged ?? 0),
    pendingEstimate: Number(row.pendingEstimate ?? 0),
    settlements: Number(row.settlements ?? 0),
    finalSettled: row.finalSettled === true,
  }
}

export async function readDistributionSettlements(publicationId: string): Promise<DistributionSettlement[]> {
  const page = await runQuery<Row>(PUBLISHING_TEMPLATE.distributionSettlements,
    { params: { publicationId }, limit: 120 })
  return page.items.map((row) => ({
    settlementId: String(row.settlementId),
    period: String(row.period),
    starts: Number(row.starts ?? 0),
    unit: Number(row.unit ?? 0),
    atFloor: row.atFloor === true,
    amount: Number(row.amount ?? 0),
    tax: Number(row.tax ?? 0),
    total: Number(row.total ?? 0),
    final: row.final === true,
    settledAt: str(row.settledAt),
  }))
}

/** Q89c: `PassProcesses.CheckOutput`: the prize a taker's pass is for, before handing it over. */
export interface PassPrize {
  passId: string
  redemptionId: string
  publicationName: string | null
  description: string | null
  amount: unknown
  takerName: string | null
  status: string
  passExpiresAt: string
}

/** Q89c: reads a taker's pass by the six digits they read out (the console has no camera to scan it). */
export const checkPass = (typedDigits: string) =>
  runProcess<PassPrize>(PUBLISHING_PROCESS.passCheck, { typedDigits })

/** Q89c: hands over the prize of the pass read. */
export const redeemPass = (passId: string) =>
  runProcess<RedemptionOutput>(PUBLISHING_PROCESS.passRedeem, { passId })

/** Six digits as typed: spaces and dashes dropped; null unless exactly six digits are left. */
export function passDigitsOf(text: string): string | null {
  const digits = text.replace(/[\s-]/g, '')
  return /^\d{6}$/.test(digits) ? digits : null
}

/** Q119s (S12 「9 份已领 · 3 份等你确认」): of one publication's prizes won by a pass, handed over and claimed. */
export interface PublicationPrizes {
  collected: number
  waiting: number
}

export const publicationPrizesQuery = (publicationId: string) => ['qb', 'publication-prizes', publicationId] as const

export async function readPublicationPrizes(publicationId: string, at: string = minuteNow()): Promise<PublicationPrizes> {
  const page = await runQuery<Record<string, unknown>>(PUBLISHING_TEMPLATE.publicationPrizes,
    { params: { publicationId, at }, limit: 1 })
  const row = page.items[0] ?? {}
  return { collected: Number(row.collected ?? 0), waiting: Number(row.waiting ?? 0) }
}
