import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { frameServer } from '../test/frameServer'
import { fixDay } from '../test/fixedDay'

// The dates these rows show hold on one day, not on the day the tests run (Q123d).
fixDay()

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(async () => {
  session.clear()
  session.store('access', 'refresh')
  await changeLanguage('zh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  await changeLanguage('en')
})

const NOW = Date.now()
const iso = (ms: number) => new Date(ms).toISOString()
/** Noon of the device's day `n` days from today: "还剩 n 天" however late it is now. */
const inDays = (n: number) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12).toISOString() }

function attempt(over: Record<string, unknown> = {}): Record<string, unknown> {
  return { attemptId: 'a1', publicationId: 'p1', name: '一片叶子背后的山', quizTitle: '', cover: null, kind: 'SCORED',
    sponsorName: null, sponsorCompany: '云岭茶舍（样板）', sponsorAvatar: null, status: 'SUBMITTED', category: 'PASSED',
    passed: true, score: 45, fullScore: 50, reward: 100, rewardStatus: 'REDEEM', rewardMethod: 'OFFLINE_REDEEM',
    cashRewardId: null, cashStatus: null, cashCode: null, redeemStatus: 'DUE', redeemExpiresAt: inDays(28),
    digitalPrizeId: null, digitalStatus: null, digitalSendBy: null, redeemDescription: '试饮装', digitalDescription: null,
    maxReward: 100, offerRedeem: null, offerDigital: null, answeredCount: 10, questionTotal: 10,
    startedAt: iso(NOW - 60_000), submittedAt: iso(NOW - 30_000), deadline: iso(NOW - 10_000), ...over }
}

/** ⑥'s five rows (v149), with the data of the board. */
const BOARD = [
  attempt(),
  attempt({ attemptId: 'a2', publicationId: 'p2', name: '体验豪华大力吹风机', sponsorCompany: 'cactify0515',
    category: 'IN_PROGRESS', status: 'IN_PROGRESS', passed: null, score: null, rewardStatus: null, rewardMethod: 'PLATFORM',
    redeemStatus: null, redeemExpiresAt: null, redeemDescription: null, maxReward: 300, answeredCount: 4,
    questionTotal: 10, submittedAt: null, deadline: iso(NOW + 2.5 * 60_000) }),
  attempt({ attemptId: 'a3', publicationId: 'p3', name: '辣度、分量、浇头，你怎么选？', kind: 'SURVEY',
    sponsorCompany: '老街面馆（样板）', score: null, reward: 50, rewardStatus: 'PAID', rewardMethod: 'PLATFORM',
    redeemStatus: null, redeemDescription: null, startedAt: '2026-11-27T03:00:00Z', submittedAt: '2026-11-27T03:10:00Z' }),
  attempt({ attemptId: 'a4', publicationId: 'p4', name: '雪乡的一天怎么玩', sponsorCompany: '雪乡文旅（样板）',
    category: 'FAILED', passed: false, score: 30, rewardStatus: null, redeemStatus: null,
    startedAt: '2026-11-20T03:00:00Z', submittedAt: '2026-11-20T03:10:00Z' }),
  attempt({ attemptId: 'a5', publicationId: 'p5', name: 'thinkpius 无线蓝牙耳机，轻若无物', sponsorCompany: 'LENOVO',
    score: 50, rewardStatus: 'PAID', rewardMethod: 'PLATFORM', redeemStatus: null,
    startedAt: '2026-11-03T03:00:00Z', submittedAt: '2026-11-03T03:10:00Z' }),
]

const texts = (rows: HTMLElement[], id: string) => rows.map((row) => within(row).queryByTestId(id)?.textContent?.replace(/\s/g, ' ') ?? null)

describe('记录 ⑥ (Q121d; Q127 renamed it from 已答)', () => {
  it('draws the five rows of the board: badge, name, sponsor and day, state, and the line with its pill', async () => {
    frameServer({ history: BOARD })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    const rows = await screen.findAllByTestId('history-row', {}, { timeout: 10_000 })
    expect(texts(rows, 'history-badge')).toEqual(['45/50', '4/10 题', '问卷', '30/50', '50/50'])
    expect(texts(rows, 'history-name')).toEqual(BOARD.map((row) => row.name))
    expect(texts(rows, 'history-meta')).toEqual(['云岭茶舍（样板） · 今天', 'cactify0515 · 今天',
      '老街面馆（样板） · 11月27日', '雪乡文旅（样板） · 11月20日', 'LENOVO · 11月3日'])
    expect(texts(rows, 'history-state')).toEqual(['合格', '进行中 · 还剩 3 分钟', '已提交 · 50 学分已到账', '未合格',
      '合格 · 100 学分已到账'])
    expect(rows.map((row) => within(row).getByTestId('history-state').dataset.tone))
      .toEqual(['primary', 'warning', 'primary', 'muted', 'primary'])
    expect(texts(rows, 'history-line-text')).toEqual(['试饮装 · 值 100 学分 · 还剩 28 天', '最高 300 学分', null, null, null])
    expect(texts(rows, 'history-action')).toEqual(['领取', '继续答题', null, null, null])
    // The prize's line in the reward's gold, the attempt's in grey.
    expect(within(rows[0]).getByTestId('history-line')).toHaveClass('text-qb-reward-foreground')
    expect(within(rows[1]).getByTestId('history-line')).toHaveClass('text-muted-foreground')
    // The upper half leads to the result; while unfinished, to the start page (Q5); the prize's line to the result.
    expect(within(rows[0]).getByTestId('history-open')).toHaveAttribute('href', '/result/a1')
    expect(within(rows[1]).getByTestId('history-open')).toHaveAttribute('href', '/p/p2')
    expect(within(rows[0]).getByTestId('history-line')).toHaveAttribute('href', '/result/a1')
    expect(within(rows[1]).getByTestId('history-line').tagName).toBe('BUTTON')
    // Cover on the left, 136 × 77; the name in bold.
    expect(within(rows[0]).getByTestId('history-cover')).toHaveClass('w-(--x-answered-cover-width)')
    expect(within(rows[0]).getByTestId('history-name')).toHaveClass('font-bold', 'line-clamp-2')
    // Decision 4: the end of the list says so.
    expect(await screen.findByText('没有更多了', {}, { timeout: 5_000 })).toBeInTheDocument()
    await expectAccessible()
  })

  it('names every quiz by its Sponsor\'s company, the official one\'s too (v277), never the contact person (T3)', async () => {
    frameServer({ history: [
      attempt({ attemptId: 'c1', sponsorName: '林小姐', sponsorCompany: '云岭茶舍（样板）' }),
      attempt({ attemptId: 'c2', sponsorName: '平台', sponsorCompany: '好好学习吧平台官方', treeOwnerKind: 'PLATFORM' }),
    ] })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    const rows = await screen.findAllByTestId('history-row', {}, { timeout: 10_000 })
    expect(texts(rows, 'history-meta')).toEqual(['云岭茶舍（样板） · 今天', '好好学习吧平台官方 · 今天'])
  })

  it('writes the states the board does not draw in the same words (Q6, 画板未画)', async () => {
    frameServer({ history: [
      attempt({ attemptId: 'b1', category: 'TIMED_OUT', status: 'IN_PROGRESS', answeredCount: 4, score: null, rewardStatus: null }),
      attempt({ attemptId: 'b2', rewardStatus: 'PENDING', redeemStatus: null }),
      attempt({ attemptId: 'b3', redeemStatus: 'REDEEMED' }),
      attempt({ attemptId: 'b4', rewardStatus: 'CASH', rewardMethod: 'SPONSOR_CASH', redeemStatus: null, cashStatus: 'DUE',
        cashCode: '7K2F', reward: 500 }),
      attempt({ attemptId: 'b5', rewardStatus: 'DIGITAL', rewardMethod: 'DIGITAL_PRIZE', redeemStatus: null,
        digitalStatus: 'DELIVERED', digitalDescription: '雪乡电子门票 1 张', reward: 120 }),
      attempt({ attemptId: 'b6', category: 'IN_PROGRESS', status: 'IN_PROGRESS', rewardStatus: null, redeemStatus: null,
        offerRedeem: '门票 1 张', maxReward: 300, answeredCount: 2, deadline: iso(NOW + 9.5 * 60_000) }),
    ] })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    const rows = await screen.findAllByTestId('history-row', {}, { timeout: 10_000 })
    expect(texts(rows, 'history-badge')).toEqual(['4/10 题', '45/50', '45/50', '45/50', '45/50', '2/10 题'])
    expect(texts(rows, 'history-state')).toEqual(['时间到了 · 已按保存的答案交卷', '合格 · 100 学分待发放', '合格 · 奖品已领',
      '合格', '合格', '进行中 · 还剩 10 分钟'])
    expect(texts(rows, 'history-line-text')).toEqual([null, null, null, '现金奖励 · 值 500 学分 · 编码 7K2F',
      '雪乡电子门票 1 张 · 值 120 学分 · 已发来', '门票 1 张 · 值 300 学分'])
    expect(texts(rows, 'history-action')).toEqual([null, null, null, '确认收到', '查看', '继续答题'])
  })

  it('lists the finished ones and those whose time is up under 已完成, only those in progress under 未完成 (⑥c ⑥d)', async () => {
    const timedOut = attempt({ attemptId: 'a6', publicationId: 'p6', name: '冬天去雪乡要注意什么', category: 'TIMED_OUT',
      status: 'IN_PROGRESS', passed: null, score: null, rewardStatus: null, redeemStatus: null, answeredCount: 4,
      submittedAt: null })
    const { queries } = frameServer({ history: [...BOARD, timedOut] })
    window.history.replaceState(null, '', '/history/finished')
    const { unmount } = render(<App />)
    await waitFor(() => expect(screen.getAllByTestId('history-row').map((row) => row.dataset.category))
      .toEqual(['PASSED', 'PASSED', 'FAILED', 'PASSED', 'TIMED_OUT']), { timeout: 10_000 })
    const rows = screen.getAllByTestId('history-row')
    expect(within(rows[4]).getByTestId('history-state')).toHaveTextContent('时间到了 · 已按保存的答案交卷')
    expect(queries('qb.app.history').some((call) => JSON.stringify(call.body)
      .includes('"values":["PASSED","FAILED","TIMED_OUT"]'))).toBe(true)
    unmount()

    window.history.replaceState(null, '', '/history/unfinished')
    render(<App />)
    await waitFor(() => expect(screen.getAllByTestId('history-row').map((row) => row.dataset.category))
      .toEqual(['IN_PROGRESS']), { timeout: 10_000 })
    expect(texts(screen.getAllByTestId('history-row'), 'history-action')).toEqual(['继续答题'])
  })

  it('has one button in the top bar, search, and no Sponsor account even for a Sponsor (⑦e, v289)', async () => {
    frameServer({ history: BOARD, sponsor: true })
    window.history.replaceState(null, '', '/history')
    const { unmount } = render(<App />)
    const tools = await screen.findByTestId('history-tools', {}, { timeout: 10_000 })
    expect(within(tools).getByRole('button', { name: '搜索记录' })).toHaveAttribute('aria-expanded', 'false')
    expect(within(tools).getAllByRole('button')).toHaveLength(1)
    expect(screen.getByTestId('head-title')).toHaveTextContent('记录')
    expect(screen.queryByTestId('history-sponsor')).toBeNull()
    unmount()

    // The prizes (⑨): the bar's name is 奖品 and at its right only the prizes' own 「搜索奖品」, not the answered list's.
    window.history.replaceState(null, '', '/history/prizes')
    const prizes = render(<App />)
    await waitFor(() => expect(screen.getByTestId('head-title')).toHaveTextContent('奖品'), { timeout: 10_000 })
    const prizeTools = within(screen.getByTestId('history-tools'))
    expect(prizeTools.getAllByRole('button')).toHaveLength(1)
    expect(prizeTools.getByTestId('prizes-search-open')).toHaveAccessibleName('搜索奖品')
    expect(screen.queryByRole('link', { name: '搜索记录' })).toBeNull()
    prizes.unmount()

    window.history.replaceState(null, '', '/history?search=1')
    render(<App />)
    expect(await screen.findByTestId('history-search', {}, { timeout: 10_000 })).toBeInTheDocument()
  })

  it('lists a video watched among the attempts, by the moment of each (⑥v)', async () => {
    const view = (over: Record<string, unknown>) => ({ entry: 'VIEW', attemptId: null, kind: 'VIDEO', category: 'VIEWED',
      status: 'VIEWED', cover: null, quizTitle: '', sponsorName: null, sponsorAvatar: null, passed: null, score: null,
      fullScore: 0, reward: null, rewardStatus: null, rewardMethod: 'NONE', video: 'https://www.youtube.com/embed/abc',
      videoVertical: false, ...over })
    const rowsOf = [
      { ...BOARD[0], entry: 'ATTEMPT', rowId: 'a1', at: BOARD[0].startedAt },
      view({ rowId: 'w1', publicationId: 'v1', name: '春茶采摘的一天', sponsorCompany: '云岭茶舍（样板）',
        videoDurationSec: 72, at: iso(NOW - 90_000) }),
      { ...BOARD[1], entry: 'ATTEMPT', rowId: 'a2', at: BOARD[1].startedAt },
      view({ rowId: 'w2', publicationId: 'v2', name: '怎样把好好学习吧放到手机桌面', sponsorCompany: '好好学习吧平台官方',
        videoDurationSec: 48, at: '2026-12-20T03:00:00Z' }),
      { ...BOARD[2], entry: 'ATTEMPT', rowId: 'a3', at: BOARD[2].startedAt },
    ]
    frameServer({ history: rowsOf })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    const rows = await screen.findAllByTestId('history-row', {}, { timeout: 10_000 })
    expect(rows.map((row) => row.dataset.entry)).toEqual(['ATTEMPT', 'VIEW', 'ATTEMPT', 'VIEW', 'ATTEMPT'])
    expect(texts(rows, 'history-name')).toEqual(['一片叶子背后的山', '春茶采摘的一天', '体验豪华大力吹风机',
      '怎样把好好学习吧放到手机桌面', '辣度、分量、浇头，你怎么选？'])
    // A watched video: ▶ and its length on the picture, the sponsor and the day, 「看过」 in grey; no line, no pill.
    expect(texts(rows, 'history-badge')).toEqual(['45/50', '1:12', '4/10 题', '0:48', '问卷'])
    expect(texts(rows, 'history-state')).toEqual(['合格', '看过', '进行中 · 还剩 3 分钟', '看过', '已提交 · 50 学分已到账'])
    expect(texts(rows, 'history-meta')[1]).toBe('云岭茶舍（样板） · 今天')
    expect(texts(rows, 'history-meta')[3]).toBe('好好学习吧平台官方 · 12月20日')
    for (const at of [1, 3]) {
      expect(within(rows[at]).getByTestId('history-state')).toHaveAttribute('data-tone', 'muted')
      expect(within(rows[at]).getByTestId('history-play')).toBeInTheDocument()
      expect(within(rows[at]).queryByTestId('history-line')).toBeNull()
      expect(within(rows[at]).queryByTestId('history-action')).toBeNull()
    }
    expect(within(rows[0]).queryByTestId('history-play')).toBeNull()
    // The whole row opens the video (the video mode, from this one); the same size of picture as an attempt's.
    expect(within(rows[1]).getByTestId('history-open')).toHaveAttribute('href', '/p/v1')
    expect(within(rows[1]).getByTestId('history-cover').className).toBe(within(rows[0]).getByTestId('history-cover').className)
    await expectAccessible()
  })

  it('keeps the watched videos out of the three other tabs, which filter by category (⑥v)', async () => {
    const { queries } = frameServer({ history: [] })
    for (const [path, values] of [['/history/finished', '"values":["PASSED","FAILED","TIMED_OUT"]'],
      ['/history/unfinished', '"values":["IN_PROGRESS"]']] as const) {
      window.history.replaceState(null, '', path)
      const { unmount } = render(<App />)
      await screen.findByTestId('history-empty', {}, { timeout: 10_000 })
      expect(queries('qb.app.history').some((call) => JSON.stringify(call.body).includes(values)), path).toBe(true)
      unmount()
    }
  })

  it('is named 记录 / 履歴 / History, the page and its place in the menu alike', async () => {
    for (const [language, name] of [['zh', '记录'], ['ja', '履歴'], ['en', 'History']] as const) {
      await changeLanguage(language)
      frameServer({ history: [] })
      window.history.replaceState(null, '', '/history')
      const { unmount } = render(<App />)
      await waitFor(() => expect(screen.getByTestId('head-title')).toHaveTextContent(name), { timeout: 10_000 })
      expect(screen.getAllByRole('link', { name }).length).toBeGreaterThan(0)
      unmount()
    }
  })

  it('says there is nothing yet, with the way to the home (⑥b)', async () => {
    frameServer({ history: [] })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    const empty = await screen.findByTestId('history-empty', {}, { timeout: 10_000 })
    expect(within(empty).getByRole('heading', { name: '还没有记录' })).toBeInTheDocument()
    expect(empty).toHaveTextContent('你答过的知识问答和看过的视频会显示在这里。')
    expect(within(empty).getByRole('link', { name: '去首页找知识问答' })).toHaveAttribute('href', '/')
    await expectAccessible()
  })

  it('says so in a sentence when a tab has none (Q7, 画板未画)', async () => {
    frameServer({ history: [] })
    window.history.replaceState(null, '', '/history/unfinished')
    render(<App />)
    const empty = await screen.findByTestId('history-empty', {}, { timeout: 10_000 })
    expect(within(empty).getByRole('heading', { name: '没有进行中的知识问答' })).toBeInTheDocument()
    expect(within(empty).getByRole('link', { name: '去首页找知识问答' })).toBeInTheDocument()
  })
})
