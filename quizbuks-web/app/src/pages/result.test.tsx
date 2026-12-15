import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import i18next from 'i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { HeadsProvider, useNavHidden } from '../frame/Header'

/** The frame's question: does the page hide the bottom menu. */
function NavProbe() {
  return useNavHidden() ? null : <div data-testid="frame-nav" />
}
import type { AttemptResult, FeedCard, LightingView, PublicationView, RedeemView } from '../qb/play'
import type { Graph, GraphNode } from '../qb/tree/states'
import { ResultView } from './ResultPage'
import { correctCount, daysLeft, durationSec, litCount, litOpened, monthDay, pointsShort, shownCorrectCount } from './result/model'
import { prizeNamed } from '../qb/view/prize'
import { SponsorMoreView } from './result/SponsorMore'
import { LitMiniMap } from './result/LitMiniMap'

/*
 * Q121c: the boards ③ Result (v180) and ③b ResultFail (v174) of artifact 1JTTSLyfTm81D6mgTVG5V1 as assertions: their
 * words, their order and their states, drawn from the boards' own data. The lit count follows the requester's rule of
 * 2026-12-03 (plan §2a): the bound node only, so "点亮了 1 个技能点" where the board draws 3.
 */

const readMap = vi.hoisted(() => vi.fn())
const readFeed = vi.hoisted(() => vi.fn())
vi.mock('../qb/tree/api', () => ({ readMap }))
vi.mock('../qb/play', async (original) => ({ ...(await original<typeof import('../qb/play')>()), readFeed }))
vi.mock('../qb/SoundSettings', () => ({ SoundOnce: () => null, useSoundSetting: () => ({ data: undefined }) }))
vi.mock('../qb/region', () => ({ useMainlandChina: () => ({ mainlandChina: false }) }))
vi.mock('../install', () => ({ ResultInstallOffer: () => null }))

const SPONSOR = '云岭茶舍（样板）'
const NAME = '一片叶子背后的山'
/** The prototype's "today" (memory: 12月2日 14:00), in the test's own time zone. */
const local = (month: number, day: number, hour: number, minute: number, second = 0) =>
  new Date(2026, month - 1, day, hour, minute, second).toISOString()
const NOW = new Date(2026, 11, 2, 14, 6)

/** Ten questions of 5 points; `right` of them answered right. */
function attempt({ right, score, passed, lighting = NONE, redeem = REDEEM as RedeemView | null, started = local(12, 2, 14, 1, 53),
  kind = 'QUIZ' }: { right: number; score: number; passed: boolean; lighting?: LightingView; redeem?: RedeemView | null;
  started?: string; kind?: string }): AttemptResult {
  const result = Array.from({ length: 10 }, (_, i) => ({ no: i + 1, selected: [i < right ? 1 : 2], correct: [1], points: 5,
    earned: i < right ? 5 : 0, explanation: null }))
  return {
    attemptId: 'a-1', publicationId: 'p-1', name: NAME, status: 'COMPLETED', kind: kind as AttemptResult['kind'],
    deadline: null, serverTime: local(12, 2, 14, 5), score, fullScore: 50, passScore: 40, passed,
    reward: passed && redeem ? 100 : null, rewardStatus: passed && redeem ? 'REDEEM' : 'NONE',
    questions: result.map((r) => ({ no: r.no, stem: `题 ${r.no}`, image: null, points: 5,
      options: [1, 2, 3, 4].map((no) => ({ no, text: String(no), image: null })), selection: 'SINGLE' })),
    result, rewardMethod: 'OFFLINE_REDEEM', cash: null, redeem: passed ? redeem : null, digital: null,
    startedAt: started, submittedAt: local(12, 2, 14, 5, 5), lighting,
  } as AttemptResult
}

const REDEEM: RedeemView = {
  redemptionId: 'r-1', status: 'DUE', code: 'K7Q2', amount: 100,
  description: '古树普洱试饮装 1 份。到店出示即可，每人限领一次。', expiresAt: local(12, 31, 23, 59),
  sponsorCompany: SPONSOR, confirmBy: null, redeemedAt: null,
}
const NONE: LightingView = { state: 'NONE', treeId: null, nodeId: null, nodeName: null, achievementId: null, achievementName: null }
const DONE: LightingView = { state: 'DONE', treeId: 't-1', nodeId: 'n1', nodeName: JSON.stringify({ zh: '古茶树', en: 'Old tea trees' }),
  achievementId: 'ach-1', achievementName: JSON.stringify({ zh: '古树茶寻访者', en: 'Old-tree explorer' }) }

const PUBLICATION = {
  publicationId: 'p-1', name: NAME, sponsorCompany: SPONSOR, sponsorName: null, sponsorAvatar: null, sponsorHandle: 'yunling',
  referral: { quota: 10, method: 'OFFLINE_REDEEM', amount: 100, description: '试饮装 1 份', referrerRequires: 'NONE',
    refereeRules: [], days: 7 },
} as unknown as PublicationView

/** 茶山: 32 nodes, 18 lit with 古茶树; 古茶树 opens 山头与产区 and 台地茶. */
function teaMountain(): Graph {
  const node = (nodeId: string, zh: string, lit: boolean, refs: string[] = []): GraphNode => ({
    nodeId, name: { zh }, description: null, seq: 0, lit, unmet: [], gates: [], achievements: [],
    condition: refs.length ? { op: 'ALL', items: [...refs.map((n) => ({ node: n })), { passed: true }] } : { passed: true },
    refs: refs.map((n) => ({ node: n, tree: 't-1', name: null, lit: n === 'n1' || n.startsWith('lit') })),
  })
  const nodes = [
    node('n1', '古茶树', true),
    ...Array.from({ length: 17 }, (_, i) => node(`lit${i}`, `已点亮 ${i}`, true)),
    node('o1', '山头与产区', false, ['n1']),
    node('o2', '台地茶', false, ['n1', 'lit0']),
    // Needs another node not lit yet: not opened.
    node('x1', '还差一个', false, ['n1', 'x2']),
    ...Array.from({ length: 11 }, (_, i) => node(i === 0 ? 'x2' : `dark${i}`, `未点亮 ${i}`, false)),
  ]
  return { treeId: 't-1', kind: 'KNOWLEDGE', ownerKind: 'SPONSOR', ownerId: null, name: { zh: '茶山' }, description: null, nodes }
}

function draw(data: AttemptResult, { publication = PUBLICATION as PublicationView | null, slow = false, automatic = false } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <HeadsProvider>
        <ResultView data={data} submitted={null} publication={publication} country="JP" slow={slow} automatic={automatic}
          now={NOW} />
      </HeadsProvider>
    </QueryClientProvider>,
  )
}

const CARD = (over: Partial<FeedCard>): FeedCard => ({
  publicationId: 'p-2', name: '饮茶习惯与选茶指南', quizTitle: '', cover: null, video: null, kind: 'QUIZ', maxReward: 50,
  rewardMethod: 'PLATFORM', digitalDelivery: null, digitalDescription: null, completions: 0, passes: 0, sponsorName: null,
  sponsorCompany: SPONSOR, sponsorAvatar: null, sponsorCountry: 'JP', startAt: local(11, 1, 0, 0),
  endAt: local(12, 8, 20, 0), timeLimitSec: 600, questionCount: 10, pickCount: null, fullScore: 50, ...over,
}) as FeedCard

beforeEach(async () => {
  await i18next.changeLanguage('zh')
  readMap.mockResolvedValue(teaMountain())
  readFeed.mockResolvedValue({ items: [CARD({ gainNodes: 1 }), CARD({ publicationId: 'p-3', name: '一杯好茶的水温与时间',
    rewardMethod: 'DIGITAL_PRIZE', maxReward: 200, digitalDescription: '品鉴杯 1 只。寄到家', endAt: local(12, 14, 20, 0),
    gainNodes: 1, gainAchievement: '冲泡有心得' })],
  offset: 0, limit: 2, total: 8 })
})
afterEach(() => vi.clearAllMocks())

describe('the result\'s reckoning', () => {
  it('takes the prize\'s first sentence', () => {
    expect(prizeNamed(null, REDEEM.description)).toBe('古树普洱试饮装 1 份')
    expect(prizeNamed('试饮装', REDEEM.description)).toBe('试饮装')
    expect(prizeNamed(null, 'A tea set. For two')).toBe('A tea set')
    expect(prizeNamed(null, '一行\n第二行')).toBe('一行')
    expect(prizeNamed(null, null)).toBeNull()
  })
  it('counts the right answers, the time taken and the days left by the calendar', () => {
    const data = attempt({ right: 9, score: 45, passed: true })
    expect(correctCount(data.result, data.questions)).toBe(9)
    expect(durationSec(data.startedAt, data.submittedAt)).toBe(192)
    expect(durationSec(null, data.submittedAt)).toBeNull()
    expect(daysLeft(local(12, 31, 23, 59), NOW)).toBe(29)
    expect(daysLeft(local(12, 2, 23, 0), NOW)).toBe(1)
    expect(daysLeft(local(12, 1, 0, 0), NOW)).toBeNull()
    expect(monthDay(local(12, 2, 14, 5), 'zh', true)).toBe('12月2日 14:05')
    expect(monthDay(local(12, 31, 0, 0), 'zh')).toBe('12月31日')
  })
  it('finds the nodes the lighting opened, and the graph\'s count', () => {
    const graph = teaMountain()
    expect(litOpened(graph, 'n1').map((n) => n.nodeId)).toEqual(['o1', 'o2'])
    expect(litCount(graph, 'n1')).toEqual({ lit: 18, total: 32 })
  })
})

describe('③ Result: the lighting that followed (Q123e)', () => {
  /** 茶山 with 海拔与气候 lit after 古茶树 and 采摘季节 after it; 采摘季节 opens 山头小径. */
  function chained(): Graph {
    const graph = teaMountain()
    const node = (nodeId: string, zh: string, lit: boolean, ref: string): GraphNode => ({
      nodeId, name: { zh }, description: null, seq: 0, lit, unmet: [], gates: [], achievements: [],
      condition: { op: 'ALL', items: [{ node: ref }, { passed: true }] },
      refs: [{ node: ref, tree: 't-1', name: null, lit: true }],
    })
    return { ...graph, nodes: [...graph.nodes, node('c1', '海拔与气候', true, 'n1'), node('c2', '采摘季节', true, 'c1'),
      node('o3', '山头小径', false, 'c2')] }
  }
  const CHAIN: LightingView = { ...DONE, chainCount: 4, chainDepth: 3, chain: [
    { treeId: 't-1', nodeId: 'n1', depth: 0, nodeName: DONE.nodeName },
    { treeId: 't-1', nodeId: 'c2', depth: 2, nodeName: JSON.stringify({ zh: '采摘季节' }) },
    { treeId: 't-1', nodeId: 'c1', depth: 1, nodeName: JSON.stringify({ zh: '海拔与气候' }) },
    // Another graph's node counts, but is not drawn on this graph's small map.
    { treeId: 't-2', nodeId: 'b1', depth: 1, nodeName: JSON.stringify({ zh: '别的图' }) },
  ] }

  it('counts every node lit and the levels, and numbers this graph\'s nodes on the map in the order they were lit', async () => {
    readMap.mockResolvedValue(chained())
    draw(attempt({ right: 9, score: 45, passed: true, lighting: CHAIN }))
    const card = screen.getByTestId('result-reward')
    expect(within(card).getByTestId('result-lit-count')).toHaveTextContent(/^点亮了 4 个技能点 · 往深处走了 3 层$/)
    const map = await within(card).findByTestId('result-lit-map')
    expect(map).toHaveAttribute('data-chain', '3')
    // Board ③: 2 and 3 lit by themselves carry ⚡, the last (where the Taker has got to) is one size up.
    const lit = within(map).getAllByTestId('result-lit-map-lit')
    expect(lit.map((g) => within(g).queryByTestId('result-lit-map-auto') != null)).toEqual([false, true, true])
    expect(lit.map((g) => g.getAttribute('data-last'))).toEqual([null, null, 'true'])
    // The map is tall enough for the last 挑战 pill (named under the node, it reaches past its row).
    const mapHeight = Number(map.getAttribute('viewBox')!.split(' ')[3])
    const pills = within(map).getAllByTestId('result-lit-map-pill')
    const last = pills[pills.length - 1]!
    expect(Number(last.getAttribute('y')) + Number(last.getAttribute('height'))).toBeLessThanOrEqual(mapHeight - 6)
    expect(map).toHaveAccessibleName(expect.stringContaining('1 古茶树 · 2 海拔与气候 · 3 采摘季节，依次亮起'))
    expect(map).toHaveAccessibleName(expect.stringContaining('山头小径'))
    expect(within(card).getByTestId('result-lit-note')).toHaveTextContent('合格点亮「古茶树」，后 3 个跟着自动点亮；点图看技能图')
  })

  it('names the node in the interface language, else as its map\'s owner wrote it, not in the first language by code (package 3)', async () => {
    await i18next.changeLanguage('ja')
    draw(attempt({ right: 9, score: 45, passed: true, lighting: { ...DONE, original: 'zh' } }))
    expect(screen.getByTestId('result-lit-note')).toHaveTextContent('古茶树')
    expect(screen.getByTestId('result-lit-note')).not.toHaveTextContent('Old tea trees')
  })

  it('says only how many when the lighting stayed on one level', () => {
    draw(attempt({ right: 9, score: 45, passed: true, lighting: { ...DONE, chainCount: 2, chainDepth: 1, chain: [
      { treeId: 't-1', nodeId: 'n1', depth: 0, nodeName: DONE.nodeName },
      { treeId: 't-2', nodeId: 'b1', depth: 0, nodeName: JSON.stringify({ zh: '别的图' }) }] } }))
    expect(screen.getByTestId('result-lit-count')).toHaveTextContent(/^点亮了 2 个技能点$/)
    expect(screen.getByTestId('result-lit-note')).toHaveTextContent('合格点亮「古茶树」，后 1 个跟着自动点亮；点图看技能图')
  })
})

describe('③ Result: passed, a prize to collect, a node lit', () => {
  it('has the first row, the name and the score in the board\'s words', async () => {
    const { container } = draw(attempt({ right: 9, score: 45, passed: true, lighting: DONE }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(SPONSOR)
    expect(screen.getByTestId('lead-note')).toHaveTextContent('12月2日 14:05 答完')
    expect(screen.getByTestId('result-share')).toHaveAccessibleName('分享')
    expect(screen.getByTestId('result-name')).toHaveTextContent(NAME)
    expect(screen.getByTestId('result-score')).toHaveTextContent('45 / 50 分 · 合格')
    expect(screen.getByTestId('result-score')).toHaveAttribute('data-passed', 'true')
    expect(screen.getByTestId('result-score-line')).toHaveTextContent(/^答对 9 题 · 40 分合格 · 用时 3分12秒$/)
    // No ‹ anywhere, no back row (memory: no back bar).
    expect(screen.queryByText('‹')).toBeNull()
    await screen.findByTestId('result-lit-map')
    await expectAccessible(container)
  })

  it('has the gold card: the prize, how to collect it, how long, what was lit and the scan', async () => {
    draw(attempt({ right: 9, score: 45, passed: true, lighting: DONE }))
    const card = screen.getByTestId('result-reward')
    expect(card).toHaveAttribute('data-status', 'REDEEM')
    expect(within(card).getByTestId('reward-name')).toHaveTextContent(/^古树普洱试饮装 1 份$/)
    expect(within(card).getByTestId('reward-line')).toHaveTextContent('到店兑换 · 值 100 学分')
    expect(within(card).getByTestId('reward-state')).toHaveTextContent('待领取')
    expect(within(card).getByTestId('reward-how')).toHaveTextContent(`到${SPONSOR}，用"扫码"扫柜台上的二维码，店员就会把奖品交给你。`)
    expect(within(card).getByTestId('reward-deadline')).toHaveTextContent('还剩 29 天 · 12月31日截止')
    expect(within(card).getByTestId('result-lit-count')).toHaveTextContent('点亮了 1 个技能点')
    expect(await within(card).findByTestId('result-lit-tree')).toHaveTextContent('茶山 18/32 ›')
    const map = await within(card).findByTestId('result-lit-map')
    expect(map).toHaveAccessibleName('刚点亮：古茶树；因此打开了山头与产区 · 台地茶，都可挑战')
    expect(within(map).getAllByTestId('result-lit-opened').map((g) => g.textContent)).toEqual(['山头与产区挑战', '台地茶挑战'])
    // Each line to an opened node carries a lock; one node lit, so nothing is marked as lit by itself.
    expect(within(map).getAllByTestId('result-lit-map-lock')).toHaveLength(2)
    expect(within(map).queryByTestId('result-lit-map-auto')).toBeNull()
    expect(within(card).getByTestId('result-lit-note')).toHaveTextContent('合格点亮「古茶树」；点图看技能图')
    expect(within(card).getByTestId('result-lit-link')).toHaveAttribute('href', expect.stringContaining('/maps/t-1'))
    expect(within(card).getByTestId('result-achievement')).toHaveTextContent('得到成就「古树茶寻访者」')
    expect(within(card).getByTestId('reward-scan')).toHaveTextContent('到店扫码领取')
    // Decision 2: no "address" button.
    expect(within(card).queryByTestId('reward-address')).toBeNull()
    // In the board's order: the prize, how, the lighting, the scan.
    const order = ['reward-name', 'reward-how', 'reward-deadline', 'result-lit', 'result-achievement', 'reward-scan']
      .map((id) => within(card).getByTestId(id))
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('then the share card, the Sponsor\'s other quizzes and the foot', async () => {
    draw(attempt({ right: 9, score: 45, passed: true, lighting: DONE }))
    const share = screen.getByTestId('result-referral')
    expect(share).toHaveTextContent('分享给朋友')
    // The whole line: "值 N 学分" once (the referral's reward already says it).
    expect(screen.getByTestId('result-referral-line')).toHaveTextContent(/^朋友 7 天内合格，你也得到试饮装 1 份 · 值 100 学分$/)
    const more = await screen.findByTestId('result-more')
    expect(within(more).getByRole('heading')).toHaveTextContent(`${SPONSOR}还有 8 个进行中`)
    const rows = within(more).getAllByTestId('result-more-row')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('饮茶习惯与选茶指南最高 50 学分 · 还剩 6 天点亮 1 个技能点')
    expect(rows[1]).toHaveTextContent('一杯好茶的水温与时间品鉴杯 1 只 · 值 200 学分 · 还剩 12 天点亮 1 个技能点 · 成就「冲泡有心得」')
    expect(within(more).getByTestId('result-more-all')).toHaveTextContent('看全部 8 个')
    expect(within(more).getByTestId('result-more-all')).toHaveAttribute('href', '/s/yunling?tab=publications')
    // P14 (③b): the soonest to end first.
    expect(readFeed).toHaveBeenCalledWith(expect.objectContaining({ sameSponsorAs: 'p-1', limit: 2, count: true,
      endingFirst: true }))
    const foot = screen.getByTestId('result-actions')
    expect(within(foot).getAllByRole('link').map((a) => a.textContent)).toEqual(['看答案解析', '更多知识问答'])
    // T3: board ③ has no "联系发起方"; the share stays in the first row, as the board draws it.
    expect(screen.queryByTestId('result-contact-sponsor')).toBeNull()
    expect(document.body.textContent).not.toContain('联系发起方')
    expect(screen.getByTestId('result-share')).toHaveAccessibleName('分享')
    expect(screen.getByTestId('result-review')).toHaveAttribute('href', expect.stringContaining('/result/a-1/review'))
    // The prototype check of #949: an outline pill in both appearances (a line, no fill), as the other pages' (#946).
    expect(screen.getByTestId('result-review')).toHaveClass('bg-transparent', 'dark:bg-transparent', 'border-(--qb-outline)')
    expect(screen.getByTestId('result-review')).not.toHaveClass('bg-background')
    // The sections in the board's order.
    const sections = ['result-score', 'result-reward', 'result-referral', 'result-more', 'result-actions']
      .map((id) => screen.getByTestId(id))
    for (let i = 1; i < sections.length; i++) {
      expect(sections[i - 1].compareDocumentPosition(sections[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('shows no lighting when the node was lit before (NONE), and no other quizzes when there are none', async () => {
    readFeed.mockResolvedValue({ items: [], offset: 0, limit: 2, total: 0 })
    draw(attempt({ right: 9, score: 45, passed: true, lighting: NONE }))
    expect(screen.queryByTestId('result-lit')).toBeNull()
    expect(screen.getByTestId('reward-name')).toBeInTheDocument()
    await vi.waitFor(() => expect(readFeed).toHaveBeenCalled())
    await act(async () => undefined)
    expect(screen.queryByTestId('result-more')).toBeNull()
  })

  it('waits for the lighting with grey placeholders, then says it comes later', () => {
    const pending: LightingView = { ...DONE, state: 'PENDING', achievementId: null, achievementName: null }
    const { unmount } = draw(attempt({ right: 9, score: 45, passed: true, lighting: pending }))
    expect(screen.getByTestId('result-lit')).toHaveAttribute('data-state', 'PENDING')
    expect(screen.getByTestId('result-lit-loading')).toHaveAttribute('aria-busy', 'true')
    unmount()
    draw(attempt({ right: 9, score: 45, passed: true, lighting: pending }), { slow: true })
    expect(screen.getByTestId('result-lit-later')).toHaveTextContent('技能点稍后点亮，可在技能图中查看')
  })

  it('says the time ran out under the score', () => {
    draw(attempt({ right: 9, score: 45, passed: true }), { automatic: true })
    expect(screen.getByTestId('result-automatic')).toHaveTextContent('时间到，已自动交卷')
  })

  it('has no share card without a referral offer, and a pass with no reward says so', () => {
    draw(attempt({ right: 9, score: 45, passed: true, redeem: null }),
      { publication: { ...PUBLICATION, referral: null } as PublicationView })
    expect(screen.queryByTestId('result-referral')).toBeNull()
    expect(screen.getByTestId('result-reward')).toHaveTextContent('这次没有奖励')
  })
})

describe('③b ResultFail: not passed', () => {
  it('has the score, the line and the two sentences, and no card', async () => {
    const { container } = draw(attempt({ right: 6, score: 30, passed: false, started: local(12, 2, 14, 1) }))
    expect(screen.getByTestId('result-score')).toHaveTextContent('30 / 50 分 · 没合格')
    expect(screen.getByTestId('result-score')).toHaveAttribute('data-passed', 'false')
    expect(screen.getByTestId('result-score-line')).toHaveTextContent(/^答对 6 题 · 40 分合格 · 用时 4分05秒$/)
    const none = screen.getByTestId('result-none')
    expect(none).toHaveTextContent('这次没有奖励，也没有点亮技能点')
    expect(none).toHaveTextContent('每人只有 1 次机会。看看答案解析，下一个知识问答会更有把握。')
    expect(screen.queryByTestId('result-reward')).toBeNull()
    expect(screen.queryByTestId('result-referral')).toBeNull()
    expect(within(screen.getByTestId('result-actions')).getAllByRole('link').map((a) => a.textContent))
      .toEqual(['看答案解析', '更多知识问答'])
    // T3: board ③b has no "联系发起方" either.
    expect(screen.queryByTestId('result-contact-sponsor')).toBeNull()
    // The first row is the Sponsor's (their initial, not the quiz's), then the quiz's name.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(SPONSOR)
    expect(screen.getByTestId('sponsor-initial')).toHaveTextContent('云')
    expect(screen.getByTestId('result-name')).toHaveTextContent(NAME)
    // 接着答 (v174): two rows, each with what it pays and what it lights, and "看全部 8 个".
    const more = await screen.findByTestId('result-more')
    expect(within(more).getByRole('heading')).toHaveTextContent(`${SPONSOR}还有 8 个进行中`)
    const rows = within(more).getAllByTestId('result-more-row')
    expect(rows.map((row) => row.textContent?.replace(/\s/g, ' '))).toEqual([
      '饮茶习惯与选茶指南最高 50 学分 · 还剩 6 天点亮 1 个技能点',
      '一杯好茶的水温与时间品鉴杯 1 只 · 值 200 学分 · 还剩 12 天点亮 1 个技能点 · 成就「冲泡有心得」'])
    expect(within(rows[0]).getByTestId('result-more-gains')).toHaveClass('text-primary')
    expect(within(more).getByTestId('result-more-all')).toHaveTextContent('看全部 8 个')
    // In the board's order: the two sentences, the block, the foot.
    const order = ['result-none', 'result-more', 'result-actions'].map((id) => screen.getByTestId(id))
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    await expectAccessible(container)
  })

  it('Q126 (board ㉕+f, the quiz\'s name in place): a fail that may be retaken has the count, how far, and 再挑战', async () => {
    // The server gives no answers for it: only the count (and no explanations).
    const failed = { ...attempt({ right: 3, score: 30, passed: false, started: local(12, 2, 14, 2) }), result: [],
      rightCount: 3, retakeable: true, retakeOpen: true }
    const { container } = draw(failed, { publication: { ...PUBLICATION, video: 'https://www.youtube.com/embed/x' } as PublicationView })
    expect(screen.getByTestId('result-score')).toHaveTextContent('30 / 50 分 · 没合格')
    expect(screen.getByTestId('result-score-line')).toHaveTextContent(/^答对 3 题 · 40 分合格 · 用时 3分05秒$/)
    const retake = screen.getByTestId('result-retake')
    expect(retake).toHaveTextContent('差 10 分合格')
    expect(retake).toHaveTextContent('可以重看视频，再挑战一次；次数不限，每次的题目与选项都重新乱序。')
    expect(screen.getByTestId('result-retake-start')).toHaveTextContent('再挑战')
    expect(screen.getByTestId('result-retake-video')).toHaveTextContent('重看视频')
    // No ③b sentences, no explanations, no 接着答, no feed button.
    for (const id of ['result-none', 'result-review', 'result-feed', 'result-more', 'result-more-loading']) {
      expect(screen.queryByTestId(id)).toBeNull()
    }
    const order = ['result-name', 'result-score', 'result-retake', 'result-retake-start', 'result-retake-video']
      .map((id) => screen.getByTestId(id))
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    await expectAccessible(container)
  })

  it('Q126: without a video the retake says so without 重看视频', () => {
    draw({ ...attempt({ right: 3, score: 30, passed: false }), result: [], rightCount: 3, retakeable: true,
      retakeOpen: true }, { publication: { ...PUBLICATION, video: null } as PublicationView })
    expect(screen.getByTestId('result-retake')).toHaveTextContent('可以再挑战一次；次数不限，每次的题目与选项都重新乱序。')
    expect(screen.queryByTestId('result-retake-video')).toBeNull()
  })

  it('㉕+f: a quiz of the platform\'s map is headed with its publishing Sponsor\'s round picture (2026-12-15)', () => {
    draw({ ...attempt({ right: 3, score: 30, passed: false }), result: [], rightCount: 3, retakeable: true,
      retakeOpen: true }, { publication: { ...PUBLICATION, treeOwnerKind: 'PLATFORM' } as PublicationView })
    expect(screen.queryByTestId('brand-mark')).toBeNull()
    expect(screen.getByTestId('lead-avatar')).toHaveClass('rounded-full')
    expect(within(screen.getByTestId('lead-avatar')).getByTestId('sponsor-initial')).toBeInTheDocument()
  })

  it('Q126: once the quiz has ended, a fail says so and offers only the video, no 再挑战', async () => {
    const { container } = draw({ ...attempt({ right: 3, score: 30, passed: false }), result: [], rightCount: 3,
      retakeable: true, retakeOpen: false },
    { publication: { ...PUBLICATION, video: 'https://www.youtube.com/embed/x' } as PublicationView })
    const retake = screen.getByTestId('result-retake')
    expect(retake).toHaveTextContent('差 10 分合格')
    expect(retake).toHaveTextContent('这个知识问答已结束，不能再挑战了。')
    expect(screen.queryByTestId('result-retake-start')).toBeNull()
    expect(screen.getByTestId('result-retake-video')).toHaveTextContent('重看视频')
    // Still no answers once it has ended (the server stores none for the fail).
    expect(screen.queryByTestId('result-review')).toBeNull()
    await expectAccessible(container)
  })

  it('Q126: ended and without a video, the fail has no foot at all', () => {
    draw({ ...attempt({ right: 3, score: 30, passed: false }), result: [], rightCount: 3, retakeable: true,
      retakeOpen: false }, { publication: { ...PUBLICATION, video: null } as PublicationView })
    expect(screen.getByTestId('result-retake')).toHaveTextContent('这个知识问答已结束，不能再挑战了。')
    expect(screen.queryByTestId('result-retake-start')).toBeNull()
    expect(screen.queryByTestId('result-actions')).toBeNull()
  })

  it('board ③ (Q126 check): a pass with no prize lists what it lit, without "这次没有奖励" above it', async () => {
    draw(attempt({ right: 9, score: 45, passed: true, redeem: null, lighting: DONE }))
    expect(await screen.findByTestId('result-lit')).toHaveAttribute('data-state', 'DONE')
    expect(screen.getByTestId('result-reward-card')).not.toHaveTextContent('这次没有奖励')
    expect(screen.queryByText('这次没有奖励')).toBeNull()
  })

  it('has no 接着答 block when the Sponsor has no other open quiz', async () => {
    readFeed.mockResolvedValue({ items: [], offset: 0, limit: 2, total: 0 })
    draw(attempt({ right: 6, score: 30, passed: false }))
    await vi.waitFor(() => expect(readFeed).toHaveBeenCalled())
    await act(async () => undefined)
    await vi.waitFor(() => expect(screen.queryByTestId('result-more-loading')).toBeNull())
    expect(screen.queryByTestId('result-more')).toBeNull()
  })

  it('passes axe in the dark appearance too', async () => {
    document.documentElement.classList.add('dark')
    try {
      const { container } = draw(attempt({ right: 9, score: 45, passed: true, lighting: DONE }))
      await screen.findByTestId('result-lit-map')
      await expectAccessible(container)
    } finally {
      document.documentElement.classList.remove('dark')
    }
  })
})

describe('a survey', () => {
  it('has no score, no explanations, and the whole foot is "more quizzes"', () => {
    draw(attempt({ right: 10, score: 0, passed: true, redeem: null, kind: 'SURVEY' }))
    expect(screen.getByTestId('result-survey')).toHaveAttribute('data-complete', 'true')
    expect(screen.queryByTestId('result-score')).toBeNull()
    expect(screen.queryByTestId('result-review')).toBeNull()
    expect(screen.getByTestId('result-feed')).toHaveTextContent('更多知识问答')
    // A survey has no review page: its answers stay listed on the result (kept, not on the boards).
    expect(screen.getAllByTestId('result-question')).toHaveLength(10)
    expect(screen.getAllByTestId('result-question')[0]).toHaveTextContent('题 1')
  })
})

describe('the Sponsor\'s other quizzes', () => {
  it('draws two rows of more and leads to the Sponsor\'s page', () => {
    render(<SponsorMoreView sponsor={SPONSOR} handle="yunling" total={8} cards={[CARD({}), CARD({ publicationId: 'p-3' }),
      CARD({ publicationId: 'p-4' })]} now={NOW} />)
    expect(screen.getAllByTestId('result-more-row')).toHaveLength(2)
  })
})

describe('Q123a ㊹c ㉕c: the platform\'s own quiz passed', () => {
  const official = (gate: string) => ({ ...PUBLICATION, sponsorCompany: '好好学习吧平台官方', referral: null,
    treeOwnerKind: 'PLATFORM', nodeGates: [gate], achievementId: 'ach-1', achievementIssuer: '好好学习吧平台官方',
    achievementIssuerAvatar: null }) as unknown as PublicationView

  it('㊹c: says what it opened, that it has no reward, and goes home to take a challenge', async () => {
    draw(attempt({ right: 4, score: 40, passed: true, redeem: null, lighting: DONE }),
      { publication: official('qb.tree.gate.scholar-node') })
    const opened = await screen.findByTestId('result-gate-opened')
    expect(opened).toHaveTextContent('开放了：正式身份')
    expect(opened).toHaveTextContent('可以答发起方的知识问答、领奖、记学分')
    // The board's thin line above it is the primary colour at 10%, not the grey border (faint on the tinted card).
    expect(opened).toHaveClass('border-t', 'border-primary/10')
    expect(opened.querySelector('svg.lucide-key')).not.toBeNull()
    expect(screen.getByTestId('result-no-reward')).toHaveTextContent('这个知识问答没有奖励。')
    expect(screen.queryByText('这次没有奖励')).toBeNull()
    const action = screen.getByTestId('result-gate-action')
    expect(action).toHaveTextContent('去首页挑战')
    expect(action).toHaveAttribute('href', '/')
    // T2: the board's box: "点亮了「X」" with the brand's count, the way on inside it, no extra sentence.
    const box = screen.getByTestId('result-reward-box')
    expect(box).toContainElement(action)
    expect(screen.getByTestId('result-lit-count')).toHaveTextContent(/^点亮了「古茶树」$/)
    expect(screen.queryByTestId('result-lit-note')).toBeNull()
    // v277 ㊹c: the head is the quiz's Sponsor, the official one as any other (round picture, company); no share.
    const lead = screen.getByTestId('page-lead')
    expect(lead).toHaveTextContent('好好学习吧平台官方')
    expect(within(lead).queryByTestId('brand-mark')).toBeNull()
    expect(screen.getByTestId('lead-avatar')).toHaveClass('rounded-full')
    expect(screen.queryByTestId('result-share')).toBeNull()
    // The achievement got, and who issues it: its small round picture before "…颁发".
    const issuer = screen.getByTestId('result-achievement-issuer')
    expect(issuer).toHaveTextContent(/好好学习吧平台官方颁发$/)
    expect(within(issuer).getByTestId('sponsor-initial')).toHaveClass('size-4', 'rounded-full')
    // The foot: 看答案解析 and 看技能图 (the platform's map), nothing else.
    const foot = screen.getByTestId('result-actions')
    expect(within(foot).getAllByRole('link').map((link) => link.textContent)).toEqual(['看答案解析', '看技能图'])
    expect(within(foot).getByTestId('result-map')).toHaveAttribute('href', '/maps/t-1')
  })

  it('㊹c\'s small map: "刚点亮" and "打开了 N 个" in the board\'s grey (the muted token), not the reward\'s (#924)', () => {
    render(<LitMiniMap official lit={{ nodeId: 'n-1', name: '成为学者' }}
      opened={[{ nodeId: 'n-2', name: '学者基本功' }, { nodeId: 'n-3', name: '答题入门' }]} />)
    for (const label of [screen.getByText('刚点亮'), screen.getByTestId('result-lit-map-opened-count')]) {
      expect(label).toHaveClass('fill-muted-foreground')
      expect(label).not.toHaveClass('fill-qb-reward-foreground')
    }
    expect(screen.getByTestId('result-lit-map-opened-count')).toHaveTextContent('打开了 2 个')
  })

  it('㊹c\'s small map at the board\'s places: the lit node at 76 (r 28), four opened at 248 in rows of 46, locks at 196', () => {
    const opened = ['怎么答题', '学分与奖励', '安全领奖', '账号与隐私'].map((name, i) => ({ nodeId: `n-${i + 2}`, name }))
    render(<LitMiniMap official lit={{ nodeId: 'n-1', name: '成为学者' }} opened={opened} />)
    const map = screen.getByTestId('result-lit-map')
    const lit = within(map).getByTestId('result-lit-map-lit').querySelectorAll('circle')
    expect([...lit].map((c) => [c.getAttribute('cx'), c.getAttribute('r')])).toEqual([['76', '37'], ['76', '31.5'], ['76', '28']])
    expect(within(map).getByTestId('result-lit-map-node')).toHaveAttribute('y', String(Number(lit[2]!.getAttribute('cy')) + 45))
    const rows = within(map).getAllByTestId('result-lit-opened')
    expect(rows.map((row) => row.querySelectorAll('circle')[2]!.getAttribute('cy'))).toEqual(['40', '86', '132', '178'])
    expect(rows.every((row) => row.querySelectorAll('circle')[2]!.getAttribute('cx') === '248')).toBe(true)
    expect(rows.map((row) => row.querySelector('text')!.getAttribute('x'))).toEqual(['268', '268', '268', '268'])
    const locks = within(map).getAllByTestId('result-lit-map-lock').map((lock) => lock.querySelector('circle')!)
    expect(locks.map((c) => [c.getAttribute('cx'), c.getAttribute('cy')]))
      .toEqual([['196', '46'], ['196', '92'], ['196', '126'], ['196', '172']])
  })

  it('㊹c stands alone: no bottom menu', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><HeadsProvider><NavProbe />
      <ResultView data={attempt({ right: 4, score: 40, passed: true, redeem: null, lighting: DONE })}
        publication={official('qb.tree.gate.scholar-node')} submitted={null} slow={false} automatic={false} country="JP" />
    </HeadsProvider></QueryClientProvider>)
    expect(await screen.findByTestId('result-gate-opened')).toBeInTheDocument()
    expect(screen.queryByTestId('frame-nav')).toBeNull()
  })

  it('Q124: the map\'s old sponsor-apply node opens nothing any more (the gate quiz has its own pages, ㉕+d ㉕+f)', () => {
    draw(attempt({ right: 5, score: 50, passed: true, redeem: null, lighting: DONE }),
      { publication: official('qb.tree.gate.sponsor-apply-node') })
    expect(screen.queryByTestId('result-gate-action')).toBeNull()
    expect(document.body).not.toHaveTextContent('申请成为发起方')
  })

  it('a Sponsor\'s quiz keeps its own foot', () => {
    draw(attempt({ right: 9, score: 45, passed: true, lighting: DONE }))
    expect(screen.queryByTestId('result-gate-action')).toBeNull()
    expect(screen.queryByTestId('result-gate-opened')).toBeNull()
    expect(screen.getByTestId('result-feed')).toBeInTheDocument()
  })
})

describe('Q126: the count and the points short', () => {
  it('counts from the result when given, else takes the server\'s count', () => {
    const data = attempt({ right: 4, score: 20, passed: false })
    expect(shownCorrectCount(data.result, data.questions, 9)).toBe(4)
    expect(shownCorrectCount([], data.questions, 3)).toBe(3)
    expect(shownCorrectCount([], data.questions, null)).toBeNull()
  })

  it('states the points short only below the pass mark', () => {
    expect(pointsShort(30, 40)).toBe(10)
    expect(pointsShort(40, 40)).toBeNull()
    expect(pointsShort(30, null)).toBeNull()
  })
})
