// The product's screens as the site shows them (B0 §10.3: only real product screens, no illustrations): the taker
// app in phone frames, the sponsor app and the operator system in browser frames. Redrawn in HTML from the prototype's
// boards, in the page's language (`m`, the language's `mock` texts), so the Japanese and English pages show Japanese
// and English screens. They are pictures (B0 §9: product screens keep the product's own sizes and colours), so their
// styles are inline (the policy allows inline styles, not scripts); everything they say is escaped.
import { brandMark } from '../brand.mjs'
import { esc, ic } from './ui.mjs'

const PRI = '#0f6b5c'
const LINE = '#f0ebe1'; const BD = '#ebe6dc'; const BD2 = '#ddd6c8'
const FG = '#14201c'; const MUT = '#5f6b66'; const SUB = '#2f3b37'; const PRISOFT = '#eaf3f1'
const PAGE = '#faf8f4'; const CARD = '#ffffff'; const GOLD = '#6e4d00'; const GOLD_C = '#e3b23c'; const GOLD_TILE = '#fbeec8'
const TILE = '#e0efe9'; const NOTE = '#5f6b66'
const SH_DEVICE = '0 48px 80px -32px rgba(15,61,52,.55), 0 16px 32px -16px rgba(20,32,28,.30)'
const SH_FLOAT = '0 24px 48px -16px rgba(20,32,28,.30)'
const BLOCK = 'linear-gradient(140deg, #13806d 0%, #0f6b5c 45%, #0f3d34 100%)'

/** The platform's square mark at a size (decorative). */
export function mark(size) {
  return `<span class="mk" style="width:${size}px;height:${size}px">${brandMark('mk-svg')}</span>`
}

/** A phone frame (300 × 620), the status bar on top; `dark` for full-screen video. */
export function device(inner, { w = 300, h = 620, label, dark = false } = {}) {
  const fg = dark ? '#ffffff' : FG
  const bars = [0, 1, 2, 3].map((k) => `<i style="width:3px;height:${4 + k * 2}px;border-radius:1px;background:${fg}"></i>`).join('')
  const status = `<div aria-hidden="true" style="position:absolute;left:0;right:0;top:0;height:34px;z-index:3;display:flex;align-items:center;justify-content:space-between;padding:0 22px;color:${fg};font-size:12px;font-weight:700"><span>14:00</span><span style="position:absolute;left:50%;top:8px;width:80px;height:22px;margin-left:-40px;border-radius:999px;background:#0b1411"></span><span style="display:flex;align-items:flex-end;gap:2px">${bars}<i style="margin-left:6px;width:20px;height:10px;border-radius:3px;border:1.5px solid ${fg};box-sizing:border-box;padding:1px;display:flex"><i style="flex:1;border-radius:1px;background:${fg}"></i></i></span></div>`
  return `<figure role="img" aria-label="${esc(label)}" class="dev mk" style="color:${fg};margin:0;width:${w}px;height:${h}px;flex:none;border-radius:46px;border:9px solid #0e1a16;background:${dark ? '#0e1a16' : CARD};overflow:hidden;box-shadow:${SH_DEVICE};box-sizing:border-box;position:relative">${status}<div aria-hidden="true" style="position:absolute;left:0;right:0;top:${dark ? 0 : 34}px;bottom:0;overflow:hidden">${inner}</div></figure>`
}

/** A phone frame scaled to `s`, in a box of the scaled size. */
export function sdev(inner, s, opts = {}) {
  const w = opts.w ?? 300; const h = opts.h ?? 620
  return `<div style="position:relative;width:${Math.round(w * s)}px;height:${Math.round(h * s)}px;flex:none"><div style="position:absolute;left:0;top:0;transform:scale(${s});transform-origin:0 0">${device(inner, opts)}</div></div>`
}

/** A browser window (the sponsor app, the operator system). */
export function browser(inner, { w = 640, label, addr }) {
  return `<figure role="img" aria-label="${esc(label)}" class="brw mk" style="margin:0;width:${w}px;flex:none;border-radius:16px;border:1px solid ${BD2};background:${CARD};overflow:hidden;box-shadow:${SH_DEVICE};text-align:left">
<div aria-hidden="true" style="height:34px;display:flex;align-items:center;gap:6px;padding:0 14px;background:#f1ede5;border-bottom:1px solid ${BD}"><i style="width:10px;height:10px;border-radius:10px;background:#d9d2c4"></i><i style="width:10px;height:10px;border-radius:10px;background:#d9d2c4"></i><i style="width:10px;height:10px;border-radius:10px;background:#d9d2c4"></i><span style="margin-left:12px;height:20px;flex:1;max-width:320px;border-radius:6px;background:#ffffff;display:flex;align-items:center;gap:6px;padding:0 8px;font-size:11px;color:${MUT}">${ic('lock', 11, 2, MUT)}${esc(addr)}</span></div>
<div aria-hidden="true">${inner}</div></figure>`
}

/**
 * A wide picture shrunk to fit a narrow screen: `w` its width; on phones it is drawn at `phone` px wide (CSS zoom,
 * site.css `.fit`).
 */
export function fit(html, w, phone = 342, wide = 568) {
  const fd = Math.min(1, wide / w)
  return `<div class="fit" style="--fw:${w}px;--fz:${(phone / w).toFixed(4)};--fd:${fd.toFixed(4)}"><div class="fit-in">${html}</div></div>`
}

// ---------------------------------------------------------------- taker screens

export function shortsScreen(m, s = m.shorts) {
  const hills = 'radial-gradient(120% 60% at 20% 70%, #3f6b4f 0%, rgba(63,107,79,0) 60%), radial-gradient(90% 50% at 90% 60%, #5d8a63 0%, rgba(93,138,99,0) 60%), radial-gradient(70% 30% at 50% 18%, rgba(255,236,190,.55) 0%, rgba(255,236,190,0) 70%), linear-gradient(180deg, #a9c3a4 0%, #5f8a69 32%, #2d4a37 62%, #15241c 100%)'
  return `<div style="position:absolute;inset:0;background:${hills}"></div>
<div style="position:absolute;left:0;right:0;bottom:0;height:62%;background:linear-gradient(0deg, rgba(0,0,0,.78), rgba(0,0,0,0))"></div>
<span style="position:absolute;left:14px;top:44px;width:34px;height:34px;border-radius:999px;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center">${ic('arrow', 18, 2.4, '#ffffff').replace('<svg', '<svg style="transform:scaleX(-1)"')}</span>
<span style="position:absolute;left:0;right:0;top:44%;display:flex;justify-content:center"><span style="padding:3px 8px;border-radius:6px;background:rgba(0,0,0,.6);color:#ffffff;font-size:12px">${esc(s.caption)}</span></span>
<div style="position:absolute;left:14px;right:14px;bottom:16px;display:flex;flex-direction:column;gap:8px;color:#ffffff">
<div style="display:flex;align-items:center;gap:8px;font-size:12.5px"><span style="width:28px;height:28px;border-radius:999px;background:${s.avBg ?? '#2f4f43'};border:1.5px solid #ffffff;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center">${esc(s.av)}</span><b>${esc(s.sponsor)}</b>${s.left ? `<span style="color:#fdba74;font-weight:700">${esc(s.left)}</span>` : ''}</div>
<b style="font-size:17px;line-height:1.3">${esc(s.title)}</b>
<span style="align-self:flex-start;display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px;border-radius:999px;background:${GOLD_C};color:#3d2a00;font-size:11.5px;font-weight:700">${ic('gift', 13, 2, '#3d2a00')}${esc(s.reward)}</span>
${s.lit ? `<span style="display:flex;align-items:center;gap:5px;font-size:11.5px;color:#d6efe6">${ic('spark', 12, 2, '#9fe3cb')}${esc(s.lit)}</span>` : ''}
<span style="height:3px;border-radius:3px;background:rgba(255,255,255,.3)"><i style="display:block;width:64%;height:3px;border-radius:3px;background:#ffffff"></i></span>
<span style="height:42px;border-radius:999px;background:${PRI};font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:6px">${ic('play', 14, 2, '#ffffff')}${esc(m.challenge)}</span></div>`
}

export function quizScreen(m) {
  const q = m.quiz
  const rows = q.options.map((t, k) => {
    const on = k === 0
    return `<div style="display:flex;align-items:center;gap:10px;padding:13px 16px;border-top:1px solid ${BD};${on ? 'background:#e6f2ed;font-weight:700;' : ''}font-size:13px"><span style="width:18px;height:18px;flex:none;border-radius:999px;box-sizing:border-box;${on ? `background:${PRI};border:5px solid ${PRI};box-shadow:inset 0 0 0 2px #ffffff` : 'border:1.5px solid #9aa39f'}"></span><span style="color:${NOTE};font-weight:500">${'ABCD'[k]}</span><span>${esc(t)}</span></div>`
  }).join('')
  return `<div style="padding:8px 16px 12px;display:flex;flex-direction:column;gap:10px;color:${FG}">
<div style="display:flex;align-items:center;gap:8px;font-size:12px"><span style="width:24px;height:24px;border-radius:999px;background:#2f4f43;color:#ffffff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center">${esc(m.shorts.av)}</span><b>${esc(m.shorts.title)}</b></div>
<div style="display:flex;align-items:center;gap:8px;font-size:11.5px;color:${NOTE}"><span>${esc(q.progress)}</span><span style="flex:1;height:5px;border-radius:5px;background:#edf0ee"><i style="display:block;width:66%;height:5px;border-radius:5px;background:${PRI}"></i></span></div></div>
<div style="height:128px;margin:0 16px;border-radius:14px;background:linear-gradient(160deg, #a9c3a4, #2d4a37);position:relative"><span style="position:absolute;left:8px;bottom:8px;padding:1px 6px;border-radius:5px;background:rgba(0,0,0,.6);color:#ffffff;font-size:11px">1:35</span></div>
<b style="display:block;padding:16px 16px 14px;font-size:16px;line-height:1.45;color:${FG}">${esc(q.question)}</b>
<div style="border-bottom:1px solid ${BD};color:${FG}">${rows}</div>
<div style="position:absolute;left:16px;right:16px;bottom:18px;height:44px;border-radius:999px;background:${PRI};color:#ffffff;font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center">${esc(q.next)}</div>`
}

export function resultScreen(m) {
  const r = m.result
  const row = (icon, c, bg, [a, b]) => `<div style="display:flex;gap:10px;align-items:flex-start;padding:11px 0;border-top:1px solid ${BD}"><span style="width:30px;height:30px;flex:none;border-radius:9px;background:${bg};display:flex;align-items:center;justify-content:center">${ic(icon, 16, 2.2, c)}</span><span style="display:flex;flex-direction:column;gap:1px;font-size:12px;color:${NOTE}"><b style="font-size:13px;color:${FG}">${esc(a)}</b>${esc(b)}</span></div>`
  return `<div style="padding:20px 18px 0;display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;background:linear-gradient(180deg, #e3f1eb, #ffffff);color:${FG}">
<span style="width:64px;height:64px;border-radius:999px;background:${PRI};box-shadow:0 0 0 8px #cfe7de;display:flex;align-items:center;justify-content:center">${ic('check', 32, 3, '#ffffff')}</span>
<b style="font-size:22px;margin-top:8px">${esc(r.pass)}</b><span style="font-size:12px;color:${NOTE}">${esc(r.line)}</span></div>
<div style="margin:18px 16px 0;padding:4px 14px;border:1px solid ${BD};border-radius:16px;border-top:3px solid ${GOLD_C};color:${FG}">
<b style="display:block;padding:10px 0 8px;font-size:13px">${esc(r.got)}</b>
${row('gift', '#a8740a', GOLD_TILE, r.rows[0])}${row('spark', PRI, TILE, r.rows[1])}${row('medal', '#a8740a', GOLD_TILE, r.rows[2])}</div>
<div style="position:absolute;left:16px;right:16px;bottom:18px;height:44px;border-radius:999px;background:${PRI};color:#ffffff;font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center">${esc(r.claim)}</div>`
}

function post(m, p) {
  const r = p.reward ? `<span style="display:inline-flex;align-items:center;gap:4px;color:${GOLD};font-weight:700">${ic('gift', 13, 2, GOLD_C)}${esc(p.reward)}</span>` : ''
  const l = p.lit ? `<div style="display:flex;align-items:center;gap:4px;font-size:11.5px;color:${PRI};font-weight:700">${ic('spark', 12, 2, PRI)}${esc(p.lit)}</div>` : ''
  return `<article style="display:flex;gap:10px;padding:12px 12px 12px 10px;border-bottom:1px solid ${LINE};color:${FG}">
<span style="width:34px;height:34px;border-radius:999px;background:${p.avBg};color:#ffffff;font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center;flex:none">${esc(p.av)}</span>
<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:5px">
<div style="font-size:12.5px;display:flex;gap:4px;white-space:nowrap;overflow:hidden"><b>${esc(p.name)}</b><span style="color:#b45309;font-weight:700">${esc(p.tag)}</span></div>
<b style="font-size:13.5px;line-height:1.35">${esc(p.title)}</b>
<span style="font-size:12px;line-height:1.5;color:${SUB}">${esc(p.text)}</span>
<div style="height:122px;border-radius:12px;background:${p.cover};position:relative;display:flex;align-items:center;justify-content:center">
<span style="width:38px;height:38px;border-radius:999px;background:rgba(255,255,255,.88);display:flex;align-items:center;justify-content:center">${ic('play', 18, 2, FG)}</span>
<span style="position:absolute;left:8px;bottom:8px;padding:1px 6px;border-radius:5px;background:rgba(0,0,0,.65);color:#ffffff;font-size:11px">${esc(p.dur)}</span></div>
<div style="display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;font-size:11.5px;color:${MUT};white-space:nowrap">${r}<span style="display:inline-flex;align-items:center;gap:3px">${ic('users', 12)}${esc(p.passed)}</span><span style="display:inline-flex;align-items:center;gap:3px">${ic('clock', 12)}${esc(p.mins)}</span></div>
${l}</div></article>`
}

export function feedScreen(m, brandName) {
  const top = `<div style="height:46px;display:flex;align-items:center;justify-content:center;gap:7px;border-bottom:1px solid ${LINE};color:${FG}">${mark(22)}<b style="font-size:14px">${esc(brandName)}</b></div>`
  const nav = `<div style="position:absolute;left:0;right:0;bottom:0;height:50px;display:flex;justify-content:space-around;align-items:center;background:${CARD};border-top:1px solid ${LINE};color:${FG}">${ic('home', 20)}${ic('search', 20)}${ic('history', 20)}${ic('bell', 20)}</div>`
  return top + m.feed.map((p) => post(m, p)).join('') + nav
}

function node(label, kind, x, y, s = 40) {
  let circ; let inner
  if (kind === 'lit') { circ = 'background:#7fb8a8;border:3px solid #ffffff;box-shadow:0 0 0 1px #cfe3dc'; inner = ic('check', s * 0.5, 3, '#ffffff') }
  else if (kind === 'can') { circ = `background:${PRI};border:4px solid #ffffff;box-shadow:0 0 0 6px ${PRISOFT}`; inner = ic('play', s * 0.45, 2, '#ffffff') }
  else { circ = 'background:#eef0ef;border:2px solid #ccd3d0'; inner = ic('lock', s * 0.42, 2, '#8b9691') }
  return `<div style="position:absolute;left:${x}px;top:${y}px;width:96px;margin-left:-48px;display:flex;flex-direction:column;align-items:center;gap:4px"><span style="width:${s}px;height:${s}px;border-radius:999px;${circ};display:flex;align-items:center;justify-content:center;box-sizing:border-box">${inner}</span><span style="font-size:${kind === 'can' ? 13 : 11}px;font-weight:${kind === 'can' ? 800 : 700};color:${kind === 'lock' ? MUT : FG};white-space:nowrap">${esc(label)}</span></div>`
}

/** The skills page in its centre mode: what comes before on the left, what it opens on the right. */
export function treeScreen(m, w = 282) {
  const t = m.tree
  const cx = Math.floor(w / 2)
  const lines = `<svg width="${w}" height="300" viewBox="0 0 ${w} 300" aria-hidden="true" style="position:absolute;left:0;top:0"><path d="M52 50 C110 60, 110 150, ${cx} 150" stroke="#9cc7bb" stroke-width="2" fill="none"/><path d="M52 210 C100 210, 110 160, ${cx} 150" stroke="#9cc7bb" stroke-width="2" fill="none"/><path d="M${cx} 150 L${w - 52} 150" stroke="#cfd6d3" stroke-width="2" stroke-dasharray="4 4" fill="none"/></svg>`
  const group = '<div style="position:absolute;left:12px;top:110px;width:80px;height:175px;border:1.5px dashed #b9c7c2;border-radius:14px"></div>'
  const n = t.nodes
  const nodes = node(n[0], 'lit', 52, 30) + node(n[1], 'lit', 52, 122) + node(n[2], 'lit', 52, 192) + node(n[3], 'can', cx, 118, 62) + node(n[4], 'lock', w - 52, 130)
  const badge = `<span style="position:absolute;left:30px;top:101px;padding:0 6px;height:18px;border-radius:9px;border:1px solid ${PRI};background:${CARD};color:${PRI};font-size:10px;font-weight:700;display:flex;align-items:center;white-space:nowrap">${esc(t.atLeast)}</span>`
  const head = `<div style="padding:12px 14px 6px;display:flex;flex-direction:column;gap:8px;color:${FG}">
<b style="font-size:17px">${esc(t.title)}</b>
<div style="display:flex;gap:6px"><span style="height:26px;padding:0 10px;border-radius:999px;background:${FG};color:#ffffff;font-size:12px;font-weight:700;display:flex;align-items:center">${esc(t.tabs[0])}</span><span style="height:26px;padding:0 10px;border-radius:999px;border:1px solid ${BD2};font-size:12px;display:flex;align-items:center">${esc(t.tabs[1])}</span></div>
<div style="display:flex;justify-content:space-between;font-size:11px;color:${MUT}"><span>${esc(t.before)}</span><span>${esc(t.after)}</span></div></div>`
  const legend = `<div style="display:flex;gap:10px;padding:0 14px;font-size:11px;color:${MUT}"><span>● ${esc(t.legend[0])}</span><span style="color:${PRI};font-weight:700">▶ ${esc(t.legend[1])}</span><span>${esc(t.legend[2])}</span></div>`
  const panel = `<div style="margin:10px 12px 0;padding:12px;border:1px solid ${BD};border-radius:14px;display:flex;flex-direction:column;gap:6px;color:${FG}">
<b style="font-size:14px">${esc(n[3])}</b><span style="font-size:11.5px;color:${MUT}">${esc(t.where)}</span>
<span style="font-size:12px;display:flex;gap:6px;align-items:center">${ic('check', 14, 3, PRI)}${esc(t.cond)}</span>
<span style="height:36px;border-radius:999px;background:${PRI};color:#ffffff;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:6px">${ic('play', 13, 2, '#ffffff')}${esc(t.start)}</span></div>`
  return head + `<div style="position:relative;height:300px">${lines}${group}${badge}${nodes}</div>` + legend + panel
}

// ---------------------------------------------------------------- sponsor screens

function spTop(m, brandName, active) {
  const items = m.sp.areas.map((a, k) => `<span style="padding:4px 8px;border-radius:8px;${k === active ? 'background:#efe9dd;font-weight:700;' : ''}color:${FG};white-space:nowrap">${esc(a)}</span>`).join('')
  return `<div style="height:40px;display:flex;align-items:center;gap:4px;padding:0 12px;border-bottom:1px solid ${BD};font-size:12px;background:${CARD};color:${FG}">${mark(18)}<b style="margin:0 10px 0 6px;white-space:nowrap">${esc(brandName)} <span style="color:${MUT};font-weight:500">${esc(m.sp.word)}</span></b>${items}<span style="flex:1"></span><span style="width:22px;height:22px;flex:none;border-radius:999px;background:#2f4f43;color:#fff;font-size:11px;display:flex;align-items:center;justify-content:center">${esc(m.shorts.av)}</span></div>`
}

export function spToday(m, brandName) {
  const t = m.sp.today
  const row = ([a, b, c]) => `<div style="display:flex;align-items:center;gap:10px;padding:9px 12px;border-top:1px solid ${LINE};font-size:12px"><span style="flex:1"><b>${esc(a)}</b><span style="color:${MUT}"> · ${esc(b)}</span></span><span style="height:24px;padding:0 10px;border-radius:999px;border:1px solid ${BD2};display:flex;align-items:center;font-weight:700;font-size:11px;white-space:nowrap">${esc(c)}</span></div>`
  const pub = ([n, s, p, pct]) => `<div style="flex:1;padding:12px;border:1px solid ${BD};border-radius:12px;background:${CARD};display:flex;flex-direction:column;gap:6px;font-size:12px"><b>${esc(n)}</b><span style="color:${MUT}">${esc(s)}</span><span style="display:flex;align-items:baseline;gap:4px"><b style="font-size:20px;color:${PRI}">${p}</b><span style="color:${MUT}">${esc(t.passedWord)}</span></span><span style="height:5px;border-radius:5px;background:${LINE}"><i style="display:block;width:${pct}%;height:5px;border-radius:5px;background:${PRI}"></i></span></div>`
  return spTop(m, brandName, 0) + `<div style="background:${PAGE};padding:16px;display:flex;flex-direction:column;gap:12px;color:${FG}">
<b style="font-size:18px">${esc(t.title)}</b>
<div style="border:1px solid ${BD};border-radius:12px;background:${CARD};overflow:hidden"><div style="padding:9px 12px;font-size:12px;font-weight:700">${esc(t.todo)}</div>${t.rows.map(row).join('')}</div>
<div style="font-size:12px;font-weight:700">${esc(t.running)}</div>
<div style="display:flex;gap:10px">${t.pubs.map(pub).join('')}</div></div>`
}

export function spEditor(m, brandName) {
  const e = m.sp.editor
  const q = (n, t, sel) => `<div style="padding:8px 10px;border-radius:8px;${sel ? 'background:#efe9dd;' : ''}font-size:11.5px"><b>${esc(n)}</b> ${esc(t)}</div>`
  const opt = (t, ok) => `<div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid ${LINE};font-size:12px"><span style="width:14px;height:14px;flex:none;border-radius:99px;border:1.5px solid ${ok ? PRI : '#9aa39f'};background:${ok ? PRI : 'transparent'}"></span>${esc(t)}${ok ? `<span style="margin-left:auto;font-size:11px;color:${PRI};font-weight:700">${esc(e.correct)}</span>` : ''}</div>`
  return spTop(m, brandName, 1) + `<div style="display:grid;grid-template-columns:150px minmax(0, 1fr) 170px;background:${PAGE};min-height:330px;color:${FG}">
<div style="padding:12px;border-right:1px solid ${BD};display:flex;flex-direction:column;gap:4px"><span style="font-size:11px;color:${MUT};padding:0 4px 4px">${esc(m.shorts.title)}</span>${q(e.video, '1:35', false)}${e.questions.map((t, k) => q(String(k + 1), t, k === 0)).join('')}<span style="margin-top:6px;display:flex;align-items:center;gap:4px;font-size:11px;color:${PRI};font-weight:700">${ic('ai', 13, 2, PRI)}${esc(e.ai)}</span></div>
<div style="padding:14px 16px;display:flex;flex-direction:column;gap:6px"><span style="display:flex;gap:6px;font-size:11px">${e.languages.map((l, k) => `<span style="padding:2px 8px;border-radius:99px;${k === 0 ? `background:${CARD};border:1px solid ${BD};font-weight:700` : `color:${MUT}`}">${esc(l)}</span>`).join('')}</span><b style="font-size:14px">${esc(e.question)}</b>${e.options.map((t, k) => opt(t, k === 0)).join('')}<span style="font-size:11px;color:${MUT};padding-top:4px">${esc(e.explanation)}</span></div>
<div style="padding:12px;border-left:1px solid ${BD};display:flex;flex-direction:column;gap:8px"><span style="font-size:11px;color:${MUT}">${esc(e.preview)}</span><div style="border:1px solid ${BD};border-radius:12px;background:${CARD};padding:10px;display:flex;flex-direction:column;gap:6px;font-size:11px"><b>${esc(e.question)}</b>${e.short.map((t, k) => `<span style="padding:6px;${k === 0 ? `border-radius:6px;background:${PRISOFT}` : `border-top:1px solid ${LINE}`}">${esc(t)}</span>`).join('')}</div></div></div>`
}

export function spPublish(m, brandName) {
  const p = m.sp.publish
  const rows = p.rows.map(([a, b], i) => `<div style="display:flex;gap:10px;padding:9px 14px;border-top:1px solid ${LINE};font-size:12px;${i === 5 ? `background:${PRISOFT};` : ''}"><b style="width:104px;flex:none">${esc(a)}</b><span style="color:${SUB};flex:1">${esc(b)}</span></div>`).join('')
  return spTop(m, brandName, 2) + `<div style="background:${PAGE};padding:14px;color:${FG}"><div style="border:1px solid ${BD};border-radius:12px;background:${CARD};overflow:hidden"><div style="padding:10px 14px;font-size:13px;font-weight:700">${esc(p.title)}</div>${rows}<div style="padding:10px 14px;border-top:1px solid ${LINE};display:flex;justify-content:flex-end"><span style="height:30px;padding:0 16px;border-radius:999px;background:${PRI};color:#ffffff;font-size:12px;font-weight:700;display:flex;align-items:center">${esc(p.submit)}</span></div></div></div>`
}

export function spStats(m, brandName) {
  const s = m.sp.stats
  const days = [22, 35, 28, 46, 53, 41, 60]
  const bars = days.map((d, k) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px"><i style="width:100%;height:${Math.round(d * 1.6)}px;border-radius:4px 4px 0 0;background:${k === 6 ? PRI : '#9cc7bb'}"></i><span style="font-size:10px;color:${MUT}">${esc(s.days[k])}</span></div>`).join('')
  const qrows = s.questions.map(([q, pc]) => `<div style="display:flex;align-items:center;gap:10px;padding:7px 0;border-top:1px solid ${LINE};font-size:11.5px"><span style="width:104px;flex:none">${esc(q)}</span><span style="flex:1;height:6px;border-radius:6px;background:${LINE}"><i style="display:block;width:${pc}%;height:6px;border-radius:6px;background:${PRI}"></i></span><b style="width:30px;text-align:right">${pc}%</b></div>`).join('')
  const kpi = ([a, b]) => `<div style="flex:1;padding:10px 12px;border:1px solid ${BD};border-radius:12px;background:${CARD};font-size:11px;color:${MUT}">${esc(a)}<br><b style="font-size:20px;color:${FG}">${esc(b)}</b></div>`
  return spTop(m, brandName, 2) + `<div style="background:${PAGE};padding:16px;display:flex;flex-direction:column;gap:12px;color:${FG}">
<div style="display:flex;align-items:baseline;gap:8px"><b style="font-size:16px">${esc(m.shorts.title)}</b><span style="font-size:11px;color:${MUT}">${esc(s.sub)}</span></div>
<div style="display:flex;gap:10px">${s.kpis.map(kpi).join('')}</div>
<div style="display:flex;gap:12px"><div style="flex:1.1;padding:12px;border:1px solid ${BD};border-radius:12px;background:${CARD}"><b style="font-size:11.5px">${esc(s.byDay)}</b><div style="display:flex;align-items:flex-end;gap:6px;height:120px;margin-top:8px">${bars}</div></div>
<div style="flex:1;padding:12px;border:1px solid ${BD};border-radius:12px;background:${CARD}"><b style="font-size:11.5px">${esc(s.byQuestion)}</b><div style="margin-top:8px">${qrows}</div></div></div></div>`
}

export function scanScreen(m) {
  const s = m.become.scan
  const qr = [[4, 4], [88, 4], [4, 88], [40, 30], [58, 52], [30, 66], [70, 80], [50, 12], [16, 46], [84, 44]].map(([x, y]) => `<i style="position:absolute;left:${x}px;top:${y}px;width:14px;height:14px;background:#ffffff"></i>`).join('')
  const corners = ['top', 'bottom'].flatMap((a) => ['left', 'right'].map((b) => `<i style="position:absolute;${a}:-6px;${b}:-6px;width:26px;height:26px;border-${a}:4px solid #ffffff;border-${b}:4px solid #ffffff;border-radius:4px"></i>`)).join('')
  return `<div style="position:absolute;inset:0;background:linear-gradient(180deg, #2b3a35, #121a17)"></div>
<span style="position:absolute;left:0;right:0;top:52px;text-align:center;color:#ffffff;font-size:14px;font-weight:700">${esc(s.title)}</span>
<div style="position:absolute;left:50%;top:150px;width:120px;height:120px;margin-left:-60px;border-radius:8px;background:rgba(255,255,255,.08)">${qr}${corners}</div>
<div style="position:absolute;left:14px;right:14px;bottom:20px;padding:14px;border-radius:16px;background:#ffffff;display:flex;flex-direction:column;gap:6px;color:${FG}">
<span style="font-size:11.5px;color:${NOTE}">${esc(s.serves)}</span><b style="font-size:15px">${esc(s.operator)}</b>
<span style="height:40px;margin-top:4px;border-radius:999px;background:${PRI};color:#ffffff;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;text-align:center">${esc(s.open)}</span></div>`
}

export function officialScreen(m) {
  return shortsScreen(m, { ...m.become.official, avBg: PRI })
}

export function spSignUp(m, brandName) {
  const s = m.become.signup
  return `<div style="background:${PAGE};padding:20px;display:flex;justify-content:center;color:${FG}"><div style="width:280px;padding:18px;border:1px solid ${BD};border-radius:14px;background:${CARD};display:flex;flex-direction:column;gap:10px">
<div style="display:flex;align-items:center;gap:6px">${mark(18)}<b style="font-size:13px">${esc(brandName)} <span style="color:${MUT};font-weight:500">${esc(m.sp.word)}</span></b></div>
<b style="font-size:16px">${esc(s.title)}</b>
<div style="display:flex;flex-direction:column;gap:4px;font-size:11.5px"><span style="color:${MUT}">${esc(s.email)}</span><span style="height:30px;border:1px solid ${BD2};border-radius:8px;background:${CARD};display:flex;align-items:center;padding:0 10px">you@example.com</span></div>
<span style="padding:8px 10px;border-radius:8px;background:${PRISOFT};font-size:11px;color:${SUB}">${ic('check', 11, 3, PRI)} ${esc(s.done)}</span>
<span style="height:34px;border-radius:999px;background:${PRI};color:#ffffff;font-size:12.5px;font-weight:700;display:flex;align-items:center;justify-content:center">${esc(s.next)}</span></div></div>`
}

export function spReview(m, brandName) {
  const r = m.become.review
  const row = ([a, b, ok]) => `<div style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-top:1px solid ${LINE};font-size:12px"><span style="width:18px;height:18px;border-radius:999px;background:${ok ? PRI : '#fff1e6'};display:flex;align-items:center;justify-content:center">${ok ? ic('check', 11, 3, '#ffffff') : ic('clock', 11, 2.4, '#8a3b00')}</span><b style="flex:1">${esc(a)}</b><span style="color:${ok ? PRI : '#8a3b00'};font-weight:700">${esc(b)}</span></div>`
  return spTop(m, brandName, 0) + `<div style="background:${PAGE};padding:16px;display:flex;flex-direction:column;gap:10px;color:${FG}"><b style="font-size:16px">${esc(r.title)}</b>
<div style="border:1px solid ${BD};border-radius:12px;background:${CARD};overflow:hidden"><div style="padding:10px 14px;font-size:12px;font-weight:700">${esc(m.shorts.sponsor)}</div>${r.rows.map(row).join('')}</div></div>`
}

export function opsScreen(m) {
  const o = m.ops
  return `<div style="height:40px;display:flex;align-items:center;gap:8px;padding:0 12px;border-bottom:1px solid ${BD};font-size:12px;color:${FG}">${mark(18)}<b>${esc(o.title)}</b><span style="flex:1"></span><span style="color:${MUT}">${esc(m.become.scan.operator)}</span></div>
<div style="background:${PAGE};padding:14px;display:flex;flex-direction:column;gap:10px;color:${FG}">
<div style="display:flex;gap:10px">${o.kpis.map(([a, b]) => `<div style="flex:1;padding:10px 12px;border:1px solid ${BD};border-radius:10px;background:${CARD};font-size:11px;color:${MUT}">${esc(a)}<br><b style="font-size:18px;color:${FG}">${esc(b)}</b></div>`).join('')}</div>
<div style="border:1px solid ${BD};border-radius:10px;background:${CARD};font-size:12px">${o.rows.map(([a, b], k) => `<div style="display:flex;gap:8px;padding:8px 12px;${k ? `border-top:1px solid ${LINE};` : ''}"><b style="flex:1">${esc(a)}</b><span style="color:${MUT}">${esc(b)}</span></div>`).join('')}</div></div>`
}

/** The verification page of a certificate. */
export function verifyCard(m) {
  const v = m.verify
  return `<div role="img" class="mk" aria-label="${esc(v.label)}" style="width:300px;padding:20px;border-radius:16px;border:1.5px solid #d7b765;background:#fdf6e3;display:flex;flex-direction:column;gap:8px;align-items:center;text-align:center;box-sizing:border-box">
<span style="width:56px;height:56px;border-radius:999px;background:#fff7df;border:2px solid #d7b765;display:flex;align-items:center;justify-content:center">${ic('medal', 26, 2, GOLD)}</span>
<b style="font-size:18px;color:${GOLD}">${esc(v.title)}</b>
<span style="font-size:13px;color:${SUB}">${esc(v.who)}</span>
<span style="font-size:12px;color:${MUT}">${esc(v.from)}</span>
<span style="margin-top:4px;display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 12px;border-radius:999px;background:${CARD};border:1px solid ${BD2};font-size:12px;font-weight:700;color:${PRI}">${ic('check', 14, 3, PRI)}${esc(v.ok)}</span></div>`
}

/**
 * The home page's hero picture (B1, 12-19): two phones side by side on the block, the challenge and the pass, not
 * overlapping and without floating cards, both whole.
 */
export function twoPhones([L, R], { label }) {
  const pic = (s, gap, pad, radius, ring) => {
    const h = Math.round(620 * s)
    const drop = Math.round(h * 0.08)
    return `<div style="position:relative;flex:none;border-radius:${radius}px;background:${BLOCK};padding:${pad}px ${pad}px ${pad + drop}px;box-sizing:border-box">
<div aria-hidden="true" style="position:absolute;right:-${ring / 6}px;top:-${ring / 6}px;width:${ring}px;height:${ring}px;border-radius:999px;border:1px solid rgba(15,107,92,.22)"></div>
<div style="position:relative;display:flex;gap:${gap}px;align-items:flex-start">${sdev(L.html, s, { dark: L.dark, label: L.label })}<div style="margin-top:${drop}px">${sdev(R.html, s, { dark: R.dark, label: R.label })}</div></div></div>`
  }
  return `<div class="hv hv2" role="group" aria-label="${esc(label)}"><div class="hv-wide">${pic(0.8, 32, 40, 48, 220)}</div><div class="hv-narrow">${pic(0.5, 14, 16, 32, 140)}</div></div>`
}

/** The home page's hero picture: the block, three phones and the floating cards. */
export function heroVisual(screens, { chips = [], label }) {
  const [L, M, R] = screens
  const floats = chips.join('')
  const wide = `<div class="hv-wide" style="position:relative;width:600px;height:700px;flex:none">
<div style="position:absolute;left:0;top:80px;width:600px;height:600px;border-radius:48px;background:${BLOCK}"></div>
<div aria-hidden="true" style="position:absolute;left:360px;top:24px;width:280px;height:280px;border-radius:999px;border:1px solid rgba(15,107,92,.22)"></div>
<div aria-hidden="true" style="position:absolute;left:80px;top:440px;width:160px;height:160px;border-radius:999px;border:1px solid rgba(255,255,255,.18)"></div>
<div style="position:absolute;left:32px;top:136px">${sdev(L.html, 0.74, { dark: L.dark, label: L.label })}</div>
<div style="position:absolute;left:346px;top:160px">${sdev(R.html, 0.74, { dark: R.dark, label: R.label })}</div>
<div style="position:absolute;left:162px;top:24px;z-index:4">${sdev(M.html, 0.92, { dark: M.dark, label: M.label })}</div>
${floats}</div>`
  const narrow = `<div class="hv-narrow" style="position:relative;width:342px;height:440px;flex:none">
<div style="position:absolute;left:0;right:0;top:48px;bottom:0;border-radius:32px;background:${BLOCK}"></div>
<div aria-hidden="true" style="position:absolute;right:-40px;top:8px;width:220px;height:220px;border-radius:999px;border:1px solid rgba(255,255,255,.18)"></div>
<div style="position:absolute;left:8px;top:96px">${sdev(L.html, 0.5, { dark: L.dark, label: L.label })}</div>
<div style="position:absolute;right:8px;top:104px">${sdev(R.html, 0.5, { dark: R.dark, label: R.label })}</div>
<div style="position:absolute;left:92px;top:0">${sdev(M.html, 0.64, { dark: M.dark, label: M.label })}</div></div>`
  return `<div class="hv" role="group" aria-label="${esc(label)}">${wide}${narrow}</div>`
}

/** The part of the sponsor's quiz editor where AI writes a question (B1's step 1, at its own size). */
export function aiCard(m) {
  const a = m.aiCard
  const langs = m.sp.editor.languages.map((t) => t.split(' · ')[0])
  const chip = (t, on) => `<span style="padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;${on ? `background:${PRISOFT};color:${PRI};border:1px solid #cfe3dc` : `color:${MUT};border:1px solid ${BD}`}">${esc(t)}</span>`
  const opt = (t, ok) => `<div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-top:1px solid ${BD};font-size:13px;color:${FG}"><span style="width:14px;height:14px;flex:none;border-radius:99px;box-sizing:border-box;border:1.5px solid ${ok ? PRI : '#9aa39f'};background:${ok ? PRI : 'transparent'}"></span>${esc(t)}</div>`
  return `<figure role="img" aria-label="${esc(m.labels.editor)}" class="mk" style="margin:0;width:300px;border-radius:16px;border:1px solid ${BD};background:${CARD};box-shadow:${SH_FLOAT};padding:16px;box-sizing:border-box;display:flex;flex-direction:column;gap:10px;text-align:left;color:${FG}">
<div aria-hidden="true" style="display:flex;align-items:center;gap:8px"><span style="width:26px;height:26px;border-radius:8px;background:${PRISOFT};display:flex;align-items:center;justify-content:center">${ic('spark', 15, 2, PRI)}</span><b style="font-size:14px">${esc(a.title)}</b></div>
<div aria-hidden="true" style="display:flex;flex-wrap:wrap;gap:6px">${langs.map((t, k) => chip(t, k === 0)).join('')}</div>
<b aria-hidden="true" style="font-size:15px;line-height:1.5">${esc(a.question)}</b>
<div aria-hidden="true">${a.options.map((t, k) => opt(t, k === 0)).join('')}</div>
<div aria-hidden="true" style="display:flex;gap:8px"><span style="height:30px;padding:0 12px;border-radius:999px;background:${PRI};color:#ffffff;font-size:13px;font-weight:700;display:flex;align-items:center">${esc(a.adopt)}</span><span style="height:30px;padding:0 12px;border-radius:999px;border:1px solid ${BD2};font-size:13px;font-weight:700;display:flex;align-items:center">${esc(a.another)}</span></div></figure>`
}

/** A picture on the block (a browser or phone on the gradient block, as on the narrow hero). */
export function onBlock(inner) {
  return `<div class="onblock"><div class="onblock-bg" aria-hidden="true"></div><div style="position:relative">${inner}</div></div>`
}

/** A video's cover (the 1-minute introduction, the sign-in video): the brand, the title, length and subtitles. */
export function videoCover({ title, duration, captions, brandName, w, h, big = true, pending, playLabel, playable }) {
  const pb = big ? 76 : 56
  const play = playable
    ? `<button type="button" class="vplay" data-video-play aria-label="${esc(playLabel)}" style="position:absolute;left:50%;top:50%;margin:-${pb / 2}px 0 0 -${pb / 2}px;width:${pb}px;height:${pb}px;border-radius:999px;border:0;background:#ffffff;display:flex;align-items:center;justify-content:center;box-shadow:0 12px 32px rgba(0,0,0,.25);cursor:pointer">${ic('play', pb * 0.4, 2, PRI)}</button>`
    : ''
  return `<div class="vcover" style="position:relative;width:${w}px;height:${h}px;border-radius:${big ? 18 : 14}px;overflow:hidden;background:linear-gradient(135deg, #0f3d34 0%, #0f6b5c 55%, #2f7355 100%);flex:none;color:#ffffff;text-align:left">
<div style="position:absolute;left:${Math.round(w * 0.06)}px;top:${Math.round(h * 0.07)}px;display:flex;align-items:center;gap:10px">${mark(big ? 34 : 26)}<b style="font-size:${big ? 20 : 15}px">${esc(brandName)}</b></div>
${pending ? `<span style="position:absolute;right:12px;top:12px;height:22px;padding:0 8px;border-radius:999px;background:#fff1e6;color:#8a3b00;font-size:11px;font-weight:700;display:flex;align-items:center">${esc(pending)}</span>` : ''}
<b style="position:absolute;left:${Math.round(w * 0.06)}px;right:${Math.round(w * 0.06)}px;top:${Math.round(h * 0.2)}px;font-size:${big ? 40 : 26}px;line-height:1.3">${esc(title).split('\n').join('<br>')}</b>
<span style="position:absolute;left:${Math.round(w * 0.06)}px;bottom:${Math.round(h * 0.07)}px;display:flex;gap:8px"><span style="height:26px;padding:0 10px;border-radius:6px;background:rgba(0,0,0,.45);font-size:13px;display:flex;align-items:center">${esc(duration)}</span><span style="height:26px;padding:0 10px;border-radius:6px;background:rgba(0,0,0,.45);font-size:13px;display:flex;align-items:center;gap:5px">${ic('cc', 14, 2, '#ffffff')}${esc(captions)}</span></span>
${play}</div>`
}

/** The two trees joined by an achievement (B3), as one drawing 1200 × 500. */
export function bigTree(m) {
  const t = m.trees
  const W = 1200; const H = 500
  const N = { a: [90, 90], b: [90, 210], c: [90, 330], d: [90, 430], e: [300, 160], f: [300, 370], g: [510, 120], h: [510, 300], m: [740, 250], l1: [1040, 90], l2: [1040, 250], l3: [1040, 410] }
  const cv = (a, b, lit = false, dash = false) => {
    let [x1, y1] = N[a]; let [x2, y2] = N[b]; x1 += 28; x2 -= 28; const mx = (x1 + x2) / 2
    return `<path d="M${x1} ${y1} C${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}" stroke="${lit ? '#7fb8a8' : '#c6d0cc'}" stroke-width="${lit ? 3 : 2}" fill="none"${dash ? ' stroke-dasharray="6 6"' : ''}/>`
  }
  const vline = (a, b, lit) => `<path d="M${N[a][0]} ${N[a][1] + 30} L${N[b][0]} ${N[b][1] - 30}" stroke="${lit ? '#7fb8a8' : '#c6d0cc'}" stroke-width="${lit ? 3 : 2}" fill="none"/>`
  const paths = cv('a', 'e', true) + cv('b', 'e', true) + cv('c', 'e', true) + cv('c', 'f', true) + cv('d', 'f', true)
    + cv('e', 'g') + cv('f', 'g', false, true) + cv('e', 'h') + cv('g', 'm', false, true) + cv('h', 'm', false, true)
    + vline('l1', 'l2', true) + vline('l2', 'l3', false)
    + `<path d="M${N.m[0] + 28} ${N.m[1]} C 880 250, 880 410, ${N.l3[0] - 30} ${N.l3[1]}" stroke="${GOLD_C}" stroke-width="2.5" fill="none" stroke-dasharray="6 6"/>`
  const tnode = ([x, y], label, kind, sub, s = 52) => {
    let circ; let inner
    if (kind === 'lit') { circ = 'background:#7fb8a8;border:3px solid #ffffff;box-shadow:0 0 0 1px #b9d9cf, 0 8px 16px -8px rgba(15,61,52,.5)'; inner = ic('check', s * 0.46, 3, '#ffffff') }
    else if (kind === 'can') { circ = `background:${PRI};border:4px solid #ffffff;box-shadow:0 0 0 8px rgba(15,107,92,.16), 0 12px 24px -8px rgba(15,61,52,.6)`; inner = ic('play', s * 0.4, 2, '#ffffff') }
    else if (kind === 'gold') { circ = `background:linear-gradient(140deg, #f1cf6e, ${GOLD_C});border:3px solid #ffffff;box-shadow:0 0 0 1px #ecd08a, 0 12px 24px -8px rgba(110,77,0,.5)`; inner = ic('medal', s * 0.46, 2.2, '#3d2a00') }
    else { circ = 'background:#f1f3f2;border:2px solid #ccd3d0'; inner = ic('lock', s * 0.38, 2, '#8b9691') }
    const col = kind === 'lock' ? NOTE : kind === 'gold' ? GOLD : FG
    return `<div style="position:absolute;left:${x}px;top:${y}px;width:140px;margin-left:-70px;margin-top:-${s / 2}px;display:flex;flex-direction:column;align-items:center;gap:6px"><span style="width:${s}px;height:${s}px;border-radius:999px;${circ};display:flex;align-items:center;justify-content:center;box-sizing:border-box">${inner}</span><b style="font-size:14px;color:${col};white-space:nowrap">${esc(label)}</b>${sub ? `<span style="font-size:12px;color:${NOTE};white-space:nowrap">${esc(sub)}</span>` : ''}</div>`
  }
  const tbadge = (x, y, text, lock = false, inline = false) => `<span style="${inline ? '' : `position:absolute;left:${x}px;top:${y}px;transform:translate(-50%, -50%);`}height:22px;padding:0 8px;border-radius:999px;background:#ffffff;border:1px solid ${PRI};color:${PRI};font-size:11.5px;font-weight:700;display:inline-flex;align-items:center;gap:3px;white-space:nowrap">${lock ? ic('lock', 11, 2.4, PRI) : ''}${esc(text)}</span>`
  const zones = `<div style="position:absolute;left:16px;top:16px;width:590px;height:${H - 32}px;border-radius:24px;background:#eef5f2"></div><div style="position:absolute;left:880px;top:16px;width:304px;height:${H - 32}px;border-radius:24px;background:#eef5f2"></div><b style="position:absolute;left:40px;top:32px;font-size:14px;color:${NOTE}">${esc(t.knowledge)}</b><b style="position:absolute;left:904px;top:32px;font-size:14px;color:${NOTE}">${esc(t.level)}</b>`
  const n = t.nodes
  const nodes = tnode(N.a, n[0], 'lit') + tnode(N.b, n[1], 'lit') + tnode(N.c, n[2], 'lit') + tnode(N.d, n[3], 'lit')
    + tnode(N.e, n[4], 'can', t.canSub, 60) + tnode(N.f, n[5], 'lit') + tnode(N.g, n[6], 'lock') + tnode(N.h, n[7], 'lock')
    + tnode(N.m, t.achievement, 'gold', t.achievementSub, 64)
    + tnode(N.l1, t.levels[0], 'lit') + tnode(N.l2, t.levels[1], 'lit') + tnode(N.l3, t.levels[2], 'lock', t.levelSub)
  const b = t.badges
  const badges = tbadge(196, 160, b[0]) + tbadge(196, 370, b[1]) + tbadge(410, 120, b[1]) + tbadge(410, 300, b[2]) + tbadge(1100, 330, b[3], true)
  const dots = [['background:#7fb8a8', t.legend[0]], [`background:${PRI}`, t.legend[1]], ['background:#f1f3f2;border:2px solid #ccd3d0;box-sizing:border-box', t.legend[2]], [`background:${GOLD_C}`, t.legend[3]]]
  const legend = `<div style="position:absolute;left:0;right:0;bottom:-56px;display:flex;gap:24px;font-size:14px;color:${NOTE}">${dots.map(([c, x]) => `<span style="display:inline-flex;align-items:center;gap:8px"><i style="width:14px;height:14px;border-radius:999px;${c}"></i>${esc(x)}</span>`).join('')}<span style="display:inline-flex;align-items:center;gap:8px">${tbadge(0, 0, t.legend[4], false, true)}${esc(t.legend[5])}</span></div>`
  return `<figure role="img" class="mk" aria-label="${esc(t.label)}" style="margin:0 0 56px;position:relative;width:${W}px;height:${H}px;background:${CARD};border-radius:32px;box-shadow:${SH_FLOAT}">${zones}<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true" style="position:absolute;left:0;top:0">${paths}</svg><div aria-hidden="true">${badges}${nodes}${legend}</div></figure>`
}

export { SH_FLOAT, BLOCK, PRI }
