import type { Page } from '@playwright/test'
import { PNG, POLICY, upload } from './content'
import { fund, taker, untilLive } from './play'
import { approvedSponsor, livePublication } from './publishing'
import { expect, expectAccessible, prepareQuizbuks, run, signIn, test } from './support'
import { earnReward, takerInJapan } from './wallet'

/*
 * The taker app measured against the timeline's layout (docs/quizbuks/plans/Q113-taker-ui-tone.md section 9, as measured
 * on x.com; the plan's section 3 items 2 and 3). Each phase of Q113 adds the rows of its own pages; Q113a-1 the heads,
 * the tabs and the scrolling (sections 9.1 and 9.1a); Q113a-2 the navigation; Q113b-1 the home's post (9.1 "条目");
 * Q113b-2 the quiz's page (9.1 "详情页"); Q113f the entry pages
 * (section 9.4): no card, the brand's name and mark, a column of pills 46 px high, fields 48 px high with the label
 * above the box (board ㉞, Q122b; §9.4 had 62 px with the label inside), on a phone a column 24 px in from its sides
 * with the name and the mark at its left (board ㉞, `compactPhone`, 17zz58; §9.4 had 38 px and the name centred) and on a
 * wide screen 384 px wide, 36 px in, the name at 64 px and the mark large beside it.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** A CSS value of an element, by the computed style. */
const style = (page: Page, selector: string, property: string) =>
  page.locator(selector).first().evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property)

/** The sign-in page at a size, in English (the providers first, then the address and its "Continue", Q113f-2). */
async function signInPage(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.goto('/taker/login')
  await expect(page.getByTestId('continue-email')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

test('the entry pages on a phone: the name and the mark at the top left, a column of pills 20 px in (board ㉞2)', async ({ page }) => {
  await signInPage(page, 390, 844)
  await expect(page.locator('[data-slot="entry-layout"]')).toHaveAttribute('data-look', 'open')
  await expect(page.locator('[data-slot="card"]')).toHaveCount(0)

  // Board ㉞ (compactPhone): the column up to 27rem; ㉞2 (v298): its content 20 px in, so that the page fits one screen.
  await expect(page.locator('[data-slot="entry-form"]')).toHaveAttribute('data-compact', '')
  const column = (await page.locator('[data-slot="entry-form"]').boundingBox())!
  expect(column.width, 'the column is at most 432 px wide').toBeLessThanOrEqual(432)
  expect(await style(page, '[data-slot="entry-form"]', 'padding-left')).toBe('20px')
  expect(await style(page, '[data-slot="entry-form"]', 'padding-right')).toBe('20px')
  // The name and the mark at the column's left, not centred.
  expect(await style(page, '[data-slot="entry-brand-row"]', 'justify-content')).toBe('flex-start')
  const brandRow = (await page.locator('[data-slot="entry-brand-row"] > *').first().boundingBox())!
  expect(brandRow.x, 'the mark at the left of the content').toBeCloseTo(column.x + 20, 0)

  // ㉞2: the name at 17 px / 800 with the 28 px mark beside it, the appearance and the language at the row's right;
  // the large mark is a wide screen's.
  expect(await style(page, '[data-slot="entry-brand"]', 'font-size')).toBe('17px')
  expect(await style(page, '[data-slot="entry-brand"]', 'font-weight')).toBe('800')
  await expect(page.locator('[data-slot="entry-brand-row"] [data-slot="entry-controls"]')).toBeVisible()
  await expect(page.locator('[data-slot="entry-form"] [data-testid="brand-mark"]')).toBeVisible()
  await expect(page.locator('[data-slot="entry-mark"]')).toBeHidden()

  // Every full-width button is a pill 44 px high across the column's content (㉞2).
  const pills = page.locator('[data-slot="entry-form"] [data-slot="button"].w-full')
  expect(await pills.count()).toBeGreaterThan(0)
  for (const pill of await pills.all()) {
    if (!(await pill.isVisible())) continue
    const box = (await pill.boundingBox())!
    expect(box.height, 'a pill is 44 px high').toBeCloseTo(44, 0)
    expect(box.width, 'a pill spans the column').toBeCloseTo(column.width - 2 * 20, 0)
    expect(await pill.evaluate((b) => b.scrollWidth <= b.clientWidth), `"${await pill.textContent()}" fits its pill`).toBe(true)
    expect(parseFloat(await pill.evaluate((b) => getComputedStyle(b).borderTopLeftRadius)), 'round ends')
      .toBeGreaterThanOrEqual(box.height / 2)
  }
  // The address: 44 px high (㉞2), corners of 6 px, its label above the box (board ㉞, Q122b: `fieldLabels="above"`,
  // which replaced §9.4's 62 px box with the label inside).
  const field = page.getByTestId('continue-email')
  expect((await field.boundingBox())!.height).toBeCloseTo(44, 0)
  expect(await field.evaluate((input) => getComputedStyle(input).borderTopLeftRadius)).toBe('6px')
  await expect(field).toHaveAccessibleName('Email')
  const label = page.locator('[data-slot="entry-field"][data-labels="above"]').filter({ has: field }).locator('label')
  await expect(label).toBeVisible()
  expect((await label.boundingBox())!.y + (await label.boundingBox())!.height, 'the label is above the box')
    .toBeLessThanOrEqual((await field.boundingBox())!.y)

  // Nothing wider than the smallest phone the spec names.
  await page.setViewportSize({ width: 360, height: 780 })
  for (const pill of await pills.all()) {
    if (await pill.isVisible()) {
      expect(await pill.evaluate((b) => b.scrollWidth <= b.clientWidth), `"${await pill.textContent()}" fits at 360 px`).toBe(true)
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
    .toBeLessThanOrEqual(0)
})

// Board ㉞w (v286, 方案甲; the requester 2026-12-19) replaces Q113 §9.4's wide entry page (a column 384 px wide 36 px in,
// the name at 64 px, the mark large beside it): a bar with the small mark and the name, one column in the middle.
test('the entry pages on a wide screen: a bar with the small mark and the name, one column 400 px wide in the middle (board ㉞w)', async ({ page }) => {
  await signInPage(page, 1280, 900)
  const column = (await page.locator('[data-slot="entry-form"]').boundingBox())!
  expect(column.width, 'the column is 400 px wide').toBeCloseTo(400, 0)
  expect(column.x + column.width / 2, 'the column is in the middle').toBeCloseTo(640, 0)
  expect(await style(page, '[data-slot="entry-brand"]', 'font-size')).toBe('17px')
  expect(await style(page, '[data-slot="entry-brand"]', 'font-weight')).toBe('800')
  // No large mark beside the column; the small one (32 px) in the bar, 40 px in.
  await expect(page.locator('[data-slot="entry-mark"]')).toBeHidden()
  const mark = page.locator('[data-slot="entry-brand-row"] [data-testid="brand-mark"]')
  await expect(mark).toBeVisible()
  const box = (await mark.boundingBox())!
  expect(box.width).toBeCloseTo(32, 0)
  expect(box.x).toBeCloseTo(40, 0)
  for (const pill of await page.locator('[data-slot="entry-form"] [data-slot="button"].w-full').all()) {
    if (!await pill.isVisible()) continue
    // The passkey button has two lines on a wide screen (㉞w): 56 px.
    const expected = await pill.getAttribute('data-testid') === 'login-passkey'
      && await page.locator('[data-qb="passkey-sub"]').count() ? 56 : 46
    expect((await pill.boundingBox())!.height).toBeCloseTo(expected, 0)
  }
  // The footer's links in small grey type.
  expect(await style(page, '[data-slot="entry-footer"]', 'font-size')).toBe('11px')
})

/** The translation of an element on the y axis (its computed transform's last number), once its transition ended. */
const shiftOf = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).m42)

/**
 * Makes the page long, as a full history is: 3000 px more of the page's own column, the one its head sticks in (a
 * sticky head stays only within its column, so a longer <body> would take it away with a short column).
 */
const lengthen = (page: Page) => page.locator('[data-slot="x-head"]').first().evaluate((head) => {
  const more = document.createElement('div')
  more.style.height = '3000px'
  head.parentElement!.append(more)
})

/** The bottom menu's opacity. */
const barOpacity = (page: Page) =>
  page.locator('[data-slot="bottom-bar"]').evaluate((bar) => Number(getComputedStyle(bar).opacity))

test.describe('the heads and the tabs (Q113 §9.1)', () => {
  test('a first-level page, a page under another and the home on a phone', async ({ page, request }) => {
    const me = await takerInJapan(request, 'Heads')
    await page.setViewportSize({ width: 390, height: 844 })
    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()

    // The home: a head of 53 px, the avatar of 36 px (⑦e, v290) 16 px in, the mark and the product's name in the middle.
    const home = (await page.getByTestId('header').boundingBox())!
    expect(home.height, 'the head is 53 px and its border').toBeCloseTo(54, 0)
    const avatar = (await page.getByTestId('head-avatar').boundingBox())!
    expect(avatar.width).toBeCloseTo(36, 0)
    expect(avatar.x, 'the avatar is 16 px in').toBeCloseTo(16, 0)
    const mark = (await page.getByTestId('head-mark').locator('svg').boundingBox())!
    const name = (await page.getByTestId('head-brand').boundingBox())!
    expect(name.x, 'the name is beside the mark').toBeGreaterThan(mark.x + mark.width)
    expect(Math.abs((mark.x + name.x + name.width) / 2 - 390 / 2), 'the mark and the name are in the middle')
      .toBeLessThanOrEqual(1)

    // A first-level page with tabs (Q120a, ⑥ and ⑦ "'已答'等页面的顶部与首页相同"): the home's head, the same avatar
    // and the mark in the same place, the page's name for assistive technology only; then the tabs of 53 px.
    await page.goto('/taker/history')
    const head = page.getByTestId('area-header')
    await expect(head.locator('[data-head="top-home"]')).toBeVisible()
    expect((await head.boundingBox())!.height, 'two rows of 53 px and the border').toBeCloseTo(107, 0)
    const topAvatar = (await head.getByTestId('head-avatar').boundingBox())!
    expect(topAvatar.width).toBeCloseTo(avatar.width, 0)
    expect(topAvatar.x, 'the avatar where the home has it').toBeCloseTo(avatar.x, 0)
    // ⑦e (v289): the page's name in the middle, 18 px bold, one line; only the home has the mark.
    await expect(head.getByTestId('head-mark')).toHaveCount(0)
    const topTitle = head.locator('[data-slot="page-title"]')
    await expect(topTitle).toHaveText(/^(已答|回答済み|Answered)$/)
    await expect(topTitle).toHaveCSS('font-size', '18px')
    await expect(topTitle).toHaveCSS('white-space', 'nowrap')
    const titleBox = (await topTitle.boundingBox())!
    expect(titleBox.x + titleBox.width / 2, 'in the middle, where the home has its mark and name')
      .toBeCloseTo(390 / 2, 0)
    const tab = page.locator('[data-slot="page-tab"][aria-current="page"]').first()
    expect((await tab.boundingBox())!.height).toBeCloseTo(53, 0)
    const bar = (await page.locator('[data-slot="page-tab-indicator"]').boundingBox())!
    expect(bar.height, 'the bar is 4 px').toBeCloseTo(4, 0)
    const words = (await tab.locator('[data-slot="page-tab-label"]').boundingBox())!
    expect(bar.width, 'as wide as the words, 56 px at least').toBeCloseTo(Math.max(56, words.width), 0)

    // A page under the settings (Q121f, board ㉗; Q120a): no bar, its title row at the top instead, ← at its left in
    // the avatar's slot (⑦e2, v292).
    await page.goto('/taker/account/profile')
    await expect(page.getByTestId('page-lead')).toBeVisible()
    const leadBack = (await page.getByTestId('lead-back').boundingBox())!
    expect(leadBack.width).toBeCloseTo(avatar.width, 0)
    expect(leadBack.x, '← where the avatar is').toBeCloseTo(avatar.x, 0)
    await expect(page.getByTestId('header-back')).toHaveCount(0)
    await expect(page.getByTestId('area-header')).toHaveCount(0)
    // No round badge of the area before the title any more (P4).
    await expect(page.getByTestId('title-badge')).toHaveCount(0)
  })

  test('the heads stick on a wide screen and do not leave with the scrolling', async ({ page, request }) => {
    const me = await takerInJapan(request, 'Wide')
    await page.setViewportSize({ width: 1280, height: 900 })
    await signIn(page, '/taker/', me.email)
    await page.goto('/taker/history')
    await expect(page.getByTestId('area-header')).toBeVisible()
    await lengthen(page)
    await page.evaluate(() => window.scrollTo(0, 600))
    await page.waitForTimeout(500)
    expect(await shiftOf(page, '[data-slot="x-head"]')).toBe(0)
    expect((await page.getByTestId('area-header').boundingBox())!.y).toBeCloseTo(0, 0)
  })
})

test('the page does not bounce past its top, so the head stays still (Q113 §9.1a)', async ({ page, request }) => {
  const me = await takerInJapan(request, 'NoBounce')
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  for (const [width, height] of [[390, 844], [1280, 900]]) {
    await page.setViewportSize({ width, height })
    await page.goto('/taker/')
    await expect(page.locator('#root > *').first()).toBeAttached()
    expect(await style(page, 'html', 'overscroll-behavior-y'), `html at ${width}`).toBe('none')
    expect(await style(page, 'body', 'overscroll-behavior-y'), `body at ${width}`).toBe('none')
  }
})

test('scrolling on a phone: the head follows down after 20 px, only a quick swipe up brings it back (Q113 §9.1a)', async ({
  page, request,
}) => {
  const me = await takerInJapan(request, 'Scroll')
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await page.goto('/taker/history')
  await expect(page.getByTestId('area-header')).toBeVisible()
  // A long page: the history of a new taker is short.
  await lengthen(page)
  const head = '[data-slot="x-head"]'
  const to = async (y: number) => {
    await page.evaluate((top) => window.scrollTo(0, top), y)
    await page.waitForTimeout(400)
  }

  await to(60)
  await expect.poll(() => shiftOf(page, head), { message: '20 px of slack, then one to one' }).toBeCloseTo(-40, 0)
  await expect.poll(() => barOpacity(page)).toBeCloseTo(1 - 0.7 * 40 / 106, 2)

  await to(1000)
  await expect.poll(() => shiftOf(page, head), { message: 'out: the head and its tabs' }).toBeCloseTo(-106, 0)
  await expect.poll(() => barOpacity(page)).toBeCloseTo(0.3, 2)
  // Faded, the bottom menu is still there to tap.
  await expect(page.getByTestId('bottom-bar-home')).toBeVisible()

  // Five slow moves up of 22 px: nothing comes back.
  for (const y of [978, 956, 934, 912, 890]) await to(y)
  expect(await shiftOf(page, head)).toBeCloseTo(-106, 0)

  // One move up of 60 px: everything is back.
  await to(830)
  await expect.poll(() => shiftOf(page, head)).toBeCloseTo(0, 0)
  await expect.poll(() => barOpacity(page)).toBeCloseTo(1, 2)

  // Down again, then the top: everything is back too.
  await to(2000)
  await expect.poll(() => shiftOf(page, head)).toBeCloseTo(-106, 0)
  await to(0)
  await expect.poll(() => shiftOf(page, head)).toBeCloseTo(0, 0)
})

test.describe('the navigation (Q113 §9.1, §9.2)', () => {
  test('a phone: the bottom menu of four icons, the floating scan button, the drawer of 300 px', async ({ page, request }) => {
    const me = await takerInJapan(request, 'Nav')
    await page.setViewportSize({ width: 390, height: 844 })
    await signIn(page, '/taker/', me.email)
    await expect(page.getByTestId('home')).toBeVisible()

    // The bar: 53 px over a divider of 1, four entries of equal width, their icons 26 px, no names shown.
    const bar = page.locator('[data-slot="bottom-bar"]')
    const barBox = (await bar.locator('ul').boundingBox())!
    expect(barBox.height, 'the bar is 53 px').toBeCloseTo(53, 0)
    const entries = bar.getByRole('link')
    await expect(entries).toHaveCount(4)
    const widths = await entries.evaluateAll((links) => links.map((link) => link.getBoundingClientRect().width))
    for (const width of widths) expect(width, 'the entries share the width').toBeCloseTo(390 / 4, 0)
    const icon = (await page.getByTestId('bottom-bar-home').locator('svg').boundingBox())!
    expect(icon.width, 'the icon is 26 px').toBeCloseTo(26, 0)
    await expect(page.getByTestId('bottom-bar-home').getByText('Home')).toHaveClass(/sr-only/)

    // The floating button: 56 px round, 20 px from the side and from the bar.
    const fab = (await page.getByTestId('page-fab').boundingBox())!
    expect(fab.width).toBeCloseTo(56, 0)
    expect(fab.height).toBeCloseTo(56, 0)
    expect(390 - (fab.x + fab.width), '20 px from the side').toBeCloseTo(20, 0)
    const barTop = (await bar.boundingBox())!.y
    expect(barTop - (fab.y + fab.height), '20 px above the bar').toBeCloseTo(20, 0)

    // The drawer: from the left, 300 px (board ⑭), its rows 19 px bold.
    await page.getByTestId('head-avatar').click()
    const drawer = page.getByTestId('drawer')
    await expect(drawer).toBeVisible()
    await page.waitForTimeout(600)
    const box = (await drawer.boundingBox())!
    expect(box.x, 'from the left').toBeCloseTo(0, 0)
    expect(box.width, 'the drawer is 300 px').toBeCloseTo(300, 0)
    expect(await style(page, '[data-testid="drawer-me"]', 'font-size')).toBe('19px')
    expect(await style(page, '[data-testid="drawer-me"]', 'font-weight')).toBe('700')
    await page.getByTestId('drawer-me').click()
    await expect(page).toHaveURL(/\/taker\/account$/)
    await expect(drawer).toBeHidden()
  })

  test('a wide screen: the left column of 275 px, the page of 600, the right one of 350 at 30', async ({ page, request }) => {
    const me = await takerInJapan(request, 'Columns')
    await page.setViewportSize({ width: 1280, height: 900 })
    await signIn(page, '/taker/', me.email)
    await page.goto('/taker/history')
    await expect(page.getByTestId('area-header')).toBeVisible()

    const rail = (await page.getByTestId('side-rail').boundingBox())!
    const column = (await page.getByTestId('x-column').boundingBox())!
    const aside = (await page.getByTestId('side-aside').boundingBox())!
    expect(rail.width, 'the left column').toBeCloseTo(275, 0)
    expect(column.width, 'the middle column (its two dividers in)').toBeCloseTo(600, 0)
    expect(aside.width, 'the right column').toBeCloseTo(350, 0)
    expect(column.x, 'the page beside the left column').toBeCloseTo(rail.x + rail.width, 0)
    expect(aside.x - (column.x + column.width), '30 px between the page and the right column').toBeCloseTo(30, 0)
    expect(Math.abs(rail.x - (1280 - (aside.x + aside.width))), 'the three in the middle').toBeLessThanOrEqual(1)

    // The rows: 58 px, a pill of 50, the icon 26, the name 20 px; the current one bold.
    const row = (await page.getByTestId('side-rail-history').locator('..').boundingBox())!
    expect(row.height, 'a row is 58 px').toBeCloseTo(58, 0)
    expect((await page.getByTestId('side-rail-history').boundingBox())!.height, 'its pill 50').toBeCloseTo(50, 0)
    expect((await page.getByTestId('side-rail-history').locator('svg').boundingBox())!.width).toBeCloseTo(26, 0)
    expect(await style(page, '[data-testid="side-rail-history"]', 'font-weight')).toBe('700')
    expect(await style(page, '[data-testid="side-rail-home"]', 'font-weight')).toBe('400')
    // The main button: scanning, 233 × 52, near black, 17 px bold.
    const scan = (await page.getByTestId('side-rail-scan').boundingBox())!
    expect(scan.width).toBeCloseTo(233, 0)
    expect(scan.height).toBeCloseTo(52, 0)
    expect(await style(page, '[data-testid="side-rail-scan"]', 'font-size')).toBe('17px')

    // A middle width: the left column of icons alone, no right column.
    await page.setViewportSize({ width: 1000, height: 900 })
    await expect(page.getByTestId('side-aside')).toBeHidden()
    await expect(page.getByTestId('side-rail-history').getByText('Answered')).toBeHidden()
    expect((await page.getByTestId('x-column').boundingBox())!.width).toBeCloseTo(600, 0)
  })
})

test('the home post at 390 px: the avatar 40 px at 16, the text 8 px after it, its first line level with the avatar, '
  + 'the picture across the text with 16 px corners, the reward row under it (Q113 §9.1 "条目", Q121a ①)', async ({ page, request }) => {
  // A quiz of this test's own, found by a word no other test uses.
  const sponsor = await approvedSponsor(request, 'Poster')
  await fund(request, sponsor.token)
  const word = `xpost${Date.now().toString(36)}`
  const cover = await upload(request, sponsor.token, POLICY.image, 'cover.png', 'image/png', PNG)
  const saved = await run(request, sponsor.token, 'QB_QUIZ_SAVE', { title: `Post ${word}`,
    intro: '## Capitals\n\nName **two** capitals of the world.', cover, timeLimitSec: 300, shuffleQuestions: false })
  const quizId = saved.quizId as string
  await run(request, sponsor.token, 'QB_QUESTION_SAVE', { quizId, stem: 'Which one?', points: 1,
    options: [{ text: 'This one', correct: true }, { text: 'That one', correct: false }] })
  await run(request, sponsor.token, 'QB_QUIZ_PUBLISH_VERSION', { quizId })
  const publicationId = await livePublication(request, sponsor.token, quizId, `Post check ${word}`, 1)
  const me = await taker(request, 'Reader')
  await untilLive(request, me.token, publicationId)

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await page.goto(`/taker/?q=${word}`)
  const post = page.getByTestId('feed-card').filter({ hasText: `Post check ${word}` })
  await expect(post).toHaveCount(1)
  // The beginning of the introduction, its marks gone, after the name (Q113b-1).
  await expect(post.getByTestId('feed-card-intro')).toHaveText('Capitals Name two capitals of the world.')
  await page.evaluate(() => document.fonts.ready)

  const box = async (testId: string) => (await post.getByTestId(testId).boundingBox())!
  const card = (await post.boundingBox())!
  const avatar = (await post.getByTestId('feed-card-avatar').locator(':scope > *').first().boundingBox())!
  const head = await box('feed-card-head')
  const text = await box('feed-card-link')
  const picture = (await post.getByTestId('feed-card-picture').locator(':scope > span').first().boundingBox())!
  const facts = await box('feed-card-facts')
  expect(card.width, 'the post spans the screen').toBeCloseTo(390, 0)
  expect(avatar.width, 'the avatar is 40 px').toBeCloseTo(40, 0)
  expect(avatar.height).toBeCloseTo(40, 0)
  expect(avatar.x - card.x, '16 px from the side').toBeCloseTo(16, 0)
  expect(avatar.y - card.y, '12 px from the top').toBeCloseTo(12, 0)
  expect(head.x - (avatar.x + avatar.width), 'the text 8 px after the avatar').toBeCloseTo(8, 0)
  expect(head.y, 'the first line level with the avatar').toBeCloseTo(avatar.y, 0)
  // P6 (① v150): the first row is the "···" button's 28 px, so the pill over the feed (64 to 100) covers it, not the
  // title under it; its 20 px line of text sits in that row.
  expect(head.height, 'the first row is 28 px, the menu in it').toBeCloseTo(28, 0)
  expect(card.x + card.width - (head.x + head.width), '16 px from the other side').toBeCloseTo(16, 0)
  expect(text.y, 'the text right under the first line').toBeGreaterThanOrEqual(head.y + head.height)
  expect(picture.x, 'the picture across the text').toBeCloseTo(head.x, 0)
  expect(picture.width).toBeCloseTo(head.width, 0)
  // The text's box is 2 px taller each way than its lines (a target of 24 px at least), its margin giving them back.
  expect(picture.y - (text.y + text.height - 2), 'the picture 12 px under the text').toBeCloseTo(12, 0)
  expect(text.height, 'one line of text is a target of 24 px').toBeGreaterThanOrEqual(24)
  expect(await post.getByTestId('feed-card-picture').locator(':scope > span').first()
    .evaluate((element) => getComputedStyle(element).borderTopLeftRadius)).toBe('16px')
  // Q121a (①): one row of 44 px right under the picture (its 20 px lines 12 px under it): the reward, who answered,
  // the time limit, sharing; 4 px to the divider when nothing is lit by passing.
  expect(facts.y - (picture.y + picture.height), 'the row right under the picture').toBeCloseTo(0, 0)
  expect(facts.height, 'the row is 44 px').toBeCloseTo(44, 0)
  expect((await box('feed-card-reward')).y + (await box('feed-card-reward')).height / 2, 'its parts centred in it')
    .toBeCloseTo(facts.y + 22, 0)
  expect(await post.getByTestId('feed-card-reward-text').evaluate((element) => element.scrollWidth <= element.clientWidth),
    'the reward is not cut').toBe(true)
  expect(card.y + card.height - (facts.y + facts.height), '4 px to the divider').toBeCloseTo(4 + 1, 0)

  // The three places to tap (§9.3): the name to the quiz.
  await post.getByTestId('feed-card-link').click()
  await expect(page).toHaveURL(new RegExp(`/taker/p/${publicationId}$`))

  // Q113b-2: the quiz's page as x.com's post detail (§9.1 "详情页"; the prototype's 答题详情), at the same 390 px.
  await expect(page.getByTestId('detail-author')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const detail = async (testId: string) => (await page.getByTestId(testId).boundingBox())!
  const authorAvatar = (await page.getByTestId('detail-author').locator(':scope > *').first().boundingBox())!
  expect(authorAvatar.width, 'the author\'s picture is 40 px').toBeCloseTo(40, 0)
  // ⑦e2 (decision 2): ← first in the row, 16 px from the side; the picture 8 px after it.
  const detailBack = (await page.getByTestId('detail-back').boundingBox())!
  expect(detailBack.x, '← 16 px from the side').toBeCloseTo(16, 0)
  expect(authorAvatar.x, 'the picture after ←').toBeCloseTo(detailBack.x + detailBack.width + 8, 0)
  // Q121b (board ②): the quiz's name 21 px bold.
  expect(await style(page, '[data-testid="detail-name"]', 'font-size')).toBe('21px')
  expect(await style(page, '[data-testid="detail-name"]', 'font-weight')).toBe('700')
  // The picture across the column (16 px in from each side), its corners 16 px.
  const hero = await detail('detail-hero')
  expect(hero.x).toBeCloseTo(16, 0)
  expect(hero.width).toBeCloseTo(390 - 32, 0)
  expect(await style(page, '[data-testid="detail-hero"]', 'border-top-left-radius')).toBe('16px')
  // No row of facts and no tabs (board ②): one page, the rules in full rows.
  await expect(page.getByTestId('detail-facts')).toHaveCount(0)
  await expect(page.getByTestId('detail-tabs')).toHaveCount(0)
  await expect(page.getByTestId('detail-rules')).toBeVisible()
  // The start: a pill of 52 px across the column, in a bar at the foot of the screen with 14 px at the sides (T5, board
  // ② v233 and ②b), no bottom menu under it (② ②b draw none).
  await expect(page.getByTestId('bottom-menu')).toHaveCount(0)
  const bar = (await page.getByTestId('detail-action').boundingBox())!
  expect(bar.y + bar.height, 'the bar at the foot of the screen').toBeCloseTo(page.viewportSize()!.height, 0)
  const start = await detail('detail-start')
  expect(start.height, 'the start is 52 px').toBeCloseTo(52, 0)
  expect(start.x, '14 px from the side').toBeCloseTo(14, 0)
  expect(start.width).toBeCloseTo(390 - 28, 0)
  expect(parseFloat(await style(page, '[data-testid="detail-start"]', 'border-top-left-radius'))).toBeGreaterThanOrEqual(26)
})

test('answered, notifications and the result at 390 px: rows across the screen, 12 / 16 px in, the picture 40 px (32 in '
  + 'a notification after its icon of 40), the score 31 px and the reward in a box of 16 px corners (Q113d-1)',
async ({ page, request }) => {
  test.setTimeout(120_000)
  const me = await takerInJapan(request, 'Rows')
  const name = await earnReward(request, me.token, 10)
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)

  // Answered (⑥, Q121d): four tabs (Q114 C15), the row across the screen, the cover 136 × 77 at 14, the text 12 px after it.
  await page.goto('/taker/history')
  await expect(page.locator('[data-slot="page-tab"]')).toHaveCount(4)
  const row = page.getByTestId('history-row').filter({ hasText: name })
  await expect(row).toHaveCount(1)
  const rowBox = (await row.boundingBox())!
  expect(rowBox.width, 'the row spans the screen').toBeCloseTo(390, 0)
  const picture = (await row.getByTestId('history-cover').boundingBox())!
  expect(picture.width).toBeCloseTo(136, 0)
  expect(picture.height).toBeCloseTo(77, 0)
  expect(picture.x - rowBox.x, '14 px in').toBeCloseTo(14, 0)
  expect(picture.y - rowBox.y, '14 px down').toBeCloseTo(14, 0)
  const text = (await row.getByTestId('history-name').boundingBox())!
  expect(text.x - (picture.x + picture.width), '12 px after the cover').toBeCloseTo(12, 0)
  await expect(row.getByTestId('history-badge')).toHaveCSS('border-radius', /9999px|3\.35544e\+07px/)
  await expectAccessible(page, 'app answered (Q113d-1)')
  const result = await row.getByTestId('history-open').getAttribute('href')

  // Notifications (⑪, Q121d): no column of icons; the picture of 40 px at 14, the text 10 px after it.
  await page.goto('/taker/inbox')
  await expect(page.locator('[data-slot="page-tab"]')).toHaveCount(3)
  const message = page.getByTestId('inbox-row').and(page.locator('[data-kind="MESSAGE"]')).first()
  await expect(message).toBeVisible()
  const link = (await message.getByRole('link').boundingBox())!
  expect(link.width).toBeCloseTo(390, 0)
  const icon = (await message.getByRole('link').locator(':scope > :first-child').boundingBox())!
  expect(icon.x - link.x).toBeCloseTo(14, 0)
  expect(icon.width, 'the picture is 40 px').toBeCloseTo(40, 0)
  const from = (await message.getByTestId('inbox-sender').boundingBox())!
  expect(from.x - (icon.x + icon.width), '10 px after the picture').toBeCloseTo(10, 0)
  await page.getByTestId('inbox-more').click()
  await page.getByTestId('inbox-filter-open').click()
  await expect(page.getByTestId('inbox-filters')).toBeVisible()
  await expectAccessible(page, 'app notifications filters (Q113d-1)')
  await page.keyboard.press('Escape')
  await expectAccessible(page, 'app notifications (Q113d-1)')

  // The result (Q121c, board ③): the score's number in 30 px, the reward in a box of 16 px corners, the actions in a
  // bar across the screen (the questions are on the review page).
  await page.goto(result!.startsWith('/taker/') ? result! : `/taker${result}`)
  await expect(page.getByTestId('result-score')).toHaveCSS('font-size', '30px')
  await expect(page.getByTestId('result-reward-card')).toHaveCSS('border-radius', '16px')
  const actions = (await page.getByTestId('result-actions').boundingBox())!
  expect(actions.width).toBeCloseTo(390, 0)
  await expectAccessible(page, 'app result (Q113d-1)')
})

test('The profile and the settings at 390 px: a banner of 150 px at the top (⑦e2a), the picture of 88 px over its edge by 44 px; the '
  + 'settings\' rows of 46 and 58 px (T1 ⑮, Q121f)', async ({ page, request }) => {
  const me = await takerInJapan(request, 'Profile')
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)
  await page.goto('/taker/account')
  const banner = (await page.getByTestId('profile-banner').boundingBox())!
  expect(banner.width, 'the banner spans the screen').toBeCloseTo(390, 0)
  expect(banner.height, '⑦e2a: 150 px').toBeCloseTo(150, 0)
  expect(banner.y, '⑦e2a: at the very top, no bar above it').toBeCloseTo(0, 0)
  const avatar = (await page.getByTestId('profile-avatar').boundingBox())!
  expect(avatar.width).toBeCloseTo(88, 0)
  expect(avatar.x, '16 px in').toBeCloseTo(16, 0)
  expect(banner.y + banner.height - avatar.y, 'over the banner\'s edge by 44 px').toBeCloseTo(44, 0)
  await expect(page.getByTestId('profile-meta')).toBeVisible()
  await expectAccessible(page, 'app profile (T1 ⑮)')

  // The settings (board ㉖+, v262): no search; a row is 52 px, the staff counter's with its hint 62 px.
  await page.goto('/taker/settings')
  await expect(page.getByTestId('me-settings')).toBeVisible()
  await expect(page.getByTestId('settings-search')).toHaveCount(0)
  const row = (await page.getByTestId('account-menu-help').boundingBox())!
  expect(row.width, 'the rows span the screen').toBeCloseTo(390, 0)
  expect(row.height).toBeCloseTo(52, 0)
  expect((await page.getByTestId('account-menu-id').boundingBox())!.height).toBeCloseTo(62, 0)
  await expectAccessible(page, 'app settings (Q113d-2)')
})
