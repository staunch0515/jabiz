import type { Page } from '@playwright/test'
import { expect, openTakerArea, prepareQuizbuks, signIn, test, type TakerArea } from './support'
import { approvedSponsor, takerInJapan } from './wallet'

/*
 * The page is as wide whether it scrolls or not (the requester, 2026-12-20: going from 等你处理 to another top-bar item
 * moved the whole top bar sideways, as one page had a scrollbar and the other none). Every top-bar item and tab of
 * the Sponsor app, the taker app's areas and /biz/'s pages keep the head and the content's left edge where they are;
 * a dialog or menu opening does not move the page behind it; a full-screen view has no gutter at its right.
 *
 * Headless Chromium hides scrollbars (Playwright passes --hide-scrollbars), which hides this: here the browser draws
 * classic scrollbars, as Windows and a Mac with a mouse do. The place is kept only where a scrollbar takes room
 * (`html[data-scrollbars="classic"]`): with hidden scrollbars Chromium would otherwise keep 15 px of nothing at the right
 * of every page, as it did in the other specs' run on Linux (#1186, reverted by #1192); the last test checks that.
 */
test.use({
  launchOptions: {
    ...(process.env.E2E_CHROMIUM ? { executablePath: process.env.E2E_CHROMIUM } : {}),
    ignoreDefaultArgs: ['--hide-scrollbars'],
  },
  viewport: { width: 1280, height: 800 },
})

interface Place {
  head: { x: number; y: number; width: number; height: number }
  left: number
  /**
   * The width kept at the right of the page, whether it scrolls or not (the window's width less the body's; Chromium's
   * clientWidth counts no kept gutter of a page that fits).
   */
  gutter: number
  /** <html> is marked for classic scrollbars. */
  classic: boolean
  scrolls: boolean
}

/** Where the head and the content's left edge are, and whether the page is longer than the window. */
async function placeOf(page: Page, head: string, content: string): Promise<Place> {
  await page.waitForLoadState('networkidle')
  return page.evaluate(([headSelector, contentSelector]) => {
    const round = (n: number) => Math.round(n * 10) / 10
    const box = document.querySelector(headSelector)!.getBoundingClientRect()
    const main = document.querySelector(contentSelector)!.getBoundingClientRect()
    const root = document.documentElement
    return {
      head: { x: round(box.x), y: round(box.y), width: round(box.width), height: round(box.height) },
      left: round(main.left),
      gutter: round(window.innerWidth - document.body.getBoundingClientRect().width),
      classic: root.dataset.scrollbars === 'classic',
      scrolls: root.scrollHeight > root.clientHeight,
    }
  }, [head, content] as const)
}

/** The head and content stay put across all the places, pages that scroll and pages that fit. */
function expectAllSame(places: { name: string; place: Place }[]) {
  const [first] = places
  for (const { name, place } of places) {
    expect(place.head, `${name}: the head`).toEqual(first.place.head)
    expect(place.left, `${name}: the content's left edge`).toBe(first.place.left)
    expect(place.classic, `${name}: classic scrollbars marked`).toBe(true)
    // The same room kept at the right on every page, a scrollbar's.
    expect(place.gutter, `${name}: the place kept at the right`).toBe(first.place.gutter)
  }
  expect(first.place.gutter, 'classic scrollbars take room').toBeGreaterThan(0)
}

test.beforeAll(async ({ request }) => {
  await prepareQuizbuks(request)
})

const SPONSOR_HEAD = '[data-slot="sponsor-header"]'
const SPONSOR_MAIN = 'main'

test('Sponsor: every top-bar item and tab, the prize filters, a menu and a dialog keep the top bar still', async ({ page, request }) => {
  test.setTimeout(240_000)
  const sponsor = await approvedSponsor(request)
  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).toHaveURL(/\/sponsor\/home$/)
  const places: { name: string; place: Place }[] = []
  const visit = async (name: string) => places.push({ name, place: await placeOf(page, SPONSOR_HEAD, SPONSOR_MAIN) })
  for (const area of ['home', 'quizzes', 'publications', 'skills', 'scholars', 'money']) {
    await page.getByTestId(`menu-${area}`).click()
    await visit(`menu ${area}`)
    // Every tab of the area, from the one before.
    const tabs = await page.locator('[data-testid^="page-tab-"]:visible').evaluateAll((els) =>
      els.map((el) => el.getAttribute('data-testid')!))
    for (const tab of tabs) {
      await page.getByTestId(tab).first().click()
      await visit(`${area} → ${tab}`)
    }
  }
  // The prize filters (等你处理 · 现金待付 · 电子待发 · 有争议), each an address of its own.
  for (const filter of ['waiting', 'cash', 'digital', 'disputes']) {
    await page.goto(`/sponsor/scholars/prizes?filter=${filter}`)
    await visit(`prizes ${filter}`)
  }
  // The pages under the Sponsor's name.
  for (const path of ['/company/page', '/company/profile', '/company/staff', '/company/mail-server', '/account']) {
    await page.goto(`/sponsor${path}`)
    await visit(path)
  }
  expectAllSame(places)
  expect(places.some(({ place }) => place.scrolls), 'some page is longer than the window').toBe(true)
  expect(places.some(({ place }) => !place.scrolls), 'some page fits in the window').toBe(true)

  // A menu and a dialog opening over a long page and a short one: the page behind does not move.
  for (const path of ['/home', '/company/mail-server']) {
    await page.goto(`/sponsor${path}`)
    const before = await placeOf(page, SPONSOR_HEAD, SPONSOR_MAIN)
    await page.getByTestId('global-create').click()
    await expect(page.getByTestId('global-create-quiz')).toBeVisible()
    const menu = await placeOf(page, SPONSOR_HEAD, SPONSOR_MAIN)
    expect(menu.head, `${path}: the "+ New" menu open`).toEqual(before.head)
    expect(menu.left, `${path}: the "+ New" menu open`).toBe(before.left)
    await page.getByTestId('global-create-quiz').click()
    await expect(page.getByTestId('new-quiz-dialog')).toBeVisible()
    const open = await placeOf(page, SPONSOR_HEAD, SPONSOR_MAIN)
    expect(open.head, `${path}: the dialog open`).toEqual(before.head)
    expect(open.left, `${path}: the dialog open`).toBe(before.left)
    // The dialog's overlay covers the window to its right edge (no strip of the page beside it).
    const overlay = await page.locator('[data-slot="dialog-overlay"]').boundingBox()
    expect(overlay?.width, `${path}: the overlay's width`).toBe(1280)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('new-quiz-dialog')).toBeHidden()
    const closed = await placeOf(page, SPONSOR_HEAD, SPONSOR_MAIN)
    expect(closed.head, `${path}: closed again`).toEqual(before.head)
    expect(closed.left, `${path}: closed again`).toBe(before.left)
  }
})

test('taker app: every area keeps the columns still; the scan view is edge to edge', async ({ page, request }) => {
  test.setTimeout(180_000)
  const me = await takerInJapan(request, 'Gutter')
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  const places: { name: string; place: Place }[] = []
  for (const area of ['home', 'search', 'history', 'messages', 'me', 'home'] as TakerArea[]) {
    await openTakerArea(page, area)
    places.push({ name: area, place: await placeOf(page, '[data-testid="side-rail"]', 'main') })
  }
  expectAllSame(places)
  await openTakerArea(page, 'scan')
  const scan = page.locator('[data-edge-to-edge]')
  await expect(scan).toBeVisible()
  expect((await scan.boundingBox())?.width, 'the scan view reaches the right edge').toBe(1280)
})

test('/biz/: the head stays still from page to page', async ({ page }) => {
  test.setTimeout(120_000)
  const places: { name: string; place: Place }[] = []
  for (const path of ['/biz/zh/', '/biz/zh/sponsors/', '/biz/zh/cases/', '/biz/zh/pricing/', '/biz/zh/legal/terms/',
    '/biz/zh/nothing-here']) {
    await page.goto(path)
    places.push({ name: path, place: await placeOf(page, '[data-testid="site-header"]', 'main') })
  }
  expectAllSame(places)
})

test('with hidden scrollbars (Playwright\'s default, the other specs\' run) no place is kept', async ({ playwright, baseURL }) => {
  // This file draws scrollbars; a browser of its own with Playwright's defaults hides them, as every other spec does
  // (the file's launch options are merged into this launch too, so their ignoreDefaultArgs is undone here).
  const browser = await playwright.chromium.launch({
    ...(process.env.E2E_CHROMIUM ? { executablePath: process.env.E2E_CHROMIUM } : {}),
    ignoreDefaultArgs: [],
  })
  try {
    const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 800 } })
    for (const path of ['/biz/zh/', '/taker/', '/sponsor/']) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      const kept = await page.evaluate(() => ({
        classic: document.documentElement.dataset.scrollbars === 'classic',
        gutter: Math.round(window.innerWidth - document.body.getBoundingClientRect().width),
      }))
      expect(kept, `${path} with hidden scrollbars: the page is as wide as the window`).toEqual({ classic: false, gutter: 0 })
    }
  } finally {
    await browser.close()
  }
})
