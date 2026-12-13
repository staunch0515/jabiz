import type { Page } from '@playwright/test'
import { address, expect, linkIn, mailTo, PASSWORD, prepareQuizbuks, regionOfLocale, test } from './support'

/**
 * S-1 (boards S2 ① ② ⑥, canvas MoDRsYwnA5qxfJyUvs13TC): a new Sponsor signs up at S1b and opens the mailed
 * verification link as a mail client does, in a new tab of the same browser. Nothing is mocked: the real sign-up,
 * Mailpit's mail, the real link page. The earlier test (auth.spec.ts) signed in first and opened the link in the same
 * tab, which hid that the link page asked for a password and left the person signed out.
 */
test.use({ locale: 'zh-CN' })

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

async function signUpAtS1b(page: Page, email: string) {
  await page.goto('/sponsor/signup')
  await page.locator('input[name="displayName"]').fill('陈 云岭')
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(PASSWORD)
  await page.locator('form button[type="submit"]').click()
  // ①: the card of its own, with "send again" and "use another address".
  await expect(page.getByTestId('sign-up-sent')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('sign-up-send-again')).toBeVisible()
  await expect(page.getByTestId('sign-up-other-address')).toBeVisible()
}

test('S2: a new Sponsor verifies from the mail in a new tab and continues the application signed in',
  async ({ page, context, request }) => {
    const email = address('s2-verify')
    await signUpAtS1b(page, email)

    const mail = await mailTo(request, email, /.+/)
    const link = linkIn(mail.text, '/auth/verify-email')
    expect(link.pathname).toBe('/sponsor/auth/verify-email')

    // The mail client opens the link in a new tab of the same browser.
    const tab = await context.newPage()
    await tab.goto(link.pathname + link.search)
    // ②: verified at once, no password and no "someone registered this address" warning.
    await expect(tab.locator('[data-slot="entry-title-icon"]')).toHaveAttribute('data-icon', 'ok')
    await expect(tab.getByRole('heading', { name: '邮箱验证好了' })).toBeVisible()
    await expect(tab.getByText('下一步：看平台的官方视频、答几道题，点亮「成为发起方」，然后填写申请。')).toBeVisible()
    await expect(tab.getByTestId('verify-password-hint')).toHaveCount(0)
    await expect(tab.locator('input[type="password"]')).toHaveCount(0)
    const next = tab.getByTestId('auth-continue')
    await expect(next).toHaveText('继续申请')
    // The session moved: the sign-up tab no longer holds it (it lives in one tab, platform D43).
    expect(await page.evaluate(() => window.sessionStorage.getItem('jabiz.session.sponsor.refresh'))).toBeNull()

    // 「继续申请」 leads to the application, signed in, with the address verified.
    await next.click()
    await expect(tab).toHaveURL(/\/sponsor\/apply$/)
    await expect(tab.getByTestId('verify-email-banner')).toHaveCount(0)

    // ⑥: the link again says straight away that it cannot be used, with the way back to signing in.
    const again = await context.newPage()
    await again.goto(link.pathname + link.search)
    await expect(again.getByRole('heading', { name: '这个链接不能用了' })).toBeVisible()
    await expect(again.getByTestId('invalid-link-back')).toHaveText('回到登录')
    await expect(again.getByTestId('verify-start')).toHaveCount(0)
  })

test('S2: the link opened in another browser still asks for the password (platform D61 item 4)',
  async ({ page, browser, request }) => {
    const email = address('s2-other')
    await signUpAtS1b(page, email)
    const mail = await mailTo(request, email, /.+/)
    const link = linkIn(mail.text, '/auth/verify-email')

    // Another browser (or device) has none of the registrant's tabs: whoever holds the mailbox proves the password.
    const other = await browser.newContext({ locale: 'zh-CN' })
    await regionOfLocale(other, 'zh-CN')
    try {
      const tab = await other.newPage()
      await tab.goto(link.pathname + link.search)
      await tab.getByTestId('verify-start').click()
      await expect(tab.getByTestId('verify-password-hint')).toBeVisible()
    } finally {
      await other.close()
    }
  })
