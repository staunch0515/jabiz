import type { Locator, Page } from '@playwright/test'
import { feeByHand } from './bills'
import { expect, prepareQuizbuks, signIn, test } from './support'
import { approvedSponsor, fund, fundedSponsor } from './wallet'

/*
 * 资金 › 账户 (boards S25–28; 需求方 2026-12-20): the figures of the cards' lines end on one right edge, in tabular
 * digits, with nothing after them (a granted credit's expiry is under its name, not after the amount); the bills under
 * the cards are as wide as the cards' grid; and the AI card offers no button that cannot be pressed: with the AI free
 * (`qb.ai.fee.enabled` off, as at first launch) it says so in one line where 买额度 would be, 退回 only when something
 * can be given back, the card as high either way. 交易: 时间 · 账户 · 明细, then the amount and the balance after it,
 * right-aligned in tabular digits, and the phone's cards in the same order. In Chinese, at 1440 (and the bills at 1024
 * and 1280 too).
 * E2E_SHOTS_DIR, when set, receives the page at 1440.
 */

test.use({ locale: 'zh-CN', viewport: { width: 1440, height: 900 } })

const SHOTS = process.env.E2E_SHOTS_DIR

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** A granted credit of ¥1,000 that expires on 20 March, as on staging (the server's own lots are left as they are). */
async function grantedCredit(page: Page) {
  await page.route(/\/api\/queries\/qb\.sponsor\.wallet(\?|$)/, async (route) => {
    const response = await route.fetch()
    const body = await response.json() as { items: Record<string, unknown>[] }
    await route.fulfill({ response, json: { ...body, items: body.items.map((item) => ({ ...item, feeCreditBalance: '1000' })) } })
  })
  await page.route(/\/api\/queries\/qb\.sponsor\.fee-account-lots(\?|$)/, (route) => route.fulfill({ json: {
    items: [{ subAccount: 'FEE_CREDIT', lotId: 'grant', seq: 1, amount: '1000', remaining: '1000',
      expiresAt: `${new Date().getFullYear() + 1}-03-20T00:00:00Z` }], offset: 0, limit: 100, total: 1 } }))
}

/** The AI's standing with the fee switch as given (the rest is the server's). */
async function aiFee(page: Page, feeOn: boolean, returnable: number | null = null) {
  await page.unroute('**/api/processes/QB_AI_CREDIT_STANDING/**')
  await page.route('**/api/processes/QB_AI_CREDIT_STANDING/**', async (route) => {
    const response = await route.fetch()
    const body = await response.json() as { output: Record<string, unknown> }
    await route.fulfill({ response, json: { ...body, output: { ...body.output, feeOn, returnable } } })
  })
}

/** Where each value's text ends on the right, and how it is set. */
async function valueEdges(card: Locator) {
  return card.locator('dd').evaluateAll((cells) => cells.map((cell) => {
    const range = document.createRange()
    range.selectNodeContents(cell)
    const rects = Array.from(range.getClientRects()).filter((rect) => rect.width > 0)
    const style = getComputedStyle(cell)
    return { text: cell.textContent, right: Math.max(...rects.map((rect) => rect.right)), cell: cell.getBoundingClientRect().right,
      align: style.textAlign, digits: style.fontVariantNumeric }
  }))
}

test('the cards\' figures end on one edge, the bills are as wide as the cards, the free AI has no dead button', async ({ page, request }) => {
  test.setTimeout(180_000)
  const sponsor = await approvedSponsor(request)
  await fund(request, sponsor.token, 2000)
  await feeByHand(request, sponsor.token, 1000)
  await grantedCredit(page)
  await aiFee(page, false, 0)
  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).toHaveURL(/\/sponsor\/home$/)
  await page.goto('/sponsor/money/accounts')
  const fee = page.getByTestId('money-card-fee')
  await expect(fee.getByTestId('money-card-fee-credit')).toContainText('¥ 1,000')
  await expect(page.getByTestId('money-card-ai')).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/money-accounts-1440-zh.png`, fullPage: true })

  // The fee card: ¥ 1,000 / ¥ 0 / the bill owed, right-aligned in tabular digits, ending on one edge; the expiry is
  // under the line's name.
  await expect(fee.getByTestId('money-card-fee-credit').locator('dd')).toHaveText('¥ 1,000')
  await expect(fee.getByTestId('money-card-fee-credit').locator('dt')).toContainText('3月20日到期')
  for (const id of ['wallet', 'fee', 'ai']) {
    const card = page.getByTestId(`money-card-${id}`)
    if (!await card.count()) continue
    const edges = await valueEdges(card)
    for (const edge of edges) {
      expect.soft(edge.align, `${id} ${edge.text}: right-aligned`).toMatch(/^(right|end)$/)
      expect.soft(edge.digits, `${id} ${edge.text}: tabular digits`).toContain('tabular-nums')
      expect.soft(Math.abs(edge.right - edge.cell), `${id} ${edge.text}: nothing after the figure`).toBeLessThanOrEqual(1)
    }
    const rights = edges.map((edge) => edge.right)
    expect.soft(Math.max(...rights) - Math.min(...rights), `${id}: the figures end on one edge`).toBeLessThanOrEqual(1)
  }

  // The AI is free: no 买额度 and no 退回 (nothing to give back), one line saying so; the card as high as with the fee on.
  const ai = page.getByTestId('money-card-ai')
  await expect(ai.getByTestId('money-card-ai-free')).toHaveText('目前 AI 免费：不扣费，也不需要额度。')
  await expect(ai.getByTestId('money-card-ai-buy')).toHaveCount(0)
  await expect(ai.getByTestId('money-card-ai-give-back')).toHaveCount(0)
  await expect(ai.getByRole('button', { disabled: true })).toHaveCount(0)
  const freeHeight = (await ai.boundingBox())!.height

  await aiFee(page, true, 0)
  await page.reload()
  await expect(ai.getByTestId('money-card-ai-buy')).toBeEnabled()
  await expect(ai.getByTestId('money-card-ai-free')).toHaveCount(0)
  await expect(ai.getByTestId('money-card-ai-give-back')).toHaveCount(0)
  expect.soft(Math.abs((await ai.boundingBox())!.height - freeHeight), 'the AI card as high with the fee on as off').toBeLessThanOrEqual(1)

  // The bills under the cards: the same left and right edges as the cards' grid.
  for (const width of [1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const grid = (await page.getByTestId('money-cards').boundingBox())!
    const bills = (await page.getByTestId('money-bills').boundingBox())!
    expect.soft(Math.abs(bills.x - grid.x), `the bills' left edge at ${width}`).toBeLessThanOrEqual(1)
    expect.soft(Math.abs(bills.x + bills.width - (grid.x + grid.width)), `the bills' right edge at ${width}`).toBeLessThanOrEqual(1)
  }
})

test('交易: 时间 · 账户 · 明细 then the figures, right-aligned; the phone\'s cards in the same order', async ({ page, request }) => {
  test.setTimeout(180_000)
  const sponsor = await fundedSponsor(request, 1000)
  await fund(request, sponsor.token, 2000)
  await feeByHand(request, sponsor.token, 1000)
  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).toHaveURL(/\/sponsor\/home$/)
  await page.goto('/sponsor/money/transactions')
  const rows = page.getByTestId('ledger-row')
  await expect(rows.first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/money-transactions-1440-zh.png`, fullPage: true })

  await expect(page.getByRole('columnheader')).toHaveText(['时间', '账户', '明细', '金额', '之后余额'])
  for (const name of ['金额', '之后余额']) {
    expect.soft(await page.getByRole('columnheader', { name }).evaluate((cell) => getComputedStyle(cell).textAlign)).toMatch(/^(right|end)$/)
  }
  // Every row's amount ends on the column's right edge, in tabular digits.
  const amounts = await page.locator('[data-testid=ledger-row] td:has([data-testid=ledger-amount])').evaluateAll((cells) => cells.map((cell) => {
    const text = cell.querySelector('[data-testid=ledger-amount]')!.getBoundingClientRect()
    const style = getComputedStyle(cell)
    return { right: Math.round(text.right), cell: Math.round(cell.getBoundingClientRect().right - parseFloat(style.paddingRight)),
      digits: style.fontVariantNumeric }
  }))
  expect(amounts.length).toBeGreaterThan(1)
  for (const amount of amounts) {
    expect.soft(Math.abs(amount.right - amount.cell)).toBeLessThanOrEqual(1)
    expect.soft(amount.digits).toContain('tabular-nums')
  }

  // A phone: each row a card, in the same order.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  const card = page.getByTestId('ledger-row').first()
  await expect(card).toBeVisible()
  const order = await card.evaluate((row) => Array.from(row.children).map((child) => child.getAttribute('data-testid') ?? child.tagName))
  expect(order.slice(0, 2)).toEqual(['TIME', 'ledger-account'])
  await expect(card.locator('dl dt').first()).toHaveText('金额')
})
