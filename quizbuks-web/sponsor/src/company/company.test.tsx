import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }
const APPROVED = { contactName: 'Sara', company: 'Acme Bakery', intro: 'Since 1990.', avatar: 'f-logo',
  reviewStatus: 'APPROVED', approvedAt: '2026-10-14T00:00:00Z', revision: 2 }
const PUBLISHED = { userId: 's1', handle: 'acme-bakery', language: 'en', headline: 'Fresh bread', cover: 'f-cover',
  website: null, status: 'PUBLISHED', rejectReason: null, takedownReason: null, takenDownAt: null,
  publishedAt: '2026-10-15T00:00:00Z', reviewRequired: false, revision: 3 }
const PRODUCT = { productId: 'pr1', name: 'Rye', description: null, image: null, price: null, currency: null,
  shopUrl: null, seq: 0, status: 'LISTED', revision: 1 }
const VERIFIED = { verificationId: 'v1', companyName: 'Acme Bakery K.K.', domain: 'acme.example', status: 'APPROVED',
  verifiedAt: '2026-10-12T00:00:00Z', verified: true }
const STAFF = { userId: 'u2', displayName: 'Kai', addedAt: '2026-09-10T00:00:00Z', monthCount: 1,
  lastRedeemedAt: '2026-12-02T03:15:00Z', month: 12 }
const MAIL = { host: 'smtp.example.com', port: 587, tls: 'STARTTLS', username: 'u', fromAddress: 'mail@acme.example',
  fromName: null, verifiedAt: '2026-10-20T00:00:00Z', testedAt: '2026-10-20T00:00:00Z', lastError: null }
const OPERATOR = { operatorId: 'op1', name: 'Kanto Partners', language: 'ja', contactName: 'Ken',
  contactEmail: 'ken@kanto.example', own: false, assignedAt: '2026-10-14T00:00:00Z' }

interface Server {
  sponsor?: Record<string, unknown> | null
  page?: Record<string, unknown> | null
  products?: Record<string, unknown>[]
  staff?: Record<string, unknown>[]
  mailServer?: Record<string, unknown> | null
  methods?: string
  /** The per-attempt cap; null: none (default 500). */
  maxReward?: number | null
  operator?: Record<string, unknown> | null
  verification?: Record<string, unknown> | null
  benefits?: boolean
  /** S-5: the operator's challenge nodes (`qb.sponsor.challenges`): by default one that opens digital prizes. */
  challenges?: Record<string, unknown>[]
}

/** One node of the operator's challenges, as `qb.sponsor.challenges` gives it (the challenges page's fixture). */
function challengeNode(gates: string, over: Record<string, unknown> = {}) {
  return { approved: true, treeId: 'c1', templateTreeId: 'tmpl', treeName: JSON.stringify({ en: 'Sponsor skills' }),
    nodeId: `n-${gates}`, name: JSON.stringify({ en: 'A challenge' }), description: null,
    condition: JSON.stringify({ op: 'ALL', items: [{ passed: true }] }), seq: 1, lit: false, litAt: null, unmet: '[]',
    refs: '[]', gates, grantAmount: null, publications: '[]', ...over }
}

/** The server as the hub sees it: the sponsor, the page, the products, the staff, the mail server, the methods. */
function server(options: Server = {}) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 's1', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.sponsor.me'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query': {
        const sponsor = options.sponsor === undefined ? APPROVED : options.sponsor
        return json(200, { items: sponsor ? [{ id: 's', version: 1, attributes: sponsor }] : [] })
      }
      case '/api/datasets/urn:jabiz:dataset:me:QbSponsorPage/query': {
        const page = options.page === undefined ? PUBLISHED : options.page
        return json(200, { items: page ? [{ id: 's1', version: 1, attributes: page }] : [], offset: 0, limit: 1 })
      }
      case '/api/datasets/urn:jabiz:dataset:me:QbSponsorProduct/query':
        return json(200, { items: (options.products ?? []).map((row) => ({ id: String(row.productId), version: 1,
          attributes: row })), offset: 0, limit: 200 })
      case '/api/queries/qb.sponsor.staff':
        return json(200, { items: options.staff ?? [], offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.mail-server':
        return json(200, { items: options.mailServer ? [options.mailServer] : [], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.reward-methods':
        return json(200, { items: [{ methods: options.methods ?? 'PLATFORM,OFFLINE_REDEEM', own: true,
          maxRewardPerAttempt: options.maxReward === undefined ? 500 : options.maxReward }], offset: 0, limit: 1 })
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:reward-method':
        return json(200, [{ code: 'PLATFORM', label: 'Kudos paid by QuizBuks' },
          { code: 'OFFLINE_REDEEM', label: "Prize at the Sponsor's place" }])
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/queries/qb.sponsor.verification':
        return json(200, { items: [options.verification === undefined ? VERIFIED : options.verification ?? {}],
          offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.benefit-access':
        return json(200, { items: options.benefits ? [{ role: 'BENEFIT_SPONSOR', open: true }] : [], offset: 0,
          limit: 10 })
      case '/api/queries/qb.sponsor.challenges':
        return json(200, { items: options.challenges ?? [challengeNode('qb.tree.gate.digital-prize-node')], offset: 0,
          limit: 500 })
      case '/api/queries/qb.sponsor.operator': {
        const operator = options.operator === undefined ? OPERATOR : options.operator
        return json(200, { items: operator ? [operator] : [], offset: 0, limit: 1 })
      }
      default:
        if (/^\/api\/files\/[^/]+$/.test(path)) return json(200, { fileId: path.split('/').at(-1), variants: [] })
        return json(404, {})
    }
  })
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
  window.localStorage.clear()
})
afterEach(async () => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
  await changeLanguage('en')
})

describe('the Sponsor\'s own pages (Q119g, boards S30–S32)', () => {
  it('shows the head, the six tabs, the four cards, the reward methods and the package as drawn', async () => {
    await changeLanguage('zh')
    server({ products: [PRODUCT], staff: [STAFF], mailServer: MAIL, methods: 'PLATFORM,OFFLINE_REDEEM', benefits: true })
    window.history.replaceState(null, '', '/company')
    render(<App />)
    // The head: the Sponsor's name, verified with the domain, the line, the row of six tabs in the board's order.
    expect(await screen.findByTestId('company-name')).toHaveTextContent('Acme Bakery')
    expect(await screen.findByTestId('company-verified')).toHaveTextContent('已实名认证 · acme.example')
    expect(screen.getByTestId('company-description')).toHaveTextContent('Acme Bakery在')
    expect(screen.getByTestId('company-description')).toHaveTextContent('的一切：学者看到的、平台审核的、替你做事的人。')
    const row = screen.getByRole('navigation', { name: '发起方的页面' })
    await waitFor(() => expect(within(row).getAllByRole('link').map((link) => link.textContent)).toEqual(['公开主页',
      '发起方资料', '店员', '挑战与成就', '合作权益', '邮件服务器']))
    expect(within(row).getByTestId('page-tab-profile')).toHaveAttribute('aria-current', 'page')

    // 发起方审核
    const review = screen.getByTestId('company-review')
    expect(within(review).getByRole('heading')).toHaveTextContent('发起方审核')
    expect(within(review).getByTestId('company-review-status')).toHaveTextContent('已通过')
    expect(review).toHaveTextContent('每一位发起方都经平台审核，通过后才能发布知识问答。')
    expect(within(review).getByTestId('company-review-rows-at')).toHaveTextContent('通过于10月14日')
    expect(within(review).getByTestId('company-review-rows-what')).toHaveTextContent('审核的内容公司名、简介、标志（在「公开主页」里改）')
    // 企业实名认证
    const verification = screen.getByTestId('company-verification')
    expect(within(verification).getByTestId('company-verification-status')).toHaveTextContent('已认证')
    expect(within(verification).getByTestId('company-verification-rows-company')).toHaveTextContent('公司Acme Bakery K.K.')
    expect(within(verification).getByTestId('company-verification-rows-domain')).toHaveTextContent('域名acme.example')
    expect(within(verification).getByTestId('company-verification-rows-at')).toHaveTextContent('认证于10月12日')
    expect(within(verification).getByTestId('company-verification-change')).toHaveTextContent('改名称或域名')
    expect(within(verification).getByTestId('company-verification-change')).toHaveAttribute('href', '/company/verification')
    // 运营商: 写信给运营商 is a mail to the contact address.
    const operator = screen.getByTestId('company-operator')
    expect(await within(operator).findByTestId('company-operator-badge')).toHaveTextContent('负责你的账号')
    expect(within(operator).getByTestId('company-operator-rows-name')).toHaveTextContent('运营商Kanto Partners')
    expect(within(operator).getByTestId('company-operator-rows-contact')).toHaveTextContent('联系ken@kanto.example')
    expect(within(operator).getByTestId('company-operator-rows-since')).toHaveTextContent('自10月14日')
    expect(within(operator).getByTestId('company-operator-write')).toHaveAttribute('href', 'mailto:ken@kanto.example')
    // 设置进度: all six in the board's order.
    const setup = screen.getByTestId('company-setup')
    await waitFor(() => expect(within(setup).getByTestId('company-setup-count')).toHaveTextContent('6 / 6'))
    expect(setup).toHaveTextContent('都做完了。下次打开这张卡就不再显示。')
    expect(within(setup).getAllByRole('term').map((term) => term.textContent?.replace(/已完成|未完成/, '')))
      .toEqual(['发起方审核', '公开主页', '商品', '店员', '企业实名认证', '邮件服务器'])
    expect(within(setup).getByTestId('company-setup-rows-products')).toHaveTextContent('1 件')
    expect(within(setup).getByTestId('company-setup-rows-staff')).toHaveTextContent('1 位')
    expect(within(setup).getByTestId('company-setup-rows-mailServer')).toHaveTextContent('已验证（发邀请要用）')
    // 奖励方式: four rows; the open ones say so with the per-attempt cap (P15: on every open row), the others lead to
    // the challenges.
    const methods = screen.getByTestId('company-methods')
    expect(methods).toHaveTextContent('由平台开通：在「挑战与成就」里答运营商的挑战，合格就开通')
    expect(within(methods).getAllByRole('listitem').map((item) => item.getAttribute('data-testid'))).toEqual([
      'company-method-PLATFORM', 'company-method-OFFLINE_REDEEM', 'company-method-DIGITAL_PRIZE',
      'company-method-SPONSOR_CASH'])
    expect(screen.getByTestId('company-method-PLATFORM')).toHaveTextContent('学分从学分钱包付，学者可以在平台里用或转出')
    expect(screen.getByTestId('company-method-PLATFORM-state')).toHaveTextContent('已开通 · 每次最多 500 学分')
    expect(screen.getByTestId('company-method-OFFLINE_REDEEM-state')).toHaveTextContent(/^已开通 · 每次最多 500 学分$/)
    expect(screen.getByTestId('company-method-DIGITAL_PRIZE-state')).toHaveTextContent('未开通')
    expect(await screen.findByTestId('company-method-DIGITAL_PRIZE-go')).toHaveAttribute('href', '/company/challenges')
    // S-5: no challenge opens cash, so cash leads nowhere and says why.
    expect(screen.queryByTestId('company-method-SPONSOR_CASH-go')).toBeNull()
    expect(screen.getByTestId('company-method-SPONSOR_CASH-state')).toHaveTextContent('未开通运营商还没出这项挑战')
    // 发起方资料包
    const pack = screen.getByTestId('company-pack')
    expect(pack).toHaveTextContent('把公开主页、商品、邮件服务器的设置存成一个文件（不含密码）；换账号或让 AI 照你的官网写好后再导入。')
    expect(within(pack).getAllByRole('button').map((button) => button.textContent)).toEqual(['导出', '导入', '给 AI 的提示词'])
    await expectAccessible()
    document.documentElement.classList.add('dark')
    await expectAccessible()
    document.documentElement.classList.remove('dark')
  })

  it('hides the setup card once this browser showed it all done, and shows what is left before', async () => {
    server({ products: [PRODUCT], staff: [STAFF], mailServer: MAIL })
    window.history.replaceState(null, '', '/company')
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('company-setup-count')).toHaveTextContent('6 / 6'))
    cleanup()
    render(<App />)
    expect(await screen.findByTestId('company-pack')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('company-review-status')).toBeInTheDocument())
    expect(screen.queryByTestId('company-setup')).toBeNull()
    cleanup()
    window.localStorage.clear()
    server({ products: [], staff: [], mailServer: null, verification: null })
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('company-setup-count')).toHaveTextContent('2 / 6'))
    expect(screen.getByTestId('company-setup')).toHaveTextContent('4 left to do.')
    expect(screen.queryByTestId('company-verified')).toBeNull()
    expect(screen.getByTestId('company-verification-change')).toHaveTextContent('Verify the company')
  })

  it('leaves out the benefits tab without a benefit role, and the mail button without an address', async () => {
    server({ operator: { ...OPERATOR, contactEmail: '' } })
    window.history.replaceState(null, '', '/company')
    render(<App />)
    const row = await screen.findByRole('navigation', { name: 'Your Sponsor pages' })
    await waitFor(() => expect(within(row).getAllByRole('link')).toHaveLength(5))
    expect(within(row).queryByTestId('page-tab-benefits')).toBeNull()
    expect(await screen.findByTestId('company-operator-rows-name')).toBeInTheDocument()
    expect(screen.queryByTestId('company-operator-write')).toBeNull()
  })

  it('keeps 合作权益 current on a benefit conversation and purchase, even without a benefit role', async () => {
    for (const path of ['/benefits/conversations/c1', '/benefits/purchases/p1']) {
      for (const benefits of [true, false]) {
        server({ benefits })
        window.history.replaceState(null, '', path)
        render(<App />)
        const row = await screen.findByRole('navigation', { name: 'Your Sponsor pages' })
        await waitFor(() => expect(within(row).getByTestId('page-tab-benefits')).toHaveAttribute('aria-current', 'page'))
        expect(within(row).getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page'))
          .toHaveLength(1)
        cleanup()
        vi.restoreAllMocks()
      }
    }
  })

  it('draws no row of the Sponsor\'s own pages above the platform\'s messages', async () => {
    server()
    window.history.replaceState(null, '', '/company/inbox')
    render(<App />)
    expect(await screen.findByTestId('inbox-page')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Your Sponsor pages' })).toBeNull()
    expect(screen.queryByTestId('page-tab-page')).toBeNull()
    await expectAccessible()
  })

  it('shows a new Sponsor the application, and leads an approved one from it to the public page', async () => {
    // Q119h (board S5): the start leads a new Sponsor to /apply (apply.test.tsx); the basics stay here.
    server({ sponsor: null, page: null })
    window.history.replaceState(null, '', '/company/basics')
    render(<App />)
    expect(await screen.findByTestId('onboarding-status')).toHaveAttribute('data-status', 'NONE')
    expect(screen.getByTestId('page-tab-profile')).toHaveAttribute('aria-current', 'page')
    await expectAccessible()
    cleanup()
    server()
    window.history.replaceState(null, '', '/company/basics')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/company/page'))
  })

  it.each([['/onboarding', '/company/basics'], ['/page', '/company/page'], ['/staff', '/company/staff'],
    ['/mail-server', '/company/mail-server'], ['/company/certificates', '/company/challenges'],
    ['/profile/certificates', '/company/challenges']])('leads %s to %s', async (from, to) => {
    server({ sponsor: { ...APPROVED, reviewStatus: to === '/company/basics' ? 'PENDING' : 'APPROVED' } })
    window.history.replaceState(null, '', from)
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe(to))
    expect(await screen.findByTestId('company')).toBeInTheDocument()
  })
})

describe('奖励方式 and 挑战与成就 agree (S-5)', () => {
  it('says 「已开通 · 每次最多 N」 on each open row, and plain 已开通 without a cap (P15, board S30)', async () => {
    await changeLanguage('zh')
    server({ maxReward: null })
    window.history.replaceState(null, '', '/company')
    render(<App />)
    expect(await screen.findByTestId('company-method-PLATFORM-state')).toHaveTextContent(/^已开通$/)
    expect(screen.getByTestId('company-method-OFFLINE_REDEEM-state')).toHaveTextContent(/^已开通$/)
  })

  it('offers 「去挑战」 only for a method a challenge not lit yet opens, from the list the challenges page shows', async () => {
    await changeLanguage('zh')
    server({ methods: 'OFFLINE_REDEEM', challenges: [challengeNode('qb.tree.gate.cash-node'),
      challengeNode('qb.tree.gate.digital-prize-node', { lit: true })] })
    window.history.replaceState(null, '', '/company')
    render(<App />)
    expect(await screen.findByTestId('company-method-SPONSOR_CASH-go')).toHaveAttribute('href', '/company/challenges')
    // Lit already (the method is closed for another reason), and no challenge at all for Kudos: no way through either.
    expect(screen.getByTestId('company-method-DIGITAL_PRIZE-none')).toHaveTextContent('运营商还没出这项挑战')
    expect(screen.getByTestId('company-method-PLATFORM-none')).toHaveTextContent('运营商还没出这项挑战')
    await expectAccessible()
  })
})
