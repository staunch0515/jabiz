// The official Sponsor's avatar and cover in the first-launch sample package (the requester, 2026-12-15), rendered
// from SVG and written into ../package.json's profile.files as JPEG: `node docs/quizbuks/first-launch-sample/sponsors/
// official/images/render.mjs` after `pnpm install` in quizbuks-web/e2e, whose Playwright it uses (E2E_CHROMIUM picks an
// installed Chromium). Writes avatar.jpg and cover.jpg beside it too, to look at.
// - avatar (512×512): avatar.svg here, the set's check on a flat circle of the brand's green (`--primary`), as board ①e
//   draws the official Sponsor's picture (v277: the same green, no gradient), on white (a JPEG has no transparency;
//   pages show avatars in a circle).
// - cover (1600×600, the size board S33 asks for): cover.svg here, the set's colours and check path, no text.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../../../../../..')
const { chromium } = createRequire(resolve(root, 'quizbuks-web/e2e/package.json'))('@playwright/test')
const IMAGES = [
  ['avatar', readFileSync(resolve(here, 'avatar.svg'), 'utf8'), 512, 512],
  ['cover', readFileSync(resolve(here, 'cover.svg'), 'utf8'), 1600, 600],
]

const pkgPath = resolve(here, '../package.json')
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
const browser = await chromium.launch(process.env.E2E_CHROMIUM ? { executablePath: process.env.E2E_CHROMIUM } : {})
for (const [key, svg, width, height] of IMAGES) {
  const page = await browser.newPage({ viewport: { width, height } })
  await page.setContent(`<body style="margin:0;background:#fff">`
    + svg.replace('<svg ', `<svg width="${width}" height="${height}" style="display:block" `) + '</body>')
  const bytes = await page.screenshot({ type: 'jpeg', quality: 90 })
  await page.close()
  writeFileSync(resolve(here, `${key}.jpg`), bytes)
  pkg.profile.files[key] = { type: 'image/jpeg', size: bytes.length, data: bytes.toString('base64') }
  console.log(`${key}: ${width}×${height}, ${bytes.length} bytes`)
}
await browser.close()
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n')
