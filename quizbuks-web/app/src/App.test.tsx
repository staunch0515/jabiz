import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { questionRows } from './test/audienceQuestions'
import App from './App'
import { ACCOUNT_SECURITY_PATH } from './pages/accountPaths'
import { soundEnabled } from './qb/sound'
import './messages'

/** The window's width: a phone (390) or a wide screen (1440); jsdom starts at 1024. */
function atWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device', environment: 'staging', emailLink: true }

interface Me {
  emailVerified?: boolean
  profile?: Record<string, unknown> | null
  /** The accounts at identity providers linked already. */
  identities?: Record<string, unknown>[]
  /** What they told for matching, as stored. */
  answers?: Record<string, unknown>[]
  /** Q57: the account has the sound effects off. */
  soundOff?: boolean
  /** Q59a: the languages of the quizzes switched on (comma-separated), none when absent. */
  contentLanguages?: string
  /** The answer to saving the profile when it is refused. */
  refusal?: Record<string, unknown>
}

/** Whether the entry takes passkeys (Q97): off unless a test turns it on. */
let entryPasskeys = false

/** Whether the entry signs in and signs up with one "continue" (Q113f-2): off unless a test turns it on. */
let entryUnified = false

/** What the check of a mailed link says (Q113f-2): whether it opens an account that needs its name first. */
let linkSignUp = false

/** What else the check of a mailed link answers (P7, ㉟e): the address and when and where it was asked for. */
let linkCheck: Record<string, unknown> = {}

/** What the account's deletion says (Q71): off unless a test turns it on. */
let deletionStatus: Record<string, unknown> = { available: false, pending: null, notices: [] }

/** How the unsubscribe link (D92) answers: the status, then the template's name and the masked address. */
let unsubscribeStatus = 200
let resubscribeStatus = 200
const UNSUBSCRIBED = { displayName: '发起方的新知识问答', address: 'y***@example.com' }

/**
 * The server as the app sees it: its entry, the identity providers given (none by default), and for a signed-in taker their identity, profile,
 * the countries and currencies. Records what was asked and what was posted.
 */
function server(me?: Me, providers: unknown[] = []) {
  const asked: string[] = []
  const posted: { path: string; body: unknown }[] = []
  let profile = me?.profile ?? null
  let mailLocale: string | null = null
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    asked.push(path + url.search)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, { ...ENTRY, passkeys: entryPasskeys, unifiedSignIn: entryUnified })
      case '/api/auth/email-link':
        return new Response(null, { status: 202, headers: { 'Content-Length': '0' } })
      // Every refused password alike (wrong, no account, no password): the server's one answer.
      case '/api/auth/login':
        return json(401, { status: 401, detail: '邮箱或密码不对。',
          violations: [{ field: null, ruleCode: 'LOGIN_FAILED', message: '邮箱或密码不对。' }] })
      case '/api/auth/email-link/check':
        return json(200, { signUp: linkSignUp, ...linkCheck })
      case '/api/auth/oidc/providers':
        return json(200, providers)
      // P7 (boards ㉟g ㉟h): the verification link's check answers its address (platform 17zz50, D93).
      case '/api/auth/verify-email/check':
        return json(200, { passwordRequired: false, ownSession: false, email: 'new@example.com' })
      case '/api/auth/verify-email':
        return new Response(null, { status: 204 })
      // P7 (board ㉟m): a reset link, and the new password set (no session opens, D36-5).
      case '/api/auth/password-reset/check':
        return json(200, { email: 'mei@example.com' })
      // ㉞f: the reset link asked for (the same answer for any address).
      case '/api/auth/password-reset/request':
        return new Response(null, { status: 202 })
      case '/api/auth/password-reset/confirm':
        return new Response(null, { status: 204 })
      // P7 (board ㉟k): the provider's address has an account already.
      case '/api/auth/oidc/callback':
        return json(403, { status: 403, email: 'you@gmail.com',
          violations: [{ field: null, ruleCode: 'OIDC_ACCOUNT_EXISTS', message: 'x' }] })
      case '/api/auth/account/passkeys':
        return json(200, [])
      case '/api/auth/account/deletion':
        return json(200, deletionStatus)
      case '/api/auth/me':
        return me ? json(200, { userId: 'u1', displayName: 'Mei', email: 'mei@example.com', roles: ['QB_TAKER'],
          permissions: ['qb.me', 'qb.account.read', 'qb.country.read', 'qb.help.use'], emailVerified: me.emailVerified ?? true,
          idleTimeoutSeconds: 0 }) : json(401, {})
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: profile ? [{ id: 'p1', version: 1, attributes: profile }] : [], offset: 0, limit: 1 })
      case '/api/queries/qb.app.audience-questions':
        return json(200, { items: questionRows, offset: 0, limit: 500 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfileAttribute/query':
        // Q121f (㉗): the profile reads what the taker told for matching (none here unless given).
        return json(200, { items: (me?.answers ?? []).map((attributes) => ({ attributes })), offset: 0, limit: 100 })
      case '/api/datasets/urn:jabiz:dataset:default:QbCountry/query':
        return json(200, { items: [
          { id: 'c1', attributes: { code: 'JP', name: { en: 'Japan', zh: '日本', ja: '日本' } } },
          { id: 'c3', attributes: { code: 'US', name: { en: 'United States', zh: '美国', ja: 'アメリカ' } } },
          { id: 'c2', attributes: { code: 'FR', name: { en: 'France', zh: '法国', ja: 'フランス' } } },
        ], offset: 0, limit: 300 })
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:currency':
        return json(200, [{ code: 'USD', label: 'US dollar' }, { code: 'EUR', label: 'Euro' },
          { code: 'JPY', label: 'Japanese yen' }])
      case '/api/auth/account/identities':
        return json(200, me?.identities ?? [])
      case '/api/auth/mail/preferences':
        // The app's own notifications only (decision D49): the platform filters by the token's entry.
        return request.method === 'POST' ? new Response(null, { status: 204 }) : json(200, { templates: [
          { template: 'qb.prize-won', subscribed: true, displayName: 'Prizes and Kudos', otherEntry: false },
          { template: 'qb.welcome', subscribed: true, displayName: 'Welcome after registration', otherEntry: false }] })
      case '/api/auth/account/push':
        return json(200, { enabled: true, webPushKey: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
          templates: [{ template: 'qb.prize-won', name: 'Prizes won', subscribed: true }], devices: [] })
      case '/api/auth/mail/unsubscribe':
        return unsubscribeStatus === 200 ? json(200, UNSUBSCRIBED) : json(unsubscribeStatus, { code: 'TOKEN_INVALID' })
      case '/api/auth/mail/resubscribe':
        return resubscribeStatus === 200 ? json(200, UNSUBSCRIBED) : json(resubscribeStatus, { code: 'TOKEN_INVALID' })
      case '/api/auth/account/locale':
        if (request.method === 'POST') {
          mailLocale = (body as { locale: string }).locale || null
          return new Response(null, { status: 204 })
        }
        return json(200, { locale: mailLocale, effective: mailLocale ?? 'en', languages: ['en', 'zh', 'ja'],
          defaultLocale: 'en' })
      case '/api/datasets/urn:jabiz:dataset:me:QbUserSettings/query':
        return json(200, { items: me?.soundOff || me?.contentLanguages ? [{ id: 'u1', version: 0, attributes: {
          userId: 'u1', soundOff: me?.soundOff === true, contentLanguages: me?.contentLanguages ?? null } }]
          : [], offset: 0, limit: 1 })
      case '/api/processes/QB_SETTINGS_SAVE/latest':
        return json(200, { output: { soundOn: (body as { soundOn: boolean | null }).soundOn ?? true } })
      case '/api/processes/QB_PROFILE_SAVE/latest':
        if (me?.refusal) return json(422, me.refusal)
        profile = { displayName: (body as { displayName: string }).displayName, countryCode: 'JP', city: null,
          preferredCurrency: 'JPY', revision: 1 }
        return json(200, { output: { userId: 'u1', profileId: 'p1', revision: 1, editedAt: '2026-10-14T00:00:00Z',
          created: true } })
      case '/api/public/queries/qb.public.publication':
        return url.searchParams.get('p.publicationId') === 'abc'
          ? json(200, { items: [{ publicationId: 'abc', name: '一片叶子背后的山', quizTitle: '一片叶子背后的山',
            sponsorCompany: '云岭茶舍（样板）', cover: null }], offset: 0, limit: 1 })
          : json(200, { items: [], offset: 0, limit: 1 })
      // T3 (board ㉟b at the sign-up link): the countries and the texts, read before there is an account.
      case '/api/public/queries/qb.public.countries':
        return json(200, { items: url.searchParams.get('offset') ? [] : [{ code: 'JP', name: { zh: '日本', en: 'Japan',
          ja: '日本' } }], offset: 0, limit: 100 })
      case '/api/public/queries/qb.public.legal':
        return json(200, { items: [{ kind: url.searchParams.get('p.kind'), versionNo: 1, title: 'Terms', body: '',
          effectiveFrom: '2026-01-01T00:00:00Z' }], offset: 0, limit: 100 })
      default:
        return json(404, {})
    }
  })
  return { asked, posted }
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  entryPasskeys = false
  entryUnified = false
  linkSignUp = false
  linkCheck = {}
  // The entry is read once a page load (configuring the entry forgets it): each test's server answers it again.
  configureClient({ entry: 'app' })
  session.clear()
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
  atWidth(1024)
  // The browser's hints for the country: Japanese in Japan.
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ja-JP', 'en'])
})
afterEach(async () => {
  vi.restoreAllMocks()
  // A test that switches the interface language must not leave it to the next one.
  await changeLanguage('en')
})

describe('a visitor', () => {
  it('goes from the root straight to the sign-in: no introduction (T3, board ㉞)', async () => {
    server()
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    expect(screen.queryByTestId('intro')).toBeNull()
  })

  it('goes to the sign-in of the app\'s own entry, with sign-up and password reset', async () => {
    const { asked } = server()
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    await waitFor(() => expect(document.querySelector('a[href="/signup"]')).not.toBeNull())
    expect(document.querySelector('a[href="/password-reset"]')).not.toBeNull()
    await waitFor(() => expect(asked).toContain('/api/auth/oidc/providers?entry=app'))
    // A test system says so before signing in (platform 16zd): the entry names the environment.
    expect(await screen.findByTestId('environment-badge')).toHaveTextContent('staging')
  })

  it('says 打开邮箱 in words once the reset link is sent, for a known mail service (board ㉞f)', async () => {
    server()
    window.history.replaceState(null, '', '/password-reset')
    render(<App />)
    await userEvent.type((await screen.findByTestId('password-reset')).querySelector('input')!, 'mei@gmail.com')
    await userEvent.click(screen.getByTestId('password-reset').querySelector('form button[type="submit"]')!)
    const open = await screen.findByTestId('reset-open-mailbox')
    expect(open).toHaveAttribute('href', 'https://mail.google.com/mail/')
    expect(screen.getByTestId('reset-check-spam')).toBeInTheDocument()
  })

  it('signs in and signs up with Google, Apple, Facebook and LINE as full-width buttons on a phone (Q40; Q113 §9.4)', async () => {
    // A phone: the providers are full-width buttons at every width, as on x.com (the open look makes them pills).
    atWidth(390)
    server(undefined, [{ id: 'google', kind: 'google', label: 'Google' }, { id: 'apple', kind: 'apple',
      label: 'Continue with Apple' }, { id: 'facebook', kind: 'facebook', label: 'Facebook' },
    { id: 'line', kind: 'line', label: 'LINE' }])
    render(<App />)
    const row = await screen.findByTestId('oidc-buttons')
    // In English they come first (17zk, suggestion ③): a group named "Other ways to sign in".
    expect(row).toHaveAccessibleName('Other ways to sign in')
    expect(within(row).getAllByRole('button').map((b) => b.getAttribute('data-kind')))
      .toEqual(['google', 'apple', 'facebook', 'line'])
    expect(within(row).getAllByRole('button').every((b) => b.classList.contains('w-full'))).toBe(true)
    // Apple's button says Apple's own title, not the provider's label (platform D67; 2026-12-29).
    expect(within(row).getByTestId('oidc-apple')).toHaveTextContent('Sign in with Apple')
    cleanup()
    window.history.replaceState(null, '', '/signup')
    render(<App />)
    // On the sign-up page, as on the sign-in page, under the words of signing up; with the terms' note (17u).
    const signUp = await screen.findByTestId('oidc-buttons')
    expect(screen.getByTestId('sign-up')).toContainElement(signUp)
    expect(screen.getByTestId('sign-up')).toHaveTextContent('or sign up with')
    expect(screen.getByTestId('sign-up')).toContainElement(screen.getByTestId('signup-terms'))
    expect(await within(signUp).findByTestId('oidc-facebook')).toHaveAttribute('data-kind', 'facebook')
    expect(within(signUp).getByTestId('oidc-apple')).toHaveTextContent('Sign up with Apple')
  })

  it('asks for the address, and in Chinese offers the mailed link first, before Google, Facebook and LINE (Q50)',
    async () => {
      atWidth(390)
      server(undefined, [{ id: 'google', kind: 'google', label: 'Google' }, { id: 'line', kind: 'line', label: 'LINE' }])
      const { unmount } = render(<App />)
      await screen.findByTestId('oidc-buttons')
      // The address's label is inside its box (the open look): the field's name.
      expect(screen.getByTestId('login-user-name')).toHaveAccessibleName('Email')
      // Not first in English: behind a button among the other ways (17zk gap 1), the form only once it is pressed.
      expect(screen.queryByTestId('email-link-form')).toBeNull()
      // In the timeline's words (Q113 §9.4): short enough for a pill one line high on a phone.
      expect(await screen.findByTestId('login-email-link-open')).toHaveTextContent('Continue with a link by mail')
      unmount()
      await changeLanguage('zh')
      render(<App />)
      const mailed = await screen.findByTestId('email-link-form')
      const name = screen.getByTestId('login-user-name')
      const buttons = await screen.findByTestId('oidc-buttons')
      // The mailed link, then the providers (17zk, suggestion ③ by language), then the password.
      expect(mailed.compareDocumentPosition(buttons) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(buttons.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(name).toHaveAccessibleName('邮箱')
      expect(screen.getByTestId('login-or-password')).toHaveTextContent('或用密码登录')
      // The buttons stay.
      expect(within(buttons).getAllByRole('button').map((b) => b.getAttribute('data-kind'))).toEqual(['google', 'line'])
      await expectAccessible()
    })

  it('says how to leave WeChat for the phone\'s browser from the first visit, and nothing in a browser (Q50)', async () => {
    const agent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14; 23116PN5BC '
      + 'Build/UKQ1.230804.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/116.0.0.0 Mobile '
      + 'Safari/537.36 XWEB/1160117 MicroMessenger/8.0.49.2600(0x28003133) WeChat/arm64')
    server()
    const { unmount } = render(<App />)
    const notice = await screen.findByTestId('pwa-install')
    expect(notice).toHaveAttribute('data-situation', 'in-app')
    expect(notice).toHaveTextContent('tap "···" at the top right')
    await expectAccessible()
    unmount()
    agent.mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like '
      + 'Gecko) Version/18.1 Mobile/15E148 Safari/604.1')
    render(<App />)
    await screen.findByTestId('login-user-name')
    // In Safari the offer to install waits for a finished quiz (D-Q38-1).
    expect(screen.queryByTestId('pwa-install')).toBeNull()
  })

  it('offers passkeys at the sign-in and in the account where the entry takes them (Q97)', async () => {
    // A browser with passkeys.
    vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {})
    Object.defineProperty(navigator, 'credentials', { value: {}, configurable: true })
    try {
      entryPasskeys = true
      server()
      const first = render(<App />)
      expect(await screen.findByTestId('login-passkey')).toBeInTheDocument()
      first.unmount()
      vi.restoreAllMocks()
      configureClient({ entry: 'app' })

      server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 1 } })
      session.store('access', 'refresh')
      window.history.replaceState(null, '', '/account/security')
      const second = render(<App />)
      // A row of ㉙, leading to the platform's block on its own page.
      await userEvent.click(await screen.findByTestId('security-passkeys'))
      expect(await screen.findByTestId('passkeys')).toBeInTheDocument()
      second.unmount()
      vi.restoreAllMocks()

      // An entry without passkeys: neither.
      entryPasskeys = false
      configureClient({ entry: 'app' })
      server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 1 } })
      window.history.replaceState(null, '', '/account/security')
      render(<App />)
      expect(await screen.findByTestId('security-email')).toBeInTheDocument()
      expect(screen.queryByTestId('security-passkeys')).toBeNull()
    } finally {
      vi.unstubAllGlobals()
      Reflect.deleteProperty(navigator, 'credentials')
    }
  })

  it('opens the passkey confirmation of a mailed link as a mailed-link page (Q97)', async () => {
    server()
    window.history.replaceState(null, '', '/auth/passkey-confirm?entry=app&token=abc')
    render(<App />)
    await waitFor(() => expect(window.location.search).not.toContain('token'))
    expect(window.location.pathname).toBe('/auth/passkey-confirm')
  })

  it('opens the pages of mailed links without signing in, and drops the token from the address', async () => {
    server()
    window.history.replaceState(null, '', '/auth/verify-email?entry=app&token=abc')
    render(<App />)
    expect(await screen.findByTestId('verify-email')).toBeInTheDocument()
    expect(window.location.search).not.toContain('token')
  })

  it('unsubscribes on its own page without signing in, posting the link\'s token once (D52)', async () => {
    const { posted } = server()
    window.history.replaceState(null, '', '/mail/unsubscribe?token=t1')
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('unsubscribe-state').dataset.state).toBe('done'))
    expect(posted.filter((p) => p.path === '/api/auth/mail/unsubscribe')).toEqual([
      { path: '/api/auth/mail/unsubscribe', body: { token: 't1' } }])
    expect(window.location.pathname).toBe('/mail/unsubscribe')
    expect(window.location.search).not.toContain('token')
  })

  describe('board ㉚b 退订', () => {
    beforeEach(async () => {
      unsubscribeStatus = 200
      resubscribeStatus = 200
      await changeLanguage('zh')
    })
    afterEach(async () => {
      await changeLanguage('en')
    })

    it('names what is off and the masked address, then the undo, the way to ㉚ and the footnote, in order', async () => {
      server()
      window.history.replaceState(null, '', '/mail/unsubscribe?token=t1')
      const { container } = render(<App />)
      await waitFor(() => expect(screen.getByTestId('unsubscribe-state').dataset.state).toBe('done'))
      const page = screen.getByTestId('mail-unsubscribe')
      expect(within(page).getByRole('heading', { level: 2 })).toHaveTextContent('不再寄这类邮件了')
      expect(screen.getByTestId('unsubscribe-text')).toHaveTextContent('「发起方的新知识问答」不再寄到 y***@example.com。')
      expect(screen.getByTestId('unsubscribe-text').querySelector('b')).toHaveTextContent('y***@example.com')
      const undo = screen.getByTestId('unsubscribe-undo')
      expect(undo).toHaveTextContent('点错了，继续寄')
      const settings = screen.getByTestId('unsubscribe-settings')
      expect(settings).toHaveTextContent('管理全部邮件和推送')
      expect(settings).toHaveTextContent('登录后在「设置」的「通知」里')
      // Signed out: through the sign-in, back to ㉚.
      expect(settings.getAttribute('href')).toContain('/login?next=%2Faccount%2Fmail')
      expect(screen.getByTestId('unsubscribe-foot')).toHaveTextContent('奖品、到账、登录这类和账号有关的邮件照常寄，不能退订。')
      // The board's order: the sentence, the undo, the row, the footnote.
      const order = ['unsubscribe-text', 'unsubscribe-undo', 'unsubscribe-settings', 'unsubscribe-foot']
        .map((id) => screen.getByTestId(id))
      for (let i = 1; i < order.length; i++) {
        expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      }
      await expectAccessible(container)
    })

    it('turns it on again with the same link, once', async () => {
      const { posted } = server()
      window.history.replaceState(null, '', '/mail/unsubscribe?token=t1')
      render(<App />)
      await userEvent.click(await screen.findByTestId('unsubscribe-undo'))
      await waitFor(() => expect(screen.getByTestId('unsubscribe-state').dataset.state).toBe('restored'))
      expect(posted.filter((p) => p.path === '/api/auth/mail/resubscribe')).toEqual([
        { path: '/api/auth/mail/resubscribe', body: { token: 't1' } }])
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('会继续寄这类邮件')
      expect(screen.getByTestId('unsubscribe-text')).toHaveTextContent('「发起方的新知识问答」会继续寄到 y***@example.com。')
      expect(screen.queryByTestId('unsubscribe-undo')).toBeNull()
      expect(screen.getByTestId('unsubscribe-settings')).toBeInTheDocument()
    })

    it('says when the undo is past its seven days', async () => {
      resubscribeStatus = 422
      server()
      window.history.replaceState(null, '', '/mail/unsubscribe?token=t1')
      render(<App />)
      await userEvent.click(await screen.findByTestId('unsubscribe-undo'))
      await waitFor(() => expect(screen.getByTestId('unsubscribe-state').dataset.state).toBe('restoreExpired'))
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('已经不能撤销了')
      expect(screen.getByTestId('unsubscribe-text')).toHaveTextContent('退订已经超过 7 天')
    })

    it('says when the link is no good, and still leads to the settings', async () => {
      unsubscribeStatus = 422
      server()
      window.history.replaceState(null, '', '/mail/unsubscribe?token=bad')
      render(<App />)
      await waitFor(() => expect(screen.getByTestId('unsubscribe-state').dataset.state).toBe('invalid'))
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('这个链接用不了')
      expect(screen.queryByTestId('unsubscribe-undo')).toBeNull()
      expect(screen.getByTestId('unsubscribe-settings')).toBeInTheDocument()
      expect(screen.getByTestId('unsubscribe-foot')).toBeInTheDocument()
    })
  })

  it('cannot open the app\'s pages', async () => {
    server()
    window.history.replaceState(null, '', '/account')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
  })
})

describe('the entry pages (platform 17zk; P4)', () => {
  const PROVIDERS = [{ id: 'google', kind: 'google', label: 'Google' }, { id: 'line', kind: 'line', label: 'LINE' }]

  it('lay out the sign-in in the open look: the name, the mark, the footer\'s links and the way to the Sponsor app (Q113 §9.4)',
    async () => {
      atWidth(1440)
      server(undefined, PROVIDERS)
      window.history.replaceState(null, '', '/login')
      render(<App />)
      await screen.findByTestId('login-user-name')
      // No card: the brand's name is the page's heading (large on a wide screen), its mark large beside the column.
      const layout = document.querySelector('[data-slot="entry-layout"]')!
      expect(layout).toHaveAttribute('data-look', 'open')
      expect(layout.querySelector('[data-slot="card"]')).toBeNull()
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^QuizBuks$/)
      expect(document.querySelector('[data-slot="entry-mark"] [data-testid="brand-mark"]')).not.toBeNull()
      // The page's own title is for screen readers (the tabs say it).
      expect(screen.getByRole('heading', { level: 2, name: 'Sign in' })).toHaveClass('sr-only')
      expect(document.querySelector('[data-slot="entry-intro-sentence"]')).toBeNull()
      // Board ㉞ draws no way to the Sponsor pages (T3): no line of loose green text under the form.
      expect(screen.queryByTestId('entry-other')).toBeNull()
      const links = screen.getByTestId('entry-links')
      expect(within(links).getByRole('link', { name: 'Help' })).toHaveAttribute('href', '/help')
      expect(within(links).getAllByRole('link').map((a) => a.getAttribute('href')))
        .toEqual(['/biz/en/', '/help', '/legal/terms', '/legal/privacy'])
      // ㉞2 (v298): one row, about the app first; the row is named for screen readers.
      expect(links).toHaveAccessibleName('Help and terms')
      expect(within(links).getAllByRole('link').map((a) => a.textContent))
        .toEqual(['About QuizBuks', 'Help', 'Terms of use', 'Privacy policy'])
      // The test system's banner is the template's, over the page; the language at the top right.
      expect(await screen.findByTestId('environment-badge')).toHaveTextContent('staging')
      expect(screen.getByTestId('entry-language')).toBeInTheDocument()
      await expectAccessible()
    })

  it('order the ways of signing in by language: the mailed link first in Chinese, the providers first otherwise',
    async () => {
      atWidth(1440)
      server(undefined, PROVIDERS)
      window.history.replaceState(null, '', '/login')
      const first = (container: HTMLElement) => {
        const form = container.querySelector('[data-slot="entry-form"] [data-slot="card-content"]')
          ?? container.querySelector('[data-slot="entry-form"]')!
        return form.querySelector('[data-testid="oidc-buttons"], [data-testid="oidc-icons"], [data-testid="login-email-link"], [data-testid="login-email-link-open"], form')
      }
      for (const language of ['ja', 'en'] as const) {
        await changeLanguage(language)
        const { container, unmount } = render(<App />)
        // Wide: full-width buttons, first and named as a group; the mailed link behind a button after them.
        const buttons = await screen.findByTestId('oidc-buttons')
        expect(first(container)).toBe(buttons)
        const open = await screen.findByTestId('login-email-link-open')
        expect(buttons.compareDocumentPosition(open) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(open.compareDocumentPosition(screen.getByTestId('login-user-name')) & Node.DOCUMENT_POSITION_FOLLOWING)
          .toBeTruthy()
        await userEvent.click(open)
        expect(await screen.findByTestId('email-link-form')).toBeInTheDocument()
        unmount()
      }
      await changeLanguage('zh')
      const { container } = render(<App />)
      await screen.findByTestId('oidc-buttons')
      expect(first(container)).toBe(screen.getByTestId('login-email-link'))
      expect(screen.queryByTestId('login-email-link-open')).toBeNull()
      await expectAccessible()
    })

  it('make signing in and signing up two tabs that keep the query, and the old sign-up address works', async () => {
    server()
    window.history.replaceState(null, '', '/login?next=%2Fp%2Fabc')
    render(<App />)
    const signIn = await screen.findByTestId('sign-in-link')
    const signUp = await screen.findByTestId('sign-up-link')
    expect(signIn).toHaveAttribute('aria-current', 'page')
    expect(signUp).toHaveAttribute('href', '/signup?next=%2Fp%2Fabc')
    await userEvent.click(signUp)
    await waitFor(() => expect(window.location.pathname).toBe('/signup'))
    expect(window.location.search).toBe('?next=%2Fp%2Fabc')
    expect(await screen.findByTestId('sign-up')).toBeInTheDocument()
    expect(screen.getByTestId('sign-up-link')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('sign-in-link')).toHaveAttribute('href', '/login?next=%2Fp%2Fabc')
    expect(screen.getByTestId('signup-terms')).toBeInTheDocument()
    expect(screen.queryByTestId('entry-other')).toBeNull()
    await expectAccessible()
  })

  it.each(['verify-email', 'join', 'password-reset', 'email-link', 'account-deletion', 'invitation', 'passkey-confirm'])(
    'route the mailed link\'s page %s in the template', async (page) => {
      server()
      window.history.replaceState(null, '', `/auth/${page}?entry=app&token=abc`)
      render(<App />)
      await waitFor(() => expect(window.location.search).not.toContain('token'))
      expect(window.location.pathname).toBe(`/auth/${page}`)
      expect(document.querySelector('[data-slot="entry-layout"]')).not.toBeNull()
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('QuizBuks')
      expect(screen.getByTestId('entry-links')).toBeInTheDocument()
      // The way to the other side is for the sign-in and sign-up forms only.
      expect(screen.queryByTestId('entry-other')).toBeNull()
    })

  it('show the identity provider\'s return in the template, with the brand and the banner (gap 4)', async () => {
    server()
    window.history.replaceState(null, '', '/login/oidc?error=access_denied&state=s1')
    render(<App />)
    expect(await screen.findByTestId('oidc-error')).toHaveTextContent('You may have cancelled at the identity provider, or it took too long.')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('QuizBuks')
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1)
    expect(await screen.findByTestId('environment-badge')).toBeInTheDocument()
    expect(screen.getByTestId('entry-language')).toBeInTheDocument()
    await expectAccessible()
  })

  it('have no way to the Sponsor pages (board ㉞, T3), and never say back office', async () => {
    server()
    window.history.replaceState(null, '', '/login')
    for (const language of ['zh', 'ja', 'en'] as const) {
      await changeLanguage(language)
      const { unmount } = render(<App />)
      await screen.findByTestId('login-user-name')
      expect(document.querySelector('a[href="/sponsor/login"]')).toBeNull()
      expect(document.body.textContent).not.toMatch(/去发起方页面|主催者ページへ|Go to the Sponsor app/)
      expect(document.body.textContent).not.toMatch(/后台|管理画面|console/i)
      unmount()
    }
  })

  it('collapse the in-app browser\'s note to one line on a phone when another notice shows (Q50)', async () => {
    atWidth(390)
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 '
      + '(KHTML, like Gecko) Version/4.0 Chrome/116.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.49.2600 WeChat/arm64')
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    server()
    window.history.replaceState(null, '', '/login')
    render(<App />)
    const note = await screen.findByTestId('pwa-install')
    // The first active notice shows in full: the way out of WeChat; offline is one line.
    expect(note.closest('details')).toBeNull()
    const collapsed = document.querySelector('[data-slot="entry-notice"][data-collapsed]')!
    expect(collapsed.querySelector('summary')).toHaveTextContent('offline')
    await expectAccessible()
  })
})

describe('the mailed links and the provider\'s return in the boards\' words (P7; platform 17zz50)', () => {
  it('asks to confirm the new address, bold, with the line for whoever did not change it (board ㉟g)', async () => {
    await changeLanguage('zh')
    server()
    window.history.replaceState(null, '', '/auth/verify-email?entry=app&token=abc')
    render(<App />)
    expect(await screen.findByTestId('verify-address')).toHaveTextContent('new@example.com')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('确认这个邮箱是你的')
    expect(screen.getByTestId('verify-email')).toHaveTextContent('确认后，登录链接和通知都发到这个邮箱。')
    expect(screen.getByTestId('verify-not-you')).toHaveTextContent('不是你换的邮箱？不用理会这封邮件，什么都不会改。')
    await waitFor(() => expect(screen.getByTestId('verify-start')).toBeEnabled(), { timeout: 4000 })
    expect(screen.getByTestId('verify-start')).toHaveTextContent(/^确认$/)
    await expectAccessible()
  })

  it('says the address is confirmed under a ✓ and goes back to "Sign-in and security" (board ㉟h)', async () => {
    await changeLanguage('zh')
    const { posted } = server()
    window.history.replaceState(null, '', '/auth/verify-email?entry=app&token=abc')
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('verify-start')).toBeEnabled(), { timeout: 4000 })
    await userEvent.click(screen.getByTestId('verify-start'))
    expect(await screen.findByTestId('verify-state')).toHaveTextContent('以后用 new@example.com 登录。')
    expect(posted.map((p) => p.path)).toContain('/api/auth/verify-email')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('邮箱已确认')
    expect(screen.getByTestId('verified-address').tagName).toBe('B')
    const next = screen.getByTestId('auth-continue')
    expect(next).toHaveTextContent('回到登录与安全')
    expect(next).toHaveAttribute('href', ACCOUNT_SECURITY_PATH)
    expect(screen.queryByTestId('verify-not-you')).toBeNull()
    await expectAccessible()
  })

  it('asks for the click with the address, today\'s time and the device, "not me" and why (board ㉟e v249, D54)', async () => {
    await changeLanguage('zh')
    // The app's entry has one "continue" (Q113f-2): the link is checked before the click, so its address shows.
    entryUnified = true
    server()
    const at = new Date()
    at.setHours(14, 3, 0, 0)
    linkCheck = { email: 'mei@example.com', requestedAt: at.toISOString(), requestedBrowser: 'SAFARI', requestedOs: 'IOS' }
    window.history.replaceState(null, '', '/auth/email-link?entry=app&token=abc')
    render(<App />)
    expect(await screen.findByTestId('email-link-address')).toHaveTextContent('mei@example.com')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('登录')
    expect(screen.getByTestId('email-link-requested')).toHaveTextContent(/^今天 14:03 从 iOS 上的 Safari 请求的$/)
    expect(screen.getByTestId('email-link-start')).toHaveTextContent(/^登录$/)
    const notMe = screen.getByTestId('email-link-not-me')
    expect(notMe).toHaveTextContent(/^不是我$/)
    expect(notMe).toHaveAttribute('href', '/login')
    expect(screen.getByTestId('email-link-click-note'))
      .toHaveTextContent('按了「登录」才会登录。邮箱的安全检查会先打开链接看看，这样它不会替你登录。')
    await expectAccessible()
  })

  it('sets the new password, says so under a ✓ and opens the password step with the address (board ㉟m v249)',
    async () => {
    await changeLanguage('zh')
    entryUnified = true
    server()
    window.history.replaceState(null, '', '/auth/password-reset?entry=app&token=abc')
    render(<App />)
    await screen.findByTestId('reset-for')
    expect(screen.getByRole('button', { name: '设好新密码' })).toBeInTheDocument()
    await userEvent.type(screen.getByTestId('new-password'), 'a-new-password-1')
    await userEvent.type(screen.getByTestId('new-password-confirm'), 'a-new-password-1')
    await userEvent.click(screen.getByRole('button', { name: '设好新密码' }))
    expect(await screen.findByTestId('reset-state')).toHaveTextContent('用 mei@example.com 和新密码登录。')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('新密码设好了')
    expect(screen.getByTestId('reset-signed-out')).toHaveTextContent('这个账号在其他设备上的登录都已退出。')
    expect(session.accessToken()).toBeNull()
    const next = screen.getByTestId('reset-sign-in')
    expect(next).toHaveTextContent(/^去登录$/)
    await expectAccessible()
    // ㉞c: the sign-in's password step, the address filled in.
    await userEvent.click(next)
    expect(await screen.findByTestId('continue-password')).toBeInTheDocument()
    expect(screen.getByTestId('continue-address')).toHaveTextContent('mei@example.com')
    expect(window.location.pathname).toBe('/login')
    expect(window.location.search).not.toContain('mei')
  })

  it('names Google by its name and the row to link it in, when its address has an account (board ㉟k)', async () => {
    await changeLanguage('zh')
    server(undefined, [{ id: 'google', label: '用 Google 继续', kind: 'google' }])
    window.sessionStorage.setItem('jabiz.session.app.oidcPurpose', 'SIGN_IN')
    window.sessionStorage.setItem('jabiz.session.app.oidcProvider', 'google')
    window.sessionStorage.setItem('jabiz.session.app.oidcBinder', 'b1')
    window.history.replaceState(null, '', '/login/oidc?state=s1&code=c1')
    render(<App />)
    expect(await screen.findByTestId('oidc-address')).toHaveTextContent('you@gmail.com')
    const error = screen.getByTestId('oidc-error')
    expect(error).toHaveTextContent('you@gmail.com 已经用邮件登录过好好学习吧。为了安全，不会把 Google 自动连到这个账号上。')
    expect(error).toHaveTextContent('先用邮件登录，再到「登录与安全」的「用其他账号登录」连上 Google，以后就能直接用 Google 登录。')
    expect(error).not.toHaveTextContent('用 Google 继续')
    window.sessionStorage.clear()
  })
})

describe('one "continue" for signing in and signing up (Q113f-2; platform D84)', () => {
  const PROVIDERS = [{ id: 'google', kind: 'google', label: 'Google' }, { id: 'line', kind: 'line', label: 'LINE' }]
  /** The first way of signing in on the page: the providers' buttons or the address's form. */
  const first = (container: HTMLElement) => container.querySelector(
    '[data-slot="entry-form"] [data-testid="oidc-buttons"], [data-slot="entry-form"] [data-testid="continue-form"]')

  it('puts the address and "Continue" where the password was, by language, with the texts under it', async () => {
    entryUnified = true
    const { posted } = server(undefined, PROVIDERS)
    window.history.replaceState(null, '', '/login?next=%2Fp%2Fabc')
    for (const language of ['ja', 'en'] as const) {
      await changeLanguage(language)
      configureClient({ entry: 'app' })
      const { container, unmount } = render(<App />)
      const form = await screen.findByTestId('continue-form')
      const buttons = await screen.findByTestId('oidc-buttons')
      expect(first(container)).toBe(buttons)
      expect(buttons.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING)
        .toBeTruthy()
      unmount()
    }
    await changeLanguage('zh')
    configureClient({ entry: 'app' })
    const { container } = render(<App />)
    await screen.findByTestId('continue-form')
    await screen.findByTestId('oidc-buttons')
    expect(first(container)).toBe(screen.getByTestId('continue-form'))
    // The mailed link's own button, the password form, the sign-up tab and its link give way.
    for (const gone of ['login-email-link', 'login-email-link-open', 'login-user-name', 'sign-up-link', 'sign-in-link']) {
      expect(screen.queryByTestId(gone)).toBeNull()
    }
    // Board ㉞b (Q122b): sent from a quiz, why and where back to, above the form; no slogan, no visible title.
    const from = await screen.findByTestId('signin-from')
    expect(from).toHaveTextContent('登录后就能参加')
    expect(screen.getByTestId('signin-from-title')).toHaveTextContent('一片叶子背后的山')
    expect(screen.getByTestId('signin-from-sponsor')).toHaveTextContent('云岭茶舍（样板）')
    // A quiz without a cover: the still block (⑦c rule 7), not the grey of something loading.
    expect(from.querySelector('[data-testid="cover-blank"]')).not.toBeNull()
    // ㉞2 (v298): on a phone one card of 62 px with the reason inside it; "登录完回到…" only on a wide screen (㉞w).
    expect(from).toHaveAttribute('data-compact')
    expect(screen.getByTestId('signin-from-lead')).toHaveTextContent('登录后就能参加')
    expect(from).not.toHaveTextContent('登录完回到这个知识问答。')
    expect(screen.queryByTestId('signin-slogan')).toBeNull()
    expect(screen.queryByTestId('continue-hint')).toBeNull()
    // The terms' sentence is gone (accepted on the welcome step, linked in the footer).
    expect(screen.queryByTestId('signup-terms')).toBeNull()
    // The address named above its field, what "continue" does between it and the button.
    expect(screen.getByLabelText('邮箱')).toBe(screen.getByTestId('continue-email'))
    expect(screen.getByTestId('continue-field-hint'))
      .toHaveTextContent('我们会给这个邮箱发一个登录链接。还没有账号的，点了链接就建好。')
    await expectAccessible()

    await userEvent.type(screen.getByTestId('continue-email'), 'mei@example.com{Enter}')
    expect(await screen.findByTestId('continue-link-sent')).toHaveTextContent('mei@example.com')
    expect(posted.filter((p) => p.path === '/api/auth/email-link')).toEqual([{ path: '/api/auth/email-link',
      body: { email: 'mei@example.com', entry: 'app', to: '/p/abc', locale: 'zh' } }])
     // Board ㉟ in the Taker's words, then ㉞c by "改用密码登录".
    expect(screen.getByRole('heading', { name: '去邮箱点链接' })).toBeInTheDocument()
    expect(screen.getByTestId('continue-link-sent')).toHaveTextContent('我们发了一封邮件到')
    expect(screen.getByText('点邮件里的"登录"就回到这里。链接 15 分钟内有效，只能用一次。')).toBeInTheDocument()
    expect(screen.getByTestId('continue-other-address')).toHaveTextContent('换一个邮箱')
    await userEvent.click(screen.getByTestId('continue-use-password'))
    expect(await screen.findByTestId('continue-password-step')).toHaveTextContent('还没有账号的，用邮件链接登录，点了链接就建好。')
    expect(screen.getByTestId('continue-use-link')).toHaveTextContent('改用邮件链接登录')
  })

  it('after a refused password says that an account signed up by link has no password, the same for any address, '
    + 'with the buttons to the link and to setting one right under it (2026-12-16)', async () => {
    entryUnified = true
    const { posted } = server()
    window.history.replaceState(null, '', '/login')
    await changeLanguage('zh')
    configureClient({ entry: 'app' })
    render(<App />)
    await userEvent.type(await screen.findByTestId('continue-email'), 'mei@example.com{Enter}')
    await userEvent.click(await screen.findByTestId('continue-use-password'))
    const step = await screen.findByTestId('continue-password-step')
    // ㉞c: before any refusal, the sentence for whoever has no account, and no word of the missing password.
    expect(screen.getByTestId('signin-password-hint')).toBeInTheDocument()
    expect(screen.queryByTestId('signin-no-password-hint')).toBeNull()
    await userEvent.type(screen.getByTestId('continue-password'), 'not-the-password{Enter}')
    const hint = await screen.findByTestId('signin-no-password-hint')
    expect(hint).toHaveTextContent('用邮件链接注册、还没设过密码？请用邮件链接登录，或点「忘记密码」设一个。')
    // It names the buttons as they are, and they are formal buttons, not loose links.
    expect(screen.getByTestId('forgot-password')).toHaveTextContent('忘记密码')
    expect(screen.getByTestId('continue-use-link')).toHaveTextContent('改用邮件链接登录')
    expect(screen.getByTestId('continue-use-link').tagName).toBe('BUTTON')
    expect(screen.queryByTestId('signin-password-hint')).toBeNull()
    expect(step).toContainElement(hint)
    await expectAccessible()
    // The page asked nothing more of the server than the sign-in itself: the hint is the page's own.
    expect(posted.map((p) => p.path).filter((p) => p !== '/api/auth/email-link')).toEqual(['/api/auth/login'])
    // The button signs in by the link at once.
    await userEvent.click(screen.getByTestId('continue-use-link'))
    expect(await screen.findByTestId('continue-link-sent')).toHaveTextContent('mei@example.com')
    expect(posted.filter((p) => p.path === '/api/auth/email-link')).toHaveLength(2)
  })

  it('says the same after a refused password in Japanese and English, quoting the page\'s own button', async () => {
    entryUnified = true
    server()
    for (const [language, text] of [
      ['ja', 'メールのリンクで登録して、まだパスワードを設定していない場合は、メールのリンクでログインするか、「パスワードを忘れた」から設定してください。'],
      ['en', 'Signed up with a link by e-mail and never set a password? Sign in with a link by e-mail, or use “Forgot password” to set one.'],
    ] as const) {
      window.history.replaceState(null, '', '/login')
      await changeLanguage(language)
      configureClient({ entry: 'app' })
      const { unmount } = render(<App />)
      await userEvent.type(await screen.findByTestId('continue-email'), 'mei@example.com{Enter}')
      await userEvent.click(await screen.findByTestId('continue-use-password'))
      await userEvent.type(await screen.findByTestId('continue-password'), 'not-the-password{Enter}')
      expect(await screen.findByTestId('signin-no-password-hint')).toHaveTextContent(text)
      expect(screen.getByTestId('forgot-password')).toHaveTextContent(text.match(/[「“](.+?)[」”]/)![1])
      unmount()
    }
  })

  it('puts the passkey among the providers with 或 between them and the address; ㉟ with the title alone (P12)', async () => {
    vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {})
    Object.defineProperty(navigator, 'credentials', { value: {}, configurable: true })
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148')
    try {
      entryUnified = true
      entryPasskeys = true
      server(undefined, [{ id: 'google', kind: 'google', label: '用 Google 继续' },
        { id: 'line', kind: 'line', label: '用 LINE 继续' }])
      await changeLanguage('zh')
      configureClient({ entry: 'app' })
      window.history.replaceState(null, '', '/login')
      render(<App />)
      const passkey = await screen.findByTestId('login-passkey')
      await screen.findByTestId('oidc-buttons')
      // Board ㉞ in Chinese (Q50: the address first): the address, 或, the providers, the passkey with its sign.
      const ids = [...document.querySelectorAll<HTMLElement>('[data-slot="entry-form"] [data-testid]')]
        .map((element) => element.dataset.testid)
        .filter((id) => ['continue-form', 'login-or-after', 'oidc-buttons', 'login-passkey'].includes(id!))
      expect(ids).toEqual(['continue-form', 'login-or-after', 'oidc-buttons', 'login-passkey'])
      expect(screen.getByTestId('login-or-after')).toHaveTextContent(/^或$/)
      expect(passkey).toHaveTextContent('用通行密钥登录')
      expect(passkey.querySelector('svg')).toHaveClass('lucide-user-round-key')
      // No way to the Sponsor pages (T3).
      expect(screen.queryByTestId('entry-other')).toBeNull()

      await userEvent.type(screen.getByTestId('continue-email'), 'mei@example.com{Enter}')
      await screen.findByTestId('continue-link-sent')
      // Board ㉟: no row of the mark and the name on a phone, ✉ in the title's line, 打开邮箱 in words, first.
      expect(document.querySelector('[data-slot="entry-brand-row"]')).toHaveAttribute('data-on-phone', 'no')
      const title = screen.getByRole('heading', { name: '去邮箱点链接' })
      expect(title.querySelector('[data-icon="mail"]')).not.toBeNull()
      const mailbox = screen.getByTestId('continue-open-mailbox')
      expect(mailbox).toHaveTextContent(/^打开邮箱$/)
      expect(mailbox.querySelector('svg')).toBeNull()
      expect(mailbox).toHaveAttribute('href', 'message://')
      expect(within(screen.getByTestId('continue-sent-step')).getAllByRole('button').map((b) => b.textContent)).toEqual([
        '改用密码登录', expect.stringMatching(/^重新发送/), '换一个邮箱'])
      // ㉟'s foot: 没收到？ at the bottom of the page (board check of P12), not under the buttons.
      const spam = screen.getByTestId('continue-check-spam')
      expect(spam).toHaveAttribute('data-slot', 'entry-foot')
      expect(spam).toHaveClass('mt-auto')
      expect(spam.parentElement).toHaveAttribute('data-slot', 'entry-form')
      await expectAccessible()
    } finally {
      vi.unstubAllGlobals()
      Reflect.deleteProperty(navigator, 'credentials')
    }
  })

  it('shows the slogan above the form when nobody sent the person here (board ㉞)', async () => {
    entryUnified = true
    server(undefined, PROVIDERS)
    await changeLanguage('zh')
    configureClient({ entry: 'app' })
    for (const at of ['/login', '/login?next=%2Fp%2Fgone']) {
      window.history.replaceState(null, '', at)
      const { unmount } = render(<App />)
      expect(await screen.findByTestId('signin-slogan'), at).toHaveTextContent('知识｜答题｜成就')
      // One line, never wrapped: made smaller only when the column is too narrow for it (signin/FitLine).
      expect(screen.getByTestId('signin-slogan')).toHaveStyle({ whiteSpace: 'nowrap', fontSize: '24px' })
      expect(screen.queryByTestId('signin-from')).toBeNull()
      unmount()
    }
  })

  it('sends the old sign-up address to the sign-in, query and all', async () => {
    entryUnified = true
    server()
    window.history.replaceState(null, '', '/signup?next=%2Fp%2Fabc')
    render(<App />)
    expect(await screen.findByTestId('continue-form')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/login')
    expect(window.location.search).toBe('?next=%2Fp%2Fabc')
  })

  it('finishes signing up at a new address\'s link on the welcome step: the name asked once (T3, board ㉟b)', async () => {
    entryUnified = true
    linkSignUp = true
    server()
    window.history.replaceState(null, '', '/auth/email-link?entry=app&token=t0k&to=%2Fp%2Fabc')
    render(<App />)
    expect(await screen.findByTestId('welcome', {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(await screen.findByTestId('profile-name', {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toContain('Welcome')
    // The platform's own last step is not drawn: one name, then "开始" with the texts.
    expect(screen.queryByTestId('complete-sign-up')).toBeNull()
    expect(screen.getAllByRole('textbox', { name: 'Name' })).toHaveLength(1)
    expect(screen.getByTestId('profile-terms')).toBeInTheDocument()
    expect(screen.getByTestId('profile-save')).toHaveTextContent('Start')
    // 开始 solid like every primary button (the prototype check of #949), not the brand green.
    expect(screen.getByTestId('profile-save')).toHaveClass('bg-foreground', 'text-background')
    // Board ㉟b2 (2026-12-22): at the link too the texts and 开始 are in the bar at the bottom of the screen.
    expect(screen.getByTestId('profile-bar')).toHaveClass('sticky', 'bottom-0', 'border-t', 'pt-3', 'pb-6')
    expect(screen.queryByTestId('sign-out')).toBeNull()
    await expectAccessible()
  })
})

describe('the in-app browser\'s note among the entry pages\' notices (17zk; P4 review)', () => {
  const WECHAT = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 '
    + 'Chrome/116.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.49.2600 WeChat/arm64'
  beforeEach(() => {
    atWidth(390)
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(WECHAT)
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    window.history.replaceState(null, '', '/login')
  })
  const offlineExpanded = () => {
    const offline = screen.getByTestId('offline-banner')
    expect(offline.closest('details')).toBeNull()
    expect(document.querySelector('[data-slot="entry-notice"][data-collapsed]')).toBeNull()
  }

  it('gives the expanded place on a phone to offline once the note was closed before', async () => {
    window.localStorage.setItem('jabiz.pwa.install.taker.in-app', JSON.stringify({ at: Date.now(), count: 1 }))
    server()
    render(<App />)
    await screen.findByTestId('login-user-name')
    expect(screen.queryByTestId('pwa-install')).toBeNull()
    offlineExpanded()
  })

  it('counts a close remembered under the shared key before 17zk as closed too', async () => {
    window.localStorage.setItem('jabiz.pwa.install.taker', JSON.stringify({ at: Date.now(), count: 3 }))
    server()
    render(<App />)
    await screen.findByTestId('login-user-name')
    expect(screen.queryByTestId('pwa-install')).toBeNull()
    offlineExpanded()
  })

  it('gives up the expanded place when closed on the page', async () => {
    server()
    render(<App />)
    await screen.findByTestId('pwa-install')
    expect(document.querySelector('[data-slot="entry-notice"][data-collapsed]')).not.toBeNull()
    await userEvent.click(screen.getByTestId('pwa-install-dismiss'))
    await waitFor(() => expect(screen.queryByTestId('pwa-install')).toBeNull())
    await waitFor(offlineExpanded)
    await expectAccessible()
  })
})

describe('a signed-in Learner', () => {
  beforeEach(() => session.store('access', 'refresh'))

  it('asks the AI from the help page\'s row, on a page of its own (board ㊲), never on the answering pages', async () => {
    server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 3 } })
    window.history.replaceState(null, '', '/help')
    render(<App />)
    const help = await screen.findByTestId('help')
    expect(within(help).getByTestId('help-ask-row')).toHaveAttribute('href', '/help/ask')
    await userEvent.click(within(help).getByTestId('help-ask-row'))
    expect(await screen.findByTestId('help-ask')).toBeVisible()
    expect(window.location.pathname).toBe('/help/ask')
    cleanup()
    // The inbox's older links open the conversation on its new page.
    window.history.replaceState(null, '', '/help?thread=t1')
    render(<App />)
    await waitFor(() => expect(window.location.pathname + window.location.search).toBe('/help/ask?thread=t1'))
    cleanup()
    for (const path of ['/play/a1', '/result/a1']) {
      window.history.replaceState(null, '', path)
      render(<App />)
      await waitFor(() => expect(screen.queryByTestId('help-ask')).toBeNull())
      expect(screen.queryByTestId('help-ai')).toBeNull()
      cleanup()
    }
  })

  it('completes the profile first, starting from the sign-up name and the browser\'s country', async () => {
    const { posted } = server({ profile: null })
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/welcome'))
    expect(await screen.findByTestId('profile-name')).toHaveValue('Mei')
    expect(screen.getByTestId('profile-country')).toHaveTextContent('Japan')
    // No bottom navigation before the profile is complete.
    expect(screen.queryByRole('navigation', { name: 'App' })).toBeNull()

    await userEvent.clear(screen.getByTestId('profile-name'))
    await userEvent.type(screen.getByTestId('profile-name'), 'Mei Tanaka')
    await userEvent.click(screen.getByTestId('profile-city-Osaka'))
    await userEvent.click(screen.getByTestId('profile-save'))

    await waitFor(() => expect(window.location.pathname).toBe('/'))
    expect(posted).toContainEqual({ path: '/api/processes/QB_PROFILE_SAVE/latest', body: {
      displayName: 'Mei Tanaka', countryCode: 'JP', city: 'Osaka', cityKey: 'JP:大阪', preferredCurrency: 'JPY', baseRevision: null } })
    expect(await screen.findByTestId('home')).toHaveTextContent('Mei Tanaka')
    expect(screen.getByRole('navigation', { name: 'App' })).toBeInTheDocument()
    expect(screen.getByTestId('bottom-bar-home')).toHaveAttribute('aria-current', 'page')
  })

  it('unverified, browses the app with the banner rather than being held at the welcome page', async () => {
    server({ profile: null, emailVerified: false })
    render(<App />)
    expect(await screen.findByTestId('home')).toHaveTextContent('Mei')
    // The app's own header carries the test system's banner too (platform 16zd).
    expect(await screen.findByTestId('environment-badge')).toHaveTextContent('staging')
    expect(window.location.pathname).toBe('/')
    expect(screen.getByTestId('verify-email-banner')).toHaveTextContent('mei@example.com')
    expect(screen.getByRole('navigation', { name: 'App' })).toBeInTheDocument()
  })

  it('unverified, can open the welcome page but not save it, and is told why', async () => {
    server({ profile: null, emailVerified: false })
    window.history.replaceState(null, '', '/welcome')
    render(<App />)
    expect(await screen.findByTestId('profile-verify-first')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/welcome')
    expect(screen.getByTestId('verify-email-banner')).toHaveTextContent('mei@example.com')
    expect(screen.getByTestId('profile-save')).toBeDisabled()
  })

  it('with a profile, starts at home and never sees the welcome page again', async () => {
    server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 3 } })
    window.history.replaceState(null, '', '/welcome')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/'))
    expect(await screen.findByTestId('home')).toHaveTextContent('Mei')
  })

  it('keeps the header to the avatar, the mark and the filters: no menu at the top right (F-F4, Q113 §9.2)', async () => {
    server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 3 } })
    window.history.replaceState(null, '', '/')
    render(<App />)
    expect(await screen.findByTestId('home')).toBeInTheDocument()
    const header = screen.getByRole('banner')
    // The avatar opens the drawer; Q64: the home's filters at the right. The search is a page of its own.
    expect(within(header).getAllByRole('button').map((b) => b.dataset.testid))
      .toEqual(['head-avatar', 'feed-filters-open'])
    expect(screen.queryByTestId('app-menu')).toBeNull()
    expect(within(header).queryByTestId('sign-out')).toBeNull()
    await expectAccessible()
  })

  it('shows the bottom menu of four, the floating scan button, and the left column beside them (Q113 §9.2)', async () => {
    server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 3 } })
    window.history.replaceState(null, '', '/')
    render(<App />)
    expect(await screen.findByTestId('home')).toBeInTheDocument()
    const bottom = screen.getByRole('navigation', { name: 'App' })
    expect(within(bottom).getAllByRole('link').map((link) => link.dataset.testid)).toEqual([
      'bottom-bar-home', 'bottom-bar-search', 'bottom-bar-history', 'bottom-bar-messages'])
    expect(within(bottom).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Home', 'Search', 'History', 'Notifications'])
    // The two are one frame switched by the width in CSS: the phone's by `md:hidden`, the wide screen's the other way.
    expect(screen.getByTestId('bottom-menu')).toHaveClass('md:hidden')
    const rail = screen.getByRole('navigation', { name: 'Main menu' })
    expect(rail).toHaveClass('hidden', 'md:flex')
    // T5: the mark, the four areas, scanning as the main button, then the drawer ⑭ as it draws it: its header (the
    // initial to the profile; the numbers once read), its seven rows, its short rows and signing out at the foot; a
    // middle width opens the drawer from the initial at the foot. (成为发起方 waits for the Sponsor record, which this
    // server does not answer: frame.test.tsx checks the short rows by role.)
    expect(within(rail).getAllByRole('link').map((link) => link.dataset.testid)
      .filter((id) => !id?.startsWith('side-rail-count-'))).toEqual([
      'side-rail-mark', 'side-rail-home', 'side-rail-search', 'side-rail-history', 'side-rail-messages', 'side-rail-scan',
      'side-rail-avatar', 'side-rail-row-me', 'side-rail-row-kudos', 'side-rail-row-prizes', 'side-rail-row-skills',
      'side-rail-row-achievements', 'side-rail-row-share', 'side-rail-row-settings', 'side-rail-help'])
    expect(within(rail).getAllByRole('button').map((button) => button.dataset.testid)).toEqual([
      'side-rail-sign-out', 'side-rail-account'])
    expect(within(screen.getByTestId('side-rail-rows')).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Profile', 'Kudos', 'Prizes', 'Skills', 'Achievements', 'Share', 'Settings'])
    expect(within(rail).getByTestId('side-rail-home')).toHaveAttribute('aria-current', 'page')
    await userEvent.click(screen.getByTestId('page-fab'))
    expect(window.location.pathname).toBe('/scan')
    // Q121e ⑬: scanning is full screen, without the menu, the column or the floating button.
    expect(screen.queryByRole('navigation', { name: 'App' })).toBeNull()
    expect(screen.queryByTestId('side-rail')).toBeNull()
    expect(screen.queryByTestId('page-fab')).toBeNull()
  })

  it('has no bottom menu under the foot of a result or a review (③ ③b ③c, board check 2026-12-08)', async () => {
    server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 3 } })
    for (const path of ['/result/a1', '/result/a1/review', '/history']) {
      window.history.replaceState(null, '', path)
      render(<App />)
      // The wide screen's column stays: only the phone's bottom menu goes, and the page keeps no room for it.
      expect(await screen.findByTestId('side-rail')).toBeInTheDocument()
      if (path === '/history') expect(screen.getByTestId('bottom-menu')).toBeInTheDocument()
      else expect(screen.queryByTestId('bottom-menu')).toBeNull()
      cleanup()
    }
  })

  it('has no bottom menu, column or sign-out on the welcome step (board ㉟b, T3)', async () => {
    server({ profile: null })
    window.history.replaceState(null, '', '/welcome')
    render(<App />)
    expect(await screen.findByTestId('profile-name')).toBeInTheDocument()
    expect(screen.queryByTestId('bottom-menu')).toBeNull()
    expect(screen.queryByTestId('side-rail')).toBeNull()
    // ㉟b: the title alone in its first row; signing up is finished here, not left.
    expect(within(screen.getByTestId('page-lead')).getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.queryByTestId('sign-out')).toBeNull()
    expect(screen.queryByText('退出登录')).toBeNull()
    // The prototype check of #949: the checkbox and 开始 in a bar at the bottom of the screen with its top line, even
    // on a short page (the page as tall as the screen, the bar pushed down); 开始 solid like every primary button.
    expect(screen.getByTestId('welcome')).toHaveClass('flex-1')
    expect(screen.getByTestId('profile-form')).toHaveClass('flex-1')
    expect(screen.getByTestId('profile-bar')).toHaveClass('sticky', 'bottom-0', 'mt-auto', 'border-t')
    expect(screen.getByTestId('profile-save')).toHaveClass('bg-foreground', 'text-background')
  })

  it('signs out from the bottom of "Me", and picks the appearance on its own page (F-F4; ㉖+, v262)', async () => {
    server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 3 } })
    window.history.replaceState(null, '', '/account/appearance')
    const user = userEvent.setup()
    render(<App />)
    const dark = await screen.findByTestId('appearance-dark')
    await user.click(within(dark).getByRole('radio'))
    expect(document.documentElement).toHaveClass('dark')
    expect(within(dark).getByRole('radio')).toHaveAttribute('aria-checked', 'true')
    expect(within(screen.getByTestId('appearance-light')).getByRole('radio')).toHaveAttribute('aria-checked', 'false')
    await expectAccessible()
    // No bar back (Q120a): the settings are where the system's gesture goes back to.
    cleanup()
    window.localStorage.setItem('qb.search.recent', JSON.stringify(['tea']))
    window.history.replaceState(null, '', '/settings')
    render(<App />)
    await user.click(await screen.findByTestId('sign-out'))
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    // Q114 C10: the searches made here are not left for the next person on the device.
    expect(window.localStorage.getItem('qb.search.recent')).toBeNull()
  })

  it('opens the settings as a menu of the account\'s parts, each on a page of its own (Q56, Q113d-2)', async () => {
    server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 1 } })
    window.history.replaceState(null, '', '/settings')
    render(<App />)
    const menu = await screen.findByTestId('settings')
    expect(await screen.findByTestId('account-who')).toHaveTextContent('mei@example.com')
    const settings = within(menu).getByRole('navigation', { name: 'Settings' })
    expect(within(menu).getByTestId('settings-account')).toHaveAttribute('href', '/account/profile')
    expect(within(settings).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/account/mail', '/account/language', '/account/appearance', '/account/security', '/account/blocks',
      '/account/preferences', '/help', '/account/id', '/legal/terms', '/legal/privacy', '/legal/contest-rules',
      '/about'])
    expect(within(menu).getByTestId('account-menu-security')).toHaveTextContent('Sign-in and security')
    // Only the menu: no form of a part on it.
    expect(screen.queryByTestId('profile-name')).toBeNull()
    await expectAccessible()

    await userEvent.click(within(menu).getByTestId('account-menu-security'))
    expect(window.location.pathname).toBe('/account/security')
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign-in and security' })).toBeInTheDocument()
    expect(screen.getByTestId('security-email')).toHaveTextContent('mei@example.com')
    // T5: the account's parts are reached from 设置: the left column of a wide screen marks ⑭'s 设置 row.
    expect(screen.getByTestId('side-rail-row-settings')).toHaveAttribute('aria-current', 'page')
    // No bar back and no ‹ in the page (Q120a): back is the system's gesture.
    expect(screen.queryByTestId('header-back')).toBeNull()
    expect(screen.queryByTestId('account-back')).toBeNull()
  })

  it('offers the deletion of the account only where the entry allows it (Q71)', async () => {
    server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 1 } })
    window.history.replaceState(null, '', '/settings')
    const { unmount } = render(<App />)
    expect(await screen.findByTestId('settings-account')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByTestId('account-menu-delete')).toBeNull())
    unmount()

    deletionStatus = { available: true, pending: null, notices: [
      { code: 'qb.wallet-balance', message: 'Your wallet still holds 300 Kudos.' }] }
    try {
      render(<App />)
      await userEvent.click(await screen.findByTestId('account-menu-delete'))
      expect(window.location.pathname).toBe('/account/delete')
      const page = await screen.findByTestId('account-delete-page')
      expect(within(page).getByRole('heading', { level: 1, name: 'Delete account' })).toBeInTheDocument()
      expect(page).toHaveTextContent('14 days')
      expect(await within(page).findByTestId('account-deletion')).toBeInTheDocument()
      await expectAccessible()
    } finally {
      deletionStatus = { available: false, pending: null, notices: [] }
    }
  })

  it('leads the address given to the stores to the request of a deletion without the app (Q71)', async () => {
    server()
    window.history.replaceState(null, '', '/delete-account')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/auth/account-deletion'))
    expect(await screen.findByTestId('account-deletion-request')).toBeInTheDocument()
    // ㉖d (platform 17zz37): the board's words, the note under the page, and no way back to signing in.
    expect(screen.getByRole('button', { name: 'Send the confirmation mail' })).toBeInTheDocument()
    expect(screen.getByText(/14 days later/)).toBeInTheDocument()
    expect(screen.getByTestId('account-deletion-request-below')).toHaveTextContent('delete the account in Settings')
    expect(screen.queryByTestId('account-deletion-request-back')).toBeNull()
  })

  it('keeps the old links to the details, now on the profile, and sends a part there is not to the profile', async () => {
    server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 1 } })
    window.history.replaceState(null, '', '/account?section=details')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/account/profile'))
    expect(await screen.findByTestId('account-profile-page')).toBeInTheDocument()
    cleanup()
    window.history.replaceState(null, '', '/account/details')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/account/profile'))
    expect(await screen.findByTestId('profile-details')).toBeInTheDocument()
    cleanup()
    window.history.replaceState(null, '', '/account/nothing')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/account'))
    // T1 (⑮): the profile (this server does not answer its reads: the page says so, with a retry).
    expect(await screen.findByTestId(/^profile(-error|-loading)?$/)).toBeInTheDocument()
  })

  it('edits the profile on the account page with the revision it read', async () => {
    const { posted } = server({ profile: { displayName: 'Mei', countryCode: 'JP', city: 'Kyoto',
      preferredCurrency: 'EUR', revision: 3 } })
    window.history.replaceState(null, '', '/account/profile')
    render(<App />)
    expect(await screen.findByTestId('profile-name')).toHaveValue('Mei')
    // Kyoto is not among Japan's six popular cities (㉗): shown chosen after them.
    expect(screen.getByTestId('profile-city-current')).toHaveTextContent('Kyoto')
    expect(screen.getByTestId('profile-city-current')).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByTestId('profile-save'))
    expect(await screen.findByTestId('profile-saved')).toBeInTheDocument()
    expect(posted).toContainEqual({ path: '/api/processes/QB_PROFILE_SAVE/latest', body: {
      displayName: 'Mei', countryCode: 'JP', city: 'Kyoto', cityKey: 'JP:京都', preferredCurrency: 'EUR', postalCode: '', baseRevision: 3 } })
  })

  // The board 「学者 · 资料：国家、城市、邮编一起填」 (confirmed 2027-01-02).
  it('fills in the postal code with the country and the city, and clears it with the country', async () => {
    const { posted } = server({ profile: { displayName: 'Mei', countryCode: 'US', city: null,
      preferredCurrency: 'USD', revision: 3 }, answers: [{ criterionKey: 'postal', valueCode: 'US:98122' }] })
    window.history.replaceState(null, '', '/account/profile')
    render(<App />)
    const place = await screen.findByTestId('location-fields')
    const postal = within(place).getByLabelText('Postal code')
    expect(postal).toHaveValue('98122')
    expect(place).toHaveTextContent('The city and the postal code are optional.')
    expect(within(place).getByText('City').compareDocumentPosition(postal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await waitFor(() => expect(postal).not.toHaveAttribute('readonly'))
    await userEvent.clear(postal)
    await userEvent.type(postal, '98102-4301')
    await userEvent.click(screen.getByTestId('profile-save'))
    expect(await screen.findByTestId('profile-saved')).toBeInTheDocument()
    expect(posted).toContainEqual({ path: '/api/processes/QB_PROFILE_SAVE/latest', body: expect.objectContaining({
      countryCode: 'US', city: 'Seattle', postalCode: '98102' }) })
  })

  it('ties a refusal to the field it names', async () => {
    server({ profile: null, refusal: { detail: 'Refused', violations: [
      { field: 'countryCode', ruleCode: 'QB_COUNTRY_UNKNOWN', message: 'There is no such country.' },
      { field: 'city', ruleCode: 'X', message: 'The city is too long.' },
    ] } })
    render(<App />)
    await userEvent.click(await screen.findByTestId('profile-save'))
    const country = screen.getByTestId('profile-country')
    await waitFor(() => expect(country).toHaveAttribute('aria-invalid', 'true'))
    expect(country).toHaveAccessibleDescription(expect.stringContaining('There is no such country.'))
    expect(screen.getByTestId('location-fields')).toHaveTextContent('The city is too long.')
  })

  it('sees accounts linked earlier even when the app offers no provider', async () => {
    server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 1 },
      identities: [{ id: 'i1', provider: 'google', label: 'Google', kind: 'google', email: 'mei@gmail.com',
        linkedAt: '2026-10-13T09:00:00Z' }] })
    window.history.replaceState(null, '', '/account/security')
    render(<App />)
    expect(await screen.findByTestId('security-identities')).toHaveTextContent('Google')
    expect(screen.getByTestId('security-email')).toHaveTextContent('mei@example.com')
    await userEvent.click(screen.getByTestId('security-identities'))
    expect(window.location.pathname).toBe('/account/security/identities')
    expect(await screen.findByTestId('linked-identity')).toHaveTextContent('mei@gmail.com')
  })

  it('turns the app\'s notifications on and off on the account page, and says which mail always goes', async () => {
    const { posted } = server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null,
      preferredCurrency: 'JPY', revision: 1 } })
    window.history.replaceState(null, '', '/account/mail')
    render(<App />)
    // ㉚: the board's table of five kinds, push and mail; the welcome mail has no row (decided 2026-12-08).
    const table = await screen.findByTestId('notify-table')
    expect(within(table).getAllByTestId('notify-row')).toHaveLength(5)
    expect(screen.getByTestId('mail-footnote')).toHaveTextContent('is always sent')
    const prizes = within(table).getByTestId('notify-mail-prizes')
    await waitFor(() => expect(prizes).toBeEnabled())
    await userEvent.click(prizes)
    await waitFor(() => expect(posted).toContainEqual({ path: '/api/auth/mail/preferences',
      body: { template: 'qb.prize-won', subscribed: false } }))
    // A cell whose template the server does not list is off and cannot be turned on.
    expect(within(table).getByTestId('notify-mail-replies')).toBeDisabled()
    // Push notifications on the same page (platform 17k); this test browser has no Push API, so the section is left
    // out (㉚, platform 17zz37: whenUnavailable="hide").
    expect(screen.getByRole('heading', { level: 1, name: 'Notifications' })).toBeInTheDocument()
    // This test browser has no Push API: every push cell is off and cannot be turned on.
    expect(within(table).getByTestId('notify-push-prizes')).toBeDisabled()
  })

  it('turns the sound effects off and on from the app\'s settings, saved to the account (Q57)', async () => {
    const { posted } = server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null,
      preferredCurrency: 'JPY', revision: 1 }, soundOff: true })
    window.history.replaceState(null, '', '/account/preferences')
    render(<App />)
    const sound = await screen.findByTestId('prefs-sound')
    expect(sound).toHaveTextContent('Sound effects')
    const toggle = within(sound).getByRole('switch', { name: 'Sound effects' })
    // Off on this account: the device follows it.
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
    expect(soundEnabled()).toBe(false)
    await userEvent.click(toggle)
    await waitFor(() => expect(posted).toContainEqual({ path: '/api/processes/QB_SETTINGS_SAVE/latest',
      body: { soundOn: true, publicHandle: null, publicPage: null } }))
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    expect(soundEnabled()).toBe(true)
    await expectAccessible()
  })

  it('lists the quizzes of the app\'s language only, with no switch for others (the requester, 2026-12-15)', async () => {
    // An older choice stored on the account (zh, en) is no longer read: the interface language (en) decides.
    const { posted } = server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null,
      preferredCurrency: 'JPY', revision: 1 }, contentLanguages: 'zh,ja' })
    render(<App />)
    const feedLanguages = () => posted.filter((p) => p.path === '/api/queries/qb.app.feed')
      .map((p) => (p.body as { params: { languages: string } }).params.languages)
    await waitFor(() => expect(feedLanguages()).toContain('en'))
    expect(feedLanguages()).not.toContain('zh,ja')
    cleanup()

    window.history.replaceState(null, '', '/account/preferences')
    render(<App />)
    await screen.findByTestId('prefs-sound')
    expect(screen.queryByRole('switch', { name: 'Also show quizzes with no English version' })).toBeNull()
  })

  it('sends mail in the language the interface was switched to, without asking: one language (2026-12-13)', async () => {
    const { posted } = server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null,
      preferredCurrency: 'JPY', revision: 1 } })
    window.history.replaceState(null, '', '/settings')
    render(<App />)
    await userEvent.click(await screen.findByTestId('account-menu-language'))
    await userEvent.click(within(await screen.findByTestId('language-ja')).getByRole('radio'))
    await waitFor(() => expect(posted).toContainEqual({ path: '/api/auth/account/locale', body: { locale: 'ja' } }))
    expect(screen.queryByRole('button', { name: 'メールにも使う' })).toBeNull()
  })

  it('is sent home from the sign-up and password reset pages', async () => {
    server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 1 } })
    window.history.replaceState(null, '', '/signup')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/'))
    expect(await screen.findByTestId('home')).toBeInTheDocument()
  })
})
