import { changeLanguage, configureClient, session } from '@jabiz/client'
import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LinkedIdentities, OidcButtons, useOidcProviders } from './index'

/*
 * Phase 17zz58: the identity providers' labels are worded by the server in the request's language (Accept-Language,
 * which follows the interface language, D99). A change of language on the page reads them again, and an answer asked
 * in the language left behind never replaces the newer one.
 */

const LABELS: Record<string, { google: string; corp: string }> = {
  en: { google: 'Continue with Google', corp: 'Corporate login' },
  ja: { google: 'Googleで続ける', corp: '社内ログイン' },
  zh: { google: '用 Google 继续', corp: '企业登录' },
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** The providers' list, worded by Accept-Language; `hold` keeps the answers in one language back until released. */
function server(hold?: string) {
  const asked: string[] = []
  let release: () => void = () => undefined
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)
    const path = new URL(request.url, 'http://localhost').pathname
    if (path === '/api/auth/oidc/providers') {
      const lang = (request.headers.get('Accept-Language') ?? 'en').slice(0, 2)
      asked.push(lang)
      if (lang === hold) await held
      const labels = LABELS[lang] ?? LABELS.en
      return json(200, [{ id: 'google', kind: 'google', label: labels.google },
        { id: 'corp', kind: 'generic', label: labels.corp }])
    }
    return json(404, {})
  }))
  return { asked, release }
}

function Buttons() {
  const providers = useOidcProviders()
  return <OidcButtons returnTo="/" providers={providers} />
}

beforeEach(async () => {
  configureClient({ entry: 'portal' })
  await act(() => changeLanguage('ja'))
})

afterEach(async () => {
  session.clear()
  configureClient({ entry: 'admin' })
  vi.unstubAllGlobals()
  await act(() => changeLanguage('en'))
})

describe('the providers\' labels', () => {
  it('follow a change of the interface language (D99)', async () => {
    const { asked } = server()
    render(<Buttons />)
    expect(await screen.findByTestId('oidc-google')).toHaveTextContent('Googleで続ける')
    await act(() => changeLanguage('en'))
    await waitFor(() => expect(screen.getByTestId('oidc-google')).toHaveTextContent('Continue with Google'))
    expect(screen.getByTestId('oidc-corp')).toHaveTextContent('Corporate login')
    expect(asked).toEqual(['ja', 'en'])
  })

  it('never take an answer asked in the language left behind over the newer one', async () => {
    const { release } = server('ja')
    render(<Buttons />)
    // The Japanese list is still on its way when the person picks English.
    await act(() => changeLanguage('en'))
    expect(await screen.findByTestId('oidc-google')).toHaveTextContent('Continue with Google')
    await act(async () => {
      release()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(screen.getByTestId('oidc-google')).toHaveTextContent('Continue with Google')
  })

  it('in the linked accounts, name a provider of no known kind in the new language too', async () => {
    server()
    render(<LinkedIdentities returnTo="/account" list={async () => []} />)
    expect(await screen.findByTestId('link-corp')).toHaveTextContent('社内ログイン')
    await act(() => changeLanguage('en'))
    await waitFor(() => expect(screen.getByTestId('link-corp')).toHaveTextContent('Corporate login'))
  })
})
