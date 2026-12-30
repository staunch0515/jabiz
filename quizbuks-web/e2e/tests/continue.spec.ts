import {
  accessibleInBoth,
  address,
  expect,
  linkIn,
  mailTo,
  PASSWORD,
  prepareQuizbuks,
  takerWithPassword,
  test,
} from './support'

/*
 * One "continue" for signing in and signing up (Q113f-2, docs/quizbuks/plans/impl/Q113.md; platform decision D84):
 * the address, then a link by mail with the password as the other way on the same step, whatever the address. A new
 * address gives its name at the link before the account exists; a Taker with a password goes straight to it next time
 * on the same device (only the way is kept, never the address).
 */

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('a new Learner continues with the address and finishes signing up at the link, with the texts in sight', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const email = address('continue-new')
  await page.goto('/taker/login?next=%2Fhistory')
  // Board ㉞ (Q122b): the slogan above the form, what "continue" does under the address; it says it signs up too.
  await expect(page.getByTestId('signin-slogan')).toBeVisible()
  await expect(page.getByTestId('continue-field-hint')).toContainText('No account yet?')
  await page.screenshot({ path: test.info().outputPath('login-phone.png') })
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(page.getByTestId('continue-field-hint')).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('login-wide.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByTestId('continue-email').fill(email)
  await page.getByTestId('continue-form').locator('button[type="submit"]').click()
  await expect(page.getByTestId('continue-link-sent')).toContainText(email)
  await expect(page.getByTestId('continue-use-password')).toBeVisible()

  const mail = await mailTo(page.request, email, /link/i)
  const link = linkIn(mail.text, '/auth/email-link')
  expect(link.pathname).toBe('/taker/auth/email-link')
  expect(link.searchParams.get('to')).toBe('/taker/history')
  await page.goto(link.pathname + link.search)
  // T3 (board ㉟b at the link, platform D91): the welcome step is signing up's last step, so the name is asked once;
  // no 完成注册 of the platform's own.
  await expect(page.getByTestId('welcome')).toBeVisible()
  await expect(page.getByTestId('complete-sign-up')).toHaveCount(0)
  await expect(page.getByTestId('profile-name')).toHaveCount(1)
  await expect(page.getByTestId('sign-out')).toHaveCount(0)
  await accessibleInBoth(page, 'app finish signing up')
  // A name and the texts are needed; nothing is opened without them (the link stays good).
  await expect(page.getByTestId('profile-save')).toBeDisabled()
  await page.getByTestId('profile-name').fill('Nao')
  // The texts are in effect (`prepareQuizbuks`), perhaps only seconds ago: the step asks for them all the same.
  await expect(page.getByTestId('profile-save')).toBeDisabled()
  await page.getByTestId('profile-terms').click()
  // Board ㉟b2 (platform D101): a password on the same step; too short says how many it has, and opens nothing.
  await expect(page.getByTestId('welcome-password-hint'))
    .toHaveText('At least 10 characters. Next time you can sign in with your email and this password.')
  await page.getByTestId('welcome-password-input').fill('kyoto2026')
  // Where the error line is in the page (not in the window: pressing 开始 may scroll; the bar under it is sticky).
  const place = () => page.getByTestId('welcome-password-error').evaluate((element) => {
    const box = element.getBoundingClientRect()
    return { y: box.y + window.scrollY, height: box.height }
  })
  const before = await place()
  await page.getByTestId('profile-save').click()
  await expect(page.getByTestId('welcome-password-error')).toHaveText('Use at least 10 characters (now 9)')
  // The error line had its place already: nothing moved.
  expect(await place()).toEqual(before)
  await expect(page).toHaveURL(/\/auth\/email-link/)
  await page.getByTestId('welcome-password-input').fill(PASSWORD)
  await page.getByTestId('profile-save').click()
  // Signed in and the profile saved: the link's own page, not the welcome step again.
  await expect(page).toHaveURL(/\/history$/)
  await page.goto('/taker/account/profile')
  await expect(page.getByTestId('profile-name')).toHaveValue('Nao')

  // Next time the address and that password sign in (what ㉟b2 is for).
  await page.evaluate(() => {
    for (const key of Object.keys(window.localStorage)) if (key.startsWith('jabiz.session.')) window.localStorage.removeItem(key)
  })
  await page.goto('/taker/login')
  await page.getByTestId('continue-email').fill(email)
  await page.getByTestId('continue-form').locator('button[type="submit"]').click()
  await page.getByTestId('continue-use-password').click()
  await page.getByTestId('continue-password').fill(PASSWORD)
  await page.getByTestId('continue-password-step').locator('form button[type="submit"]').click()
  await expect(page).not.toHaveURL(/\/login/)
})

test('a Learner with a password goes straight to it on the device that used it, and a link is one click away', async ({
  page,
  request,
}) => {
  const email = await takerWithPassword(request, 'Rin')
  await page.goto('/taker/login')
  await page.getByTestId('continue-email').fill(email)
  await page.getByTestId('continue-form').locator('button[type="submit"]').click()
  await page.getByTestId('continue-use-password').click()
  await page.getByTestId('continue-password').fill(PASSWORD)
  await page.getByTestId('continue-password-step').locator('form button[type="submit"]').click()
  await expect(page).toHaveURL(/\/welcome/)

  // Signed out, the same device asks for the password without mailing a link.
  await page.evaluate(() => {
    for (const key of Object.keys(window.localStorage)) if (key.startsWith('jabiz.session.')) window.localStorage.removeItem(key)
  })
  await page.goto('/taker/login')
  await page.getByTestId('continue-email').fill(email)
  await page.getByTestId('continue-form').locator('button[type="submit"]').click()
  await expect(page.getByTestId('continue-password')).toBeVisible()
  await expect(page.getByTestId('continue-link-sent')).toHaveCount(0)
  expect(await page.evaluate(() => window.localStorage.getItem('jabiz.signInMethod.app'))).toBe('password')
  await page.getByTestId('continue-use-link').click()
  await expect(page.getByTestId('continue-link-sent')).toContainText(email)
})

test('the old sign-up address leads to the sign-in, and password registration is closed at the app', async ({
  page,
  request,
}) => {
  await page.goto('/taker/signup?next=%2Fhelp')
  await expect(page.getByTestId('continue-email')).toBeVisible()
  await expect(page).toHaveURL(/\/taker\/login\?next=%2Fhelp$/)
  const refused = await request.post('/api/auth/register', {
    data: { email: address('continue-pw'), password: PASSWORD, displayName: 'Sho', locale: 'en', entry: 'app' } })
  expect(refused.status()).toBe(422)
})
