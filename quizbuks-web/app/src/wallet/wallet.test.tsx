import { configureClient, i18n, session } from '@jabiz/client'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import App from '../App'
import '../messages'
import { freshLink, onboardingReturn, type PayoutAccount } from './api'
import { walletMessages } from './messages'
import { kudosPageMessages } from './pageMessages'
import { BRAND } from '../qb/brand'
import { APP } from '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { goToStripe } from './stripePage'
import { maintenancePage } from '../maintenance'

vi.mock('./stripePage', async (original) => ({
  ...(await original<typeof import('./stripePage')>()),
  goToStripe: vi.fn(),
}))

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device' }

const LINK = 'https://connect.stripe.com/setup/e/acct_1/abc'
const LATER = '2099-01-01T00:00:00Z'

const account = (status: string, extra: Partial<PayoutAccount> = {}) => ({
  status, payoutsEnabled: status === 'ENABLED', requirementsDue: null, onboardingUrl: null, linkExpiresAt: null,
  ...extra,
})

interface Server {
  /** The payout account's rows, read in turn (the last one repeats); null for none. */
  accounts?: (Record<string, unknown> | null)[]
  onboard?: { status: number; body: unknown }
  ledger?: Record<string, unknown>[]
  /** The row of `qb.app.wallet`. */
  wallet?: Record<string, unknown>
  /** The rows of `qb.me.consents` once onboarding was asked for (a new version took effect meanwhile). */
  consentsAfterOnboard?: Record<string, unknown>[]
  /** T1: the rows of `qb.app.kudos` (by method); the four of KUDOS when absent. */
  kudos?: Record<string, unknown>[]
  /** T1: the row of `qb.app.bank-account` (withdrawals to a bank); none when absent. */
  bank?: Record<string, unknown>
}

const WALLET = { available: '1250', totalEarned: '1500', pendingCount: 1, pendingAmount: '300', inTransfer: '250',
  held: '0', heldOpen: '0', heldUntil: null, usable: false }

const KUDOS = [
  { method: 'PLATFORM', earned: '1350', settled: '1000', lapsed: 0, balance: '350', rewards: 3, pendingCount: 1,
    pendingAmount: '300' },
  { method: 'SPONSOR_CASH', earned: '500', settled: '200', lapsed: 0, balance: '300', rewards: 2, pendingCount: 0,
    pendingAmount: 0 },
  { method: 'OFFLINE_REDEEM', earned: '100', settled: '0', lapsed: '100', balance: '0', rewards: 1, pendingCount: 0,
    pendingAmount: 0 },
]

/** The server as the wallet pages see them, for a verified taker in Japan. Records what was posted. */
function server(options: Server = {}) {
  const posted: { path: string; body: Record<string, unknown>; key: string | null }[] = []
  const accounts = options.accounts ?? [null]
  let accountReads = 0
  let onboarded = false
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body, key: request.headers.get('Idempotency-Key') })
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 'u1', displayName: 'Mei', email: 'mei@example.com', roles: ['QB_TAKER'],
          permissions: ['qb.me', 'qb.payout.onboard'], emailVerified: true, idleTimeoutSeconds: 0 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: [{ id: 'p1', version: 1, attributes: { displayName: 'Mei', countryCode: 'JP',
          city: null, preferredCurrency: 'JPY', revision: 1 } }], offset: 0, limit: 1 })
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:payout-account-status':
        return json(200, [{ code: 'PENDING', label: 'Being set up' }, { code: 'ENABLED', label: 'Enabled' },
          { code: 'RESTRICTED', label: 'Restricted' }, { code: 'DEAUTHORIZED', label: 'Disconnected' }])
      case '/api/queries/qb.app.wallet':
        return json(200, { items: [options.wallet ?? { available: '1250', totalEarned: '1500', pendingCount: 1,
          pendingAmount: '300', inTransfer: '250', held: '0', heldOpen: '0', heldUntil: null, usable: true }],
          offset: 0, limit: 1 })
      case '/api/queries/qb.app.ledger':
        return json(200, { items: options.ledger ?? [
          { entryId: 'a1', type: 'REWARD', status: 'COMPLETED', amount: '1350', occurredAt: '2026-10-14T01:00:00Z',
            publicationId: 'p1', name: 'Capitals week', quizTitle: 'World capitals' },
          { entryId: 'a2', type: 'REWARD', status: 'PROCESSING', amount: '300', occurredAt: '2026-10-13T01:00:00Z',
            publicationId: 'p2', name: 'Rivers', quizTitle: 'Rivers' },
          { entryId: 't1', type: 'TRANSFER', status: 'FAILED', amount: '100', occurredAt: '2026-10-12T01:00:00Z',
            publicationId: null, name: null, quizTitle: null },
        ], offset: 0, limit: 20 })
      case '/api/queries/qb.app.kudos':
        return json(200, { items: options.kudos ?? KUDOS, offset: 0, limit: 10 })
      case '/api/queries/qb.app.bank-account':
        return json(200, { items: options.bank ? [options.bank] : [], offset: 0, limit: 1 })
      case '/api/queries/qb.app.payout-account': {
        const row = accounts[Math.min(accountReads++, accounts.length - 1)]
        return json(200, { items: row ? [row] : [], offset: 0, limit: 1 })
      }
      case '/api/queries/qb.me.consents':
        return json(200, { items: onboarded ? options.consentsAfterOnboard ?? [] : [], offset: 0, limit: 20 })
      case '/api/processes/QB_PAYOUT_ONBOARD/latest':
        onboarded = true
        return json(options.onboard?.status ?? 200, options.onboard?.body
          ?? { output: { jobId: 'j1', accountStatus: null } })
      default:
        return json(404, {})
    }
  })
  const processCalls = () => posted.filter((p) => p.path.startsWith('/api/processes/'))
  const queryBodies = (id: string) => posted.filter((p) => p.path === `/api/queries/${id}`).map((p) => p.body)
  return { processCalls, queryBodies }
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
  vi.mocked(goToStripe).mockClear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the wallet helpers', () => {
  it('waits for the link its own request made', () => {
    const old = account('PENDING', { onboardingUrl: LINK, linkExpiresAt: '2026-10-14T01:05:00Z' }) as PayoutAccount
    const renewed = { ...old, linkExpiresAt: '2026-10-14T01:09:00Z' }
    expect(freshLink(null, old)).toBe(LINK)
    expect(freshLink(old, old)).toBeNull()
    expect(freshLink(old, renewed)).toBe(LINK)
    expect(freshLink(old, { ...old, onboardingUrl: null })).toBeNull()
  })

  it('knows how Stripe sent the Learner back', () => {
    expect(onboardingReturn('?onboarding=done')).toBe('done')
    expect(onboardingReturn('?onboarding=refresh')).toBe('refresh')
    expect(onboardingReturn('?onboarding=x')).toBeNull()
  })

  it('has every text in every language, naming no currency but Kudos and no Kudos-to-yen rate (2026-12-18)', () => {
    for (const messages of [walletMessages, kudosPageMessages]) {
      const english = keyPaths(messages.en)
      for (const lng of LANGUAGES) {
        expect(keyPaths(messages[lng]), lng).toEqual(english)
        expect(keyPaths(bundle(APP, lng)), lng).toEqual(expect.arrayContaining(english))
        expect(emptyTexts(APP, lng), lng).toEqual([])
        expect(JSON.stringify(messages[lng]), lng).not.toMatch(/JPY|yen|円|日元|¥|USD|\$/i)
      }
    }
  })
})

describe('the Kudos page (T1, boards ⑯ ⑯b)', () => {
  it('goes to the maintenance page when the service goes into maintenance with the page open', async () => {
    server()
    const answer = vi.mocked(globalThis.fetch).getMockImplementation()!
    const open = vi.spyOn(maintenancePage, 'open').mockImplementation(() => {})
    let down = false
    // During maintenance the reverse proxy answers every request, the page's own address too, with its maintenance
    // page: 503, HTML, with Retry-After.
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => down
      ? new Response('<html>maintenance</html>', { status: 503,
        headers: { 'Content-Type': 'text/html', 'Retry-After': '60' } })
      : answer(input, init))
    window.history.replaceState(null, '', '/wallet')
    render(<App />)
    expect(await screen.findByTestId('wallet-total')).toHaveTextContent('1,950')
    expect(open).not.toHaveBeenCalled()
    down = true
    // A read while the service is down: the records shown as payouts only.
    await userEvent.click(within(screen.getByTestId('ledger-show')).getByRole('radio', { name: 'Payouts' }))
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1))
    // What it asked for is the page's own address, past the HTTP cache.
    expect(vi.mocked(globalThis.fetch)).toHaveBeenCalledWith(window.location.href,
      expect.objectContaining({ cache: 'no-store' }))
  })

  it('keeps the page with one notice when the server cannot be reached, and reads again once it answers', async () => {
    server()
    const answer = vi.mocked(globalThis.fetch).getMockImplementation()!
    const open = vi.spyOn(maintenancePage, 'open').mockImplementation(() => {})
    let down = false
    // No answer at all: a reload would only get the app's shell from the Service Worker.
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      if (down) throw new TypeError('Failed to fetch')
      return answer(input, init)
    })
    window.history.replaceState(null, '', '/wallet')
    render(<App />)
    expect(await screen.findByTestId('wallet-total')).toHaveTextContent('1,950')
    down = true
    await userEvent.click(within(screen.getByTestId('ledger-show')).getByRole('radio', { name: 'Payouts' }))
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Down for maintenance')
    expect(screen.getAllByTestId('service-unavailable')).toHaveLength(1)
    down = false
    await userEvent.click(screen.getByTestId('service-unavailable-retry'))
    await waitFor(() => expect(screen.queryByTestId('service-unavailable')).toBeNull())
    expect(screen.getByTestId('wallet')).toBeInTheDocument()
    expect(open).not.toHaveBeenCalled()
  })

  it('is ⑯ word for word: the title, the period, the total, the four ways, the hint, how paid and the records', async () => {
    await i18n.changeLanguage('zh')
    try {
      server({ wallet: { ...WALLET, available: '120', held: '50', heldUntil: '2026-12-03T01:00:00Z', usable: true },
        bank: { enabled: true, payoutMethod: 'BANK', bankCode: '0001', bankName: '招商银行', accountNumber: '****567' },
        ledger: [
          { entryId: 'a1', type: 'REWARD', status: 'COMPLETED', amount: '50', occurredAt: '2026-11-28T01:00:00Z',
            publicationId: 'p1', name: '辣度、分量、浇头，你怎么选？', quizTitle: 'x', sponsorCompany: '老街面馆（样板）',
            sponsorAvatar: null },
          { entryId: 't1', type: 'TRANSFER', status: 'COMPLETED', amount: '200', occurredAt: '2026-11-25T01:00:00Z',
            publicationId: null, name: null, quizTitle: null, method: 'BANK', bankName: '招商银行', accountNumber: '****567' },
          { entryId: 'a2', type: 'REWARD', status: 'PROCESSING', amount: '45', occurredAt: '2026-11-20T01:00:00Z',
            publicationId: 'p2', name: '一本书怎么读三遍', quizTitle: 'x', sponsorCompany: '山野书屋（样板）', sponsorAvatar: null },
          { entryId: 't2', type: 'TRANSFER', status: 'FAILED', amount: '100', occurredAt: '2026-11-10T01:00:00Z',
            publicationId: null, name: null, quizTitle: null, method: 'STRIPE', bankName: null, accountNumber: null },
        ] })
      window.history.replaceState(null, '', '/wallet')
      render(<App />)
      const page = await screen.findByTestId('wallet')
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^学分$/)
      expect(within(page).getByTestId('kudos-period')).toHaveTextContent('累计今年本月')
      // Across the column in three equal parts (#925 review), as are the records' choices below.
      expect(within(page).getByTestId('kudos-period')).toHaveClass('grid', 'w-full', 'auto-cols-fr', 'grid-flow-col')
      expect(await within(page).findByTestId('wallet-total')).toHaveTextContent('1,950 学分')
      expect(within(page).getByTestId('wallet-rewards-count')).toHaveTextContent('奖励 6 份')
      expect(page).toHaveTextContent('全部奖励折合')
      expect(within(page).getByTestId('wallet-settled-line')).toHaveTextContent('已兑现 1,200 · 待兑现 650')
      const rows = within(page).getAllByTestId('wallet-method-row')
      expect(rows.map((row) => within(row).getByTestId(/^kudos-[A-Z_]+$/).textContent)).toEqual([
        '平台支付学分获得 1,350 · 已转出 1,000 · 在这里 350',
        '发起方直接付现金获得 500 · 已收到 200 · 待收 300',
        '到店兑换奖品获得 100 · 已领取 0 · 待领取 0',
        '电子奖品暂无',
      ])
      // Board ⑯ (v290): a way with something behind it opens its page; 「暂无」 is not a row to tap (no ›).
      expect(within(rows[1]).getByTestId('kudos-SPONSOR_CASH')).toHaveAttribute('href', '/wallet/kudos/SPONSOR_CASH')
      expect(within(rows[3]).getByTestId('kudos-DIGITAL_PRIZE').tagName).toBe('DIV')
      expect(within(rows[3]).queryByRole('link')).toBeNull()
      expect(rows[3].querySelector('svg.lucide-chevron-right')).toBeNull()
      expect(rows[1].querySelector('svg.lucide-chevron-right')).not.toBeNull()
      // Owed: bold and dark when there is any.
      expect(within(page).getByTestId('kudos-PLATFORM-owed')).toHaveClass('text-foreground')
      expect(within(page).getByTestId('kudos-OFFLINE_REDEEM-owed')).toHaveClass('text-muted-foreground')
      // Under the platform's: what can go now, what is held and from when, and the button.
      expect(within(rows[0]).getByTestId('wallet-payout-line'))
        .toHaveTextContent('可转出 70 · 保留中 50（新到的奖励先保留几天，12月3日起可转）')
      expect(within(rows[0]).getByTestId('wallet-payout')).toHaveTextContent('转出 70 学分到银行')
      expect(within(rows[0]).getByTestId('wallet-payout')).toHaveAttribute('href', '/wallet/transfer')
      // Board ⑯ (v290): the short sentence, at the body's size.
      expect(within(page).getByTestId('wallet-hint')).toHaveTextContent(/^只有平台支付的学分能转到银行；其他三种在发起方那里兑现。$/)
      expect(within(page).getByTestId('wallet-hint')).toHaveClass('text-[15px]')
      await waitFor(() => expect(within(page).getByTestId('wallet-method')).toHaveAttribute('href', '/wallet/bank'))
      expect(await within(page).findByTestId('wallet-method-sub')).toHaveTextContent('转到招商银行 尾号 567')
      expect(page).toHaveTextContent('平台支付学分的记录')
      expect(within(page).getByTestId('ledger-show')).toHaveTextContent('全部奖励转出')
      expect(within(page).getByTestId('ledger-show')).toHaveClass('grid', 'w-full', 'auto-cols-fr', 'grid-flow-col')
      const records = await within(page).findAllByTestId('ledger-row')
      expect(records.map((row) => [within(row).getByTestId('ledger-title').textContent,
        within(row).getByTestId('ledger-sub').textContent, within(row).getByTestId('ledger-amount').textContent])).toEqual([
        ['辣度、分量、浇头，你怎么选？', '老街面馆（样板） · 11月28日到账', '+50'],
        ['转到 招商银行 尾号 567', '11月25日 · 已完成', '−200'],
        ['一本书怎么读三遍', '山野书屋（样板） · 等发起方付款', '+45'],
        ['转到 Stripe 账户', '11月10日 · 没成功，已退回', '−100'],
      ])
      // No back bar, no ‹, no 我的, no old search box, no "coming soon".
      expect(screen.queryByTestId('header-back')).toBeNull()
      expect(screen.queryByTestId('ledger-search')).toBeNull()
      expect(screen.queryByTestId('wallet-soon')).toBeNull()
      expect(document.body.textContent).not.toContain('我的')
      expect(document.body).not.toHaveTextContent('JPY')
      await expectAccessible()
      document.documentElement.classList.add('dark')
      try {
        await expectAccessible()
      } finally {
        document.documentElement.classList.remove('dark')
      }
    } finally {
      await i18n.changeLanguage('en')
    }
  })

  it('is ⑯b with nothing yet: the sentence, "暂无" for each way, how paid not set up, and no records', async () => {
    await i18n.changeLanguage('zh')
    try {
      server({ kudos: [], wallet: { ...WALLET, available: '0', totalEarned: '0', pendingCount: 0, pendingAmount: '0',
        inTransfer: '0', usable: true }, ledger: [] })
      window.history.replaceState(null, '', '/wallet')
      render(<App />)
      const page = await screen.findByTestId('wallet')
      expect(await within(page).findByTestId('wallet-total')).toHaveTextContent('0 学分')
      expect(within(page).getByTestId('wallet-rewards-count')).toHaveTextContent('奖励 0 份')
      expect(within(page).getByTestId('wallet-settled-line')).toHaveTextContent('答题合格，奖励会折合成学分记在这里')
      for (const method of ['PLATFORM', 'SPONSOR_CASH', 'OFFLINE_REDEEM', 'DIGITAL_PRIZE']) {
        expect(within(page).getByTestId(`kudos-${method}-none`)).toHaveTextContent('暂无')
        // Board ⑯b (v290): nothing behind it, so nothing to open.
        expect(within(page).getByTestId(`kudos-${method}`)).not.toHaveAttribute('href')
      }
      expect(within(page).getByTestId('wallet-methods').querySelector('svg.lucide-chevron-right')).toBeNull()
      // Board ⑯b: payouts open, the board's sentence; 「转出暂未开放」 only while they are closed (the E-2 test).
      expect(within(page).getByTestId('wallet-hint')).toHaveTextContent('只有平台支付的学分能转到银行；其他三种在发起方那里兑现。')
      expect(within(page).getByTestId('wallet-hint')).not.toHaveTextContent('暂未开放')
      // Nothing to pay out: neither the line nor the button.
      expect(within(page).queryByTestId('wallet-payout-line')).toBeNull()
      expect(within(page).queryByTestId('wallet-payout')).toBeNull()
      expect(await within(page).findByTestId('wallet-method-sub')).toHaveTextContent('还没开通，开通后才能转到银行')
      expect(within(page).getByTestId('wallet-method')).toHaveAttribute('href', '/wallet/payout')
      expect(await within(page).findByTestId('ledger-empty')).toHaveTextContent('还没有记录，答题合格就有。')
      // ⑯b: no records at all, no 全部 / 奖励 / 转出 to choose between.
      expect(within(page).queryByTestId('ledger-show')).toBeNull()
      await expectAccessible()
    } finally {
      await i18n.changeLanguage('en')
    }
  })

  it('shows what is held with no button while nothing can go yet, and nothing of payouts while they are closed', async () => {
    server({ wallet: { ...WALLET, available: '50', held: '50', heldUntil: null, usable: true } })
    window.history.replaceState(null, '', '/wallet')
    render(<App />)
    expect(await screen.findByTestId('wallet-payout-line'))
      .toHaveTextContent('Can be paid out 0 · Held 50（new rewards are held for a few days）')
    expect(screen.queryByTestId('wallet-payout')).toBeNull()
    cleanup()
    server({ wallet: { ...WALLET, available: '1250', held: '0', usable: false } })
    render(<App />)
    expect(await screen.findByTestId('wallet-total')).toBeInTheDocument()
    expect(screen.queryByTestId('wallet-payout-line')).toBeNull()
    expect(screen.queryByTestId('wallet-payout')).toBeNull()
  })

  it('says Kudos cannot go out yet and has no "收款方式" row while transfers and bank withdrawals are off (E-2)', async () => {
    await i18n.changeLanguage('zh')
    try {
      const { processCalls } = server({ wallet: { ...WALLET, usable: false } })
      window.history.replaceState(null, '', '/wallet')
      render(<App />)
      const page = await screen.findByTestId('wallet')
      // ⑯ as drawn, only folded at the first launch: the hint says so, and how you are paid is not offered.
      expect(await within(page).findByTestId('wallet-hint')).toHaveTextContent(
        '只有平台支付的学分能转出，转出暂未开放；其他三种在发起方那里兑现。')
      expect(within(page).getByTestId('wallet-hint')).toHaveAttribute('data-open', 'false')
      expect(within(page).getByTestId('wallet-hint')).not.toHaveTextContent('银行')
      expect(await within(page).findAllByTestId('ledger-row')).not.toHaveLength(0)
      expect(within(page).queryByTestId('wallet-method')).toBeNull()
      expect(page).not.toHaveTextContent('收款方式')
      expect(page).not.toHaveTextContent('开通')
      expect(processCalls()).toEqual([])
    } finally {
      await i18n.changeLanguage('en')
    }
  })

  it('says "paid by" the brand in English where the Kudos page tells what can be paid out (glossary, E-2)', () => {
    const { kudosPage } = kudosPageMessages.en
    for (const text of [kudosPage.hint, kudosPage.hintClosed, kudosPage.notOpen.description]) {
      expect(text).toContain(`Kudos paid by ${BRAND.names.en}`)
      expect(text).not.toContain('the platform')
    }
    expect(kudosPage.notOpen).toEqual({ title: "Payouts aren't open yet",
      description: `Only Kudos paid by ${BRAND.names.en} can be paid out. We'll let you know when they open.` })
    expect(kudosPageMessages.ja.kudosPage.notOpen).toEqual({ title: '送金はまだ始まっていません',
      description: '送金できるのはプラットフォームが支払うクドスだけです。始まったらお知らせします。' })
  })

  it.each([['/wallet/payout', '收款账户'], ['/wallet/bank', '收款方式'], ['/wallet/bank/edit', '收款方式'],
    ['/wallet/transfer', '转到银行账户']])('says "转出暂未开放" at %s while payouts are closed, with no step to take (E-2)',
    async (path, title) => {
      await i18n.changeLanguage('zh')
      try {
        const { processCalls } = server({ wallet: { ...WALLET, usable: false },
          bank: { enabled: false, payoutMethod: 'STRIPE', bankCode: null, bankName: null, accountNumber: null } })
        window.history.replaceState(null, '', path)
        render(<App />)
        const closed = await screen.findByTestId('payouts-not-open')
        // ⑦c: the same words at all four addresses (paying out is not set up at /wallet/transfer).
        expect(within(closed).getByRole('heading', { level: 2 })).toHaveTextContent(/^转出暂未开放$/)
        expect(closed).toHaveTextContent('只有平台支付学分能转出。开放后会通知你。')
        expect(closed).not.toHaveTextContent('设置')
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
        expect(screen.getByTestId('payouts-closed')).toHaveAttribute('data-state', 'closed')
        for (const id of ['payout-onboard', 'payout', 'bank', 'transfer']) expect(screen.queryByTestId(id)).toBeNull()
        expect(screen.queryByRole('button', { name: /开通|继续/ })).toBeNull()
        expect(processCalls()).toEqual([])
        if (path === '/wallet/payout') await expectAccessible()
      } finally {
        await i18n.changeLanguage('en')
      }
    })

  it('asks the server as of now, and shows the payouts only when chosen', async () => {
    const { queryBodies } = server()
    window.history.replaceState(null, '', '/wallet')
    render(<App />)
    await screen.findAllByTestId('ledger-row')
    expect(queryBodies('qb.app.wallet').at(-1)).toMatchObject({ params: { at: expect.any(String) } })
    await userEvent.click(within(screen.getByTestId('ledger-show')).getByRole('radio', { name: 'Payouts' }))
    await waitFor(() => expect(queryBodies('qb.app.ledger').at(-1)).toMatchObject({
      filters: [{ field: 'type', op: 'eq', value: 'TRANSFER' }] }))
  })

  it('lists an entry fee paid as money out, by the quiz it was paid for (Q88b)', async () => {
    server({ ledger: [{ entryId: 'fee:a3', type: 'ENTRY_FEE', status: 'COMPLETED', amount: '30',
      occurredAt: '2026-10-15T01:00:00Z', publicationId: 'p3', name: 'Keyboard expert exam', quizTitle: 'Keyboards',
      sponsorCompany: 'Keys Inc', sponsorAvatar: null }] })
    window.history.replaceState(null, '', '/wallet')
    render(<App />)
    const [row] = await screen.findAllByTestId('ledger-row')
    expect(row).toHaveAttribute('data-type', 'ENTRY_FEE')
    expect(row).toHaveTextContent('Keyboard expert exam')
    expect(within(row).getByTestId('ledger-sub')).toHaveTextContent('Keys Inc · ')
    expect(within(row).getByTestId('ledger-sub')).toHaveTextContent('Entry fee')
    expect(within(row).getByTestId('ledger-amount')).toHaveTextContent('−30')
  })

  it('takes the old addresses of its parts, and any other under it, to the page', async () => {
    for (const path of ['/wallet/balance', '/wallet/rewards', '/wallet/history', '/wallet/nothing']) {
      server()
      window.history.replaceState(null, '', path)
      render(<App />)
      await waitFor(() => expect(window.location.pathname).toBe('/wallet'))
      expect(await screen.findByTestId('wallet')).toBeInTheDocument()
      cleanup()
      vi.restoreAllMocks()
    }
  })

  it('names the side column\'s rows as ⑭ does (主页, 学分; not 我的主页) and marks 学分 on its page', async () => {
    await i18n.changeLanguage('zh')
    try {
      server()
      window.history.replaceState(null, '', '/wallet')
      render(<App />)
      expect(await screen.findByTestId('side-rail-row-me')).toHaveAccessibleName('主页')
      expect(screen.getByTestId('side-rail-row-kudos')).toHaveAccessibleName('学分')
      // T5: the row the page belongs to is marked.
      expect(screen.getByTestId('side-rail-row-kudos')).toHaveAttribute('aria-current', 'page')
      expect(screen.getByTestId('side-rail-row-me')).not.toHaveAttribute('aria-current')
    } finally {
      await i18n.changeLanguage('en')
    }
  })
})

describe('the payout account', () => {
  it('opens one, waits for Stripe\'s fresh link and goes there', async () => {
    // The polls wait seconds between reads: time is advanced, not waited for (no real sleeps under load).
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const old = account('PENDING', { onboardingUrl: LINK, linkExpiresAt: '2026-10-14T01:05:00Z' })
    const { processCalls } = server({ accounts: [old, old, old, { ...old, linkExpiresAt: LATER }] })
    window.history.replaceState(null, '', '/wallet/payout')
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)
    expect(await screen.findByTestId('payout-status')).toHaveTextContent('Being set up')
    // T5: the left column of a wide screen marks ⑭'s 学分 row.
    expect(screen.getByTestId('side-rail-row-kudos')).toHaveAttribute('aria-current', 'page')
    await user.click(screen.getByTestId('payout-onboard'))
    expect(screen.getByTestId('payout-state')).toHaveAttribute('data-state', 'preparing')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })
    await waitFor(() => expect(goToStripe).toHaveBeenCalledWith(LINK))
    expect(goToStripe).toHaveBeenCalledTimes(1)
    expect(processCalls()).toHaveLength(1)
    expect(processCalls()[0].body).toEqual({})
    expect(processCalls()[0].key).toBeTruthy()
    expect(screen.getByTestId('payout-state')).toHaveAttribute('data-state', 'leaving')
  })

  it('never follows a link that is not Stripe\'s', async () => {
    // The polls wait seconds between reads: time is advanced, not waited for (no real sleeps under load).
    vi.useFakeTimers({ shouldAdvanceTime: true })
    server({ accounts: [null, null, account('PENDING', { onboardingUrl: 'http://evil.example.com/x',
      linkExpiresAt: LATER })] })
    window.history.replaceState(null, '', '/wallet/payout')
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)
    await user.click(await screen.findByTestId('payout-onboard'))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })
    await waitFor(() => expect(screen.getByTestId('payout-state')).toHaveAttribute('data-state', 'unsafe'))
    expect(goToStripe).not.toHaveBeenCalled()
  })

  it('shows the server\'s refusal', async () => {
    server({ onboard: { status: 422, body: { status: 422, code: 'QB_PAYOUT_COUNTRY_UNSUPPORTED',
      detail: 'Payout accounts can only be opened in JP.', violations: [] } } })
    window.history.replaceState(null, '', '/wallet/payout')
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByTestId('payout-onboard'))
    const state = screen.getByTestId('payout-state')
    await waitFor(() => expect(state).toHaveAttribute('data-state', 'failed'))
    expect(state).toHaveTextContent('Payout accounts can only be opened in JP.')
    expect(goToStripe).not.toHaveBeenCalled()
  })

  it('refused until the new terms are accepted, asks for them at once (Q7b review M3)', async () => {
    server({ consentsAfterOnboard: [{ kind: 'TERMS_APP', versionId: 'v2', versionNo: 2, title: { en: 'Terms' },
      changeSummary: { en: 'Rewards are clearer.' }, requiresConsent: true, effectiveAt: '2026-10-14T00:00:00Z',
      toAccept: 2, accepted: 1, mustAccept: true }], onboard: { status: 422, body: { status: 422,
      code: 'QB_CONSENT_REQUIRED', detail: 'Refused', violations: [{ field: null, ruleCode: 'QB_CONSENT_REQUIRED',
        message: 'Accept version 2 of TERMS_APP first.' }] } } })
    window.history.replaceState(null, '', '/wallet/payout')
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByTestId('payout-onboard'))
    expect(await screen.findByTestId('consent-gate')).toHaveTextContent('Rewards are clearer.')
    expect(goToStripe).not.toHaveBeenCalled()
  })

  it('back from Stripe, waits for Stripe\'s report: the return itself enables nothing', async () => {
    // The polls wait seconds between reads: time is advanced, not waited for (no real sleeps under load).
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { processCalls } = server({ accounts: [account('PENDING'), account('PENDING'), account('ENABLED')] })
    window.history.replaceState(null, '', '/wallet/payout?onboarding=done')
    render(<App />)
    const state = await screen.findByTestId('payout-state')
    expect(state).toHaveAttribute('data-state', 'checking')
    expect(screen.queryByTestId('payout-onboard')).not.toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })
    await waitFor(() => expect(state).toHaveAttribute('data-state', 'enabled'))
    expect(screen.getByTestId('payout-status')).toHaveTextContent('Enabled')
    expect(processCalls()).toHaveLength(0)
  })

  it('after an expired link, offers a new one', async () => {
    server({ accounts: [account('PENDING')] })
    window.history.replaceState(null, '', '/wallet/payout?onboarding=refresh')
    render(<App />)
    expect(await screen.findByTestId('payout-state')).toHaveAttribute('data-state', 'refresh')
    expect(screen.getByTestId('payout-onboard')).toHaveTextContent('Continue with Stripe')
    expect(goToStripe).not.toHaveBeenCalled()
  })

  it('back through the browser\'s page cache, reads the account again and offers the step again', async () => {
    const { queryBodies } = server({ accounts: [account('PENDING'), account('ENABLED')] })
    window.history.replaceState(null, '', '/wallet/payout')
    render(<App />)
    expect(await screen.findByTestId('payout-state')).toHaveAttribute('data-state', 'unfinished')
    const before = queryBodies('qb.app.payout-account').length
    const shown = new Event('pageshow')
    Object.defineProperty(shown, 'persisted', { value: true })
    act(() => {
      window.dispatchEvent(shown)
    })
    await waitFor(() => expect(queryBodies('qb.app.payout-account').length).toBeGreaterThan(before))
    await waitFor(() => expect(screen.getByTestId('payout-state')).toHaveAttribute('data-state', 'enabled'))
  })

  it('a disconnected account cannot be set up again here', async () => {
    server({ accounts: [account('DEAUTHORIZED')] })
    window.history.replaceState(null, '', '/wallet/payout')
    render(<App />)
    expect(await screen.findByTestId('payout-state')).toHaveAttribute('data-state', 'closed')
    expect(screen.queryByTestId('payout-onboard')).not.toBeInTheDocument()
  })
})
