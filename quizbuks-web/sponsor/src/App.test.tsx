import { changeLanguage, configureClient, forgetEnvironment, forgetSignInStep, keepSignInStep, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import './messages'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'tab', emailLink: true }

interface Me {
  /** The methods of `qb.sponsor.reward-methods` (Q28); the platform's Kudos when not given. */
  rewardMethods?: string
  sponsor?: Record<string, unknown> | null
  idleTimeoutSeconds?: number
  /** The answer to applying. */
  applied?: { status: number; body: unknown }
  /** The rows of `qb.me.consents` (the texts in effect and the caller's standing); none: nothing in effect. */
  consents?: Record<string, unknown>[]
  /** Whether the address is verified; it is when not given. */
  emailVerified?: boolean
  /** Step ② of the application (`qb.sponsor.apply-gate`); no gate when not given. */
  gate?: { gated: boolean; open: boolean; publicationId?: string | null }
  /** Prizes waiting on the Sponsor and unread conversations (the top row's 「学者 N」, P32a); none when not given. */
  waiting?: { prizes: number; conversations: number }
  /** The public page's handle (S6m's grey line under the Sponsor); no page when not given. */
  pageHandle?: string
}

const terms = (versionNo: number, mustAccept: boolean) => ({ kind: 'TERMS_SPONSOR', versionId: `v${versionNo}`,
  versionNo, title: { en: 'Sponsor terms', ja: '主催者利用規約' }, changeSummary: { en: 'Fees are clearer.' },
  requiresConsent: true, effectiveAt: '2026-10-01T00:00:00Z', toAccept: versionNo, accepted: mustAccept ? 1 : versionNo,
  mustAccept })
const privacy = { kind: 'PRIVACY', versionId: 'p1', versionNo: 1, title: { en: 'Privacy policy' }, changeSummary: null,
  requiresConsent: true, effectiveAt: '2026-09-01T00:00:00Z', toAccept: 1, accepted: 1, mustAccept: false }

/**
 * The server as the console sees it (built with the base / in tests): its entry, the identity providers given, and for a
 * signed-in sponsor their identity and onboarding. Records what was asked and posted.
 */
/** Whether the entry takes passkeys (Q97): off unless a test turns it on. */
let entryPasskeys = false
/** The test system's name the entry gives (platform 16zd): none unless a test sets one. */
let entryEnvironment: string | undefined

/** The window's width: a phone (390) or a wide screen (1440); jsdom starts at 1024. */
function atWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
}

/** What the account's deletion says (Q72): off unless a test turns it on. */
let deletionStatus: Record<string, unknown> = { available: false, pending: null, notices: [] }

function server(me?: Me, providers: unknown[] = []) {
  const asked: string[] = []
  const posted: { path: string; body: unknown }[] = []
  let consents = me?.consents ?? []
  let sponsor = me?.sponsor ?? null
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    asked.push(path + url.search)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, { ...ENTRY, passkeys: entryPasskeys, environment: entryEnvironment })
      case '/api/auth/account/passkeys':
        return json(200, [])
      case '/api/auth/oidc/providers':
        return json(200, providers)
      case '/api/auth/account/deletion':
        return json(200, deletionStatus)
      case '/api/auth/me':
        return me ? json(200, { userId: 'u2', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.sponsor.me', 'qb.account.read'], emailVerified: me.emailVerified ?? true,
          idleTimeoutSeconds: me.idleTimeoutSeconds ?? 1800 }) : json(401, {})
      case '/api/auth/logout':
        return json(204, {})
      case '/api/auth/register':
        return new Response(null, { status: 202 })
      // Signing in right after signing up (S-1, signInAfter): a sponsor is let in unverified (Q40).
      case '/api/auth/login':
        return me ? json(200, { status: 'SIGNED_IN', accessToken: 'a1', refreshToken: 'r1' })
          : json(401, { status: 401, detail: 'Wrong e-mail address or password.',
            violations: [{ field: null, ruleCode: 'LOGIN_FAILED', message: 'Wrong e-mail address or password.' }] })
      case '/api/auth/email-link':
        return new Response(null, { status: 202, headers: { 'Content-Length': '0' } })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: sponsor ? [{ id: 's1', version: 1, attributes: sponsor }] : [],
          offset: 0, limit: 1 })
      // Q65b: the sponsor profile holds the shop page too; none made yet.
      case '/api/datasets/urn:jabiz:dataset:me:QbSponsorPage/query':
        return json(200, { items: me?.pageHandle ? [{ id: 'p1', version: 1, attributes: { handle: me.pageHandle,
          language: 'en', headline: '', status: 'DRAFT', revision: 1 } }] : [], offset: 0, limit: 1 })
      case '/api/processes/QB_SPONSOR_APPLY/latest':
        if (me?.applied?.status === 200) {
          // Applying records the application and the consents with it.
          sponsor = { reviewStatus: 'PENDING', contactName: 'Sara', company: 'Acme Quiz', revision: 1 }
          consents = consents.map((row) => ({ ...row, accepted: row.versionNo, mustAccept: false }))
        }
        return me?.applied ? json(me.applied.status, me.applied.body) : json(404, {})
      case '/api/auth/mail/preferences':
        // The console's own notifications only (decision D49): the platform filters by the token's entry.
        return request.method === 'POST' ? new Response(null, { status: 204 }) : json(200, { templates: [
          { template: 'qb.publication.funds-short', subscribed: true, displayName: 'Publications short of funds',
            otherEntry: false },
          { template: 'qb.publication.ended', subscribed: false, displayName: 'Publication ended',
            otherEntry: false }] })
      case '/api/auth/account/locale':
        return request.method === 'POST' ? new Response(null, { status: 204 }) : json(200, { locale: null,
          effective: 'en', languages: ['en', 'zh', 'ja'], defaultLocale: 'en' })
      case '/api/auth/mail/unsubscribe':
        return new Response(null, { status: 204 })
      // Q119h (board S5): the application's gate and operator, and its draft (none saved).
      case '/api/queries/qb.sponsor.apply-gate':
        return json(200, { items: [{ gated: me?.gate?.gated ?? false, open: me?.gate?.open ?? false,
          publicationId: me?.gate?.publicationId ?? null, operatorName: 'Tokyo Tea Centre' }], offset: 0, limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:me:QbSponsorApplicationDraft/query':
        return json(200, { items: [], offset: 0, limit: 1 })
      case '/api/processes/QB_SPONSOR_APPLICATION_DRAFT_SAVE/latest':
        return json(200, { output: { savedAt: '2026-12-02T05:00:00Z' } })
      case '/api/queries/qb.sponsor.prize-queue-counts':
        return json(200, { items: [{ waiting: me?.waiting?.prizes ?? 0, store: me?.waiting?.prizes ?? 0, cash: 0,
          digital: 0, disputes: 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.conversations-unread':
        return json(200, { items: [{ unread: me?.waiting?.conversations ?? 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.me.consents':
        return json(200, { items: consents, offset: 0, limit: 20 })
      case '/api/queries/qb.sponsor.mail-server':
        return json(200, { items: [], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.reward-methods':
        return json(200, { items: [{ methods: me?.rewardMethods ?? 'PLATFORM', own: false, maxRewardPerAttempt: null }],
          offset: 0, limit: 1 })
      case '/api/processes/QB_CONSENT_ACCEPT/latest':
        consents = consents.map((row) => ({ ...row, accepted: row.versionNo, mustAccept: false }))
        return json(200, { output: { recorded: ['TERMS_SPONSOR'] } })
      case '/api/public/queries/qb.public.faq':
        return json(200, { items: [{ faqId: 'f1', category: 'BILLING', question: { en: 'How do I top up?' },
          answer: { en: 'From the **wallet**.' }, seq: 1 }], offset: 0, limit: 100 })
      default:
        return json(404, {})
    }
  })
  return { asked, posted }
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  entryPasskeys = false
  entryEnvironment = undefined
  // The environment is read once a page load: each test asks its server again.
  forgetEnvironment()
  atWidth(1024)
  // The entry is read once a page load (configuring the entry forgets it): each test's server answers it again.
  configureClient({ entry: 'sponsor' })
  session.clear()
  window.history.replaceState(null, '', '/')
})
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  // A test that switches the interface language must not leave it to the next one.
  await changeLanguage('en')
})

describe('a visitor', () => {
  it('reads the help without signing in (Q7b)', async () => {
    const { asked } = server()
    window.history.replaceState(null, '', '/help')
    render(<App />)
    expect(await screen.findByTestId('faq-entry')).toHaveTextContent('How do I top up?')
    // Q119h (board S3): signed out, the help says where the questions are once signed in.
    expect(screen.getByTestId('help-signed-out-note')).toHaveTextContent('Once you sign in, these questions are also under "?"')
    expect(asked.some((a) => a.startsWith('/api/public/queries/qb.public.faq?p.audience=SPONSOR'))).toBe(true)
    expect(window.location.pathname).toBe('/help')
    // S3: the contents are shown at every width (at 390 they wrap above the questions), not hidden below md.
    const toc = screen.getByTestId('help-toc')
    expect(toc).not.toHaveClass('hidden')
    expect(toc).toHaveClass('flex-wrap', 'md:flex-col')
  })

  it('goes to the console\'s own sign-in, with sign-up and password reset', async () => {
    const { asked } = server()
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    await waitFor(() => expect(document.querySelector('a[href="/signup"]')).not.toBeNull())
    expect(document.querySelector('a[href="/password-reset"]')).not.toBeNull()
    // Board S1: the brand is the wordmark in the column, the sentence is the heading.
    expect(screen.getByTestId('wordmark')).toHaveTextContent('QuizBuks')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Make a quiz,meet the Learners who want to know you')
    await waitFor(() => expect(asked).toContain('/api/auth/oidc/providers?entry=sponsor'))
    // Someone who answers quizzes learns how the same account becomes a sponsor's (Q37).
    expect(screen.getByTestId('signin-taker-account')).toHaveTextContent('Sign up here with the same email address')
    // S-5: no Google provider here, so the note names the password alone.
    expect(screen.getByTestId('signin-taker-account')).toHaveTextContent('with your password.')
    expect(screen.getByTestId('signin-taker-account')).not.toHaveTextContent('Google')
    // Sponsors sign in with their address (Q50); the console offers no mailed link.
    // The label above the box (17zz42, board S1a).
    expect(screen.getByLabelText('E-mail address')).toBe(screen.getByTestId('login-user-name'))
    expect(screen.queryByTestId('email-link-form')).toBeNull()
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

      configureClient({ entry: 'sponsor' })
      server({ sponsor: null })
      session.store('access', 'refresh')
      window.history.replaceState(null, '', '/account')
      const second = render(<App />)
      // S38: the passkeys' row opens the platform's block in a dialog.
      await userEvent.click(await screen.findByTestId('account-passkeys-add'))
      expect(await screen.findByTestId('passkeys')).toBeInTheDocument()
      second.unmount()
      vi.restoreAllMocks()

      // An entry without passkeys: neither.
      entryPasskeys = false
      configureClient({ entry: 'sponsor' })
      server({ sponsor: null })
      render(<App />)
      expect(await screen.findByTestId('account')).toBeInTheDocument()
      await waitFor(() => expect(screen.queryByTestId('account-passkeys')).toBeNull())
    } finally {
      vi.unstubAllGlobals()
      Reflect.deleteProperty(navigator, 'credentials')
    }
  })

  it('opens the passkey confirmation of a mailed link as a mailed-link page (Q97)', async () => {
    server()
    window.history.replaceState(null, '', '/auth/passkey-confirm?entry=sponsor&token=abc')
    render(<App />)
    await waitFor(() => expect(window.location.search).not.toContain('token'))
    expect(window.location.pathname).toBe('/auth/passkey-confirm')
  })

  it('signs in and signs up with Google, Apple, Facebook and LINE as named full-width buttons, on a phone too (Q37, Q40; S1)', async () => {
    // Boards S1a and S1b draw named buttons at every width, not a row of icons.
    atWidth(390)
    server(undefined, [{ id: 'google', kind: 'google', label: 'Google' }, { id: 'apple', kind: 'apple',
      label: 'Continue with Apple' }, { id: 'facebook', kind: 'facebook', label: 'Facebook' },
    { id: 'line', kind: 'line', label: 'LINE' }])
    render(<App />)
    const buttons = await screen.findByTestId('oidc-buttons')
    expect(screen.queryByTestId('oidc-icons')).toBeNull()
    // Without passkeys in this browser they come first (17zk, suggestion ③): a group named "Other ways to sign in".
    expect(buttons).toHaveAccessibleName('Other ways to sign in')
    expect(within(buttons).getAllByRole('button').map((b) => b.textContent)).toEqual(
      [expect.stringContaining('Google'), 'Sign in with Apple', expect.stringContaining('Facebook'),
        expect.stringContaining('LINE')])
    await userEvent.click(screen.getByTestId('sign-up-link'))
    await waitFor(() => expect(window.location.pathname).toBe('/signup'))
    // In the sign-up card, first (S1b: the providers, then "or with your e-mail", then the form); with the terms' note.
    const signUp = await screen.findByTestId('oidc-buttons')
    expect(screen.getByTestId('sign-up')).toContainElement(signUp)
    expect(screen.queryByTestId('oidc-icons')).toBeNull()
    const or = await screen.findByTestId('sign-up-or-email')
    expect(or).toHaveTextContent('or with your e-mail')
    expect(signUp.compareDocumentPosition(or) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByTestId('sign-up')).toContainElement(screen.getByTestId('signup-terms'))
    // Board S1b: the line under the button left-aligned at 13 px.
    expect(screen.getByTestId('signup-terms')).toHaveClass('text-left', 'text-[0.8125rem]')
    expect(await within(signUp).findByRole('button', { name: /LINE/ })).toHaveAttribute('data-kind', 'line')
    // Apple's button says Apple's own title (platform D67; 2026-12-29).
    expect(within(signUp).getByRole('button', { name: 'Sign up with Apple' })).toHaveAttribute('data-kind', 'apple')
  })

  it('S2 ①: signing up signs this tab in and keeps "look in your mailbox", for the mailed link to take over (S-1)',
    async () => {
      const { posted } = server({ emailVerified: false })
      window.history.replaceState(null, '', '/signup')
      render(<App />)
      await userEvent.type(await screen.findByLabelText('Your name', { exact: true }), 'Sara')
      await userEvent.type(screen.getByLabelText('E-mail address', { exact: true }), 'sara@example.com')
      await userEvent.type(screen.getByLabelText('Password', { exact: true }), 'correct horse battery')
      await userEvent.click(screen.getByRole('button', { name: 'Create the account' }))
      await waitFor(() => expect(session.refreshToken()).toBe('r1'))
      expect(posted.find((p) => p.path === '/api/auth/login')?.body)
        .toMatchObject({ userName: 'sara@example.com', password: 'correct horse battery', entry: 'sponsor' })
      // Signed in, the card stays: no way home from a sign-up just sent.
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(screen.getByTestId('sign-up-sent')).toBeInTheDocument()
      expect(window.location.pathname).toBe('/signup')
    })

  it('a signed-in visit to the sign-up page still leads home', async () => {
    session.store('a1', 'r1')
    server({ sponsor: null })
    window.history.replaceState(null, '', '/signup')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).not.toBe('/signup'))
  })

  it('opens the pages of mailed links without signing in', async () => {
    server()
    window.history.replaceState(null, '', '/auth/password-reset?entry=sponsor&token=abc')
    render(<App />)
    expect(await screen.findByTestId('password-reset')).toBeInTheDocument()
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
})

describe('the entry pages (platform 17zk; P4)', () => {
  const PROVIDERS = [{ id: 'google', kind: 'google', label: 'Google' }, { id: 'line', kind: 'line', label: 'LINE' }]

  it('after a refused password offers the mailed link as a button and says why, the same for any address (2026-12-16)',
    async () => {
      const { posted } = server(undefined, PROVIDERS)
      window.history.replaceState(null, '', '/login')
      await changeLanguage('zh')
      configureClient({ entry: 'sponsor' })
      render(<App />)
      // Board S1a as it was: no mailed link and no word of a missing password before a refusal.
      await userEvent.type(await screen.findByTestId('login-user-name'), 'sara@example.com')
      expect(screen.queryByTestId('login-email-link-open')).toBeNull()
      expect(screen.queryByTestId('signin-no-password-hint')).toBeNull()
      await userEvent.type(screen.getByLabelText('密码', { exact: true }), 'not-the-password{Enter}')
      const hint = await screen.findByTestId('signin-no-password-hint')
      expect(screen.getByTestId('login-error')).toBeInTheDocument()
      expect(hint).toHaveTextContent('用邮件链接注册、还没设过密码？请用邮件链接登录，或点「忘了密码」设一个。')
      expect(screen.getByTestId('forgot-password')).toHaveTextContent('忘了密码')
      // Above the form, with the refusal (index.css draws it right under the refusal); the grey note as before.
      expect(screen.getByTestId('sign-in-above')).toContainElement(hint)
      expect(screen.getByTestId('login-error').parentElement).toBe(screen.getByTestId('sign-in-above').parentElement)
      expect(document.querySelector('[data-slot="entry-below"]')).toHaveTextContent(
        screen.getByTestId('signin-taker-account').textContent!)
      // The mailed link's button after the form.
      const button = screen.getByTestId('login-email-link-open')
      expect(button.tagName).toBe('BUTTON')
      expect(screen.getByRole('button', { name: '登录' }).compareDocumentPosition(button)
        & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      await expectAccessible()
      expect(posted.map((p) => p.path)).toEqual(['/api/auth/login'])
      // The button opens the mailed link's form: the address, and the link sent.
      await userEvent.click(button)
      const group = await screen.findByTestId('login-email-link')
      await userEvent.type(within(group).getByRole('textbox'), 'sara@example.com{Enter}')
      await waitFor(() => expect(posted.filter((p) => p.path === '/api/auth/email-link')).toHaveLength(1))
      expect(posted.find((p) => p.path === '/api/auth/email-link')?.body).toMatchObject({ email: 'sara@example.com',
        entry: 'sponsor' })
    })

  it('words the refused password\'s sentence in Japanese and English with the page\'s own "forgot" text', async () => {
    server()
    for (const [language, text] of [
      ['ja', /メールのリンクで登録して、まだパスワードを設定していない場合は、メールのリンクでログインするか、「(.+)」から設定してください。/],
      ['en', /Signed up with a link by e-mail and never set a password\? Sign in with a link by e-mail, or use “(.+)” to set one\./],
    ] as const) {
      window.history.replaceState(null, '', '/login')
      await changeLanguage(language)
      configureClient({ entry: 'sponsor' })
      const { unmount } = render(<App />)
      await userEvent.type(await screen.findByTestId('login-user-name'), 'sara@example.com')
      await userEvent.type(document.querySelector('input[type=password]') as HTMLElement, 'not-the-password{Enter}')
      const hint = await screen.findByTestId('signin-no-password-hint')
      expect(hint.textContent).toMatch(text)
      expect(screen.getByTestId('forgot-password').textContent?.replace(/[?？]$/, ''))
        .toBe(hint.textContent!.match(text)![1])
      expect(screen.getByTestId('login-email-link-open')).toBeInTheDocument()
      unmount()
    }
  })

  it('lay out the sign-in: the brand, the column, the taker hint under the form, the links and the way to the app',
    async () => {
      atWidth(1440)
      entryEnvironment = 'staging'
      server(undefined, PROVIDERS)
      window.history.replaceState(null, '', '/login')
      render(<App />)
      await screen.findByTestId('login-user-name')
      // Board S1: the panel look, the column with the brand, the sentence as the heading and three points.
      expect(document.querySelector('[data-slot="entry-layout"]')).toHaveAttribute('data-look', 'panel')
      const panel = document.querySelector('[data-slot="entry-panel"]') as HTMLElement
      expect(panel).toHaveTextContent('QuizBuks for Sponsors')
      expect(within(panel).getByRole('heading', { level: 1 }))
        .toHaveTextContent('Make a quiz,meet the Learners who want to know you')
      // Three points, then the four steps of becoming a Sponsor (on both tabs, so switching moves nothing).
      expect(within(panel).getAllByRole('listitem')).toHaveLength(7)
      expect(within(screen.getByTestId('entry-steps')).getAllByRole('listitem')).toHaveLength(4)
      // Q37: the hint for takers stays, under the form (board S1).
      expect(document.querySelector('[data-slot="entry-below"]')).toContainElement(screen.getByTestId('signin-taker-account'))
      // The panel look draws the way across twice: in the column, and under the card on a phone.
      const other = screen.getAllByTestId('entry-other')[0]
      expect(other).toHaveTextContent('Answering quizzes as a Learner?')
      expect(within(other).getByRole('link', { name: 'Open QuizBuks' })).toHaveAttribute('href', '/taker/login')
      expect(within(screen.getByTestId('entry-links')).getAllByRole('link').map((a) => a.getAttribute('href')))
        // Board S1: help, Sponsor terms, privacy; the commerce notice kept for compliance (the client, 2026-12-05).
        .toEqual(['/help', '/legal/sponsor-terms', '/legal/privacy', '/legal/commerce'])
      expect(await screen.findByTestId('environment-badge')).toHaveTextContent('staging')
      await expectAccessible()
    })

  it('put passkeys first, then the providers, then the password', async () => {
    vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {})
    Object.defineProperty(navigator, 'credentials', { value: {}, configurable: true })
    try {
      atWidth(1440)
      entryPasskeys = true
      server(undefined, PROVIDERS)
      window.history.replaceState(null, '', '/login')
      render(<App />)
      const passkey = await screen.findByTestId('login-passkey')
      const providers = await screen.findByTestId('oidc-buttons')
      const name = screen.getByTestId('login-user-name')
      // S-5: with a Google provider offered, the note for a Taker's account names it.
      await waitFor(() => expect(screen.getByTestId('signin-taker-account')).toHaveTextContent('password or Google'))
      expect(passkey.compareDocumentPosition(providers) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(providers.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      // No mailed link at this entry.
      expect(screen.queryByTestId('login-email-link-open')).toBeNull()
      expect(screen.queryByTestId('email-link-form')).toBeNull()
      await expectAccessible()
    } finally {
      vi.unstubAllGlobals()
      Reflect.deleteProperty(navigator, 'credentials')
    }
  })

  it('make signing in and signing up two tabs; the old sign-up address with ?src= keeps it in the address only', async () => {
    server()
    window.history.replaceState(null, '', '/signup?src=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
    render(<App />)
    expect(await screen.findByTestId('sign-up')).toBeInTheDocument()
    const signUp = await screen.findByTestId('sign-up-link')
    expect(signUp).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('sign-in-link')).toHaveAttribute('href', '/login?src=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
    // Q124 decision 3: nothing on the device (the trial goes with the gate quiz's attempt).
    expect(window.localStorage.getItem('qb.trial-src')).toBeNull()
    await userEvent.click(screen.getByTestId('sign-in-link'))
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    expect(window.location.search).toBe('?src=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
    expect(await screen.findByTestId('sign-in-link')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('sign-up-link')).toHaveAttribute('href', '/signup?src=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
    await expectAccessible()
  })

  it.each(['verify-email', 'join', 'password-reset', 'email-link', 'account-deletion', 'invitation', 'passkey-confirm'])(
    'route the mailed link\'s page %s in the template (gap 3)', async (page) => {
      server()
      window.history.replaceState(null, '', `/auth/${page}?entry=sponsor&token=abc`)
      render(<App />)
      await waitFor(() => expect(window.location.search).not.toContain('token'))
      expect(window.location.pathname).toBe(`/auth/${page}`)
      expect(document.querySelector('[data-slot="entry-layout"]')).not.toBeNull()
      expect(document.querySelector('[data-slot="entry-panel"]')).toHaveTextContent('QuizBuks for Sponsors')
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Make a quiz,meet the Learners who want to know you')
      expect(screen.queryByTestId('entry-other')).toBeNull()
    })

  it('show the identity provider\'s return in the template, with the brand (gap 4)', async () => {
    entryEnvironment = 'staging'
    server()
    window.history.replaceState(null, '', '/login/oidc?error=access_denied&state=s1')
    render(<App />)
    expect(await screen.findByTestId('oidc-error')).toHaveTextContent('You may have cancelled at the identity provider, or it took too long.')
    expect(document.querySelector('[data-slot="entry-panel"]')).toHaveTextContent('QuizBuks for Sponsors')
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1)
    expect(await screen.findByTestId('environment-badge')).toBeInTheDocument()
    await expectAccessible()
  })

  it('show the test system\'s banner on the public pages too (gap 6)', async () => {
    entryEnvironment = 'staging'
    server()
    window.history.replaceState(null, '', '/help')
    render(<App />)
    expect(await screen.findByTestId('faq-entry')).toBeInTheDocument()
    expect(await screen.findByTestId('environment-badge')).toHaveTextContent('staging')
  })

  // Q119h (board S1): the hint is under the form of the first step; the platform's second step has no place under its
  // form (listed in the PR as a removed behaviour, to confirm).
  it('keep the hint for takers on the first step only (Q37; Q119h, board S1)', async () => {
    server()
    // A second step a provider's return left in this tab (resumeStep): the sign-in page opens at the code.
    keepSignInStep({ status: 'MFA_REQUIRED', challenge: 'c1' }, '/')
    try {
      window.history.replaceState(null, '', '/login')
      render(<App />)
      await waitFor(() => expect(document.querySelector('input[autocomplete="one-time-code"]')).not.toBeNull())
      expect(screen.queryByTestId('login-user-name')).toBeNull()
      expect(screen.queryByTestId('signin-taker-account')).toBeNull()
    } finally {
      forgetSignInStep()
    }
  })

  it('name the browser tab after the Sponsor app in the page\'s language', async () => {
    // (A test system's banner puts its name in front: "[TEST] ".)
    server()
    window.history.replaceState(null, '', '/login')
    render(<App />)
    await screen.findByTestId('login-user-name')
    await waitFor(() => expect(document.title).toMatch(/^(\[[A-Z]+\] )?QuizBuks for Sponsors$/))
    await act(() => changeLanguage('zh'))
    await waitFor(() => expect(document.title).toMatch(/^(\[[A-Z]+\] )?好好学习吧发起方$/))
    await act(() => changeLanguage('ja'))
    await waitFor(() => expect(document.title).toMatch(/^(\[[A-Z]+\] )?クイズdeおトク 主催者$/))
  })

  it('name the Sponsor app as the requester decided, in every language, never as a back office', async () => {
    server()
    window.history.replaceState(null, '', '/login')
    // The wordmark as the frame's (S1): the product's name, a space, then 发起方 in a lighter weight.
    for (const [language, name, other] of [['zh', '好好学习吧 发起方', '我是学者，来答题的'],
      ['ja', 'クイズdeおトク 主催者', 'クイズに答える学者の方'], ['en', 'QuizBuks for Sponsors', 'Answering quizzes as a Learner?']]) {
      await changeLanguage(language as 'zh' | 'ja' | 'en')
      const { unmount } = render(<App />)
      await screen.findByRole('heading', { level: 1 })
      expect(document.querySelector('[data-slot="entry-panel"]')).toHaveTextContent(name)
      expect((await screen.findAllByTestId('entry-other'))[0]).toHaveTextContent(other)
      expect(document.body.textContent).not.toMatch(/后台|管理画面|console/i)
      unmount()
    }
  })
})

describe('a signed-in Sponsor', () => {
  beforeEach(() => session.store('access', 'refresh'))

  it('waits for who is signed in on grey placeholders, never a spinner in the middle (rule ⑦d; P16)', async () => {
    server({ sponsor: null })
    // Who is signed in never answers: the gate stays.
    const fetchMock = vi.mocked(globalThis.fetch)
    const base = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input)
      return url.includes('/api/auth/me') ? new Promise<Response>(() => {}) : base(input, init)
    })
    const { container } = render(<App />)
    // The first gate (the entry read) hands over to the second (who is signed in): look again each time.
    await waitFor(() => expect(screen.getByTestId('gate-placeholder')).toHaveAttribute('data-shown', 'true'))
    const gate = screen.getByTestId('gate-placeholder')
    expect(gate).toHaveAttribute('aria-busy', 'true')
    expect(within(gate).getByTestId('gate-placeholder-header')).toHaveClass('h-[52px]')
    expect(within(gate).getByTestId('gate-placeholder-rows').children).toHaveLength(3)
    expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull()
    expect(container.querySelector('.animate-spin')).toBeNull()
    await expectAccessible(container)
    document.documentElement.classList.add('dark')
    await expectAccessible(container)
    document.documentElement.classList.remove('dark')
  })

  it('signed in with an unverified address, the application asks for the mail first (Q40; Q119h, Q124)', async () => {
    server({ sponsor: null, emailVerified: false })
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/apply'))
    expect(await screen.findByTestId('apply-verify')).toHaveTextContent('sara@example.com')
    expect(screen.queryByTestId('apply-form')).toBeNull()
  })

  it('who has not applied is led to the application and applies with the terms, website and language', async () => {
    const { posted } = server({ sponsor: null, applied: { status: 200, body: { output: { userId: 'u2',
      onboardingId: 'o1', reviewStatus: 'PENDING', revision: 1, approval: 'PENDING', approvalRequestId: 'r1' } } } })
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/apply'))
    // The narrow header: the name, "Applying", the help and the person's menu; none of the areas.
    expect(await screen.findByTestId('apply-chip')).toHaveTextContent('Applying')
    expect(screen.queryByRole('navigation', { name: 'Areas' })).toBeNull()
    expect(await screen.findByTestId('apply-step-company')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByTestId('apply-contact')).toHaveValue('Sara')
    expect(screen.getByTestId('apply-operator-name')).toHaveTextContent('Tokyo Tea Centre')
    await userEvent.type(screen.getByTestId('apply-company'), 'Acme Quiz')
    await userEvent.type(screen.getByTestId('apply-website'), 'https://acme.example')
    await userEvent.type(screen.getByTestId('apply-intro'), 'We make **quizzes**.')
    await userEvent.click(screen.getByTestId('apply-submit'))
    // Submitted: step ④ is now, the details read-only with a way to change them.
    await waitFor(() => expect(screen.getByTestId('apply-step-review')).toHaveAttribute('aria-current', 'step'))
    expect(await screen.findByTestId('apply-change')).toBeInTheDocument()
    expect(posted).toContainEqual({ path: '/api/processes/QB_SPONSOR_APPLY/latest', body: {
      displayName: 'Sara', company: 'Acme Quiz', companyUntranslated: false, intro: 'We make **quizzes**.', avatar: null, baseRevision: null,
      acceptTerms: true, termsVersionNo: null, privacyVersionNo: null,
      website: 'https://acme.example', language: 'en' } })
  })

  it('applies without a trial key of the browser: the trial goes with the gate quiz\'s attempt (Q124 §1.6)', async () => {
    const key = 'ab'.repeat(24)
    // Left by a browser of before Q124: no longer read.
    window.localStorage.setItem('qb.trial-src', key)
    const { posted } = server({ sponsor: null, applied: { status: 200, body: { output: { userId: 'u2',
      onboardingId: 'o1', reviewStatus: 'PENDING', revision: 1, approval: 'PENDING', approvalRequestId: 'r1' } } } })
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/apply'))
    await userEvent.type(await screen.findByTestId('apply-company'), 'Acme Quiz')
    await userEvent.click(screen.getByTestId('apply-submit'))
    await waitFor(() => expect(posted.some((p) => p.path === '/api/processes/QB_SPONSOR_APPLY/latest')).toBe(true))
    expect(posted.find((p) => p.path === '/api/processes/QB_SPONSOR_APPLY/latest')?.body).not.toHaveProperty('trialKey')
    window.localStorage.removeItem('qb.trial-src')
  })

  it('applies accepting the versions in effect, each linked to its text (Q7b)', async () => {
    const { posted } = server({ sponsor: null, consents: [terms(2, true), privacy], applied: { status: 200,
      body: { output: { userId: 'u2', onboardingId: 'o1', reviewStatus: 'PENDING', revision: 1, approval: 'PENDING',
        approvalRequestId: 'r1' } } } })
    window.history.replaceState(null, '', '/company/basics')
    render(<App />)
    // Before applying there is nothing to accept again: no prompt, the form accepts with the application.
    expect(await screen.findByTestId('legal-link-TERMS_SPONSOR')).toHaveAttribute('href', '/legal/sponsor-terms')
    expect(screen.getByTestId('legal-link-PRIVACY')).not.toHaveAttribute('target')
    expect(screen.queryByTestId('consent-gate')).toBeNull()
    await userEvent.type(screen.getByTestId('onboarding-company'), 'Acme Quiz')
    await userEvent.click(screen.getByTestId('onboarding-terms'))
    await userEvent.click(screen.getByTestId('onboarding-submit'))
    expect(await screen.findByTestId('onboarding-done')).toBeInTheDocument()
    // The application is there now: no prompt for what it accepted, and the form says it was sent.
    await waitFor(() => expect(screen.getByTestId('onboarding-status')).toHaveAttribute('data-status', 'PENDING'))
    expect(screen.queryByTestId('consent-gate')).toBeNull()
    expect(screen.getByTestId('onboarding-done')).toBeInTheDocument()
    expect(posted.find((p) => p.path === '/api/processes/QB_SPONSOR_APPLY/latest')?.body).toMatchObject({
      acceptTerms: true, termsVersionNo: 2, privacyVersionNo: 1 })
  })

  it('who applied before the new terms accepts them first, or signs out (Q7b)', async () => {
    const { posted } = server({ sponsor: { reviewStatus: 'APPROVED', contactName: 'Sara', company: 'Acme',
      revision: 1 }, consents: [terms(2, true), privacy] })
    window.history.replaceState(null, '', '/dashboard')
    render(<App />)
    const gate = await screen.findByTestId('consent-gate')
    expect(screen.queryByTestId('today')).toBeNull()
    expect(screen.getByTestId('consent-changes')).toHaveTextContent('Fees are clearer.')
    expect(screen.queryByTestId('consent-item-PRIVACY')).toBeNull()
    expect(gate).toHaveTextContent('Sponsor terms · version 2')
    // ㊺c (Q122c): no box to tick, the button is the agreement.
    expect(screen.queryByTestId('consent-agree')).toBeNull()
    await userEvent.click(screen.getByTestId('consent-accept'))
    await waitFor(() => expect(screen.queryByTestId('consent-gate')).toBeNull())
    expect(posted.find((p) => p.path === '/api/processes/QB_CONSENT_ACCEPT/latest')?.body).toEqual({
      items: [{ kind: 'TERMS_SPONSOR', versionNo: 2 }] })
    expect(await screen.findByTestId('shell-help')).toBeInTheDocument()
  })

  it('reads the help inside the console, the texts as rows under "?" and no footer (Q7b; S1, board D0)', async () => {
    server({ sponsor: { reviewStatus: 'APPROVED', contactName: 'Sara', company: 'Acme', revision: 1 } })
    window.history.replaceState(null, '', '/help')
    render(<App />)
    expect(await screen.findByTestId('help-group-MONEY')).toHaveTextContent('Money')
    expect(screen.getByTestId('faq-entry')).toHaveTextContent('How do I top up?')
    expect(screen.queryByTestId('legal-links')).toBeNull()
    await userEvent.click(screen.getByTestId('shell-help'))
    const legal = await screen.findByTestId('help-legal')
    expect(within(legal).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Sponsor terms', '/legal/sponsor-terms'], ['Privacy policy', '/legal/privacy'],
      ['Notice under the Act on Specified Commercial Transactions', '/legal/commerce']])
    await userEvent.click(within(legal).getByTestId('help-legal-COMMERCE_NOTICE'))
    await waitFor(() => expect(window.location.pathname).toBe('/legal/commerce'))
  })

  it('sees the server\'s refusal next to the field it names', async () => {
    server({ sponsor: null, applied: { status: 422, body: { detail: 'Refused', violations: [
      { field: 'acceptTerms', ruleCode: 'QB_SPONSOR_TERMS_REQUIRED', message: 'Accept the terms to apply.' },
      { field: null, ruleCode: 'QB_USER_BANNED', message: 'Your account is banned.' },
    ] } } })
    window.history.replaceState(null, '', '/company/basics')
    render(<App />)
    await userEvent.type(await screen.findByTestId('onboarding-company'), 'Acme')
    await userEvent.click(screen.getByTestId('onboarding-submit'))
    expect(await screen.findByText('Accept the terms to apply.')).toBeInTheDocument()
    expect(screen.getByTestId('onboarding-error')).toHaveTextContent('Your account is banned.')
    // Tied to its field for assistive technology.
    expect(screen.getByTestId('onboarding-terms')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByTestId('onboarding-terms')).toHaveAccessibleDescription('Accept the terms to apply.')
    expect(screen.getByTestId('onboarding-company')).not.toHaveAttribute('aria-invalid')
  })

  it('sent back, sees why and applies again', async () => {
    server({ sponsor: { contactName: 'Sara', company: 'Acme', intro: null, avatar: null, reviewStatus: 'REJECTED',
      rejectReason: 'Add a company website.', revision: 2 } })
    window.history.replaceState(null, '', '/company/basics')
    render(<App />)
    expect(await screen.findByTestId('onboarding-reject-reason')).toHaveTextContent('Add a company website.')
    expect(screen.getByTestId('onboarding-submit')).toHaveTextContent('Apply again')
  })

  it('approved, starts at "Today" and changes the profile without the terms', async () => {
    server({ sponsor: { contactName: 'Sara', company: 'Acme', intro: null, avatar: null, reviewStatus: 'APPROVED',
      approvedAt: '2026-10-14T00:00:00Z', revision: 3 } })
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/home'))
    // S1: "Today" is headed by the company; the wordmark sits at the start of the top row.
    const today = await screen.findByTestId('today')
    expect(within(today).getByRole('heading', { level: 1 })).toHaveTextContent('Acme')
    expect(screen.getByTestId('wordmark')).toHaveTextContent('QuizBuks')
    // S1, board D0: the top row is the six areas; the Sponsor's own pages, the account and signing out are under
    // the Sponsor's name, the help is the "?".
    const nav = screen.getByRole('navigation', { name: 'Areas' })
    // SAI-h rule 2: jsdom's window is 1024 px wide, below 1440: the short names (the phone's bottom menu's).
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(['Home', 'Quizzes',
      'Publications', 'Skills', 'Learners', 'Money'])
    expect(within(nav).getByRole('link', { name: 'Learners' })).toHaveAttribute('href', '/scholars/prizes')
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('global-create')).toBeInTheDocument()
    expect(screen.getByTestId('avatar-menu-open')).toHaveAccessibleName('Acme: public page, Sponsor profile, account')
    await userEvent.click(screen.getByTestId('avatar-menu-open'))
    await userEvent.click(await screen.findByTestId('name-menu-profile'))
    await waitFor(() => expect(window.location.pathname).toBe('/company'))
    expect(await screen.findByTestId('company-review-status')).toHaveTextContent('Approved')
    // Q119g (S30–S37): the Sponsor's pages are one row of tabs, the profile current; the public page edits the
    // approved Sponsor's name, logo and intro (S33), and the application with its terms is not shown again.
    expect(screen.getByTestId('page-tab-mail-server')).toHaveAttribute('href', '/company/mail-server')
    expect(screen.getByTestId('page-tab-profile')).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByTestId('page-view-overview')).toBeNull()
    await userEvent.click(screen.getByTestId('page-tab-page'))
    expect(await screen.findByTestId('sponsor-page')).toBeInTheDocument()
    expect(screen.queryByTestId('onboarding-terms')).toBeNull()
  })

  it('draws the top row as boards S6a and S7 do: the mark and the name, 学者 with what waits, a green "+ New" (P32a)',
    async () => {
      server({ sponsor: { contactName: 'Sara', company: 'Acme', intro: null, avatar: null, reviewStatus: 'APPROVED',
        approvedAt: '2026-10-14T00:00:00Z', revision: 3 }, waiting: { prizes: 3, conversations: 2 } })
      render(<App />)
      await waitFor(() => expect(window.location.pathname).toBe('/home'))
      // The brand's mark before the words, the role apart from the product's name; the link named in full.
      const wordmark = await screen.findByTestId('wordmark')
      expect(within(wordmark).getByTestId('brand-mark')).toBeInTheDocument()
      expect(wordmark).toHaveTextContent(/^QuizBuks for Sponsors$/)
      expect(screen.getByTestId('shell-brand')).toHaveAccessibleName('QuizBuks for Sponsors')
      expect(wordmark.className).not.toMatch(/serif/)
      // 「学者 5」: the prizes waiting and the unread conversations, in the alert colour; the current area on a chip.
      const count = await screen.findByTestId('menu-scholars-count')
      expect(count).toHaveTextContent('5')
      expect(count).toHaveClass('bg-qb-desk-alert', 'text-qb-desk-alert-foreground', 'rounded-full')
      expect(screen.getByTestId('menu-scholars')).toHaveAccessibleName('Learners 5 waiting on you')
      expect(screen.getByTestId('menu-home')).toHaveClass('bg-secondary', 'font-extrabold')
      expect(screen.getByTestId('menu-quizzes')).toHaveClass('font-medium')
      // "+ New" is the default (green) button, not an ink square; the name a pill with its caret.
      const create = screen.getByTestId('global-create')
      expect(create).toHaveAttribute('data-variant', 'default')
      expect(create.className).not.toMatch(/bg-foreground|rounded-lg/)
      const name = screen.getByTestId('avatar-menu-open')
      expect(name).toHaveClass('rounded-full', 'border', 'border-qb-outline')
      expect(name).toHaveTextContent(/Acme\s*▾/)
    })

  it('draws the name\'s menu as board S6m: who each group is about, one line an entry, the explanation behind ⓘ', async () => {
    server({ sponsor: { contactName: 'Sara', company: 'Acme', intro: null, avatar: null, reviewStatus: 'APPROVED',
      approvedAt: '2026-10-14T00:00:00Z', revision: 3 }, pageHandle: 'acme-tea' })
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/home'))
    const open = await screen.findByTestId('avatar-menu-open')
    expect(open).toHaveTextContent(/Acme\s*▾/)
    await userEvent.click(open)
    const menu = await screen.findByTestId('avatar-menu')
    // Open: the pill is the current one (ink outline, chip colour) and its arrow points up.
    expect(open).toHaveAttribute('data-state', 'open')
    expect(open).toHaveClass('data-[state=open]:border-foreground', 'data-[state=open]:bg-secondary')
    expect(screen.getByTestId('avatar-menu-arrow')).toHaveTextContent('▴')
    // The Sponsor's row: their initial on the deep green (no logo), the name, the public page's handle.
    const sponsorRow = screen.getByTestId('name-menu-sponsor')
    expect(screen.getByTestId('name-menu-sponsor-initial')).toHaveTextContent('A')
    expect(screen.getByTestId('name-menu-sponsor-initial')).toHaveClass('size-10', 'rounded-full', 'bg-qb-desk-avatar')
    expect(screen.getByTestId('name-menu-sponsor-name')).toHaveTextContent(/^Acme$/)
    expect(await screen.findByTestId('name-menu-sponsor-line')).toHaveTextContent(/^@acme-tea$/)
    expect(sponsorRow).toHaveClass('h-14')
    // The person's row: their initial, name and sign-in address; no 「Me」 label, no native title anywhere.
    expect(screen.getByTestId('sponsor-user-initial')).toHaveTextContent('S')
    expect(screen.getByTestId('sponsor-user-name')).toHaveTextContent(/^Sara$/)
    expect(screen.getByTestId('sponsor-user-line')).toHaveTextContent(/^sara@example.com$/)
    expect(menu).not.toHaveTextContent(/\bMe\b/)
    expect(menu.querySelector('[title]')).toBeNull()
    // Neither row is an entry or takes the keyboard; they name the two groups.
    for (const row of [sponsorRow, screen.getByTestId('sponsor-user')]) {
      expect(row).not.toHaveAttribute('tabindex')
      expect(row).not.toHaveAttribute('role', 'menuitem')
    }
    const groups = within(menu).getAllByRole('group')
    expect(groups.map((group) => group.getAttribute('aria-labelledby'))).toEqual([sponsorRow.id,
      screen.getByTestId('sponsor-user').id])
    expect(within(groups[0]!).getAllByRole('menuitem')).toHaveLength(6)
    expect(within(groups[1]!).getAllByRole('menuitem')).toEqual(['Account & security', 'Language & appearance',
      'Sign out'].map((name) => within(groups[1]!).getByRole('menuitem', { name })))
    // Each entry one line, at least 40 px, 15 / 700; the explanation behind an ⓘ (always there), the bubble hidden
    // until the entry is highlighted; 语言与外观 and 退出 an empty place as wide instead.
    const entries: [string, string][] = [
      ['name-menu-page', 'How Learners see you: edit, preview, statistics'],
      ['name-menu-products', 'Products beside your page and your quizzes'],
      ['name-menu-library', 'Videos, articles, pictures, prize cards and texts you reuse'],
      ['name-menu-profile', 'Basic details, company verification, opening reward methods & features'],
      ['name-menu-staff', 'Who may confirm prizes at the counter for you'],
      ['name-menu-mail-server', 'Send invitations from your own server'],
      ['avatar-account', 'Password, passkeys, devices signed in'],
    ]
    for (const [testId, hint] of entries) {
      const entry = screen.getByTestId(testId)
      expect(entry).toHaveClass('min-h-10', 'font-bold', 'text-[0.9375rem]')
      expect(entry).toHaveAccessibleDescription(hint)
      expect(screen.getByTestId(`${testId}-info`)).toHaveClass('size-[18px]', 'rounded-full')
      const tip = screen.getByTestId(`${testId}-tip`)
      expect(tip).toHaveTextContent(hint)
      expect(tip).toHaveClass('hidden', 'group-data-[highlighted]/entry:block', 'right-[calc(100%+20px)]', 'absolute')
    }
    for (const testId of ['avatar-appearance', 'sign-out']) {
      expect(screen.queryByTestId(`${testId}-info`)).toBeNull()
      expect(screen.getByTestId(testId).lastElementChild).toHaveClass('w-[18px]')
    }
    // The keyboard on an entry highlights it, which shows its bubble (the CSS above).
    await userEvent.keyboard('{ArrowDown}')
    await waitFor(() => expect(screen.getByTestId('name-menu-page')).toHaveAttribute('data-highlighted'))
    // The keyboard's ring, not the pointer's: the menu says which moved last.
    expect(menu).toHaveAttribute('data-keyboard')
    expect(screen.getByTestId('name-menu-page')).toHaveClass('group-data-[keyboard]/menu:data-[highlighted]:shadow-[inset_0_0_0_2px_var(--ring)]')
    await expectAccessible(menu)
  })

  it('opens the account and signing out under the name, the help from "?" (F-F3, Q119a)', async () => {
    const { asked } = server({ sponsor: { contactName: 'Sara', company: 'Acme', intro: null, avatar: null,
      reviewStatus: 'APPROVED', approvedAt: '2026-10-14T00:00:00Z', revision: 3 } })
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/home'))
    await userEvent.click(await screen.findByTestId('avatar-menu-open'))
    const menu = await screen.findByTestId('avatar-menu')
    // The name's pages in board S6a's order (v1796630019-7cc7), without the platform's messages (需求方 2026-12-14),
    // then who is signed in and the account's items.
    expect(within(menu).getAllByRole('menuitem').map((item) => item.getAttribute('data-testid'))).toEqual([
      'name-menu-page', 'name-menu-products', 'name-menu-library', 'name-menu-profile',
      'name-menu-staff', 'name-menu-mail-server', 'avatar-account', 'avatar-appearance',
      'sign-out'])
    // S6m: the two groups are named by who they are about; each entry carries its explanation.
    expect(screen.getByTestId('sponsor-user-name')).toHaveTextContent('Sara')
    expect(screen.getByTestId('name-menu-sponsor-name')).toHaveTextContent('Acme')
    expect(screen.getByTestId('name-menu-page')).toHaveAccessibleDescription('How Learners see you: edit, preview, statistics')
    expect(screen.getByTestId('name-menu-profile')).toHaveAccessibleDescription('Basic details, company verification, opening reward methods & features')
    expect(screen.getByTestId('avatar-account')).toHaveAccessibleDescription('Password, passkeys, devices signed in')
    // Without a benefit role, no benefits under the name.
    expect(screen.queryByTestId('name-menu-benefits')).toBeNull()
    await userEvent.click(screen.getByTestId('avatar-account'))
    await waitFor(() => expect(window.location.pathname).toBe('/account'))
    await userEvent.click(screen.getByTestId('avatar-menu-open'))
    await userEvent.click(await screen.findByTestId('avatar-appearance'))
    await waitFor(() => expect(window.location.hash).toBe('#appearance'))
    expect(await screen.findByTestId('account-appearance')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByTestId('avatar-menu')).toBeNull())
    // The section's heading takes the focus in the next frame: wait for it, or on a slow machine it lands after "?"
    // opened and closes the help's window.
    await waitFor(() => expect(document.getElementById('appearance')).toHaveFocus())
    // openAppearance checks again after 120 ms that the heading has the focus: let that pass too, or it takes the focus
    // from the help's window just opened and the window closes.
    await new Promise((resolve) => setTimeout(resolve, 150))
    await waitFor(() => expect(document.getElementById('appearance')).toHaveFocus())
    await userEvent.click(screen.getByTestId('shell-help'))
    await userEvent.click(await screen.findByTestId('help-center'))
    await waitFor(() => expect(window.location.pathname).toBe('/help'))
    await userEvent.click(screen.getByTestId('avatar-menu-open'))
    await userEvent.click(await screen.findByTestId('sign-out'))
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    expect(asked).toContain('/api/auth/logout')
  })

  it('offers the bottom menu of the parameter\'s areas and every area in the drawer on a phone (F-F3, Q119a)', async () => {
    atWidth(390)
    server({ sponsor: { contactName: 'Sara', company: 'Acme', intro: null, avatar: null, reviewStatus: 'APPROVED',
      approvedAt: '2026-10-14T00:00:00Z', revision: 3 } })
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/home'))
    const bar = await screen.findByRole('navigation', { name: 'Main areas' })
    // The parameter is not answered here: the declared value, the home, publications, Takers and money.
    expect(within(bar).getAllByRole('link').map((link) => link.textContent)).toEqual(['Home', 'Publications',
      'Learners', 'Money'])
    expect(within(bar).getByTestId('bottom-bar-home')).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('navigation', { name: 'Areas' })).toBeNull()
    await userEvent.click(screen.getByTestId('shell-drawer-open'))
    const drawer = await screen.findByTestId('shell-drawer')
    expect(within(drawer).getByTestId('drawer-skills')).toBeInTheDocument()
    await userEvent.click(within(drawer).getByTestId('drawer-company-library'))
    await waitFor(() => expect(window.location.pathname).toBe('/company/library'))
    await waitFor(() => expect(screen.queryByTestId('shell-drawer')).toBeNull())
    atWidth(1024)
  })

  it('opens a new quiz from "+ New" on any page (F-F3)', async () => {
    server({ sponsor: { contactName: 'Sara', company: 'Acme', intro: null, avatar: null, reviewStatus: 'APPROVED',
      approvedAt: '2026-10-14T00:00:00Z', revision: 3 } })
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/home'))
    await userEvent.click(await screen.findByTestId('global-create'))
    // Board S6a (S-5): 知识问答 · 发布 · 通知 · 技能 · 成就, each with a line; nothing else (importing a quiz is S8's).
    const create = await screen.findByRole('menu')
    expect(within(create).getAllByRole('menuitem').map((item) => item.getAttribute('data-testid'))).toEqual([
      'global-create-quiz', 'global-create-publication', 'global-create-notice', 'global-create-skill',
      'global-create-achievement'])
    expect(within(create).getByTestId('global-create-notice')).toHaveTextContent(/^Notice/)
    expect(within(create).getByTestId('global-create-skill')).toHaveTextContent('Another map of skills for Learners to light')
    expect(screen.queryByTestId('global-create-import-settings')).toBeNull()
    expect(screen.queryByTestId('global-create-asset')).toBeNull()
    await userEvent.click(screen.getByTestId('global-create-quiz'))
    await waitFor(() => expect(window.location.pathname + window.location.search).toBe('/quizzes?new=1'))
    expect(await screen.findByTestId('new-quiz-dialog')).toBeInTheDocument()
  })

  it('leads an old address to its new place, with its query where it keeps it (F-F3)', async () => {
    server({ sponsor: { contactName: 'Sara', company: 'Acme', intro: null, avatar: null, reviewStatus: 'APPROVED',
      approvedAt: '2026-10-14T00:00:00Z', revision: 3 } })
    window.history.replaceState(null, '', '/transactions?publication=p1')
    render(<App />)
    await waitFor(() => expect(window.location.pathname + window.location.search)
      .toBe('/money/transactions?publication=p1'))
  })

  it('hides the Kudos wallet and its top-ups from a Sponsor who may not pay in Kudos (Q28)', async () => {
    server({ sponsor: { contactName: 'Sara', company: 'Acme', intro: null, avatar: null, reviewStatus: 'APPROVED',
      approvedAt: '2026-10-14T00:00:00Z', revision: 3 }, rewardMethods: 'OFFLINE_REDEEM' })
    window.history.replaceState(null, '', '/wallet')
    render(<App />)
    // The old address leads to the Kudos wallet's page, which does not show: the accounts instead (Q119f).
    await waitFor(() => expect(window.location.pathname).toBe('/money/accounts'))
    await screen.findByTestId('page-tab-accounts')
    expect(screen.getByTestId('page-tab-accounts')).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByTestId('money-card-wallet')).toBeNull()
    expect(screen.getByTestId('page-tab-transactions')).toBeInTheDocument()
    expect(screen.getByTestId('page-tab-bills')).toBeInTheDocument()
  })

  it('is signed out after the entry\'s idle time and told why', async () => {
    // Fake timers from the start (the idle timer is set once the identity is known), running on by themselves.
    vi.useFakeTimers({ shouldAdvanceTime: true })
    server({ sponsor: null, idleTimeoutSeconds: 60 })
    window.history.replaceState(null, '', '/account')
    render(<App />)
    expect(await screen.findByTestId('account')).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(61_000)
    })
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    expect(await screen.findByTestId('idle-locked')).toBeInTheDocument()
  })

  it('offers the deletion of the account only where the entry allows it (Q72)', async () => {
    server({ sponsor: null })
    window.history.replaceState(null, '', '/account')
    const { unmount } = render(<App />)
    expect(await screen.findByTestId('account')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByTestId('account-deletion-section')).toBeNull())
    unmount()

    deletionStatus = { available: true, pending: null, notices: [
      { code: 'qb.publications-end', message: 'Your 2 running publication(s) will end; their records stay.' }] }
    try {
      render(<App />)
      const section = await screen.findByTestId('account-deletion-section')
      expect(section).toHaveTextContent('Delete the account')
    } finally {
      deletionStatus = { available: false, pending: null, notices: [] }
    }
  })

  it('turns the console\'s notifications on and off on the account page', async () => {
    const { posted } = server({ sponsor: { contactName: 'Sara', company: 'Acme', intro: null, avatar: null,
      reviewStatus: 'APPROVED', revision: 3 } })
    window.history.replaceState(null, '', '/account')
    render(<App />)
    // S38: the reminders' row opens the platform's block in a dialog.
    await userEvent.click(await within(await screen.findByTestId('account-mail'))
      .findByTestId('account-mail-reminders-change'))
    const section = await screen.findByTestId('account-mail-reminders-change-dialog')
    await waitFor(() => expect(within(section).getAllByTestId('mail-preference')).toHaveLength(2))
    expect(section).toHaveTextContent('Publications short of funds')
    expect(section).toHaveTextContent('Publication ended')
    expect(screen.getByTestId('account-mail-always-value'))
      .toHaveTextContent('Top-ups, the reviews of your publications, publications stopped')
    expect(within(section).getByTestId('mail-preference-qb.publication.ended')).not.toBeChecked()
    await userEvent.click(within(section).getByTestId('mail-preference-qb.publication.ended'))
    await waitFor(() => expect(posted).toContainEqual({ path: '/api/auth/mail/preferences',
      body: { template: 'qb.publication.ended', subscribed: true } }))
  })

  it('changes the mail\'s language with the pages\', without asking: one language (the requester, 2026-12-13)', async () => {
    const { posted } = server({ sponsor: { contactName: 'Sara', company: 'Acme', intro: null, avatar: null,
      reviewStatus: 'APPROVED', revision: 3 } })
    window.history.replaceState(null, '', '/account')
    render(<App />)
    await userEvent.click(await screen.findByTestId('account-page-language-change'))
    await userEvent.click(await screen.findByTestId('language-switch'))
    await userEvent.click(await screen.findByRole('option', { name: '日本語' }))
    await waitFor(() => expect(posted).toContainEqual({ path: '/api/auth/account/locale', body: { locale: 'ja' } }))
    expect(screen.queryByRole('button', { name: 'メールにも使う' })).toBeNull()
  })

  it('is sent home from the sign-up and password reset pages', async () => {
    server({ sponsor: { contactName: 'Sara', company: 'Acme', intro: null, avatar: null, reviewStatus: 'APPROVED',
      revision: 3 } })
    window.history.replaceState(null, '', '/password-reset')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/home'))
  })

  it('has every field\'s refusal described on the field', async () => {
    server({ sponsor: null, applied: { status: 400, body: { violations: [
      { field: 'displayName', ruleCode: 'QB_PROFILE_NAME_BLANK', message: 'Enter a name.' },
      { field: 'company', ruleCode: 'QB_SPONSOR_COMPANY_BLANK', message: 'Enter the company.' },
      { field: 'intro', ruleCode: 'X', message: 'Too long.' },
      { field: 'avatar', ruleCode: 'QB_FILE_NOT_OWN', message: 'Upload your own image.' },
    ] } } })
    window.history.replaceState(null, '', '/company/basics')
    render(<App />)
    await userEvent.click(await screen.findByTestId('onboarding-submit'))
    await screen.findByText('Enter a name.')
    expect(screen.getByTestId('onboarding-name')).toHaveAccessibleDescription('Enter a name.')
    expect(screen.getByTestId('onboarding-company')).toHaveAccessibleDescription('Enter the company.')
    expect(screen.getByTestId('onboarding-intro')).toHaveAccessibleDescription(/Markdown.*Too long\./)
    expect(screen.getByTestId('onboarding-avatar')).toHaveAccessibleDescription(/Upload your own image\./)
    for (const id of ['onboarding-name', 'onboarding-company', 'onboarding-intro', 'onboarding-avatar']) {
      expect(screen.getByTestId(id)).toHaveAttribute('aria-invalid', 'true')
    }
  })
})
