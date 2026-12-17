import { changeLanguage, configureClient, forgetEnvironment, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { deviceKey, deviceWhen } from './devices'
import { eventually, tipText } from '../test/infoTips'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const SPONSOR = { contactName: '林小满', company: '云岭茶舍', intro: null, avatar: null, reviewStatus: 'APPROVED',
  revision: 3 }

const SESSIONS = [
  { id: 'other', current: false, lastUsedAt: '2026-12-01T10:00:00Z',
    device: { browser: 'SAFARI', os: 'IOS', deviceType: 'MOBILE' } },
  { id: 'this', current: true, lastUsedAt: '2026-12-02T05:00:00Z',
    device: { browser: 'CHROME', os: 'MACOS', deviceType: 'DESKTOP' } },
]

interface Options {
  sponsor?: Record<string, unknown> | null
  passwordSet?: boolean
  passwordChangedAt?: string | null
  sessions?: Record<string, unknown>[]
  deletion?: Record<string, unknown>
  providers?: Record<string, unknown>[]
  identities?: Record<string, unknown>[]
}

/** The server of a signed-in Sponsor at the account page; records what was posted. */
function server({ sponsor = SPONSOR, passwordSet = true, passwordChangedAt = null, sessions = SESSIONS,
  deletion = { available: true, pending: null, notices: [], coolingOffSeconds: 30 * 86400 }, providers = [], identities = [] }: Options = {}) {
  const posted: { path: string; body: unknown }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    if (request.method === 'POST') posted.push({ path, body: await request.clone().json().catch(() => null) })
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
          sessionPersistence: 'tab', passkeys: false })
      case '/api/auth/me':
        return json(200, { userId: 'u2', displayName: '林小满', email: 'lin@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.sponsor.me', 'qb.account.read'], emailVerified: true, passwordSet, passwordChangedAt,
          idleTimeoutSeconds: 1800 })
      case '/api/auth/oidc/providers':
        return json(200, providers)
      case '/api/auth/account/identities':
        return json(200, identities)
      case '/api/auth/mfa':
        return json(200, { enrolled: true, pending: false, passkeys: 0, recoveryCodesLeft: 8 })
      case '/api/auth/account/sessions':
        return json(200, { sessions, truncated: false })
      case '/api/auth/account/sessions/revoke-others':
        return json(200, { revoked: 1 })
      case '/api/auth/account/sessions/other/revoke':
        return new Response(null, { status: 204 })
      case '/api/auth/account/deletion':
        return json(200, deletion)
      case '/api/auth/mail/preferences':
        return request.method === 'POST' ? new Response(null, { status: 204 }) : json(200, { templates: [
          { template: 'qb.publication.funds-short', subscribed: true, displayName: '发布余额不足', otherEntry: false },
          { template: 'qb.publication.ended', subscribed: false, displayName: '发布结束', otherEntry: false },
          { template: 'qb.conversation.new', subscribed: true, displayName: '有新对话', otherEntry: false },
          { template: 'qb.prize-claim.waiting', subscribed: true, displayName: '有学者等你确认领奖',
            otherEntry: false }] })
      case '/api/auth/account/locale':
        return request.method === 'POST' ? new Response(null, { status: 204 }) : json(200, { locale: null,
          effective: 'zh', languages: ['en', 'zh', 'ja'], defaultLocale: 'en' })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: sponsor ? [{ id: 's1', version: 1, attributes: sponsor }] : [], offset: 0, limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:me:QbSponsorPage/query':
        return json(200, { items: [], offset: 0, limit: 1 })
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/queries/qb.sponsor.reward-methods':
        return json(200, { items: [{ methods: 'PLATFORM', own: false, maxRewardPerAttempt: null }], offset: 0,
          limit: 1 })
      default:
        return json(404, {})
    }
  })
  return { posted }
}

async function openAccount(options?: Options) {
  const recorded = server(options)
  window.history.replaceState(null, '', '/account')
  render(<App />)
  const page = await screen.findByTestId('account')
  await waitFor(() => expect(within(page).getAllByTestId('account-device')).toHaveLength(1))
  return { page, ...recorded }
}

const valueOf = (testId: string) => screen.getByTestId(`${testId}-value`).textContent

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(async () => {
  forgetEnvironment()
  configureClient({ entry: 'sponsor' })
  session.clear()
  session.store('access', 'refresh')
  await changeLanguage('zh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  document.documentElement.classList.remove('dark')
  await changeLanguage('en')
})

describe('the account and its security (S38)', () => {
  it('has the board\'s head, outline and groups in order', async () => {
    const { page } = await openAccount()
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('账户与安全')
    await eventually(() => expect(tipText('account-description'))
      .toContain('你本人（林小满）的登录账户。和云岭茶舍的资料分开'))
    await screen.findByTestId('account-deletion-section')
    // The Sponsor entry's waiting period, from the server (platform D88).
    expect(screen.getByTestId('account-deletion-hint')).toHaveTextContent(
      '申请后有 30 天可以反悔。主页、商品、资料会删除，进行中的发布会结束；账单和交易记录按法律保留。')
    // S-5: the row as board S38 draws it, while the entry allows deletion (QB_SPONSOR_ACCOUNT_DELETION on).
    expect(screen.getByTestId('account-deletion-request')).toHaveTextContent('申请删除')
    expect([...page.querySelectorAll('h2')].map((h) => h.textContent))
      .toEqual(['登录', '安全', '登录中的设备', '收哪些邮件', '语言与外观', '删除账户'])
    const outline = screen.getByTestId('account-outline')
    expect(outline).toHaveClass('hidden', 'md:block')
    expect(within(outline).getAllByRole('link').map((a) => a.textContent))
      .toEqual(['登录', '安全', '登录中的设备', '收哪些邮件', '语言与外观', '删除账户'])
  })

  it('names each row as drawn and opens the platform\'s blocks', async () => {
    await openAccount()
    const rows = (group: string) => within(screen.getByTestId(group)).getAllByTestId(/-label$/)
      .map((name) => name.textContent)
    expect(rows('account-sign-in')).toEqual(['名字', '邮箱', '密码'])
    expect(rows('account-security')).toEqual(['二次验证'])
    // One language for the pages and the mail (the requester, 2026-12-13): no mail-language row of its own.
    expect(rows('account-mail')).toEqual(['必收', '待办提醒'])
    expect(rows('account-appearance')).toEqual(['语言', '外观', '提示音'])

    await waitFor(() => expect(valueOf('account-email')).toBe('lin@example.com · 已验证'))
    // No change of the address: the platform has none for oneself.
    expect(within(screen.getByTestId('account-email')).queryByRole('button')).toBeNull()
    expect(valueOf('account-password')).toBe('已设置')
    await waitFor(() => expect(valueOf('account-mfa')).toBe('已开启 · 手机上的验证器 · 恢复码还剩 8 个'))
    // S38 at 390: the line wraps only after a "·", "恢复码还剩 8 个" stays whole (no "个" alone, no line starting "·").
    expect([...screen.getByTestId('account-mfa-value').querySelectorAll('[data-part]')].map((part) => part.textContent))
      .toEqual(['已开启 ·', '手机上的验证器 ·', '恢复码还剩 8 个'])
    expect(valueOf('account-mail-always')).toBe('充值、发布的审核结果、发布被停止')
    // Q119v (R2, board S38): the row names the two "waiting for you" kinds, in the board's order.
    await waitFor(() => expect(valueOf('account-mail-reminders')).toBe('有学者等你确认领奖、有新对话时 · 开'))

    const opens = async (button: string, block: string) => {
      await userEvent.click(await screen.findByTestId(button))
      const dialog = await screen.findByTestId(`${button}-dialog`)
      expect(await within(dialog).findByTestId(block)).toBeInTheDocument()
      await userEvent.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByTestId(`${button}-dialog`)).toBeNull())
    }
    await opens('account-password-change', 'change-password')
    await opens('account-mfa-manage', 'mfa-settings')
    await opens('account-mail-reminders-change', 'mail-preferences')
    await opens('account-deletion-request', 'account-deletion')
    await opens('account-page-language-change', 'language-switch')
    await opens('account-look-change', 'account-appearance-choice')
  })

  it('says the waiting period without a number when the server gives none in whole days', async () => {
    await openAccount({ deletion: { available: true, pending: null, notices: [] } })
    expect(await screen.findByTestId('account-deletion-hint')).toHaveTextContent('申请后在冷静期内可以反悔。')
  })

  it('says the day the password was last changed (S38 ①, platform D97)', async () => {
    const year = new Date().getFullYear()
    await openAccount({ passwordChangedAt: `${year}-10-03T03:00:00Z` })
    await waitFor(() => expect(valueOf('account-password')).toBe('10月3日改过'))
  })

  it('says when no password is set yet', async () => {
    await openAccount({ passwordSet: false })
    expect(valueOf('account-password')).toBe('还没有设置')
  })

  it('lists this device first and signs out the others', async () => {
    const { posted } = await openAccount()
    const devices = screen.getByTestId('account-devices')
    const rows = within(devices).getAllByTestId(/^account-device(-current)?$/)
    expect(rows.map((row) => row.dataset.testid)).toEqual(['account-device-current', 'account-device'])
    expect(rows[0]).toHaveTextContent('这台电脑')
    expect(rows[0]).toHaveTextContent('Chrome · 现在')
    expect(within(rows[0]).queryByRole('button')).toBeNull()
    expect(rows[1]).toHaveTextContent('iPhone')

    await userEvent.click(within(rows[1]).getByTestId('account-device-sign-out'))
    await waitFor(() => expect(posted.map((p) => p.path)).toContain('/api/auth/account/sessions/other/revoke'))
    await userEvent.click(within(devices).getByTestId('account-devices-sign-out-others'))
    await waitFor(() => expect(posted.map((p) => p.path)).toContain('/api/auth/account/sessions/revoke-others'))
  })

  it('says there is no other device when this is the only one', async () => {
    server({ sessions: [SESSIONS[1]] })
    window.history.replaceState(null, '', '/account')
    render(<App />)
    expect(await screen.findByTestId('account-devices-none')).toHaveTextContent('没有其他设备')
    expect(screen.queryByTestId('account-devices-sign-out-others')).toBeNull()
  })

  it('changes the name through the Sponsor\'s profile', async () => {
    const { posted } = await openAccount()
    await userEvent.click(await screen.findByTestId('account-name-change'))
    const input = await screen.findByTestId('account-name-input')
    await userEvent.clear(input)
    await userEvent.type(input, '林满')
    await userEvent.click(screen.getByTestId('account-name-save'))
    await waitFor(() => expect(posted.map((p) => p.path)).toContain('/api/processes/QB_SPONSOR_PROFILE_SAVE/latest'))
  })

  it('offers no change of the name before the approval, and no deletion where the entry has none', async () => {
    server({ sponsor: { ...SPONSOR, reviewStatus: 'PENDING' },
      deletion: { available: false, pending: null, notices: [] } })
    window.history.replaceState(null, '', '/account')
    render(<App />)
    await screen.findByTestId('account-device')
    await waitFor(() => expect(valueOf('account-name')).toBe('林小满'))
    expect(screen.queryByTestId('account-name-change')).toBeNull()
    expect(screen.queryByTestId('account-deletion-section')).toBeNull()
    expect(screen.queryByTestId('account-outline-deletion')).toBeNull()
  })

  it('names devices by what they are', () => {
    expect(deviceKey({ os: 'IOS', deviceType: 'TABLET' }, false)).toBe('s38.devices.named.ipad')
    expect(deviceKey({ os: 'ANDROID', deviceType: 'MOBILE' }, false)).toBe('s38.devices.named.androidPhone')
    expect(deviceKey(undefined, true)).toBe('s38.devices.current.OTHER')
  })

  it('writes when a device was last used as the board does', () => {
    const t = (key: string, values: Record<string, string>) =>
      `${key.split('.').pop()} ${Object.values(values).join(' ')}`
    const now = new Date(2026, 11, 2, 14, 0)
    expect(deviceWhen(new Date(2026, 11, 2, 9, 5).toISOString(), now, 'zh', t)).toBe('today 09:05')
    expect(deviceWhen(new Date(2026, 11, 1, 21, 10).toISOString(), now, 'zh', t)).toBe('yesterday 21:10')
    expect(deviceWhen(new Date(2026, 10, 28, 21, 30).toISOString(), now, 'zh', t)).toBe('date 11月28日 21:30')
  })

  it('names every provider the entry offers, linked or not, by its own name', async () => {
    await changeLanguage('zh')
    server({ providers: [{ id: 'google', label: 'google' }, { id: 'apple', label: 'Apple' }],
      identities: [{ provider: 'google', subject: 'g-1' }] })
    render(<App />)
    expect(await screen.findByTestId('account-identities')).toHaveTextContent('Google 已关联 · Apple 没有')
  })

  it('passes axe in light and dark', async () => {
    await openAccount()
    await screen.findByTestId('account-deletion-section')
    await expectAccessible()
    document.documentElement.classList.add('dark')
    await expectAccessible()
  })
})
