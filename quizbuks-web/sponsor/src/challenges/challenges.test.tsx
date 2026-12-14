import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { SPONSOR } from '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { challengePath, challengeResultPath, challengeRouteOf, challengesOf, CHALLENGES_PATH } from './api'
import { ChallengesPage } from './ChallengesPage'
import { challengesMessages } from './messages'
import { s36Messages } from './s36Messages'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }
const TREE = 'c1'
const PUB = 'p1'
const ATTEMPT = 'a1'
const pass = { op: 'ALL', items: [{ passed: true }] }

/** One node of the operator's copy, as `qb.sponsor.challenges` gives it. */
function row(over: Record<string, unknown> = {}) {
  return {
    approved: true, treeId: TREE, templateTreeId: 'tmpl', treeName: JSON.stringify({ en: 'Sponsor skills' }),
    nodeId: 'start', name: JSON.stringify({ en: 'Getting started' }), description: null,
    condition: JSON.stringify(pass), seq: 1, lit: false, litAt: null, unmet: '[]', refs: '[]',
    gates: 'qb.tree.gate.digital-prize-node', grantAmount: 200,
    publications: JSON.stringify([{ publicationId: PUB, name: 'First steps', translations: null,
      endAt: '2026-12-01T00:00:00Z', attemptId: null, status: null, deadline: null, startable: true }]),
    ...over,
  }
}

function started() {
  const now = new Date()
  return {
    attemptId: ATTEMPT, publicationId: PUB, status: 'IN_PROGRESS', startedAt: now.toISOString(),
    deadline: new Date(now.getTime() + 300_000).toISOString(), serverTime: now.toISOString(), timeLimitSec: 300,
    currentIndex: 0, resumed: false, answers: [], kind: 'QUIZ',
    questions: [{ no: 1, stem: 'What lights a node?', image: null, points: 5, selection: 'SINGLE',
      options: [{ no: 1, text: 'A pass', image: null }, { no: 2, text: 'A payment', image: null }] }],
  }
}

function finished(passed: boolean) {
  const base = started()
  return { attemptId: ATTEMPT, publicationId: PUB, name: 'First steps', status: 'SUBMITTED', kind: 'QUIZ',
    deadline: base.deadline, serverTime: new Date().toISOString(), score: passed ? 5 : 0, fullScore: 5, passScore: 5,
    passed, reward: 0, rewardStatus: 'NONE', rewardMethod: 'PLATFORM', cash: null, redeem: null, digital: null,
    questions: base.questions, result: [{ no: 1, selected: [passed ? 1 : 2], correct: [1], points: 5,
      earned: passed ? 5 : 0 }] }
}

/** The server as the challenges see it: an approved Sponsor of an operator with one copy and one challenge. */
function server(options: { rows?: () => unknown[]; passed?: boolean; aiAvailable?: number | null } = {}) {
  const sent: { name: string; input: Record<string, unknown> }[] = []
  const rows = options.rows ?? (() => [row()])
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const process = /^\/api\/processes\/([^/]+)\//.exec(path)
    if (process && request.method === 'POST') {
      const body = await request.clone().json() as Record<string, unknown>
      sent.push({ name: process[1], input: body })
      switch (process[1]) {
        case 'QB_SPONSOR_ATTEMPT_START': return json(200, { output: started() })
        case 'QB_SPONSOR_ATTEMPT_SAVE': return json(200, { output: { attemptId: ATTEMPT, savedAt: new Date().toISOString() } })
        case 'QB_SPONSOR_ATTEMPT_SUBMIT': return json(200, { output: { attemptId: ATTEMPT, status: 'SUBMITTED' } })
        case 'QB_SPONSOR_ATTEMPT_RESULT': return json(200, { output: finished(options.passed ?? true) })
        case 'QB_SPONSOR_MY_CERTIFICATES': return json(200, { output: { certificates: [] } })
        case 'QB_AI_CREDIT_STANDING': return json(200, { output: { feeOn: options.aiAvailable != null, remaining: 2500,
          reserved: 500, unbilledWithTax: 0, available: options.aiAvailable ?? null, returnable: null, minPurchase: null,
          lowAmount: null, low: false } })
        default: return json(404, {})
      }
    }
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 's1', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.sponsor.challenge'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: 'APPROVED' } }] })
      case '/api/queries/qb.sponsor.challenges':
        return json(200, { items: rows(), offset: 0, limit: 1000 })
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/queries/qb.sponsor.conversations-unread':
        return json(200, { items: [{ unread: 0 }], offset: 0, limit: 1 })
      default:
        return json(404, {})
    }
  })
  return { sent }
}

function wrap(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{children}</QueryClientProvider>)
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(async () => {
  document.documentElement.classList.remove('dark')
  await changeLanguage('en')
  vi.restoreAllMocks()
  cleanup()
  window.history.replaceState(null, '', '/')
})

describe('the Sponsor\'s challenges (F-S4c)', () => {
  it('has every text in every language, and its addresses', () => {
    const english = keyPaths(challengesMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(challengesMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
    }
    const board = keyPaths(s36Messages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(s36Messages[lng]), lng).toEqual(board)
      expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(board))
    }
    expect(challengeRouteOf(challengePath('p 1'))).toEqual({ publicationId: 'p 1' })
    expect(challengeRouteOf(challengeResultPath('a1'))).toEqual({ attemptId: 'a1' })
    expect(challengeRouteOf(CHALLENGES_PATH)).toBeNull()
    expect(challengeRouteOf(`${CHALLENGES_PATH}/a/b`)).toBeNull()
  })

  it('reads the nodes as maps, with their grants and challenges', () => {
    const { approved, maps } = challengesOf([row(), row({ nodeId: 'next', seq: 2, grantAmount: null,
      publications: '[]' })])
    expect(approved).toBe(true)
    expect(maps).toHaveLength(1)
    expect(maps[0].graph.nodes.map((n) => n.nodeId)).toEqual(['start', 'next'])
    expect([...maps[0].grants]).toEqual([['start', 200]])
    expect(maps[0].publications.get('start')?.[0]).toMatchObject({ publicationId: PUB, startable: true })
  })

  it('lists the operator\'s copy as drawn: the strip with the counts, a row per node and its state', async () => {
    await changeLanguage('zh')
    server({ rows: () => [
      row({ nodeId: 'basics', seq: 1, name: JSON.stringify({ zh: '发起方基础' }), lit: true,
        litAt: '2026-09-05T03:00:00Z', gates: 'qb.tree.gate.sponsor-apply-node', grantAmount: null,
        publications: JSON.stringify([{ publicationId: 'p0', name: 'Basics', translations: null, endAt: null,
          attemptId: 'a0', status: 'SUBMITTED', deadline: null, pickCount: 10, questionCount: 20, passScore: 40,
          timeLimitSec: 600, score: 46, startable: false }]) }),
      row({ nodeId: 'start', seq: 2, name: JSON.stringify({ zh: '电子奖品' }), grantAmount: 4000,
        publications: JSON.stringify([{ publicationId: PUB, name: 'First steps', translations: null, endAt: null,
          attemptId: null, status: null, deadline: null, pickCount: null, questionCount: 10, passScore: 40,
          timeLimitSec: 270, score: null, startable: true }]) }),
      row({ nodeId: 'store', seq: 3, name: JSON.stringify({ zh: '到店兑换' }), gates: 'qb.tree.gate.offline-redeem-node',
        grantAmount: null, unmet: JSON.stringify(['c1/start']),
        refs: JSON.stringify([{ node: 'start', tree: TREE, name: { zh: '电子奖品' }, lit: false }]), publications: '[]' }),
      row({ nodeId: 'ai', seq: 4, name: JSON.stringify({ zh: 'AI 出题' }), gates: null, grantAmount: null,
        publications: '[]' }),
      row({ nodeId: 'offer', seq: 5, name: JSON.stringify({ zh: '提供权益' }), lit: true, litAt: '2026-10-20T03:00:00Z',
        gates: null, grantAmount: null, publications: '[]',
        refs: JSON.stringify([{ node: 'basics', tree: TREE, name: { zh: '合作权益' }, lit: true }]) }),
    ] })
    const { container } = wrap(<ChallengesPage />)
    const map = await screen.findByTestId('challenge-map')
    expect(screen.getByTestId('s36-strip')).toHaveTextContent(
      '运营商在平台的「发起方之路」上出的挑战。和学者一样答题，合格就点亮一个点，开通一项功能，一直有效。')
    expect(within(screen.getByTestId('s36-strip')).getByText('开通一项功能').tagName).toBe('STRONG')
    expect(screen.getByTestId('s36-counts')).toHaveTextContent('已点亮 2 · 可挑战 1')
    expect(within(map).getByRole('heading', { level: 2 })).toHaveTextContent('发起方之路')
    const nodes = within(map).getAllByTestId('challenge-node')
    expect(nodes.map((n) => n.getAttribute('data-state'))).toEqual(['LIT', 'OPEN', 'LOCKED', 'WAITING', 'LIT'])
    expect(nodes.map((n) => within(n).getByTestId('challenge-node-name').textContent))
      .toEqual(['发起方基础', '电子奖品', '到店兑换', 'AI 出题', '提供权益'])
    expect(within(nodes[0]).getByTestId('challenge-node-how')).toHaveTextContent('10 题 · 9月5日点亮 46 分')
    expect(within(nodes[0]).getByTestId('challenge-node-opens')).toHaveTextContent('开通：申请成为发起方')
    expect(within(nodes[0]).getByTestId('challenge-node-state')).toHaveTextContent('已点亮')
    expect(within(nodes[0]).queryByTestId('challenge-start')).toBeNull()
    expect(within(nodes[1]).getByTestId('challenge-node-how')).toHaveTextContent('10 题，约 5 分钟 · 40 分合格')
    expect(within(nodes[1]).getByTestId('challenge-node-opens')).toHaveTextContent('开通：电子奖品；赠送额度 4,000')
    expect(within(nodes[1]).getByTestId('challenge-node-state')).toHaveTextContent('可挑战')
    expect(within(nodes[1]).getByTestId('challenge-start')).toHaveTextContent('开始挑战')
    expect(within(nodes[1]).getByTestId('challenge-start')).toHaveAttribute('href', expect.stringContaining(challengePath(PUB)))
    expect(within(nodes[2]).getByTestId('challenge-node-needs')).toHaveTextContent('要先点亮「电子奖品」')
    expect(within(nodes[2]).getByTestId('challenge-node-opens')).toHaveTextContent('开通：到店兑换')
    expect(within(nodes[3]).getByTestId('challenge-node-opens')).toBeEmptyDOMElement()
    // Board S36: a node lit after another keeps the prerequisite before its date.
    expect(within(nodes[4]).getByTestId('challenge-node-how')).toHaveTextContent('要先点亮「合作权益」 · 10月20日点亮')
    // Board S36: 开通 its own column beside the state and the button's column; the title inside the card.
    expect(within(nodes[1]).getByTestId('challenge-node-opens')).toHaveClass('sm:flex-[0_0_16rem]')
    expect(within(nodes[1]).getByTestId('challenge-node-action')).toContainElement(within(nodes[1]).getByTestId('challenge-start'))
    expect(map).toHaveClass('bg-card', 'border')
    expect(screen.getByTestId('s36-intro')).toHaveClass('flex-[1_1_20rem]')
    // No map view and no result link any more.
    expect(screen.queryByTestId('knowledge-map-node')).toBeNull()
    expect(screen.queryByTestId('challenge-result-link')).toBeNull()
    expect(await screen.findByTestId('certificates-none')).toBeInTheDocument()
    await expectAccessible(container)
    document.documentElement.classList.add('dark')
    await expectAccessible(container)
  })

  it('names the gates of Kudos, cash and AI, and a video challenge without count or score (Q119v)', async () => {
    await changeLanguage('zh')
    server({ rows: () => [
      row({ nodeId: 'video', seq: 1, name: JSON.stringify({ zh: '看官方视频' }), lit: true,
        litAt: '2026-09-05T03:00:00Z', grantAmount: 4000,
        gates: 'qb.tree.gate.digital-prize-node,qb.tree.gate.offline-redeem-node,qb.tree.gate.platform-kudos-node',
        publications: JSON.stringify([{ publicationId: 'p0', name: 'Video', translations: null, endAt: null,
          attemptId: 'a0', status: 'SUBMITTED', deadline: null, pickCount: null, questionCount: 3, passScore: 3,
          timeLimitSec: 600, score: 3, hasVideo: true, startable: false }]) }),
      row({ nodeId: 'cash', seq: 2, name: JSON.stringify({ zh: '现金' }), gates: 'qb.tree.gate.cash-node',
        grantAmount: null, publications: '[]' }),
      row({ nodeId: 'ai', seq: 3, name: JSON.stringify({ zh: 'AI' }), gates: 'qb.tree.gate.ai-node',
        grantAmount: null, publications: '[]' }),
    ], aiAvailable: 2000 })
    wrap(<ChallengesPage />)
    const map = await screen.findByTestId('challenge-map')
    const nodes = within(map).getAllByTestId('challenge-node')
    expect(within(nodes[0]).getByTestId('challenge-node-how')).toHaveTextContent(/^看官方视频答题 · 9月5日点亮$/)
    expect(within(nodes[0]).getByTestId('challenge-node-opens'))
      .toHaveTextContent(/^开通：学分、到店兑换、电子奖品；赠送额度 4,000$/)
    expect(within(nodes[1]).getByTestId('challenge-node-opens')).toHaveTextContent(/^开通：现金奖励$/)
    // The requester's ruling: the AI credit available now, as the AI credit page shows it.
    await waitFor(() => expect(within(nodes[2]).getByTestId('challenge-node-opens'))
      .toHaveTextContent(/^开通：用 AI 额度出题和翻译（额度已有 2,000）$/))
    // The bracket stays whole on its line (no break between 已有 and the amount).
    expect(within(nodes[2]).getByTestId('challenge-node-opens').textContent).toContain('（额度已有\u00a02,000）')
    expect(within(nodes[2]).getByTestId('challenge-node-opens-bracket')).toHaveClass('whitespace-nowrap')
    expect(within(nodes[2]).getByTestId('challenge-node-opens-bracket')).toHaveTextContent(/^（额度已有 2,000）$/)
  })

  it('leaves the AI credit out while the server cannot say what is available, and asks only when AI is opened', async () => {
    await changeLanguage('zh')
    const { sent } = server({ rows: () => [row({ nodeId: 'ai', seq: 1, name: JSON.stringify({ zh: 'AI' }),
      gates: 'qb.tree.gate.ai-node', grantAmount: null, publications: '[]' })], aiAvailable: null })
    wrap(<ChallengesPage />)
    const map = await screen.findByTestId('challenge-map')
    await waitFor(() => expect(sent.map((s) => s.name)).toContain('QB_AI_CREDIT_STANDING'))
    expect(within(map).getByTestId('challenge-node-opens')).toHaveTextContent(/^开通：用 AI 额度出题和翻译$/)
    cleanup()
    const other = server()
    wrap(<ChallengesPage />)
    await screen.findByTestId('challenge-map')
    expect(other.sent.map((s) => s.name)).not.toContain('QB_AI_CREDIT_STANDING')
  })

  it('names each map when the operator has more than one', async () => {
    server({ rows: () => [row(), row({ treeId: 'c2', treeName: JSON.stringify({ en: 'Second path' }) })] })
    wrap(<ChallengesPage />)
    const maps = await screen.findAllByTestId('challenge-map')
    expect(maps.map((m) => within(m).getByRole('heading', { level: 2 }).textContent))
      .toEqual(['Sponsor skills', 'Second path'])
  })

  it('says when there is none, and when the Sponsor is not approved yet', async () => {
    server({ rows: () => [] })
    const { unmount } = wrap(<ChallengesPage />)
    expect(await screen.findByTestId('challenges-none')).toBeInTheDocument()
    unmount()
    server({ rows: () => [row({ approved: false, publications: '[]' })] })
    wrap(<ChallengesPage />)
    expect(await screen.findByTestId('challenges-not-approved')).toBeInTheDocument()
  })

  it('answers a challenge with the shared player and shows the node lit with what it gave', async () => {
    let lit = false
    const { sent } = server({ rows: () => [row({ lit, publications: JSON.stringify([{ publicationId: PUB,
      name: 'First steps', translations: null, endAt: null, attemptId: ATTEMPT, status: lit ? 'SUBMITTED' : 'IN_PROGRESS',
      deadline: null, startable: !lit }]) })] })
    window.history.replaceState(null, '', challengePath(PUB))
    render(<App />)
    expect(await screen.findByTestId('play-question')).toHaveTextContent('What lights a node?')
    // Q120b: the Sponsor's page has its own head; the player's first row keeps the countdown alone.
    expect(within(screen.getByTestId('play-head')).getByTestId('play-timer')).toBeInTheDocument()
    expect(screen.queryByTestId('play-sponsor-name')).toBeNull()
    expect(screen.getByTestId('play-progress')).toHaveTextContent('Question 1 of 1 · 0 answered')
    await userEvent.click(screen.getAllByTestId('play-option')[0])
    lit = true
    await userEvent.click(screen.getByTestId('play-submit'))
    const confirm = await screen.findByTestId('play-confirm')
    expect(within(confirm).getByTestId('play-confirm-text')).toHaveTextContent('You cannot change them afterwards.')
    await userEvent.click(within(confirm).getByRole('button', { name: 'Submit answers' }))
    const result = await screen.findByTestId('challenge-result')
    expect(result).toHaveAttribute('data-passed', 'true')
    expect(await within(result).findByTestId('challenge-grant')).toHaveTextContent('200')
    // Q125: a lit node opens nothing any more (reward methods are applied for), so no method is named.
    expect(within(result).queryByTestId('challenge-gate')).toBeNull()
    expect(result).not.toHaveTextContent('digital prizes')
    expect(within(result).getAllByTestId('result-question')).toHaveLength(1)
    expect(sent.map((s) => s.name)).toEqual(expect.arrayContaining(['QB_SPONSOR_ATTEMPT_START',
      'QB_SPONSOR_ATTEMPT_SUBMIT', 'QB_SPONSOR_ATTEMPT_RESULT']))
    expect(sent.find((s) => s.name === 'QB_SPONSOR_ATTEMPT_SUBMIT')?.input).toMatchObject({ attemptId: ATTEMPT,
      publicationId: PUB })
    await expectAccessible()
  })

  it('says to wait for the next challenge when not passed', async () => {
    server({ passed: false })
    window.history.replaceState(null, '', challengeResultPath(ATTEMPT))
    render(<App />)
    const result = await screen.findByTestId('challenge-result')
    expect(result).toHaveAttribute('data-passed', 'false')
    expect(within(result).getByTestId('challenge-next')).toHaveTextContent('next challenge')
    await waitFor(() => expect(within(result).queryByTestId('challenge-grant')).toBeNull())
  })
})
