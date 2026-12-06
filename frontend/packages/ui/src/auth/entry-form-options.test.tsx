import { configureClient, i18n, session } from '@jabiz/client'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { AUTH_NAMESPACE, EntryLayoutProvider, MailLinkPage, SignInForm, SignUpForm } from './index'

/*
 * Phase 17zz42 (12 §14.1): the presentation options of the entry blocks — the sign-in form's main way and the place of
 * "forgot your password?", labels above the fields in the panel look, the sign-up password's name, and the mail-link
 * cards' rule line, sentence size and buttons. Each is off by default: the blocks of before are unchanged.
 */

let entryNo = 0

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(async () => {
  entryNo += 1
  configureClient({ entry: `form${entryNo}` })
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)
    const path = new URL(request.url, 'http://localhost').pathname
    if (path.startsWith('/api/auth/entries/')) {
      return json(200, { name: path.split('/').pop(), appPath: '/', selfRegistration: true, passkeys: true,
        passwordMinLength: 10, emailLinkTtlSeconds: 1800 })
    }
    if (path === '/api/auth/oidc/providers') return json(200, [])
    if (path === '/api/auth/password-reset/check') return json(200, { email: 'chen@example.com' })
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

const auth = () => ({ signIn: vi.fn(), verify: vi.fn(), signInWithPasskey: vi.fn() })

function withPasskeys() {
  vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {})
  Object.defineProperty(navigator, 'credentials', { configurable: true, value: {} })
}

function Panel({ children, labels }: { children: React.ReactNode; labels?: 'above' }) {
  return <EntryLayoutProvider look="panel" brand="Sponsors" titleIcons fieldLabels={labels}>{children}</EntryLayoutProvider>
}

const submitOf = (container: HTMLElement) => container.querySelector('button[type="submit"]') as HTMLElement
const word = (key: string) => i18n.t(key, { ns: AUTH_NAMESPACE })

describe('the sign-in form\'s main way (`primary`)', () => {
  it('fills "sign in" and outlines the passkey by default', async () => {
    withPasskeys()
    const { container } = render(
      <Panel><SignInForm brand="Sponsors" returnTo="/" auth={auth()} passkey order={['passkey', 'password']} /></Panel>)
    const passkey = await screen.findByTestId('login-passkey')
    expect(passkey).not.toHaveAttribute('data-primary')
    expect(passkey).toHaveClass('border')
    expect(submitOf(container)).not.toHaveClass('bg-foreground')
  })

  it('fills the passkey button and makes "sign in" near black with `passkey`', async () => {
    withPasskeys()
    const { container } = render(
      <Panel>
        <SignInForm brand="Sponsors" returnTo="/" auth={auth()} passkey passkeyHint="Your fingerprint"
          order={['passkey', 'password']} primary="passkey" />
      </Panel>,
    )
    const passkey = await screen.findByTestId('login-passkey')
    expect(passkey).toHaveAttribute('data-primary', 'true')
    expect(passkey).toHaveClass('bg-primary')
    expect(submitOf(container)).toHaveClass('bg-foreground', 'text-background')
  })

  it('leaves "sign in" the main button where the passkey button does not show', async () => {
    const { container } = render(
      <Panel><SignInForm brand="Sponsors" returnTo="/" auth={auth()} passkey primary="passkey" /></Panel>)
    await screen.findByRole('button', { name: word('login.submit') })
    expect(screen.queryByTestId('login-passkey')).toBeNull()
    expect(submitOf(container)).not.toHaveClass('bg-foreground')
  })
})

describe('"forgot your password?" (`forgotPassword`)', () => {
  it('is under the form by default', async () => {
    const { container } = render(
      <Panel><SignInForm brand="Sponsors" returnTo="/" auth={auth()} passwordResetPath="/reset" /></Panel>)
    const link = await screen.findByTestId('forgot-password')
    expect(container.querySelector('form')).not.toContainElement(link)
    expect(link).not.toHaveAttribute('data-place')
  })

  it('is at the end of the password label\'s row where labels are above', async () => {
    const { container } = render(
      <Panel labels="above">
        <SignInForm brand="Sponsors" returnTo="/" auth={auth()} passwordResetPath="/reset" userNameLabel="email"
          forgotPassword="field" />
      </Panel>,
    )
    const link = await screen.findByTestId('forgot-password')
    const row = link.closest('[data-slot="entry-field-label-row"]') as HTMLElement
    expect(row).not.toBeNull()
    expect(within(row).getByText(word('login.password'))).toBeInTheDocument()
    expect(link).toHaveAttribute('href', '/reset')
    expect(screen.getAllByTestId('forgot-password')).toHaveLength(1)
    // The label names the field; the link in its row is not part of the name.
    expect(screen.getByLabelText(word('login.password'))).toHaveAttribute('type', 'password')
    await expectAccessible(container)
  })

  it('is right under the field where the label is inside', async () => {
    render(
      <Panel><SignInForm brand="Sponsors" returnTo="/" auth={auth()} passwordResetPath="/reset" forgotPassword="field" /></Panel>)
    const link = await screen.findByTestId('forgot-password')
    expect(link.closest('[data-slot="entry-field-end"]')).not.toBeNull()
    expect(link.closest('form')).not.toBeNull()
  })
})

describe('labels above the fields in the panel look', () => {
  it('keeps the icons and placeholders by default', async () => {
    const { container } = render(<Panel><SignInForm brand="Sponsors" returnTo="/" auth={auth()} /></Panel>)
    await screen.findByRole('button', { name: word('login.submit') })
    expect(container.querySelector('[data-slot="entry-field"]')).toBeNull()
    expect(screen.getByPlaceholderText(word('login.password'))).toBeInTheDocument()
  })

  it('puts a visible label over a 44 px box with `fieldLabels="above"`', async () => {
    const { container } = render(<Panel labels="above"><SignInForm brand="Sponsors" returnTo="/" auth={auth()} /></Panel>)
    await screen.findByRole('button', { name: word('login.submit') })
    expect(container.querySelectorAll('[data-slot="entry-field"][data-labels="above"]')).toHaveLength(2)
    expect(screen.getByLabelText(word('login.password'))).toHaveClass('h-11')
  })
})

describe('the sign-up password\'s name (`passwordLabel`)', () => {
  it('is "new password" by default and "password" when asked', async () => {
    const { unmount } = render(<Panel><SignUpForm brand="Sponsors" confirmPassword={false} /></Panel>)
    expect(await screen.findByTestId('new-password')).toHaveAttribute('placeholder', word('account.newPassword'))
    unmount()
    const { container } = render(
      <Panel labels="above"><SignUpForm brand="Sponsors" confirmPassword={false} passwordLabel="password" /></Panel>)
    expect(await screen.findByTestId('new-password')).toBe(screen.getByLabelText(word('login.password')))
    await expectAccessible(container)
  })
})

describe('the mail-link cards', () => {
  it('say the password\'s rule by default and leave it out with `passwordRule={false}`', async () => {
    window.history.replaceState(null, '', '/auth/password-reset?entry=x&token=t1')
    const { container, unmount } = render(<Panel><MailLinkPage page="password-reset" brand="Sponsors" /></Panel>)
    await screen.findByTestId('reset-address')
    expect(await within(container).findByText('At least 10 characters')).toBeInTheDocument()
    unmount()
    window.history.replaceState(null, '', '/auth/password-reset?entry=x&token=t1')
    const second = render(<Panel><MailLinkPage page="password-reset" brand="Sponsors" passwordRule={false} /></Panel>)
    await screen.findByTestId('reset-address')
    expect(second.container.querySelector('[data-slot="entry-field-hint"]')).toBeNull()
  })

  it('keep each sentence\'s size by default and make them 15 px with `text="even"`', async () => {
    window.history.replaceState(null, '', '/auth/verify-email?entry=x&token=t1')
    const { unmount } = render(<Panel><MailLinkPage page="verify-email" brand="Sponsors" /></Panel>)
    expect(await screen.findByTestId('verify-state')).toHaveClass('text-sm')
    unmount()
    window.history.replaceState(null, '', '/auth/verify-email?entry=x&token=t1')
    render(<Panel><MailLinkPage page="verify-email" brand="Sponsors" text="even" /></Panel>)
    const sentence = await screen.findByTestId('verify-state')
    expect(sentence).toHaveClass('text-[0.9375rem]', 'leading-relaxed')
    expect(sentence).not.toHaveClass('text-sm')
  })

  it('stack their buttons by default and set them side by side with `actions="inline"`', async () => {
    window.history.replaceState(null, '', '/auth/email-link?entry=x&token=t1')
    const { container, unmount } = render(
      <Panel><MailLinkPage page="email-link" brand="Sponsors" signInPath="/login" notMe /></Panel>)
    await screen.findByTestId('email-link-not-me')
    expect(container.querySelector('[data-slot="entry-actions"]')).toBeNull()
    unmount()
    window.history.replaceState(null, '', '/auth/email-link?entry=x&token=t1')
    const second = render(
      <Panel><MailLinkPage page="email-link" brand="Sponsors" signInPath="/login" notMe actions="inline" /></Panel>)
    const notMe = await screen.findByTestId('email-link-not-me')
    const actions = second.container.querySelector('[data-slot="entry-actions"]') as HTMLElement
    expect(actions).toHaveAttribute('data-layout', 'inline')
    expect(actions).toContainElement(notMe)
    expect(actions).toContainElement(screen.getByTestId('email-link-start'))
  })

  it('keep the outcome\'s next step, side by side too', async () => {
    window.history.replaceState(null, '', '/auth/verify-email?entry=x&token=t1')
    render(<Panel><MailLinkPage page="verify-email" brand="Sponsors" actions="inline" text="even" /></Panel>)
    const start = await screen.findByTestId('verify-start')
    expect(start.closest('[data-slot="entry-actions"]')).not.toBeNull()
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input instanceof Request ? input.url : input), 'http://localhost').pathname
      if (path === '/api/auth/verify-email/check') return json(200, { passwordRequired: false })
      if (path === '/api/auth/verify-email') return new Response(null, { status: 204 })
      return json(200, { name: 'x', appPath: '/' })
    }))
    await userEvent.click(start)
    const next = await screen.findByTestId('auth-continue')
    expect(next.closest('[data-slot="entry-actions"]')).not.toBeNull()
    expect(screen.getByTestId('verify-state')).toHaveClass('text-[0.9375rem]')
  })
})

describe('axe with the options on', () => {
  for (const dark of [false, true]) {
    it(`passes in the ${dark ? 'dark' : 'light'} appearance`, async () => {
      if (dark) document.documentElement.classList.add('dark')
      try {
        withPasskeys()
        const signIn = render(
          <Panel labels="above">
            <SignInForm brand="Sponsors" returnTo="/" auth={auth()} passkey passkeyHint="Your fingerprint"
              order={['passkey', 'password']} primary="passkey" forgotPassword="field" passwordResetPath="/reset"
              userNameLabel="email" />
          </Panel>,
        )
        await screen.findByTestId('login-passkey')
        await expectAccessible(signIn.container)
        signIn.unmount()
        window.history.replaceState(null, '', '/auth/email-link?entry=x&token=t1')
        const mail = render(
          <Panel><MailLinkPage page="email-link" brand="Sponsors" signInPath="/login" notMe actions="inline" text="even" /></Panel>)
        await screen.findByTestId('email-link-not-me')
        await expectAccessible(mail.container)
      } finally {
        document.documentElement.classList.remove('dark')
      }
    })
  }
})
