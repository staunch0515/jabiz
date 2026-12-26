import { sponsorPagePath } from '../../qb/page'

/*
 * T4: the tabs of a Sponsor's site on the taker's side (boards ㉑ ㉑b ㉑c ㉑d ㉑e ㉑f), in the boards' order, and the
 * addresses that open one (`/s/<handle>?tab=`).
 */

export const SITE_TABS = ['record', 'publications', 'contrib', 'system', 'shop', 'about'] as const
export type SiteTab = (typeof SITE_TABS)[number]

/** The tabs of Q60's page, read as the tab that took their place. */
const LEGACY_TABS: Readonly<Record<string, SiteTab>> = { quizzes: 'publications', products: 'shop' }

/** ㉑b's filters, in the boards' order (㉑b2, Q127: the videos after the going ones). */
export const PUBLICATION_FILTERS = ['all', 'live', 'video', 'new', 'ended'] as const
export type PublicationFilter = (typeof PUBLICATION_FILTERS)[number]

/** The tab an address asks for among those offered; else the first offered. */
export function siteTabOf(search: string, offered: readonly SiteTab[]): SiteTab {
  const asked = new URLSearchParams(search).get('tab') ?? ''
  const tab = LEGACY_TABS[asked] ?? asked
  return offered.find((key) => key === tab) ?? offered[0] ?? 'publications'
}

/** ㉑b's filter an address asks for; else all. */
export function publicationFilterOf(search: string): PublicationFilter {
  const asked = new URLSearchParams(search).get('filter')
  return PUBLICATION_FILTERS.find((key) => key === asked) ?? 'all'
}

/** The address of a tab of the site (the first tab without one), with ㉑b's filter when not all. */
export function sitePath(handle: string, tab?: SiteTab, filter?: PublicationFilter): string {
  const root = sponsorPagePath(handle)
  if (!tab) return root
  const params = new URLSearchParams({ tab })
  if (tab === 'publications' && filter && filter !== 'all') params.set('filter', filter)
  return `${root}?${params.toString()}`
}
