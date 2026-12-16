import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { eventually, tipText } from '../test/infoTips'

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
  /** The most per attempt in cash in force (`qb.sponsor.reward-methods`), none by default. */
  maxCash?: number | null
  operator?: Record<string, unknown> | null
  verification?: Record<string, unknown> | null
  benefits?: boolean
  /** Q125: the rows of `qb.sponsor.features` (default: the board S30–32's seven). */
  features?: Record<string, unknown>[]
  /** Q125: the answer to QB_SPONSOR_FEATURE_APPLY (default: in review). */
  apply?: Response
}

/** Board S30–32's seven rows: open (the cap, by default, by default, the day), in review, not approved, never. */
const FEATURE_ROWS = [
  { feature: 'PLATFORM', status: 'GRANTED', source: 'CARRIED', byDefault: false, decidedAt: '2026-12-13T00:00:00Z' },
  { feature: 'OFFLINE_REDEEM', status: null, byDefault: true },
  { feature: 'DIGITAL_PRIZE', status: null, byDefault: true },
  { feature: 'SPONSOR_CASH', status: 'PENDING', source: 'APPLICATION', byDefault: false,
    appliedAt: '2026-12-10T03:00:00Z' },
  { feature: 'BENEFIT_SPONSOR', status: 'GRANTED', source: 'APPLICATION', byDefault: false,
    appliedAt: '2026-11-19T03:00:00Z', decidedAt: '2026-11-20T03:00:00Z' },
  { feature: 'BENEFIT_PROVIDER', status: 'REJECTED', source: 'APPLICATION', byDefault: false,
    appliedAt: '2026-12-04T03:00:00Z', decidedAt: '2026-12-05T03:00:00Z',
    rejectReason: '公开主页上还没有可以提供的商品，先在「商品」里加好再申请。' },
  { feature: 'AI', status: null, byDefault: false },
]

/** The server as the hub sees it: the sponsor, the page, the products, the staff, the mail server, the methods. */
function server(options: Server = {}) {
  const sent: Record<string, unknown>[] = []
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
          maxRewardPerAttempt: options.maxReward === undefined ? 500 : options.maxReward,
          maxCashPerAttempt: options.maxCash ?? null }], offset: 0, limit: 1 })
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
      case '/api/queries/qb.sponsor.features':
        return json(200, { items: options.features ?? FEATURE_ROWS, offset: 0, limit: 7 })
      case '/api/processes/QB_SPONSOR_FEATURE_APPLY/latest':
        sent.push(JSON.parse(await request.text()) as Record<string, unknown>)
        return options.apply ?? json(200, { output: { featureRowId: 'f1', feature: 'AI', status: 'PENDING' } })
      case '/api/queries/qb.sponsor.operator': {
        const operator = options.operator === undefined ? OPERATOR : options.operator
        return json(200, { items: operator ? [operator] : [], offset: 0, limit: 1 })
      }
      default:
        if (/^\/api\/files\/[^/]+$/.test(path)) return json(200, { fileId: path.split('/').at(-1), variants: [] })
        return json(404, {})
    }
  })
  return { sent }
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

describe('the title\'s ⓘ on the public page and the benefits (8199)', () => {
  it('holds the tab\'s introduction as its second paragraph, after the tab\'s name', async () => {
    await changeLanguage('zh')
    server({ products: [PRODUCT], staff: [STAFF], mailServer: MAIL, methods: 'PLATFORM', benefits: true })
    window.history.replaceState(null, '', '/company/page')
    render(<App />)
    expect(await screen.findByTestId('company-name')).toHaveTextContent('Acme Bakery')
    await eventually(() => expect(tipText('company-description')).toMatch(
      /替你做事的人。公开主页：学者在 App 里看到的Acme Bakery：每个知识问答上的名字、标志、简介，和你的主页。改了立即生效；名字、标志、简介要先经运营商审核。$/))
  })
})

describe('the Sponsor\'s own pages (Q119g, boards S30–S32)', () => {
  it('shows the head, the five tabs, the four cards, the reward methods and the package as drawn', async () => {
    await changeLanguage('zh')
    server({ products: [PRODUCT], staff: [STAFF], mailServer: MAIL, methods: 'PLATFORM,OFFLINE_REDEEM,DIGITAL_PRIZE',
      benefits: true })
    window.history.replaceState(null, '', '/company')
    render(<App />)
    // The head: the Sponsor's name, verified with the domain, the line, the row of five tabs in the board's order
    // (Q125c took 挑战与成就 away).
    expect(await screen.findByTestId('company-name')).toHaveTextContent('Acme Bakery')
    expect(await screen.findByTestId('company-verified')).toHaveTextContent('已实名认证 · acme.example')
    expect(tipText('company-description')).toContain('Acme Bakery在')
    expect(tipText('company-description')).toContain('的一切：学者看到的、平台审核的、替你做事的人。')
    // 8199: only the public page and the benefits add their tab's paragraph.
    expect(tipText('company-description')).not.toContain('公开主页：')
    const row = screen.getByRole('navigation', { name: '发起方的页面' })
    await waitFor(() => expect(within(row).getAllByRole('link').map((link) => link.textContent)).toEqual(['公开主页',
      '发起方资料', '店员', '合作权益', '邮件服务器']))
    expect(within(row).getByTestId('page-tab-profile')).toHaveAttribute('aria-current', 'page')

    // 发起方审核
    const review = screen.getByTestId('company-review')
    expect(within(review).getByRole('heading')).toHaveTextContent('发起方审核')
    expect(within(review).getByTestId('company-review-status')).toHaveTextContent('已通过')
    // S0i (Company): what each card is for is behind the ⓘ after its title.
    expect(review).not.toHaveTextContent('每一位发起方都经平台审核')
    expect(tipText('company-review-what', review)).toBe('每一位发起方都经平台审核，通过后才能发布知识问答。')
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
    // Decision 8 (aced): 「都做完了…」 is behind the ⓘ after 「设置进度」.
    expect(setup).not.toHaveTextContent('都做完了')
    expect(tipText('company-setup-what', setup)).toBe('都做完了。下次打开这张卡就不再显示。')
    expect(within(setup).getAllByRole('term').map((term) => term.textContent?.replace(/已完成|未完成/, '')))
      .toEqual(['发起方审核', '公开主页', '商品', '店员', '企业实名认证', '邮件服务器'])
    expect(within(setup).getByTestId('company-setup-rows-products')).toHaveTextContent('1 件')
    expect(within(setup).getByTestId('company-setup-rows-staff')).toHaveTextContent('1 位')
    expect(within(setup).getByTestId('company-setup-rows-mailServer')).toHaveTextContent('已验证（发邀请要用）')
    expect(tipText('company-operator-what', operator)).toBe('运营商审核你的发布和主页，开通奖励方式和功能，回答你的问题。由你答「成为发起方」时扫的码决定，不能改。')
    // 奖励方式与功能 (Q125): the seven items in the board's order, each with its state.
    const methods = screen.getByTestId('company-methods')
    expect(within(methods).getByRole('heading')).toHaveTextContent('奖励方式与功能')
    expect(tipText('company-methods-how', methods))
      .toContain('在这里申请开通，由Kanto Partners审核；一般一个工作日，结果也寄邮件给你')
    expect(await within(methods).findAllByRole('listitem').then((items) => items.map((item) =>
      item.getAttribute('data-testid')))).toEqual(['company-method-PLATFORM', 'company-method-OFFLINE_REDEEM',
      'company-method-DIGITAL_PRIZE', 'company-method-SPONSOR_CASH', 'company-method-BENEFIT_SPONSOR',
      'company-method-BENEFIT_PROVIDER', 'company-method-AI'])
    expect(screen.getByTestId('company-method-PLATFORM')).toHaveTextContent('学分从学分钱包付，学者可以在平台里用或转出')
    expect(screen.getByTestId('company-method-PLATFORM-state')).toHaveTextContent(/^已开通 · 每次最多 500 学分$/)
    expect(screen.getByTestId('company-method-OFFLINE_REDEEM')).toHaveTextContent('到店兑换学者来店出示领奖码，店员交付')
    expect(screen.getByTestId('company-method-OFFLINE_REDEEM-state')).toHaveTextContent(/^已开通$/)
    expect(screen.getByTestId('company-method-DIGITAL_PRIZE-state')).toHaveTextContent(/^已开通$/)
    expect(screen.getByTestId('company-method-SPONSOR_CASH-state')).toHaveTextContent(/^审核中 · 12月10日申请$/)
    expect(screen.getByTestId('company-method-SPONSOR_CASH-note')).toHaveTextContent('运营商审核完会寄邮件给你')
    expect(screen.getByTestId('company-method-BENEFIT_SPONSOR')).toHaveTextContent(
      '赞助权益为学者买别的发起方的商品、服务作奖品（合作权益）')
    expect(screen.getByTestId('company-method-BENEFIT_SPONSOR-state')).toHaveTextContent(/^已开通 · 11月20日$/)
    expect(screen.getByTestId('company-method-BENEFIT_PROVIDER-state')).toHaveTextContent(/^未通过 · 12月5日$/)
    // The soft red pill like the other states (the boards' #fdecea / #9b1c1c in desk.css), not the solid one.
    expect(screen.getByTestId('company-method-BENEFIT_PROVIDER-state')).toHaveClass('bg-qb-desk-bad')
    expect(screen.getByTestId('company-method-BENEFIT_PROVIDER-state')).not.toHaveClass('bg-destructive')
    expect(screen.getByTestId('company-method-BENEFIT_PROVIDER-note')).toHaveTextContent(
      '运营商的原因：公开主页上还没有可以提供的商品，先在「商品」里加好再申请。')
    expect(screen.getByTestId('company-method-BENEFIT_PROVIDER-apply')).toHaveTextContent('再申请')
    expect(screen.getByTestId('company-method-AI')).toHaveTextContent('AI 出题用 AI 额度出题和翻译')
    expect(screen.getByTestId('company-method-AI-state')).toHaveTextContent(/^没有开通$/)
    expect(screen.getByTestId('company-method-AI-apply')).toHaveTextContent('申请开通')
    // Open or in review: nothing to apply for; no challenge is offered any more.
    for (const feature of ['PLATFORM', 'OFFLINE_REDEEM', 'DIGITAL_PRIZE', 'SPONSOR_CASH', 'BENEFIT_SPONSOR']) {
      expect(screen.queryByTestId(`company-method-${feature}-apply`)).toBeNull()
    }
    expect(methods).not.toHaveTextContent('挑战')
    // 发起方资料包
    const pack = screen.getByTestId('company-pack')
    expect(tipText('company-pack-what', pack)).toBe('把公开主页、商品、邮件服务器的设置存成一个文件（不含密码）；换账号或让 AI 照你的官网写好后再导入。')
    expect(within(pack).getAllByRole('button').filter((button) => button.dataset.slot !== 'info-tip')
      .map((button) => button.textContent)).toEqual(['导出', '导入', '给 AI 的提示词'])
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
    await waitFor(() => expect(within(row).getAllByRole('link')).toHaveLength(4))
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
    ['/mail-server', '/company/mail-server'], ['/company/certificates', '/company'],
    ['/profile/certificates', '/company'], ['/company/challenges', '/company']])('leads %s to %s', async (from, to) => {
    server({ sponsor: { ...APPROVED, reviewStatus: to === '/company/basics' ? 'PENDING' : 'APPROVED' } })
    window.history.replaceState(null, '', from)
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe(to))
    expect(await screen.findByTestId('company')).toBeInTheDocument()
  })
})

describe('奖励方式与功能 (Q125, boards S30–32)', () => {
  it('names the cap of Kudos and cash only, and plain 已开通 without one', async () => {
    await changeLanguage('zh')
    server({ maxReward: null, features: [
      { feature: 'PLATFORM', status: null, byDefault: true },
      { feature: 'SPONSOR_CASH', status: 'GRANTED', source: 'CARRIED', byDefault: false, cashLimit: 300 },
    ] })
    window.history.replaceState(null, '', '/company')
    render(<App />)
    expect(await screen.findByTestId('company-method-PLATFORM-state')).toHaveTextContent(/^已开通$/)
    // The carry-over's opening has no day of its own.
    expect(screen.getByTestId('company-method-SPONSOR_CASH-state')).toHaveTextContent(/^已开通$/)
    // Not listed by the server: never applied for.
    expect(screen.getByTestId('company-method-AI-state')).toHaveTextContent(/^没有开通$/)
  })

  it('applies again to change open cash\'s limit, which stays meanwhile (Q125b2, board S32b)', async () => {
    await changeLanguage('zh')
    const cash = (over: Record<string, unknown>) => [{ feature: 'SPONSOR_CASH', status: 'GRANTED', source: 'APPLICATION',
      byDefault: false, cashLimit: 3000, decidedAt: '2026-12-11T03:00:00Z', cashLimitSetAt: '2026-12-11T03:00:00Z',
      ...over }]
    const { sent } = server({ features: cash({}), maxCash: 3000 })
    window.history.replaceState(null, '', '/company')
    const { container } = render(<App />)
    // ① open: the badge and 「申请改上限」.
    expect(await screen.findByTestId('company-method-SPONSOR_CASH-apply')).toHaveTextContent('申请改上限')
    expect(screen.getByTestId('company-method-SPONSOR_CASH-state')).toHaveTextContent(/^已开通 · 每次最多 3,000 学分$/)
    await userEvent.click(screen.getByTestId('company-method-SPONSOR_CASH-apply'))
    const form = await screen.findByTestId('company-apply')
    expect(within(form).getByRole('heading')).toHaveTextContent('申请改「现金」的上限')
    expect(within(form).getByTestId('company-apply-how')).toHaveTextContent('提交后由Kanto Partners审核；审核中不能再提交。')
    expect(within(form).getByTestId('company-apply-now')).toHaveTextContent(
      '现在每次最多 3,000 学分（1 学分 = ¥1），12月11日由运营商定的。新的上限也由运营商定；审核期间照旧按 3,000 付。')
    expect(within(form).getByText('想改成每次最多（学分，可不填）')).toBeInTheDocument()
    // S0i (CashLimit): the hint is behind the ⓘ after the field's name.
    expect(within(form).queryByText('给运营商参考；可以比现在多，也可以比现在少。')).toBeNull()
    expect(tipText('company-apply-wanted-hint', form)).toBe('给运营商参考；可以比现在多，也可以比现在少。')
    // No box of the rules read: they were read when cash was applied for.
    expect(within(form).queryByTestId('company-apply-read')).toBeNull()
    expect(within(form).queryByTestId('company-apply-rules')).toBeNull()
    await expectAccessible(container)
    await userEvent.type(within(form).getByTestId('company-apply-wanted'), '5千')
    await userEvent.click(within(form).getByTestId('company-apply-submit'))
    expect(within(form).getByTestId('company-apply-wanted-invalid')).toHaveTextContent('请填大于 0 的整数，或者不填。')
    expect(sent).toEqual([])
    await userEvent.clear(within(form).getByTestId('company-apply-wanted'))
    await userEvent.type(within(form).getByTestId('company-apply-wanted'), '5000')
    await userEvent.type(within(form).getByTestId('company-apply-note'), '年底的茶园摄影比赛，一等奖想给 5,000。')
    await userEvent.click(within(form).getByTestId('company-apply-submit'))
    await waitFor(() => expect(screen.queryByTestId('company-apply')).toBeNull())
    expect(sent).toEqual([{ feature: 'SPONSOR_CASH', note: '年底的茶园摄影比赛，一等奖想给 5,000。', rulesRead: false,
      wantedCashLimit: '5000' }])

    // ② in review: the badge stays; the grey line under it, no button.
    cleanup()
    server({ features: cash({ changeStatus: 'PENDING', appliedAt: '2026-12-14T03:00:00Z', requestedCashLimit: 5000 }),
      maxCash: 3000 })
    render(<App />)
    expect(await screen.findByTestId('company-method-SPONSOR_CASH')).toHaveAttribute('data-state', 'on')
    expect(screen.getByTestId('company-method-SPONSOR_CASH-state')).toHaveTextContent(/^已开通 · 每次最多 3,000 学分$/)
    expect(screen.getByTestId('company-method-SPONSOR_CASH-note')).toHaveTextContent(
      /^改上限审核中 · 12月14日申请，想改成 5,000；运营商审核完会寄邮件给你$/)
    expect(screen.getByTestId('company-method-SPONSOR_CASH-note')).not.toHaveClass('text-destructive')
    expect(screen.queryByTestId('company-method-SPONSOR_CASH-apply')).toBeNull()

    // ③ sent back: still open, the reason in red, 「再申请」.
    cleanup()
    server({ features: cash({ changeStatus: 'REJECTED', decidedAt: '2026-12-15T03:00:00Z',
      rejectReason: '摄影比赛的奖品先用 3,000 以内的现金加到店兑换，比赛结束后看情况再申请。' }), maxCash: 3000 })
    render(<App />)
    expect(await screen.findByTestId('company-method-SPONSOR_CASH-note')).toHaveTextContent(
      /^改上限没通过 · 12月15日。运营商的原因：摄影比赛的奖品先用 3,000 以内的现金加到店兑换，比赛结束后看情况再申请。$/)
    expect(screen.getByTestId('company-method-SPONSOR_CASH-note')).toHaveClass('text-destructive')
    expect(screen.getByTestId('company-method-SPONSOR_CASH-apply')).toHaveTextContent('再申请')
    expect(screen.getByTestId('company-method-SPONSOR_CASH-state')).toHaveTextContent(/^已开通 · 每次最多 3,000 学分$/)
  })

  it('applies with the note and the rules read, and says what the server refuses', async () => {
    await changeLanguage('zh')
    const { sent } = server()
    window.history.replaceState(null, '', '/company')
    const { container } = render(<App />)
    await userEvent.click(await screen.findByTestId('company-method-AI-apply'))
    const form = await screen.findByTestId('company-apply')
    expect(within(form).getByRole('heading')).toHaveTextContent('申请开通「AI 出题」')
    expect(within(form).getByRole('heading')).toHaveFocus()
    expect(form).toHaveTextContent('提交后由Kanto Partners审核；审核中不能再提交同一项。')
    expect(within(form).getByTestId('company-apply-rules')).toHaveTextContent(
      '用 AI 额度出题和翻译，按实际用量扣额度。AI 出的题要你看过再用；发布照常经运营商审核。')
    expect(within(form).getByLabelText('想告诉运营商的（可不填）')).toBeInTheDocument()
    expect(within(form).getByLabelText('我已读过「AI 出题」的使用规则（在帮助与条款里，和条款同一处）')).not.toBeChecked()
    expect(within(form).getAllByRole('button').map((button) => button.textContent)).toEqual(expect.arrayContaining(
      ['取消', '提交申请']))
    await expectAccessible(container)
    // Not ticked: said, nothing sent.
    await userEvent.click(within(form).getByTestId('company-apply-submit'))
    expect(await within(form).findByTestId('company-apply-unread')).toHaveTextContent('先勾选已读过使用规则。')
    expect(sent).toHaveLength(0)
    await userEvent.type(within(form).getByTestId('company-apply-note'), '  想做三种语言的知识问答。 ')
    await userEvent.click(within(form).getByTestId('company-apply-read'))
    await userEvent.click(within(form).getByTestId('company-apply-submit'))
    await waitFor(() => expect(screen.queryByTestId('company-apply')).toBeNull())
    expect(sent).toEqual([{ feature: 'AI', note: '想做三种语言的知识问答。', rulesRead: true }])

    cleanup()
    server({ apply: json(422, { title: 'Refused', violations: [{ ruleCode: 'QB_SPONSOR_FEATURE_PENDING',
      message: '这一项的申请正在审核中。' }] }) })
    render(<App />)
    await userEvent.click(await screen.findByTestId('company-method-BENEFIT_PROVIDER-apply'))
    const again = await screen.findByTestId('company-apply')
    expect(within(again).getByRole('heading')).toHaveTextContent('申请开通「提供权益」')
    await userEvent.click(within(again).getByTestId('company-apply-read'))
    await userEvent.click(within(again).getByTestId('company-apply-submit'))
    expect(await within(again).findByTestId('company-apply-error')).toHaveTextContent('这一项的申请正在审核中。')
    // 取消 closes it.
    await userEvent.click(within(again).getByTestId('company-apply-cancel'))
    expect(screen.queryByTestId('company-apply')).toBeNull()
  })
})
