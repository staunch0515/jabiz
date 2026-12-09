import { configureClient, i18n, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { bankLine, netOf, payoutTarget, smallestWithdrawal, usableFrom, yen, type BankSettings } from './api'

/*
 * P1, the payout to a bank account in the boards' Chinese: ⑰ Payout (v226), ⑰b Bank, ⑰c BankEdit, ⑰d BankCooling
 * (v199) and ⑰e PayoutDone (v226). Their words, their order, their states and where each part leads.
 */

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device' }

/** The account of the boards: the number as the server masks seven digits (all of it). */
const ACCOUNT = { bankCode: '0009', bankName: '三井住友银行', branchCode: '123', branchName: '新宿',
  accountType: 'ORDINARY', accountNumber: '****567', accountHolder: 'タナカ タロウ',
  changedAt: '2026-01-01T00:00:00Z' }

/** The settings of the boards: a fee of 10 Kudos, the smallest payout 50. */
const SETTINGS = { enabled: true, fee: '10', minimum: '50', cooldownHours: '72' }

interface Server {
  /** The row of `qb.app.bank-account`. */
  bank?: Record<string, unknown>
  /** What can be paid out (`available`, nothing held). */
  available?: number
  /** Answers of the processes, by name. */
  answers?: Record<string, { status: number; body: unknown }>
}

/** The server as the payout pages see it, for a verified taker in Japan. Records the processes run. */
function server(options: Server = {}) {
  const posted: { path: string; body: Record<string, unknown>; key: string | null }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body, key: request.headers.get('Idempotency-Key') })
    const process = /^\/api\/processes\/([A-Z_]+)\/latest$/.exec(path)?.[1]
    if (process) {
      const answer = options.answers?.[process] ?? { status: 200, body: { output: {} } }
      return json(answer.status, answer.body)
    }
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
      case '/api/queries/qb.app.wallet': {
        const available = String(options.available ?? 70)
        return json(200, { items: [{ available, totalEarned: available, pendingCount: 0, pendingAmount: '0',
          inTransfer: '0', held: '0', heldOpen: '0', heldUntil: null, usable: true }], offset: 0, limit: 1 })
      }
      case '/api/queries/qb.app.bank-account':
        return json(200, { items: [options.bank ?? { ...SETTINGS, payoutMethod: 'BANK', ...ACCOUNT }], offset: 0,
          limit: 1 })
      case '/api/queries/qb.app.payout-account':
        return json(200, { items: [], offset: 0, limit: 1 })
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      default:
        return json(200, { items: [], offset: 0, limit: 20 })
    }
  })
  const processCalls = () => posted.filter((p) => p.path.startsWith('/api/processes/'))
  return { processCalls }
}

function open(path: string) {
  window.history.replaceState(null, '', path)
  return render(<App />)
}

/** The texts of the rows of a list, each its cells joined by " | ". */
const rowTexts = (rows: HTMLElement[]) =>
  rows.map((row) => Array.from(row.children).map((cell) => cell.textContent?.replace(/\s+/g, ' ').trim())
    .filter(Boolean).join(' | '))

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(async () => {
  session.clear()
  session.store('access', 'refresh')
  await i18n.changeLanguage('zh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  await i18n.changeLanguage('en')
})

describe('the payout helpers', () => {
  const settings: BankSettings = { enabled: true, fee: 10, minimum: 50, cooldownHours: 72, method: 'BANK',
    account: { ...ACCOUNT, accountType: 'ORDINARY' } }

  it('counts the cooling-off period from the last change, and the fee from the amount', () => {
    expect(usableFrom(settings)?.toISOString()).toBe('2026-01-04T00:00:00.000Z')
    expect(usableFrom({ ...settings, account: null })).toBeNull()
    expect(netOf(70, 10)).toBe(60)
    expect(netOf(5, 10)).toBe(0)
    expect(yen(60)).toBe('¥60')
    expect(yen(1234)).toBe('¥1,234')
  })

  it('takes the smallest payout from the threshold, and above the fee', () => {
    expect(smallestWithdrawal(settings)).toBe(50)
    expect(smallestWithdrawal({ ...settings, fee: 80 })).toBe(81)
    expect(smallestWithdrawal({ ...settings, minimum: null })).toBe(11)
  })

  it('names the bank as ⑰b does, and knows where a payout goes', () => {
    expect(bankLine(settings.account!)).toBe('三井住友银行 新宿')
    expect(payoutTarget(settings)).toBe('amount')
    expect(payoutTarget({ ...settings, method: 'STRIPE' })).toBe('method')
    expect(payoutTarget({ ...settings, account: null })).toBe('method')
    expect(payoutTarget({ ...settings, enabled: false })).toBe('stripe')
  })
})

describe('⑰b 收款方式', () => {
  it('is the board word for word: the two ways, bank first and chosen, the account, the change and the note', async () => {
    server()
    open('/wallet/bank')
    const page = await screen.findByTestId('bank')
    await screen.findByTestId('bank-account-saved')
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('收款方式')
    expect(within(page).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['怎么拿到钱', '银行账户'])
    const ways = within(screen.getByTestId('bank-method')).getAllByRole('radio')
    expect(ways.map((way) => way.textContent)).toEqual([
      '转到银行账户每次自己申请，有人审核后打款，一般几个工作日到账。',
      '通过 Stripe开通后每天自动转出，不用每次申请。',
    ])
    expect(ways.map((way) => way.getAttribute('aria-checked'))).toEqual(['true', 'false'])
    expect(rowTexts(screen.getAllByTestId(/^bank-row-/))).toEqual([
      '银行 | 三井住友银行 新宿', '账户 | 普通 ****567', '户名 | タナカ タロウ'])
    const change = screen.getByTestId('bank-account-edit')
    expect(change).toHaveTextContent(/^换一个账户$/)
    expect(change).toHaveAttribute('href', '/wallet/bank/edit')
    expect(page).toHaveTextContent('只能转到日本的银行账户。账户名要和银行登记的一样。')
    // No bar with a way back, no "提现" anywhere.
    expect(screen.queryByTestId('header-back')).toBeNull()
    expect(page.textContent).not.toMatch(/提现|‹|×/)
    await expectAccessible()
  })

  it('opens Stripe\'s page when the taker chooses Stripe', async () => {
    const { processCalls } = server()
    const user = userEvent.setup()
    open('/wallet/bank')
    await user.click(await screen.findByTestId('bank-method-STRIPE'))
    await waitFor(() => expect(window.location.pathname).toBe('/wallet/payout'))
    expect(processCalls().at(-1)).toMatchObject({ path: '/api/processes/QB_PAYOUT_METHOD_SET/latest',
      body: { method: 'STRIPE' } })
  })

  it('makes the bank the way when it is chosen with an account', async () => {
    const { processCalls } = server({ bank: { ...SETTINGS, payoutMethod: 'STRIPE', ...ACCOUNT } })
    const user = userEvent.setup()
    open('/wallet/bank')
    await user.click(await screen.findByTestId('bank-method-BANK'))
    await waitFor(() => expect(processCalls().at(-1)).toMatchObject({
      path: '/api/processes/QB_PAYOUT_METHOD_SET/latest', body: { method: 'BANK' } }))
  })

  it('without an account, choosing the bank opens the account first', async () => {
    const { processCalls } = server({ bank: { ...SETTINGS, payoutMethod: null } })
    const user = userEvent.setup()
    open('/wallet/bank')
    expect(await screen.findByTestId('bank-account-edit')).toHaveTextContent('添加银行账户')
    expect(screen.queryByTestId('bank-account-saved')).toBeNull()
    await user.click(screen.getByTestId('bank-method-BANK'))
    await waitFor(() => expect(window.location.pathname).toBe('/wallet/bank/edit'))
    expect(processCalls()).toEqual([])
  })

  it('says when payouts to a bank are off', async () => {
    server({ bank: { enabled: false, fee: '0', minimum: '50', cooldownHours: '72' } })
    open('/wallet/bank')
    expect(await screen.findByTestId('bank-off')).toHaveTextContent('转到银行账户暂未开放。')
    expect(screen.queryByTestId('bank-method')).toBeNull()
  })
})

describe('⑰d 换了账户之后', () => {
  it('says from which day, in words, with the "not you" line; nothing to choose or change meanwhile', async () => {
    const changedAt = new Date(Date.now() - 3_600_000)
    server({ bank: { ...SETTINGS, payoutMethod: 'BANK', ...ACCOUNT, changedAt: changedAt.toISOString() } })
    open('/wallet/bank')
    const status = await screen.findByTestId('bank-cooling')
    const day = new Intl.DateTimeFormat('zh', { month: 'long', day: 'numeric' })
      .format(new Date(changedAt.getTime() + 72 * 3_600_000))
    expect(status).toHaveTextContent(`账户已换。${day}起可以转到这个账户。我们已经发邮件告诉你。`)
    expect(within(status).getByText(day).tagName).toBe('B')
    expect(status).toHaveAttribute('role', 'status')
    expect(rowTexts(screen.getAllByTestId(/^bank-row-/))).toEqual([
      '银行 | 三井住友银行 新宿', '账户 | 普通 ****567', '户名 | タナカ タロウ'])
    expect(screen.getByTestId('bank-not-you')).toHaveTextContent('不是你换的？马上到「登录与安全」看最近的登录，并联系帮助。')
    expect(screen.queryByTestId('bank-method')).toBeNull()
    expect(screen.queryByTestId('bank-account-edit')).toBeNull()
    expect(screen.getByTestId('bank').textContent).not.toMatch(/\d{1,2}\/\d{1,2}\/\d{4}|AM|PM/)
    await expectAccessible()
  })
})

describe('⑰c 换银行账户', () => {
  it('is the board word for word, with the branch code a Japanese transfer needs', async () => {
    server()
    open('/wallet/bank/edit')
    await screen.findByTestId('bank-bankCode')
    const page = screen.getByTestId('bank-edit')
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('换银行账户')
    expect(screen.getByTestId('bank-edit-intro')).toHaveTextContent(
      '按存折或银行 App 上的写。换了以后，要等一段时间才能转到新账户，我们会发邮件告诉你。')
    const labels = Array.from(page.querySelectorAll('label > span.font-bold, #bank-edit-type')).map((l) => l.textContent)
    expect(labels).toEqual(['银行代码', '银行名', '支店代码', '支店名', '账户类型', '账号', '户名'])
    const hints = Array.from(page.querySelectorAll('[id$="-hint"]')).map((h) => h.textContent)
    expect(hints).toEqual(['4 位数字', '银行自己的叫法', '3 位数字', '银行的叫法', '最多 7 位数字', '片假名，和银行显示的完全一样'])
    expect(within(screen.getByTestId('bank-accountType')).getAllByRole('radio').map((r) => r.textContent))
      .toEqual(['普通', '当座', '储蓄'])
    expect(screen.getByTestId('bank-account-save')).toHaveTextContent(/^保存$/)
    // What was saved is filled in, but the number (masked by the server) is typed again.
    expect(screen.getByTestId('bank-bankName')).toHaveValue('三井住友银行')
    expect(screen.getByTestId('bank-bankAccountNumber')).toHaveValue('')
    expect(screen.queryByTestId('header-back')).toBeNull()
    await expectAccessible()
  })

  it('saves the first account, makes the bank the way, and goes back to how the taker is paid', async () => {
    const { processCalls } = server({
      bank: { ...SETTINGS, payoutMethod: null },
      answers: { QB_BANK_ACCOUNT_SAVE: { status: 200, body: { output: { bankAccountId: 'b1', saved: true,
        reason: null, usableFrom: '2026-12-11T00:00:00Z' } } } },
    })
    const user = userEvent.setup()
    open('/wallet/bank/edit')
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('添加银行账户')
    await user.type(screen.getByTestId('bank-bankCode'), '0009')
    await user.type(screen.getByTestId('bank-bankName'), '三井住友银行')
    await user.type(screen.getByTestId('bank-branchCode'), '123')
    await user.type(screen.getByTestId('bank-branchName'), '新宿')
    await user.click(within(screen.getByTestId('bank-accountType')).getByRole('radio', { name: '当座' }))
    await user.type(screen.getByTestId('bank-bankAccountNumber'), '1234567')
    await user.type(screen.getByTestId('bank-accountHolder'), 'タナカ タロウ')
    await user.click(screen.getByTestId('bank-account-save'))
    await waitFor(() => expect(window.location.pathname).toBe('/wallet/bank'))
    expect(processCalls().map((call) => call.path)).toEqual(['/api/processes/QB_BANK_ACCOUNT_SAVE/latest',
      '/api/processes/QB_PAYOUT_METHOD_SET/latest'])
    expect(processCalls()[0].body).toMatchObject({ bankCode: '0009', branchCode: '123', accountType: 'CURRENT',
      bankAccountNumber: '1234567', accountHolder: 'タナカ タロウ' })
    expect(processCalls()[1].body).toEqual({ method: 'BANK' })
  })

  it('says when the account is another user\'s, and stays', async () => {
    server({ answers: { QB_BANK_ACCOUNT_SAVE: { status: 200, body: { output: { bankAccountId: null, saved: false,
      reason: 'QB_BANK_ACCOUNT_IN_USE', usableFrom: null } } } } })
    const user = userEvent.setup()
    open('/wallet/bank/edit')
    await user.type(await screen.findByTestId('bank-bankAccountNumber'), '7654321')
    await user.click(screen.getByTestId('bank-account-save'))
    expect(await screen.findByTestId('bank-in-use')).toHaveTextContent('这个银行账户已经有别的用户登记了。')
    expect(window.location.pathname).toBe('/wallet/bank/edit')
  })
})

describe('⑰ 转到银行账户 and ⑰e', () => {
  it('is ⑰ word for word: the amount, what can go, the rows, the note and the button', async () => {
    server()
    open('/wallet/transfer')
    const page = await screen.findByTestId('transfer')
    const amount = await screen.findByTestId('transfer-amount')
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('转到银行账户')
    expect(screen.getByLabelText('转出多少平台支付学分')).toBe(amount)
    expect(amount).toHaveValue('70')
    expect(screen.getByTestId('transfer-limits')).toHaveTextContent(/^可转出 70 学分 · 每次至少 50$/)
    expect(screen.getByTestId('transfer-all')).toHaveTextContent(/^全部转出$/)
    expect(rowTexts([screen.getByTestId('transfer-to'), screen.getByTestId('transfer-receive'),
      screen.getByTestId('transfer-fee'), screen.getByTestId('transfer-time')])).toEqual([
      '转到 | 三井住友银行 新宿', '到账 | ¥60', '手续费 | 10 学分（每笔）', '时间 | 人工审核后打款，1–3 个工作日到账'])
    expect(screen.getByTestId('transfer-to')).toHaveAttribute('href', '/wallet/bank')
    expect(screen.getByTestId('transfer-note')).toHaveTextContent('1 学分 = ¥1 · 只有平台支付的学分能转出 · 转出后不能撤回')
    expect(screen.getByTestId('transfer-submit')).toHaveTextContent(/^转出 70 学分$/)
    expect(screen.getByTestId('transfer-submit')).toBeEnabled()
    expect(screen.queryByTestId('header-back')).toBeNull()
    expect(page.textContent).not.toMatch(/提现|‹|×/)
    await expectAccessible()
  })

  it('follows the amount typed, all with one tap, and keeps the button off outside the range', async () => {
    server()
    const user = userEvent.setup()
    open('/wallet/transfer')
    const amount = await screen.findByTestId('transfer-amount')
    await user.clear(amount)
    await user.type(amount, '60')
    expect(screen.getByTestId('transfer-net')).toHaveTextContent('¥50')
    expect(screen.getByTestId('transfer-submit')).toHaveTextContent('转出 60 学分')
    await user.clear(amount)
    await user.type(amount, '40')
    expect(screen.getByTestId('transfer-submit')).toBeDisabled()
    await user.clear(amount)
    await user.type(amount, '71')
    expect(screen.getByTestId('transfer-submit')).toBeDisabled()
    await user.click(screen.getByTestId('transfer-all'))
    expect(amount).toHaveValue('70')
    expect(screen.getByTestId('transfer-submit')).toBeEnabled()
  })

  it('asks for the payout once, then is ⑰e word for word', async () => {
    const { processCalls } = server({ answers: { QB_WITHDRAWAL_REQUEST: { status: 200, body: { output: {
      transferId: 't1', status: 'REVIEW', reason: null, approvalRequestId: 'r1' } } } } })
    const user = userEvent.setup()
    open('/wallet/transfer')
    await user.click(await screen.findByTestId('transfer-submit'))
    const done = await screen.findByTestId('transfer-done')
    expect(within(done).getByRole('heading', { level: 1 })).toHaveTextContent('已申请转出 70 学分')
    expect(screen.getByTestId('transfer-done-line')).toHaveTextContent('到账 ¥60 · 三井住友银行 新宿')
    expect(done).toHaveTextContent('有人审核后打款，一般 1–3 个工作日到账。进度在「学分」的记录里。')
    expect(screen.getByTestId('transfer-done-back')).toHaveTextContent(/^回到学分$/)
    expect(screen.getByTestId('transfer-done-back')).toHaveAttribute('href', '/wallet')
    const calls = processCalls().filter((call) => call.path === '/api/processes/QB_WITHDRAWAL_REQUEST/latest')
    expect(calls).toHaveLength(1)
    expect(calls[0].body).toEqual({ amount: 70 })
    expect(calls[0].key).toBeTruthy()
    await expectAccessible()
  })

  it('tells a refusal in words, never the server\'s code', async () => {
    const changedAt = new Date(Date.now() - 3_600_000)
    server({
      bank: { ...SETTINGS, payoutMethod: 'BANK', ...ACCOUNT, changedAt: changedAt.toISOString() },
      answers: { QB_WITHDRAWAL_REQUEST: { status: 422, body: { status: 422, title: 'Rejected', violations: [{
        field: null, ruleCode: 'QB_WITHDRAWAL_UNAVAILABLE', message: '现在不能申请提现（COOLDOWN）。',
        params: { reason: 'COOLDOWN', until: '2026-12-11 09:36' } }] } } },
    })
    const user = userEvent.setup()
    open('/wallet/transfer')
    await user.click(await screen.findByTestId('transfer-submit'))
    const problem = await screen.findByTestId('transfer-problem')
    const day = new Intl.DateTimeFormat('zh', { month: 'long', day: 'numeric' })
      .format(new Date(changedAt.getTime() + 72 * 3_600_000))
    expect(problem).toHaveTextContent(`银行账户刚换过，${day} 起可以转到这个账户。`)
    expect(problem.textContent).not.toMatch(/COOLDOWN|提现/)
  })

  it('below the smallest payout, keeps the page and the button off', async () => {
    server({ available: 30 })
    open('/wallet/transfer')
    expect(await screen.findByTestId('transfer-limits')).toHaveTextContent('可转出 30 学分 · 每次至少 50')
    expect(screen.getByTestId('transfer')).toHaveAttribute('data-state', 'below-minimum')
    expect(screen.getByTestId('transfer-submit')).toBeDisabled()
  })

  it('leads to how the taker is paid when not paid by bank, and to Stripe when only Stripe pays', async () => {
    server({ bank: { ...SETTINGS, payoutMethod: 'STRIPE', ...ACCOUNT } })
    open('/wallet/transfer')
    await waitFor(() => expect(window.location.pathname).toBe('/wallet/bank'))
    vi.restoreAllMocks()
    server({ bank: { enabled: false, fee: '0', minimum: '50', cooldownHours: '72' } })
    open('/wallet/transfer')
    await waitFor(() => expect(window.location.pathname).toBe('/wallet/payout'))
  })
})
