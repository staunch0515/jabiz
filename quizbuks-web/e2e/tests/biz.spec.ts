import type { Page } from '@playwright/test'
import { expect, expectAccessible, setAppearance, test } from './support'

/**
 * The business site at /biz/ (docs/quizbuks/plans/Q31-biz-site.md): every page in three languages with the same
 * layout, the language a first visitor is sent to by country (else the browser's language), the switch that is
 * remembered in the apps' own key, the
 * sign-up buttons (a phone-sized window for takers on a desktop, a new tab for merchants), and axe on both
 * appearances. The server's part (a page per directory, platform 16zf-b) is what makes /biz/zh/ answer.
 */

// The rebuild of the /biz/ canvas (B1–B10, B13, B2p): eight sections, the ad formats compared, contact and the six legal texts.
const PAGES = ['', 'takers/', 'sponsors/', 'practices/', 'cases/', 'compare/', 'maps/', 'pricing/', 'partners/', 'contact/', 'legal/terms/',
  'legal/sponsor-terms/', 'legal/privacy/', 'legal/commerce/', 'legal/contest-rules/', 'legal/ai/']
const LANGUAGES: Record<string, string> = { '': 'en', 'zh/': 'zh-Hans', 'ja/': 'ja' }

test('every page of every language is served with its own text and alternates', async ({ request }) => {
  for (const [prefix, lang] of Object.entries(LANGUAGES)) {
    for (const page of PAGES) {
      const response = await request.get(`/biz/${prefix}${page}`)
      expect(response.status(), `/biz/${prefix}${page}`).toBe(200)
      const html = await response.text()
      expect(html, `/biz/${prefix}${page}`).toContain(`<html lang="${lang}"`)
      expect(html).toContain('hreflang="x-default"')
      expect(html).toContain('<link rel="canonical" href="https://')
      expect(response.headers()['content-security-policy']).toContain("default-src 'self'")
    }
  }
  // Without a trailing slash, and a directory that is no page falls back to the English home.
  expect(await (await request.get('/biz/zh/pricing')).text()).toContain('<html lang="zh-Hans"')
  expect(await (await request.get('/biz/zh/nothing-here')).text()).toContain('<html lang="en"')
  // Q95: the merchants' page moved to sponsors/; the old addresses of all three languages still lead there.
  for (const prefix of ['', 'zh/', 'ja/']) {
    const moved = await request.get(`/biz/${prefix}merchants/`, { maxRedirects: 0 })
    expect(moved.status()).toBe(301)
    expect(moved.headers()['location']).toContain(`/biz/${prefix}sponsors/`)
  }
  // The addresses the rebuild folded into other pages lead there (a static page each: a fragment needs the browser).
  for (const prefix of ['', 'zh/', 'ja/']) {
    expect(await (await request.get(`/biz/${prefix}surveys/`)).text()).toContain(`url=/biz/${prefix}sponsors/#surveys`)
    expect(await (await request.get(`/biz/${prefix}use-cases/`)).text()).toContain(`url=/biz/${prefix}cases/`)
  }
  const sitemap = await request.get('/biz/sitemap.xml')
  expect(sitemap.status()).toBe(200)
  expect(await sitemap.text()).toContain('<loc>https://quizbuks.com/biz/ja/pricing/</loc>')
})

/** Picks a language in the footer, the site's only language switch (B7). */
async function chooseLanguage(page: Page, name: string) {
  await page.getByTestId('language-switch').getByRole('link', { name }).click()
}

test('a visitor from China is sent to the Chinese page, keeps the page, and the switch is remembered', async ({
  browser,
}) => {
  const context = await browser.newContext({ locale: 'en-US' })
  // The country, answered by the test as the server would for a mainland address: it decides, not the browser's.
  await context.route('**/api/client/region', (route) => route.fulfill({ contentType: 'application/json',
    body: JSON.stringify({ country: 'CN', mainlandChina: true, known: true }) }))
  const page = await context.newPage()
  await page.goto('/biz/pricing/')
  await expect(page).toHaveURL(/\/biz\/zh\/pricing\/$/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans')
  // The visible switch to Japanese is remembered: the English root now goes to Japanese.
  await chooseLanguage(page, '日本語')
  await expect(page).toHaveURL(/\/biz\/ja\/pricing\/$/)
  // Following the site's own links is a choice: English chosen on the page stays English, whatever the country.
  await chooseLanguage(page, 'English')
  await expect(page).toHaveURL(/\/biz\/pricing\/$/)
  await page.waitForLoadState('networkidle')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await chooseLanguage(page, '日本語')
  await expect(page).toHaveURL(/\/biz\/ja\/pricing\/$/)
  await page.goto('/biz/')
  await expect(page).toHaveURL(/\/biz\/ja\/$/)
  // A language page opened directly (a shared link) is never moved.
  await page.goto('/biz/zh/')
  await expect(page).toHaveURL(/\/biz\/zh\/$/)
  await context.close()
})

test('a visitor whose country is not known stays on the English pages, whatever the browser', async ({ browser }) => {
  // The test machine's address has no country (D99 item 1: English); a Chinese browser does not change that.
  const context = await browser.newContext({ locale: 'zh-CN' })
  const page = await context.newPage()
  await page.goto('/biz/')
  await page.waitForLoadState('networkidle')
  await expect(page).toHaveURL(/\/biz\/$/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await context.close()
})

test('a visitor from China whose country answers late still gets the Chinese page (2026-12-17, Xi\'an)', async ({
  browser,
}) => {
  // From mainland China the answer can take longer than the page stays hidden: the English page shows first, and the
  // late answer still turns it to Chinese (the visitor has not touched it) and is remembered for the next visit.
  const context = await browser.newContext({ locale: 'en-US' })
  await context.route('**/api/client/region', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3_500))
    await route.fulfill({ contentType: 'application/json',
      body: JSON.stringify({ country: 'CN', mainlandChina: true, known: true }) })
  })
  const page = await context.newPage()
  await page.goto('/biz/pricing/')
  await expect(page.locator('html')).toHaveAttribute('lang', /^en/)
  await expect(page).toHaveURL(/\/biz\/zh\/pricing\/$/, { timeout: 10_000 })
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans')
  expect(await page.evaluate(() => localStorage.getItem('jabiz.language'))).toBe('zh')
  expect(await page.evaluate(() => localStorage.getItem('jabiz.language.source'))).toBe('guess')
  await context.close()
})

test('a first visit goes by country, and the choice made here is the apps\' choice too', async ({ browser }) => {
  // The requester, 2026-12-13: first by country (Japan here, answered by the test as the server would), whatever the
  // browser says; after that strictly the visitor's choice, kept in the platform's key the apps read.
  const context = await browser.newContext({ locale: 'en-US' })
  await context.route('**/api/client/region', (route) => route.fulfill({ contentType: 'application/json',
    body: JSON.stringify({ country: 'JP', mainlandChina: false, known: true }) }))
  const page = await context.newPage()
  await page.goto('/biz/pricing/')
  await expect(page).toHaveURL(/\/biz\/ja\/pricing\/$/)
  // The country's guess, remembered as the platform remembers it; the choice below replaces it.
  expect(await page.evaluate(() => localStorage.getItem('jabiz.language.source'))).toBe('guess')
  await chooseLanguage(page, '中文')
  await expect(page).toHaveURL(/\/biz\/zh\/pricing\/$/)
  expect(await page.evaluate(() => localStorage.getItem('jabiz.language'))).toBe('zh')
  expect(await page.evaluate(() => localStorage.getItem('jabiz.language.source'))).toBe('choice')
  // The taker app on the same site opens in the choice, not in the country's language.
  await page.goto('/taker/login')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh')
  await context.close()
})

test('the Learner button opens a phone-sized window on a desktop, the Sponsor button a new tab', async ({
  browser,
}) => {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1366, height: 800 } })
  const page = await context.newPage()
  await page.goto('/biz/takers/')
  const [phone] = await Promise.all([
    context.waitForEvent('page'),
    page.getByTestId('action-band').locator('[data-signup="taker"]').click(),
  ])
  await phone.waitForLoadState()
  // B4's band: 开始挑战 opens the app, which shows its sign-in to a visitor who is not signed in.
  expect(new URL(phone.url()).pathname).toMatch(/^\/taker\//)
  // Playwright gives a popup the context's viewport, so the window features are not observable here: the named
  // window is the one `window.open` was asked for, and it is the only one (no blocked-popup fallback fired too).
  expect(await phone.evaluate(() => window.name)).toBe('quizbuks-taker')
  expect(context.pages()).toHaveLength(2)
  await phone.close()

  // B2 #become: the Sponsor app's own explanation of becoming a sponsor (scan the operator's code), in a new tab.
  await page.goto('/biz/sponsors/#become')
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByTestId('become-open').click()])
  await tab.waitForLoadState()
  expect(new URL(tab.url()).pathname).toBe('/sponsor/become-sponsor')
  await context.close()
})

test('the header\'s sign-in signs a Learner in through the phone-sized window and a Sponsor in a new tab (B7)', async ({
  browser,
}) => {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1366, height: 800 } })
  const page = await context.newPage()
  await page.goto('/biz/')
  await page.getByTestId('signin-toggle').click()
  const [phone] = await Promise.all([context.waitForEvent('page'), page.getByTestId('signin-taker').click()])
  await phone.waitForLoadState()
  expect(new URL(phone.url()).pathname).toBe('/taker/login')
  expect(await phone.evaluate(() => window.name)).toBe('quizbuks-taker')
  await phone.close()
  // The drop-down closes on Escape and on a click outside it.
  await page.getByTestId('signin-toggle').click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('signin-sponsor')).toBeHidden()
  await page.getByTestId('signin-toggle').click()
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByTestId('signin-sponsor').click()])
  await tab.waitForLoadState()
  expect(new URL(tab.url()).pathname).toBe('/sponsor/login')
  await context.close()
})

// B7 (12-22): the eight sections in one row from 1,200px (below that, the menu), the wordmark on one line, no page
// sideways. From 1,200 the sections sit on the page's center line (within 1px) with at least 24 to the name and the
// sign-in on both sides, no section wraps, 20 apart from 1,280 (12 apart in 15px text from 1,200 to 1,279).
test('the header fits in every language, centred on the page, the wordmark on one line', async ({ browser }) => {
  for (const [prefix, locale] of [['', 'en-US'], ['zh/', 'zh-CN'], ['ja/', 'ja-JP']] as const) {
    const context = await browser.newContext({ locale })
    const page = await context.newPage()
    for (const width of [390, 768, 1024, 1199, 1200, 1279, 1280, 1349, 1350, 1440, 1920]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(`/biz/${prefix}pricing/`)
      const header = await page.evaluate(() => {
        const bar = document.querySelector('.bar')!.getBoundingClientRect()
        const links = document.querySelector<HTMLElement>('.links')!
        const box = links.getBoundingClientRect()
        const items = [...links.querySelectorAll<HTMLElement>('.nv')]
        const line = (e: Element) => {
          const range = document.createRange()
          range.selectNodeContents(e)
          return range.getClientRects().length
        }
        return {
          wordmark: document.querySelector('.bar .brand')!.getBoundingClientRect().height,
          inline: getComputedStyle(links).display !== 'none',
          items: items.length,
          fits: box.right <= bar.right + 0.5 && links.scrollWidth <= links.clientWidth + 0.5,
          offCentre: Math.abs((box.left + box.right) / 2 - window.innerWidth / 2),
          left: box.left - document.querySelector('.bar .brand')!.getBoundingClientRect().right,
          right: document.querySelector('.bar .signin')!.getBoundingClientRect().left - box.right,
          wrapped: items.filter((e) => line(e) > 1).map((e) => e.textContent),
          gap: parseFloat(getComputedStyle(links).columnGap),
          size: parseFloat(getComputedStyle(items[0]).fontSize),
          sideways: document.documentElement.scrollWidth > window.innerWidth,
        }
      })
      const where = `/biz/${prefix} at ${width}px`
      expect(header.wordmark, where).toBeLessThan(44)
      expect(header.sideways, where).toBe(false)
      expect(header.items, where).toBe(8)
      expect(header.inline, where).toBe(width >= 1200)
      if (!header.inline) continue
      expect(header.fits, where).toBe(true)
      expect(header.offCentre, where).toBeLessThan(1)
      expect(header.left, where).toBeGreaterThanOrEqual(24)
      expect(header.right, where).toBeGreaterThanOrEqual(24)
      expect(header.wrapped, where).toEqual([])
      expect([header.gap, header.size], where).toEqual(width >= 1280 ? [20, 16] : [12, 15])
    }
    await context.close()
  }
})

// B7: hovering a section only changes its colour; the row and every section stay where they are (1200, 1280, 1440).
test('hovering the header sections moves nothing', async ({ page }) => {
  for (const prefix of ['', 'zh/', 'ja/']) {
    for (const width of [1200, 1280, 1440]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(`/biz/${prefix}practices/`)
      const boxes = () => page.locator('.links .nv').evaluateAll((all) => all.map((e) => {
        const r = e.getBoundingClientRect()
        return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10)
      }))
      const before = await boxes()
      for (let k = 0; k < before.length; k++) {
        await page.locator('.links .nv').nth(k).hover()
        await page.waitForTimeout(250)
        expect(await boxes(), `/biz/${prefix} ${width}px hover ${k}`).toEqual(before)
      }
      await page.mouse.move(0, 0)
    }
  }
})

// B2p (12-22): 最佳实践 is a page of its own; the header highlights it there, the sponsors page and the home page lead to
// it, and the sponsors page's old anchor /sponsors/#practices goes on to it.
test('best practices: its own page, highlighted in the header, reached from the sponsors and home pages', async ({ page }) => {
  for (const prefix of ['', 'zh/', 'ja/']) {
    const practices = `/biz/${prefix}practices/`
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(practices)
    await expect(page.locator('h1')).toHaveCount(1)
    await expect(page.locator('main h2')).toHaveCount(5)
    await expect(page.locator('.pr-num')).toHaveCount(21)
    await expect(page.locator(`.links .nv[aria-current="page"]`)).toHaveAttribute('href', practices)
    // Two columns at 1280, one at 390.
    const columns = () => page.locator('.pr-list').first().evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length)
    expect(await columns()).toBe(2)
    await page.setViewportSize({ width: 390, height: 844 })
    expect(await columns()).toBe(1)
    await page.locator('[data-menu-toggle]').click()
    await expect(page.locator(`.dl[aria-current="page"]`)).toHaveAttribute('href', practices)
    await page.setViewportSize({ width: 1280, height: 800 })
    // The sponsors page: no section, one row to the page.
    await page.goto(`/biz/${prefix}sponsors/`)
    await expect(page.locator('.pr-item')).toHaveCount(0)
    await page.getByTestId('sponsors-practices').click()
    await expect(page).toHaveURL(new RegExp(`${practices}$`))
    // The home page's button under 奖励只给你想找的人.
    await page.goto(`/biz/${prefix}`)
    await page.getByTestId('home-practices').click()
    await expect(page).toHaveURL(new RegExp(`${practices}$`))
    // The old anchor, from another site and from this one.
    await page.goto(`/biz/${prefix}sponsors/#practices`)
    await expect(page).toHaveURL(new RegExp(`${practices}$`))
    await expect(page.locator('h1')).toHaveText(await page.locator('.links .nv[aria-current="page"]').innerText())
    // Other anchors stay on the sponsors page.
    await page.goto(`/biz/${prefix}sponsors/#become`)
    await expect(page).toHaveURL(new RegExp(`/biz/${prefix}sponsors/#become$`))
  }
})

test('the header stays put while a long page scrolls, and nothing else sticks to the top (2026-12-19)', async ({
  browser,
}) => {
  for (const width of [1280, 390]) {
    const context = await browser.newContext({ locale: 'en-US', viewport: { width, height: 800 } })
    const page = await context.newPage()
    for (const path of ['/biz/', '/biz/sponsors/']) {
      await page.goto(path)
      await expect(page.locator('h1')).toBeVisible()
      const where = `${path} at ${width}px`
      // Only the header sticks at the top: a picture box with `position: sticky; top: 0` slid over it (the `top`
      // modifier of `.fpic` / `.bpic` took the header's rule).
      const stuck = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('body *')]
        .filter((e) => !e.closest('[data-testid="site-header"]'))
        .filter((e) => getComputedStyle(e).position === 'sticky' && getComputedStyle(e).top === '0px')
        .map((e) => `${e.tagName.toLowerCase()}.${[...e.classList].join('.')}`))
      expect.soft(stuck, where).toEqual([])
      // Every frame of the scroll (smooth scrolling included), the header's box and what is drawn on its lower edge:
      // the topmost element there, every element hit-tested (the pictures' mocks take no pointer events).
      await page.addStyleTag({ content: '* { pointer-events: auto !important; }' })
      await page.evaluate(() => {
        const header = document.querySelector<HTMLElement>('[data-testid="site-header"]')!
        const frames: string[] = []
        const covered: string[] = []
        ;(window as unknown as { headerFrames: string[]; headerCovered: string[] }).headerFrames = frames
        ;(window as unknown as { headerFrames: string[]; headerCovered: string[] }).headerCovered = covered
        const look = () => {
          const box = header.getBoundingClientRect()
          frames.push(`${box.top},${box.left},${box.width},${box.height}`)
          for (const x of [0.15, 0.5, 0.85]) {
            for (const y of [box.top + 2, box.top + box.height / 2, box.bottom - 2]) {
              const at = document.elementFromPoint(window.innerWidth * x, y)
              if (at && !header.contains(at)) covered.push(`${at.tagName.toLowerCase()}.${String(at.className)}`)
            }
          }
          requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      })
      const height = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
      expect(height, `${where} is long`).toBeGreaterThan(2000)
      for (let step = 0; step < 30; step++) {
        await page.mouse.move(width / 2, 400)
        await page.mouse.wheel(0, step < 24 ? 240 : -600)
        await page.waitForTimeout(120)
      }
      // And a scroll the page animates (`scroll-behavior: smooth`, as an in-page link does; the wheel scrolls on its own).
      const smooth = await page.evaluate(async () => {
        const from = window.scrollY
        const seen = new Set<number>()
        window.scrollTo({ top: 300 })
        await new Promise<void>((done) => {
          const at = performance.now()
          const look = () => { seen.add(window.scrollY); if (performance.now() - at < 1500) requestAnimationFrame(look); else done() }
          requestAnimationFrame(look)
        })
        return { from, to: window.scrollY, positions: seen.size }
      })
      expect(smooth.from, `${where}: scrolled down by the wheel`).toBeGreaterThan(1000)
      expect(smooth.to, `${where}: the smooth scroll ends at 300`).toBe(300)
      await page.waitForTimeout(400)
      const seen = await page.evaluate(() => {
        const w = window as unknown as { headerFrames: string[]; headerCovered: string[] }
        return { frames: [...new Set(w.headerFrames)], covered: [...new Set(w.headerCovered)].slice(0, 5) }
      })
      expect.soft(seen.frames, `${where}: the header's box in every frame`).toHaveLength(1)
      expect.soft(seen.covered, `${where}: drawn over the header`).toEqual([])
    }
    await context.close()
  }
})

test('on a phone the Learner button navigates in place', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 390, height: 844 }, hasTouch: true,
    isMobile: true })
  const page = await context.newPage()
  await page.goto('/biz/takers/')
  await page.getByTestId('action-band').locator('[data-signup="taker"]').click()
  await expect(page).toHaveURL(/\/taker\//)
  await context.close()
})

test('a legal page shows the published text from the public template, or says it is not published (B9)', async ({
  page,
}) => {
  await page.goto('/biz/zh/legal/privacy/')
  const body = page.locator('[data-legal-body]')
  await expect(body).not.toHaveAttribute('aria-busy', 'true')
  // The e2e setup publishes the texts (Q7b): the text shows, in Chinese with the Japanese text governing.
  if (await body.getByText('尚未发布').count() === 0) {
    await expect(body.locator('p, li, h2').first()).toBeVisible()
    await expect(page.locator('[data-legal-governing]')).toBeVisible()
    await expect(page.locator('[data-legal-meta]')).toContainText('版本')
    expect(await body.locator('script, iframe, img').count()).toBe(0)
  }
})

for (const appearance of ['light', 'dark'] as const) {
  test(`the business site passes axe (${appearance})`, async ({ page }) => {
    await setAppearance(page, appearance)
    for (const width of [390, 1366]) {
      await page.setViewportSize({ width, height: 900 })
      for (const path of ['/biz/', '/biz/ja/pricing/', '/biz/zh/sponsors/', '/biz/practices/', '/biz/ja/maps/', '/biz/contact/', '/biz/zh/cases/',
        '/biz/takers/', '/biz/ja/partners/', '/biz/zh/legal/terms/']) {
        await page.goto(path)
        await expect(page.locator('h1')).toBeVisible()
        if (width < 1200) {
          await page.locator('[data-menu-toggle]').click()
          await expect(page.locator('[data-menu]')).toBeVisible()
        }
        await expectAccessible(page, `biz ${path} ${width}px (${appearance})`)
      }
    }
  })
}
