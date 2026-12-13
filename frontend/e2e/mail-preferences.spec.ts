import { expect } from '@playwright/test'
import { portalCustomer, signInToPortal } from './portal-support'
import { adminToken, chooseLanguage, insert, signIn, test, unique } from './support'

/**
 * Mail preferences (docs/design/18-numbering-approvals-tasks.md section 5.6; decision D49; ROADMAP phase 16s): each
 * sign-in entry lists its own notifications by their names; the mail goes in the interface language, which the
 * language switch sets for both (decision D99).
 */
test('a customer turns off the portal’s shipment notices on the account page', async ({ page, request }) => {
  const customer = await portalCustomer(request)
  await signInToPortal(page, customer)
  await page.getByRole('link', { name: '账户' }).click()

  const shipped = page.getByRole('switch', { name: '发货通知' })
  await expect(shipped).toBeChecked()
  await shipped.click()
  await expect(page.getByTestId('mail-preferences-state')).toContainText('发货通知：已关闭')
  await page.reload()
  await expect(page.getByRole('switch', { name: '发货通知' })).not.toBeChecked()
})

test('the administration lists no customer mail, and the language switch sets the mail’s language too', async ({
  page,
  request,
}) => {
  // A user of their own: the language is the account's, and the shared administrator's stays as it is.
  const token = await adminToken(request)
  const role = await insert(request, token, 'urn:jabiz:dataset:platform:SecRole', {
    roleCode: unique('E2E_MAIL_'),
    labels: { en: 'Mail' },
    enabled: true,
  })
  await insert(request, token, 'urn:jabiz:dataset:platform:SecRolePermission', { roleId: role.id, permission: 'price.read' })
  const userName = unique('reader').toLowerCase()
  const password = 'reader-password-1'
  const created = await request.post('/api/processes/SEC_USER_CREATE/latest', {
    headers: { Authorization: `Bearer ${token}` },
    data: { userName, displayName: userName, password, email: `${userName}@example.com` },
  })
  expect(created.status(), await created.text()).toBe(200)
  await insert(request, token, 'urn:jabiz:dataset:platform:SecUserRole', {
    userId: (await created.json()).output.userId,
    roleId: role.id,
  })
  const accountLanguage = async () => {
    const login = await request.post('/api/auth/login', { data: { userName, password } })
    expect(login.status(), await login.text()).toBe(200)
    const answer = await request.get('/api/auth/account/locale', {
      headers: { Authorization: `Bearer ${(await login.json()).accessToken}` },
    })
    return (await answer.json()).locale
  }

  await signIn(page, { userName, password })
  await page.goto('/account/security')
  const mail = page.getByTestId('account-section-mail')
  // The shipment notice is the portal's (customers): not among the administration's preferences.
  await expect(mail.getByTestId('mail-preferences-none')).toBeVisible()
  await expect(mail.getByRole('switch')).toHaveCount(0)
  // No choice of its own: the mail goes in the interface language, which this browser's choice made the account's.
  await expect(mail.getByRole('combobox')).toHaveCount(0)
  await expect(mail.getByTestId('mail-language-follows')).toContainText('中文')
  await expect.poll(accountLanguage).toBe('zh')

  await chooseLanguage(page, '日本語', 'ja')
  await expect(mail.getByTestId('mail-language-follows')).toContainText('日本語')
  await expect.poll(accountLanguage).toBe('ja')
  // Nothing is offered any more: switching is the choice for both.
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0)
})
