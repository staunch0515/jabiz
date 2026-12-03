import { changeLanguage, configureClient, session } from '@jabiz/client'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expectAccessible } from '@jabiz/ui/testing'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import './messages'
import { APP_VERSION } from './pages/AboutPage'

/*
 * Terms, privacy and help in the app (docs/quizbuks/plans/Q7-messages-legal.md, Q7b): the help centre and the texts
 * without signing in, the texts in the reader's language with Japanese governing, the agreement on the welcome step,
 * the prompt for whoever must accept again, and the About page.
 */

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device' }

const TERMS_V1 = { versionNo: 1, title: { en: 'Terms of use', ja: '利用規約' },
  body: { en: '# Terms\n\nPlay fair. <script>alert(1)</script>', ja: '# 規約\n\n公正に。' }, changeSummary: null,
  requiresConsent: true, effectiveAt: '2026-09-01T00:00:00Z' }
const TERMS_V2 = { versionNo: 2, title: { en: 'Terms of use', ja: '利用規約' },
  body: { en: 'Version two.', ja: '第 2 版。' }, changeSummary: { en: 'Rewards are clearer.', ja: '報酬を明確に。' },
  requiresConsent: true, effectiveAt: '2099-01-01T00:00:00Z' }

const consent = (kind: string, versionNo: number, mustAccept: boolean) => ({ kind, versionId: `${kind}-${versionNo}`,
  versionNo, title: { en: kind }, changeSummary: { en: `${kind} changed.` }, requiresConsent: true,
  effectiveAt: '2026-10-01T00:00:00Z', toAccept: versionNo, accepted: mustAccept ? null : versionNo, mustAccept })

interface Me {
  emailVerified?: boolean
  profile?: Record<string, unknown> | null
  consents?: Record<string, unknown>[]
  support?: string | null
  /** The first acceptance finds a newer version in effect (it took effect meanwhile): refused, then version 4. */
  outdatedOnce?: boolean
}

/** A version withdrawn before it took effect (review M1). */
const TERMS_V3_WITHDRAWN = { versionNo: 3, title: { en: 'Terms of use', ja: '利用規約' }, body: { en: 'Never.' },
  changeSummary: { en: 'A mistake.' }, requiresConsent: true, effectiveAt: '2099-06-01T00:00:00Z', withdrawn: true }

/**
 * The server as the app sees it; `me` absent: nobody is signed in. Records what was asked and posted. With
 * `withdrawn`, the history has a withdrawn version 3.
 */
function server(me?: Me, withdrawn = false) {
  const asked: string[] = []
  const posted: { path: string; body: Record<string, unknown> }[] = []
  let consents = me?.consents ?? []
  let profile = me?.profile ?? null
  let outdated = me?.outdatedOnce ?? false
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    asked.push(path + url.search)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return me ? json(200, { userId: 'u1', displayName: 'Mei', email: 'mei@example.com', roles: ['QB_TAKER'],
          permissions: ['qb.me', 'qb.account.read'], emailVerified: me.emailVerified ?? true,
          idleTimeoutSeconds: 0 }) : json(401, {})
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: profile ? [{ id: 'p1', version: 1, attributes: profile }] : [], offset: 0,
          limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:default:QbCountry/query':
        return json(200, { items: [{ id: 'c1', attributes: { code: 'JP', name: { en: 'Japan' } } }], offset: 0,
          limit: 300 })
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:currency':
        return json(200, [{ code: 'JPY', label: 'Japanese yen' }])
      case '/api/queries/qb.me.consents':
        return json(200, { items: consents, offset: 0, limit: 20 })
      case '/api/queries/qb.me.support':
        return json(200, { items: [{ email: me?.support ?? null }], offset: 0, limit: 20 })
      case '/api/queries/qb.app.feed':
        return json(200, { items: [], offset: 0, limit: 20, total: 0 })
      case '/api/processes/QB_CONSENT_ACCEPT/latest':
        if (outdated) {
          outdated = false
          consents = [consent('TERMS_APP', 4, true)]
          return json(422, { status: 422, code: 'QB_TERMS_OUTDATED', detail: 'Refused', violations: [{
            field: 'items', ruleCode: 'QB_TERMS_OUTDATED', message: 'Version 3 of TERMS_APP is not the one in effect' }] })
        }
        consents = consents.map((row) => ({ ...row, mustAccept: false }))
        return json(200, { output: { recorded: ['TERMS_APP'] } })
      case '/api/processes/QB_PROFILE_SAVE/latest':
        profile = { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 1 }
        return json(200, { output: { userId: 'u1', profileId: 'p1', revision: 1, editedAt: '2026-10-14T00:00:00Z',
          created: true } })
      case '/api/public/queries/qb.public.faq': {
        const q = url.searchParams.get('p.q')
        const rows = [
          { faqId: 'f1', category: 'REWARDS', question: { en: 'When are rewards paid?', ja: '報酬はいつ？' },
            answer: { en: 'At once. <img src=x onerror=alert(1)>' }, seq: 2 },
          { faqId: 'f2', category: 'ACCOUNT', question: { en: 'How do I sign up?' }, answer: { en: 'Use **Sign up**.' },
            seq: 1 },
        ]
        return json(200, { items: q ? rows.filter((r) => r.question.en.includes(q)) : rows, offset: 0, limit: 100 })
      }
      case '/api/public/queries/qb.public.legal':
        return json(200, { items: [{ kind: url.searchParams.get('p.kind'), ...TERMS_V1, upcomingVersionNo: 2,
          upcomingEffectiveAt: TERMS_V2.effectiveAt }], offset: 0, limit: 100 })
      case '/api/public/queries/qb.public.legal-version':
        return json(200, { items: [{ kind: 'TERMS_APP', ...(url.searchParams.get('p.versionNo') === '3'
          ? TERMS_V3_WITHDRAWN : { ...TERMS_V2, withdrawn: false }) }], offset: 0, limit: 100 })
      case '/api/public/queries/qb.public.legal-history':
        return json(200, { items: [...(withdrawn ? [TERMS_V3_WITHDRAWN] : []), { ...TERMS_V2, withdrawn: false },
          { ...TERMS_V1, withdrawn: false }], offset: 0, limit: 100 })
      default:
        return json(404, {})
    }
  })
  return { asked, posted }
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  window.history.replaceState(null, '', '/')
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ja-JP', 'en'])
})
afterEach(async () => {
  vi.restoreAllMocks()
  await changeLanguage('en')
})

describe('a visitor', () => {
  it('reads the help by category and searches it, without the contact', async () => {
    const { asked } = server()
    window.history.replaceState(null, '', '/help')
    render(<App />)
    const account = await screen.findByTestId('help-category-ACCOUNT')
    const rewards = screen.getByTestId('help-category-REWARDS')
    // In the categories' order, whatever the questions' order.
    expect(account.compareDocumentPosition(rewards) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(rewards).getByTestId('faq-answer').innerHTML).not.toContain('<img')
    expect(screen.getByTestId('help-contact')).toHaveTextContent('Sign in to contact us.')
    expect(screen.queryByTestId('help-mail')).toBeNull()
    await userEvent.type(screen.getByTestId('help-search'), 'sign')
    // The search is asked once the typing settles; until its answer the old results give way to the loading state.
    await waitFor(() =>
      expect(asked).toContain('/api/public/queries/qb.public.faq?p.audience=APP&p.q=sign&limit=100&count=false'))
    expect(await screen.findByTestId('help-category-ACCOUNT')).toBeInTheDocument()
    expect(screen.queryByTestId('help-category-REWARDS')).toBeNull()
    expect(screen.getByTestId('public-back')).toHaveAttribute('href', '/login')
  })

  it('reads the terms in effect with the announced version and every version', async () => {
    server()
    window.history.replaceState(null, '', '/legal/terms')
    render(<App />)
    const text = await screen.findByTestId('legal-text')
    expect(text).toHaveAttribute('data-version', '1')
    // Raw HTML in the text is never rendered.
    expect(text.querySelector('script')).toBeNull()
    expect(screen.getByTestId('legal-governing')).toHaveTextContent('The Japanese version governs')
    expect(screen.getByTestId('legal-upcoming')).toHaveTextContent('Version 2')
    expect(screen.getByTestId('legal-history-2')).toHaveTextContent('Announced')
    expect(screen.getByTestId('legal-history-1')).toHaveTextContent('In effect')
    await userEvent.click(screen.getByTestId('legal-upcoming'))
    await waitFor(() => expect(screen.getByTestId('legal-text')).toHaveAttribute('data-version', '2'))
    expect(window.location.search).toBe('?v=2')
    // ㊺b: one version alone, with the way back to the one in effect.
    expect(screen.queryByTestId('legal-history')).toBeNull()
    expect(screen.queryByTestId('legal-upcoming')).toBeNull()
    await userEvent.click(screen.getByTestId('legal-back-current'))
    await waitFor(() => expect(screen.getByTestId('legal-text')).toHaveAttribute('data-version', '1'))
  })

  it('sees a withdrawn version marked in the history and on its page (review M1)', async () => {
    server(undefined, true)
    window.history.replaceState(null, '', '/legal/terms')
    render(<App />)
    const row = await screen.findByTestId('legal-history-3')
    expect(within(row).getByTestId('legal-withdrawn')).toBeInTheDocument()
    expect(within(screen.getByTestId('legal-history-2')).queryByTestId('legal-withdrawn')).toBeNull()
    await userEvent.click(within(row).getByRole('link'))
    expect(await screen.findByTestId('legal-text')).toHaveAttribute('data-version', '3')
    expect(screen.getByTestId('legal-withdrawn-note')).toBeInTheDocument()
  })

  it('in Chinese, reads the English text, told so, and may show the Japanese one', async () => {
    server()
    await changeLanguage('zh')
    window.history.replaceState(null, '', '/legal/terms')
    render(<App />)
    const body = await screen.findByTestId('legal-body')
    expect(screen.getByTestId('legal-in-english')).toBeInTheDocument()
    expect(within(body).getByTestId('markdown-view')).toHaveAttribute('lang', 'en')
    await userEvent.click(screen.getByTestId('legal-original'))
    expect(within(body).getByTestId('markdown-view')).toHaveAttribute('lang', 'ja')
    expect(within(body).getByTestId('markdown-view')).toHaveTextContent('公正に。')
  })

  it('in Japanese, reads the governing text without a note', async () => {
    server()
    await changeLanguage('ja')
    window.history.replaceState(null, '', '/legal/terms')
    render(<App />)
    expect(await screen.findByTestId('legal-body')).toHaveTextContent('公正に。')
    expect(screen.queryByTestId('legal-governing')).toBeNull()
  })

  it('reads about the app: its version and the texts', async () => {
    server()
    window.history.replaceState(null, '', '/about')
    render(<App />)
    expect(await screen.findByTestId('about-version')).toHaveTextContent(APP_VERSION)
    expect(screen.getByTestId('about-built')).not.toHaveTextContent('')
    // The IP address database's attribution (CC BY 4.0, F-S11).
    expect(screen.getByTestId('about-third-party')).toHaveTextContent('DB-IP')
    expect(screen.getByTestId('about-db-ip')).toHaveAttribute('href', 'https://db-ip.com')
    expect(screen.getByTestId('legal-links').querySelector('a[href="/legal/privacy"]')).not.toBeNull()
    expect(screen.queryByTestId('about-sign-out')).toBeNull()
  })

  it('sees where to read the terms when signing up', async () => {
    server()
    window.history.replaceState(null, '', '/signup')
    render(<App />)
    const link = await screen.findByTestId('legal-link-TERMS_APP')
    expect(link).toHaveAttribute('href', '/legal/terms')
    // No new window: in an installed app it has no way back but closing it.
    expect(link).not.toHaveAttribute('target')
    await userEvent.click(link)
    const sheet = await screen.findByTestId('legal-sheet')
    expect(await within(sheet).findByTestId('legal-text')).toHaveAttribute('data-version', '1')
    expect(window.location.pathname).toBe('/signup')
    await expectAccessible()
    // ㊺d: the version alone, no other versions, the address stays.
    expect(within(sheet).queryByTestId('legal-upcoming')).toBeNull()
    expect(within(sheet).queryByTestId('legal-history')).toBeNull()
    expect(window.location.search).toBe('')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByTestId('legal-sheet')).toBeNull())
    expect(screen.getByTestId('legal-link-PRIVACY')).not.toHaveAttribute('target')
  })
})

describe('a signed-in Taker', () => {
  beforeEach(() => session.store('access', 'refresh'))

  it('accepts the texts in effect with the welcome step', async () => {
    const { posted } = server({ profile: null, consents: [consent('TERMS_APP', 3, true), consent('PRIVACY', 1, true)] })
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/welcome'))
    // No prompt before the profile: the welcome step accepts.
    expect(screen.queryByTestId('consent-gate')).toBeNull()
    expect(await screen.findByTestId('legal-link-TERMS_APP')).toHaveAttribute('aria-haspopup', 'dialog')
    expect(screen.getByTestId('profile-save')).toBeDisabled()
    await userEvent.click(screen.getByTestId('profile-terms'))
    await userEvent.click(screen.getByTestId('profile-save'))
    await waitFor(() => expect(window.location.pathname).toBe('/'))
    expect(posted.find((p) => p.path === '/api/processes/QB_PROFILE_SAVE/latest')?.body).toMatchObject({
      acceptTerms: true, termsVersionNo: 3, privacyVersionNo: 1 })
  })

  it('who must accept again sees only the prompt, then the app', async () => {
    const { posted } = server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null,
      preferredCurrency: 'JPY', revision: 1 }, consents: [consent('TERMS_APP', 3, true), consent('PRIVACY', 1, false)] })
    render(<App />)
    expect(await screen.findByTestId('consent-gate')).toHaveTextContent('TERMS_APP changed.')
    expect(screen.queryByRole('navigation', { name: 'App' })).toBeNull()
    // ㊺c: no box to tick, the button is the agreement.
    expect(screen.queryByTestId('consent-agree')).toBeNull()
    await userEvent.click(screen.getByTestId('consent-accept'))
    await waitFor(() => expect(screen.queryByTestId('consent-gate')).toBeNull())
    expect(screen.getByRole('navigation', { name: 'App' })).toBeInTheDocument()
    expect(posted.find((p) => p.path === '/api/processes/QB_CONSENT_ACCEPT/latest')?.body).toEqual({
      items: [{ kind: 'TERMS_APP', versionNo: 3 }] })
  })

  it('reads the very version the prompt names (review L6)', async () => {
    server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 1 },
      consents: [consent('TERMS_APP', 3, true)] })
    render(<App />)
    const item = within(await screen.findByTestId('consent-item-TERMS_APP'))
    expect(item.getByTestId('legal-link-TERMS_APP')).toHaveAttribute('href', '/legal/terms?v=3')
  })

  it('told a newer version took effect, shows it and accepts that one with another click (review M2)', async () => {
    const { posted } = server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null,
      preferredCurrency: 'JPY', revision: 1 }, consents: [consent('TERMS_APP', 3, true)], outdatedOnce: true })
    render(<App />)
    expect(await screen.findByTestId('consent-item-TERMS_APP')).toHaveTextContent(/(version 3|第 3 版)/)
    await userEvent.click(screen.getByTestId('consent-accept'))
    await waitFor(() => expect(screen.getByTestId('consent-item-TERMS_APP')).toHaveTextContent(/(version 4|第 4 版)/))
    expect(screen.getByTestId('consent-error')).toBeInTheDocument()
    // What the user agreed to was version 3: version 4 is accepted only with another click, on what is shown now.
    await userEvent.click(screen.getByTestId('consent-accept'))
    await waitFor(() => expect(screen.queryByTestId('consent-gate')).toBeNull())
    expect(posted.filter((p) => p.path === '/api/processes/QB_CONSENT_ACCEPT/latest').map((p) => p.body)).toEqual([
      { items: [{ kind: 'TERMS_APP', versionNo: 3 }] }, { items: [{ kind: 'TERMS_APP', versionNo: 4 }] }])
  })

  it('whose address is not verified is told, not stopped (nothing they do writes)', async () => {
    server({ emailVerified: false, profile: { displayName: 'Mei', countryCode: 'JP', city: null,
      preferredCurrency: 'JPY', revision: 1 }, consents: [consent('TERMS_APP', 3, true)] })
    render(<App />)
    expect(await screen.findByTestId('consent-unverified')).toBeInTheDocument()
    expect(screen.queryByTestId('consent-gate')).toBeNull()
    expect(screen.getByRole('navigation', { name: 'App' })).toBeInTheDocument()
  })

  it('finds the help, the texts and the contact address from the account', async () => {
    server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 1 },
      support: 'help@quizbuks.example' })
    window.history.replaceState(null, '', '/settings')
    render(<App />)
    await userEvent.click(await screen.findByTestId('account-about'))
    expect(await screen.findByTestId('about-sign-out')).toBeInTheDocument()
    window.history.replaceState(null, '', '/help')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(await screen.findByTestId('help-mail')).toHaveAttribute('href', 'mailto:help@quizbuks.example')
    // Signed in, the help is a row of the settings (Q113d-2), in the app's frame (2026-11-29): the frame's back button
    // goes up to them, the app's navigation stays, and the band of the pages before signing in is not there.
    expect(screen.getByTestId('header-back')).toHaveAttribute('href', '/settings')
    expect(screen.getByTestId('header-back')).toHaveAccessibleName('Back to Settings')
    expect(screen.getByRole('navigation', { name: 'App' })).toBeInTheDocument()
    expect(screen.queryByTestId('public-header')).toBeNull()
  })
})

/*
 * The boards ㊺ ㊺b ㊺c ㊺d (Q122c, prototype v204/v208) in Chinese: the user terms with versions 1 to 4, version 3 in
 * effect since 2026-10-01 and version 4 announced for 12-15, on 2026-12-02 (the prototype's today).
 */
describe('the legal texts as the boards ㊺ draw them', () => {
  const body = { en: '# Terms of Use\n\n## 1. About these terms\n\nThese terms apply.', ja: '# 利用規約\n\n本規約。' }
  const title = { en: 'Terms of Use', ja: '利用規約' }
  const V = (versionNo: number, effectiveAt: string, summary: string | null) => ({ kind: 'TERMS_APP', versionNo, title,
    body, changeSummary: summary ? { zh: summary } : null, requiresConsent: true, effectiveAt, withdrawn: false })
  const versions = [V(4, '2026-12-15T00:00:00+09:00', '加了有奖活动中奖品退换的说明。'),
    V(3, '2026-10-01T00:00:00+09:00', '学分转出改为只限日本的银行账户。'), V(2, '2026-06-01T00:00:00+09:00', null),
    V(1, '2026-03-01T00:00:00+09:00', null)]
  const due = [
    { kind: 'TERMS_APP', versionId: 't4', versionNo: 4, title, changeSummary: { zh: '加了有奖活动中奖品退换的说明。' },
      requiresConsent: true, effectiveAt: '2026-12-15T00:00:00+09:00', toAccept: 4, accepted: 3, mustAccept: true },
    { kind: 'PRIVACY', versionId: 'p3', versionNo: 3, title, changeSummary: { zh: '写明转出学分时银行信息交给谁。' },
      requiresConsent: true, effectiveAt: '2026-12-15T00:00:00+09:00', toAccept: 3, accepted: 2, mustAccept: true }]

  function boardServer(consents: Record<string, unknown>[] = []) {
    let rows = consents
    const posted: unknown[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
      const url = new URL(request.url, window.location.origin)
      const path = decodeURIComponent(url.pathname)
      const signedIn = rows.length > 0
      switch (path) {
        case '/api/auth/entries/app':
          return json(200, ENTRY)
        case '/api/auth/oidc/providers':
          return json(200, [])
        case '/api/auth/me':
          return signedIn ? json(200, { userId: 'u1', displayName: '林小雨', email: 'xy@example.com',
            roles: ['QB_TAKER'], permissions: ['qb.me'], emailVerified: true, idleTimeoutSeconds: 0 }) : json(401, {})
        case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
          return json(200, { items: [{ id: 'p1', version: 1, attributes: { displayName: '林小雨', countryCode: 'JP',
            city: null, preferredCurrency: 'JPY', revision: 1 } }], offset: 0, limit: 1 })
        case '/api/queries/qb.me.consents':
          return json(200, { items: rows, offset: 0, limit: 20 })
        case '/api/processes/QB_CONSENT_ACCEPT/latest':
          posted.push(await request.clone().json())
          rows = rows.map((row) => ({ ...row, mustAccept: false }))
          return json(200, { output: { recorded: ['TERMS_APP', 'PRIVACY'] } })
        case '/api/public/queries/qb.public.legal':
          return json(200, { items: [{ ...versions[1], upcomingVersionNo: 4, upcomingEffectiveAt: versions[0].effectiveAt }],
            offset: 0, limit: 100 })
        case '/api/public/queries/qb.public.legal-version':
          return json(200, { items: versions.filter((v) => String(v.versionNo) === url.searchParams.get('p.versionNo')),
            offset: 0, limit: 100 })
        case '/api/public/queries/qb.public.legal-history':
          return json(200, { items: versions, offset: 0, limit: 100 })
        default:
          return json(200, { items: [], offset: 0, limit: 20, total: 0 })
      }
    })
    return { posted }
  }

  beforeEach(async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-02T14:00:00+09:00'))
    await changeLanguage('zh')
  })

  it('㊺: the title and its version line, the yellow row, the note, the text and every version', async () => {
    boardServer()
    window.history.replaceState(null, '', '/legal/terms')
    render(<App />)
    expect(await screen.findByTestId('legal-version')).toHaveTextContent('第 3 版 · 2026年10月1日起施行')
    expect(document.getElementById('legal-title')).toHaveTextContent('用户条款')
    const upcoming = screen.getByTestId('legal-upcoming')
    expect(upcoming).toHaveTextContent('第 4 版 12月15日 起施行点这里先看新版')
    expect(upcoming).toHaveAttribute('href', '/legal/terms?v=4')
    expect(screen.getByTestId('legal-governing'))
      .toHaveTextContent('这份文件还没有中文版，下面是英文版。以日文版为准，其他语言的版本只供参考。看日文原文')
    expect(within(screen.getByTestId('legal-text')).getAllByRole('heading')[0]).toHaveTextContent('Terms of Use')
    expect(screen.getByRole('heading', { name: '全部版本' })).toBeInTheDocument()
    const rows = within(screen.getByTestId('legal-history')).getAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([
      '第 4 版预告12月15日起施行加了有奖活动中奖品退换的说明。',
      '第 3 版施行中2026年10月1日起施行学分转出改为只限日本的银行账户。',
      '第 2 版2026年6月1日起施行',
      '第 1 版2026年3月1日起施行'])
    // Each row is one link, no loose "read version N".
    expect(rows.map((row) => within(row).getAllByRole('link').length)).toEqual([1, 1, 1, 1])
    expect(within(rows[1]).getByRole('link')).toHaveAttribute('href', '/legal/terms')
    await userEvent.click(screen.getByTestId('legal-original'))
    expect(screen.getByTestId('legal-original')).toHaveTextContent('看译文')
  })

  it('㊺b: an older version, replaced, with the way back and nothing else', async () => {
    boardServer()
    window.history.replaceState(null, '', '/legal/terms?v=2')
    render(<App />)
    expect(await screen.findByTestId('legal-version')).toHaveTextContent('第 2 版 · 2026年6月1日起施行 · 已由第 3 版取代')
    expect(screen.getByTestId('legal-back-current')).toHaveTextContent('回到施行中的第 3 版')
    expect(screen.getByTestId('legal-back-current')).toHaveAttribute('href', '/legal/terms')
    expect(screen.getByTestId('legal-governing')).toBeInTheDocument()
    expect(screen.queryByTestId('legal-upcoming')).toBeNull()
    expect(screen.queryByTestId('legal-history')).toBeNull()
  })

  it('㊺c ㊺d: what changed, a row per text opening its sheet, then 同意并继续 with no box to tick', async () => {
    session.store('access', 'refresh')
    const { posted } = boardServer(due)
    render(<App />)
    const gate = await screen.findByTestId('consent-gate')
    expect(within(gate).getByRole('heading', { level: 1 })).toHaveTextContent('条款更新了')
    expect(screen.getByTestId('consent-intro')).toHaveTextContent('12月15日起施行新版。看一下改了什么，同意后继续使用。')
    expect(within(screen.getByTestId('consent-changes')).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '用户条款：加了有奖活动中奖品退换的说明。', '隐私政策：写明转出学分时银行信息交给谁。'])
    expect(screen.getByTestId('consent-changes')).toHaveTextContent(/^改了什么/)
    expect(screen.getByTestId('consent-item-TERMS_APP')).toHaveTextContent('用户条款 · 第 4 版12月15日起施行')
    expect(screen.getByTestId('consent-item-PRIVACY')).toHaveTextContent('隐私政策 · 第 3 版12月15日起施行')
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByTestId('consent-accept')).toHaveTextContent('同意并继续')
    expect(screen.getByTestId('consent-sign-out')).toHaveTextContent('退出登录')

    // ㊺d: the sheet with the version asked, no × to see, closed by a swipe down.
    await userEvent.click(within(screen.getByTestId('consent-item-TERMS_APP')).getByRole('link'))
    const sheet = await screen.findByTestId('legal-sheet')
    expect(within(sheet).getByRole('heading', { name: '用户条款' })).toBeInTheDocument()
    expect(await within(sheet).findByTestId('legal-version')).toHaveTextContent('第 4 版 · 12月15日起施行')
    expect(within(sheet).getByTestId('legal-governing')).toBeInTheDocument()
    expect(within(sheet).queryByTestId('legal-history')).toBeNull()
    expect(within(sheet).getByTestId('legal-sheet-close')).toHaveClass('sr-only')
    const handle = within(sheet).getByTestId('legal-sheet-handle')
    fireEvent.pointerDown(handle, { clientY: 100 })
    fireEvent.pointerUp(handle, { clientY: 300 })
    await waitFor(() => expect(screen.queryByTestId('legal-sheet')).toBeNull())

    await userEvent.click(screen.getByTestId('consent-accept'))
    await waitFor(() => expect(screen.queryByTestId('consent-gate')).toBeNull())
    expect(posted).toEqual([{ items: [{ kind: 'TERMS_APP', versionNo: 4 }, { kind: 'PRIVACY', versionNo: 3 }] }])
  })
})
