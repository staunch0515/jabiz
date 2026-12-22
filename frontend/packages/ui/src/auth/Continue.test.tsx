import { ApiError, configureClient, handSignInAddress, handedSignInAddress, i18n, lastSignInMethod, session } from '@jabiz/client'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { EmailLinkPanel, EntryLayoutProvider, JoinPanel, SignInForm, authMessages } from './index'

/*
 * One "continue" for signing in and signing up (docs/design/10-security.md section 15.19; decision D84): the address,
 * then a link by mail or the password; this device's last way remembered (never the address); a link to an address
 * nobody has finishes signing up with a name before the account exists.
 */

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  })
}

/**
 * Entries named `one…` have one "continue", `onepw…` also ask for the password on signing up (D101); the link check
 * answers `signUp`. Returns the posts made.
 */
function server(check: () => Response = () => json(200, { signUp: false }), entriesGate?: Promise<void>) {
  const posts: { path: string; body: unknown }[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)
    const path = new URL(request.url).pathname
    if (request.method === 'GET' && path.startsWith('/api/auth/entries/')) {
      await entriesGate
      const name = path.split('/').pop()!
      return json(200, { name, selfRegistration: true, emailLink: true, appPath: '/app/',
        unifiedSignIn: name.startsWith('one'), signUpPassword: name.startsWith('onepw'), passwordMinLength: 10 })
    }
    if (request.method === 'GET') return json(200, [])
    const text = await request.text()
    posts.push({ path, body: text ? JSON.parse(text) : undefined })
    if (path === '/api/auth/email-link') return new Response(null, { status: 202, headers: { 'Content-Length': '0' } })
    if (path === '/api/auth/email-link/check') return check()
    return json(500, {})
  }))
  return posts
}

const user = () => userEvent.setup()
let entries = 0
/** An entry name of its own per test: the entry's settings are kept per name. */
const entryNamed = (prefix: string) => `${prefix}${++entries}`

beforeEach(async () => {
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  localStorage.clear()
  configureClient({ entry: 'admin' })
  vi.unstubAllGlobals()
})

describe('SignInForm with flow="continue"', () => {
  it('mails a link for the address, with the password as the other way, and remembers only the way', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    const posts = server()
    const signIn = vi.fn(async () => ({ status: 'SIGNED_IN' as const }))
    const onSignedIn = vi.fn()
    const view = render(<SignInForm brand="Shop" returnTo="/app/p/1" flow="continue" emailLink passkey={false}
      passwordResetPath="/app/forgot" signUpPath="/app/sign-up" tabs auth={{ signIn, verify: vi.fn() }}
      onSignedIn={onSignedIn} />)

    // One field and one button: no password form, no separate link form, no sign-up tab.
    await user().type(await screen.findByTestId('continue-email'), ' ann@example.com {Enter}')
    expect(screen.queryByTestId('login-user-name')).toBeNull()
    expect(await screen.findByTestId('continue-link-sent')).toHaveTextContent('ann@example.com')
    // A link just went out: sending again waits (17zz35).
    expect(screen.getByTestId('continue-send-again')).toBeDisabled()
    expect(posts).toEqual([{ path: '/api/auth/email-link',
      body: { email: 'ann@example.com', entry, to: '/app/p/1', locale: 'en' } }])
    expect(screen.getByRole('heading', { name: 'Check your mail' })).toBeInTheDocument()
    await expectAccessible()

    // The password instead, on the same step: the address goes with it.
    await user().click(screen.getByTestId('continue-use-password'))
    expect(screen.getByTestId('forgot-password')).toHaveAttribute('href', '/app/forgot')
    await user().type(screen.getByTestId('continue-password'), 'secret{Enter}')
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/app/p/1'))
    expect(signIn).toHaveBeenCalledWith('ann@example.com', 'secret')
    expect(lastSignInMethod(entry)).toBe('password')
    expect(JSON.stringify(localStorage)).not.toContain('ann@example.com')
    view.unmount()

    // Next time on this device: straight to the password, nothing mailed; a link is still one click away.
    render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" auth={{ signIn, verify: vi.fn() }} />)
    await user().type(await screen.findByTestId('continue-email'), 'ann@example.com{Enter}')
    expect(await screen.findByTestId('continue-password')).toBeInTheDocument()
    expect(posts).toHaveLength(1)
    await user().click(screen.getByTestId('continue-use-link'))
    await screen.findByTestId('continue-link-sent')
    expect(posts).toHaveLength(2)
    expect(lastSignInMethod(entry)).toBe('link')
    await user().click(screen.getByTestId('continue-other-address'))
    expect(screen.getByTestId('continue-email')).toHaveValue('ann@example.com')
  })

  it('says the same for a wrong password whatever the address, under the field (17zz35)', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server()
    localStorage.setItem(`jabiz.signInMethod.${entry}`, 'password')
    const signIn = vi.fn(async () => {
      throw new ApiError(401, { status: 401, violations: [{ field: null, ruleCode: 'LOGIN_FAILED',
        message: 'Wrong user name or password' }] })
    })
    render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" auth={{ signIn, verify: vi.fn() }} />)
    await user().type(await screen.findByTestId('continue-email'), 'nobody@example.com{Enter}')
    await user().type(await screen.findByTestId('continue-password'), 'x{Enter}')
    const said = await screen.findByText('Wrong e-mail address or password.')
    const field = screen.getByTestId('continue-password')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field).toHaveAccessibleDescription('Wrong e-mail address or password.')
    // Under the field, above the button; nothing in the box above the form.
    expect(field.compareDocumentPosition(said)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(said.compareDocumentPosition(screen.getByRole('button', { name: 'Sign in' })))
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(screen.queryByTestId('login-error')).toBeNull()
    await expectAccessible()
  })

  it('keeps any other refusal of the password above the form', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server()
    localStorage.setItem(`jabiz.signInMethod.${entry}`, 'password')
    const signIn = vi.fn(async () => {
      throw new ApiError(403, { status: 403, violations: [{ field: null, ruleCode: 'SIGN_IN_REFUSED', message: 'No' }] })
    })
    render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" auth={{ signIn, verify: vi.fn() }} />)
    await user().type(await screen.findByTestId('continue-email'), 'ann@example.com{Enter}')
    await user().type(await screen.findByTestId('continue-password'), 'x{Enter}')
    expect(await screen.findByTestId('login-error')).toBeInTheDocument()
    expect(screen.getByTestId('continue-password')).not.toHaveAttribute('aria-invalid')
  })

  it('lays out the link sent: the address, the mailbox, the other ways and the spam folder (17zz35)', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    const posts = server()
    const view = render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" resendAfter={1}
      auth={{ signIn: vi.fn(), verify: vi.fn() }} />)
    await user().type(await screen.findByTestId('continue-email'), 'ann@gmail.com{Enter}')
    const sent = await screen.findByTestId('continue-link-sent')
    expect(sent).toHaveTextContent('we sent a link to')
    expect(screen.getByTestId('continue-address').tagName).toBe('B')
    const mailbox = screen.getByTestId('continue-open-mailbox')
    expect(mailbox).toHaveAttribute('href', 'https://mail.google.com/mail/')
    expect(mailbox).toHaveAttribute('target', '_blank')
    expect(mailbox).toHaveAttribute('rel', 'noopener noreferrer')
    // In the order of the board: mailbox, password, send again, another address; the spam folder last.
    const order = ['continue-open-mailbox', 'continue-use-password', 'continue-send-again', 'continue-other-address',
      'continue-check-spam'].map((id) => screen.getByTestId(id))
    order.slice(1).forEach((element, i) =>
      expect(order[i]!.compareDocumentPosition(element)).toBe(Node.DOCUMENT_POSITION_FOLLOWING))
    expect(screen.getByTestId('continue-send-again')).toHaveTextContent('Send again (in 1 s)')
    expect(screen.getByTestId('continue-check-spam')).toHaveTextContent('spam folder')
    await expectAccessible()

    // The wait over, a new link; then the wait again.
    await waitFor(() => expect(screen.getByTestId('continue-send-again')).toBeEnabled(), { timeout: 3000 })
    expect(screen.getByTestId('continue-send-again')).toHaveTextContent('Send the link again')
    await user().click(screen.getByTestId('continue-send-again'))
    await waitFor(() => expect(posts).toHaveLength(2))
    await waitFor(() => expect(screen.getByTestId('continue-send-again')).toBeDisabled())
    view.unmount()

    // A domain nobody knows: no mailbox button; none at all when turned off; the application's own when given.
    render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" resendAfter={0}
      auth={{ signIn: vi.fn(), verify: vi.fn() }} />)
    await user().type(await screen.findByTestId('continue-email'), 'ann@example.com{Enter}')
    await screen.findByTestId('continue-link-sent')
    expect(screen.queryByTestId('continue-open-mailbox')).toBeNull()
    expect(screen.getByTestId('continue-send-again')).toBeEnabled()
  }, 10000)

  it('takes the application\'s mailbox, or none, and drops an emptied spam line', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server()
    i18n.addResource('en', 'auth', 'continue.checkSpam', '')
    try {
      const view = render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" mailbox={false}
        auth={{ signIn: vi.fn(), verify: vi.fn() }} />)
      await user().type(await screen.findByTestId('continue-email'), 'ann@gmail.com{Enter}')
      await screen.findByTestId('continue-link-sent')
      expect(screen.queryByTestId('continue-open-mailbox')).toBeNull()
      expect(screen.queryByTestId('continue-check-spam')).toBeNull()
      view.unmount()
      render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" mailbox={() => 'message://'}
        auth={{ signIn: vi.fn(), verify: vi.fn() }} />)
      await user().type(await screen.findByTestId('continue-email'), 'ann@example.com{Enter}')
      expect(await screen.findByTestId('continue-open-mailbox')).toHaveAttribute('href', 'message://')
    } finally {
      i18n.addResource('en', 'auth', 'continue.checkSpam', authMessages.en.continue.checkSpam)
    }
  })

  it('puts the address and "another address" in one line above the password, with full-width buttons (17zz35)', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server()
    localStorage.setItem(`jabiz.signInMethod.${entry}`, 'password')
    render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" passwordResetPath="/app/forgot"
      auth={{ signIn: vi.fn(), verify: vi.fn() }} />)
    await user().type(await screen.findByTestId('continue-email'), 'ann@example.com{Enter}')
    const password = await screen.findByTestId('continue-password')
    const address = screen.getByTestId('continue-address')
    const other = screen.getByTestId('continue-other-address')
    expect(address.parentElement).toBe(other.parentElement)
    expect(other.compareDocumentPosition(password)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    const forgot = screen.getByTestId('forgot-password')
    expect(forgot).toHaveTextContent(/^Forgot password$/)
    expect(forgot.compareDocumentPosition(screen.getByTestId('continue-use-link'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    await expectAccessible()
    await user().click(other)
    expect(screen.getByTestId('continue-email')).toHaveValue('ann@example.com')
  })

  it('shows the hint of each step where `below` is a function (17zz35)', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server()
    const below = (step: string) => (step === 'sent' ? undefined : <span data-testid="hint">{step}</span>)
    render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" below={below}
      auth={{ signIn: vi.fn(), verify: vi.fn() }} />)
    // The first step's hint shows already while the entry is read: wait for the field, then look.
    const email = await screen.findByTestId('continue-email')
    expect(screen.getByTestId('hint')).toHaveTextContent('start')
    await user().type(email, 'ann@example.com{Enter}')
    await screen.findByTestId('continue-link-sent')
    expect(screen.queryByTestId('hint')).toBeNull()
    await user().click(screen.getByTestId('continue-use-password'))
    expect(screen.getByTestId('hint')).toHaveTextContent('password')
  })

  it('puts the application\'s content above the form and a line between the address and "continue" (17zz36)', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server()
    render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" above={<p>Learn well</p>}
      fieldHint="We mail a sign-in link to this address." auth={{ signIn: vi.fn(), verify: vi.fn() }} />)
    const email = await screen.findByTestId('continue-email')
    const above = screen.getByTestId('sign-in-above')
    const hint = screen.getByTestId('continue-field-hint')
    const submit = screen.getByRole('button', { name: 'Continue' })
    expect(above).toHaveTextContent('Learn well')
    // In the order of the board: above, the address, the line, "continue".
    expect(above.compareDocumentPosition(email) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(email.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(hint.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(hint).toHaveTextContent('We mail a sign-in link to this address.')
    await expectAccessible()
  })

  it('shares one slot under the address between the line and its error with reserved messages (17zz67)', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    const posts = server()
    render(
      <EntryLayoutProvider look="open" fieldLabels="above" fieldMessages="reserved" brand="Shop">
        <SignInForm brand="Shop" returnTo="/app/" flow="continue"
          fieldHint="We mail a sign-in link to this address." auth={{ signIn: vi.fn(), verify: vi.fn() }} />
      </EntryLayoutProvider>,
    )
    const email = await screen.findByTestId('continue-email')
    const hint = screen.getByTestId('continue-field-hint')
    const slot = hint.closest('[data-slot="entry-field-slot"]') as HTMLElement
    expect(slot).not.toBeNull()
    expect(email).toHaveAttribute('aria-describedby', hint.id)
    const before = slot.innerHTML.replace(/>[^<]*</g, '><')
    await user().type(email, 'not-an-address')
    await user().click(screen.getByRole('button', { name: 'Continue' }))
    const message = await screen.findByText('Enter a valid email address')
    // The error in the same slot, in the line's place; the line kept (unseen) so the slot keeps its height.
    expect(message.closest('[data-slot="entry-field-slot"]')).toBe(slot)
    expect(hint).toHaveClass('invisible')
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAttribute('aria-describedby', message.id)
    expect(slot.innerHTML.replace(/>[^<]*</g, '><').replace(/ invisible/g, '').replace(/ aria-hidden="true"/g, ''))
      .toBe(before)
    expect(screen.queryAllByTestId('continue-field-hint')).toHaveLength(1)
    expect(posts.filter((p) => p.path === '/api/auth/email-link')).toHaveLength(0)
    await expectAccessible()
  })

  it('says an address that cannot be one under the field, without sending (17zz67)', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    const posts = server()
    render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" auth={{ signIn: vi.fn(), verify: vi.fn() }} />)
    const email = await screen.findByTestId('continue-email')
    for (const wrong of ['taro', 'taro@example', 'ta ro@example.com']) {
      await user().clear(email)
      await user().type(email, wrong)
      await user().click(screen.getByRole('button', { name: 'Continue' }))
      expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument()
    }
    expect(posts.filter((p) => p.path === '/api/auth/email-link')).toHaveLength(0)
    await user().clear(email)
    await user().type(email, 'taro@example.com')
    await user().click(screen.getByRole('button', { name: 'Continue' }))
    await waitFor(() => expect(posts.filter((p) => p.path === '/api/auth/email-link')).toHaveLength(1))
  })

  it('has neither by default (17zz36)', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server()
    render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" auth={{ signIn: vi.fn(), verify: vi.fn() }} />)
    await screen.findByTestId('continue-email')
    expect(screen.queryByTestId('sign-in-above')).toBeNull()
    expect(screen.queryByTestId('continue-field-hint')).toBeNull()
  })

  it('labels the fields above their box where the entry pages ask for it (17zz35)', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server()
    localStorage.setItem(`jabiz.signInMethod.${entry}`, 'password')
    render(
      <EntryLayoutProvider look="open" fieldLabels="above" brand="Study Well">
        <SignInForm brand="Study Well" returnTo="/app/" flow="continue" auth={{ signIn: vi.fn(), verify: vi.fn() }} />
      </EntryLayoutProvider>,
    )
    const email = await screen.findByTestId('continue-email')
    expect(email).toBe(screen.getByLabelText('E-mail address'))
    expect(email.closest('[data-slot="entry-field"]')).toHaveAttribute('data-labels', 'above')
    expect(document.querySelector('[data-slot="floating-input"]')).toBeNull()
    await user().type(email, 'ann@example.com{Enter}')
    expect(await screen.findByLabelText('Password')).toBe(screen.getByTestId('continue-password'))
    await expectAccessible()
  })

  it('remembers the password only once the second step is done', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server()
    const signIn = vi.fn(async () => ({ status: 'MFA_REQUIRED' as const, challenge: 'c1' }))
    const verify = vi.fn(async () => undefined)
    const onSignedIn = vi.fn()
    render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" auth={{ signIn, verify }} onSignedIn={onSignedIn} />)
    await user().type(await screen.findByTestId('continue-email'), 'ann@example.com{Enter}')
    await user().click(await screen.findByTestId('continue-use-password'))
    await user().type(screen.getByTestId('continue-password'), 'secret{Enter}')
    await screen.findByRole('heading', { name: 'Two-step verification' })
    expect(lastSignInMethod(entry)).toBeNull()
    await user().type(screen.getByRole('textbox'), '123456{Enter}')
    await waitFor(() => expect(onSignedIn).toHaveBeenCalled())
    expect(lastSignInMethod(entry)).toBe('password')
  })

  it('shows nothing to type into before it knows the entry', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    let open!: () => void
    server(undefined, new Promise<void>((resolve) => { open = resolve }))
    render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" auth={{ signIn: vi.fn(), verify: vi.fn() }} />)
    expect(screen.getByTestId('continue-loading')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    open()
    expect(await screen.findByTestId('continue-email')).toBeInTheDocument()
  })

  it('opens the password step with an address handed over in this tab, once (17zz50, ㉟m → ㉞c)', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server()
    handSignInAddress('ann@example.com', entry)
    const view = render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" passwordResetPath="/app/forgot"
      auth={{ signIn: vi.fn(), verify: vi.fn() }} />)
    expect(await screen.findByTestId('continue-password')).toBeInTheDocument()
    expect(screen.getByTestId('continue-address')).toHaveTextContent('ann@example.com')
    // Taken: never kept in the address bar or on the device, and not offered again.
    expect(handedSignInAddress(entry)).toBeNull()
    expect(window.location.search).not.toContain('ann')
    expect(localStorage.length).toBe(0)
    view.unmount()
    render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" auth={{ signIn: vi.fn(), verify: vi.fn() }} />)
    expect(await screen.findByTestId('continue-email')).toHaveValue('')
  })

  it('fills the user name with the handed address where the entry has no "continue" (17zz50)', async () => {
    const entry = entryNamed('plain')
    configureClient({ entry })
    server()
    handSignInAddress('ann@example.com', entry)
    render(<SignInForm brand="Shop" returnTo="/app/" auth={{ signIn: vi.fn(), verify: vi.fn() }} />)
    expect(await screen.findByTestId('login-user-name')).toHaveValue('ann@example.com')
    expect(handedSignInAddress(entry)).toBeNull()
  })

  it('is the ordinary form where the entry has no "continue"', async () => {
    configureClient({ entry: entryNamed('plain') })
    server()
    render(<SignInForm brand="Shop" returnTo="/app/" flow="continue" auth={{ signIn: vi.fn(), verify: vi.fn() }} />)
    expect(await screen.findByTestId('login-user-name')).toBeInTheDocument()
    expect(screen.queryByTestId('continue-email')).toBeNull()
  })
})

describe('EmailLinkPanel at an entry with one "continue"', () => {
  it('finishes signing up with a name before the account exists', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    const posts = server(() => json(200, { signUp: true }))
    await act(() => i18n.changeLanguage('ja'))
    const signInWithEmailLink = vi.fn(async () => ({ status: 'SIGNED_IN' as const }))
    const onSignedIn = vi.fn()
    render(<EmailLinkPanel brand="Shop" link={{ entry, token: 't0k', appPath: '/app/' }} to="/app/p/2"
      signUpNote="By signing up you agree to the terms." auth={{ signInWithEmailLink, verify: vi.fn() }}
      onSignedIn={onSignedIn} />)

    expect(await screen.findByTestId('complete-sign-up')).toBeInTheDocument()
    expect(posts).toEqual([{ path: '/api/auth/email-link/check', body: { token: 't0k' } }])
    expect(screen.getByTestId('complete-sign-up-note')).toHaveTextContent('agree to the terms')
    await expectAccessible()
    // A name is needed.
    await user().click(screen.getByRole('button', { name: '登録を完了する' }))
    expect(await screen.findByText('名前を入力してください')).toBeInTheDocument()
    expect(signInWithEmailLink).not.toHaveBeenCalled()

    await user().type(screen.getByTestId('complete-sign-up-name'), ' Sora {Enter}')
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/app/p/2'))
    expect(signInWithEmailLink).toHaveBeenCalledWith('t0k', { displayName: 'Sora', locale: 'ja' })
    expect(lastSignInMethod(entry)).toBe('link')
  })

  it('asks for the password too where the entry wants it (17zz66, D101): its length checked, then sent', async () => {
    const entry = entryNamed('onepw')
    configureClient({ entry })
    server(() => json(200, { signUp: true }))
    const signInWithEmailLink = vi.fn(async () => ({ status: 'SIGNED_IN' as const }))
    const onSignedIn = vi.fn()
    render(<EmailLinkPanel brand="Shop" link={{ entry, token: 'pw1', appPath: '/app/' }}
      auth={{ signInWithEmailLink, verify: vi.fn() }} onSignedIn={onSignedIn} />)

    const field = await screen.findByTestId('complete-sign-up-password', {}, { timeout: 10_000 })
    expect(field).toHaveAttribute('type', 'password')
    expect(field).toHaveAttribute('autocomplete', 'new-password')
    expect(screen.getByText('At least 10 characters')).toBeInTheDocument()
    await expectAccessible()
    await user().type(screen.getByTestId('complete-sign-up-name'), 'Sora')
    await user().type(field, '123456789{Enter}')
    expect(await screen.findByText('Use at least 10 characters (now 9)')).toBeInTheDocument()
    expect(signInWithEmailLink).not.toHaveBeenCalled()
    await user().type(field, '0{Enter}')
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/app/'))
    expect(signInWithEmailLink).toHaveBeenCalledWith('pw1', { displayName: 'Sora', locale: 'en',
      password: '1234567890' })
  })

  it('gives the application\'s own step the rule and sends its password (17zz66, D101)', async () => {
    const entry = entryNamed('onepw')
    configureClient({ entry })
    server(() => json(200, { signUp: true }))
    const signInWithEmailLink = vi.fn(async () => ({ status: 'SIGNED_IN' as const }))
    render(<EmailLinkPanel brand="Shop" link={{ entry, token: 'pw2', appPath: '/app/' }}
      auth={{ signInWithEmailLink, verify: vi.fn() }} onSignedIn={vi.fn()}
      signUpForm={(step) => (
        <button type="button" onClick={() => void step.complete('Sora', undefined, 'kyoto 2026 maple')}>
          {`Start ${step.password?.minLength ?? 'none'}`}
        </button>
      )} />)
    await user().click(await screen.findByRole('button', { name: 'Start 10' }, { timeout: 10_000 }))
    await waitFor(() => expect(signInWithEmailLink).toHaveBeenCalledWith('pw2', expect.objectContaining({
      displayName: 'Sora', password: 'kyoto 2026 maple' })))
  })

  it('neither asks for nor sends a password where the entry does not want it (D101)', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server(() => json(200, { signUp: true }))
    const signInWithEmailLink = vi.fn(async () => ({ status: 'SIGNED_IN' as const }))
    render(<EmailLinkPanel brand="Shop" link={{ entry, token: 'pw3', appPath: '/app/' }}
      auth={{ signInWithEmailLink, verify: vi.fn() }} onSignedIn={vi.fn()}
      signUpForm={(step) => (
        <button type="button" onClick={() => void step.complete('Sora', undefined, 'ignored password')}>
          {`Start ${step.password?.minLength ?? 'none'}`}
        </button>
      )} />)
    await user().click(await screen.findByRole('button', { name: 'Start none' }, { timeout: 10_000 }))
    await waitFor(() => expect(signInWithEmailLink).toHaveBeenCalled())
    expect(signInWithEmailLink.mock.calls[0]).toEqual(['pw3', { displayName: 'Sora', locale: 'en' }])
  })

  it('draws the application\'s own last step in place of the platform\'s (17zz46, D91): the name once, then its work', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server(() => json(200, { signUp: true, email: 'sora@example.com' }))
    const order: string[] = []
    let fail = true
    const signInWithEmailLink = vi.fn(async () => {
      order.push('signIn')
      if (fail) {
        fail = false
        throw new ApiError(422, { status: 422, violations: [{ field: null, ruleCode: 'X', message: 'Not now' }] })
      }
      return { status: 'SIGNED_IN' as const }
    })
    const onSignedIn = vi.fn(() => order.push('left'))
    const afterSignIn = vi.fn(async () => {
      order.push('after')
      throw new Error('the application\'s own failure')
    })
    render(<EmailLinkPanel brand="Shop" link={{ entry, token: 't1', appPath: '/app/' }} signUpTitle="Welcome"
      signUpNote="never shown" auth={{ signInWithEmailLink, verify: vi.fn() }} onSignedIn={onSignedIn}
      signUpForm={(step) => (
        <div data-testid="own-step">
          <span data-testid="own-email">{step.email}</span>
          {step.error && <span data-testid="own-error">{step.error}</span>}
          <button type="button" onClick={() => void step.complete('Sora', afterSignIn)}>Start</button>
        </div>
      )} />)

    expect(await screen.findByTestId('own-step', {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeInTheDocument()
    expect(screen.getByTestId('own-email')).toHaveTextContent('sora@example.com')
    expect(screen.queryByTestId('complete-sign-up')).toBeNull()
    expect(screen.queryByText('never shown')).toBeNull()
    // A refusal is the step's to show; nothing ran after it.
    await user().click(screen.getByRole('button', { name: 'Start' }))
    expect(await screen.findByTestId('own-error')).toHaveTextContent('Not now')
    expect(afterSignIn).not.toHaveBeenCalled()
    // The application's work runs once signed in and before the page leaves; its failure does not hold the page.
    await user().click(screen.getByRole('button', { name: 'Start' }))
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/app/'))
    expect(signInWithEmailLink).toHaveBeenLastCalledWith('t1', expect.objectContaining({ displayName: 'Sora' }))
    expect(order).toEqual(['signIn', 'signIn', 'after', 'left'])
  })

  it('runs the application\'s work only once a second step asked for is done (17zz46, D91)', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server(() => json(200, { signUp: true }))
    const order: string[] = []
    const signInWithEmailLink = vi.fn(async () => ({ status: 'MFA_REQUIRED' as const, challenge: 'c1' }))
    const verify = vi.fn(async () => {
      order.push('verified')
    })
    const onSignedIn = vi.fn(() => order.push('left'))
    render(<EmailLinkPanel brand="Shop" link={{ entry, token: 't2', appPath: '/app/' }}
      auth={{ signInWithEmailLink, verify }} onSignedIn={onSignedIn}
      signUpForm={(step) => (
        <button type="button" onClick={() => void step.complete('Sora', async () => {
          order.push('after')
        })}>Start</button>
      )} />)
    await user().click(await screen.findByRole('button', { name: 'Start' }, { timeout: 10_000 }))
    await screen.findByRole('heading', { name: 'Two-step verification' })
    expect(order).toEqual([])
    await user().type(screen.getByRole('textbox'), '123456{Enter}')
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/app/'))
    expect(order).toEqual(['verified', 'after', 'left'])
  })

  it('signs in on the click when the link is an account\'s, and shows a guard\'s refusal before any name', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server()
    const signInWithEmailLink = vi.fn(async () => ({ status: 'SIGNED_IN' as const }))
    const view = render(<EmailLinkPanel brand="Shop" link={{ entry, token: 'a', appPath: '/app/' }}
      auth={{ signInWithEmailLink, verify: vi.fn() }} onSignedIn={vi.fn()} />)
    await user().click(await screen.findByTestId('email-link-start'))
    expect(signInWithEmailLink).toHaveBeenCalledWith('a')
    view.unmount()

    server(() => json(403, { status: 403, violations: [{ field: null, ruleCode: 'SIGN_UP_REFUSED',
      message: 'Not open to you' }] }))
    render(<EmailLinkPanel brand="Shop" link={{ entry, token: 'b', appPath: '/app/' }}
      auth={{ signInWithEmailLink, verify: vi.fn() }} />)
    expect(await screen.findByTestId('email-link-state')).toHaveTextContent('Not open to you')
    expect(screen.queryByTestId('complete-sign-up')).toBeNull()
  })

  it('keeps the second step of a click made before the check answered', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    let open!: () => void
    // The click used the link: the late check finds it no good.
    server(() => json(422, { status: 422, violations: [{ field: null, ruleCode: 'TOKEN_INVALID', message: 'Used' }] }),
      new Promise<void>((resolve) => { open = resolve }))
    const signInWithEmailLink = vi.fn(async () => ({ status: 'MFA_REQUIRED' as const, challenge: 'c1' }))
    render(<EmailLinkPanel brand="Shop" link={{ entry, token: 'd', appPath: '/app/' }}
      auth={{ signInWithEmailLink, verify: vi.fn() }} />)
    await user().click(screen.getByTestId('email-link-start'))
    expect(await screen.findByRole('heading', { name: 'Two-step verification' })).toBeInTheDocument()
    open()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.getByRole('heading', { name: 'Two-step verification' })).toBeInTheDocument()
    expect(screen.queryByTestId('email-link-state')).toBeNull()
  })

  it('says first that the address has an account elsewhere, with a way to another address (17zz35)', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server(() => json(200, { signUp: false, join: true, email: 'ann@example.com' }))
    const signInWithEmailLink = vi.fn(async () => ({ status: 'SIGNED_IN' as const }))
    const onSignedIn = vi.fn()
    const view = render(<EmailLinkPanel brand="Shop" link={{ entry, token: 'j', appPath: '/app/' }} signInPath="/app/login"
      auth={{ signInWithEmailLink, verify: vi.fn() }} onSignedIn={onSignedIn} />)
    expect(await screen.findByRole('heading', { name: 'This address already has an account' })).toBeInTheDocument()
    expect(screen.getByTestId('email-link-join')).toHaveTextContent('Nothing changes where you use it already.')
    expect(screen.getByTestId('email-link-address')).toHaveTextContent('ann@example.com')
    expect(screen.getByTestId('email-link-join')).toHaveTextContent('ann@example.com already has an account elsewhere.')
    expect(screen.getByTestId('email-link-other-address')).toHaveAttribute('href', '/app/login')
    expect(signInWithEmailLink).not.toHaveBeenCalled()
    await expectAccessible()
    await user().click(screen.getByRole('button', { name: 'Continue' }))
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/app/'))
    expect(signInWithEmailLink).toHaveBeenCalledWith('j')
    view.unmount()

    // Without a sign-in page of its own: the entry's frontend.
    server(() => json(200, { signUp: false, join: true }))
    render(<EmailLinkPanel brand="Shop" link={{ entry, token: 'k', appPath: '/app/' }}
      auth={{ signInWithEmailLink, verify: vi.fn() }} />)
    expect(await screen.findByTestId('email-link-other-address')).toHaveAttribute('href', '/app/')
    // No address given: the words without it.
    expect(screen.queryByTestId('email-link-address')).toBeNull()
    expect(screen.getByTestId('email-link-join')).toHaveTextContent('You already have an account with this address')
  })

  it('draws the main button near black in the open look, as the submit buttons are (17zz35)', async () => {
    const entry = entryNamed('one')
    configureClient({ entry })
    server(() => json(200, { signUp: false, join: true }))
    render(
      <EntryLayoutProvider look="open" brand="Shop">
        <EmailLinkPanel brand="Shop" link={{ entry, token: 'm', appPath: '/app/' }}
          auth={{ signInWithEmailLink: vi.fn(), verify: vi.fn() }} />
      </EntryLayoutProvider>,
    )
    await screen.findByTestId('email-link-join')
    expect(screen.getByTestId('email-link-start')).toHaveClass('bg-foreground', 'w-full')
  })

  it('offers another address on the join page of other entries too (17zz35)', async () => {
    server()
    render(<JoinPanel brand="Shop" link={{ entry: 'portal', token: 't', appPath: '/portal/' }} signInPath="/portal/login" />)
    expect(screen.getByTestId('join-other-address')).toHaveAttribute('href', '/portal/login')
    await expectAccessible()
  })

  it('only checks the link before the click where the entry has no "continue" (decision D95)', async () => {
    const entry = entryNamed('plain')
    configureClient({ entry })
    // Even an answer of a name to ask (which the server gives only with one "continue") asks no name here.
    const posts = server(() => json(200, { signUp: true, join: true, email: 'ann@example.com' }))
    const signInWithEmailLink = vi.fn()
    render(<EmailLinkPanel brand="Shop" link={{ entry, token: 'c', appPath: '/app/' }}
      auth={{ signInWithEmailLink, verify: vi.fn() }} />)
    await waitFor(() => expect(posts).toEqual([{ path: '/api/auth/email-link/check', body: { token: 'c' } }]))
    expect(await screen.findByTestId('email-link-start')).toBeInTheDocument()
    expect(screen.queryByTestId('complete-sign-up-name')).toBeNull()
    expect(screen.queryByTestId('email-link-join')).toBeNull()
    expect(signInWithEmailLink).not.toHaveBeenCalled()
  })
})

describe('the platform\'s Chinese (17zz35)', () => {
  it('says 你, never 您', () => {
    expect(JSON.stringify(authMessages.zh)).not.toContain('您')
  })
})
