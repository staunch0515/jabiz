import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { loadBrand } from '../../brands/brand.mjs'
import { maintenancePage } from '../../maintenance/build.mjs'
import { expect, expectAccessible, test } from './support'

/*
 * The maintenance page (docs/quizbuks/plans/Q55-maintenance-page.md) in a browser, served as Caddy serves it (503 for
 * every address) by a server of the test's own: it does not need the application. One language, by the time zone or
 * the browser's language; it asks for the opened address again and loads it once the server answers it.
 */

/** The brand's names in each language, as the page shows them (Q61). */
const NAMES = loadBrand().names

let server: Server
let base = ''
let down = true
let probes = 0
/** What the lock file holds (Caddy gives it at /.maintenance/until while the lock exists); null: an empty lock. */
let until: string | null = null

test.beforeAll(async () => {
  const page = maintenancePage()
  server = createServer((request, response) => {
    if (down && request.url === '/.maintenance/until' && until !== null) {
      response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      response.end(`${until}\n`)
      return
    }
    if (down) {
      probes++
      response.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': '60', 'Cache-Control': 'no-store' })
      response.end(page)
      return
    }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    response.end(`<!doctype html><html lang="en"><title>App</title><h1 data-testid="app">${request.url}</h1></html>`)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

test.afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

test.beforeEach(async ({ page }) => {
  down = true
  probes = 0
  until = null
  // A second instead of ten, so that the test does not wait.
  await page.addInitScript(() => {
    (window as unknown as { __qbMaintenanceRetryMs: number }).__qbMaintenanceRetryMs = 1000
  })
})

/** The panels shown (one language). */
async function shown(page: import('@playwright/test').Page) {
  // The panels (the header's name follows the same language, Q61).
  return page.locator('main [data-l]').evaluateAll((panels) =>
    panels.filter((panel) => getComputedStyle(panel).display !== 'none').map((panel) => panel.getAttribute('data-l')))
}

test.describe('in Japan', () => {
  test.use({ timezoneId: 'Asia/Tokyo', locale: 'en-US' })

  test('shows Japanese only, by the time zone, and passes axe', async ({ page }) => {
    await page.goto(`${base}/taker/`)
    expect(await shown(page)).toEqual(['ja'])
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja')
    await expect(page).toHaveTitle(`${NAMES.ja} — メンテナンス中`)
    // The switch is folded into one button with the current language; open, its menu passes axe too.
    const languages = page.locator('header details.langs')
    await expect(languages.locator('summary')).toHaveText('日本語')
    await expectAccessible(page, 'maintenance page')
    await languages.locator('summary').click()
    await expect(page.getByRole('button', { name: '日本語' })).toHaveAttribute('aria-pressed', 'true')
    await expectAccessible(page, 'maintenance page language menu')
    await page.keyboard.press('Escape')
    await expect(languages).not.toHaveAttribute('open')
  })
})

test.describe('in China', () => {
  test.use({ timezoneId: 'Asia/Shanghai', locale: 'en-US' })

  test('shows Chinese only; a mailed link\'s language and the switch choose another', async ({ page }) => {
    await page.goto(`${base}/taker/`)
    expect(await shown(page)).toEqual(['zh'])
    // An old link's ?lang= chooses nothing (the rule of 2026-12-14); a mail's ?ui= is the page's language.
    await page.goto(`${base}/taker/p/x?lang=en`)
    expect(await shown(page)).toEqual(['zh'])
    await page.goto(`${base}/taker/p/x?ui=en`)
    expect(await shown(page)).toEqual(['en'])
    await page.locator('header details.langs summary').click()
    await page.getByRole('button', { name: '日本語' }).click()
    expect(await shown(page)).toEqual(['ja'])
    // Chosen, the menu closes and the button names the new language.
    await expect(page.locator('header details.langs')).not.toHaveAttribute('open')
    await expect(page.locator('header details.langs summary')).toHaveText('日本語')
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja')
  })
})

test.describe('board ㊴', () => {
  test.use({ timezoneId: 'Asia/Shanghai', locale: 'zh-CN' })

  test('says when the app is expected back when the lock file holds a time, and nothing is lost', async ({ page }) => {
    until = new Date(Date.now() + 2 * 3600_000).toISOString()
    await page.goto(`${base}/taker/`)
    const panel = page.locator('[data-l="zh"]')
    await expect(panel.getByRole('heading', { level: 1 })).toHaveText('正在维护')
    await expect(panel.locator('.eta')).toHaveText(/^预计 (今天|明天) \d\d:\d\d 恢复$/)
    await expect(panel.locator('.lead')).toHaveText('你的答题进度和奖品都不会丢。')
    await expect(panel.getByRole('button')).toHaveText('再试一次')
    await expectAccessible(page, 'maintenance page with the time')
    // For the pull request's table (Q122b): the 390 px phone.
    await page.setViewportSize({ width: 390, height: 844 })
    const path = test.info().outputPath('Maintenance-390.png')
    await page.screenshot({ path })
    await test.info().attach('㊴ Maintenance', { path, contentType: 'image/png' })
  })

  test('says no time for a lock file without one, or one already past', async ({ page }) => {
    until = '2020-01-01T00:00:00Z'
    await page.goto(`${base}/taker/`)
    await expect(page.locator('[data-l="zh"] h1')).toHaveText('正在维护')
    await expect(page.locator('[data-l="zh"] .eta')).toBeHidden()
  })
})

test.describe('in the dark appearance', () => {
  test.use({ timezoneId: 'Asia/Shanghai', locale: 'zh-CN', colorScheme: 'dark' })

  test('passes axe', async ({ page }) => {
    await page.goto(`${base}/taker/`)
    await expectAccessible(page, 'maintenance page (dark)')
  })
})

test.describe('elsewhere', () => {
  test.use({ timezoneId: 'Europe/Paris', locale: 'zh-CN' })

  test('takes the browser\'s language, else English', async ({ page }) => {
    await page.goto(`${base}/taker/`)
    expect(await shown(page)).toEqual(['zh'])
  })
})

test.describe('in another time zone and language', () => {
  test.use({ timezoneId: 'America/New_York', locale: 'fr-FR' })

  test('shows English, asks again and returns to the address once the application answers', async ({ page }) => {
    await page.goto(`${base}/taker/p/abc?ref=card`)
    expect(await shown(page)).toEqual(['en'])
    // It keeps asking while the application is down.
    await expect.poll(() => probes, { timeout: 10_000 }).toBeGreaterThanOrEqual(3)
    // Quietly (board ㊴: no countdown on the page); without a time in the lock file, no time is said.
    await expect(page.locator('[data-l="en"] .eta')).toBeHidden()
    down = false
    await expect(page.getByTestId('app')).toHaveText('/taker/p/abc?ref=card', { timeout: 10_000 })
    expect(page.url()).toBe(`${base}/taker/p/abc?ref=card`)
  })
})
