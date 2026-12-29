import type { Page } from '@playwright/test'
import { address, expect, prepareQuizbuks, test } from './support'
import { boardShot } from './boards'

/*
 * 2026-12-16 (the requester: a Sponsor who signed up by a mailed link only read "wrong address or password"): a refused
 * password says, the same for every address and every cause, that an account signed up by a mailed link has no
 * password, and offers the link and setting one with buttons. Both sign-in pages, light and dark (`boardShot`), at
 * 390 and 1440 px: Chinese in full, Japanese and English once each. The addresses have no account: the page says the
 * same as for one without a password, which is the point.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

const SENTENCE = {
  zh: '用邮件链接注册、还没设过密码？请用邮件链接登录，或点「忘记密码」设一个。',
  ja: 'メールのリンクで登録して、まだパスワードを設定していない場合は、メールのリンクでログインするか、「パスワードを忘れた」から設定してください。',
  en: 'Signed up with a link by e-mail and never set a password? Sign in with a link by e-mail, or use “Forgot password” to set one.',
} as const

async function shot(page: Page, name: string, file: string) {
  await page.mouse.move(0, 0)
  await boardShot(page, name, file)
}

/** The Taker's sign-in: "continue" with an address, the password step, a wrong password. */
async function takerRefused(page: Page, tag: string) {
  await page.route('**/api/auth/email-link', (route) => route.request().method() === 'POST'
    ? route.fulfill({ status: 204 }) : route.fallback())
  await page.goto('/taker/login')
  await page.getByTestId('continue-email').fill(address(tag))
  await page.getByTestId('continue-form').locator('button[type="submit"]').click()
  await page.getByTestId('continue-use-password').click()
  await page.getByTestId('continue-password').fill('not-the-password-1')
  await page.getByTestId('continue-password-step').locator('form button[type="submit"]').click()
  await expect(page.getByTestId('signin-no-password-hint')).toBeVisible()
}

/** The Sponsor's sign-in: the address and a wrong password. */
async function sponsorRefused(page: Page, tag: string) {
  await page.goto('/sponsor/login')
  await page.getByTestId('login-user-name').fill(address(tag))
  await page.locator('input[type="password"]').fill('not-the-password-1')
  await page.locator('input[type="password"]').press('Enter')
  await expect(page.getByTestId('signin-no-password-hint')).toBeVisible()
}

for (const width of [390, 1440]) {
  test.describe(`a refused password at ${width} px`, () => {
    test.use({ viewport: { width, height: width === 390 ? 844 : 900 } })

    test.describe('in Chinese', () => {
      test.use({ locale: 'zh-CN' })

      test('the Learner\'s sign-in: the sentence right under the refusal, the two buttons under it', async ({ page }) => {
        await takerRefused(page, `no-password-taker-${width}`)
        const hint = page.getByTestId('signin-no-password-hint')
        await expect(hint).toHaveText(SENTENCE.zh)
        await expect(page.getByText('邮箱或密码不对。')).toBeVisible()
        await expect(page.getByTestId('signin-password-hint')).toHaveCount(0)
        // Between the field's refusal and "忘记密码" / "改用邮件链接登录" (index.css).
        const field = (await page.getByTestId('continue-password').boundingBox())!
        const sentence = (await hint.boundingBox())!
        const forgot = (await page.getByTestId('forgot-password').boundingBox())!
        const link = (await page.getByTestId('continue-use-link').boundingBox())!
        expect(sentence.y).toBeGreaterThan(field.y + field.height)
        expect(forgot.y).toBeGreaterThan(sentence.y + sentence.height)
        expect(link.y).toBeGreaterThan(forgot.y)
        await shot(page, `Learner refused zh ${width}`, `Learner-NoPassword-zh-${width}.png`)
        // Typing again takes the refusal and the sentence away.
        await page.getByTestId('continue-password').fill('another-try')
        await expect(hint).toBeHidden()
      })

      test('the Sponsor\'s sign-in: the mailed link\'s button after the form, the sentence in the note', async ({ page }) => {
        await sponsorRefused(page, `no-password-sponsor-${width}`)
        await expect(page.getByTestId('signin-no-password-hint')).toHaveText(SENTENCE.zh.replace('忘记密码', '忘了密码'))
        await expect(page.getByTestId('login-error')).toBeVisible()
        // All under 「登录」 (需求方 2026-12-19, no jumping; S1a changed, index.css): the refusal, the sentence right under
        // it, then the mailed link's button. Nothing above the button moved.
        const submit = (await page.locator('form button[type="submit"]').boundingBox())!
        const error = (await page.getByTestId('login-error').boundingBox())!
        const sentence = (await page.getByTestId('signin-no-password-hint').boundingBox())!
        expect(error.y).toBeGreaterThan(submit.y + submit.height)
        expect(sentence.y).toBeGreaterThan(error.y + error.height)
        const button = page.getByTestId('login-email-link-open')
        await expect(button).toBeVisible()
        expect((await button.boundingBox())!.y).toBeGreaterThan(sentence.y + sentence.height)
        await shot(page, `Sponsor refused zh ${width}`, `Sponsor-NoPassword-zh-${width}.png`)
        // The button opens the mailed link's form in place.
        await button.click()
        await expect(page.getByTestId('login-email-link')).toBeVisible()
      })
    })

    for (const [language, locale] of [['ja', 'ja-JP'], ['en', 'en-US']] as const) {
      // One of each language at each width, the two pages taking turns.
      const taker = (language === 'ja') === (width === 390)
      test.describe(`in ${language}`, () => {
        test.use({ locale })

        test(taker ? 'the Learner\'s sign-in' : 'the Sponsor\'s sign-in', async ({ page }) => {
          if (taker) {
            await takerRefused(page, `no-password-taker-${language}-${width}`)
            await expect(page.getByTestId('signin-no-password-hint')).toHaveText(SENTENCE[language])
          } else {
            await sponsorRefused(page, `no-password-sponsor-${language}-${width}`)
            await expect(page.getByTestId('login-email-link-open')).toBeVisible()
          }
          await shot(page, `${taker ? 'Learner' : 'Sponsor'} refused ${language} ${width}`,
            `${taker ? 'Learner' : 'Sponsor'}-NoPassword-${language}-${width}.png`)
        })
      })
    }
  })
}
