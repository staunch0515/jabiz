import { DEFAULT_FEED_SORT, feedSortOf, type FeedSort } from './feedSort'
import { api, runProcess, runQuery, unwrap } from '@jabiz/client'
import { cityKey, findCity } from './cities'
import { DATASET, DICTIONARY, PROCESS, TEMPLATE } from './ids'

/*
 * The calls the QuizBuks front ends make, typed by hand after the Java records of backend/quizbuks (processes have no
 * OpenAPI types of their own). The end-to-end tests run every one of them against the server, which keeps the two
 * in step.
 */

/** A taker's own profile (`QbProfile`; a sponsor's carries only the name). */
export interface Profile {
  displayName: string
  countryCode: string | null
  city: string | null
  preferredCurrency: string | null
  revision: number
  /** Q113d-2: when the profile was made ("joined in …" on My page); absent where it is not read. */
  createdAt?: string | null
}

/** `ProfileProcesses.ProfileInput`. */
export interface ProfileInput {
  displayName: string
  countryCode: string
  city?: string | null
  preferredCurrency: string
  /** The revision edited; a newer one on the server is refused (`QB_PROFILE_CHANGED`). */
  baseRevision?: number | null
  /**
   * Registration's second step accepts the takers' terms and the privacy policy in effect (Q7b): the versions the
   * page showed, refused when no longer in effect (`QB_TERMS_OUTDATED`).
   */
  acceptTerms?: boolean
  termsVersionNo?: number | null
  privacyVersionNo?: number | null
  /**
   * Q119r: the city's code in the list (`cityKey`), which matching reads (board S11's 「城市」); `saveProfile` works it
   * out from the city and the country, so a page never sends it itself. None for a city not in the list.
   */
  cityKey?: string | null
  /**
   * The postal code in the form it is kept in (`postalCode` of `qb/postal.ts`); empty clears it. A page that does not
   * show it leaves it out, and it stays as it is.
   */
  postalCode?: string
}

/** `ProfileProcesses.ProfileOutput`. */
export interface ProfileOutput {
  userId: string
  profileId: string
  revision: number
  editedAt: string
  /** This save completed the profile (registration's second step). */
  created: boolean
}

export type ReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

/** A sponsor's own onboarding (`QbSponsor`). */
export interface Sponsor {
  contactName: string
  company: string
  intro: string | null
  /** A file of the policy `qb.sponsor-avatar`. */
  avatar: string | null
  reviewStatus: ReviewStatus
  submittedAt: string | null
  approvedAt: string | null
  rejectReason: string | null
  rejectedAt: string | null
  revision: number
  /** The language the Sponsor writes in (applied with); the original of their maps' and achievements' names. */
  language?: string | null
  /** Q73c: the introduction's translations as stored (`{language: {intro: {text, hash}}}`); none when there are none. */
  introTranslations?: string | null
  /**
   * Three languages, package 2 (boards S33i, S5bi): the language of the name written (an onboarding of before: its
   * main language); the other languages as stored (`{language: {company: {text, hash, origin,
   * confirmed}}}`); "名字不翻译".
   */
  companyLanguage?: string | null
  companyTranslations?: string | null
  companyUntranslated?: boolean
  /** Q119k (board S33): a change of the name, logo and introduction waiting for the operator's review, or sent back. */
  change?: SponsorChange | null
}

/** Q119k: the proposed values (the stored ones stay what Takers see) and where the review stands. */
export interface SponsorChange {
  company: string
  intro: string | null
  avatar: string | null
  /** As stored, like `Sponsor.introTranslations`. */
  introTranslations: string | null
  /** As stored, like `Sponsor.companyTranslations`. */
  companyLanguage?: string | null
  companyTranslations?: string | null
  companyUntranslated?: boolean
  status: 'PENDING' | 'REJECTED'
  submittedAt: string | null
  rejectReason: string | null
}

/** `SponsorProcesses.ApplyInput` (and, without `acceptTerms`, `ProfileInput`). */
export interface SponsorInput {
  displayName: string
  company: string
  intro?: string | null
  avatar?: string | null
  acceptTerms?: boolean
  baseRevision?: number | null
  /** The versions of the sponsors' terms and the privacy policy the page showed (Q7b). */
  termsVersionNo?: number | null
  privacyVersionNo?: number | null
  /** The prospecting trial that brought the sponsor (Q48e-1): a first application goes to its operator. */
  trialKey?: string | null
  /** Q73c: the introduction in other languages (`{language: {intro: text}}`), and those confirmed still right. */
  introTranslations?: Record<string, Record<string, string>>
  introConfirmed?: string[]
  /**
   * Three languages, package 2: the name in the other languages (`CompanyNames.Given`: the text, empty for the AI to
   * fill; whether an AI row is ticked 「已确认」); absent keeps them. "名字不翻译" leaves no other languages.
   */
  companyNames?: Record<string, { text: string | null; confirmed?: boolean | null }>
  companyUntranslated?: boolean
}

/** `SponsorProcesses.SponsorOutput`. */
export interface SponsorOutput {
  userId: string
  onboardingId: string
  reviewStatus: ReviewStatus
  revision: number
  /** `PENDING`, `APPROVED` or `NOT_REQUIRED` when the process asked for a review. */
  approval: string | null
  approvalRequestId: string | null
}

/** A country of the dictionary `QbCountry`: its name in each language. */
export interface Country {
  code: string
  name: Record<string, string>
}

/** An item of a static dictionary. */
export interface DictionaryItem {
  code: string
  label: string
}

/** A row of `qb.me.sign-ins`. */
export interface SignInRow {
  loginRecordId: string
  attemptTime: string
  outcome: string
  entry: string | null
  factor: string | null
  clientIp: string | null
  userAgent: string | null
}

function numberOf(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

/** The caller's one row of a dataset scoped to them (their profile, their onboarding); null when there is none. */
async function ownRow(dataset: string): Promise<Record<string, unknown> | null> {
  const page = await unwrap(api.POST('/api/datasets/{resourceId}/query', {
    params: { path: { resourceId: dataset } },
    body: { limit: 1 },
  }))
  const first = (page.items ?? [])[0]
  return first ? ((first.attributes ?? {}) as Record<string, unknown>) : null
}

/** The caller's profile, or null before the first save. */
export async function readMyProfile(): Promise<Profile | null> {
  const row = await ownRow(DATASET.myProfile)
  if (!row) return null
  return {
    displayName: String(row.displayName ?? ''),
    countryCode: (row.countryCode as string | null) ?? null,
    city: (row.city as string | null) ?? null,
    preferredCurrency: (row.preferredCurrency as string | null) ?? null,
    revision: numberOf(row.revision),
    createdAt: (row.createdAt as string | null) ?? null,
  }
}

/** The caller's onboarding as a sponsor, or null before they applied. */
export async function readMySponsor(): Promise<Sponsor | null> {
  const row = await ownRow(DATASET.mySponsor)
  if (!row) return null
  return {
    contactName: String(row.contactName ?? ''),
    company: String(row.company ?? ''),
    intro: (row.intro as string | null) ?? null,
    avatar: row.avatar == null ? null : String(row.avatar),
    reviewStatus: row.reviewStatus as ReviewStatus,
    submittedAt: (row.submittedAt as string | null) ?? null,
    approvedAt: (row.approvedAt as string | null) ?? null,
    rejectReason: (row.rejectReason as string | null) ?? null,
    rejectedAt: (row.rejectedAt as string | null) ?? null,
    revision: numberOf(row.revision),
    language: (row.language as string | null) ?? null,
    introTranslations: (row.introTranslations as string | null) ?? null,
    // An onboarding of before has its name in its main language.
    companyLanguage: (row.companyLanguage as string | null) ?? (row.language as string | null) ?? null,
    companyTranslations: (row.companyTranslations as string | null) ?? null,
    companyUntranslated: row.companyUntranslated === true,
    change: row.changeStatus === 'PENDING' || row.changeStatus === 'REJECTED' ? {
      company: String(row.changeCompany ?? ''),
      intro: (row.changeIntro as string | null) ?? null,
      avatar: row.changeAvatar == null ? null : String(row.changeAvatar),
      introTranslations: (row.changeIntroTranslations as string | null) ?? null,
      companyLanguage: (row.changeCompanyLanguage as string | null) ?? (row.companyLanguage as string | null)
        ?? (row.language as string | null) ?? null,
      companyTranslations: (row.changeCompanyTranslations as string | null) ?? null,
      companyUntranslated: row.changeCompanyUntranslated === true,
      status: row.changeStatus,
      submittedAt: (row.changeSubmittedAt as string | null) ?? null,
      rejectReason: (row.changeRejectReason as string | null) ?? null,
    } : null,
  }
}

/** The languages a quiz is written in (Q59a), the platform's. */
export type ContentLanguage = 'ja' | 'zh' | 'en'
export const CONTENT_LANGUAGES: readonly ContentLanguage[] = ['ja', 'zh', 'en']

/** The content language of an interface language (`zh-CN` → `zh`); Japanese for another. */
export function contentLanguageOf(language: string | undefined): ContentLanguage {
  const code = (language ?? '').split('-')[0] as ContentLanguage
  return CONTENT_LANGUAGES.includes(code) ? code : 'ja'
}

/**
 * One's own settings (Q57): every default when there is no row (the sound on). The quizzes' languages are no longer
 * a setting: they are the interface language's (the requester, 2026-12-01 and 2026-12-15).
 */
export interface UserSettings {
  soundOn: boolean
  /** Q77: the public certification page's name (`/u/<name>`) and whether the page is on. */
  publicHandle?: string | null
  publicPage?: boolean
  /** F-S9: the topics liked (codes of the word list) and strict mode (only publications with one of them). */
  likedTopics?: string[]
  strictTopics?: boolean
  /** Q127 H: the order chosen for the home feed (the default until chosen), remembered on the account. */
  feedSort?: FeedSort
}

export const DEFAULT_SETTINGS: UserSettings = { soundOn: true, publicHandle: null,
  publicPage: false, likedTopics: [], strictTopics: false, feedSort: DEFAULT_FEED_SORT }

function topicsOf(value: unknown): string[] {
  const listed = Array.isArray(value) ? value.map(String) : typeof value === 'string' ? value.split(',') : []
  return listed.map((code) => code.trim()).filter((code) => code !== '')
}

export async function readMySettings(): Promise<UserSettings> {
  const row = await ownRow(DATASET.mySettings)
  return { soundOn: row?.soundOff !== true,
    publicHandle: typeof row?.publicHandle === 'string' ? row.publicHandle : null, publicPage: row?.publicPage === true,
    likedTopics: topicsOf(row?.likedTopics), strictTopics: row?.strictTopics === true,
    feedSort: feedSortOf(row?.feedSort) }
}

/** Saves the settings given; one left out stays as it is. */
export async function saveMySettings(input: Partial<UserSettings>): Promise<UserSettings> {
  // Q77: an empty name clears it; one left out (undefined) stays.
  const output = await runProcess<Record<string, unknown>>(PROCESS.settingsSave, {
    soundOn: input.soundOn ?? null,
    publicHandle: input.publicHandle === undefined ? null : (input.publicHandle ?? ''),
    publicPage: input.publicPage ?? null,
    // F-S9: sent only when changed, so that the other settings' saves stay as they were.
    ...(input.likedTopics !== undefined ? { likedTopics: input.likedTopics } : {}),
    ...(input.strictTopics !== undefined ? { strictTopics: input.strictTopics } : {}),
    ...(input.feedSort !== undefined ? { feedSort: input.feedSort } : {}) })
  return { soundOn: output.soundOn !== false,
    publicHandle: typeof output.publicHandle === 'string' ? output.publicHandle : null,
    publicPage: output.publicPage === true, likedTopics: topicsOf(output.likedTopics),
    strictTopics: output.strictTopics === true, feedSort: feedSortOf(output.feedSort) }
}


/**
 * The languages whose quizzes are listed: the interface language's (the requester, 2026-12-15, "保持不显示"; the
 * server filters by the request's language and only reads that this is given).
 */
export function shownLanguages(interfaceLanguage: string): ContentLanguage[] {
  return [contentLanguageOf(interfaceLanguage)]
}

/** The most rows a dataset answers at once (the platform's page limit). */
const PAGE = 100

/** Every country, by code, page by page (there are about 250). */
export async function readCountries(): Promise<Country[]> {
  const countries: Country[] = []
  for (let offset = 0; ; offset += PAGE) {
    const page = await unwrap(api.POST('/api/datasets/{resourceId}/query', {
      params: { path: { resourceId: DATASET.countries } },
      body: { offset, limit: PAGE, sorts: [{ field: 'code', asc: true }] },
    }))
    const items = page.items ?? []
    for (const item of items) {
      const row = (item.attributes ?? {}) as Record<string, unknown>
      countries.push({ code: String(row.code), name: (row.name ?? {}) as Record<string, string> })
    }
    if (items.length < PAGE) return countries
  }
}

/** A static dictionary's items in the request's language. */
export async function readDictionary(urn: string): Promise<DictionaryItem[]> {
  const items = await unwrap(api.GET('/api/dictionaries/{urn}', { params: { path: { urn } } }))
  return (items ?? []).filter((item) => item.enabled !== false)
    .map((item) => ({ code: String(item.code), label: String(item.label ?? item.code) }))
}

export const readCurrencies = () => readDictionary(DICTIONARY.currency)

/** The caller's latest sign-ins, newest first. */
export async function readMySignIns(limit = 10): Promise<SignInRow[]> {
  return (await runQuery<SignInRow>(TEMPLATE.mySignIns, { limit })).items
}

export const saveProfile = (input: ProfileInput) =>
  runProcess<ProfileOutput>(PROCESS.profileSave, { ...input, cityKey: profileCityKey(input) })

/** Q119r: the code of the profile's city when it is a city of the country's list (in whichever language), else none. */
export function profileCityKey(input: Pick<ProfileInput, 'countryCode' | 'city'>): string | null {
  const city = findCity(input.countryCode, input.city)
  return city ? cityKey(input.countryCode, city) : null
}

export const applyAsSponsor = (input: SponsorInput) =>
  runProcess<SponsorOutput>(PROCESS.sponsorApply, { ...input })

/** An approved sponsor's change of the same (no review; the terms are not asked again). */
export const saveSponsorProfile = (input: SponsorInput) =>
  runProcess<SponsorOutput>(PROCESS.sponsorProfileSave, {
    displayName: input.displayName,
    company: input.company,
    intro: input.intro,
    avatar: input.avatar,
    baseRevision: input.baseRevision,
    ...(input.introTranslations ? { introTranslations: input.introTranslations,
      introConfirmed: input.introConfirmed ?? [] } : {}),
    ...(input.companyNames ? { companyNames: input.companyNames } : {}),
    ...(input.companyUntranslated !== undefined ? { companyUntranslated: input.companyUntranslated } : {}),
  })
