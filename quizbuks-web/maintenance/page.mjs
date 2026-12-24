// The maintenance page (docs/quizbuks/plans/Q55-maintenance-page.md): one self-contained HTML file that Caddy serves for
// every address while the application is down or the maintenance lock is set. Nothing may be loaded from the
// application then, so the brand's mark, icon and colours, the illustration and the scripts are all inline.
//
// It shows one language, chosen in the browser: a mailed link's ?ui= (the mail's language, platform D99; never ?lang=,
// which is a shared quiz's content language), else the language chosen in the app on this browser, else (the server
// that would know the country being down) the time zone's (Japan → ja; mainland China, Hong Kong, Macao, Taiwan → zh), else the browser's, else English.
// Every 10 seconds it asks for the address that was opened again and, once that is no longer 503, loads it; quietly
// (board ㊴ Maintenance, v59, Q122b: no countdown on the page). When the lock file holds a time (ISO 8601, DEPLOY.md),
// Caddy gives it at /.maintenance/until and the page says when the app is expected back; otherwise it says nothing of it,
// the line's place kept empty so that nothing moves when the time comes (需求方 2026-12-19).
import { LANGUAGE_NAMES, LANGUAGES, MESSAGES } from './messages.mjs'

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function esc(text) {
  return String(text).replace(/[&<>"']/g, (character) => ESCAPES[character])
}

/** A message with {name} filled in. */
function text(language, key, name) {
  return esc(MESSAGES[language][key]).replace('{name}', esc(name))
}

/** The time zones whose language the page takes before the browser's (as the app guesses a country, country.ts). */
export const ZONES = {
  ja: ['Asia/Tokyo'],
  zh: ['Asia/Shanghai', 'Asia/Chongqing', 'Asia/Harbin', 'Asia/Urumqi', 'Asia/Kashgar', 'Asia/Hong_Kong', 'Asia/Macau',
    'Asia/Taipei'],
}

/** How often the page asks again, in milliseconds (a test may set window.__qbMaintenanceRetryMs before it loads). */
export const RETRY_MS = 10_000

const CSS = `
:root { color-scheme: light dark; --bg: #ffffff; --fg: #0f172a; --muted: #475569; --line: #e2e8f0; --card: #ffffff; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #0b1220; --fg: #f1f5f9; --muted: #cbd5e1; --line: #27354d; --card: #111a2e; }
}
* { box-sizing: border-box; }
html, body { margin: 0; min-height: 100%; }
/* As wide whether the page scrolls or not (classic scrollbars keep their place; 2026-12-20). Only where a scrollbar
   takes room (the head's script marks it): Chromium keeps the gutter even for a hidden one (#1192). */
html[data-scrollbars='classic'] { scrollbar-gutter: stable; }
body {
  min-height: 100vh; display: flex; flex-direction: column; color: var(--fg); line-height: 1.65;
  background: radial-gradient(1200px 600px at 85% -10%, var(--sky), transparent 70%),
    radial-gradient(900px 500px at -10% 110%, var(--bg-soft), transparent 70%), var(--bg);
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Hiragino Kaku Gothic ProN",
    "Noto Sans CJK JP", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", sans-serif;
}
header { display: flex; align-items: center; justify-content: flex-end; gap: 1rem; padding: 1.25rem clamp(1rem, 4vw, 3rem); }
/* The language switch, folded into one button with the current language (a narrow phone has no room for three). */
.langs { position: relative; flex: none; }
html:not([data-lang]) .langs { display: none; }
.langs summary {
  list-style: none; display: inline-flex; align-items: center; gap: .35rem; white-space: nowrap; cursor: pointer;
  font-size: .85rem; color: var(--fg); background: var(--card); border: 1px solid var(--line); border-radius: 999px;
  padding: .3rem .75rem;
}
.langs summary::-webkit-details-marker { display: none; }
/* As wide as the widest language name whichever is shown (2026-12-20: the button changed width at each switch). */
.langs .cur { display: inline-grid; }
.langs .cur > * { grid-area: 1 / 1; }
/* The sizers are generated content: as wide as each language's name, never part of the button's text (its name for a
   screen reader is the aria-label; the text is the current language only, which the e2e reads). */
.langs .cur .sizer { visibility: hidden; }
.langs .cur .sizer::after { content: attr(data-text); }
.langs summary svg { width: 1rem; height: 1rem; flex: none; }
.langs[open] summary .chevron { transform: rotate(180deg); }
.langs .menu {
  position: absolute; right: 0; top: calc(100% + .4rem); z-index: 10; display: flex; flex-direction: column; gap: .1rem;
  min-width: 8.5rem; padding: .3rem; background: var(--card); border: 1px solid var(--line); border-radius: .75rem;
  box-shadow: 0 10px 30px rgb(0 0 0 / .18);
}
.langs .menu button {
  font: inherit; font-size: .9rem; text-align: left; white-space: nowrap; color: var(--muted); background: transparent;
  border: 0; border-radius: .5rem; padding: .45rem .75rem; cursor: pointer;
}
.langs .menu button[aria-pressed="true"] { color: var(--fg); font-weight: 650; background: var(--accent-soft); }
main { flex: 1; display: flex; align-items: center; justify-content: center; padding: 1.5rem 1.5rem 4rem; }
.copy { width: min(22rem, 100%); display: flex; flex-direction: column; align-items: center; text-align: center; }
.mark { width: 4rem; height: 4rem; margin-bottom: 1.25rem; }
.mark svg { width: 100%; height: 100%; display: block; }
h1 { font-size: 1.5rem; line-height: 1.3; font-weight: 800; margin: 0 0 .5rem; }
.eta { font-size: .9375rem; margin: 0 0 .25rem; }
/* Its line is kept while no time is known (需求方 2026-12-19): the page does not move when the time comes. */
.eta { min-height: 1.65em; }
html:not([data-until]) .eta { visibility: hidden; }
.lead { color: var(--muted); font-size: .9375rem; margin: 0 0 1.75rem; }
.copy button {
  font: inherit; font-size: .9375rem; font-weight: 700; color: var(--fg); background: transparent;
  border: 1px solid var(--line); border-radius: 999px; height: 2.75rem; padding: 0 1.5rem; cursor: pointer;
}
.copy button:focus-visible, .langs button:focus-visible, .langs summary:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
/* One language: with the script, the panels of the others are hidden (without it, all are shown). */
${LANGUAGES.map((language) => `html[data-lang="${language}"] [data-l]:not([data-l="${language}"])`).join(',\n')} { display: none; }
`

/** Chooses the language before the page is painted, and sets the document's lang and title. */
/**
 * Marks <html> with data-scrollbars="classic" when a scrollbar takes room, before the page is painted (the probe hangs
 * from <html>): only then is its place kept (the CSS above). The same probe as the apps' qb/scrollbarWidth.ts and the
 * business site's site.js.
 */
function scrollbars() {
  return `(function () {
  var p = document.createElement('div');
  p.style.cssText = 'position:absolute;top:-9999px;width:100px;height:100px;overflow:scroll;visibility:hidden';
  document.documentElement.appendChild(p);
  if (p.offsetWidth - p.clientWidth > 0) document.documentElement.setAttribute('data-scrollbars', 'classic');
  p.remove();
})();`
}

function chooser(names) {
  const titles = Object.fromEntries(LANGUAGES.map((language) =>
    [language, MESSAGES[language].title.replace('{name}', names[language])]))
  const tags = Object.fromEntries(LANGUAGES.map((language) => [language, MESSAGES[language].lang]))
  return `(function () {
  var LANGS = ${JSON.stringify(LANGUAGES)}, NAMES = ${JSON.stringify(LANGUAGE_NAMES)}, ZONES = ${JSON.stringify(ZONES)}, TITLES = ${JSON.stringify(titles)}, TAGS = ${JSON.stringify(tags)};
  function known(l) { return l && LANGS.indexOf(l) >= 0 ? l : null; }
  function pick() {
    var l = null;
    try { l = known(new URLSearchParams(location.search).get('ui')); } catch (e) {}
    if (l) return l;
    try { l = known(localStorage.getItem('jabiz.language')); } catch (e) {}
    if (l) return l;
    try {
      var zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      for (var k in ZONES) if (ZONES[k].indexOf(zone) >= 0) return k;
    } catch (e) {}
    var list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    for (var i = 0; i < list.length; i++) { l = known(String(list[i]).slice(0, 2).toLowerCase()); if (l) return l; }
    return 'en';
  }
  window.__qbSetLanguage = function (l) {
    var root = document.documentElement;
    root.setAttribute('data-lang', l);
    root.setAttribute('lang', TAGS[l]);
    document.title = TITLES[l];
    var buttons = document.querySelectorAll('[data-set-lang]');
    for (var i = 0; i < buttons.length; i++) buttons[i].setAttribute('aria-pressed', String(buttons[i].getAttribute('data-set-lang') === l));
    var current = document.querySelector('[data-lang-current]');
    if (current) { current.textContent = NAMES[l]; current.setAttribute('lang', TAGS[l]); }
  };
  window.__qbSetLanguage(pick());
})();`
}

/** Asks for the opened address every RETRY_MS and loads it once the answer is not the maintenance page's 503. */
function retrier() {
  return `(function () {
  var every = window.__qbMaintenanceRetryMs || ${RETRY_MS}, busy = false, timer;
  // Only for assistive technology: the board draws no countdown (Q122b), the button and the quiet checks stay.
  function show(state) {
    var outputs = document.querySelectorAll('[data-status]');
    for (var i = 0; i < outputs.length; i++) outputs[i].textContent = state ? outputs[i].getAttribute('data-' + state) : '';
  }
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function day(d) { return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
  // When the lock file holds a time to come, each language's line says it: today, tomorrow, or the day.
  function paint(at) {
    var root = document.documentElement, lines = document.querySelectorAll('[data-eta]');
    if (!at) { root.removeAttribute('data-until'); return; }
    root.setAttribute('data-until', at.toISOString());
    var now = new Date(), tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    var time = two(at.getHours()) + ':' + two(at.getMinutes());
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i], when;
      if (day(at) === day(now)) when = line.getAttribute('data-today');
      else if (day(at) === day(tomorrow)) when = line.getAttribute('data-tomorrow');
      else {
        var date = '';
        try { date = new Intl.DateTimeFormat(line.getAttribute('lang'), { month: 'long', day: 'numeric' }).format(at); } catch (e) {}
        when = line.getAttribute('data-date').replace('{date}', date);
      }
      line.querySelector('strong').textContent = when.replace('{time}', time);
    }
  }
  var ISO = /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(:\\d{2}(\\.\\d{1,3})?)?(Z|[+-]\\d{2}:\\d{2})$/;
  function until() {
    fetch('/.maintenance/until', { cache: 'no-store', credentials: 'same-origin' }).then(function (r) {
      return r.ok ? r.text() : '';
    }).then(function (text) {
      text = String(text).trim();
      var at = ISO.test(text) ? new Date(text) : null;
      paint(at && !isNaN(at.getTime()) && at.getTime() > Date.now() ? at : null);
    }, function () {});
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(check, every); }
  function check() {
    if (busy) return;
    busy = true; clearTimeout(timer); show('checking');
    fetch(location.href, { cache: 'no-store', redirect: 'manual', credentials: 'same-origin' }).then(function (r) {
      busy = false;
      // Back: the application answers (a page, a redirect, even a 404); 5xx is still down (503 the maintenance page).
      if (r.type === 'opaqueredirect' || (r.status > 0 && r.status < 500)) { show('back'); location.reload(); return; }
      show(''); until(); schedule();
    }, function () { busy = false; show(''); schedule(); });
  }
  // The language was chosen before the switch existed: mark its button now.
  window.__qbSetLanguage(document.documentElement.getAttribute('data-lang'));
  var buttons = document.querySelectorAll('[data-check]');
  for (var i = 0; i < buttons.length; i++) buttons[i].addEventListener('click', check);
  var langs = document.querySelectorAll('[data-set-lang]');
  var menu = document.querySelector('.langs');
  for (var j = 0; j < langs.length; j++) langs[j].addEventListener('click', function (e) {
    window.__qbSetLanguage(e.currentTarget.getAttribute('data-set-lang'));
    if (menu) { menu.open = false; menu.querySelector('summary').focus(); }
  });
  // The menu closes on a click elsewhere and on Escape, as a menu does.
  document.addEventListener('click', function (e) { if (menu && menu.open && !menu.contains(e.target)) menu.open = false; });
  document.addEventListener('keydown', function (e) {
    if (menu && menu.open && e.key === 'Escape') { menu.open = false; menu.querySelector('summary').focus(); }
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
  until();
  schedule();
})();`
}

/**
 * The mark for one language's panel. Each panel holds its own copy, so the ids inside it (the gradient) get the
 * language as a suffix: with one shared id, a panel's url(#…) points at the first copy, which is hidden
 * (display: none) for the other languages, and browsers then paint no gradient: the mark lost its colour.
 */
function markFor(mark, language) {
  const ids = [...mark.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1])
  return ids.reduce((svg, id) => svg.split(`id="${id}"`).join(`id="${id}-${language}"`)
    .split(`url(#${id})`).join(`url(#${id}-${language})`)
    .split(`href="#${id}"`).join(`href="#${id}-${language}"`), mark.trim())
}

/**
 * The page for a brand: `brand` is the profile's public part (its name in each language, Q61), `mark` its mark.svg,
 * `css` its site.css (the static sites' brand tokens) and `icon` its 192 px icon (PNG bytes).
 */
export function renderPage({ brand, mark, css, icon }) {
  const panels = LANGUAGES.map((language) => {
    const m = MESSAGES[language]
    const name = brand.names[language]
    const status = (key) => esc(m[key]).replace('{name}', esc(name))
    const [before, after] = esc(m.eta).split('{when}')
    return `<div class="copy" data-l="${language}" lang="${m.lang}">
  <div class="mark" aria-hidden="true">${markFor(mark, language)}</div>
  <h1>${text(language, 'heading', name)}</h1>
  <p class="eta" data-eta lang="${m.lang}" data-today="${esc(m.today)}" data-tomorrow="${esc(m.tomorrow)}" data-date="${esc(m.onDate)}">${before}<strong></strong>${after}</p>
  <p class="lead">${text(language, 'lead', name)}</p>
  <button type="button" data-check>${esc(m.retry)}</button>
  <output class="sr" data-status aria-live="polite" data-checking="${status('checking')}" data-back="${status('back')}"></output>
</div>`
  }).join('\n')
  const switcher = LANGUAGES.map((language) =>
    `<button type="button" data-set-lang="${language}" lang="${MESSAGES[language].lang}" aria-pressed="false">${esc(LANGUAGE_NAMES[language])}</button>`)
    .join('')
  const labels = LANGUAGES.map((language) => esc(MESSAGES[language].language)).join(' / ')
  return `<!doctype html>
<!-- Generated by quizbuks-web/maintenance/build.mjs from the brand profile (Q55); do not edit by hand. Served by Caddy
     while the application is unreachable or maintenance/maintenance.lock exists (deploy/quizbuks/DEPLOY.md "维护模式"). -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(MESSAGES.en.title.replace('{name}', brand.names.en))}</title>
<link rel="icon" type="image/png" href="data:image/png;base64,${icon.toString('base64')}">
<style>${css}
${CSS}</style>
<script>${scrollbars()}</script>
<script>${chooser(brand.names)}</script>
</head>
<body>
<header>
  <details class="langs"><summary aria-label="${labels}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/></svg><span class="cur"><span data-lang-current></span>${LANGUAGES.map((language) => `<span class="sizer" aria-hidden="true" data-text="${esc(LANGUAGE_NAMES[language])}"></span>`).join('')}</span><svg class="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6"/></svg></summary><nav class="menu" aria-label="${labels}">${switcher}</nav></details>
</header>
<main>
${panels}
</main>
<script>${retrier()}</script>
</body>
</html>
`
}
