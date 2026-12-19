// The building blocks of every page, after the design rules of the prototype's board B0 (canvas
// 34afa87b…, docs/quizbuks/prototypes.md): one heading scale, one card, two buttons, the section tones and the flow
// diagram. The numbers live in site.css; these functions only choose the classes. Everything given as text is
// escaped here; `raw` parts (already-built markup) are marked by the caller passing markup, never content strings.
import { phrasesOf } from '../phrases.mjs'

/** Escapes text for HTML. */
export function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
    "'": '&#39;' })[c])
}

/**
 * Escapes a short text (a heading, a title, a button, a label) with <wbr> between its Chinese or Japanese phrases:
 * site.css breaks such lines only there (需求方 2026-12-19: 「わかりにく／い」「愿／意」).
 */
export function phr(text) {
  return phrasesOf(text).map(esc).join('<wbr>')
}

/** Line icons, 24 × 24, stroked in currentColor (the prototype's icon set). */
export const I = {
  play: '<path d="M8 5l11 7-11 7z"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M5 12v9h14v-9M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M9.5 15.5V8.5h3.5a2.5 2.5 0 0 1 0 5H9.5"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.9.7 3.1 2.4 3.5 5.2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  share: '<path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7"/>',
  medal: '<circle cx="12" cy="9" r="6"/><path d="M9 14l-2 7 5-3 5 3-2-7"/>',
  store: '<path d="M4 9l1.5-5h13L20 9M4 9h16v11H4zM9 20v-6h6v6"/>',
  cash: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
  code: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h5"/>',
  frame: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/>',
  scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
  ai: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
  hands: '<path d="M7 11l3-3 3 3 4-4M3 17l4-4 3 3 4-4 7 7"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  cc: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3"/>',
  question: '<path d="M9 9a3 3 0 1 1 4.5 2.6c-.9.5-1.5 1.2-1.5 2.4M12 18h.01"/><circle cx="12" cy="12" r="9"/>',
  // B3's conditions (canvas Maps): any of them (one prerequisite dashed), at least N, lit by itself.
  any: '<circle cx="6" cy="7" r="2.5"/><circle cx="6" cy="17" r="2.5" stroke-dasharray="2 2"/><circle cx="18" cy="12" r="3"/><path d="M8.5 7.5L15 11"/>',
  atLeast: '<path d="M4 7h7M4 12h7M4 17h7"/><path d="M15 9.5a2.5 2.5 0 1 1 4.2 1.8L15 16h5"/>',
  auto: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z"/>',
  tree: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="12" r="2.5"/><path d="M8.5 6.5C13 7 13 11 15.5 12M8.5 17.5C13 17 13 13 15.5 12"/>',
  badge: '<circle cx="12" cy="9" r="5"/><path d="M8.5 13l-1.5 8 5-3 5 3-1.5-8"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 12h18"/>',
  doc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  invite: '<path d="M4 18l5-6 4 4 7-8"/><path d="M15 8h5v5"/>',
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  id: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2.5"/><path d="M5.5 16c.6-1.6 2-2.5 3.5-2.5s2.9.9 3.5 2.5M15 10h3M15 13h3"/>',
}

/** An icon, decorative. */
export function ic(name, size = 24, stroke = 2, color = 'currentColor') {
  return `<svg class="i" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[name] ?? ''}</svg>`
}

/**
 * A heading's text with its emphasised part (the page title's second line, B0 §4): `text` is a string or
 * `[plain, emphasised]` (a line break between them is the plain part's trailing `\n`); line breaks are `\n`.
 */
export function heading(text) {
  const lines = (s) => String(s ?? '').split('\n').map(phr).join('<br class="br">')
  if (Array.isArray(text)) return `${lines(text[0])}<em>${lines(text[1])}</em>`
  return lines(text)
}

export const h1 = (text, cls = '') => `<h1 class="d${cls ? ` ${cls}` : ''}">${heading(text)}</h1>`
export const h2 = (text, id) => `<h2 class="h"${id ? ` id="${id}"` : ''}>${heading(text)}</h2>`
export const p = (text, cls = 'b') => text ? `<p class="${cls}">${esc(text)}</p>` : ''
export const note = (text) => p(text, 'n')
export const lead = (text) => p(text, 'lead')

/** A column of blocks with one of B0's gaps: 16 (title and text), 24, block (48 / 32), cta (40 / 32). */
export function stack(parts, gap = 'block', extra = '') {
  return `<div class="st st-${gap}${extra ? ` ${extra}` : ''}">${parts.filter(Boolean).join('')}</div>`
}

/**
 * A button (B0 §8): `kind` is `p` (primary) or `s` (secondary); on a dark section the caller adds `dark`. `attrs`
 * are extra attributes (already safe: data-*, target).
 */
export function button(label, href, { kind = 'p', dark = false, icon, right, attrs = '' } = {}) {
  const cls = `btn btn-${kind}${dark ? 'd' : ''}`
  return `<a class="${cls}" href="${esc(href)}"${attrs ? ` ${attrs}` : ''}>${icon ? ic(icon, 18) : ''}<span>${phr(label)}</span>${right ? ic(right, 18) : ''}</a>`
}
export const buttons = (...list) => `<div class="btns">${list.filter(Boolean).join('')}</div>`

/** The icon block (B0 §10.4): an icon, or a step's number; gold for rewards, white on dark sections. */
export function tile({ icon, num, gold = false, dark = false, small = false } = {}) {
  const inner = num != null ? `<b>${esc(num)}</b>` : ic(icon, 24, 2.2)
  return `<span class="tile${gold ? ' gold' : ''}${dark ? ' dark' : ''}${small ? ' sm' : ''}" aria-hidden="true">${inner}</span>`
}

/** The one card (B0 §3): its title row (icon block and title on one line), then the text, then extras. */
export function card({ title, text, icon, num, gold = false, sub, extra = '', id, cls = '', tag = 'h3' }) {
  const lead = icon || num != null ? tile({ icon, num, gold }) : ''
  return `<div class="card${gold ? ' gold' : ''}${cls ? ` ${cls}` : ''}"${id ? ` id="${id}"` : ''}>
  <div class="ct">${lead}<${tag} class="h3">${phr(title)}</${tag}></div>${sub ? note(sub) : ''}${text ? `<p class="b">${esc(text)}</p>` : ''}${extra}
</div>`
}

export const grid = (items, n) => `<div class="grid g${n}">${items.join('')}</div>`

/** A gold reward label (B0 §7): `solid` on photos and dark grounds. */
export function chip(text, solid = false) {
  return `<span class="chip${solid ? ' solid' : ''}">${ic('gift', 16)}${phr(text)}</span>`
}

/** Points with a check: `[strong, rest]` pairs. */
export function bullets(items, dark = false) {
  return `<ul class="bul${dark ? ' dark' : ''}">${items.map(([a, b]) =>
    `<li><span class="dot" aria-hidden="true">${ic('check', 14, 3)}</span><span><b>${phr(a)}</b>${b ? `——${esc(b)}` : ''}</span></li>`).join('')}</ul>`
}

/** A full-width section in one of the tones of B0 §10.1: warm, white, mint, deep. */
export function section(inner, tone = 'warm', { id, label, cls = '' } = {}) {
  return `<section class="sec t-${tone}${cls ? ` ${cls}` : ''}"${id ? ` id="${id}"` : ''}${label ? ` aria-label="${esc(label)}"` : ''}><div class="in">${inner}</div></section>`
}

/** A section's heading and its text. */
export function headBlock(title, text, { noteText, id } = {}) {
  return stack([h2(title, id), text ? p(text) : '', noteText ? note(noteText) : ''], '16')
}

/** A heading block, then the content 48 (32) below it. */
export const titled = (title, content, text, opts) => stack([headBlock(title, text, opts), content])

/** Text and picture side by side (64 apart), stacked on narrow screens; `flip` puts the picture first. */
export function split(left, right, { flip = false, cls = '' } = {}) {
  const txt = `<div class="sp-t">${left}</div>`
  const pic = `<div class="sp-p">${right}</div>`
  return `<div class="split${flip ? ' flip' : ''}${cls ? ` ${cls}` : ''}">${txt}${pic}</div>`
}

/** Where the page's terms line goes (ja only; page.mjs fills it in, once per page). */
export const TERMS_SLOT = '<!--terms-->'

/** The first section of a page (B0 §10.2): the gradient, the title, the lead, the buttons and the picture. */
export function hero({ title, titleCls, text, leadHtml, btns = '', extra = '', visual = '', after = '' }) {
  const left = stack([stack([h1(title, titleCls), (leadHtml ?? lead(text)) + TERMS_SLOT], '24'), btns, extra], 'cta')
  const body = visual ? split(left, visual, { cls: 'hero-split' }) : left
  return `<section class="hero"><div class="in st st-hero">${body}${after}</div></section>`
}

/**
 * The flow diagram (B0 §10.6): nodes on one line with the title and text under them; vertical on phones. Each step is
 * `{ icon | num, gold?, title, text, extra? }`; `pics` go above the nodes on wide screens.
 */
export function flow(steps, { dark = false, pics, white = false } = {}) {
  return `<ol class="flow${dark ? ' dark' : ''}${white ? ' white' : ''}">${steps.map((s, k) => `<li>${pics?.[k] ? `<div class="fp">${pics[k]}</div>` : ''}
  <div class="fn">${tile({ icon: s.icon, num: s.num, gold: s.gold, dark: dark && !s.gold && !white })}${k < steps.length - 1 ? '<span class="fl" aria-hidden="true"></span>' : ''}</div>
  <div class="ftx"><b class="h3">${phr(s.title)}</b><span class="b">${esc(s.text)}</span>${s.extra ?? ''}</div></li>`).join('')}</ol>`
}

/** The gift of credits (a reward card): 1000 on becoming a sponsor, 5000 more once certified. */
export function giftCard(g, cls = '') {
  const row = ([a, b]) => `<div class="gift-row"><span class="b">${esc(a)}</span><b>${esc(b)}</b></div>`
  return card({ title: g.title, icon: 'gift', gold: true, cls: `gift${cls ? ` ${cls}` : ''}`,
    extra: `<div>${g.rows.map(row).join('')}</div>${note(g.note)}` })
}

/** Questions and answers (B5): cards that open; the first one open. */
export function faq(items) {
  return `<div class="faq">${items.map(([q, a], k) => `<details class="card"${k === 0 ? ' open' : ''}><summary class="h3"><span>${phr(q)}</span><span class="tile sm" aria-hidden="true">${ic('down', 18, 2.4)}</span></summary><p class="b">${esc(a)}</p></details>`).join('')}</div>`
}
