import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { SPONSOR } from '../messages'
import { formatKudos } from '../qb/kudos'
import { emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { ledgerFiltersOf, ledgerParams, monthsUpTo, periodOf, previousMonth, searchOf } from './api'
import { formatSigned } from './format'
import { MONEY_MESSAGES } from './messages'
import { fixDay } from '../test/fixedDay'
import { eventually, tipText } from '../test/infoTips'

fixDay()

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }

/** Board S25's figures: the wallet, the fee account with granted credit, the AI credit. */
const WALLET = { balance: '128400', held: '0', pendingAmount: '0', cashBalance: '92000', cashHeld: '0',
  feeCreditBalance: '4000', prepaymentHeld: '3000', aiCreditHeld: '7200', unpaidTotal: '0', unpaidCount: '0',
  cashFromOperator: '0', entryFeesUnsettled: '0', creditNoteCredit: '0' }

/** Board S28's row: a month, what it billed by kind, its total, how it stands. */
const MONTH = { period: '2026-11', total: '1200', state: 'PAID', owed: '0', openInvoices: '0', documentRunId: null,
  kinds: '[{"kind": "DISTRIBUTION", "total": 1100}, {"kind": "AUDIENCE", "total": 100}]' }

const LEDGER = [
  { rowKey: 'REWARD:p1:2026-12-02T13', kind: 'REWARD', account: 'WALLET', occurredAt: '2026-12-02T04:30:00Z',
    amount: '-15000', balance: '128400', entries: '5', takers: '5', publicationId: 'p1', publicationName: '初冬品茶挑战' },
  { rowKey: 't2:WALLET', kind: 'KUDOS_BUY', account: 'WALLET', occurredAt: '2026-12-01T02:00:00Z', amount: '3000',
    balance: '143400', entries: '1' },
  { rowKey: 't2:FEE', kind: 'KUDOS_BUY', account: 'FEE', occurredAt: '2026-12-01T02:00:00Z', amount: '-3000',
    balance: '96000', entries: '1' },
  { rowKey: 't1:WALLET', kind: 'TOP_UP', account: 'WALLET', occurredAt: '2026-12-01T01:00:00Z', amount: '10000',
    balance: '140400', entries: '1', topUpId: 'u1', topUpMethod: 'STRIPE', topUpStatus: 'PAID' },
]

interface Options {
  today?: Record<string, unknown>
  outstanding?: Record<string, unknown>[]
  ledger?: Record<string, unknown>[] | 'hang'
  rewardMethods?: string
  invoices?: Record<string, unknown>[]
  summary?: Record<string, unknown>
  months?: Record<string, unknown>[]
  /** The wallet's automatic payment (`qb.fee.auto-pay.enabled`); off unless given. */
  autoPay?: boolean
  /** Over the AI credit's standing (the fee on and 6,900 to give back unless given). */
  standing?: Record<string, unknown>
  /** Over the wallet's row. */
  wallet?: Record<string, unknown>
}

const hang = () => new Promise<Response>(() => {})

function server(options: Options = {}) {
  const asked: { path: string; body: Record<string, unknown> | null }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    asked.push({ path, body })
    const page = (items: unknown[]) => json(200, { items, offset: 0, limit: 20, total: items.length })
    switch (path) {
      case '/api/auth/entries/sponsor': return json(200, ENTRY)
      case '/api/auth/oidc/providers': return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 's1', displayName: '王小禾', email: 'x@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.sponsor.finance.read'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: 'APPROVED', company: '云岭茶舍' } }] })
      case '/api/queries/qb.sponsor.reward-methods':
        return page([{ methods: options.rewardMethods ?? 'PLATFORM,OFFLINE_REDEEM', maxRewardPerAttempt: null }])
      case '/api/queries/qb.sponsor.wallet': return page([{ ...WALLET, autoPay: options.autoPay ?? false, ...options.wallet }])
      case '/api/queries/qb.sponsor.cash-settings':
        return page([{ targets: 'KUDOS,CASH', defaultTarget: 'KUDOS', buyEnabled: true, sellEnabled: false }])
      case '/api/queries/qb.sponsor.fee-account-lots':
        return page([{ subAccount: 'FEE_CREDIT', lotId: 'l1', amount: '4000', expiresAt: '2027-03-31T00:00:00Z' }])
      case '/api/queries/qb.sponsor.fee-invoices':
        return page(options.invoices ?? [
          { invoiceId: 'i1', invoiceNo: 'QBI-1', period: '2026-11', total: '1200', paidAmount: '1200', creditApplied: '0',
            status: 'PAID', issuedAt: '2026-12-01T00:00:00Z' }])
      case '/api/queries/qb.sponsor.fee-months':
        return page(options.months ?? [MONTH])
      case '/api/processes/QB_FEE_STATEMENT_DOCUMENT/latest':
        return json(200, { output: { period: body?.period, documentRunId: 'r1', documentNo: 'QBS-202611' } })
      case '/api/processes/QB_FEE_INVOICE_PAY/latest':
        return json(200, { output: { invoiceId: body?.invoiceId, invoiceNo: 'QBI-2', status: 'PAID', total: 500,
          cashBalance: 91500, paidAmount: 500, paidNow: 500 } })
      case '/api/documents/runs/r1/pdf':
        return new Response('%PDF', { status: 200, headers: { 'Content-Type': 'application/pdf' } })
      case '/api/queries/qb.sponsor.fee-charges':
        return page([{ chargeId: 'c1', invoiceId: 'i1', kind: 'DISTRIBUTION', total: '1100' },
          { chargeId: 'c2', invoiceId: 'i1', kind: 'AUDIENCE', total: '100' }])
      case '/api/processes/QB_AI_CREDIT_STANDING/latest':
        return json(200, { output: { feeOn: true, remaining: 7200, reserved: 300, unbilledWithTax: 0, available: 6900,
          returnable: 6900, minPurchase: 1000, lowAmount: 500, low: false, ...options.standing } })
      case '/api/queries/qb.sponsor.today':
        return page([{ walletAvailable: 128400, walletMaxOutstanding: 0, walletDailySpend: 0, walletRunwayDays: null,
          walletRunway: 0, ...options.today }])
      case '/api/queries/qb.sponsor.money-outstanding':
        return page(options.outstanding ?? [])
      case '/api/queries/qb.sponsor.money-ledger':
        if (options.ledger === 'hang') return hang()
        return page(options.ledger ?? LEDGER)
      case '/api/queries/qb.sponsor.money-ledger-summary':
        return page([options.summary ?? { incoming: 10000, incomingYen: 0, rewards: 15000, platformFees: 0, aiUsage: 2800 }])
      default:
        return json(404, {})
    }
  })
  return { asked }
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(async () => {
  session.clear()
  session.store('access', 'refresh')
  window.sessionStorage.clear()
  window.localStorage.clear()
  await changeLanguage('zh')
})
afterEach(() => {
  vi.restoreAllMocks()
})

function open(path: string) {
  window.history.replaceState(null, '', path)
  render(<App />)
}

describe('the money messages', () => {
  it('have the same keys in the three languages, none empty', () => {
    const keys = keyPaths(MONEY_MESSAGES.en)
    for (const language of LANGUAGES) {
      expect(keyPaths(MONEY_MESSAGES[language]), language).toEqual(keys)
      expect(emptyTexts(SPONSOR, language).filter((key) => key.startsWith('money.')), language).toEqual([])
    }
  })

  it('name no currency: every amount of these pages is in Kudos (the owner, 2026-12-28)', () => {
    for (const language of LANGUAGES) {
      expect(JSON.stringify(MONEY_MESSAGES[language]), language).not.toMatch(/JPY|yen|円|日元|¥/i)
    }
  })
})

describe('the amounts', () => {
  it('write Kudos for the fee account and signed numbers without a unit for the rows', () => {
    expect(formatKudos(96000)).toMatch(/^96,000\s学分$/)
    expect(formatSigned(10000, 'zh')).toBe('+10,000')
    expect(formatSigned(-60, 'zh')).toBe('−60')
    expect(formatSigned(0, 'zh')).toBe('0')
  })
})

describe('the filters in the address', () => {
  const now = new Date(2026, 11, 5, 10, 0)
  it('read a month, an account, a publication and a Learner; anything else is the defaults', () => {
    const uuid = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'
    expect(ledgerFiltersOf(`?month=2026-11&account=FEE&publication=${uuid}&user=${'a'.repeat(32)}`, now)).toEqual({
      month: '2026-11', account: 'FEE', publicationId: uuid, userKey: 'a'.repeat(32) })
    expect(ledgerFiltersOf('?month=2027-01&account=X&publication=p1', now)).toEqual({
      month: '2026-12', account: 'ALL', publicationId: null, userKey: null })
    expect(searchOf({ month: '2026-12', account: 'ALL', publicationId: null, userKey: null }, now)).toBe('')
    expect(searchOf({ month: '2026-10', account: 'AI', publicationId: null, userKey: null }, now))
      .toBe('?month=2026-10&account=AI')
  })

  it('offer this month and the eleven before it, and ask for the month from its first instant', () => {
    expect(monthsUpTo(now)).toHaveLength(12)
    expect(monthsUpTo(now)[11]).toBe('2026-01')
    expect(previousMonth('2026-01')).toBe('2025-12')
    expect(periodOf('2026-12')).toEqual({ from: new Date(2026, 11, 1).toISOString(),
      to: new Date(2027, 0, 1).toISOString() })
    expect(ledgerParams({ month: '2026-12', account: 'FEE', publicationId: null, userKey: null }))
      .toEqual({ ...periodOf('2026-12'), account: 'FEE' })
  })
})

describe('the accounts (boards S25–28)', () => {
  it('show the three accounts with what each is for, their lines and buttons, and the latest bills', async () => {
    server()
    open('/money/accounts')
    const page = await screen.findByTestId('money-accounts')
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('资金')
    expect(screen.getByTestId('page-tab-accounts')).toHaveAttribute('aria-current', 'page')
    const wallet = await screen.findByTestId('money-card-wallet')
    expect(within(wallet).getByRole('heading', { level: 2 })).toHaveTextContent('学分钱包')
    expect(within(wallet).getByTestId('money-card-wallet-amount')).toHaveTextContent('128,400 学分')
    // Board S25 (P32b2): the figure sans 30 / 800.
    expect(within(wallet).getByTestId('money-card-wallet-amount')).toHaveClass('text-[30px]', 'font-extrabold')
    expect(within(wallet).getByTestId('money-card-wallet-top-up')).toHaveTextContent('充值')
    // Board S25 draws the second button always; selling back is off, so it cannot be pressed.
    expect(within(wallet).getByTestId('money-card-wallet-sell')).toHaveTextContent('换回平台费账户')
    expect(within(wallet).getByTestId('money-card-wallet-sell')).toBeDisabled()
    // The card's name is its name, not a link, and the card has no "明细" (board S25 draws neither).
    expect(within(wallet).queryByRole('link', { name: '学分钱包' })).toBeNull()
    expect(within(wallet).queryByRole('link')).toBeNull()

    const fee = screen.getByTestId('money-card-fee')
    expect(within(fee).getByTestId('money-card-fee-amount')).toHaveTextContent('96,000 学分')
    expect(within(fee).getByTestId('money-card-fee-reserved')).toHaveTextContent('为发布预留3,000 学分')
    expect(within(fee).getByTestId('money-card-fee-unpaid')).toHaveTextContent('未付账单无')
    // Money (8199): a line's name never wraps; its value takes the rest of the line, on the right. 需求方 2026-12-20:
    // the value is the figure alone, in tabular digits, so the figures end on one edge.
    const reserved = within(fee).getByTestId('money-card-fee-reserved')
    expect(reserved.querySelector('dt')).toHaveClass('shrink-0', 'whitespace-nowrap')
    expect(reserved.querySelector('dd')).toHaveClass('min-w-0', 'flex-1', 'text-end', 'tabular-nums')
    // The granted credit's expiry under its name, not after the amount.
    await waitFor(() => expect(within(fee).getByTestId('money-card-fee-credit-note')).toHaveTextContent('3月31日到期'))
    expect(within(fee).getByTestId('money-card-fee-credit').querySelector('dd')).toHaveTextContent(/^4,000 学分$/)
    expect(within(fee).getAllByRole('definition').map((value) => value.textContent)).toEqual([formatKudos(4000), formatKudos(3000), '无'])
    // Only the board's three lines, whatever else the account holds.
    expect(within(fee).getAllByRole('term').map((term) => term.firstChild?.textContent))
      .toEqual(['其中赠送额度', '为发布预留', '未付账单'])
    expect(within(fee).queryByTestId('money-card-fee-from-operator')).toBeNull()
    expect(within(fee).queryByTestId('money-card-fee-entry-fees')).toBeNull()
    await waitFor(() => expect(within(fee).getByTestId('money-card-fee-buy')).toBeInTheDocument())

    const ai = screen.getByTestId('money-card-ai')
    expect(within(ai).getByTestId('money-card-ai-amount')).toHaveTextContent('7,200 学分')
    await waitFor(() => expect(within(ai).getByTestId('money-card-ai-used')).toHaveTextContent('2,800'))
    // The AI is charged: 买额度 and 退回 can both be pressed, and there is no "free" line.
    await waitFor(() => expect(within(ai).getByTestId('money-card-ai-buy')).toBeEnabled())
    expect(within(ai).getByTestId('money-card-ai-give-back')).toBeEnabled()
    expect(within(ai).queryByTestId('money-card-ai-free')).toBeNull()

    const bills = screen.getByTestId('money-bills')
    const rows = await within(bills).findAllByTestId('money-bill')
    expect(rows).toHaveLength(1)
    await waitFor(() => expect(rows[0]).toHaveTextContent(
      // F-M16: under what the month billed, the gift credit taken off it and what is left (none here: 0, all of it).
      '11 月平台费：配送费 1,100 · 按条件计费 100赠送抵扣 0 · 实付 1,2001,200 学分已付'))
    // The board lists the months only, every one of them, with no link away.
    expect(within(bills).queryByRole('link')).toBeNull()
    expect(screen.queryByTestId('money-short-note')).toBeNull()
    expect(page).not.toHaveTextContent(/money\./)
    await expectAccessible()
  })

  it('warn when the wallet may run short, naming the publications and leaving out those without a cap', async () => {
    server({
      today: { walletAvailable: 5000, walletMaxOutstanding: 7580, walletRunway: 1 },
      outstanding: [
        { publicationId: 'p1', publicationName: '台地茶', outstanding: 4580, unbounded: 0 },
        { publicationId: 'p2', publicationName: '滇红', outstanding: 3000, unbounded: 0 },
        { publicationId: 'p3', publicationName: '普洱', outstanding: 0, unbounded: 1 },
      ],
    })
    open('/money/accounts')
    const note = await screen.findByTestId('money-short-note')
    expect(note).toHaveTextContent('学分钱包可能不够：进行中和排期中的发布最多还要付 7,580 学分（台地茶 4,580、滇红 3,000），'
      + '钱包里有 5,000。不够时奖励会排队，等你充值后补发。')
    expect(note).toHaveTextContent('另有 1 个发布没有设预算上限，不在这个数里。')
    expect(within(note).getByTestId('money-short-top-up')).toHaveTextContent('充值到学分钱包')
    // Board S25 (P32b2): the soft warning block with the one ink button, as drawn.
    expect(note).toHaveClass('bg-qb-desk-warn', 'rounded-[14px]')
    expect(within(note).getByTestId('money-short-top-up')).toHaveClass('bg-foreground', 'rounded-full')
    await expectAccessible()
  })

  it('say nothing when the most still to pay fits in the wallet (the board has only the one sentence)', async () => {
    server({ today: { walletAvailable: 50000, walletMaxOutstanding: 1000, walletRunwayDays: 3, walletRunway: 1 } })
    open('/money/accounts')
    await screen.findByTestId('money-card-wallet')
    expect(screen.queryByTestId('money-short-note')).toBeNull()
  })

  it('say an unpaid bill\'s count under its name, the amount alone on the right', async () => {
    server({ wallet: { unpaidTotal: '1100', unpaidCount: '2' } })
    open('/money/accounts')
    const unpaid = await screen.findByTestId('money-card-fee-unpaid')
    expect(unpaid.querySelector('dd')).toHaveTextContent(/^1,100 学分$/)
    expect(within(unpaid).getByTestId('money-card-fee-unpaid-note')).toHaveTextContent('2 张')
  })

  it('have no dead buttons on the AI card while the AI is free: one line in their place, the row as high', async () => {
    // `qb.ai.fee.enabled` off (as at first launch) and nothing to give back.
    server({ standing: { feeOn: false, available: null, returnable: 0 } })
    open('/money/accounts')
    const ai = await screen.findByTestId('money-card-ai')
    await waitFor(() => expect(within(ai).getByTestId('money-card-ai-free'))
      .toHaveTextContent('目前 AI 免费：不扣费，也不需要额度。'))
    expect(within(ai).queryByTestId('money-card-ai-buy')).toBeNull()
    expect(within(ai).queryByTestId('money-card-ai-give-back')).toBeNull()
    expect(within(ai).queryAllByRole('button').filter((button) => (button as HTMLButtonElement).disabled)).toEqual([])
    // The row keeps a button's height whether it holds buttons or the line (no layout jump).
    expect(within(ai).getByTestId('money-card-ai-actions')).toHaveClass('min-h-[calc(38px+0.375rem)]')
    await expectAccessible()
  })

  it('offer 退回 while the AI is free when there is credit to give back', async () => {
    server({ standing: { feeOn: false, available: null, returnable: 1200 } })
    open('/money/accounts')
    const ai = await screen.findByTestId('money-card-ai')
    await waitFor(() => expect(within(ai).getByTestId('money-card-ai-give-back')).toBeEnabled())
    expect(within(ai).getByTestId('money-card-ai-free')).toBeInTheDocument()
    expect(within(ai).queryByTestId('money-card-ai-buy')).toBeNull()
  })

  it('have no Kudos wallet for a Sponsor who may not pay in Kudos, and no warning', async () => {
    server({ rewardMethods: 'OFFLINE_REDEEM', today: { walletRunway: 1 } })
    open('/money/accounts')
    await screen.findByTestId('money-card-fee')
    expect(screen.queryByTestId('money-card-wallet')).toBeNull()
    expect(screen.queryByTestId('money-short-note')).toBeNull()
  })
})

describe('the transactions (board S24)', () => {
  it('say what came in to the platform fee account in Kudos, like the rest', async () => {
    server({ summary: { incoming: 0, incomingYen: 10000, rewards: 0, platformFees: 860, aiUsage: 0 } })
    open('/money/transactions')
    const sums = await screen.findByTestId('ledger-sums')
    await waitFor(() => expect(within(sums).getByTestId('ledger-sum-incoming')).toHaveTextContent('10,000 学分'))
    expect(within(sums).getByTestId('ledger-sum-incoming')).not.toHaveTextContent('¥')
  })

  it('add up what came in to the Kudos accounts and to the platform fee account', async () => {
    server({ summary: { incoming: 5000, incomingYen: 10000, rewards: 0, platformFees: 0, aiUsage: 0 } })
    open('/money/transactions')
    const sums = await screen.findByTestId('ledger-sums')
    await waitFor(() => expect(within(sums).getByTestId('ledger-sum-incoming'))
      .toHaveTextContent('15,000 学分'))
  })

  it('show the month, the account filter, the four sums and the rows with their balances', async () => {
    const { asked } = server()
    open('/money/transactions')
    await screen.findByTestId('money-transactions')
    expect(screen.getByTestId('page-tab-transactions')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByLabelText('月份')).toHaveTextContent('12 月（到今天）')
    const sums = screen.getByTestId('ledger-sums')
    await waitFor(() => expect(within(sums).getByTestId('ledger-sum-incoming')).toHaveTextContent('10,000 学分'))
    expect(within(sums).getByTestId('ledger-sum-rewards')).toHaveTextContent('15,000 学分')
    expect(within(sums).getByTestId('ledger-sum-platformFees')).toHaveTextContent('0 学分')
    expect(within(sums).getByTestId('ledger-sum-aiUsage')).toHaveTextContent('2,800 学分')

    const rows = await screen.findAllByTestId('ledger-row')
    expect(rows.map((row) => row.getAttribute('data-kind'))).toEqual(['REWARD', 'KUDOS_BUY', 'KUDOS_BUY', 'TOP_UP'])
    expect(rows[0]).toHaveTextContent('学分奖励 · 5 笔')
    expect(rows[0]).toHaveTextContent('初冬品茶挑战 · 5 位学者')
    expect(within(rows[0]).getByTestId('ledger-amount')).toHaveTextContent('−15,000')
    expect(within(rows[0]).getByTestId('ledger-balance')).toHaveTextContent('128,400')
    expect(within(rows[0]).queryByRole('link')).toBeNull()
    expect(within(rows[0]).getByText(/^12\/2 \d\d:30$/)).toBeInTheDocument()
    // Buying Kudos is two rows, one on each account.
    expect(rows[1].getAttribute('data-account')).toBe('WALLET')
    expect(rows[2].getAttribute('data-account')).toBe('FEE')
    expect(within(rows[1]).getByTestId('ledger-amount')).toHaveTextContent('+3,000')
    // The fee account's rows say yen; the others are numbers (the head is just "金额").
    expect(within(rows[2]).getByTestId('ledger-amount')).toHaveTextContent(/^−3,000$/)
    expect(within(rows[2]).getByTestId('ledger-balance')).toHaveTextContent(/^[\d,]+$/)
    // A paid top-up says "信用卡 · 可以开收据", and that downloads the receipt; no menus, no pages, no view switch.
    expect(rows[3]).toHaveTextContent('信用卡 · 可以开收据')
    expect(within(rows[3]).getByTestId('ledger-receipt')).toHaveTextContent('可以开收据')
    expect(within(rows[0]).queryByTestId('ledger-receipt')).toBeNull()
    expect(screen.queryByRole('button', { name: '···' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: /分页|page/i })).toBeNull()
    // 需求方 2026-12-20: 时间 · 账户 · 明细 (not 「是什么」), then the figures, right-aligned in tabular digits.
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['时间', '账户', '明细', '金额', '之后余额'])
    for (const name of ['金额', '之后余额']) expect(screen.getByRole('columnheader', { name })).toHaveClass('text-right', 'tabular-nums')
    expect(within(rows[0]).getByTestId('ledger-amount').closest('td')).toHaveClass('text-right', 'tabular-nums')
    expect(within(sums).getByTestId('ledger-sum-rewards')).toHaveTextContent('12 月付出的奖励')
    // Every text is a message, never its key.
    expect(screen.getByTestId('money-transactions')).not.toHaveTextContent(/money\./)
    // The last page: "see the month before".
    expect(screen.getByTestId('ledger-more')).toHaveTextContent('再看 11 月的')
    const ledger = asked.find((a) => a.path === '/api/queries/qb.sponsor.money-ledger')!
    expect(Object.keys((ledger.body as { params: object }).params).sort()).toEqual(['from', 'to'])
    await expectAccessible()
  })

  it('write a single reward with its Learner and tier, and a bill payment with what the bill was for', async () => {
    server({ ledger: [
      { rowKey: 'r1', kind: 'REWARD', account: 'WALLET', occurredAt: '2026-12-02T04:30:00Z', amount: '-60',
        balance: '4000', entries: '1', takers: '1', publicationId: 'p1', publicationName: '台地茶和古树茶，喝得出来吗',
        userKey: 'a'.repeat(32), userName: '张远', score: '72', fullScore: '100', tierFrom: '60' },
      { rowKey: 'f1', kind: 'FEE_PAID', account: 'FEE', occurredAt: '2026-12-01T00:00:00Z', amount: '-1200',
        balance: '96000', entries: '1', feePeriod: '2026-11', invoiceId: 'i1' },
    ] })
    open('/money/transactions')
    const rows = await screen.findAllByTestId('ledger-row')
    expect(rows[0]).toHaveTextContent('学分奖励台地茶和古树茶，喝得出来吗 · 张远 · 60 分档')
    expect(rows[0]).not.toHaveTextContent('72')
    expect(rows[1]).toHaveTextContent('付 11 月账单')
    await waitFor(() => expect(rows[1]).toHaveTextContent('配送费 1,100 学分 · 按条件计费 100 学分 · 从平台费账户付'))
  })

  it('call a fee of a month whose bill is not out yet a platform fee, not the bill of that month', async () => {
    // Board S28 lists the months before this one: this month's fee is paid, and has no bill on that page yet.
    const now = new Date()
    const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    server({ ledger: [
      { rowKey: 'f2', kind: 'FEE_PAID', account: 'FEE', occurredAt: now.toISOString(), amount: '-5',
        balance: '96000', entries: '1', feePeriod: thisMonth, invoiceId: 'i1' },
    ] })
    open('/money/transactions')
    const [row] = await screen.findAllByTestId('ledger-row')
    expect(row).toHaveTextContent('付平台费')
    expect(row).not.toHaveTextContent('账单')
    await waitFor(() => expect(row).toHaveTextContent('从平台费账户付'))
  })

  it('say a bill paid by the automatic payment was paid automatically (boards S24, S25)', async () => {
    server({ autoPay: true, months: [{ ...MONTH, state: 'PAID_AUTO' }] })
    open('/money/accounts')
    const [bill] = await screen.findAllByTestId('money-bill')
    expect(within(bill).getByTestId('money-bill-state')).toHaveTextContent('已付 · 自动')
    cleanup()

    server({ ledger: [{ rowKey: 'f1', kind: 'FEE_PAID', account: 'FEE', occurredAt: '2026-12-01T00:00:00Z',
      amount: '-1200', balance: '96000', entries: '1', feePeriod: '2026-11', invoiceId: 'i1', invoiceAutoPaid: true }] })
    open('/money/transactions')
    const [row] = await screen.findAllByTestId('ledger-row')
    await waitFor(() => expect(row).toHaveTextContent('配送费 1,100 学分 · 按条件计费 100 学分 · 自动从平台费账户付'))
  })

  it('on a phone, show each row as a plain card and each bill in three lines (boards S24, S28)', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    try {
      server()
      open('/money/transactions')
      const rows = await screen.findAllByTestId('ledger-row')
      expect(rows[0].tagName).toBe('LI')
      expect(screen.queryByRole('columnheader')).toBeNull()
      // The table's order (需求方 2026-12-20): the time, the account, the details, the amount, the balance after.
      const parts = Array.from(rows[0].children).map((child) => child.getAttribute('data-testid') ?? child.tagName)
      expect(parts.slice(0, 2)).toEqual(['TIME', 'ledger-account'])
      expect(within(rows[0]).getByTestId('ledger-account')).toHaveTextContent('学分钱包')
      expect(rows[0].children[2]).toHaveTextContent('学分奖励')
      expect(rows[0]).toHaveTextContent('金额−15,000')
      expect(rows[0]).toHaveTextContent('之后余额128,400')
      expect(within(rows[0]).getByTestId('ledger-amount')).toHaveClass('text-end', 'tabular-nums')
      cleanup()

      server()
      open('/money/accounts')
      const [bill] = await screen.findAllByTestId('money-bill')
      expect(bill).toHaveClass('grid')
      expect(within(bill).getByTestId('money-bill-state')).toHaveClass('row-start-3')
      expect(within(bill).getByTestId('money-bill-pdf').parentElement).toHaveClass('row-start-3')
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
    }
  })

  it('choose another month from a menu that leaves the page reachable (no aria-hidden behind it)', async () => {
    server()
    open('/money/transactions')
    await screen.findAllByTestId('ledger-row')
    const chooser = screen.getByTestId('ledger-month')
    expect(chooser).toHaveAccessibleName('月份 12 月（到今天）')
    chooser.focus()
    fireEvent.keyDown(chooser, { key: 'Enter' })
    const november = await screen.findByRole('menuitemradio', { name: '11 月' })
    expect(screen.getByTestId('money-transactions').closest('[aria-hidden="true"]')).toBeNull()
    fireEvent.click(november)
    await waitFor(() => expect(window.location.search).toContain('month=2026-11'))
  })

  it('narrow to an account from the address', async () => {
    const { asked } = server({ ledger: LEDGER.filter((row) => row.account === 'FEE') })
    open('/money/transactions?account=FEE')
    await screen.findAllByTestId('ledger-row')
    expect(screen.getByRole('columnheader', { name: '金额' })).toBeInTheDocument()
    // Board S24: separate pills, the chosen one pressed.
    expect(screen.getByRole('button', { name: '平台费账户' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('ledger-account-FEE')).toHaveClass('rounded-full')
    expect(screen.getByRole('button', { name: '全部账户' })).toHaveAttribute('aria-pressed', 'false')
    const ledger = asked.find((a) => a.path === '/api/queries/qb.sponsor.money-ledger')!
    expect((ledger.body as { params: Record<string, string> }).params.account).toBe('FEE')
  })

  it('keep a publication and a Learner from their links, each removable', async () => {
    server()
    open(`/money/transactions?publication=0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b&user=${'b'.repeat(32)}`)
    expect(await screen.findByTestId('ledger-clear-publication')).toBeInTheDocument()
    expect(screen.getByTestId('ledger-clear-user')).toBeInTheDocument()
  })

  it('say a month without transactions, and load with grey rows', async () => {
    server({ ledger: [] })
    open('/money/transactions')
    expect(await screen.findByTestId('ledger-empty')).toHaveTextContent('这个月没有交易')
    vi.restoreAllMocks()
    server({ ledger: 'hang' })
    window.history.replaceState(null, '', '/money/transactions?month=2026-11')
    render(<App />)
    await waitFor(() => expect(screen.getAllByTestId('rows-loading').length).toBeGreaterThan(0))
  })
})

describe('the bills, one row a month (S-3, board S28)', () => {
  const months = [
    { ...MONTH, period: '2026-11', state: 'UNPAID', owed: '500', openInvoices: '1', total: '500',
      kinds: '[{"kind": "EXPOSURE", "total": 500}]' },
    // F-M16: October was paid in full by gift credit; the other months had none.
    { ...MONTH, period: '2026-10', state: 'PAID_AUTO', total: '1100', giftDeducted: '1100',
      kinds: '[{"kind": "MONTHLY", "total": 1100}]' },
    { ...MONTH, period: '2025-12', state: 'PAID', total: '1100', kinds: '[{"kind": "MONTHLY", "total": 1100}]' },
  ]

  it('list every month before this one, newest first: the month, what, the total, how it stands, the PDF', async () => {
    const { asked } = server({ months, autoPay: true })
    open('/money/accounts')
    const rows = await screen.findAllByTestId('money-bill')
    expect(rows.map((row) => row.dataset.period)).toEqual(['2026-11', '2026-10', '2025-12'])
    const thisYear = new Date().getFullYear() === 2026
    expect(within(rows[1]).getByTestId('money-bill-month')).toHaveTextContent(thisYear ? '10 月' : '2026 年 10 月')
    expect(within(rows[1]).getByTestId('money-bill-what')).toHaveTextContent(/^平台费：月费 1,100$/)
    expect(within(rows[1]).getByTestId('money-bill-amount')).toHaveTextContent('1,100 学分')
    // F-M16: the listed amount stays; under what it is for, the gift credit taken off and what is left to pay.
    expect(within(rows[1]).getByTestId('money-bill-gift')).toHaveTextContent(/^赠送抵扣 −1,100 · 实付 0$/)
    // A month without gift credit keeps the same line (the row never changes height): nothing off, all of it paid.
    expect(within(rows[0]).getByTestId('money-bill-gift')).toHaveTextContent(/^赠送抵扣 0 · 实付 500$/)
    expect(within(rows[2]).getByTestId('money-bill-gift')).toHaveTextContent(/^赠送抵扣 0 · 实付 1,100$/)
    expect(within(rows[1]).getByTestId('money-bill-state')).toHaveTextContent('已付 · 自动')
    expect(within(rows[2]).getByTestId('money-bill-state')).toHaveTextContent(/^已付$/)
    expect(within(rows[0]).getByTestId('money-bill-state')).toHaveTextContent('未付 500 学分')
    // Owed is the warning tone (as the editor's 差 N 处), not an error; paid is the primary colour.
    expect(within(rows[0]).getByTestId('money-bill-state')).toHaveClass('text-warning')
    expect(within(rows[1]).getByTestId('money-bill-state')).toHaveClass('text-primary')
    expect(within(rows[2]).getByTestId('money-bill-month')).toHaveTextContent(/^2025 年 12 月$/)
    // Only an owed month can be paid; every month has its PDF.
    expect(within(rows[0]).getByTestId('money-bill-pay')).toHaveTextContent('付清')
    expect(within(rows[1]).queryByTestId('money-bill-pay')).toBeNull()
    expect(rows.every((row) => within(row).queryByTestId('money-bill-pdf'))).toBe(true)
    // No table, toggle or pages: the old invoices page is gone.
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByTestId('wallet-invoices')).toBeNull()
    const before = asked.find((call) => call.path === '/api/queries/qb.sponsor.fee-months')
    expect(before?.body?.params).toEqual({ before: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}` })
    await expectAccessible(screen.getByTestId('money-bills'))
  })

  it('name the month of the transactions in English, not by its number (P22: "Came in, 12", "See 11")', async () => {
    await changeLanguage('en')
    server()
    open('/money/transactions')
    await screen.findByTestId('money-transactions')
    const month = new Date().toLocaleString('en', { month: 'long' })
    const before = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1)
    expect(screen.getByLabelText('Month')).toHaveTextContent(`${month} (to date)`)
    const sums = screen.getByTestId('ledger-sums')
    expect(within(sums).getByTestId('ledger-sum-incoming')).toHaveTextContent(`Came in, ${month}`)
    expect(sums).not.toHaveTextContent(/, \d+\b/)
    const more = await screen.findByTestId('ledger-more')
    expect(more).toHaveTextContent(`See ${before.toLocaleString('en', { month: 'long' })}`)
  })

  it('name the month in English, with its year when it is not this year\'s', async () => {
    await changeLanguage('en')
    server({ months })
    open('/money/accounts')
    const rows = await screen.findAllByTestId('money-bill')
    expect(within(rows[2]).getByTestId('money-bill-month')).toHaveTextContent(/^Dec 2025$/)
    expect(within(rows[0]).getByTestId('money-bill-month')).toHaveTextContent(
      new Date().getFullYear() === 2026 ? /^Nov$/ : /^Nov 2026$/)
    expect(within(rows[0]).getByTestId('money-bill-what')).toHaveTextContent(/^Platform fees: exposure 500$/)
  })

  it('say when bills are issued, and that they are paid by themselves only while automatic payment is on (board S24 1797070605-2d77)', async () => {
    server({ months, autoPay: true })
    open('/money/accounts')
    const bills = await screen.findByTestId('money-bills')
    // S0i (Money): when bills come is behind the ⓘ after 「账单」.
    await eventually(() => expect(tipText('money-bills-hint', bills)).toBe('上个月的费用结算完后开出（每月 2 日起）；平台费账户里有钱时自动付'))
    const on = await within(bills).findAllByTestId('money-bill')
    expect(within(on[1]).getByTestId('money-bill-state')).toHaveTextContent(/^已付 · 自动$/)
    cleanup()

    server({ months })
    open('/money/accounts')
    const off = await screen.findAllByTestId('money-bill')
    expect(within(off[1]).getByTestId('money-bill-state')).toHaveTextContent(/^已付$/)
    expect(within(off[2]).getByTestId('money-bill-state')).toHaveTextContent(/^已付$/)
    expect(within(off[0]).getByTestId('money-bill-state')).toHaveTextContent('未付 500 学分')
    expect(tipText('money-bills-hint')).toBe('上个月的费用结算完后开出（每月 2 日起）')
  })

  it("download the month's statement as kept, issued by the server", async () => {
    const { asked } = server({ months })
    URL.createObjectURL = vi.fn(() => 'blob:statement')
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    open('/money/accounts')
    const rows = await screen.findAllByTestId('money-bill')
    fireEvent.click(within(rows[1]).getByTestId('money-bill-pdf'))
    await waitFor(() => expect(click).toHaveBeenCalled())
    expect(asked.find((call) => call.path === '/api/processes/QB_FEE_STATEMENT_DOCUMENT/latest')?.body)
      .toEqual({ period: '2026-10', language: 'zh' })
    expect(asked.some((call) => call.path === '/api/documents/runs/r1/pdf')).toBe(true)
  })

  it("pay an owed month's open invoices from the fee account", async () => {
    const { asked } = server({ months, invoices: [{ invoiceId: 'i9', invoiceNo: 'QBI-9', period: '2026-11', total: '500',
      paidAmount: '0', creditApplied: '0', status: 'OPEN', issuedAt: '2026-11-20T00:00:00Z' }] })
    open('/money/accounts')
    const rows = await screen.findAllByTestId('money-bill')
    fireEvent.click(within(rows[0]).getByTestId('money-bill-pay'))
    await waitFor(() => expect(asked.find((call) => call.path === '/api/processes/QB_FEE_INVOICE_PAY/latest')?.body)
      .toEqual({ invoiceId: 'i9' }))
    const search = asked.find((call) => call.path === '/api/queries/qb.sponsor.fee-invoices')
    expect(search?.body?.filters).toEqual([{ field: 'period', op: 'eq', value: '2026-11' },
      { field: 'status', op: 'in', values: ['OPEN', 'PARTIAL', 'OVERDUE'] }])
  })

  it('say there are none yet, and the bills tab opens the accounts page at them', async () => {
    server({ months: [] })
    open('/money/bills')
    expect(await screen.findByTestId('money-bills-none')).toHaveTextContent('还没有账单。本月的费用下月 2 日起出账单')
    expect(screen.getByTestId('money-accounts')).toBeInTheDocument()
    expect(screen.queryByTestId('bills')).toBeNull()
  })
})
