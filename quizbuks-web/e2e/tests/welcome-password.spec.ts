import type { Page } from '@playwright/test'
import { address, expect, linkIn, mailTo, PASSWORD, prepareQuizbuks, test } from './support'
import { boardShot } from './boards'

/*
 * Board ㉟b2 (v293, 2026-12-22; platform D101): the mailed link's last step of signing up asks for a password, in
 * Chinese, Japanese and English at 390 px, with the error for a password one character short. The page is the real
 * one: "continue" with a new address, the mailed link, the welcome step.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const BOARDS = [
  { language: 'zh', locale: 'zh-CN', file: 'WelcomePassword',
    hint: '至少 10 个字。下次可以用邮箱和这个密码登录。', error: '至少要 10 个字（现在 9 个）' },
  { language: 'ja', locale: 'ja-JP', file: 'WelcomePasswordJa',
    hint: '10 文字以上。次回からメールアドレスとこのパスワードでログインできます。',
    error: '10 文字以上にしてください（いま 9 文字）' },
  { language: 'en', locale: 'en-US', file: 'WelcomePasswordEn',
    hint: 'At least 10 characters. Next time you can sign in with your email and this password.',
    error: 'Use at least 10 characters (now 9)' },
] as const

async function toWelcome(page: Page, email: string) {
  await page.goto('/taker/login')
  await page.getByTestId('continue-email').fill(email)
  await page.getByTestId('continue-form').locator('button[type="submit"]').click()
  await expect(page.getByTestId('continue-link-sent')).toBeVisible()
  const mail = await mailTo(page.request, email, /./)
  const link = linkIn(mail.text, '/auth/email-link')
  await page.goto(link.pathname + link.search)
  await expect(page.getByTestId('welcome')).toBeVisible()
}

/**
 * The screen as the board draws it (390 × 844, the bar at its bottom), from the top of the page, or scrolled to its end
 * (the error line above the bar).
 */
async function shot(page: Page, name: string, file: string, end = false) {
  await expect(page.locator('[data-testid$="-loading"]')).toHaveCount(0)
  await page.evaluate((toEnd) => window.scrollTo(0, toEnd ? document.documentElement.scrollHeight : 0), end)
  await page.waitForTimeout(400)
  await boardShot(page, name, file)
}

/**
 * The bar stands at the bottom of the screen while the content goes on under it, and covers nothing: scrolled to the
 * end, the last of the content (the password's error line) is above the bar.
 */
async function barCoversNothing(page: Page) {
  const bar = page.getByTestId('profile-bar')
  await page.evaluate(() => window.scrollTo(0, 0))
  const height = page.viewportSize()!.height
  const top = (await bar.boundingBox())!
  if (await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 1)) {
    expect(Math.round(top.y + top.height)).toBeLessThanOrEqual(height)
    expect(Math.round(top.y + top.height)).toBeGreaterThanOrEqual(height - 1)
  }
  await page.getByTestId('welcome-password-error').evaluate((element) =>
    element.scrollIntoView({ block: 'center' }))
  await page.evaluate(() => window.scrollBy(0, 10_000))
  const last = (await page.getByTestId('welcome-password-error').boundingBox())!
  const below = (await bar.boundingBox())!
  expect(last.y + last.height).toBeLessThanOrEqual(below.y + 0.5)
  // Each field can be brought above the bar.
  for (const id of ['profile-name', 'welcome-password-input']) {
    await page.getByTestId(id).evaluate((element) => element.scrollIntoView({ block: 'center' }))
    const box = (await page.getByTestId(id).boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual((await bar.boundingBox())!.y)
  }
}

for (const board of BOARDS) {
  test.describe(`㉟b2 in ${board.language} at 390 px`, () => {
    test.use({ locale: board.locale, viewport: { width: 390, height: 844 }, hasTouch: true })

    test(`㉟b2 ${board.file}: the password on the welcome step, and too short`, async ({ page }) => {
      test.setTimeout(180_000)
      const email = address(`pw-${board.language}`)
      await toWelcome(page, email)
      const field = page.getByTestId('welcome-password')
      await expect(field).toBeVisible()
      await expect(page.getByTestId('welcome-password-hint')).toHaveText(board.hint)
      // The error line is there, empty and invisible, before any error (no jump).
      await expect(page.getByTestId('welcome-password-error')).toBeHidden()
      await page.getByTestId('profile-name').fill(board.language === 'en' ? 'Mei' : board.language === 'ja' ? '佐藤' : '林小满')
      await page.getByTestId('profile-terms').click()
      await shot(page, `㉟b2 ${board.file}`, `35b2-welcome-password-${board.language}-390.png`)
      await barCoversNothing(page)
      // A small phone too (iPhone SE's 568): the content scrolls above the bar.
      await page.setViewportSize({ width: 390, height: 568 })
      await barCoversNothing(page)
      await page.setViewportSize({ width: 390, height: 844 })

      await page.getByTestId('welcome-password-input').fill('kyoto2026')
      await page.getByTestId('profile-save').click()
      await expect(page.getByTestId('welcome-password-error')).toHaveText(board.error)
      // The eye shows what was typed (and hides it again when the form is sent).
      await page.getByTestId('password-reveal').click()
      await expect(page.getByTestId('welcome-password-input')).toHaveAttribute('type', 'text')
      await shot(page, `㉟b2 ${board.file} (too short)`, `35b2-welcome-password-short-${board.language}-390.png`, true)

      await page.getByTestId('welcome-password-input').fill(PASSWORD)
      await page.getByTestId('profile-save').click()
      await expect(page).not.toHaveURL(/email-link/)
    })
  })
}
