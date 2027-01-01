import { configureClient, session } from '@jabiz/client'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import App from '../App'
import '../messages'
import { goToStripe } from './stripePage'
import { navigate } from '../qb/router'

vi.mock('./stripePage', async (original) => ({
  ...(await original<typeof import('./stripePage')>()),
  goToStripe: vi.fn(),
}))

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }

const CHECKOUT = 'https://checkout.stripe.com/c/pay/cs_test_1'
const LATER = '2099-01-01T00:00:00Z'

const topUp = (status: string, extra: Record<string, unknown> = {}) => ({
  topUpId: 't1', sponsorId: 'u2', amount: 1500, status, createdAt: '2026-10-14T01:00:00Z', expiresAt: LATER,
  checkoutUrl: status === 'OPEN' || status === 'PAID' ? CHECKOUT : null, paidAt: status === 'PAID'
    ? '2026-10-14T01:02:00Z' : null, ...extra,
})

interface Server {
  /** The top-up's states, read in turn (the last one repeats); null for none. */
  topUps?: (Record<string, unknown> | null)[]
  start?: { status: number; body: unknown }
  receipt?: { status: number; body: unknown }
  /** The row of `qb.sponsor.topup-limit`; none: not found. */
  limit?: Record<string, unknown>
  /** More rows of `qb.sponsor.topups`, after the two usual ones. */
  moreRows?: Record<string, unknown>[]
  /** The rows of `qb.me.consents` once a top-up was refused (a new version took effect meanwhile); none before. */
  consentsAfterStart?: Record<string, unknown>[]
  /** Q87a: the row of `qb.sponsor.cash-settings`; none: as before Q87a (Kudos only, no exchange). */
  cash?: Record<string, unknown>
  /** Q87a: the cash account's figures of `qb.sponsor.wallet`. */
  cashBalance?: string
  /** Q88b: the entry fees waiting for the daily settlement. */
  entryFees?: string
  /** F-M4: the cash moved here by the Sponsor's operator. */
  fromOperator?: string
  /** F-M5: what the prepayments of the Sponsor's publications still hold. */
  prepaymentHeld?: string
  /** F-M9b: what the AI credit holds (apart from the publications' prepayments). */
  aiCreditHeld?: string
  exchange?: { status: number; body: unknown }
}

/** The server as the console sees it, for a signed-in, approved sponsor. Records what was posted. */
function server(options: Server = {}) {
  const posted: { path: string; body: Record<string, unknown>; key: string | null }[] = []
  const states = options.topUps ?? [topUp('OPEN')]
  let reads = 0
  let started = false
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body, key: request.headers.get('Idempotency-Key') })
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 'u2', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.topup'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: 'APPROVED' } }] })
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:topup-status':
        return json(200, [{ code: 'OPENING', label: 'Opening' }, { code: 'OPEN', label: 'Awaiting payment' },
          { code: 'PAID', label: 'Paid' }, { code: 'EXPIRED', label: 'Expired' }, { code: 'FAILED', label: 'Failed' }])
      case '/api/queries/qb.sponsor.wallet':
        return json(200, { items: [{ balance: '5000', held: '1000', pendingCount: 2, pendingAmount: '700',
          toppedUp: '6000', takenBack: '0', topUpCount: 2, spent: '1000', cashBalance: options.cashBalance ?? '0',
          cashHeld: '0', entryFeesUnsettled: options.entryFees ?? '0',
          cashFromOperator: options.fromOperator ?? '0', prepaymentHeld: options.prepaymentHeld ?? '0',
          aiCreditHeld: options.aiCreditHeld ?? '0' }], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.fee-invoices':
        return json(200, { items: [], offset: 0, limit: 10, total: 0 })
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:fee-invoice-status':
        return json(200, [{ code: 'OPEN', label: 'Open' }, { code: 'PAID', label: 'Paid' }])
      case '/api/queries/qb.sponsor.cash-settings':
        return json(200, { items: [options.cash ?? { targets: 'KUDOS', defaultTarget: 'KUDOS', buyEnabled: false,
          sellEnabled: false }], offset: 0, limit: 1 })
      case '/api/processes/QB_KUDOS_BUY/latest':
      case '/api/processes/QB_KUDOS_SELL/latest':
        return json(options.exchange?.status ?? 200, options.exchange?.body
          ?? { output: { exchangeId: 'x1', amount: 1000, kudosBalance: 6000, cashBalance: 2000 } })
      case '/api/queries/qb.sponsor.topup-limit':
        return options.limit ? json(200, { items: [options.limit], offset: 0, limit: 1 }) : json(404, {})
      case '/api/queries/qb.sponsor.topups':
        return json(200, { items: [
          { topUpId: 't1', amount: '1500', status: 'OPEN', createdAt: '2026-10-14T01:00:00Z', expiresAt: LATER,
            checkoutUrl: CHECKOUT, paidAt: null, refundedAmount: '0' },
          { topUpId: 't0', amount: '6000', status: 'PAID', createdAt: '2026-10-13T01:00:00Z', expiresAt: LATER,
            checkoutUrl: null, paidAt: '2026-10-13T01:01:00Z', refundedAmount: '0' },
          ...(options.moreRows ?? []),
        ], offset: 0, limit: 20, total: 2 + (options.moreRows?.length ?? 0) })
      case '/api/queries/qb.me.consents':
        return json(200, { items: started ? options.consentsAfterStart ?? [] : [], offset: 0, limit: 20 })
      case '/api/processes/QB_TOPUP_START/latest':
        started = true
        return json(options.start?.status ?? 200, options.start?.body
          ?? { output: { topUpId: 't1', status: 'OPENING', jobId: 'j1' } })
      case '/api/processes/QB_TOPUP_RECEIPT_ISSUE/latest':
        return json(options.receipt?.status ?? 200, options.receipt?.body
          ?? { output: { runId: 'r1', documentNo: 't0', issued: true } })
      case '/api/documents/runs/r1/pdf':
        return new Response('%PDF-1.7', { status: 200, headers: { 'Content-Type': 'application/pdf',
          'Content-Disposition': 'attachment; filename="t0.pdf"' } })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbTopUp/entities/t1': {
        const state = states[Math.min(reads++, states.length - 1)]
        return state ? json(200, { id: 't1', version: 1, attributes: state }) : json(404, { detail: 'Not found' })
      }
      default:
        return json(404, {})
    }
  })
  const processCalls = () => posted.filter((p) => p.path.startsWith('/api/processes/'))
  return { posted, processCalls, reads: () => reads }
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
  window.sessionStorage.clear()
  vi.mocked(goToStripe).mockClear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the wallet', () => {
  it('shows what is available, the waiting rewards and the top-ups, all in Kudos', async () => {
    server()
    window.history.replaceState(null, '', '/money/wallet')
    render(<App />)
    // Available is the balance less what disputes hold.
    expect(await screen.findByTestId('wallet-available')).toHaveTextContent('4,000 Kudos')
    expect(screen.getByTestId('wallet-pending')).toHaveTextContent('700 Kudos')
    expect(screen.getByTestId('wallet-figures')).toHaveTextContent('Held for open disputes1,000 Kudos')
    const rows = await screen.findAllByTestId('topup-row')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByTestId('topup-row-status')).toHaveTextContent('Awaiting payment')
    expect(within(rows[0]).getByRole('link', { name: /Continue to payment/ })).toHaveAttribute('href',
      '/money/wallet/topups/t1')
    expect(within(rows[1]).getByRole('link', { name: /Details/ })).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('JPY')
    // The way to every transaction is a button, not a loose text link.
    const all = screen.getByTestId('wallet-transactions')
    expect(all).toHaveAttribute('data-slot', 'button')
    expect(all).toHaveAttribute('href', '/money/transactions')
    // Q80: as cards: the amount as the title, the status a badge, the buttons at the foot.
    await userEvent.click(within(within(screen.getByTestId('wallet-topups-section')).getByTestId('data-table-view'))
      .getByRole('radio', { name: 'Cards' }))
    const cards = await screen.findAllByTestId('topup-row')
    expect(cards[0]).toHaveAttribute('data-slot', 'data-table-card')
    expect(cards[0].querySelector('[data-slot="data-table-card-title"]')).toHaveTextContent('Kudos')
    expect(within(cards[0]).getByTestId('topup-row-status')).toHaveTextContent('Awaiting payment')
    expect(within(cards[0]).getByRole('link', { name: /Continue to payment/ })).toBeInTheDocument()
    window.localStorage.clear()
    // F-F3: the Kudos wallet is a tab of the money area.
    expect(screen.getByRole('link', { name: 'Money' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('page-tab-accounts')).toHaveAttribute('aria-current', 'page')
  })

  it('says the range of a top-up and what a new Sponsor may still top up (Q10b)', async () => {
    server({ limit: { min: '1000', max: '1000000', limited: true, maxTotal: '100000', remaining: '40000',
      until: '2026-11-12T01:01:00Z' } })
    window.history.replaceState(null, '', '/money/wallet')
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByTestId('topup-open'))
    const note = await screen.findByTestId('topup-limit')
    expect(note).toHaveTextContent('Each top-up: 1,000 Kudos to 1,000,000 Kudos.')
    expect(screen.getByTestId('topup-new-sponsor')).toHaveTextContent('100,000 Kudos in all until')
    expect(screen.getByTestId('topup-new-sponsor')).toHaveTextContent('Remaining: 40,000 Kudos.')
  })

  it('says a dollar card is debited in dollars, about how many, and that QuizBuks shows yen (the owner, 2027-01-02)', async () => {
    server({ limit: { min: '1000', max: '1000000', limited: false, maxTotal: null, remaining: null, until: null,
      usdJpy: '150.00' } })
    window.history.replaceState(null, '', '/money/wallet')
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByTestId('topup-open'))
    await screen.findByText(/estimate at ¥150 to the US dollar/)
    expect(screen.getByTestId('topup-charged')).toHaveTextContent(
      'Your card is debited in its own currency (a US dollar card in dollars); your bank converts.')
    expect(screen.getByTestId('topup-yen')).toHaveTextContent('always shown in Japanese yen: ¥1 = 1 Kudos.')
    await user.type(screen.getByTestId('topup-amount'), '10,000')
    expect(screen.getByTestId('topup-charged')).toHaveTextContent('about US$67 on a US dollar card.')
    expect(screen.getByTestId('topup-yen')).toHaveTextContent('¥10,000 = 10,000 Kudos.')
    await user.type(screen.getByTestId('topup-amount'), '0')
    expect(screen.getByTestId('topup-charged')).toHaveTextContent('about US$667 on a US dollar card.')
    expect(screen.getByTestId('topup-yen')).toHaveTextContent('¥100,000 = 100,000 Kudos.')
    await user.clear(screen.getByTestId('topup-amount'))
    await user.type(screen.getByTestId('topup-amount'), '1000')
    expect(screen.getByTestId('topup-charged')).toHaveTextContent('about US$6.67 on a US dollar card.')
    expect(screen.getByTestId('topup-yen')).toHaveTextContent('¥1,000 = 1,000 Kudos.')
  })

  it('still says yen, and estimates nothing, when the platform has no rate', async () => {
    server({ limit: { min: '1000', max: '1000000', limited: false, maxTotal: null, remaining: null, until: null,
      usdJpy: null } })
    window.history.replaceState(null, '', '/money/wallet')
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByTestId('topup-open'))
    await screen.findByTestId('topup-limit')
    await user.type(screen.getByTestId('topup-amount'), '10000')
    expect(screen.getByTestId('topup-yen')).toHaveTextContent('Japanese yen')
    expect(screen.getByTestId('topup-yen')).not.toHaveTextContent('US$')
  })

  it('says nothing of a new Sponsor\'s limit once it no longer applies', async () => {
    server({ limit: { min: '1000', max: '1000000', limited: false, maxTotal: null, remaining: null, until: null } })
    window.history.replaceState(null, '', '/money/wallet')
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByTestId('topup-open'))
    expect(await screen.findByTestId('topup-limit')).toHaveTextContent('Each top-up')
    expect(screen.queryByTestId('topup-new-sponsor')).toBeNull()
  })

  it('starts a top-up, waits for its checkout and goes there once', async () => {
    const { processCalls, reads } = server({ topUps: [topUp('OPENING', { checkoutUrl: null }), topUp('OPEN')] })
    window.history.replaceState(null, '', '/money/wallet')
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByTestId('topup-open'))
    const amount = screen.getByTestId('topup-amount')
    await user.type(amount, '0')
    await user.click(screen.getByTestId('topup-submit'))
    expect(amount).toHaveAccessibleDescription(/greater than 0/)
    expect(processCalls()).toHaveLength(0)
    await user.clear(amount)
    await user.type(amount, '1,500')
    // The poll waits seconds between reads: from here time is advanced, not waited for (no real sleeps under load;
    // not earlier, where the dialog's opening runs on timers of its own).
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await user.click(screen.getByTestId('topup-submit'))
    await waitFor(() => expect(window.location.pathname).toBe('/money/wallet/topups/t1'))
    expect(processCalls()).toHaveLength(1)
    expect(processCalls()[0].body).toEqual({ amount: 1500 })
    expect(processCalls()[0].key).toBeTruthy()
    // Opening first, then open: the page leaves for Stripe's address by itself.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })
    await waitFor(() => expect(goToStripe).toHaveBeenCalledWith(CHECKOUT))
    expect(goToStripe).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('topup-state')).toHaveAttribute('data-state', 'leaving')
    expect(window.sessionStorage.length).toBe(0)
    // Back from Stripe through the browser's page cache: the top-up is read again and the checkout offered, not left
    // for by itself.
    const before = reads()
    const shown = new Event('pageshow')
    Object.defineProperty(shown, 'persisted', { value: true })
    act(() => {
      window.dispatchEvent(shown)
    })
    expect(await screen.findByTestId('topup-pay')).toBeInTheDocument()
    expect(screen.getByTestId('topup-state')).toHaveAttribute('data-state', 'open')
    await waitFor(() => expect(reads()).toBeGreaterThan(before))
    expect(goToStripe).toHaveBeenCalledTimes(1)
  })

  it('forgets the mark of a just-started top-up at once, even when it never opened', async () => {
    window.sessionStorage.setItem('qb.topup.just-started', 't1')
    server({ topUps: [null] })
    window.history.replaceState(null, '', '/money/wallet/topups/t1')
    render(<App />)
    expect(await screen.findByTestId('topup-missing')).toBeInTheDocument()
    expect(window.sessionStorage.getItem('qb.topup.just-started')).toBeNull()
  })

  it('a top-up left while its checkout was opening does not leave by itself when opened again', async () => {
    window.sessionStorage.setItem('qb.topup.just-started', 't1')
    server({ topUps: [topUp('OPENING', { checkoutUrl: null }), topUp('OPEN')] })
    window.history.replaceState(null, '', '/money/wallet/topups/t1')
    const first = render(<App />)
    expect(await screen.findByTestId('topup-state')).toHaveAttribute('data-state', 'opening')
    first.unmount()
    expect(window.sessionStorage.getItem('qb.topup.just-started')).toBeNull()
    // Opened later from the list: the checkout is open, and the page offers it.
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('topup-state')).toHaveAttribute('data-state', 'open'))
    expect(screen.getByTestId('topup-pay')).toBeInTheDocument()
    expect(goToStripe).not.toHaveBeenCalled()
  })

  it('shows the server\'s refusal of an amount next to the field', async () => {
    const { processCalls } = server({ start: { status: 422, body: { status: 422, code: 'QB_TOPUP_AMOUNT_RANGE', detail: 'Refused',
      violations: [{ field: 'amount', ruleCode: 'QB_TOPUP_AMOUNT_RANGE',
        message: 'A top-up is a whole number of Kudos from 1000 to 1000000.' }] } } })
    window.history.replaceState(null, '', '/money/wallet')
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByTestId('topup-open'))
    await user.type(screen.getByTestId('topup-amount'), '10')
    await user.click(screen.getByTestId('topup-submit'))
    expect(await screen.findByText('A top-up is a whole number of Kudos from 1000 to 1000000.')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/money/wallet')
    // Cancel starts the next opening afresh: no amount, no refusal, a new idempotency key.
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByTestId('topup-dialog')).not.toBeInTheDocument())
    await user.click(screen.getByTestId('topup-open'))
    expect(screen.getByTestId('topup-amount')).toHaveValue('')
    expect(screen.queryByText('A top-up is a whole number of Kudos from 1000 to 1000000.')).not.toBeInTheDocument()
    await user.type(screen.getByTestId('topup-amount'), '10')
    await user.click(screen.getByTestId('topup-submit'))
    await waitFor(() => expect(processCalls()).toHaveLength(2))
    expect(processCalls()[1].key).not.toBe(processCalls()[0].key)
  })

  // Staging reset, 2026-12-14: the top-up's limits had no value, and the dialog showed the platform's message with the
  // parameter's name and a time. The server now says QB_TOPUP_UNAVAILABLE; a PARAM_NOT_FOUND that still comes is
  // shown as "not available", never as it is.
  it('says top-ups are not available, never a parameter\'s name or a time', async () => {
    server({ start: { status: 422, body: { status: 422, detail: 'Refused', violations: [
      { field: null, ruleCode: 'PARAM_NOT_FOUND',
        message: 'Business parameter qb.topup.min has no value in effect at 2026-12-14T08:00:00Z' },
      { field: null, ruleCode: 'PARAM_NOT_FOUND',
        message: 'Business parameter qb.topup.max has no value in effect at 2026-12-14T08:00:00Z' }] } } })
    window.history.replaceState(null, '', '/money/wallet')
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByTestId('topup-open'))
    await user.type(screen.getByTestId('topup-amount'), '1000')
    await user.click(screen.getByTestId('topup-submit'))
    const problem = await screen.findByTestId('topup-problem')
    expect(problem).toHaveTextContent('This is not available at the moment. Please try again later or contact us.')
    expect(problem.textContent).not.toMatch(/qb\.topup|has no value|2026-12-14/)
  })
})

describe('the cash account (Q87a)', () => {
  it('stays out of the way while top-ups go to the Kudos wallet only', async () => {
    const { processCalls } = server()
    window.history.replaceState(null, '', '/money/wallet')
    render(<App />)
    expect(await screen.findByTestId('wallet-available')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByTestId('wallet-cash')).toBeNull())
    await userEvent.click(screen.getByTestId('topup-open'))
    await userEvent.type(await screen.findByTestId('topup-amount'), '1500')
    expect(screen.queryByTestId('topup-target')).toBeNull()
    await userEvent.click(screen.getByTestId('topup-submit'))
    await waitFor(() => expect(processCalls()).toHaveLength(1))
    // No target sent: the server's default (as before Q87a).
    expect(processCalls()[0].body).toEqual({ amount: 1500 })
  })

  it('tops up into the cash account when chosen and turns cash into Kudos', async () => {
    const { processCalls } = server({ cashBalance: '3000', cash: { targets: 'KUDOS,CASH', defaultTarget: 'KUDOS',
      buyEnabled: true, sellEnabled: false },
    moreRows: [{ topUpId: 't2', amount: '3000', status: 'PAID', createdAt: '2026-10-12T01:00:00Z',
      expiresAt: LATER, checkoutUrl: null, paidAt: '2026-10-12T01:01:00Z', refundedAmount: '0', target: 'CASH' }] })
    window.history.replaceState(null, '', '/money/wallet')
    render(<App />)
    const rows = await screen.findAllByTestId('topup-row')
    expect(within(rows[2]).getByTestId('topup-row-cash')).toHaveTextContent('Cash account')
    // F-F3: the cash account is the money area's platform fee account.
    expect(screen.queryByTestId('wallet-cash')).toBeNull()
    // Q119f: the accounts' detail pages have no view row; the fee account's is its own address under the accounts.
    act(() => navigate('/money/account'))
    const cash = await screen.findByTestId('wallet-cash')
    expect(within(cash).getByTestId('wallet-cash-balance')).toHaveTextContent('3,000 Kudos')
    expect(screen.queryByTestId('cash-sell')).toBeNull()
    await expectAccessible()

    await userEvent.type(within(cash).getByTestId('cash-buy-amount'), '1000')
    await userEvent.click(within(cash).getByTestId('cash-buy-submit'))
    await waitFor(() => expect(processCalls().find((c) => c.path.includes('QB_KUDOS_BUY'))?.body)
      .toEqual({ amount: 1000 }))
    expect(processCalls().find((c) => c.path.includes('QB_KUDOS_BUY'))?.key).toBeTruthy()

    // Topping up from the platform fee account starts with the cash account chosen.
    await userEvent.click(screen.getByTestId('fee-account-topup'))
    expect(await screen.findByTestId('topup-target-CASH')).toHaveAttribute('data-state', 'checked')
    await userEvent.type(screen.getByTestId('topup-amount'), '2000')
    await userEvent.click(screen.getByTestId('topup-submit'))
    await waitFor(() => expect(processCalls().find((c) => c.path.includes('QB_TOPUP_START'))?.body)
      .toEqual({ amount: 2000, target: 'CASH' }))
  })

  it('shows the entry fees waiting for the daily settlement (Q88b)', async () => {
    server({ cashBalance: '500', entryFees: '90', cash: { targets: 'CASH', defaultTarget: 'CASH', buyEnabled: true,
      sellEnabled: false } })
    window.history.replaceState(null, '', '/money/account')
    render(<App />)
    expect(await screen.findByTestId('wallet-entry-fees')).toHaveTextContent('90 Kudos (settled daily)')
  })

  it('shows the cash the operator moved here and never buys Kudos with it (F-M4)', async () => {
    server({ cashBalance: '3500', fromOperator: '3000', cash: { targets: 'CASH', defaultTarget: 'CASH',
      buyEnabled: true, sellEnabled: false } })
    window.history.replaceState(null, '', '/money/account')
    render(<App />)
    expect(await screen.findByTestId('wallet-cash-from-operator')).toHaveTextContent('3,000 Kudos')
    expect(screen.getByTestId('wallet-cash-from-operator')).toHaveTextContent('cannot be turned into Kudos')
    // Only the 500 of its own can buy Kudos.
    expect(await screen.findByTestId('cash-buy')).toHaveTextContent('500 Kudos')
  })

  it('shows what the prepayments of the publications hold, only while it is more than 0 (F-M5)', async () => {
    server({ cashBalance: '500', prepaymentHeld: '1650' })
    window.history.replaceState(null, '', '/money/account')
    render(<App />)
    expect(await screen.findByTestId('fee-account-prepayment-held')).toHaveTextContent('1,650 Kudos')
    expect(screen.getByTestId('wallet-fee-account')).toHaveTextContent('Held in prepayments')
  })

  it('shows the AI credit apart from the publications\' prepayments (F-M9b)', async () => {
    server({ cashBalance: '500', prepaymentHeld: '1650', aiCreditHeld: '3000' })
    window.history.replaceState(null, '', '/money/account')
    render(<App />)
    expect(await screen.findByTestId('fee-account-ai-credit')).toHaveTextContent('3,000 Kudos')
    expect(screen.getByTestId('fee-account-prepayment-held')).toHaveTextContent('1,650 Kudos')
    expect(screen.getByTestId('wallet-fee-account')).toHaveTextContent('AI credit')
  })

  it('shows no held row while the prepayments hold nothing (F-M5)', async () => {
    server({ cashBalance: '500' })
    window.history.replaceState(null, '', '/money/account')
    render(<App />)
    expect(await screen.findByTestId('fee-account-cash')).toBeInTheDocument()
    expect(screen.queryByTestId('fee-account-prepayment-held')).toBeNull()
    expect(screen.queryByTestId('fee-account-ai-credit')).toBeNull()
  })

  it('shows the server\'s refusal of an exchange', async () => {
    server({ cashBalance: '500', cash: { targets: 'CASH', defaultTarget: 'CASH', buyEnabled: true,
      sellEnabled: true }, exchange: { status: 422, body: { detail: 'Refused', violations: [{ field: 'amount',
      ruleCode: 'QB_KUDOS_EXCHANGE_FUNDS', message: 'Not enough is available: 500.' }] } } })
    window.history.replaceState(null, '', '/money/account')
    render(<App />)
    const sell = await screen.findByTestId('cash-sell')
    await userEvent.type(within(sell).getByTestId('cash-sell-amount'), '9000')
    await userEvent.click(within(sell).getByTestId('cash-sell-submit'))
    expect(await within(sell).findByText('Not enough is available: 500.')).toBeInTheDocument()
  })
})

describe('the terms', () => {
  it('refused a top-up until a new version is accepted, the console asks for it at once (Q7b review M3)', async () => {
    const terms = { kind: 'TERMS_SPONSOR', versionId: 'v2', versionNo: 2, title: { en: 'Sponsor terms' },
      changeSummary: { en: 'Fees are clearer.' }, requiresConsent: true, effectiveAt: '2026-10-14T00:00:00Z',
      toAccept: 2, accepted: 1, mustAccept: true }
    const { posted } = server({ consentsAfterStart: [terms], start: { status: 422, body: { status: 422,
      code: 'QB_CONSENT_REQUIRED', detail: 'Refused', violations: [{ field: null, ruleCode: 'QB_CONSENT_REQUIRED',
        message: 'Accept version 2 of TERMS_SPONSOR first.' }] } } })
    window.history.replaceState(null, '', '/money/wallet')
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByTestId('topup-open'))
    await user.type(screen.getByTestId('topup-amount'), '1500')
    await user.click(screen.getByTestId('topup-submit'))
    expect(await screen.findByTestId('consent-gate')).toHaveTextContent('Fees are clearer.')
    expect(posted.filter((p) => p.path === '/api/queries/qb.me.consents').length).toBeGreaterThan(1)
  })
})

describe('the receipts', () => {
  it('offers the receipt of a paid top-up only, issued in the Sponsor\'s language and downloaded as kept', async () => {
    const { processCalls } = server()
    URL.createObjectURL = vi.fn(() => 'blob:receipt')
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    window.history.replaceState(null, '', '/money/wallet')
    const user = userEvent.setup()
    render(<App />)
    const rows = await screen.findAllByTestId('topup-row')
    expect(within(rows[0]).queryByTestId('topup-row-receipt')).not.toBeInTheDocument()
    await user.click(within(rows[1]).getByTestId('topup-row-receipt'))
    await waitFor(() => expect(click).toHaveBeenCalled())
    expect(processCalls()).toHaveLength(1)
    expect(processCalls()[0]).toMatchObject({ path: '/api/processes/QB_TOPUP_RECEIPT_ISSUE/latest',
      body: { topUpId: 't0', language: 'en' } })
    expect(click.mock.contexts[0]).toHaveProperty('download', 't0.pdf')
    expect(screen.queryByTestId('topup-receipt-problem')).not.toBeInTheDocument()
  })

  it('marks a manual credit (Q18b), with a receipt for money received and none for Kudos granted', async () => {
    server({ moreRows: [
      { topUpId: 'm1', amount: '3000', status: 'PAID', createdAt: '2026-10-12T01:00:00Z', expiresAt: null,
        checkoutUrl: null, paidAt: '2026-10-12T01:01:00Z', refundedAmount: '0', method: 'MANUAL',
        transferCode: '1000077', manualKind: 'PAID_OUTSIDE' },
      { topUpId: 'm2', amount: '500', status: 'PAID', createdAt: '2026-10-11T01:00:00Z', expiresAt: null,
        checkoutUrl: null, paidAt: '2026-10-11T01:01:00Z', refundedAmount: '0', method: 'MANUAL',
        transferCode: '1000078', manualKind: 'GRANT' },
    ] })
    window.history.replaceState(null, '', '/money/wallet')
    render(<App />)
    const rows = await screen.findAllByTestId('topup-row')
    expect(rows).toHaveLength(4)
    expect(within(rows[2]).getByTestId('topup-row-manual')).toHaveTextContent('Paid outside the system · 1000077')
    expect(within(rows[2]).getByTestId('topup-row-receipt')).toBeInTheDocument()
    expect(within(rows[3]).getByTestId('topup-row-manual')).toHaveTextContent('Granted by QuizBuks · 1000078')
    expect(within(rows[3]).queryByTestId('topup-row-receipt')).not.toBeInTheDocument()
  })

  it('shows the server\'s refusal', async () => {
    server({ receipt: { status: 422, body: { status: 422, detail: 'Refused', violations: [{
      ruleCode: 'QB_RECEIPT_NO_ISSUER', message: 'Receipts cannot be issued yet.' }] } } })
    window.history.replaceState(null, '', '/money/wallet')
    const user = userEvent.setup()
    render(<App />)
    const rows = await screen.findAllByTestId('topup-row')
    await user.click(within(rows[1]).getByTestId('topup-row-receipt'))
    expect(await screen.findByTestId('topup-receipt-problem')).toHaveTextContent('Receipts cannot be issued yet.')
  })

  it('issues receipts in the application\'s languages only', async () => {
    const { receiptLanguage } = await import('./api')
    expect(receiptLanguage('ja')).toBe('ja')
    expect(receiptLanguage('zh-CN')).toBe('zh')
    expect(receiptLanguage('fr')).toBe('en')
    expect(receiptLanguage(undefined)).toBe('en')
  })
})

describe('a top-up\'s page', () => {
  it('never follows an address that is not Stripe\'s', async () => {
    window.sessionStorage.setItem('qb.topup.just-started', 't1')
    server({ topUps: [topUp('OPEN', { checkoutUrl: 'javascript:alert(1)' })] })
    window.history.replaceState(null, '', '/money/wallet/topups/t1')
    render(<App />)
    expect(await screen.findByTestId('topup-state')).toHaveAttribute('data-state', 'unsafe')
    expect(goToStripe).not.toHaveBeenCalled()
    expect(screen.queryByTestId('topup-pay')).not.toBeInTheDocument()
  })

  it('opened again, offers the checkout instead of leaving by itself', async () => {
    server({ topUps: [topUp('OPEN')] })
    window.history.replaceState(null, '', '/money/wallet/topups/t1')
    const user = userEvent.setup()
    render(<App />)
    expect(await screen.findByTestId('topup-state')).toHaveAttribute('data-state', 'open')
    expect(screen.getByTestId('topup-amount')).toHaveTextContent('1,500 Kudos')
    expect(goToStripe).not.toHaveBeenCalled()
    await user.click(screen.getByTestId('topup-pay'))
    expect(goToStripe).toHaveBeenCalledWith(CHECKOUT)
  })

  it('back from paying, waits for the server\'s record and starts nothing', async () => {
    // The polls wait seconds between reads: time is advanced, not waited for (no real sleeps under load).
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { processCalls } = server({ topUps: [topUp('OPEN'), topUp('OPEN'), topUp('PAID')] })
    window.history.replaceState(null, '', '/money/wallet/topups/t1?checkout=paid')
    render(<App />)
    const state = await screen.findByTestId('topup-state')
    expect(state).toHaveAttribute('data-state', 'confirming')
    // The browser's return is no proof of payment: no button to pay again, nothing posted.
    expect(screen.queryByTestId('topup-pay')).not.toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })
    await waitFor(() => expect(state).toHaveAttribute('data-state', 'paid'))
    expect(state).toHaveTextContent('1,500 Kudos were added')
    expect(processCalls()).toHaveLength(0)
    expect(goToStripe).not.toHaveBeenCalled()
  })

  it('stops asking after a while and says the wallet will update', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { reads } = server({ topUps: [topUp('OPEN')] })
    window.history.replaceState(null, '', '/money/wallet/topups/t1?checkout=paid')
    render(<App />)
    const state = await screen.findByTestId('topup-state')
    expect(state).toHaveAttribute('data-state', 'confirming')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(95_000)
    })
    await waitFor(() => expect(state).toHaveAttribute('data-state', 'confirming-late'))
    expect(state).toHaveTextContent('updated shortly')
    const count = reads()
    expect(count).toBeLessThan(25)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(reads()).toBe(count)
    expect(screen.getByTestId('topup-check')).toBeInTheDocument()
  })

  it('back after cancelling, offers the checkout until it expires', async () => {
    server({ topUps: [topUp('OPEN')] })
    window.history.replaceState(null, '', '/money/wallet/topups/t1?checkout=cancelled')
    render(<App />)
    expect(await screen.findByTestId('topup-state')).toHaveAttribute('data-state', 'cancelled')
    expect(screen.getByTestId('topup-pay')).toBeInTheDocument()
    expect(goToStripe).not.toHaveBeenCalled()
  })

  it('says an expired top-up charged nothing', async () => {
    server({ topUps: [topUp('EXPIRED')] })
    window.history.replaceState(null, '', '/money/wallet/topups/t1?checkout=cancelled')
    render(<App />)
    expect(await screen.findByTestId('topup-state')).toHaveAttribute('data-state', 'expired')
    expect(screen.queryByTestId('topup-pay')).not.toBeInTheDocument()
  })

  it('does not show another Sponsor\'s top-up', async () => {
    server({ topUps: [null] })
    window.history.replaceState(null, '', '/money/wallet/topups/t1')
    render(<App />)
    expect(await screen.findByTestId('topup-missing')).toBeInTheDocument()
  })
})
