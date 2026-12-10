import { configureClient, i18n, session } from '@jabiz/client'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { AUTH_NAMESPACE, EntryLayoutProvider, MailLinkPage, SignUpForm } from './index'

/*
 * Phase 17zz54 (QuizBuks sponsor boards S1b ③ and S2 ⑥): a sign-up page whose password is the account's first says
 * "enter your password" when it is left empty, the name can be required, and a password reset link that is no good
 * offers only the way back to signing in where the frontend asks for that (`invalidLink="signIn"`).
 */

let entryNo = 0
let resetValid = true

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(async () => {
  entryNo += 1
  resetValid = true
  configureClient({ entry: `forms${entryNo}` })
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)
    const path = new URL(request.url, 'http://localhost').pathname
    if (path.startsWith('/api/auth/entries/')) {
      return json(200, { name: path.split('/').pop(), appPath: '/', selfRegistration: true, passwordMinLength: 10,
        emailLinkTtlSeconds: 1800 })
    }
    if (path === '/api/auth/oidc/providers') return json(200, [])
    if (path === '/api/auth/password-reset/check') {
      return resetValid ? json(200, { email: 'chen@example.com' })
        : json(422, { status: 422, violations: [{ field: null, ruleCode: 'TOKEN_INVALID', message: 'x' }] })
    }
    return json(500, {})
  }))
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  configureClient({ entry: 'admin' })
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

const word = (key: string) => i18n.t(key, { ns: AUTH_NAMESPACE })

function Panel({ children }: { children: React.ReactNode }) {
  return <EntryLayoutProvider look="panel" brand="Sponsors">{children}</EntryLayoutProvider>
}

describe('the sign-up form left empty', () => {
  it('asks for "your password" where the field is named "Password", and a new one otherwise', async () => {
    const submit = vi.fn()
    const { container, unmount } = render(
      <Panel><SignUpForm brand="Sponsors" confirmPassword={false} passwordLabel="password" submit={submit} /></Panel>)
    await userEvent.click(container.querySelector('button[type="submit"]') as HTMLElement)
    expect(await screen.findByText(word('login.passwordRequired'))).toBeInTheDocument()
    expect(screen.queryByText(word('account.passwordRequired'))).toBeNull()
    expect(submit).not.toHaveBeenCalled()
    unmount()

    const second = render(<Panel><SignUpForm brand="Sponsors" confirmPassword={false} submit={submit} /></Panel>)
    await userEvent.click(second.container.querySelector('button[type="submit"]') as HTMLElement)
    expect(await screen.findByText(word('account.passwordRequired'))).toBeInTheDocument()
  })

  it('asks for the name only with `nameRequired`', async () => {
    const submit = vi.fn()
    const { container, unmount } = render(
      <Panel><SignUpForm brand="Sponsors" confirmPassword={false} nameRequired submit={submit} /></Panel>)
    await userEvent.type(screen.getByPlaceholderText(word('account.email')), 'chen@example.com')
    await userEvent.type(screen.getByTestId('new-password'), 'a-long-password-1')
    // Blanks are no name.
    await userEvent.type(screen.getByPlaceholderText(word('signUp.displayName')), '   ')
    await userEvent.click(container.querySelector('button[type="submit"]') as HTMLElement)
    expect(await screen.findByText(word('signUp.displayNameRequired'))).toBeInTheDocument()
    expect(submit).not.toHaveBeenCalled()
    await expectAccessible(container)
    unmount()

    const second = render(<Panel><SignUpForm brand="Sponsors" confirmPassword={false} submit={submit} /></Panel>)
    await userEvent.type(screen.getByPlaceholderText(word('account.email')), 'chen@example.com')
    await userEvent.type(screen.getByTestId('new-password'), 'a-long-password-1')
    await userEvent.click(second.container.querySelector('button[type="submit"]') as HTMLElement)
    await vi.waitFor(() => expect(submit).toHaveBeenCalledOnce())
    expect(screen.queryByText(word('signUp.displayNameRequired'))).toBeNull()
  })
})

describe('a password reset link that is no good', () => {
  it('offers only the way back to signing in with `invalidLink="signIn"`', async () => {
    resetValid = false
    window.history.replaceState(null, '', '/auth/password-reset?entry=x&token=t1')
    const { container } = render(
      <Panel><MailLinkPage page="password-reset" brand="Sponsors" signInPath="/login" invalidLink="signIn" /></Panel>)
    expect(await screen.findByTestId('reset-state')).toHaveTextContent(word('account.invalidBody'))
    expect(screen.getByRole('heading', { name: word('account.invalidTitle') })).toBeInTheDocument()
    expect(screen.getByTestId('invalid-link-back')).toHaveTextContent(word('account.backToSignIn'))
    expect(screen.queryByTestId('reset-send-link')).toBeNull()
    expect(screen.queryByTestId('new-password')).toBeNull()
    await expectAccessible(container)
  })

  it('offers a new link by default, as before', async () => {
    resetValid = false
    window.history.replaceState(null, '', '/auth/password-reset?entry=x&token=t1')
    render(<Panel><MailLinkPage page="password-reset" brand="Sponsors" signInPath="/login" /></Panel>)
    expect(await screen.findByTestId('reset-send-link')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: word('reset.confirmTitle') })).toBeInTheDocument()
    expect(screen.queryByTestId('invalid-link-back')).toBeNull()
  })
})
