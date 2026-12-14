// The brand profiles and the front ends that are not the two SPAs (Q54b): run by `node --test` in CI (quizbuks.yml,
// web), no dependencies. The takers' app and the sponsor console check themselves (src/qb/brand-profile.test.ts).
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { test } from 'node:test'
import { BRANDS_DIR, brandIds, iconLinks, loadBrand, problems, socialImage, uniqueIds } from './brand.mjs'

const WEB = join(BRANDS_DIR, '..')

/** The tokens of a CSS block: `:root { … }` (light) or the one inside the dark media query. */
function tokens(css, appearance) {
  const start = appearance === 'light' ? css.indexOf(':root {') : css.indexOf(':root {', css.indexOf('prefers-color-scheme: dark'))
  if (start < 0) return {}
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// The static sites' page backgrounds (their own site.css, the same in both).
const PAGE = { light: '#ffffff', dark: '#0b1220' }

for (const id of brandIds()) {
  test(`the brand profile ${id} is complete`, () => {
    assert.doesNotThrow(() => loadBrand(id))
  })

  test(`the static sites read the brand ${id} (WCAG AA in both appearances)`, () => {
    const css = readFileSync(join(BRANDS_DIR, id, 'site.css'), 'utf8')
    for (const appearance of ['light', 'dark']) {
      const t = { ...tokens(css, 'light'), ...(appearance === 'dark' ? tokens(css, 'dark') : {}) }
      for (const [fg, bg] of [[t.accent, PAGE[appearance]], [t['accent-fg'], t.accent], [t['chip-fg'], t['accent-soft']]]) {
        assert.ok(contrast(fg, bg) >= 4.5, `${id} ${appearance}: ${fg} on ${bg} is ${contrast(fg, bg).toFixed(2)}:1`)
      }
    }
  })

  test(`the mark of ${id} is drawn in tokens both the apps and the sites define`, () => {
    const mark = readFileSync(join(BRANDS_DIR, id, 'mark.svg'), 'utf8')
    const used = new Set([...mark.matchAll(/var\(--([\w-]+)\)/g)].map((m) => m[1]))
    assert.ok(used.size > 0)
    const app = readFileSync(join(BRANDS_DIR, id, 'brand.css'), 'utf8')
    const site = tokens(readFileSync(join(BRANDS_DIR, id, 'site.css'), 'utf8'), 'light')
    for (const token of used) {
      assert.match(app, new RegExp(`--${token}:`), `${id}: brand.css lacks --${token}`)
      assert.ok(token in site, `${id}: site.css lacks --${token}`)
    }
  })
}

/** Identifiers that keep the word whatever the brand: paths, ids, globals, storage keys, a window name, the extension
 * and the shop's meta tag (renaming them would lose what browsers stored or break the deployed extension). */
const IDENTIFIERS = [
  /docs\/quizbuks\/[\w./-]*/g,
  /urn:jabiz:dict:quizbuks:[\w-]+/g,
  /__QUIZBUKS_\w+__/g,
  /Quizbuks(Quiz|QuizPlayer|Player)\b/g,
  /\bquizbuks:/g,
  /quizbuks-quiz\b/g,
  /quizbuks-support-email/g,
  /'quizbuks-taker'/g,
  /\/apps\/quizbuks\b/g,
  /backend\/quizbuks[\w./-]*/g,
  /tools\/quizbuks[\w./-]*/g,
]

const FRONT_ENDS = ['biz/src', 'biz/scripts', 'shopify-site/src', 'shopify-site/scripts', 'shopify/src', 'storefront/src',
  'shopify/index.html', 'storefront/vite.config.ts']

function sources(path) {
  if (statSync(path).isFile()) return [path]
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const child = join(path, entry.name)
    if (entry.isDirectory()) return entry.name === 'test' ? [] : sources(child)
    return /\.(m?js|ts|tsx|html|css)$/.test(entry.name) && !/\.test\.[mt]?[jt]sx?$/.test(entry.name)
      && !entry.name.endsWith('.d.ts') ? [child] : []
  })
}

/** The code without its comments (whole comment lines and blocks; a URL's // inside a string stays). */
function code(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '')
    .split('\n').filter((line) => !line.trim().startsWith('//')).join('\n')
}

for (const file of FRONT_ENDS.flatMap((path) => sources(join(WEB, path)))) {
  test(`${relative(WEB, file)} names no brand of its own`, () => {
    let text = code(readFileSync(file, 'utf8'))
    for (const identifier of IDENTIFIERS) text = text.replace(identifier, '')
    assert.deepEqual(text.match(/.*quizbuks.*/gi) ?? [], [])
    // Nor its name in another language (Q61): texts take the profile's names.
    const local = loadBrand('quizbuks').names
    assert.deepEqual([local.zh, local.ja].filter((name) => text.includes(name)), [])
  })
}

// F-C9: the support address and the site are written into the footer of every mail as Markdown links, and the site's
// host into the list of hosts mail may link to. A value that could end a link, start another or name more than a host
// is refused when the build starts (build.gradle.kts checks the same), not found in a footer.
test('the support address and the site of a profile are refused when they could break a link in the mail footer', () => {
  const good = JSON.parse(readFileSync(join(BRANDS_DIR, 'sample', 'brand.json'), 'utf8'))
  const found = (change) => problems('sample', { ...good, ...change }, () => true)
  assert.deepEqual(found({}), [])
  for (const siteUrl of ['https://user:secret@example.com', 'https://example.com:8443', 'https://example.com/path',
    'https://example.com)[x](https://evil.example', 'https://example.com\\evil', 'https://example.com]', 'https://exa mple.com',
    'https://example.com\nhttps://evil.example', 'http://example.com', 'https://']) {
    assert.deepEqual(found({ siteUrl }).map((p) => p.split(':')[0]), ['siteUrl'], siteUrl)
  }
  for (const supportEmail of ['a b@example.com', 'a)@example.com', 'a]@example.com', 'a\\b@example.com', 'a@example.com\nb@evil.example',
    'a"b@example.com', 'a@example', 'no-at-sign']) {
    assert.deepEqual(found({ supportEmail }).map((p) => p.split(':')[0]), ['supportEmail'], supportEmail)
  }
  assert.deepEqual(found({ siteUrl: 'https://www.example.co.jp', supportEmail: 'help+qb@mail.example.co.jp' }), [])
})

// 2026-12-14 (the requester: 「logo全部更新成这一套。这套的颜色和现在页面的样式是一致的。」): QuizBuks's pages take the
// logo set's favicons and its social preview; a profile without them (sample) keeps its app icon.
test('the pages link the logo set\'s favicons and social preview when the profile has them', () => {
  assert.deepEqual(iconLinks(loadBrand('quizbuks'), '/taker/'), [
    '<link rel="icon" href="/taker/favicon.ico" sizes="32x32" />',
    '<link rel="icon" href="/taker/favicon.svg" type="image/svg+xml" />',
    '<link rel="apple-touch-icon" href="/taker/apple-touch-icon.png" />',
  ])
  assert.equal(socialImage(loadBrand('quizbuks')), 'social-preview-1200x630.png')
  assert.deepEqual(iconLinks(loadBrand('sample')), [
    '<link rel="icon" type="image/png" href="/icon-192.png" />',
    '<link rel="apple-touch-icon" href="/icon-192.png" />',
  ])
  assert.equal(socialImage(loadBrand('sample')), 'icon-512.png')
})

test('QuizBuks\'s mark is the logo set\'s logo-tight, its colours the set\'s in both appearances', () => {
  const mark = readFileSync(join(BRANDS_DIR, 'quizbuks', 'mark.svg'), 'utf8')
  const set = readFileSync(join(BRANDS_DIR, 'quizbuks', 'source', 'quizbuks-logo', 'svg', 'logo-tight.svg'), 'utf8')
  const paths = (svg) => [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(paths(mark), paths(set))
  assert.equal(/viewBox="([^"]+)"/.exec(mark)[1], /viewBox="([^"]+)"/.exec(set)[1])
  const colours = { 'qb-mark-from': '#2f7355', 'qb-mark-to': '#7bdca9', 'qb-mark-shade': '#123f2c', 'qb-mark-check': '#ffffff' }
  for (const [token, colour] of Object.entries(colours)) assert.ok(set.toLowerCase().includes(`"${colour}"`), token)
  for (const file of ['brand.css', 'site.css']) {
    const css = readFileSync(join(BRANDS_DIR, 'quizbuks', file), 'utf8')
    for (const [token, colour] of Object.entries(colours)) assert.equal(tokens(css, 'light')[token], colour, `${file} ${token}`)
  }
  const app = readFileSync(join(BRANDS_DIR, 'quizbuks', 'brand.css'), 'utf8')
  const dark = app.slice(app.indexOf('.dark'))
  for (const [token, colour] of Object.entries(colours)) assert.match(dark, new RegExp(`--${token}: ${colour};`), `brand.css dark ${token}`)
})

test('each copy of a mark on a page has ids of its own', () => {
  const svg = '<svg><linearGradient id="g"/><path fill="url(#g)"/></svg>'
  assert.equal(uniqueIds(svg, 'm2'), '<svg><linearGradient id="g-m2"/><path fill="url(#g-m2)"/></svg>')
  assert.equal(uniqueIds('<svg><path/></svg>', 'm1'), '<svg><path/></svg>')
})
