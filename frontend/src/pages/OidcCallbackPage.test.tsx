import { ApiError } from '@jabiz/client'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import OidcCallbackPage from './OidcCallbackPage'
import { expectAccessible } from '@jabiz/ui/testing'

const signInWithProvider = vi.fn()

vi.mock('@jabiz/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@jabiz/client')>()),
  useAuth: () => ({ signInWithProvider }),
  takeReturnPath: () => '/tasks', takeBinder: () => 'b1',
}))

function LoginProbe() {
  const location = useLocation()
  return <div data-testid="login">{JSON.stringify(location.state)}</div>
}

function page(search: string, basename?: string) {
  render(
      <MemoryRouter basename={basename} initialEntries={[`${basename ?? ''}/login/oidc${search}`]}>
        <Routes>
          <Route path="/login/oidc" element={<OidcCallbackPage />} />
          <Route path="/login" element={<LoginProbe />} />
          <Route path="/tasks" element={<div data-testid="tasks" />} />
        </Routes>
      </MemoryRouter>,
  )
}

describe('OidcCallbackPage', () => {
  beforeEach(async () => {
    signInWithProvider.mockReset()
    await i18n.changeLanguage('en')
  })

  it('hands state and code over once and goes where the sign-in started', async () => {
    signInWithProvider.mockResolvedValue({ status: 'SIGNED_IN' })
    page('?state=s1&code=c1')
    expect(await screen.findByTestId('tasks')).toBeTruthy()
    expect(signInWithProvider).toHaveBeenCalledOnce()
    expect(signInWithProvider).toHaveBeenCalledWith('s1', 'c1', 'b1')
  })

  it('continues on the sign-in page when a second factor comes next', async () => {
    signInWithProvider.mockResolvedValue({ status: 'MFA_REQUIRED', challenge: 'ch' })
    page('?state=s1&code=c1')
    expect((await screen.findByTestId('login')).textContent).toContain('"challenge":"ch"')
  })

  it('says in its own words that the provider sent no code, never the provider\'s (17zz36)', async () => {
    page('?error=access_denied&error_description=The+user+cancelled')
    expect((await screen.findByTestId('oidc-error')).textContent)
      .toBe('You may have cancelled at the identity provider, or it took too long.')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Could not sign in with the identity provider')
    expect(signInWithProvider).not.toHaveBeenCalled()
  })

  it('shows a refused sign-in', async () => {
    signInWithProvider.mockRejectedValue(new ApiError(401, { violations: [{ ruleCode: 'LOGIN_FAILED', message: 'No.' }] }))
    page('?state=s1&code=c1')
    await waitFor(() => expect(screen.getByTestId('oidc-error').textContent).toBe('No.'))
    // In the entry pages' template (phase 17zk): the brand is the page's heading, the failure the card's title.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('jabiz')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Could not sign in with the identity provider')
    await expectAccessible()
  })

  it("mails the link back under the admin's base path when the address has an account (phase 17zz64)", async () => {
    signInWithProvider.mockRejectedValue(new ApiError(403, { status: 403, email: 'ann@example.com',
      violations: [{ field: null, ruleCode: 'OIDC_ACCOUNT_EXISTS', message: 'x' }] }))
    const bodies: unknown[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)
      const path = new URL(request.url).pathname
      if (path === '/api/auth/email-link') {
        bodies.push(await request.json())
        return new Response(null, { status: 202 })
      }
      return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } })
    }))
    try {
      page('?state=s1&code=c1', '/admin')
      fireEvent.click(await screen.findByTestId('oidc-send-link'))
      await screen.findByTestId('oidc-link-sent')
      expect(bodies).toEqual([expect.objectContaining({ email: 'ann@example.com', to: '/admin/tasks' })])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('says it is busy while the server checks the sign-in', async () => {
    signInWithProvider.mockReturnValue(new Promise(() => {}))
    page('?state=s1&code=c1')
    // Grey lines, no spinner (17zz36).
    expect(screen.getByRole('status')).toHaveTextContent('Signing in…')
    await expectAccessible()
  })
})
