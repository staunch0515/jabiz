// The one layout of the business site (board B7 of the prototype): the header, the footer with the site's only
// language switch, the closing action band and the AI consultation (B11: its texts as JSON data for site.js, which
// shows its button and drawer only when the platform says the consultation is open). The bodies of the pages are in pages.mjs. No inline scripts: the platform's content security
// policy allows scripts from this origin only (inline style attributes are allowed and used by the product pictures).

import { BRAND, BRAND_SOCIAL_IMAGE, brandIcons } from '../brand.mjs'
import { BODIES } from './pages.mjs'
import { LEGAL_KINDS, MOVED_ANCHORS, PAGE_PATH, pagePath } from './paths.mjs'
import { mark } from './mocks.mjs'
import { TERMS_SLOT, buttons, button, esc, ic, phr, tile } from './ui.mjs'
import { setPhraseLanguage } from '../phrases.mjs'

export { esc, PAGE_PATH, pagePath }

/** The header's sections, in their order (B7). */
export const NAV = ['home', 'takers', 'sponsors', 'practices', 'cases', 'maps', 'pricing', 'partners']
const LANGUAGE_NAMES = { en: 'English', zh: '中文', ja: '日本語' }
const LOCALES = { en: 'en', zh: 'zh-Hans', ja: 'ja' }

/** The section of the header a page belongs to (the legal pages and contact belong to none). */
function sectionOf(page) {
  return NAV.includes(page) ? page : null
}

/** The wordmark: the platform's square mark, then its name in the page's language. */
function wordmark(href, language, size = 36) {
  return `<a class="brand" href="${href}">${mark(size)}<span>${esc(BRAND.names[language])}</span></a>`
}

function signInItems(c) {
  return `<a class="mi" href="/taker/login" data-signup="taker" data-testid="signin-taker">${tile({ icon: 'play', small: true })}<span><b>${esc(c.signIn.taker.name)}</b><span class="n">${esc(c.signIn.taker.text)}</span></span></a>
      <a class="mi" href="/sponsor/login" data-signup="sponsor" target="_blank" rel="noopener" data-testid="signin-sponsor">${tile({ icon: 'chart', small: true })}<span><b>${esc(c.signIn.sponsor.name)}</b><span class="n">${esc(c.signIn.sponsor.text)}</span></span></a>`
}

function header({ language, page, content: c, base }) {
  const current = sectionOf(page)
  const nav = NAV.map((key) => `<a class="nv" href="${pagePath(language, key, base)}"${key === current ? ' aria-current="page"' : ''}>${esc(c.nav[key])}</a>`).join('')
  return `<header class="site-top" data-testid="site-header">
  <div class="bar">
    ${wordmark(pagePath(language, 'home', base), language)}
    <nav class="links" aria-label="${esc(c.navLabel)}">${nav}</nav>
    <details class="signin" data-signin-menu>
      <summary class="btn btn-s" data-testid="signin-toggle"><span>${esc(c.signIn.label)}</span>${ic('down', 18)}</summary>
      <div class="menu-pop" aria-label="${esc(c.signIn.label)}">
      ${signInItems(c)}
      </div>
    </details>
    <button class="menu-toggle" type="button" data-menu-toggle aria-expanded="false" aria-controls="site-menu" aria-label="${esc(c.menu)}">${ic('menu', 20)}</button>
  </div>
  <div id="site-menu" class="drawer" data-menu hidden>
    <nav aria-label="${esc(c.navLabel)}">${NAV.map((key) => `<a class="dl" href="${pagePath(language, key, base)}"${key === current ? ' aria-current="page"' : ''}>${esc(c.nav[key])}</a>`).join('')}</nav>
    <div class="drawer-signin"><b>${esc(c.signIn.label)}</b>${buttons(
      `<a class="btn btn-s" href="/taker/login" data-signup="taker">${esc(c.signIn.taker.name)}</a>`,
      `<a class="btn btn-s" href="/sponsor/login" data-signup="sponsor" target="_blank" rel="noopener">${esc(c.signIn.sponsor.name)}</a>`)}</div>
  </div>
</header>`
}

function footer({ language, page, content: c, base }) {
  const f = c.footer
  const link = (href, label, attrs = '') => `<li><a class="fa" href="${href}"${attrs}>${esc(label)}</a></li>`
  const col = (title, items) => `<div class="fcol"><b>${phr(title)}</b><ul>${items.join('')}</ul></div>`
  const legal = Object.keys(LEGAL_KINDS).map((slug) => link(pagePath(language, `legal-${slug}`, base), c.legalNames[slug]))
  const languages = ['zh', 'ja', 'en'].map((lang) => lang === language
    ? `<a class="lg" href="${pagePath(lang, page, base)}" lang="${LOCALES[lang]}" aria-current="true">${LANGUAGE_NAMES[lang]}</a>`
    : `<a class="lg" href="${pagePath(lang, page, base)}" lang="${LOCALES[lang]}" hreflang="${LOCALES[lang]}" data-lang="${lang}">${LANGUAGE_NAMES[lang]}</a>`).join('')
  return `<footer class="foot">
  <div class="in">
    <div class="frow">
      <div class="fbrand">${wordmark(pagePath(language, 'home', base), language, 40)}<p class="n">${esc(f.tagline)}</p></div>
      ${col(f.product, [...['takers', 'sponsors', 'practices', 'compare', 'cases', 'maps', 'pricing'].map((k) => link(pagePath(language, k, base), k === 'compare' ? f.compare : c.nav[k])),
        link(`${pagePath(language, 'sponsors', base)}#surveys`, f.surveys)])}
      ${col(f.together, [link(pagePath(language, 'partners', base), f.operators), link(pagePath(language, 'contact', base), f.contact)])}
      ${col(c.signIn.label, [link('/taker/login', c.signIn.taker.name, ' data-signup="taker"'),
        link('/sponsor/login', c.signIn.sponsor.name, ' data-signup="sponsor" target="_blank" rel="noopener"')])}
      ${col(f.legal, legal)}
    </div>
    <div class="fbottom">
      <div class="flang">${ic('globe', 18)}<span>${esc(f.language)}</span><nav class="lgs" aria-label="${esc(f.language)}" data-testid="language-switch">${languages}</nav></div>
      <span class="n">© 2026 ${esc(BRAND.names[language])}</span>
    </div>
  </div>
</footer>`
}

/**
 * The action band at the bottom of every page but the legal ones (B7): `band` is the page's own
 * `{ title, text, primary?, secondary? }`, each button `{ label, href, signup? }`.
 */
export function actionBand(band) {
  if (!band) return ''
  const b = (x, kind) => x && button(x.label, x.href, { kind, dark: true,
    attrs: x.signup ? `data-signup="${x.signup}"${x.signup === 'sponsor' ? ' target="_blank" rel="noopener"' : ''}` : '' })
  return `<section class="band" aria-label="${esc(band.title)}" data-testid="action-band">
  <div class="in">
    <div class="band-t st st-16"><h2 class="h">${phr(band.title)}</h2><p class="b">${esc(band.text)}</p><div class="band-b">${buttons(b(band.primary, 'p'), b(band.secondary, 's'))}</div></div>
    <div class="band-deco" aria-hidden="true">${mark(160)}</div>
  </div>
</section>`
}

/**
 * B11: the AI consultation's words in the page's language (the brand filled in), the addresses its plan links to and
 * the cases its plan names (the cases page's own: title → group, what one learns, what one gets), as JSON data that
 * site.js reads; never run (the content security policy allows no inline script).
 */
export function aiTexts(ctx) {
  const { language, content, base } = ctx
  const brand = BRAND.names[language]
  const filled = (value) => typeof value === 'string' ? value.replaceAll('{brand}', brand)
    : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, filled(v)]))
  const cases = {}
  for (const group of content.cases.groups) {
    for (const [title, learn, get] of group.items) cases[title] = [group.id, learn, get]
  }
  return {
    ...filled(content.ai),
    paths: {
      cases: pagePath(language, 'cases', base), pricing: pagePath(language, 'pricing', base),
      become: `${pagePath(language, 'sponsors', base)}#become`, aiNotice: pagePath(language, 'legal-ai', base),
      privacy: pagePath(language, 'legal-privacy', base),
    },
    cases,
  }
}

function aiSlot(ctx) {
  const json = JSON.stringify(aiTexts(ctx)).replace(/</g, '\\u003c')
  return `<div class="ai-slot" data-ai-slot hidden><script type="application/json" data-ai-texts>${json}</script></div>`
}

export function renderPage(ctx) {
  const { language, page, content, base, assets } = ctx
  setPhraseLanguage(language)
  const siteUrl = (ctx.siteUrl ?? '').replace(/\/$/, '')
  const meta = content.meta[page] ?? content.meta.legal
  const body = BODIES[page](ctx)
  // ja: what 主催者 and クドス mean, under the first screen's lead on every page (B1 zh/ja review, 12-19).
  const terms = content.terms ? `<p class="n terms" data-testid="terms-line">${esc(content.terms)}</p>` : ''
  body.main = body.main.replace(TERMS_SLOT, terms)
  const alternates = ['en', 'zh', 'ja'].map((lang) =>
    `<link rel="alternate" hreflang="${LOCALES[lang]}" href="${siteUrl}${pagePath(lang, page, base)}" />`).join('\n    ')
  // Old anchors of this page that are pages now: `id=path` pairs, read by site.js (MOVED_ANCHORS).
  const moved = Object.entries(MOVED_ANCHORS[page] ?? {}).map(([id, to]) => `${id}=${pagePath(language, to, base)}`).join(' ')
  // Links into the app carry no language: the app follows the visitor's interface language (the rule of 2026-12-14,
  // which replaces Q59b).
  return `<!doctype html>
<html lang="${LOCALES[language]}" data-base="${base}" data-page="${page}" data-language="${language}"${moved ? ` data-moved="${esc(moved)}"` : ''}>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="${esc(meta.description)}" />
    <meta name="color-scheme" content="light" />
    <meta property="og:title" content="${esc(meta.title)}" />
    <meta property="og:description" content="${esc(meta.description)}" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${siteUrl}${pagePath(language, page, base)}" />
    <meta property="og:locale" content="${{ en: 'en_US', zh: 'zh_CN', ja: 'ja_JP' }[language]}" />
    <meta property="og:image" content="${siteUrl}${base}${BRAND_SOCIAL_IMAGE}" />
    <link rel="canonical" href="${siteUrl}${pagePath(language, page, base)}" />
    ${brandIcons(base)}
    ${alternates}
    <link rel="alternate" hreflang="x-default" href="${siteUrl}${pagePath('en', page, base)}" />
    <link rel="stylesheet" href="${assets.css}" />
    <script src="${assets.js}"></script>
    <title>${esc(meta.title)}</title>
  </head>
  <body>
    <a class="skip" href="#main">${esc(content.skip)}</a>
    ${header(ctx)}
    <main id="main">
${body.main}
    </main>
    ${actionBand(body.band)}
    ${footer(ctx)}
    ${aiSlot(ctx)}
  </body>
</html>
`
}

/** A page that only sends the visitor on (an old address, B-page list): no script, a refresh and a link. */
export function renderRedirect({ language, to, content, siteUrl = '' }) {
  return `<!doctype html>
<html lang="${LOCALES[language]}">
  <head>
    <meta charset="UTF-8" />
    <meta name="robots" content="noindex" />
    <meta http-equiv="refresh" content="0; url=${esc(to)}" />
    <link rel="canonical" href="${esc(siteUrl.replace(/\/$/, '') + to)}" />
    <title>${esc(content.moved)}</title>
  </head>
  <body><p><a href="${esc(to)}">${esc(content.moved)}</a></p></body>
</html>
`
}
