import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import 'dayjs/locale/ja'
import { setApiLanguage } from '../api/client'
import { session } from '../api/session'
import { getMailLanguage, onMailLanguageChange, saveAccountLanguage } from '../auth/mail'
import { clientRegion } from '../lib/region'
import {
  accountLanguageStep, LANGUAGE_KEY, linkLanguage, withoutLinkLanguage, readStoredLanguage, regionLanguage, storeLanguage, type LanguageSource,
} from './choice'
import { enabledLanguages as languages, type Language } from './languages'

/**
 * The one i18next instance of a frontend (admin, extension or an application's own SPA, decision D34 item 4): the
 * interface language also sets the API's Accept-Language and dayjs's locale. Each part adds its own texts under its
 * own namespace with {@link addMessages}: the admin frontend `translation`, `@jabiz/ui` `ui`, an admin extension `app`.
 *
 * Which language (decision D99): the `ui` of a mailed link into an entry's frontend, else what this browser
 * remembers, else, on a first visit, a guess from the visitor's country (`GET /api/client/region`: China Chinese,
 * Japan Japanese, else English). Once signed in, the account's language (the one its mail goes in) is shown, unless
 * the person chose another on this device while signed out, which is saved to the account instead; a choice made
 * while signed in is saved to the account at once. Interface and mail language are one setting.
 */

/** The browser's own language while the region is asked for, so that most first visits do not flash. */
function provisionalLanguage(): Language {
  const browser = (typeof navigator === 'undefined' ? '' : navigator.language).slice(0, 2)
  if ((languages as readonly string[]).includes(browser)) return browser as Language
  return regionLanguage(undefined, languages)
}

function apply(lang: Language) {
  setApiLanguage(lang)
  dayjs.locale(lang === 'zh' ? 'zh-cn' : lang)
  if (typeof document !== 'undefined') document.documentElement.lang = lang
}

function show(lang: Language) {
  apply(lang)
  return i18n.changeLanguage(lang)
}

function current(): Language {
  return (languages as readonly string[]).includes(i18n.language) ? (i18n.language as Language) : languages[0]
}

const fromLink = linkLanguage(typeof window === 'undefined' ? undefined : window.location, languages)
const remembered = readStoredLanguage(languages)
if (fromLink && (remembered?.lang !== fromLink || remembered.source === 'guess')) {
  storeLanguage({ lang: fromLink, source: 'choice' })
}
if (typeof window !== 'undefined') {
  // Taken once, before any router reads the address.
  const cleaned = withoutLinkLanguage(window.location.href)
  if (cleaned !== null) {
    try {
      window.history.replaceState(window.history.state, '', cleaned)
    } catch {
      // The address keeps it; harmless.
    }
  }
}
const language: Language = fromLink ?? remembered?.lang ?? provisionalLanguage()
// Unit tests never ask the network; they drive the parts (choice.ts) directly.
const askRegion = !fromLink && !remembered && import.meta.env.MODE !== 'test'
apply(language)

// Texts come with addMessages; an (empty) resources object keeps initialisation synchronous, so the first render
// already has them.
void i18n.use(initReactI18next).init({
  resources: {},
  lng: language,
  fallbackLng: languages.includes('en') ? 'en' : languages[0],
  interpolation: { escapeValue: false },
})

// Set once languageReady() gave up waiting: a later answer is remembered for the next visit but changes nothing on a
// page that is already showing.
let rendered = false

/**
 * The first visit's guess. A failed lookup shows English and remembers nothing, so the next visit asks again; a
 * choice or an account's language that came first is never replaced.
 */
const regionSettled: Promise<void> = askRegion
  ? clientRegion().then(async (region) => {
    if (readStoredLanguage(languages)) return
    const guess = regionLanguage(region.known ? region.country : undefined, languages)
    if (region.known) storeLanguage({ lang: guess, source: 'guess' })
    if (guess !== current() && !rendered) await show(guess)
  })
  : Promise.resolve()

/**
 * Resolves once the interface language is settled, at most after `wait` milliseconds: on a first visit the country
 * is asked for first. Await it before the first render to show the guessed language from the start; an answer that
 * comes later only counts from the next visit, so a page that shows never changes language by itself.
 */
export function languageReady(wait = 1500): Promise<void> {
  return Promise.race([regionSettled, new Promise<void>((resolve) => setTimeout(() => {
    rendered = true
    resolve()
  }, wait))])
}

/** Where the language this browser remembers came from; null when it remembers none (a first visit). */
export function languageSource(): LanguageSource | null {
  return readStoredLanguage(languages)?.source ?? null
}

/** Adds texts of one namespace per language; texts of other namespaces stay as they are. */
export function addMessages(namespace: string, messages: Partial<Record<Language, Record<string, unknown>>>) {
  for (const [lang, texts] of Object.entries(messages)) {
    if (texts) i18n.addResourceBundle(lang, namespace, texts, true, true)
  }
}

// Bumped by every choice: a synchronisation that started before one does not mark the newer choice as saved.
let generation = 0
let syncing: Promise<void> | null = null

async function synchronise(): Promise<void> {
  const started = generation
  try {
    // On a first visit, the country's guess (not the browser's language meanwhile) is what an account without a
    // language gets.
    await languageReady(3000)
    const account = await getMailLanguage()
    const step = accountLanguageStep(readStoredLanguage(languages), current(), account.locale ?? null, languages)
    if (step.save) await saveAccountLanguage(step.save)
    if (generation !== started) return
    if (step.apply) await show(step.apply)
    storeLanguage({ lang: current(), source: 'saved' })
  } catch {
    // Offline, refused (no user behind the session): what this page shows stays, and the next sign-in tries again.
  }
}

/**
 * Makes the interface language and the signed-in account's language one (decision D99 item 2): called by
 * `AuthProvider` once a sign-in or a restored session names the user, and after every choice while signed in. Does
 * nothing without a session; never throws.
 */
export function syncAccountLanguage(): Promise<void> {
  if (!session.accessToken()) return Promise.resolve()
  if (syncing) return syncing.then(() => syncAccountLanguage())
  const run = synchronise().finally(() => {
    syncing = null
  })
  syncing = run
  return run
}

/**
 * The person's choice of language: shown at once and remembered on this device; while signed in also saved to the
 * account, so that their mail follows (decision D99). Chosen while signed out, it is saved at the next sign-in here.
 */
export function changeLanguage(lang: Language) {
  generation += 1
  storeLanguage({ lang, source: 'choice' })
  const shown = show(lang)
  if (session.accessToken()) void syncAccountLanguage()
  return shown
}

// The account's language set by other means (`setMailLanguage`) is the interface's too.
onMailLanguageChange((locale) => {
  if (!locale || !(languages as readonly string[]).includes(locale)) return
  storeLanguage({ lang: locale, source: 'saved' })
  if (locale !== current()) void show(locale)
})

// Another tab or application of this origin changed the language: this one follows.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== LANGUAGE_KEY || !event.newValue || !(languages as readonly string[]).includes(event.newValue)) return
    if (event.newValue !== current()) void show(event.newValue as Language)
  })
}

export { languages, type Language, type LanguageSource }
export default i18n
