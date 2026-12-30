// The business site's one script (docs/quizbuks/plans/Q31-biz-site.md): the language a first visitor is sent to, the
// language switch that is remembered, and the two sign-up buttons. No framework, no inline code (the platform's
// content security policy allows scripts from this origin only). The pure functions are exported for the tests; the
// build strips the `export` keywords and serves the file as a classic script in <head>, so that the language redirect
// runs before the English page is painted (the DOM wiring waits for DOMContentLoaded).
//
// Syntax: nothing newer than ES2017 (no `?.`, `??`, object spread, numeric separators, `catch` without a binding, regular-expression
// lookbehind). Older in-app browsers (WeChat's on some phones) refuse the whole file at the first such token, and
// the visitor then stays on the English page whatever their country (2026-12-25, Taiyuan). test/syntax.test.ts parses
// the built script as ES2017.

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
 * Japan ja, anywhere else and an unknown country en (as the platform's first guess, D99 item 1). Hong Kong, Macao and
 * Taiwan are their own countries in the answer and read English first (the requester, 2026-12-26).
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
    const language = store ? store.getItem(STORAGE_KEY) : null
    if (!language || !LANGUAGES.includes(language)) return null
    const source = store.getItem(SOURCE_KEY)
    // Remembered before D99 without a source: the platform takes it as the account's.
    return { language, source: ['guess', 'choice', 'saved'].includes(source) ? source : 'saved' }
  } catch (e) {
    return null
  }
}

function write(storeArea, language, source) {
  if (!storeArea || !LANGUAGES.includes(language)) return
  try {
    storeArea.setItem(STORAGE_KEY, language)
    storeArea.setItem(SOURCE_KEY, source)
  } catch (e) { /* private mode: nothing to remember */ }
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

/**
 * Where an old anchor of this page now lives (paths.mjs MOVED_ANCHORS, written into `data-moved` as `id=path` pairs):
 * `#practices` on the sponsors page → the practices page in the same language; null for any other hash.
 */
export function movedTarget(moved, hash) {
  if (!moved || !hash || hash.length < 2) return null
  const id = decodeURIComponent(hash.slice(1))
  for (const pair of moved.split(' ')) {
    const at = pair.indexOf('=')
    if (at > 0 && pair.slice(0, at) === id) return pair.slice(at + 1)
  }
  return null
}

/** Whether a first visit of this page asks for the country: only an English page can redirect. */
export function needsGuess(pathname, base) {
  const here = parsePath(pathname, base)
  return Boolean(here) && here.language === 'en'
}

/** Asks the server for the visitor's country, giving up after `timeoutMs`; null when unknown or not answered. */
export async function fetchRegion(win, timeoutMs = REGION_GIVE_UP_MS) {
  const controller = typeof win.AbortController === 'function' ? new win.AbortController() : null
  const timer = controller ? win.setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const response = await win.fetch('/api/client/region',
      { cache: 'no-store', credentials: 'omit', signal: controller ? controller.signal : undefined })
    return response.ok ? await response.json() : null
  } catch (e) {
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
  } catch (e) {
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
  const screen = win.screen || {}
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
  } catch (e) {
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
  } catch (e) {
    return null
  }
}

/** Whether the visitor came from a page of this site: following its own links is a choice, not a first visit. */
export function cameFromThisSite(referrer, origin) {
  try {
    return Boolean(referrer) && new URL(referrer).origin === origin
  } catch (e) {
    return false
  }
}

/** The click of a sign-up button that the script should leave to the browser (a new tab or window asked by a modifier). */
export function isModifiedClick(event) {
  return Boolean(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || (event.button || 0) !== 0)
}

function install(win) {
  const doc = win.document
  const base = doc.documentElement.dataset.base || '/biz/'
  // The page's own language (the server may answer an unknown directory with the English home).
  const language = doc.documentElement.dataset.language || 'en'
  // An old anchor that is a page now (/sponsors/#practices): straight there, before anything is painted.
  const moved = movedTarget(doc.documentElement.dataset.moved, win.location.hash)
  if (moved) {
    win.location.replace(moved)
    return
  }
  const store = storage(win)
  try { if (store) store.removeItem(OLD_STORAGE_KEY) } catch (e) { /* ignore */ }
  const remembered = readStored(store)
  const stored = remembered ? remembered.language : null
  const proceed = () => {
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
  if (win.addEventListener) for (const type of TOUCHES) win.addEventListener(type, touch, { capture: true, passive: true })
  const stopListening = () => {
    if (win.removeEventListener) for (const type of TOUCHES) win.removeEventListener(type, touch, { capture: true })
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
    if (region && region.known) rememberGuess(store, wanted)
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
  // The same for a hash set later on the page (a pasted link in the same tab).
  if (doc.documentElement.dataset.moved) {
    win.addEventListener('hashchange', () => {
      const moved = movedTarget(doc.documentElement.dataset.moved, win.location.hash)
      if (moved) win.location.replace(moved)
    })
  }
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
      const summary = signIn.querySelector('summary')
      if (summary) summary.focus()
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
  initConsult(win, doc, store, language)
}

/**
 * Marks <html> with `data-scrollbars="classic"` when this browser's scrollbar takes room: only then does site.css keep
 * its place (`scrollbar-gutter: stable`), so a short page is as wide as a long one. Chromium keeps the gutter even for a
 * scrollbar that is not drawn (hidden, as in the e2e run on Linux), 15 px of nothing at the right of every page
 * (2026-12-20, #1186 reverted by #1192). Run in <head>, before the page is painted: the probe hangs from <html>.
 */
export function markClassicScrollbars(doc) {
  const probe = doc.createElement('div')
  probe.style.cssText = 'position:absolute;top:-9999px;width:100px;height:100px;overflow:scroll;visibility:hidden'
  doc.documentElement.appendChild(probe)
  const width = probe.offsetWidth - probe.clientWidth
  probe.remove()
  if (width > 0) doc.documentElement.dataset.scrollbars = 'classic'
  else delete doc.documentElement.dataset.scrollbars
  return width
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.documentElement.dataset.base) {
  markClassicScrollbars(document)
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
  const value = String(href == null ? '' : href).trim()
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

/** A table row's cells: split at each `|` that no backslash escapes (no lookbehind: old engines cannot parse one). */
function splitRow(text) {
  const parts = ['']
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '|' && text[i - 1] !== '\\') parts.push('')
    else parts[parts.length - 1] += text[i]
  }
  return parts
}
const cells = (line) => splitRow(line.trim().replace(/^\|/, '').replace(/\|$/, '')).map((cell) => parseInline(cell.trim()))

/**
 * Block Markdown → `{ t: 'h', level, c, id? }`, `{ t: 'p', c }`, `{ t: 'list', ordered, items }`, `{ t: 'table', head,
 * rows }`, `{ t: 'hr' }`. A leading `# ` heading is dropped (the page shows the title); the articles (`##`) get ids
 * for the table of contents.
 */
export function parseMarkdown(source) {
  const lines = String(source == null ? '' : source).replace(/\r\n?/g, '\n').split('\n')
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
  return blocks.map((block) => block.t === 'list' ? Object.assign({}, block, { items: block.items.map(parseInline) }) : block)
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
  return nodes.map((n) => (n.v != null ? n.v : textOf(n.c || []))).join('')
}

/** The governing language of the legal texts (English since 2026-12-30), and the one a missing language falls back to (as the apps: board ㊺). */
export const LEGAL_GOVERNING = 'en'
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
  return new Date(Math.floor(now / 60000) * 60000).toISOString()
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
  return (await response.json()).items || []
}

const LOCALE = { zh: 'zh-Hans', ja: 'ja', en: 'en' }

/** A day as the reader reads it, in Japan's time (the governing texts take effect by it). */
export function legalDate(iso, language) {
  if (!iso) return ''
  return new Intl.DateTimeFormat(LOCALE[language] || 'en', { dateStyle: 'long', timeZone: 'Asia/Tokyo' }).format(new Date(iso))
}

async function loadLegal(win, doc, root) {
  const kind = root.dataset.legal
  const language = root.dataset.language || 'en'
  const labels = JSON.parse((root.querySelector('[data-legal-labels]') || {}).textContent || '{}')
  const body = root.querySelector('[data-legal-body]')
  const meta = root.querySelector('[data-legal-meta]')
  const old = root.querySelector('[data-legal-old]')
  const slot = root.querySelector('[data-legal-history-slot]')
  const governing = root.querySelector('[data-legal-governing]')
  const toc = root.querySelector('[data-legal-toc]')
  const el = (tag, attrs = {}, ...children) => {
    const node = doc.createElement(tag)
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value)
    for (const child of children) node.append(child)
    return node
  }
  const wanted = Number(new URLSearchParams(win.location.search).get('version'))
  const here = win.location.pathname
  const done = () => body.removeAttribute('aria-busy')
  // The places drawn for the version line, the history and the contents keep their size; with nothing to put in them
  // they stay empty, not gone (需求方 2026-12-20).
  const unfilled = () => {
    meta.replaceChildren()
    slot.style.visibility = 'hidden'
    toc.style.visibility = 'hidden'
  }
  let current
  let history = []
  try {
    ;[current, history] = await Promise.all([
      publicRows(win, 'qb.public.legal', { kind, at: minuteNow() }, language).then((rows) => rows[0] || null),
      publicRows(win, 'qb.public.legal-history', { kind }, language).catch(() => []),
    ])
  } catch (e) {
    body.replaceChildren(el('div', { class: 'empty' }, el('p', {}, labels.failed), el('button', { type: 'button', class: 'btn btn-s', 'data-legal-retry': '' }, labels.retry)))
    unfilled()
    body.querySelector('[data-legal-retry]').addEventListener('click', () => { body.setAttribute('aria-busy', 'true'); loadLegal(win, doc, root) })
    return done()
  }
  let shown = current && current.versionNo != null ? current : null
  if (wanted && wanted !== (current ? current.versionNo : undefined)) {
    const version = await publicRows(win, 'qb.public.legal-version', { kind, versionNo: wanted }, language).then((rows) => rows[0] || null).catch(() => null)
    if (version) {
      shown = version
      old.replaceChildren(el('span', {}, `${labels.old} · ${labels.version} ${version.versionNo}`), el('a', { class: 'btn btn-s', href: here }, labels.backToCurrent))
      old.hidden = false
    }
  }
  if (!shown) {
    body.replaceChildren(el('div', { class: 'empty' }, labels.unpublished))
    unfilled()
    return done()
  }
  // The heading stays the page's own name (2026-12-20: replaced by the text's title it wrapped differently and the page
  // under it moved); the text's title is the document's, shown in its body.
  // The version line: number, effective, last update (the newest published version's day), the next one if announced.
  const now = minuteNow()
  const live = history.filter((row) => !row.withdrawn && row.effectiveAt && new Date(row.effectiveAt) <= new Date(now))
  const latest = live.reduce((a, row) => (!a || row.effectiveAt > a ? row.effectiveAt : a), null) || shown.effectiveAt
  const item = (label, value) => el('span', {}, el('b', {}, label), value)
  const items = [item(labels.version, String(shown.versionNo)), item(labels.effective, legalDate(shown.effectiveAt, language))]
  if (shown === current) items.push(item(labels.updated, legalDate(latest, language)))
  meta.replaceChildren(...items)
  if (shown === current && current.upcomingVersionNo != null) {
    meta.append(el('span', { class: 'next' }, el('b', {}, `${labels.version} ${current.upcomingVersionNo}`),
      labels.from.replace('{date}', legalDate(current.upcomingEffectiveAt, language)), ' ',
      el('a', { href: `${here}?version=${current.upcomingVersionNo}` }, labels.view)))
  }
  if (!history.length) slot.style.visibility = 'hidden'
  else {
    const rows = history.map((row) => el('li', {},
      el('span', {}, `${labels.version} ${row.versionNo} · ${labels.effective} ${legalDate(row.effectiveAt, language)}`),
      row.withdrawn ? el('span', { class: 'n' }, labels.withdrawn)
        : row.versionNo === (current ? current.versionNo : undefined) ? el('b', {}, labels.current)
          : el('a', { href: `${here}?version=${row.versionNo}` }, labels.view)))
    slot.querySelector('ol').replaceChildren(...rows)
  }
  const text = pickLegalText(shown.body, language)
  const notes = []
  if (text.fallback) notes.push(labels.fallback)
  // "This translation is for reference" only on a translation: not on the governing (English) text shown in its place.
  if (text.language !== LEGAL_GOVERNING) notes.push(labels.governing)
  if (notes.length && governing) governing.textContent = notes.join(' ')
  const blocks = parseMarkdown(text.text)
  body.replaceChildren(...renderBlocks(doc, blocks))
  if (text.language !== language) body.setAttribute('lang', LOCALE[text.language] || text.language)
  // The table of contents: the articles; the current one marked while reading.
  const articles = blocks.filter((b) => b.t === 'h' && b.id)
  if (articles.length) {
    const links = articles.map((b) => el('a', { href: `#${b.id}` }, textOf(b.c)))
    const narrowLinks = articles.map((b) => el('a', { href: `#${b.id}` }, textOf(b.c)))
    toc.querySelector('.toc-wide').replaceChildren(...links)
    toc.querySelector('.toc-narrow > summary').textContent = `${labels.toc} · ${labels.items.replace('{n}', String(articles.length))}`
    toc.querySelector('.toc-narrow > div').replaceChildren(...narrowLinks)
    if (typeof win.IntersectionObserver === 'function') {
      const mark = (id) => { for (const a of links) { if (a.getAttribute('href') === `#${id}`) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current') } }
      const observer = new win.IntersectionObserver((entries) => {
        const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (seen) mark(seen.target.id)
      }, { rootMargin: '-90px 0px -70% 0px' })
      for (const b of articles) observer.observe(doc.getElementById(b.id))
      mark(articles[0].id)
    }
  } else toc.style.visibility = 'hidden'
  done()
}

// ---------------------------------------------------------------- the AI consultation (B11)
/*
 * Boards B11, Ai, AiStates, AiPhone: a visitor answers the AI five times, free (the platform pays), and gets a plan
 * that uses only what the platform has. Open on every page from the button at the bottom right (and the home page's
 * section, the cases page's "问 AI"): a drawer 420 wide on a computer, the whole screen on a phone. The visitor does not
 * sign in: the platform's visitor processes (decision D100) `QB_AI_CONSULT_VISITOR_READ` / `_ASK`, with a random key
 * this browser keeps (the visitor's rounds, and the "became a Sponsor" mark the Sponsor app gives once they sign in)
 * and each round's secret, given once. Nothing is shown until the platform says the consultation is open.
 * The AI's words are text only (never Markdown or links); the fees' words and the buttons are the page's own.
 */

export const CONSULT_VISITOR_KEY = 'qb.consult.visitor'
export const CONSULT_ROUND_KEY = 'qb.consult.round'
export const CONSULT_POLL_MS = 2500
/** How long the drawer reads again for an answer before it shows it as not answered (the platform's own is 5 min). */
export const CONSULT_POLL_LIMIT_MS = 4 * 60 * 1000
const CONSULT_PROCESS = { read: 'QB_AI_CONSULT_VISITOR_READ', ask: 'QB_AI_CONSULT_VISITOR_ASK' }
const CONSULT_AREAS = ['QUIZ', 'PUBLICATION', 'REWARD', 'SKILLS', 'AUDIENCE']
/** The options that ask the person to write (the last of the opening's): tapping one focuses the text box. */
const WRITE_BELOW = /[（(](在下面写|下に書く|write below)[）)]\s*$/i

/** The AI's turn as stored (`ConsultMessages.toJson`); null when it cannot be read. */
export function parseTurn(body) {
  if (typeof body !== 'string' || !body) return null
  try {
    const d = JSON.parse(body)
    if (d.kind !== 'QUESTION' && d.kind !== 'PLAN') return null
    const strings = (v) => (Array.isArray(v) ? v.filter((s) => typeof s === 'string' && s !== '') : [])
    return {
      kind: d.kind,
      text: typeof d.text === 'string' ? d.text : '',
      notAvailable: typeof d.notAvailable === 'string' && d.notAvailable ? d.notAvailable : null,
      options: strings(d.options),
      cases: strings(d.cases),
      steps: Array.isArray(d.steps) ? d.steps.filter((s) => s && CONSULT_AREAS.includes(s.area) && typeof s.text === 'string')
        .map((s) => ({ area: s.area, text: s.text })) : [],
    }
  } catch (e) {
    return null
  }
}

/** Whether an option asks the person to write their own answer. */
export function writesBelow(option) {
  return WRITE_BELOW.test(option)
}

/** `{n}` in a text. */
export function withCount(text, n) {
  return String(text).replaceAll('{n}', String(n))
}

/** The visitor's key for this page when the browser keeps nothing (storage blocked): the round still works. */
let pageVisitorKey = null

/**
 * The key this browser keeps for the visitor (made on first use). Without storage, a key for this page only: the
 * visitor can still consult, only the "became a Sponsor" mark cannot follow them.
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} store
 * @param {() => string} [random]
 */
export function visitorKeyOf(store, random = () => globalThis.crypto.randomUUID()) {
  try {
    if (!store) throw new Error('no storage')
    let key = store.getItem(CONSULT_VISITOR_KEY)
    if (!key || !/^[0-9a-f-]{36}$/i.test(key)) {
      key = random()
      store.setItem(CONSULT_VISITOR_KEY, key)
    }
    return key
  } catch (e) {
    if (pageVisitorKey == null) pageVisitorKey = random()
    return pageVisitorKey
  }
}

export function readRound(store) {
  try {
    const round = JSON.parse((store ? store.getItem(CONSULT_ROUND_KEY) : null) || 'null')
    return round && typeof round.consultId === 'string' && typeof round.roundKey === 'string' ? round : null
  } catch (e) {
    return null
  }
}

function writeRound(store, round) {
  try {
    if (!store) return
    if (round) store.setItem(CONSULT_ROUND_KEY, JSON.stringify(round))
    else store.removeItem(CONSULT_ROUND_KEY)
  } catch (e) { /* ignore */ }
}

/**
 * What the drawer shows of a round as read (`ReadOutput`), with an answer the page is sending (`sending`) or could
 * not send (`unsent`): the messages in order, the chip (answers left, orange at the last, used up after the plan),
 * whether the AI is answering, whether the last answer failed, and the question to answer now.
 * @param {any} read
 * @param {{ sending?: string | null, unsent?: string | null }} [pending]
 */
export function consultView(read, { sending = null, unsent = null } = {}) {
  const max = read && read.maxAnswers != null ? read.maxAnswers : 5
  const messages = ((read && read.messages) || []).map((m) => (m.role === 'AI'
    ? { role: 'AI', turn: parseTurn(m.body) } : { role: 'PERSON', text: m.body != null ? m.body : '', state: m.state != null ? m.state : null }))
  if (!messages.length && read && read.opening) messages.push({ role: 'AI', turn: parseTurn(read.opening) })
  if (sending) messages.push({ role: 'PERSON', text: sending, state: 'QUEUED' })
  const last = messages[messages.length - 1]
  const lastPerson = Boolean(last) && last.role === 'PERSON'
  const waiting = lastPerson && last.state === 'QUEUED'
  const failed = lastPerson && (last.state === 'FAILED' || (unsent !== null && last.text === unsent))
  if (unsent !== null && !sending && !(lastPerson && last.text === unsent)) {
    messages.push({ role: 'PERSON', text: unsent, state: 'FAILED' })
  }
  const planned = (Boolean(read) && read.status === 'PLANNED') || messages.some((m) => m.role === 'AI' && Boolean(m.turn) && m.turn.kind === 'PLAN')
  const answers = read && read.answers != null ? read.answers : 0
  const left = Math.max(0, max - answers - (waiting ? 1 : 0))
  const lastAi = [...messages].reverse().find((m) => m.role === 'AI')
  const question = !planned && !waiting && !failed && lastAi && lastAi.turn && lastAi.turn.kind === 'QUESTION' ? lastAi : null
  return {
    messages, waiting, failed: failed || (unsent !== null && messages.length > 0 && messages[messages.length - 1].state === 'FAILED'), planned, max, left,
    chip: planned || left === 0 && !waiting ? 'usedUp' : 'left',
    lastOne: !planned && left === 1,
    question,
  }
}

async function consultCall(win, process, input, language) {
  const response = await win.fetch(`/api/public/processes/${process}`, {
    method: 'POST', credentials: 'omit', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Language': language },
    body: JSON.stringify(input),
  })
  if (!response.ok) {
    let codes = []
    try {
      const problem = await response.json()
      codes = (problem.violations || []).map((v) => v.ruleCode || v.code).filter(Boolean)
      if (problem.code) codes.push(problem.code)
    } catch (e) { /* ignore */ }
    const error = new Error(`consultation ${response.status}`)
    error.status = response.status
    error.codes = codes
    throw error
  }
  return response.json()
}

const SVG = 'http://www.w3.org/2000/svg'
function sparkle(doc, size = 16) {
  const svg = doc.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('width', String(size))
  svg.setAttribute('height', String(size))
  svg.setAttribute('aria-hidden', 'true')
  const path = doc.createElementNS(SVG, 'path')
  path.setAttribute('d', 'M12 2l2.2 6.3L20.5 10.5l-6.3 2.2L12 19l-2.2-6.3L3.5 10.5l6.3-2.2zM19 15l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z')
  path.setAttribute('fill', 'currentColor')
  svg.append(path)
  return svg
}

function cross(doc) {
  return icon(doc, 'M6 6l12 12M18 6L6 18', true)
}
function arrow(doc) {
  return icon(doc, 'M12 19V5M5 12l7-7 7 7', true)
}
function icon(doc, d, stroke) {
  const svg = doc.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('width', '18')
  svg.setAttribute('height', '18')
  svg.setAttribute('aria-hidden', 'true')
  const path = doc.createElementNS(SVG, 'path')
  path.setAttribute('d', d)
  if (stroke) {
    path.setAttribute('fill', 'none')
    path.setAttribute('stroke', 'currentColor')
    path.setAttribute('stroke-width', '2.2')
    path.setAttribute('stroke-linecap', 'round')
    path.setAttribute('stroke-linejoin', 'round')
  }
  svg.append(path)
  return svg
}

/**
 * The consultation is closed (or cannot be reached): the home page's card and the rows that open it turn, in the place
 * they already take, into a way to write to us (需求方 2026-12-20: nothing appears or disappears once the page shows).
 */
function consultClosed(doc) {
  const card = doc.querySelector('[data-ai-home] [data-ai-card]')
  if (card && card.dataset.state === 'loading') card.dataset.state = 'closed'
  for (const row of doc.querySelectorAll('[data-ai-cases]')) {
    row.dataset.state = 'closed'
    for (const part of row.querySelectorAll('.ask-open')) part.setAttribute('aria-hidden', 'true')
    for (const part of row.querySelectorAll('.ask-closed')) part.removeAttribute('aria-hidden')
    for (const link of row.querySelectorAll('.ask-closed a')) link.removeAttribute('tabindex')
    for (const button of row.querySelectorAll('.ask-open button')) button.setAttribute('tabindex', '-1')
  }
}

function initConsult(win, doc, store, language) {
  const slot = doc.querySelector('[data-ai-slot]')
  const data = slot ? slot.querySelector('[data-ai-texts]') : null
  if (!slot || !data || typeof win.fetch !== 'function') return consultClosed(doc)
  let t
  try { t = JSON.parse(data.textContent) } catch (e) { return consultClosed(doc) }
  const el = (tag, attrs = {}, ...children) => {
    const node = doc.createElement(tag)
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue
      if (k.startsWith('on')) node.addEventListener(k.slice(2), v)
      else node.setAttribute(k, v === true ? '' : v)
    }
    for (const child of children.flat()) if (child != null && child !== false) node.append(child)
    return node
  }
  const state = { read: null, round: readRound(store), sending: null, unsent: null, open: false, opener: null, since: 0, timer: 0 }

  // The button at the bottom right, and the drawer with its backdrop.
  const launch = el('button', { type: 'button', class: 'ai-launch', 'aria-haspopup': 'dialog', 'data-ai-launch': true,
    onclick: () => openDrawer(launch) }, sparkle(doc, 18), el('span', {}, t.open))
  const backdrop = el('div', { class: 'ai-backdrop', hidden: true, onclick: () => closeDrawer() })
  const titleId = 'ai-drawer-title'
  const chip = el('span', { class: 'ai-chip', 'data-ai-chip': true })
  const closeButton = el('button', { type: 'button', class: 'ai-x', 'aria-label': t.close, onclick: () => closeDrawer() }, cross(doc))
  const list = el('div', { class: 'ai-list', 'data-ai-list': true, 'aria-live': 'polite', tabindex: '-1' })
  const foot = el('div', { class: 'ai-foot', 'data-ai-foot': true })
  const drawer = el('div', { class: 'ai-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, hidden: true,
    'data-ai-drawer': true },
  el('div', { class: 'ai-head' }, el('div', { class: 'ai-head-t' }, el('b', { id: titleId }, t.title), chip), closeButton), list, foot)
  drawer.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); closeDrawer() }
    if (event.key === 'Tab') {
      const focusable = [...drawer.querySelectorAll('button:not([disabled]), a[href], textarea, input')]
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && doc.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && doc.activeElement === last) { event.preventDefault(); first.focus() }
    }
  })
  slot.append(launch, backdrop, drawer)

  const disclosure = () => el('p', { class: 'ai-notice' }, t.notice,
    el('a', { href: t.paths.aiNotice }, t.noticeLink), ' · ', el('a', { href: t.paths.privacy }, t.privacyLink))

  function openDrawer(opener) {
    state.open = true
    state.opener = opener || null
    drawer.hidden = false
    backdrop.hidden = false
    launch.setAttribute('aria-expanded', 'true')
    doc.documentElement.classList.add('ai-open')
    render()
    closeButton.focus()
  }

  function closeDrawer() {
    if (!state.open) return
    state.open = false
    drawer.hidden = true
    backdrop.hidden = true
    launch.setAttribute('aria-expanded', 'false')
    doc.documentElement.classList.remove('ai-open')
    ;(state.opener || launch).focus()
  }

  async function read() {
    const round = state.round
    try {
      state.read = await consultCall(win, CONSULT_PROCESS.read, round ? Object.assign({}, round, { language }) : { language }, language)
    } catch (error) {
      if (error.status === 404 && round) {
        // The round is gone (kept a year, or another browser's): a new one starts with the next answer.
        state.round = null
        writeRound(store, null)
        return read()
      }
      throw error
    }
    return state.read
  }

  function poll() {
    win.clearTimeout(state.timer)
    const view = consultView(state.read)
    if (!view.waiting) return
    if (Date.now() - state.since > CONSULT_POLL_LIMIT_MS) {
      // Long enough: shown as not answered (the platform lets it be tried again after its own wait).
      const last = state.read.messages[state.read.messages.length - 1]
      if (last) last.state = 'FAILED'
      return render()
    }
    state.timer = win.setTimeout(async () => {
      try { await read() } catch (e) { /* read again next time */ }
      render()
      poll()
    }, CONSULT_POLL_MS)
  }

  async function ask(input, words) {
    state.sending = words != null ? words : null
    state.unsent = null
    render()
    try {
      const round = state.round
      const output = await consultCall(win, CONSULT_PROCESS.ask,
        Object.assign({}, round || { visitorKey: visitorKeyOf(store) }, input, { language }), language)
      if (output.newRoundKey) {
        state.round = { consultId: output.consultId, roundKey: output.newRoundKey }
        writeRound(store, state.round)
      }
      state.sending = null
      await read()
      state.since = Date.now()
    } catch (error) {
      state.sending = null
      if (error.status === 404) {
        state.round = null
        writeRound(store, null)
      }
      // Not sent (busy, the day's answers used up, the address's hour): shown as not answered, tried again as typed.
      if (!input.retry) state.unsent = words
      try { await read() } catch (e) { /* keep what is shown */ }
      if (input.retry && state.read) {
        const last = state.read.messages[state.read.messages.length - 1]
        if (last && last.role === 'PERSON' && last.state === 'QUEUED') last.state = 'FAILED'
      }
    }
    render()
    poll()
  }

  function answer(words) {
    const text = String(words == null ? '' : words).trim()
    if (!text) return
    ask({ answer: text }, text)
  }

  function retry() {
    if (state.unsent !== null) return answer(state.unsent)
    ask({ retry: true }, null)
  }

  function optionRows(turn, { chosen = null, live = false, input = null } = {}) {
    return el('div', { class: 'ai-opts', role: live ? 'group' : null, 'aria-label': live ? turn.text : null },
      turn.options.map((option) => {
        const picked = option === chosen
        if (!live) return el('div', { class: `ai-opt${picked ? ' on' : ''}` }, el('i', { 'aria-hidden': 'true' }), option)
        return el('button', { type: 'button', class: 'ai-opt', onclick: () => {
          if (writesBelow(option)) { if (input) input.focus(); return }
          answer(option)
        } }, el('i', { 'aria-hidden': 'true' }), option)
      }))
  }

  /** An AI row (board AiStates): the sparkle tile, then the words. */
  const aiRow = (...children) => el('div', { class: 'ai-row' }, el('span', { class: 'ai-av', 'aria-hidden': 'true' }, sparkle(doc)),
    el('div', { class: 'ai-body' }, ...children))

  function aiBubble(turn, { live, chosen, input }) {
    if (!turn) return aiRow(el('span', {}, t.loadFailed))
    if (turn.kind === 'PLAN') return planCard(turn)
    const parts = []
    if (turn.notAvailable) {
      parts.push(el('span', { class: 'ai-na' }, el('b', {}, t.notAvailable), turn.notAvailable))
      parts.push(el('span', {}, t.backTo))
    }
    parts.push(el('b', { class: 'ai-q' }, turn.text))
    if (turn.options.length) parts.push(optionRows(turn, { chosen, live, input }))
    return aiRow(...parts)
  }

  function planCard(turn) {
    // The cases are the cases page's own, linked to their group there; the fees' words are the page's.
    const cases = turn.cases.map((name) => {
      // A name the cases page does not have (the AI is told to use its names only) is shown as it is, unlinked.
      if (!t.cases[name]) return el('div', { class: 'ai-case' }, el('span', { class: 'ai-case-h' }, el('b', {}, name)))
      const [group, learn, get] = t.cases[name]
      return el('a', { class: 'ai-case', href: `${t.paths.cases}#${group}` },
        el('span', { class: 'ai-case-h' }, el('b', {}, name), el('span', {}, `${t.plan.caseLink} ›`)),
        el('span', { class: 'ai-case-l' }, el('span', {}, t.plan.learn), learn),
        el('span', { class: 'ai-case-l' }, el('span', {}, t.plan.get), el('b', {}, get)))
    })
    const steps = turn.steps.map((step) => el('div', { class: 'ai-step' }, el('span', {}, t.areas[step.area] || step.area), el('span', {}, step.text)))
    return aiRow(
      turn.text ? el('span', {}, turn.text) : null,
      el('div', { class: 'ai-plan', 'data-ai-plan': true },
        el('div', { class: 'ai-plan-h' }, el('b', {}, t.plan.title), el('span', {}, t.plan.scope)),
        cases.length ? el('div', { class: 'ai-plan-s' }, el('b', {}, t.plan.cases), cases) : null,
        steps.length ? el('div', { class: 'ai-plan-s' }, el('b', {}, t.plan.steps), steps) : null,
        el('div', { class: 'ai-plan-s' }, el('b', {}, t.plan.fees), el('p', {}, t.plan.feesText, ' ', el('a', { href: t.paths.pricing }, t.plan.feesLink))),
        el('div', { class: 'ai-plan-s' }, el('b', {}, t.plan.next), el('div', {}, el('a', { class: 'btn btn-p ai-btn', href: t.paths.become }, t.plan.become)))))
  }

  function composer(view, { first = false, onSend = answer } = {}) {
    const busy = view.waiting || state.sending !== null
    const hint = first ? t.writeFirst : busy ? t.waitingHint : t.write
    const box = el('textarea', { rows: '1', class: 'ai-input', maxlength: '500', 'aria-label': hint, placeholder: hint, disabled: busy })
    const send = () => {
      const text = box.value.trim()
      if (!text) return
      box.value = ''
      onSend(text)
    }
    box.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); send() }
    })
    const row = el('div', { class: `ai-compose${busy ? ' busy' : ''}` }, box,
      el('button', { type: 'button', class: 'ai-send', 'aria-label': t.send, disabled: busy, onclick: send }, arrow(doc)))
    return { row, box }
  }

  function chipOf(view) {
    const used = view.chip === 'usedUp'
    chip.textContent = used ? withCount(t.usedUp, view.max) : withCount(t.left, view.left)
    chip.classList.toggle('last', view.lastOne && !view.waiting)
    chip.classList.toggle('used', used)
  }

  function render() {
    if (!state.read) return
    const view = consultView(state.read, { sending: state.sending, unsent: state.unsent })
    chipOf(view)
    renderHome(view)
    if (!state.open) return
    // What had the focus is replaced: it goes to the box, or the list while the AI answers (never back to the page).
    const hadFocus = drawer.contains(doc.activeElement) && doc.activeElement !== closeButton
    const { row, box } = composer(view)
    const nodes = [aiRow(el('span', {}, withCount(t.greeting, view.max)))]
    view.messages.forEach((m, k) => {
      if (m.role === 'AI') {
        const next = view.messages[k + 1]
        nodes.push(aiBubble(m.turn, { live: m === view.question, chosen: next && next.role === 'PERSON' ? next.text : null, input: box }))
      } else {
        nodes.push(el('div', { class: 'ai-me' }, el('div', {}, m.text)))
      }
    })
    if (view.waiting) {
      // Board ③: gray placeholders, no spinner.
      nodes.push(aiRow(el('div', { class: 'ai-wait', role: 'status', 'aria-label': t.thinking }, el('span', {}), el('span', {}), el('span', {}))))
    }
    if (view.failed) {
      nodes.push(aiRow(el('div', { class: 'ai-fail', role: 'alert' },
        el('span', {}, el('b', {}, t.failedTitle), withCount(t.failedText, view.max)),
        el('span', {}, el('button', { type: 'button', class: 'btn btn-s ai-btn', onclick: retry }, t.retry)))))
    }
    list.replaceChildren(...nodes)
    if (view.planned) {
      foot.replaceChildren(el('div', { class: 'ai-done' }, el('p', {}, withCount(t.done, view.max)),
        el('div', {}, el('a', { class: 'btn btn-p ai-btn', href: t.paths.become }, t.plan.become), el('span', {}, t.gift))), disclosure())
    } else {
      foot.replaceChildren(...(view.lastOne && !view.waiting && !view.failed ? [el('p', { class: 'ai-last' }, t.lastOne)] : []), row, disclosure())
    }
    list.scrollTop = list.scrollHeight
    if (hadFocus && !drawer.contains(doc.activeElement)) {
      const next = view.question ? list.querySelector('.ai-opts[role="group"] button') || box : list
      ;(next.disabled ? list : next).focus({ preventScroll: true })
    }
  }

  // The home page's section (board Ai): the first question in place; an answer starts the round in the drawer.
  const home = doc.querySelector('[data-ai-home]')
  const card = home ? home.querySelector('[data-ai-card]') : null
  // Drawn once (what the visitor types stays while the drawer reads again); only its count follows the round.
  let homeChip = null
  function renderHome(view) {
    if (!card) return
    if (homeChip) {
      homeChip.textContent = state.round ? chip.textContent : withCount(t.left, view.max)
      return
    }
    const opening = parseTurn(state.read ? state.read.opening : undefined)
    homeChip = el('span', { class: 'ai-chip' }, state.round ? chip.textContent : withCount(t.left, view.max))
    // The first answer starts the round in the drawer; with a round already, the drawer shows it as it is.
    const go = (text) => {
      openDrawer(null)
      if (!state.round && state.sending === null) answer(text)
    }
    const { row, box } = composer({ waiting: false }, { first: true, onSend: go })
    const options = opening ? el('div', { class: 'ai-opts', role: 'group' }, opening.options.map((option) =>
      el('button', { type: 'button', class: 'ai-opt', onclick: () => (writesBelow(option) ? box.focus() : go(option)) },
        el('i', { 'aria-hidden': 'true' }), option))) : null
    delete card.dataset.state
    // The grey shapes and the closed card stay, unseen, in the same cell: the card keeps its height (site.css).
    const kept = [...card.children].filter((child) => child.matches('.ai-size, .ai-ph, .ai-closed'))
    card.replaceChildren(...kept, el('div', { class: 'ai-live' },
      aiRow(el('span', {}, withCount(t.home.intro, view.max)), opening ? el('b', { class: 'ai-q' }, opening.text) : null, options),
      row, el('div', { class: 'ai-meta' }, homeChip, el('span', {}, t.home.noSignUp)), disclosure()))
  }

  /*
   * Nothing is ever under the launcher (#1180, CI 2026-12-20: a taller hero in another font put a CTA under it). The
   * footer leaves room for it at the bottom of a page; anywhere else, while a link, button or field is in the
   * launcher's corner, the launcher steps aside (`ai-yield`: hidden, no layout change, it is fixed) and comes back
   * once the corner is clear. An IntersectionObserver whose root is the launcher's box (the viewport less margins)
   * watches every such element outside the consultation; it is rebuilt when the window changes size. Its callbacks come
   * after the frame is drawn, so on a scroll the corner is also measured in the same frame (an animation frame, before
   * the drawing): the launcher is never drawn over a link that has just scrolled into its corner (CI 2026-12-20, the
   * cases CTA under it at 1280 right after a scroll).
   */
  const INTERACTIVE = 'a[href], button, input, select, textarea, summary, [role="button"], [tabindex]'
  let corner = null
  let watched = []
  /** Whether any watched link, button or field is in the launcher's corner now (a measurement, not the observer's). */
  function cornerBusy() {
    const box = launch.getBoundingClientRect()
    const gap = 8
    if (!box.width && !box.height) return false
    return watched.some((node) => {
      const r = node.getBoundingClientRect()
      return r.width > 0 && r.height > 0 && r.right > box.left - gap && r.left < box.right + gap &&
        r.bottom > box.top - gap && r.top < box.bottom + gap
    })
  }
  let measuring = 0
  win.addEventListener('scroll', () => {
    if (!corner || measuring) return
    measuring = win.requestAnimationFrame(() => {
      measuring = 0
      doc.documentElement.classList.toggle('ai-yield', cornerBusy())
    })
  }, { passive: true })
  function keepCornerClear() {
    const root = doc.documentElement
    if (typeof win.IntersectionObserver !== 'function') { root.classList.remove('ai-yield'); return }
    if (corner) corner.disconnect()
    const box = launch.getBoundingClientRect()
    const gap = 8
    const top = Math.max(0, box.top - gap)
    const left = Math.max(0, box.left - gap)
    const right = Math.max(0, win.innerWidth - box.right - gap)
    const bottom = Math.max(0, win.innerHeight - box.bottom - gap)
    const under = new Set()
    corner = new win.IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) under.add(entry.target)
        else under.delete(entry.target)
      }
      root.classList.toggle('ai-yield', under.size > 0)
    }, { rootMargin: `${-top}px ${-right}px ${-bottom}px ${-left}px` })
    const targets = [...doc.querySelectorAll(INTERACTIVE)].filter((node) => !slot.contains(node))
    watched = targets
    for (const node of targets) corner.observe(node)
    if (!targets.length) root.classList.remove('ai-yield')
  }
  let resizing = 0
  win.addEventListener('resize', () => {
    if (!corner) return
    win.clearTimeout(resizing)
    resizing = win.setTimeout(keepCornerClear, 100)
  })

  read().then((result) => {
    if (!result || !result.open) return consultClosed(doc)
    // Hidden until the corner is known to be clear, so the launcher never shows over a link even for a frame; with it,
    // room under the launcher at the bottom of the page (the foot, under the first screen).
    doc.documentElement.classList.add('ai-on', 'ai-yield')
    slot.hidden = false
    for (const button of doc.querySelectorAll('[data-ai-open]')) button.addEventListener('click', () => openDrawer(button))
    render()
    keepCornerClear()
    state.since = Date.now()
    poll()
  }).catch(() => consultClosed(doc))
}
