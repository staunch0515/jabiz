// The maintenance page (Q55), `node --test` in CI (quizbuks.yml, web): every brand's page is self-contained and in its
// brand, and the committed page is QuizBuks's as the generator writes it. The page's behaviour in a browser (one
// language, back by itself) is e2e/tests/maintenance.spec.ts.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { brandIds, loadBrand } from '../brands/brand.mjs'
import { DEFAULT_OUT, maintenancePage } from './build.mjs'
import { LANGUAGES, MESSAGES } from './messages.mjs'

for (const id of brandIds()) {
  test(`the page of ${id} is self-contained and in its brand`, () => {
    const brand = loadBrand(id)
    const html = maintenancePage(brand)
    // Nothing loaded from elsewhere: the application is down when it is shown.
    assert.deepEqual([...html.matchAll(/(?:src|href)="(?!data:)([^"]*)"/g)].map((m) => m[1]), [])
    // Nothing fetched: data URIs and the page's own fragments (the mark's gradient) only.
    assert.doesNotMatch(html, /@import|url\((?!data:|#)/)
    for (const language of LANGUAGES) {
      assert.ok(html.includes(`data-l="${language}"`), `${id}: the ${language} panel`)
      // The tab's title calls the brand by its name in that language (Q61); the page itself shows its mark (㊴).
      assert.ok(html.includes(MESSAGES[language].title.replace('{name}', brand.names[language])), `${id}: the ${language} title`)
      assert.ok(html.includes(MESSAGES[language].heading), `${id}: the ${language} heading`)
    }
    // Each panel's mark has its own ids (2026-12-24): a url(#…) pointing at a hidden panel's copy paints no gradient.
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1])
    assert.deepEqual(ids, [...new Set(ids)], `${id}: duplicate ids`)
    for (const [, ref] of html.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(ref), `${id}: url(#${ref})`)
    assert.ok(html.length < 64 * 1024, `${id}: ${html.length} bytes`)
    // Another brand's page names no QuizBuks.
    if (id !== 'quizbuks') assert.doesNotMatch(html, /QuizBuks/)
  })
}

test('the committed page is QuizBuks’s as the generator writes it', () => {
  assert.equal(readFileSync(DEFAULT_OUT, 'utf8'), maintenancePage(loadBrand('quizbuks')),
    'run `node quizbuks-web/maintenance/build.mjs` and commit deploy/quizbuks/server/maintenance.html')
})

// Board ㊴ Maintenance (v59; Q122b): the mark, "正在维护", when it is expected back (only with a time in the lock file),
// that nothing is lost (not the board's second sentence: the server makes up no time, decision 16), "再试一次"; no
// picture, badge, footer or countdown on the page. "你", never "您".
test('the page is board ㊴ in each language, in this order', () => {
  const html = maintenancePage(loadBrand('quizbuks'))
  const start = html.indexOf('<div class="copy" data-l="zh"')
  const zh = html.slice(start, html.indexOf('<div class="copy"', start + 1))
  const order = ['class="mark"', '<h1>正在维护</h1>', '预计 <strong></strong> 恢复', '你的答题进度和奖品都不会丢。',
    '>再试一次</button>']
  const at = order.map((part) => zh.indexOf(part))
  assert.ok(at.every((i) => i >= 0), JSON.stringify(at))
  assert.deepEqual([...at].sort((a, b) => a - b), at)
  assert.equal(MESSAGES.zh.today, '今天 {time}')
  assert.doesNotMatch(html, /计时会|class="art"|class="eyebrow"|<footer|秒后/)
  for (const language of LANGUAGES) assert.doesNotMatch(Object.values(MESSAGES[language]).join(' '), /您/)
  // The time to come back is shown only when the lock file holds one: hidden until the script has read it.
  // Without a time the line keeps its place, hidden (需求方 2026-12-19): nothing moves when the time comes.
  assert.match(html, /html:not\(\[data-until\]\) \.eta \{ visibility: hidden; \}/)
  assert.match(html, /\.eta \{ min-height: 1\.65em; \}/)
  assert.match(html, /fetch\('\/\.maintenance\/until'/)
})

test('the page keeps the scrollbar\'s place whether it scrolls or not (2026-12-20)', () => {
  const html = maintenancePage()
  // Only where a scrollbar takes room (#1192: Chromium keeps the gutter even for a hidden one).
  assert.match(html, /html\[data-scrollbars='classic'\] \{ scrollbar-gutter: stable; \}/)
  assert.doesNotMatch(html, /\nhtml \{ scrollbar-gutter/)
  assert.match(html, /p\.offsetWidth - p\.clientWidth > 0\) document\.documentElement\.setAttribute\('data-scrollbars', 'classic'\)/)
})

// The language button is as wide as its longest language (#1185, nothing moves when the language changes), but its text
// is the current language only: the sizers are generated content, not text nodes (e2e maintenance.spec reads the text).
test('the language button holds no language name as text', () => {
  const html = maintenancePage(loadBrand('quizbuks'))
  const summary = html.slice(html.indexOf('<details class="langs"><summary'), html.indexOf('</summary>'))
  assert.equal(summary.replace(/<[^>]*>/g, ''), '')
  assert.match(summary, /<span class="sizer" aria-hidden="true" data-text="日本語"><\/span>/)
  assert.match(html, /\.langs \.cur \.sizer::after \{ content: attr\(data-text\); \}/)
})
