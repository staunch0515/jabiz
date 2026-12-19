// The site's pages and their addresses (one place, for the layout, the pages and the build).

/** The legal texts: the page's slug → the kind of `qb.public.legal` (the same pairs as the apps' `qb/legal.ts`). */
export const LEGAL_KINDS = {
  terms: 'TERMS_APP', 'sponsor-terms': 'TERMS_SPONSOR', privacy: 'PRIVACY', commerce: 'COMMERCE_NOTICE',
  'contest-rules': 'CONTEST_RULES', ai: 'AI_NOTICE',
}

/** The pages and their paths under a language's root. */
export const PAGE_PATH = {
  home: '', takers: 'takers/', sponsors: 'sponsors/', cases: 'cases/', compare: 'compare/', maps: 'maps/', pricing: 'pricing/',
  partners: 'partners/', contact: 'contact/',
  ...Object.fromEntries(Object.keys(LEGAL_KINDS).map((slug) => [`legal-${slug}`, `legal/${slug}/`])),
}

/** Old addresses that keep working (per language): the path → where it now is. */
export const REDIRECTS = { 'surveys/': ['sponsors', '#surveys'], 'use-cases/': ['cases', ''], 'legal/': ['legal-terms', ''] }

export function pagePath(language, page, base) {
  if (!(page in PAGE_PATH)) throw new Error(`unknown page ${page}`)
  return `${base}${language === 'en' ? '' : `${language}/`}${PAGE_PATH[page]}`
}
