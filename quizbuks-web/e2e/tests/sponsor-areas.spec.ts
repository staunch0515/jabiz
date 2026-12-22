import { readFileSync } from 'node:fs'
import { expect, expectAccessible, openArea, prepareQuizbuks, signIn, signOutSponsor, test } from './support'
import { approvedSponsor } from './wallet'

/*
 * F-F3 (docs/quizbuks/plans/impl/F-F3.md; Q119a, docs/quizbuks/plans/Q119-sponsor-pages.md section 2.1): the Sponsor
 * app's six areas in the top row and the pages under the Sponsor's name. Every old address of the one list
 * (`sponsor/src/shell/legacy-paths.json`, the same list the unit test reads) leads to its new place, with its query
 * where the entry keeps it; the phone's bottom menu and drawer, "+ New" and the name's menu work; the sponsored
 * benefits are not under the name without a benefit role.
 */

interface LegacyRule {
  from: string
  example: string
  expect: string
}

const LEGACY: LegacyRule[] = JSON.parse(readFileSync(new URL('../../sponsor/src/shell/legacy-paths.json',
  import.meta.url), 'utf8'))

test.beforeAll(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('every old address of the Sponsor app leads to its new place', async ({ page, request }) => {
  test.setTimeout(180_000)
  expect(LEGACY.length).toBeGreaterThan(10)
  const sponsor = await approvedSponsor(request)
  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).toHaveURL(/\/sponsor\/home$/)
  for (const rule of LEGACY) {
    await page.goto(`/sponsor${rule.example}`)
    // Q119g: the application's page leads an approved Sponsor (this one) on to the public page (S33).
    const expected = rule.expect === '/company/basics' ? '/company/page' : rule.expect
    await expect(page, rule.example).toHaveURL(new URL(`/sponsor${expected}`, page.url()).href)
  }
})

test('the top row of areas, the name\'s menu, the bottom menu and drawer on a phone, and "+ New"', async ({ page, request }) => {
  test.setTimeout(120_000)
  const sponsor = await approvedSponsor(request)
  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).toHaveURL(/\/sponsor\/home$/)
  // The six areas of the top row.
  for (const area of ['home', 'quizzes', 'publications', 'skills', 'scholars', 'money']) {
    await expect(page.getByTestId(`menu-${area}`), area).toBeVisible()
  }
  // Board S6a: the skills area is 「技能与成就」 (Skills & achievements); only the Sponsor's own challenges went (Q125c).
  // At 1280 (below 1440, board SAI-h rule 2) the row has the short name, the phone's bottom menu's.
  await expect(page.getByTestId('menu-skills')).toHaveText(/^Skills/)
  // Board S6a (需求方 2026-12-14): 首页 first, 技能与成就 before 学者.
  await expect(page.getByTestId('menu-home')).toHaveText(/Home/)
  const order = await page.locator('[data-testid^="menu-"]').evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')))
  expect(order.filter((id) => ['menu-home', 'menu-quizzes', 'menu-publications', 'menu-skills', 'menu-scholars', 'menu-money'].includes(id!)))
    .toEqual(['menu-home', 'menu-quizzes', 'menu-publications', 'menu-skills', 'menu-scholars', 'menu-money'])
  await expectAccessible(page, 'sponsor top row')
  // A tab is an address of its own: opening it marks it current; a tab of several pages has its views.
  await openArea(page, 'money', 'bills')
  await expect(page).toHaveURL(/\/sponsor\/money\/bills$/)
  await expect(page.getByTestId('page-tab-bills')).toHaveAttribute('aria-current', 'page')
  // S1, board D0: the library is under the name.
  // Q119i (board S29): the library's kinds are chips on its page, each an address of its own.
  await openArea(page, 'company', 'library')
  // S8e: this Sponsor's library is empty, so the page has no chips; a kind is still an address of its own.
  await expect(page.getByTestId('assets-empty')).toBeVisible()
  await expect(page.getByTestId('assets-chip-row')).toHaveCount(0)
  await page.goto('/sponsor/company/library/text')
  await expect(page.getByTestId('assets-tab-content-text')).toBeVisible()

  // The name's menu: the Sponsor's own pages (no benefits without a role), then "Me".
  await page.getByTestId('avatar-menu-open').click()
  await expect(page.getByTestId('name-menu-page')).toBeVisible()
  await expect(page.getByTestId('name-menu-benefits')).toHaveCount(0)
  await expect(page.getByTestId('name-menu-challenges')).toHaveCount(0) // Q125c: S36 and S37 are taken down
  await expect(page.getByTestId('name-menu-inbox')).toHaveCount(0) // board S6a: not in the menu (需求方 2026-12-14)
  await expectAccessible(page, 'sponsor name menu')
  await page.getByTestId('name-menu-staff').click()
  await expect(page).toHaveURL(/\/sponsor\/company\/staff$/)
  // S30–S36 (P32b2): on a page under the name, the name pill is the current area as the boards draw it (ink outline, chip fill).
  await expect(page.getByTestId('avatar-menu-open')).toHaveAttribute('aria-current', 'page')
  await expect(page.getByTestId('avatar-menu-open')).toHaveClass(/\bbg-secondary\b/)
  await expect(page.getByTestId('avatar-menu-open')).not.toHaveClass(/\btext-primary\b/)
  // Q119g (S30–S35): the Sponsor's pages share one row of tabs (the benefits only with a benefit role); Q125c took
  // 挑战与成就 (S36, S37) away. No name-menu item leads to it either.
  const row = page.getByTestId('company').getByRole('navigation')
  await expect(row.getByRole('link')).toHaveText(['Public page', 'Sponsor profile', 'Staff', 'Mail server'])
  await expect(page.getByTestId('page-tab-staff')).toHaveAttribute('aria-current', 'page')

  // "+ New" from any page: a new quiz opens the quiz list's dialog.
  await page.getByTestId('global-create').click()
  await page.getByTestId('global-create-quiz').click()
  await expect(page).toHaveURL(/\/sponsor\/quizzes\?new=1$/)
  await expect(page.getByTestId('new-quiz-dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  // Importing a quiz from a file is S8's (the quiz list's head), not ＋新建's (board S6a, S-5).
  await page.goto('/sponsor/quizzes')
  const chooser = page.waitForEvent('filechooser')
  await page.getByTestId('quiz-import').click()
  await chooser

  // A phone: the bottom menu of the parameter's areas (the declared value) and the drawer with every area.
  await page.setViewportSize({ width: 360, height: 780 })
  for (const area of ['home', 'publications', 'scholars', 'money']) {
    await expect(page.getByTestId(`bottom-bar-${area}`), area).toBeVisible()
  }
  await page.getByTestId('bottom-bar-scholars').click()
  await expect(page).toHaveURL(/\/sponsor\/scholars\/prizes$/)
  await expect(page.getByTestId('bottom-bar-scholars')).toHaveAttribute('aria-current', 'page')
  await page.getByTestId('shell-drawer-open').click()
  await expect(page.getByTestId('shell-drawer').getByTestId('drawer-skills')).toBeVisible()
  await expectAccessible(page, 'sponsor drawer')
  await page.getByTestId('shell-drawer').getByTestId('drawer-company-profile').click()
  await expect(page).toHaveURL(/\/sponsor\/company$/)
  // Measured once the drawer has closed and the page settled (CI caught it mid-way, 9 px over, the drawer still open);
  // a page that stays too wide still fails.
  await expect(page.getByTestId('shell-drawer')).toBeHidden()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
    .toBeLessThanOrEqual(0)

  // The name's menu: the account, then signing out.
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.getByTestId('avatar-menu-open').click()
  await page.getByTestId('avatar-account').click()
  await expect(page).toHaveURL(/\/sponsor\/account$/)
  await signOutSponsor(page)
  await expect(page).toHaveURL(/\/sponsor\/login$/)
})

test('the home lists what needs the Sponsor and each item leads to the page that handles it (F-F3b)', async ({
  page, request }) => {
  test.setTimeout(120_000)
  const sponsor = await approvedSponsor(request)
  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).toHaveURL(/\/sponsor\/home$/)
  // A new approved Sponsor has nothing waiting for a person, but the public page is not published yet.
  const todo = page.getByTestId('todo')
  await expect(todo).toBeVisible()
  await expect(todo.getByTestId('todo-claimsToConfirm')).toHaveCount(0)
  const missing = todo.getByTestId('todo-profileMissing')
  // S-5: the count is the profile card's 「还差 N 项」 (all six items, not only the required ones).
  const left = Number(await missing.getAttribute('data-count'))
  expect(left).toBeGreaterThan(0)
  await missing.click()
  await expect(page).toHaveURL(/\/sponsor\/company$/)
  await expect(page.getByTestId('company-setup-count')).toHaveText(`${6 - left} / 6`)
  // The Takers' entry has no badge while no claim, digital prize or conversation waits.
  await expect(page.getByTestId('menu-scholars')).not.toContainText(/\d/)

  // P32a (the owner, 12-11: 「外观也照 S0–S38」): the boards' look, as the browser draws it, so it cannot drift back to
  // direction A's ink squares and serif. The green "+ New" pill, 40 high; the brand's mark; the title 800 in a sans;
  // a card's 16 px corners.
  await page.goto('/sponsor/company')
  await expect(page.getByTestId('global-create')).toBeVisible()
  await expect(page.locator('[data-slot="page-title"]')).toBeVisible()
  const look = await page.evaluate(() => {
    const style = (selector: string) => {
      const element = document.querySelector(selector)
      if (!element) return null
      const s = getComputedStyle(element)
      return { background: s.backgroundColor, radius: s.borderRadius, height: element.getBoundingClientRect().height,
        weight: s.fontWeight, font: s.fontFamily, page: getComputedStyle(document.body).backgroundColor }
    }
    return { create: style('[data-testid="global-create"]'), title: style('[data-slot="page-title"]'),
      mark: style('[data-testid="wordmark"] [data-testid="brand-mark"]'), card: style('main [data-slot="card"]') }
  })
  expect(look.create).toMatchObject({ background: 'rgb(15, 107, 92)', height: 40, page: 'rgb(250, 248, 244)' })
  expect(parseFloat(look.create!.radius)).toBeGreaterThanOrEqual(20)
  expect(look.mark).not.toBeNull()
  expect(look.title!.weight).toBe('800')
  expect(look.title!.font).not.toMatch(/QB Desk Latin Serif|Noto Serif|Songti|Mincho|Georgia/)
  if (look.card) expect(look.card.radius).toBe('16px')
})

test('the top bar stays still: no rubber band at the top or the bottom, as in the taker app', async ({
  page, request,
}) => {
  const sponsor = await approvedSponsor(request)
  await signIn(page, '/sponsor/', sponsor.email)
  const overscroll = (selector: string) => page.locator(selector).first()
    .evaluate(element => getComputedStyle(element).getPropertyValue('overscroll-behavior-y'))
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/sponsor/')
    await expect(page.locator('#root > *').first()).toBeAttached()
    expect(await overscroll('html'), `html at ${width}`).toBe('none')
    expect(await overscroll('body'), `body at ${width}`).toBe('none')
  }
})
