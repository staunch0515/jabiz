import type { APIRequestContext, Page } from '@playwright/test'
import { accountant, ACCOUNTANT_ROLE } from './journal'
import { adminToken, expect, insert, PASSWORD, rows, run, setAppearance, tokenOf } from './support'

/*
 * Data for the bills tests (S-3, board S28): a real platform fee through the four-eyes fee request, and the months as
 * the page reads them (`qb.sponsor.fee-months`).
 */

const ROLES = 'urn:jabiz:dataset:platform:SecRole'
const ROLE_PERMISSIONS = 'urn:jabiz:dataset:platform:SecRolePermission'

/** The accountant, able to ask for a fee by hand (`qb.fee.manage`); an administrator approves it. */
export async function feeAsker(request: APIRequestContext) {
  const { email } = await accountant(request)
  const admin = await adminToken(request)
  const roleId = (await rows(request, admin, ROLES, [{ field: 'roleCode', op: 'eq', value: ACCOUNTANT_ROLE }], 1))[0].id
  const held = (await rows(request, admin, ROLE_PERMISSIONS, [{ field: 'roleId', op: 'eq', value: roleId }]))
    .map((row) => row.attributes.permission)
  if (!held.includes('qb.fee.manage')) await insert(request, admin, ROLE_PERMISSIONS, { roleId, permission: 'qb.fee.manage' })
  return tokenOf(request, email, PASSWORD, 'admin')
}

/** The second day of the month after `day`, in the morning: the page then shows `day`'s month as over. */
export function monthAfter(day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth() + 1, 2, 10, 0)
}

export function periodOf(day: Date): string {
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}`
}

/** The Sponsor's months before `before`, as the page reads them. */
export async function months(request: APIRequestContext, token: string, before: string) {
  const response = await request.post('/api/queries/qb.sponsor.fee-months', {
    headers: { Authorization: `Bearer ${token}` }, data: { params: { before }, limit: 24 } })
  expect(response.status(), await response.text()).toBe(200)
  return (await response.json()).items as Record<string, unknown>[]
}

/** A fee by hand of `amount` (before tax) on the Sponsor, asked and approved; waits until the month lists it. */
export async function feeByHand(request: APIRequestContext, sponsorToken: string, amount: number) {
  const me = await (await request.get('/api/auth/me', { headers: { Authorization: `Bearer ${sponsorToken}` } })).json()
  const asked = await run(request, await feeAsker(request), 'QB_FEE_REQUEST', { kind: 'MANUAL', sponsorId: me.userId,
    amount, reason: 'S-3 bills e2e' })
  await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: asked.approvalRequestId,
    decision: 'APPROVE' })
  // The approval's result runs once the event is delivered.
  const next = periodOf(monthAfter(new Date()))
  await expect.poll(async () => (await months(request, sponsorToken, next)).length, { timeout: 60_000 }).toBe(1)
  return { sponsorId: String(me.userId) }
}

/**
 * F-M16: gift credit of `amount` granted to the Sponsor by hand (the fee request's kind CREDIT, asked and approved);
 * waits until the Sponsor's fee account holds it.
 */
export async function giftByHand(request: APIRequestContext, sponsorToken: string, amount: number) {
  const me = await (await request.get('/api/auth/me', { headers: { Authorization: `Bearer ${sponsorToken}` } })).json()
  const asked = await run(request, await feeAsker(request), 'QB_FEE_REQUEST', { kind: 'CREDIT', sponsorId: me.userId,
    amount, reason: 'F-M16 gift e2e' })
  await run(request, await adminToken(request), 'APPROVAL_DECIDE', { requestId: asked.approvalRequestId,
    decision: 'APPROVE' })
  await expect.poll(async () => {
    const response = await request.post('/api/queries/qb.sponsor.wallet', {
      headers: { Authorization: `Bearer ${sponsorToken}` }, data: { limit: 1 } })
    return Number((await response.json()).items?.[0]?.feeCreditBalance ?? 0)
  }, { timeout: 60_000 }).toBe(amount)
}

/**
 * Screenshots of the page with the bills in the middle of the viewport (a full-page shot catches the sticky header half
 * way down; the phone's bottom bar covers the page's last lines), at 1440 and 390, light and dark, once the page has
 * settled (no running transitions, no fetches).
 */
export async function billShots(page: Page, dir: string, name: string) {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    for (const appearance of ['light', 'dark'] as const) {
      await setAppearance(page, appearance)
      await page.evaluate((chosen) => document.documentElement.classList.toggle('dark', chosen === 'dark'), appearance)
      await page.getByTestId('money-bills').evaluate((section) => section.scrollIntoView({ block: 'center' }))
      await page.waitForLoadState('networkidle')
      await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)))
      await page.waitForTimeout(400)
      await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)))
      await page.screenshot({ path: `${dir}/${name}-${width}-${appearance}.png` })
    }
  }
  await page.evaluate(() => document.documentElement.classList.remove('dark'))
  await setAppearance(page, 'light')
  await page.setViewportSize({ width: 1280, height: 900 })
}
