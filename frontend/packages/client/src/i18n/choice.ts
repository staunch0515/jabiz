import type { Language } from './languages'

/**
 * Where the interface language of this browser came from (decision D99):
 * - `guess`: picked by the platform on a first visit from the visitor's country; never overrides anything;
 * - `choice`: chosen by the person on this device (a language switch, or the `ui` of a mailed link into an entry's
 *   frontend) and not yet saved to their account: the next sign-in on this device saves it;
 * - `saved`: the account's language, or a choice already saved to it (also a language remembered before D99).
 */
export type LanguageSource = 'guess' | 'choice' | 'saved'

export interface StoredLanguage {
  lang: Language
  source: LanguageSource
}

/** The language itself, under the key it has always had (applications may read it). */
export const LANGUAGE_KEY = 'jabiz.language'
/** Where it came from ({@link LanguageSource}); absent for a language remembered before decision D99. */
export const SOURCE_KEY = 'jabiz.language.source'

const SOURCES: readonly string[] = ['guess', 'choice', 'saved']

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** The remembered language of this browser, if it is one of the application's. */
export function readStoredLanguage(enabled: readonly Language[], store: Storage | null = storage()): StoredLanguage | null {
  try {
    const lang = store?.getItem(LANGUAGE_KEY)
    if (!lang || !(enabled as readonly string[]).includes(lang)) return null
    const source = store?.getItem(SOURCE_KEY)
    // Remembered before D99: the interface language of a switch, but not this account's for sure. Taken as saved,
    // so that signing in shows the account's rather than overwriting it.
    return { lang: lang as Language, source: source && SOURCES.includes(source) ? (source as LanguageSource) : 'saved' }
  } catch {
    return null
  }
}

export function storeLanguage(value: StoredLanguage, store: Storage | null = storage()) {
  try {
    store?.setItem(LANGUAGE_KEY, value.lang)
    store?.setItem(SOURCE_KEY, value.source)
  } catch {
    // Remembered for this page only.
  }
}

/**
 * The first guess for a visitor from `country` (ISO 3166-1 alpha-2; unknown when absent): Chinese in China, Japanese
 * in Japan, English everywhere else and when the country is not known (decision D99 item 1). An application without
 * that language gets English, else its first.
 */
export function regionLanguage(country: string | null | undefined, enabled: readonly Language[]): Language {
  const wanted: Language = country === 'CN' ? 'zh' : country === 'JP' ? 'ja' : 'en'
  if (enabled.includes(wanted)) return wanted
  return enabled.includes('en') ? 'en' : enabled[0]
}

/** The query parameter of a mailed link that names the mail's language (decision D99 item 3). */
export const LINK_LANGUAGE_PARAM = 'ui'

/**
 * The language a mailed link names (`?ui=`, decision D99 item 3), on any page, if it is one of the application's;
 * null otherwise. Never `lang`: applications use that for the language of content (a shared page), which must not set
 * the interface.
 */
export function linkLanguage(location: { search: string } | undefined, enabled: readonly Language[]): Language | null {
  if (!location) return null
  const lang = new URLSearchParams(location.search).get(LINK_LANGUAGE_PARAM)
  return lang && (enabled as readonly string[]).includes(lang) ? (lang as Language) : null
}

/** The address without the mail's language, once taken: a bookmark or a shared address does not carry it on. */
export function withoutLinkLanguage(href: string): string | null {
  const url = new URL(href)
  if (!url.searchParams.has(LINK_LANGUAGE_PARAM)) return null
  url.searchParams.delete(LINK_LANGUAGE_PARAM)
  return url.pathname + url.search + url.hash
}

/** What to do once the signed-in account's language is known: show one, save one, or neither. */
export interface AccountLanguageStep {
  /** The language to show: the account's, when it differs from what this page shows. */
  apply: Language | null
  /** The language to save to the account. */
  save: Language | null
}

/**
 * Decision D99 item 2: after a sign-in or a restored session, an unsaved choice made on this device is saved to the
 * account (it is the person's latest word); otherwise the account's language is shown; an account without one gets the
 * language this page shows. An account language the application does not have is left as it is.
 *
 * @param stored   what this browser remembers
 * @param current  the language this page shows
 * @param account  the account's language as chosen (`locale` of `GET /api/auth/account/locale`), null when none
 */
export function accountLanguageStep(stored: StoredLanguage | null, current: Language, account: string | null | undefined,
  enabled: readonly Language[]): AccountLanguageStep {
  if (stored?.source === 'choice') {
    return { apply: stored.lang === current ? null : stored.lang, save: account === stored.lang ? null : stored.lang }
  }
  if (account && (enabled as readonly string[]).includes(account)) {
    return { apply: account === current ? null : (account as Language), save: null }
  }
  return { apply: null, save: account ? null : current }
}
