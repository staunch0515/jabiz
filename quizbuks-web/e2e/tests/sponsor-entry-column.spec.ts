import type { Page } from '@playwright/test'
import { expectNoLayoutShift, type Watch } from './layout'
import { expect, prepareQuizbuks, test } from './support'

/*
 * The Sponsor's entry pages keep the dark column the same on every page (需求方 2026-12-19: switching 登录 ⇄ 注册 moved
 * the column, because only 注册 had the box 「成为发起方要四步」). The four steps are now on every entry page — over
 * board S1a, which had none — so the wordmark, the heading, the points, the steps, the tabs, the language links and the
 * card's top edge stay where they are on 登录 → 注册 → 登录, and on the way to the forgotten password and a mailed link.
 * The card may only grow downwards. Desktop widths 1440, 1280 and 1024 and a phone's 390, in each language; on the
 * phone the strip has the points only (S1b), on both tabs alike.
 */

const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
] as const

const LANGUAGES = ['zh', 'ja', 'en'] as const

/** The card the entry page's form is in (panel look). */
const card = (page: Page) => page.locator('[data-slot=entry-main] [data-slot=card]').first()

/** The column's parts, the tabs, the language links and the card's top edge. */
function watched(page: Page, wide: boolean): Record<string, Watch> {
  const panel = page.locator('[data-slot=entry-panel]')
  return {
    wordmark: panel.getByTestId('wordmark'),
    heading: page.locator('[data-slot=entry-intro-sentence]'),
    points: page.locator('[data-slot=entry-intro-points]'),
    ...(wide ? {
      steps: panel.getByTestId('entry-steps'),
      other: panel.getByTestId('entry-other'),
      tabs: page.locator('[data-slot=entry-tabs]'),
    } : {
      // On a phone the strip reflows nothing between the tabs; the tab bar stays, the card under it only grows.
      tabs: page.locator('[data-slot=entry-tabs]'),
    }),
    language: page.getByTestId('entry-language'),
    card: { locator: card(page), compare: 'top' },
  }
}

/** The four steps: on a wide screen in the column on every entry page, on a phone in neither tab. */
async function expectSteps(page: Page, wide: boolean, label: string) {
  const steps = page.locator('[data-slot=entry-panel]').getByTestId('entry-steps')
  if (wide) await expect(steps, `the four steps on ${label}`).toBeVisible()
  else await expect(steps, `no steps in the phone's strip on ${label}`).toBeHidden()
}

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

for (const viewport of WIDTHS) {
  const wide = viewport.width >= 1024
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport, locale: 'zh-CN' })

    for (const language of LANGUAGES) {
      test(`${language}: 登录 ⇄ 注册, the reset page and a mailed link keep the column, the tabs and the card's top`, async ({ page }, testInfo) => {
        await page.goto('/sponsor/login')
        const tabs = page.locator('[data-slot=entry-tabs]')
        await expect(tabs).toBeVisible()
        await page.getByTestId(`entry-language-${language}`).click()
        await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`))
        await expectSteps(page, wide, '登录')
        const shot = (name: string) => page.screenshot({ path: testInfo.outputPath(`${viewport.width}-${language}-${name}.png`) })
        await shot('login')

        await expectNoLayoutShift(page, `sponsor ${language} 登录 → 注册`, watched(page, wide), async () => {
          await tabs.getByRole('link').nth(1).click()
          await expect(page).toHaveURL(/\/sponsor\/signup/)
          await expect(page.locator('input[type="password"]').first()).toBeVisible()
        })
        await expectSteps(page, wide, '注册')
        await shot('signup')

        await expectNoLayoutShift(page, `sponsor ${language} 注册 → 登录`, watched(page, wide), async () => {
          await tabs.getByRole('link').nth(0).click()
          await expect(page).toHaveURL(/\/sponsor\/login/)
          await expect(page.getByTestId('login-user-name')).toBeVisible()
        })

        // The column without the tabs and the way to the Takers' app (only 登录 and 注册 have them; that line is at the
        // column's foot, so it moves nothing above it): the forgotten password and a mailed link that is no good.
        const { tabs: _tabs, other: _other, ...column } = watched(page, wide)
        await expectNoLayoutShift(page, `sponsor ${language} 登录 → password reset`, column, async () => {
          await page.goto('/sponsor/password-reset')
          await expect(page.locator('input[type=email], input[name=email]').first()).toBeVisible()
        })
        await expectSteps(page, wide, 'the password reset')
        await expectNoLayoutShift(page, `sponsor ${language} password reset → mailed link`, column, async () => {
          await page.goto('/sponsor/auth/password-reset')
          await expect(page).toHaveURL(/\/sponsor\/auth\/password-reset/)
          await expect(card(page)).toBeVisible()
        })
        await expectSteps(page, wide, 'a mailed link')
      })
    }
  })
}
