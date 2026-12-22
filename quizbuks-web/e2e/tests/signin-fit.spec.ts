import type { Page } from '@playwright/test'
import { boardShot } from './boards'
import { expect, prepareQuizbuks, setDark, test } from './support'
import { withSignInVideo } from './signinVideo'

/*
 * Board ㉞2 (v298, the requester 2026-12-22 「确认，开始开发」): on a phone of 390 x 844 the first step of signing in,
 * and the one reached from a quiz, fit one screen in Chinese, Japanese and English, light and dark: the appearance and
 * the language at the brand row's right (the language a fixed 96 x 34 in every language), one 40 px slot under the
 * address that the hint and the error share, the video's row one line, the footer one row inside the side margins.
 * The screenshots are the pull request's table (SignInFit*, SignInFitDark*, SignInFitFrom*).
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const LANGUAGES = [
  { locale: 'zh-CN', suffix: '', providers: ['用 Google 继续', '用 Facebook 继续', '用 LINE 继续'],
    footer: ['关于好好学习吧', '帮助', '用户条款', '隐私政策'], pillsFirst: false },
  { locale: 'ja-JP', suffix: 'Ja', providers: ['Googleで続ける', 'Facebookで続ける', 'LINEで続ける'],
    footer: ['クイズdeおトク\nについて', 'ヘルプ', '利用規約', 'プライバシー\nポリシー'], pillsFirst: true },
  { locale: 'en-US', suffix: 'En', providers: ['Continue with Google', 'Continue with Facebook', 'Continue with LINE'],
    footer: ['About QuizBuks', 'Help', 'Terms of use', 'Privacy policy'], pillsFirst: true },
] as const

/** The three providers of the boards, the quiz of ㉞b and the video's row, as a deployment with them has them. */
async function boardPage(page: Page, labels: readonly string[]) {
  await page.route('**/api/auth/oidc/providers**', (route) => route.fulfill({ json: ['google', 'facebook', 'line']
    .map((id, i) => ({ id, kind: id, label: labels[i] })) }))
  await page.route('**/api/public/queries/qb.public.publication**', (route) => route.fulfill({ json: {
    items: [{ publicationId: 'board', name: '普洱生茶与熟茶', quizTitle: '普洱生茶与熟茶',
      sponsorCompany: '云岭茶舍（样板）', cover: null }], offset: 0, limit: 1 } }))
  await withSignInVideo(page)
}

async function open(page: Page, at: string) {
  await page.goto(at)
  await expect(page.getByTestId('continue-email')).toBeVisible()
  await expect(page.getByTestId('signin-video-entry')).toBeVisible()
  await expect(page.getByTestId('oidc-line')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.mouse.move(0, 0)
}

/** Everything on one screen: nothing to scroll, the footer at the foot, the video's row above it. */
async function expectOneScreen(page: Page, what: string) {
  const sizes = await page.evaluate(() => ({ scroll: document.documentElement.scrollHeight, inner: innerHeight }))
  expect(sizes.scroll, `${what}: nothing to scroll`).toBeLessThanOrEqual(sizes.inner)
  const footer = (await page.locator('[data-slot="entry-footer"]').boundingBox())!
  const video = (await page.getByTestId('signin-video-entry').boundingBox())!
  expect(footer.y + footer.height, `${what}: the footer at the foot`).toBeLessThanOrEqual(844.5)
  expect(video.y + video.height + 12, `${what}: at least 12 px above the footer`).toBeLessThanOrEqual(footer.y + 0.5)
}

const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!

// No service worker: a second load of the page would be its cached shell, without the video the route writes in.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' })

for (const language of LANGUAGES) {
  test.describe(`㉞2 in ${language.locale}`, () => {
    test.use({ locale: language.locale })

    test('the first step and the one from a quiz fit one screen, light and dark', async ({ page }) => {
      await boardPage(page, language.providers)
      await open(page, '/taker/login')
      await expect(page.getByTestId('signin-slogan')).toBeVisible()
      // The order of the language: Chinese the address first, Japanese and English the providers first.
      const email = await box(page, '[data-testid="continue-email"]')
      const google = await box(page, '[data-testid="oidc-google"]')
      expect(google.y < email.y).toBe(language.pillsFirst)
      // The board's sizes: the brand row 44, the field, the button and the pills 44, the slot 40, the video one line.
      expect((await box(page, '[data-slot="entry-brand-row"]')).height).toBeCloseTo(44, 0)
      expect(email.height).toBeCloseTo(44, 0)
      expect((await box(page, '[data-slot="entry-field-slot"]')).height).toBeCloseTo(40, 0)
      for (const id of ['oidc-google', 'oidc-facebook', 'oidc-line', 'login-passkey']) {
        expect((await box(page, `[data-testid="${id}"]`)).height, id).toBeCloseTo(44, 0)
      }
      expect((await box(page, '[data-testid="signin-video-entry"]')).height).toBeCloseTo(44, 0)
      await expect(page.getByTestId('signin-video-sub')).toHaveCount(0)
      // The footer: the four cells in order, the Japanese ones broken where the messages break them.
      const links = page.getByTestId('entry-links').locator('a')
      expect(await links.evaluateAll((all) => all.map((a) => a.textContent))).toEqual([...language.footer])
      for (const dark of [false, true]) {
        await setDark(page, dark)
        await expectOneScreen(page, `start ${dark ? 'dark' : 'light'}`)
      }
      await setDark(page, false)
      // SignInFit<lang> and SignInFitDark<lang> (boardShot keeps the dark one as well).
      await boardShot(page, `㉞2 SignInFit${language.suffix}`, `SignInFit${language.suffix}-390.png`)

      await open(page, '/taker/login?next=%2Fp%2Fboard')
      const from = page.getByTestId('signin-from')
      await expect(from).toBeVisible()
      expect((await from.boundingBox())!.height).toBeCloseTo(62, 0)
      await expect(page.getByTestId('signin-from-title')).toHaveText('普洱生茶与熟茶')
      for (const dark of [false, true]) {
        await setDark(page, dark)
        await expectOneScreen(page, `from ${dark ? 'dark' : 'light'}`)
      }
      await setDark(page, false)
      await boardShot(page, `㉞2 SignInFitFrom${language.suffix}`, `SignInFitFrom${language.suffix}-390.png`)
    })

    test('no footer label is closer than 20 px to the screen\'s edges', async ({ page }) => {
      await boardPage(page, language.providers)
      await open(page, '/taker/login')
      const cells = await page.getByTestId('entry-links').locator('a').all()
      expect(cells).toHaveLength(4)
      const first = (await cells[0].boundingBox())!
      const last = (await cells[3].boundingBox())!
      expect(first.x).toBeGreaterThanOrEqual(19.5)
      expect(last.x + last.width).toBeLessThanOrEqual(390 - 19.5)
      for (const cell of cells) {
        expect(await cell.evaluate((a) => a.scrollWidth <= a.clientWidth), await cell.textContent() ?? '').toBe(true)
      }
      // The smallest phone the spec names (360): the row still fits, nothing wider than the screen.
      await page.setViewportSize({ width: 360, height: 780 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
        .toBeLessThanOrEqual(0)
      for (const cell of cells) {
        expect(await cell.evaluate((a) => a.scrollWidth <= a.clientWidth), `${await cell.textContent()} at 360`).toBe(true)
      }
      const narrowLast = (await cells[3].boundingBox())!
      expect(narrowLast.x + narrowLast.width).toBeLessThanOrEqual(360 - 19.5)
      // The about cell goes to the business site in the interface language, in this tab.
      await expect(cells[0]).toHaveAttribute('href', `/biz/${language.locale.slice(0, 2)}/`)
      await expect(cells[0]).not.toHaveAttribute('target', /.+/)
    })
  })
}

test.describe('㉞2 in zh-CN', () => {
  test.use({ locale: 'zh-CN' })

  test('the appearance and the language keep their boxes in every language', async ({ page }) => {
    await boardPage(page, LANGUAGES[0].providers)
    await open(page, '/taker/login')
    const boxes = async () => ({
      appearance: await box(page, '[data-testid="appearance-switch"]'),
      language: await box(page, '[data-testid="entry-language"]'),
    })
    const zh = await boxes()
    expect(zh.language.width).toBeCloseTo(96, 0)
    expect(zh.language.height).toBeCloseTo(34, 0)
    expect(zh.appearance.width).toBeCloseTo(34, 0)
    expect(zh.language.x + zh.language.width, 'the language 20 px from the right').toBeCloseTo(370, 0)
    for (const name of ['日本語', 'English']) {
      await page.getByTestId('entry-language').click()
      await page.getByRole('option', { name }).click()
      await expect(page.getByTestId('entry-language')).toHaveText(name)
      await page.evaluate(() => document.fonts.ready)
      const now = await boxes()
      for (const key of ['appearance', 'language'] as const) {
        for (const side of ['x', 'y', 'width', 'height'] as const) {
          expect(Math.abs(now[key][side] - zh[key][side]), `${key} ${side} in ${name}`).toBeLessThanOrEqual(0.5)
        }
      }
    }
  })

  test('an address that is not one is said in the hint\'s place; nothing moves', async ({ page }) => {
    await boardPage(page, LANGUAGES[0].providers)
    await open(page, '/taker/login')
    const watched = ['[data-testid="continue-email"]', '[data-slot="entry-field-slot"]',
      '[data-testid="continue-form"] button[type="submit"]', '[data-testid="oidc-google"]',
      '[data-testid="login-passkey"]', '[data-testid="signin-video-entry"]', '[data-slot="entry-footer"]']
    const before = await Promise.all(watched.map((selector) => box(page, selector)))
    await expect(page.getByTestId('continue-field-hint')).toBeVisible()
    await page.getByTestId('continue-email').fill('not-an-address')
    await page.getByTestId('continue-form').locator('button[type="submit"]').click()
    await expect(page.getByText('请输入正确的邮箱地址')).toBeVisible()
    await expect(page.getByTestId('continue-email')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByTestId('continue-field-hint')).toBeHidden()
    const after = await Promise.all(watched.map((selector) => box(page, selector)))
    watched.forEach((selector, i) => {
      for (const side of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(after[i][side] - before[i][side]), `${selector} ${side}`).toBeLessThanOrEqual(0.5)
      }
    })
    await page.mouse.move(0, 0)
    await boardShot(page, '㉞2 SignInFit (the error)', 'SignInFitError-390.png')
  })
})
