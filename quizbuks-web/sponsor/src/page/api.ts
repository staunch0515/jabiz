import { api, runProcess, unwrap } from '@jabiz/client'
import { parseStoredTranslations, type TextsByLanguage } from '../content/TextTranslationsFields'
import { CONTENT_LANGUAGES, type ContentLanguage } from '../qb/api'
import { formatKudos } from '../qb/kudos'
import { SPONSOR_PAGE } from './ids'
import type { PreviewChallenge } from './PagePreview'
import { searchPublications } from '../publishing/api'

/*
 * The sponsor's page as the console edits it (Q60a): types after `SponsorPageProcesses`'s records, and its calls. No
 * logo and no story since Q65b: the page shows the onboarding's avatar and introduction.
 */

export type SponsorPageStatus = 'DRAFT' | 'PENDING' | 'PUBLISHED' | 'REJECTED' | 'TAKEN_DOWN'

/** The link name: 3 to 30 lowercase letters, digits or inner hyphens (`QbSponsorPages.HANDLE_PATTERN`). */
export const HANDLE_PATTERN = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/
export const HANDLE_LENGTH = 30
export const HEADLINE_LENGTH = 120
export const WEBSITE_LENGTH = 300
/** Q119k: `QbSponsorPages.COVER_ALT_LENGTH`, `SOCIAL_KINDS` and `SOCIAL_HANDLE_PATTERN`. */
export const COVER_ALT_LENGTH = 120
export const SOCIAL_KINDS = ['INSTAGRAM', 'X', 'FACEBOOK', 'YOUTUBE', 'TIKTOK', 'LINE'] as const
export type SocialKind = (typeof SOCIAL_KINDS)[number]
export const SOCIAL_HANDLE_PATTERN = /^[A-Za-z0-9._-]{1,50}$/

/** A social account of the page: its kind and its name without the `@`. */
export interface Social {
  kind: SocialKind
  handle: string
}

/** The stored accounts (`[{kind, handle}]` as JSON), the known kinds only. */
export function socialsOf(value: unknown): Social[] {
  try {
    const parsed: unknown = typeof value === 'string' && value ? JSON.parse(value) : []
    return Array.isArray(parsed) ? parsed.filter((s): s is Social => !!s && typeof s.handle === 'string'
      && (SOCIAL_KINDS as readonly string[]).includes(s.kind)).map((s) => ({ kind: s.kind, handle: s.handle })) : []
  } catch {
    return []
  }
}

/** The sponsor's own page as stored. */
export interface MySponsorPage {
  handle: string
  language: ContentLanguage
  headline: string
  cover: string | null
  website: string | null
  /** Q119k: the social accounts and the cover's description. */
  socials: Social[]
  coverAlt: string | null
  status: SponsorPageStatus
  rejectReason: string | null
  takedownReason: string | null
  takenDownAt: string | null
  publishedAt: string | null
  /** Taken down and not published since: the next publication waits for a person's review. */
  reviewRequired: boolean
  revision: number
  /** Q73c: the languages offered, the main one first (none: `language` only), and the headline in the others. */
  languages: ContentLanguage[]
  translations: TextsByLanguage
  translationHashes: TextsByLanguage
}

/** `SponsorPageProcesses.SaveInput`. */
export interface SponsorPageInput {
  handle: string
  language: ContentLanguage
  headline: string
  cover: string | null
  website: string | null
  /** Q119k: left out, the stored ones stay. */
  socials?: Social[]
  coverAlt?: string | null
  baseRevision: number | null
  /** Q73c: the languages offered, the main one first; none: its own language only. */
  languages?: ContentLanguage[]
  translations?: TextsByLanguage
  /** Translations still right for a changed headline (`<language>.headline`). */
  confirmed?: string[]
}

/** `SponsorPageProcesses.PageOutput`. */
export interface SponsorPageOutput {
  userId: string
  handle: string
  status: SponsorPageStatus
  revision: number
  /** `PENDING`, `APPROVED` or `NOT_REQUIRED` when the process asked for a review. */
  approval: string | null
  approvalRequestId: string | null
}

/** A column of languages (`en,zh`), the platform's only, in its order. */
export function languagesOf(value: unknown): ContentLanguage[] {
  return String(value ?? '').split(',').map((l) => l.trim())
    .filter((l): l is ContentLanguage => (CONTENT_LANGUAGES as readonly string[]).includes(l))
}

const text = (value: unknown) => (value == null || value === '' ? null : String(value))

/** The caller's page, or null before the first save. */
export async function readMySponsorPage(): Promise<MySponsorPage | null> {
  const page = await unwrap(api.POST('/api/datasets/{resourceId}/query', {
    params: { path: { resourceId: SPONSOR_PAGE.myDataset } },
    body: { limit: 1 },
  }))
  const row = (page.items ?? [])[0]?.attributes as Record<string, unknown> | undefined
  if (!row) return null
  return {
    handle: String(row.handle ?? ''),
    language: row.language as ContentLanguage,
    headline: String(row.headline ?? ''),
    cover: text(row.cover),
    website: text(row.website),
    socials: socialsOf(row.socials),
    coverAlt: text(row.coverAlt),
    status: row.status as SponsorPageStatus,
    rejectReason: text(row.rejectReason),
    takedownReason: text(row.takedownReason),
    takenDownAt: text(row.takenDownAt),
    publishedAt: text(row.publishedAt),
    reviewRequired: row.reviewRequired === true,
    revision: Number(row.revision) || 0,
    languages: languagesOf(row.languages),
    translations: parseStoredTranslations(row.translations).texts,
    translationHashes: parseStoredTranslations(row.translations).hashes,
  }
}

export const saveSponsorPage = (input: SponsorPageInput) =>
  runProcess<SponsorPageOutput>(SPONSOR_PAGE.save, { ...input })

export const submitSponsorPage = (baseRevision: number | null) =>
  runProcess<SponsorPageOutput>(SPONSOR_PAGE.submit, { baseRevision })

export const unpublishSponsorPage = (baseRevision: number | null) =>
  runProcess<SponsorPageOutput>(SPONSOR_PAGE.unpublish, { baseRevision })

/**
 * S-5 (walk 12-07: the phone said 「还没有进行中的发布」 while three were live): the live publications S33's phone
 * shows, from the Sponsor's own list (`qb.sponsor.publications`, the rows S10 shows), not the public page's template,
 * which has none before the page is published. As Takers see them: live, not only for invited people, the soonest to
 * end first, three at most.
 */
export async function readPreviewChallenges(): Promise<PreviewChallenge[]> {
  const page = await searchPublications({ statuses: ['LIVE'], sorts: [{ field: 'endAt', asc: true }],
    offset: 0, limit: 50 })
  return page.items.filter((row) => row.audience === 'PUBLIC').slice(0, 3)
    .map((row) => ({ publicationId: row.publicationId, name: row.name || row.quizTitle || '', endAt: row.endAt ?? '',
      // P25 (S33): 「一片叶子背后的山 · 第 3 期」.
      series: row.series ?? null, issueNo: row.issueNo ?? null,
      // P15 (S33): what a winner gets, short — the prize's name, or the Kudos of one paid by the platform.
      reward: row.prizeName?.trim() || (row.rewardMethod === 'PLATFORM' && Number(row.rewardValue ?? 0) > 0
        ? formatKudos(row.rewardValue) : null) }))
}
