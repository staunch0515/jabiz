import { BRAND } from './brand'

/** What a row says about who stands behind a quiz: the fields the templates give, any of them missing. */
export interface SponsorOf {
  sponsorCompany?: string | null
  sponsorName?: string | null
  /** The quiz's map's owner (`QbTree.ownerKind`): `PLATFORM` for the platform's own quizzes. */
  treeOwnerKind?: string | null
}

/** The brand's name in the language shown (the boards' "好好学习吧"). */
export function brandNameIn(language: string): string {
  const names = BRAND.names as Record<string, string>
  return names[language.slice(0, 2)] ?? names.en ?? BRAND.name
}

/**
 * The one name a Sponsor goes by on every taker page (T3, walk 2026-12-07 #5): the company, as the feed's cards and
 * the boards draw it ("云岭茶舍（样板）"); the platform's own quizzes are the brand's ("好好学习吧"). The contact person
 * (`sponsorName`) stands in only where a Sponsor has no company, never beside it.
 */
export function sponsorShown(row: SponsorOf | null | undefined, language: string): string | null {
  if (!row) return null
  if (row.treeOwnerKind === 'PLATFORM') return brandNameIn(language)
  return row.sponsorCompany || row.sponsorName || null
}

/**
 * Who issued a certificate or an achievement, as a page shows it (P6, board ㊸b ㊸c "平台模板上的写「好好学习吧」"):
 * the platform's own are frozen with the one name the server knows (`certificate.issuer.platform`, the brand's
 * `name`), shown as the brand's name in the language shown; any other issuer as written.
 */
export function issuerShown(issuer: string | null | undefined, language: string): string | null {
  if (!issuer) return null
  const platform = [BRAND.name, ...Object.values(BRAND.names as Record<string, string>)]
  return platform.includes(issuer.trim()) ? brandNameIn(language) : issuer
}
