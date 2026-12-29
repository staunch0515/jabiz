import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import { SPONSOR } from '../../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../../qb/messageKeys'
import { prizesMessages } from './messages'
import { tipItems, tipText } from '../../test/infoTips'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }

/** Today at a time of the device (the board's day). */
const today = (hour: number, minute = 0) => {
  const day = new Date()
  day.setHours(hour, minute, 0, 0)
  return day.toISOString()
}
const FUTURE = '2099-01-01T00:00:00Z'
const PAST = '2000-01-01T00:00:00Z'

const store = (id: string, takerName: string, score: number, minute: number, deadline = FUTURE) => ({
  itemId: id, kind: 'STORE', status: 'CLAIMED', takerName, description: '古树普洱试饮装', amount: '500',
  publicationId: 'p1', publicationName: '一片叶子背后的山 · 第 3 期', score, passed: true,
  requestedAt: today(13, minute), deadline, disputed: false, disputeNote: null })

/** Board S15–17: three in-store claims. */
const BOARD_QUEUE = [store('r1', '林小满', 45, 52), store('r2', '王一', 40, 58), store('r3', 'Aki T.', 50, 1)]
BOARD_QUEUE[2].requestedAt = today(14, 1)

const CASH = { itemId: 'k1', kind: 'CASH', status: 'DUE', takerName: '陈晨', description: null, amount: '3000',
  publicationId: 'p2', publicationName: '茶山知识周', score: 8, passed: true, requestedAt: today(9),
  deadline: FUTURE, disputed: false, disputeNote: null }
const DISPUTED_CASH = { ...CASH, itemId: 'k2', status: 'DISPUTED', disputed: true, disputeNote: '没有收到' }
const DIGITAL = { itemId: 'g1', kind: 'DIGITAL', status: 'DUE', delivery: 'POOL', takerName: '佐藤', description: '会员月卡',
  amount: '1000', publicationId: 'p3', publicationName: '茶的历史', score: 9, passed: true, requestedAt: today(8),
  deadline: FUTURE, disputed: false, disputeNote: null }
const DISPUTED_DIGITAL = { ...DIGITAL, itemId: 'g2', status: 'DISPUTED', disputed: true, disputeNote: '码不能用' }

const BOARD_DONE = [
  { itemId: 'd1', kind: 'STORE', how: 'SCANNED', handlerName: null, takerName: '小林', description: '古树普洱试饮装',
    amount: '500', publicationId: 'p1', publicationName: '一片叶子背后的山', doneAt: today(13, 40) },
  { itemId: 'd2', kind: 'STORE', how: 'STAFF', handlerName: '小周', takerName: '陈晨', description: '古树普洱试饮装',
    amount: '500', publicationId: 'p1', publicationName: '一片叶子背后的山', doneAt: today(12, 15) },
  { itemId: 'd3', kind: 'STORE', how: 'SCANNED', handlerName: null, takerName: '佐藤', description: '品鉴礼盒',
    amount: '500', publicationId: 'p1', publicationName: '一片叶子背后的山', doneAt: today(11, 2) },
]

interface Options {
  queue?: Record<string, unknown>[]
  counts?: Record<string, number>
  done?: Record<string, unknown>[]
  doneTotal?: number
  staff?: Record<string, unknown>[]
  hang?: boolean
  /** Q89b-1: the Sponsor provides other Sponsors' benefits: these claims and handovers of theirs. */
  provided?: Record<string, unknown>[]
  /** The reward methods the Sponsor may pay with (`qb.sponsor.reward-methods`): 「标了以后」 follows them. */
  methods?: string
}

function server({ queue = BOARD_QUEUE, counts = { waiting: 3, store: 3, cash: 0, digital: 0, disputes: 0 },
  done = BOARD_DONE, doneTotal = 9, staff = [{ userId: 'u1', displayName: '小周', addedAt: PAST },
    { userId: 'u2', displayName: '阿梅', addedAt: PAST }], hang = false, provided, methods = 'PLATFORM,OFFLINE_REDEEM' }: Options = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    const params = (body?.params ?? {}) as Record<string, unknown>
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 's1', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.publication.write'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: 'APPROVED',
          company: '云岭茶舍' } }] })
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/queries/qb.sponsor.prize-queue': {
        if (hang) return new Promise<Response>(() => {})
        const filter = params.filter as string | undefined
        const items = queue.filter((r) => !filter || (filter === 'DISPUTE' ? r.disputed
          : r.kind === filter && !r.disputed))
        return json(200, { items, offset: 0, limit: 200 })
      }
      case '/api/queries/qb.sponsor.prize-queue-counts':
        return json(200, { items: [counts], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.prizes-done': {
        const q = params.q as string | undefined
        const by = params.handledBy as string | undefined
        const items = done.filter((r) => (!q || String(r.takerName).includes(q) || String(r.publicationName).includes(q))
          && (!by || r.how === 'STAFF'))
        return json(200, { items, offset: 0, limit: 20, total: q || by ? items.length : doneTotal })
      }
      case '/api/queries/qb.sponsor.prize-stock':
        return json(200, { items: [
          // Walk B S15-1: the name, not the description 「到柜台出示领取。」; without a name the description's first
          // sentence (a publication from before the name).
          { publicationId: 'p1', publicationName: '一片叶子背后的山', rewardMethod: 'OFFLINE_REDEEM',
            prizeName: '古树普洱试饮装', prize: '到柜台出示领取。', winners: 12, maxWinners: 50 },
          { publicationId: 'p4', publicationName: '品鉴会', rewardMethod: 'OFFLINE_REDEEM', prizeName: null,
            prize: '品鉴礼盒。凭领奖码到柜台领取', winners: 4, maxWinners: 20 }], offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.reward-methods':
        return json(200, { items: [{ methods, own: true, maxRewardPerAttempt: null, entryFeeEnabled: false }],
          offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.benefit-access':
        return json(200, { items: provided ? [{ certification: 'SHOP', open: true, nodeName: null }] : [],
          offset: 0, limit: 10 })
      case '/api/queries/qb.sponsor.benefit-redemptions': {
        const status = ((body?.filters ?? []) as { value: string }[])[0]?.value
        const items = (provided ?? []).filter((r) => r.status === status)
        return json(200, { items, offset: 0, limit: 50, total: items.length })
      }
      case '/api/queries/qb.sponsor.staff':
        return json(200, { items: staff, offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.digital-pool-summary':
        return json(200, { items: [{ available: 0, issued: 3, revoked: 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.digital-codes':
        return json(200, { items: [], offset: 0, limit: 20, total: 0 })
      case '/api/processes/QB_REDEEM_CODE_ISSUE/latest':
        return json(200, { output: body?.kind === 'PRINTED'
          ? { redeemKey: body?.renew ? 'printed-key-2' : 'printed-key-1', kind: 'PRINTED', issuedAt: PAST, expiresAt: null }
          : { redeemKey: 'rot-key-1', kind: 'ROTATING', issuedAt: PAST, expiresAt: FUTURE } })
      case '/api/processes/QB_REDEMPTION_CONFIRM/latest':
        return json(200, { output: { redemptionId: 'r1', status: 'REDEEMED', revision: 2 } })
      case '/api/processes/QB_REDEMPTION_DECLINE/latest':
        return json(200, { output: { redemptionId: 'r1', status: 'DUE', revision: 2 } })
      case '/api/processes/QB_DIGITAL_PRIZE_SEND/latest':
        return json(200, { output: { digitalPrizeId: 'g3', status: 'DELIVERED', revision: 2 } })
      case '/api/processes/QB_CASH_REWARD_MARK_PAID/latest':
        return json(200, { output: { cashRewardId: 'k1', status: 'MARKED_PAID', revision: 2 } })
      default:
        return json(404, {})
    }
  })
  const calls = (name: string) => posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body)
  const queries = (id: string) => posted.filter((p) => p.path === `/api/queries/${id}`).map((p) => p.body)
  return { calls, queries }
}

const open = (path: string) => {
  window.history.replaceState(null, '', path)
  render(<App />)
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(async () => {
  session.clear()
  session.store('access', 'refresh')
  await changeLanguage('zh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  cleanup()
  window.history.replaceState(null, '', '/')
  await changeLanguage('en')
})

describe('the prize claims (Q119e, board S15–17)', () => {
  it('have every text in every language', () => {
    const english = keyPaths(prizesMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(prizesMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
    }
  })

  it('show the board: the filters with counts, the claims in order, today\'s done and the counter', async () => {
    server()
    open('/scholars/prizes')
    const rows = await screen.findAllByTestId('prize-row')
    expect(tipText('page-intro-tip')).toBe('答过你的知识问答的人：他们领的奖、问的问题、你发给他们的通知。')
    expect(['waiting', 'cash', 'digital', 'disputes'].map((key) => screen.getByTestId(`prizes-filter-${key}`)
      .textContent)).toEqual(['等你处理 3', '现金待付 0', '电子待发 0', '有争议 0'])
    expect(screen.getByTestId('prizes-filter-waiting')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('prizes-filter-cash')).toHaveAttribute('href', '/scholars/prizes?filter=cash')
    expect(rows.map((row) => row.getAttribute('data-id'))).toEqual(['r1', 'r2', 'r3'])
    expect(rows[0]).toHaveTextContent('林小满 · 古树普洱试饮装 1 份')
    expect(rows[0]).toHaveTextContent('一片叶子背后的山 · 第 3 期 · 合格 45 分')
    expect(rows[0]).toHaveTextContent('到店领取')
    expect(rows[0]).toHaveTextContent('13:52 申请')
    expect(within(rows[0]).getByTestId('prize-decline')).toHaveTextContent('拒绝…')
    expect(within(rows[0]).getByTestId('prize-handed')).toHaveTextContent('已交给学者')

    const done = screen.getByTestId('prizes-done')
    expect(done).toHaveTextContent('今天已完成')
    await waitFor(() => expect(within(done).getByTestId('prizes-done-count')).toHaveTextContent('9 份'))
    const doneRows = within(done).getAllByTestId('prize-done-row')
    expect(doneRows.map((row) => row.textContent)).toEqual([
      '小林 · 古树普洱试饮装 1 份扫柜台码领走13:40',
      '陈晨 · 古树普洱试饮装 1 份店员小周确认12:15',
      '佐藤 · 品鉴礼盒 1 份扫柜台码领走11:02'])
    expect(within(done).getByTestId('prizes-done-all')).toHaveAttribute('href', '/scholars/prizes/done')
    expect(within(done).getByTestId('prizes-done-all')).toHaveTextContent('看全部已完成的')

    const counter = screen.getByTestId('counter-code')
    // S0i (Prizes): the counter code's explanation is behind the ⓘ after 「柜台码」.
    expect(counter).toHaveTextContent('柜台码')
    expect(counter).not.toHaveTextContent('学者到店用 App 扫这个码领奖')
    expect(tipText('counter-code-tip', counter)).toBe('学者到店用 App 扫这个码领奖，扫了就算交付，不用你再确认。码每分钟换一次。')
    expect(await within(counter).findByTestId('counter-code-image')).toHaveAttribute('data-link',
      `${window.location.origin}/taker/redeem/rot-key-1`)
    expect(within(counter).getByTestId('counter-fullscreen')).toHaveTextContent('全屏显示到柜台的屏幕上')
    const staff = screen.getByTestId('counter-staff')
    expect(await within(staff).findByText('2 位店员可以在自己的手机上替你确认：小周、阿梅。')).toBeInTheDocument()
    expect(within(staff).getByTestId('counter-staff-manage')).toHaveTextContent('管理店员（在右上「云岭茶舍」里）')
    expect(within(staff).getByTestId('counter-staff-manage')).toHaveAttribute('href', '/company/staff')
    // Walk B S15-3: a text link, as the board draws it, not an outlined button.
    expect(within(staff).getByTestId('counter-staff-manage').className).not.toMatch(/border|rounded-full/)
    // S15-6: the lasting code to print, under the counter code; asked for only when its dialog opens.
    expect(within(counter).getByTestId('counter-printed')).toHaveTextContent('打印固定码…')
    const stock = screen.getByTestId('counter-stock')
    await waitFor(() => expect(within(stock).getAllByTestId('counter-stock-row').map((row) => row.textContent))
      .toEqual(['古树普洱试饮装38 / 50 份', '品鉴礼盒16 / 20 份']))
    // 需求方 2026-12-20: what is left at the right, in tabular digits.
    for (const left of within(stock).getAllByTestId('counter-stock-left')) expect(left).toHaveClass('text-end', 'tabular-nums')
    // Walk B S15-2: board S15 (in-store claims only, no cash or digital allowed) has no 「标了以后」.
    expect(screen.queryByTestId('prizes-how-to')).toBeNull()
    // The board's order: the queue, then today's, on the left; the counter's three cards on the right.
    const order = ['prize-queue', 'prizes-done', 'counter-code', 'counter-staff', 'counter-stock']
      .map((id) => screen.getByTestId(id))
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    await expectAccessible()
    document.documentElement.classList.add('dark')
    try {
      await expectAccessible()
    } finally {
      document.documentElement.classList.remove('dark')
    }
  })

  it('hand a prize over, and decline a claim after asking', async () => {
    const { calls, queries } = server()
    open('/scholars/prizes')
    const rows = await screen.findAllByTestId('prize-row')
    const before = queries('qb.sponsor.prize-queue-counts').length
    await userEvent.click(within(rows[0]).getByTestId('prize-handed'))
    await waitFor(() => expect(calls('QB_REDEMPTION_CONFIRM')).toEqual([{ redemptionId: 'r1' }]))
    // The tab's count follows.
    await waitFor(() => expect(queries('qb.sponsor.prize-queue-counts').length).toBeGreaterThan(before))
    await userEvent.click(within(rows[1]).getByTestId('prize-decline'))
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('拒绝这次领取？')
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '拒绝' }))
    await waitFor(() => expect(calls('QB_REDEMPTION_DECLINE')).toEqual([{ redemptionId: 'r2' }]))
  })

  it('merge the claims of other Sponsors\' benefits the Sponsor hands over, and their handovers today (Q89b-1)',
    async () => {
      const claim = { redemptionId: 'b1', code: 'C-B1', publicationId: 'px', publicationName: '别家的茶会',
        takerName: '小雨', amount: '300', description: '抹茶一杯', status: 'CLAIMED', dueAt: PAST, expiresAt: FUTURE,
        claimKind: 'PRINTED', claimedAt: today(13, 55), confirmBy: FUTURE, redeemedAt: null, redeemedByName: null,
        redeemedBy: null, handledBySelf: false }
      const handed = { ...claim, redemptionId: 'b2', takerName: '阿光', status: 'REDEEMED', redeemedAt: today(13, 50),
        redeemedBy: 'u1', redeemedByName: '小周' }
      const { calls } = server({ provided: [claim, handed] })
      open('/scholars/prizes')
      await waitFor(() => expect(screen.getAllByTestId('prize-row').map((row) => row.getAttribute('data-id')))
        .toEqual(['r1', 'b1', 'r2', 'r3']))
      await waitFor(() => expect(screen.getByTestId('prizes-filter-waiting')).toHaveTextContent('等你处理 4'))
      const row = screen.getAllByTestId('prize-row')[1]
      expect(row).toHaveAttribute('data-provided', 'true')
      expect(row).toHaveTextContent('小雨 · 抹茶一杯 1 份')
      expect(row).toHaveTextContent('13:55 申请')
      await userEvent.click(within(row).getByTestId('prize-handed'))
      await waitFor(() => expect(calls('QB_REDEMPTION_CONFIRM')).toEqual([{ redemptionId: 'b1' }]))
      const done = screen.getByTestId('prizes-done')
      await waitFor(() => expect(within(done).getByTestId('prizes-done-count')).toHaveTextContent('10 份'))
      expect(within(done).getAllByTestId('prize-done-row').map((r) => r.textContent)).toEqual([
        '阿光 · 抹茶一杯 1 份店员小周确认13:50',
        '小林 · 古树普洱试饮装 1 份扫柜台码领走13:40',
        '陈晨 · 古树普洱试饮装 1 份店员小周确认12:15',
        '佐藤 · 品鉴礼盒 1 份扫柜台码领走11:02'])
    })

  it('leave out a claim past its time to confirm: the queue asks with the minute, a benefit claim past it is not merged (S-5)',
    async () => {
      const claim = { redemptionId: 'b1', code: 'C-B1', publicationId: 'px', publicationName: '别家的茶会',
        takerName: '小雨', amount: '300', description: '抹茶一杯', status: 'CLAIMED', dueAt: PAST, expiresAt: FUTURE,
        claimKind: 'PRINTED', claimedAt: PAST, confirmBy: PAST, redeemedAt: null, redeemedByName: null,
        redeemedBy: null, handledBySelf: false }
      const { queries } = server({ provided: [claim] })
      open('/scholars/prizes')
      await waitFor(() => expect(screen.getAllByTestId('prize-row').map((row) => row.getAttribute('data-id')))
        .toEqual(['r1', 'r2', 'r3']))
      await waitFor(() => expect(screen.getByTestId('prizes-filter-waiting')).toHaveTextContent('等你处理 3'))
      expect(queries('qb.sponsor.prize-queue')[0].params).toMatchObject({ at: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d/) })
      expect(screen.queryByTestId('prize-expired')).toBeNull()
    })

  it('show a claim past its time to confirm as expired, without buttons', async () => {
    server({ queue: [store('r9', '林小满', 45, 10, PAST)] })
    open('/scholars/prizes')
    const row = await screen.findByTestId('prize-row')
    expect(within(row).getByTestId('prize-expired')).toHaveTextContent('已过期')
    expect(within(row).queryByTestId('prize-handed')).toBeNull()
    expect(within(row).queryByTestId('prize-decline')).toBeNull()
  })

  it('mark cash paid with a note, and show a disputed one with the Learner\'s note', async () => {
    const { calls, queries } = server({ queue: [CASH, DISPUTED_CASH],
      counts: { waiting: 2, store: 0, cash: 1, digital: 0, disputes: 1 } })
    open('/scholars/prizes?filter=cash')
    const row = await screen.findByTestId('prize-row')
    expect(queries('qb.sponsor.prize-queue')[0]).toMatchObject({ params: { filter: 'CASH' } })
    expect(screen.getByTestId('prizes-filter-cash')).toHaveAttribute('aria-current', 'page')
    expect(row).toHaveTextContent('陈晨 · 现金')
    expect(within(row).queryByTestId('prize-handed')).toBeNull()
    expect(within(row).getByTestId('prize-paid')).toHaveTextContent('标为已付…')
    await userEvent.click(within(row).getByTestId('prize-paid'))
    await userEvent.type(await screen.findByTestId('prize-paid-note'), '收据 17')
    await userEvent.click(screen.getByTestId('prize-paid-confirm'))
    await waitFor(() => expect(calls('QB_CASH_REWARD_MARK_PAID')).toEqual([{ cashRewardId: 'k1', note: '收据 17' }]))
    cleanup()
    open('/scholars/prizes?filter=disputes')
    const disputed = await screen.findByTestId('prize-row')
    expect(within(disputed).getByTestId('prize-dispute-note')).toHaveTextContent('有争议：「没有收到」')
    expect(within(disputed).getByTestId('prize-paid')).toHaveTextContent('再标为已付…')
  })

  it('offer codes for a digital prize waiting on an empty pool; a disputed one says the platform handles it', async () => {
    server({ queue: [DIGITAL, DISPUTED_DIGITAL] })
    open('/scholars/prizes')
    const [due, disputed] = await screen.findAllByTestId('prize-row')
    expect(due).toHaveTextContent('佐藤 · 会员月卡（值 1,000 学分）')
    // A pool that ran dry: codes for those to come, and this one sent by hand.
    expect(within(due).getByTestId('prize-send')).toHaveTextContent('发送…')
    expect(within(disputed).getByTestId('prize-platform')).toHaveTextContent('平台处理中')
    expect(within(disputed).queryByRole('button')).toBeNull()
    await userEvent.click(within(due).getByTestId('prize-codes'))
    const dialog = await screen.findByTestId('prize-codes-dialog')
    expect(await within(dialog).findByTestId('digital-pool-lines')).toBeInTheDocument()
    expect(within(dialog).queryByTestId('digital-pool-revoke')).toBeNull()
  })

  it('show board S15–17b: cash and a prize to send open their form, an overdue prize, a cash dispute, and what follows',
    async () => {
      const cash = { ...CASH, takerName: '王一', amount: '3000', publicationName: '台地茶和古树茶，喝得出来吗', score: 48,
        cashCode: 'C-K7Q29XMB', deadline: '2099-12-06T03:00:00Z', confirmDays: 7 }
      const send = { ...DIGITAL, itemId: 'g3', status: 'DUE', delivery: 'SPONSOR_SENT', takerName: 'Aki T.',
        description: '茶会线上课 1 节', amount: '120', publicationName: '高级茶客品鉴', score: 50,
        deadline: '2099-12-05T03:00:00Z', confirmDays: 7 }
      const late = { ...send, itemId: 'g4', takerName: '陈晨', score: 45, deadline: '2000-11-30T03:00:00Z' }
      const dispute = { ...CASH, itemId: 'k5', status: 'DISPUTED', disputed: true, takerName: '佐藤', amount: '1000',
        disputeNote: '还没收到转账', markedPaidAt: '2099-11-29T03:00:00Z', disputedAt: '2099-12-01T03:00:00Z' }
      const done = [
        { itemId: 'c1', kind: 'CASH', how: 'PAID', handlerName: null, takerName: '小林', description: null,
          amount: '3000', publicationId: 'p2', publicationName: '茶山', doneAt: today(11, 30), confirmed: true },
        { itemId: 'c2', kind: 'DIGITAL', how: 'SENT', handlerName: null, takerName: 'Mei', description: '茶会线上课 1 节',
          amount: '120', publicationId: 'p3', publicationName: '品鉴', doneAt: today(10, 5), confirmed: false,
          confirmBy: '2099-12-09T03:00:00Z', hint: '…7Q2M' }]
      const { calls } = server({ queue: [cash, send, late, dispute], done,
        counts: { waiting: 4, store: 0, cash: 1, digital: 2, disputes: 1 },
        methods: 'PLATFORM,SPONSOR_CASH,OFFLINE_REDEEM,DIGITAL_PRIZE' })
      open('/scholars/prizes')
      const rows = await screen.findAllByTestId('prize-row')
      expect(['waiting', 'cash', 'digital', 'disputes'].map((key) => screen.getByTestId(`prizes-filter-${key}`)
        .textContent)).toEqual(['等你处理 4', '现金待付 1', '电子待发 2', '有争议 1'])
      const [cashRow, sendRow, lateRow, disputeRow] = rows
      expect(cashRow).toHaveTextContent('王一 · 现金 ¥3,000')
      expect(within(cashRow).getByTestId('prize-from')).toHaveTextContent('台地茶和古树茶，喝得出来吗 · 合格 48 分 · 领奖码 C-K7Q29XMB')
      // Walk B S15-4: the code is never broken at its hyphen on a phone.
      expect(within(cashRow).getByText('领奖码 C-K7Q29XMB')).toHaveClass('whitespace-nowrap')
      expect(within(cashRow).getByTestId('prize-kind')).toHaveTextContent('现金')
      expect(within(cashRow).getByTestId('prize-when')).toHaveTextContent('12月6日前付')
      expect(within(sendRow).getByText('Aki T. · 茶会线上课 1 节（值 120 学分）')).toBeInTheDocument()
      expect(within(sendRow).getByTestId('prize-kind')).toHaveTextContent('电子奖品 · 你来发')
      expect(within(sendRow).getByTestId('prize-when')).toHaveTextContent('12月5日前发')
      expect(within(sendRow).queryByTestId('prize-codes')).toBeNull()
      expect(lateRow).toHaveAttribute('data-late', 'true')
      expect(within(lateRow).getByTestId('prize-when')).toHaveTextContent('已过期 · 11月30日前')
      expect(within(lateRow).getByTestId('prize-send')).toHaveTextContent('发送…')
      expect(within(disputeRow).getByTestId('prize-dispute-note')).toHaveTextContent('有争议：「还没收到转账」· 你 11月29日标为已付')
      expect(within(disputeRow).getByTestId('prize-kind')).toHaveTextContent(/^现金$/)
      expect(within(disputeRow).getByTestId('prize-when')).toHaveTextContent('12月1日提出')
      expect(within(disputeRow).getByTestId('prize-paid')).toHaveTextContent('再标为已付…')

      // 「标为已付…」 opens the form under the row: the note the Taker sees, the line, 取消 and 标为已付.
      const paid = within(cashRow).getByTestId('prize-paid')
      expect(paid).toHaveAttribute('aria-expanded', 'false')
      await userEvent.click(paid)
      expect(paid).toHaveAttribute('aria-expanded', 'true')
      const paidPanel = within(cashRow).getByTestId('prize-paid-panel')
      // Board S15 (8199): 「可不写」 and the hint behind the ⓘ after 「附注」, 「标了以后」 after the button.
      expect(paidPanel).not.toHaveTextContent('可不写')
      expect(tipText('prize-paid-note-hint', cashRow)).toBe('可不写，学者看得到。至多 200 字。不要写银行账号等密码类信息。')
      expect(tipText('prize-panel-line', cashRow)).toMatch(
        /^标了以后，王一在 \d+月\d+日前确认收到；没收到可以告诉你，你们说好后你再标一次。现金的争议平台不经手。/)
      // Decision 2 (aced): the right column's 「标了以后」 steps for cash, after the line, then what is late.
      expect(tipItems('prize-panel-line', cashRow)).toEqual([
        '你付了，点「标为已付」（附注可写转账附言）。',
        '学者确认收到，这一份就完成；学者也可以不等你标，收到就先确认。',
        '学者说没收到：出现在「有争议」里。你们说好后你再标一次，确认期限重新算。'])
      expect(tipText('prize-panel-line', cashRow))
        .toMatch(/过了期限还没付、没发的，标「已过期」，也列在「今天」的要你处理的里；仍然可以付、可以发。$/)
      // 8199: one bubble without a heading.
      expect(tipText('prize-panel-line', cashRow)).not.toContain('不经手。标了以后')
      expect(within(paidPanel).getByRole('button', { name: '取消' })).toBeInTheDocument()
      expect(within(paidPanel).getByTestId('prize-paid-confirm')).toHaveTextContent('标为已付')
      // 4277: 取消 · 标为已付 ⓘ: the ⓘ follows the main button.
      expect(within(paidPanel).getByTestId('prize-paid-confirm').nextElementSibling)
        .toBe(within(cashRow).getByTestId('prize-panel-line'))

      // 「发送…」: the content, the note, the line and 「发送给 Aki T.」; nothing written is not sent.
      await userEvent.click(within(sendRow).getByTestId('prize-send'))
      const sendPanel = within(sendRow).getByTestId('prize-send-panel')
      expect(sendPanel).toHaveTextContent('奖品内容')
      expect(tipText('prize-send-content-hint', sendRow)).toBe('兑换码、链接，或者怎么领，至多 500 字。学者在 App 里点「显示奖品」才看到；发出后这里只留最后 4 位，你也看不到全文。')
      expect(within(sendPanel).getByTestId('prize-send-note')).toHaveAttribute('placeholder', '比如：链接 12月14日之后失效')
      expect(sendPanel).not.toHaveTextContent('可不写')
      expect(tipText('prize-send-note-hint', sendRow)).toBe('可不写。')
      expect(tipText('prize-panel-line', sendRow)).toMatch(
        /^发出后 Aki T\. 收到通知，在 \d+月\d+日前确认；说没收到时由平台查看，确认没送到的你可以再发一次。/)
      expect(tipItems('prize-panel-line', sendRow)).toEqual([
        '把兑换码或链接写进来，点「发送」；平台密封保存，交给学者。',
        '学者打开、确认，这一份就完成。',
        '学者说没收到：平台查看。确认没送到的，回到这里，你再发一次。'])
      expect(tipText('prize-panel-line', sendRow)).toContain('过了期限还没付、没发的，标「已过期」')
      const sendButton = within(sendPanel).getByTestId('prize-send-confirm')
      expect(sendButton).toHaveTextContent('发送给 Aki T.')
      await expectAccessible()
      await userEvent.click(sendButton)
      expect(within(sendPanel).getByRole('alert')).toHaveTextContent('写上兑换码、链接或者怎么领。')
      expect(calls('QB_DIGITAL_PRIZE_SEND')).toEqual([])
      await userEvent.type(within(sendPanel).getByTestId('prize-send-content'), ' https://yunling-tea.jp/class/7Q2M ')
      await userEvent.type(within(sendPanel).getByTestId('prize-send-note'), '链接 12月14日之后失效')
      await userEvent.click(sendButton)
      await waitFor(() => expect(calls('QB_DIGITAL_PRIZE_SEND')).toEqual([{ digitalPrizeId: 'g3',
        sentPrizeContent: 'https://yunling-tea.jp/class/7Q2M', note: '链接 12月14日之后失效' }]))
      await waitFor(() => expect(within(sendRow).queryByTestId('prize-send-panel')).toBeNull())

      // 今天已完成: 「已付 · 学者已确认」, 「已发送 …7Q2M · 等学者确认（12月9日前）」.
      const doneCard = screen.getByTestId('prizes-done')
      await waitFor(() => expect(within(doneCard).getAllByTestId('prize-done-how').map((how) => how.textContent))
        .toEqual(['已付 · 学者已确认', '已发送 …7Q2M · 等学者确认（12月9日前）']))
      expect(within(doneCard).getAllByTestId('prize-done-row')[1]).toHaveTextContent('Mei · 茶会线上课 1 节')

      // Decision 2 (aced): no 「标了以后」 card in the right column; its steps are in the panels' ⓘ (above).
      expect(screen.queryByTestId('prizes-how-to')).toBeNull()
      expect(screen.queryByText('标了以后')).toBeNull()
      document.documentElement.classList.add('dark')
      try {
        await expectAccessible()
      } finally {
        document.documentElement.classList.remove('dark')
      }
    })

  it('offer nothing to mark again on cash the Learner was late to confirm', async () => {
    server({ queue: [{ ...CASH, status: 'OVERDUE' }] })
    open('/scholars/prizes')
    const row = await screen.findByTestId('prize-row')
    expect(within(row).getByTestId('prize-await-taker')).toHaveTextContent('等学者确认')
    expect(within(row).queryByTestId('prize-paid')).toBeNull()
  })

  it('say when nothing waits, and show grey placeholders while loading', async () => {
    server({ queue: [], counts: { waiting: 0, store: 0, cash: 0, digital: 0, disputes: 0 }, done: [], doneTotal: 0,
      staff: [] })
    open('/scholars/prizes')
    expect(await screen.findByTestId('prize-queue-empty')).toHaveTextContent('没有等你处理的领奖。')
    expect(await screen.findByTestId('prizes-done-none')).toBeInTheDocument()
    expect(await within(screen.getByTestId('counter-staff')).findByTestId('counter-staff-line'))
      .toHaveTextContent('还没有店员')
    cleanup()
    vi.restoreAllMocks()
    server({ hang: true })
    open('/scholars/prizes')
    await screen.findByTestId('prizes-page')
    expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0)
    expect(screen.queryByRole('status', { name: /loading/i })).toBeNull()
  })

  // 2026-12-20, the layout-stability rule: each tab of the area keeps a place as wide as 「99+」 for what waits, read or
  // not, none or any, so the names do not move when a count comes (e2e sponsor-tab-counts.spec.ts measures it).
  it('keep the place of what waits on every tab of the area, whether a count is read, none or many', async () => {
    server({ counts: { waiting: 120, store: 120, cash: 0, digital: 0, disputes: 0 } })
    open('/scholars/prizes')
    expect(await screen.findByTestId('page-tab-badge-prizes')).toHaveTextContent('99+')
    for (const key of ['prizes', 'conversations', 'notices']) {
      const place = screen.getByTestId(`page-tab-${key}`).querySelector('[data-slot="tab-waiting"]')
      expect(place, key).not.toBeNull()
      expect(place!.firstElementChild).toHaveClass('invisible')
      expect(place!.firstElementChild).toHaveTextContent('99+')
    }
    // Nothing unread in conversations (not answered here): the place, no number.
    expect(screen.queryByTestId('page-tab-badge-conversations')).toBeNull()
  })

  it('list everything done on its own page, searched by Learner or publication', async () => {
    const { queries } = server()
    open('/scholars/prizes/done')
    expect(await screen.findAllByTestId('prize-done-row')).toHaveLength(3)
    await userEvent.type(screen.getByTestId('prizes-done-search'), '陈晨')
    await userEvent.click(screen.getByRole('button', { name: '查找' }))
    await waitFor(() => expect(screen.getAllByTestId('prize-done-row')).toHaveLength(1))
    expect(queries('qb.sponsor.prizes-done').at(-1)).toMatchObject({ params: { q: '陈晨' } })
    expect(queries('qb.sponsor.prizes-done').at(-1)?.params).not.toHaveProperty('since')
    await expectAccessible()
  })

  it('take a staff member\'s handovers from the address (Q119g S34 看交付记录) and keep them on the way to all', async () => {
    const { queries } = server()
    open('/scholars/prizes?handledBy=u1')
    const done = await screen.findByTestId('prizes-done')
    await waitFor(() => expect(within(done).getAllByTestId('prize-done-row')).toHaveLength(1))
    expect(within(done).getByTestId('prize-done-row')).toHaveAttribute('data-how', 'STAFF')
    expect(queries('qb.sponsor.prizes-done').at(-1)).toMatchObject({ params: { handledBy: 'u1' } })
    expect(screen.getByTestId('prizes-done-all')).toHaveAttribute('href', '/scholars/prizes/done?handledBy=u1')

    await userEvent.click(screen.getByTestId('prizes-done-all'))
    expect(window.location.pathname + window.location.search).toBe('/scholars/prizes/done?handledBy=u1')
    await waitFor(() => expect(queries('qb.sponsor.prizes-done').at(-1)?.params).not.toHaveProperty('since'))
    expect(queries('qb.sponsor.prizes-done').at(-1)).toMatchObject({ params: { handledBy: 'u1' } })
    await userEvent.type(screen.getByTestId('prizes-done-search'), '陈晨')
    await userEvent.click(screen.getByRole('button', { name: '查找' }))
    await waitFor(() => expect(queries('qb.sponsor.prizes-done').at(-1)).toMatchObject({
      params: { q: '陈晨', handledBy: 'u1' } }))
    expect(window.location.search).toBe('?handledBy=u1')
    // Q119n (S34 walk): the page says whose handovers these are, and offers everyone's.
    expect(await screen.findByTestId('prizes-done-handled-by')).toHaveTextContent('只看 小周 交付的')
    expect(screen.getByTestId('prizes-done-clear')).toHaveAttribute('href', '/scholars/prizes/done')
    expect(screen.getByTestId('prizes-done-clear')).toHaveTextContent('看所有人的')
    await userEvent.click(screen.getByTestId('prizes-done-clear'))
    expect(window.location.pathname + window.location.search).toBe('/scholars/prizes/done')
    await waitFor(() => expect(queries('qb.sponsor.prizes-done').at(-1)?.params).not.toHaveProperty('handledBy'))
    expect(screen.queryByTestId('prizes-done-handled-by')).toBeNull()
    // S34 history: each time on one line.
    for (const when of screen.getAllByTestId('prize-done-when')) expect(when).toHaveClass('whitespace-nowrap')

    // Back in history the filter goes with the address; without one there is none.
    window.history.pushState(null, '', '/scholars/prizes')
    window.dispatchEvent(new PopStateEvent('popstate'))
    await waitFor(() => expect(queries('qb.sponsor.prizes-done').at(-1)?.params).not.toHaveProperty('handledBy'))
  })

  it('print the lasting code: a dialog with the code, its files, and a replacement after asking (walk B S15-6)',
    async () => {
      const { calls } = server()
      open('/scholars/prizes')
      await screen.findAllByTestId('prize-row')
      expect(calls('QB_REDEEM_CODE_ISSUE').some((body) => body?.kind === 'PRINTED')).toBe(false)
      await userEvent.click(screen.getByTestId('counter-printed'))
      const dialog = await screen.findByTestId('counter-printed-dialog')
      expect(dialog).toHaveTextContent('打印固定码')
      expect(dialog).toHaveTextContent(
        '贴在海报或柜台卡片上，一直有效。学者扫了以后出现在「等你处理」里：见到本人点「已交给学者」，不是本人就拒绝。')
      expect(await within(dialog).findByTestId('counter-printed-image')).toHaveAttribute('data-link',
        `${window.location.origin}/taker/redeem/printed-key-1`)
      expect(calls('QB_REDEEM_CODE_ISSUE')).toContainEqual({ kind: 'PRINTED' })
      expect(['counter-printed-png', 'counter-printed-svg', 'counter-printed-poster', 'counter-printed-renew']
        .map((id) => within(dialog).getByTestId(id).textContent)).toEqual(['保存 PNG', '保存 SVG', '保存海报', '换一个固定码…'])
      await expectAccessible()
      await userEvent.click(within(dialog).getByTestId('counter-printed-renew'))
      const ask = await screen.findByRole('alertdialog')
      expect(ask).toHaveTextContent('换一个固定码？印着现在这个码的海报和卡片会失效，请打印新的。')
      await userEvent.click(within(ask).getByRole('button', { name: '换' }))
      await waitFor(() => expect(calls('QB_REDEEM_CODE_ISSUE')).toContainEqual({ kind: 'PRINTED', renew: true }))
      await waitFor(() => expect(screen.getByTestId('counter-printed-image')).toHaveAttribute('data-link',
        `${window.location.origin}/taker/redeem/printed-key-2`))
    })

  it('say 「标了以后」 only in the panel of the kind it is about (walk B S15-2; decision 2 of aced)', async () => {
    // Cash allowed, digital not: no card in the right column; the cash panel's ⓘ explains cash only.
    server({ queue: [CASH], counts: { waiting: 1, store: 0, cash: 1, digital: 0, disputes: 0 },
      methods: 'PLATFORM,SPONSOR_CASH' })
    open('/scholars/prizes?filter=cash')
    const [row] = await screen.findAllByTestId('prize-row')
    expect(screen.queryByTestId('prizes-how-to')).toBeNull()
    await userEvent.click(within(row).getByTestId('prize-paid'))
    expect(tipText('prize-panel-line', row)).not.toContain('平台密封保存')
  })

  it('fit a phone without sideways scrolling: one column', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 360 })
    try {
      server()
      open('/scholars/prizes')
      await screen.findAllByTestId('prize-row')
      const columns = screen.getByTestId('prizes-page').querySelector('.flex-wrap.items-start')
      expect(columns).not.toBeNull()
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360)
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
    }
  })
})
