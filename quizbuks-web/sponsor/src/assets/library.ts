import type { ContentLanguage } from '../qb/api'
import { quizPath } from '../content/paths'
import { publicationPath } from '../publishing/paths'
import type { Asset, AssetUse } from './api'
import type { AssetStats } from './usage'

/*
 * What a row and the panel of the asset library say (Q119i, board S29), apart from the page: tested on their own.
 */

/** "Used in N places", "used in N publications" (a prize card's places are publications) or "not used yet". */
export type UsesText = { key: 'unused' } | { key: 'usedIn' | 'usedInPublications'; count: number }

export function usesOf(asset: Pick<Asset, 'kind'>, stats: AssetStats | undefined): UsesText {
  const uses = stats?.uses ?? 0
  if (uses === 0) return { key: 'unused' }
  return asset.kind === 'PRIZE' ? { key: 'usedInPublications', count: stats?.publicationUses ?? uses }
    : { key: 'usedIn', count: uses }
}

/** The languages a text of the asset is in: its own, then those its name is translated into. */
export function titleLanguages(asset: Pick<Asset, 'language' | 'translations'>): ContentLanguage[] {
  const others = Object.entries(asset.translations ?? {})
    .filter(([language, texts]) => language !== asset.language && (texts?.name ?? '').trim() !== '')
    .map(([language]) => language as ContentLanguage)
  return [asset.language, ...others]
}

/**
 * The public page's languages the asset's name has no translation in (the drawn "日文没有译文"); none without a page
 * of several languages.
 */
export function missingLanguages(asset: Pick<Asset, 'language' | 'translations'>,
  pageLanguages: readonly ContentLanguage[]): ContentLanguage[] {
  const has = new Set(titleLanguages(asset))
  return pageLanguages.filter((language) => !has.has(language))
}

/** The row's note: the places holding an older copy first, else the missing translations; none when all is well. */
export type RowNote = { key: 'staleNote'; count: number } | { key: 'untranslated'; languages: ContentLanguage[] } | null

export function noteOf(asset: Pick<Asset, 'language' | 'translations'>, stats: AssetStats | undefined,
  pageLanguages: readonly ContentLanguage[]): RowNote {
  const stale = stats?.staleUses ?? 0
  if (stale > 0) return { key: 'staleNote', count: stale }
  const missing = missingLanguages(asset, pageLanguages)
  return missing.length > 0 ? { key: 'untranslated', languages: missing } : null
}

/** Where a place is: its quiz's or publication's page; none for a removed quiz. */
export function placePath(use: Pick<AssetUse, 'quizId' | 'publicationId'>): string | null {
  return use.publicationId ? publicationPath(use.publicationId) : use.quizId ? quizPath(use.quizId) : null
}

/** "m:ss" (or "h:mm:ss") of a duration in seconds. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const rest = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`
}

/** A duration as the panel says it (board S29: "6 分 20 秒"): hours only when there are any, seconds alone below a minute. */
export function spokenDuration(seconds: number, t: (key: string, values: Record<string, number>) => string): string {
  const total = Math.max(0, Math.round(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return t('assets.library.panel.durationHms', { h, m, s })
  return m > 0 ? t('assets.library.panel.durationMs', { m, s }) : t('assets.library.panel.durationS', { s })
}
