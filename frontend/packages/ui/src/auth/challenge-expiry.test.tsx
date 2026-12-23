import { ApiError, configureClient, i18n, keepSignInStep, pendingSignInStep, session } from '@jabiz/client'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { SignInForm } from './index'

/**
 * Decision D103 (staging 2026-12-23): a second step left open past its challenge's time says so, in place of the
 * step, with one button back to the password; never the old QR code or "wrong user name or password".
 */

const T0 = Date.parse('2026-12-23T10:00:00Z')
const FIVE_MINUTES = '2026-12-23T10:05:00Z'
let clock = T0
const now = () => clock

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  })
}

const expiredProblem = () => json(401, { status: 401, violations: [{ field: null, ruleCode: 'CHALLENGE_EXPIRED',
  message: 'This step has timed out. Please sign in again.' }] })

/** Answers the entry's offers and the providers; posts as given by path. */
function server(answers: Record<string, () => Response> = {}) {
  const posts: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)
    const path = new URL(request.url).pathname
    if (request.method === 'GET' && path.startsWith('/api/auth/entries/')) return json(200, { name: 'admin' })
    if (request.method === 'GET' && path === '/api/auth/oidc/providers') return json(200, [])
    posts.push(path)
    return answers[path]?.() ?? json(500, {})
  }))
  return posts
}

const enrolment = () => json(200, { secret: 'JBSWY3DPEHPK3PXP', otpauthUri: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP' })
const user = () => userEvent.setup()
let entryNo = 0

beforeEach(async () => {
  clock = T0
  entryNo += 1
  configureClient({ entry: `expiry${entryNo}` })
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  configureClient({ entry: 'admin' })
  window.sessionStorage.clear()
  window.localStorage.clear()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('a second step whose challenge ran out', () => {
  const signIn = vi.fn()
  const verify = vi.fn()
  beforeEach(() => {
    signIn.mockReset()
    verify.mockReset()
  })

  it('says so on the code step instead of sending the code, and goes back with the user name kept', async () => {
    server()
    signIn.mockResolvedValue({ status: 'MFA_REQUIRED', challenge: 'c1', expiresAt: FIVE_MINUTES, receivedAt: T0 })
    render(<SignInForm brand="Admin" returnTo="/" auth={{ signIn, verify }} providers={[]} now={now} />)
    await user().type(screen.getByRole('textbox', { name: 'User name' }), 'amy')
    await user().type(screen.getByLabelText('Password'), 'secret{Enter}')
    const code = await screen.findByRole('textbox', { name: 'Code' })
    clock = T0 + 33 * 60_000
    await user().type(code, '123456{Enter}')
    expect(await screen.findByTestId('challenge-expired'))
      .toHaveTextContent('More than 5 minutes have passed on this step. Please sign in again.')
    expect(verify).not.toHaveBeenCalled()
    expect(screen.queryByTestId('login-error')).toBeNull()
    expect(screen.queryByRole('textbox', { name: 'Code' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Two-step verification' })).toBeInTheDocument()
    await expectAccessible()

    await user().click(screen.getByRole('button', { name: 'Sign in again' }))
    expect(await screen.findByTestId('login-user-name')).toHaveValue('amy')
    expect(screen.getByLabelText('Password')).toHaveValue('')
    expect(screen.queryByTestId('login-error')).toBeNull()
  })

  it('replaces the enrolment and its QR code when the time passes while the page is away', async () => {
    const posts = server({ '/api/auth/challenge/enroll': enrolment })
    render(<SignInForm brand="Admin" returnTo="/" auth={{ signIn, verify }} providers={[]} now={now}
      initialStep={{ status: 'MFA_ENROLLMENT_REQUIRED', challenge: 'e1', expiresAt: FIVE_MINUTES, receivedAt: T0 }} />)
    await user().click(screen.getByTestId('mfa-start'))
    expect(await screen.findByTestId('mfa-secret')).toBeInTheDocument()
    // Back to the tab 33 minutes later (staging 2026-12-23).
    clock = T0 + 33 * 60_000
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(await screen.findByTestId('challenge-expired')).toHaveTextContent('More than 5 minutes')
    expect(screen.queryByTestId('mfa-qr')).toBeNull()
    expect(screen.queryByTestId('mfa-secret')).toBeNull()
    expect(screen.queryByTestId('mfa-code')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Set up two-step verification' })).toBeInTheDocument()
    expect(posts).toEqual(['/api/auth/challenge/enroll'])
    await expectAccessible()
  })

  it('ends the step on its own once the time is up, checked every second', async () => {
    vi.useFakeTimers({ now: T0 })
    server()
    render(<SignInForm brand="Admin" returnTo="/" auth={{ signIn, verify }} providers={[]}
      initialStep={{ status: 'MFA_REQUIRED', challenge: 'c2', expiresAt: FIVE_MINUTES, receivedAt: T0 }} />)
    expect(screen.getByRole('textbox', { name: 'Code' })).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(4 * 60_000 + 59_000)
    })
    expect(screen.queryByTestId('challenge-expired')).toBeNull()
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByTestId('challenge-expired')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Code' })).toBeNull()
  })

  it('takes the server\'s word when this device thinks there is time left, without the old QR code', async () => {
    server({ '/api/auth/challenge/enroll': enrolment, '/api/auth/challenge/enroll/confirm': expiredProblem })
    render(<SignInForm brand="Admin" returnTo="/" auth={{ signIn, verify }} providers={[]} now={now}
      initialStep={{ status: 'MFA_ENROLLMENT_REQUIRED', challenge: 'e2', expiresAt: FIVE_MINUTES, receivedAt: T0 }} />)
    await user().click(screen.getByTestId('mfa-start'))
    await user().type(await screen.findByTestId('mfa-code'), '123456')
    await user().click(screen.getByTestId('mfa-confirm'))
    expect(await screen.findByTestId('challenge-expired')).toHaveTextContent('More than 5 minutes')
    expect(screen.queryByTestId('mfa-qr')).toBeNull()
    expect(screen.queryByTestId('mfa-error')).toBeNull()
    expect(screen.queryByText(/password/i)).toBeNull()
  })

  it('says it in general words when the step\'s length is not known', async () => {
    server()
    verify.mockRejectedValue(new ApiError(401, { violations: [{ field: null, ruleCode: 'CHALLENGE_EXPIRED',
      message: 'This step has timed out. Please sign in again.' }] }))
    render(<SignInForm brand="Admin" returnTo="/" auth={{ signIn, verify }} providers={[]} now={now}
      initialStep={{ status: 'MFA_REQUIRED', challenge: 'c3' }} />)
    await user().type(screen.getByRole('textbox', { name: 'Code' }), '123456{Enter}')
    expect(await screen.findByTestId('challenge-expired'))
      .toHaveTextContent('This step has timed out. Please sign in again.')
    expect(screen.queryByTestId('login-error')).toBeNull()
  })

  it('forgets a resumed step that ran out', async () => {
    server()
    // Kept by the provider's return a moment ago, on this device's own clock.
    const at = Date.now()
    const expiresAt = new Date(at + 5 * 60_000).toISOString()
    keepSignInStep({ status: 'MFA_REQUIRED', challenge: 'kept', expiresAt, receivedAt: at }, '/p/1', at)
    expect(pendingSignInStep(at)?.step).toEqual({ status: 'MFA_REQUIRED', challenge: 'kept', expiresAt, receivedAt: at })
    verify.mockRejectedValue(new ApiError(401, { violations: [{ field: null, ruleCode: 'CHALLENGE_EXPIRED',
      message: 'x' }] }))
    render(<SignInForm brand="Admin" returnTo="/" auth={{ signIn, verify }} providers={[]} resumeStep />)
    await user().type(await screen.findByRole('textbox', { name: 'Code' }), '123456{Enter}')
    expect(await screen.findByTestId('challenge-expired')).toBeInTheDocument()
    expect(pendingSignInStep()).toBeNull()
  })

  it('leaves the deadline to the server when this device\'s clock is off', async () => {
    server()
    verify.mockResolvedValue(undefined)
    // Already past when it arrived: the clock is ahead, not the step over.
    render(<SignInForm brand="Admin" returnTo="/" auth={{ signIn, verify }} providers={[]} now={now} onSignedIn={vi.fn()}
      initialStep={{ status: 'MFA_REQUIRED', challenge: 'c4', expiresAt: FIVE_MINUTES, receivedAt: T0 + 10 * 60_000 }} />)
    clock = T0 + 11 * 60_000
    await user().type(screen.getByRole('textbox', { name: 'Code' }), '123456{Enter}')
    await waitFor(() => expect(verify).toHaveBeenCalledWith('c4', '123456'))
    expect(screen.queryByTestId('challenge-expired')).toBeNull()
  })

  it('keeps a wrong code a refusal as before', async () => {
    server()
    verify.mockRejectedValue(new ApiError(401, { violations: [{ field: null, ruleCode: 'LOGIN_FAILED',
      message: 'The user name or password is incorrect, or the account cannot sign in right now.' }] }))
    render(<SignInForm brand="Admin" returnTo="/" auth={{ signIn, verify }} providers={[]} now={now}
      initialStep={{ status: 'MFA_REQUIRED', challenge: 'c5', expiresAt: FIVE_MINUTES, receivedAt: T0 }} />)
    await user().type(screen.getByRole('textbox', { name: 'Code' }), '000000{Enter}')
    expect(await screen.findByTestId('login-error')).toBeInTheDocument()
    expect(screen.queryByTestId('challenge-expired')).toBeNull()
  })

  it('says it in Chinese and Japanese', async () => {
    server()
    await act(() => i18n.changeLanguage('zh'))
    const zh = render(<SignInForm brand="Admin" returnTo="/" auth={{ signIn, verify }} providers={[]} now={now}
      initialStep={{ status: 'MFA_REQUIRED', challenge: 'c6', expiresAt: FIVE_MINUTES, receivedAt: T0 }} />)
    clock = T0 + 6 * 60_000
    await user().type(screen.getByRole('textbox', { name: '验证码' }), '123456{Enter}')
    expect(await screen.findByTestId('challenge-expired')).toHaveTextContent('这一步已超过 5 分钟，请重新登录。')
    expect(screen.getByRole('button', { name: '重新登录' })).toBeInTheDocument()
    zh.unmount()
    clock = T0
    await act(() => i18n.changeLanguage('ja'))
    render(<SignInForm brand="Admin" returnTo="/" auth={{ signIn, verify }} providers={[]} now={now}
      initialStep={{ status: 'MFA_REQUIRED', challenge: 'c7', expiresAt: FIVE_MINUTES, receivedAt: T0 }} />)
    clock = T0 + 6 * 60_000
    await user().type(screen.getByRole('textbox', { name: 'コード' }), '123456{Enter}')
    expect(await screen.findByTestId('challenge-expired')).toHaveTextContent('5 分以上たちました')
    expect(screen.getByRole('button', { name: 'もう一度ログイン' })).toBeInTheDocument()
  })
})
