import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { forgetReports } from '../exposure/reporter'
import { forgetAutoNext } from '../shorts/ShortsViewer'
import { fixDay } from '../test/fixedDay'
import { forgetPlayback } from '../video/playback'
import { forgetViews } from './reporter'

/*
 * Q127 (docs/quizbuks/plans/impl/Q127.md; taker canvas v304, boards ①v ①v2 ①b2 ⑤v ⑤v2): a video publication on
 * the home and in the video mode, its watching reported, and what follows, against a server as the app sees it.
 */

// The day after the video's.
fixDay(Date.parse('2026-12-21T03:00:00Z'))

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device' }
const YOUTUBE = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'

/** Board ①v's two posts: a quiz with its reward, then the platform's video. */
const QUIZ = { publicationId: 'q1', kind: 'QUIZ', name: '一片叶子背后的山', quizTitle: '一片叶子背后的山',
  introLead: '西双版纳的气候、古树茶与台地茶、遮阴树与生物多样性。', cover: null,
  video: YOUTUBE.replace('dQw4w9WgXcQ', 'qqqqqqqqqqq'), videoDurationSec: 95, videoVertical: false, maxReward: 100,
  rewardMethod: 'OFFLINE_REDEEM', redeemDescription: '试饮装', prizeName: '试饮装', gainNodes: 3, gainAchievement: '古树茶寻访者',
  completions: 60, passes: 41, sponsorName: null, sponsorCompany: '云岭茶舍（样板）', sponsorAvatar: null, sponsorCountry: 'JP',
  startAt: '2026-11-30T01:00:00Z', endAt: '2099-10-30T00:00:00Z', timeLimitSec: 300, questionCount: 10, fullScore: 50 }
const VIDEO = { publicationId: 'v1', kind: 'VIDEO', name: '怎样把好好学习吧放到手机桌面', quizTitle: '怎样把好好学习吧放到手机桌面',
  introLead: '在浏览器里打开，点「分享」，再点「添加到主屏幕」。', cover: null, video: YOUTUBE, videoDurationSec: 48,
  videoVertical: true, maxReward: 0, rewardMethod: 'NONE', completions: 0, passes: 0, sponsorName: null,
  sponsorCompany: '好好学习吧平台官方', sponsorAvatar: null, sponsorCountry: 'JP', startAt: '2026-12-20T03:00:00Z',
  endAt: '2027-12-21T03:00:00Z', timeLimitSec: 0, questionCount: 0, fullScore: 0, quizId: null, viewedAt: null }

interface Call { path: string; method: string; body: unknown }

function server(options: { feed?: Record<string, unknown>[]; emailVerified?: boolean; outcome?: string;
  publication?: Record<string, unknown>;
  report?: () => Response } = {}) {
  const calls: Call[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input
      : new Request(new URL(String(input), window.location.origin), { method: init?.method })
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    calls.push({ path, method: request.method, body })
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 'u1', displayName: 'Mei', email: 'mei@example.com', roles: ['QB_TAKER'],
          permissions: ['qb.me', 'qb.play'], emailVerified: options.emailVerified ?? true, idleTimeoutSeconds: 0 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: [{ id: 'p1', version: 1, attributes: { displayName: 'Mei', countryCode: 'JP',
          city: null, preferredCurrency: 'JPY', revision: 1 } }], offset: 0, limit: 1 })
      case '/api/queries/qb.app.feed':
        return json(200, { items: options.feed ?? [QUIZ, VIDEO], offset: 0, limit: 10 })
      case '/api/queries/qb.app.publication':
        return json(200, { items: options.publication ? [options.publication] : [], offset: 0, limit: 1 })
      case '/api/queries/qb.app.exposure-settings':
        return json(200, { items: [{ seconds: '10', pushEvery: '5', reportBatch: '20', reportIntervalSec: '30',
          maxPerCall: '50' }], offset: 0, limit: 1 })
      case '/api/processes/QB_VIDEO_VIEW_REPORT/latest':
        return options.report?.() ?? json(200, { output: { outcome: options.outcome ?? 'COUNTED',
          viewedAt: '2026-12-22T05:00:00Z' } })
      case '/api/client/region':
        return json(404, {})
      default:
        if (path.startsWith('/api/public/counters/')) return new Response(null, { status: 204 })
        if (path.startsWith('/api/processes/')) return json(200, { output: {} })
        return json(200, { items: [], offset: 0, limit: 20 })
    }
  })
  return {
    calls,
    views: () => calls.filter((c) => c.path === '/api/processes/QB_VIDEO_VIEW_REPORT/latest').map((c) => c.body),
    exposures: () => calls.filter((c) => c.path === '/api/processes/QB_EXPOSURE_REPORT/latest'),
    starts: () => calls.filter((c) => c.path.startsWith('/api/processes/QB_ATTEMPT_START')),
  }
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(async () => {
  session.clear()
  session.store('access', 'refresh')
  window.history.replaceState(null, '', '/')
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {},
    removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }))
  await changeLanguage('zh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  cleanup()
  forgetPlayback()
  forgetReports()
  forgetViews()
  forgetAutoNext()
  document.body.style.overflow = ''
  await changeLanguage('en')
})

async function openMode(id: string) {
  await screen.findAllByTestId('feed-card', {}, { timeout: 10_000 })
  window.history.pushState(null, '', `/?video=${id}`)
  window.dispatchEvent(new PopStateEvent('popstate'))
  return screen.findByTestId('shorts-viewer')
}
const current = () => screen.getAllByTestId('shorts-screen').find((s) => s.dataset.current)!
const posts = () => screen.queryAllByTestId('feed-card').map((post) => post.dataset.publication)

/** The player says it played `seconds` without a break. */
async function watch(seconds: number, now: { mockReturnValue: (value: number) => unknown }) {
  const frame = await screen.findByTitle(/怎样把好好学习吧放到手机桌面/) as HTMLIFrameElement
  const hear = (data: unknown) => act(() => {
    window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow, data: JSON.stringify(data) }))
  })
  now.mockReturnValue(5_000_000)
  hear({ event: 'infoDelivery', info: { playerState: 1, currentTime: 0, duration: 48 } })
  now.mockReturnValue(5_000_000 + seconds * 1000)
  hear({ event: 'infoDelivery', info: { currentTime: seconds } })
  return hear
}

describe('the home with a video publication (①v)', () => {
  it('lists it among the quizzes, in the feed\'s order, each in its own form', async () => {
    server()
    render(<App />)
    const cards = await screen.findAllByTestId('feed-card', {}, { timeout: 10_000 })
    expect(cards.map((post) => post.dataset.kind)).toEqual(['QUIZ', 'VIDEO'])
    expect(within(cards[0]).getByTestId('feed-card-reward')).toHaveTextContent('试饮装')
    expect(within(cards[0]).getByTestId('feed-card-gains')).toBeInTheDocument()
    expect(within(cards[1]).getByTestId('feed-card-head')).toHaveTextContent(/^好好学习吧平台官方·\s?12月20日$/)
    expect(within(cards[1]).queryByTestId('feed-card-reward')).toBeNull()
    expect(within(cards[1]).getByTestId('feed-card-share')).toBeInTheDocument()
    // Its words and its picture open the video mode on it.
    expect(within(cards[1]).getByTestId('feed-card-link')).toHaveAttribute('href', '/?video=v1')
    await expectAccessible()
  })
})

describe('a video publication in the video mode (⑤v)', () => {
  it('is the first page when tapped, with the Sponsor, the day, the title, the line and sharing; no reward, no challenge', async () => {
    server()
    render(<App />)
    await openMode('v1')
    expect(screen.getAllByTestId('shorts-screen')[0].dataset.publication).toBe('v1')
    const page = current()
    expect(page.dataset.kind).toBe('VIDEO')
    const foot = within(page).getByTestId('shorts-foot')
    const order = ['shorts-sponsor', 'shorts-date', 'shorts-name', 'shorts-intro', 'shorts-share', 'shorts-progress',
      'shorts-controls'].map((id) => within(foot).getByTestId(id))
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    expect(within(foot).getByTestId('shorts-sponsor')).toHaveTextContent('好好学习吧平台官方12月20日')
    expect(within(foot).getByTestId('shorts-name')).toHaveTextContent('怎样把好好学习吧放到手机桌面')
    expect(within(foot).getByTestId('shorts-intro')).toHaveTextContent('在浏览器里打开，点「分享」，再点「添加到主屏幕」。')
    for (const id of ['shorts-reward', 'shorts-start', 'shorts-continue', 'shorts-score', 'shorts-gains', 'shorts-left',
      'shorts-earned']) {
      expect(within(page).queryByTestId(id), id).toBeNull()
    }
    // Only ← at the top left and ··· at the right.
    expect(within(page).getByTestId('shorts-back')).toBeInTheDocument()
    expect(within(page).getByTestId('shorts-more')).toBeInTheDocument()
    await expectAccessible(page)
  })

  it('has ⑤\'s menu without "go to this publication", and says "not interested in this video"', async () => {
    server()
    render(<App />)
    await openMode('v1')
    const user = userEvent.setup()
    await user.click(within(current()).getByTestId('shorts-more'))
    const menu = await screen.findByTestId('shorts-menu')
    for (const id of ['shorts-menu-speed-1', 'shorts-menu-captions', 'shorts-menu-auto-next', 'shorts-menu-block-sponsor',
      'shorts-menu-report']) {
      expect(within(menu).getByTestId(id), id).toBeInTheDocument()
    }
    expect(within(menu).queryByTestId('shorts-menu-publication')).toBeNull()
    expect(within(menu).getByTestId('shorts-menu-not-interested')).toHaveTextContent('不想看这个视频')
    await expectAccessible(menu)
  })

  it.each([['ja', 'この動画は表示しない'], ['en', 'Not interested in this video']] as const)(
    'says "not interested in this video" in %s', async (language, text) => {
      await changeLanguage(language)
      server()
      render(<App />)
      await openMode('v1')
      await userEvent.setup().click(within(current()).getByTestId('shorts-more'))
      expect(within(await screen.findByTestId('shorts-menu')).getByTestId('shorts-menu-not-interested')).toHaveTextContent(text)
  })

  it('keeps a quiz\'s page as it was: its reward, its challenge and "go to this publication" (⑤v2)', async () => {
    server()
    render(<App />)
    await openMode('q1')
    const page = current()
    expect(within(page).getByTestId('shorts-reward')).toBeInTheDocument()
    expect(within(page).getByTestId('shorts-start')).toHaveTextContent('开始挑战')
    expect(within(page).getByTestId('shorts-left')).toBeInTheDocument()
    expect(within(page).queryByTestId('shorts-date')).toBeNull()
    await userEvent.setup().click(within(page).getByTestId('shorts-more'))
    const menu = await screen.findByTestId('shorts-menu')
    expect(within(menu).getByTestId('shorts-menu-publication')).toBeInTheDocument()
    expect(within(menu).getByTestId('shorts-menu-not-interested')).toHaveTextContent('不想看这个知识问答')
  })
})

describe('watching a video publication (Q127 §1 rule 3; ①v2)', () => {
  it('reports it once ten seconds played without a break, and not before', async () => {
    const now = vi.spyOn(Date, 'now')
    const api = server()
    render(<App />)
    await openMode('v1')
    const hear = await watch(9, now)
    expect(api.views()).toEqual([])
    now.mockReturnValue(5_010_000)
    hear({ event: 'infoDelivery', info: { currentTime: 10 } })
    await waitFor(() => expect(api.views()).toEqual([{ publicationId: 'v1', surface: 'MODE', seconds: 10, timer: 'PLAYER' }]))
    // Once: playing on reports nothing more, and it is no exposure of another's video.
    now.mockReturnValue(5_030_000)
    hear({ event: 'infoDelivery', info: { currentTime: 30 } })
    expect(api.views()).toHaveLength(1)
    expect(api.exposures()).toEqual([])
    expect(api.starts()).toEqual([])
  })

  it('starts again from nought after a pause', async () => {
    const now = vi.spyOn(Date, 'now')
    const api = server()
    render(<App />)
    await openMode('v1')
    const hear = await watch(6, now)
    hear({ event: 'infoDelivery', info: { playerState: 2 } })
    hear({ event: 'infoDelivery', info: { playerState: 1, currentTime: 6 } })
    now.mockReturnValue(5_015_000)
    hear({ event: 'infoDelivery', info: { currentTime: 15 } })
    expect(api.views()).toEqual([])
    now.mockReturnValue(5_016_000)
    hear({ event: 'infoDelivery', info: { currentTime: 16 } })
    await waitFor(() => expect(api.views()).toHaveLength(1))
  })

  it('takes it off the home once the server recorded it, without reading the feed again; the page being watched stays', async () => {
    const now = vi.spyOn(Date, 'now')
    const api = server()
    render(<App />)
    await openMode('v1')
    const feedReads = api.calls.filter((c) => c.path === '/api/queries/qb.app.feed').length
    await watch(10, now)
    await waitFor(() => expect(posts()).toEqual(['q1']))
    expect(api.calls.filter((c) => c.path === '/api/queries/qb.app.feed')).toHaveLength(feedReads)
    // The mode keeps the page it shows.
    expect(current().dataset.publication).toBe('v1')
    expect(screen.getByTestId('shorts-viewer')).toBeInTheDocument()
  })

  it('takes it off the home too when the server had it recorded before', async () => {
    const now = vi.spyOn(Date, 'now')
    server({ outcome: 'ALREADY' })
    render(<App />)
    await openMode('v1')
    await watch(10, now)
    await waitFor(() => expect(posts()).toEqual(['q1']))
  })

  it.each([['EXCLUDED'], ['NOT_VISIBLE'], ['NOT_LIVE'], ['TOO_SHORT'], ['DAILY_CAP']])(
    'leaves it on the home when the server answers %s', async (outcome) => {
      const now = vi.spyOn(Date, 'now')
      const api = server({ outcome })
      render(<App />)
      await openMode('v1')
      await watch(10, now)
      await waitFor(() => expect(api.views()).toHaveLength(1))
      await act(async () => { await Promise.resolve() })
      expect(posts()).toEqual(['q1', 'v1'])
    })

  it('records nothing for a taker whose address is not verified: they watch all the same', async () => {
    const now = vi.spyOn(Date, 'now')
    const api = server({ emailVerified: false })
    render(<App />)
    await openMode('v1')
    await watch(20, now)
    await act(async () => { await Promise.resolve() })
    expect(api.views()).toEqual([])
    expect(posts()).toEqual(['q1', 'v1'])
  })

  it('shows the empty home once the last one is watched and the mode is left (①b2)', async () => {
    const now = vi.spyOn(Date, 'now')
    server({ feed: [VIDEO] })
    render(<App />)
    await openMode('v1')
    await watch(10, now)
    // Still watching: the mode stays over the home.
    await waitFor(() => expect(posts()).toEqual([]))
    expect(screen.getByTestId('shorts-viewer')).toBeInTheDocument()
    expect(screen.queryByTestId('home-empty')).toBeNull()
    await userEvent.setup().click(within(current()).getByTestId('shorts-back'))
    const empty = await screen.findByTestId('home-empty')
    expect(within(empty).getByRole('heading', { name: '现在什么都没有' })).toBeInTheDocument()
    expect(empty).toHaveTextContent('适合你的知识问答和视频会显示在这里。')
    const under = screen.getByTestId('home-answered-hidden')
    expect(under).toHaveTextContent('答过的知识问答和看过的视频不在这里显示。')
    expect(within(under).getByTestId('home-show-answered')).toHaveTextContent('显示答过的知识问答')
    expect(within(under).getByTestId('home-search')).toHaveTextContent('搜索知识问答、视频或发起方')
    await expectAccessible()
  })
})

describe('the empty home in the other languages (①b2)', () => {
  it.each([['ja', 'いまは何もありません', 'あなた向けのクイズと動画がここに表示されます。'],
    ['en', 'Nothing here right now', 'Quizzes and videos for you will appear here.']] as const)('says so in %s', async (language, title, text) => {
    await changeLanguage(language)
    server({ feed: [] })
    render(<App />)
    const empty = await screen.findByTestId('home-empty', {}, { timeout: 10_000 })
    expect(within(empty).getByRole('heading', { name: title })).toBeInTheDocument()
    expect(empty).toHaveTextContent(text)
  })
})

describe('a video publication opened by its address, signed in (no page of its own)', () => {
  const OPENED = { ...VIDEO, canStart: false, canView: true, intro: VIDEO.introLead }

  it('opens the video mode on it, then the home\'s other videos, and reports its watching from the mode', async () => {
    const now = vi.spyOn(Date, 'now')
    const api = server({ publication: OPENED })
    window.history.replaceState(null, '', '/p/v1')
    render(<App />)
    await screen.findByTestId('shorts-viewer', {}, { timeout: 10_000 })
    await waitFor(() => expect(screen.getAllByTestId('shorts-screen').map((s) => s.dataset.publication))
      .toEqual(['v1', 'q1']))
    const screenOf = current()
    expect(screenOf.dataset.kind).toBe('VIDEO')
    expect(within(screenOf).queryByTestId('shorts-start')).toBeNull()
    // No page of the publication under the mode: no challenge, no reward.
    expect(screen.queryByTestId('detail-start')).toBeNull()
    await watch(10, now)
    await waitFor(() => expect(api.views()).toEqual([{ publicationId: 'v1', surface: 'MODE', seconds: 10,
      timer: 'PLAYER' }]))
  })

  it.each([['zh', '这个视频现在看不了'], ['ja', 'この動画は現在視聴できません'],
    ['en', 'This video cannot be watched now']] as const)('says in %s when it cannot be watched', async (language, title) => {
    await changeLanguage(language)
    const api = server({ publication: { ...OPENED, canView: false } })
    window.history.replaceState(null, '', '/p/v1')
    render(<App />)
    const page = await screen.findByTestId('detail-video-unavailable', {}, { timeout: 10_000 })
    expect(within(page).getByRole('heading', { name: title })).toBeInTheDocument()
    expect(screen.queryByTestId('shorts-viewer')).toBeNull()
    expect(api.views()).toEqual([])
    await expectAccessible()
  })
})
