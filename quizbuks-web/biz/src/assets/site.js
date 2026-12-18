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
  // The sign-in drop-down closes on a click outside it and on Escape (it opens and closes by itself without this).
  const signIn = doc.querySelector('[data-signin-menu]')
  if (signIn) {
    doc.addEventListener('click', (event) => {
      if (signIn.open && !signIn.contains(event.target)) signIn.open = false
    })
    signIn.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !signIn.open) return
      signIn.open = false
      signIn.querySelector('summary')?.focus()
    })
  }
  const menu = doc.querySelector('[data-menu]')
  const toggle = doc.querySelector('[data-menu-toggle]')
  if (menu && toggle) {
    toggle.addEventListener('click', () => {
      menu.hidden = !menu.hidden
      toggle.setAttribute('aria-expanded', String(!menu.hidden))
    })
  }
  const legal = doc.querySelector('[data-legal]')
  if (legal) loadLegal(win, doc, legal)
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.documentElement.dataset.base) {
  install(window)
}

// ---------------------------------------------------------------- the legal pages (B9)
/*
 * The legal texts are not written into the site: each page reads the platform's public templates (no token):
 * `qb.public.legal` (the version in effect, and the one announced for later), `qb.public.legal-history` and
 * `qb.public.legal-version` (an older version, read only). The body is Markdown, rendered here with a small renderer
 * that builds the page with DOM nodes and text only (never innerHTML): raw HTML in the text is dropped, and a link is
 * kept only when it is https or an address on this site; any other becomes its text.
 */

/** The link a text may carry: https, or an address on this site (a path or a fragment); null for any other. */
export function safeHref(href) {
  const value = String(href ?? '').trim()
  if (/^https:\/\/[^\s"'<>\\]+$/i.test(value)) return value
  if (/^\/(?![/\\])[^\s"'<>\\]*$/.test(value)) return value
  if (/^#[\w-]*$/.test(value)) return value
  return null
}

/** Inline Markdown → nodes: `{ t: 'text', v }`, `{ t: 'strong' | 'em', c }`, `{ t: 'code', v }`, `{ t: 'link', href, c }`. */
export function parseInline(source) {
  // Autolinks first (`<https://…>`), then any other raw HTML tag is dropped (as MarkdownView's skipHtml).
  const text = String(source)
    .replace(/<(https:\/\/[^\s<>]+)>/gi, '[$1]($1)')
    .replace(/<\/?[a-zA-Z!][^>]*>/g, '')
  const out = []
  let plain = ''
  const flush = () => { if (plain) out.push({ t: 'text', v: plain }); plain = '' }
  let i = 0
  while (i < text.length) {
    const rest = text.slice(i)
    let m
    if (rest[0] === '\\' && rest.length > 1 && /[\\`*_[\]()#+\-.!|<>]/.test(rest[1])) { plain += rest[1]; i += 2; continue }
    if ((m = /^`([^`]+)`/.exec(rest))) { flush(); out.push({ t: 'code', v: m[1] }); i += m[0].length; continue }
    if ((m = /^\*\*([\s\S]+?)\*\*/.exec(rest)) || (m = /^__([\s\S]+?)__/.exec(rest))) { flush(); out.push({ t: 'strong', c: parseInline(m[1]) }); i += m[0].length; continue }
    if ((m = /^\*([^*\s][\s\S]*?)\*/.exec(rest)) || (m = /^_([^_\s][\s\S]*?)_(?![\w])/.exec(rest))) { flush(); out.push({ t: 'em', c: parseInline(m[1]) }); i += m[0].length; continue }
    if ((m = /^\[([^\]]*)\]\(\s*<?((?:[^()\s<>]|\([^()\s<>]*\))*)>?(?:\s+"[^"]*")?\s*\)/.exec(rest))) {
      flush()
      const href = safeHref(m[2])
      const children = parseInline(m[1])
      out.push(href ? { t: 'link', href, c: children } : { t: 'span', c: children })
      i += m[0].length
      continue
    }
    plain += rest[0]
    i += 1
  }
  flush()
  return out
}

const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((cell) => parseInline(cell.trim()))

/**
 * Block Markdown → `{ t: 'h', level, c, id? }`, `{ t: 'p', c }`, `{ t: 'list', ordered, items }`, `{ t: 'table', head,
 * rows }`, `{ t: 'hr' }`. A leading `# ` heading is dropped (the page shows the title); the articles (`##`) get ids
 * for the table of contents.
 */
export function parseMarkdown(source) {
  const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let para = []
  let list = null
  let article = 0
  const endPara = () => { if (para.length) blocks.push({ t: 'p', c: parseInline(para.join('\n')) }); para = [] }
  const endList = () => { if (list) blocks.push(list); list = null }
  for (let k = 0; k < lines.length; k++) {
    const line = lines[k]
    let m
    if (!line.trim()) { endPara(); endList(); continue }
    if ((m = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line))) {
      endPara(); endList()
      const level = m[1].length
      if (level === 1 && blocks.length === 0) continue
      if (level <= 2) blocks.push({ t: 'h', level: 2, c: parseInline(m[2]), id: `article-${++article}` })
      else blocks.push({ t: 'h', level: Math.min(level, 4), c: parseInline(m[2]) })
      continue
    }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { endPara(); endList(); blocks.push({ t: 'hr' }); continue }
    if (/^\s*\|/.test(line) && k + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[k + 1])) {
      endPara(); endList()
      const head = cells(line)
      const rows = []
      k += 2
      while (k < lines.length && /^\s*\|/.test(lines[k])) rows.push(cells(lines[k++]))
      k -= 1
      blocks.push({ t: 'table', head, rows })
      continue
    }
    if ((m = /^\s*([-*+]|\d{1,3}[.)])\s+(.*)$/.exec(line))) {
      endPara()
      const ordered = /\d/.test(m[1])
      if (!list || list.ordered !== ordered) { endList(); list = { t: 'list', ordered, items: [] } }
      list.items.push(m[2])
      continue
    }
    if (list && /^\s{2,}\S/.test(line)) { list.items[list.items.length - 1] += `\n${line.trim()}`; continue }
    endList()
    para.push(line.replace(/^\s*>\s?/, '').trim())
  }
  endPara(); endList()
  return blocks.map((block) => block.t === 'list' ? { ...block, items: block.items.map(parseInline) } : block)
}

/** Builds the nodes of parsed Markdown in a document: elements and text nodes only. */
export function renderBlocks(doc, blocks) {
  const el = (tag, children = [], attrs = {}) => {
    const node = doc.createElement(tag)
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value)
    for (const child of children) node.appendChild(child)
    return node
  }
  const inline = (nodes) => nodes.map((n) => {
    if (n.t === 'text') return doc.createTextNode(n.v)
    if (n.t === 'code') return el('code', [doc.createTextNode(n.v)])
    if (n.t === 'strong') return el('strong', inline(n.c))
    if (n.t === 'em') return el('em', inline(n.c))
    if (n.t === 'link') {
      const external = /^https:/i.test(n.href)
      return el('a', inline(n.c), external ? { href: n.href, rel: 'noopener noreferrer', target: '_blank' } : { href: n.href })
    }
    return el('span', inline(n.c))
  })
  return blocks.map((b) => {
    if (b.t === 'h') return el(`h${b.level}`, inline(b.c), b.id ? { id: b.id } : {})
    if (b.t === 'p') return el('p', inline(b.c))
    if (b.t === 'hr') return el('hr')
    if (b.t === 'list') return el(b.ordered ? 'ol' : 'ul', b.items.map((item) => el('li', inline(item))))
    const row = (cs, tag) => el('tr', cs.map((c) => el(tag, inline(c), tag === 'th' ? { scope: 'col' } : {})))
    return el('div', [el('table', [el('thead', [row(b.head, 'th')]), el('tbody', b.rows.map((r) => row(r, 'td')))])], { class: 'tbl' })
  })
}

/** The plain text of inline nodes (the table of contents). */
export function textOf(nodes) {
  return nodes.map((n) => n.v ?? textOf(n.c ?? [])).join('')
}

/** The governing language of the legal texts, and the one a missing language falls back to (as the apps: board ㊺). */
export const LEGAL_GOVERNING = 'ja'
export const LEGAL_FALLBACK = 'en'

/** A text of the template in the page's language: `{ text, language, fallback }` (fallback: not in this language). */
export function pickLegalText(value, language) {
  if (value == null) return { text: '', language, fallback: false }
  if (typeof value === 'string') return { text: value, language, fallback: false }
  if (value[language]) return { text: value[language], language, fallback: false }
  for (const other of [LEGAL_FALLBACK, LEGAL_GOVERNING, ...Object.keys(value)]) {
    if (value[other]) return { text: value[other], language: other, fallback: true }
  }
  return { text: '', language, fallback: false }
}

/** Now to the minute, as the apps ask (the public templates are cached per minute). */
export function minuteNow(now = Date.now()) {
  return new Date(Math.floor(now / 60_000) * 60_000).toISOString()
}

async function publicRows(win, id, params, language) {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) query.append(`p.${name}`, String(value))
  query.set('limit', '100')
  query.set('count', 'false')
  const response = await win.fetch(`/api/public/queries/${encodeURIComponent(id)}?${query}`, {
    headers: { Accept: 'application/json', 'Accept-Language': language },
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return (await response.json()).items ?? []
}

const LOCALE = { zh: 'zh-Hans', ja: 'ja', en: 'en' }

/** A day as the reader reads it, in Japan's time (the governing texts take effect by it). */
export function legalDate(iso, language) {
  if (!iso) return ''
  return new Intl.DateTimeFormat(LOCALE[language] ?? 'en', { dateStyle: 'long', timeZone: 'Asia/Tokyo' }).format(new Date(iso))
}

async function loadLegal(win, doc, root) {
  const kind = root.dataset.legal
  const language = root.dataset.language ?? 'en'
  const labels = JSON.parse(root.querySelector('[data-legal-labels]')?.textContent ?? '{}')
  const body = root.querySelector('[data-legal-body]')
  const meta = root.querySelector('[data-legal-meta]')
  const old = root.querySelector('[data-legal-old]')
  const slot = root.querySelector('[data-legal-history-slot]')
  const governing = root.querySelector('[data-legal-governing]')
  const toc = root.querySelector('[data-legal-toc]')
  const titleEl = root.querySelector('[data-legal-title]')
  const el = (tag, attrs = {}, ...children) => {
    const node = doc.createElement(tag)
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value)
    for (const child of children) node.append(child)
    return node
  }
  const wanted = Number(new URLSearchParams(win.location.search).get('version'))
  const here = win.location.pathname
  const done = () => body.removeAttribute('aria-busy')
  let current
  let history = []
  try {
    ;[current, history] = await Promise.all([
      publicRows(win, 'qb.public.legal', { kind, at: minuteNow() }, language).then((rows) => rows[0] ?? null),
      publicRows(win, 'qb.public.legal-history', { kind }, language).catch(() => []),
    ])
  } catch {
    body.replaceChildren(el('div', { class: 'empty' }, el('p', {}, labels.failed), el('button', { type: 'button', class: 'btn btn-s', 'data-legal-retry': '' }, labels.retry)))
    body.querySelector('[data-legal-retry]').addEventListener('click', () => { body.setAttribute('aria-busy', 'true'); loadLegal(win, doc, root) })
    return done()
  }
  let shown = current?.versionNo != null ? current : null
  if (wanted && wanted !== current?.versionNo) {
    const version = await publicRows(win, 'qb.public.legal-version', { kind, versionNo: wanted }, language).then((rows) => rows[0] ?? null).catch(() => null)
    if (version) {
      shown = version
      old.replaceChildren(el('span', {}, `${labels.old} · ${labels.version} ${version.versionNo}`), el('a', { class: 'btn btn-s', href: here }, labels.backToCurrent))
      old.hidden = false
    }
  }
  if (!shown) {
    body.replaceChildren(el('div', { class: 'empty' }, labels.unpublished))
    return done()
  }
  const title = pickLegalText(shown.title, language).text
  if (title) titleEl.textContent = title
  // The version line: number, effective, last update (the newest published version's day), the next one if announced.
  const now = minuteNow()
  const live = history.filter((row) => !row.withdrawn && row.effectiveAt && new Date(row.effectiveAt) <= new Date(now))
  const latest = live.reduce((a, row) => (!a || row.effectiveAt > a ? row.effectiveAt : a), null) ?? shown.effectiveAt
  const item = (label, value) => el('span', {}, el('b', {}, label), value)
  const items = [item(labels.version, String(shown.versionNo)), item(labels.effective, legalDate(shown.effectiveAt, language))]
  if (shown === current) items.push(item(labels.updated, legalDate(latest, language)))
  meta.replaceChildren(...items)
  if (shown === current && current.upcomingVersionNo != null) {
    meta.append(el('span', { class: 'next' }, el('b', {}, `${labels.version} ${current.upcomingVersionNo}`),
      labels.from.replace('{date}', legalDate(current.upcomingEffectiveAt, language)), ' ',
      el('a', { href: `${here}?version=${current.upcomingVersionNo}` }, labels.view)))
  }
  if (history.length) {
    const rows = history.map((row) => el('li', {},
      el('span', {}, `${labels.version} ${row.versionNo} · ${labels.effective} ${legalDate(row.effectiveAt, language)}`),
      row.withdrawn ? el('span', { class: 'n' }, labels.withdrawn)
        : row.versionNo === current?.versionNo ? el('b', {}, labels.current)
          : el('a', { href: `${here}?version=${row.versionNo}` }, labels.view)))
    slot.replaceChildren(el('details', { class: 'history' }, el('summary', { class: 'btn btn-s' }, labels.history), el('ol', {}, ...rows)))
  }
  const text = pickLegalText(shown.body, language)
  const notes = []
  if (text.fallback) notes.push(labels.fallback)
  if (language !== LEGAL_GOVERNING) notes.push(labels.governing)
  if (notes.length) { governing.textContent = notes.join(' '); governing.hidden = false }
  const blocks = parseMarkdown(text.text)
  body.replaceChildren(...renderBlocks(doc, blocks))
  if (text.language !== language) body.setAttribute('lang', LOCALE[text.language] ?? text.language)
  // The table of contents: the articles; the current one marked while reading.
  const articles = blocks.filter((b) => b.t === 'h' && b.id)
  if (articles.length) {
    const links = articles.map((b) => el('a', { href: `#${b.id}` }, textOf(b.c)))
    const narrowLinks = articles.map((b) => el('a', { href: `#${b.id}` }, textOf(b.c)))
    toc.replaceChildren(el('b', {}, labels.toc), el('div', { class: 'toc-wide' }, ...links),
      el('details', { class: 'toc-narrow' }, el('summary', {}, `${labels.toc} · ${labels.items.replace('{n}', String(articles.length))}`), el('div', {}, ...narrowLinks)))
    toc.hidden = false
    if (typeof win.IntersectionObserver === 'function') {
      const mark = (id) => { for (const a of links) { if (a.getAttribute('href') === `#${id}`) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current') } }
      const observer = new win.IntersectionObserver((entries) => {
        const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (seen) mark(seen.target.id)
      }, { rootMargin: '-90px 0px -70% 0px' })
      for (const b of articles) observer.observe(doc.getElementById(b.id))
      mark(articles[0].id)
    }
  }
  done()
}
