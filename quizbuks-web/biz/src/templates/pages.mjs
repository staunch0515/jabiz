// The body of each page, board by board (B1–B6, B8–B10 of the prototype), over the language's content. Each
// returns `{ main, band }`: the page's sections and its action band (B7; none on the legal pages).

import { BRAND } from '../brand.mjs'
import { LEGAL_KINDS, pagePath } from './paths.mjs'
import {
  BLOCK, SH_FLOAT, bigTree, aiCard, browser, device, feedScreen, fit, heroVisual, mark, officialScreen, onBlock, opsScreen,
  quizScreen, resultScreen, scanScreen, sdev, shortsScreen, spEditor, spPublish, spReview, spSignUp, spStats, spToday,
  treeScreen, twoPhones, verifyCard, videoCover,
} from './mocks.mjs'
import {
  bullets, button, buttons, card, chip, esc, faq, flow, giftCard, grid, h2, headBlock, hero, ic, note, p, phr, section,
  split, stack, TERMS_SLOT, tile, titled,
} from './ui.mjs'


/** The groups of cases and their counts, for the home page's cards and the cases page (one source). */
export function caseCounts(cases) {
  return Object.fromEntries(cases.groups.map((g) => [g.id, g.items.length]))
}

const path = (ctx, page, hash = '') => `${pagePath(ctx.language, page, ctx.base)}${hash}`

const name = (ctx) => BRAND.names[ctx.language]
const withCount = (text, n) => String(text).replaceAll('{n}', String(n))
const fill = (text, ctx) => String(text).replaceAll('{brand}', name(ctx))

/** The default action band (home, maps, pricing, contact, cases): become a sponsor, or write to us. */
function band(ctx, overrides = {}) {
  const b = ctx.content.band
  return {
    title: b.title, text: b.text,
    primary: { label: b.become, href: path(ctx, 'sponsors', '#become') },
    secondary: { label: b.contact, href: path(ctx, 'contact') },
    ...overrides,
  }
}

// ------------------------------------------------------------------ B1 home

function home(ctx) {
  const { content: c } = ctx
  const h = c.home
  const m = c.mock
  const visual = twoPhones([
    { html: shortsScreen(m), dark: true, label: m.labels.shorts },
    { html: resultScreen(m), label: m.labels.result },
  ], { label: m.labels.hero })
  const leadHtml = `<p class="lead">${h.points.map(([a, b]) => `<b>${phr(a)}</b>${esc(b)}`).join('<br>')}</p>`
  const s1 = hero({ title: h.title, titleCls: 'one', leadHtml,
    // Both ways in, then the cases (需求方 2027-01-01: the first screen had no way for a Learner to sign up).
    btns: buttons(button(h.become, path(ctx, 'sponsors', '#become')),
      button(h.learn, '/taker/signup', { attrs: 'data-signup="taker" data-testid="home-learn"' }),
      button(h.cases, path(ctx, 'cases'), { kind: 's' })),
    visual })
  // B11 (board Ai): the consultation's own section; site.js fills its card and shows it when the platform has it open.
  const a = c.ai.home
  // Present from the first paint (需求方 2026-12-20: nothing pops in): a grey placeholder of the card's size until the
  // platform answers, then the first question, or a way to write to us when the consultation is closed.
  const closed = c.ai.closed
  // An unseen copy of the open card, in the same classes and words, sets the card's height from the first paint: the
  // opening is one question with six options in every language (ConsultMessages.VISITOR_OPENING) and the visitor's
  // five answers (qb.ai.consult default); 2026-12-20, with the consultation open the card grew 330 px when it came.
  const words = c.ai
  const sizer = `<div class="ai-live ai-size" aria-hidden="true" inert><div class="ai-row"><span class="ai-av"></span><div class="ai-body"><span>${esc(withCount(a.intro, 5))}</span><b class="ai-q">${esc(withCount(a.intro, 5))}</b><div class="ai-opts">${'<span class="ai-opt"><i></i>·</span>'.repeat(6)}</div></div></div><div class="ai-compose"><span class="ai-input">${esc(words.writeFirst)}</span><span class="ai-send"></span></div><div class="ai-meta"><span class="ai-chip">${esc(withCount(words.left, 5))}</span><span>${esc(a.noSignUp)}</span></div><p class="ai-notice">${esc(words.notice)}<a>${esc(words.noticeLink)}</a> · <a>${esc(words.privacyLink)}</a></p></div>`
  const aiCardHtml = `<div class="card ai-card" data-ai-card data-state="loading">${sizer}<div class="ph ai-ph" aria-hidden="true"><i></i><i></i><i class="short"></i><i class="tall"></i><i class="short"></i></div><div class="ai-closed">${p(closed.home)}${buttons(button(closed.button, path(ctx, 'contact'), { kind: 's' }))}</div></div>`
  const ai = `<section class="sec t-white ai-home" data-ai-home><div class="in">${split(headBlock(a.title, fill(a.text, ctx)), aiCardHtml)}</div></section>`
  const s2 = intro(ctx)
  const t = h.compare
  const table = `<div class="cmp-wrap"><table class="cmp"><thead><tr><th scope="col"><span class="visually-hidden">${esc(t.corner)}</span></th><th scope="col">${esc(t.cols[0])}</th><th scope="col" class="us">${esc(fill(t.cols[1], ctx))}</th></tr></thead><tbody>${t.rows.map(([a, b, d]) => `<tr><th scope="row">${esc(a)}</th><td>${esc(b)}</td><td class="us">${esc(d)}</td></tr>`).join('')}</tbody></table></div>`
  const brandCol = fill(t.cols[1], ctx)
  const cards = `<div class="cmp-cards">${t.rows.map(([a, b, d]) => `<div class="card"><b class="h3">${phr(a)}</b><dl><div><dt>${phr(t.cols[0])}</dt><dd>${esc(b)}</dd></div><div class="us"><dt>${phr(brandCol)}</dt><dd>${esc(d)}</dd></div></dl></div>`).join('')}</div>`
  const s3 = section(titled(t.title, stack([`<div class="only-wide">${table}</div><div class="only-narrow">${cards}</div>`,
    buttons(button(t.more, path(ctx, 'compare'), { kind: 's', right: 'arrow', attrs: 'data-testid="home-compare"' }))]), t.text), 'white')
  const how = h.how
  const pics = [
    `<div class="fpic">${aiCard(m)}</div>`,
    `<div class="fpic">${sdev(quizScreen(m), 0.5, { label: m.labels.quiz })}</div>`,
    `<div class="fpic">${sdev(resultScreen(m), 0.5, { label: m.labels.result })}</div>`,
  ]
  const s4 = section(titled(how.title, flow(how.steps.map(([title, text], k) => ({ num: k + 1, title, text })), { pics })), 'warm')
  const counts = caseCounts(c.cases)
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  const use = h.use
  const useCards = use.groups.map((id) => {
    const g = c.cases.groups.find((x) => x.id === id)
    return `<a class="card link use" href="${path(ctx, 'cases', `#${g.id}`)}">${tile({ icon: g.icon })}<span class="h3">${phr(g.title)}</span><span class="b">${esc(use.list(g.items.slice(0, 3).map(([t]) => t)))}</span><span class="n">${esc(use.count(counts[g.id]))}</span></a>`
  })
  const s5 = section(stack([headBlock(use.title, use.text), grid(useCards, 4),
    buttons(button(use.all(total), path(ctx, 'cases'), { kind: 's', right: 'arrow' }))]), 'mint')
  const mt = h.match
  // B1 (12-22): a secondary button to B2p under the three cards, like the compare button above.
  const s6 = section(titled(mt.title, stack([grid(mt.cards.map(([icon, title, text]) => card({ title, text, icon })), 3),
    buttons(button(h.practices, path(ctx, 'practices'), { kind: 's', right: 'arrow', attrs: 'data-testid="home-practices"' }))]), mt.text), 'white')
  const gf = h.gift
  const s7 = section(split(headBlock(gf.title, gf.text), giftCard(c.gift), { cls: 'gift-split' }), 'warm')
  return { main: s1 + ai + s2 + s3 + s4 + s5 + s6 + s7, band: band(ctx) }
}

/** B1c: the 1-minute introduction (deep section); played in the page when the language's video exists. */
function intro(ctx) {
  const { content: c } = ctx
  const i = c.home.intro
  const src = ctx.videos?.intro?.[ctx.language] ?? null
  const cover = (w, h, big) => videoCover({ title: fill(i.coverTitle, ctx), duration: '1:00', captions: i.captions,
    brandName: name(ctx), w, h, big, playLabel: fill(i.play, ctx), playable: Boolean(src) })
  const coverBox = `<div class="intro-cover"${src ? ` data-video="${esc(src)}"` : ''}><div class="only-wide">${cover(720, 405, true)}</div><div class="only-narrow">${cover(342, 192, false)}</div></div>`
  // The takers' strip is merged here (B1, 12-19): each card has its way on.
  const to = [[c.home.takers.more, 'takers', 'intro-takers'], [i.more, 'sponsors', 'intro-sponsors']]
  const cards = i.cards.map(([icon, title, text], k) => card({ title, text, icon,
    extra: buttons(button(to[k][0], path(ctx, to[k][1]), { kind: 's', right: 'arrow', attrs: `data-testid="${to[k][2]}"` })) })).join('')
  return section(stack([headBlock(fill(i.title, ctx), i.note), `<div class="intro">${coverBox}<div class="st st-24 intro-cards">${cards}</div></div>`]), 'deep', { id: 'intro' })
}

// ------------------------------------------------------------------ B2 sponsors

function sponsors(ctx) {
  const { content: c } = ctx
  const s = c.sponsors
  const m = c.mock
  const N = name(ctx)
  const addr = m.addrSponsor(N)
  const today = browser(spToday(m, N), { w: 540, label: m.labels.today, addr })
  const visual = `<div class="only-wide" style="position:relative;width:600px;height:520px;flex:none">
<div style="position:absolute;left:40px;top:40px;width:560px;height:440px;border-radius:48px;background:${BLOCK}"></div>
<div style="position:absolute;left:0;top:80px">${today}</div>
<div style="position:absolute;left:432px;top:150px;z-index:3">${sdev(resultScreen(m), 0.56, { label: m.labels.result })}</div></div>
<div class="only-narrow">${onBlock(fit(today, 540, 318))}</div>`
  const s1 = hero({ title: s.title, text: s.lead,
    btns: buttons(button(s.become, '#become'), button(s.fees, path(ctx, 'pricing'), { kind: 's' })), visual })
  // B13's way in from the sponsors page (12-19): one whole-row link under the hero.
  const toCompare = section(`<a class="card link row-link" href="${path(ctx, 'compare')}" data-testid="sponsors-compare">${tile({ icon: 'chart' })}<span class="st st-8"><b class="h3">${phr(s.compare.title)}</b><span class="b">${esc(fill(s.compare.text, ctx))}</span></span>${ic('arrow', 22)}</a>`, 'white', { cls: 'tight' })
  const feat = (f, pic, flip, tone) => section(split(stack([headBlock(f.title, f.text), bullets(f.points)]), pic, { flip }), tone)
  const s2 = feat(s.editor, fit(browser(spEditor(m, N), { w: 620, label: m.labels.editor, addr }), 620), false, 'white')
  const s3 = feat(s.publish, fit(browser(spPublish(m, N), { w: 560, label: m.labels.publish, addr }), 560), true, 'mint')
  const [maps, prizes, data] = s.more3
  const s4 = section(split(stack([
    card({ title: maps[0], text: maps[1], icon: 'spark', extra: buttons(button(maps[2], path(ctx, 'maps'), { kind: 's' })) }),
    card({ title: prizes[0], text: prizes[1], icon: 'store' }),
    card({ title: data[0], text: data[1], icon: 'chart' })], '24'),
  fit(browser(spStats(m, N), { w: 640, label: m.labels.stats, addr }), 640)), 'deep')
  // B2p's way in (12-22, 17th version): one whole-row link after 「发起方做什么」, like the compare row above. It keeps the
  // old section's id: site.js sends /sponsors/#practices on to the page (MOVED_ANCHORS), and without scripts it lands here.
  const pr = c.practices
  const toPractices = section(`<a class="card link row-link" id="practices" href="${path(ctx, 'practices')}" data-testid="sponsors-practices">${tile({ icon: 'check' })}<span class="st st-8"><b class="h3">${phr(pr.title)}</b><span class="b">${esc(pr.lead)}</span></span>${ic('arrow', 22)}</a>`, 'white', { cls: 'tight' })
  const s5 = section(titled(s.also.title, grid(s.also.cards.map(([icon, title, text]) => card({ title, text, icon })), 2)), 'warm')
  const v = s.surveys
  const svCards = grid(v.cards.map(([icon, title, text], k) => card({ title, text, icon, gold: k === 2 })), 3)
  const svTwo = grid(v.two.map(([icon, title, text, points]) => card({ title, text, icon, extra: bullets(points) })), 2)
  const s6 = section(stack([headBlock(v.title, v.text, { id: 'surveys-title' }), svCards, svTwo, buttons(button(s.become, '#become'))]), 'mint', { id: 'surveys' })
  const b = s.become2
  const box = (inner, top = false) => `<div class="bpic${top ? ' align-top' : ''}">${inner}</div>`
  const web = (inner, label) => `<div class="bweb"><div class="bweb-in">${browser(inner, { w: 520, label, addr })}</div></div>`
  const pics = [box(sdev(scanScreen(m), 0.4, { dark: true, label: m.labels.scan }), true),
    box(sdev(officialScreen(m), 0.4, { dark: true, label: m.labels.official }), true),
    box(web(spSignUp(m, N), m.labels.signup)), box(web(spReview(m, N), m.labels.review)), box(web(spPublish(m, N), m.labels.publish))]
  const steps = b.steps.map(([title, text, gift], k) => ({ num: k + 1, title, text, extra: gift ? `<span class="fchip">${chip(gift)}</span>` : '' }))
  const end = `<div class="become-end">${buttons(button(s.become, '/sponsor/become-sponsor', { attrs: 'data-signup="sponsor" target="_blank" rel="noopener" data-testid="become-open"' }))}${note(b.end)}</div>`
  const s7 = section(stack([headBlock(b.title, b.text), giftCard(c.gift, 'gift-half'), flow(steps, { pics }), end]), 'white', { id: 'become' })
  return { main: s1 + toCompare + s2 + s3 + s4 + toPractices + s5 + s6 + s7, band: band(ctx, { primary: null }) }
}

// ------------------------------------------------------------------ B2p practices

/**
 * B2p 最佳实践 (12-22, boards Practices / PracticesPhone): the title and one lead, then five green group heads (h2) with
 * items 01–21 numbered on through the groups (h3), two columns on wide screens; nothing opens or closes, no index, no
 * pictures, no hover. The closing line stands alone, then the default action band.
 */
function practices(ctx) {
  const pr = ctx.content.practices
  const s1 = hero({ title: pr.title, text: pr.lead })
  let num = 0
  const item = ([title, text]) => `<li class="pr-item"><span class="pr-num">${String(++num).padStart(2, '0')}</span><div class="pr-tx"><h3 class="pr-h">${phr(title)}</h3><p class="pr-b">${esc(text)}</p></div></li>`
  const groups = pr.groups.map((g) => `<div class="pr-group"><h2 class="pr-gh">${phr(g.title)}</h2><ol class="pr-list">${g.items.map(item).join('')}</ol></div>`).join('')
  const s2 = section(stack([`<div class="pr-groups">${groups}</div>`, `<p class="pr-close">${esc(pr.close)}</p>`]), 'white', { id: 'practices' })
  return { main: s1 + s2, band: band(ctx) }
}

// ------------------------------------------------------------------ B3 maps (体系)

function maps(ctx) {
  const { content: c } = ctx
  const s = c.maps
  const m = c.mock
  const visual = heroVisual([
    { html: resultScreen(m), label: m.labels.result },
    { html: treeScreen(m, 282), label: m.labels.tree },
    { html: feedScreen(m, name(ctx)), label: m.labels.feed }], { label: m.labels.hero })
  const s1 = hero({ title: s.title, text: s.lead, visual })
  const conds = grid(s.conditions.cards.map(([icon, title, text]) => card({ title, text, icon })), 5)
  const s2 = section(stack([h2(s.conditions.title), conds, note(s.conditions.note)]), 'white')
  const tree = `<div class="tree-wide">${bigTree(m)}</div><div class="tree-narrow st st-16"><div class="tree-scroll" tabindex="0" role="region" aria-label="${esc(s.trees.title)}">${fit(bigTree(m), 1200, 600)}</div>${note(s.trees.swipe)}</div>`
  const s3 = section(titled(s.trees.title, stack([tree, grid(s.trees.cards.map(([icon, title, text], k) => card({ title, text, icon, gold: k === 1 })), 3)])), 'mint')
  const vc = `<div class="verify"><div class="verify-glow" aria-hidden="true"></div><div class="verify-card">${verifyCard(m)}</div></div>`
  const s4 = section(split(stack([h2(s.verify.title), bullets(s.verify.points, true)]), vc), 'deep')
  const lv = s.ladder
  const cells = lv.steps.map(([a, b], k) => `<li class="${k < 2 ? 'lit' : ''}"><span class="lnode">${k < 2 ? ic('check', 24, 3) : `<b>${k}</b>`}</span><b class="lt">${phr(a)}</b><span class="n">${esc(b)}</span>${k < 2 ? `<span class="gate">${esc(lv.gate)}</span>` : ''}</li>`).join('')
  const s5 = section(titled(lv.title, `<ol class="ladder">${cells}</ol>`, lv.text), 'mint')
  return { main: s1 + s2 + s3 + s4 + s5, band: band(ctx) }
}

// ------------------------------------------------------------------ B4 takers

const TAKER = '/taker/'

function takers(ctx) {
  const { content: c } = ctx
  const s = c.takers
  const m = c.mock
  const start = (label) => button(label, TAKER, { icon: 'play', attrs: 'data-signup="taker"' })
  const visual = heroVisual([
    { html: feedScreen(m, name(ctx)), label: m.labels.feed },
    { html: shortsScreen(m), dark: true, label: m.labels.shorts },
    { html: quizScreen(m), label: m.labels.quiz }], { label: m.labels.hero })
  const s1 = hero({ title: s.title, text: s.lead, btns: buttons(start(s.start)), visual })
  // How to sign up and sign in: a portrait video (not filmed yet: its cover only, no play button).
  const si = s.signIn
  const src = ctx.videos?.signIn?.[ctx.language] ?? null
  const cover = `<div class="signin-cover"${src ? ` data-video="${esc(src)}"` : ''}>${videoCover({ title: si.coverTitle, duration: '1:45', captions: c.home.intro.captions,
    brandName: name(ctx), w: 320, h: 568, big: false, pending: src ? null : si.pending, playLabel: si.play, playable: Boolean(src) })}</div>`
  const steps = `<ol class="numlist">${si.steps.map(([a, b], k) => `<li>${tile({ num: k + 1 })}<div><b class="h3">${phr(a)}</b><span class="b">${esc(b)}</span></div></li>`).join('')}</ol>`
  // B4: on a phone the title and text come first, then the video, the seven steps and the button; from 1,024 the video
  // is the left column beside the other three.
  const s2 = section(`<div class="signin-grid"><div class="sg-head">${headBlock(si.title, si.text)}</div><div class="sg-cover">${cover}</div><div class="sg-steps">${steps}</div><div class="sg-btn">${buttons(start(s.start))}</div></div>`, 'white', { id: 'sign-in' })
  const fl = s.how
  const shots = [[feedScreen(m, name(ctx)), false, m.labels.feed], [shortsScreen(m), true, m.labels.shorts], [quizScreen(m), false, m.labels.quiz], [resultScreen(m), false, m.labels.result]]
  const pics = shots.map(([html, dark, label]) => `<div class="only-wide">${sdev(html, 0.6, { dark, label })}</div>`)
  const s3 = section(titled(fl.title, flow(fl.steps.map(([title, text], k) => ({ num: k + 1, title, text })), { dark: true, pics })), 'deep')
  const icons = ['coin', 'cash', 'store', 'code']
  const s4 = section(titled(s.claim.title, grid(s.claim.cards.map(([title, text], k) => card({ title, text, icon: icons[k], gold: true })), 4)), 'warm')
  const f = s.first
  const first = card({ title: f.card, sub: fill(f.by, ctx), text: f.gets, icon: 'play', cls: 'float', extra: buttons(start(s.start)) })
  const s5 = section(split(headBlock(f.title, f.text), `<div class="first-card">${first}</div>`), 'mint')
  const icons2 = ['users', 'lock', 'bell']
  const s6 = section(titled(s.data.title, grid(s.data.cards.map(([title, text], k) => card({ title, text, icon: icons2[k] })), 3)), 'white')
  const b = s.band
  return { main: s1 + s2 + s3 + s4 + s5 + s6,
    band: { title: b.title, text: b.text, primary: { label: s.start, href: TAKER, signup: 'taker' } } }
}

// ------------------------------------------------------------------ B5 pricing

function pricing(ctx) {
  const { content: c } = ctx
  const s = c.pricing
  const s1 = hero({ title: s.title, text: s.lead })
  const fees = grid(s.fees.cards.map(([icon, title, text]) => card({ title, text, icon, extra: note(s.fees.price) })), 3)
  const s2 = section(titled(s.fees.title, stack([fees, giftCard(c.gift, 'gift-half')], '24')), 'white')
  const w = s.flow
  const node = ([icon, title, text], gold) => `<div class="mnode">${tile({ icon, gold, small: true })}<b class="h3">${phr(title)}</b>${note(text)}</div>`
  const arrow = `<span class="marrow" aria-hidden="true">${ic('arrow', 16)}</span>`
  const money = `<div class="card float money">${node(w.nodes[0])}${arrow}${node(w.nodes[1], true)}${arrow}${node(w.nodes[2])}</div>`
  const s3 = section(split(stack([h2(w.title), bullets(w.points, true)]), money), 'deep')
  const [g, ai, pr] = s.more
  const s4 = section(grid([card({ title: g[0], text: g[1], icon: 'gift' }), card({ title: ai[0], text: ai[1], icon: 'ai' }),
    card({ title: pr.title, icon: 'check', extra: bullets(pr.points) })], 3), 'warm')
  const s5 = section(titled(s.faq.title, stack([faq(s.faq.items),
    buttons(button(c.legalNames.commerce, path(ctx, 'legal-commerce'), { kind: 's', right: 'arrow' }))])), 'white')
  return { main: s1 + s2 + s3 + s4 + s5, band: band(ctx) }
}

// ------------------------------------------------------------------ B6 partners

function partners(ctx) {
  const { content: c } = ctx
  const s = c.partners
  const m = c.mock
  const ops = browser(opsScreen(m), { w: 560, label: m.labels.ops, addr: m.addrOps(name(ctx)) })
  const visual = `<div class="only-wide" style="position:relative;width:600px;height:440px;flex:none">
<div style="position:absolute;left:40px;top:32px;width:560px;height:376px;border-radius:48px;background:${BLOCK}"></div>
<div style="position:absolute;left:0;top:72px">${ops}</div></div><div class="only-narrow">${onBlock(fit(ops, 560, 318))}</div>`
  const contact = path(ctx, 'contact')
  const s1 = hero({ title: s.title, text: s.lead,
    btns: buttons(button(s.contact, contact)), visual })
  const icons = ['scan', 'check', 'chart', 'hands']
  const s2 = section(titled(s.does.title, flow(s.does.steps.map(([title, text], k) => ({ icon: icons[k], title, text })), { dark: true, white: true })), 'deep')
  const s3 = section(stack([headBlock(s.gets.title, s.gets.text), buttons(button(s.contact, contact))]), 'mint')
  const b = s.band
  return { main: s1 + s2 + s3, band: { title: b.title, text: b.text, primary: { label: s.contact, href: contact } } }
}

// ------------------------------------------------------------------ B8 contact

function contact(ctx) {
  const { content: c } = ctx
  const s = c.contact
  const s1 = hero({ title: s.title, text: s.lead })
  const email = BRAND.supportEmail
  const cards = grid([
    card({ title: s.email.title, text: s.email.text, icon: 'mail',
      extra: `<b class="mail">${esc(email)}</b>${buttons(button(s.email.write, `mailto:${email}`, { kind: 's' }))}` }),
    card({ title: s.become.title, text: s.become.text, icon: 'ai', extra: buttons(button(s.become.more, path(ctx, 'sponsors', '#become'))) }),
    card({ title: s.help.title, text: s.help.text, icon: 'play', extra: buttons(button(s.help.open, '/taker/help', { kind: 's' })) })], 3)
  const s2 = section(titled(s.ways, cards), 'white')
  const s3 = section(titled(s.legal.title, legalLinks(ctx, null), s.legal.text), 'mint')
  return { main: s1 + s2 + s3, band: band(ctx, { secondary: null }) }
}

/** The legal texts as whole-row links (all six, or all but `except`). */
function legalLinks(ctx, except) {
  return `<div class="grid g3 rows">${Object.keys(LEGAL_KINDS).filter((k) => k !== except).map((slug) =>
    `<a class="card rowlink" href="${path(ctx, `legal-${slug}`)}"><b>${phr(ctx.content.legalNames[slug])}</b>${ic('arrow', 18)}</a>`).join('')}</div>`
}

// ------------------------------------------------------------------ B10 cases

const CASE_TONES = ['warm', 'deep']

/** The row that opens the AI consultation (B11; shown once its package mounts): the cases page and /compare/. */
function askRow(ctx) {
  const a = ctx.content.cases.ask
  const closed = ctx.content.ai.closed
  // Both ways drawn in one cell (the taller sets the row's height): the AI's until the platform says it is closed, then
  // a way to write to us in the same place (需求方 2026-12-20: nothing pops in or changes size).
  return `<div class="ask" data-ai-cases data-state="open">${tile({ icon: 'chat', small: true })}<span class="ask-t"><span class="ask-open"><b>${phr(a.title)}</b>${note(a.text)}</span><span class="ask-closed" aria-hidden="true"><b>${phr(a.title)}</b>${note(closed.ask)}</span></span><span class="ask-b"><span class="ask-open">${buttons(`<button type="button" class="btn btn-p" data-ai-open>${esc(a.button)}</button>`)}</span><span class="ask-closed" aria-hidden="true">${buttons(button(closed.button, path(ctx, 'contact'), { kind: 's', attrs: 'tabindex="-1"' }))}</span></span></div>`
}

function cases(ctx) {
  const { content: c } = ctx
  const s = c.cases
  const counts = caseCounts(s)
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  const s1 = hero({ title: s.title, text: s.lead(s.groups.length, total) })
  const ask = askRow(ctx)
  const chips = `<nav class="jumps" aria-label="${esc(s.jumpLabel)}">${s.groups.map((g) => `<a class="jump" href="#${g.id}">${phr(g.title)} · ${counts[g.id]}</a>`).join('')}</nav>`
  const s2 = section(stack([ask, chips], '24'), 'white', { cls: 'tight' })
  const groups = s.groups.map((g, k) => {
    const tone = k < 2 ? CASE_TONES[k] : (k % 2 === 0 ? 'white' : 'warm')
    const items = g.items.map(([title, learn, get]) => `<div class="card case"><b class="h3">${phr(title)}</b><dl><div><dt>${phr(s.learn)}</dt><dd>${esc(learn)}</dd></div><div><dt>${phr(s.get)}</dt><dd class="get">${esc(get)}</dd></div></dl></div>`)
    return section(stack([`<div class="st gh-wrap"><div class="ct gh">${tile({ icon: g.icon, dark: tone === 'deep' })}<h2 class="h">${phr(g.title)}</h2></div>${p(g.text)}</div>`, grid(items, 3)], '32'), tone, { id: g.id, cls: 'cases' })
  }).join('')
  const b = s.band
  return { main: s1 + s2 + groups, band: band(ctx, { title: b.title, text: b.text }) }
}

// ------------------------------------------------------------------ B13 compare

/**
 * B13 (12-19): the ad formats compared. Not in the header: reached from the home page's comparison, a row under the
 * sponsors page's hero and the footer. General statements only; the brand's column says only what exists today.
 */
function compare(ctx) {
  const { content: c } = ctx
  const k = c.comparePage
  const N = name(ctx)
  const s1 = hero({ title: [`${k.title1}\n`, fill(k.title2, ctx)], text: fill(k.lead, ctx),
    btns: buttons(button(c.sponsors.become, path(ctx, 'sponsors', '#become')), button(k.toMatrix, '#matrix', { kind: 's' })),
    extra: note(k.neutral) })
  const side = ({ icon, items }, j) => `<div class="card side"><div class="ct">${tile({ icon })}<h3 class="h3">${phr(k.views[j])}</h3></div><ul class="dots">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`
  const certain = `<div class="certain">${tile({ icon: 'check', small: true })}<span class="st st-8"><b>${phr(k.certainTitle)}</b><span class="b">${esc(fill(k.certainText, ctx))}</span></span></div>`
  const s2 = section(titled(k.sidesTitle, stack([grid(k.sides.map(side), 3), certain], '24'), k.sidesText), 'white')
  const row = (label, text) => `<div class="fr"><span class="flab">${phr(label)}</span><span>${esc(text)}</span></div>`
  const fcard = (f) => `<div class="card fmt" id="format-${f.id}"><div class="ct">${tile({ icon: f.icon })}<h3 class="h3">${phr(f.name)}</h3></div>
<div class="frows">${row(k.views[0], f.brand)}${row(k.views[1], f.media)}${row(k.views[2], f.viewer)}</div>
<div class="fpay"><div class="fr"><span class="flab">${phr(k.payee)}</span><span>${esc(f.payee + k.payeeAnyway)}</span></div><div class="fr us"><span class="flab">${phr(N)}</span><b>${esc(k.qbPayee)}</b></div></div></div>`
  const s3 = section(titled(k.formatsTitle, grid(k.formats.map(fcard), 2), k.formatsText), 'warm')
  const th = (t, cls = '') => `<th scope="col"${cls ? ` class="${cls}"` : ''}>${phr(t)}</th>`
  const matrix = `<p class="n only-narrow swipe">${esc(k.swipe)}</p><div class="mx-wrap" tabindex="0" role="region" aria-label="${esc(k.matrixTitle)}"><table class="mx"><thead><tr>${th(k.format)}${k.dims.map((d) => th(d)).join('')}</tr></thead><tbody>
<tr class="us"><th scope="row"><span class="mx-qb">${mark(20)}${esc(N)}</span></th>${k.qbRow.map((t) => `<td>${esc(t)}</td>`).join('')}</tr>
${k.formats.map((f) => `<tr><th scope="row">${phr(f.name)}</th>${f.matrix.map((t) => `<td>${esc(t)}</td>`).join('')}</tr>`).join('\n')}</tbody></table></div>`
  const size = `<div class="certain white">${tile({ icon: 'store', small: true })}<span class="st st-8"><b>${phr(k.sizeTitle)}</b><span class="b">${esc(k.sizeText)}</span></span></div>`
  const s4 = section(titled(k.matrixTitle, stack([matrix, size], '24'), fill(k.matrixText, ctx)), 'mint', { id: 'matrix' })
  const ct = k.cost
  const costTable = `<div class="mx-wrap" tabindex="0" role="region" aria-label="${esc(k.costTitle)}"><table class="mx cost"><thead><tr>${ct.head.map((h, j) => th(h, j === 4 ? 'pri' : '')).join('')}</tr></thead><tbody>
${ct.rows.map((r) => `<tr><th scope="row">${phr(r[0])}</th>${r.slice(1).map((t, j) => `<td${j === 3 ? ' class="pri"' : ''}>${esc(t)}</td>`).join('')}</tr>`).join('\n')}
<tr class="us"><th scope="row">${phr(fill(ct.qb[0], ctx))}</th>${ct.qb.slice(1).map((t, j) => `<td${j >= 3 ? ' class="pri"' : ''}>${esc(t)}</td>`).join('')}</tr></tbody></table></div>`
  const notes = `<div class="card cost-notes">${p(ct.notEstimated)}<div class="cost-cols"><div class="st st-16"><b class="h4">${phr(fill(k.formulaTitle, ctx))}</b>${ct.formula.map((t) => `<code class="formula">${esc(t)}</code>`).join('')}<b class="h4">${esc(k.assumeTitle)}</b><ul class="dots">${ct.assume.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>
<div class="st st-16"><b class="h4">${phr(k.sourcesTitle)}</b><ol class="sources">${ct.sources.map(([n, title, url]) => `<li><b>${esc(n)}</b> ${esc(title)}<br><a href="${esc(url)}" rel="noopener nofollow" target="_blank">${esc(url)}</a></li>`).join('')}</ol></div></div>
<p class="disclaim">${esc(ct.disclaimer)}</p></div>`
  const s5 = section(titled(k.costTitle, stack([`<span class="est">${phr(k.estimate)}</span>`, costTable, notes,
    buttons(button(k.fees, path(ctx, 'pricing'), { kind: 's', right: 'arrow' }))], '24'), k.costText), 'white', { id: 'cost' })
  // Like the cases page's row (B11): there from the first paint, a way to write to us when the consultation is closed.
  const s6 = `<section class="sec t-warm tight" data-ai-compare><div class="in">${askRow(ctx)}</div></section>`
  return { main: s1 + s2 + s3 + s4 + s5 + s6, band: band(ctx, { title: k.ctaTitle, text: k.ctaText }) }
}

// ------------------------------------------------------------------ B9 legal

function legal(slug) {
  return (ctx) => {
    const { content: c } = ctx
    const l = c.legal
    const kind = LEGAL_KINDS[slug]
    const labels = { version: l.version, effective: l.effective, updated: l.updated, from: l.from, history: l.history,
      current: l.current, view: l.view, old: l.old, backToCurrent: l.backToCurrent, governing: l.governing, fallback: l.fallback,
      original: l.original, unpublished: l.unpublished, failed: l.failed, retry: l.retry, toc: l.toc, items: l.items,
      withdrawn: l.withdrawn, close: l.close }
    const top = `<section class="hero legal-hero"><div class="in st st-24">
  <h1 class="h" data-legal-title>${phr(c.legalNames[slug])}</h1>${TERMS_SLOT}
  <div class="legal-meta n" data-legal-meta><i class="ph-line" aria-hidden="true"></i><i class="ph-line narrow" aria-hidden="true"></i><i class="ph-line narrow" aria-hidden="true"></i></div>
  <div class="legal-old" data-legal-old hidden></div>
  <div data-legal-history-slot><details class="history"><summary class="btn btn-s">${esc(l.history)}</summary><ol></ol></details></div>
  ${ctx.language === 'en' || kind === 'COMMERCE_NOTICE' ? '' : `<p class="legal-gov" data-legal-governing>${esc(l.governing)}</p>`}
</div></section>`
    const body = `<section class="sec t-white legal-sec"><div class="in legal">
  <nav class="toc" data-legal-toc aria-label="${esc(l.toc)}"><b>${esc(l.toc)}</b><div class="toc-wide"></div><details class="toc-narrow"><summary>${esc(l.toc)}</summary><div></div></details></nav>
  <article class="legal-body" data-legal-body aria-busy="true">
    <div class="ph" aria-hidden="true"><i></i><i></i><i></i><i class="short"></i></div>
  </article>
</div></section>`
    const end = section(stack([h2(l.others), legalLinks(ctx, slug), `<div class="strip small">${p(l.question)}${buttons(button(l.contact, path(ctx, 'contact'), { kind: 's' }))}</div>`]), 'mint')
    const data = `<script type="application/json" data-legal-labels>${JSON.stringify(labels).replace(/</g, '\\u003c')}</script>`
    return { main: `<div data-legal="${kind}" data-language="${ctx.language}">${top}${body}${data}</div>${end}`, band: null }
  }
}

export const BODIES = {
  home, takers, sponsors, practices, cases, compare, maps, pricing, partners, contact,
  ...Object.fromEntries(Object.keys(LEGAL_KINDS).map((slug) => [`legal-${slug}`, legal(slug)])),
}

export { LEGAL_KINDS }
