import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'

/*
 * Q119h, boards S1 and S2 in Chinese: the entry pages and the mailed links' pages say what the boards write, through
 * the platform blocks' options (17zz39) and this app's words (`words.ts`).
 */

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

let posted: { path: string; body: unknown }[] = []
let invalid = false

function server() {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const path = new URL(request.url, window.location.origin).pathname
    if (request.method === 'POST') posted.push({ path, body: await request.clone().json().catch(() => null) })
    if (invalid && /check$|verify-email$|email-link\/confirm$/.test(path)) {
      return json(422, { status: 422, violations: [{ field: null, ruleCode: 'TOKEN_INVALID', message: 'Invalid token' }] })
    }
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, { name: 'sponsor', selfRegistration: true, appPath: '/', sessionPersistence: 'tab',
          passwordMinLength: 10, emailLink: true, emailLinkTtlSeconds: 1800, passkeys: true })
      case '/api/auth/oidc/providers':
        return json(200, [{ id: 'google', kind: 'google', label: 'Google' }])
      case '/api/auth/passkey/options':
        return new Promise<Response>(() => {})
      case '/api/auth/register':
      case '/api/auth/verify-email/resend':
        return new Response(null, { status: 202 })
      case '/api/auth/password-reset/check':
        return json(200, { email: 'chen@yunling-tea.jp' })
      case '/api/auth/verify-email/check':
        // The check answers the link's address (platform 17zz50, D93): S2 ② does not show it (no `verifiedSign`).
        return json(200, { passwordRequired: false, email: 'chen@yunling-tea.jp' })
      case '/api/auth/verify-email':
        return new Response(null, { status: 204 })
      case '/api/public/queries/qb.public.legal': {
        const kind = new URL(request.url, window.location.origin).searchParams.get('p.kind')
        return json(200, { items: [{ kind, versionNo: kind === 'TERMS_SPONSOR' ? 3 : 1,
          effectiveAt: kind === 'COMMERCE_NOTICE' ? '2026-04-01T00:00:00Z' : '2026-10-01T00:00:00Z' }] })
      }
      case '/api/auth/email-link/check': {
        // Asked today at 12:58 from Chrome on macOS (platform D87, D95).
        const at = new Date()
        at.setHours(12, 58, 0, 0)
        return json(200, { signUp: false, join: false, email: 'chen@yunling-tea.jp', requestedAt: at.toISOString(),
          requestedBrowser: 'CHROME', requestedOs: 'MACOS' })
      }
      default:
        return json(404, {})
    }
  })
}

beforeEach(async () => {
  posted = []
  invalid = false
  configureClient({ entry: 'sponsor' })
  session.clear()
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
  server()
  await act(() => changeLanguage('zh'))
})

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'credentials')
  window.history.replaceState(null, '', '/')
  await changeLanguage('en')
})

const sign = (within: Element) => within.querySelector('[data-slot="entry-title-icon"]')?.getAttribute('data-icon')

describe('S1 in the boards\' words', () => {
  it('S1a: "或者" between the ways, and what a passkey is under its button', async () => {
    vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {})
    Object.defineProperty(navigator, 'credentials', { value: {}, configurable: true })
    window.history.replaceState(null, '', '/login')
    render(<App />)
    expect(await screen.findByTestId('login-passkey-hint')).toHaveTextContent('用手机或电脑的指纹、面容、锁屏密码')
    // The line just above the providers' buttons.
    expect((await screen.findByTestId('oidc-buttons')).previousElementSibling).toHaveTextContent(/^或者$/)
  })

  it('S1a (17zz42): the passkey is the filled button, 登录 near black, 忘了密码 at the end of the 密码 label row', async () => {
    vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {})
    Object.defineProperty(navigator, 'credentials', { value: {}, configurable: true })
    window.history.replaceState(null, '', '/login')
    const { container } = render(<App />)
    expect(await screen.findByTestId('login-passkey')).toHaveAttribute('data-primary', 'true')
    expect(screen.getByRole('button', { name: '登录' })).toHaveClass('bg-foreground')
    // The fields are labelled above their boxes, as drawn: 邮箱, then 密码 with 忘了密码 at its end.
    expect(screen.getByLabelText('邮箱')).toBe(screen.getByTestId('login-user-name'))
    const row = screen.getByTestId('forgot-password').closest('[data-slot="entry-field-label-row"]') as HTMLElement
    expect(row).toHaveTextContent(/^密码忘了密码$/)
    expect(screen.getByTestId('forgot-password')).toHaveAttribute('href', '/password-reset')
    expect(screen.getByLabelText('密码')).toHaveAttribute('type', 'password')
    await expectAccessible(container)
  })

  it('S1a ③ (17zz43): on a phone the three ✓ points show in the column above the card', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    window.history.replaceState(null, '', '/login')
    const { container } = render(<App />)
    await screen.findByTestId('login-user-name')
    const points = container.querySelector('[data-slot="entry-intro-points"]') as HTMLElement
    expect(points).not.toHaveClass('hidden')
    expect(points.querySelectorAll('li')).toHaveLength(3)
    expect(points.closest('[data-slot="entry-panel"]')).not.toBeNull()
  })

  it('S1b: the providers first, then the name, the address and one password, the three lines, no language', async () => {
    window.history.replaceState(null, '', '/signup')
    const { container } = render(<App />)
    const card = await screen.findByTestId('sign-up')
    expect(within(card).getByTestId('sign-up-lead')).toHaveTextContent('先建一个账号，再申请成为发起方。申请要经运营商审核。')
    expect(await within(card).findByTestId('sign-up-or-email')).toHaveTextContent('或者用邮箱')
    expect(Array.from(card.querySelectorAll('input')).map((el) => el.getAttribute('autocomplete')))
      .toEqual(['name', 'email', 'new-password'])
    expect(within(card).getByText('用公司的邮箱更好：之后的企业实名认证要用公司的域名。')).toBeInTheDocument()
    expect(await within(card).findByText('至少 10 个字符。')).toBeInTheDocument()
    // The password's label is 密码 (17zz42), above its box like the others.
    expect(within(card).getByLabelText('密码')).toBe(within(card).getByTestId('new-password'))
    expect(card).not.toHaveTextContent('邮件语言')
    await expectAccessible(container)
  })
})

describe('S2 in the boards\' words', () => {
  it('① after signing up: "去邮箱看看" under ✉, "再寄一次" and "换个邮箱", no tabs', async () => {
    window.history.replaceState(null, '', '/signup')
    render(<App />)
    const card = await screen.findByTestId('sign-up')
    await userEvent.type(within(card).getByLabelText('你的名字'), '陈静')
    await userEvent.type(within(card).getByLabelText('邮箱'), 'chen@yunling-tea.jp')
    await userEvent.type(within(card).getByTestId('new-password'), 'long-enough-1')
    await userEvent.click(card.querySelector('form button[type=submit]')!)
    const sent = await screen.findByTestId('sign-up-sent')
    expect(within(sent).getByRole('heading', { level: 2 })).toHaveTextContent('去邮箱看看')
    expect(sign(sent)).toBe('mail')
    expect(within(sent).getByTestId('sign-up-send-again')).toHaveTextContent('再寄一次')
    expect(within(sent).getByTestId('sign-up-other-address')).toHaveTextContent('换个邮箱')
    expect(screen.queryByTestId('sign-in-link')).toBeNull()
    expect(posted.find((p) => p.path === '/api/auth/register')?.body).toMatchObject({ locale: 'zh' })
  })

  it('② verified: "邮箱验证好了" under ✓, the next step and "继续申请"', async () => {
    window.history.replaceState(null, '', '/auth/verify-email?entry=sponsor&token=t1')
    const { container } = render(<App />)
    // 17zz44 (D89): checked on opening, then the tabs of this browser are asked (none here): the button is there after.
    await waitFor(() => expect(screen.getByTestId('verify-start')).toBeEnabled(), { timeout: 4000 })
    await userEvent.click(screen.getByTestId('verify-start'))
    expect(await screen.findByTestId('verify-state'))
      .toHaveTextContent('下一步：看平台的官方视频、答几道题，点亮「成为发起方」，然后填写申请。')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('邮箱验证好了')
    expect(sign(container)).toBe('ok')
    expect(screen.getByTestId('auth-continue')).toHaveTextContent('继续申请')
    expect(screen.queryByTestId('verified-address')).toBeNull()
  })

  it('③ one new password, the address in the sentence above it', async () => {
    window.history.replaceState(null, '', '/auth/password-reset?entry=sponsor&token=t1')
    render(<App />)
    expect(await screen.findByTestId('reset-for'))
      .toHaveTextContent('给 chen@yunling-tea.jp 设新密码。设好后，其他设备上的登录都会退出。')
    expect(screen.getByTestId('new-password')).toBeInTheDocument()
    expect(screen.queryByTestId('new-password-confirm')).toBeNull()
    // 17zz42: no rule line under 新密码 (the board draws none), the sentence 15 px, the button a pill of its own width.
    expect(screen.getByLabelText('新密码')).toBe(screen.getByTestId('new-password'))
    expect(screen.queryByText('至少 10 个字符。')).toBeNull()
    expect(screen.getByTestId('reset-for')).toHaveClass('text-[0.9375rem]')
    expect(screen.getByRole('button', { name: '保存新密码' }).closest('[data-slot="entry-actions"]'))
      .toHaveAttribute('data-layout', 'inline')
  })

  it('⑤ "不是我" beside signing in with a mailed link', async () => {
    window.history.replaceState(null, '', '/auth/email-link?entry=sponsor&token=t1')
    render(<App />)
    expect(await screen.findByTestId('email-link-not-me')).toHaveTextContent('不是我')
    expect(screen.getByTestId('email-link-not-me')).toHaveAttribute('href', '/login')
    // 17zz42: 登录 and 不是我 side by side.
    const actions = screen.getByTestId('email-link-not-me').closest('[data-slot="entry-actions"]')
    expect(actions).toHaveAttribute('data-layout', 'inline')
    expect(actions).toContainElement(screen.getByTestId('email-link-start'))
  })

  it('⑤ says when and from which browser the link was asked for, before the hint and without the address', async () => {
    window.history.replaceState(null, '', '/auth/email-link?entry=sponsor&token=t1')
    const { container } = render(<App />)
    expect(await screen.findByTestId('email-link-requested')).toHaveTextContent(/^这个链接是 12:58 从 Chrome 请求的。$/)
    expect(container).toHaveTextContent('是你本人就按下面登录；不是就关掉这页，什么也不会发生。')
    expect(screen.queryByTestId('email-link-address')).toBeNull()
    // Nothing used before the click (D54): only the dry-run check.
    expect(posted.map((p) => p.path)).toEqual(['/api/auth/email-link/check'])
  })

  it('⑥ a link that is no good: "这个链接不能用了" under !, back to signing in', async () => {
    invalid = true
    window.history.replaceState(null, '', '/auth/email-link?entry=sponsor&token=t1')
    const { container } = render(<App />)
    // Told on opening the page, before any click (platform D95).
    const back = await screen.findByTestId('invalid-link-back')
    expect(screen.queryByTestId('email-link-start')).toBeNull()
    expect(back).toHaveTextContent('回到登录')
    expect(back).toHaveAttribute('href', '/login')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('这个链接不能用了')
    expect(container).toHaveTextContent('链接只能用一次，30 分钟内有效。回到登录页重新要一封就行。')
    expect(sign(container)).toBe('alert')
    // 17zz43: the board's warm orange, not red.
    expect(container.querySelector('[data-slot="entry-title-icon"]')).toHaveAttribute('data-tone', 'warning')
    await waitFor(() => expect(screen.queryByLabelText('邮箱')).toBeNull())
  })
})

describe('S3 in the boards\' words', () => {
  it('names the commerce notice as the board does, with each text\'s version and date from the legal data, the notice\'s update', async () => {
    window.history.replaceState(null, '', '/help')
    render(<App />)
    const commerce = await screen.findByTestId('help-terms-COMMERCE_NOTICE')
    expect(commerce).toHaveTextContent('特定商业交易法的标示')
    expect(await screen.findByTestId('help-terms-version-TERMS_SPONSOR')).toHaveTextContent(/^第 3 版 · 2026年10月1日起$/)
    // B-3 S3-3: the notice says when it was updated, not its version (board S3: 2026年4月1日更新).
    expect(await screen.findByTestId('help-terms-version-COMMERCE_NOTICE')).toHaveTextContent(/^2026年4月1日更新$/)
  })
})
