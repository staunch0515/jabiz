import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../i18n'
import { expectAccessible } from '@jabiz/ui/testing'
import JoinPage from './JoinPage'
import PasswordResetPage from './PasswordResetPage'
import VerifyEmailPage from './VerifyEmailPage'
import InvitationPage from './InvitationPage'
import PasskeyConfirmPage from './PasskeyConfirmPage'

type Answer = { status: number; body?: unknown }

/** Answers the account endpoints as given, by path; the entry is the portal's. Returns the posts made. */
function server(answers: Record<string, Answer | Answer[]>) {
  const posts: { path: string; body: unknown }[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: Request) => {
    const path = new URL(input.url).pathname
    if (input.method === 'GET' && path.startsWith('/api/auth/entries/')) {
      return json(200, { name: 'portal', selfRegistration: true, requireVerifiedEmail: true, appPath: '/portal/' })
    }
    posts.push({ path, body: await input.json() })
    const planned = answers[path]
    const answer = Array.isArray(planned) ? planned.shift() : planned
    if (!answer) return json(500, {})
    return answer.body === undefined
      ? new Response(null, { status: answer.status, headers: { 'Content-Length': '0' } })
      : json(answer.status, answer.body)
  }))
  return posts
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  })
}

function problem(status: number, ruleCode: string, field?: string) {
  return { status, body: { status, violations: [{ field, ruleCode, message: `${ruleCode} message` }] } }
}

function page(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/auth/verify-email" element={<VerifyEmailPage />} />
          <Route path="/auth/join" element={<JoinPage />} />
          <Route path="/auth/password-reset" element={<PasswordResetPage />} />
          <Route path="/auth/invitation" element={<InvitationPage />} />
          <Route path="/auth/passkey-confirm" element={<PasskeyConfirmPage />} />
          <Route path="/login" element={<div data-testid="login" />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function type(placeholder: string, value: string) {
  fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } })
}

describe('account pages', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('VerifyEmailPage', () => {
    // The page checks the link on opening (decision D89): the button is there once that answered.
    const startVerifying = async () => {
      await waitFor(() => expect((screen.getByTestId('verify-start') as HTMLButtonElement).disabled).toBe(false))
      fireEvent.click(screen.getByTestId('verify-start'))
    }

    it('uses nothing until asked, keeps the token out of the address bar and sends no referrer', async () => {
      window.history.replaceState(null, '', '/auth/verify-email?entry=portal&token=tok-1')
      const posts = server({
        '/api/auth/verify-email/check': { status: 200, body: { passwordRequired: false } },
        '/api/auth/verify-email': { status: 204 },
      })
      const { container, unmount } = page('/auth/verify-email?entry=portal&token=tok-1')
      expect(window.location.search).toBe('?entry=portal')
      expect(document.querySelector('meta[name="referrer"]')?.getAttribute('content')).toBe('no-referrer')
      // Only checked (a dry run) on opening.
      await waitFor(() => expect(posts).toHaveLength(1))
      expect(posts).toEqual([{ path: '/api/auth/verify-email/check', body: { token: 'tok-1' } }])

      await startVerifying()
      await waitFor(() => expect(screen.getByTestId('verify-state').textContent).toContain('is verified'))
      expect(posts).toEqual([
        { path: '/api/auth/verify-email/check', body: { token: 'tok-1' } },
        { path: '/api/auth/verify-email/check', body: { token: 'tok-1' } },
        { path: '/api/auth/verify-email', body: { token: 'tok-1' } },
      ])
      await waitFor(() => expect(screen.getByTestId('auth-continue').getAttribute('href')).toBe('/portal/'))
      await expectAccessible(container)
      unmount()
      expect(document.querySelector('meta[name="referrer"]')).toBeNull()
      window.history.replaceState(null, '', '/')
    })

    it('asks an account nobody verified for its password, or a new one that takes it over', async () => {
      const posts = server({
        '/api/auth/verify-email/check': { status: 200, body: { passwordRequired: true } },
        '/api/auth/verify-email': [problem(422, 'PASSWORD_INCORRECT', 'password'), { status: 204 }],
      })
      const { container } = page('/auth/verify-email?entry=portal&token=t2')
      await startVerifying()
      expect(await screen.findByTestId('verify-password-hint')).toBeTruthy()
      await expectAccessible(container)

      type('Password', 'wrong one')
      fireEvent.click(screen.getByRole('button', { name: 'Verify my address' }))
      expect(await screen.findByText('PASSWORD_INCORRECT message')).toBeTruthy()

      fireEvent.click(screen.getByTestId('verify-mode'))
      type('New password', 'correct horse battery')
      type('Repeat the new password', 'correct horse battery')
      fireEvent.click(screen.getByRole('button', { name: 'Verify my address' }))
      await waitFor(() => expect(screen.getByTestId('verify-state').textContent).toContain('is verified'))
      expect(posts.slice(2)).toEqual([
        { path: '/api/auth/verify-email', body: { token: 't2', password: 'wrong one' } },
        { path: '/api/auth/verify-email', body: { token: 't2', newPassword: 'correct horse battery' } },
      ])
    })

    it('offers a new link for a link that is no good, answered alike for every address', async () => {
      const posts = server({
        '/api/auth/verify-email/check': problem(422, 'TOKEN_INVALID'),
        '/api/auth/verify-email/resend': { status: 202 },
      })
      page('/auth/verify-email?entry=portal&token=old')
      // Said on opening, without a click.
      await waitFor(() => expect(screen.getByTestId('verify-state').textContent).toContain('invalid'))
      type('E-mail address', ' ann@example.com ')
      fireEvent.click(screen.getByRole('button', { name: 'Send a new link' }))
      await waitFor(() => expect(screen.getByTestId('resend-state').textContent).toContain('If the address'))
      expect(posts[1]).toEqual({ path: '/api/auth/verify-email/resend', body: { email: 'ann@example.com', entry: 'portal' } })
    })

    it('lets the person try again after a failure that is not the link', async () => {
      const posts = server({
        '/api/auth/verify-email/check': [{ status: 200, body: { passwordRequired: false } },
          { status: 503, body: { status: 503 } }, { status: 200, body: { passwordRequired: false } }],
        '/api/auth/verify-email': { status: 204 },
      })
      page('/auth/verify-email?entry=portal&token=t3')
      await startVerifying()
      fireEvent.click(await screen.findByTestId('verify-retry'))
      await startVerifying()
      await waitFor(() => expect(screen.getByTestId('verify-state').textContent).toContain('is verified'))
      expect(posts).toHaveLength(4)
    })

    it('sends nothing without a token and keeps to entries of a proper name', async () => {
      const posts = server({})
      page('/auth/verify-email?entry=../evil')
      expect(screen.getByTestId('verify-state').textContent).toContain('invalid')
      type('E-mail address', 'ann@example.com')
      fireEvent.click(screen.getByRole('button', { name: 'Send a new link' }))
      await waitFor(() => expect(posts).toHaveLength(1))
      expect(posts[0].body).toEqual({ email: 'ann@example.com', entry: 'admin' })
    })
  })

  describe('JoinPage', () => {
    it('does nothing until asked, then joins an account whose address was verified', async () => {
      const posts = server({ '/api/auth/join': { status: 204 } })
      page('/auth/join?entry=portal&token=j1')
      expect(posts).toHaveLength(0)
      fireEvent.click(screen.getByTestId('join-continue'))
      await waitFor(() => expect(screen.getByTestId('join-state').textContent).toContain('Done'))
      expect(posts).toEqual([{ path: '/api/auth/join', body: { token: 'j1' } }])
    })

    it('asks for a new password when the address was never verified', async () => {
      const posts = server({
        '/api/auth/join': [problem(422, 'REQUIRED', 'password'), problem(400, 'PASSWORD_TOO_SHORT', 'password'),
          { status: 204 }],
      })
      const { container } = page('/auth/join?entry=portal&token=j2')
      fireEvent.click(screen.getByTestId('join-continue'))
      expect(await screen.findByTestId('join-password-hint')).toBeTruthy()
      await expectAccessible(container)

      type('New password', 'short')
      type('Repeat the new password', 'other')
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      expect(await screen.findByText('The passwords do not match.')).toBeTruthy()
      expect(posts).toHaveLength(1)

      type('Repeat the new password', 'short')
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      expect(await screen.findByText('PASSWORD_TOO_SHORT message')).toBeTruthy()

      type('New password', 'correct horse battery')
      type('Repeat the new password', 'correct horse battery')
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      await waitFor(() => expect(screen.getByTestId('join-state').textContent).toContain('Done'))
      expect(posts[2].body).toEqual({ token: 'j2', password: 'correct horse battery' })
    })

    it('shows a refusal that is not about the password above the form', async () => {
      server({ '/api/auth/join': problem(422, 'SIGN_UP_DISABLED') })
      page('/auth/join?token=j3')
      fireEvent.click(screen.getByTestId('join-continue'))
      await waitFor(() => expect(screen.getByTestId('join-error').textContent).toContain('SIGN_UP_DISABLED message'))
      expect(screen.getByTestId('join-continue')).toBeTruthy()
    })

    it('says when the link is no good', async () => {
      server({ '/api/auth/join': problem(422, 'TOKEN_INVALID') })
      page('/auth/join?token=used')
      fireEvent.click(screen.getByTestId('join-continue'))
      await waitFor(() => expect(screen.getByTestId('join-state').textContent).toContain('invalid'))
    })
  })

  describe('PasswordResetPage', () => {
    it('asks for the address and answers alike whatever it is', async () => {
      const posts = server({ '/api/auth/password-reset/request': { status: 202 } })
      const { container } = page('/auth/password-reset?entry=portal')
      await expectAccessible(container)
      fireEvent.click(screen.getByRole('button', { name: 'Send the reset link' }))
      expect(await screen.findByText('Enter your e-mail address.')).toBeTruthy()
      type('E-mail address', 'bob@example.com')
      fireEvent.click(screen.getByRole('button', { name: 'Send the reset link' }))
      // Where it went, how long it holds (17zz36): the same whatever the address.
      await waitFor(() => expect(screen.getByTestId('reset-state').textContent)
        .toBe('If bob@example.com has an account, we sent a reset link.The link holds for 1 hour and works once.'))
      expect(posts).toEqual([{ path: '/api/auth/password-reset/request', body: { email: 'bob@example.com', entry: 'portal' } }])
    })

    it('sets the new password with the token of the link and leads to signing in', async () => {
      const posts = server({ '/api/auth/password-reset/check': { status: 200, body: { email: 'bob@example.com' } },
        '/api/auth/password-reset/confirm': { status: 204 } })
      page('/auth/password-reset?entry=portal&token=r1')
      // Whose password it sets: the link's address, asked without using it (decision D86).
      expect(await screen.findByTestId('reset-address')).toHaveTextContent('bob@example.com')
      expect(screen.getByTestId('reset-signs-out')).toHaveTextContent('signed out on its other devices')
      type('New password', 'brand new horse')
      type('Type it again', 'brand new horse')
      fireEvent.click(screen.getByRole('button', { name: 'Set the new password' }))
      await waitFor(() => expect(screen.getByTestId('reset-state').textContent).toContain('Sign in with the new password'))
      expect(posts).toEqual([{ path: '/api/auth/password-reset/check', body: { token: 'r1' } },
        { path: '/api/auth/password-reset/confirm', body: { token: 'r1', password: 'brand new horse' } }])
      await waitFor(() => expect(screen.getByTestId('auth-continue').getAttribute('href')).toBe('/portal/'))
    })

    it('says when the link is no good and offers a new one', async () => {
      server({ '/api/auth/password-reset/check': problem(422, 'TOKEN_INVALID') })
      page('/auth/password-reset?entry=portal&token=old')
      // Said at once: the check answers for the link (17zz36).
      await waitFor(() => expect(screen.getByTestId('reset-state').textContent).toContain('invalid'))
      fireEvent.click(screen.getByRole('link', { name: 'Send the link' }))
      expect(await screen.findByRole('button', { name: 'Send the reset link' })).toBeTruthy()
    })

    it('speaks the language of the interface', async () => {
      server({})
      await i18n.changeLanguage('ja')
      page('/auth/password-reset')
      expect(screen.getByRole('button', { name: '再設定リンクを送る' })).toBeTruthy()
    })
  })

  describe('PasskeyConfirmPage', () => {
    it('takes the token out of the address and asks a signed-out person to sign in first (decision D71)', async () => {
      vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {})
      Object.defineProperty(navigator, 'credentials', { configurable: true, value: {} })
      try {
        const posts = server({})
        const { container } = page('/auth/passkey-confirm?entry=admin&token=k1')
        expect(window.location.search).not.toContain('token')
        expect(await screen.findByTestId('passkey-confirm-state')).toHaveTextContent('Sign in on this device first')
        // With the way to sign in (phase 17zk, gap 10).
        expect(screen.getByTestId('passkey-confirm-sign-in').getAttribute('href')).toBe('/login')
        expect(posts).toEqual([])
        await expectAccessible(container)
      } finally {
        Reflect.deleteProperty(navigator, 'credentials')
      }
    })
  })

  describe('InvitationPage', () => {
    it('sets the password of the invited account and leads to signing in', async () => {
      const posts = server({ '/api/auth/invitation/confirm': { status: 204 } })
      const { container } = page('/auth/invitation?entry=portal&token=i1')
      expect(window.location.search).not.toContain('token')
      await expectAccessible(container)
      expect(screen.getByTestId('invitation-hint').textContent).toContain('An administrator created an account')
      fireEvent.click(screen.getByRole('button', { name: 'Set the password' }))
      expect(await screen.findByText('Enter a new password.')).toBeTruthy()
      expect(posts).toEqual([])
      type('New password', 'brand new horse')
      type('Repeat the new password', 'brand new horse')
      fireEvent.click(screen.getByRole('button', { name: 'Set the password' }))
      await waitFor(() => expect(screen.getByTestId('invitation-state').textContent).toContain('Your password is set'))
      expect(posts).toEqual([{ path: '/api/auth/invitation/confirm', body: { token: 'i1', password: 'brand new horse' } }])
      await waitFor(() => expect(screen.getByTestId('auth-continue').getAttribute('href')).toBe('/portal/'))
      await expectAccessible(container)
    })

    it('says when the invitation is no good, with no way to send one again', async () => {
      server({ '/api/auth/invitation/confirm': problem(422, 'TOKEN_INVALID') })
      const { container } = page('/auth/invitation?entry=portal&token=old')
      type('New password', 'brand new horse')
      type('Repeat the new password', 'brand new horse')
      fireEvent.click(screen.getByRole('button', { name: 'Set the password' }))
      await waitFor(() => expect(screen.getByTestId('invitation-state').textContent).toContain('no longer valid'))
      expect(screen.queryByRole('button', { name: 'Send the link' })).toBeNull()
      await expectAccessible(container)
    })

    it('shows the password rules under the field', async () => {
      server({ '/api/auth/invitation/confirm': problem(400, 'PASSWORD_TOO_SHORT', 'password') })
      page('/auth/invitation?entry=portal&token=i2')
      type('New password', 'short')
      type('Repeat the new password', 'short')
      fireEvent.click(screen.getByRole('button', { name: 'Set the password' }))
      expect(await screen.findByText('PASSWORD_TOO_SHORT message')).toBeTruthy()
      expect(screen.queryByTestId('invitation-state')).toBeNull()
    })

    it('speaks the language of the interface', async () => {
      server({})
      await i18n.changeLanguage('zh')
      page('/auth/invitation?entry=portal&token=i3')
      expect(screen.getByTestId('invitation-hint').textContent).toContain('管理员为你建立了账号')
    })
  })
})
