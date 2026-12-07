import { configureClient, i18n, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../messages'
import type { FeedCard } from '../../qb/play'
import { skillMap } from '../../qb/tree/skill'
import { graphOf, statesOf } from '../../qb/tree/states'
import { bigNumber, ContribView, joinedText, monthLabel } from './ContribTab'
import { howOf, ladderOf, SystemTab } from './SystemTab'
import type { SiteAchievement, SponsorContrib } from './api'

/*
 * T4b: the boards ㉑c 贡献 and ㉑d 体系 (taker canvas v226), their Chinese words and order, as tests. The boards'
 * "today" is 12月2日 14:00.
 */

const local = (month: number, day: number, hour = 12) => new Date(2026, month - 1, day, hour).toISOString()
const AT = local(12, 2, 14)
const HANDLE = 'yunling'
const COMPANY = '云岭茶舍（样板）'

type Rows = Record<string, unknown>[]

const zh = (text: string) => JSON.stringify({ zh: text, en: text })

/** ㉑d's 茶客层级: 初级 lit by a pass, 中级 by 初级 and two achievements, 高级 by 中级, one more achievement and a pass. */
const TIER_ROWS: Rows = [
  { treeId: 'tiers', kind: 'TIERS', ownerKind: 'SPONSOR', treeName: zh('茶客层级'), nodeId: 'basic', seq: 1,
    name: zh('初级茶客'), description: zh('知道普洱、滇红是怎么来的。'), condition: JSON.stringify({ passed: true }),
    lit: true, litAt: local(9, 18), unmet: '[]', refs: '[]', achievements: '[]' },
  { treeId: 'tiers', kind: 'TIERS', ownerKind: 'SPONSOR', treeName: zh('茶客层级'), nodeId: 'middle', seq: 2,
    name: zh('中级茶客'), description: zh('分得清古树与台地、生茶与熟茶。'),
    condition: JSON.stringify({ op: 'ALL', items: [{ node: 'basic' }, { achievement: 'puer' }, { achievement: 'dianhong' }] }),
    lit: true, litAt: local(11, 15), unmet: '[]', refs: '[]',
    achievements: JSON.stringify([
      { achievement: 'puer', name: { zh: '普洱茶入门' }, held: true, beforeAnswer: false, grantedBy: [] },
      { achievement: 'dianhong', name: { zh: '滇红入门' }, held: true, beforeAnswer: false, grantedBy: [] }]) },
  { treeId: 'tiers', kind: 'TIERS', ownerKind: 'SPONSOR', treeName: zh('茶客层级'), nodeId: 'high', seq: 3,
    name: zh('高级茶客'), description: zh('能说出山头、年份和仓储的门道。'),
    condition: JSON.stringify({ op: 'ALL', items: [{ node: 'middle' }, { achievement: 'garden' }, { passed: true }] }),
    lit: false, litAt: null, unmet: '[]', refs: '[]',
    achievements: JSON.stringify([
      { achievement: 'garden', name: { zh: '茶园半熟人' }, held: false, beforeAnswer: false, grantedBy: [] }]) },
]

const card = (publicationId: string, name: string) => ({ publicationId, name } as FeedCard)

describe('board ㉑d 体系: the ladder (pure)', () => {
  const graph = graphOf(TIER_ROWS)!
  const map = skillMap(graph, statesOf(graph, new Set()))
  const ladder = ladderOf(map, new Map([['basic', [card('p1', '古树茶入门'), card('p2', '滇红')]],
    ['middle', [card('p3', '普洱')]], ['high', [card('p4', '高级茶客品鉴')]]]))

  it('is on the last level lit, and the next is the first not lit', () => {
    expect(ladder.tiers.map((tier) => tier.lit)).toEqual([true, true, false])
    expect(ladder.current?.skill.node.nodeId).toBe('middle')
    expect(ladder.next?.skill.node.nodeId).toBe('high')
  })

  it('says the next level\'s missing items in order: the achievement, then the pass', () => {
    expect(ladder.steps).toEqual([{ key: 'step.achievement', params: { name: { zh: '茶园半熟人' } } },
      { key: 'step.pass', params: { title: '高级茶客品鉴' } }])
  })

  it('names a level of the ladder as one to be, and counts what is missing as achievements only when all are', () => {
    expect(ladder.tiers[1].condition.map((w) => w.key)).toEqual(['cond.tier', 'cond.achievement', 'cond.achievement'])
    expect(ladder.tiers[2].missing).toEqual({ key: 'missingAchievements', params: { count: 1 } })
  })
})

describe('board ㉑d 成就: how one is got (pure)', () => {
  const base: SiteAchievement = { achievementId: 'a', name: { zh: 'x' }, held: false, holders: 0, grantedBy: [],
    recordRule: null, progress: [], conditionOf: [] }

  it('says the node lighting which grants it, and a rule on the answers with the reader\'s progress', () => {
    expect(howOf({ ...base, grantedBy: [{ treeId: 't', treeName: null, nodeId: 'n', nodeName: { zh: '茶园' } }] }))
      .toEqual([{ key: 'how.node', params: { name: { zh: '茶园' } } }])
    expect(howOf({ ...base, recordRule: { finished: 20 }, progress: [{ item: 'finished', done: 6, need: 20 }] }))
      .toEqual([{ key: 'how.rule', params: { items: [{ key: 'rule.finished', params: { n: 20 }, done: 6 }] } }])
  })
})

describe('board ㉑c 贡献 (pure)', () => {
  it('says big numbers and last year\'s months the board\'s way', () => {
    expect(bigNumber(9_876, 'zh')).toBe('9,876')
    expect(bigNumber(286_000, 'zh')).toBe('28.6 万')
    const t = (key: string, options?: Record<string, unknown>) => (key === 'site.contrib.lastYear'
      ? `去年${String(options?.month)}` : key)
    expect(monthLabel('2025-12', AT, 'zh', t)).toBe('去年12月')
    expect(monthLabel('2026-03', AT, 'zh', t)).toBe('3月')
  })
})

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const LOCKED: Rows = [{ nodeId: 'basic', going: 2, topReward: 300 }, { nodeId: 'high', going: 2, topReward: 800 }]

function server(achievements: Rows, maps: Rows = [{ treeId: 'tiers', ownerKind: 'SPONSOR', name: zh('茶客层级'),
  nodes: 3, litNodes: 2, kind: 'TIERS' }], locked: Rows = LOCKED) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    switch (path) {
      case '/api/client/region':
        return json(200, { country: 'JP', mainlandChina: false })
      case '/api/queries/qb.app.trees':
        return json(200, { items: maps, offset: 0, limit: 10 })
      case '/api/queries/qb.app.tree':
        return json(200, { items: TIER_ROWS, offset: 0, limit: 500 })
      case '/api/queries/qb.app.feed':
        return json(200, { items: [{ publicationId: 'p1', name: '古树茶入门', treeNodeId: 'basic' },
          { publicationId: 'p2', name: '滇红', treeNodeId: 'basic' }], offset: 0, limit: 200 })
      case '/api/queries/qb.app.sponsor-tier-locked':
        return json(200, { items: locked, offset: 0, limit: 200 })
      case '/api/queries/qb.app.sponsor-achievements':
        return json(200, { items: achievements, offset: 0, limit: 200 })
      default:
        return json(404, {})
    }
  })
}

function wrap(children: ReactNode) {
  return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}</QueryClientProvider>
}

const ACHIEVEMENTS: Rows = [
  { achievementId: 'puer', name: zh('普洱茶入门'), held: true, holders: 40, grantedBy: JSON.stringify([
    { tree: 'k', treeName: { zh: '茶山' }, node: 'n1', nodeName: { zh: '普洱生茶与熟茶' } }]),
  recordRule: null, progress: null, conditionOf: JSON.stringify([
    { tree: 'tiers', treeName: { zh: '茶客层级' }, node: 'middle', nodeName: { zh: '中级茶客' } }]) },
  { achievementId: 'old', name: zh('老茶客'), held: false, holders: 21, grantedBy: '[]',
    recordRule: JSON.stringify({ finished: 20 }), progress: JSON.stringify([{ item: 'finished', done: 6, need: 20 }]),
    conditionOf: '[]' },
]

beforeAll(async () => {
  configureClient({ entry: 'app' })
  await i18n.changeLanguage('zh')
})
afterAll(async () => {
  await i18n.changeLanguage('en')
})
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('board ㉑d 体系', () => {
  it('draws the ladder: where the reader is, what the next level takes, and each level', async () => {
    server(ACHIEVEMENTS)
    render(wrap(<SystemTab handle={HANDLE} company={COMPANY} country="JP" at={AT} />))
    const tiers = await screen.findByTestId('site-system-tiers')
    // The title and its line on one line (wrapping when long).
    const head = within(tiers).getByTestId('site-system-head')
    expect(within(head).getByRole('heading', { level: 2 })).toHaveTextContent('茶客层级')
    expect(head).toHaveTextContent('茶客层级技能树 · 3 个点，决定你能看、能答哪些')
    expect(head).toHaveClass('flex-wrap', 'items-baseline')
    // The level card: 你现在是 and the level large in the main colour, the bar one piece per level.
    const current = within(tiers).getByTestId('site-system-current')
    expect(current).toHaveTextContent('你现在是中级茶客')
    expect(within(current).getByTestId('site-system-current-name')).toHaveClass('text-primary')
    expect(within(current).getByTestId('site-system-progress').querySelectorAll('[data-lit]'))
      .toHaveLength(3)
    expect(within(current).getByTestId('site-system-progress').querySelectorAll('[data-lit="true"]')).toHaveLength(2)
    expect(screen.getByTestId('site-system-next')).toHaveTextContent('得到成就「茶园半熟人」，然后答这里的知识问答合格，就是高级茶客。')
    const rows = within(tiers).getAllByTestId('site-system-tier')
    expect(rows.map((row) => within(row).getByRole('heading').textContent)).toEqual(['初级茶客', '中级茶客', '高级茶客'])
    expect(within(rows[0]).getByTestId('site-system-tier-state')).toHaveTextContent('9月18日点亮')
    expect(within(rows[0]).getByTestId('site-system-tier-going')).toHaveTextContent('初级茶客以上能答 · 2 个进行中')
    expect(within(rows[0]).getByTestId('site-system-tier-going')).toHaveAttribute('href',
      `/s/${HANDLE}?tab=publications&filter=live`)
    expect(rows.map((row) => row.dataset.state)).toEqual(['lit', 'lit', 'missing'])
    // 差条件: the ring with the number still missing, not the lock.
    expect(within(rows[2]).getByTestId('site-system-tier-mark').querySelector('[data-state]'))
      .toHaveAttribute('data-state', 'MISSING')
    expect(within(rows[2]).getByTestId('glyph-missing')).toHaveTextContent('1')
    expect(within(rows[1]).getByTestId('site-system-tier-condition'))
      .toHaveTextContent('条件：是初级茶客，有成就「普洱茶入门」，有成就「滇红入门」')
    expect(within(rows[2]).getByTestId('site-system-tier-state')).toHaveTextContent('差 1 个成就')
    expect(within(rows[2]).getByTestId('site-system-tier-exclusive'))
      .toHaveTextContent('高级茶客专享 2 个进行中，最高值 800 学分。成为高级茶客后才能看到、才能答。')
    expect(within(rows[2]).getByTestId('site-system-tier-exclusive')).toHaveClass('border-dashed')
    await expectAccessible(tiers)
  })

  it('says only how to see them when nothing is going at a level not reached', async () => {
    server(ACHIEVEMENTS, undefined, [])
    render(wrap(<SystemTab handle={HANDLE} company={COMPANY} country="JP" at={AT} />))
    const rows = within(await screen.findByTestId('site-system-tiers')).getAllByTestId('site-system-tier')
    expect(within(rows[2]).getByTestId('site-system-tier-exclusive'))
      .toHaveTextContent(/^成为高级茶客后才能看到、才能答。$/)
  })

  it('draws a knowledge map at the page\'s width, one link to its page, with the legend and the marks\' help', async () => {
    server(ACHIEVEMENTS, [{ treeId: 'mountain', ownerKind: 'SPONSOR', name: zh('茶山'), nodes: 3, litNodes: 2,
      kind: 'KNOWLEDGE' }])
    render(wrap(<SystemTab handle={HANDLE} company={COMPANY} country="JP" at={AT} />))
    const section = await screen.findByTestId('site-system-map')
    expect(within(section).getByTestId('site-system-head')).toHaveTextContent('茶山技能树 · 3 个技能点')
    const tree = await within(section).findByTestId('site-system-map-tree')
    expect(tree).toHaveAttribute('href', '/maps/mountain')
    expect(tree.querySelector('svg')).toHaveAttribute('width', '100%')
    expect(within(tree).getAllByTestId('site-system-map-node').filter((n) => n.dataset.kind === 'node')).toHaveLength(3)
    // Nothing to move, zoom or turn here: that is the map's page.
    expect(within(section).queryByTestId('global-zoom-controls')).toBeNull()
    expect(within(section).queryByTestId('global-direction')).toBeNull()
    expect(within(section).queryByTestId('global-hint')).toBeNull()
    expect(within(section).getByTestId('state-legend')).toBeInTheDocument()
    expect(within(section).getByTestId('site-system-map-marks')).toHaveAccessibleName('图上的记号是什么意思')
    await expectAccessible(section)
  })

  it('lists the achievements: how many, which the reader has, how each is got and which level asks for it', async () => {
    server(ACHIEVEMENTS)
    render(wrap(<SystemTab handle={HANDLE} company={COMPANY} country="JP" at={AT} />))
    const section = await screen.findByTestId('site-system-achievements')
    expect(section).toHaveTextContent('颁发 2 种，你得到 1 种')
    expect(section).toHaveTextContent('点亮哪张图的技能点得到的、按答题记录得到的都算，都可以是任何一张图的条件。')
    const [puer, old] = within(section).getAllByTestId('site-system-achievement')
    expect(within(puer).getByTestId('site-system-achievement-state')).toHaveTextContent('你已得到')
    // Earned: a pale gold fill in a gold ring, not solid gold.
    expect(within(puer).getByTestId('site-system-achievement-mark')).toHaveClass('bg-qb-reward/15', 'border-qb-reward')
    expect(within(puer).getByTestId('site-system-achievement-mark')).not.toHaveClass('bg-qb-reward')
    expect(within(puer).getByTestId('site-system-achievement-how')).toHaveTextContent('点亮「普洱生茶与熟茶」')
    expect(within(puer).getByTestId('site-system-achievement-condition')).toHaveTextContent('中级茶客的条件')
    expect(within(old).getByTestId('site-system-achievement-state')).toHaveTextContent('21 人得到')
    expect(within(old).getByTestId('site-system-achievement-how'))
      .toHaveTextContent('答题记录：在云岭茶舍（样板）答完 20 次（你 6 次）')
  })

  it('says the reader\'s own count only on an achievement not yet earned', async () => {
    server([{ achievementId: 'regular', name: zh('常客'), held: true, holders: 3, grantedBy: '[]',
      recordRule: JSON.stringify({ finished: 5 }), progress: JSON.stringify([{ item: 'finished', done: 7, need: 5 }]),
      conditionOf: '[]' }], [])
    render(wrap(<SystemTab handle={HANDLE} company={COMPANY} country="JP" at={AT} />))
    const row = await screen.findByTestId('site-system-achievement')
    expect(within(row).getByTestId('site-system-achievement-how')).toHaveTextContent(/^答题记录：在云岭茶舍（样板）答完 5 次$/)
  })

  it('says so when the Sponsor has no map and no achievement', async () => {
    server([], [])
    render(wrap(<SystemTab handle={HANDLE} company={COMPANY} country="JP" at={AT} />))
    expect(await screen.findByTestId('site-system-none')).toHaveTextContent('这里还没有技能树和成就')
  })

  it('is grey shapes while read (⑦d), no spinner', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}))
    render(wrap(<SystemTab handle={HANDLE} company={COMPANY} country="JP" at={AT} />))
    expect(screen.queryByRole('progressbar')).toBeNull()
  })
})

const CONTRIB: SponsorContrib = {
  joinedAt: local(3, 10), publications: 12, attempts: 286_000, passes: 1_204, kudos: 58_000, prizes: 310,
  achievements: 96, lit: 3_400,
  months: Array.from({ length: 12 }, (_, i) => ({ month: i === 0 ? '2025-12' : `2026-${String(i).padStart(2, '0')}`,
    count: i === 10 ? 50 : i })),
  top: [{ publicationId: 'p1', name: '一片叶子背后的山', cover: null, attempts: 120, passes: 90 },
    { publicationId: 'p2', name: '普洱生茶与熟茶', cover: null, attempts: 80, passes: 40 }],
}

describe('board ㉑c 贡献', () => {
  it('says the year only when the Sponsor joined before this one', () => {
    expect(joinedText(local(12, 1), AT, 'zh')).toBe('12月')
    expect(joinedText(local(3, 10).replace('2026', '2025'), AT, 'zh')).toBe('2025年3月')
  })

  it('colours a number only when it is not 0', () => {
    render(wrap(<ContribView handle={HANDLE} at={AT} contrib={{ ...CONTRIB, prizes: 0, passes: 0 }} />))
    expect(screen.getByTestId('site-contrib-prizes').querySelector('.text-qb-reward-foreground')).toBeNull()
    expect(screen.getByTestId('site-contrib-passes').querySelector('.text-primary')).toBeNull()
  })

  it('draws when it joined, the six numbers, the months with the busiest, and the publications answered most', async () => {
    render(wrap(<ContribView handle={HANDLE} at={AT} contrib={CONTRIB} />))
    // This year's month without the year (the board: 12月加入…).
    expect(screen.getByTestId('site-contrib-since')).toHaveTextContent(/^3月加入.* · 发布了 12 次$/)
    const numbers = screen.getByTestId('site-contrib-numbers')
    expect(within(numbers).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '28.6 万答题人次', '1,204合格人次', '5.8 万奖励折合学分', '310送出奖品', '96颁发成就', '3,400点亮技能'])
    expect(within(numbers).getByTestId('site-contrib-prizes').querySelector('.text-qb-reward-foreground')).not.toBeNull()
    expect(screen.getAllByTestId('site-contrib-bar')).toHaveLength(12)
    expect(screen.getByTestId('site-contrib-most')).toHaveTextContent('10月')
    const top = screen.getAllByTestId('site-contrib-publication')
    expect(top.map((a) => a.getAttribute('href'))).toEqual(['/p/p1', '/p/p2'])
    expect(top[0]).toHaveTextContent('一片叶子背后的山')
    expect(screen.getByTestId('site-contrib-all')).toHaveTextContent('12')
    await expectAccessible(screen.getByTestId('site-contrib'))
  })
})
