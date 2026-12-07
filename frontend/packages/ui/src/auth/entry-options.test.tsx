import { configureClient, i18n, session } from '@jabiz/client'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { EntryLayoutProvider, MailLinkPage, SignInForm, SignUpForm } from './index'

/*
 * Phase 17zz39 (12 §14.1): the options QuizBuks boards S1b and S2 need of the platform's blocks — the sign-up form's
 * order, single password, unasked mail language, lead and hints, the mailed card with two buttons; the passkey's line;
 * the mail-link pages' sign above the title, single password, the way back for a link that is no good and "not me".
 * Every option is off by default: the blocks of before are unchanged (their own tests).
 */

let entryNo = 0
let posted: { path: string; body: unknown }[] = []
let invalid = false

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(async () => {
  entryNo += 1
  posted = []
  invalid = false
  configureClient({ entry: `options${entryNo}` })
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)
    const path = new URL(request.url, 'http://localhost').pathname
    if (request.method === 'POST') posted.push({ path, body: await request.clone().json().catch(() => null) })
    if (path.startsWith('/api/auth/entries/')) {
      return json(200, { name: path.split('/').pop(), appPath: '/', selfRegistration: true, passkeys: true,
        passwordMinLength: 10, emailLinkTtlSeconds: 1800 })
    }
    if (path === '/api/auth/oidc/providers') return json(200, [{ id: 'google', label: 'Google', kind: 'google' }])
    if (invalid && path !== '/api/auth/verify-email/resend') {
      return json(422, { status: 422, violations: [{ field: null, ruleCode: 'TOKEN_INVALID', message: 'Invalid token' }] })
    }
    if (path === '/api/auth/register' || path === '/api/auth/verify-email/resend') return new Response(null, { status: 202 })
    if (path === '/api/auth/password-reset/check') return json(200, { email: 'chen@example.com' })
    if (path === '/api/auth/verify-email/check') return json(200, { passwordRequired: false })
    if (path === '/api/auth/verify-email') return new Response(null, { status: 204 })
    return json(500, {})
  }))
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  configureClient({ entry: 'admin' })
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'credentials')
  window.history.replaceState(null, '', '/')
})

function Panel({ children }: { children: React.ReactNode }) {
  return <EntryLayoutProvider look="panel" brand="Sponsors" titleIcons>{children}</EntryLayoutProvider>
}

describe('the sign-up form\'s options', () => {
  it('puts the providers first, the name before the address, one password with its rule, no language to choose', async () => {
    const { container } = render(
      <Panel>
        <SignUpForm brand="Sponsors" oidc={{ returnTo: '/' }} lead="An account first." providersFirst nameFirst
          confirmPassword={false} mailLanguage={false} emailHint="Your company's address is best." passwordRule
          sentActions="buttons" />
      </Panel>,
    )
    const card = screen.getByTestId('sign-up')
    expect(await within(card).findByTestId('sign-up-or-email')).toHaveTextContent('or with your e-mail')
    const order = Array.from(card.querySelectorAll('[data-testid="sign-up-lead"], [data-testid="oidc-google"], '
      + '[data-testid="sign-up-or-email"], input')).map((el) => el.getAttribute('data-testid') ?? el.getAttribute('autocomplete'))
    expect(order).toEqual(['sign-up-lead', 'oidc-google', 'sign-up-or-email', 'name', 'email', 'new-password'])
    expect(within(card).queryByTestId('new-password-confirm')).toBeNull()
    expect(within(card).queryByText('Language of our mails')).toBeNull()
    expect(within(card).getByText("Your company's address is best.")).toBeInTheDocument()
    expect(await within(card).findByText('At least 10 characters')).toBeInTheDocument()
    await expectAccessible(container)

    await userEvent.type(within(card).getByPlaceholderText('E-mail address'), 'chen@example.com')
    await userEvent.type(within(card).getByTestId('new-password'), 'long-enough-1')
    await userEvent.click(within(card).getByRole('button', { name: 'Create the account' }))
    // The page's language for the mails, asked of nobody.
    await waitFor(() => expect(posted.find((p) => p.path === '/api/auth/register')?.body)
      .toMatchObject({ email: 'chen@example.com', password: 'long-enough-1', locale: 'en' }))

    // The mailed card: its sign, no tabs, "send it again" to the same address and "use another address".
    const sent = await screen.findByTestId('sign-up-sent')
    expect(sent.querySelector('[data-slot="entry-title-icon"]')).toHaveAttribute('data-icon', 'mail')
    expect(within(sent).getByRole('heading', { level: 2 })).toHaveTextContent('Create an account')
    await userEvent.click(within(sent).getByTestId('sign-up-send-again'))
    expect(await within(sent).findByTestId('resend-state')).toBeInTheDocument()
    expect(posted.find((p) => p.path === '/api/auth/verify-email/resend')?.body).toMatchObject({ email: 'chen@example.com' })
    await userEvent.click(within(sent).getByTestId('sign-up-other-address'))
    expect(await screen.findByTestId('sign-up')).toBeInTheDocument()
  })

  it('keeps the order of before without the options', async () => {
    render(<SignUpForm brand="Sponsors" oidc={{ returnTo: '/' }} />)
    const card = screen.getByTestId('sign-up')
    await within(card).findByTestId('oidc-google')
    expect(Array.from(card.querySelectorAll('input')).map((el) => el.getAttribute('autocomplete')))
      .toEqual(['email', 'name', 'new-password', 'new-password'])
    expect(within(card).queryByTestId('sign-up-or-email')).toBeNull()
  })
})

describe('the passkey\'s line', () => {
  it('says what a passkey is under its button', async () => {
    vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {})
    Object.defineProperty(navigator, 'credentials', { configurable: true, value: {} })
    const { container } = render(
      <Panel>
        <SignInForm brand="Sponsors" returnTo="/" auth={{ signIn: vi.fn(), verify: vi.fn(), signInWithPasskey: vi.fn() }}
          passkey passkeyHint="Your fingerprint, face or screen lock"
          order={['passkey', 'password']} />
      </Panel>,
    )
    const hint = await screen.findByTestId('login-passkey-hint')
    expect(hint).toHaveTextContent('Your fingerprint, face or screen lock')
    expect(screen.getByTestId('login-passkey')).toHaveAttribute('aria-describedby', hint.id)
    await expectAccessible(container)
  })
})

describe('the mail-link pages\' options', () => {
  it('asks for a new password once, the address in the words around it, under a mail sign', async () => {
    window.history.replaceState(null, '', '/auth/password-reset?entry=x&token=t1')
    const { container } = render(<Panel><MailLinkPage page="password-reset" brand="Sponsors" confirmPassword={false} /></Panel>)
    expect(await screen.findByTestId('reset-address')).toHaveTextContent('chen@example.com')
    expect(container.querySelector('[data-slot="entry-title-icon"]')).toHaveAttribute('data-icon', 'mail')
    expect(screen.getByTestId('new-password')).toBeInTheDocument()
    expect(screen.queryByTestId('new-password-confirm')).toBeNull()
    await expectAccessible(container)
  })

  it('says a good outcome in plain words under a ✓, and names the next step', async () => {
    window.history.replaceState(null, '', '/auth/verify-email?entry=x&token=t1')
    const { container } = render(<Panel><MailLinkPage page="verify-email" brand="Sponsors" /></Panel>)
    // Checked on opening and nobody's tab took it (decision D89): the button works then.
    await waitFor(() => expect(screen.getByTestId('verify-start')).toBeEnabled(), { timeout: 4000 })
    await userEvent.click(screen.getByTestId('verify-start'))
    const state = await screen.findByTestId('verify-state')
    expect(state.tagName).toBe('P')
    expect(container.querySelector('[data-slot="entry-title-icon"]')).toHaveAttribute('data-icon', 'ok')
    expect(screen.getByTestId('auth-continue')).toHaveTextContent('Continue')
    await expectAccessible(container)
  })

  it('leads a link that is no good back to signing in, under a !', async () => {
    invalid = true
    window.history.replaceState(null, '', '/auth/verify-email?entry=x&token=t1')
    const { container } = render(
      <Panel><MailLinkPage page="verify-email" brand="Sponsors" signInPath="/login" invalidLink="signIn" /></Panel>)
    // Said on opening, without a click first (QuizBuks board S2 ⑥): the check uses nothing.
    expect(await screen.findByTestId('invalid-link-back')).toHaveAttribute('href', '/login')
    expect(screen.getByTestId('verify-state')).toHaveTextContent('A link works once')
    expect(container.querySelector('[data-slot="entry-title-icon"]')).toHaveAttribute('data-icon', 'alert')
    expect(screen.queryByPlaceholderText('E-mail address')).toBeNull()
    expect(screen.queryByTestId('verify-start')).toBeNull()
    await expectAccessible(container)
  })

  it('offers "not me" beside signing in with a mailed link', async () => {
    window.history.replaceState(null, '', '/auth/email-link?entry=x&token=t1')
    render(<Panel><MailLinkPage page="email-link" brand="Sponsors" signInPath="/login" notMe /></Panel>)
    expect(await screen.findByTestId('email-link-not-me')).toHaveAttribute('href', '/login')
  })

  it('joins without "use another address" when asked', async () => {
    window.history.replaceState(null, '', '/auth/join?entry=x&token=t1')
    render(<Panel><MailLinkPage page="join" brand="Sponsors" otherAddress={false} /></Panel>)
    expect(await screen.findByTestId('join-continue')).toBeInTheDocument()
    expect(screen.queryByTestId('join-other-address')).toBeNull()
  })

  it('draws no sign without `titleIcons`', async () => {
    window.history.replaceState(null, '', '/auth/join?entry=x&token=t1')
    const { container } = render(<MailLinkPage page="join" brand="Sponsors" />)
    await screen.findByTestId('join-continue')
    expect(container.querySelector('[data-slot="entry-title-icon"]')).toBeNull()
    expect(screen.getByTestId('join-other-address')).toBeInTheDocument()
  })
})
