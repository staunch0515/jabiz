import { expect, expectAccessible, prepareQuizbuks, signIn, test } from './support'
import { taker } from './play'

/*
 * Q113 §10.0 (2026-11-28, the requester: every inner page as the home, after x.com): one language of shapes in the
 * taker app (P2: pills for buttons and choices, 16 px for what floats), menus of plain rows under a 20 px heading
 * with no box (P1, X8), and an empty page as x.com draws one (X12, P9). The sponsor console keeps its square corners.
 */
test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

test('pills for buttons and choices, plain menu rows, an empty page at the left with a pill (Q113 §10.0)', async ({
  page, request }) => {
  const me = await taker(request, 'Nao')
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, '/taker/', me.email)

  // The prizes: nothing yet. The choice of which is a pill, and so is the one way on.
  await page.goto('/taker/history/prizes')
  const empty = page.getByTestId('prizes-empty')
  await expect(empty).toBeVisible()
  await expect(empty).toHaveAttribute('data-slot', 'empty-state')
  await expect(empty.locator('svg')).toHaveCount(0)
  const pill = async (selector: string) => page.locator(selector).first().evaluate((element) => {
    const box = element.getBoundingClientRect()
    return parseFloat(getComputedStyle(element).borderTopLeftRadius) >= box.height / 2 - 0.5
  })
  expect(await pill('[data-testid="prizes-empty"] [data-slot="button"]'), 'the way on is a pill').toBe(true)
  // Q114 C15: the settled ones are added by a switch, not a second row of choices under the tab.
  await expect(page.getByTestId('prizes-show')).toHaveAttribute('role', 'switch')
  const title = (await empty.locator('h2').boundingBox())!
  expect(title.x, 'at the left of the column').toBeLessThan(40)
  await expectAccessible(page, 'app prizes, none yet')

  // My Kudos: the menus are rows across the column, under a 20 px heading, no box around them.
  await page.goto('/taker/wallet')
  const menu = page.getByRole('navigation', { name: /./ }).filter({ has: page.locator('h2') }).first()
  await expect(menu.locator('h2')).toHaveCSS('font-size', '20px')
  await expect(menu.locator('ul')).toHaveCSS('border-top-width', '0px')
  await expect(menu.locator('ul')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  const row = (await menu.locator('li a').first().boundingBox())!
  expect(row.x, 'across the column').toBeLessThan(1)
  expect(row.height).toBeGreaterThanOrEqual(52)
  await expectAccessible(page, 'app my kudos, plain menu rows')
})
