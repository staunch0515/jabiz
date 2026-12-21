import type { Locator, Page } from '@playwright/test'
import { expect, PASSWORD, prepareQuizbuks, run, signIn, takerWithPassword, test, tokenOf } from './support'
import { boardShot } from './boards'

/*
 * Taker canvas v292, boards ⑦e2 (BackRules), ⑦e2a (ProfileBack, ProfileBackScrolled, ProfileBackDark), ⑦e2b
 * (SettingsBack) and ⑦e2c (WalletBack): the avatar only on the four pages of the bottom menu, ← in the very same slot
 * everywhere else; the profile has no top bar, ← floats over its cover and a thin bar fades in over the page once the
 * cover is scrolled away, moving nothing. Screenshots at 390 px (light and dark) and 1280 px for the pull request.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test.use({ locale: 'zh-CN' })

async function boxOf(locator: Locator) {
  await expect(locator).toBeVisible()
  return (await locator.boundingBox())!
}

/** Where an element is in the document (not the screen): what must not move when the thin bar shows. */
function documentY(page: Page, testId: string) {
  return page.getByTestId(testId).evaluate((element) => element.getBoundingClientRect().top + window.scrollY)
}

test('⑦e2 the avatar on the bottom pages, ← in its slot on the others; the profile\'s floating ←', async ({ page, request }) => {
  const email = await takerWithPassword(request, 'Board back')
  const app = await tokenOf(request, email, PASSWORD, 'app')
  await run(request, app, 'QB_PROFILE_SAVE', { displayName: '账号 B', countryCode: 'CN', preferredCurrency: 'JPY' })
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', email)
  await expect(page.getByTestId('home')).toBeVisible()

  // A bottom page keeps the avatar: its box is the slot ← takes everywhere else.
  await page.goto('/taker/history')
  const slot = await boxOf(page.getByTestId('head-avatar'))
  expect(slot.width).toBeCloseTo(36, 0)
  await expect(page.getByTestId('head-back')).toHaveCount(0)

  // ⑦e2c: 学分 from the drawer, ← where the avatar was, the name in the middle; ← goes back to answered.
  await page.getByTestId('head-avatar').click()
  await page.getByTestId('drawer-kudos').click()
  await expect(page).toHaveURL(/\/taker\/wallet$/)
  const back = page.getByTestId('head-back')
  await expect(back).toHaveAccessibleName('返回')
  await expect(page.getByTestId('head-avatar')).toHaveCount(0)
  const at = await boxOf(back)
  expect(at.x, '← in the avatar\'s place').toBeCloseTo(slot.x, 0)
  expect(at.y).toBeCloseTo(slot.y, 0)
  expect(at.width).toBeCloseTo(slot.width, 0)
  const title = await boxOf(page.getByTestId('head-title'))
  expect(Math.abs(title.x + title.width / 2 - 195), 'the name in the middle').toBeLessThanOrEqual(1)
  expect((await boxOf(page.getByTestId('area-header').locator(':scope > div').first())).height, 'no row added')
    .toBeCloseTo(53, 0)
  await page.waitForLoadState('networkidle')
  await page.mouse.move(200, 600)
  await boardShot(page, '⑦e2c WalletBack', 'WalletBack-390.png')
  await back.click()
  await expect(page).toHaveURL(/\/taker\/history$/)

  // Opened first (a link, a reload): ← goes home.
  await page.goto('/taker/wallet')
  await page.getByTestId('head-back').click()
  await expect(page).toHaveURL(/\/taker\/$/)
  await expect(page.getByTestId('home')).toBeVisible()

  // ⑦e2b: the settings, ← in the bar and the account's row with the name and the address only.
  await page.goto('/taker/settings')
  const settingsBack = await boxOf(page.getByTestId('head-back'))
  expect(settingsBack.x).toBeCloseTo(slot.x, 0)
  const account = page.getByTestId('settings-account')
  await expect(account.getByTestId('account-name')).toHaveText('账号 B')
  await expect(account.locator('[data-avatar], img')).toHaveCount(0)
  expect((await boxOf(account)).height).toBeCloseTo(68, 0)
  await page.waitForLoadState('networkidle')
  await page.mouse.move(200, 600)
  await boardShot(page, '⑦e2b SettingsBack', 'SettingsBack-390.png')

  // ⑦e2a: the profile, no bar; the cover at the top, ← over it in the same slot, the one picture under the cover.
  await page.goto('/taker/account')
  await expect(page.getByTestId('profile-numbers')).toBeVisible()
  await expect(page.locator('[data-slot="x-head"]')).toHaveCount(0)
  await expect(page.getByTestId('head-avatar')).toHaveCount(0)
  const banner = await boxOf(page.getByTestId('profile-banner'))
  expect(banner.y, 'the cover at the very top').toBeCloseTo(0, 0)
  expect(banner.height).toBeCloseTo(150, 0)
  const floating = page.getByTestId('head-back')
  await expect(floating).toHaveAttribute('data-floating', 'true')
  const over = await boxOf(floating)
  expect(over.x).toBeCloseTo(slot.x, 0)
  expect(over.y).toBeCloseTo(slot.y, 0)
  const bar = page.getByTestId('profile-scrolled-bar')
  await expect(bar).toHaveCSS('opacity', '0')
  await page.waitForLoadState('networkidle')
  await page.mouse.move(200, 600)
  await boardShot(page, '⑦e2a ProfileBack', 'ProfileBack-390.png')

  // Scrolled: the thin bar fades in over the page and pushes nothing; ← stays, its circle gone. A shorter screen, so
  // that a new taker's short profile scrolls past its cover.
  await page.setViewportSize({ width: 390, height: 520 })
  const before = await documentY(page, 'profile-name')
  await page.evaluate(() => window.scrollTo(0, 170))
  await expect(bar).toHaveAttribute('data-shown', 'true')
  await expect(bar).toHaveCSS('opacity', '1')
  await expect(bar.getByTestId('profile-bar-name')).toHaveText('账号 B')
  await expect(bar.getByTestId('profile-bar-answered')).toHaveText(/^答过 \d+$/)
  expect((await boxOf(bar)).height).toBeCloseTo(53, 0)
  expect(await documentY(page, 'profile-name'), 'the page did not move').toBeCloseTo(before, 0)
  await expect(floating).toHaveAttribute('data-floating', 'false')
  await expect(floating).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  const still = await boxOf(floating)
  expect(still.x).toBeCloseTo(over.x, 0)
  expect(still.y).toBeCloseTo(over.y, 0)
  await page.mouse.move(200, 600)
  await boardShot(page, '⑦e2a ProfileBackScrolled', 'ProfileBackScrolled-390.png')
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(bar).toHaveAttribute('data-shown', 'false')
  await expect(floating).toHaveAttribute('data-floating', 'true')

  // A wide screen (decision 3): the pages reached from the left column have ← too.
  await page.setViewportSize({ width: 1280, height: 900 })
  for (const [path, file] of [['/taker/wallet', 'WalletBack-1280.png'], ['/taker/settings', 'SettingsBack-1280.png'],
    ['/taker/account', 'ProfileBack-1280.png']] as const) {
    await page.goto(path)
    await expect(page.getByTestId('head-back')).toBeVisible()
    await expect(page.getByTestId('head-avatar')).toHaveCount(0)
    await page.waitForLoadState('networkidle')
    await page.mouse.move(200, 600)
  await boardShot(page, `⑦e2 ${path} at 1280`, file)
  }
  await page.goto('/taker/history')
  await expect(page.getByTestId('area-header')).toBeVisible()
  await expect(page.getByTestId('head-back')).toHaveCount(0)
})
