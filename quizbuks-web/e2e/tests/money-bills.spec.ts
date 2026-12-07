import type { APIRequestContext, Page } from '@playwright/test'
import { accountant, ACCOUNTANT_ROLE } from './journal'
import {
  accessibleInBoth, adminToken, expect, insert, prepareQuizbuks, rows, run, setAppearance, signIn, test, tokenOf,
  PASSWORD,
} from './support'
import { approvedSponsor, fund } from './wallet'

/*
 * S-3 (board S28 「账单」): the bills are a section of the money area's accounts page, one row a month - the month,
 * what it billed, the total, how it stands and the PDF. A real fee is charged through the four-eyes fee request (the
 * accountant asks, the administrator approves); a month is shown once it is over, so the browser's clock is put in the
 * next month (the server keeps its own: the statement PDF of a month not over by it is refused, FeeStatementIT covers
 * issuing it). With no cash the prepaid fee's invoice stays open: the month is owed and 「付清」 pays it once there is cash.
 * E2E_SHOTS_DIR, when set, receives the screenshots of the real page (1440 and 390, light and dark, with a bill and
 * without).
 */

const ROLES = 'urn:jabiz:dataset:platform:SecRole'
const ROLE_PERMISSIONS = 'urn:jabiz:dataset:platform:SecRolePermission'
const SHOTS = process.env.E2E_SHOTS_DIR

test.beforeEach(async ({ request }) => {
  await prepareQuizbuks(request)
})

/** The accountant, able to ask for a fee by hand (`qb.fee.manage`); an administrator approves it. */
async function feeAsker(request: APIRequestContext) {
  const { email } = await accountant(request)
  const admin = await adminToken(request)
  const roleId = (await rows(request, admin, ROLES, [{ field: 'roleCode', op: 'eq', value: ACCOUNTANT_ROLE }], 1))[0].id
  const held = (await rows(request, admin, ROLE_PERMISSIONS, [{ field: 'roleId', op: 'eq', value: roleId }]))
    .map((row) => row.attributes.permission)
  if (!held.includes('qb.fee.manage')) await insert(request, admin, ROLE_PERMISSIONS, { roleId, permission: 'qb.fee.manage' })
  return tokenOf(request, email, PASSWORD, 'admin')
}

function monthAfter(day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth() + 1, 2, 10, 0)
}

function periodOf(day: Date): string {
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}`
}

async function months(request: APIRequestContext, token: string, before: string) {
  const response = await request.post('/api/queries/qb.sponsor.fee-months', {
    headers: { Authorization: `Bearer ${token}` }, data: { params: { before }, limit: 24 } })
  expect(response.status(), await response.text()).toBe(200)
  return (await response.json()).items as Record<string, unknown>[]
}

async function shots(page: Page, name: string) {
  if (!SHOTS) return
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    for (const appearance of ['light', 'dark'] as const) {
      await setAppearance(page, appearance)
      await page.evaluate((chosen) => document.documentElement.classList.toggle('dark', chosen === 'dark'), appearance)
      // The viewport with the bills in its middle (a full-page shot catches the sticky header half way down; the
      // phone's bottom bar covers the page's last lines).
      await page.getByTestId('money-bills').evaluate((section) => section.scrollIntoView({ block: 'center' }))
      await page.screenshot({ path: `${SHOTS}/${name}-${width}-${appearance}.png` })
    }
  }
  await page.evaluate(() => document.documentElement.classList.remove('dark'))
  await setAppearance(page, 'light')
  await page.setViewportSize({ width: 1280, height: 900 })
}

test('a month owed is one row with its total and kind, paid with 付清, and has its PDF button', async ({ page, request }) => {
  test.setTimeout(180_000)
  const sponsor = await approvedSponsor(request)
  const me = await (await request.get('/api/auth/me', { headers: { Authorization: `Bearer ${sponsor.token}` } })).json()
  const asker = await feeAsker(request)
  const asked = await run(request, asker, 'QB_FEE_REQUEST', { kind: 'MANUAL', sponsorId: me.userId, amount: 1000,
    reason: 'S-3 bills e2e' })
  await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: asked.approvalRequestId,
    decision: 'APPROVE' })
  const now = new Date()
  const month = periodOf(now)
  const next = periodOf(monthAfter(now))
  // The approval's result runs after the event is delivered: the fee is then the month's, owed (no cash).
  await expect.poll(async () => (await months(request, sponsor.token, next))[0]?.state, { timeout: 60_000 })
    .toBe('UNPAID')
  // This month is not over: the server lists nothing before it.
  expect(await months(request, sponsor.token, month)).toEqual([])

  await page.clock.setSystemTime(monthAfter(now))
  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).toHaveURL(/\/sponsor\/home$/)
  // The money area's 「账单」 tab is the accounts page at its bills.
  await page.goto('/sponsor/money/bills')
  await expect(page.getByTestId('money-accounts')).toBeVisible()
  const bills = page.getByTestId('money-bills')
  await expect(bills.getByRole('heading', { name: 'Invoices' })).toBeVisible()
  const row = bills.getByTestId('money-bill')
  await expect(row).toHaveCount(1)
  await expect(row).toHaveAttribute('data-period', month)
  await expect(row.getByTestId('money-bill-what')).toContainText('other fees ¥')
  await expect(row.getByTestId('money-bill-state')).toContainText('Unpaid ¥')
  await expect(row.getByTestId('money-bill-pay')).toBeVisible()
  await expect(row.getByTestId('money-bill-pdf')).toBeVisible()
  // None of the old invoices page: no table, no toggle, no pages, no credit notes.
  await expect(page.getByRole('table')).toHaveCount(0)
  await expect(page.getByTestId('wallet-invoices')).toHaveCount(0)
  await expect(page.getByTestId('wallet-credit-notes')).toHaveCount(0)
  await accessibleInBoth(page, 'sponsor bills, a month owed')
  await shots(page, 'S28-unpaid')

  // Cash in the fee account (the automatic payment is off at first launch): 付清 pays the month.
  await fund(request, sponsor.token, 2000)
  await row.getByTestId('money-bill-pay').click()
  await expect(row.getByTestId('money-bill-state')).toHaveText('Paid')
  await expect(row.getByTestId('money-bill-pay')).toHaveCount(0)
  expect((await months(request, sponsor.token, next))[0]).toMatchObject({ state: 'PAID', owed: 0 })
  await shots(page, 'S28-paid')
})

test('a Sponsor without fees sees no bills yet', async ({ page, request }) => {
  const sponsor = await approvedSponsor(request)
  await signIn(page, '/sponsor/', sponsor.email)
  await expect(page).toHaveURL(/\/sponsor\/home$/)
  await page.goto('/sponsor/money/accounts')
  await expect(page.getByTestId('money-bills-none')).toHaveText('No invoices yet')
  await expect(page.getByTestId('money-bill')).toHaveCount(0)
  await shots(page, 'S28-empty')
})
