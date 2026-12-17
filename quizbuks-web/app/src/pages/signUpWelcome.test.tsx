import { changeLanguage, configureClient, session } from '@jabiz/client'
import type { SignUpStep } from '@jabiz/ui'
import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { json } from '../test/frameServer'
import { afterSignUp, SignUpWelcome } from './SignUpWelcome'

// The guess the page makes from the device's language and time zone, fixed here.
vi.mock('../country', async (original) => ({ ...(await original<typeof import('../country')>()), guessCountry: () => 'JP' }))

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(async () => {
  session.clear()
  await changeLanguage('zh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  await changeLanguage('en')
})

const COUNTRIES = [{ code: 'JP', name: { zh: '日本', en: 'Japan', ja: '日本' } },
  { code: 'US', name: { zh: '美国', en: 'United States', ja: 'アメリカ' } }]

/** The anonymous reads of the step, and the profile's save once signed in; returns what was posted. */
function server({ terms = true, effectiveAt = '2026-01-01T00:00:00Z' }: { terms?: boolean; effectiveAt?: string } = {}) {
  const posted: { path: string; body: Record<string, unknown> | null }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    switch (path) {
      case '/api/public/queries/qb.public.countries':
        return json(200, { items: url.searchParams.get('offset') ? [] : COUNTRIES, offset: 0, limit: 100 })
      case '/api/public/queries/qb.public.legal': {
        const kind = url.searchParams.get('p.kind')
        // In effect at the time asked about (`:at`), as the template answers.
        const inEffect = terms && Date.parse(url.searchParams.get('p.at') ?? '') >= Date.parse(effectiveAt)
        return json(200, { items: inEffect ? [{ kind, versionNo: kind === 'PRIVACY' ? 4 : 7, title: kind,
          body: '', effectiveAt }] : [], offset: 0, limit: 100 })
      }
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:currency':
        return json(200, [{ code: 'JPY', label: 'JPY' }, { code: 'USD', label: 'USD' }])
      case '/api/processes/QB_PROFILE_SAVE/latest':
        return json(200, { output: { userId: 'u1', profileId: 'p1', revision: 1, editedAt: '2026-12-08T00:00:00Z',
          created: true } })
      case '/api/queries/qb.app.platform-gates':
        return json(200, { items: [], offset: 0, limit: 10 })
      default:
        return json(404, {})
    }
  })
  return posted
}

/** The step the platform's mail link page hands the app: `complete` signs in, then runs the app's work. */
function stepOf(over: Partial<SignUpStep> = {}) {
  const calls: string[] = []
  const step: SignUpStep = {
    email: 'mei@example.com',
    error: null,
    complete: vi.fn(async (displayName: string, after?: () => Promise<void>) => {
      calls.push(displayName)
      session.store('access', 'refresh')
      await after?.()
    }),
    ...over,
  }
  return { step, calls }
}

function renderStep(step: SignUpStep) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SignUpWelcome step={step} />
    </QueryClientProvider>)
}

describe('㉟b at the sign-up link (T3, D91)', () => {
  it('asks the name once, with where one lives and the texts, and has no 完成注册 or 退出登录', async () => {
    server()
    const { step } = stepOf()
    renderStep(step)
    expect(await screen.findByTestId('profile-name', {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.getAllByTestId('profile-name')).toHaveLength(1)
    expect(screen.getByTestId('welcome-intro')).toHaveTextContent('确认一下名字和所在地，就可以开始挑战了。')
    expect(screen.getByTestId('profile-terms')).toBeInTheDocument()
    expect(screen.getByTestId('profile-save')).toHaveTextContent('开始')
    expect(screen.getByTestId('profile-save')).toBeDisabled()
    expect(screen.getByTestId('profile-save')).toHaveClass('bg-foreground', 'text-background')
    expect(screen.queryByText('完成注册')).toBeNull()
    expect(screen.queryByTestId('sign-out')).toBeNull()
    await expectAccessible()
  })

  it('opens the account with the name, then saves the profile with the texts it agreed to', async () => {
    const posted = server()
    const { step, calls } = stepOf()
    renderStep(step)
    const user = userEvent.setup()
    await user.type(await screen.findByTestId('profile-name', {}, { timeout: 10_000 }), ' 美 ')
    expect(screen.getByTestId('profile-save')).toBeDisabled()
    await user.click(screen.getByTestId('profile-terms'))
    await user.click(screen.getByTestId('profile-save'))
    await waitFor(() => expect(calls).toEqual(['美']))
    await waitFor(() => expect(posted.map((p) => p.path)).toContain('/api/processes/QB_PROFILE_SAVE/latest'))
    expect(posted.find((p) => p.path === '/api/processes/QB_PROFILE_SAVE/latest')?.body).toMatchObject({
      displayName: '美', countryCode: 'JP', city: null, preferredCurrency: 'JPY', baseRevision: null,
      acceptTerms: true, termsVersionNo: 7, privacyVersionNo: 4 })
    // The welcome step's own next page, once, for a link to the app's root; the link's own path otherwise.
    await waitFor(() => expect(afterSignUp('/')).toBe('/'))
    expect(afterSignUp('/p/abc')).toBe('/p/abc')
  })

  it('asks for texts that took effect seconds ago, as the save is checked at the server\'s time', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-12-17T05:30:44Z'))
      const posted = server({ effectiveAt: '2026-12-17T05:30:12Z' })
      const { step } = stepOf()
      renderStep(step)
      const user = userEvent.setup()
      await user.type(await screen.findByTestId('profile-name', {}, { timeout: 10_000 }), '林小满')
      await user.click(screen.getByTestId('profile-terms'))
      await user.click(screen.getByTestId('profile-save'))
      await waitFor(() => expect(posted.find((p) => p.path === '/api/processes/QB_PROFILE_SAVE/latest')?.body)
        .toMatchObject({ acceptTerms: true, termsVersionNo: 7, privacyVersionNo: 4 }))
    } finally {
      vi.useRealTimers()
    }
  })

  it('has no checkbox when no texts are in effect, and shows the step\'s refusal', async () => {
    server({ terms: false })
    const { step } = stepOf({ error: '这个名字不能用' })
    renderStep(step)
    expect(await screen.findByTestId('profile-name', {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.queryByTestId('profile-terms')).toBeNull()
    expect(screen.getByTestId('profile-error')).toHaveTextContent('这个名字不能用')
  })
})
