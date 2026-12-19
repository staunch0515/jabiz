import { expect, expectAccessible, prepareQuizbuks, signIn, takerArea, test, type TakerArea, openTakerArea, openTakerDrawerRow, openTakerSettings } from './support'
import { takerInJapan } from './wallet'

/*
 * The taker app's frame (F-F4, docs/quizbuks/plans/impl/F-F4.md sections 2, 3 and 7; Q113 §9.2 since Q113a-2): the
 * bottom menu of four icons and the floating scan button on a phone, "Me" in the avatar's drawer, the three columns on
 * a wide screen, every area without a sideways scroll at 360 px, every address the app had still a page of the right
 * area, and the redirects of `LEGACY_APP_PATHS`.
 */
// No service worker here (the app's install is install.spec's): its fetch of the shell is a request Playwright does not
// always see end, and then `networkidle` never comes (PR #819's run 46361219340 waited 7 minutes on the home).
test.use({ serviceWorkers: 'block' })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** The bottom menu's areas, in its order (Q113 §9.2). */
const BOTTOM: TakerArea[] = ['home', 'search', 'history', 'messages']

/** The width the page is wider than the screen by (zero or less when it fits). */
const overflow = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('a phone has the bottom menu of four icons, scanning floating, "Me" in the drawer, and every area fits 360 px', async ({
  page, request,
}) => {
  test.setTimeout(180_000)
  const me = await takerInJapan(request, 'Frame')
  await page.setViewportSize({ width: 360, height: 780 })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()

  const bar = page.getByRole('navigation', { name: 'App' })
  await expect(bar.getByRole('link')).toHaveCount(BOTTOM.length)
  await expect(page.getByTestId('side-rail')).toBeHidden()
  await expect(page.getByTestId('side-aside')).toBeHidden()
  await expect(page.getByTestId('bottom-bar-more')).toHaveCount(0)
  await expect(page.getByTestId('page-fab')).toBeVisible()

  for (const area of BOTTOM) {
    await expect(page.getByTestId(`bottom-bar-${area}`)).toBeVisible()
    await page.getByTestId(`bottom-bar-${area}`).click()
    await expect(page.getByTestId(`bottom-bar-${area}`)).toHaveAttribute('aria-current', 'page')
    // Q120a: a first-level page's name is its heading, for assistive technology on a phone (the home's head, ⑦).
    if (area !== 'home' && area !== 'search') await expect(page.locator('[data-slot="page-title"]').first()).toBeAttached()
    await page.waitForLoadState('networkidle')
    expect(await overflow(page), `${area} fits 360 px`).toBeLessThanOrEqual(0)
  }
  // Scanning from the floating button; "Me" from the drawer: pages under another, no entry of the menu marked.
  // Q121e ⑬: scanning is the whole screen, without the menu or a way back (back by the gesture).
  await openTakerArea(page, 'scan')
  await expect(page.getByTestId('scan-page')).toBeVisible()
  await expect(page.getByTestId('bottom-menu')).toHaveCount(0)
  await expect(page.getByTestId('header-back')).toHaveCount(0)
  expect(await overflow(page), 'scan fits 360 px').toBeLessThanOrEqual(0)
  await page.goBack()
  await openTakerArea(page, 'me')
  // T1 (⑮): the profile starts with its banner, no way back.
  await expect(page.getByTestId('profile')).toBeVisible()
  await expect(page.getByTestId('header-back')).toHaveCount(0)
  await expect(bar.locator('[aria-current="page"]')).toHaveCount(0)
  await page.waitForLoadState('networkidle')
  expect(await overflow(page), 'me fits 360 px').toBeLessThanOrEqual(0)
  // The pages of "Me" and the tabs too.
  for (const path of ['/taker/history/prizes', '/taker/scan/pass', '/taker/conversations', '/taker/account/blocks',
    '/taker/account/preferences', '/taker/account/id', '/taker/wallet']) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    expect(await overflow(page), `${path} fits 360 px`).toBeLessThanOrEqual(0)
  }
  await expectAccessible(page, 'app wallet at 360px')
})

test('a wide screen has the three columns: the left one, the page and the right one, and no bottom menu', async ({
  page, request,
}) => {
  test.setTimeout(180_000)
  const me = await takerInJapan(request, 'Column')
  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()

  const rail = page.getByTestId('side-rail')
  await expect(rail).toBeVisible()
  await expect(page.getByTestId('side-aside')).toBeVisible()
  await expect(page.getByTestId('bottom-menu')).toBeHidden()
  await expect(page.getByTestId('page-fab')).toBeHidden()
  // The left column, then the page beside it.
  const railBox = (await rail.boundingBox())!
  const homeBox = (await page.getByTestId('home').boundingBox())!
  expect(homeBox.x).toBeGreaterThanOrEqual(railBox.x + railBox.width)

  for (const area of [...BOTTOM, 'scan'] as const) {
    await page.getByTestId(`side-rail-${area}`).click()
    if (area !== 'scan') await expect(page.getByTestId(`side-rail-${area}`)).toHaveAttribute('aria-current', 'page')
    else await expect(page).toHaveURL(/\/taker\/scan$/)
  }
  // T5: the drawer ⑭ in the column, as it draws it: its header with the three numbers, its seven rows, its short rows
  // and signing out (no board draws the wide screen; ⑭ is what it carries).
  await page.goto('/taker/history')
  await expect(page.getByTestId('side-rail-head')).toBeVisible()
  // Board ⑭ (v289): two numbers at the top; the prizes to collect are a tag on their row, none here.
  await expect(page.getByTestId('side-rail-counts')).toHaveText(/^0 Kudos\s*0 achievements$/)
  await expect(page.getByTestId('side-rail-rows').getByRole('link'))
    .toHaveText(['Profile', 'Kudos', 'Prizes', 'Skills', 'Achievements', 'Share', 'Settings'])
  await expect(page.getByTestId('side-rail-more').getByRole('link')).toHaveText(['Become a Sponsor', 'Help'])
  await expect(page.getByTestId('side-rail-sign-out')).toHaveText('Sign out')
  const rows = [['me', /\/taker\/account$/], ['kudos', /\/taker\/wallet$/], ['prizes', /\/taker\/history\/prizes$/],
    ['skills', /\/taker\/maps$/], ['achievements', /\/taker\/account\/certificates$/], ['share', /\/taker\/referrals$/],
    ['settings', /\/taker\/settings$/]] as const
  for (const [row, path] of rows) {
    await page.getByTestId(`side-rail-row-${row}`).click()
    await expect(page).toHaveURL(path)
    await expect(page.getByTestId(`side-rail-row-${row}`)).toHaveAttribute('aria-current', 'page')
  }
  await expectAccessible(page, 'app left column')
})

/**
 * Every address the app had when F-F4 began, and the area that marks it (`OLD_ROUTES` in `frame/areas.ts`, with the
 * unit test that pins its areas). An id is a sample: the page for an id there is none of is the page's own "not found",
 * inside the frame. Pages outside the areas are a signed-in taker's redirect or public page.
 */
const OLD_ROUTES: [string, TakerArea | null][] = [
  ['/', 'home'], ['/?q=sample', 'home'], ['/p/sample', 'home'],
  // Q113a-2's new address.
  ['/search', 'search'], ['/search?q=sample', 'search'],
  ['/history', 'history'], ['/result/sample', 'history'],
  ['/scan', 'scan'], ['/redeem/sample', 'scan'], ['/pass/sample', 'scan'],
  ['/inbox', 'messages'], ['/inbox/message/sample', 'messages'], ['/inbox/broadcast/sample', 'messages'],
  ['/conversations', 'messages'], ['/conversations/sample', 'messages'],
  ['/account', 'me'], ['/account/profile', 'me'], ['/account/certificates', 'me'],
  ['/account/security', 'me'], ['/account/mail', 'me'], ['/account/preferences', 'me'], ['/account/id', 'me'],
  ['/account/delete', 'me'],
  ['/wallet', 'me'], ['/wallet/balance', 'me'], ['/wallet/rewards', 'me'], ['/wallet/history', 'me'],
  ['/wallet/kudos/PLATFORM', 'me'], ['/wallet/kudos/SPONSOR_CASH', 'me'], ['/wallet/kudos/OFFLINE_REDEEM', 'me'],
  ['/wallet/kudos/DIGITAL_PRIZE', 'me'], ['/wallet/payout', 'me'], ['/wallet/bank', 'me'],
  ['/referrals', 'me'], ['/referral/sample', 'me'], ['/my-sponsor', 'me'], ['/staff', 'me'], ['/staff/handled', 'me'],
  // Q113 (2026-11-29): signed in, the help, About and the texts are rows of the settings, in the app's frame.
  ['/help', 'me'], ['/about', 'me'], ['/legal/terms', 'me'], ['/legal/privacy', 'me'], ['/legal/contest-rules', 'me'],
  ['/verify/sample', null], ['/u/sample', null], ['/s/sample', null],
  // F-F4b's new addresses.
  ['/history/prizes', 'history'], ['/scan/pass', 'scan'], ['/account/blocks', 'me'],
  // Q113d-1's tabs.
  ['/history/unfinished', 'history'], ['/inbox/rewards', 'messages'],
  // My page's tabs, before T1 made it the profile (⑮).
  ['/account?tab=answered', 'history'], ['/account?tab=kudos', 'me'], ['/account?tab=certificates', 'me'],
  ['/account?tab=maps', 'me'], ['/account?tab=referrals', 'me'],
]

/** The addresses of `OLD_ROUTES` that `LEGACY_APP_PATHS` sends to another page, and where (T1, boards ⑮ ⑯). */
const MOVED: Record<string, string> = {
  '/wallet/balance': '/wallet', '/wallet/rewards': '/wallet', '/wallet/history': '/wallet',
  '/account?tab=answered': '/history', '/account?tab=kudos': '/wallet', '/account?tab=certificates': '/account/certificates',
  '/account?tab=maps': '/maps', '/account?tab=referrals': '/referrals',
}

test('the left column scrolls on its own when the window is shorter, so its foot is always reached (T5)', async ({
  page, request,
}) => {
  const me = await takerInJapan(request, 'Rail scroll')
  await page.setViewportSize({ width: 1440, height: 800 })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  for (const height of [800, 560]) {
    await page.setViewportSize({ width: 1440, height })
    const rail = page.getByTestId('side-rail')
    // The column is the window's height and scrolls by itself; the page under it stays where it is.
    await expect.poll(() => rail.evaluate((nav) => nav.scrollHeight > nav.clientHeight), String(height)).toBe(true)
    expect((await rail.boundingBox())!.height).toBeCloseTo(height, 0)
    const pageTop = await page.evaluate(() => window.scrollY)
    await rail.hover()
    await page.mouse.wheel(0, 2000)
    await expect.poll(() => rail.evaluate((nav) => nav.scrollTop + nav.clientHeight >= nav.scrollHeight - 1),
      String(height)).toBe(true)
    expect(await page.evaluate(() => window.scrollY)).toBe(pageTop)
    for (const id of ['side-rail-more', 'side-rail-become-sponsor', 'side-rail-help', 'side-rail-sign-out']) {
      await expect(page.getByTestId(id), `${id} at ${height}`).toBeInViewport()
    }
    await rail.evaluate((nav) => { nav.scrollTop = 0 })
  }
})

test('every address the app had is still a page, in the area that marks it', async ({ page, request }) => {
  test.setTimeout(420_000)
  const me = await takerInJapan(request, 'Routes')
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  for (const [path, area] of OLD_ROUTES) {
    await page.goto(`/taker${path}`)
    // An address `LEGACY_APP_PATHS` moved leads to its page now (T1: the wallet's parts and My page's tabs).
    const now = MOVED[path] ?? path
    await expect(page, path).toHaveURL(new RegExp(`/taker${now.replace(/[?/]/g, (c) => `\\${c}`)}$`))
    if (path === '/scan') {
      // Q121e ⑬: the scanner is the whole screen, no menu.
      await expect(page.getByTestId('scan-page'), path).toBeVisible()
      await expect(page.getByTestId('bottom-menu'), path).toHaveCount(0)
    } else if (path === '/redeem/sample') {
      // ⑩ (v202): collecting at the counter is drawn with no bottom menu.
      await expect(page.getByTestId('bottom-menu'), path).toBeHidden()
    } else if (area === 'scan' || area === 'me' || path === '/s/sample') {
      // Reached from the floating button and the drawer: the bottom menu is there (the bar: its wrapper has no size of
      // its own), no entry of it marked. A Sponsor's page too: signed in, it is a page of the app's frame (Q114 C14).
      await expect(page.locator('[data-slot="bottom-bar"]'), path).toBeVisible()
      await expect(page.locator('[data-slot="bottom-bar"] [aria-current="page"]'), path).toHaveCount(0)
    } else if (path === '/conversations/sample' || path === '/result/sample') {
      // T4c ㉒: the thread with a Sponsor is drawn with no bottom menu, the box to write in at the bottom. ③ ③b ③c
      // (board check 2026-12-08): a result's foot is the bottom of the screen, no menu under it.
      await expect(page.getByTestId('bottom-menu'), path).toBeHidden()
    } else if (area) await expect(takerArea(page, area), path).toHaveAttribute('aria-current', 'page')
    else await expect(page.getByTestId('bottom-menu'), path).toHaveCount(0)
    // The session's refresh on loading a page is let finish before the next address: a public page shows at once,
    // and leaving it mid-refresh (the server rotated the token, the page never kept it) twice in a row signs out.
    await page.waitForLoadState('networkidle')
  }
})

test('signed in, the help, About and the texts are pages of the frame, each with its own first row', async ({ page, request }) => {
  const me = await takerInJapan(request, 'Help frame')
  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  for (const [path, ready, title] of [['/help', 'help', 'Help'], ['/about', 'about-version', 'About the app'],
    ['/legal/terms', 'legal-text', 'Terms of use']] as const) {
    await page.goto(`/taker${path}`)
    await expect(page.getByTestId(ready), path).toBeVisible()
    // The three columns: the left menu of a wide screen, the page under its head, no band of its own.
    await expect(page.locator('[data-slot="x-frame"]'), path).toBeVisible()
    await expect(page.getByTestId('public-header'), path).toHaveCount(0)
    // The help, About and the texts start with their own first row (boards ㊲ ㊳ Q122b, ㊺ Q122c): no bar with a way back.
    await expect(page.getByTestId('header-back'), path).toHaveCount(0)
    await expect(page.locator('[data-slot="page-title"]'), path).toHaveText(title)
    // Signed in, no page ends with the row of text links (boards ㊲ ㊳ ㊺, Q122b2 and Q122e).
    await expect(page.getByTestId('footer-rows'), path).toHaveCount(0)
    await page.waitForLoadState('networkidle')
  }
})

test('About leads to the open-source licences the build carries, each with its own text (boards ㊳b ㊳c)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/taker/about')
  await page.getByTestId('about-row-licenses').click()
  await expect(page).toHaveURL(/\/taker\/about\/licenses$/)
  await expect(page.getByTestId('oss-db-ip')).toHaveAttribute('href', 'https://db-ip.com')
  // The list is what the bundle holds: React is in it, with its version and licence.
  const react = page.getByTestId('oss-package').filter({ hasText: /^react\d/ })
  await expect(react).toContainText('MIT')
  await expect(page.getByTestId('oss-software-title')).toHaveText(/^Software · \d+$/)
  await react.click()
  await expect(page.locator('[data-slot="page-title"]')).toHaveText('react')
  await expect(page.getByTestId('oss-text')).toContainText('MIT License')
  await expect(page.getByTestId('oss-text')).toHaveAttribute('lang', 'en')
})

test('an address that changed leads to its page now', async ({ page, request }) => {
  const me = await takerInJapan(request, 'Legacy')
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  // LEGACY_APP_PATHS: the stores' address of a deletion without the app, and the account's old section.
  await page.goto('/taker/delete-account')
  await expect(page).toHaveURL(/\/taker\/auth\/account-deletion$/)
  // The details for matching are part of the profile now (Q121f, board ㉗b): both their old addresses lead to it, a page
  // with its title row and no bar back (Q120a).
  for (const old of ['/taker/account?section=details', '/taker/account/details']) {
    await page.goto(old)
    await expect(page, old).toHaveURL(/\/taker\/account\/profile$/)
    await expect(page.getByTestId('profile-details'), old).toBeVisible()
    await expect(page.getByTestId('header-back'), old).toHaveCount(0)
  }
})

test('the profile\'s four numbers are one row; Kudos is the drawer\'s, its page the board\'s (T1, ⑮ ⑯)', async ({ page, request }) => {
  const me = await takerInJapan(request, 'Soon')
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await openTakerArea(page, 'me')
  // ⑮: answered, passed, skills lit, achievements in one row, none on a second line.
  const numbers = page.getByTestId('profile-numbers').locator('a')
  await expect(numbers).toHaveCount(4)
  const tops = await numbers.evaluateAll((links) => links.map((link) => Math.round(link.getBoundingClientRect().top)))
  expect(new Set(tops).size).toBe(1)
  await openTakerDrawerRow(page, 'kudos', '/wallet')
  await expect(page).toHaveURL(/\/taker\/wallet$/)
  await expect(page.getByTestId('wallet-total')).toBeVisible()
  // ⑯: what cannot be paid out yet is not a button; how you are paid leads to setting it up while payouts are open,
  // and is not there at all while they are closed (E-2), whichever the suite has now.
  await expect(page.getByTestId('wallet-hint')).toBeVisible()
  const open = await page.getByTestId('wallet-hint').getAttribute('data-open')
  await expect(page.getByTestId('wallet-method')).toHaveCount(open === 'true' ? 1 : 0)
})

test('the old menu is gone, and each of its entries has a place', async ({ page, request }) => {
  const me = await takerInJapan(request, 'Menu')
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await expect(page.getByTestId('home')).toBeVisible()
  await expect(page.getByTestId('app-menu')).toHaveCount(0)
  // Scanning: the floating button. Referrals: the drawer's "share" (T1). Appearance: its own row in the settings (㉖+). Signing out: the
  // drawer, and the bottom of the settings.
  await openTakerDrawerRow(page, 'share', '/referrals')
  await expect(page).toHaveURL(/\/taker\/referrals$/)
  await openTakerSettings(page)
  await page.getByTestId('account-menu-appearance').click()
  await page.getByTestId('appearance-dark').click()
  await expect(page.getByTestId('appearance-dark')).toHaveAttribute('data-state', 'checked')
  await page.getByTestId('appearance-light').click()
  await openTakerSettings(page)
  await page.getByTestId('sign-out').click()
  await expect(page).toHaveURL(/\/login$/)
})
