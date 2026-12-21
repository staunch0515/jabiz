import { changeLanguage, configureClient, entryInfo, session, type EntryInfo } from '@jabiz/client'
import type { SignUpStep } from '@jabiz/ui'
import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { json } from '../test/frameServer'
import { afterSignUp, SignUpWelcome } from './SignUpWelcome'

// The entry's settings, per test (the client keeps them per entry name for the page's life).
vi.mock('@jabiz/client', async (original) => ({ ...(await original<typeof import('@jabiz/client')>()),
  entryInfo: vi.fn() }))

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
function server({ terms = true, effectiveAt = '2026-01-01T00:00:00Z', signUpPassword = false }:
  { terms?: boolean; effectiveAt?: string; signUpPassword?: boolean } = {}) {
  const posted: { path: string; body: Record<string, unknown> | null }[] = []
  vi.mocked(entryInfo).mockResolvedValue({ name: 'app', unifiedSignIn: true, emailLink: true, appPath: '/taker/',
    signUpPassword, passwordMinLength: 10 } as EntryInfo)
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
    complete: vi.fn(async (displayName: string, after?: () => Promise<void>, password?: string) => {
      calls.push(password === undefined ? displayName : `${displayName}|${password}`)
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

describe('㉟b2: the link sign-up sets the password too (2026-12-22, platform D101)', () => {
  const fill = async (user: ReturnType<typeof userEvent.setup>, password: string) => {
    await user.type(await screen.findByTestId('profile-name', {}, { timeout: 10_000 }), '账号 B')
    await user.click(screen.getByTestId('profile-terms'))
    await user.type(screen.getByTestId('welcome-password-input'), password)
  }

  it('draws the board: the sentence, one password field with the eye, the hint, a reserved error line', async () => {
    server({ signUpPassword: true })
    const { step } = stepOf({ password: { minLength: 10 } })
    renderStep(step)
    expect(await screen.findByTestId('welcome-password', {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.getByTestId('welcome-intro')).toHaveTextContent('确认名字和所在地，再设一个密码，就可以开始挑战了。')
    expect(screen.getByLabelText('密码')).toHaveAttribute('type', 'password')
    expect(screen.getByLabelText('密码')).toHaveAttribute('autocomplete', 'new-password')
    expect(screen.getByTestId('password-reveal')).toBeInTheDocument()
    expect(screen.getByTestId('welcome-password-hint')).toHaveTextContent('至少 10 个字。下次可以用邮箱和这个密码登录。')
    // The error line is there, empty and hidden, before any error: it takes its place from the start.
    expect(screen.getByTestId('welcome-password-error')).toHaveClass('invisible', 'min-h-[18px]')
    // Order: name, where one lives, password, then the bar.
    const order = ['profile-name', 'welcome-password', 'profile-save'].map((id) => screen.getByTestId(id))
    expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // The texts and 开始 in the bar fixed to the bottom of the screen, with its top line and 12/16/24 around.
    expect(screen.getByTestId('profile-bar')).toHaveClass('sticky', 'bottom-0', 'border-t', 'pt-3', 'px-4', 'pb-6')
    expect(screen.getByTestId('profile-name-hint')).toHaveTextContent('会显示在你的主页上，以后可以在"资料"里改')
    expect(screen.getByTestId('profile-terms-line')).toHaveTextContent('我同意 用户条款 和 隐私政策')
    expect(screen.getByRole('checkbox', { name: /^我同意\s*用户条款\s*和\s*隐私政策$/ })).toBeInTheDocument()
    await expectAccessible()
  })

  it('says how many are missing on 开始, sends nothing, then opens the account with the password', async () => {
    server({ signUpPassword: true })
    const { step, calls } = stepOf({ password: { minLength: 10 } })
    renderStep(step)
    const user = userEvent.setup()
    await fill(user, 'kyoto2026')
    await user.click(screen.getByTestId('profile-save'))
    const error = screen.getByTestId('welcome-password-error')
    expect(error).toHaveTextContent('至少要 10 个字（现在 9 个）')
    expect(error).not.toHaveClass('invisible')
    expect(screen.getByLabelText('密码')).toHaveAttribute('aria-invalid', 'true')
    expect(calls).toEqual([])
    await user.type(screen.getByTestId('welcome-password-input'), '!')
    expect(screen.getByTestId('welcome-password-error')).toHaveClass('invisible')
    await user.click(screen.getByTestId('profile-save'))
    await waitFor(() => expect(calls).toEqual(['账号 B|kyoto2026!']))
  })

  it('takes the rule from the entry before the step has it, so the field never pops in', async () => {
    server({ signUpPassword: true })
    const { step } = stepOf()
    renderStep(step)
    expect(await screen.findByTestId('welcome-password', {}, { timeout: 10_000 })).toBeInTheDocument()
  })

  it('speaks ja and en as the boards do', async () => {
    server({ signUpPassword: true })
    await changeLanguage('ja')
    const { step } = stepOf({ password: { minLength: 10 } })
    const view = renderStep(step)
    expect(await screen.findByTestId('welcome-password-hint', {}, { timeout: 10_000 }))
      .toHaveTextContent('10 文字以上。次回からメールアドレスとこのパスワードでログインできます。')
    expect(screen.getByTestId('welcome-intro'))
      .toHaveTextContent('名前とお住まいの地域を確認し、パスワードを決めれば、挑戦を始められます。')
    expect(screen.getByTestId('profile-name-hint'))
      .toHaveTextContent('プロフィールに表示されます。あとで「基本情報」で変更できます')
    // The links first, then 「に同意します」, as the board writes it.
    expect(screen.getByTestId('profile-terms-line')).toHaveTextContent(/^利用規約とプライバシーポリシーに同意します$/)
    expect(screen.getByRole('checkbox', { name: '利用規約とプライバシーポリシーに同意します' })).toBeInTheDocument()
    const user = userEvent.setup()
    await fill(user, 'kyoto2026')
    await user.click(screen.getByTestId('profile-save'))
    expect(screen.getByTestId('welcome-password-error')).toHaveTextContent('10 文字以上にしてください（いま 9 文字）')
    view.unmount()

    await changeLanguage('en')
    renderStep(stepOf({ password: { minLength: 10 } }).step)
    expect(await screen.findByTestId('welcome-password-hint', {}, { timeout: 10_000 }))
      .toHaveTextContent('At least 10 characters. Next time you can sign in with your email and this password.')
    expect(screen.getByTestId('welcome-intro'))
      .toHaveTextContent('Check your name and where you live, set a password, and you can start taking on quizzes.')
    expect(screen.getByTestId('profile-name-hint'))
      .toHaveTextContent('Shown on your profile. You can change it later in Personal details')
    expect(screen.getByTestId('profile-terms-line')).toHaveTextContent(/^I agree to the Terms of use and Privacy policy$/i)
    await fill(userEvent.setup(), 'kyoto2026')
    await userEvent.setup().click(screen.getByTestId('profile-save'))
    expect(screen.getByTestId('welcome-password-error')).toHaveTextContent('Use at least 10 characters (now 9)')
  })

  it('uses the platform\'s minimum, whatever it is', async () => {
    server({ signUpPassword: true })
    renderStep(stepOf({ password: { minLength: 12 } }).step)
    expect(await screen.findByTestId('welcome-password-hint', {}, { timeout: 10_000 })).toHaveTextContent('至少 12 个字。')
  })

  it('has no password where the entry asks none, and sends none', async () => {
    server()
    const { step, calls } = stepOf()
    renderStep(step)
    const user = userEvent.setup()
    await user.type(await screen.findByTestId('profile-name', {}, { timeout: 10_000 }), '美')
    expect(screen.queryByTestId('welcome-password')).toBeNull()
    await user.click(screen.getByTestId('profile-terms'))
    await user.click(screen.getByTestId('profile-save'))
    await waitFor(() => expect(calls).toEqual(['美']))
  })
})
