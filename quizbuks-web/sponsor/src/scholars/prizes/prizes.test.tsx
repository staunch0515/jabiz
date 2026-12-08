import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import { SPONSOR } from '../../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../../qb/messageKeys'
import { prizesMessages } from './messages'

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
const DIGITAL = { itemId: 'g1', kind: 'DIGITAL', status: 'OVERDUE', takerName: '佐藤', description: '会员月卡',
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
}

function server({ queue = BOARD_QUEUE, counts = { waiting: 3, store: 3, cash: 0, digital: 0, disputes: 0 },
  done = BOARD_DONE, doneTotal = 9, staff = [{ userId: 'u1', displayName: '小周', addedAt: PAST },
    { userId: 'u2', displayName: '阿梅', addedAt: PAST }], hang = false, provided }: Options = {}) {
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
          { publicationId: 'p1', publicationName: '一片叶子背后的山', rewardMethod: 'OFFLINE_REDEEM',
            prize: '古树普洱试饮装', winners: 12, maxWinners: 50 },
          { publicationId: 'p4', publicationName: '品鉴会', rewardMethod: 'OFFLINE_REDEEM', prize: '品鉴礼盒',
            winners: 4, maxWinners: 20 }], offset: 0, limit: 100 })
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
        return json(200, { output: { redeemKey: 'rot-key-1', kind: 'ROTATING', issuedAt: PAST, expiresAt: FUTURE } })
      case '/api/processes/QB_REDEMPTION_CONFIRM/latest':
        return json(200, { output: { redemptionId: 'r1', status: 'REDEEMED', revision: 2 } })
      case '/api/processes/QB_REDEMPTION_DECLINE/latest':
        return json(200, { output: { redemptionId: 'r1', status: 'DUE', revision: 2 } })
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
    expect(screen.getByTestId('prizes-page')).toHaveTextContent('答过你的知识问答的人：他们领的奖、问的问题、你发给他们的通知。')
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
    expect(counter).toHaveTextContent('柜台码学者到店用 App 扫这个码领奖，扫了就算交付，不用你再确认。码每分钟换一次。')
    expect(await within(counter).findByTestId('counter-code-image')).toHaveAttribute('data-link',
      `${window.location.origin}/taker/redeem/rot-key-1`)
    expect(within(counter).getByTestId('counter-fullscreen')).toHaveTextContent('全屏显示到柜台的屏幕上')
    const staff = screen.getByTestId('counter-staff')
    expect(await within(staff).findByText('2 位店员可以在自己的手机上替你确认：小周、阿梅。')).toBeInTheDocument()
    expect(within(staff).getByTestId('counter-staff-manage')).toHaveTextContent('管理店员（在右上「云岭茶舍」里）')
    expect(within(staff).getByTestId('counter-staff-manage')).toHaveAttribute('href', '/company/staff')
    const stock = screen.getByTestId('counter-stock')
    await waitFor(() => expect(within(stock).getAllByTestId('counter-stock-row').map((row) => row.textContent))
      .toEqual(['古树普洱试饮装 38 / 50 份', '品鉴礼盒 16 / 20 份']))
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
      expect(screen.queryByTestId('prize-lapsed')).toBeNull()
    })

  it('say in one grey line how many claims went back after their 10 minutes, on 等你处理 only (S-5)', async () => {
    server({ counts: { waiting: 3, store: 3, cash: 0, digital: 0, disputes: 0, lapsed: 2 } })
    open('/scholars/prizes')
    expect(await screen.findByTestId('prize-lapsed')).toHaveTextContent('2 位学者 10 分钟内没等到确认，已退回')
    expect(screen.getAllByTestId('prize-row')).toHaveLength(3)
    cleanup()
    open('/scholars/prizes?filter=cash')
    await screen.findByTestId('prizes-filter-cash')
    await waitFor(() => expect(screen.getByTestId('prizes-filter-cash')).toHaveTextContent('现金待付 0'))
    expect(screen.queryByTestId('prize-lapsed')).toBeNull()
  })

  it('mark cash paid with a note, and show a disputed one with the Taker\'s note', async () => {
    const { calls, queries } = server({ queue: [CASH, DISPUTED_CASH],
      counts: { waiting: 2, store: 0, cash: 1, digital: 0, disputes: 1 } })
    open('/scholars/prizes?filter=cash')
    const row = await screen.findByTestId('prize-row')
    expect(queries('qb.sponsor.prize-queue')[0]).toMatchObject({ params: { filter: 'CASH' } })
    expect(screen.getByTestId('prizes-filter-cash')).toHaveAttribute('aria-current', 'page')
    expect(row).toHaveTextContent('陈晨 · 现金')
    expect(within(row).queryByTestId('prize-handed')).toBeNull()
    await userEvent.click(within(row).getByTestId('prize-paid'))
    await userEvent.type(await screen.findByTestId('prize-paid-note'), '收据 17')
    await userEvent.click(screen.getByTestId('prize-paid-confirm'))
    await waitFor(() => expect(calls('QB_CASH_REWARD_MARK_PAID')).toEqual([{ cashRewardId: 'k1', note: '收据 17' }]))
    cleanup()
    open('/scholars/prizes?filter=disputes')
    const disputed = await screen.findByTestId('prize-row')
    expect(within(disputed).getByTestId('prize-dispute-note')).toHaveTextContent('学者说：没有收到')
    expect(within(disputed).getByTestId('prize-paid')).toHaveTextContent('已付…')
  })

  it('offer codes for a digital prize waiting on an empty pool; a disputed one says the platform handles it', async () => {
    server({ queue: [DIGITAL, DISPUTED_DIGITAL] })
    open('/scholars/prizes')
    const [due, disputed] = await screen.findAllByTestId('prize-row')
    expect(due).toHaveTextContent('佐藤 · 会员月卡 1 份')
    expect(within(disputed).getByTestId('prize-platform')).toHaveTextContent('平台处理中')
    expect(within(disputed).queryByRole('button')).toBeNull()
    await userEvent.click(within(due).getByTestId('prize-codes'))
    const dialog = await screen.findByTestId('prize-codes-dialog')
    expect(await within(dialog).findByTestId('digital-pool-lines')).toBeInTheDocument()
    expect(within(dialog).queryByTestId('digital-pool-revoke')).toBeNull()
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

  it('list everything done on its own page, searched by Taker or publication', async () => {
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
