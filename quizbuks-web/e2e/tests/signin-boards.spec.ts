import type { Page } from '@playwright/test'
import { address, expect, linkIn, mailTo, prepareQuizbuks, setDark, signIn, takerWithPassword, test, verifiedUser } from './support'
import { boardShot } from './boards'

/*
 * Q122b: the sign-in boards (㉞ ㉞b ㉞c ㉞d ㉞e ㉟ ㉟i) and the help and About boards (㊲ ㊳ ㊳b ㊳c) at 390 px in Chinese,
 * for the pull request's table (`*-390.png`; ㊴ is in maintenance.spec.ts). The test system has no identity provider:
 * the providers' list is answered here with the three the boards draw, labelled as the settings label them, and ㉞b's
 * quiz with the board's card (the public template's answer); everything else is the application's.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** A screenshot kept under the name of the pull request's table, light and dark (`boardShot`), and attached. */
async function shot(page: Page, name: string, file: string) {
  // The pointer off the page's buttons: a click leaves it over whatever took the clicked button's place (hovered).
  await page.mouse.move(0, 0)
  await boardShot(page, name, file)
}

/** The three providers of the boards, in the settings' Chinese labels. */
async function providers(page: Page) {
  await page.route('**/api/auth/oidc/providers**', (route) => route.fulfill({ json: [
    { id: 'google', kind: 'google', label: '用 Google 继续' },
    { id: 'facebook', kind: 'facebook', label: '用 Facebook 继续' },
    { id: 'line', kind: 'line', label: '用 LINE 继续' },
  ] }))
}

test.describe('the sign-in, help and About boards at 390 px, in Chinese (screenshots for the pull request)', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 } })

  test('㉞ ㉞b ㉟ ㉞c ㉞d ㉞e', async ({ page }) => {
    await providers(page)
    await page.route('**/api/public/queries/qb.public.publication**', (route) => route.fulfill({ json: {
      items: [{ publicationId: 'board', name: '一片叶子背后的山', quizTitle: '一片叶子背后的山',
        sponsorCompany: '云岭茶舍（样板）', cover: null }], offset: 0, limit: 1 } }))
    await page.goto('/taker/login')
    await expect(page.getByTestId('signin-slogan')).toHaveText('知识｜答题｜成就')
    await expect(page.getByTestId('continue-field-hint')).toBeVisible()
    // The line between the providers and the address says only "或" (Q122b2).
    await expect(page.getByText('或', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('或通过以下方式登录')).toHaveCount(0)
    // P12 (board ㉞; Chinese puts the address first, Q50): the address, 或, the providers, the passkey as one of their
    // pills with the board's person-and-key sign; no way to the Sponsor pages.
    const ways = page.locator('[data-slot="entry-form"]').locator(['continue-form', 'login-or-after', 'oidc-buttons',
      'login-passkey'].map((id) => `[data-testid="${id}"]`).join(','))
    await expect(ways).toHaveCount(4)
    await expect(page.getByText('或', { exact: true })).toHaveCount(1)
    expect(await ways.evaluateAll((all) => all.map((each) => (each as HTMLElement).dataset.testid)))
      .toEqual(['continue-form', 'login-or-after', 'oidc-buttons', 'login-passkey'])
    await expect(page.getByTestId('login-passkey')).toHaveText('用通行密钥登录')
    await expect(page.getByTestId('login-passkey').locator('svg.lucide-user-round-key')).toHaveCount(1)
    await expect(page.getByTestId('entry-other')).toHaveCount(0)
    await shot(page, '㉞ SignIn', 'SignIn-390.png')

    await page.goto('/taker/login?next=%2Fp%2Fboard')
    await expect(page.getByTestId('signin-from-title')).toHaveText('一片叶子背后的山')
    await shot(page, '㉞b SignInFrom', 'SignInFrom-390.png')

    // ㉟ with an address of a known mail service, so that "打开邮箱" shows (Q122b2); the link's request is answered
    // here, so no mail is written for it.
    const email = address('board-sent').replace(/@example\.com$/, '@gmail.com')
    await page.route('**/api/auth/email-link', (route) => route.request().method() === 'POST'
      ? route.fulfill({ status: 204 }) : route.fallback())
    await page.getByTestId('continue-email').fill(email)
    await page.getByTestId('continue-form').locator('button[type="submit"]').click()
    await expect(page.getByTestId('continue-link-sent')).toContainText(email)
    await expect(page.getByRole('heading', { name: '去邮箱点链接' })).toBeVisible()
    await expect(page.getByTestId('continue-open-mailbox')).toHaveText('打开邮箱')
    await expect(page.getByTestId('continue-open-mailbox')).toHaveAttribute('href', 'https://mail.google.com/mail/')
    // P12 (board ㉟): no mark and name, ✉ in the title's line, 打开邮箱 in words only. Hidden, they keep their place
    // (需求方 2026-12-19: the column does not jump from ㉞ to ㉟; platform 17zz63); ㉞2: the appearance and the language
    // stay at the brand row's right.
    await expect(page.locator('[data-slot="entry-brand"]')).toHaveCSS('visibility', 'hidden')
    await expect(page.locator('[data-slot="entry-brand-row"] [data-slot="entry-controls"]')).toBeVisible()
    await expect(page.getByRole('heading', { name: '去邮箱点链接' }).locator('[data-icon="mail"]')).toBeVisible()
    await expect(page.getByTestId('continue-open-mailbox').locator('svg')).toHaveCount(0)
    // ㉟'s foot (board check of P12): 没收到？ at the bottom of the page, well below the last button.
    const spamBox = (await page.getByTestId('continue-check-spam').boundingBox())!
    const formBox = (await page.locator('[data-slot="entry-form"]').boundingBox())!
    const lastButton = (await page.getByRole('button', { name: '换一个邮箱' }).boundingBox())!
    expect(formBox.y + formBox.height - (spamBox.y + spamBox.height)).toBeLessThan(40)
    // Well below it: 77 px at 844 px high since the hidden brand row keeps its 29 px (需求方 2026-12-19, decision A).
    expect(spamBox.y - (lastButton.y + lastButton.height)).toBeGreaterThan(60)
    await shot(page, '㉟ MailSent', 'MailSent-390.png')

    await page.getByTestId('continue-use-password').click()
    await expect(page.getByTestId('continue-password')).toBeVisible()
    await expect(page.getByTestId('signin-password-hint')).toBeVisible()
    // ㉞c (board check of P21c): "还没有账号的…" at the foot of the page, well below the last button. The footer's
    // rows of ㉞g (17zz59) are taller than the old line, so at 844 px the space above the hint is 78 px, not over 80:
    // "well below" is more than two of the form's gaps.
    const hintBox = (await page.getByTestId('signin-password-hint').boundingBox())!
    const stepForm = (await page.locator('[data-slot="entry-form"]').boundingBox())!
    const mailButton = (await page.getByTestId('continue-use-link').boundingBox())!
    expect(stepForm.y + stepForm.height - (hintBox.y + hintBox.height)).toBeLessThan(40)
    expect(hintBox.y - (mailButton.y + mailButton.height)).toBeGreaterThan(48)
    // ㉞c dark: the password field is a line with no fill, as the app's own fields (⑲d).
    await setDark(page, true)
    await expect(page.getByTestId('continue-password')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await setDark(page, false)
    await shot(page, '㉞c PasswordStep', 'PasswordStep-390.png')

    await page.getByTestId('continue-password').fill('not-the-password-1')
    await page.getByTestId('continue-password-step').locator('form button[type="submit"]').click()
    await expect(page.getByText('邮箱或密码不对。')).toBeVisible()
    // ㉞d draws no "还没有账号的…" (Q122b2, the requester: as the board).
    await expect(page.getByTestId('signin-password-hint')).toBeHidden()
    // 2026-12-16: in its place, the same sentence for every refusal on an account signed up by a mailed link.
    await expect(page.getByTestId('signin-no-password-hint')).toBeVisible()
    await shot(page, '㉞d PasswordWrong', 'PasswordWrong-390.png')

    // ㉞e from ㉞c's "忘记密码": the address comes along (Q122b2).
    await page.getByTestId('forgot-password').click()
    await expect(page.getByText('用邮件链接或 Google / Apple / Facebook / LINE 注册、从没设过密码的，也在这里设第一个密码。'))
      .toBeVisible()
    await expect(page.getByLabel('邮箱', { exact: true })).toHaveValue(email)
    await shot(page, '㉞e ForgotPassword', 'ForgotPassword-390.png')

    // ㉞f: the reset link sent (the same page for any address), with an address of a known mail service so that
    // 打开邮箱 shows; the request is answered here. 打开邮箱 in words, 没收到？ at the foot of the page.
    const known = address('board-reset').replace(/@example\.com$/, '@gmail.com')
    await page.route('**/api/auth/password-reset/request', (route) => route.request().method() === 'POST'
      ? route.fulfill({ status: 202 }) : route.fallback())
    await page.getByLabel('邮箱', { exact: true }).fill(known)
    await page.getByTestId('password-reset').locator('form button[type="submit"]').click()
    await expect(page.getByTestId('reset-address')).toHaveText(known)
    await expect(page.getByTestId('reset-open-mailbox')).toHaveText('打开邮箱')
    await expect(page.getByTestId('reset-open-mailbox').locator('svg')).toBeHidden()
    const resetSpam = (await page.getByTestId('reset-check-spam').boundingBox())!
    const resetForm = (await page.locator('[data-slot="entry-form"]').boundingBox())!
    const resetBack = (await page.getByTestId('reset-back').boundingBox())!
    expect(resetForm.y + resetForm.height - (resetSpam.y + resetSpam.height)).toBeLessThan(40)
    expect(resetSpam.y - (resetBack.y + resetBack.height)).toBeGreaterThan(80)
    await shot(page, '㉞f ForgotSent', 'ForgotSent-390.png')
  })

  test('㉟f: a link that no longer works keeps "在另一台设备上…" at the foot of the page', async ({ page }) => {
    await page.goto('/taker/auth/email-link?token=no-such-token-0000')
    const line = page.getByTestId('email-link-other-device')
    await expect(line).toHaveText('在另一台设备上已经点过这个链接的，那台设备已经登录了。')
    const lineBox = (await line.boundingBox())!
    const form = (await page.locator('[data-slot="entry-form"]').boundingBox())!
    const back = (await page.getByTestId('email-link-other-ways').boundingBox())!
    expect(form.y + form.height - (lineBox.y + lineBox.height)).toBeLessThan(40)
    expect(lineBox.y - (back.y + back.height)).toBeGreaterThan(80)
    await shot(page, '㉟f LinkExpired', 'LinkExpired-390.png')
  })

  test('㉟i: a Sponsor\'s address continues as a Learner with the same account', async ({ page, request }) => {
    // A Sponsor whose account is in Chinese: the mailed link opens its page in the account's language (D99).
    const email = await verifiedUser(request, 'sponsor', 'Board sponsor', 'zh')
    await page.goto('/taker/login')
    await page.getByTestId('continue-email').fill(email)
    await page.getByTestId('continue-form').locator('button[type="submit"]').click()
    await expect(page.getByTestId('continue-link-sent')).toContainText(email)
    const mail = await mailTo(request, email, /link|登录/i)
    const link = linkIn(mail.text, '/auth/email-link')
    await page.goto(link.pathname + link.search)
    await expect(page.getByTestId('email-link-join')).toContainText('的发起方那边用着')
    await shot(page, '㉟i JoinEntry', 'JoinEntry-390.png')
  })

  test('㊲ ㊳ ㊳b ㊳c, signed in', async ({ page, request }) => {
    const email = await takerWithPassword(request, 'Board help')
    await signIn(page, '/taker/', email)
    await page.goto('/taker/help')
    await expect(page.getByTestId('help-ask-row')).toBeVisible()
    await expect(page.locator('[data-state="loading"]')).toHaveCount(0)
    await expect(page.getByTestId('footer-rows')).toHaveCount(0)
    await shot(page, '㊲ Help', 'Help-390.png')

    await page.goto('/taker/about')
    await expect(page.getByTestId('about-version')).toBeVisible()
    await expect(page.getByTestId('footer-rows')).toHaveCount(0)
    await shot(page, '㊳ About', 'About-390.png')

    await page.getByTestId('about-row-licenses').click()
    await expect(page.getByTestId('oss-package').first()).toBeVisible()
    await shot(page, '㊳b OssLicenses', 'OssLicenses-390.png')

    await page.getByTestId('oss-package').filter({ hasText: /^react\d/ }).click()
    await expect(page.getByTestId('oss-text')).toBeVisible()
    await shot(page, '㊳c OssLicense', 'OssLicense-390.png')
  })
})
