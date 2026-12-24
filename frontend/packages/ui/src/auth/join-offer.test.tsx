import { ApiError, configureClient, i18n, session } from '@jabiz/client'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { SignInForm } from './index'

/**
 * Decision D104 (staging 2026-12-23): an account whose password (and code) is right but which lacks the entry's roles
 * is offered to join right there: one line and "join and sign in" in place of the form, no mailed link.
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

function problem(status: number, ruleCode: string, message: string, extra: Record<string, unknown> = {}) {
  return new ApiError(status, { status, violations: [{ field: null, ruleCode, message }], ...extra })
}

const offer = (challenge = 'j1') => problem(401, 'JOIN_AVAILABLE', 'This account has not joined here yet.',
  { challenge, challengeExpiresAt: FIVE_MINUTES })

function server() {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)
    const path = new URL(request.url).pathname
    if (request.method === 'GET' && path.startsWith('/api/auth/entries/')) return json(200, { name: 'sponsor' })
    if (request.method === 'GET' && path === '/api/auth/oidc/providers') return json(200, [])
    return json(500, {})
  }))
}

const user = () => userEvent.setup()
let entryNo = 0

const signIn = vi.fn()
const verify = vi.fn()
const joinAndSignIn = vi.fn()
const onSignedIn = vi.fn()

beforeEach(async () => {
  clock = T0
  entryNo += 1
  configureClient({ entry: `join${entryNo}` })
  signIn.mockReset()
  verify.mockReset()
  joinAndSignIn.mockReset()
  onSignedIn.mockReset()
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
  server()
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  session.clear()
  configureClient({ entry: 'admin' })
  window.sessionStorage.clear()
  window.localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function signInAs(name: string) {
  await user().type(screen.getByRole('textbox', { name: 'User name' }), name)
  await user().type(screen.getByLabelText('Password'), 'secret{Enter}')
}

function form(props: Partial<Parameters<typeof SignInForm>[0]> = {}) {
  return render(<SignInForm brand="Sponsor" returnTo="/console" auth={{ signIn, verify, joinAndSignIn }}
    providers={[]} now={now} onSignedIn={onSignedIn} {...props} />)
}

describe('a sign-in that may join the entry', () => {
  it('offers the join in place of the form and signs in with it', async () => {
    signIn.mockRejectedValue(offer())
    joinAndSignIn.mockResolvedValue({ status: 'SIGNED_IN' })
    form()
    await signInAs('official')

    expect(await screen.findByTestId('join-offer'))
      .toHaveTextContent('This account has not joined here yet. Join to sign in with the same account.')
    // The same frame under a title of its own (the sign-in's says nothing of joining); the form, any refusal, gone.
    expect(screen.getByRole('heading', { name: 'Join' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Password')).toBeNull()
    expect(screen.queryByTestId('login-error')).toBeNull()
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(
      expect.arrayContaining(['Join and sign in', 'Back to sign in']))
    await expectAccessible()

    await user().click(screen.getByRole('button', { name: 'Join and sign in' }))
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/console'))
    expect(joinAndSignIn).toHaveBeenCalledWith('j1')
  })

  it("says the entry's own line, in the page's language", async () => {
    await act(() => i18n.changeLanguage('zh'))
    signIn.mockRejectedValue(offer())
    form({ joinOffer: '这个账号还不是发起方。加入后即可用同一账号登录。' })
    await user().type(screen.getByRole('textbox', { name: '用户名' }), 'official')
    await user().type(screen.getByLabelText('密码'), 'secret{Enter}')
    expect(await screen.findByTestId('join-offer')).toHaveTextContent('这个账号还不是发起方。加入后即可用同一账号登录。')
    expect(screen.getByRole('button', { name: '加入并登录' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '返回登录' })).toBeInTheDocument()
  })

  it('goes back to the password with the user name kept', async () => {
    signIn.mockRejectedValue(offer())
    form()
    await signInAs('official')
    await user().click(await screen.findByRole('button', { name: 'Back to sign in' }))
    expect(await screen.findByTestId('login-user-name')).toHaveValue('official')
    expect(screen.getByLabelText('Password')).toHaveValue('')
    expect(joinAndSignIn).not.toHaveBeenCalled()
  })

  it("takes the entry's own line and title", async () => {
    signIn.mockRejectedValue(offer())
    form({ joinOffer: 'This account is not a Sponsor yet.', joinTitle: 'Join as a Sponsor' })
    await signInAs('official')
    expect(await screen.findByTestId('join-offer')).toHaveTextContent('This account is not a Sponsor yet.')
    expect(screen.getByRole('heading', { name: 'Join as a Sponsor' })).toBeInTheDocument()
  })

  it('is offered after the code of an account with a second factor', async () => {
    signIn.mockResolvedValue({ status: 'MFA_REQUIRED', challenge: 'c1', expiresAt: FIVE_MINUTES, receivedAt: T0 })
    verify.mockRejectedValue(offer('j2'))
    joinAndSignIn.mockResolvedValue({ status: 'SIGNED_IN' })
    form()
    await signInAs('official')
    await user().type(await screen.findByRole('textbox', { name: 'Code' }), '123456{Enter}')
    expect(await screen.findByTestId('join-offer')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Join' })).toBeInTheDocument()
    await user().click(screen.getByRole('button', { name: 'Join and sign in' }))
    await waitFor(() => expect(onSignedIn).toHaveBeenCalled())
    expect(joinAndSignIn).toHaveBeenCalledWith('j2')
  })

  it('goes on to the enrolment a new role requires', async () => {
    signIn.mockRejectedValue(offer())
    joinAndSignIn.mockResolvedValue({ status: 'MFA_ENROLLMENT_REQUIRED', challenge: 'e1', expiresAt: FIVE_MINUTES,
      receivedAt: T0 })
    form()
    await signInAs('official')
    await user().click(await screen.findByRole('button', { name: 'Join and sign in' }))
    expect(await screen.findByTestId('mfa-enroll')).toBeInTheDocument()
    expect(onSignedIn).not.toHaveBeenCalled()
  })

  it('says the time has passed instead of joining, by the clock or by the server', async () => {
    signIn.mockRejectedValue(offer())
    form()
    await signInAs('official')
    await screen.findByTestId('join-offer')
    clock = T0 + 6 * 60_000
    await user().click(screen.getByRole('button', { name: 'Join and sign in' }))
    expect(await screen.findByTestId('challenge-expired')).toBeInTheDocument()
    expect(joinAndSignIn).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Join' })).toBeInTheDocument()

    await user().click(screen.getByRole('button', { name: 'Sign in again' }))
    clock = T0
    joinAndSignIn.mockRejectedValue(problem(401, 'CHALLENGE_EXPIRED', 'This step has timed out.'))
    await signInAs('x')
    await user().click(await screen.findByRole('button', { name: 'Join and sign in' }))
    expect(await screen.findByTestId('challenge-expired')).toBeInTheDocument()
  })

  it("shows the join's refusal on the step", async () => {
    signIn.mockRejectedValue(offer())
    joinAndSignIn.mockRejectedValue(problem(422, 'PROTECTED_CHANGE_REQUIRES_APPROVAL', 'This needs approval.'))
    form()
    await signInAs('official')
    await user().click(await screen.findByRole('button', { name: 'Join and sign in' }))
    expect(await screen.findByTestId('login-error')).toHaveTextContent('This needs approval.')
    expect(screen.getByTestId('join-offer')).toBeInTheDocument()
    expect(onSignedIn).not.toHaveBeenCalled()
  })

  it('stays a refusal where the session cannot join', async () => {
    signIn.mockRejectedValue(offer())
    render(<SignInForm brand="Sponsor" returnTo="/" auth={{ signIn, verify }} providers={[]} now={now} />)
    await signInAs('official')
    expect(await screen.findByTestId('login-error')).toBeInTheDocument()
    expect(screen.queryByTestId('join-offer')).toBeNull()
  })
})
