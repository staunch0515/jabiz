import { ApiError } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import i18next from 'i18next'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { MY_SPONSOR_QUERY } from '../mysponsor/api'
import type { PublicationView } from '../qb/play'
import type { Graph, GraphNode } from '../qb/tree/states'
import { PLATFORM_GATES_QUERY, welcomeNext, type GateKey, type PlatformGate } from './api'
import { conditionLines, litWhen, questionsAnswered, rightToPass, summaryOf, wholeMinutes } from './model'
import { BecomeScholarFirst, FeedScholarNotice, notScholar } from './scholar'
import { ScholarIntro } from './ScholarIntro'
import { HeadsProvider, useNavHidden, usePageHasOwnHead } from '../frame/Header'

/*
 * Q123a: the boards ㊹ (ScholarIntro v?), ㊹d (FeedGuest v163) and ㊹e (MainGuest v179) of artifact
 * 1JTTSLyfTm81D6mgTVG5V1 as assertions, in their words. Becoming a Sponsor (Q124, ㉕+ …) is become-sponsor.test.tsx.
 */

const readPublication = vi.hoisted(() => vi.fn())
const readMap = vi.hoisted(() => vi.fn())
const startAttempt = vi.hoisted(() => vi.fn())
const joinEntry = vi.hoisted(() => vi.fn())
vi.mock('../qb/play', async (original) => ({ ...(await original<typeof import('../qb/play')>()), readPublication,
  startAttempt }))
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
  publicationId, name, sponsorCompany: '好好学习吧平台官方', sponsorAvatar: null, cover: null, videoDurationSec: seconds, questionCount: 5, pickCount: null,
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
    const on = { scholar: gate('scholar') }
    expect(welcomeNext(null, on)).toBe('/become-scholar')
    expect(welcomeNext('/p/x', on)).toBe('/p/x')
    expect(welcomeNext(null, { ...on, scholar: gate('scholar', { open: true }) })).toBe('/')
    expect(welcomeNext(null, { ...on, scholar: OFF('scholar') })).toBe('/')
    expect(welcomeNext(null, null)).toBe('/')
  })

  /** ㊹2's quiz: the official one, 6 questions of 10 points, 60 to pass, its video a file (the first launch's). */
  const official = (over: Partial<PublicationView> = {}) => ({ ...quiz('p-scholar', '怎样成为学者', 55),
    questionCount: 6, fullScore: 60, passScore: 40, materials: [], video: 'https://videos.example.com/official/a.mp4',
    videoShared: true, ...over }) as PublicationView
  const asOfficial = (over: Partial<PublicationView> = {}) => readPublication.mockImplementation(
    ({ publicationId }: { publicationId: string }) => Promise.resolve(publicationId === 'p-scholar' ? official(over)
      : quiz(publicationId, '怎样成为发起方', 200)))

  it('㊹2: the title, one sentence, the video\'s still, the quiz\'s block and the fixed 「开始挑战」, in this order', async () => {
    asOfficial()
    const { container } = draw(<ScholarIntro country="JP" />, { scholar: gate('scholar') })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('先成为学者')
    expect(await screen.findByTestId('scholar-intro-text')).toHaveTextContent(
      /^答完 6 道题，合格就能开始挑战发起方的知识问答。$/)
    const video = screen.getByTestId('scholar-intro-video')
    expect(video).toHaveClass('aspect-video')
    // The video's own first frame (a file: the `<video>` itself, not played), with the play circle over it.
    const still = within(video).getByTestId('scholar-intro-still')
    expect(still.tagName).toBe('VIDEO')
    expect(still).toHaveAttribute('src', 'https://videos.example.com/official/a.mp4#t=0.1')
    expect(still).toHaveAttribute('preload', 'metadata')
    expect(within(video).getByTestId('scholar-intro-play')).toHaveAccessibleName('播放视频：怎样成为学者')
    const block = screen.getByTestId('scholar-intro-quiz')
    expect(block).toHaveAttribute('href', '/p/p-scholar')
    expect(block).toHaveAccessibleName('怎样成为学者：看规则')
    expect(within(block).getByTestId('scholar-intro-quiz-name')).toHaveTextContent('怎样成为学者')
    const publisher = within(block).getByTestId('scholar-intro-publisher')
    expect(within(publisher).getByText('好好学习吧平台官方')).toBeInTheDocument()
    expect(within(publisher).getByTestId('sponsor-initial')).toHaveClass('rounded-full', 'size-6')
    expect(within(block).getByTestId('scholar-intro-facts')).toHaveTextContent(/^6 题 · 答对 4 题合格$/)
    const startButton = screen.getByTestId('scholar-intro-start')
    expect(startButton.tagName).toBe('BUTTON')
    expect(startButton).toHaveTextContent(/^开始挑战$/)
    expect(screen.getByTestId('scholar-intro-bar')).toHaveClass('sticky', 'bottom-0')
    // The order the board draws them in.
    const order = ['scholar-intro-text', 'scholar-intro-video', 'scholar-intro-quiz', 'scholar-intro-start']
      .map((id) => screen.getByTestId(id))
    order.slice(1).forEach((node, i) => expect(order[i].compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)
      .toBeTruthy())
    // What ㊹ had and ㊹2 took away: no map, no benefits paragraph, no thumbnail row, no 「先看看」, no time, no ‹.
    for (const id of ['scholar-intro-map', 'scholar-intro-guest', 'scholar-intro-later']) {
      expect(screen.queryByTestId(id)).toBeNull()
    }
    expect(document.body).not.toHaveTextContent(/先看看|领奖|技能|成就|分钟|‹/)
    await expectAccessible(container)
  })

  it('㊹2 in Japanese and English: the boards\' words', async () => {
    asOfficial()
    await i18next.changeLanguage('ja')
    draw(<ScholarIntro country="JP" />, { scholar: gate('scholar') })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('まず学者になりましょう')
    expect(await screen.findByTestId('scholar-intro-text')).toHaveTextContent(
      /^6 問に答えて合格すると、主催者のクイズに挑戦できます。$/)
    expect(screen.getByTestId('scholar-intro-facts')).toHaveTextContent(/^6 問 · 4 問正解で合格$/)
    expect(screen.getByTestId('scholar-intro-start')).toHaveTextContent(/^挑戦を始める$/)
    expect(screen.getByTestId('scholar-intro-quiz')).toHaveAccessibleName('怎样成为学者：ルールを見る')
    cleanup()
    await i18next.changeLanguage('en')
    draw(<ScholarIntro country="JP" />, { scholar: gate('scholar') })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Become a Learner first')
    expect(await screen.findByTestId('scholar-intro-text')).toHaveTextContent(
      /^Answer 6 questions\. Pass, and you can take on Sponsors’ quizzes\.$/)
    expect(screen.getByTestId('scholar-intro-facts')).toHaveTextContent(/^6 questions · pass with 4 right$/)
    expect(screen.getByTestId('scholar-intro-start')).toHaveTextContent(/^Start the challenge$/)
    expect(screen.getByTestId('scholar-intro-play')).toHaveAccessibleName('Play video: 怎样成为学者')
  })

  it('㊹2: 「开始挑战」 starts the attempt and goes straight to the first question', async () => {
    asOfficial()
    startAttempt.mockResolvedValue({ attemptId: 'a-1', publicationId: 'p-scholar', questions: [] })
    draw(<ScholarIntro country="JP" />, { scholar: gate('scholar') })
    await screen.findByTestId('scholar-intro-text')
    fireEvent.click(screen.getByTestId('scholar-intro-start'))
    await waitFor(() => expect(window.location.pathname).toBe('/play/a-1'))
    expect(startAttempt.mock.calls[0][0]).toBe('p-scholar')
  })

  it('㊹2: the attempt is answered in the language the page shows the quiz in, not the quiz\'s main one', async () => {
    // The official quiz leads with Chinese; a Japanese interface is shown (and so answers) it in Japanese.
    asOfficial({ displayLanguage: 'ja' })
    startAttempt.mockResolvedValue({ attemptId: 'a-1', publicationId: 'p-scholar', questions: [] })
    draw(<ScholarIntro country="JP" />, { scholar: gate('scholar') })
    await screen.findByTestId('scholar-intro-text')
    fireEvent.click(screen.getByTestId('scholar-intro-start'))
    await waitFor(() => expect(startAttempt).toHaveBeenCalled())
    expect(startAttempt.mock.calls[0][2]).toBe('ja')
  })

  it('㊹2: tapping the still plays the video file there, with sound and its controls', async () => {
    asOfficial()
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    draw(<ScholarIntro country="JP" />, { scholar: gate('scholar') })
    fireEvent.click(await screen.findByTestId('scholar-intro-play'))
    const still = screen.getByTestId('scholar-intro-still') as HTMLVideoElement
    expect(play).toHaveBeenCalled()
    expect(still.muted).toBe(false)
    expect(still).toHaveAttribute('controls')
    expect(screen.queryByTestId('scholar-intro-play')).toBeNull()
    play.mockRestore()
  })

  it('2026-12-24: an upright video file plays 9:16 at the left (the home\'s rule), its shape read before the page shows',
    async () => {
    asOfficial({ videoVertical: false })
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(function (this: HTMLMediaElement) {
      queueMicrotask(() => {
        Object.defineProperty(this, 'videoWidth', { value: 1080, configurable: true })
        Object.defineProperty(this, 'videoHeight', { value: 1920, configurable: true })
        this.dispatchEvent(new Event('loadedmetadata'))
      })
    })
    draw(<ScholarIntro country="JP" />, { scholar: gate('scholar') })
    const video = await screen.findByTestId('scholar-intro-video')
    expect(video).toHaveAttribute('data-vertical', 'true')
    expect(video).toHaveClass('aspect-[9/16]', 'w-full', 'max-w-[287px]')
    expect(video).not.toHaveClass('aspect-video')
    // The still and, once tapped, the player fill that box (no strip with black at its sides).
    expect(within(video).getByTestId('scholar-intro-still')).toHaveClass('absolute', 'inset-0', 'size-full')
    vi.mocked(HTMLMediaElement.prototype.load).mockRestore()
  })

  it('2026-12-24: a file whose shape cannot be read keeps its card\'s flag', async () => {
    asOfficial({ videoVertical: true })
    draw(<ScholarIntro country="JP" />, { scholar: gate('scholar') })
    // jsdom loads no media: the probe gives up at once and the card's flag (upright) holds.
    expect(await screen.findByTestId('scholar-intro-video')).toHaveAttribute('data-vertical', 'true')
  })

  it('㊹2: another site\'s video shows the site\'s own picture of it, and its player once tapped', async () => {
    asOfficial({ video: 'https://www.youtube-nocookie.com/embed/abcdefghijk' })
    draw(<ScholarIntro country="JP" />, { scholar: gate('scholar') })
    const video = await screen.findByTestId('scholar-intro-video')
    expect(within(video).getByTestId('video-poster')).toHaveAttribute('src',
      'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg')
    fireEvent.click(within(video).getByTestId('scholar-intro-play'))
    expect(screen.getByTestId('video-player')).toHaveAttribute('data-autoplay', 'true')
  })

  it('㊹2 without a video: no still and no colour block; points that do not share out evenly say the pass mark', async () => {
    asOfficial({ video: null, fullScore: 100, passScore: 60, questionCount: 6 })
    draw(<ScholarIntro country="JP" />, { scholar: gate('scholar') })
    expect(await screen.findByTestId('scholar-intro-quiz')).toBeInTheDocument()
    expect(screen.queryByTestId('scholar-intro-video')).toBeNull()
    expect(screen.getByTestId('scholar-intro-facts')).toHaveTextContent(/^6 题 · 60 分合格$/)
  })

  it('stands alone: its own first row (no bar with ←) and no bottom menu', async () => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    client.setQueryData(PLATFORM_GATES_QUERY, { scholar: gate('scholar') })
    render(<QueryClientProvider client={client}><HeadsProvider><FrameProbe /><ScholarIntro country="JP" /></HeadsProvider>
    </QueryClientProvider>)
    expect(await screen.findByTestId('scholar-intro-quiz')).toBeInTheDocument()
    expect(screen.queryByTestId('frame-head')).toBeNull()
    expect(screen.queryByTestId('frame-nav')).toBeNull()
  })

  it('counts the right answers to pass when every question is worth the same', () => {
    expect(rightToPass({ questionCount: 6, pickCount: null, fullScore: 60, passScore: 40 })).toBe(4)
    expect(rightToPass({ questionCount: 10, pickCount: 5, fullScore: 50, passScore: 35 })).toBe(4)
    expect(rightToPass({ questionCount: 6, pickCount: null, fullScore: 100, passScore: 60 })).toBeNull()
    expect(rightToPass({ questionCount: 0, pickCount: null, fullScore: 0, passScore: 0 })).toBeNull()
  })

  it('goes home once a scholar, and while the gate is off', () => {
    draw(<ScholarIntro country="JP" />, { scholar: gate('scholar', { open: true }) })
    expect(screen.queryByTestId('scholar-intro')).toBeNull()
    cleanup()
    draw(<ScholarIntro country="JP" />, { scholar: OFF('scholar') })
    expect(screen.queryByTestId('scholar-intro')).toBeNull()
  })
})

describe('㊹d the home\'s first row, ㊹e a Sponsor\'s quiz before becoming a scholar', () => {
  it('is one box linking to ㊹: the gate\'s node with the gold ring, the sentence, "开始挑战"', async () => {
    draw(<FeedScholarNotice />, { scholar: gate('scholar') })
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
    draw(<FeedScholarNotice />, { scholar: gate('scholar', { open: true }) })
    expect(screen.queryByTestId('feed-scholar-notice')).toBeNull()
    cleanup()
    draw(<FeedScholarNotice />, { scholar: OFF('scholar') })
    expect(screen.queryByTestId('feed-scholar-notice')).toBeNull()
  })

  it('says what it takes in place of the start, with the whole-row "先成为学者"', async () => {
    const scholar = gate('scholar')
    draw(<BecomeScholarFirst gate={scholar} country="JP" />, { scholar })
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

describe('㊹e without the video\'s length (the card has none unless the video must be watched first)', () => {
  it('says the questions only (P11b)', async () => {
    readPublication.mockImplementation(({ publicationId }: { publicationId: string }) => Promise.resolve(
      { ...quiz(publicationId, '成为学者', 0), videoDurationSec: null }))
    const gates = { scholar: gate('scholar') }
    draw(<BecomeScholarFirst gate={gates.scholar} country="JP" />, gates)
    expect(await screen.findByText('先成为学者才能答题和领奖：答 5 道题。')).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('分钟')
  })
})
