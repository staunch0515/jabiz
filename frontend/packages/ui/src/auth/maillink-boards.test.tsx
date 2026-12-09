import { configureClient, handedSignInAddress, i18n, session } from '@jabiz/client'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { EntryLayoutProvider, MailLinkPage } from './index'
import { AUTH_NAMESPACE } from './messages'

/*
 * Phase 17zz50: the mail-link pages as QuizBuks boards ㉟g ㉟h ㉟m draw them — the verification link's address, the main
 * button, a line under the page, the verified page's ✓ with the address and where it leads; a reset link that is no
 * good offers a whole button. Off by default where it changes a page of before (`verifiedSign`, `verifiedPath`).
 */

let entryNo = 0
let verifyCheck: unknown = { passwordRequired: false, ownSession: false, email: 'new@example.com' }
let invalid = false

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(async () => {
  entryNo += 1
  invalid = false
  verifyCheck = { passwordRequired: false, ownSession: false, email: 'new@example.com' }
  configureClient({ entry: `boards${entryNo}` })
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)
    const path = new URL(request.url, 'http://localhost').pathname
    if (path.startsWith('/api/auth/entries/')) return json(200, { name: path.split('/').pop(), appPath: '/', passwordMinLength: 10 })
    if (invalid) return json(422, { status: 422, violations: [{ field: null, ruleCode: 'TOKEN_INVALID', message: 'x' }] })
    if (path === '/api/auth/verify-email/check') return json(200, verifyCheck)
    if (path === '/api/auth/verify-email') return new Response(null, { status: 204 })
    if (path === '/api/auth/password-reset/check') return json(200, { email: 'ann@example.com' })
    if (path === '/api/auth/password-reset/confirm') return new Response(null, { status: 204 })
    return json(500, {})
  }))
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  configureClient({ entry: 'admin' })
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
  i18n.addResource('en', AUTH_NAMESPACE, 'account.verifyNotYou', '')
})

const open = (children: React.ReactNode) => <EntryLayoutProvider look="open" brand="Learn">{children}</EntryLayoutProvider>

describe('the verification link (QuizBuks boards ㉟g ㉟h)', () => {
  it('shows the address the link was mailed to, a grey line until it is known, and the main button', async () => {
    let answer: (r: Response) => void = () => undefined
    vi.mocked(fetch).mockImplementationOnce(() => new Promise((resolve) => { answer = resolve }))
    window.history.replaceState(null, '', '/auth/verify-email?entry=x&token=t1')
    const { container } = render(open(<MailLinkPage page="verify-email" brand="Learn" verifiedSign />))
    expect(screen.getByTestId('verify-address-loading')).toBeInTheDocument()
    act(() => answer(json(200, verifyCheck)))
    expect(await screen.findByTestId('verify-address')).toHaveTextContent('new@example.com')
    expect(screen.queryByTestId('verify-address-loading')).toBeNull()
    await waitFor(() => expect(screen.getByTestId('verify-start')).toBeEnabled(), { timeout: 4000 })
    expect(screen.getByTestId('verify-start')).toHaveClass('bg-foreground')
    // ㉟g: the sentence under the address is grey.
    expect(screen.getByTestId('verify-state')).toHaveClass('text-muted-foreground')
    // Nothing under the page by default.
    expect(screen.queryByTestId('verify-not-you')).toBeNull()
    await expectAccessible(container)
  })

  it('says the frontend\'s line under the page while the link waits', async () => {
    i18n.addResource('en', AUTH_NAMESPACE, 'account.verifyNotYou', 'Not your change? Ignore the mail.')
    window.history.replaceState(null, '', '/auth/verify-email?entry=x&token=t1')
    render(open(<MailLinkPage page="verify-email" brand="Learn" />))
    expect(await screen.findByTestId('verify-not-you')).toHaveTextContent('Not your change? Ignore the mail.')
    await waitFor(() => expect(screen.getByTestId('verify-start')).toBeEnabled(), { timeout: 4000 })
    await userEvent.click(screen.getByTestId('verify-start'))
    await screen.findByTestId('auth-continue')
    expect(screen.queryByTestId('verify-not-you')).toBeNull()
  })

  it('says the verified address under a ✓ and leads where the frontend asks, as the main button', async () => {
    window.history.replaceState(null, '', '/auth/verify-email?entry=x&token=t1')
    const { container } = render(open(
      <MailLinkPage page="verify-email" brand="Learn" verifiedSign verifiedPath="/account/security" />))
    await waitFor(() => expect(screen.getByTestId('verify-start')).toBeEnabled(), { timeout: 4000 })
    await userEvent.click(screen.getByTestId('verify-start'))
    const state = await screen.findByTestId('verify-state')
    expect(state.tagName).toBe('P')
    expect(state).toHaveTextContent('Your e-mail address new@example.com is verified.')
    expect(screen.getByTestId('verified-address').tagName).toBe('B')
    expect(container.querySelector('[data-slot="entry-title-icon"]')).toHaveAttribute('data-icon', 'ok')
    expect(screen.queryByRole('alert')).toBeNull()
    const next = screen.getByTestId('auth-continue')
    expect(next).toHaveAttribute('href', '/account/security')
    expect(next).toHaveClass('bg-foreground')
    await expectAccessible(container)
  })

  it('keeps the pages of before by default: no address though the check gives it, the notice box, the frontend\'s words',
    async () => {
    // The check answers the address (D93); a frontend without `verifiedSign` (QuizBuks S2 ②) keeps `account.verified`.
    window.history.replaceState(null, '', '/auth/verify-email?entry=x&token=t1')
    const { container } = render(open(<MailLinkPage page="verify-email" brand="Learn" />))
    expect(screen.queryByTestId('verify-address-loading')).toBeNull()
    await waitFor(() => expect(screen.getByTestId('verify-start')).toBeEnabled(), { timeout: 4000 })
    expect(screen.queryByTestId('verify-address')).toBeNull()
    await userEvent.click(screen.getByTestId('verify-start'))
    expect(await screen.findByRole('status')).toHaveTextContent('Your e-mail address is verified.')
    expect(screen.queryByTestId('verified-address')).toBeNull()
    expect(container).not.toHaveTextContent('new@example.com')
    expect(container.querySelector('[data-slot="entry-title-icon"]')).toBeNull()
    expect(screen.getByTestId('auth-continue')).toHaveAttribute('href', '/')
    expect(screen.getByTestId('auth-continue')).not.toHaveClass('bg-foreground')
  })
})

describe('a reset link that is no good (QuizBuks board ㉟m)', () => {
  it('offers a new link as a whole button, not a loose link', async () => {
    invalid = true
    window.history.replaceState(null, '', '/auth/password-reset?entry=x&token=t1')
    const { container } = render(open(<MailLinkPage page="password-reset" brand="Learn" />))
    const again = await screen.findByTestId('reset-send-link')
    expect(again).toHaveAttribute('data-slot', 'button')
    expect(again).toHaveAttribute('href', '/auth/password-reset?entry=x')
    await expectAccessible(container)
  })
})

describe('a new password set (QuizBuks board ㉟m, v249; no session opens, D36 item 5)', () => {
  async function setPassword() {
    // The address the link was mailed to is shown first (D86), then the fields are typed into.
    await screen.findByTestId('reset-for')
    await userEvent.type(screen.getByTestId('new-password'), 'a-new-password-1')
    await userEvent.type(screen.getByTestId('new-password-confirm'), 'a-new-password-1')
    await userEvent.click(screen.getByRole('button', { name: 'Set the new password' }))
  }

  it('says so under a ✓ with the address, the other devices signed out, and leads to the sign-in with it', async () => {
    const entry = `boards${entryNo}`
    window.history.replaceState(null, '', `/auth/password-reset?entry=${entry}&token=t1`)
    const onNavigate = vi.fn()
    const { container } = render(open(
      <MailLinkPage page="password-reset" brand="Learn" resetSignIn signInPath="/login" onNavigate={onNavigate} />))
    await setPassword()
    const state = await screen.findByTestId('reset-state')
    expect(state).toHaveTextContent('Sign in with ann@example.com and the new password.')
    expect(screen.getByTestId('reset-address').tagName).toBe('B')
    expect(screen.getByTestId('reset-signed-out')).toHaveTextContent('This account is signed out on its other devices.')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('New password set')
    // v249: a ringed ✓ in the title's line, not the round sign above it.
    const sign = container.querySelector('[data-slot="entry-title-icon"]')
    expect(sign).toHaveAttribute('data-icon', 'ok')
    expect(sign?.closest('h2')).toBe(screen.getByRole('heading', { level: 2 }))
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/^New password set$/)
    expect(screen.queryByRole('alert')).toBeNull()
    const next = screen.getByTestId('reset-sign-in')
    expect(next).toHaveTextContent('Sign in')
    expect(next).toHaveAttribute('href', '/login')
    expect(next).toHaveClass('bg-foreground')
    // The address goes to the sign-in in this tab only when the button is pressed; never in the address bar.
    expect(handedSignInAddress(entry)).toBeNull()
    await userEvent.click(next)
    expect(onNavigate).toHaveBeenCalledWith('/login')
    expect(handedSignInAddress(entry)).toBe('ann@example.com')
    await expectAccessible(container)
    sessionStorage.clear()
  })

  it('keeps the notice box and "sign in" by default', async () => {
    window.history.replaceState(null, '', '/auth/password-reset?entry=x&token=t1')
    const { container } = render(open(<MailLinkPage page="password-reset" brand="Learn" />))
    await setPassword()
    expect(await screen.findByTestId('reset-state')).toHaveTextContent('Your password has been changed')
    expect(screen.queryByTestId('reset-sign-in')).toBeNull()
    expect(container.querySelector('[data-slot="entry-title-icon"]')).toBeNull()
  })
})
