import { addMessages, ApiError, AuthProvider, configureClient, i18n, keepResetAddress, listenForSessionHandoff, runProcess,
  sessionFetch, session, takeResetAddress } from '@jabiz/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppearanceProvider } from '../components/appearance'
import { expectAccessible } from '@jabiz/ui/testing'
import {
  AUTH_NAMESPACE,
  AuthFrame,
  ChangePasswordForm,
  MailLinkPage,
  PasswordResetRequest,
  OfflineBanner,
  OidcButtons,
  OidcCallback,
  PwaUpdatePrompt,
  SignInForm,
  SignUpForm,
  StepUpProvider,
  VerifyEmailBanner,
} from './index'

vi.mock('qrcode', () => ({ default: { toCanvas: vi.fn(async () => undefined) } }))

type Answer = { status: number; body?: unknown }

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  })
}

function problem(status: number, ruleCode: string, field?: string): Answer {
  return { status, body: { status, violations: [{ field: field ?? null, ruleCode, message: `${ruleCode} message` }] } }
}

/** What the entries offer besides self-registration (an entry's offers are read once per page and name). */
let entryOffers: Record<string, unknown> = {}

/** Answers posts as given, by path; the entry offers self-registration. Returns the posts made. */
function server(answers: Record<string, Answer | Answer[]> = {}) {
  const posts: { path: string; body: unknown; headers: Headers }[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)
    const path = new URL(request.url).pathname
    if (request.method === 'GET' && path.startsWith('/api/auth/entries/')) {
      return json(200, { name: path.split('/').pop(), selfRegistration: true, appPath: '/portal/', ...entryOffers })
    }
    if (request.method === 'GET' && path === '/api/auth/oidc/providers') return json(200, [])
    const text = await request.text()
    posts.push({ path, body: text ? JSON.parse(text) : undefined, headers: request.headers })
    const planned = answers[path]
    const answer = Array.isArray(planned) ? planned.shift() : planned
    if (!answer) return json(500, {})
    return answer.body === undefined
      ? new Response(null, { status: answer.status, headers: { 'Content-Length': '0' } })
      : json(answer.status, answer.body)
  }))
  return posts
}

const user = () => userEvent.setup()

beforeEach(async () => {
  configureClient({ entry: 'portal' })
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  configureClient({ entry: 'admin' })
  window.history.replaceState(null, '', '/')
  window.sessionStorage.removeItem('jabiz.session.portal.oidcPurpose')
  entryOffers = {}
  vi.unstubAllGlobals()
})

describe('AuthFrame', () => {
  it('names the application in the heading and offers language and appearance', async () => {
    render(
      <AppearanceProvider>
        <AuthFrame brand="Quizbuks" title="Sign in">
          <p>content</p>
        </AuthFrame>
      </AppearanceProvider>,
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Quizbuks')
    expect(screen.getByRole('combobox', { name: 'Language' })).toBeInTheDocument()
    expect(screen.getByTestId('appearance-switch')).toBeInTheDocument()
    await expectAccessible()
  })

  it('lets an application change single texts', async () => {
    addMessages(AUTH_NAMESPACE, { en: { common: { language: 'Sprache' } } })
    render(<AuthFrame brand="x" title="y">z</AuthFrame>)
    expect(screen.getByRole('combobox', { name: 'Sprache' })).toBeInTheDocument()
    addMessages(AUTH_NAMESPACE, { en: { common: { language: 'Language' } } })
  })

  it('speaks every platform language', async () => {
    await act(() => i18n.changeLanguage('ja'))
    render(<AuthFrame brand="x" title="y">z</AuthFrame>)
    expect(screen.getByRole('combobox', { name: '言語' })).toBeInTheDocument()
  })
})

describe('SignInForm', () => {
  const signIn = vi.fn()
  const verify = vi.fn()
  beforeEach(() => {
    signIn.mockReset()
    verify.mockReset()
  })

  function form(props: Partial<Parameters<typeof SignInForm>[0]> = {}) {
    return render(
      <SignInForm brand="Portal" returnTo="/portal/orders" auth={{ signIn, verify }} providers={[]} {...props} />,
    )
  }

  it('signs in from the keyboard and hands over the page to return to', async () => {
    server()
    signIn.mockResolvedValue({ status: 'SIGNED_IN' })
    const onSignedIn = vi.fn()
    form({ onSignedIn, passwordResetPath: '/portal/auth/password-reset', signUpPath: '/portal/sign-up' })
    await user().type(screen.getByRole('textbox', { name: 'User name' }), 'ann@example.com')
    await user().type(screen.getByLabelText('Password'), 'secret{Enter}')
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/portal/orders'))
    expect(signIn).toHaveBeenCalledWith('ann@example.com', 'secret')
    // Plain links without a router: the browser follows them.
    expect(screen.getByRole('link', { name: 'Forgot your password?' })).toHaveAttribute('href', '/portal/auth/password-reset')
    expect(await screen.findByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/portal/sign-up')
    await expectAccessible()
  })

  it('goes through the navigation it is given', async () => {
    server()
    const onNavigate = vi.fn()
    form({ passwordResetPath: '/auth/password-reset', onNavigate, hrefOf: (path) => `/admin${path}` })
    const link = screen.getByRole('link', { name: 'Forgot your password?' })
    expect(link).toHaveAttribute('href', '/admin/auth/password-reset')
    await user().click(link)
    expect(onNavigate).toHaveBeenCalledWith('/auth/password-reset')
  })

  it('offers a new link when the entry requires a verified address', async () => {
    const posts = server({ '/api/auth/verify-email/resend': { status: 202 } })
    signIn.mockRejectedValue(new ApiError(403, problem(403, 'EMAIL_NOT_VERIFIED').body as Record<string, unknown>))
    form()
    await user().type(screen.getByRole('textbox', { name: 'User name' }), 'ann@example.com')
    await user().type(screen.getByLabelText('Password'), 'secret{Enter}')
    expect(await screen.findByTestId('login-email-not-verified')).toBeInTheDocument()
    expect(screen.queryByTestId('login-error')).toBeNull()
    await expectAccessible()
    await user().click(screen.getByRole('button', { name: 'Send a new link' }))
    await waitFor(() => expect(screen.getByTestId('resend-state')).toHaveTextContent('If the address'))
    expect(posts).toEqual([
      expect.objectContaining({ path: '/api/auth/verify-email/resend', body: { email: 'ann@example.com', entry: 'portal' } }),
    ])
  })

  it("gives only a general text when the application's rules refuse", async () => {
    server()
    signIn.mockRejectedValue(new ApiError(403, problem(403, 'SIGN_IN_REFUSED').body as Record<string, unknown>))
    form()
    await user().type(screen.getByRole('textbox', { name: 'User name' }), 'amy')
    await user().type(screen.getByLabelText('Password'), 'secret{Enter}')
    expect(await screen.findByTestId('login-error')).toHaveTextContent('You cannot sign in here at the moment.')
    expect(screen.queryByText('SIGN_IN_REFUSED message')).toBeNull()
  })

  it('asks for the second factor and verifies it', async () => {
    server()
    signIn.mockResolvedValue({ status: 'MFA_REQUIRED', challenge: 'ch' })
    verify.mockResolvedValue(undefined)
    const onSignedIn = vi.fn()
    form({ onSignedIn })
    await user().type(screen.getByRole('textbox', { name: 'User name' }), 'amy')
    await user().type(screen.getByLabelText('Password'), 'secret{Enter}')
    const code = await screen.findByRole('textbox', { name: 'Code' })
    expect(code).toHaveFocus()
    await expectAccessible()
    await user().type(code, ' 123456 {Enter}')
    await waitFor(() => expect(verify).toHaveBeenCalledWith('ch', '123456'))
    expect(onSignedIn).toHaveBeenCalledWith('/portal/orders')
  })

  it('leads only to paths of this site after signing in, by password or provider', async () => {
    server()
    signIn.mockResolvedValue({ status: 'SIGNED_IN' })
    const onNavigate = vi.fn()
    const startProvider = vi.fn(async () => undefined)
    render(
      <SignInForm brand="Portal" returnTo={'/\t/evil.com'} auth={{ signIn, verify }} onNavigate={onNavigate}
        startProvider={startProvider} providers={[{ id: 'corp', label: 'Corp' }]} />,
    )
    await user().click(screen.getByTestId('oidc-corp'))
    expect(startProvider).toHaveBeenCalledWith('corp', '/')
    await user().type(screen.getByRole('textbox', { name: 'User name' }), 'amy')
    await user().type(screen.getByLabelText('Password'), 'secret{Enter}')
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('/'))
  })

  it('offers the identity providers it loads', async () => {
    server()
    vi.stubGlobal('fetch', vi.fn(async () => json(200, [{ id: 'corp', label: 'Corporate directory' }])))
    const startProvider = vi.fn(async () => undefined)
    render(<SignInForm brand="Portal" returnTo="/portal/" auth={{ signIn, verify }} startProvider={startProvider} />)
    await user().click(await screen.findByTestId('oidc-corp'))
    expect(startProvider).toHaveBeenCalledWith('corp', '/portal/')
  })

  it('offers a mailed link above the password where the entry offers one, and asks for the address (phase 17m)', async () => {
    // An entry of its own: what an entry offers is read once per page.
    configureClient({ entry: 'mailed' })
    entryOffers = { emailLink: true }
    try {
      const posts = server({ '/api/auth/email-link': { status: 202 } })
      signIn.mockResolvedValue({ status: 'SIGNED_IN' })
      const onSignedIn = vi.fn()
      form({ emailLink: true, userNameLabel: 'email', onSignedIn, hrefOf: (path) => `/app${path}` })
      const mailed = await screen.findByTestId('email-link-form')
      // The link comes first, then the password under "or sign in with your password".
      const or = screen.getByTestId('login-or-password')
      const name = screen.getByTestId('login-user-name')
      expect(mailed.compareDocumentPosition(or) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(or.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(or).toHaveTextContent('or sign in with your password')
      // Two address fields: each sits in a group named for its way of signing in.
      expect(screen.getByRole('group', { name: 'Sign in by a link in your mail' })).toContainElement(
        screen.getByTestId('email-link-email'))
      expect(screen.getByRole('form', { name: 'Sign in with your password' })).toContainElement(name)
      // The name field asks for the address, and says so when empty.
      expect(name).toHaveAttribute('placeholder', 'E-mail address')
      expect(name).toHaveAttribute('inputmode', 'email')
      await user().click(screen.getByRole('button', { name: 'Sign in' }))
      expect(await screen.findByText('Enter your e-mail address.')).toBeInTheDocument()
      await expectAccessible()
      // The link leads back to the page to return to, at the frontend's address.
      await user().type(screen.getByTestId('email-link-email'), 'ann@example.com')
      await user().click(screen.getByRole('button', { name: 'Send me a link' }))
      await screen.findByTestId('email-link-sent')
      expect(posts.find((post) => post.path === '/api/auth/email-link')?.body)
        .toMatchObject({ entry: 'mailed', email: 'ann@example.com', to: '/app/portal/orders' })
      // The password still signs in, with the address as the name.
      await user().type(name, 'ann@example.com')
      await user().type(screen.getByLabelText('Password'), 'secret{Enter}')
      await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/portal/orders'))
      expect(signIn).toHaveBeenCalledWith('ann@example.com', 'secret')
    } finally {
      entryOffers = {}
    }
  })

  it('offers no mailed link where the entry does not, nor unless asked', async () => {
    configureClient({ entry: 'unmailed' })
    server()
    form({ emailLink: true, signUpPath: '/portal/sign-up' })
    // The entry was read (the sign-up link shows) and offers no link by mail.
    expect(await screen.findByRole('link', { name: 'Create an account' })).toBeInTheDocument()
    expect(screen.queryByTestId('email-link-form')).toBeNull()
    expect(screen.queryByTestId('login-or-password')).toBeNull()
    expect(screen.getByTestId('login-user-name')).toHaveAttribute('placeholder', 'User name')
  })
})

describe('SignUpForm', () => {
  it('offers the identity providers in its card under "Other ways to sign up", with its small print (phase 17u)',
    async () => {
      server()
      const start = vi.fn(async () => undefined)
      render(
        <SignUpForm brand="Portal" signInPath="/portal/login" note={<span>By signing up you accept the terms.</span>}
          oidc={{ returnTo: '/portal/', layout: 'icons', start, providers: [{ id: 'google', label: 'Google',
            kind: 'google' }] }} />,
      )
      const card = screen.getByTestId('sign-up')
      expect(card).toContainElement(screen.getByTestId('oidc-icons'))
      expect(screen.getByTestId('oidc-icons')).toHaveTextContent('Other ways to sign up')
      expect(card).toContainElement(screen.getByTestId('sign-up-note'))
      expect(screen.getByTestId('sign-up-note')).toHaveTextContent('By signing up you accept the terms.')
      await expectAccessible()
      await user().click(screen.getByTestId('oidc-google'))
      expect(start).toHaveBeenCalledWith('google', '/portal/')
      // A start the server refuses is said in the card.
      start.mockRejectedValueOnce(new Error('offline'))
      await user().click(screen.getByTestId('oidc-google'))
      expect(await screen.findByTestId('sign-up-error')).toHaveTextContent('Something went wrong')
    })

  it('offers no identity provider unless asked to', async () => {
    server()
    render(<SignUpForm brand="Portal" />)
    expect(screen.queryByTestId('oidc-icons')).toBeNull()
    expect(screen.queryByText('Other ways to sign up')).toBeNull()
  })

  it('registers at the entry and then says to look in the mailbox, with a new mail on request', async () => {
    const posts = server({ '/api/auth/register': { status: 202 }, '/api/auth/verify-email/resend': { status: 202 } })
    const onSubmitted = vi.fn()
    render(
      <SignUpForm
        brand="Portal"
        signInPath="/portal/login"
        onSubmitted={onSubmitted}
        extra={(f) => (
          <label className="flex gap-2 text-sm">
            <input type="checkbox" {...f.register('terms', { validate: (v) => v === true || 'Accept the terms.' })} />
            I accept the terms
          </label>
        )}
      />,
    )
    await expectAccessible()
    await user().type(screen.getByRole('textbox', { name: 'E-mail address' }), ' ann@example.com ')
    await user().type(screen.getByRole('textbox', { name: 'Your name' }), 'Ann')
    await user().type(screen.getByLabelText('New password'), 'correct horse')
    await user().type(screen.getByLabelText('Repeat the new password'), 'correct horse')
    await user().click(screen.getByRole('button', { name: 'Create the account' }))
    // The application's own field stops it.
    expect(posts).toEqual([])
    await user().click(screen.getByRole('checkbox', { name: 'I accept the terms' }))
    await user().click(screen.getByRole('button', { name: 'Create the account' }))

    await waitFor(() => expect(screen.getByTestId('sign-up-state')).toHaveTextContent('ann@example.com'))
    expect(posts[0]).toEqual(expect.objectContaining({
      path: '/api/auth/register',
      body: { email: 'ann@example.com', password: 'correct horse', displayName: 'Ann', locale: 'en', entry: 'portal' },
    }))
    expect(onSubmitted).toHaveBeenCalledWith(expect.objectContaining({ email: 'ann@example.com', terms: true }))
    expect(onSubmitted.mock.calls[0][0]).not.toHaveProperty('password')
    await expectAccessible()

    // Not offered at once (a second mail used to void the first link): behind "didn't get the mail?".
    expect(screen.queryByRole('button', { name: 'Send a new link' })).toBeNull()
    await user().click(screen.getByRole('button', { name: 'Didn’t get the mail?' }))
    await user().click(screen.getByRole('button', { name: 'Send a new link' }))
    await waitFor(() => expect(screen.getByTestId('resend-state')).toBeInTheDocument())
    expect(posts[1]).toEqual(expect.objectContaining({ body: { email: 'ann@example.com', entry: 'portal' } }))
  })

  it('signs the registrant in after signing up when asked, the mailbox card staying (D89)', async () => {
    const posts = server({
      '/api/auth/register': { status: 202 },
      '/api/auth/login': { status: 200, body: { status: 'SIGNED_IN', accessToken: 'a1', refreshToken: 'r1' } },
    })
    render(<QueryClientProvider client={new QueryClient()}><AuthProvider>
      <SignUpForm brand="Portal" signInAfter sentActions="buttons" /></AuthProvider></QueryClientProvider>)
    await user().type(screen.getByRole('textbox', { name: 'E-mail address' }), 'ann@example.com')
    await user().type(screen.getByLabelText('New password'), 'correct horse battery')
    await user().type(screen.getByLabelText('Repeat the new password'), 'correct horse battery')
    await user().click(screen.getByRole('button', { name: 'Create the account' }))
    await waitFor(() => expect(session.refreshToken()).toBe('r1'))
    expect(screen.getByTestId('sign-up-sent')).toBeInTheDocument()
    expect(posts.find((p) => p.path === '/api/auth/login')?.body)
      .toMatchObject({ userName: 'ann@example.com', password: 'correct horse battery', entry: 'portal' })
  })

  it('stays signed out, saying nothing, when that sign-in is refused (an address in use)', async () => {
    const posts = server({
      '/api/auth/register': { status: 202 },
      '/api/auth/login': problem(401, 'LOGIN_FAILED'),
    })
    render(<QueryClientProvider client={new QueryClient()}><AuthProvider>
      <SignUpForm brand="Portal" signInAfter sentActions="buttons" /></AuthProvider></QueryClientProvider>)
    await user().type(screen.getByRole('textbox', { name: 'E-mail address' }), 'taken@example.com')
    await user().type(screen.getByLabelText('New password'), 'correct horse battery')
    await user().type(screen.getByLabelText('Repeat the new password'), 'correct horse battery')
    await user().click(screen.getByRole('button', { name: 'Create the account' }))
    await waitFor(() => expect(posts.map((p) => p.path)).toContain('/api/auth/login'))
    expect(await screen.findByTestId('sign-up-sent')).toBeInTheDocument()
    expect(session.refreshToken()).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('does not sign in after signing up unless asked', async () => {
    const posts = server({ '/api/auth/register': { status: 202 } })
    render(<QueryClientProvider client={new QueryClient()}><AuthProvider>
      <SignUpForm brand="Portal" /></AuthProvider></QueryClientProvider>)
    await user().type(screen.getByRole('textbox', { name: 'E-mail address' }), 'ann@example.com')
    await user().type(screen.getByLabelText('New password'), 'correct horse battery')
    await user().type(screen.getByLabelText('Repeat the new password'), 'correct horse battery')
    await user().click(screen.getByRole('button', { name: 'Create the account' }))
    expect(await screen.findByTestId('sign-up-sent')).toBeInTheDocument()
    expect(posts.map((p) => p.path)).toEqual(['/api/auth/register'])
  })

  it('checks the repeated password and shows the rules of the server under it', async () => {
    const posts = server({ '/api/auth/register': problem(400, 'PASSWORD_TOO_SHORT', 'password') })
    render(<SignUpForm brand="Portal" />)
    await user().type(screen.getByRole('textbox', { name: 'E-mail address' }), 'ann@example.com')
    await user().type(screen.getByLabelText('New password'), 'short')
    await user().type(screen.getByLabelText('Repeat the new password'), 'other')
    await user().click(screen.getByRole('button', { name: 'Create the account' }))
    expect(await screen.findByText('The passwords do not match.')).toBeInTheDocument()
    expect(posts).toEqual([])
    await user().clear(screen.getByLabelText('Repeat the new password'))
    await user().type(screen.getByLabelText('Repeat the new password'), 'short')
    await user().click(screen.getByRole('button', { name: 'Create the account' }))
    expect(await screen.findByText('PASSWORD_TOO_SHORT message')).toBeInTheDocument()
    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription('PASSWORD_TOO_SHORT message')
  })
})

/** The page checks the link on opening and asks the tabs of this browser (decision D89) before its button works. */
async function startVerifying() {
  await waitFor(() => expect(screen.getByTestId('verify-start')).toBeEnabled(), { timeout: 4000 })
  await user().click(screen.getByTestId('verify-start'))
}

describe('MailLinkPage', () => {
  it("finds its page in the address, without a router, and keeps the token out of the address bar", async () => {
    window.history.replaceState(null, '', '/portal/auth/verify-email?entry=portal&token=t1')
    const posts = server({
      '/api/auth/verify-email/check': { status: 200, body: { passwordRequired: false } },
      '/api/auth/verify-email': { status: 204 },
    })
    render(<MailLinkPage brand="Portal" />)
    expect(window.location.search).toBe('?entry=portal')
    expect(document.querySelector('meta[name="referrer"]')?.getAttribute('content')).toBe('no-referrer')
    await startVerifying()
    await waitFor(() => expect(screen.getByTestId('verify-state')).toHaveTextContent('is verified'))
    // Checked on opening (nothing used), checked again and used on the click.
    expect(posts.map((p) => p.body)).toEqual([{ token: 't1' }, { token: 't1' }, { token: 't1' }])
    await waitFor(() => expect(screen.getByTestId('auth-continue')).toHaveAttribute('href', '/portal/'))
    await expectAccessible()
  })

  it('takes the session of the registrant\'s own tab of this browser, then verifies in it, without a click (D89)',
    async () => {
      window.history.replaceState(null, '', '/portal/auth/verify-email?entry=portal&token=t-own')
      const posts = server({
        '/api/auth/verify-email/check': { status: 200, body: { passwordRequired: true, ownSession: false } },
        '/api/auth/refresh': { status: 200, body: { accessToken: 'access-moved', refreshToken: 'refresh-next' } },
        '/api/auth/account/verify-email/check': { status: 200, body: { passwordRequired: false, ownSession: true } },
        '/api/auth/account/verify-email/confirm': { status: 204 },
      })
      // The registrant's signed-in tab, on the real channel of the entry: its server answers for the proof.
      const proofs: Array<{ proof: string; binding: string }> = []
      const used: string[] = []
      const stop = listenForSessionHandoff({
        open: () => new BroadcastChannel('jabiz.session.portal.handoff'),
        signedIn: () => true,
        checkOwn: async (proof, binding) => {
          proofs.push({ proof, binding })
          return true
        },
        confirmOwn: async (token) => {
          used.push(token)
        },
        takeRefresh: async () => 'refresh-moved',
        restore: () => {},
        adopt: async () => false,
        ownToken: async () => false,
        discard: () => {},
      })
      try {
        render(<MailLinkPage brand="Portal" />)
        await waitFor(() => expect(screen.getByTestId('verify-state')).toHaveTextContent('is verified'),
          { timeout: 4000 })
        // The other tab saw a proof, never the link's token, and did not use the link.
        expect(used).toEqual([])
        expect(proofs).toHaveLength(1)
        expect(JSON.stringify(proofs)).not.toContain('t-own')
        expect(screen.queryByTestId('verify-password-hint')).toBeNull()
        expect(screen.queryByTestId('verify-start')).toBeNull()
        // Signed in here with the moved token, refreshed once, and the link used in that session, never anonymously.
        expect(posts.find((p) => p.path === '/api/auth/refresh')?.body).toMatchObject({ refreshToken: 'refresh-moved' })
        const confirm = posts.find((p) => p.path === '/api/auth/account/verify-email/confirm')
        expect(confirm?.body).toEqual({ token: 't-own' })
        expect(confirm?.headers.get('Authorization')).toBe('Bearer access-moved')
        expect(session.refreshToken()).toBe('refresh-next')
        expect(session.accessToken()).toBe('access-moved')
        expect(posts.map((p) => p.path)).not.toContain('/api/auth/verify-email')
      } finally {
        stop()
      }
    })

  it('says at once that a used link is no good, before any click (QuizBuks board S2 ⑥)', async () => {
    window.history.replaceState(null, '', '/portal/auth/verify-email?entry=portal&token=t-used')
    server({ '/api/auth/verify-email/check': problem(422, 'TOKEN_INVALID') })
    render(<MailLinkPage brand="Portal" signInPath="/login" invalidLink="signIn" />)
    expect(await screen.findByTestId('invalid-link-back')).toHaveAttribute('href', '/login')
    expect(screen.queryByTestId('verify-start')).toBeNull()
  })

  it("verifies in the account's own session when signed in, so an account without a password is kept", async () => {
    session.store('access', 'refresh')
    window.history.replaceState(null, '', '/portal/auth/verify-email?entry=portal&token=t2')
    const posts = server({
      '/api/auth/account/verify-email/check': { status: 200, body: { passwordRequired: false } },
      '/api/auth/account/verify-email/confirm': { status: 204 },
    })
    render(<MailLinkPage brand="Portal" />)
    await startVerifying()
    await waitFor(() => expect(screen.getByTestId('verify-state')).toHaveTextContent('is verified'))
    expect(posts.map((p) => p.path)).toEqual(['/api/auth/account/verify-email/check',
      '/api/auth/account/verify-email/check', '/api/auth/account/verify-email/confirm'])
    expect(posts[0].headers.get('Authorization')).toBe('Bearer access')
  })

  it('asks anonymously when the session is no longer taken, and says how to keep an account without a password', async () => {
    session.store('stale', 'refresh')
    window.history.replaceState(null, '', '/portal/auth/verify-email?entry=portal&token=t3')
    const posts = server({
      '/api/auth/refresh': { status: 401, body: { status: 401 } },
      '/api/auth/account/verify-email/check': { status: 401, body: { status: 401 } },
      '/api/auth/verify-email/check': { status: 200, body: { passwordRequired: true } },
    })
    render(<MailLinkPage brand="Portal" />)
    await startVerifying()
    expect(await screen.findByTestId('verify-session-hint')).toHaveTextContent('Open this link in the browser')
    expect(posts.map((p) => p.path)).toContain('/api/auth/verify-email/check')
    await expectAccessible()
  })

  it('asks for the link to reset a password without a token, leading back to the entry', async () => {
    window.history.replaceState(null, '', '/portal/auth/password-reset?entry=portal')
    const posts = server({ '/api/auth/password-reset/request': { status: 202 } })
    render(<MailLinkPage brand="Portal" />)
    await waitFor(() => expect(screen.getByRole('link', { name: 'I remember it, back to sign in' }))
      .toHaveAttribute('href', '/portal/'))
    expect(screen.getByTestId('reset-below')).toHaveTextContent('Set your first one here too.')
    await expectAccessible()
    await user().type(screen.getByRole('textbox', { name: 'E-mail address' }), 'bob@example.com{Enter}')
    await waitFor(() => expect(screen.getByTestId('reset-address')).toHaveTextContent('bob@example.com'))
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Open the reset link in your mail')
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/portal/')
    expect(posts[0].body).toEqual({ email: 'bob@example.com', entry: 'portal' })
    await expectAccessible()
  })

  it('leads from a link that is no good to asking for a new one on the same page', async () => {
    window.history.replaceState(null, '', '/portal/auth/password-reset?entry=portal&token=old')
    server({ '/api/auth/password-reset/check': problem(422, 'TOKEN_INVALID') })
    render(<MailLinkPage brand="Portal" />)
    await waitFor(() => expect(screen.getByTestId('reset-state')).toHaveTextContent('invalid'))
    expect(screen.queryByLabelText('New password')).toBeNull()
    expect(screen.getByRole('link', { name: 'Send the link' })).toHaveAttribute('href', '/portal/auth/password-reset?entry=portal')
  })

  it("accepts an invitation from the address and leads to the entry's sign-in", async () => {
    window.history.replaceState(null, '', '/portal/auth/invitation?entry=portal&token=inv')
    const posts = server({ '/api/auth/invitation/confirm': { status: 204 } })
    render(<MailLinkPage brand="Portal" />)
    expect(window.location.search).toBe('?entry=portal')
    await expectAccessible()
    await user().type(screen.getByLabelText('New password'), 'brand new horse')
    await user().type(screen.getByLabelText('Repeat the new password'), 'brand new horse{Enter}')
    await waitFor(() => expect(screen.getByTestId('invitation-state')).toHaveTextContent('Your password is set'))
    expect(posts.map((p) => [p.path, p.body])).toEqual([['/api/auth/invitation/confirm',
      { token: 'inv', password: 'brand new horse' }]])
    await waitFor(() => expect(screen.getByTestId('auth-continue')).toHaveAttribute('href', '/portal/'))
  })

  it('says an invitation without a token is no good, without sending anything', async () => {
    window.history.replaceState(null, '', '/portal/auth/invitation?entry=portal')
    const posts = server()
    render(<MailLinkPage brand="Portal" />)
    expect(screen.getByTestId('invitation-state')).toHaveTextContent('no longer valid')
    expect(posts).toEqual([])
    await expectAccessible()
  })

  it('says so for a page it does not know', () => {
    window.history.replaceState(null, '', '/portal/auth/elsewhere?token=x')
    server()
    render(<MailLinkPage brand="Portal" />)
    expect(screen.getByTestId('mail-link-unknown')).toBeInTheDocument()
  })
})

describe('StepUpProvider', () => {
  it('repeats the request with the same idempotency key after the second factor', async () => {
    session.store('old', 'refresh')
    const keys: (string | null)[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: Request) => {
      const path = new URL(input.url).pathname
      if (path === '/api/auth/step-up') return json(200, { accessToken: 'stepped' })
      keys.push(input.headers.get('Idempotency-Key'))
      return input.headers.get('Authorization') === 'Bearer stepped'
        ? json(200, { output: { done: true } })
        : json(403, { violations: [{ ruleCode: 'MFA_REQUIRED' }] })
    }))
    render(<StepUpProvider securityPath="/portal/security"><div /></StepUpProvider>)
    const result = runProcess('ORDER_PLACE', { qty: 1 }, { idempotencyKey: 'k-1' })
    const dialog = await screen.findByRole('dialog', { name: 'Confirm with your authenticator' })
    await expectAccessible()
    await user().type(screen.getByTestId('step-up-code'), '123456{Enter}')
    expect(await result).toEqual({ done: true })
    expect(keys).toEqual(['k-1', 'k-1'])
    expect(dialog).not.toBeInTheDocument()
  })

  it('points users without two-step verification to where it is set up', async () => {
    session.store('old', 'refresh')
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      return url.endsWith('/api/auth/step-up')
        ? json(422, { violations: [{ ruleCode: 'MFA_NOT_ENROLLED', message: 'Set up first.' }] })
        : json(403, { violations: [{ ruleCode: 'MFA_REQUIRED' }] })
    }))
    const onNavigate = vi.fn()
    render(<StepUpProvider securityPath="/security" onNavigate={onNavigate}><div /></StepUpProvider>)
    const response = sessionFetch('/api/x', { method: 'POST' })
    await user().type(await screen.findByTestId('step-up-code'), '123456{Enter}')
    await user().click(await screen.findByRole('link', { name: 'Security' }))
    expect(onNavigate).toHaveBeenCalledWith('/security')
    expect((await response).status).toBe(403)
  })
})

describe('OidcCallback', () => {
  it('hands state and code over once and goes where the sign-in started', async () => {
    window.history.replaceState(null, '', '/portal/login/oidc?state=s1&code=c1')
    window.sessionStorage.setItem('jabiz.session.portal.oidcBinder', 'b1')
    window.sessionStorage.setItem('jabiz.session.portal.oidcReturnTo', '/portal/orders')
    const signInWithProvider = vi.fn(async () => ({ status: 'SIGNED_IN' as const }))
    const onSignedIn = vi.fn()
    render(
      <OidcCallback fallbackPath="/portal/" auth={{ signInWithProvider }} onSignedIn={onSignedIn} onSecondStep={vi.fn()} onBack={vi.fn()} />,
    )
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/portal/orders'))
    expect(signInWithProvider).toHaveBeenCalledExactlyOnceWith('s1', 'c1', 'b1')
  })

  it('names a provider of a known kind by its brand, not by its button\'s words (17zz50, QuizBuks boards ㉟k ㉟l)', async () => {
    window.history.replaceState(null, '', '/portal/login/oidc?error=access_denied')
    const { unmount } = render(<OidcCallback fallbackPath="/portal/" auth={{ signInWithProvider: vi.fn() }}
      onSignedIn={vi.fn()} onSecondStep={vi.fn()} onBack={vi.fn()} pendingProvider={() => 'g'}
      providers={[{ id: 'g', label: 'Continue with Google', kind: 'google' }]} />)
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Could not sign in with Google')
    expect(screen.getByTestId('oidc-error')).not.toHaveTextContent('Continue with')
    unmount()
    // Another kind keeps its label.
    render(<OidcCallback fallbackPath="/portal/" auth={{ signInWithProvider: vi.fn() }}
      onSignedIn={vi.fn()} onSecondStep={vi.fn()} onBack={vi.fn()} pendingProvider={() => 'corp'}
      providers={[{ id: 'corp', label: 'Corp SSO', kind: 'generic' }]} />)
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Could not sign in with Corp SSO')
  })

  it('shows three grey lines while signing in, no spinner (17zz50, QuizBuks board ㉟e)', async () => {
    window.history.replaceState(null, '', '/portal/login/oidc?state=s9&code=c9')
    window.sessionStorage.setItem('jabiz.session.portal.oidcBinder', 'b9')
    render(<OidcCallback fallbackPath="/portal/" auth={{ signInWithProvider: () => new Promise(() => undefined) }}
      onSignedIn={vi.fn()} onSecondStep={vi.fn()} onBack={vi.fn()} />)
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Signing in…')
    const busy = screen.getByTestId('oidc-busy')
    expect(busy.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(3)
    expect(busy.querySelector('svg')).toBeNull()
  })

  it("names the provider, says it may have been cancelled there, and tries it again (decision D86)", async () => {
    window.history.replaceState(null, '', '/portal/login/oidc?error=access_denied&error_description=Nope')
    const onBack = vi.fn()
    const start = vi.fn(async () => undefined)
    render(<OidcCallback fallbackPath="/portal/" auth={{ signInWithProvider: vi.fn() }} onSignedIn={vi.fn()}
      onSecondStep={vi.fn()} onBack={onBack} pendingProvider={() => 'google'} start={start}
      providers={[{ id: 'google', label: 'Google', kind: 'google' }]} />)
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Could not sign in with Google')
    // The fixed reason, never the provider's own words.
    expect(screen.getByTestId('oidc-error')).toHaveTextContent('You may have cancelled at Google, or it took too long.')
    expect(screen.getByTestId('oidc-error')).not.toHaveTextContent('Nope')
    await expectAccessible()
    await user().click(screen.getByTestId('oidc-retry'))
    expect(start).toHaveBeenCalledWith('google', '/portal/')
    await user().click(screen.getByRole('button', { name: 'Sign in with e-mail' }))
    expect(onBack).toHaveBeenCalled()
  })

  it('says the same when the person cancelled at Apple, instead of going back silently', async () => {
    window.history.replaceState(null, '', '/portal/login/oidc?state=s&error=user_cancelled_authorize')
    const onBack = vi.fn()
    render(<OidcCallback fallbackPath="/portal/" auth={{ signInWithProvider: vi.fn() }} onSignedIn={vi.fn()}
      onSecondStep={vi.fn()} onBack={onBack} pendingProvider={() => 'apple'}
      providers={[{ id: 'apple', label: 'Apple', kind: 'apple' }]} />)
    expect(screen.getByTestId('oidc-error')).toHaveTextContent('You may have cancelled at Apple')
    expect(screen.getByTestId('oidc-retry')).toBeInTheDocument()
    expect(onBack).not.toHaveBeenCalled()
  })

  it('offers no retry when this server refused, only the way back', async () => {
    window.history.replaceState(null, '', '/portal/login/oidc?state=s4&code=c4')
    const signInWithProvider = vi.fn(async () => {
      throw new ApiError(403, { status: 403, violations: [{ field: null, ruleCode: 'SIGN_IN_REFUSED', message: 'Blocked.' }] })
    })
    render(<OidcCallback fallbackPath="/portal/" auth={{ signInWithProvider }} onSignedIn={vi.fn()} onSecondStep={vi.fn()}
      onBack={vi.fn()} pendingProvider={() => 'google'} providers={[{ id: 'google', label: 'Google', kind: 'google' }]} />)
    expect(await screen.findByTestId('oidc-error')).toHaveTextContent('Blocked.')
    expect(screen.queryByTestId('oidc-retry')).toBeNull()
    expect(screen.getByTestId('oidc-back')).toBeInTheDocument()
  })

  it('offers no retry when it does not know the provider', async () => {
    window.history.replaceState(null, '', '/portal/login/oidc?error=access_denied')
    render(<OidcCallback fallbackPath="/portal/" auth={{ signInWithProvider: vi.fn() }} onSignedIn={vi.fn()}
      onSecondStep={vi.fn()} onBack={vi.fn()} pendingProvider={() => null} providers={[]} />)
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Could not sign in with the identity provider')
    expect(screen.queryByTestId('oidc-retry')).toBeNull()
  })

  it('finishes a link instead when the round trip was started to link an account', async () => {
    window.history.replaceState(null, '', '/portal/login/oidc?state=s2&code=c2')
    window.sessionStorage.setItem('jabiz.session.portal.oidcBinder', 'b2')
    window.sessionStorage.setItem('jabiz.session.portal.oidcReturnTo', '/portal/account')
    window.sessionStorage.setItem('jabiz.session.portal.oidcPurpose', 'LINK')
    const signInWithProvider = vi.fn()
    const finishLink = vi.fn(async () => ({ status: 'LINKED', provider: 'google' }))
    const onLinked = vi.fn()
    render(
      <OidcCallback fallbackPath="/portal/" auth={{ signInWithProvider }} finishLink={finishLink} onLinked={onLinked}
        onSignedIn={vi.fn()} onSecondStep={vi.fn()} onBack={vi.fn()} />,
    )
    await waitFor(() => expect(onLinked).toHaveBeenCalledWith('/portal/account', { status: 'LINKED', provider: 'google' }))
    expect(finishLink).toHaveBeenCalledExactlyOnceWith('s2', 'c2', 'b2')
    expect(signInWithProvider).not.toHaveBeenCalled()
  })

  it('says how to go on when the address belongs to an account already', async () => {
    window.history.replaceState(null, '', '/portal/login/oidc?state=s3&code=c3')
    window.sessionStorage.setItem('jabiz.session.portal.oidcPurpose', 'SIGN_IN')
    window.sessionStorage.setItem('jabiz.session.portal.oidcReturnTo', '/portal/p/7')
    const signInWithProvider = vi.fn(async () => {
      throw new ApiError(403, { status: 403, email: 'ann@example.com',
        violations: [{ field: null, ruleCode: 'OIDC_ACCOUNT_EXISTS', message: 'x' }] })
    })
    const requestLink = vi.fn(async () => undefined)
    const onBack = vi.fn()
    render(<OidcCallback fallbackPath="/portal/" auth={{ signInWithProvider }} onSignedIn={vi.fn()} onSecondStep={vi.fn()}
      onBack={onBack} pendingProvider={() => 'google'} providers={[{ id: 'google', label: 'Google', kind: 'google' }]}
      requestLink={requestLink} />)
    expect(await screen.findByTestId('oidc-address')).toHaveTextContent('ann@example.com')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('This address already has an account')
    expect(screen.getByTestId('oidc-error')).toHaveTextContent('Google is not linked to that account by itself.')
    await expectAccessible()
    await user().click(screen.getByRole('button', { name: 'Mail a sign-in link to ann@example.com' }))
    expect(requestLink).toHaveBeenCalledWith('ann@example.com', '/portal/p/7')
    expect(await screen.findByTestId('oidc-address')).toHaveTextContent('ann@example.com')
    await expectAccessible()
    await user().click(screen.getByTestId('oidc-back'))
    expect(onBack).toHaveBeenCalled()
  })

  it("mails the link back to the page under the entry's app-path, not the router's own path (phase 17zz64)", async () => {
    // The front end lives at /portal/: its router keeps /p/7, the server only takes paths under the app-path.
    window.history.replaceState(null, '', '/portal/login/oidc?state=s4&code=c4')
    window.sessionStorage.setItem('jabiz.session.portal.oidcPurpose', 'SIGN_IN')
    window.sessionStorage.setItem('jabiz.session.portal.oidcReturnTo', '/p/7')
    const posts = server({ '/api/auth/email-link': [{ status: 429, body: { status: 429 } }, { status: 202 }] })
    const signInWithProvider = vi.fn(async () => {
      throw new ApiError(403, { status: 403, email: 'ann@example.com',
        violations: [{ field: null, ruleCode: 'OIDC_ACCOUNT_EXISTS', message: 'x' }] })
    })
    render(<OidcCallback fallbackPath="/" hrefOf={(path) => `/portal${path}`} auth={{ signInWithProvider }}
      onSignedIn={vi.fn()} onSecondStep={vi.fn()} onBack={vi.fn()} providers={[]} />)
    const send = await screen.findByTestId('oidc-send-link')
    await user().click(send)
    await screen.findByTestId('oidc-send-error')
    // Asked again after a refusal: the same page, not the fallback (the kept path is taken only once).
    await waitFor(() => expect(screen.getByTestId('oidc-send-link')).toBeEnabled())
    await user().click(screen.getByTestId('oidc-send-link'))
    await screen.findByTestId('oidc-link-sent')
    const asked = posts.filter((post) => post.path === '/api/auth/email-link').map((post) => post.body)
    expect(asked).toEqual([
      { email: 'ann@example.com', entry: 'portal', to: '/portal/p/7', locale: 'en' },
      { email: 'ann@example.com', entry: 'portal', to: '/portal/p/7', locale: 'en' },
    ])
  })

  it('says only that the address has an account when the server did not tell it', async () => {
    window.history.replaceState(null, '', '/portal/login/oidc?state=s3&code=c3')
    const signInWithProvider = vi.fn(async () => {
      throw new ApiError(403, { status: 403, violations: [{ field: null, ruleCode: 'OIDC_ACCOUNT_EXISTS', message: 'x' }] })
    })
    render(<OidcCallback fallbackPath="/portal/" auth={{ signInWithProvider }} onSignedIn={vi.fn()} onSecondStep={vi.fn()}
      onBack={vi.fn()} providers={[]} />)
    expect(await screen.findByTestId('oidc-error')).toHaveTextContent('Sign in the way you did before')
    expect(screen.queryByTestId('oidc-send-link')).toBeNull()
  })
})

describe('OidcButtons', () => {
  it("draws the mark of a known kind in the brand's own colours", async () => {
    render(<OidcButtons returnTo="/portal/" providers={[{ id: 'google', label: 'Google', kind: 'google' },
      { id: 'corp', label: 'Corporate', kind: 'generic' }]} start={vi.fn(async () => undefined)} />)
    const google = screen.getByTestId('oidc-google')
    expect(google).toHaveAttribute('data-kind', 'google')
    const mark = google.querySelector('svg')
    expect(mark).toHaveAttribute('aria-hidden', 'true')
    expect([...mark!.querySelectorAll('path')].map((path) => path.getAttribute('fill')))
      .toEqual(['#EA4335', '#4285F4', '#FBBC05', '#34A853'])
    expect(screen.getByTestId('oidc-corp').querySelector('svg')).toBeNull()
    await expectAccessible()
  })

  it('offers a row of round icons named by their providers', async () => {
    const start = vi.fn(async () => undefined)
    const providers = [{ id: 'google', label: 'Google', kind: 'google' }, { id: 'fb', label: 'Facebook', kind: 'facebook' },
      { id: 'line', label: 'LINE', kind: 'line' }, { id: 'corp', label: 'Corporate', kind: 'generic' }]
    render(<OidcButtons returnTo="/portal/" layout="icons" providers={providers} start={start} />)
    expect(screen.getByTestId('oidc-icons')).toHaveTextContent('Other ways to sign in')
    expect(screen.getAllByRole('listitem')).toHaveLength(4)
    for (const name of ['Google', 'Facebook', 'LINE', 'Corporate']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
    expect(screen.getByTestId('oidc-fb').querySelector('path[fill="#0866FF"]')).not.toBeNull()
    expect(screen.getByTestId('oidc-line').querySelector('path[fill="#06C755"]')).not.toBeNull()
    // A provider of no known brand still gets a mark, so that no button is empty.
    expect(screen.getByTestId('oidc-corp').querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    await user().click(screen.getByRole('button', { name: 'LINE' }))
    expect(start).toHaveBeenCalledWith('line', '/portal/')
    await expectAccessible()
  })
  it("says Apple's own title on Apple's button, whatever the label, with its logo in the text colour", async () => {
    const start = vi.fn(async () => undefined)
    const apple = { id: 'apple', label: 'Apple ID', kind: 'apple' }
    const { unmount } = render(<OidcButtons returnTo="/portal/" providers={[apple]} start={start} />)
    const button = screen.getByRole('button', { name: 'Sign in with Apple' })
    expect(button).toHaveAttribute('data-kind', 'apple')
    expect(button.querySelector('path')).toHaveAttribute('fill', 'currentColor')
    await expectAccessible()
    await user().click(button)
    expect(start).toHaveBeenCalledWith('apple', '/portal/')
    unmount()
    render(<OidcButtons returnTo="/portal/" layout="icons" purpose="signUp" providers={[apple]} start={start} />)
    expect(screen.getByRole('button', { name: 'Sign up with Apple' })).toHaveAttribute('title', 'Sign up with Apple')
    await expectAccessible()
  })
})

describe('ChangePasswordForm', () => {
  it('needs the current password, shows a wrong one under it, and says when done', async () => {
    const change = vi.fn()
      .mockRejectedValueOnce(new ApiError(422, problem(422, 'PASSWORD_INCORRECT', 'currentPassword').body as Record<string, unknown>))
      .mockResolvedValueOnce(undefined)
    render(<ChangePasswordForm change={change} />)
    await expectAccessible()
    await user().click(screen.getByRole('button', { name: 'Change the password' }))
    expect(await screen.findByText('Enter your current password.')).toBeInTheDocument()
    await user().type(screen.getByLabelText('Current password'), 'wrong')
    await user().type(screen.getByLabelText('New password'), 'brand new horse')
    await user().type(screen.getByLabelText('Repeat the new password'), 'brand new horse{Enter}')
    expect(await screen.findByText('PASSWORD_INCORRECT message')).toBeInTheDocument()
    expect(screen.getByLabelText('Current password')).toHaveAccessibleDescription('PASSWORD_INCORRECT message')

    await user().clear(screen.getByLabelText('Current password'))
    await user().type(screen.getByLabelText('Current password'), 'right{Enter}')
    await waitFor(() => expect(screen.getByTestId('change-password-state')).toHaveTextContent('has been changed'))
    expect(change).toHaveBeenLastCalledWith('right', 'brand new horse')
    expect(screen.getByLabelText('Current password')).toHaveValue('')
    await expectAccessible()
  })
})

describe('a password never set (phase 17zz36, ㉙b)', () => {
  const signedIn = (ui: React.ReactNode) => {
    session.store('access', 'refresh')
    server({ '/api/auth/me': { status: 200, body: { userId: 'u1', email: 'ann@example.com', passwordSet: false,
      permissions: [] } }, '/api/auth/password-reset/request': { status: 202 } })
    return render(<QueryClientProvider client={new QueryClient()}><AuthProvider>{ui}</AuthProvider></QueryClientProvider>)
  }

  it('offers to set one instead of asking for the current one, handing the own address to the page', async () => {
    const onNavigate = vi.fn()
    signedIn(<ChangePasswordForm setPasswordPath="/auth/password-reset" onNavigate={onNavigate} />)
    const row = await screen.findByTestId('set-first-password')
    expect(row).toHaveTextContent('Not set yet')
    expect(row).toHaveTextContent('Set a password')
    expect(screen.queryByLabelText('Current password')).toBeNull()
    await expectAccessible()
    await user().click(row)
    expect(onNavigate).toHaveBeenCalledWith('/auth/password-reset')
    expect(takeResetAddress()).toBe('ann@example.com')
  })

  it('is one plain line of an account list with layout="row" (㉙b)', async () => {
    const onNavigate = vi.fn()
    signedIn(<ChangePasswordForm layout="row" setPasswordPath="/auth/password-reset" onNavigate={onNavigate} />)
    const row = await screen.findByTestId('set-first-password')
    expect(row).toHaveTextContent('PasswordNot set yet · Set a password')
    expect(screen.getByTestId('change-password')).toHaveAttribute('data-layout', 'row')
    // No line under it.
    expect(screen.queryByText(/no current one is needed/)).toBeNull()
    await expectAccessible()
    await user().click(row)
    expect(onNavigate).toHaveBeenCalledWith('/auth/password-reset')
    expect(takeResetAddress()).toBe('ann@example.com')
  })

  it('mails the link itself when no page is given', async () => {
    signedIn(<ChangePasswordForm />)
    await user().click(await screen.findByTestId('set-first-password'))
    expect(await screen.findByTestId('change-password-state')).toHaveTextContent('If ann@example.com has an account')
    await expectAccessible()
  })

  it('keeps the form when the server does not say (unknown counts as set)', async () => {
    session.store('access', 'refresh')
    server({ '/api/auth/me': { status: 200, body: { userId: 'u1', email: 'ann@example.com', permissions: [] } } })
    render(<QueryClientProvider client={new QueryClient()}><AuthProvider><ChangePasswordForm /></AuthProvider>
    </QueryClientProvider>)
    expect(await screen.findByLabelText('Current password')).toBeInTheDocument()
    expect(screen.queryByTestId('set-first-password')).toBeNull()
  })

  it('keeps the form for one who has a password', async () => {
    render(<ChangePasswordForm passwordSet />)
    expect(screen.getByLabelText('Current password')).toBeInTheDocument()
    expect(screen.queryByTestId('set-first-password')).toBeNull()
  })
})

describe('the address handed to the reset page (phase 17zz36, ㉞c → ㉞e)', () => {
  it('is read once, in this tab only, and never in the address bar', () => {
    configureClient({ entry: 'portal' })
    keepResetAddress(' ann@example.com ')
    expect(window.location.search).not.toContain('ann')
    expect(takeResetAddress()).toBe('ann@example.com')
    expect(takeResetAddress()).toBeNull()
    keepResetAddress('ann@example.com', 'admin')
    expect(takeResetAddress('portal')).toBeNull()
    expect(takeResetAddress('admin')).toBe('ann@example.com')
  })

  it('fills the reset page, unless the caller gives an address', async () => {
    server()
    keepResetAddress('ann@example.com', 'portal')
    const { unmount } = render(<PasswordResetRequest brand="Portal" entry="portal" />)
    expect(screen.getByTestId('reset-email')).toHaveValue('ann@example.com')
    unmount()
    keepResetAddress('ann@example.com', 'portal')
    render(<PasswordResetRequest brand="Portal" entry="portal" initialEmail="bob@example.com" below={null} />)
    expect(screen.getByTestId('reset-email')).toHaveValue('bob@example.com')
    expect(screen.queryByTestId('reset-below')).toBeNull()
  })

  it('is handed over by "forgot your password" on the sign-in page', async () => {
    server()
    render(<SignInForm brand="Portal" returnTo="/portal/" auth={{ signIn: vi.fn(), verify: vi.fn() }} providers={[]}
      passwordResetPath="/portal/auth/password-reset" onNavigate={vi.fn()} />)
    await user().type(screen.getByLabelText('User name'), 'ann@example.com')
    await user().click(screen.getByRole('link', { name: 'Forgot your password?' }))
    expect(takeResetAddress()).toBe('ann@example.com')
  })
})

describe('the new password page (phase 17zz36, ㉟m)', () => {
  it('says whose password it sets, how long it must be, and that other devices sign out', async () => {
    window.history.replaceState(null, '', '/portal/auth/password-reset?entry=portal&token=r1')
    entryOffers = { passwordMinLength: 12 }
    server({ '/api/auth/password-reset/check': { status: 200, body: { email: 'bob@example.com' } } })
    render(<MailLinkPage brand="Portal" />)
    expect(await screen.findByTestId('reset-address')).toHaveTextContent('bob@example.com')
    await waitFor(() => expect(screen.getByLabelText('New password')).toHaveAccessibleDescription('At least 12 characters'))
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Choose a new password')
    expect(screen.getByTestId('reset-signs-out')).toBeInTheDocument()
    await expectAccessible()
  })
})

describe('banners', () => {
  it('tell a user with an unverified address and send the link again', async () => {
    const posts = server({ '/api/auth/verify-email/resend': { status: 202 } })
    const { rerender } = render(<VerifyEmailBanner email="ann@example.com" emailVerified={false} />)
    expect(screen.getByTestId('verify-email-banner')).toHaveTextContent('ann@example.com')
    await expectAccessible()
    await user().click(screen.getByRole('button', { name: 'Send the link again' }))
    expect(await screen.findByRole('status')).toHaveTextContent('A new link is on its way.')
    expect(posts[0].body).toEqual({ email: 'ann@example.com', entry: 'portal' })
    rerender(<VerifyEmailBanner email="ann@example.com" emailVerified />)
    expect(screen.queryByTestId('verify-email-banner')).toBeNull()
  })

  it('say when the browser is offline', async () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    render(<OfflineBanner />)
    expect(screen.queryByTestId('offline-banner')).toBeNull()
    onLine.mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByTestId('offline-banner')).toHaveTextContent('You are offline')
    await expectAccessible()
    onLine.mockRestore()
  })

  it('offer a new version of the PWA only when one waits, and apply it when asked', async () => {
    const apply = vi.fn()
    const { rerender } = render(<PwaUpdatePrompt update={null} />)
    expect(screen.queryByTestId('pwa-update')).toBeNull()
    rerender(<PwaUpdatePrompt update={apply} />)
    expect(screen.getByTestId('pwa-update')).toHaveTextContent('A new version is available.')
    await expectAccessible()
    expect(apply).not.toHaveBeenCalled()
    await user().click(screen.getByRole('button', { name: 'Reload' }))
    expect(apply).toHaveBeenCalledOnce()
    // Without a waiting version (none registered in the tests), nothing.
    rerender(<PwaUpdatePrompt />)
    expect(screen.queryByTestId('pwa-update')).toBeNull()
  })
})
