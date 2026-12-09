import { configureClient, i18n, session } from '@jabiz/client'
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
