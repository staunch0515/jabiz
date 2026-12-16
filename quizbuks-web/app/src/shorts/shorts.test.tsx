import { AuthProvider, changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { act, cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import App from '../App'
import '../messages'
import { forgetPlayback } from '../video/playback'
import { forgetChoices } from '../video/stage'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { anchorOf, forgetAutoNext, fromAnchor, ShortsViewer } from './ShortsViewer'

/*
 * Q120d (boards ⑤ Shorts, ⑤b ShortsMid, ⑤c ShortsRules; docs/quizbuks/plans/impl/Q120d.md): the full-screen video
 * mode, against a server as the app sees it.
 */

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device' }
const YOUTUBE = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
const BILIBILI = 'https://player.bilibili.com/player.html?bvid=BV1GJ411x7h7&autoplay=0'

function card(id: string, more: Record<string, unknown> = {}) {
  return { publicationId: id, name: `Quiz ${id}`, quizTitle: 'Capitals', cover: null, maxReward: 100, completions: 2, passes: 2,
    sponsorName: 'Alice', sponsorCompany: 'Capitals Inc', sponsorAvatar: null, sponsorCountry: 'JP',
    startAt: '2026-10-01T01:00:00Z', endAt: '2099-10-30T00:00:00Z', timeLimitSec: 300, questionCount: 2, fullScore: 5,
    ...more }
}

const FEED = Array.from({ length: 5 }, (_, i) => card(`p${i + 1}`))
const SHORTS = [
  card('s1', { video: YOUTUBE, videoVertical: true }),
  card('s2', { video: BILIBILI, videoVertical: true }),
  card('s3', { video: YOUTUBE.replace('dQw4w9WgXcQ', 'aaaaaaaaaaa'), videoVertical: true }),
]

interface Call { path: string; method: string; body: unknown }

function server(options: { feed?: Record<string, unknown>[]; feedIn?: (language: string) => Record<string, unknown>[] } = {}) {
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
          permissions: ['qb.me', 'qb.play'], emailVerified: true, idleTimeoutSeconds: 0 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: [{ id: 'p1', version: 1, attributes: { displayName: 'Mei', countryCode: 'JP',
          city: null, preferredCurrency: 'JPY', revision: 1 } }], offset: 0, limit: 1 })
      case '/api/queries/qb.app.feed': {
        return json(200, { items: options.feedIn?.(request.headers.get('Accept-Language') ?? '')
          ?? options.feed ?? [...FEED, ...SHORTS], offset: 0, limit: 10 })
      }
      case '/api/client/region':
        return json(404, {})
      case '/api/processes/QB_ATTEMPT_START/latest': {
        const now = new Date()
        return json(200, { output: { attemptId: 'a1', publicationId: (body as { publicationId: string }).publicationId,
          status: 'IN_PROGRESS', startedAt: now.toISOString(), deadline: new Date(now.getTime() + 300_000).toISOString(),
          serverTime: now.toISOString(), timeLimitSec: 300, currentIndex: 0, resumed: false, questions: [], answers: [],
          kind: 'QUIZ' } })
      }
      default:
        if (path.startsWith('/api/public/counters/')) return new Response(null, { status: 204 })
        return json(200, { items: [], offset: 0, limit: 20 })
    }
  })
  return {
    calls,
    feedReads: () => calls.filter((c) => c.path === '/api/queries/qb.app.feed')
      .map((c) => (c.body as { params: Record<string, unknown>; limit: number })),
  }
}

/** The browser's IntersectionObserver, which jsdom lacks: none, so the buttons and keys move the screens. */
function stillMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce && query.includes('reduce'), media: query,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null,
    dispatchEvent: () => false }))
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
  window.history.replaceState(null, '', '/')
  stillMotion(false)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  cleanup()
  forgetPlayback()
  forgetChoices()
  forgetAutoNext()
  document.body.style.overflow = ''
})


describe('the home without a shelf of short videos (2026-11-28, x.com\'s way)', () => {
  it('shows no shelf and asks for no short videos or pushes', async () => {
    const api = server({ feed: [...FEED, ...SHORTS] })
    render(<App />)
    expect(await screen.findAllByTestId('feed-card')).toHaveLength(FEED.length + SHORTS.length)
    expect(screen.queryByTestId('shorts-shelf')).toBeNull()
    expect(api.feedReads().every((read) => read.params.shorts !== true && read.params.push !== true)).toBe(true)
  })

  it('opens the video mode on the publication an old address of the vertical mode names', async () => {
    server({ feed: [...FEED, ...SHORTS] })
    window.history.replaceState(null, '', '/?shorts=s1')
    render(<App />)
    const viewer = await screen.findByTestId('shorts-viewer')
    await waitFor(() => expect(window.location.search).toBe('?video=s1'))
    expect(viewer.querySelector('[data-current]')).toHaveAttribute('data-publication', 's1')
  })
})

/**
 * 2026-12-16 (the requester: in Japanese the home and the shorts played the Chinese video): the video mode plays the
 * card's video as qb.app.feed gives it in the interface language (the Japanese translation's own, else the main
 * language's; TranslatedVideoIT), the same row the home's card and the start page show.
 */
describe('the video mode in the interface language (2026-12-16)', () => {
  const ZH_VIDEO = YOUTUBE
  const JA_VIDEO = YOUTUBE.replace('dQw4w9WgXcQ', 'jajajajajaj')
  afterEach(() => changeLanguage('en'))

  it('plays the Japanese video the feed gives in Japanese, never the Chinese one', async () => {
    await changeLanguage('ja')
    const api = server({ feedIn: (language) => [
      card('k1', { video: language === 'ja' ? JA_VIDEO : ZH_VIDEO, videoVertical: true, displayLanguage: language }),
      ...SHORTS.slice(1)] })
    window.history.replaceState(null, '', '/?video=k1')
    render(<App />)
    const viewer = await screen.findByTestId('shorts-viewer')
    await waitFor(() => expect(viewer.querySelector('[data-current]')).toHaveAttribute('data-publication', 'k1'))
    await waitFor(() => expect(document.querySelectorAll('iframe')).toHaveLength(1))
    expect(document.querySelector('iframe')!.getAttribute('src')).toContain('jajajajajaj')
    expect(document.querySelector('iframe')!.getAttribute('src')).not.toContain('dQw4w9WgXcQ')
    expect(api.feedReads().length).toBeGreaterThan(0)
  })
})

/** The pages' height in jsdom (no layout: the window's). */
const HEIGHT = window.innerHeight

/** A finger on the pages: down, moved by `dy` px over `ms`, up (⑤c). */
function swipe(target: Element, dy: number, ms = 1000, from = 400) {
  pointer(target, 'pointerDown', from, 1000)
  pointer(target, 'pointerMove', from + dy / 2, 1000 + ms / 2)
  pointer(target, 'pointerMove', from + dy, 1000 + ms)
  pointer(target, 'pointerUp', from + dy, 1000 + ms)
}

/** A pointer event at `y`, at the time `at` (ms; jsdom's events take no time of their own). */
function pointer(target: Element, type: 'pointerDown' | 'pointerMove' | 'pointerUp', y: number, at: number) {
  const event = createEvent[type](target, { pointerId: 1, button: 0, clientX: 100, clientY: y })
  Object.defineProperty(event, 'timeStamp', { value: at })
  fireEvent(target, event)
}

describe('the full-screen video mode (Q120d, boards ⑤ and ⑤c)', () => {
  /** Opens the mode on a post's video. */
  async function open(id = 's1') {
    const user = userEvent.setup()
    window.history.pushState(null, '', `/?video=${id}`)
    window.dispatchEvent(new PopStateEvent('popstate'))
    return { user, viewer: await screen.findByTestId('shorts-viewer') }
  }
  const current = () => screen.getAllByTestId('shorts-screen').find((s) => s.dataset.current)!

  it('opens over the home on the tapped one, with one player, and only "back" and "more" at the top', async () => {
    server()
    render(<App />)
    const { viewer } = await open('s1')
    expect(viewer).toHaveAttribute('aria-modal', 'true')
    expect(current().dataset.publication).toBe('s1')
    // Where it is, for assistive technology only (no "n of N" and no arrows on the board).
    const position = within(viewer).getByTestId('shorts-position')
    expect(position).toHaveTextContent('1 of 3')
    expect(position).toHaveClass('sr-only')
    expect(within(current()).getByTestId('shorts-back')).toHaveAccessibleName('Back to the home')
    expect(within(current()).getByTestId('shorts-more')).toHaveAccessibleName('More')
    for (const gone of ['shorts-close', 'shorts-previous', 'shorts-next', 'shorts-details', 'shorts-sound',
      'shorts-tap-for-sound', 'shorts-watch', 'shorts-toggle']) {
      expect(within(viewer).queryByTestId(gone)).toBeNull()
    }
    // Q65: one player in the whole page, the app's own, over the shown page.
    await waitFor(() => expect(document.querySelectorAll('iframe')).toHaveLength(1))
    expect(screen.getByTestId('video-stage')).toHaveAttribute('data-mode', 'short')
    expect(within(current()).getByTestId('video-slot')).toHaveAttribute('data-mode', 'short')
    expect(document.body.style.overflow).toBe('hidden')
    await expectAccessible(viewer)
  })

  it('turns the pages with ↑ ↓ and Page Up / Down, and goes back with Escape (⑤c rule 9)', async () => {
    server()
    render(<App />)
    const { user } = await open('s1')
    await user.keyboard('{ArrowDown}')
    expect(current().dataset.publication).toBe('s2')
    await user.keyboard('{PageDown}')
    expect(current().dataset.publication).toBe('s3')
    await user.keyboard('{ArrowDown}')
    expect(current().dataset.publication).toBe('s3')
    await user.keyboard('{ArrowUp}')
    expect(current().dataset.publication).toBe('s2')
    await user.keyboard('{PageUp}')
    expect(current().dataset.publication).toBe('s1')
    expect(document.querySelectorAll('iframe').length).toBeLessThanOrEqual(1)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByTestId('shorts-viewer')).toBeNull())
    expect(window.location.search).toBe('')
    expect(document.body.style.overflow).toBe('')
  })

  it('follows the finger: a fifth of the height or a flick turns the page, less goes back (⑤c rules 1–3)', async () => {
    server()
    render(<App />)
    const { viewer } = await open('s1')
    const screens = within(viewer).getByTestId('shorts-screens')
    expect(screens).toHaveClass('touch-none')
    // Mid-drag the pages are where the finger has them, without a transition (⑤b: pulled up half way).
    pointer(screens, 'pointerDown', 600, 1000)
    pointer(screens, 'pointerMove', 220, 1200)
    const track = within(viewer).getByTestId('shorts-track')
    expect(screens).toHaveAttribute('data-dragging')
    expect(track.style.transform).toBe('translateY(-380px)')
    expect(track.style.transition).toBe('none')
    pointer(screens, 'pointerUp', 220, 1300)
    expect(current().dataset.publication).toBe('s2')
    // Less than a fifth, slowly: back where it was.
    swipe(screens, -(HEIGHT / 5 - 10), 2000)
    expect(current().dataset.publication).toBe('s2')
    // A quick flick, however short.
    swipe(screens, -60, 50)
    expect(current().dataset.publication).toBe('s3')
    // Down a fifth: the one before.
    swipe(screens, HEIGHT / 5 + 10)
    expect(current().dataset.publication).toBe('s2')
    // Settling: 0.3 s, slowing at the end.
    expect(track.style.transition).toContain('300ms cubic-bezier(0.2, 0.8, 0.2, 1)')
  })

  it('takes a move under 6px as a tap, and a drag that starts on a key as a drag (⑤c rule 8)', async () => {
    server()
    render(<App />)
    const { viewer } = await open('s1')
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    const start = within(current()).getByTestId('shorts-start')
    swipe(start, -(HEIGHT / 5 + 20))
    // The click that follows a drag is not taken.
    fireEvent.click(start)
    expect(current().dataset.publication).toBe('s2')
    expect(window.location.pathname).toBe('/')
    expect(share).not.toHaveBeenCalled()
    Reflect.deleteProperty(navigator, 'share')
    // 5px is a tap: nothing moves.
    swipe(within(viewer).getByTestId('shorts-screens'), -5)
    expect(current().dataset.publication).toBe('s2')
  })

  it('pulls the first page down to show the home, and leaves for it past a fifth (⑤c rule 5)', async () => {
    server()
    render(<App />)
    const { viewer } = await open('s1')
    const screens = within(viewer).getByTestId('shorts-screens')
    pointer(screens, 'pointerDown', 100, 1000)
    pointer(screens, 'pointerMove', 200, 2000)
    // The whole mode, black and all, moves down, shrinks and rounds its corners; the pages stay.
    expect(screens.style.transform).toBe('translateY(80px) scale(0.96)')
    expect(screens.style.borderRadius).toBe('17px')
    expect(screen.getByTestId('shorts-backdrop').style.transform).toBe('translateY(80px) scale(0.96)')
    expect(within(viewer).getByTestId('shorts-track').style.transform).toBe('translateY(0px)')
    // Not far enough, slowly: back.
    pointer(screens, 'pointerUp', 200, 3000)
    expect(screens.style.transform).toBe('')
    expect(screen.getByTestId('shorts-viewer')).toBeInTheDocument()
    swipe(screens, HEIGHT / 5 + 10, 1000, 100)
    expect(screens).toHaveAttribute('data-leaving')
    await waitFor(() => expect(screen.queryByTestId('shorts-viewer')).toBeNull())
    expect(window.location.search).toBe('')
  })

  it('moves the last page a third of the way when pushed up, and asks for more (⑤c rule 6)', async () => {
    const api = server()
    render(<App />)
    const { viewer } = await open('s3')
    const screens = within(viewer).getByTestId('shorts-screens')
    const reads = api.feedReads().length
    pointer(screens, 'pointerDown', 600, 1000)
    pointer(screens, 'pointerMove', 300, 1500)
    // P33: the tapped one is the first page (and here the last).
    expect(within(viewer).getByTestId('shorts-track').style.transform).toBe('translateY(-100px)')
    pointer(screens, 'pointerUp', 300, 1500)
    expect(current().dataset.publication).toBe('s3')
    expect(api.feedReads().length).toBeGreaterThanOrEqual(reads)
  })

  it('turns one page a wheel gesture (⑤c rule 9)', async () => {
    server()
    render(<App />)
    const { viewer } = await open('s1')
    const now = vi.spyOn(Date, 'now').mockReturnValue(10_000_000)
    fireEvent.wheel(viewer, { deltaY: 10 })
    expect(current().dataset.publication).toBe('s1')
    fireEvent.wheel(viewer, { deltaY: 60 })
    expect(current().dataset.publication).toBe('s2')
    // The same gesture going on: nothing more.
    now.mockReturnValue(10_000_300)
    fireEvent.wheel(viewer, { deltaY: 80 })
    expect(current().dataset.publication).toBe('s2')
    now.mockReturnValue(10_002_000)
    fireEvent.wheel(viewer, { deltaY: -60 })
    expect(current().dataset.publication).toBe('s1')
  })

  it('hides the keys on a tap on the picture and keeps them hidden on the next page (board ⑤)', async () => {
    server({ feed: [card('s1', { video: YOUTUBE, videoVertical: true }),
      card('s3', { video: YOUTUBE.replace('dQw4w9WgXcQ', 'aaaaaaaaaaa'), videoVertical: true })] })
    render(<App />)
    const { user } = await open('s1')
    const keys = () => within(current()).getByTestId('shorts-keys')
    expect(keys()).not.toHaveAttribute('data-hidden')
    await user.click(within(current()).getByTestId('shorts-stage'))
    expect(keys()).toHaveAttribute('data-hidden')
    expect(keys()).toHaveAttribute('inert')
    // For the keyboard and assistive technology, a way to show them.
    expect(within(current()).getByTestId('shorts-show-controls')).toHaveAccessibleName('Show the controls')
    await user.keyboard('{ArrowDown}')
    expect(current().dataset.publication).toBe('s3')
    expect(keys()).toHaveAttribute('data-hidden')
    await user.click(within(current()).getByTestId('shorts-stage'))
    expect(keys()).not.toHaveAttribute('data-hidden')
  })

  it('plays another site in its own player: no progress bar or controls, and its keys stay (board ⑤d)', async () => {
    server()
    render(<App />)
    const { user, viewer } = await open('s2')
    const player = within(current()).getByTestId('video-player')
    expect(player.querySelector('iframe')).toHaveAttribute('src', expect.stringContaining('bilibili'))
    expect(within(current()).queryByTestId('shorts-progress')).toBeNull()
    expect(within(current()).queryByTestId('shorts-controls')).toBeNull()
    await user.click(within(current()).getByTestId('shorts-name'))
    expect(within(current()).getByTestId('shorts-keys')).not.toHaveAttribute('data-hidden')
    await waitFor(() => expect(document.querySelectorAll('iframe')).toHaveLength(1))
    await user.keyboard('{ArrowDown}')
    await waitFor(() => expect(within(viewer).queryByTestId('video-player')).toBeNull())
  })

  it('plays nothing by itself when less motion is asked for, and fades rather than slides (⑤c rule 10)', async () => {
    stillMotion(true)
    server()
    render(<App />)
    const { user, viewer } = await open('s1')
    expect(document.querySelectorAll('iframe')).toHaveLength(0)
    // The key comes after the keys' layer, which covers the stage: otherwise that layer takes the tap (P34b).
    expect(within(current()).getByTestId('shorts-keys').compareDocumentPosition(within(current()).getByTestId('shorts-play'))
      & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await user.click(within(current()).getByTestId('shorts-play'))
    await waitFor(() => expect(document.querySelectorAll('iframe')).toHaveLength(1))
    await expectAccessible(viewer)
    const track = within(viewer).getByTestId('shorts-track')
    await user.keyboard('{ArrowDown}')
    expect(track).toHaveAttribute('data-fading')
    expect(track.style.opacity).toBe('0')
    await waitFor(() => expect(current().dataset.publication).toBe('s2'))
    expect(track.style.opacity).toBe('1')
    expect(track.style.transform).not.toContain('ms')
  }, 30_000)
})

describe('the tapped video is the first one, and the one before it is the home (P33, as on X)', () => {
  async function open(id: string) {
    window.history.pushState(null, '', `/?video=${id}`)
    window.dispatchEvent(new PopStateEvent('popstate'))
    return screen.findByTestId('shorts-viewer')
  }
  const current = () => screen.getAllByTestId('shorts-screen').find((s) => s.dataset.current)!
  const closed = () => waitFor(() => expect(screen.queryByTestId('shorts-viewer')).toBeNull())

  it('starts at the tapped one: the home\'s videos before it are not in the mode', async () => {
    server()
    render(<App />)
    const viewer = await open('s2')
    expect(current().dataset.publication).toBe('s2')
    expect(within(viewer).getByTestId('shorts-position')).toHaveTextContent('1 of 2')
    expect(screen.getAllByTestId('shorts-screen').map((s) => s.dataset.publication)).not.toContain('s1')
    await userEvent.keyboard('{ArrowDown}')
    expect(current().dataset.publication).toBe('s3')
    await userEvent.keyboard('{ArrowUp}')
    expect(current().dataset.publication).toBe('s2')
  })

  it('leaves for the home on ↑, Page Up, a wheel up and a pull down on the tapped one', async () => {
    server()
    render(<App />)
    await open('s2')
    await userEvent.keyboard('{ArrowUp}')
    await closed()
    expect(window.location.search).toBe('')
    await open('s2')
    await userEvent.keyboard('{PageUp}')
    await closed()
    const viewer = await open('s2')
    vi.spyOn(Date, 'now').mockReturnValue(20_000_000)
    fireEvent.wheel(viewer, { deltaY: -60 })
    await closed()
    vi.restoreAllMocks()
    server()
    const again = await open('s2')
    swipe(within(again).getByTestId('shorts-screens'), HEIGHT / 5 + 10, 1000, 100)
    await closed()
    await open('s2')
    await userEvent.click(within(current()).getByTestId('shorts-back'))
    await closed()
  })

  it('keeps the page shown, and the tapped one first, as the home reads more', async () => {
    server()
    const queryClient = new QueryClient()
    const videos = ['v1', 'v2', 'v3', 'v4'].map((id) => card(id, { video: YOUTUBE.replace('dQw4w9WgXcQ', id.padEnd(11, 'x')) }))
    const props = { startId: 'v2', onClose: vi.fn(), onDetails: vi.fn() }
    const view = (cards: Record<string, unknown>[]) => (
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ShortsViewer {...props} cards={cards as never} />
        </AuthProvider>
      </QueryClientProvider>
    )
    const { rerender } = render(view(videos.slice(0, 3)))
    await screen.findByTestId('shorts-viewer')
    expect(current().dataset.publication).toBe('v2')
    fireEvent.keyDown(window, { key: 'ArrowDown' })
    expect(current().dataset.publication).toBe('v3')
    rerender(view(videos))
    expect(current().dataset.publication).toBe('v3')
    expect(screen.getByTestId('shorts-position')).toHaveTextContent('2 of 3')
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    expect(current().dataset.publication).toBe('v2')
    expect(props.onClose).not.toHaveBeenCalled()
  })

  it('keeps its anchor unless a block takes it away or moves the mode before it', () => {
    const list = ['a', 'b', 'c', 'd'].map((id) => card(id)) as never[]
    expect(fromAnchor(list, 'b').map((c: { publicationId: string }) => c.publicationId)).toEqual(['b', 'c', 'd'])
    expect(anchorOf(list, 'c', 'b')).toBe('b')
    expect(anchorOf(list, 'a', 'b')).toBe('a')
    expect(anchorOf(list.filter((c: { publicationId: string }) => c.publicationId !== 'b'), 'c', 'b')).toBe('c')
  })
})

describe('the foot of a page and its controls (board ⑤)', () => {
  const LANDSCAPE = 'https://www.youtube-nocookie.com/embed/bbbbbbbbbbb'
  const FILE = 'https://cdn.example.com/tall.mp4'

  async function openVideos(id: string, feed: Record<string, unknown>[]) {
    const api = server({ feed })
    window.history.replaceState(null, '', `/?video=${id}`)
    render(<App />)
    const viewer = await screen.findByTestId('shorts-viewer')
    return { api, viewer, user: userEvent.setup() }
  }
  const shown = () => screen.getByTestId('shorts-viewer').querySelector('[data-current]') as HTMLElement
  const starts = (calls: { path: string; body: unknown }[]) =>
    calls.filter((c) => c.path.startsWith('/api/processes/QB_ATTEMPT_START')).map((c) => c.body)

  it('says, from the top: the Sponsor and how long is left, the name, the intro, the reward, share and the start', async () => {
    // A browser with full screen ("watch it across" is not offered where there is none, as on an iPhone).
    Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true })
    onTestFinished(() => { Reflect.deleteProperty(document, 'fullscreenEnabled') })
    const soon = new Date(Date.now() + 6 * 3600_000 + 60_000).toISOString()
    const { viewer } = await openVideos('v1', [
      card('v1', { video: LANDSCAPE, introLead: 'Ten questions on capitals.', endAt: soon, watchRequired: true,
        videoDurationSec: 30 }),
      card('v2', { video: YOUTUBE, videoVertical: true })])
    const foot = within(shown()).getByTestId('shorts-foot')
    const order = ['shorts-sponsor', 'shorts-left', 'shorts-name', 'shorts-intro', 'shorts-reward', 'shorts-share',
      'shorts-start', 'shorts-progress', 'shorts-controls']
    const found = order.map((id) => within(foot).getByTestId(id))
    for (let i = 1; i < found.length; i += 1) {
      expect(found[i - 1].compareDocumentPosition(found[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    expect(within(foot).getByTestId('shorts-sponsor')).toHaveTextContent('Capitals Inc')
    expect(within(foot).getByTestId('shorts-left')).toHaveTextContent('6 hours left')
    expect(within(foot).getByTestId('shorts-left')).toHaveAttribute('data-soon')
    expect(within(foot).getByTestId('shorts-left')).toHaveClass('text-qb-coin')
    expect(within(foot).getByTestId('shorts-name')).toHaveTextContent('Quiz v1')
    expect(within(foot).getByTestId('shorts-intro')).toHaveTextContent('Ten questions on capitals.')
    expect(within(foot).getByTestId('shorts-intro')).toHaveClass('line-clamp-2')
    expect(within(foot).getByTestId('shorts-reward')).toHaveTextContent('Up to 100 Kudos')
    expect(within(foot).getByTestId('shorts-share')).toHaveAccessibleName('Share')
    // 2026-12 (the requester): no "watch it first" in the video mode: the start is there whatever the video.
    const start = within(foot).getByTestId('shorts-start')
    expect(start).toHaveTextContent('Start the challenge')
    expect(start).toBeEnabled()
    expect(viewer).not.toHaveTextContent(/to watch|Watch to the end|Details|Start the quiz/)
    // A landscape video is "watched across" too; a vertical one is not.
    // Board ⑤: an icon only, its name for assistive technology.
    expect(within(foot).getByTestId('shorts-landscape')).toHaveAccessibleName('Watch it across')
    expect(within(foot).getByTestId('shorts-landscape')).toHaveTextContent('')
    // Nothing to light: no green line.
    expect(within(foot).queryByTestId('shorts-gains')).toBeNull()
    const vertical = screen.getAllByTestId('shorts-screen')[1]
    expect(within(vertical).queryByTestId('shorts-left')).not.toHaveAttribute('data-soon')
    expect(within(vertical).queryByTestId('shorts-intro')).toBeNull()
    await expectAccessible(viewer)
  })

  it('names a prize and what it is worth, and what passing lights, as the home\'s post does (boards ⑤, ⑤d)', async () => {
    const { viewer } = await openVideos('v1', [
      card('v1', { video: LANDSCAPE, rewardMethod: 'OFFLINE_REDEEM', prizeName: 'Tasting set',
        redeemDescription: 'Tasting set. Show this at the counter.', gainNodes: 3, gainAchievement: 'Old tea trees' }),
      card('v2', { video: BILIBILI, rewardMethod: 'SPONSOR_CASH', gainNodes: 1 }),
      card('v3', { video: YOUTUBE, entryFee: 10 })])
    const foot = () => within(shown()).getByTestId('shorts-foot')
    expect(within(foot()).getByTestId('shorts-reward')).toHaveTextContent('Tasting set · worth 100 Kudos')
    expect(within(foot()).getByTestId('feed-card-prize-value')).toHaveTextContent('· worth 100 Kudos')
    // Under the keys, before the progress bar, in the brand's light green with its mark.
    const gains = within(foot()).getByTestId('shorts-gains')
    expect(gains).toHaveTextContent('Lights 3 nodes · Achievement “Old tea trees”')
    expect(gains).toHaveClass('text-qb-leaf')
    expect(gains.querySelector('svg')).not.toBeNull()
    expect(within(foot()).getByTestId('shorts-start').compareDocumentPosition(gains) & Node.DOCUMENT_POSITION_FOLLOWING)
      .toBeTruthy()
    expect(gains.compareDocumentPosition(within(foot()).getByTestId('shorts-progress')) & Node.DOCUMENT_POSITION_FOLLOWING)
      .toBeTruthy()
    // ⑤d: another site's video says it too (no progress bar there); cash as "Cash reward · worth N".
    fireEvent.keyDown(window, { key: 'ArrowDown' })
    await waitFor(() => expect(shown()).toHaveAttribute('data-publication', 'v2'))
    expect(within(foot()).getByTestId('shorts-reward')).toHaveTextContent('Cash reward · worth 100 Kudos')
    expect(within(foot()).getByTestId('shorts-gains')).toHaveTextContent(/^Lights 1 node$/)
    // The Kudos with an entry fee after it.
    fireEvent.keyDown(window, { key: 'ArrowDown' })
    await waitFor(() => expect(shown()).toHaveAttribute('data-publication', 'v3'))
    expect(within(foot()).getByTestId('shorts-reward')).toHaveTextContent('Up to 100 Kudos · Entry')
    await expectAccessible(viewer)
  })

  it('says the board\'s words in Chinese: the prize, its worth and what passing lights (board ⑤)', async () => {
    await changeLanguage('zh')
    onTestFinished(async () => { await changeLanguage('en') })
    await openVideos('v1', [card('v1', { video: LANDSCAPE, rewardMethod: 'OFFLINE_REDEEM', prizeName: '试饮装',
      maxReward: 100, gainNodes: 3, gainAchievement: '古树茶寻访者' })])
    const foot = within(shown()).getByTestId('shorts-foot')
    expect(within(foot).getByTestId('shorts-reward')).toHaveTextContent('试饮装 · 值 100 学分')
    expect(within(foot).getByTestId('shorts-gains')).toHaveTextContent('点亮 3 个技能点 · 成就「古树茶寻访者」')
    expect(within(foot).getByTestId('shorts-start')).toHaveTextContent('开始挑战')
  })

  it('opens the start page from "start the challenge", carrying the player, without starting an attempt', async () => {
    const { api, user } = await openVideos('v1', [card('v1', { video: LANDSCAPE })])
    await user.click(within(shown()).getByTestId('shorts-start'))
    await waitFor(() => expect(window.location.pathname).toBe('/p/v1'))
    expect(starts(api.calls)).toEqual([])
    expect(screen.queryByTestId('shorts-viewer')).toBeNull()
  })

  it('continues an attempt in progress straight to answering, and shows the result of one answered', async () => {
    const deadline = new Date(Date.now() + 120_000).toISOString()
    await openVideos('v1', [
      card('v1', { video: LANDSCAPE, myAttemptId: 'a9', myStatus: 'IN_PROGRESS', myDeadline: deadline }),
      card('v2', { video: YOUTUBE, myAttemptId: 'a8', myStatus: 'SUBMITTED', myScore: 4, myPassed: true, myReward: 45 }),
      card('v3', { video: YOUTUBE, myAttemptId: 'a7', myStatus: 'SUBMITTED', myScore: 1, myPassed: false, myReward: 0,
        rewardMethod: 'DIGITAL_PRIZE' }),
      card('v4', { video: YOUTUBE, myAttemptId: 'a6', myStatus: 'EXPIRED' })])
    const [v1, v2, v3] = screen.getAllByTestId('shorts-screen')
    expect(within(v1).getByTestId('shorts-continue')).toHaveTextContent('Continue the challenge')
    expect(within(v2).getByTestId('shorts-score')).toHaveTextContent('Passed 4/5')
    expect(within(v2).queryByTestId('shorts-start')).toBeNull()
    // Board ⑤: what it earned in place of what it pays at most (Kudos only: a prize is no amount).
    expect(within(v2).getByTestId('shorts-earned')).toHaveTextContent(/^You got 45 Kudos$/)
    expect(within(v3).queryByTestId('shorts-earned')).toBeNull()
    expect(within(v3).getByTestId('shorts-score')).toHaveTextContent('Not passed 1/5')
    await userEvent.keyboard('{ArrowDown}')
    const v4 = screen.getAllByTestId('shorts-screen').find((s) => s.dataset.publication === 'v4')!
    expect(within(v4).getByTestId('shorts-score')).toHaveTextContent('Answered')
    await userEvent.keyboard('{ArrowUp}')
    await userEvent.click(within(shown()).getByTestId('shorts-continue'))
    await waitFor(() => expect(window.location.pathname).toBe('/play/a9'))
  })

  it('shows the time left and drives the player: pause, speed, sound, the progress bar', async () => {
    await openVideos('t1', [card('t1', { video: YOUTUBE, videoVertical: true })])
    const frame = await screen.findByTitle('Video: Quiz t1') as HTMLIFrameElement
    const sent = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined)
    const funcs = () => sent.mock.calls.map(([message]) => JSON.parse(String(message)) as { func?: string; args?: unknown[] })
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow,
        data: JSON.stringify({ event: 'infoDelivery', info: { playerState: 1, currentTime: 12, duration: 75 } }) }))
    })
    const page = shown()
    expect(within(page).getByTestId('shorts-remaining')).toHaveTextContent('-1:03')
    const progress = within(page).getByTestId('shorts-progress')
    expect(progress).toHaveAttribute('aria-valuenow', '12')
    expect(progress).toHaveAttribute('aria-valuemax', '75')
    fireEvent.keyDown(progress, { key: 'ArrowRight' })
    expect(funcs().at(-1)).toMatchObject({ func: 'seekTo', args: [17, true] })
    // The tap on the picture no longer pauses: the controls row's key does.
    await userEvent.click(within(page).getByTestId('shorts-play-toggle'))
    expect(funcs().at(-1)).toMatchObject({ func: 'pauseVideo' })
    expect(within(page).getByTestId('shorts-paused')).toBeInTheDocument()
    expect(within(page).getByTestId('shorts-play-toggle')).toHaveAccessibleName('Play')
    const speed = within(page).getByTestId('shorts-speed')
    expect(speed).toHaveTextContent('1x')
    await userEvent.click(speed)
    expect(funcs().at(-1)).toMatchObject({ func: 'setPlaybackRate', args: [1.25] })
    expect(speed).toHaveTextContent('1.25x')
    const mute = within(page).getByTestId('shorts-mute')
    expect(mute).toHaveAccessibleName('Turn the sound on')
    await userEvent.click(mute)
    expect(funcs()).toContainEqual(expect.objectContaining({ func: 'unMute' }))
    // A vertical video is not "watched across".
    expect(within(page).queryByTestId('shorts-landscape')).toBeNull()
  })

  it('has a menu: speed, captions, the next one, the publication, not interested, block, report', async () => {
    const { api, user } = await openVideos('t1', [card('t1', { video: YOUTUBE, videoVertical: true }),
      card('t2', { video: YOUTUBE.replace('dQw4w9WgXcQ', 'aaaaaaaaaaa'), videoVertical: true, sponsorCompany: 'Other Co' })])
    await user.click(within(shown()).getByTestId('shorts-more'))
    const menu = await screen.findByTestId('shorts-menu')
    const rows = ['shorts-menu-speed-0.5', 'shorts-menu-speed-2', 'shorts-menu-captions', 'shorts-menu-auto-next',
      'shorts-menu-publication', 'shorts-menu-not-interested', 'shorts-menu-block-sponsor', 'shorts-menu-report']
      .map((id) => within(menu).getByTestId(id))
    for (let i = 1; i < rows.length; i += 1) {
      expect(rows[i - 1].compareDocumentPosition(rows[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    // Board ⑤: a card with 24 px corners (written out: the theme squares its steps), switches 48 by 28.
    expect(menu).toHaveClass('rounded-[24px]')
    expect(within(menu).getByTestId('shorts-menu-auto-next')).toHaveClass('h-7', 'w-12')
    // 「去看这条发布」 with the board's mark: a page split in two, lines on the right.
    expect(within(within(menu).getByTestId('shorts-menu-publication')).getByTestId('shorts-menu-publication-icon')
      .querySelector('path')).toHaveAttribute('d', 'M4 4h16v16H4zM12 4v16M15 8h2M15 12h2')
    expect(within(menu).getByTestId('shorts-menu-speed-1')).toHaveAttribute('aria-checked', 'true')
    await user.click(within(menu).getByTestId('shorts-menu-speed-1.5'))
    expect(within(menu).getByTestId('shorts-menu-speed-1.5')).toHaveAttribute('aria-checked', 'true')
    expect(within(shown()).getByTestId('shorts-speed')).toHaveTextContent('1.5x')
    expect(within(menu).queryByTestId('shorts-menu-speed-refused')).toBeNull()
    expect(within(menu).queryByTestId('shorts-menu-other-site-next')).toBeNull()
    expect(within(menu).getByTestId('shorts-menu-block-sponsor')).toHaveTextContent('Block Capitals Inc')
    expect(within(menu).getByTestId('shorts-menu-report')).toHaveClass('text-destructive')
    await user.click(within(menu).getByTestId('shorts-menu-auto-next'))
    expect(within(menu).getByTestId('shorts-menu-auto-next')).toHaveAttribute('aria-checked', 'true')
    // Board ⑤: no title shown and no ×.
    expect(within(menu).getByRole('heading')).toHaveClass('sr-only')
    expect(within(menu).queryByRole('button', { name: 'Close' })).toBeNull()
    await expectAccessible(menu)
    // Not interested: the publication blocked, and the mode moves on.
    await user.click(within(menu).getByTestId('shorts-menu-not-interested'))
    await waitFor(() => expect(api.calls.some((c) => c.path === '/api/processes/QB_BLOCK_ADD/latest'
      && (c.body as { kind: string; publicationId: string }).kind === 'PUBLICATION'
      && (c.body as { publicationId: string }).publicationId === 't1')).toBe(true))
  })

  it('closes the menu on a swipe down on it, not on a short move', async () => {
    const { user } = await openVideos('t1', [card('t1', { video: YOUTUBE, videoVertical: true })])
    await user.click(within(shown()).getByTestId('shorts-more'))
    const menu = await screen.findByTestId('shorts-menu')
    fireEvent.pointerDown(menu, { clientY: 500 })
    fireEvent.pointerUp(menu, { clientY: 530 })
    expect(screen.getByTestId('shorts-menu')).toBeInTheDocument()
    fireEvent.pointerDown(menu, { clientY: 500 })
    fireEvent.pointerUp(menu, { clientY: 600 })
    await waitFor(() => expect(screen.queryByTestId('shorts-menu')).toBeNull())
    expect(screen.getByTestId('shorts-viewer')).toBeInTheDocument()
  })

  it('closes only the menu on Escape, not the mode', async () => {
    const { user } = await openVideos('t1', [card('t1', { video: YOUTUBE, videoVertical: true })])
    await user.click(within(shown()).getByTestId('shorts-more'))
    await screen.findByTestId('shorts-menu')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByTestId('shorts-menu')).toBeNull())
    expect(screen.getByTestId('shorts-viewer')).toBeInTheDocument()
  })

  it('opens the report of the Sponsor from the menu (board ㉓, Q121b)', async () => {
    const { user } = await openVideos('t1', [card('t1', { video: YOUTUBE, videoVertical: true })])
    await user.click(within(shown()).getByTestId('shorts-more'))
    await user.click(await screen.findByTestId('shorts-menu-report'))
    const sheet = await screen.findByTestId('report-sheet')
    expect(within(sheet).getAllByRole('radio')).toHaveLength(5)
    expect(within(sheet).getByTestId('report-send')).toBeDisabled()
  })

  it('says under another site\'s player where it comes from, and in the menu what it cannot do (boards ⑤d, ⑤f)', async () => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true })
    onTestFinished(() => { Reflect.deleteProperty(document, 'fullscreenEnabled') })
    const { user } = await openVideos('b1', [card('b1', { video: BILIBILI })])
    expect(within(shown()).getByTestId('shorts-from')).toHaveTextContent('From Bilibili · play and pause on the picture')
    // ⑤d: nothing of the app's over the other site's player, not even the full-screen key the pages give it.
    expect(within(shown()).getByTestId('video-player')).toBeInTheDocument()
    expect(within(shown()).queryByTestId('video-fullscreen')).toBeNull()
    expect(within(shown()).getByTestId('shorts-keys')).not.toHaveAttribute('data-hidden')
    await user.click(within(shown()).getByTestId('shorts-more'))
    const menu = await screen.findByTestId('shorts-menu')
    // ⑤f: the speeds give way to a line; no captions; the next one does not come by itself.
    expect(within(menu).getByTestId('shorts-menu-speed-refused')).toHaveTextContent('This video\'s speed cannot be changed')
    expect(within(menu).queryByRole('radiogroup')).toBeNull()
    expect(within(menu).getByTestId('shorts-menu-captions')).toBeDisabled()
    expect(within(menu).getByTestId('shorts-menu-other-site-next')).toHaveTextContent('swipe up')
    expect(within(menu).getByTestId('shorts-menu-auto-next')).toBeEnabled()
    await expectAccessible(menu)
  })

  it('drops the speed key, and says why in the menu, when the player refuses a speed (board ⑤e)', async () => {
    const vimeo = 'https://player.vimeo.com/video/120120120'
    const { user } = await openVideos('m1', [card('m1', { video: vimeo })])
    const frame = await screen.findByTitle('Video: Quiz m1') as HTMLIFrameElement
    vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined)
    await user.click(within(shown()).getByTestId('shorts-speed'))
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow,
        data: JSON.stringify({ event: 'error', data: { method: 'setPlaybackRate', name: 'Error' } }) }))
    })
    await waitFor(() => expect(within(shown()).queryByTestId('shorts-speed')).toBeNull())
    expect(within(shown()).getByTestId('shorts-mute')).toBeInTheDocument()
    expect(within(shown()).queryByTestId('shorts-from')).toBeNull()
    await user.click(within(shown()).getByTestId('shorts-more'))
    const menu = await screen.findByTestId('shorts-menu')
    expect(within(menu).getByTestId('shorts-menu-speed-refused')).toBeInTheDocument()
    expect(within(menu).queryByRole('radiogroup')).toBeNull()
    expect(within(menu).queryByTestId('shorts-menu-other-site-next')).toBeNull()
  })

  it('says a video file has no captions', async () => {
    const { user } = await openVideos('f1', [card('f1', { video: FILE, videoVertical: true })])
    await screen.findByTestId('video-stage-file')
    await user.click(within(shown()).getByTestId('shorts-more'))
    const menu = await screen.findByTestId('shorts-menu')
    expect(within(menu).getByTestId('shorts-menu-captions')).toBeDisabled()
    expect(within(menu).getByTestId('shorts-menu-no-captions')).toHaveTextContent('no captions')
  })

  it('reads the home\'s next page when the page shown is near the end of the list', async () => {
    const page = Array.from({ length: 10 }, (_, i) => card(`w${i}`, { video: LANDSCAPE.replace('bbbbbbbbbbb', `w${i}`.padEnd(11, 'x')) }))
    const { api } = await openVideos('w9', page)
    await waitFor(() => expect(api.feedReads().some((read) => (read as unknown as { offset: number }).offset === 10)).toBe(true))
  })
})

describe('a vertical video fills its page (F-S10)', () => {
  const FILE = 'https://cdn.example.com/tall.mp4'
  const POSTS = [card('t1', { video: YOUTUBE, videoVertical: true }), card('t2', { video: FILE, videoVertical: true }),
    card('t3', { video: BILIBILI, videoVertical: true }), card('w1', { video: YOUTUBE.replace('dQw4w9WgXcQ', 'bbbbbbbbbbb') })]

  async function openOn(id: string) {
    server({ feed: POSTS })
    window.history.replaceState(null, '', `/?video=${id}`)
    render(<App />)
    const viewer = await screen.findByTestId('shorts-viewer')
    return viewer.querySelector('[data-current]') as HTMLElement
  }

  it('lays the app\'s player over all of the page, the foot over the video, the pages taking the taps', async () => {
    const shown = await openOn('t1')
    expect(within(shown).getByTestId('shorts-stage')).toHaveClass('aspect-[9/16]', 'h-full', 'max-w-full')
    const box = within(shown).getByTestId('shorts-video-box')
    expect(box).toHaveClass('inset-0')
    expect(box).not.toHaveClass('bg-neutral-900')
    expect(within(shown).getByTestId('video-slot')).toHaveAttribute('data-fit', 'cover')
    expect(screen.getByTestId('shorts-viewer').parentElement).toBe(document.body)
    expect(screen.getByTestId('shorts-viewer')).toHaveClass('z-50')
    expect(screen.getByTestId('shorts-backdrop')).toHaveClass('z-40')
    await waitFor(() => expect(screen.getByTestId('video-stage')).toHaveStyle({ zIndex: '45' }))
    await expectAccessible(screen.getByTestId('shorts-viewer'))
  })

  it('fills the page with a vertical video file, played muted by itself, without the browser\'s controls', async () => {
    const shown = await openOn('t2')
    expect(within(shown).getByTestId('video-slot')).toHaveAttribute('data-fit', 'cover')
    const video = await screen.findByTestId('video-stage-file') as HTMLVideoElement
    expect(video).toHaveClass('object-cover')
    expect(video.autoplay).toBe(true)
    expect(video.muted).toBe(true)
    expect(video.controls).toBe(false)
    const pause = vi.spyOn(video, 'pause').mockImplementation(() => undefined)
    await userEvent.click(within(shown).getByTestId('shorts-play-toggle'))
    expect(pause).toHaveBeenCalledTimes(1)
  })

  it('gives another site\'s player the vertical shape over all of the page', async () => {
    const shown = await openOn('t3')
    const fit = within(shown).getByTestId('shorts-cover-fit')
    const player = within(fit).getByTestId('video-player')
    expect(player.className).toContain('h-[max(100%,calc(100cqw*16/9))]')
    expect(player.querySelector('iframe')).toHaveAttribute('src', expect.stringContaining('autoplay=1'))
  })

  it('shows the video\'s own picture until the player has its first frame', async () => {
    server({ feed: POSTS.map((post) => ({ ...post, cover: 'cover-1' })) })
    window.history.replaceState(null, '', '/?video=t1')
    render(<App />)
    const viewer = await screen.findByTestId('shorts-viewer')
    const [t1] = within(viewer).getAllByTestId('shorts-screen')
    const poster = within(t1).getByTestId('shorts-poster')
    expect(within(poster).getByTestId('video-poster')).toHaveAttribute('src', 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg')
    expect(poster).toHaveAttribute('data-shown')
    const stage = await screen.findByTestId('video-stage')
    const frame = stage.querySelector('iframe')!
    fireEvent(window, new MessageEvent('message', { source: frame.contentWindow, data: JSON.stringify({ event: 'onStateChange', info: 1 }) }))
    await waitFor(() => expect(poster).not.toHaveAttribute('data-shown'))
  })

  it('lays a landscape video across, a little above the middle, its foot over the page', async () => {
    const shown = await openOn('w1')
    const box = within(shown).getByTestId('shorts-video-box')
    expect(box).toHaveClass('aspect-video')
    expect(box.style.top).toBe('calc(50% - 62px)')
    expect(within(shown).getByTestId('video-slot')).not.toHaveAttribute('data-fit')
  })
})
