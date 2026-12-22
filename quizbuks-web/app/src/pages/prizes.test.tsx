import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { frameServer, prize } from '../test/frameServer'

// jsdom has no canvas: the QR code is drawn as text.
vi.mock('qrcode', () => ({ default: { toString: vi.fn(async (text: string) => `<svg>${text}</svg>`) } }))

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => vi.restoreAllMocks())

const THREE = [
  prize(),
  prize({ kind: 'CASH', prizeId: 'c1', attemptId: 'a2', code: 'C-ABCD1234', description: null, status: 'MARKED_PAID',
    expiresAt: null, publicationName: 'Cash week' }),
  prize({ kind: 'DIGITAL', prizeId: 'd1', attemptId: 'a3', code: null, status: 'DELIVERED', expiresAt: null,
    publicationName: 'Premium week', description: 'A month of Premium' }),
  prize({ prizeId: 'r2', attemptId: 'a4', status: 'REDEEMED', publicationName: 'Old week' }),
]

describe('the tab "To collect" (F-F4)', () => {
  it('lists the three kinds, each leading to its result, with the pass of a prize to collect', async () => {
    frameServer({ prizes: THREE })
    window.history.replaceState(null, '', '/history/prizes')
    render(<App />)
    const rows = await screen.findAllByTestId('prize-row')
    expect(rows.map((row) => row.dataset.kind)).toEqual(['REDEEM', 'CASH', 'DIGITAL'])
    // Q121d (⑨): the status pill with what it is worth, the sentence beside it.
    expect(within(rows[0]).getByTestId('prize-status')).toHaveTextContent('To collect · worth 100 Kudos')
    expect(within(rows[0]).getByTestId('prize-when')).toHaveTextContent(/^Collect by /)
    expect(within(rows[1]).getByTestId('prize-status')).toHaveTextContent('Sponsor paid · worth 100 Kudos · code C-ABCD1234')
    expect(within(rows[1]).getByTestId('prize-when')).toHaveTextContent('Confirm on the result once received')
    expect(within(rows[2]).getByTestId('prize-status')).toHaveTextContent('Sent · worth 100 Kudos')
    // The prize's own name; a cash reward's is its yen ("Cash ¥100"); the kind is read out only (the icon shows it).
    expect(within(rows[0]).getByTestId('prize-name')).toHaveTextContent('A bowl of noodles')
    expect(within(rows[1]).getByTestId('prize-name')).toHaveTextContent('Cash ¥100')
    expect(within(rows[1]).getByTestId('prize-kind')).toHaveClass('sr-only')
    expect(within(rows[0]).getByTestId('prize-open')).toHaveAttribute('href', '/result/a1')
    expect(within(rows[1]).getByTestId('prize-open')).toHaveAttribute('href', '/result/a2')
    // The pass is for the prize to collect at the Sponsor's only.
    expect(within(rows[0]).getByTestId('pass-show')).toBeInTheDocument()
    expect(within(rows[1]).queryByTestId('pass-show')).toBeNull()
    expect(within(rows[2]).queryByTestId('pass-show')).toBeNull()
    expect(screen.getByTestId('page-tab-prizes')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('bottom-bar-history')).toHaveAttribute('aria-current', 'page')
    await expectAccessible()
  })

  it('searches the prizes in place (⑨: 「搜索奖品」), and says when none match, with 「清除筛选」', async () => {
    const { queries } = frameServer({ prizes: THREE })
    window.history.replaceState(null, '', '/history/prizes')
    render(<App />)
    await screen.findAllByTestId('prize-row')
    const open = screen.getByTestId('prizes-search-open')
    expect(open).toHaveAccessibleName('Search prizes')
    // The prizes' own search: it stays on the prizes' page (not the answered list's search).
    await userEvent.click(open)
    expect(window.location.pathname).toBe('/history/prizes')
    await userEvent.type(screen.getByTestId('prizes-search'), 'premium{Enter}')
    await waitFor(() => expect(screen.getAllByTestId('prize-row')).toHaveLength(1))
    expect(screen.getByTestId('prize-row')).toHaveAttribute('data-kind', 'DIGITAL')
    expect(queries('qb.app.prizes').some((call) => (call.body as { params: { q?: string } }).params.q === 'premium'))
      .toBe(true)
    await userEvent.clear(screen.getByTestId('prizes-search'))
    await userEvent.type(screen.getByTestId('prizes-search'), 'nothing like it{Enter}')
    // ⑦c rule 5: what was looked for, and 「清除筛选」.
    const empty = await screen.findByTestId('prizes-empty')
    expect(empty).toHaveTextContent('No prizes match “nothing like it”')
    expect(empty).toHaveTextContent('Try other words.')
    await expectAccessible()
    await userEvent.click(screen.getByTestId('prizes-clear-filters'))
    await waitFor(() => expect(screen.getAllByTestId('prize-row')).toHaveLength(3))
    expect(screen.getByTestId('prizes-search')).toHaveValue('')
  })

  it('leads a prize a friend earned to the referral\'s page', async () => {
    frameServer({ prizes: [prize({ sourceKind: 'REFERRAL', attemptId: 'ref-9' })] })
    window.history.replaceState(null, '', '/history/prizes')
    render(<App />)
    expect(await screen.findByTestId('prize-open')).toHaveAttribute('href', '/referral/ref-9')
  })

  it('shows all of them, the settled too, on request, and asks the server for the open ones otherwise', async () => {
    const { queries } = frameServer({ prizes: THREE })
    window.history.replaceState(null, '', '/history/prizes')
    render(<App />)
    await screen.findAllByTestId('prize-row')
    expect(queries('qb.app.prizes').some((call) => (call.body as { params: { open: boolean } }).params.open === true))
      .toBe(true)
    // ⑨ (v226): cash, then to collect, then digital; each kind newest first (the server sorts).
    const list = queries('qb.app.prizes').find((call) => !(call.body as { count?: boolean }).count)
    expect((list!.body as { sorts: unknown }).sorts).toEqual([{ field: 'kindOrder', asc: true }, { field: 'dueAt', asc: false }])
    // Q114 C15: a switch, not a second row of choices under the tab.
    await userEvent.click(screen.getByRole('switch', { name: 'Include settled prizes' }))
    await waitFor(() => expect(screen.getAllByTestId('prize-row')).toHaveLength(4))
    expect(screen.getAllByTestId('prize-row')[3]).toHaveAttribute('data-status', 'REDEEMED')
  })

  it('counts the open ones on the tab and on the bottom menu\'s Answered, once', async () => {
    const { queries } = frameServer({ prizes: THREE })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('page-tab-prizes')).toHaveTextContent('3'))
    expect(screen.getByTestId('bottom-bar-history')).toHaveAccessibleName('Answered, 3 to collect')
    expect(screen.getByTestId('side-rail-history')).toHaveAccessibleName('Answered, 3 to collect')
    // One request for the count, whoever shows it.
    const counts = queries('qb.app.prizes').filter((call) => (call.body as { count?: boolean }).count)
    expect(counts).toHaveLength(1)
  })

  it('says there is nothing to collect, with the way to a quiz', async () => {
    frameServer({ prizes: [] })
    window.history.replaceState(null, '', '/history/prizes')
    render(<App />)
    expect(await screen.findByTestId('prizes-empty')).toHaveTextContent('Nothing to collect')
    expect(screen.getByTestId('bottom-bar-history')).toHaveAccessibleName('Answered')
    await expectAccessible()
  })

  it('says when the prizes cannot be read, and tries again', async () => {
    frameServer({ prizesFail: true })
    window.history.replaceState(null, '', '/history/prizes')
    render(<App />)
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})

describe('待领奖 ⑨ ⑨b (Q121d), in the board\'s words', () => {
  beforeEach(async () => {
    // The prototype's today (12月2日 14:00 in China): the dates read "12月5日前", not "今天前", whatever day it runs.
    // Only the clock is fixed; the timers stay real, so the page's requests and retries run as usual.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.parse('2026-12-02T06:00:00Z'))
    const { changeLanguage } = await import('@jabiz/client')
    await changeLanguage('zh')
  })
  afterEach(async () => {
    vi.useRealTimers()
    const { changeLanguage } = await import('@jabiz/client')
    await changeLanguage('en')
  })

  it('draws the three rows: name, quiz and Sponsor, the pill and the sentence beside it, the pass under the one to collect', async () => {
    frameServer({ prizes: [
      prize({ kind: 'CASH', prizeId: 'c1', attemptId: 'a2', code: '7K2F', description: null, status: 'DUE', amount: 500,
        expiresAt: null, publicationName: '一碗面的讲究', sponsorCompany: '老街面馆（样板）' }),
      prize({ prizeId: 'r1', description: '古树普洱试饮装 1 份', publicationName: '一片叶子背后的山',
        sponsorCompany: '云岭茶舍（样板）', expiresAt: '2026-12-31T08:00:00Z' }),
      prize({ kind: 'DIGITAL', prizeId: 'd1', attemptId: 'a3', code: null, status: 'DUE', amount: 120, expiresAt: null,
        description: '雪乡电子门票 1 张', publicationName: '冬天去雪乡要注意什么', sponsorCompany: '雪乡文旅（样板）',
        sendBy: '2026-12-05T08:00:00Z' }),
    ] })
    window.history.replaceState(null, '', '/history/prizes')
    render(<App />)
    const rows = await screen.findAllByTestId('prize-row', {}, { timeout: 10_000 })
    const text = (id: string) => rows.map((row) => within(row).queryByTestId(id)?.textContent?.replace(/\s/g, ' ') ?? null)
    expect(screen.getByTestId('prizes-intro')).toHaveTextContent('你赢得、还要处理的奖品：到发起方那里领取、确认收到，或等发起方发来。')
    expect(screen.getByRole('switch', { name: '包括已处理的奖品' })).not.toBeChecked()
    expect(text('prize-name')).toEqual(['现金 ¥500', '古树普洱试饮装 1 份', '雪乡电子门票 1 张'])
    expect(rows[1]).toHaveTextContent('一片叶子背后的山 · 云岭茶舍（样板）')
    expect(text('prize-status')).toEqual(['待收 · 值 500 学分 · 编码 7K2F', '待领取 · 值 100 学分', '待发来 · 值 120 学分'])
    expect(text('prize-when')).toEqual(['收到后到结果页确认', '领取期限 12月31日', '发起方 12月5日前发来'])
    // The whole row is the link; the pass is a near-black row under the prize to collect only.
    expect(within(rows[1]).getByTestId('prize-open')).toHaveAttribute('href', '/result/a1')
    expect(within(rows[1]).getByTestId('pass-show')).toHaveTextContent('出示领奖码')
    expect(within(rows[1]).getByTestId('pass-show')).toHaveClass('bg-foreground', 'h-10', 'ml-[50px]')
    // P14 (⑨): the button is its words only, no QR mark before them.
    expect(within(rows[1]).getByTestId('pass-show').querySelector('svg')).toBeNull()
    expect(within(rows[0]).queryByTestId('pass-show')).toBeNull()
    expect(within(rows[2]).queryByTestId('pass-show')).toBeNull()
    expect(await screen.findByText('没有更多了')).toBeInTheDocument()
    await expectAccessible()
  })

  it('says there is nothing to collect (⑨b), and with the settled ones too, ⑦c\'s sentence (画板未画)', async () => {
    frameServer({ prizes: [] })
    window.history.replaceState(null, '', '/history/prizes')
    render(<App />)
    const empty = await screen.findByTestId('prizes-empty', {}, { timeout: 10_000 })
    expect(within(empty).getByRole('heading', { name: '没有待领的奖品' })).toBeInTheDocument()
    expect(empty).toHaveTextContent('你赢得的奖品会显示在这里，直到领取或处理完。')
    expect(within(empty).getByRole('link', { name: '去首页找知识问答' })).toHaveAttribute('href', '/')
    await userEvent.click(screen.getByRole('switch', { name: '包括已处理的奖品' }))
    expect(await screen.findByRole('heading', { name: '你还没有赢得奖品' })).toBeInTheDocument()
  })
})
