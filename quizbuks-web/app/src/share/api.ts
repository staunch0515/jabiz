import { minuteNow, publicQuery } from '../qb/legal'
import type { ContentLanguage } from '../qb/api'
import type { QuizKind, RewardMethod } from '../qb/play'
import type { PublicProduct, PublicationProduct } from '../qb/products'
import { SPONSOR_PAGE_TEMPLATE } from './ids'

/* A sponsor's page as anybody reads it in the app (Q60a, Q60b): from the public templates only. */

/** A published page as anybody reads it. */
export interface PublicSponsorPage {
  handle: string
  language: ContentLanguage
  headline: string
  story: string | null
  logo: string | null
  cover: string | null
  website: string | null
  company: string
  /** Q73c: the languages it offers (`en,zh`, the main one first) and the one it is shown in. */
  languages?: string | null
  displayLanguage?: string | null
  /** F-M3: the domain the company proved it owns; null (or absent) when it is not verified. */
  verifiedDomain?: string | null
}

/** A live public publication the page lists. */
export interface PagePublication {
  publicationId: string
  name: string
  quizTitle: string
  kind: QuizKind
  startAt: string
  endAt: string
  timeLimitSec: number
  questionCount: number
  /** Q81: the questions drawn per taker; null (or absent) asks all of them. */
  pickCount?: number | null
  maxReward: unknown
  rewardMethod: RewardMethod
  /** Q115: the cover's public file, in the visitor's language where the card has one; null: no picture (C11). */
  cover?: string | null
}

/** A published page by its handle (typed in any case); null when there is none. */
export async function readPublicSponsorPage(handle: string, languages: readonly string[] = []):
  Promise<PublicSponsorPage | null> {
  const rows = await publicQuery<PublicSponsorPage>(SPONSOR_PAGE_TEMPLATE.page, { handle: handle.toLowerCase(),
    ...(languages.length > 0 ? { languages: languages.join(',') } : {}) }, 1)
  return rows[0] ?? null
}

/** The live public publications of the page with the handle, ending soonest first. */
export function readPagePublications(handle: string, mainlandChina = false, language?: string):
  Promise<PagePublication[]> {
  // F-S11: from mainland China (as the platform said), without what has a video that cannot be played there; the
  // template answers by these parameters only (the time to the minute), so the shared cache serves it. Q115: the
  // language picks each card's cover of that language, if any.
  return publicQuery<PagePublication>(SPONSOR_PAGE_TEMPLATE.publications, { handle: handle.toLowerCase(), language,
    ...(mainlandChina ? { mainlandChina: 'true', at: minuteNow() } : {}) }, 50)
}

/** A published page's listed products, in the sponsor's order. */
export function readPageProducts(handle: string, languages: readonly string[] = []): Promise<PublicProduct[]> {
  return publicQuery<PublicProduct>(SPONSOR_PAGE_TEMPLATE.products, { handle: handle.toLowerCase(),
    ...(languages.length > 0 ? { languages: languages.join(',') } : {}) }, 50)
}

/** A live publication's products, by question number (0: the quiz's) and in the sponsor's order. */
export async function readPublicationProducts(publicationId: string): Promise<PublicationProduct[]> {
  const rows = await publicQuery<PublicationProduct>(SPONSOR_PAGE_TEMPLATE.publicationProducts, { publicationId }, 200)
  return [...rows].sort((a, b) => Number(a.questionNo) - Number(b.questionNo) || Number(a.seq) - Number(b.seq))
}

