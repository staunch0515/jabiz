// The business site's one script (docs/quizbuks/plans/Q31-biz-site.md): the language a first visitor is sent to, the
// language switch that is remembered, and the two sign-up buttons. No framework, no inline code (the platform's
// content security policy allows scripts from this origin only). The pure functions are exported for the tests; the
// build strips the `export` keywords and serves the file as a classic script in <head>, so that the language redirect
// runs before the English page is painted (the DOM wiring waits for DOMContentLoaded).

export const LANGUAGES = ['en', 'zh', 'ja']
/**
 * Where the visitor's language is remembered: the platform's keys (`@jabiz/client` i18n, decision D99), shared with the
 * taker app and the sponsor pages on the same origin, so a choice made here is the apps' choice too and the other way
 * round (the requester, 2026-12-13: the first visit goes by country, after that strictly the visitor's choice).
 */
export const STORAGE_KEY = 'jabiz.language'
/** Where it came from: `guess` (the country's, on a first visit), `choice` (the person's), `saved` (the account's). */
export const SOURCE_KEY = 'jabiz.language.source'
/** The site's own key before 2026-12-13, written on every visit and so never a choice: removed, not read. */
const OLD_STORAGE_KEY = 'qb-biz-lang'
/** How long the first visit of an English page waits for the country before it shows the page as it is. */
export const REGION_TIMEOUT_MS = 1500
/**
 * How long the country is still waited for after the page is shown (2026-12-17: a first visitor in Xi'an got English;
 * from mainland China the answer can take longer than the wait above, and was aborted with it, so it never arrived and
 * was never remembered). A late answer is remembered, and still turns the page while the visitor has not touched it.
 */
export const REGION_GIVE_UP_MS = 10000

/**
 * The first language for the country of the visitor's address (`GET /api/client/region`, platform D74): China zh,
 * Japan ja, anywhere else and an unknown country en (as the platform's first guess, D99 item 1).
 */
export function languageOfRegion(region) {
  const country = region && region.known && region.country ? String(region.country).toUpperCase() : ''
  if (country === 'CN') return 'zh'
  if (country === 'JP') return 'ja'
  return 'en'
}

/** The remembered language and where it came from, if it is one of the site's; null when none. */
export function readStored(store) {
  try {
    const language = store?.getItem(STORAGE_KEY) ?? null
    if (!language || !LANGUAGES.includes(language)) return null
    const source = store.getItem(SOURCE_KEY)
    // Remembered before D99 without a source: the platform takes it as the account's.
    return { language, source: ['guess', 'choice', 'saved'].includes(source) ? source : 'saved' }
  } catch {
    return null
  }
}

function write(storeArea, language, source) {
  if (!storeArea || !LANGUAGES.includes(language)) return
  try {
    storeArea.setItem(STORAGE_KEY, language)
    storeArea.setItem(SOURCE_KEY, source)
  } catch { /* private mode: nothing to remember */ }
}

/** The language and the page of a path under the base: `/biz/zh/pricing/` → { language: 'zh', page: 'pricing/' }. */
export function parsePath(pathname, base) {
  if (!pathname.startsWith(base)) return null
  const rest = pathname.slice(base.length)
  const [first, ...more] = rest.split('/')
  if (LANGUAGES.includes(first) && first !== 'en') return { language: first, page: more.join('/') }
  return { language: 'en', page: rest }
}

/** The address of the same page in another language. */
export function pathFor(language, page, base) {
  return `${base}${language === 'en' ? '' : `${language}/`}${page}`
}

/**
 * Where a visit of an English page should go when the visitor wants another language (`wanted`: the remembered
 * choice, else the first visit's guess); null when the page already is in that language. A visitor who opened a
 * language page directly (a shared link) stays on it: only the English pages redirect.
 */
export function redirectTarget({ pathname, base, wanted }) {
  const here = parsePath(pathname, base)
  if (!here || !wanted || !LANGUAGES.includes(wanted)) return null
  if (wanted === here.language || here.language !== 'en') return null
  return pathFor(wanted, here.page, base)
}

/** Whether a first visit of this page asks for the country: only an English page can redirect. */
export function needsGuess(pathname, base) {
  return parsePath(pathname, base)?.language === 'en'
}

/** Asks the server for the visitor's country, giving up after `timeoutMs`; null when unknown or not answered. */
export async function fetchRegion(win, timeoutMs = REGION_GIVE_UP_MS) {
  const controller = typeof win.AbortController === 'function' ? new win.AbortController() : null
  const timer = controller ? win.setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const response = await win.fetch('/api/client/region',
      { cache: 'no-store', credentials: 'omit', signal: controller?.signal })
    return response.ok ? await response.json() : null
  } catch {
    return null
  } finally {
    if (timer !== null) win.clearTimeout(timer)
  }
}

/**
 * Going on to sign in or sign up from a page of the site: a visitor who has not chosen (nothing remembered, or only the
 * country's guess) keeps reading in the page's language, which becomes the choice; a choice or the account's stays.
 */
export function rememberSignUpLanguage(storeArea, language) {
  const stored = readStored(storeArea)
  if (!stored || stored.source === 'guess') rememberChoice(storeArea, language)
}

/** Remembers the visitor's choice (the platform saves it to the account at the next sign-in, D99). */
export function rememberChoice(storeArea, language) {
  write(storeArea, language, 'choice')
}

/** Remembers the country's guess of a first visit (never over anything remembered). */
export function rememberGuess(storeArea, language) {
  if (!readStored(storeArea)) write(storeArea, language, 'guess')
}

/** Whether the visitor is on a phone: a coarse pointer or a narrow screen. */
export function isPhone(win) {
  try {
    return win.matchMedia('(pointer: coarse)').matches || win.innerWidth < 768
  } catch {
    return false
  }
}

/** The phone-sized window's size: a phone's 390 × 844 widened by a fifth (Q34), so the app's bars fit on one line. */
export const PHONE_WIDTH = 468
export const PHONE_HEIGHT = 844

/**
 * The window features of the phone-sized window a taker opens on a desktop: centred on the screen and never taller
 * than it. No `noopener`: with it `window.open` returns null even when the window opened, which would make the
 * blocked-popup fallback fire too. Browsers always show a popup's address bar (read-only); no feature hides it.
 */
export function phoneWindow(win) {
  const screen = win.screen ?? {}
  const availWidth = Number(screen.availWidth) || PHONE_WIDTH
  const availHeight = Number(screen.availHeight) || PHONE_HEIGHT
  const width = Math.min(PHONE_WIDTH, availWidth)
  const height = Math.min(PHONE_HEIGHT, availHeight - 40)
  // A screen left of or above the primary one has a negative origin, a valid position: clamp to the screen's own.
  const originLeft = Number(screen.availLeft) || 0
  const originTop = Number(screen.availTop) || 0
  const left = Math.max(originLeft, Math.round(originLeft + (availWidth - width) / 2))
  const top = Math.max(originTop, Math.round(originTop + (availHeight - height) / 2))
  return `popup=yes,width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
}

/** The key the app sets once it ran installed on this browser (quizbuks-web/app/src/install.tsx, Q41). */
export const APP_INSTALLED = 'qb.app.installed'

/**
 * Whether a taker's link should simply be followed, to open in the installed app (Q41): on a desktop whose browser ran
 * the app installed, a link into its scope opens the app's own window (desktop Chrome 139+ by default), which the
 * phone-sized popup would bypass. Phones go to the app anyway; a sponsor's link is never the app.
 */
export function opensInApp(kind, win) {
  if (kind !== 'taker' || isPhone(win)) return false
  try {
    return win.localStorage.getItem(APP_INSTALLED) === 'true'
  } catch {
    return false
  }
}

/**
 * Opens the app: a taker on a desktop gets a separate phone-sized window (a new tab when the browser blocks it), a
 * taker on a phone goes straight there, a sponsor always gets a new tab. Used by the sign-up and sign-in links.
 */
export function openSignUp(kind, href, win) {
  if (kind === 'taker' && !isPhone(win)) {
    const opened = win.open(href, 'quizbuks-taker', phoneWindow(win))
    if (!opened) win.open(href, '_blank', 'noopener')
    return
  }
  if (kind === 'taker') {
    win.location.assign(href)
    return
  }
  win.open(href, '_blank', 'noopener')
}

function storage(win) {
  try {
    return win.localStorage
  } catch {
    return null
  }
}

/** Whether the visitor came from a page of this site: following its own links is a choice, not a first visit. */
export function cameFromThisSite(referrer, origin) {
  try {
    return Boolean(referrer) && new URL(referrer).origin === origin
  } catch {
    return false
  }
}

/** The click of a sign-up button that the script should leave to the browser (a new tab or window asked by a modifier). */
export function isModifiedClick(event) {
  return Boolean(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || (event.button ?? 0) !== 0)
}

/** Google AdSense's loader (Auto ads), as AdSense gives it. */
export const ADSENSE_SRC = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8399814237019515'

/**
 * Adds Google AdSense's loader to the head once; not in automated browsers (`navigator.webdriver`: the e2e tests),
 * whose views Google counts as invalid traffic. Whether it was added.
 */
export function loadAds(win) {
  const doc = win.document
  if (win.navigator.webdriver || doc.querySelector(`script[src="${ADSENSE_SRC}"]`)) return false
  const script = doc.createElement('script')
  script.async = true
  script.src = ADSENSE_SRC
  script.crossOrigin = 'anonymous'
  doc.head.appendChild(script)
  return true
}

function install(win) {
  const doc = win.document
  const base = doc.documentElement.dataset.base ?? '/biz/'
  // The page's own language (the server may answer an unknown directory with the English home).
  const language = doc.documentElement.dataset.language ?? 'en'
  const store = storage(win)
  try { store?.removeItem(OLD_STORAGE_KEY) } catch { /* ignore */ }
  const stored = readStored(store)?.language ?? null
  const proceed = () => {
    loadAds(win)
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', () => wire(win, doc, store, language))
    else wire(win, doc, store, language)
  }
  // Following the site's own links is the visitor's doing: only an arrival from elsewhere is redirected.
  if (cameFromThisSite(doc.referrer, win.location.origin)) return proceed()
  const go = (wanted) => {
    const target = redirectTarget({ pathname: win.location.pathname, base, wanted })
    if (!target) return false
    win.location.replace(target + win.location.search + win.location.hash)
    return true
  }
  if (stored) {
    if (!go(stored)) proceed()
    return
  }
  if (!needsGuess(win.location.pathname, base)) return proceed()
  // The first visit of an English page: the country decides (asked of the server). The page stays hidden meanwhile,
  // at most REGION_TIMEOUT_MS, so that a visitor sent elsewhere never sees the English page flash.
  const root = doc.documentElement
  root.style.visibility = 'hidden'
  guessByCountry(win, {
    store,
    go,
    show: () => {
      root.style.visibility = ''
      proceed()
    },
  })
}

/** Whether the visitor has done something on the page (pressed, typed, scrolled): a late answer then leaves it. */
const TOUCHES = ['pointerdown', 'keydown', 'wheel', 'touchstart']

/**
 * The first visit's guess: waits up to REGION_TIMEOUT_MS for the country, then shows the page; an answer that comes
 * later (up to REGION_GIVE_UP_MS) is remembered for the next visit and still sends the visitor to their language unless
 * they have touched the page meanwhile. `go` redirects and says whether it did; `show` shows the page (called once).
 */
export function guessByCountry(win, { store, go, show }) {
  let shown = false
  let done = false
  let touched = false
  const touch = () => { touched = true }
  for (const type of TOUCHES) win.addEventListener?.(type, touch, { capture: true, passive: true })
  const stopListening = () => {
    for (const type of TOUCHES) win.removeEventListener?.(type, touch, { capture: true })
  }
  const showOnce = () => {
    if (shown || done) return
    shown = true
    show()
  }
  // Shown at the latest after the wait, even where the request cannot be aborted.
  win.setTimeout(showOnce, REGION_TIMEOUT_MS + 100)
  return fetchRegion(win).then((region) => {
    stopListening()
    const wanted = languageOfRegion(region)
    // Remembered only when the country is known, as the platform does: an unknown one asks again next time.
    if (region?.known) rememberGuess(store, wanted)
    if (done || (shown && touched)) return
    if (go(wanted)) {
      done = true
      return
    }
    showOnce()
  }, () => {
    stopListening()
    showOnce()
  })
}

function wire(win, doc, store, language) {
  // The visible switch is the visitor's choice, for this site and the apps alike.
  for (const link of doc.querySelectorAll('[data-lang]')) {
    link.addEventListener('click', () => rememberChoice(store, link.dataset.lang))
  }
  for (const button of doc.querySelectorAll('[data-signup]')) {
    button.addEventListener('click', (event) => {
      // Going on from a page read in a language, with no choice yet, chooses it: the app opens in the same language.
      rememberSignUpLanguage(store, language)
      if (isModifiedClick(event)) return
      if (opensInApp(button.dataset.signup, win)) {
        // Followed as a link to a new browsing context: the browser hands it to the installed app's window.
        button.target = '_blank'
        button.rel = 'noopener'
        return
      }
      event.preventDefault()
      openSignUp(button.dataset.signup, button.getAttribute('href'), win)
    })
  }
  // The language drop-down closes on a click outside it and on Escape (it opens and closes by itself without this).
  const languages = doc.querySelector('[data-lang-menu]')
  if (languages) {
    doc.addEventListener('click', (event) => {
      if (languages.open && !languages.contains(event.target)) languages.open = false
    })
    languages.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !languages.open) return
      languages.open = false
      languages.querySelector('summary')?.focus()
    })
  }
  const menu = doc.querySelector('[data-menu]')
  const toggle = doc.querySelector('[data-menu-toggle]')
  if (menu && toggle) {
    toggle.addEventListener('click', () => {
      const open = menu.classList.toggle('open')
      toggle.setAttribute('aria-expanded', String(open))
    })
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.documentElement.dataset.base) {
  install(window)
}
