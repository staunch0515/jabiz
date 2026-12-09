import { ApiError, configureClient, i18n, session } from '@jabiz/client'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { EmailLinkForm, EmailLinkPanel, MailLinkPage } from './index'
import { AUTH_NAMESPACE } from './messages'

vi.mock('qrcode', () => ({ default: { toCanvas: vi.fn(async () => undefined) } }))

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  })
}

function refused(status: number, ruleCode: string) {
  return new ApiError(status, { status, violations: [{ field: null, ruleCode, message: `${ruleCode} message` }] })
}

/**
 * Answers the entry's settings and accepts every request for a link; with `check`, the link's check answers it, and
 * the entry has one "continue" unless `unified` is false (the link alone, decision D95). Returns the posts made.
 */
function server(check?: Response | (() => Response), unified = check !== undefined) {
  const posts: { path: string; body: unknown }[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)
    const path = new URL(request.url).pathname
    if (request.method === 'GET' && path.startsWith('/api/auth/entries/')) {
      return json(200, { name: path.split('/').pop(), selfRegistration: true, emailLink: true, appPath: '/portal/',
        unifiedSignIn: unified, emailLinkTtlSeconds: 900 })
    }
    const text = await request.text()
    posts.push({ path, body: text ? JSON.parse(text) : undefined })
    if (path === '/api/auth/email-link') return new Response(null, { status: 202, headers: { 'Content-Length': '0' } })
    if (path === '/api/auth/email-link/check' && check) return typeof check === 'function' ? check() : check.clone()
    return json(500, {})
  }))
  return posts
}

const user = () => userEvent.setup()
const link = (token: string | null) => ({ entry: 'portal', token, appPath: '/portal/' })

beforeEach(async () => {
  configureClient({ entry: 'portal' })
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  configureClient({ entry: 'admin' })
  window.history.replaceState(null, '', '/')
  vi.unstubAllGlobals()
})

describe('EmailLinkForm', () => {
  it('asks for a link back to its path, in the interface language, and says the same for every address', async () => {
    const posts = server()
    await act(() => i18n.changeLanguage('ja'))
    const onSent = vi.fn()
    render(<EmailLinkForm to="/portal/p/7" onSent={onSent} />)
    await user().type(screen.getByTestId('email-link-email'), ' ann@example.com {Enter}')
    expect(await screen.findByTestId('email-link-sent')).toHaveTextContent('ann@example.com')
    expect(posts).toEqual([{ path: '/api/auth/email-link',
      body: { email: 'ann@example.com', entry: 'portal', to: '/portal/p/7', locale: 'ja' } }])
    expect(onSent).toHaveBeenCalledWith('ann@example.com')
    await expectAccessible()
    // Another address: the form again.
    await user().click(screen.getByTestId('email-link-again'))
    expect(screen.getByTestId('email-link-email')).toBeInTheDocument()
  })

  it('needs an address', async () => {
    const posts = server()
    render(<EmailLinkForm />)
    await user().click(screen.getByRole('button', { name: 'Send me a link' }))
    expect(await screen.findByText('Enter your e-mail address.')).toBeInTheDocument()
    expect(posts).toEqual([])
  })
})

describe('EmailLinkPanel', () => {
  it('signs in only on the click and goes back to the path of the link', async () => {
    server()
    const signInWithEmailLink = vi.fn(async () => ({ status: 'SIGNED_IN' as const }))
    const onSignedIn = vi.fn()
    render(<EmailLinkPanel brand="Portal" link={link('t1')} to="/portal/p/7?ref=share" onSignedIn={onSignedIn}
      auth={{ signInWithEmailLink, verify: vi.fn() }} />)
    // A mail scanner opening the page uses nothing.
    expect(signInWithEmailLink).not.toHaveBeenCalled()
    await expectAccessible()
    await user().click(screen.getByTestId('email-link-start'))
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/portal/p/7?ref=share'))
    expect(signInWithEmailLink).toHaveBeenCalledExactlyOnceWith('t1')
  })

  it("leads only to paths of the entry's front end", async () => {
    server()
    for (const to of ['//evil.example/', 'https://evil.example/', '/\\evil.example', '/admin/', '/portalx/', null]) {
      const onSignedIn = vi.fn()
      const { unmount } = render(<EmailLinkPanel brand="Portal" link={link('t1')} to={to} onSignedIn={onSignedIn}
        auth={{ signInWithEmailLink: async () => ({ status: 'SIGNED_IN' }), verify: vi.fn() }} />)
      await user().click(screen.getByTestId('email-link-start'))
      await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/portal/'))
      unmount()
    }
  })

  it('asks for the second factor after the link', async () => {
    server()
    const verify = vi.fn(async () => undefined)
    const onSignedIn = vi.fn()
    render(<EmailLinkPanel brand="Portal" link={link('t1')} to="/portal/p/7" onSignedIn={onSignedIn}
      auth={{ signInWithEmailLink: async () => ({ status: 'MFA_REQUIRED', challenge: 'c1' }), verify }} />)
    await user().click(screen.getByTestId('email-link-start'))
    await user().type(await screen.findByRole('textbox', { name: 'Code' }), '123456{Enter}')
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/portal/p/7'))
    expect(verify).toHaveBeenCalledWith('c1', '123456')
  })

  it('says when the sign-in was refused, and offers a new link', async () => {
    server()
    render(<EmailLinkPanel brand="Portal" link={link('t1')} to="/portal/p/7"
      auth={{ signInWithEmailLink: () => Promise.reject(refused(403, 'SIGN_IN_REFUSED')), verify: vi.fn() }} />)
    await user().click(screen.getByTestId('email-link-start'))
    expect(await screen.findByTestId('email-link-state')).toHaveTextContent('You cannot sign in here at the moment.')
    // The link is used: no button to try it again, a form for a new one.
    expect(screen.queryByTestId('email-link-start')).toBeNull()
    expect(screen.getByTestId('email-link-email')).toBeInTheDocument()
    await expectAccessible()
  })

  it('goes back from the second step to asking for a new link', async () => {
    server()
    render(<EmailLinkPanel brand="Portal" link={link('t1')}
      auth={{ signInWithEmailLink: async () => ({ status: 'MFA_REQUIRED', challenge: 'c1' }), verify: vi.fn() }} />)
    await user().click(screen.getByTestId('email-link-start'))
    expect(await screen.findByText('Two-step verification')).toBeInTheDocument()
    await user().click(screen.getByRole('button', { name: 'Back to sign in' }))
    expect(screen.getByTestId('email-link-email')).toBeInTheDocument()
    expect(screen.queryByTestId('email-link-state')).toBeNull()
  })

  it('offers a new link for the same path when the link is no good', async () => {
    const posts = server()
    render(<EmailLinkPanel brand="Portal" link={link('old')} to="/portal/p/7"
      auth={{ signInWithEmailLink: () => Promise.reject(refused(422, 'TOKEN_INVALID')), verify: vi.fn() }} />)
    await user().click(screen.getByTestId('email-link-start'))
    expect(await screen.findByTestId('email-link-state')).toHaveAttribute('data-state', 'invalid')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('This link no longer works')
    await expectAccessible()
    await user().type(screen.getByTestId('email-link-email'), 'ann@example.com')
    await user().click(screen.getByRole('button', { name: 'Send a new sign-in link' }))
    // Sent (17zz36): where it went, as the "continue" page says it.
    expect(await screen.findByTestId('email-link-resent')).toHaveTextContent('ann@example.com')
    expect(posts.at(-1)?.body).toEqual({ email: 'ann@example.com', entry: 'portal', to: '/portal/p/7', locale: 'en' })
    await expectAccessible()
  })

  it("shows the link's address before the click (decision D86)", async () => {
    server(json(200, { signUp: false, join: false, email: 'ann@example.com' }))
    render(<EmailLinkPanel brand="Portal" link={link('t1')}
      auth={{ signInWithEmailLink: vi.fn(), verify: vi.fn() }} />)
    expect(await screen.findByTestId('email-link-address')).toHaveTextContent('ann@example.com')
    expect(screen.getByTestId('email-link-start')).toBeInTheDocument()
    // The address says whose it is: no line about the mailbox's owner (㉟e).
    expect(screen.queryByText('Continue to sign in as the owner of this mailbox.')).toBeNull()
    await expectAccessible()
  })

  // Decision D87, board S2 ⑤: when and from which browser the link was asked for, the time and the browser only.
  const today = (hours: number, minutes: number) => {
    const at = new Date()
    at.setHours(hours, minutes, 0, 0)
    return at.toISOString()
  }

  it('says when and from which browser the link was asked for (decision D87)', async () => {
    server(json(200, { signUp: false, join: false, email: 'ann@example.com', requestedAt: today(12, 58),
      requestedBrowser: 'CHROME', requestedOs: 'MACOS' }))
    render(<EmailLinkPanel brand="Portal" link={link('t1')}
      auth={{ signInWithEmailLink: vi.fn(), verify: vi.fn() }} />)
    // The system is kept for other pages; the line names the browser only.
    expect(await screen.findByTestId('email-link-requested')).toHaveTextContent(/^Requested at 12:58 from Chrome$/)
    await expectAccessible()
  })

  it('says it in the interface language, with the date on another day and without an unknown browser', async () => {
    await act(() => i18n.changeLanguage('zh'))
    server(json(200, { signUp: false, join: false, email: 'ann@example.com', requestedAt: today(12, 58),
      requestedBrowser: 'FIREFOX' }))
    const { unmount } = render(<EmailLinkPanel brand="Portal" link={link('t1')}
      auth={{ signInWithEmailLink: vi.fn(), verify: vi.fn() }} />)
    expect(await screen.findByTestId('email-link-requested')).toHaveTextContent(/^12:58 从 Firefox 请求的$/)
    unmount()

    await act(() => i18n.changeLanguage('en'))
    const earlier = new Date(today(9, 5))
    earlier.setDate(earlier.getDate() - 3)
    server(json(200, { signUp: false, join: false, email: 'ann@example.com', requestedAt: earlier.toISOString(),
      requestedBrowser: 'OTHER', requestedOs: 'OTHER' }))
    render(<EmailLinkPanel brand="Portal" link={link('t2')}
      auth={{ signInWithEmailLink: vi.fn(), verify: vi.fn() }} />)
    const line = await screen.findByTestId('email-link-requested')
    expect(line).toHaveTextContent(`Requested at ${earlier.toLocaleString('en', { month: 'numeric', day: 'numeric',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`)
    expect(line).not.toHaveTextContent('browser')
  })

  it('names the device and today in the frontend\'s words, and its line under the buttons (17zz50, ㉟e)', async () => {
    i18n.addResource('en', AUTH_NAMESPACE, 'emailLink.requestedFromToday', 'Today {{time}} from {{device}}')
    i18n.addResource('en', AUTH_NAMESPACE, 'emailLink.clickNote', 'Only the button signs you in.')
    try {
      server(json(200, { signUp: false, join: false, email: 'ann@example.com', requestedAt: today(14, 3),
        requestedBrowser: 'SAFARI', requestedOs: 'IOS' }))
      render(<EmailLinkPanel brand="Portal" link={link('t1')} notMe signInPath="/login"
        auth={{ signInWithEmailLink: vi.fn(), verify: vi.fn() }} />)
      expect(await screen.findByTestId('email-link-requested')).toHaveTextContent(/^Today 14:03 from Safari on iOS$/)
      const note = screen.getByTestId('email-link-click-note')
      expect(note).toHaveTextContent('Only the button signs you in.')
      expect(screen.getByTestId('email-link-not-me').compareDocumentPosition(note))
        .toBe(Node.DOCUMENT_POSITION_FOLLOWING)
      await expectAccessible()
    } finally {
      i18n.addResource('en', AUTH_NAMESPACE, 'emailLink.requestedFromToday', 'Requested at {{time}} from {{browser}}')
      i18n.addResource('en', AUTH_NAMESPACE, 'emailLink.clickNote', '')
    }
  })

  it('has no line under the buttons by default (17zz50)', async () => {
    server(json(200, { signUp: false, join: false, email: 'ann@example.com' }))
    render(<EmailLinkPanel brand="Portal" link={link('t1')}
      auth={{ signInWithEmailLink: vi.fn(), verify: vi.fn() }} />)
    expect(await screen.findByTestId('email-link-start')).toBeInTheDocument()
    expect(screen.queryByTestId('email-link-click-note')).toBeNull()
  })

  it('shows the line when joining too, and not at all when hidden or not told', async () => {
    server(json(200, { signUp: false, join: true, email: 'ann@example.com', requestedAt: today(8, 7),
      requestedBrowser: 'SAFARI', requestedOs: 'IOS' }))
    const { unmount } = render(<EmailLinkPanel brand="Portal" link={link('t1')}
      auth={{ signInWithEmailLink: vi.fn(), verify: vi.fn() }} />)
    expect(await screen.findByTestId('email-link-requested')).toHaveTextContent('Requested at 08:07 from Safari')
    unmount()

    server(json(200, { signUp: false, join: false, email: 'ann@example.com', requestedAt: today(8, 7),
      requestedBrowser: 'SAFARI' }))
    const hidden = render(<EmailLinkPanel brand="Portal" link={link('t2')} requestedLine={false}
      auth={{ signInWithEmailLink: vi.fn(), verify: vi.fn() }} />)
    expect(await screen.findByTestId('email-link-address')).toBeInTheDocument()
    expect(screen.queryByTestId('email-link-requested')).toBeNull()
    hidden.unmount()

    server(json(200, { signUp: false, join: false, email: 'ann@example.com' }))
    render(<EmailLinkPanel brand="Portal" link={link('t3')}
      auth={{ signInWithEmailLink: vi.fn(), verify: vi.fn() }} />)
    expect(await screen.findByTestId('email-link-address')).toBeInTheDocument()
    expect(screen.queryByTestId('email-link-requested')).toBeNull()
  })

  // Decision D95, board S2 ⑤: an entry with the link alone shows when and from which browser it was asked for too.
  it('says when the link was asked for at an entry with the link alone, and signs in only on the click', async () => {
    const posts = server(json(200, { signUp: false, join: false, email: 'ann@example.com', requestedAt: today(12, 58),
      requestedBrowser: 'CHROME', requestedOs: 'MACOS' }), false)
    const signInWithEmailLink = vi.fn().mockResolvedValue({ status: 'SIGNED_IN' })
    const onSignedIn = vi.fn()
    render(<EmailLinkPanel brand="Portal" link={link('t6')} onSignedIn={onSignedIn}
      auth={{ signInWithEmailLink, verify: vi.fn() }} />)
    expect(await screen.findByTestId('email-link-requested')).toHaveTextContent(/^Requested at 12:58 from Chrome$/)
    // The page as before otherwise: the line about the mailbox's owner, not the address; nothing used yet.
    expect(screen.getByText('Continue to sign in as the owner of this mailbox.')).toBeInTheDocument()
    expect(screen.queryByTestId('email-link-address')).toBeNull()
    expect(posts).toEqual([{ path: '/api/auth/email-link/check', body: { token: 't6' } }])
    expect(signInWithEmailLink).not.toHaveBeenCalled()
    await expectAccessible()
    await user().click(screen.getByTestId('email-link-start'))
    expect(signInWithEmailLink).toHaveBeenCalledWith('t6')
    expect(onSignedIn).toHaveBeenCalledWith('/portal/')
  })

  it('says a link is no good before the click at an entry with the link alone', async () => {
    server(json(422, { status: 422, email: 'ann@example.com',
      violations: [{ field: null, ruleCode: 'TOKEN_INVALID', message: 'Invalid token' }] }), false)
    render(<EmailLinkPanel brand="Portal" link={link('old')}
      auth={{ signInWithEmailLink: vi.fn(), verify: vi.fn() }} />)
    expect(await screen.findByTestId('email-link-email')).toHaveValue('ann@example.com')
    expect(screen.queryByTestId('email-link-start')).toBeNull()
  })

  it('signs in on the click alone when the check cannot answer', async () => {
    server(() => json(500, {}), false)
    render(<EmailLinkPanel brand="Portal" link={link('t7')}
      auth={{ signInWithEmailLink: vi.fn(), verify: vi.fn() }} />)
    await waitFor(() => expect(screen.queryByTestId('email-link-checking')).toBeNull())
    expect(screen.getByTestId('email-link-start')).toBeInTheDocument()
    expect(screen.queryByTestId('email-link-requested')).toBeNull()
  })

  it('fills in the address of a link that no longer works, and says what else there is', async () => {
    server(json(422, { status: 422, email: 'ann@example.com',
      violations: [{ field: null, ruleCode: 'TOKEN_INVALID', message: 'Invalid token' }] }))
    render(<EmailLinkPanel brand="Portal" link={link('old')} signInPath="/login"
      auth={{ signInWithEmailLink: vi.fn(), verify: vi.fn() }} />)
    expect(await screen.findByTestId('email-link-state')).toHaveTextContent(
      'A sign-in link holds for 15 minutes and works once. It may have expired, or been used already.')
    expect(screen.getByTestId('email-link-email')).toHaveValue('ann@example.com')
    expect(screen.getByTestId('email-link-other-ways')).toHaveAttribute('href', '/login')
    expect(screen.getByTestId('email-link-other-device')).toHaveTextContent('That device is signed in.')
    expect(screen.queryByTestId('email-link-start')).toBeNull()
    await expectAccessible()
  })

  it('leaves the address empty when the server does not know the link', async () => {
    server(json(422, { status: 422, violations: [{ field: null, ruleCode: 'TOKEN_INVALID', message: 'Invalid token' }] }))
    render(<EmailLinkPanel brand="Portal" link={link('x')} auth={{ signInWithEmailLink: vi.fn(), verify: vi.fn() }} />)
    expect(await screen.findByTestId('email-link-email')).toHaveValue('')
  })

  it('says it is signing in after the click: the address over three grey lines (17zz50, QuizBuks board ㉟e)', async () => {
    server(json(200, { signUp: false, join: false, email: 'ann@example.com' }))
    render(<EmailLinkPanel brand="Portal" link={link('t5')}
      auth={{ signInWithEmailLink: () => new Promise(() => undefined), verify: vi.fn() }} />)
    expect(await screen.findByTestId('email-link-address')).toHaveTextContent('ann@example.com')
    await user().click(screen.getByTestId('email-link-start'))
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Signing in…')
    const signingIn = screen.getByTestId('email-link-signing-in')
    expect(signingIn).toHaveTextContent('ann@example.com')
    expect(signingIn.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(3)
    expect(screen.queryByTestId('email-link-start')).toBeNull()
    await expectAccessible()
  })

  it('may be tried again after a failure that is not the link', async () => {
    server()
    const signInWithEmailLink = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ status: 'SIGNED_IN' })
    const onSignedIn = vi.fn()
    render(<EmailLinkPanel brand="Portal" link={link('t1')} onSignedIn={onSignedIn}
      auth={{ signInWithEmailLink, verify: vi.fn() }} />)
    await user().click(screen.getByTestId('email-link-start'))
    await user().click(await screen.findByTestId('email-link-retry'))
    await user().click(screen.getByTestId('email-link-start'))
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/portal/'))
  })
})

describe('MailLinkPage', () => {
  it('opens the sign-in link page, keeping the token out of the address bar', async () => {
    server()
    window.history.replaceState(null, '', '/portal/auth/email-link?entry=portal&token=t1&to=%2Fportal%2Fp%2F7')
    render(<MailLinkPage brand="Portal" />)
    expect(screen.getByTestId('email-link-start')).toBeInTheDocument()
    expect(window.location.search).toBe('?entry=portal&to=%2Fportal%2Fp%2F7')
    expect(document.querySelector('meta[name="referrer"]')?.getAttribute('content')).toBe('no-referrer')
  })
})
