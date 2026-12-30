import { changeLanguage, configureClient, session } from '@jabiz/client'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expectAccessible } from '@jabiz/ui/testing'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { withoutLeadingHeading } from './qb/LegalPage'
import './messages'
import { APP_VERSION } from './pages/AboutPage'

/*
 * Terms, privacy and help in the app (docs/quizbuks/plans/Q7-messages-legal.md, Q7b): the help centre and the texts
 * without signing in, the texts in the reader's language with English governing, the agreement on the welcome step,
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
/** The licences the build would write (㊳b): one with a home page and a text, one scoped without either. */
const OSS = [
  { name: '@radix-ui/react-dialog', version: '1.1.2', license: 'MIT', homepage: null, text: '' },
  { name: 'react', version: '19.3.0', license: 'MIT', homepage: 'https://github.com/facebook/react',
    text: 'MIT License\n\nCopyright (c) Meta Platforms, Inc. and affiliates.' },
]

/** No question is published (㊲ with an empty list). */
let noFaq = false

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
      case '/oss-licenses.json':
        return json(200, OSS)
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
        const rows = noFaq ? [] : [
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
  noFaq = false
  vi.restoreAllMocks()
  await changeLanguage('en')
})

describe('a visitor', () => {
  it('reads the help as board ㊲ draws it: one list of questions, each on its own page; asked to sign in to mail', async () => {
    const { asked } = server()
    window.history.replaceState(null, '', '/help')
    render(<App />)
    const help = await screen.findByTestId('help')
    expect(within(help).getByRole('heading', { level: 1 })).toHaveTextContent('Help')
    // The board's order: the title, the search, "Ask the AI", the questions' heading, the questions, the mail button.
    const order = ['page-lead', 'help-search', 'help-ask-row', 'help-faq-title', 'faq-entry', 'help-mail']
    await screen.findAllByTestId('faq-entry')
    const nodes = order.map((id) => within(help).getAllByTestId(id)[0])
    for (let i = 1; i < nodes.length; i++) {
      expect(nodes[i - 1].compareDocumentPosition(nodes[i]) & Node.DOCUMENT_POSITION_FOLLOWING, order[i]).toBeTruthy()
    }
    expect(screen.getByTestId('help-search')).toHaveAttribute('placeholder', 'Search the help')
    // No row of text links at the bottom (Q122b2): the board draws none.
    expect(screen.queryByTestId('footer-rows')).toBeNull()
    expect(screen.getByTestId('help-ask-row')).toHaveTextContent('Ask the AI')
    expect(screen.getByTestId('help-ask-row')).toHaveAttribute('href', '/login?next=%2Fhelp%2Fask')
    expect(screen.getByTestId('help-faq-title')).toHaveTextContent('Frequently asked questions')
    // One list in the categories' order, whatever the questions' order; no category headings, no folded answers.
    expect(screen.getAllByTestId('faq-entry').map((row) => row.textContent))
      .toEqual(['How do I sign up?', 'When are rewards paid?'])
    expect(screen.queryByTestId('help-category-ACCOUNT')).toBeNull()
    expect(screen.queryByTestId('faq-answer')).toBeNull()
    expect(screen.getAllByTestId('faq-entry')[1]).toHaveAttribute('href', '/help/q/f1')
    // Signed out, the mail button asks to sign in first (the address is for signed-in users, Q7-8).
    expect(screen.getByTestId('help-mail')).toHaveTextContent('Still stuck? E-mail us')
    expect(screen.getByTestId('help-mail')).toHaveAttribute('href', '/login?next=%2Fhelp')
    await userEvent.type(screen.getByTestId('help-search'), 'sign')
    await waitFor(() =>
      expect(asked).toContain('/api/public/queries/qb.public.faq?p.audience=APP&p.q=sign&limit=100&count=false'))
    await waitFor(() => expect(screen.getAllByTestId('faq-entry').map((row) => row.textContent))
      .toEqual(['How do I sign up?']))
    expect(screen.getByTestId('public-back')).toHaveAttribute('href', '/login')
  })

  it('signed out, lays the help out by the frame\'s spec: the title row 16 px in and 20 px down, as signed in (㊲)', async () => {
    // The public pages' frame gave no `--x-*` lengths: the title row's `px-(--x-side)` and `pt-(--x-lead-top)` came
    // to nothing, so the title stood ~10 px from the edge and against the header while the rest stood 16 px in.
    server()
    window.history.replaceState(null, '', '/help')
    render(<App />)
    const lead = within(await screen.findByTestId('help')).getByTestId('page-lead')
    const frame = lead.closest<HTMLElement>('[data-slot="public-frame"]')
    expect(frame, 'the public page sits in a frame with the spec\'s lengths').not.toBeNull()
    expect(frame!.style.getPropertyValue('--x-side')).toBe('16px')
    expect(frame!.style.getPropertyValue('--x-lead-top')).toBe('20px')
    expect(lead).toHaveClass('-mx-4', 'px-(--x-side)', 'pt-(--x-lead-top)')
    // About (㊳) has the same first row in the same frame.
    cleanup()
    window.history.replaceState(null, '', '/about')
    render(<App />)
    const about = await screen.findByTestId('page-lead')
    expect(about.closest<HTMLElement>('[data-slot="public-frame"]')?.style.getPropertyValue('--x-side')).toBe('16px')
  })

  it('with no question published, says so in a line under the questions\' heading, at its left edge (㊲, ⑦c rule 4)', async () => {
    noFaq = true
    server()
    window.history.replaceState(null, '', '/help')
    render(<App />)
    const empty = await screen.findByTestId('help-empty')
    expect(empty).toHaveTextContent('No questions have been published yet.')
    // A block of the page, not the page's empty state: no centred section with its 56 px above it.
    expect(empty).not.toHaveAttribute('data-slot', 'empty-state')
    expect(empty).not.toHaveClass('text-center')
    expect(screen.getByTestId('help-faq-title').compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING)
      .toBeTruthy()
    // Nothing searched: no way on besides the page's own (⑦c's ㊲ row is for a search).
    expect(screen.queryByTestId('help-empty-ask')).toBeNull()
  })

  it('with nothing found for a search, says so and offers "Ask the AI" across the row, the words carried over (⑦c ㊲)', async () => {
    server()
    window.history.replaceState(null, '', '/help')
    render(<App />)
    await screen.findAllByTestId('faq-entry')
    await userEvent.type(screen.getByTestId('help-search'), 'refund')
    const empty = await screen.findByTestId('help-empty')
    expect(empty).toHaveTextContent('No help found for that.')
    const ask = screen.getByTestId('help-empty-ask')
    expect(ask).toHaveTextContent('Ask the AI')
    // Signed out, as the "Ask the AI" card: signing in first, back to the conversation with the words.
    expect(ask).toHaveAttribute('href', `/login?next=${encodeURIComponent('/help/ask?q=refund')}`)
    // The mail button's look (㊲): the outline pill across the row.
    expect(ask).toHaveClass('bg-transparent', 'w-full')
    // Between the line and the mail button; the card above stays.
    const mail = screen.getByTestId('help-mail')
    expect(empty.compareDocumentPosition(ask) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(ask.compareDocumentPosition(mail) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByTestId('help-ask-row')).toBeInTheDocument()
  })

  it('in Japanese and Chinese, words the search\'s empty line and its button as ⑦c', async () => {
    server()
    for (const [lang, line, button] of [['ja', '関連するヘルプは見つかりませんでした。', 'AI に聞く'],
      ['zh', '没有找到相关的帮助。', '问 AI']] as const) {
      await changeLanguage(lang)
      window.history.replaceState(null, '', '/help')
      const { unmount } = render(<App />)
      await screen.findAllByTestId('faq-entry')
      await userEvent.type(screen.getByTestId('help-search'), 'zzz')
      expect(await screen.findByTestId('help-empty')).toHaveTextContent(line)
      expect(screen.getByTestId('help-empty-ask')).toHaveTextContent(button)
      unmount()
    }
  })

  it('opens a question on its own page, the answer without raw HTML; an unknown one says so', async () => {
    server()
    window.history.replaceState(null, '', '/help/q/f1')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'When are rewards paid?' })).toBeInTheDocument()
    expect(screen.getByTestId('faq-answer')).toHaveTextContent('At once.')
    expect(screen.getByTestId('faq-answer').innerHTML).not.toContain('<img')
    cleanup()
    window.history.replaceState(null, '', '/help/q/nope')
    render(<App />)
    expect(await screen.findByTestId('faq-missing')).toHaveTextContent('This question isn’t here')
    expect(screen.getByTestId('empty-action')).toHaveAttribute('href', '/help')
  })

  it('in Chinese, reads the help in board ㊲\'s words', async () => {
    server()
    await changeLanguage('zh')
    window.history.replaceState(null, '', '/help')
    render(<App />)
    await screen.findAllByTestId('faq-entry')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('帮助')
    expect(screen.getByTestId('help-search')).toHaveAttribute('placeholder', '搜索帮助')
    expect(screen.getByTestId('help-ask-row')).toHaveTextContent('问 AI只回答怎样使用，随时可以转人工')
    expect(screen.getByTestId('help-faq-title')).toHaveTextContent('常见问题')
    expect(screen.getByTestId('help-mail')).toHaveTextContent('还没解决？发邮件给我们')
    // ㊲: the outline pill, no fill in either appearance.
    expect(screen.getByTestId('help-mail')).toHaveClass('bg-transparent', 'dark:bg-transparent')
  })

  it('signed out, "Ask the AI" asks to sign in and comes back', async () => {
    server()
    window.history.replaceState(null, '', '/help/ask')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    expect(new URLSearchParams(window.location.search).get('next')).toBe('/help/ask')
  })

  it('reads the terms in effect with the announced version and every version', async () => {
    server()
    window.history.replaceState(null, '', '/legal/terms')
    render(<App />)
    const text = await screen.findByTestId('legal-text')
    expect(text).toHaveAttribute('data-version', '1')
    // Raw HTML in the text is never rendered.
    expect(text.querySelector('script')).toBeNull()
    // English governs (2026-12-30): an English reader reads the governing text, with no note.
    expect(screen.queryByTestId('legal-governing')).toBeNull()
    expect(screen.getByTestId('legal-upcoming')).toHaveTextContent('Version 2')
    expect(screen.getByTestId('legal-history-2')).toHaveTextContent('Announced')
    expect(screen.getByTestId('legal-history-1')).toHaveTextContent('In effect')
    // Signed out, the texts end with the help and the texts as rows (v265); the help and About have none (Q122b2).
    expect(screen.getByTestId('footer-rows')).toBeInTheDocument()
    // Q122c ㊺: the yellow row is itself the link.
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

  it('in Chinese, reads the English text, told so, with nothing to switch to (English governs)', async () => {
    server()
    await changeLanguage('zh')
    window.history.replaceState(null, '', '/legal/terms')
    render(<App />)
    const body = await screen.findByTestId('legal-body')
    expect(screen.getByTestId('legal-in-english')).toBeInTheDocument()
    expect(screen.getByTestId('legal-governing')).toHaveTextContent('以英文版为准')
    expect(within(body).getByTestId('markdown-view')).toHaveAttribute('lang', 'en')
    expect(screen.queryByTestId('legal-original')).toBeNull()
  })

  it('in Japanese, reads the Japanese text with the note, and may show the English one that governs', async () => {
    server()
    await changeLanguage('ja')
    window.history.replaceState(null, '', '/legal/terms')
    render(<App />)
    const body = await screen.findByTestId('legal-body')
    expect(body).toHaveTextContent('公正に。')
    expect(screen.getByTestId('legal-governing')).toHaveTextContent('英語の文章を正文とします。他の言語は参考のための翻訳です。英語の原文を読む')
    expect(screen.queryByTestId('legal-in-english')).toBeNull()
    // White on the grey note in the light look, no fill in the dark one (P7 board check).
    expect(screen.getByTestId('legal-original')).toHaveClass('bg-background', 'dark:bg-transparent')
    await userEvent.click(screen.getByTestId('legal-original'))
    expect(within(body).getByTestId('markdown-view')).toHaveAttribute('lang', 'en')
    expect(within(body).getByTestId('markdown-view')).toHaveTextContent('Play fair.')
    expect(screen.getByTestId('legal-original')).toHaveTextContent('翻訳を読む')
  })

  it('the notice under the Act on Specified Commercial Transactions says nothing of which language governs', async () => {
    server()
    await changeLanguage('ja')
    window.history.replaceState(null, '', '/legal/commerce')
    render(<App />)
    expect(await screen.findByTestId('legal-body')).toHaveTextContent('公正に。')
    expect(screen.getByTestId('legal-page')).toHaveAttribute('data-kind', 'COMMERCE_NOTICE')
    expect(screen.queryByTestId('legal-governing')).toBeNull()
    expect(screen.queryByTestId('legal-original')).toBeNull()
  })

  it('reads about the app as board ㊳ draws it: the title, the brand, the version, the rows, DB-IP as text', async () => {
    server()
    await changeLanguage('zh')
    window.history.replaceState(null, '', '/about')
    render(<App />)
    const about = await screen.findByTestId('about')
    const title = within(about).getByRole('heading', { level: 1 })
    expect(title).toHaveTextContent('关于本 App')
    expect(title).toBeVisible()
    expect(within(title).getByTestId('lead-icon')).toBeInTheDocument()
    expect(within(screen.getByTestId('about-brand')).getByTestId('brand-mark')).toBeInTheDocument()
    expect(screen.getByTestId('about-tagline')).toHaveTextContent('回答知识问答，赚学分和奖品')
    expect(screen.getByTestId('about-version')).toHaveTextContent(new RegExp(`^${APP_VERSION.replace(/\./g, '\\.')}( · \\d+月\\d+日更新)?$`))
    const rows = ['about-row-terms', 'about-row-privacy', 'about-row-contest', 'about-row-licenses']
      .map((id) => screen.getByTestId(id))
    expect(rows.map((row) => row.textContent)).toEqual(['用户条款', '隐私政策', '有奖活动规则', '开源软件许可'])
    expect(rows.map((row) => row.getAttribute('href')))
      .toEqual(['/legal/terms', '/legal/privacy', '/legal/contest-rules', '/about/licenses'])
    // The rows have no ›: the board draws none.
    expect(rows.every((row) => row.querySelector('svg') === null)).toBe(true)
    // The IP address database's attribution (CC BY 4.0, F-S11), plain text: its link is ㊳b's "Data" row (v211).
    const note = screen.getByTestId('about-third-party')
    expect(note).toHaveTextContent('按网络地址判断地区使用 DB-IP 的数据（CC BY 4.0）。')
    expect(note.querySelector('a')).toBeNull()
    expect(screen.queryByTestId('about-sign-out')).toBeNull()
    // No row of text links at the bottom (Q122b2): the texts are rows of the page.
    expect(screen.queryByTestId('footer-rows')).toBeNull()
    await expectAccessible()
    // The licences' row opens ㊳b.
    await userEvent.click(rows[3])
    expect(await screen.findByTestId('oss-licenses')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/about/licenses')
  })

  it('lists the open-source licences as board ㊳b draws them: the data with its source, then the software', async () => {
    server()
    await changeLanguage('zh')
    window.history.replaceState(null, '', '/about/licenses')
    render(<App />)
    const page = await screen.findByTestId('oss-licenses')
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('开源软件许可')
    expect(screen.getByTestId('lead-note')).toHaveTextContent('这个 App 用到的开源软件，点一项看许可全文')
    expect(screen.getByTestId('oss-data-title')).toHaveTextContent('数据')
    const dbIp = screen.getByTestId('oss-db-ip')
    expect(dbIp).toHaveAttribute('href', 'https://db-ip.com')
    expect(dbIp).toHaveTextContent('DB-IP 地址库按网络地址判断地区 · db-ip.comCC BY 4.0')
    // ㊳b: the note starts under the title's text, the rows have a line under them only.
    expect(screen.getByTestId('oss-note')).toHaveClass('pl-[calc(var(--x-lead-icon)+0.625rem)]')
    expect(dbIp).not.toHaveClass('border-t')
    expect(await screen.findByTestId('oss-software-title')).toHaveTextContent('软件 · 2 个')
    const rows = screen.getAllByTestId('oss-package')
    expect(rows.map((row) => row.textContent)).toEqual(['@radix-ui/react-dialog1.1.2MIT', 'react19.3.0MIT'])
    expect(rows[0]).toHaveAttribute('href', '/about/licenses/%40radix-ui%2Freact-dialog%401.1.2')
    expect(screen.getByTestId('oss-footer')).toHaveTextContent('列表随每个版本生成，与这个版本实际带的软件一致。')
    // The order of the board: title, data, the software, the footer.
    const order = ['page-lead', 'oss-data-title', 'oss-db-ip', 'oss-software-title', 'oss-footer']
      .map((id) => screen.getByTestId(id))
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    await expectAccessible()
    await userEvent.click(rows[1])
    expect(await screen.findByTestId('oss-license')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/about/licenses/react%4019.3.0')
  })

  it('reads one licence as board ㊳c draws it: version and licence, home page, the text verbatim in English', async () => {
    server()
    await changeLanguage('zh')
    window.history.replaceState(null, '', '/about/licenses/react%4019.3.0')
    render(<App />)
    const page = await screen.findByTestId('oss-license')
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('react')
    expect(screen.getByTestId('lead-note')).toHaveTextContent('19.3.0 · MIT 许可')
    const home = screen.getByTestId('oss-homepage')
    expect(home).toHaveAttribute('href', 'https://github.com/facebook/react')
    expect(home).toHaveTextContent('项目主页github.com/facebook/react')
    expect(within(page).getByRole('heading', { level: 2 })).toHaveTextContent('许可全文（原文）')
    const text = screen.getByTestId('oss-text')
    expect(text.tagName).toBe('PRE')
    expect(text).toHaveAttribute('lang', 'en')
    expect(text.textContent).toBe('MIT License\n\nCopyright (c) Meta Platforms, Inc. and affiliates.')
    // No grey placeholder on this page (㊳c).
    expect(screen.queryByTestId('row-placeholder')).toBeNull()
    await expectAccessible()
  })

  it('says so when a licence is not in this version\'s list, and leads back to the list', async () => {
    server()
    await changeLanguage('zh')
    window.history.replaceState(null, '', '/about/licenses/left-pad%401.0.0')
    render(<App />)
    expect(await screen.findByTestId('oss-missing')).toHaveTextContent('找不到这个软件')
    expect(screen.getByTestId('empty-action')).toHaveAttribute('href', '/about/licenses')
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

describe('a signed-in Learner', () => {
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

  it('reads a text without the row of text links at the bottom (Q122e: none on a signed-in page)', async () => {
    server({ profile: { displayName: 'Mei', countryCode: 'JP', city: null, preferredCurrency: 'JPY', revision: 1 } })
    window.history.replaceState(null, '', '/legal/terms')
    render(<App />)
    expect(await screen.findByTestId('legal-text')).toBeInTheDocument()
    expect(screen.queryByTestId('footer-rows')).toBeNull()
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
    expect(await screen.findByTestId('about-version')).toBeInTheDocument()
    // Signing out is in the settings (㉖), not on About (board ㊳).
    expect(screen.queryByTestId('about-sign-out')).toBeNull()
    window.history.replaceState(null, '', '/help')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(await screen.findByTestId('help-mail')).toHaveAttribute('href', 'mailto:help@quizbuks.example')
    // Signed in, the help is a page of the app's frame (2026-11-29) whose first row is its title (Q120a, board ㊲): no
    // bar with a way back; the app's navigation stays, and the band of the pages before signing in is not there.
    expect(screen.queryByTestId('header-back')).toBeNull()
    expect(screen.getByTestId('page-lead')).toHaveTextContent('Help')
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
  // Noon in Japan: the same day where the tests run (CI in UTC, here in JST); dates are shown in the viewer's zone.
  const versions = [V(4, '2026-12-15T12:00:00+09:00', '加了有奖活动中奖品退换的说明。'),
    V(3, '2026-10-01T12:00:00+09:00', '学分转出改为只限日本的银行账户。'), V(2, '2026-06-01T12:00:00+09:00', null),
    V(1, '2026-03-01T12:00:00+09:00', null)]
  const due = [
    { kind: 'TERMS_APP', versionId: 't4', versionNo: 4, title, changeSummary: { zh: '加了有奖活动中奖品退换的说明。' },
      requiresConsent: true, effectiveAt: '2026-12-15T12:00:00+09:00', toAccept: 4, accepted: 3, mustAccept: true },
    { kind: 'PRIVACY', versionId: 'p3', versionNo: 3, title, changeSummary: { zh: '写明转出学分时银行信息交给谁。' },
      requiresConsent: true, effectiveAt: '2026-12-15T12:00:00+09:00', toAccept: 3, accepted: 2, mustAccept: true }]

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
    // ㊺: the yellow row and the grey note have 12 px corners, written out (the brand's theme steps are square).
    expect(upcoming).toHaveClass('rounded-[12px]')
    expect(screen.getByTestId('legal-governing')).toHaveClass('rounded-[12px]')
    expect(screen.getByTestId('legal-governing'))
      .toHaveTextContent(/^这份文件还没有中文版，下面是英文版。以英文版为准，其他语言的版本只供参考。$/)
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
    // Shown in English, the governing text: nothing to switch to.
    expect(screen.queryByTestId('legal-original')).toBeNull()
  })

  it('㊺b: an older version, replaced, with the way back and nothing else', async () => {
    boardServer()
    window.history.replaceState(null, '', '/legal/terms?v=2')
    render(<App />)
    expect(await screen.findByTestId('legal-version')).toHaveTextContent('第 2 版 · 2026年6月1日起施行 · 已由第 3 版取代')
    expect(screen.getByTestId('legal-back-current')).toHaveTextContent('回到施行中的第 3 版')
    expect(screen.getByTestId('legal-back-current')).toHaveAttribute('href', '/legal/terms')
    // The outline buttons have no fill in the dark appearance either (P7 board check; 看英文原文's look is checked
    // in Japanese above: here the text is shown in English, so there is none).
    expect(screen.getByTestId('legal-back-current')).toHaveClass('bg-transparent', 'dark:bg-transparent')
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
    expect(screen.getByTestId('consent-changes')).toHaveTextContent(/^修改内容/)
    expect(screen.getByTestId('consent-item-TERMS_APP')).toHaveTextContent('用户条款 · 第 4 版12月15日起施行')
    expect(screen.getByTestId('consent-item-PRIVACY')).toHaveTextContent('隐私政策 · 第 3 版12月15日起施行')
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByTestId('consent-accept')).toHaveTextContent('同意并继续')
    expect(screen.getByTestId('consent-sign-out')).toHaveTextContent('退出登录')
    expect(screen.getByTestId('consent-sign-out')).toHaveClass('bg-transparent', 'dark:bg-transparent')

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

describe('the text under its title', () => {
  it('drops the heading the text starts with, which only repeats the title', () => {
    expect(withoutLeadingHeading('# 利用規約\n\n本規約は…')).toBe('本規約は…')
    expect(withoutLeadingHeading('## Terms of Use\n\n### 1. About\n\nText')).toBe('### 1. About\n\nText')
    expect(withoutLeadingHeading('### 1. About\n\nText')).toBe('### 1. About\n\nText')
    expect(withoutLeadingHeading('Text first\n\n# Later')).toBe('Text first\n\n# Later')
  })
})
