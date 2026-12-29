import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Page } from '@playwright/test'
import { maintenancePage } from '../../maintenance/build.mjs'
import { withSignInVideo } from './signinVideo'
import { expectNoLayoutShift, expectSamePage, LAYOUT_WIDTHS, visiblePanelBlocks } from './layout'
import { address, expect, openTakerArea, PASSWORD, prepareQuizbuks, signIn, takerWithPassword, test } from './support'
import { taker } from './play'
import { sponsor } from './content'

/*
 * No element jumps or changes size when a page changes state (需求方 2026-12-19; backend/quizbuks/CLAUDE.md §6
 * "布局稳定"): the sign-in pages of both apps, their steps and notices, the busy buttons, the languages, and the
 * maintenance page with and without the time it expects to be back. Each at a phone's width and a desktop's.
 */

const LANGUAGE_NAMES = { zh: '中文', ja: '日本語', en: 'English' } as const

/**
 * The Sponsor's name in the dark strip on a phone is one line beside the language links: its text on one line, ending
 * before the links begin, and the page no wider than the window (whatever the fonts: CI's Linux ones are wider).
 */
async function expectSponsorBrandOneLine(page: Page, language: string) {
  const width = page.viewportSize()?.width
  const brand = page.locator('[data-slot=entry-panel] [data-slot=entry-brand]')
  const text = await brand.evaluate((element) => {
    // The boxes of its text (the mark beside it is not text): their lines and right end.
    const boxes: DOMRect[] = []
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const rect of range.getClientRects()) if (rect.width > 0) boxes.push(rect)
    }
    // Two boxes are on one line when their vertical middles are less than half a box's height apart.
    const middles: number[] = []
    for (const box of boxes) {
      const middle = box.top + box.height / 2
      if (!middles.some((m) => Math.abs(m - middle) < box.height / 2)) middles.push(middle)
    }
    return { lines: middles.length, right: Math.max(...boxes.map((box) => box.right)) }
  })
  expect.soft(text.lines, `the Sponsor's name is one line in ${language} at ${width}px`).toBe(1)
  const links = await page.locator('[data-slot=entry-panel] [data-testid=entry-language]').boundingBox()
  if (links) expect.soft(text.right, `the Sponsor's name ends before the language links in ${language} at ${width}px`).toBeLessThanOrEqual(links.x)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect.soft(overflow, `the page is no wider than the window in ${language} at ${width}px`).toBeLessThanOrEqual(0)
}

/** Switches the entry page's language with its own control (three links, or a select). */
async function chooseLanguage(page: Page, language: keyof typeof LANGUAGE_NAMES) {
  const link = page.getByTestId(`entry-language-${language}`)
  if (await link.count()) {
    await link.click()
  } else {
    await page.getByTestId('entry-language').click()
    await page.getByRole('option', { name: LANGUAGE_NAMES[language] }).click()
  }
  await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`))
}

/** The card (panel look) or the column (open look) the entry page's form is in. */
const formBox = (page: Page) => page.locator('[data-slot=entry-main] [data-slot=card], [data-slot=entry-form]').first()

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

for (const { name: width, viewport } of LAYOUT_WIDTHS) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport, locale: 'zh-CN' })

    test(`${width}: the Sponsor's sign-in and sign-up tabs, errors, the reset page and languages`, async ({ page, request }) => {
      const { email } = await sponsor(request, 'Lay')
      await page.goto('/sponsor/login')
      const tabs = page.locator('[data-slot=entry-tabs]')
      await expect(tabs).toBeVisible()
      const wide = viewport.width >= 1024
      const footer = page.locator('[data-slot=entry-footer]')
      const watched = () => ({
        // 登录 and 注册 are one page with only the form in the card different (需求方 2026-12-20): the card has the
        // taller tab's height on both, at every width, so nothing under or beside it moves.
        card: formBox(page),
        tabs,
        language: page.getByTestId('entry-language'),
        brand: page.locator('[data-slot=entry-panel] [data-slot=entry-brand]'),
        // The left column is the same on both tabs: the same blocks (checked below) in the same places.
        heading: page.locator('[data-slot=entry-intro-sentence]'),
        points: page.locator('[data-slot=entry-intro-points]'),
        ...(wide ? { steps: page.locator('[data-slot=entry-panel] [data-testid=entry-steps]') } : {}),
        // So does the way to the Taker's app at the column's foot (wide screens only; on a phone it is under the card).
        ...(wide ? { other: page.locator('[data-slot=entry-panel] [data-testid=entry-other]') } : {}),
        footer,
      })
      const withoutFooter = () => {
        const { footer: _footer, ...rest } = watched()
        return rest
      }
      // On a wide screen the footer is on the first screen with either tab (board S1a).
      const footerOnFirstScreen = async (label: string) => {
        if (!wide) return
        const box = await footer.boundingBox()
        expect.soft(box && box.y + box.height, `the footer on the first screen: ${label}`).toBeLessThanOrEqual(viewport.height)
      }
      await footerOnFirstScreen('sign-in')
      // The tabs: 登录 → 注册 → 登录, the same column on both.
      const column = await visiblePanelBlocks(page)
      await expectNoLayoutShift(page, 'sponsor sign-in → sign-up', watched(), async () => {
        await tabs.getByRole('link').nth(1).click()
        await expect(page).toHaveURL(/\/sponsor\/signup/)
      })
      expect.soft(await visiblePanelBlocks(page), 'the dark column of 注册 is that of 登录').toEqual(column)
      await footerOnFirstScreen('sign-up')
      // Sign-up sent empty: each field's hint appears in the line kept for it.
      const signUp = page.locator('form').filter({ has: page.locator('input[type="password"]') }).first()
      await expectNoLayoutShift(page, 'sponsor sign-up empty', {
        ...watched(), submit: signUp.locator('button[type="submit"]'),
        fields: { locator: signUp.locator('input').first(), compare: 'box' },
      }, async () => {
        await signUp.locator('button[type="submit"]').click()
        await expect(signUp.locator('[aria-invalid=true]').first()).toBeVisible()
      })
      await expectNoLayoutShift(page, 'sponsor sign-up → sign-in', watched(), async () => {
        await tabs.getByRole('link').nth(0).click()
        await expect(page).toHaveURL(/\/sponsor\/login/)
      })
      expect.soft(await visiblePanelBlocks(page), 'the dark column of 登录 again').toEqual(column)
      // A refused password: the line appears in its own place, nothing under it moves.
      const name = page.getByTestId('login-user-name')
      const form = page.locator('form').filter({ has: name })
      await name.fill(email)
      await form.locator('input[type="password"]').fill('not-the-password-1')
      const idleSubmit = await form.locator('button[type="submit"]').evaluate((b) => getComputedStyle(b).backgroundColor)
      // The refusal and its hint come under 「登录」 (S1a changed, 需求方 2026-12-19): the card only grows downwards.
      await expectNoLayoutShift(page, 'sponsor refused password', {
        // The footer comes after the card: a refusal that makes the card taller than the screen takes it down (never
        // over the card, checked below); nothing above it moves.
        ...withoutFooter(), card: { locator: formBox(page), compare: 'top' }, name, password: form.locator('input[type="password"]'), submit: form.locator('button[type="submit"]'),
      }, async () => {
        await form.locator('button[type="submit"]').click()
        await expect(page.locator('[role=alert]').first()).toBeVisible()
      })
      // The footer does not cover the card (S1a-r at 1280: the hint box at the card's foot stays visible).
      {
        const card = (await formBox(page).boundingBox())!
        const foot = (await footer.boundingBox())!
        expect.soft(foot.y, 'the footer under the refused card, not over it').toBeGreaterThanOrEqual(card.y + card.height - 1)
      }
      // Once settled, 「登录」 looks as it did before the refusal (S1a-r: black, not the busy grey).
      const submitColour = () => form.locator('button[type="submit"]').evaluate((b) => getComputedStyle(b).backgroundColor)
      await expect(form.locator('button[type="submit"]')).toBeEnabled()
      await page.mouse.move(1, 1)
      await expect.poll(submitColour, { message: 'the idle 「登录」 after a refusal' }).toBe(idleSubmit)
      // The busy button keeps its width.
      await form.locator('input[type="password"]').fill(PASSWORD)
      let release!: () => void
      const held = new Promise<void>((resolve) => { release = resolve })
      await page.route('**/api/auth/login', async (route) => {
        await held
        await route.continue()
      })
      await expectNoLayoutShift(page, 'sponsor sign-in busy', { submit: form.locator('button[type="submit"]') }, async () => {
        await form.locator('button[type="submit"]').click()
        await expect(form.locator('button[type="submit"]')).toBeDisabled()
      })
      release()
      await page.unroute('**/api/auth/login')
      await page.evaluate(() => {
        for (const key of Object.keys(window.localStorage)) if (key.startsWith('jabiz.session.')) window.localStorage.removeItem(key)
      })
      await page.goto('/sponsor/login')
      // Languages: the control that was pressed stays where it is. On a phone it is in the dark strip's top row and the
      // strip under it reflows in the new language (the result of the change, 2026-12-19); on a wide screen the card
      // stays where it is too.
      for (const language of ['ja', 'en', 'zh'] as const) {
        await expectNoLayoutShift(page, `sponsor sign-in in ${language}`, {
          language: page.getByTestId('entry-language'),
          ...(wide ? { card: { locator: formBox(page), compare: 'top' as const }, tabs: { locator: tabs, compare: 'top' as const } } : {}),
        }, () => chooseLanguage(page, language))
        if (!wide) await expectSponsorBrandOneLine(page, language)
      }
      // Sign-in → forgot the password → the mail sent.
      await expectNoLayoutShift(page, 'sponsor sign-in → password reset', { card: { locator: formBox(page), compare: 'top' } },
        async () => {
          await page.goto('/sponsor/password-reset')
          await expect(page.locator('input[type=email], input[name=email]').first()).toBeVisible()
        })
      await page.locator('input[type=email], input[name=email]').first().fill(address('lay-reset'))
      await expectNoLayoutShift(page, 'sponsor password reset sent', { card: { locator: formBox(page), compare: 'top' } },
        async () => {
          await page.locator('form button[type=submit]').click()
          await expect(page.locator('form button[type=submit]')).toHaveCount(0)
        })
    })

    test(`${width}: ㉞b, from a shared quiz with its card: the link sent, the password step, a refused password`, async ({ page, request }) => {
      const email = await takerWithPassword(request, 'LayFrom')
      await withSignInVideo(page)
      // ㉞b: a quiz's card above the form (the share page's public template, answered here as signin-boards does).
      await page.route('**/api/public/queries/qb.public.publication**', (route) => route.fulfill({ json: {
        items: [{ publicationId: 'board', name: '一片叶子背后的山', quizTitle: '一片叶子背后的山',
          sponsorCompany: '云岭茶舍（样板）', cover: null }], offset: 0, limit: 1 } }))
      await page.goto('/taker/login?next=%2Fp%2Fboard')
      await expect(page.getByTestId('signin-from-title')).toHaveText('一片叶子背后的山')
      await expect(page.getByTestId('signin-video-entry')).toBeVisible()
      const watched = () => ({
        column: { locator: page.locator('[data-slot=entry-form]'), compare: 'top' as const },
        brand: viewport.width < 1024 ? page.locator('[data-slot=entry-brand-row]')
          : { locator: page.locator('[data-slot=entry-brand]'), compare: 'vertical' as const },
        // ㉞2: on a phone the appearance and the language in the brand row; on a desktop in the top row.
        top: page.locator(viewport.width < 1024 ? '[data-slot=entry-controls]' : '[data-slot=entry-top]'),
      })
      await page.getByTestId('continue-email').fill(email)
      await expectNoLayoutShift(page, '㉞b → link sent', watched(), async () => {
        await page.getByTestId('continue-form').locator('button[type="submit"]').click()
        await expect(page.getByTestId('continue-link-sent')).toBeVisible()
      })
      await expectNoLayoutShift(page, '㉞b link sent → password', watched(), async () => {
        await page.getByTestId('continue-use-password').click()
        await expect(page.getByTestId('continue-password')).toBeVisible()
      })
      const step = page.getByTestId('continue-password-step')
      await page.getByTestId('continue-password').fill('not-the-password-1')
      await expectNoLayoutShift(page, '㉞b refused password', {
        ...watched(), password: page.getByTestId('continue-password'), submit: step.locator('form button[type="submit"]'),
      }, async () => {
        await step.locator('form button[type="submit"]').click()
        await expect(page.getByTestId('continue-password')).toHaveAttribute('aria-invalid', 'true')
      })
    })

    test(`${width}: the Learner's continue, the link sent, the password step, errors and languages`, async ({ page, request }) => {
      const email = await takerWithPassword(request, 'Lay')
      // With the row "看视频：怎么注册和登录" as a deployment with a video has it (㉞, ㉞w at 1280, ㉟).
      await withSignInVideo(page)
      await page.goto('/taker/login')
      const field = page.getByTestId('continue-email')
      await expect(field).toBeVisible()
      await expect(page.getByTestId('signin-video-entry')).toBeVisible()
      // The brand row: on a phone the mark and the name above the column, on a desktop (㉞w) the small mark and the
      // name in the bar across the page.
      const watched = () => ({
        column: { locator: page.locator('[data-slot=entry-form]'), compare: 'top' as const },
        // The name's width is its own in each language; its line stays where it is.
        brand: viewport.width < 1024 ? page.locator('[data-slot=entry-brand-row]')
          : { locator: page.locator('[data-slot=entry-brand]'), compare: 'vertical' as const },
        // ㉞2: on a phone the appearance and the language in the brand row; on a desktop in the top row.
        top: page.locator(viewport.width < 1024 ? '[data-slot=entry-controls]' : '[data-slot=entry-top]'),
      })
      // ㉞ → ㉟: the link sent.
      await field.fill(email)
      await expectNoLayoutShift(page, 'taker continue → link sent', watched(), async () => {
        await page.getByTestId('continue-form').locator('button[type="submit"]').click()
        await expect(page.getByTestId('continue-link-sent')).toBeVisible()
      })
      await expect(page.getByTestId('continue-sent-step').getByTestId('signin-video-entry')).toBeVisible()
      // ㉟ → the password step.
      await expectNoLayoutShift(page, 'taker link sent → password', watched(), async () => {
        await page.getByTestId('continue-use-password').click()
        await expect(page.getByTestId('continue-password')).toBeVisible()
      })
      // A refused password.
      const step = page.getByTestId('continue-password-step')
      await page.getByTestId('continue-password').fill('not-the-password-1')
      await expectNoLayoutShift(page, 'taker refused password', {
        ...watched(), password: page.getByTestId('continue-password'), submit: step.locator('form button[type="submit"]'),
      }, async () => {
        await step.locator('form button[type="submit"]').click()
        await expect(page.getByTestId('continue-password')).toHaveAttribute('aria-invalid', 'true')
      })
      // Languages on the first step; on a wide screen the name is one line in each (decision B).
      await page.goto('/taker/login')
      for (const language of ['ja', 'en', 'zh'] as const) {
        await expectNoLayoutShift(page, `taker sign-in in ${language}`, watched(), () => chooseLanguage(page, language))
        if (viewport.width >= 1024) {
          const lines = await page.locator('[data-slot=entry-brand]').evaluate((element) =>
            Math.round(element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight)))
          expect.soft(lines, `the name is one line in ${language}`).toBe(1)
        }
      }
      // The busy button keeps its width.
      await page.getByTestId('continue-email').fill(address('lay-busy'))
      let release!: () => void
      const held = new Promise<void>((resolve) => { release = resolve })
      await page.route('**/api/auth/**', async (route) => {
        await held
        await route.continue()
      })
      const submit = page.getByTestId('continue-form').locator('button[type="submit"]')
      await expectNoLayoutShift(page, 'taker continue busy', { submit }, async () => {
        await submit.click()
        await expect(submit).toBeDisabled()
      })
      release()
    })
  })
}

for (const { name: width, viewport } of LAYOUT_WIDTHS) {
  test.describe(`signed in at ${viewport.width}px`, () => {
    test.use({ viewport, locale: 'zh-CN' })

    test(`${width}: the home's placeholders turn into content in their place, and the tabs keep theirs`, async ({ page, request }) => {
      const { email } = await taker(request, 'Lay')
      await signIn(page, '/taker/', email)
      await expect(page.getByTestId('home')).toBeVisible()
      // The feed held back, so that the placeholders show (after 0.3 s, ⑦d).
      let release!: () => void
      const held = new Promise<void>((resolve) => { release = resolve })
      await page.route('**/api/queries/qb.app.feed', async (route) => {
        await held
        await route.continue()
      })
      await page.reload()
      await expect(page.getByTestId('post-placeholder').first()).toBeVisible()
      const first = page.locator('[data-testid=post-placeholder], [data-testid=feed-card], [data-slot=empty-state]').first()
      await expectNoLayoutShift(page, 'home placeholders → content', {
        home: { locator: page.getByTestId('home'), compare: 'place' },
        // The first post's shapes bleed across the column as a post does; what comes may be a post or the empty list.
        first: { locator: first, compare: 'y' },
      }, async () => {
        release()
        await expect(page.getByTestId('post-placeholder')).toHaveCount(0)
      })
      await page.unroute('**/api/queries/qb.app.feed')
      // An area's tabs (已答): the row of tabs stays where it is whichever is chosen.
      await openTakerArea(page, 'history')
      const tabs = page.locator('[data-slot=page-tabs]:visible').first()
      await expect(tabs).toBeVisible()
      const count = await tabs.getByRole('link').count()
      for (let index = 1; index < count; index++) {
        await expectNoLayoutShift(page, `history tab ${index}`, { tabs }, async () => {
          await tabs.getByRole('link').nth(index).click()
          await expect(tabs.getByRole('link').nth(index)).toHaveAttribute('aria-current', 'page')
        })
      }
    })
  })
}

test.describe('the Sponsor\'s name on a narrow phone', () => {
  test.use({ viewport: { width: 360, height: 780 }, locale: 'zh-CN' })

  test('360: one line beside the language links in each language', async ({ page }) => {
    await page.goto('/sponsor/login')
    await expect(page.locator('[data-slot=entry-tabs]')).toBeVisible()
    for (const language of ['zh', 'ja', 'en'] as const) {
      await chooseLanguage(page, language)
      await expectSponsorBrandOneLine(page, language)
    }
  })
})

test.describe('the maintenance page', () => {
  let server: Server
  let base = ''
  let until: string | null = null

  test.beforeAll(async () => {
    const html = maintenancePage()
    server = createServer((request, response) => {
      if (request.url === '/.maintenance/until' && until !== null) {
        response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
        response.end(`${until}\n`)
        return
      }
      response.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
      response.end(html)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  test.afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))
  for (const { name: width, viewport } of LAYOUT_WIDTHS) {
    test(`${width}: with and without the time it expects to be back, and in each language`, async ({ page }) => {
      await page.setViewportSize(viewport)
      until = null
      await page.goto(`${base}/taker/`)
      const panel = page.locator('main [data-l]:visible')
      // The lines are centred: another language's text is as wide as it is, but no line moves up or down.
      const line = (selector: string) => ({ locator: page.locator(`main [data-l]:visible ${selector}`), compare: 'vertical' as const })
      const watched = () => ({
        mark: page.locator('main [data-l]:visible .mark'),
        heading: line('h1'),
        eta: line('.eta'),
        lead: line('.lead'),
        button: line('button'),
        panel,
      })
      // The whole page as well (layout-jump audit 2026-12-20): nothing comes, goes or moves but the words.
      // Each language is its own panel, one shown in place of another.
      const whole = { root: 'body', changing: ['main [data-l]'] }
      await expectSamePage(page, 'maintenance without → with the time', async () => {
        await expectNoLayoutShift(page, 'maintenance without → with the time', watched(), async () => {
          until = new Date(Date.now() + 3 * 3600_000).toISOString()
          await page.reload()
          await expect(page.locator('html')).toHaveAttribute('data-until', /.+/)
        })
      }, whole)
      for (const language of ['ja', 'en', 'zh'] as const) {
        await expectSamePage(page, `maintenance in ${language}`, async () => {
          await expectNoLayoutShift(page, `maintenance in ${language}`, watched(), async () => {
            await page.locator('header details.langs summary').click()
            await page.locator(`[data-set-lang="${language}"]`).click()
            await expect(page.locator('html')).toHaveAttribute('data-lang', language)
          })
        }, whole)
      }
    })
  }
})
