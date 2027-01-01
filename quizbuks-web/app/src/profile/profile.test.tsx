import { configureClient, i18n, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { frameServer, json } from '../test/frameServer'
import { heatLevel, heatWeeks } from './api'
import { coverScrolledAway } from './ProfilePage'
import { profileMessages } from './messages'

/*
 * T1, boards ⑮ (a taker who has answered) and ⑮e (one who has not), canvas v1796613468-6445: the words, their order
 * and where each part leads, in the boards' Chinese.
 */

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

const WALLET = { available: '0', totalEarned: '0', pendingCount: 0, pendingAmount: '0', inTransfer: '0', held: '0',
  heldOpen: '0', heldUntil: null, usable: false }

const today = new Date()
const iso = (daysAgo: number) => {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const ACTIVITY = { answered: 32, passed: 24, activeDays: 3, streak: 5,
  days: JSON.stringify([{ d: iso(9), n: 1 }, { d: iso(1), n: 2 }, { d: iso(0), n: 4 }]) }

const map = (over: Record<string, unknown>) => ({ treeId: 't1', ownerKind: 'SPONSOR', sponsorCompany: '云岭茶舍（样板）',
  sponsorAvatar: null, sponsorHandle: 'tea', name: JSON.stringify({ zh: '茶山' }), description: null, kind: 'SKILLS',
  nodes: 32, litNodes: 18, lastLitName: JSON.stringify({ zh: '古树茶' }), lastLitAt: '2026-12-01T00:00:00Z', ...over })

const MAPS = [
  map({}),
  map({ treeId: 't2', name: JSON.stringify({ zh: '茶客层级' }), kind: 'TIERS', nodes: 3, litNodes: 2,
    lastLitName: JSON.stringify({ zh: '中级茶客' }), lastLitAt: '2026-11-30T00:00:00Z' }),
  map({ treeId: 't3', sponsorCompany: '晨光咖啡（样板）', name: JSON.stringify({ zh: '咖啡' }), nodes: 9, litNodes: 4,
    lastLitName: JSON.stringify({ zh: '手冲' }), lastLitAt: '2026-11-29T00:00:00Z' }),
  map({ treeId: 't4', sponsorCompany: '山野书屋（样板）', name: JSON.stringify({ zh: '读书' }), nodes: 10, litNodes: 2,
    lastLitName: null, lastLitAt: '2026-11-01T00:00:00Z' }),
  map({ treeId: 't5', name: JSON.stringify({ zh: '诗词' }), nodes: 10, litNodes: 1, lastLitAt: '2026-10-01T00:00:00Z' }),
  // Nothing lit: not a skill of the taker's.
  map({ treeId: 't6', ownerKind: 'PLATFORM', sponsorCompany: null, name: JSON.stringify({ zh: '平台' }), nodes: 5,
    litNodes: 0, lastLitName: null, lastLitAt: null }),
]

const badge = (key: string, name: string, certificateId: string | null) => ({ key, achievementId: key,
  name: JSON.stringify({ zh: name }), description: null, issuerId: 's1', issuerName: '云岭茶舍（样板）', issuerHandle: 'tea',
  heldAt: '2026-11-01T00:00:00Z', litTreeId: 't1', litTreeName: null, litNodeId: 'n1', litNodeName: null,
  litPublicationName: null, certificateId })

const BADGES = [badge('b1', '古树茶寻访者', 'c1'), badge('b2', '冰雪旅行安全', null), badge('b3', '滇红入门', 'c3'),
  badge('b4', '手冲咖啡基础', null), badge('b5', '第五个', null)]

const sponsor = (id: string, company: string, attempts: number, tier: string | null, handle: string | null = id) => ({
  sponsorId: id, company, avatar: null, handle, attempts, lastAt: '2026-12-01T00:00:00Z',
  tier: tier ? JSON.stringify({ zh: tier }) : null })

const SPONSORS = [sponsor('s1', '云岭茶舍（样板）', 6, '中级茶客'), sponsor('s2', '晨光咖啡（样板）', 4, null),
  sponsor('s3', '雪乡文旅（样板）', 3, null, null), sponsor('s4', '山野书屋（样板）', 3, null),
  sponsor('s5', '老街面馆（样板）', 2, null)]

const attempt = (id: string, name: string, category: string, over: Record<string, unknown> = {}) => ({
  attemptId: id, publicationId: `p-${id}`, name, quizTitle: name, cover: null, kind: 'QUIZ', sponsorName: null,
  sponsorCompany: '云岭茶舍（样板）', sponsorAvatar: null, status: category === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'SUBMITTED',
  category, passed: category === 'PASSED', score: 3, fullScore: 3, reward: 0, rewardStatus: null,
  rewardMethod: 'PLATFORM', startedAt: new Date().toISOString(), submittedAt: new Date().toISOString(),
  deadline: new Date(Date.now() + 3600_000).toISOString(), ...over })

const HISTORY = [attempt('a1', '一片叶子背后的山', 'PASSED'), attempt('a2', '手冲的水温与时间', 'PASSED'),
  attempt('a3', '雪乡的一天怎么玩', 'FAILED'), attempt('a4', '更早的', 'PASSED')]

function server(options: {
  activity?: Record<string, unknown> | 'fail'
  maps?: unknown[]
  badges?: unknown[]
  sponsors?: unknown[]
  history?: Record<string, unknown>[]
  settings?: Record<string, unknown>
  never?: boolean
  place?: { countryCode: string; city: string }
} = {}) {
  return frameServer({
    wallet: WALLET,
    history: options.history ?? HISTORY,
    createdAt: '2026-06-15T00:00:00Z',
    place: options.place,
    extra: (path) => {
      const page = (items: unknown[]) => json(200, { items, offset: 0, limit: 50, total: items.length })
      if (options.never && path === '/api/queries/qb.app.activity') return new Promise<Response>(() => {}) as never
      switch (path) {
        case '/api/queries/qb.app.activity':
          return options.activity === 'fail' ? json(500, { status: 500, title: 'Failed' })
            : page([options.activity ?? ACTIVITY])
        case '/api/queries/qb.app.trees': return page(options.maps ?? MAPS)
        case '/api/queries/qb.app.achievements': return page(options.badges ?? BADGES)
        case '/api/queries/qb.app.frequent-sponsors': return page(options.sponsors ?? SPONSORS)
        case '/api/datasets/urn:jabiz:dataset:me:QbUserSettings/query':
          return json(200, { items: options.settings ? [{ id: 's', version: 1, attributes: options.settings }] : [],
            offset: 0, limit: 1 })
        default: return undefined
      }
    },
  })
}

async function open(path = '/account') {
  window.history.replaceState(null, '', path)
  render(<App />)
  return screen.findByTestId('profile', {}, { timeout: 3000 })
}

describe('the words of v289 in three languages (⑦e, ⑮)', () => {
  it('says 点亮的技能点 and 看全部 N 张技能图 as the board\'s table', () => {
    expect([profileMessages.zh, profileMessages.ja, profileMessages.en].map((m) => m.profile.numbers.lit))
      .toEqual(['点亮的技能点', '解放したスキル項目', 'Skill items unlocked'])
    expect(i18n.getFixedT('zh', 'app')('profile.skills.all', { count: 3 })).toBe('看全部 3 张技能图')
    expect(i18n.getFixedT('ja', 'app')('profile.skills.all', { count: 3 })).toBe('スキルマップを全部見る（3）')
    expect(i18n.getFixedT('en', 'app')('profile.skills.all', { count: 3 })).toBe('See all 3 skill maps')
  })
})

describe('the heat map (⑮)', () => {
  it('has four steps: none, one, two, three or more', () => {
    expect([0, 1, 2, 3, 7].map(heatLevel)).toEqual([0, 1, 2, 3, 3])
  })

  it('is 12 columns of 7 days, Monday first, the last column the week of today', () => {
    const wednesday = new Date(2026, 11, 2) // 2026-12-02, a Wednesday
    const weeks = heatWeeks([{ d: '2026-12-02', n: 3 }, { d: '2026-11-30', n: 1 }, { d: '2026-09-14', n: 2 }], wednesday)
    expect(weeks).toHaveLength(12)
    expect(weeks.every((week) => week.length === 7)).toBe(true)
    // The last week: Monday 30 Nov (1), Tuesday (0), Wednesday today (3), and the four days to come.
    expect(weeks[11]).toEqual([1, 0, 3, null, null, null, null])
    // The first column starts on Monday 14 September, 11 weeks before.
    expect(weeks[0][0]).toBe(2)
  })
})

describe('the profile (⑮)', () => {
  it('names the city in the interface\'s language, whichever it was picked in', async () => {
    await i18n.changeLanguage('en')
    server({ place: { countryCode: 'US', city: '纽约' } })
    const page = await open()
    expect(within(page).getByTestId('profile-meta')).toHaveTextContent('New YorkJoined June 2026')
    // The address is the drawer's and the settings', never the profile's.
    expect(page).not.toHaveTextContent('kai@example.com')
  })

  it('starts with the banner, the picture, share and edit; the name and the line under it', async () => {
    server()
    const page = await open()
    expect(within(page).getByTestId('profile-banner')).toBeInTheDocument()
    expect(within(page).getByTestId('profile-avatar')).toBeInTheDocument()
    expect(within(page).getByTestId('profile-share')).toHaveAccessibleName('分享主页')
    expect(within(page).getByTestId('profile-edit')).toHaveTextContent('编辑资料')
    expect(within(page).getByTestId('profile-edit')).toHaveAttribute('href', '/account/profile')
    expect(within(page).getByTestId('profile-name')).toHaveTextContent('Kai')
    // No city: the country's name; joined in month and year; the streak on a line of its own (2027-01-02).
    expect(within(page).getByTestId('profile-place')).toHaveTextContent('日本')
    expect(within(page).getByTestId('profile-joined')).toHaveTextContent('2026年6月加入')
    expect(within(page).getByTestId('profile-streak')).toHaveTextContent('已连续学习 5 天')
    expect(within(page).getByTestId('profile-meta')).not.toContainElement(within(page).getByTestId('profile-streak'))
    // Board ⑦e2a (v292): no top bar, no second avatar; the cover at the top, ← floating over it in the avatar's slot.
    expect(screen.queryByTestId('area-header')).toBeNull()
    expect(screen.queryByTestId('head-avatar')).toBeNull()
    expect(screen.queryByTestId('page-lead')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^主页$/)
    const back = within(page).getByTestId('head-back')
    expect(back).toHaveAccessibleName('返回')
    expect(back).toHaveAttribute('data-floating', 'true')
    expect(within(page).getByTestId('profile-top').compareDocumentPosition(within(page).getByTestId('profile-banner')))
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(within(page).getByTestId('profile-scrolled-bar')).toHaveAttribute('data-shown', 'false')
  })

  it('fades a thin bar in over the page once the cover is scrolled away, moving nothing (⑦e2a)', async () => {
    server()
    const page = await open()
    const top = within(page).getByTestId('profile-top')
    const bar = within(page).getByTestId('profile-scrolled-bar')
    const back = within(page).getByTestId('head-back')
    // The bar and ← sit in a sticky box of no height: they lie over the page and push nothing under them.
    expect(top).toHaveClass('sticky', 'top-0', 'h-0')
    expect(bar).toHaveClass('absolute', 'top-0', 'h-(--x-header)', 'opacity-0')
    const banner = within(page).getByTestId('profile-banner')
    const before = [...page.querySelectorAll('[data-testid]')].map((node) => node.getAttribute('data-testid'))
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 150 - 53 })
    act(() => { window.dispatchEvent(new Event('scroll')) })
    expect(bar).toHaveAttribute('data-shown', 'true')
    expect(bar).toHaveClass('opacity-100')
    expect(within(bar).getByTestId('profile-bar-name')).toHaveTextContent('Kai')
    expect(within(bar).getByTestId('profile-bar-answered')).toHaveTextContent(/^答过 \d+$/)
    // ← is the same button in the same place; only its circle goes.
    expect(within(page).getByTestId('head-back')).toBe(back)
    expect(back).toHaveAttribute('data-floating', 'false')
    expect(within(page).getByTestId('profile-banner')).toBe(banner)
    expect([...page.querySelectorAll('[data-testid]')].map((node) => node.getAttribute('data-testid'))).toEqual(before)
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 })
    act(() => { window.dispatchEvent(new Event('scroll')) })
    expect(bar).toHaveAttribute('data-shown', 'false')
    expect(back).toHaveAttribute('data-floating', 'true')
  })

  it('shows the bar from the moment the cover is under the bar\'s place', () => {
    expect(coverScrolledAway(0)).toBe(false)
    expect(coverScrolledAway(96)).toBe(false)
    expect(coverScrolledAway(97)).toBe(true)
  })

  it('has the four numbers, each a link to the page that has them', async () => {
    server()
    const page = await open()
    const numbers = within(page).getByTestId('profile-numbers')
    // ⑮e: a 16 px corner, written out (the brand's theme steps are square).
    expect(numbers).toHaveClass('rounded-[16px]')
    await waitFor(() => expect(within(numbers).getAllByRole('link').map((link) => link.textContent)).toEqual(
      ['32答过', '24合格', '27点亮的技能点', '5成就']))
    expect(within(numbers).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(
      ['/history', '/history/finished', '/maps', '/account/certificates'])
    expect(within(numbers).getByTestId('profile-number-passed-value')).toHaveClass('text-primary')
    expect(within(numbers).getByTestId('profile-number-achievements-value')).toHaveClass('text-qb-reward-foreground')
  })

  it('draws the last 12 weeks, darker the more answered that day', async () => {
    server()
    const page = await open()
    const heat = within(page).getByTestId('profile-heatmap')
    expect(heat).toHaveTextContent('最近 12 周')
    expect(within(heat).getByTestId('profile-active-days')).toHaveTextContent('答了 3 天')
    expect(within(heat).getByTestId('profile-heat-legend'))
      .toHaveTextContent(/^颜色越深，那天答得越多 · 最右一列是本周（到今天）少多$/)
    // v289: across the whole width, twelve equal columns of seven, each from the top (the current week lines up).
    expect(within(heat).getByTestId('profile-heat-grid')).toHaveClass('grid-cols-12', 'w-full', 'items-start')
    const weeks = within(heat).getAllByTestId('profile-heat-week')
    expect(weeks.map((week) => within(week).getAllByTestId('profile-heat-day').length)).toEqual(Array(12).fill(7))
    const cells = within(heat).getAllByTestId('profile-heat-day')
    expect(cells).toHaveLength(84)
    expect(cells[0]).toHaveClass('aspect-square', 'w-full')
    const levels = cells.map((cell) => cell.getAttribute('data-level'))
    expect(levels.filter((level) => level === '3')).toHaveLength(1)
    expect(levels.filter((level) => level === '2')).toHaveLength(1)
    expect(levels.filter((level) => level === '1')).toHaveLength(1)
  })

  it('lists four skills, the last lit first, with who drew them and what was lit last; a tier says the tier', async () => {
    server()
    const page = await open()
    const skills = await within(page).findByTestId('profile-skills')
    expect(skills).toHaveTextContent('技能点亮 27 个，在 5 个领域')
    const rows = within(skills).getAllByTestId('profile-skill')
    expect(rows.map((row) => row.textContent)).toEqual([
      '56%茶山 18/32云岭茶舍（样板） · 最近点亮「古树茶」',
      '67%茶客层级 2/3云岭茶舍（样板） · 你是中级茶客',
      '44%咖啡 4/9晨光咖啡（样板） · 最近点亮「手冲」',
      '20%读书 2/10山野书屋（样板）',
    ])
    expect(rows[0]).toHaveAttribute('href', '/maps/t1')
    expect(within(skills).getByTestId('profile-skills-all')).toHaveTextContent('看全部 5 张技能图')
    expect(within(skills).getByTestId('profile-skills-all')).toHaveAttribute('href', '/maps')
  })

  it('shows four badges, gold with a certificate, and the way to all of them', async () => {
    server()
    const page = await open()
    const section = await within(page).findByTestId('profile-achievements')
    expect(section).toHaveTextContent('成就5 个')
    const badges = within(section).getAllByTestId('profile-badge')
    expect(badges.map((b) => [b.textContent, b.getAttribute('data-tone'), b.getAttribute('href')])).toEqual([
      ['古树茶寻访者', 'gold', '/account/certificates/c1'],
      ['冰雪旅行安全', 'gold', '/account/certificates'],
      ['滇红入门', 'gold', '/account/certificates/c3'],
      ['手冲咖啡基础', 'gold', '/account/certificates'],
    ])
    expect(within(section).getByTestId('profile-achievements-all')).toHaveTextContent('看全部 5 个成就')
  })

  it('lists three Sponsors with the tier, and shows the rest in place', async () => {
    server()
    const page = await open()
    const section = await within(page).findByTestId('profile-sponsors')
    expect(section).toHaveTextContent('常去的发起方')
    let rows = within(section).getAllByTestId('profile-sponsor')
    expect(rows.map((row) => row.textContent)).toEqual(['云云岭茶舍（样板）中级茶客答过 6 次', '晨晨光咖啡（样板）答过 4 次',
      '雪雪乡文旅（样板）答过 3 次'])
    expect(rows[0]).toHaveAttribute('href', '/s/s1')
    // Every row opens and ends in › (#925 review); with no published page, the search for the Sponsor's name.
    expect(rows.map((row) => row.tagName)).toEqual(['A', 'A', 'A'])
    for (const row of rows) expect(row.querySelector('svg.lucide-chevron-right')).not.toBeNull()
    expect(rows[2]).toHaveAttribute('href', `/search?q=${encodeURIComponent('雪乡文旅（样板）')}`)
    await userEvent.click(within(section).getByTestId('profile-sponsors-more'))
    expect(screen.queryByText('还有 2 个发起方')).toBeNull()
    rows = within(section).getAllByTestId('profile-sponsor')
    expect(rows).toHaveLength(5)
    expect(within(section).queryByTestId('profile-sponsors-more')).toBeNull()
  })

  it('names the more Sponsors as the board does', async () => {
    server()
    const page = await open()
    expect(await within(page).findByTestId('profile-sponsors-more')).toHaveTextContent('还有 2 个发起方')
  })

  it('lists the three latest attempts, each to its result, and the way to all of them', async () => {
    server()
    const page = await open()
    const recent = await within(page).findByTestId('profile-recent')
    const rows = within(recent).getAllByTestId('profile-recent-row')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('一片叶子背后的山云岭茶舍（样板） · 今天')
    expect(rows.map((row) => within(row).getByTestId('profile-recent-state').textContent)).toEqual(['合格', '合格', '未合格'])
    expect(rows[0]).toHaveAttribute('href', '/result/a1')
    // ⑦c 7: no cover, so the thumbnail is the Sponsor's round picture (their initial), as on 已答.
    expect(within(rows[0]).getByTestId('thumb-blank')).toHaveTextContent('云')
    expect(within(recent).getByTestId('profile-recent-all')).toHaveTextContent('看全部 4 次')
    expect(within(recent).getByTestId('profile-recent-all')).toHaveAttribute('href', '/history')
  })

  it('keeps the boards\' order of the sections', async () => {
    server()
    const page = await open()
    await within(page).findByTestId('profile-recent')
    const order = ['profile-numbers', 'profile-heatmap', 'profile-skills', 'profile-achievements', 'profile-sponsors',
      'profile-recent'].map((id) => within(page).getByTestId(id))
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('never says 我的', async () => {
    server()
    const page = await open()
    await within(page).findByTestId('profile-recent')
    expect(document.body.textContent).not.toContain('我的')
    expect(document.body.textContent).not.toContain('顾客')
  })

  it('shares the public page when it is on, and opens its setting when it is off', async () => {
    server({ settings: { publicHandle: 'kai', publicPage: true } })
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    const page = await open()
    await waitFor(() => expect(within(page).getByTestId('profile-share')).toHaveAttribute('data-share', 'page'))
    await userEvent.click(within(page).getByTestId('profile-share'))
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: expect.stringContaining('/u/kai') }))
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
  })

  it('opens the setting of the public page when it is off', async () => {
    server({ settings: { publicHandle: 'kai', publicPage: false } })
    const page = await open()
    await waitFor(() => expect(within(page).getByTestId('profile-share')).toHaveAttribute('href', '/account/certificates'))
  })

  it('passes axe in light and dark', async () => {
    server()
    const page = await open()
    await within(page).findByTestId('profile-recent')
    await expectAccessible()
    document.documentElement.classList.add('dark')
    try {
      await expectAccessible()
    } finally {
      document.documentElement.classList.remove('dark')
    }
  })
})

describe('the profile with nothing yet (⑮e)', () => {
  it('has noughts, the green sentence, both empty sentences and the way to the home page', async () => {
    server({ activity: { answered: 0, passed: 0, activeDays: 0, streak: 0, days: '[]' }, maps: [MAPS[5]], badges: [],
      sponsors: [], history: [] })
    const page = await open()
    expect(within(page).getByTestId('profile-meta')).toHaveTextContent('日本2026年6月加入')
    expect(within(page).queryByTestId('profile-streak')).toBeNull()
    const numbers = within(page).getByTestId('profile-numbers')
    expect(within(numbers).getAllByRole('link').map((link) => link.textContent)).toEqual(
      ['0答过', '0合格', '0点亮的技能点', '0成就'])
    expect(within(page).getByTestId('profile-active-days')).toHaveTextContent('答了题，这里会变绿')
    expect(within(page).getAllByTestId('profile-heat-day').every((cell) => ['0', 'future'].includes(
      cell.getAttribute('data-level') ?? ''))).toBe(true)
    expect(within(page).getByTestId('profile-skills-empty')).toHaveTextContent('技能还没有点亮的技能。')
    expect(within(page).getByTestId('profile-achievements-empty')).toHaveTextContent('成就还没有成就。')
    expect(within(page).getByTestId('profile-to-feed')).toHaveTextContent('去首页找知识问答')
    expect(within(page).getByTestId('profile-to-feed')).toHaveAttribute('href', '/')
    // Nothing to list: no Sponsors and no attempts sections.
    await waitFor(() => expect(within(page).queryByTestId('profile-sponsors')).toBeNull())
    expect(within(page).queryByTestId('profile-recent')).toBeNull()
    await expectAccessible()
  })

  it('says only the empty one\'s sentence when the other has rows, with no way to the home page', async () => {
    server({ badges: [] })
    const page = await open()
    expect(await within(page).findByTestId('profile-skills')).toBeInTheDocument()
    expect(within(page).getByTestId('profile-achievements-empty')).toHaveTextContent('还没有成就。')
    expect(within(page).queryByTestId('profile-to-feed')).toBeNull()
  })
})

describe('loading and errors (⑦d)', () => {
  it('shows grey shapes, not a spinner, while the first reads come', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      server({ never: true })
      window.history.replaceState(null, '', '/account')
      render(<App />)
      await screen.findByTestId('profile-loading')
      await vi.advanceTimersByTimeAsync(400)
      await waitFor(() => expect(screen.getByTestId('profile-loading')).toHaveAttribute('data-phase', 'shown'))
      expect(screen.getByTestId('profile-loading').querySelectorAll('[data-bone]').length).toBeGreaterThan(3)
      expect(screen.queryByRole('progressbar')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says why the page could not be read and offers to retry', async () => {
    server({ activity: 'fail' })
    window.history.replaceState(null, '', '/account')
    render(<App />)
    expect(await screen.findByTestId('profile-error')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument()
  })
})

describe('the old addresses of My page', () => {
  it.each([
    ['/account?tab=answered', '/history'],
    ['/account?tab=kudos', '/wallet'],
    ['/account?tab=certificates', '/account/certificates'],
    ['/account?tab=maps', '/maps'],
    ['/account?tab=referrals', '/referrals'],
  ])('%s leads to %s', async (from, to) => {
    server()
    window.history.replaceState(null, '', from)
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe(to))
  })
})
