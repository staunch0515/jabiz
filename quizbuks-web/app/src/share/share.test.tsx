import { configureClient, i18n, session } from '@jabiz/client'
import { act, within, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { nameFromEmail } from '../pages/ProfileForm'
import { forgetRedeem, pendingRedeem } from '../redeemReturn'
import { rawKeysIn } from '../test/rawKeys'
import { forgetShareNext, rememberShareNext, shareNext } from './share'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device', emailLink: true }

const SHARED = { publicationId: 'pub1', name: 'Spring quiz', quizTitle: 'Capitals', kind: 'QUIZ',
  startAt: '2026-01-01T00:00:00Z', endAt: '2099-01-01T00:00:00Z', timeLimitSec: 300, questionCount: 10,
  fullScore: 100, passScore: 60, maxReward: '500', sponsorCompany: 'Acme' }

interface Server {
  /** The entry signs in by a mailed link (QB_APP_EMAIL_LINK); on unless said. */
  emailLink?: boolean
  /** More of the entry: the one "continue" (D84), passkeys. */
  entry?: Record<string, unknown>
  /** The identity providers offered to the entry; none unless said. */
  providers?: { id: string; kind: string; label: string }[]
  /** The public template's row; none when the publication is not live. */
  shared?: Record<string, unknown> | null
  /** Signed in: who (no profile yet), from a link that opened the account. */
  /** As `/api/auth/me` answers for an account a link opened: its name is the address. */
  me?: { displayName: string | null; email: string }
}

/** The server of a share link: the public template, the mailed link's request, and for a new taker the welcome. */
function server(options: Server = {}) {
  const asked: string[] = []
  const posted: { path: string; body: unknown }[] = []
  let profile: Record<string, unknown> | null = null
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    asked.push(path + url.search)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, { ...ENTRY, emailLink: options.emailLink ?? true, ...options.entry })
      case '/api/auth/login':
        return json(200, { status: 'SIGNED_IN', accessToken: 'a1', refreshToken: 'r1' })
      case '/api/auth/oidc/providers':
        return json(200, options.providers ?? [])
      case '/api/public/queries/qb.public.publication':
        return json(200, { items: options.shared === null ? [] : [options.shared ?? SHARED], offset: 0, limit: 1 })
      case '/api/auth/email-link':
        return new Response(null, { status: 202 })
      case '/api/auth/me':
        return options.me ? json(200, { userId: 'u9', ...options.me, roles: ['QB_TAKER'],
          permissions: ['qb.me', 'qb.account.read'], emailVerified: true, idleTimeoutSeconds: 0 }) : json(401, {})
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: profile ? [{ id: 'p1', version: 1, attributes: profile }] : [], offset: 0, limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:default:QbCountry/query':
        return json(200, { items: [
          { id: 'c1', attributes: { code: 'JP', name: { en: 'Japan', zh: '日本', ja: '日本' } } },
          { id: 'c2', attributes: { code: 'FR', name: { en: 'France', zh: '法国', ja: 'フランス' } } },
        ], offset: 0, limit: 300 })
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:currency':
        return json(200, [{ code: 'EUR', label: 'Euro' }, { code: 'JPY', label: 'Japanese yen' }])
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/processes/QB_PROFILE_SAVE/latest':
        profile = { displayName: (body as { displayName: string }).displayName, countryCode: 'JP', city: null,
          preferredCurrency: 'JPY', revision: 1 }
        return json(200, { output: { userId: 'u9', profileId: 'p1', revision: 1, editedAt: '2026-10-14T00:00:00Z',
          created: true } })
      default:
        return json(404, {})
    }
  })
  return { asked, posted }
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  forgetShareNext()
  // Also forgets what the entry offers, read once per page.
  configureClient({ entry: 'app' })
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ja-JP', 'en'])
})
afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

describe('the share link before signing in', () => {
  it('shows the quiz, its sponsor as a row, and one button to signing in and back (②c, v265)', async () => {
    const { asked } = server()
    window.history.replaceState(null, '', '/p/pub1')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Spring quiz' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/p/pub1')
    expect(screen.getByTestId('share-sponsor')).toHaveTextContent('SponsorAcme')
    expect(screen.getByTestId('share-facts')).toHaveTextContent('10')
    expect(asked.some((a) => a.startsWith('/api/public/queries/qb.public.publication?p.publicationId=pub1&')))
      .toBe(true)
    // No token is sent for the public page.
    expect(asked).not.toContain('/api/auth/me')
    // One full-width main button to the sign-in page (㉞b), back here after; the ways of signing in in grey under it.
    const start = screen.getByTestId('share-sign-in-start')
    expect(start).toHaveTextContent('Sign in to start the challenge')
    expect(start).toHaveAttribute('href', '/login?next=%2Fp%2Fpub1')
    expect(start).toHaveClass('w-full', 'rounded-full')
    // Only the mailed link is on here (no providers, no passkeys, no "continue"): the line names the address alone.
    expect(screen.getByTestId('share-sign-in-hint')).toHaveTextContent(/^Sign in with your e-mail address\.$/)
    // The facts as ②c's rows, the label at the left and the value at the right, the deadline written as on ②.
    expect(Array.from(screen.getByTestId('share-facts').querySelectorAll('dt, dd')).map((e) => e.textContent))
      .toEqual(['Questions', '10 questions', 'Time limit', '5 min', 'Highest reward', expect.stringMatching(/^500\sKudos$/), 'Open until',
        expect.stringMatching(/^January 1(,| at) \d\d:00$/)])
    expect(screen.getByTestId('share-fact-endAt')).not.toHaveTextContent('2099')
    // No loose text links: no mailed link's form, no "sign in with a password".
    expect(screen.queryByTestId('email-link-form')).toBeNull()
    expect(screen.queryByTestId('share-password')).toBeNull()
    // Signing in at the top right is a small outlined pill, back here too.
    const signIn = screen.getByTestId('public-back')
    expect(signIn).toHaveTextContent('Sign in')
    expect(signIn).toHaveAttribute('href', '/login?next=%2Fp%2Fpub1')
    expect(signIn).toHaveAttribute('data-variant', 'outline')
    expect(signIn).not.toHaveClass('underline')
    // The foot: the help, the terms of use and the privacy policy, each a row.
    const foot = screen.getByTestId('footer-rows')
    expect(Array.from(foot.querySelectorAll('a')).map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Help', '/help'], ['Terms of use', '/legal/terms'], ['Privacy policy', '/legal/privacy']])
    expect(screen.queryByTestId('legal-links')).toBeNull()
  })

  it('says it in each language, with the terms of use by that name', async () => {
    server()
    window.history.replaceState(null, '', '/p/pub1')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Spring quiz' })).toBeInTheDocument()
    const expected: Record<string, [string, string, string]> = {
      zh: ['登录后开始挑战', '发起方', '用户条款'], ja: ['ログインして挑戦を始める', '主催者', '利用規約'] }
    for (const [language, [start, sponsor, terms]] of Object.entries(expected)) {
      await act(async () => { await i18n.changeLanguage(language) })
      await waitFor(() => expect(screen.getByTestId('share-sign-in-start')).toHaveTextContent(start))
      expect(screen.getByTestId('share-sponsor')).toHaveTextContent(sponsor)
      expect(screen.getByTestId('footer-row-TERMS_APP')).toHaveTextContent(terms)
      expect(rawKeysIn(document.body.textContent ?? '')).toEqual([])
    }
    await act(async () => { await i18n.changeLanguage('en') })
  })

  it('says how many questions are drawn, in each language, and never shows a message key', async () => {
    server({ shared: { ...SHARED, pickCount: 3 } })
    window.history.replaceState(null, '', '/p/pub1')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Spring quiz' })).toBeInTheDocument()
    const expected: Record<string, string> = { en: '3 of 10 questions, drawn at random', zh: '10 题中随机 3 题',
      ja: '10 問から無作為に 3 問' }
    for (const [language, text] of Object.entries(expected)) {
      await act(async () => { await i18n.changeLanguage(language) })
      await waitFor(() => expect(screen.getByTestId('share-facts')).toHaveTextContent(text))
      expect(screen.getByTestId('share-facts')).not.toHaveTextContent('detail.pickCount')
      expect(rawKeysIn(document.body.textContent ?? '')).toEqual([])
    }
    await act(async () => { await i18n.changeLanguage('en') })
  })

  it('opened inside WeChat, says first how to open it in the phone\'s browser (Q50)', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) '
      + 'AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.50(0x1800323c) NetType/WIFI')
    server()
    window.history.replaceState(null, '', '/p/pub1')
    render(<App />)
    const notice = await screen.findByTestId('pwa-install')
    expect(notice).toHaveAttribute('data-situation', 'in-app')
    expect(notice.compareDocumentPosition(screen.getByRole('heading', { name: 'Spring quiz' }))
      & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('says when the quiz is not there: a title, a sentence, one button across the row (⑦c rule 1)', async () => {
    server({ shared: null })
    window.history.replaceState(null, '', '/p/gone')
    render(<App />)
    const state = await screen.findByTestId('share-not-found')
    expect(within(state).getByRole('heading', { level: 1 })).toHaveTextContent('This quiz does not exist or has been taken down')
    const button = within(state).getByTestId('share-sign-in')
    expect(button).toHaveTextContent('See all quizzes')
    expect(button).toHaveAttribute('href', '/login')
    expect(button).toHaveClass('w-full', 'rounded-full')
    expect(state.querySelector('a.underline')).toBeNull()
    expect(screen.queryByTestId('email-link-form')).toBeNull()
  })

  it('names the ways of signing in that are on, in the order of the language (②c, v265)', async () => {
    const providers = [{ id: 'google', kind: 'google', label: 'Continue with Google' },
      { id: 'facebook', kind: 'facebook', label: 'Continue with Facebook' }, { id: 'line', kind: 'line', label: 'Continue with LINE' }]
    server({ entry: { unifiedSignIn: true, passkeys: true }, providers })
    window.history.replaceState(null, '', '/p/pub1')
    render(<App />)
    const hint = await screen.findByTestId('share-sign-in-hint')
    await waitFor(() => expect(hint).toHaveTextContent('Google'))
    // Japanese and English: the providers first (Q50); the password after the address.
    expect(hint).toHaveTextContent('Sign in with Google, Facebook, LINE, a passkey, or your e-mail address. Have a password? '
      + 'You can switch to it after entering your e-mail address.')
    await act(async () => { await i18n.changeLanguage('zh') })
    // Chinese: the address first, as the board draws it.
    await waitFor(() => expect(screen.getByTestId('share-sign-in-hint'))
      .toHaveTextContent(/^用邮箱、Google、Facebook、LINE 或通行密钥登录；有密码的，输入邮箱后可改用密码$/))
    await act(async () => { await i18n.changeLanguage('en') })
  })

  it('names the address alone when only it is on: 用邮箱登录；有密码的，输入邮箱后可改用密码', async () => {
    server({ entry: { unifiedSignIn: true, passkeys: false } })
    window.history.replaceState(null, '', '/p/pub1')
    await act(async () => { await i18n.changeLanguage('zh') })
    render(<App />)
    expect(await screen.findByTestId('share-sign-in-hint')).toHaveTextContent(/^用邮箱登录；有密码的，输入邮箱后可改用密码$/)
    await act(async () => { await i18n.changeLanguage('en') })
  })

  it('opens the page of the mailed link', async () => {
    server()
    window.history.replaceState(null, '', '/auth/email-link?entry=app&token=t1&to=%2Fp%2Fpub1')
    render(<App />)
    expect(await screen.findByTestId('email-link-start')).toBeInTheDocument()
    expect(window.location.search).not.toContain('token')
  })

  it('names no ways of signing in when the entry does not sign in by link', async () => {
    server({ emailLink: false })
    window.history.replaceState(null, '', '/p/pub1')
    render(<App />)
    expect(await screen.findByTestId('share-sign-in-start')).toHaveAttribute('href', '/login?next=%2Fp%2Fpub1')
    expect(screen.queryByTestId('share-sign-in-hint')).toBeNull()
    expect(screen.queryByTestId('email-link-form')).toBeNull()
    expect(screen.getByTestId('public-back')).toHaveAttribute('href', '/login?next=%2Fp%2Fpub1')
  })

  it('signs in with a password back to the publication, and only to a page of this site', async () => {
    const me = { displayName: 'Mei', email: 'mei@example.com' }
    for (const [next, expected] of [['%2Fp%2Fpub1', '/p/pub1'], ['%2F%2Fevil.example%2Fp', '/']] as const) {
      server({ me })
      window.history.replaceState(null, '', `/login?next=${next}`)
      const { unmount } = render(<App />)
      await userEvent.type(await screen.findByRole('textbox', { name: 'Email' }), 'mei@example.com')
      await userEvent.type(screen.getByLabelText('Password'), 'secret{Enter}')
      await waitFor(() => expect(window.location.pathname).not.toBe('/login'))
      // A taker without a profile goes to the welcome step first, from the publication with it kept.
      await waitFor(() => expect(window.location.pathname).toBe('/welcome'))
      expect(shareNext()).toBe(expected === '/' ? null : expected)
      unmount()
      session.clear()
      forgetShareNext()
      vi.restoreAllMocks()
    }
  })
})

/** Board ②v (taker canvas v304): a video publication's share link, as the public template gives it (Q127 §5.1). */
const SHARED_VIDEO = { publicationId: 'vid1', kind: 'VIDEO', name: '春茶采摘的一天', quizTitle: '春茶采摘的一天',
  introLead: '凌晨四点上山，一芽两叶，赶在太阳出来前采完。', video: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
  videoDurationSec: 72, videoVertical: false, startAt: '2026-12-18T03:00:00Z', endAt: '2027-12-19T03:00:00Z',
  timeLimitSec: 0, questionCount: 0, fullScore: 0, passScore: 0, maxReward: 0, sponsorCompany: '云岭茶舍（样板）',
  sponsorHandle: 'yunling' }

describe('a video publication\'s share link before signing in (Q127, board ②v)', () => {
  it('shows the title, the line, the sponsor, the video, its length and day, and one button that opens the video mode on it', async () => {
    await act(() => i18n.changeLanguage('zh'))
    const { asked, posted } = server({ shared: SHARED_VIDEO })
    window.history.replaceState(null, '', '/p/vid1')
    render(<App />)
    expect(await screen.findByRole('heading', { name: '春茶采摘的一天' })).toBeInTheDocument()
    const page = screen.getByTestId('share')
    expect(page).toHaveAttribute('data-kind', 'VIDEO')
    // From the top, as the board draws it.
    const order = ['share-lead', 'share-sponsor', 'share-video', 'share-fact-length', 'share-fact-published', 'share-watch',
      'share-sign-in-hint'].map((id) => within(page).getByTestId(id))
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    expect(screen.getByTestId('share-lead')).toHaveTextContent('凌晨四点上山，一芽两叶，赶在太阳出来前采完。')
    expect(screen.getByTestId('share-sponsor')).toHaveTextContent('发起方云岭茶舍（样板）')
    expect(screen.getByTestId('share-sponsor')).toHaveAttribute('href', '/s/yunling')
    expect(screen.getByTestId('share-video-length')).toHaveTextContent('1:12')
    expect(Array.from(screen.getByTestId('share-facts').querySelectorAll('dt, dd')).map((e) => e.textContent))
      .toEqual(['时长', '1 分 12 秒', '发布', expect.stringMatching(/^(2026年)?12月18日$/)])
    // Nothing of a quiz: no questions, time limit, reward or deadline, and no "sign in to start the challenge".
    for (const id of ['share-fact-questions', 'share-fact-timeLimit', 'share-fact-maxReward', 'share-fact-endAt',
      'share-sign-in-start']) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
    const watch = screen.getByTestId('share-watch')
    expect(watch).toHaveTextContent('看视频')
    expect(watch).toHaveClass('w-full', 'rounded-full', 'h-12')
    expect(screen.getByTestId('share-sign-in-hint')).toHaveTextContent('登录后也能看更多知识问答和视频')
    expect(screen.getByTestId('public-back')).toHaveAttribute('href', '/login?next=%2Fp%2Fvid1')
    // The button and the picture both open the video mode on this video (⑤v), with no challenge and no reward; the
    // mode's ← comes back to this page. Nothing is recorded or reported without an account.
    expect(screen.queryByTestId('shorts-viewer')).toBeNull()
    const user = userEvent.setup()
    await user.click(watch)
    const mode = await screen.findByTestId('shorts-viewer')
    const shown = within(mode).getByTestId('shorts-screen')
    expect(shown).toHaveAttribute('data-kind', 'VIDEO')
    expect(shown).toHaveAttribute('data-publication', 'vid1')
    expect(within(mode).queryByTestId('shorts-start')).toBeNull()
    expect(window.location.search).toBe('?watch=1')
    await user.click(within(mode).getByTestId('shorts-back'))
    await waitFor(() => expect(screen.queryByTestId('shorts-viewer')).toBeNull())
    expect(screen.getByTestId('share-watch')).toBeEnabled()
    await user.click(screen.getByTestId('share-video'))
    expect(await screen.findByTestId('shorts-viewer')).toBeInTheDocument()
    expect(posted.filter((call) => call.path.startsWith('/api/processes/'))).toEqual([])
    expect(asked).not.toContain('/api/auth/me')
    await act(() => i18n.changeLanguage('en'))
  })

  it.each([['ja', '動画を見る', 'ログインすると、ほかのクイズや動画も見られます', ['長さ', '1分12秒', '公開']],
    ['en', 'Watch the video', 'Sign in to see more quizzes and videos', ['Length', '1 min 12 s', 'Published']],
  ] as const)('says it in %s', async (language, button, hint, facts) => {
    await act(() => i18n.changeLanguage(language))
    server({ shared: SHARED_VIDEO })
    window.history.replaceState(null, '', '/p/vid1')
    render(<App />)
    expect(await screen.findByTestId('share-watch')).toHaveTextContent(button)
    expect(screen.getByTestId('share-sign-in-hint')).toHaveTextContent(hint)
    expect(Array.from(screen.getByTestId('share-facts').querySelectorAll('dt, dd')).map((e) => e.textContent).slice(0, 3))
      .toEqual([...facts])
    await act(() => i18n.changeLanguage('en'))
  })

  it('pads the seconds of a length of minutes, and says seconds alone under a minute (㉑b2)', async () => {
    await act(() => i18n.changeLanguage('zh'))
    for (const [seconds, words] of [[125, '2 分 05 秒'], [58, '58 秒']] as const) {
      server({ shared: { ...SHARED_VIDEO, videoDurationSec: seconds } })
      window.history.replaceState(null, '', '/p/vid1')
      const { unmount } = render(<App />)
      expect(await screen.findByTestId('share-fact-length')).toHaveTextContent(words)
      unmount()
      vi.restoreAllMocks()
    }
    await act(() => i18n.changeLanguage('en'))
  })
})

describe('a new Learner from a share link', () => {
  beforeEach(() => session.store('access', 'refresh'))

  it('gives the name and the country (board ㉟b) and goes on to the publication', async () => {
    const { posted } = server({ me: { displayName: 'mei.tanaka@example.com', email: 'mei.tanaka@example.com' } })
    window.history.replaceState(null, '', '/p/pub1')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/welcome'))
    expect(await screen.findByTestId('profile-country')).toHaveTextContent('Japan')
    // The name is never made from the address: it starts empty.
    expect(screen.getByTestId('profile-name')).toHaveValue('')
    await userEvent.type(screen.getByTestId('profile-name'), 'Mei')
    await userEvent.click(screen.getByTestId('profile-save'))
    await waitFor(() => expect(window.location.pathname).toBe('/p/pub1'))
    expect(posted).toContainEqual({ path: '/api/processes/QB_PROFILE_SAVE/latest', body: {
      displayName: 'Mei', countryCode: 'JP', city: null, cityKey: null, preferredCurrency: 'JPY', baseRevision: null } })
    expect(shareNext()).toBeNull()
  })
})

describe('the share helpers', () => {
  it('keep a publication page only, and name a Learner after their address', () => {
    rememberShareNext('/p/abc')
    expect(shareNext()).toBe('/p/abc')
    rememberShareNext('/wallet')
    expect(shareNext()).toBeNull()
    rememberShareNext('//evil.example/p/x')
    expect(shareNext()).toBeNull()
    expect(nameFromEmail('Mei.T@example.com')).toBe('Mei.T')
    expect(nameFromEmail(null)).toBe('')
    expect(nameFromEmail(`${'a'.repeat(150)}@x`)).toHaveLength(100)
  })
})

describe('a Sponsor\'s redeem code scanned before signing in (Q22b)', () => {
  it('asks to sign in and back, and keeps the code on the device for a sign-in that ends in another tab', async () => {
    server({})
    window.history.replaceState(null, '', '/redeem/rot-key-9')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    expect(window.location.search).toBe('?next=%2Fredeem%2Frot-key-9')
    expect(pendingRedeem()).toBe('rot-key-9')
    forgetRedeem()
  })
})
