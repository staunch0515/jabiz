import type { Page } from '@playwright/test'
import { accessibleInBoth, address, expect, expectAccessible, linkIn, mailHtml, mailsTo, mailTo, PASSWORD, prepareQuizbuks, setAppearance, setDark, signIn, test, verifiedUser, withoutPassword } from './support'
import { boardShot } from './boards'
import { taker } from './play'

/*
 * Q121f (boards ㉖ ㉖b ㉖c ㉖d ㉗ ㉗b ㉙ ㉙b ㉚ ㉚b ㉛ ㉜ ㉟b ㉟c ㉟d): the settings group at 390 px in Chinese, for the pull
 * request's table. The Taker, their profile and their sign-ins are real. The account's deletion is off in this
 * environment (it needs the maintenance connection, `QB_APP_ACCOUNT_DELETION`): its status is answered here as an
 * entry that allows it would answer, open and then pending. The blocks list is answered with the board's two rows, and
 * the unsubscribe link's answer (D92: the template's name and the masked address) is a success, and so is its undo; the
 * rest is the server's own.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** A screenshot kept under the name of the pull request's table, light and dark (`boardShot`), and attached. */
async function shot(page: Page, name: string, file: string, fullPage = false) {
  // The grey placeholders gone and the transitions over before the picture.
  await expect(page.locator('[data-testid$="-loading"]')).toHaveCount(0)
  await page.waitForTimeout(400)
  await boardShot(page, name, file, { fullPage })
}

const DAY = 86_400_000
/** The identity providers as an entry offering Google answers them (boards ㉙ ㉙b). */
const GOOGLE = [{ id: 'google', kind: 'google', label: 'Google' }]

test.describe('the settings boards at 390 px, in Chinese (screenshots for the pull request)', () => {
  test.use({ locale: 'zh-CN', viewport: { width: 390, height: 844 }, hasTouch: true })

  test('㉖+ ㉖+b 外观 ㉗ ㉗b ㉙ ㉚ ㉛ ㉜ ㉖b ㉖c', async ({ page, request }) => {
    test.setTimeout(300_000)
    const me = await taker(request, '林小满')
    let pending = false
    await page.route('**/api/auth/account/deletion', async (route) => {
      if (route.request().method() !== 'GET') return route.fulfill({ status: 204 })
      const now = Date.now()
      // ㉖b's line, as the server says it for a Taker with Kudos and a prize to collect (TakerErasure).
      return route.fulfill({ json: { available: true, pending: pending
        ? { requestedTime: new Date(now).toISOString(), dueTime: new Date(now + 14 * DAY).toISOString() } : null,
      notices: pending ? [] : [{ code: 'qb.kudos-and-rewards-left',
        message: '你还有 120 平台支付学分和 1 份待领的奖品。删除后就不能再转出或领取。' }] } })
    })
    await page.route('**/api/queries/qb.app.blocks', (route) => route.fulfill({ json: { items: [
      { blockId: 'b1', kind: 'SPONSOR', objectId: 's1', name: '华擎重工集团', publicationId: null,
        createdAt: new Date().toISOString() },
      { blockId: 'b2', kind: 'QUIZ', objectId: 'q1', name: '重型机械安全常识', publicationId: null,
        createdAt: new Date().toISOString() },
    ], offset: 0, limit: 100 } }))
    await signIn(page, '/taker/', me.email)

    await page.goto('/taker/settings')
    await expect(page.getByTestId('me-settings')).toBeVisible()
    await expect(page.getByTestId('account-menu-delete')).toBeVisible()
    // ㉖+ (v262): the account's block on top, 52 px rows with the value at the right, the texts 40 px, deleting 44 px.
    await expect(page.getByTestId('account-name')).toHaveText('林小满')
    const height = async (testId: string) => (await page.getByTestId(testId).boundingBox())!.height
    // ⑦e2b (v292): the account's row without a picture, 68 px.
    expect(await height('settings-account')).toBeCloseTo(68, 0)
    expect(await height('account-menu-mail')).toBeCloseTo(52, 0)
    expect(await height('account-menu-id')).toBeCloseTo(62, 0)
    expect(await height('account-menu-terms')).toBeCloseTo(40, 0)
    expect(await height('account-menu-delete')).toBeCloseTo(44, 0)
    await expect(page.getByTestId('account-menu-language')).toContainText('中文')
    await expect(page.getByTestId('account-menu-appearance')).toContainText('跟随系统')
    await shot(page, '㉖+ SettingsNew', '26-settings-390.png')
    await shot(page, '㉖+ SettingsNew（整页）', '26-settings-full-390.png', true)
    await accessibleInBoth(page, '㉖+ SettingsNew')

    await page.getByTestId('account-menu-language').click()
    await expect(page.getByTestId('language-lead')).toHaveText('页面和寄给你的邮件都用这种语言，知识问答也尽量用它。')
    await expect(page.getByTestId('language-zh')).toHaveAttribute('data-state', 'checked')
    expect(await height('language-ja')).toBeCloseTo(56, 0)
    await shot(page, '㉖+b SettingsLanguage', '26plus-b-language-390.png')
    await accessibleInBoth(page, '㉖+b SettingsLanguage')

    await page.goto('/taker/account/appearance')
    // The checks in both appearances above leave it light.
    await expect(page.getByTestId('appearance-light')).toHaveAttribute('data-state', 'checked')
    await shot(page, '外观（㉖+b 的样子）', '26plus-appearance-390.png')
    await accessibleInBoth(page, '外观')

    await page.goto('/taker/account/profile')
    await expect(page.getByTestId('profile-name')).toBeVisible()
    await shot(page, '㉗ SetProfile', '27-profile-390.png')
    // ㉗b is the page's lower half: scrolled there (a full-page picture would draw the fixed "Save" bar and the bottom
    // menu in its middle).
    await page.getByTestId('answered-sponsors').scrollIntoViewIfNeeded()
    await page.mouse.wheel(0, 2000)
    await shot(page, '㉗b SetProfileSponsors', '27b-profile-390.png')

    // The test system has no identity provider: answered as one offering Google would (the board's row).
    await page.route('**/api/auth/oidc/providers**', (route) => route.fulfill({ json: GOOGLE }))
    await page.goto('/taker/account/security')
    await expect(page.getByTestId('sign-in').first()).toBeVisible()
    await expect(page.getByTestId('security-identities')).toContainText('Google')
    await shot(page, '㉙ SetSecurity', '29-security-390.png')
    await page.unroute('**/api/auth/oidc/providers**')

    await page.goto('/taker/account/mail')
    await expect(page.getByTestId('mail-footnote')).toBeVisible()
    // T2: the table of kinds by push and mail, each cell the server's preference; a mail cell round-trips.
    await expect(page.getByTestId('notify-row')).toHaveCount(5)
    const prizesMail = page.getByTestId('notify-mail-prizes')
    await expect(prizesMail).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByTestId('notify-mail-invitations')).toBeEnabled()
    // The board draws these mail cells off until the Taker turns them on (D90).
    for (const kind of ['replies', 'sponsors', 'platform']) {
      await expect(page.getByTestId(`notify-mail-${kind}`)).toHaveAttribute('aria-checked', 'false')
    }
    // One language for the app and the mail (the requester, 2026-12-13, over the board's mail-language row): none here.
    await expect(page.getByTestId('notify-language')).toHaveCount(0)
    // Off cells are the pale outline; the push cells, with no push service here, are fainter still.
    await expect(page.getByTestId('notify-mail-replies')).toHaveAttribute('data-state', 'off')
    await expect(page.getByTestId('notify-push-prizes')).toHaveAttribute('data-state', 'disabled')
    await shot(page, '㉚ SetNotify', '30-notify-390.png')
    await shot(page, '㉚ SetNotify（整页）', '30-notify-full-390.png', true)
    await accessibleInBoth(page, '㉚ SetNotify')
    await setDark(page, true)
    await shot(page, '㉚ SetNotify（暗）', '30-notify-dark-390.png')
    await setDark(page, false)
    await prizesMail.click()
    await expect(prizesMail).toHaveAttribute('aria-checked', 'false')
    await page.reload()
    await expect(page.getByTestId('notify-mail-prizes')).toHaveAttribute('aria-checked', 'false')
    await page.getByTestId('notify-mail-prizes').click()
    await expect(page.getByTestId('notify-mail-prizes')).toHaveAttribute('aria-checked', 'true')

    await page.goto('/taker/account/blocks')
    await expect(page.getByTestId('block-list-item').first()).toBeVisible()
    await shot(page, '㉛ SetBlocks', '31-blocks-390.png')

    await page.goto('/taker/account/preferences')
    await expect(page.getByTestId('prefs-currency')).toBeVisible()
    // v262: only the currency, the sound and installing (the switch for other languages' quizzes is gone: the
    // requester, 2026-12-01 and 2026-12-15, the quizzes follow the interface language).
    await expect(page.getByTestId('prefs-others')).toHaveCount(0)
    await expect(page.getByTestId('prefs-language')).toHaveCount(0)
    await expect(page.getByTestId('prefs-appearance')).toHaveCount(0)
    await shot(page, '㉜ SetApp', '32-app-390.png')

    await page.goto('/taker/account/delete')
    await expect(page.getByTestId('deletion-lead')).toBeVisible()
    await expect(page.getByTestId('deletion-notice')).toHaveText(
      '你还有 120 平台支付学分和 1 份待领的奖品。删除后就不能再转出或领取。')
    await expect(page.getByTestId('deletion-notice').locator('b')).toHaveText(['120 平台支付学分', '1 份待领的奖品'])
    // Walk 12-08: no checklist and no second paragraph about the fourteen days.
    await expect(page.getByTestId('account-delete-page').getByRole('checkbox')).toHaveCount(0)
    await expect(page.getByTestId('account-delete-page')).not.toContainText('你可以申请删除账号')
    await expect(page.getByTestId('account-deletion-start')).toBeVisible()
    for (const appearance of ['light', 'dark'] as const) {
      await setAppearance(page, appearance)
      await setDark(page, appearance === 'dark')
      await expectAccessible(page, `26b delete ${appearance}`)
      await shot(page, `㉖b DeleteAccount (${appearance})`, appearance === 'light' ? '26b-delete-390.png' : '26b-delete-dark-390.png')
      await shot(page, `㉖b DeleteAccount（整页，${appearance}）`,
        appearance === 'light' ? '26b-delete-full-390.png' : '26b-delete-full-dark-390.png', true)
    }
    await setAppearance(page, 'light')
    await setDark(page, false)

    pending = true
    await page.reload()
    await expect(page.getByTestId('deletion-pending-title')).toHaveText(/^账号将在 \d+月\d+日 删除$/)
    await expect(page.getByTestId('deletion-pending-since')).toHaveText(/^\d+月\d+日申请。在那之前账号照常能用。$/)
    await expect(page.getByTestId('account-deletion-withdraw')).toHaveText('撤回，不删了')
    for (const appearance of ['light', 'dark'] as const) {
      await setAppearance(page, appearance)
      await setDark(page, appearance === 'dark')
      await expectAccessible(page, `26c pending ${appearance}`)
      await shot(page, `㉖c DeletePending (${appearance})`, appearance === 'light' ? '26c-pending-390.png' : '26c-pending-dark-390.png')
    }
    await setAppearance(page, 'light')
    await setDark(page, false)
  })

  test('㉟b ㉟c ㉟d: the welcome step, the country and the city', async ({ page, request }) => {
    test.setTimeout(180_000)
    const email = await verifiedUser(request, 'app', '林小满')
    await signIn(page, '/taker/', email)
    await page.goto('/taker/welcome')
    await expect(page.getByTestId('welcome')).toBeVisible()
    await expect(page.getByTestId('profile-name')).toBeVisible()
    await shot(page, '㉟b Welcome', '35b-welcome-390.png')

    await page.getByTestId('profile-country').click()
    await expect(page.getByTestId('country-sheet')).toBeVisible()
    await shot(page, '㉟c CountryPick', '35c-country-390.png')
    await page.getByTestId('country-sheet').getByTestId('country-JP').first().click()
    await expect(page.getByTestId('country-sheet')).toHaveCount(0)

    await page.getByTestId('profile-city-other').click()
    await expect(page.getByTestId('city-sheet')).toBeVisible()
    await shot(page, '㉟d CityPick', '35d-city-390.png')
  })

  test('㉙b: an account that never set a password (Q121f2)', async ({ page, request }) => {
    test.setTimeout(180_000)
    // Signed up as a new taker does it now, by the mailed link (with a password since ㉟b2); the account is then
    // shown as one without a password (`withoutPassword`), as one made through Google or before ㉟b2.
    const email = address('nopassword')
    await page.goto('/taker/login')
    await page.getByTestId('continue-email').fill(email)
    await page.getByTestId('continue-form').locator('button[type="submit"]').click()
    await expect(page.getByTestId('continue-link-sent')).toBeVisible()
    const mail = await mailTo(request, email, /./)
    const link = linkIn(mail.text, '/auth/email-link')
    await page.goto(link.pathname + link.search)
    // T3 (board ㉟b at the link): the name asked once, with where one lives and the texts.
    await expect(page.getByTestId('welcome')).toBeVisible()
    await page.getByTestId('profile-name').fill('林小满')
    await expect(page.getByTestId('profile-country')).toBeVisible()
    // The texts are in effect (`prepareQuizbuks`), perhaps only seconds ago: the step asks for them all the same.
    await page.getByTestId('profile-terms').click()
    await page.getByTestId('welcome-password-input').fill(PASSWORD)
    await page.getByTestId('profile-save').click()
    await expect(page.getByTestId('home')).toBeVisible()

    await withoutPassword(page)
    await page.route('**/api/auth/oidc/providers**', (route) => route.fulfill({ json: GOOGLE }))
    await page.goto('/taker/account/security')
    await expect(page.getByTestId('security-identities')).toContainText('Google')
    const row = page.getByTestId('security-password')
    await expect(row).toHaveAttribute('data-state', 'none')
    await expect(row).toContainText('还没设过 · 设一个密码')
    await expect(page.getByTestId('security-mfa')).toContainText('未开启')
    await shot(page, '㉙b SetSecurityNoPassword', '29b-security-no-password-390.png')

    // The row leads to ㉞e with the address filled in.
    await row.click()
    await expect(page).toHaveURL(/\/taker\/password-reset$/)
    await expect(page.getByRole('textbox').first()).toHaveValue(email)
    await shot(page, '㉙b → ㉞e ForgotPassword', '29b-forgot-390.png')
  })

  test('㉖e ㉖f: deleting an account that has no password, by the mailed link', async ({ page, request }) => {
    test.setTimeout(240_000)
    // On an instance whose app entry lets accounts be deleted (`QB_APP_ACCOUNT_DELETION`, which needs the maintenance
    // connection) everything is the server's own: the mail, its link and the request it makes. Elsewhere (CI) the
    // deletion's status and the link's 202 are answered as such an instance answers them, and no mail comes.
    const real = process.env.QB_APP_ACCOUNT_DELETION === 'true'
    // A Taker signed up by the mailed link, in Chinese, seen as one without a password (board ㉖e's "你用邮件登录";
    // `withoutPassword`: since ㉟b2 the link's sign-up sets one).
    const email = address('tanaka')
    const asked = await request.post('/api/auth/email-link', { data: { email, entry: 'app', locale: 'zh' } })
    expect(asked.status(), await asked.text()).toBe(202)
    const opened = await request.post('/api/auth/email-link/confirm', { data: {
      token: linkIn((await mailTo(request, email, /./)).text, '/auth/email-link').searchParams.get('token'),
      displayName: '田中', locale: 'zh', password: PASSWORD } })
    expect(opened.status(), await opened.text()).toBe(200)
    await withoutPassword(page)
    await page.goto('/taker/login')
    await page.getByTestId('continue-email').fill(email)
    await page.getByTestId('continue-form').locator('button[type="submit"]').click()
    await expect(page.getByTestId('continue-link-sent')).toBeVisible()
    await expect.poll(async () => (await mailsTo(request, email)).length).toBeGreaterThan(1)
    const signInLink = linkIn((await mailTo(request, email, /./)).text, '/auth/email-link')
    await page.goto(signInLink.pathname + signInLink.search)
    // The link's page signs in on a press (a mail scanner opening it signs nobody in).
    await page.getByRole('button', { name: '登录', exact: true }).click()
    await expect(page).not.toHaveURL(/auth\/email-link/)

    // ㉖b's line as the server says it for a Taker with Kudos and a prize to collect (TakerErasure); a new Taker has
    // neither, so the status carries it. The request itself is the server's.
    const notice = { code: 'qb.kudos-and-rewards-left', message: '你还有 120 平台支付学分和 1 份待领的奖品。删除后就不能再转出或领取。' }
    const status = async (route: import('@playwright/test').Route) => {
      if (route.request().method() !== 'GET') return route.continue()
      if (!real) return route.fulfill({ json: { available: true, pending: null, notices: [notice] } })
      const answer = await route.fetch()
      const body = await answer.json()
      return route.fulfill({ response: answer, json: body.pending ? body : { ...body, notices: [notice] } })
    }
    await page.route('**/api/auth/account/deletion', status)
    if (!real) await page.route('**/api/auth/account-deletion', (route) => route.fulfill({ status: 202 }))

    await page.goto('/taker/account/delete')
    const lead = page.getByTestId('deletion-mail-lead')
    await expect(lead).toHaveText(`你用邮件登录，账号没有密码。我们把确认链接寄到 ${email}，点邮件里的链接就申请删除。`)
    await expect(lead.locator('b')).toHaveText(email)
    await expect(page.getByTestId('deletion-notice').locator('b')).toHaveText(['120 平台支付学分', '1 份待领的奖品'])
    await expect(page.getByTestId('account-deletion-start')).toHaveCount(0)
    await expect(page.getByTestId('deletion-mail-send')).toHaveText('寄确认邮件')
    await expect(page.getByTestId('deletion-wallet')).toHaveText('先去转出学分')
    for (const appearance of ['light', 'dark'] as const) {
      await setAppearance(page, appearance)
      await setDark(page, appearance === 'dark')
      await expectAccessible(page, `26e delete by mail ${appearance}`)
      await shot(page, `㉖e DeleteAccountMail (${appearance})`, `26e-delete-mail${appearance === 'dark' ? '-dark' : ''}-390.png`, true)
    }
    await setAppearance(page, 'light')
    await setDark(page, false)

    await page.getByTestId('deletion-mail-send').click()
    const sent = page.getByTestId('deletion-mail-sent')
    await expect(sent).toHaveText(`确认邮件已寄到 ${email}。点邮件里的链接，就申请删除。`)
    await expect(page.getByTestId('deletion-mail-resend')).toHaveText('没收到，再寄一次')
    await expect(page.getByTestId('deletion-wallet')).toHaveCount(0)
    for (const appearance of ['light', 'dark'] as const) {
      await setAppearance(page, appearance)
      await setDark(page, appearance === 'dark')
      await expectAccessible(page, `26f mail sent ${appearance}`)
      await shot(page, `㉖f DeleteAccountMailSent (${appearance})`, `26f-mail-sent${appearance === 'dark' ? '-dark' : ''}-390.png`, true)
    }
    await setAppearance(page, 'light')
    await setDark(page, false)
    if (!real) return

    // The mail the platform sends (its template, in the account's language), and its link: ㉖d's page, which asks.
    const mail = await mailTo(request, email, /删除你的账号/)
    const html = await mailHtml(request, (await mailsTo(request, email)).find((m) => m.Subject === mail.subject)!.ID)
    const letter = await page.context().newPage()
    await letter.setContent(html)
    await shot(letter, '㉖f the mail', '26f-mail-390.png', true)
    await letter.close()
    const link = linkIn(mail.text, '/auth/account-deletion')
    expect(link.pathname).toBe('/taker/auth/account-deletion')
    await page.unroute('**/api/auth/account/deletion')
    await page.goto(link.pathname + link.search)
    await expect(page.getByTestId('account-deletion-confirm')).toBeVisible()
    const title = page.locator('[data-slot="entry-title"]')
    await expect(title).toHaveCSS('font-size', '26px')
    expect((await title.boundingBox())!.height).toBeLessThan(26 * 1.3 * 1.5)
    const hint = page.getByTestId('account-deletion-link-hint')
    await expect(hint).toHaveText('确认后将删除此邮箱的账号。账号在确认 14 天后删除；在那之前登录，在设置里撤回。')
    // No character alone on the last line at 390 px.
    const lastLine = await hint.evaluate((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      const rects = [...range.getClientRects()]
      const bottom = Math.max(...rects.map((r) => r.bottom))
      return rects.filter((r) => Math.abs(r.bottom - bottom) < 2).reduce((width, r) => width + r.width, 0)
    })
    expect(lastLine).toBeGreaterThan(14 * 2.5)
    await shot(page, '㉖f → the link (㉖d\'s page)', '26f-link-390.png')
    await page.getByTestId('account-deletion-start').click()
    await expect(page.getByTestId('account-deletion-state')).toBeVisible()
    await shot(page, '㉖f → asked', '26f-link-asked-390.png')

    // ㉖c, as for any request.
    await page.goto('/taker/account/delete')
    await expect(page.getByTestId('deletion-pending-title')).toHaveText(/^账号将在 .+ 删除$/)
    await expect(page.getByTestId('account-deletion-withdraw')).toHaveText('撤回，不删了')
    await shot(page, '㉖f → ㉖c DeletePending', '26f-pending-390.png')
  })

  test('㉖d ㉚b: the pages of the mailed links', async ({ page }) => {
    const answer = { displayName: '发起方的新知识问答', address: 'y***@example.com' }
    await page.route('**/api/auth/mail/unsubscribe', (route) => route.fulfill({ json: answer }))
    await page.route('**/api/auth/mail/resubscribe', (route) => route.fulfill({ json: answer }))
    for (const appearance of ['light', 'dark'] as const) {
      // Read when the page loads: set before going there.
      await setAppearance(page, appearance)
      await page.goto('/taker/mail/unsubscribe?token=board-unsubscribe-token')
      await expect(page.locator('html')).toHaveClass(appearance === 'dark' ? /dark/ : /^(?!.*dark)/)
      await expect(page.getByTestId('unsubscribe-state')).toHaveAttribute('data-state', 'done')
      await expect(page.getByRole('heading', { level: 2 })).toHaveText('不再寄这类邮件了')
      await expect(page.getByTestId('unsubscribe-text')).toHaveText('「发起方的新知识问答」不再寄到 y***@example.com。')
      await expect(page.getByTestId('unsubscribe-undo')).toHaveText('点错了，继续寄')
      await expect(page.getByTestId('unsubscribe-settings')).toContainText('管理全部邮件和推送')
      await expect(page.getByTestId('unsubscribe-foot')).toHaveText('奖品、到账、登录这类和账号有关的邮件照常寄，不能退订。')
      await expectAccessible(page, `30b unsubscribe ${appearance}`)
      await shot(page, `㉚b Unsubscribe (${appearance})`,
        appearance === 'light' ? '30b-unsubscribe-390.png' : '30b-unsubscribe-dark-390.png')
    }
    await setAppearance(page, 'light')
    await page.goto('/taker/mail/unsubscribe?token=board-unsubscribe-token')
    await page.getByTestId('unsubscribe-undo').click()
    await expect(page.getByTestId('unsubscribe-state')).toHaveAttribute('data-state', 'restored')
    await expect(page.getByRole('heading', { level: 2 })).toHaveText('会继续寄这类邮件')
    await shot(page, '㉚b Unsubscribe, undone', '30b-unsubscribe-restored-390.png')

    await page.goto('/taker/auth/account-deletion')
    const title = page.locator('[data-slot="entry-title"]')
    await expect(title).toHaveText(/^删除.+的账号$/)
    // The board's title, 26 px on one line (#955 check: not "号" alone on the second).
    await expect(title).toHaveCSS('font-size', '26px')
    expect((await title.boundingBox())!.height).toBeLessThan(26 * 1.3 * 1.5)
    for (const appearance of ['light', 'dark'] as const) {
      await setAppearance(page, appearance)
      await setDark(page, appearance === 'dark')
      await shot(page, `㉖d DeleteByMail (${appearance})`,
        appearance === 'light' ? '26d-delete-by-mail-390.png' : '26d-delete-by-mail-dark-390.png')
    }
    await setAppearance(page, 'light')
    await setDark(page, false)
  })
})

/*
 * The main session 2026-12-15: in Japanese the countries stood under English letters (アゼルバイジャン, アフガニスタン and
 * 南極 all under A). They go under the kana rows (ア行, カ行 …) by their reading, 南極 and 日本 under ナ行.
 */
test.describe('the country picker at 393 px, in Japanese', () => {
  test.use({ locale: 'ja-JP', viewport: { width: 393, height: 852 }, hasTouch: true })

  test('lists the countries and the cities under the kana rows', async ({ page, request }) => {
    test.setTimeout(180_000)
    const email = await verifiedUser(request, 'app', '林小満')
    await signIn(page, '/taker/', email)
    await page.goto('/taker/welcome')
    await expect(page.getByTestId('welcome')).toBeVisible()
    await page.getByTestId('profile-country').click()
    const sheet = page.getByTestId('country-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet.getByTestId('country-letter-A')).toHaveCount(0)
    await expect(sheet.getByTestId('country-letter-ア').locator('[data-letter]')).toHaveText('ア行')
    await expect(sheet.getByTestId('country-letter-ア')).toContainText('アゼルバイジャン')
    await expect(sheet.getByTestId('country-letter-ア')).not.toContainText('南極')
    await expect(sheet.getByTestId('country-letter-ナ')).toContainText('南極')
    await expect(sheet.getByTestId('country-letter-ナ')).toContainText('日本')
    await expect(sheet.getByTestId('country-sheet-jump-カ')).toBeVisible()
    await expectAccessible(page, 'app country picker in Japanese')
    await shot(page, '㉟c 国・地域（日本語、五十音）', '35c-country-ja-393.png')
    await sheet.getByTestId('country-sheet-jump-ナ').click()
    await shot(page, '㉟c 国・地域（日本語、ナ行）', '35c-country-ja-na-393.png')

    // The cities the same way: Japan's under ア行 … ワ行 by their readings, 大阪 (おおさか) under ア行.
    await sheet.getByTestId('country-JP').first().click()
    await expect(sheet).toHaveCount(0)
    await page.getByTestId('profile-city-other').click()
    const cities = page.getByTestId('city-sheet')
    await expect(cities).toBeVisible()
    await expect(cities.getByTestId('city-letter-O')).toHaveCount(0)
    await expect(cities.getByTestId('city-letter-ア').locator('[data-letter]')).toHaveText('ア行')
    await expect(cities.getByTestId('city-letter-ア')).toContainText('大阪')
    await expect(cities.getByTestId('city-letter-タ')).toContainText('東京')
    await expectAccessible(page, 'app city picker in Japanese')
    await shot(page, '㉟d 都市（日本語、五十音）', '35d-city-ja-393.png')
  })
})
