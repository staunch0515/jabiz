import { ApiError } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { MY_SPONSOR_QUERY } from '../mysponsor/api'
import type { PublicationView } from '../qb/play'
import type { Graph, GraphNode } from '../qb/tree/states'
import { PLATFORM_GATES_QUERY, welcomeNext, type GateKey, type PlatformGate } from './api'
import { BecomeSponsorPage } from './BecomeSponsorPage'
import { conditionLines, litWhen, questionsAnswered, summaryOf, wholeMinutes } from './model'
import { BecomeScholarFirst, FeedScholarNotice, notScholar } from './scholar'
import { ScholarIntro } from './ScholarIntro'
import { HeadsProvider, useNavHidden, usePageHasOwnHead } from '../frame/Header'

/*
 * Q123a: the boards ㊹ (ScholarIntro v?), ㊹d (FeedGuest v163), ㊹e (MainGuest v179), ㉕ (BecomeSponsor v163) and ㉕d
 * (BecomeSponsorOk v181) of artifact 1JTTSLyfTm81D6mgTVG5V1 as assertions, in their words. ㊹ and ㊹b's "没合格可以重答"
 * is left out (Q2: retakes are package Q123c).
 */

const readPublication = vi.hoisted(() => vi.fn())
const readMap = vi.hoisted(() => vi.fn())
const joinEntry = vi.hoisted(() => vi.fn())
vi.mock('../qb/play', async (original) => ({ ...(await original<typeof import('../qb/play')>()), readPublication }))
vi.mock('../qb/tree/api', async (original) => ({ ...(await original<typeof import('../qb/tree/api')>()), readMap }))
vi.mock('../qb/region', () => ({ useMainlandChina: () => ({ mainlandChina: false, pending: false }) }))
vi.mock('@jabiz/client', async (original) => ({ ...(await original<typeof import('@jabiz/client')>()), joinEntry }))

const gate = (key: GateKey, over: Partial<PlatformGate> = {}): PlatformGate => ({
  gate: key, enabled: true, open: false, litAt: null, treeId: 'platform', nodeId: key === 'scholar' ? 'scholar' : 'sponsor',
  treeName: { zh: '好好学习吧的技能图' }, nodeName: { zh: key === 'scholar' ? '成为学者' : '成为发起方' },
  publicationId: key === 'scholar' ? 'p-scholar' : 'p-sponsor', ...over,
})
const OFF = (key: GateKey) => gate(key, { enabled: false, treeId: null, nodeId: null, publicationId: null })

/** The official quizzes: 2:10 and 5 questions (㊹), 3:20 and 5 questions (㉕). */
const quiz = (publicationId: string, name: string, seconds: number) => ({
  publicationId, name, cover: null, videoDurationSec: seconds, questionCount: 5, pickCount: null,
}) as unknown as PublicationView

/** ㉕: "成为发起方" wants 2 of 3: 了解条款 before answering (lit), 学者基本功 (lit), and a pass of its quiz. */
function platformMap(lit = false): Graph {
  const node: GraphNode = {
    nodeId: 'sponsor', name: { zh: '成为发起方' }, description: null, seq: 0, lit, unmet: [], gates: ['sponsor-apply'],
    achievements: [],
    condition: { op: 'AT_LEAST', n: 2, items: [{ node: 'terms', beforeAnswer: true }, { node: 'basics' }, { passed: true }] },
    refs: [{ node: 'terms', tree: 'platform', name: { zh: '了解条款' }, lit: true },
      { node: 'basics', tree: 'platform', name: { zh: '学者基本功' }, lit: true }],
  } as unknown as GraphNode
  return { treeId: 'platform', kind: 'KNOWLEDGE', ownerKind: 'PLATFORM', ownerId: null, name: { zh: '好好学习吧的技能图' },
    description: null, nodes: [node] } as unknown as Graph
}

/** ㊹: the platform map's first node 成为学者 and the four after it, which name it (all locked for a newcomer). */
function scholarMap(after = ['怎么答题', '学分与奖励', '安全领奖', '账号与隐私']): Graph {
  const first = { nodeId: 'scholar', name: { zh: '成为学者' }, description: null, seq: 0, lit: false, unmet: [],
    gates: ['scholar'], achievements: [], achievementId: 'c', condition: { passed: true }, refs: [] }
  const next = after.map((name, i) => ({ nodeId: `n${i}`, name: { zh: name }, description: null, seq: i + 1, lit: false,
    unmet: [], gates: [], achievements: [], condition: { op: 'ALL', items: [{ node: 'scholar' }, { passed: true }] },
    refs: [] }))
  return { treeId: 'platform', kind: 'KNOWLEDGE', ownerKind: 'PLATFORM', ownerId: null, name: { zh: '好好学习吧的技能图' },
    description: null, nodes: [first, ...next] } as unknown as Graph
}

/** The frame's two questions, as the frame asks them: does the page draw its own head, does it hide the navigation. */
function FrameProbe() {
  return <>{!usePageHasOwnHead() && <div data-testid="frame-head" />}{!useNavHidden() && <div data-testid="frame-nav" />}</>
}

let client: QueryClient
function draw(ui: ReactNode, gates: Record<GateKey, PlatformGate>, sponsor: unknown = null) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(PLATFORM_GATES_QUERY, gates)
  client.setQueryData([...MY_SPONSOR_QUERY, 'account'], sponsor)
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

beforeEach(async () => {
  await i18next.changeLanguage('zh')
  window.history.replaceState(null, '', '/')
  readPublication.mockImplementation(({ publicationId }: { publicationId: string }) => Promise.resolve(
    publicationId === 'p-scholar' ? quiz('p-scholar', '成为学者', 130) : quiz('p-sponsor', '怎样成为发起方', 200)))
  readMap.mockResolvedValue(platformMap())
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('becoming someone\'s reckoning (model.ts)', () => {
  it('says a video\'s length in whole minutes, at least one', () => {
    expect(wholeMinutes(130)).toBe(2)
    expect(wholeMinutes(20)).toBe(1)
    expect(wholeMinutes(null)).toBeNull()
    expect(wholeMinutes(0)).toBeNull()
  })
  it('counts the questions a taker answers: the picked ones, else all', () => {
    expect(questionsAnswered({ questionCount: 10, pickCount: 5 })).toBe(5)
    expect(questionsAnswered({ questionCount: 5, pickCount: null })).toBe(5)
  })
  it('sums a condition up as the board says it', () => {
    expect(summaryOf(platformMap().nodes[0].condition)).toEqual({ kind: 'atLeast', total: 3, n: 2 })
    expect(summaryOf({ op: 'ALL', items: [{ passed: true }, { node: 'a' }] } as never)).toEqual({ kind: 'all', total: 2, n: 2 })
    expect(summaryOf({ op: 'ANY', items: [{ passed: true }, { node: 'a' }] } as never)).toEqual({ kind: 'any', total: 2, n: 1 })
    expect(summaryOf({ passed: true } as never)).toEqual({ kind: 'all', total: 1, n: 1 })
  })
  it('lists the condition\'s lines: the nodes lit or not, before answering, and the pass', () => {
    expect(conditionLines(platformMap().nodes[0]).map((line) => [line.kind, line.lit])).toEqual(
      [['node', true], ['node', true], ['passed', false]])
    expect(conditionLines(platformMap().nodes[0])[0]).toMatchObject({ beforeAnswer: true })
  })
  it('says when the node was lit: today with the time, else the date', () => {
    const now = new Date(2026, 11, 2, 14, 0)
    expect(litWhen(new Date(2026, 11, 2, 13, 40).toISOString(), 'zh', now, (time) => `今天 ${time}`)).toBe('今天 13:40')
    expect(litWhen(new Date(2026, 10, 30, 9, 5).toISOString(), 'zh', now, (time) => `今天 ${time}`)).toMatch(/11月30日/)
    expect(litWhen(null, 'zh', now, (time) => time)).toBe('')
  })
})

describe('㊹ 先成为学者', () => {
  it('comes right after the welcome step while the gate wants it (a share link first; home otherwise)', () => {
    const on = { scholar: gate('scholar'), 'sponsor-apply': OFF('sponsor-apply') }
    expect(welcomeNext(null, on)).toBe('/become-scholar')
    expect(welcomeNext('/p/x', on)).toBe('/p/x')
    expect(welcomeNext(null, { ...on, scholar: gate('scholar', { open: true }) })).toBe('/')
    expect(welcomeNext(null, { ...on, scholar: OFF('scholar') })).toBe('/')
    expect(welcomeNext(null, null)).toBe('/')
  })

  it('says what it takes, the small map, the quiz as a row, then "开始挑战" and "先看看"', async () => {
    readMap.mockResolvedValue(scholarMap())
    const { container } = draw(<ScholarIntro country="JP" />, { scholar: gate('scholar'), 'sponsor-apply': OFF('sponsor-apply') })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('先成为学者')
    expect(await screen.findByTestId('scholar-intro-text')).toHaveTextContent(
      '看一段 2 分钟的视频，答 5 道题。合格以后你就是正式学者：可以答发起方的知识问答、领奖、记学分，点亮技能、得到成就。')
    // The board's small map: 成为学者 (can be challenged, the gold ring of its achievement) and the four after it, locked.
    const map = await screen.findByTestId('scholar-intro-map')
    expect(map).toHaveAttribute('aria-label', '好好学习吧的技能图：第一个点是成为学者，后面4个点都锁着')
    expect(map.querySelectorAll('[data-glyph="CAN_ANSWER"]')).toHaveLength(1)
    expect(map.querySelectorAll('[data-glyph="LOCKED"]')).toHaveLength(4)
    expect(map.querySelector('[data-testid="glyph-gold"]')).not.toBeNull()
    expect(map).toHaveTextContent('成为学者')
    expect(map).toHaveTextContent('点亮后，后面的点才打开')
    expect(screen.queryByTestId('scholar-intro-node')).toBeNull()
    expect(screen.getByTestId('scholar-intro-video')).toHaveTextContent('成为学者')
    expect(screen.getByTestId('scholar-intro-video')).toHaveTextContent('2:10')
    expect(screen.getByTestId('scholar-intro-video')).toHaveTextContent('好好学习吧 · 5 题')
    expect(within(screen.getByTestId('scholar-intro-video')).getByTestId('row-more')).toBeInTheDocument()
    expect(screen.getByTestId('scholar-intro-guest')).toHaveTextContent('还没成为学者也可以先看看')
    expect(screen.getByTestId('scholar-intro-start')).toHaveTextContent('开始挑战')
    expect(screen.getByTestId('scholar-intro-start')).toHaveAttribute('href', '/p/p-scholar')
    expect(screen.getByTestId('scholar-intro-later')).toHaveTextContent('先看看')
    expect(screen.getByTestId('scholar-intro-later')).toHaveAttribute('href', '/')
    expect(document.body).not.toHaveTextContent(/重答|‹/)
    await expectAccessible(container)
  })

  it('stands alone: its own first row (no bar with ←) and no bottom menu', async () => {
    readMap.mockResolvedValue(scholarMap())
    client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    client.setQueryData(PLATFORM_GATES_QUERY, { scholar: gate('scholar'), 'sponsor-apply': OFF('sponsor-apply') })
    render(<QueryClientProvider client={client}><HeadsProvider><FrameProbe /><ScholarIntro country="JP" /></HeadsProvider>
    </QueryClientProvider>)
    expect(await screen.findByTestId('scholar-intro-map')).toBeInTheDocument()
    expect(screen.queryByTestId('frame-head')).toBeNull()
    expect(screen.queryByTestId('frame-nav')).toBeNull()
  })

  it('draws the first node alone when nothing follows it yet', async () => {
    readMap.mockResolvedValue(scholarMap([]))
    draw(<ScholarIntro country="JP" />, { scholar: gate('scholar'), 'sponsor-apply': OFF('sponsor-apply') })
    const map = await screen.findByTestId('scholar-intro-map')
    expect(map.querySelectorAll('[data-glyph]')).toHaveLength(1)
    expect(map).not.toHaveTextContent('点亮后，后面的点才打开')
  })

  it('goes home once a scholar, and while the gate is off', () => {
    draw(<ScholarIntro country="JP" />, { scholar: gate('scholar', { open: true }), 'sponsor-apply': OFF('sponsor-apply') })
    expect(screen.queryByTestId('scholar-intro')).toBeNull()
    cleanup()
    draw(<ScholarIntro country="JP" />, { scholar: OFF('scholar'), 'sponsor-apply': OFF('sponsor-apply') })
    expect(screen.queryByTestId('scholar-intro')).toBeNull()
  })
})

describe('㊹d the home\'s first row, ㊹e a Sponsor\'s quiz before becoming a scholar', () => {
  it('is one box linking to ㊹: the gate\'s node with the gold ring, the sentence, "开始挑战"', async () => {
    draw(<FeedScholarNotice />, { scholar: gate('scholar'), 'sponsor-apply': OFF('sponsor-apply') })
    const row = screen.getByTestId('feed-scholar-notice')
    expect(row.tagName).toBe('A')
    expect(row).toHaveAttribute('href', '/become-scholar')
    const glyph = within(row).getByTestId('scholar-gate-glyph')
    expect(glyph.querySelector('[data-glyph="CAN_ANSWER"]')).not.toBeNull()
    expect(within(glyph).getByTestId('glyph-gold')).toBeInTheDocument()
    expect(row.lastElementChild).toHaveTextContent(/^开始挑战$/)
    expect(row).toHaveTextContent('先成为学者，才能答题和领奖')
    expect(row).toHaveTextContent('开始挑战')
    await expectAccessible(row.parentElement!)
  })

  it('is not there for a scholar, nor while the gate is off', () => {
    draw(<FeedScholarNotice />, { scholar: gate('scholar', { open: true }), 'sponsor-apply': OFF('sponsor-apply') })
    expect(screen.queryByTestId('feed-scholar-notice')).toBeNull()
    cleanup()
    draw(<FeedScholarNotice />, { scholar: OFF('scholar'), 'sponsor-apply': OFF('sponsor-apply') })
    expect(screen.queryByTestId('feed-scholar-notice')).toBeNull()
  })

  it('says what it takes in place of the start, with the whole-row "先成为学者"', async () => {
    const scholar = gate('scholar')
    draw(<BecomeScholarFirst gate={scholar} country="JP" />, { scholar, 'sponsor-apply': OFF('sponsor-apply') })
    expect(await screen.findByText('先成为学者才能答题和领奖：看 2 分钟视频、答 5 道题。')).toBeInTheDocument()
    // The sentence sits in the box beside the gate's node; the button is the words alone (no icon), after the box.
    const text = screen.getByTestId('detail-not-scholar-text')
    expect(text.previousElementSibling).toHaveAttribute('data-testid', 'scholar-gate-glyph')
    expect(screen.getByTestId('detail-become-scholar')).toHaveTextContent(/^先成为学者$/)
    expect(screen.getByTestId('detail-become-scholar').querySelector('svg')).toBeNull()
    expect(screen.getByTestId('detail-become-scholar')).toHaveAttribute('href', '/become-scholar')
  })

  it('knows the server\'s refusal', () => {
    const refusal = new ApiError(422, { violations: [{ field: 'publicationId', ruleCode: 'QB_NOT_SCHOLAR', message: 'no' }] })
    expect(notScholar(refusal)).toBe(true)
    expect(notScholar(new Error('x'))).toBe(false)
  })
})

describe('㉕ 成为发起方 before the node is lit, ㉕d once it is', () => {
  it('㉕: what Sponsors do, then the gate\'s card with each condition and "开始挑战"', async () => {
    const { container } = draw(<BecomeSponsorPage country="JP" />,
      { scholar: OFF('scholar'), 'sponsor-apply': gate('sponsor-apply') })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('成为发起方')
    expect(screen.getByTestId('become-sponsor-page')).toHaveTextContent('认识你的产品')
    expect(screen.getByTestId('become-sponsor-page')).toHaveTextContent('需要：营业执照或机构证明、一个收款账户。审核一般 1–2 个工作日。')
    const card = await screen.findByTestId('become-sponsor-gate')
    expect(card).toHaveTextContent('先点亮「成为发起方」')
    expect(await screen.findByTestId('become-sponsor-condition-1')).toHaveTextContent('答之前先点亮：了解条款')
    expect(card).toHaveTextContent('技能图上的一个技能点 · 3 条满足 2 条')
    expect(screen.getByTestId('become-sponsor-condition-1')).toHaveTextContent('已点亮')
    expect(screen.getByTestId('become-sponsor-condition-2')).toHaveTextContent('学者基本功')
    expect(screen.getByTestId('become-sponsor-condition-3')).toHaveTextContent('答「怎样成为发起方」并合格')
    expect(screen.getByTestId('become-sponsor-condition-3')).toHaveTextContent('3 分 20 秒的视频 · 5 题 · 没有奖励')
    expect(screen.getByTestId('become-sponsor-challenge')).toHaveTextContent('开始挑战')
    expect(screen.getByTestId('become-sponsor-challenge')).toHaveAttribute('href', '/p/p-sponsor')
    expect(screen.getByTestId('become-sponsor-page')).toHaveTextContent('点亮以后，这里换成「申请成为发起方」')
    expect(screen.queryByTestId('become-sponsor-apply')).toBeNull()
    await expectAccessible(container)
  })

  it('㉕: its first row is its own title (no bar with ←), as every page under another', () => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    client.setQueryData(PLATFORM_GATES_QUERY, { scholar: OFF('scholar'), 'sponsor-apply': gate('sponsor-apply') })
    client.setQueryData([...MY_SPONSOR_QUERY, 'account'], null)
    render(<QueryClientProvider client={client}><HeadsProvider><FrameProbe /><BecomeSponsorPage country="JP" />
    </HeadsProvider></QueryClientProvider>)
    expect(screen.queryByTestId('frame-head')).toBeNull()
    expect(screen.getByTestId('page-lead')).toHaveTextContent('成为发起方')
  })

  it('㉕d: lit, "申请成为发起方" joins the Sponsor sign-in and links the console', async () => {
    joinEntry.mockResolvedValue(undefined)
    const litAt = new Date()
    litAt.setHours(13, 40, 0, 0)
    draw(<BecomeSponsorPage country="JP" />,
      { scholar: OFF('scholar'), 'sponsor-apply': gate('sponsor-apply', { open: true, litAt: litAt.toISOString() }) })
    const lit = screen.getByTestId('become-sponsor-lit')
    expect(lit).toHaveTextContent('已点亮「成为发起方」')
    expect(lit).toHaveTextContent('今天 13:40 · 现在可以申请了')
    // ㉕d: a tinted box with the lit node (gold ring), and the ink apply button.
    expect(lit).toHaveClass('bg-muted', 'rounded-[18px]')
    expect(within(lit).getByTestId('become-sponsor-lit-glyph').querySelector('[data-glyph="LIT"]')).not.toBeNull()
    expect(screen.getByTestId('become-sponsor-apply')).toHaveClass('bg-foreground', 'text-background')
    expect(screen.queryByTestId('become-sponsor-gate')).toBeNull()
    await userEvent.click(screen.getByTestId('become-sponsor-apply'))
    expect(joinEntry).toHaveBeenCalledWith('sponsor')
    expect(await screen.findByTestId('become-sponsor-onboarding')).toHaveAttribute('href', '/sponsor/onboarding')
  })

  it('says why when the sign-up guard refuses', async () => {
    joinEntry.mockRejectedValue(new ApiError(403, { detail: '先点亮「成为发起方」' }))
    draw(<BecomeSponsorPage country="JP" />,
      { scholar: OFF('scholar'), 'sponsor-apply': gate('sponsor-apply', { open: true, litAt: new Date().toISOString() }) })
    await userEvent.click(screen.getByTestId('become-sponsor-apply'))
    expect(await screen.findByTestId('become-sponsor-refused')).toBeInTheDocument()
    expect(screen.queryByTestId('become-sponsor-onboarding')).toBeNull()
  })

  it('B-02: the gate not set up says applying is not open, with no apply button that could only be refused', async () => {
    const { container } = draw(<BecomeSponsorPage country="JP" />,
      { scholar: OFF('scholar'), 'sponsor-apply': OFF('sponsor-apply') })
    // Where ㉕'s card sits, in ㉕d's tinted box: the state, then when it changes (⑦c); no button, no bottom bar.
    const box = screen.getByTestId('become-sponsor-not-open')
    expect(box).toHaveClass('bg-muted', 'rounded-[18px]')
    expect(within(box).getByText('申请还没有开放').tagName).toBe('B')
    expect(box).toHaveTextContent('开放后这里会出现「成为发起方」技能点，点亮后就能申请。')
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByTestId('become-sponsor-apply')).toBeNull()
    expect(screen.queryByTestId('become-sponsor-challenge')).toBeNull()
    expect(screen.queryByTestId('become-sponsor-gate')).toBeNull()
    expect(screen.queryByTestId('become-sponsor-lit')).toBeNull()
    await expectAccessible(container)
  })

  it('is not for a Sponsor: their own page instead', () => {
    draw(<BecomeSponsorPage country="JP" />, { scholar: OFF('scholar'), 'sponsor-apply': gate('sponsor-apply') },
      { sponsorId: 's-1' })
    expect(screen.queryByTestId('become-sponsor-page')).toBeNull()
  })

  it('has no conditions to show where the map is not readable, and says nothing wrong', async () => {
    readMap.mockRejectedValue(new Error('offline'))
    draw(<BecomeSponsorPage country="JP" />, { scholar: OFF('scholar'), 'sponsor-apply': gate('sponsor-apply') })
    const card = await screen.findByTestId('become-sponsor-gate')
    expect(within(card).queryByTestId('become-sponsor-condition-1')).toBeNull()
  })
})

describe('㊹ ㊹e without the video\'s length (the card has none unless the video must be watched first)', () => {
  it('says only the questions, and the thumbnail carries no time; ㊹e says the questions too (P11b)', async () => {
    readMap.mockResolvedValue(scholarMap())
    readPublication.mockImplementation(({ publicationId }: { publicationId: string }) => Promise.resolve(
      { ...quiz(publicationId, '成为学者', 0), videoDurationSec: null }))
    const gates = { scholar: gate('scholar'), 'sponsor-apply': OFF('sponsor-apply') }
    draw(<ScholarIntro country="JP" />, gates)
    expect(await screen.findByTestId('scholar-intro-text')).toHaveTextContent(
      /^答 5 道题。合格以后你就是正式学者：可以答发起方的知识问答、领奖、记学分，点亮技能、得到成就。$/)
    expect(screen.getByTestId('scholar-intro-video')).not.toHaveTextContent(/\d:\d\d/)
    expect(document.body).not.toHaveTextContent('分钟')
    cleanup()
    draw(<BecomeScholarFirst gate={gates.scholar} country="JP" />, gates)
    expect(await screen.findByText('先成为学者才能答题和领奖：答 5 道题。')).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('分钟')
  })
})
