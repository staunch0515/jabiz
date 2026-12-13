import { changeLanguage, configureClient, session } from '@jabiz/client'
import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import './messages'

/*
 * The sign-in page's provider buttons are in the interface language the person chose (decision D99): the server words
 * them by Accept-Language, so a change of language on the page must read them again.
 */

const LABELS: Record<string, string> = { en: 'Continue with Google', ja: 'Googleで続ける', zh: '用 Google 继续' }

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  window.history.replaceState(null, '', '/login')
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const path = new URL(request.url, window.location.origin).pathname
    if (path === '/api/auth/entries/app') {
      return json(200, { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
        sessionPersistence: 'device' })
    }
    if (path === '/api/auth/oidc/providers') {
      const lang = (request.headers.get('Accept-Language') ?? 'en').slice(0, 2)
      return json(200, [{ id: 'google', kind: 'google', label: LABELS[lang] ?? LABELS.en }])
    }
    return json(404, {})
  })
})
afterEach(async () => {
  vi.restoreAllMocks()
  await changeLanguage('en')
})

describe('the sign-in page', () => {
  it('words the provider buttons in the language chosen on the page, not the one it opened in', async () => {
    await changeLanguage('ja')
    render(<App />)
    expect(await screen.findByTestId('oidc-google')).toHaveAccessibleName('Googleで続ける')
    await act(() => changeLanguage('en'))
    await waitFor(() => expect(screen.getByTestId('oidc-google')).toHaveAccessibleName('Continue with Google'))
  })

  it('keeps the form 24 px from the sides with the brand row at the left on a phone (board ㉞, compactPhone)', async () => {
    render(<App />)
    await screen.findByTestId('oidc-google')
    const form = document.querySelector('[data-slot="entry-form"]')
    expect(form).toHaveAttribute('data-compact')
    expect(form).toHaveClass('px-6')
  })
})
