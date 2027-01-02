import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { questionRows } from './test/audienceQuestions'
import App from './App'
import { rawKeysIn } from './test/rawKeys'
import { takeReferralFromAddress } from './referral/api'
import { forgetRedeem, pendingRedeem, rememberRedeem, RESUME_FOR_MS } from './redeemReturn'
import './messages'
import { stagedPlayer } from './video/stage'
import { activeFilterCount, containsPattern, feedFilters, NO_FILTERS } from './pages/FeedPage'
import { navigate } from './qb/router'
import { forgetAttempts, storeResult, storeStart } from './play/storage'
import { forgetPlayback } from './video/playback'
import { resetVideoFailures } from './qb/videoFailures'
import { noteVideoShape } from './qb/videoShape'
import type { StartOutput, SubmitOutput } from './qb/play'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device' }

const PUB = 'pub-1'
const ATTEMPT = 'att-1'

const CARD = { publicationId: PUB, name: 'Capitals week', quizTitle: 'World capitals', cover: null, maxReward: 100,
  completions: 5, passes: 2, sponsorName: 'Alice', sponsorCompany: 'Capitals Inc', sponsorAvatar: null, sponsorCountry: 'JP',
  startAt: '2026-10-01T01:00:00Z', endAt: '2026-10-30T00:00:00Z', timeLimitSec: 300, questionCount: 2,
  fullScore: 5 }

const MATERIALS = JSON.stringify([
  { no: 1, kind: 'ARTICLE', title: 'Read first', description: 'Two lines on France', body: 'Paris is **the capital**.', url: null,
    pdf: null, audio: null, images: [] },
  { no: 2, kind: 'VIDEO_LINK', title: 'A tour', description: null, body: null, url: 'http://video.example.com/tour',
    pdf: null, audio: null, images: [] },
  { no: 3, kind: 'VIDEO_LINK', title: 'On YouTube', description: null, body: null,
    url: 'https://youtu.be/dQw4w9WgXcQ', pdf: null, audio: null, images: [] },
])

/** Q113c: from the video mode a tap on the playing video opened, "Start the challenge" of the page shown (Q120d): the start page. */
async function detailsFromVideoMode() {
  const viewer = await screen.findByTestId('shorts-viewer')
  const shown = viewer.querySelector('[data-current]') as HTMLElement
  await userEvent.click(within(shown).getByTestId('shorts-start'))
}

function publication(mine: Record<string, unknown> = {}) {
  return { ...CARD, intro: 'Two **easy** questions.', materials: MATERIALS, status: 'LIVE', passScore: 3,
    sponsorIntro: null, last1h: 0, last24h: 2, last7d: 2, last30d: 2, statsAt: '2026-10-14T00:00:00Z',
    canStart: true, myAttemptId: null, myStatus: null, myDeadline: null, ...mine }
}

/** The questions as QB_ATTEMPT_START gives them: options shuffled, never which are correct. */
function started(over: Partial<StartOutput> = {}): StartOutput {
  const now = new Date()
  return {
    attemptId: ATTEMPT, publicationId: PUB, status: 'IN_PROGRESS', startedAt: now.toISOString(),
    deadline: new Date(now.getTime() + 300_000).toISOString(), serverTime: now.toISOString(), timeLimitSec: 300,
    currentIndex: 0, resumed: false,
    questions: [
      { no: 1, stem: 'Capital of France?', image: null, points: 2, selection: null,
        options: [{ no: 2, text: 'Lyon', image: null }, { no: 1, text: 'Paris', image: null }] },
      { no: 2, stem: 'Capital of Japan?', image: null, points: 3, selection: null,
        options: [{ no: 1, text: 'Tokyo', image: null }, { no: 2, text: 'Osaka', image: null }] },
    ],
    answers: [],
    kind: 'QUIZ',
    ...over,
  }
}

const SUBMITTED = { attemptId: ATTEMPT, status: 'SUBMITTED', score: 2, fullScore: 5, passScore: 3, passed: false,
  reward: 0, rewardStatus: 'PENDING', message: 'The Sponsor is topping up.', questions: [
    { no: 1, selected: [1], correct: [1], points: 2, earned: 2 },
    { no: 2, selected: [2], correct: [1], points: 3, earned: 0 },
  ] }

/** The result as QB_ATTEMPT_RESULT gives it once finished (Q20): the start's questions and the submission's answers. */
function finished(over: Record<string, unknown> = {}) {
  return { attemptId: ATTEMPT, publicationId: PUB, name: 'Capitals week', status: 'SUBMITTED', kind: 'QUIZ',
    deadline: started().deadline,
    serverTime: new Date().toISOString(), score: SUBMITTED.score, fullScore: SUBMITTED.fullScore,
    passScore: SUBMITTED.passScore, passed: SUBMITTED.passed, reward: SUBMITTED.reward,
    rewardStatus: SUBMITTED.rewardStatus, questions: started().questions, result: SUBMITTED.questions, ...over }
}

/** The content of the digital prize `QB_DIGITAL_PRIZE_OPEN` answers (Q33): a link, so the page offers to open it. */
const PRIZE_LINK = 'https://shop.example.com/voucher/WXYZ'

interface Options {
  /** Answers each read of the publication's page (Q25: none until the view claimed the invitation). */
  publicationPage?: (body: unknown) => Response | Promise<Response>
  start?: () => Response
  /** Answers QB_ATTEMPT_SAVE instead of the echo, when it returns one. */
  save?: () => Response | undefined
  submit?: () => Response
  /** The answer of QB_ATTEMPT_RESULT; the finished quiz by default. */
  result?: () => Response
  history?: Record<string, unknown>[]
  emailVerified?: boolean
  feed?: Record<string, unknown>[]
  /** Q122a: the search's Sponsors (`qb.app.search-sponsors`). */
  sponsorHits?: Record<string, unknown>[]
  /** Q63: the feed's page at an offset (10 a page), in place of `feed`. */
  feedPage?: (offset: number) => Record<string, unknown>[]
  /** Q121a: the answer to the feed's page at an offset in place of the rows (an error, none yet, or a throw for no network). */
  feedAnswer?: (offset: number) => Response | Promise<Response> | undefined
  /** The taker's open cash rewards (Q22). */
  cashRewards?: Record<string, unknown>[]
  cash?: () => Response
  /** Q22b: the taker's prizes, what a scanned code stands for, and the answer to collecting one. */
  redemptions?: Record<string, unknown>[]
  redeemCheck?: () => Response
  redeemClaim?: () => Response
  /** Q49a: the answer to reporting the quiz. */
  report?: () => Response
  /** Q33: the answer to opening a digital prize's content. */
  digitalOpen?: () => Response
  /** Q47: the taker's stored answers for matching (one row per option, or the birth year). */
  attributes?: Record<string, unknown>[]
  view?: () => Promise<Response> | Response
  /** Q60b: the products the publication shows (the quiz's, number 0, and the questions'). */
  publicationProducts?: Record<string, unknown>[]
  /** Q70: answers to anything else (the referrals' processes and templates); undefined falls back to 404. */
  extra?: (path: string, body: unknown) => Response | undefined
}

/** The server as the play pages see it; records every call (path and body). */
/**
 * The browser's IntersectionObserver, which jsdom lacks (Q63): the test says when a card enters the screen's middle
 * band or the end of the list comes near.
 */
function intersections() {
  const observers: { callback: IntersectionObserverCallback; targets: Element[]; margin: string }[] = []
  class Observer {
    entry: (typeof observers)[number]
    constructor(callback: IntersectionObserverCallback, init?: IntersectionObserverInit) {
      this.entry = { callback, targets: [], margin: init?.rootMargin ?? '' }
      observers.push(this.entry)
    }
    observe(target: Element) { this.entry.targets.push(target) }
    unobserve() {}
    disconnect() { this.entry.targets = [] }
    takeRecords() { return [] }
  }
  vi.stubGlobal('IntersectionObserver', Observer)
  return {
    /** The target crosses (or leaves) the area the observers with this margin watch. */
    fire(target: Element, isIntersecting: boolean, margin: string) {
      act(() => {
        for (const o of observers.filter((o) => o.margin === margin && o.targets.includes(target))) {
          o.callback([{ target, isIntersecting } as unknown as IntersectionObserverEntry], o as never)
        }
      })
    },
  }
}
const MIDDLE = '-40% 0px -40% 0px'
/** The frame's `LoadMore` asks a screen ahead. */
const NEAR_END = '0px 0px 100% 0px'

function server(options: Options = {}) {
  const calls: { path: string; body: unknown; key: string | null }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    calls.push({ path, body, key: request.headers.get('Idempotency-Key') })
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
      case '/api/queries/qb.app.audience-questions':
        return json(200, { items: questionRows, offset: 0, limit: 500 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfileAttribute/query':
        return json(200, { items: (options.attributes ?? []).map((attributes, i) => ({ id: String(i), version: 1,
          attributes })), offset: 0, limit: 100 })
      // The profile page's own parts (Q121f: the details are on it, saved with it).
      case '/api/datasets/urn:jabiz:dataset:default:QbCountry/query':
        return json(200, { items: [{ id: 'c1', attributes: { code: 'JP', name: { en: 'Japan' } } }], offset: 0,
          limit: 500 })
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:currency':
        return json(200, [{ code: 'JPY', label: 'Japanese yen' }])
      case '/api/processes/QB_PROFILE_SAVE/latest':
        return json(200, { output: { revision: 2 } })
      case '/api/processes/QB_PROFILE_ATTRIBUTES_SAVE/latest':
        return json(200, { output: { answered: (body as { profileAnswers: unknown[] }).profileAnswers.length } })
      case '/api/queries/qb.app.feed': {
        const offset = (body as { offset?: number } | null)?.offset ?? 0
        const answer = (body as { params?: { prompts?: boolean } } | null)?.params?.prompts ? undefined
          : options.feedAnswer?.(offset)
        if (answer) return answer
        const items = options.feedPage ? options.feedPage(offset) : options.feed ?? [CARD]
        return json(200, { items, offset, limit: 10, ...((body as { count?: boolean } | null)?.count ? { total: items.length } : {}) })
      }
      case '/api/queries/qb.app.search-sponsors': {
        const items = options.sponsorHits ?? []
        return json(200, { items, offset: 0, limit: 20, ...((body as { count?: boolean } | null)?.count ? { total: items.length } : {}) })
      }
      case '/api/queries/qb.app.publication':
        return options.publicationPage ? options.publicationPage(body) : json(200, { items: [publication()], offset: 0, limit: 1 })
      case '/api/queries/qb.app.publication-tiers':
        return json(200, { items: [{ seq: 1, fromScore: 0, toScore: 2, reward: 0 },
          { seq: 2, fromScore: 3, toScore: 5, reward: 100 }], offset: 0, limit: 20 })
      case '/api/queries/qb.app.history':
        return json(200, { items: options.history ?? [], offset: 0, limit: 20 })
      case '/api/queries/qb.app.cash-rewards':
        return json(200, { items: options.cashRewards ?? [], offset: 0, limit: 50 })
      case '/api/queries/qb.app.redemptions':
        return json(200, { items: options.redemptions ?? [], offset: 0, limit: 50 })
      case '/api/processes/QB_REDEEM_TOKEN_CHECK/latest':
        return options.redeemCheck ? options.redeemCheck() : json(200, { output: { sponsorCompany: 'Capitals Inc',
          kind: 'ROTATING', prizes: [{ redemptionId: 'r1', attemptId: ATTEMPT, code: 'C-ABCD1234', amount: 100,
            description: 'A coffee at our counter', publicationName: 'Capitals week', status: 'DUE',
            expiresAt: '2026-11-20T00:00:00Z' }] } })
      case '/api/processes/QB_REDEMPTION_CLAIM/latest':
        return options.redeemClaim ? options.redeemClaim() : json(200, { output: { redemptionId: 'r1', status: 'REDEEMED',
          revision: 2 } })
      case '/api/processes/QB_CASH_REWARD_CONFIRM/latest':
      case '/api/processes/QB_CASH_REWARD_DISPUTE/latest':
        return options.cash ? options.cash() : json(200, { output: { cashRewardId: 'c1', status: 'CONFIRMED', revision: 3 } })
      case '/api/processes/QB_DIGITAL_PRIZE_OPEN/latest':
        return options.digitalOpen ? options.digitalOpen() : json(200, { output: { digitalPrizeId: 'd1',
          status: 'DELIVERED', description: 'A voucher for our online shop', prizeContent: PRIZE_LINK,
          openedAt: '2026-10-21T01:00:00Z' } })
      case '/api/processes/QB_DIGITAL_PRIZE_CONFIRM/latest':
      case '/api/processes/QB_DIGITAL_PRIZE_DISPUTE/latest':
        return json(200, { output: { digitalPrizeId: 'd1', status: 'CONFIRMED', revision: 3 } })
      case '/api/processes/QB_REPORT_SUBMIT/latest':
        return options.report ? options.report() : json(200, { output: { reportId: 'r1' } })
      case '/api/processes/QB_VIEW/latest':
        return options.view ? options.view() : json(200, { output: { publicationId: PUB, firstView: true } })
      case '/api/processes/QB_ATTEMPT_START/latest':
        return options.start ? options.start() : json(200, { output: started() })
      case '/api/processes/QB_ATTEMPT_SAVE/latest': {
        const refused = options.save?.()
        if (refused) return refused
        const input = body as { currentIndex: number | null; answers: unknown[] }
        return json(200, { output: { attemptId: ATTEMPT, currentIndex: input.currentIndex ?? 0, answers: input.answers,
          deadline: started().deadline, serverTime: new Date().toISOString() } })
      }
      case '/api/processes/QB_ATTEMPT_SUBMIT/latest':
        return options.submit ? options.submit() : json(200, { output: SUBMITTED })
      case '/api/public/queries/qb.public.publication-products':
        return json(200, { items: options.publicationProducts ?? [], offset: 0, limit: 200 })
      case '/api/processes/QB_ATTEMPT_RESULT/latest':
        return options.result ? options.result() : json(200, { output: finished() })
      default:
        return options.extra?.(path, body) ?? json(404, {})
    }
  })
  return {
    calls,
    posted: (name: string) => calls.filter((c) => c.path === `/api/processes/${name}/latest`).map((c) => c.body),
    keys: (name: string) => calls.filter((c) => c.path === `/api/processes/${name}/latest`).map((c) => c.key),
  }
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
  forgetAttempts()
  forgetRedeem()
  window.localStorage.removeItem('qb.home.notices.seen')
  window.history.replaceState(null, '', '/')
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the feed', () => {
  it('lists the quizzes the Learner can answer, for their country, in Kudos', async () => {
    const { calls } = server()
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    expect(card).toHaveTextContent('Capitals week')
    expect(card).toHaveTextContent('Capitals Inc')
    expect(card).toHaveTextContent('100 Kudos')
    expect(card).not.toHaveTextContent('JPY')
    const feed = calls.find((c) => c.path === '/api/queries/qb.app.feed'
      && !(c.body as { params: { prompts?: boolean } }).params.prompts)!.body as { params: Record<string, unknown> }
    expect(feed.params).toMatchObject({ country: 'JP', q: null })
    expect(screen.getByTestId('bottom-bar-history')).toBeInTheDocument()
  })

  it('㊹d: before becoming a scholar the gate\'s box is the first row, the first post under it with no line (P11)', async () => {
    window.sessionStorage.clear()
    const gates = { items: [{ gate: 'scholar', enabled: true, gateOpen: false, publicationId: 'p-scholar' },
      { gate: 'sponsor-apply', enabled: false, gateOpen: false }], offset: 0, limit: 10 }
    server({ feed: [{ ...CARD }], extra: (path) => path === '/api/queries/qb.app.platform-gates' ? json(200, gates) : undefined })
    render(<App />)
    const notice = await screen.findByTestId('feed-scholar-notice')
    expect(notice).toHaveAttribute('href', '/become-scholar')
    expect(notice).toHaveClass('mt-2', 'mb-1', 'rounded-[14px]')
    await screen.findAllByTestId('feed-card')
    const list = screen.getByTestId('feed-list')
    expect(list).not.toHaveClass('border-t')
    // Nothing between the box and the posts but the empty top block (no padding while it is empty).
    expect(notice.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByTestId('home-top').textContent).toBe(screen.getByRole('heading', { level: 1, hidden: true }).textContent)
  })

  it('shows each one as a post: the Sponsor, the time left, the name and introduction, the picture, the facts (Q121a ①)', async () => {
    window.sessionStorage.clear()
    const fromNow = (ms: number) => new Date(Date.now() + ms).toISOString()
    server({ feed: [{ ...CARD, introLead: 'Two capitals of the world.', endAt: fromNow((2 * 24 + 5) * 3_600_000 + 600_000) },
      { ...CARD, publicationId: 'pub-2', name: 'Rivers', cover: 'file-1', sponsorAvatar: null, endAt: fromNow(6.5 * 3_600_000),
        rewardMethod: 'OFFLINE_REDEEM', redeemDescription: 'A tasting pack. Collect it at our counter.', gainNodes: 1,
        gainAchievement: 'Old-tree explorer' }] })
    render(<App />)
    const cards = await screen.findAllByTestId('feed-card')
    // Q113 §9.1: one post a row across the column, a divider between them, no gap and no card.
    expect(screen.getByTestId('feed-list')).toHaveClass('flex-col', 'border-t')
    expect(screen.getByTestId('feed-list')).not.toHaveClass('gap-4')
    expect(cards[0]).toHaveClass('border-b', 'px-4', 'pt-3', 'gap-2')
    // 2026-11-30 (the requester): no cover and no video, no picture at all (no illustration in its place).
    expect(within(cards[0]).queryByTestId('feed-card-placeholder')).toBeNull()
    expect(within(cards[0]).queryByTestId('feed-card-picture')).toBeNull()
    // The first line: the Sponsor and how long it is still open (under a day in the warning colour), not its age.
    expect(within(cards[0]).getByTestId('feed-card-sponsor')).toHaveTextContent('Capitals Inc')
    expect(within(cards[0]).getByTestId('feed-card-left')).toHaveTextContent('2d 5h left')
    expect(within(cards[1]).getByTestId('feed-card-left')).toHaveTextContent('6h left')
    expect(within(cards[1]).getByTestId('feed-card-left')).toHaveAttribute('data-soon', 'true')
    expect(within(cards[0]).queryByTestId('feed-card-age')).toBeNull()
    // The name in bold, the introduction after it; one without an introduction has the name only.
    expect(within(cards[0]).getByTestId('feed-card-intro')).toHaveTextContent('Two capitals of the world.')
    expect(within(cards[1]).queryByTestId('feed-card-intro')).toBeNull()
    // One row: the reward in its colour with how it is paid, how many passed, the time limit, sharing.
    expect(within(cards[0]).getByTestId('feed-card-reward')).toHaveTextContent('Up to 100 Kudos')
    expect(within(cards[0]).getByTestId('feed-card-reward')).toHaveClass('text-qb-reward-foreground')
    expect(within(cards[0]).getByTestId('feed-card-method')).toHaveAttribute('data-method', 'PLATFORM')
    expect(within(cards[0]).getByTestId('feed-card-passed')).toHaveAccessibleName('2 passed')
    expect(within(cards[0]).queryByTestId('feed-card-time-limit')).toBeNull()
    expect(within(cards[0]).getByTestId('feed-card-share-button')).toHaveAccessibleName('Share')
    // A prize by its name and what it is worth; what passing lights under the row.
    expect(within(cards[1]).getByTestId('feed-card-reward')).toHaveTextContent('A tasting pack· worth 100 Kudos')
    expect(within(cards[1]).getByTestId('feed-card-gains')).toHaveTextContent('Lights 1 node · Achievement “Old-tree explorer”')
    expect(within(cards[0]).queryByTestId('feed-card-gains')).toBeNull()
    // §9.3: the name and the introduction go to the quiz, as one link; so does the picture, named by the name.
    expect(within(cards[0]).getByTestId('feed-card-link')).toHaveAccessibleName(/^Capitals week\s+Two capitals/)
    expect(within(cards[0]).getByTestId('feed-card-link')).toHaveAttribute('href', `/p/${PUB}`)
    expect(within(cards[1]).getByTestId('feed-card-picture')).toHaveAccessibleName('Rivers')
    expect(within(cards[1]).getByTestId('feed-card-picture').firstElementChild).toHaveClass('rounded-[16px]', 'border', 'mt-3')
    expect(within(cards[1]).getByTestId('feed-card-link')).toHaveAccessibleName('Rivers')
    expect(within(cards[0]).getByTestId('feed-card-name')).toHaveTextContent('Capitals week')
    // A cover: the image (loaded lazily), no placeholder.
    expect(within(cards[1]).queryByTestId('feed-card-placeholder')).toBeNull()
  })

  it("greets nobody: the cards come first, the page's heading only for assistive technology (Q66)", async () => {
    server()
    render(<App />)
    await screen.findByTestId('feed-card')
    expect(screen.queryByTestId('home-hero')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass('sr-only')
  })

  it('keeps the filters in the header: the ways a reward is paid and the others in one sheet (Q64)', async () => {
    const { calls } = server()
    render(<App />)
    await screen.findByTestId('feed-card')
    // The filters are the header's (the search is a page of its own); the home has no row of its own.
    expect(within(screen.getByRole('main')).queryByRole('search')).toBeNull()
    expect(within(screen.getByRole('banner')).getByTestId('feed-filters-open')).toHaveAccessibleName('Filters')
    expect(screen.queryByTestId('feed-chips')).toBeNull()
    expect(screen.queryByTestId('feed-sort')).toBeNull()
    // By default the answered ones are left out.
    expect(calls.some((c) => c.path === '/api/queries/qb.app.feed'
      && (c.body as { params: { includeAnswered?: boolean } }).params.includeAnswered === false)).toBe(true)
    await userEvent.click(screen.getByTestId('feed-filters-open'))
    expect([...(await screen.findByTestId('feed-chips')).querySelectorAll('[data-testid]')]
      .map((e) => e.getAttribute('data-testid'))).toEqual(['feed-method-ALL', 'feed-method-PLATFORM',
      'feed-method-SPONSOR_CASH', 'feed-method-OFFLINE_REDEEM', 'feed-method-DIGITAL_PRIZE'])
    expect(screen.getByTestId('feed-method-ALL')).toHaveAttribute('aria-pressed', 'true')
    await expectAccessible()
    await userEvent.click(await screen.findByTestId('feed-filter-answered'))
    await userEvent.click(screen.getByTestId('feed-filters-apply'))
    await waitFor(() => expect(calls.some((c) => c.path === '/api/queries/qb.app.feed'
      && (c.body as { params: { includeAnswered?: boolean } }).params.includeAnswered === true)).toBe(true))
    expect(screen.getByTestId('feed-filters-dot')).toBeInTheDocument()
    expect(screen.getByTestId('feed-filters-open')).toHaveAccessibleName('Filters, Filters on: 1')
    expect(activeFilterCount({ ...NO_FILTERS, sort: 'PASSED', includeAnswered: true, minCompletions: '3' })).toBe(2)
  })

  // ①s (FeedSort / FeedSortJa / FeedSortEn): the order is in the filters, four rows, the highest reward until chosen.
  const SORT_ROWS = {
    zh: ['排序', '奖励最高', '最新', '快结束', '合格的人最多', '显示结果'],
    ja: ['並べ替え', '報酬の高い順', '新しい順', '締め切りが近い順', '合格人数の多い順', '結果を表示'],
    en: ['Sort', 'Highest reward', 'Newest', 'Ending soon', 'Most passed', 'Show results'],
  } as const
  const feedSorts = (calls: { path: string; body: unknown }[]) => calls
    .filter((c) => c.path === '/api/queries/qb.app.feed' && !(c.body as { params: { prompts?: boolean } }).params.prompts)
    .map((c) => (c.body as { sorts?: { field: string; asc: boolean }[] }).sorts)
  /** The scholar's settings row and the saves of it. */
  const settingsOf = (feedSort: string | null, save?: () => Response) => (path: string, body: unknown) =>
    path === '/api/datasets/urn:jabiz:dataset:me:QbUserSettings/query'
      ? json(200, { items: feedSort === null ? [] : [{ id: 'u1', version: 1, attributes: { userId: 'u1',
        soundOff: false, publicPage: false, strictTopics: false, feedSort } }], offset: 0, limit: 1 })
      : path === '/api/processes/QB_SETTINGS_SAVE/latest'
        ? save?.() ?? json(200, { output: { soundOn: true, publicPage: false, likedTopics: [], strictTopics: false,
          feedSort: (body as { feedSort: string }).feedSort } })
        : undefined

  it.each(['zh', 'ja', 'en'] as const)('offers the four orders in the filters, the highest reward first chosen (①s, %s)', async (language) => {
    await changeLanguage(language)
    try {
      const { calls } = server({ extra: settingsOf(null) })
      render(<App />)
      await screen.findByTestId('feed-card')
      // One who never chose: the server sorts by the reward, a video after what has one, the newer first.
      expect(feedSorts(calls)).toEqual([[{ field: 'maxReward', asc: false }, { field: 'videoLast', asc: true },
        { field: 'startAt', asc: false }]])
      // The default order is no filter: no dot on the button.
      expect(screen.queryByTestId('feed-filters-dot')).toBeNull()
      await userEvent.click(screen.getByTestId('feed-filters-open'))
      const [label, ...rows] = SORT_ROWS[language]
      const group = await screen.findByRole('radiogroup', { name: label })
      const radios = within(group).getAllByRole('radio')
      expect(radios.map((radio) => radio.getAttribute('data-testid'))).toEqual(['feed-sort-REWARD', 'feed-sort-NEWEST',
        'feed-sort-ENDING', 'feed-sort-PASSED'])
      radios.forEach((radio, i) => expect(radio).toHaveAccessibleName(rows[i]))
      expect(radios.map((radio) => radio.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false'])
      // 52 px rows across the sheet; the chosen one tinted and bold.
      radios.forEach((radio) => expect(radio).toHaveClass('h-[52px]', 'w-full', 'border-b'))
      expect(radios[0]).toHaveClass('font-bold')
      expect(radios[1]).toHaveClass('font-normal')
      expect(screen.getByTestId('feed-filters-apply')).toHaveTextContent(rows[4])
      await expectAccessible()
    } finally {
      await changeLanguage('en')
    }
  })

  it("sorts the home by the order the account remembers, and saves a new choice to it (①s, ①s2)", async () => {
    const { calls } = server({ extra: settingsOf('NEWEST') })
    render(<App />)
    await screen.findByTestId('feed-card')
    // The remembered order from the first read on: never the default and then the choice.
    expect(feedSorts(calls)).toEqual([[{ field: 'startAt', asc: false }]])
    await userEvent.click(screen.getByTestId('feed-filters-open'))
    expect(await screen.findByTestId('feed-sort-NEWEST')).toHaveAttribute('aria-checked', 'true')
    // Choosing moves nothing: applied with the sheet's button only.
    await userEvent.click(screen.getByTestId('feed-sort-ENDING'))
    expect(screen.getByTestId('feed-sort-ENDING')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('feed-sort-NEWEST')).toHaveAttribute('aria-checked', 'false')
    expect(feedSorts(calls)).toHaveLength(1)
    await userEvent.click(screen.getByTestId('feed-filters-apply'))
    await waitFor(() => expect(feedSorts(calls).at(-1)).toEqual([{ field: 'endAt', asc: true },
      { field: 'startAt', asc: false }]))
    const saves = calls.filter((c) => c.path === '/api/processes/QB_SETTINGS_SAVE/latest')
    expect(saves).toHaveLength(1)
    expect(saves[0].body).toMatchObject({ feedSort: 'ENDING' })
    // ①s2: an order is no filter (no dot), and 「清除」 clears the filters, not the order.
    expect(screen.queryByTestId('feed-filters-dot')).toBeNull()
    // The same choice again saves nothing.
    await userEvent.click(screen.getByTestId('feed-filters-open'))
    expect(await screen.findByTestId('feed-sort-ENDING')).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByTestId('feed-filters-clear'))
    expect(screen.getByTestId('feed-sort-ENDING')).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByTestId('feed-filters-apply'))
    expect(calls.filter((c) => c.path === '/api/processes/QB_SETTINGS_SAVE/latest')).toHaveLength(1)
    // "Most passed": the passes, a video after the quizzes.
    await userEvent.click(screen.getByTestId('feed-filters-open'))
    await userEvent.click(await screen.findByTestId('feed-sort-PASSED'))
    await userEvent.click(screen.getByTestId('feed-filters-apply'))
    await waitFor(() => expect(feedSorts(calls).at(-1)).toEqual([{ field: 'passes', asc: false },
      { field: 'videoLast', asc: true }, { field: 'startAt', asc: false }]))
  })

  it('keeps the order chosen for this visit when its save fails, and says so', async () => {
    const { calls } = server({ extra: settingsOf(null, () => json(503, { code: 'PROCESS_BUSY', detail: 'Busy' })) })
    render(<App />)
    await screen.findByTestId('feed-card')
    await userEvent.click(screen.getByTestId('feed-filters-open'))
    await userEvent.click(await screen.findByTestId('feed-sort-NEWEST'))
    await userEvent.click(screen.getByTestId('feed-filters-apply'))
    await waitFor(() => expect(feedSorts(calls).at(-1)).toEqual([{ field: 'startAt', asc: false }]))
    await waitFor(() => expect(calls.some((c) => c.path === '/api/processes/QB_SETTINGS_SAVE/latest')).toBe(true))
    await userEvent.click(screen.getByTestId('feed-filters-open'))
    expect(await screen.findByTestId('feed-sort-NEWEST')).toHaveAttribute('aria-checked', 'true')
  })

  it('says nothing is here now, that the answered and the watched are not here, and offers them and the search (①b, ①b2)', async () => {
    await changeLanguage('zh')
    try {
      const { calls } = server({ feed: [] })
      render(<App />)
      const empty = await screen.findByTestId('home-empty')
      expect(screen.queryByTestId('feed-list')).not.toBeInTheDocument()
      expect(within(empty).getByRole('heading', { level: 1 })).toHaveTextContent('现在什么都没有')
      expect(empty).toHaveTextContent('适合你的知识问答和视频会显示在这里。')
      // Q34: the answered ones are hidden; the empty home says so and offers them, then the search.
      const rest = screen.getByTestId('home-answered-hidden')
      expect(rest).toHaveTextContent(/^答过的知识问答和看过的视频不在这里显示。显示答过的知识问答搜索知识问答、视频或发起方$/)
      expect(screen.getByTestId('home-show-answered')).toHaveClass('h-11', 'w-full', 'rounded-full', 'border-(--qb-outline)',
        'dark:bg-transparent')
      expect(screen.getByTestId('home-search')).toHaveAttribute('href', '/search')
      expect(screen.queryByTestId('list-end')).toBeNull()
      await expectAccessible()
      await userEvent.click(screen.getByTestId('home-show-answered'))
      await waitFor(() => expect(calls.some((c) => c.path === '/api/queries/qb.app.feed'
        && (c.body as { params: { includeAnswered?: boolean } }).params.includeAnswered === true)).toBe(true))
      await waitFor(() => expect(screen.queryByTestId('home-show-answered')).toBeNull())
      expect(screen.getByTestId('home-search')).toBeInTheDocument()
    } finally {
      await changeLanguage('en')
    }
  })

  it('says what a search found nothing for and to try other words; no "清除筛选" without filters (⑦c)', async () => {
    await changeLanguage('zh')
    try {
      server({ feed: [] })
      window.history.replaceState(null, '', '/search?q=nothing')
      render(<App />)
      const empty = await screen.findByTestId('search-empty')
      expect(within(empty).getByRole('heading')).toHaveTextContent('没有找到“nothing”的知识问答或发起方')
      expect(empty).toHaveTextContent('换个说法试试。')
      expect(empty).not.toHaveTextContent('没有符合的知识问答')
      // The words are cleared by the box's own ✕; with no filter set there is nothing for "清除筛选" to clear.
      expect(screen.queryByTestId('search-clear-filters')).toBeNull()
      expect(screen.getByTestId('search-results')).toBeInTheDocument()
      // As board ⑫ (the requester, 2026-12-04): no "显示答过的" under it.
      expect(screen.queryByTestId('search-show-answered')).toBeNull()
    } finally {
      await changeLanguage('en')
    }
  })

  it('keeps the search when "清除筛选" clears the filters of a search that found nothing (⑦c)', async () => {
    await changeLanguage('zh')
    try {
      server({ feed: [] })
      render(<App />)
      // Board ⑫'s head has no filters' button (T3): the filters are set on the home, and the search keeps them.
      await screen.findByTestId('home-empty')
      await userEvent.click(screen.getByTestId('feed-filters-open'))
      await userEvent.click(await screen.findByTestId('feed-method-PLATFORM'))
      await userEvent.click(screen.getByTestId('feed-filters-apply'))
      await userEvent.click(screen.getByTestId('bottom-bar-search'))
      await userEvent.type(await screen.findByTestId('feed-search'), 'nothing{Enter}')
      await screen.findByTestId('search-empty')
      expect(screen.queryByTestId('feed-filters-open')).toBeNull()
      const clear = await screen.findByTestId('search-clear-filters')
      expect(clear).toHaveTextContent('清除筛选')
      expect(clear).toHaveClass('h-11', 'w-full', 'rounded-full')
      expect(within(screen.getByTestId('search-empty')).getByRole('heading'))
        .toHaveTextContent('没有找到“nothing”的知识问答或发起方')
      await userEvent.click(clear)
      await waitFor(() => expect(screen.queryByTestId('search-clear-filters')).toBeNull())
      expect(window.location.pathname + window.location.search).toBe('/search?q=nothing')
    } finally {
      await changeLanguage('en')
    }
  })

  it('says nothing matches the filters, and clears them in one tap (⑦c)', async () => {
    const { calls } = server({ feed: [] })
    render(<App />)
    await screen.findByTestId('home-empty')
    await userEvent.click(screen.getByTestId('feed-filters-open'))
    await userEvent.click(await screen.findByTestId('feed-method-PLATFORM'))
    await userEvent.click(screen.getByTestId('feed-filters-apply'))
    const empty = await screen.findByText('No quizzes match')
    expect(empty.closest('[data-testid="home-empty"]')).not.toBeNull()
    // The answered ones stay on offer under it (Q34); the search is ①b's only.
    expect(screen.getByTestId('home-show-answered')).toBeInTheDocument()
    expect(screen.queryByTestId('home-search')).toBeNull()
    await userEvent.click(screen.getByTestId('home-clear-filters'))
    expect(await screen.findByTestId('home-search')).toBeInTheDocument()
    expect(screen.queryByTestId('feed-filters-dot')).toBeNull()
    expect(calls.some((c) => c.path === '/api/queries/qb.app.feed'
      && (c.body as { params: { method?: string | null } }).params.method === 'PLATFORM')).toBe(true)
  })

  it('searches by text and turns the filters into the template\'s conditions', async () => {
    const { calls } = server()
    render(<App />)
    await screen.findByTestId('feed-card')
    // Q63, Q113 §9.2: the search is the bottom menu's second entry, a page whose head is the box.
    await userEvent.click(screen.getByTestId('bottom-bar-search'))
    await userEvent.type(await screen.findByTestId('feed-search'), 'capital{Enter}')
    await waitFor(() => expect(calls.some((c) => c.path === '/api/queries/qb.app.feed'
      && (c.body as { params?: { q?: string } } | null)?.params?.q === 'capital'
      && (c.body as { count?: boolean }).count === true)).toBe(true))
    expect(window.location.pathname + window.location.search).toBe('/search?q=capital')
    // Q122a (⑫): the rows of the quizzes found, and both tabs.
    expect(await screen.findAllByTestId('search-row')).toHaveLength(1)
    expect(calls.some((c) => c.path === '/api/queries/qb.app.search-sponsors'
      && (c.body as { params: { q: string } }).params.q === 'capital')).toBe(true)
    // The box keeps the words searched; its ✕ empties it and leaves the results.
    expect(screen.getByTestId('feed-search')).toHaveValue('capital')
    await expectAccessible()
    await userEvent.click(screen.getByTestId('feed-search-erase'))
    expect(screen.getByTestId('feed-search')).toHaveValue('')
    expect(screen.getByTestId('feed-search')).toHaveFocus()
    expect(window.location.pathname + window.location.search).toBe('/search?q=capital')
    expect(screen.queryByTestId('feed-search-erase')).toBeNull()
    expect(feedFilters({ ...NO_FILTERS, sponsor: ' 50%_off ', rewardMin: '10', rewardMax: 'x', minCompletions: '3',
      sponsorCountry: 'FR' })).toEqual([
      { field: 'sponsorCompany', op: 'like', value: '%50\\%\\_off%' },
      { field: 'sponsorCountry', op: 'eq', value: 'FR' },
      { field: 'maxReward', op: 'gte', value: 10 },
      { field: 'passes', op: 'gte', value: 3 },
    ])
    expect(containsPattern('a\\b')).toBe('%a\\\\b%')
  })

  it('offers the recent searches of this device and the Sponsors with quizzes now, before a search (Q114 C10)', async () => {
    window.localStorage.removeItem('qb.search.recent')
    server({ feed: [{ ...CARD, sponsorHandle: 'capitals' }, { ...CARD, publicationId: 'pub-2', sponsorHandle: 'capitals' },
      { ...CARD, publicationId: 'pub-3', sponsorCompany: 'Rivers Ltd', sponsorHandle: 'rivers' },
      { ...CARD, publicationId: 'pub-4', sponsorCompany: 'No Page', sponsorHandle: null }] })
    window.history.replaceState(null, '', '/search')
    render(<App />)
    // Nothing searched yet on this device: no recent searches; the Sponsors with a page, with how many are open.
    const sponsors = await screen.findAllByTestId('search-sponsor')
    expect(screen.queryByTestId('search-recent')).toBeNull()
    expect(sponsors).toHaveLength(2)
    expect(sponsors[0]).toHaveTextContent('Capitals Inc')
    expect(within(sponsors[0]).getByTestId('search-sponsor-open')).toHaveTextContent('2 quizzes open')
    expect(sponsors[0]).toHaveAttribute('href', '/s/capitals')
    expect(within(sponsors[1]).getByTestId('search-sponsor-open')).toHaveTextContent('1 quiz open')
    // Two searches, the same words again moving up.
    for (const words of ['capital', 'river', 'Capital']) {
      await userEvent.clear(screen.getByTestId('feed-search'))
      await userEvent.type(screen.getByTestId('feed-search'), `${words}{Enter}`)
      await screen.findByTestId('search-results')
      act(() => navigate('/search'))
      await screen.findByTestId('search-hint')
    }
    const recent = await screen.findAllByTestId('search-recent-link')
    expect(recent.map((link) => link.textContent)).toEqual(['Capital', 'river'])
    expect(recent[1]).toHaveAttribute('href', '/search?q=river')
    await expectAccessible()
    // One removed, then all.
    await userEvent.click(screen.getByRole('button', { name: 'Remove "river"' }))
    expect(screen.getAllByTestId('search-recent-link').map((link) => link.textContent)).toEqual(['Capital'])
    await userEvent.click(screen.getByTestId('search-recent-clear'))
    expect(screen.queryByTestId('search-recent')).toBeNull()
    expect(window.localStorage.getItem('qb.search.recent')).toBeNull()
  })
})

describe('the ways a reward is paid (Q22)', () => {
  const cash = { cashRewardId: 'c1', status: 'MARKED_PAID', code: 'C-ABCD1234', amount: 100,
    markedPaidAt: '2026-10-20T01:00:00Z', confirmBy: '2026-10-27T01:00:00Z', sponsorCompany: 'Capitals Inc' }

  it('narrows the home to one way, remembers it on the device, and badges cash and prizes', async () => {
    const { calls } = server({ feed: [{ ...CARD, rewardMethod: 'SPONSOR_CASH' }] })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    expect(within(card).getByTestId('feed-card-method')).toHaveAttribute('data-method', 'SPONSOR_CASH')
    // Q64: chips in the header's filters, the one chosen pressed; it counts as a filter on.
    await userEvent.click(screen.getByTestId('feed-filters-open'))
    await userEvent.click(await screen.findByTestId('feed-method-OFFLINE_REDEEM'))
    await waitFor(() => expect(screen.getByTestId('feed-method-OFFLINE_REDEEM')).toHaveAttribute('aria-pressed', 'true'))
    expect(screen.getByTestId('feed-method-ALL')).toHaveAttribute('aria-pressed', 'false')
    await waitFor(() => expect(calls.some((c) => c.path === '/api/queries/qb.app.feed'
      && (c.body as { params: { method?: string } }).params.method === 'OFFLINE_REDEEM')).toBe(true))
    expect(window.localStorage.getItem('qb.feed.method')).toBe('OFFLINE_REDEEM')
    expect(screen.getByTestId('feed-filters-open')).toHaveAccessibleName('Filters, Filters on: 1')
    window.localStorage.removeItem('qb.feed.method')
  })

  it('says a cash reward waits in a pill under the header, which leads to its result and then goes (x.com\'s way)', async () => {
    server({ cashRewards: [{ cashRewardId: 'c1', attemptId: ATTEMPT, code: 'C-ABCD1234', publicationId: PUB,
      publicationName: 'Capitals week', sponsorCompany: 'Capitals Inc', amount: 100, status: 'MARKED_PAID',
      dueAt: '2026-10-20T00:00:00Z', markedPaidAt: '2026-10-20T01:00:00Z', confirmBy: '2026-10-27T01:00:00Z' }] })
    render(<App />)
    const notice = await screen.findByTestId('home-cash')
    expect(notice).toHaveTextContent('A cash reward needs your attention')
    // Not a band at the top of the page: a pill that takes no room of it.
    expect(screen.getByTestId('home-cash-place')).toHaveClass('sticky', 'h-0')
    await userEvent.click(notice)
    await waitFor(() => expect(window.location.pathname).toBe(`/result/${ATTEMPT}`))
    // Seen: not again on the home, until something new or changed waits.
    cleanup()
    window.history.replaceState(null, '', '/')
    server({ cashRewards: [{ cashRewardId: 'c1', attemptId: ATTEMPT, code: 'C-ABCD1234', publicationId: PUB,
      publicationName: 'Capitals week', sponsorCompany: 'Capitals Inc', amount: 100, status: 'MARKED_PAID',
      dueAt: '2026-10-20T00:00:00Z', markedPaidAt: '2026-10-20T01:00:00Z', confirmBy: '2026-10-27T01:00:00Z' },
    { cashRewardId: 'c2', attemptId: 'a-2', code: 'C-EFGH5678', publicationId: PUB, publicationName: 'Capitals week',
      sponsorCompany: 'Capitals Inc', amount: 50, status: 'DUE', dueAt: '2026-10-20T00:00:00Z', markedPaidAt: null,
      confirmBy: null }] })
    render(<App />)
    expect(await screen.findByTestId('home-cash')).toHaveTextContent('A cash reward needs your attention')
    // More than one waiting: the prizes' page.
    cleanup()
    window.localStorage.removeItem('qb.home.notices.seen')
    window.history.replaceState(null, '', '/')
    server({ cashRewards: [{ cashRewardId: 'c1', attemptId: ATTEMPT, code: 'C-ABCD1234', publicationId: PUB,
      publicationName: 'Capitals week', sponsorCompany: 'Capitals Inc', amount: 100, status: 'DUE',
      dueAt: '2026-10-20T00:00:00Z', markedPaidAt: null, confirmBy: null },
    { cashRewardId: 'c2', attemptId: 'a-2', code: 'C-EFGH5678', publicationId: PUB, publicationName: 'Capitals week',
      sponsorCompany: 'Capitals Inc', amount: 50, status: 'DUE', dueAt: '2026-10-20T00:00:00Z', markedPaidAt: null,
      confirmBy: null }] })
    render(<App />)
    const two = await screen.findByTestId('home-cash')
    expect(two).toHaveTextContent('2 cash rewards need your attention')
    await userEvent.click(two)
    await waitFor(() => expect(window.location.pathname).toBe('/history/prizes'))
  })

  it('says how a quiz pays on its page, with the prize to collect', async () => {
    vi.spyOn(globalThis, 'fetch').mockRestore?.()
    const { calls } = server()
    calls.length = 0
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    await screen.findByTestId('detail')
    // Q121b (board ②): no row of facts; the outcome says the Kudos and the bands how they are paid.
    expect(screen.queryByTestId('detail-method')).toBeNull()
    expect(screen.getByTestId('detail-outcome-prize-first')).toHaveTextContent('100 Kudos')
    expect(screen.getByTestId('detail-how')).toBeInTheDocument()
  })

  it('shows a cash reward with its code, confirms it, and reports a problem with a note', async () => {
    const { posted } = server({ result: () => json(200, { output: finished({ score: 5, passed: true, reward: 100,
      rewardStatus: 'CASH', rewardMethod: 'SPONSOR_CASH', cash, redeem: null }) }) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    const reward = await screen.findByTestId('result-reward')
    expect(reward).toHaveAttribute('data-status', 'CASH')
    expect(reward).toHaveAttribute('data-cash-status', 'MARKED_PAID')
    expect(within(reward).getByTestId('cash-code')).toHaveTextContent('C-ABCD1234')
    expect(reward).toHaveTextContent('Capitals Inc says they paid you')
    expect(within(reward).queryByTestId('reward-sponsor-note')).toBeNull()
    await userEvent.click(within(reward).getByTestId('cash-dispute'))
    await userEvent.type(await screen.findByTestId('cash-dispute-note'), 'I got 50, not 100')
    await userEvent.click(screen.getByTestId('cash-dispute-send'))
    await waitFor(() => expect(posted('QB_CASH_REWARD_DISPUTE')).toEqual([{ cashRewardId: 'c1', note: 'I got 50, not 100' }]))
    await waitFor(() => expect(screen.queryByTestId('cash-dispute-dialog')).toBeNull())
    await userEvent.click(within(screen.getByTestId('result-reward')).getByTestId('cash-confirm'))
    await waitFor(() => expect(posted('QB_CASH_REWARD_CONFIRM')).toEqual([{ cashRewardId: 'c1' }]))
  })

  it('shows the Sponsor’s note under a cash reward they marked paid (taker canvas v250)', async () => {
    server({ result: () => json(200, { output: finished({ score: 5, passed: true, reward: 100,
      rewardStatus: 'CASH', rewardMethod: 'SPONSOR_CASH', cash: { ...cash, sponsorNote: 'Sent to your PayPay' },
      redeem: null }) }) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    const reward = await screen.findByTestId('result-reward')
    expect(within(reward).getByTestId('reward-sponsor-note')).toHaveTextContent('Note from the Sponsor: Sent to your PayPay')
    expect(within(reward).getByTestId('cash-confirm')).toBeVisible()
  })

  it('leads to the Sponsor\'s page from the sponsor\'s row at the top of the result, passed or not (Q64, Q121c)', async () => {
    server({ result: () => json(200, { output: finished({ score: 0, passed: false, reward: 0, rewardStatus: 'NONE' }) }),
      publicationPage: () => json(200, { items: [publication({ sponsorHandle: 'capitals',
        sponsorHeadline: 'Maps of every capital' })], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    expect(await screen.findByTestId('result-score')).toHaveAttribute('data-passed', 'false')
    // Board ③b: the frame's first row is the Sponsor (the whole row a link), the quiz's name under it.
    const lead = await screen.findByTestId('result-sponsor-row')
    expect(lead).toHaveAttribute('href', '/s/capitals')
    expect(lead).toHaveTextContent('Capitals Inc')
    expect(screen.getByTestId('result-name')).toHaveTextContent('Capitals week')
    // No block for the sponsor's page further down, and no back bar (gestures go back).
    expect(screen.queryByTestId('sponsor-visit')).toBeNull()
    expect(screen.queryByTestId('header-back')).toBeNull()
  })

  it('asks for no tree and offers no "what comes next" (Q85, removed by F-S2c2 until F-S3)', async () => {
    const asked: string[] = []
    server({ publicationPage: () => json(200, { items: [publication({ sponsorHandle: 'capitals' })], offset: 0, limit: 1 }),
      extra: (path) => {
        asked.push(path)
        return undefined
      } })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    expect(await screen.findByTestId('result-sponsor-row')).toHaveAttribute('href', '/s/capitals')
    expect(screen.queryByTestId('result-next-step')).toBeNull()
    expect(asked).not.toContain('/api/queries/qb.app.sponsor-tree')
  })

  it('shows a prize with what it is, how to collect it and until when (board ③)', async () => {
    server({ result: () => json(200, { output: finished({ score: 5, passed: true, reward: 100,
      rewardStatus: 'REDEEM', rewardMethod: 'OFFLINE_REDEEM', cash: null, redeem: { redemptionId: 'r1', status: 'DUE',
      code: 'C-ABCD1234', amount: 100, description: 'A coffee at our counter. Shibuya only.', expiresAt: '2099-11-20T00:00:00Z',
      sponsorCompany: 'Capitals Inc' } }) }) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    const reward = await screen.findByTestId('result-reward')
    expect(reward).toHaveAttribute('data-status', 'REDEEM')
    expect(within(reward).getByTestId('reward-name')).toHaveTextContent(/^A coffee at our counter…?$/)
    expect(within(reward).getByTestId('reward-line')).toHaveTextContent('Collect in store · worth 100 Kudos')
    expect(within(reward).getByTestId('reward-state')).toHaveTextContent('To collect')
    expect(within(reward).getByTestId('reward-how')).toHaveTextContent('At Capitals Inc, use "Scan"')
    expect(within(reward).getByTestId('reward-deadline')).toHaveTextContent(/days left · until Nov 20/)
    // Board ③ (the requester, 2026-12-04): no code and no pass on the result; only "scan in store".
    expect(within(reward).queryByTestId('redeem-code')).toBeNull()
    expect(within(reward).queryByTestId('pass-show')).toBeNull()
    expect(within(reward).getByTestId('reward-scan')).toHaveTextContent('Scan in store to collect')
    await expectAccessible()
  })
})

describe('collecting a prize by the Sponsor\'s code (Q22b)', () => {
  const prizeRow = { redemptionId: 'r1', attemptId: ATTEMPT, code: 'C-ABCD1234', publicationId: PUB,
    publicationName: 'Capitals week', sponsorCompany: 'Capitals Inc', amount: 100, description: 'A coffee at our counter',
    status: 'DUE', dueAt: '2026-10-20T00:00:00Z', expiresAt: '2026-11-20T00:00:00Z', claimedAt: null, confirmBy: null,
    redeemedAt: null }

  it('shows the prizes to collect at the Sponsor whose code was scanned, and collects one at once', async () => {
    const { posted } = server({ redemptions: [prizeRow] })
    window.history.replaceState(null, '', '/redeem/rot-key-1')
    render(<App />)
    const page = await screen.findByTestId('redeem-page')
    expect(page).toHaveAttribute('data-kind', 'ROTATING')
    // ⑩ (v202) draws no bottom menu and no scan button; the wide screen's left column stays.
    expect(screen.queryByTestId('bottom-menu')).toBeNull()
    expect(screen.queryByTestId('page-fab')).toBeNull()
    expect(screen.getByTestId('side-rail')).toBeInTheDocument()
    // Q121e ⑩: the Sponsor's counter as the lead, how many to collect, then a gold card per prize and "领取".
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Capitals Inc')
    expect(screen.getByTestId('lead-note')).toHaveTextContent('Counter')
    expect(screen.getByTestId('redeem-count')).toHaveTextContent('You have 1 prize to collect here')
    const prize = screen.getByTestId('redeem-prize')
    expect(within(prize).getByTestId('redeem-prize-name')).toHaveTextContent('A coffee at our counter')
    expect(within(prize).getByTestId('redeem-prize-worth')).toHaveTextContent('Worth 100')
    expect(within(prize).getByTestId('redeem-prize-from')).toHaveTextContent('From “Capitals week”')
    // ⑩: "领取" is black with white text, as ⑨'s 出示领奖码 (not the green primary).
    expect(screen.getByTestId('redeem-collect')).toHaveClass('bg-foreground', 'text-background')
    await userEvent.click(screen.getByTestId('redeem-collect'))
    await waitFor(() => expect(posted('QB_REDEMPTION_CLAIM')).toEqual([{ scannedKey: 'rot-key-1', redemptionId: 'r1' }]))
    const done = await screen.findByTestId('redeem-done')
    expect(done).toHaveAttribute('data-status', 'REDEEMED')
    expect(done).toHaveTextContent('Collected')
    expect(within(done).getByTestId('redeem-done-text')).toHaveTextContent('A coffee at our counter')
    expect(posted('QB_REDEEM_TOKEN_CHECK')).toEqual([{ scannedKey: 'rot-key-1' }])
  })

  it('waits for the Sponsor after a printed code\'s claim, and says when a code no longer works', async () => {
    server({ redemptions: [prizeRow],
      redeemCheck: () => json(200, { output: { sponsorCompany: 'Capitals Inc', kind: 'PRINTED', prizes: [{
        redemptionId: 'r1', attemptId: ATTEMPT, code: 'C-ABCD1234', amount: 100, description: 'A coffee at our counter',
        publicationName: 'Capitals week', status: 'DUE', expiresAt: '2026-11-20T00:00:00Z' }] } }),
      redeemClaim: () => json(200, { output: { redemptionId: 'r1', status: 'CLAIMED', revision: 2 } }) })
    window.history.replaceState(null, '', '/redeem/print-key-1')
    render(<App />)
    expect(await screen.findByTestId('redeem-page')).toHaveAttribute('data-kind', 'PRINTED')
    await userEvent.click(screen.getByTestId('redeem-collect'))
    const done = await screen.findByTestId('redeem-done')
    expect(done).toHaveAttribute('data-status', 'CLAIMED')
    expect(done).toHaveTextContent('Waiting for the staff to hand it over')
    expect(done).toHaveTextContent('It is done once the staff tap “Handed to the Learner” at the counter.')
    cleanup()
    server({ redeemCheck: () => json(422, { title: 'Unprocessable', status: 422, violations: [{ ruleCode: 'QB_REDEEM_TOKEN_INVALID' }] }) })
    window.history.replaceState(null, '', '/redeem/old-key')
    render(<App />)
    expect(await screen.findByText('This code does not work any more')).toBeInTheDocument()
    // Q52: the screen shows a new code every minute; scanning it again is one tap away.
    expect(screen.getByTestId('redeem-scan-again')).toHaveAttribute('href', '/scan')
  })

  it('offers to scan again when the code expired while the prize was chosen (Q52)', async () => {
    server({ redemptions: [prizeRow],
      redeemCheck: () => json(200, { output: { sponsorCompany: 'Capitals Inc', kind: 'ROTATING', prizes: [{
        redemptionId: 'r1', attemptId: ATTEMPT, code: 'C-ABCD1234', amount: 100, description: 'A coffee at our counter',
        publicationName: 'Capitals week', status: 'DUE', expiresAt: '2026-11-20T00:00:00Z' }] } }),
      redeemClaim: () => json(422, { title: 'Unprocessable', status: 422, detail: 'This code is no longer valid.',
        violations: [{ ruleCode: 'QB_REDEEM_TOKEN_INVALID', message: 'This code is no longer valid.' }] }) })
    window.history.replaceState(null, '', '/redeem/screen-key')
    render(<App />)
    await userEvent.click(await screen.findByTestId('redeem-collect'))
    expect(await screen.findByTestId('redeem-failed')).toBeInTheDocument()
    expect(screen.getByTestId('redeem-failed-scan')).toHaveAttribute('href', '/scan')
  })

  it('collects at once by the rotating code a prize whose printed code\'s claim still waits', async () => {
    const { posted } = server({ redemptions: [prizeRow],
      redeemCheck: () => json(200, { output: { sponsorCompany: 'Capitals Inc', kind: 'ROTATING', prizes: [{
        redemptionId: 'r1', attemptId: ATTEMPT, code: 'C-ABCD1234', amount: 100, description: 'A coffee at our counter',
        publicationName: 'Capitals week', status: 'CLAIMED', expiresAt: '2026-11-20T00:00:00Z' }] } }) })
    window.history.replaceState(null, '', '/redeem/rot-key-2')
    render(<App />)
    const prize = await screen.findByTestId('redeem-prize')
    expect(prize).toHaveAttribute('data-status', 'CLAIMED')
    expect(within(prize).queryByTestId('redeem-claimed')).toBeNull()
    await userEvent.click(screen.getByTestId('redeem-collect'))
    await waitFor(() => expect(posted('QB_REDEMPTION_CLAIM')).toEqual([{ scannedKey: 'rot-key-2', redemptionId: 'r1' }]))
    expect(await screen.findByTestId('redeem-done')).toHaveAttribute('data-status', 'REDEEMED')
  })

  it('goes back to a code scanned before signing in when signing in ended elsewhere, for a few minutes', async () => {
    server({ redemptions: [prizeRow] })
    rememberRedeem('rot-key-3')
    window.history.replaceState(null, '', '/')
    render(<App />)
    expect(await screen.findByTestId('redeem-page')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/redeem/rot-key-3')
    // Reached: not again.
    expect(pendingRedeem()).toBeNull()
    cleanup()
    server({ redemptions: [prizeRow] })
    rememberRedeem('rot-key-4', Date.now() - RESUME_FOR_MS - 1)
    window.history.replaceState(null, '', '/')
    render(<App />)
    expect(await screen.findByTestId('home-redeem')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })

  it('keeps the prize pill off the first load and its failure, and puts it 64 px down, over the first row only (P6, ① ①c ①d)', async () => {
    let release: () => void = () => undefined
    const held = new Promise<Response>((resolve) => { release = () => resolve(json(200, { items: [CARD], offset: 0, limit: 10 })) })
    server({ redemptions: [prizeRow], feedAnswer: () => held })
    render(<App />)
    // ①c: the grey shapes, no pill over them.
    expect(await screen.findByTestId('feed-loading')).toBeInTheDocument()
    expect(screen.queryByTestId('home-redeem')).toBeNull()
    release()
    // ①: the posts, the pill over them, 64 px from the top (the board's 10 under the header).
    const pill = await screen.findByTestId('home-redeem')
    expect(screen.getByTestId('home-redeem-place')).toHaveClass('sticky', 'top-16')
    expect(pill).toBeInTheDocument()
    // The board's first row is the "···" button's 28 px: the pill (64 to 100) covers it, not the title under it.
    expect(screen.getAllByTestId('feed-card-head')[0]).toHaveClass('h-7')
    cleanup()
    // ①d: the first load failed: the reason and 重试, no pill.
    server({ redemptions: [prizeRow], feedAnswer: () => json(500, { title: 'boom' }) })
    render(<App />)
    expect(await screen.findByTestId('home-error')).toBeInTheDocument()
    expect(screen.queryByTestId('home-redeem')).toBeNull()
  })

  it('says a prize waits in the home\'s pill, and shows a claim waiting for the Sponsor on the result', async () => {
    server({ redemptions: [{ ...prizeRow, status: 'CLAIMED', confirmBy: '2026-10-20T01:10:00Z' }],
      result: () => json(200, { output: finished({ score: 5, passed: true, reward: 100, rewardStatus: 'REDEEM',
        rewardMethod: 'OFFLINE_REDEEM', cash: null, redeem: { redemptionId: 'r1', status: 'CLAIMED', code: 'C-ABCD1234',
          amount: 100, description: 'A coffee at our counter', expiresAt: '2026-11-20T00:00:00Z',
          sponsorCompany: 'Capitals Inc', confirmBy: '2026-10-20T01:10:00Z', redeemedAt: null } }) }) })
    render(<App />)
    const notice = await screen.findByTestId('home-redeem')
    expect(notice).toHaveTextContent('A prize is waiting for you')
    // Q121a (①): the board writes the number, "有 1 份…", not "有一份…".
    await changeLanguage('zh')
    try {
      // The feed loads again in the new language: the pill is off over its placeholders (①c) and back after.
      await waitFor(() => expect(screen.getByTestId('home-redeem')).toHaveTextContent('有 1 份奖品等你领取'))
    } finally {
      await changeLanguage('en')
    }
    cleanup()
    server({ result: () => json(200, { output: finished({ score: 5, passed: true, reward: 100, rewardStatus: 'REDEEM',
      rewardMethod: 'OFFLINE_REDEEM', cash: null, redeem: { redemptionId: 'r1', status: 'CLAIMED', code: 'C-ABCD1234',
        amount: 100, description: 'A coffee at our counter', expiresAt: '2026-11-20T00:00:00Z',
        sponsorCompany: 'Capitals Inc', confirmBy: '2026-10-20T01:10:00Z', redeemedAt: null } }) }) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    const reward = await screen.findByTestId('result-reward')
    expect(reward).toHaveAttribute('data-redeem-status', 'CLAIMED')
    expect(reward).toHaveTextContent("You scanned Capitals Inc's printed code")
    expect(within(reward).queryByTestId('redeem-code')).toBeNull()
    expect(within(reward).queryByTestId('reward-scan')).toBeNull()
  })
})

describe('a digital prize (Q33)', () => {
  const digital = { digitalPrizeId: 'd1', status: 'DELIVERED', delivery: 'POOL', amount: 100,
    description: 'A voucher for our online shop', hint: '…WXYZ', deliveredAt: '2026-10-20T01:00:00Z', sendBy: null,
    confirmBy: '2026-10-27T01:00:00Z', openedAt: null, confirmedAt: null, sponsorCompany: 'Capitals Inc' }
  const result = (over: Record<string, unknown>) => () => json(200, { output: finished({ score: 5, passed: true,
    reward: 100, rewardStatus: 'DIGITAL', rewardMethod: 'DIGITAL_PRIZE', cash: null, redeem: null,
    digital: { ...digital, ...over } }) })

  it('shows the Sponsor’s note under the status of a prize they sent (taker canvas v250)', async () => {
    server({ result: result({ delivery: 'SPONSOR_SENT', hint: '…4M7P',
      sponsorNote: '在云岭茶舍网店结账时输入兑换码，12月31日前有效。' }) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    const reward = await screen.findByTestId('result-reward')
    expect(within(reward).getByTestId('reward-sponsor-note'))
      .toHaveTextContent('Note from the Sponsor: 在云岭茶舍网店结账时输入兑换码，12月31日前有效。')
    expect(within(reward).getByTestId('digital-confirm')).toBeVisible()
    await expectAccessible()
  })

  it('names a prize without its optional how-to-use text by its name alone, with no empty block (2026-12-16)', async () => {
    server({ result: result({ prizeName: 'Shop voucher', description: null }) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    const reward = await screen.findByTestId('result-reward')
    expect(within(reward).getByTestId('reward-name')).toHaveTextContent(/^Shop voucher$/)
    expect(within(reward).getByTestId('reward-line')).toHaveTextContent('Digital prize · worth 100 Kudos')
    expect(within(reward).queryByTestId('digital-prize')).toBeNull()
    expect(reward.querySelectorAll('span:empty, p:empty')).toHaveLength(0)
    expect(within(reward).getByTestId('digital-show')).toBeVisible()
  })

  it('shows the how-to-use text where the winner opens the code (prototype review of #1129)', async () => {
    server({ result: result({ prizeName: 'Shop voucher', description: 'Enter the code at checkout.\nValid until 31 December.' }) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    const reward = await screen.findByTestId('result-reward')
    expect(within(reward).getByTestId('reward-name')).toHaveTextContent(/^Shop voucher$/)
    expect(within(reward).getByTestId('digital-prize')).toHaveTextContent('Enter the code at checkout. Valid until 31 December.')
    expect(within(reward).getByTestId('digital-show')).toBeVisible()
    await expectAccessible()
  })

  it('shows no note line when the Sponsor wrote none', async () => {
    server({ result: result({}) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    const reward = await screen.findByTestId('result-reward')
    expect(within(reward).queryByTestId('reward-sponsor-note')).toBeNull()
  })

  it('draws a delivered prize as board ③ v250: name, 已发来, the content inline once asked, one confirm', async () => {
    const { posted } = server({ result: result({ prizeName: 'Shop voucher' }) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    const reward = await screen.findByTestId('result-reward')
    expect(reward).toHaveAttribute('data-status', 'DIGITAL')
    expect(reward).toHaveAttribute('data-digital-status', 'DELIVERED')
    expect(within(reward).getByTestId('reward-name')).toHaveTextContent('Shop voucher')
    expect(within(reward).getByTestId('reward-line')).toHaveTextContent('Digital prize · worth 100 Kudos')
    expect(within(reward).getByTestId('reward-state')).toHaveTextContent('Sent')
    expect(within(reward).getByTestId('digital-hint')).toHaveTextContent('Code ending …WXYZ')
    // The content is never read with the result (D-Q33-3): only the tap asks for it.
    expect(within(reward).queryByTestId('digital-content')).toBeNull()
    expect(posted('QB_DIGITAL_PRIZE_OPEN')).toEqual([])
    await expectAccessible()
    await userEvent.click(within(reward).getByTestId('digital-show'))
    const link = await within(reward).findByTestId('digital-content')
    expect(link).toHaveTextContent(PRIZE_LINK)
    expect(link).toHaveAttribute('href', PRIZE_LINK)
    expect(link).toHaveAttribute('target', '_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
    expect(posted('QB_DIGITAL_PRIZE_OPEN')).toEqual([{ digitalPrizeId: 'd1' }])
    expect(within(reward).queryByTestId('digital-show')).toBeNull()
    // v253: a small 「复制」 at the right of the line.
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await userEvent.click(within(reward).getByTestId('digital-copy'))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(PRIZE_LINK))
    // One black 「确认收到」 (the board's), then the report outlined under it.
    const confirm = within(reward).getByTestId('digital-confirm')
    expect(confirm).toHaveTextContent('Confirm received')
    expect(confirm).toHaveClass('bg-foreground', 'w-full')
    expect(within(reward).getByTestId('digital-dispute')).toBeVisible()
    // v253: the outline buttons on the gold card are white in light (QB_OUTLINE_ON_NOTE), not the card's cream.
    for (const id of ['digital-copy', 'digital-dispute']) {
      expect(within(reward).getByTestId(id)).toHaveClass('bg-background', 'dark:bg-transparent')
    }
    await expectAccessible()
    await userEvent.click(confirm)
    await waitFor(() => expect(posted('QB_DIGITAL_PRIZE_CONFIRM')).toEqual([{ digitalPrizeId: 'd1' }]))
  })

  it('writes a single word as a code and other text as the Sponsor wrote it', async () => {
    server({ result: result({ delivery: 'SHARED', hint: null }),
      digitalOpen: () => json(200, { output: { digitalPrizeId: 'd1', status: 'DELIVERED',
        description: 'A voucher for our online shop', prizeContent: 'SPRING-2026', openedAt: '2026-10-21T01:00:00Z' } }) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    const reward = await screen.findByTestId('result-reward')
    expect(within(reward).queryByTestId('digital-hint')).toBeNull()
    await userEvent.click(within(reward).getByTestId('digital-show'))
    expect(await within(reward).findByTestId('digital-content')).toHaveTextContent('Code SPRING-2026')
    expect(within(reward).queryByTestId('digital-link')).toBeNull()
    // The clipboard refused: the code stays on screen to copy by hand.
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await userEvent.click(within(reward).getByTestId('digital-copy'))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('SPRING-2026'))
    expect(within(reward).getByTestId('digital-content')).toHaveTextContent('SPRING-2026')
    cleanup()
    server({ result: result({ delivery: 'SPONSOR_SENT' }),
      digitalOpen: () => json(200, { output: { digitalPrizeId: 'd1', status: 'DELIVERED',
        description: null, prizeContent: 'Class on 12/14 at 19:00\nRoom 2', openedAt: '2026-10-21T01:00:00Z' } }) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    await userEvent.click(within(await screen.findByTestId('result-reward')).getByTestId('digital-show'))
    const text = await screen.findByTestId('digital-content')
    expect(text.textContent).toBe('Class on 12/14 at 19:00\nRoom 2')
    expect(text).toHaveClass('whitespace-pre-line')
  })

  it('says when the Sponsor sends a due prize, offers only a report, and sends its note', async () => {
    const { posted } = server({ result: result({ status: 'DUE', delivery: 'SPONSOR_SENT', hint: null, deliveredAt: null,
      sendBy: '2026-10-23T01:00:00Z', confirmBy: null }) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    const reward = await screen.findByTestId('result-reward')
    expect(reward).toHaveAttribute('data-digital-status', 'DUE')
    expect(reward).toHaveTextContent('Capitals Inc sends it to you by')
    expect(within(reward).queryByTestId('digital-show')).toBeNull()
    expect(within(reward).queryByTestId('digital-confirm')).toBeNull()
    expect(posted('QB_DIGITAL_PRIZE_OPEN')).toEqual([])
    await userEvent.click(within(reward).getByTestId('digital-dispute'))
    await userEvent.type(await screen.findByTestId('digital-dispute-note'), 'Nothing came')
    await expectAccessible()
    await userEvent.click(screen.getByTestId('digital-dispute-send'))
    await waitFor(() => expect(posted('QB_DIGITAL_PRIZE_DISPUTE')).toEqual([{ digitalPrizeId: 'd1', note: 'Nothing came' }]))
    await waitFor(() => expect(screen.queryByTestId('digital-dispute-dialog')).toBeNull())
  })

  it('badges a digital prize on the home and offers it in the filter', async () => {
    const { calls } = server({ feed: [{ ...CARD, rewardMethod: 'DIGITAL_PRIZE', digitalDelivery: 'POOL',
      digitalDescription: 'A voucher for our online shop' }] })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    expect(within(card).getByTestId('feed-card-method')).toHaveAttribute('data-method', 'DIGITAL_PRIZE')
    expect(within(card).getByTestId('feed-card-method')).toHaveTextContent('Digital')
    await expectAccessible()
    await userEvent.click(screen.getByTestId('feed-filters-open'))
    await userEvent.click(await screen.findByTestId('feed-method-DIGITAL_PRIZE'))
    await waitFor(() => expect(calls.some((c) => c.path === '/api/queries/qb.app.feed'
      && (c.body as { params: { method?: string } }).params.method === 'DIGITAL_PRIZE')).toBe(true))
    window.localStorage.removeItem('qb.feed.method')
  })

  it('says how a quiz with a digital prize pays on its page, with what the prize is', async () => {
    server({ publicationPage: () => json(200, { items: [publication({ rewardMethod: 'DIGITAL_PRIZE',
      digitalDelivery: 'SHARED', digitalDescription: '10% off at our online shop' })], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    await screen.findByTestId('detail')
    // Q121b (board ②): the prize named by its description, what it is worth, and how it comes.
    expect(screen.getByTestId('detail-outcome-prize-first')).toHaveTextContent('10% off at our online s… · worth 100 Kudos')
    expect(screen.getByTestId('detail-outcome-prize-second')).toHaveTextContent('opened in the app')
    expect(screen.getByTestId('detail-how')).toHaveTextContent('Open the code, voucher or link right here in the app.')
  })

  it('says where a digital prize stands in the history', async () => {
    server({ history: [{ attemptId: ATTEMPT, publicationId: PUB, name: 'Capitals week', quizTitle: 'World capitals',
      cover: null, status: 'SUBMITTED', category: 'PASSED', passed: true, score: 5, fullScore: 5, reward: 100,
      rewardStatus: 'DIGITAL', rewardMethod: 'DIGITAL_PRIZE', digitalPrizeId: 'd1', digitalStatus: 'DELIVERED',
      digitalSendBy: null, startedAt: '2026-10-01T01:05:00Z', submittedAt: '2026-10-01T01:07:00Z',
      deadline: '2026-10-01T01:10:00Z' }] })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    // Q121d (⑥): the line under the row says it was sent, with the way to see it.
    const item = await screen.findByTestId('history-line-text')
    expect(item).toHaveTextContent('Digital prize · worth 100 Kudos · sent')
    expect(screen.getByTestId('history-action')).toHaveTextContent('View')
    await expectAccessible()
  })
})

describe('the video to watch (Q19, Q63)', () => {
  const PLAYER = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'

  it('plays a card\'s video muted while the card is in the middle of the screen, and its picture opens the video mode',
    async () => {
    const io = intersections()
    const api = server({ feed: [{ ...CARD, video: PLAYER, cover: 'file-1' }] })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    expect(card).toHaveAttribute('data-video', 'true')
    // Out of the middle: no player, no play mark, and not the sponsor's cover (2026-11-28: it flashed as the video took
    // over) nor a blank: the video's own picture (YouTube's), cut to the place; the video said to assistive technology.
    expect(within(card).getByTestId('feed-card-video-mark')).toHaveTextContent('With a video')
    expect(within(card).getByTestId('feed-card-video-mark')).toHaveClass('sr-only')
    expect(within(card).getByTestId('video-poster')).toHaveAttribute('src', 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg')
    expect(within(card).getByTestId('video-poster')).toHaveClass('object-cover')
    expect(within(card).queryByTestId('feed-card-placeholder')).toBeNull()
    expect(card.querySelectorAll('img')).toHaveLength(1)
    expect(card.querySelector('svg.lucide-play')).toBeNull()
    expect(document.querySelector('iframe')).toBeNull()
    io.fire(card, true, MIDDLE)
    // Q65: the app's one player, laid over the card's place; nothing in it is for touching.
    const frame = await screen.findByTitle('Video: Capitals week')
    expect(frame).toHaveAttribute('src', stagedPlayer(PLAYER))
    expect(frame.getAttribute('src')).toContain('mute=1')
    expect(frame.getAttribute('allow')).toContain('autoplay')
    expect(screen.getByTestId('video-open')).toHaveAccessibleName('Video: Capitals week')
    expect(within(card).getByTestId('video-slot')).toHaveAttribute('data-mode', 'card')
    expect(card).toHaveAttribute('data-playing', 'true')
    // The video's own picture stays under the player until the player has its first frame (never black): the player is
    // transparent until then, and fades in over it; the stage has the same picture.
    expect(within(card).getByTestId('feed-card-playing')).toContainElement(within(card).getByTestId('video-poster'))
    expect(within(screen.getByTestId('video-stage-cover')).getByTestId('video-poster')).toHaveAttribute('src',
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg')
    expect(screen.getByTestId('video-stage-content').style.opacity).toBe('0')
    // Q66: the reward is in the line of facts, the same whether the video plays or not.
    expect(within(card).getByTestId('feed-card-reward')).toHaveTextContent('Up to 100 Kudos')
    io.fire(card, false, MIDDLE)
    await waitFor(() => expect(document.querySelector('iframe')).toBeNull())
    expect(within(card).getByTestId('feed-card-reward')).toHaveTextContent('Up to 100 Kudos')
    // Q113c (§9.3): the picture of a post with a video opens the video mode on it, and starts nothing; the name still
    // opens the start page.
    expect(within(card).getByTestId('feed-card-link')).toHaveAttribute('href', `/p/${PUB}`)
    expect(within(card).getByTestId('feed-card-picture')).toHaveAttribute('href', `/?video=${PUB}`)
    expect(within(card).getByTestId('feed-card-picture')).toHaveAccessibleName('Watch Capitals week in full screen')
    await userEvent.click(within(card).getByTestId('feed-card-picture'))
    await waitFor(() => expect(window.location.search).toBe(`?video=${PUB}`))
    expect(await screen.findByTestId('shorts-viewer')).toBeInTheDocument()
    expect(api.posted('QB_ATTEMPT_START')).toEqual([])
  })

  it('opens the video mode from a tap on the video playing on the home (Q113c)', async () => {
    const io = intersections()
    server({ feed: [{ ...CARD, video: PLAYER }] })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    io.fire(card, true, MIDDLE)
    await screen.findByTitle('Video: Capitals week')
    await userEvent.click(screen.getByTestId('video-open'))
    await waitFor(() => expect(window.location.search).toBe(`?video=${PUB}`))
    expect(await screen.findByTestId('shorts-viewer')).toHaveAccessibleName('Videos')
  })

  it('shows the Sponsor\'s cover whole in a vertical video\'s box, the video\'s own picture filling it (Q114 M12)', async () => {
    server({ feed: [{ ...CARD, publicationId: 'pub-file', video: 'https://videos.staging.quizbuks.com/quizbuks-demo-30s.mp4',
      videoVertical: true, cover: 'file-1' }, { ...CARD, video: PLAYER, videoVertical: true }] })
    render(<App />)
    const [file, youtube] = await screen.findAllByTestId('feed-card')
    // A video file has no picture of its own: the cover, whole on the muted ground (it often carries words).
    expect(within(file).getByTestId('feed-card-picture').querySelector('[data-slot="image-loading"], img'))
      .toHaveClass('object-contain')
    // YouTube's own picture of the video fills the box.
    expect(within(youtube).getByTestId('video-poster')).toHaveClass('object-cover')
    expect(within(youtube).getByTestId('video-poster')).not.toHaveClass('object-contain')
  })

  it('keeps a vertical video\'s shape on its start page, as high as 70 % of the screen at most (Q114 D1, M14)', async () => {
    server({ publicationPage: () => json(200, { items: [publication({ video: PLAYER, videoVertical: true })], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const hero = await screen.findByTestId('detail-hero')
    await waitFor(() => expect(hero).toHaveAttribute('data-vertical', 'true'))
    expect(hero).toHaveClass('aspect-[9/16]', 'mx-auto', 'w-[min(100%,calc(70dvh*9/16))]')
    expect(hero).not.toHaveClass('aspect-video')
  })

  it('shows a vertical video in its own 9:16 box, its player the cover\'s size, and maximizes it at a tap (Q113 §9.3)',
    async () => {
    const io = intersections()
    const { calls } = server({ feed: [{ ...CARD, video: PLAYER, videoVertical: true }] })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    // Not playing: the cover in the vertical box (x.com's shape: 9:16, at most 287 px across, at the left).
    expect(within(card).getByTestId('feed-card-picture').firstElementChild).toHaveClass('aspect-[9/16]', 'max-w-[287px]')
    io.fire(card, true, MIDDLE)
    await screen.findByTitle('Video: Capitals week')
    // Playing: the same box, and the player's place all of it (not a 16:9 strip at its top).
    expect(within(card).getByTestId('feed-card-playing')).toHaveClass('aspect-[9/16]', 'max-w-[287px]')
    expect(within(card).getByTestId('video-slot')).toHaveClass('absolute', 'inset-0', 'size-full')
    expect(within(card).getByTestId('video-slot')).not.toHaveClass('aspect-video')
    // A tap maximizes this video: the full-screen video mode on it, the same player.
    const frame = screen.getByTitle('Video: Capitals week')
    await userEvent.click(screen.getByTestId('video-open'))
    await waitFor(() => expect(window.location.search).toBe(`?video=${PUB}`))
    const viewer = await screen.findByTestId('shorts-viewer')
    expect(within(viewer).getByTestId('shorts-stage')).toHaveAttribute('data-orientation', 'vertical')
    await waitFor(() => expect(screen.getByTestId('video-stage')).toHaveAttribute('data-mode', 'short'))
    expect(screen.getByTestId('video-stage').querySelector('iframe')).toBe(frame)
    // F-S10: the vertical mode's openings are counted here (the home's shelf of shorts that counted them is gone).
    await waitFor(() => expect(calls.some((c) => c.path === `/api/public/counters/qb.shorts-open/${PUB}`)).toBe(true))
  })

  it('plays another site\'s video on the home and the start page as YouTube\'s, in its own player (Q99b)',
    async () => {
    const io = intersections()
    const bilibili = 'https://player.bilibili.com/player.html?bvid=BV1GJ411x7h7&autoplay=0'
    server({ feed: [{ ...CARD, video: bilibili }], publicationPage: () => Promise.resolve(json(200, { items: [publication({
      materials: JSON.stringify([{ no: 1, kind: 'VIDEO_LINK', title: 'Learn first', description: null, body: null,
        url: 'https://www.bilibili.com/video/BV1GJ411x7h7', pdf: null, audio: null, images: [], watchToAnswer: false }]) })],
    offset: 0, limit: 1 })) })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    const playing = 'https://player.bilibili.com/player.html?bvid=BV1GJ411x7h7&autoplay=1&muted=1'
    // In the middle of the screen it plays on the card, muted, in Bilibili's own player (not the app's one player).
    expect(card).toHaveAttribute('data-video')
    io.fire(card, true, MIDDLE)
    await waitFor(() => expect(card).toHaveAttribute('data-playing'))
    const onCard = within(card).getByTestId('video-player')
    expect(onCard.querySelector('iframe')).toHaveAttribute('src', playing)
    expect(within(card).queryByTestId('video-slot')).toBeNull()
    // The start page plays it the same way.
    await userEvent.click(within(card).getByTestId('feed-card-link'))
    const hero = await screen.findByTestId('detail-hero')
    const frame = await within(hero).findByTitle('Learn first')
    expect(frame).toHaveAttribute('src', playing)
    expect(frame.getAttribute('allow')).toContain('autoplay')
    expect(within(hero).queryByTestId('video-slot')).toBeNull()
  })

  it('opens the start page from a tap on the playing video, the same player playing on with its sound (Q65)',
    async () => {
    const io = intersections()
    // The start page's data comes a while after the tap: the player waits for its slot.
    server({ feed: [{ ...CARD, video: PLAYER }], publicationPage: () => new Promise<Response>((resolve) => setTimeout(
      () => resolve(json(200, { items: [publication({
        materials: JSON.stringify([{ no: 1, kind: 'VIDEO_LINK', title: 'Watch first', description: null, body: null,
          url: 'https://youtu.be/dQw4w9WgXcQ', pdf: null, audio: null, images: [], watchToAnswer: true }]) })],
        offset: 0, limit: 1 })), 300)) })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    io.fire(card, true, MIDDLE)
    const frame = await screen.findByTitle('Video: Capitals week') as HTMLIFrameElement
    const sent = vi.spyOn(frame.contentWindow!, 'postMessage')
    await userEvent.click(screen.getByTestId('video-open'))
    // Q113c: the tap opens the video mode; its "Details" goes on to the start page, the player with it.
    await detailsFromVideoMode()
    await waitFor(() => expect(window.location.pathname).toBe(`/p/${PUB}`))
    // The sound is asked for within the tap, through the player's own commands.
    expect(sent.mock.calls.map(([message]) => JSON.parse(String(message)).func)).toEqual(
      expect.arrayContaining(['unMute', 'playVideo']))
    // The start page takes the same player over: not a new one from the start.
    const hero = await screen.findByTestId('detail-hero')
    await waitFor(() => expect(within(hero).getByTestId('video-slot')).toHaveAttribute('data-mode', 'page'))
    expect(document.querySelectorAll('iframe')).toHaveLength(1)
    expect(document.querySelector('iframe')).toBe(frame)
    expect(screen.queryByTestId('video-open')).toBeNull()
    // Q66: no button of the app's own for the sound; the player's are there.
    expect(screen.queryByTestId('video-sound')).toBeNull()
  })

  it('leads the start page with the card’s shared video, which is no material, and keeps the materials (F-S12)',
    async () => {
    const io = intersections()
    // The version's own video is listed further down; the card plays the shared one, and so does the page.
    server({ feed: [{ ...CARD, video: PLAYER }], publicationPage: () => json(200, { items: [publication({
      video: PLAYER, materials: JSON.stringify([{ no: 1, kind: 'VIDEO_LINK', title: 'Background', description: null,
        body: null, url: 'https://vimeo.com/76979871', pdf: null, audio: null, images: [], watchToAnswer: false }]) })],
    offset: 0, limit: 1 }) })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    io.fire(card, true, MIDDLE)
    const frame = await screen.findByTitle('Video: Capitals week') as HTMLIFrameElement
    await userEvent.click(screen.getByTestId('video-open'))
    // Q113c: the tap opens the video mode; its "Details" goes on to the start page, the player with it.
    await detailsFromVideoMode()
    await waitFor(() => expect(window.location.pathname).toBe(`/p/${PUB}`))
    const hero = await screen.findByTestId('detail-hero')
    await waitFor(() => expect(within(hero).getByTestId('video-slot')).toHaveAttribute('data-mode', 'page'))
    // The card's player carries on (not a new one); the version's own video plays further down, in its own player.
    expect(screen.getByTestId('video-stage').querySelector('iframe')).toBe(frame)
    const materials = screen.getByTestId('materials')
    expect(within(materials).getByText('Background')).toBeInTheDocument()
    expect(materials.querySelector('iframe')).toHaveAttribute('src', 'https://player.vimeo.com/video/76979871')
  })

  it("asks for the sound from a tap on a card not playing: the start page's player turns it on once ready (Q66)",
    async () => {
    intersections()
    server({ feed: [{ ...CARD, video: PLAYER }], publicationPage: () => json(200, { items: [publication({
      materials: JSON.stringify([{ no: 1, kind: 'VIDEO_LINK', title: 'Watch first', description: null, body: null,
        url: 'https://youtu.be/dQw4w9WgXcQ', pdf: null, audio: null, images: [], watchToAnswer: true }]) })],
      offset: 0, limit: 1 }) })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    // Out of the middle of the screen: the cover, no player yet.
    expect(document.querySelector('iframe')).toBeNull()
    await userEvent.click(within(card).getByTestId('feed-card-link'))
    await waitFor(() => expect(window.location.pathname).toBe(`/p/${PUB}`))
    const frame = await screen.findByTitle('Watch first') as HTMLIFrameElement
    const sent = vi.spyOn(frame.contentWindow!, 'postMessage')
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow,
        data: JSON.stringify({ event: 'onReady' }) }))
    })
    expect(sent.mock.calls.map(([message]) => JSON.parse(String(message)).func)).toEqual(
      expect.arrayContaining(['unMute', 'playVideo']))
  })

  it('leaves a start page opened first muted: no tap asked for the sound (Q66)', async () => {
    server({ publicationPage: () => json(200, { items: [publication({
      materials: JSON.stringify([{ no: 1, kind: 'VIDEO_LINK', title: 'Watch first', description: null, body: null,
        url: 'https://youtu.be/dQw4w9WgXcQ', pdf: null, audio: null, images: [], watchToAnswer: true }]) })],
      offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const frame = await screen.findByTitle('Watch first') as HTMLIFrameElement
    const sent = vi.spyOn(frame.contentWindow!, 'postMessage')
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow,
        data: JSON.stringify({ event: 'onReady' }) }))
    })
    expect(sent.mock.calls.map(([message]) => JSON.parse(String(message)).func)).not.toContain('unMute')
  })

  it('plays one card at a time, the first of those in the middle', async () => {
    const io = intersections()
    server({ feed: [{ ...CARD, video: PLAYER }, { ...CARD, publicationId: 'pub-2', name: 'Rivers', video: PLAYER },
      { ...CARD, publicationId: 'pub-3', name: 'Plain' }] })
    render(<App />)
    const cards = await screen.findAllByTestId('feed-card')
    expect(cards[2]).not.toHaveAttribute('data-video')
    expect(within(cards[2]).queryByTestId('feed-card-progress')).toBeNull()
    io.fire(cards[1], true, MIDDLE)
    io.fire(cards[0], true, MIDDLE)
    await waitFor(() => expect(document.querySelectorAll('iframe')).toHaveLength(1))
    expect(cards[0]).toHaveAttribute('data-playing', 'true')
    io.fire(cards[0], false, MIDDLE)
    expect(cards[1]).toHaveAttribute('data-playing', 'true')
  })

  it('starts nothing by itself for a viewer who asked for less motion', async () => {
    const io = intersections()
    const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: query.includes('reduce'),
      media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(),
      removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as MediaQueryList)
    try {
      server({ feed: [{ ...CARD, video: PLAYER }] })
      render(<App />)
      const card = await screen.findByTestId('feed-card')
      io.fire(card, true, MIDDLE)
      expect(document.querySelector('iframe')).toBeNull()
    } finally {
      media.mockRestore()
    }
  })

  it('frames no other address, whatever the server says', async () => {
    const io = intersections()
    server({ feed: [{ ...CARD, video: 'http://evil.example/embed/dQw4w9WgXcQ' }] })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    expect(card).not.toHaveAttribute('data-video')
    io.fire(card, true, MIDDLE)
    expect(document.querySelector('iframe')).toBeNull()
  })

  it('frames a page of another site in a strict sandbox, with no referrer (F-S15)', async () => {
    const io = intersections()
    server({ feed: [{ ...CARD, video: 'https://player.example.com/embed/1' }] })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    expect(card).toHaveAttribute('data-video')
    io.fire(card, true, MIDDLE)
    const frame = await screen.findByTitle('Video: Capitals week')
    expect(frame).toHaveAttribute('src', 'https://player.example.com/embed/1')
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation')
    expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer')
    expect(frame).toHaveAttribute('allow', 'autoplay; fullscreen; picture-in-picture')
    await expectAccessible()
  })
})

describe('the pages of the bottom bar (Q67)', () => {
  it('heads each area with the avatar and the title, no round badge (Q113 §9.1, P4; was Q67)', async () => {
    server()
    render(<App />)
    await screen.findByTestId('home')
    for (const [area, title] of [['history', 'history-title'], ['search', 'search-title'],
      ['messages', 'inbox-title']]) {
      await userEvent.click(screen.getByTestId(`bottom-bar-${area}`))
      const heading = await screen.findByRole('heading', { level: 1 })
      expect(heading).toHaveAttribute('id', title)
      const head = heading.closest('[data-slot="x-head"]')!
      // Q120a: answered and notifications take the home's head; the search's head is its box.
      expect(head.querySelector(area === 'search' ? '[data-head="top"]' : '[data-head="top-home"]')).not.toBeNull()
      // The avatar opens the drawer (Q113 §9.2), with the taker's initial.
      expect(within(head as HTMLElement).getByRole('button', { name: 'Me (open the menu)' })).toHaveTextContent('M')
      expect(screen.queryByTestId('title-badge')).toBeNull()
    }
    // Scanning is reached from the floating button: full screen on the camera's black (Q121e ⑬), back by the gesture.
    await userEvent.click(screen.getByTestId('page-fab'))
    expect(await screen.findByTestId('scan-page')).toBeInTheDocument()
    expect(screen.queryByTestId('bottom-menu')).toBeNull()
  })
})

describe('a card\'s progress and its Sponsor (Q64, Q66)', () => {
  it("says the Learner's progress in the line of facts, and links the Sponsor's published page from the name and picture",
    async () => {
    const future = new Date(Date.now() + 600_000).toISOString()
    const past = new Date(Date.now() - 600_000).toISOString()
    server({ feed: [{ ...CARD, sponsorHandle: 'capitals' },
      { ...CARD, publicationId: 'pub-2', name: 'Going', myAttemptId: 'att-2', myStatus: 'IN_PROGRESS', myDeadline: future },
      { ...CARD, publicationId: 'pub-3', name: 'Ran out', myAttemptId: 'att-3', myStatus: 'IN_PROGRESS', myDeadline: past },
      { ...CARD, publicationId: 'pub-4', name: 'Done', myAttemptId: 'att-4', myStatus: 'SUBMITTED', myDeadline: past }] })
    render(<App />)
    const cards = await screen.findAllByTestId('feed-card')
    // No start icon (Q66): the whole card opens the start page, which leads on.
    expect(screen.queryByTestId('feed-card-start')).toBeNull()
    expect(within(cards[0]).queryByTestId('feed-card-progress')).toBeNull()
    expect(within(cards[1]).getByTestId('feed-card-progress')).toHaveTextContent('In progress')
    expect(within(cards[2]).getByTestId('feed-card-progress')).toHaveAttribute('data-progress', 'done')
    expect(within(cards[3]).getByTestId('feed-card-progress')).toHaveTextContent('Answered')
    expect(within(cards[3]).getByTestId('feed-card-link')).toHaveAttribute('href', '/p/pub-4')
    // The sponsor of a published page links to it, by name and by picture; another's are not links.
    expect(within(cards[0]).getByTestId('feed-card-sponsor')).toHaveAttribute('href', '/s/capitals')
    // A target of 24 px: 4 px more above its line of 20 (WCAG 2.5.8; axe's target-size on the home).
    expect(within(cards[0]).getByTestId('feed-card-sponsor')).toHaveClass('pt-1', '-mt-1')
    expect(within(cards[0]).getByTestId('feed-card-avatar')).toHaveAttribute('href', '/s/capitals')
    expect(within(cards[0]).getByTestId('feed-card-avatar')).toHaveAccessibleName("Capitals Inc's page")
    expect(within(cards[1]).getByTestId('feed-card-sponsor').tagName).toBe('SPAN')
    expect(within(cards[1]).getByTestId('feed-card-avatar').tagName).toBe('SPAN')
    await expectAccessible()
  })

  it('shows no header on the start page (Q121b: back is the gesture); the Sponsor\'s page is the line at the top only', async () => {
    server({ publicationPage: () => json(200, { items: [publication({ sponsorHandle: 'capitals' })], offset: 0,
      limit: 1 }) })
    render(<App />)
    await userEvent.click(within((await screen.findAllByTestId('feed-card'))[0]).getByTestId('feed-card-link'))
    expect(await screen.findByTestId('detail-name')).toBeInTheDocument()
    expect(screen.queryByText('All quizzes')).toBeNull()
    // 2026-11-28: no block for the Sponsor's page under the materials; the sponsor's line at the top leads there,
    // all of it (not only its "Page").
    expect(screen.getByTestId('detail-author')).toHaveAttribute('href', '/s/capitals')
    // 2026-11-29: no "Page" button in it: the row itself is the way.
    expect(within(screen.getByTestId('detail-author')).queryByTestId('detail-sponsor-page')).toBeNull()
    expect(screen.queryByTestId('sponsor-visit')).toBeNull()
    expect(screen.queryByTestId('header-back')).toBeNull()
  })

  it('shows no Sponsor page on a start page opened first while there is none, and no back bar (Q121b)', async () => {
    server()
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    expect(await screen.findByTestId('detail-name')).toBeInTheDocument()
    expect(screen.queryByTestId('sponsor-visit')).toBeNull()
    expect(screen.queryByTestId('header-back')).toBeNull()
  })
})

describe('the home loading, failing and refreshed (Q121a ①c ①d)', () => {
  // The device offline (as the browser says): no answer comes, and the platform does not take the service for down
  // (`noteNetworkFailure`), so no maintenance page covers the home.
  const offline = () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    throw new TypeError('Failed to fetch')
  }
  const online = () => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
  const pull = (target: HTMLElement) => {
    fireEvent.touchStart(target, { touches: [{ clientY: 10 }] })
    fireEvent.touchMove(target, { touches: [{ clientY: 210 }] })
    fireEvent.touchEnd(target, { touches: [] })
  }

  it('shows two posts in grey while the first page comes, no spinner (①c)', async () => {
    server({ feedAnswer: () => new Promise<Response>(() => {}) })
    render(<App />)
    const loading = await screen.findByTestId('feed-loading')
    expect(loading).toHaveAttribute('role', 'status')
    await waitFor(() => expect(within(loading).getAllByTestId('post-placeholder')).toHaveLength(2))
    expect(screen.queryByTestId('home-empty')).toBeNull()
  })

  it('says why the first page did not come, and tries again (①d)', async () => {
    await changeLanguage('zh')
    try {
      let fail: (() => Response) | null = offline
      server({ feedAnswer: () => fail?.() })
      render(<App />)
      const error = await screen.findByTestId('home-error', undefined, { timeout: 10_000 })
      expect(error).toHaveAttribute('data-reason', 'offline')
      expect(within(error).getByRole('heading', { level: 2 })).toHaveTextContent('没能加载')
      expect(error).toHaveTextContent('网络好像断了。连上之后点"重试"，或者往下拉刷新。')
      expect(screen.getByTestId('home-retry')).toHaveTextContent('重试')
      expect(screen.getByTestId('home-retry')).toHaveClass('h-11', 'w-full', 'rounded-full')
      expect(screen.getByTestId('home-error-icon')).toHaveClass('size-7') // P6: the board's 28 px
      // P6: the other pages' outline pill, unfilled in the dark appearance too.
      expect(screen.getByTestId('home-retry')).toHaveClass('bg-transparent', 'dark:bg-transparent')
      await expectAccessible()
      // The server's error says so (⑦d 9; the board draws the network's only).
      online()
      fail = () => json(500, { title: 'Internal' })
      await userEvent.click(screen.getByTestId('home-retry'))
      await waitFor(() => expect(screen.getByTestId('home-error')).toHaveAttribute('data-reason', 'server'), { timeout: 10_000 })
      expect(screen.getByTestId('home-error')).toHaveTextContent('服务器出错了。稍后点"重试"。')
      fail = null
      await userEvent.click(screen.getByTestId('home-retry'))
      expect(await screen.findByTestId('feed-card', undefined, { timeout: 10_000 })).toBeInTheDocument()
      expect(screen.queryByTestId('home-error')).toBeNull()
    } finally {
      await changeLanguage('en')
    }
  })

  it('keeps the posts when the next page fails, and retries from the last row (⑦d 9)', { timeout: 60_000 }, async () => {
    const io = intersections()
    let fail = true
    server({ feedPage: (offset) => (offset >= 20 ? [] : Array.from({ length: 10 }, (_, i) => ({ ...CARD,
      publicationId: `pub-${offset + i}`, name: `Quiz ${offset + i}` }))),
    feedAnswer: (offset) => (offset === 10 && fail ? offline() : undefined) })
    render(<App />)
    await waitFor(() => expect(screen.getAllByTestId('feed-card')).toHaveLength(10), { timeout: 10_000 })
    io.fire(screen.getByTestId('load-more').firstElementChild!, true, NEAR_END)
    expect(await screen.findByTestId('load-more-error', undefined, { timeout: 10_000 })).toHaveAttribute('data-reason', 'offline')
    expect(screen.getAllByTestId('feed-card')).toHaveLength(10)
    fail = false
    online()
    await userEvent.click(screen.getByTestId('load-more-retry'))
    await waitFor(() => expect(screen.getAllByTestId('feed-card')).toHaveLength(20), { timeout: 10_000 })
  })

  it('reads the feed of now when pulled at the top, the posts shown staying until it comes (⑦d 5)', async () => {
    let round = 0
    const { calls } = server({ feedPage: () => [{ ...CARD, publicationId: `pub-r${round}`, name: `Round ${round}` }],
      feedAnswer: () => (round === 2 ? offline() : undefined) })
    render(<App />)
    expect(await screen.findByText('Round 0')).toBeInTheDocument()
    const ats = () => calls.filter((c) => c.path === '/api/queries/qb.app.feed'
      && !(c.body as { params: { prompts?: boolean } }).params.prompts)
      .map((c) => (c.body as { params: { at: string } }).params.at)
    const first = ats()[0]
    round = 1
    // A pull in the middle of the page scrolls, as ever.
    window.scrollY = 300
    pull(screen.getByTestId('home-pull'))
    expect(screen.getByTestId('home-pull')).toHaveAttribute('data-state', 'idle')
    window.scrollY = 0
    pull(screen.getByTestId('home-pull'))
    expect(await screen.findByText('Round 1')).toBeInTheDocument()
    expect(screen.queryByText('Round 0')).toBeNull()
    expect(new Set(ats()).size).toBe(2)
    expect(ats().at(-1)! > first).toBe(true)
    // A refresh that fails keeps what is shown, and says why.
    round = 2
    pull(screen.getByTestId('home-pull'))
    expect(await screen.findByText("Couldn't refresh: The network seems to be down", undefined, { timeout: 10_000 }))
      .toBeInTheDocument()
    expect(screen.getByText('Round 1')).toBeInTheDocument()
    expect(screen.queryByTestId('home-error')).toBeNull()
  })
})

describe('the feed as the screen scrolls (Q63)', () => {
  it('reads ten at first and the next ten as the end of the list comes near, until "No more" (①, decision 4)', async () => {
    const io = intersections()
    const page = (offset: number) => (offset >= 20 ? [] : Array.from({ length: 10 }, (_, i) => ({ ...CARD,
      publicationId: `pub-${offset + i}`, name: `Quiz ${offset + i}` })))
    const { calls } = server({ feedPage: page })
    render(<App />)
    await waitFor(() => expect(screen.getAllByTestId('feed-card')).toHaveLength(10))
    // F-S10: the shelf of short videos asks the same template once with `shorts`, F-S13 the vertical mode's pushes
    // once with `push`, Q119d the home's line once with `prompts`; the pages are the others.
    const reads = () => calls.filter((c) => c.path === '/api/queries/qb.app.feed'
      && !(c.body as { params: { shorts?: boolean; push?: boolean } }).params.shorts
      && !(c.body as { params: { push?: boolean } }).params.push
      && !(c.body as { params: { prompts?: boolean } }).params.prompts).map((c) =>
      (c.body as { offset: number; limit: number }))
    expect(reads()).toEqual([expect.objectContaining({ offset: 0, limit: 10 })])
    // No "show more" button: the end of the list asks (the frame's `LoadMore`).
    expect(screen.queryByTestId('feed-more')).toBeNull()
    const end = () => screen.getByTestId('load-more').firstElementChild!
    io.fire(end(), true, NEAR_END)
    await waitFor(() => expect(screen.getAllByTestId('feed-card')).toHaveLength(20))
    expect(reads().at(-1)).toMatchObject({ offset: 10, limit: 10 })
    io.fire(end(), true, NEAR_END)
    await waitFor(() => expect(reads().at(-1)).toMatchObject({ offset: 20 }))
    expect(await screen.findByTestId('list-end')).toHaveTextContent('No more')
    io.fire(end(), true, NEAR_END)
    expect(reads()).toHaveLength(3)
  })
})

describe('a publication\'s page', () => {
  it('shows the materials as Markdown and links, the tiers, and records the first view', async () => {
    const { posted } = server()
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    expect(await screen.findByTestId('detail-name')).toHaveTextContent('Capitals week')
    // Q121b (board ②): one page, no tabs.
    expect(screen.queryByRole('tablist')).toBeNull()
    const materials = screen.getByTestId('materials')
    // Q34: a row per material with its title and its description on one line; the article opens on a sheet.
    // Q63: the video the app plays leads the page, playing muted as it opens; it is not among the materials again.
    const hero = screen.getByTestId('detail-hero')
    // Q65: the app's one player over the hero's place, started muted.
    expect(await screen.findByTitle('On YouTube'))
      .toHaveAttribute('src', stagedPlayer('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'))
    expect(within(hero).getByTestId('video-slot')).toHaveAttribute('data-mode', 'page')
    expect(screen.getByTestId('detail-name')).toHaveTextContent('Capitals week')
    expect(screen.getByTestId('detail-name').tagName).toBe('H1')
    // One material shown, "1 more material" for the rest (board ②).
    const rows = within(materials).getAllByTestId('material')
    expect(rows.map((row) => row.getAttribute('data-kind'))).toEqual(['ARTICLE'])
    expect(within(materials).getByTestId('materials-more')).toHaveTextContent('1 more material')
    expect(within(rows[0]).getByTestId('material-title')).toHaveTextContent('Read first')
    expect(within(rows[0]).getByTestId('material-description')).toHaveTextContent('Two lines on France')
    expect(within(materials).queryByText('the capital')).toBeNull()
    await userEvent.click(within(rows[0]).getByTestId('material-open'))
    const sheet = await screen.findByTestId('material-sheet')
    expect(within(sheet).getByRole('heading', { name: 'Read first' })).toBeInTheDocument()
    expect(within(sheet).getByText('the capital').tagName).toBe('STRONG')
    await expectAccessible()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByTestId('material-sheet')).toBeNull())
    // A video the app cannot play (F-S15: not https) is a row that goes to its site in a new tab.
    await userEvent.click(within(materials).getByTestId('materials-more'))
    expect(within(screen.getByTestId('materials')).getAllByTestId('material').map((row) => row.dataset.kind))
      .toEqual(['ARTICLE', 'VIDEO_LINK'])
    const link = within(screen.getByTestId('materials')).getByTestId('material-link')
    expect(link).toHaveAttribute('href', 'http://video.example.com/tour')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(within(screen.getByTestId('materials')).queryByTitle('On YouTube')).toBeNull()
    expect(await screen.findByTestId('detail-tiers')).toHaveTextContent('100 Kudos')
    await waitFor(() => expect(posted('QB_VIEW')).toEqual([{ publicationId: PUB }]))
  })

  it('links the official rules of a quiz with a reward, and reports its Sponsor from the menu (Q49a, Q121b board ㉓)',
    async () => {
      let refuse = true
      const { posted } = server({ report: () => refuse
        ? json(422, { status: 422, code: 'QB_REPORT_ALREADY_REPORTED',
          detail: 'You reported this Sponsor already; we are looking into it.' })
        : json(200, { output: { reportId: 'r1' } }) })
      window.history.replaceState(null, '', `/p/${PUB}`)
      render(<App />)
      const rules = await screen.findByTestId('detail-rules-section')
      expect(await within(rules).findByTestId('detail-contest-rules')).toHaveAttribute('href', '/legal/contest-rules')
      expect(within(rules).getByTestId('detail-contest-rules')).toHaveTextContent('Official rules of reward campaigns')

      // The "···" at the end of the author row: the three rows of board ㉓ and a cancel.
      await userEvent.click(within(screen.getByTestId('detail-author-row')).getByTestId('detail-more'))
      const menu = await screen.findByTestId('detail-menu')
      expect(within(menu).getAllByRole('button').map((b) => b.textContent)).toEqual(
        ['Not interested in this quiz', 'Block Capitals Inc', 'Report', 'Cancel'])
      expect(within(menu).getByTestId('detail-menu-report')).toHaveClass('text-destructive')
      await userEvent.click(within(menu).getByTestId('detail-menu-report'))
      const sheet = await screen.findByTestId('report-sheet')
      expect(within(sheet).getByRole('heading')).toHaveTextContent('Report Capitals Inc')
      expect(sheet).toHaveTextContent('The Sponsor is not told who reported it.')
      expect(within(sheet).getAllByRole('radio').map((r) => r.textContent)).toEqual([
        'False or misleading information', 'The prize was not given', 'Inappropriate questions or content',
        'Impersonating someone', 'Something else'])
      expect(within(sheet).getByTestId('report-send')).toBeDisabled()
      await userEvent.click(within(sheet).getByTestId('report-reason-INAPPROPRIATE'))
      expect(within(sheet).getByTestId('report-reason-INAPPROPRIATE')).toHaveAttribute('aria-checked', 'true')
      await expectAccessible()
      await userEvent.click(within(sheet).getByTestId('report-send'))
      expect(await within(sheet).findByTestId('report-error')).toHaveTextContent('reported this Sponsor already')
      refuse = false
      await userEvent.click(within(sheet).getByTestId('report-send'))
      await waitFor(() => expect(screen.queryByTestId('report-sheet')).toBeNull())
      expect(posted('QB_REPORT_SUBMIT')).toEqual([
        { publicationId: PUB, reason: 'INAPPROPRIATE', subject: 'SPONSOR' },
        { publicationId: PUB, reason: 'INAPPROPRIATE', subject: 'SPONSOR' }])
    })

  it('shows the whole introduction, and a link with a description on the sheet (Q34, Q121b)', async () => {
    // jsdom lays nothing out: the introduction's content says it is taller than three lines; it is shown whole all
    // the same (board ②: no "show more").
    const height = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(400)
    try {
      server({ publicationPage: () => json(200, { items: [publication({ materials: JSON.stringify([
        { no: 1, kind: 'LINK', title: 'Origins', description: 'Where the beans grow.\nAnd who grows them.', body: null,
          url: 'https://example.com/origins', pdf: null, audio: null, images: [] }]) })], offset: 0, limit: 1 }) })
      window.history.replaceState(null, '', `/p/${PUB}`)
      render(<App />)
      expect(await screen.findByTestId('detail-intro')).toHaveTextContent('Two easy questions.')
      expect(screen.queryByTestId('detail-intro-text-toggle')).toBeNull()
      // The link has a description: its row opens the sheet with the description in full and the link.
      await userEvent.click(screen.getByTestId('material-open'))
      const sheet = await screen.findByTestId('material-sheet')
      expect(within(sheet).getByText(/And who grows them/)).toBeInTheDocument()
      expect(within(sheet).getByTestId('material-link')).toHaveAttribute('href', 'https://example.com/origins')
    } finally {
      height.mockRestore()
    }
  })

  it('says how many of the questions each Learner is given when the publication draws some (Q81)', async () => {
    server({ publicationPage: () => json(200, { items: [publication({ pickCount: 1, materials: '[]' })],
      offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    // Q121b: the rules say how many a Taker answers and that they are drawn.
    expect(await screen.findByTestId('detail-rule-questions')).toHaveTextContent('1 of 2 questions, drawn at random')
  })

  it('lays the page out as board ② does: the author, the text, the line, the reward, the rules (Q121b)', async () => {
    // Without the embedded video: axe cannot look into a frame in jsdom.
    server({ publicationPage: () => json(200, { items: [publication({ quizTitle: 'World capitals',
      sponsorIntro: 'A shop by the river.', materials: JSON.stringify(JSON.parse(MATERIALS).slice(0, 2)) })],
      offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const author = await screen.findByTestId('detail-author')
    expect(within(author).getByTestId('detail-sponsor')).toHaveTextContent('Capitals Inc')
    expect(screen.getByTestId('detail-name')).toHaveTextContent('Capitals week')
    expect(screen.getByTestId('detail-name').tagName).toBe('H1')
    // Q114 C1: the quiz's own title is the Sponsor's, never shown to the taker.
    expect(screen.queryByTestId('detail-quiz-title')).toBeNull()
    expect(screen.queryByText('World capitals')).toBeNull()
    expect(screen.getByTestId('detail-intro')).toHaveAccessibleName('About this quiz')
    // 2026-11-30 (the requester): no video and no cover, no picture (no illustration in its place).
    expect(screen.queryByTestId('detail-hero')).toBeNull()
    // The time line: how many passed and when it ends (the counts by the hour are gone, P8).
    expect(screen.getByTestId('detail-time')).toHaveTextContent('2 passed')
    expect(screen.queryByTestId('detail-stats')).toBeNull()
    // Q121b (board ②): no row of facts; the reward card, the bands and how to collect, then the rules.
    expect(screen.queryByTestId('detail-facts')).toBeNull()
    expect(screen.getByTestId('detail-outcome-prize-first')).toHaveTextContent('100 Kudos')
    expect(screen.getByTestId('detail-how')).toHaveTextContent('Your Kudos arrive as soon as you pass.')
    expect(screen.getByTestId('detail-rule-pass')).toHaveTextContent('3 points (out of 5)')
    // The sponsor's introduction is on their own page, not on the start page.
    expect(screen.queryByTestId('detail-sponsor-intro')).toBeNull()
    expect(screen.queryByText('A shop by the river.')).toBeNull()
    await expectAccessible()
  })

  it('puts 开始挑战 in a bar at the foot of the screen, without the phone\'s bottom menu (T5, boards ② ②b)', async () => {
    server()
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const start = await screen.findByTestId('detail-start')
    const bar = screen.getByTestId('detail-action')
    expect(bar).toContainElement(start)
    expect(bar).toHaveAttribute('data-bar', 'true')
    expect(bar).toHaveClass('sticky', 'bottom-0', 'border-t', 'px-3.5', 'pt-3', 'mt-auto')
    expect(start).toHaveClass('h-[52px]', 'rounded-full', 'text-[17px]')
    // The board draws no bottom menu and no scan button; the wide screen's left column stays.
    expect(screen.queryByTestId('bottom-menu')).toBeNull()
    expect(screen.queryByTestId('page-fab')).toBeNull()
    expect(screen.getByTestId('side-rail')).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveClass('flex-1', 'pb-0')
  })

  it('⑦c ②: every prize won says 奖品已发完 above the start, which still starts the challenge', async () => {
    await changeLanguage('zh')
    try {
      const { posted } = server({ publicationPage: () => json(200, { items: [publication({ winners: 50, maxWinners: 50 })],
        offset: 0, limit: 1 }) })
      window.history.replaceState(null, '', `/p/${PUB}`)
      render(<App />)
      const start = await screen.findByTestId('detail-start')
      const note = screen.getByTestId('detail-prizes-gone')
      expect(note).toHaveTextContent(/^奖品已发完，仍可挑战，只是没有这份奖励。$/)
      expect(note.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(screen.getByTestId('detail-outcome-prize-second')).toHaveTextContent('奖品已发完')
      await userEvent.click(start)
      await waitFor(() => expect(posted('QB_ATTEMPT_START')).toHaveLength(1))
    } finally {
      await changeLanguage('en')
    }
  })

  it('⑦c ②: places still left: no note above the start', async () => {
    server({ publicationPage: () => json(200, { items: [publication({ winners: 49, maxWinners: 50 })], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    await screen.findByTestId('detail-start')
    expect(screen.queryByTestId('detail-prizes-gone')).toBeNull()
  })

  it('Q126: a fail of a quiz that may be retaken offers 再挑战 in place of the result, and starts the next round', async () => {
    const { posted } = server({ publicationPage: () => json(200, { items: [publication({ myAttemptId: ATTEMPT,
      myStatus: 'COMPLETED', myRetakeable: true, retakes: true, canStart: true })], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const again = await screen.findByTestId('detail-retake')
    expect(again).toHaveTextContent('Challenge again')
    // Prototype check (v268): no "gives nothing" (what passing lights is a gain too).
    expect(screen.getByTestId('detail-retake-note')).toHaveTextContent(/^Not passed last time\. You can challenge it again\.$/)
    // ㉕+'s 机会 row: tried again after a fail, as often as wanted.
    expect(screen.getByTestId('detail-rule-tries')).toHaveTextContent('Try again after a fail, as often as you like')
    expect(screen.queryByTestId('detail-answered')).toBeNull()
    expect(screen.queryByTestId('detail-result')).toBeNull()
    await userEvent.click(again)
    await waitFor(() => expect(posted('QB_ATTEMPT_START')).toHaveLength(1))
    expect(posted('QB_ATTEMPT_START')[0]).toMatchObject({ publicationId: PUB })
  })

  it('Q126: an answered quiz that may not be retaken still shows the result (one try each)', async () => {
    server({ publicationPage: () => json(200, { items: [publication({ myAttemptId: ATTEMPT, myStatus: 'COMPLETED',
      myRetakeable: false, canStart: false })], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    expect(await screen.findByTestId('detail-answered')).toBeInTheDocument()
    expect(screen.queryByTestId('detail-retake')).toBeNull()
    expect(screen.getByTestId('detail-rule-tries')).toHaveTextContent('One per person')
  })

  it('keeps the bottom menu on a start address that shows no quiz, as a way on (T5)', async () => {
    server({ publicationPage: () => json(200, { items: [], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    expect(await screen.findByTestId('detail-not-found')).toBeInTheDocument()
    expect(screen.getByTestId('bottom-menu')).toBeInTheDocument()
  })

  it('shows an invited publication once the view claimed the invitation (Q25)', async () => {
    let reads = 0
    let claim: (response: Response) => void = () => undefined
    const { posted } = server({ publicationPage: () => json(200, { items: ++reads === 1 ? []
      : [publication({ audience: 'INVITED', invited: true })], offset: 0, limit: 1 }),
    view: () => new Promise<Response>((resolve) => { claim = resolve }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    // The first read finds nothing while the view is claiming the invitation: still loading, never "not available".
    await waitFor(() => expect(reads).toBe(1))
    await waitFor(() => expect(posted('QB_VIEW')).toHaveLength(1))
    expect(screen.queryByTestId('detail-not-found')).toBeNull()
    claim(json(200, { output: { publicationId: PUB, firstView: true } }))
    expect(await screen.findByTestId('detail-invited')).toHaveTextContent('by invitation only')
    expect(screen.getByTestId('detail-start')).toBeInTheDocument()
    expect(posted('QB_VIEW')).toEqual([{ publicationId: PUB }])
    expect(reads).toBe(2)
  })

  it('reads once more a first read still under way when the view ends, and then says the quiz is not available',
    async () => {
    let reads = 0
    // The first read ends only after the view: it may have missed what the view claimed, so it is read again.
    let firstRead: (response: Response) => void = () => undefined
    const { posted } = server({ publicationPage: () => ++reads === 1
      ? new Promise<Response>((resolve) => { firstRead = resolve })
      : json(200, { items: [], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    await waitFor(() => expect(posted('QB_VIEW')).toHaveLength(1))
    expect(screen.queryByTestId('detail-not-found')).toBeNull()
    firstRead(json(200, { items: [], offset: 0, limit: 1 }))
    expect(await screen.findByTestId('detail-not-found')).toBeInTheDocument()
    expect(reads).toBe(2)
  })

  it('says the quiz is not available when the view fails, without reading again', async () => {
    let reads = 0
    server({ publicationPage: () => json(200, { items: [], offset: 0, limit: (++reads, 1) }),
      view: () => json(422, { title: 'Unprocessable', status: 422 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    expect(await screen.findByTestId('detail-not-found')).toBeInTheDocument()
    expect(reads).toBe(1)
  })

  it('cannot start before the address is verified, and records no view', async () => {
    const { posted } = server({ emailVerified: false })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    expect(await screen.findByTestId('detail-verify-first')).toBeInTheDocument()
    expect(screen.queryByTestId('detail-start')).toBeNull()
    expect(posted('QB_VIEW')).toEqual([])
  })
})

describe('foreign videos and mainland China (F-S11)', () => {
  const mainland = (path: string) => (path === '/api/client/region'
    ? json(200, { country: 'CN', mainlandChina: true, known: true }) : undefined)

  it('asks the home without what mainland China cannot answer, by what the platform says of the address', async () => {
    const { calls } = server({ extra: mainland })
    render(<App />)
    await screen.findByTestId('feed-card')
    const feed = calls.find((c) => c.path === '/api/queries/qb.app.feed'
      && !(c.body as { params: { prompts?: boolean } }).params.prompts)!.body as { params: Record<string, unknown> }
    expect(feed.params).toMatchObject({ mainlandChina: true })
    // The region is asked before the feed, so a card that cannot be played there never shows for a moment.
    const region = calls.findIndex((c) => c.path === '/api/client/region')
    expect(region).toBeGreaterThanOrEqual(0)
    expect(region).toBeLessThan(calls.findIndex((c) => c.path === '/api/queries/qb.app.feed'))
  })

  it('asks as not mainland China when the platform cannot say', async () => {
    const { calls } = server()
    render(<App />)
    await screen.findByTestId('feed-card')
    const feed = calls.find((c) => c.path === '/api/queries/qb.app.feed'
      && !(c.body as { params: { prompts?: boolean } }).params.prompts)!.body as { params: Record<string, unknown> }
    expect(feed.params).toMatchObject({ mainlandChina: false })
  })

  it('says a publication opened from a notice is not available in the region, and shows nothing of it', async () => {
    const { calls } = server({ extra: mainland, publicationPage: () => json(200, { items: [publication({
      regionBlocked: true, canStart: false })], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const page = await screen.findByTestId('detail-region-unavailable')
    expect(page).toHaveTextContent('This content is not available in your region')
    expect(page).toHaveTextContent('YouTube')
    expect(screen.queryByTestId('detail-start')).toBeNull()
    expect(screen.queryByTestId('detail')).toBeNull()
    const read = calls.find((c) => c.path === '/api/queries/qb.app.publication')!.body as {
      params: Record<string, unknown> }
    expect(read.params).toMatchObject({ mainlandChina: true })
    await expectAccessible()
  })
})

describe('answering only from certain places (IP-REGION)', () => {
  const from = (country: string | null) => (path: string) => (path === '/api/client/region'
    ? json(200, { country, mainlandChina: false, known: country !== null }) : undefined)

  it.each([['JP', 'JP'], [null, 'ZZ']])('explains it before the start, for an address in %s', async (country, sent) => {
    const { calls } = server({ extra: from(country), publicationPage: () => json(200, { items: [publication({
      addressBlocked: true, canStart: false })], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const page = await screen.findByTestId('detail-address-unavailable')
    expect(page).toHaveTextContent('This quiz cannot be answered from where you are')
    expect(page).toHaveTextContent('VPN')
    expect(screen.queryByTestId('detail-start')).toBeNull()
    const read = calls.find((c) => c.path === '/api/queries/qb.app.publication')!.body as {
      params: Record<string, unknown> }
    expect(read.params).toMatchObject({ addressCountry: sent })
    await expectAccessible()
  })

  it('leaves an attempt already started to be continued', async () => {
    server({ extra: from('JP'), publicationPage: () => json(200, { items: [publication({
      addressBlocked: true, canStart: false, myAttemptId: 'a1', myStatus: 'IN_PROGRESS' })], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    expect(await screen.findByTestId('detail')).toBeInTheDocument()
    expect(screen.queryByTestId('detail-address-unavailable')).toBeNull()
  })
})

describe('referrals (Q70)', () => {
  const POLICY = { quota: 20, method: 'PLATFORM', amount: '300', description: null, referrerRequires: 'NONE',
    refereeRules: ['NOT_REGULAR'], days: 7 }
  const KEY = '0123456789abcdef0123456789abcdef'

  it('offers a referral link, made on request, with its places left and no sending for the referrer', async () => {
    const { posted } = server({ publicationPage: () => json(200, { items: [publication({
      referral: JSON.stringify(POLICY) })], offset: 0, limit: 1 }),
    extra: (path) => path === '/api/processes/QB_REFERRAL_LINK/latest'
      ? json(200, { output: { publicationId: PUB, linkKey: KEY, quotaLeft: 19 } }) : undefined })
    window.history.replaceState(null, '', `/p/${PUB}?tab=reward`)
    render(<App />)
    expect(await screen.findByTestId('referral-offer')).toHaveTextContent('you get 300 Kudos')
    // The gate unread (no answer here): the button, and the link's process says why not if it must.
    await userEvent.click(await screen.findByTestId('referral-make'))
    expect(await screen.findByTestId('referral-url')).toHaveValue(`http://localhost:3000/p/${PUB}?ref=${KEY}`)
    expect(screen.getByTestId('referral-link')).toHaveTextContent('Share places left: 19')
    expect(posted('QB_REFERRAL_LINK')).toEqual([{ publicationId: PUB }])
  })

  it('says why no link can be made, as the server says', async () => {
    server({ publicationPage: () => json(200, { items: [publication({ referral: JSON.stringify(POLICY) })],
      offset: 0, limit: 1 }),
    extra: (path) => path === '/api/processes/QB_REFERRAL_LINK/latest'
      ? json(422, { title: 'Unprocessable', status: 422, violations: [{ field: 'publicationId',
        ruleCode: 'QB_REFERRAL_NOT_REFERRER', message: 'Pass the referrer certification quiz first.' }] })
      : undefined })
    window.history.replaceState(null, '', `/p/${PUB}?tab=reward`)
    render(<App />)
    await userEvent.click(await screen.findByTestId('referral-make'))
    expect(await screen.findByTestId('referral-error')).toHaveTextContent('Pass the referrer certification quiz first.')
  })

  it('claims a friend\'s link once the friend is signed in, and tells them until when it counts', async () => {
    const claims: unknown[] = []
    let claimed = false
    server({ publicationPage: () => json(200, { items: [publication(claimed ? { myReferralStatus: 'REFERRED',
      myReferralExpiresAt: '2026-11-08T00:00:00Z' } : {})], offset: 0, limit: 1 }),
    extra: (path, body) => {
      if (path !== '/api/processes/QB_REFERRAL_CLAIM/latest') return undefined
      claims.push(body)
      claimed = true
      return json(200, { output: { publicationId: PUB, counted: true, expiresAt: '2026-11-08T00:00:00Z' } })
    } })
    window.history.replaceState(null, '', `/p/${PUB}?ref=${KEY}`)
    takeReferralFromAddress()
    expect(window.location.search).toBe('')
    window.history.replaceState(null, '', `/p/${PUB}?tab=reward`)
    render(<App />)
    await waitFor(() => expect(claims).toEqual([{ linkKey: KEY }]))
    expect(await screen.findByTestId('referral-referred')).toHaveTextContent('A friend shared this with you')
  })

  it('lists the referrer\'s links by quiz without names (⑳), and a rewarded one\'s cash reward (⑳b)', async () => {
    server({ extra: (path) => {
      if (path === '/api/queries/qb.app.referral-links') {
        return json(200, { items: [{ linkId: 'l1', linkKey: KEY, publicationId: PUB, publicationName: 'Capitals week',
          referral: JSON.stringify(POLICY), status: 'LIVE', endAt: '2026-11-20T00:00:00Z', createdAt:
          '2026-10-20T00:00:00Z', placesLeft: 18, broughtByMe: 2, passedByMe: 1, rewardWorth: 300 }], offset: 0, limit: 100 })
      }
      if (path === '/api/queries/qb.app.referrals') {
        return json(200, { items: [
          { referralId: 'r1', publicationId: PUB, publicationName: 'Capitals week', status: 'REWARDED',
            referredAt: '2026-10-21T00:00:00Z', expiresAt: '2026-10-28T00:00:00Z', rewardMethod: 'SPONSOR_CASH',
            amount: 300, rewardedAt: '2026-10-22T00:00:00Z', endedAt: '2026-10-22T00:00:00Z' },
          { referralId: 'r2', publicationId: PUB, publicationName: 'Capitals week', status: 'REFERRED',
            referredAt: '2026-10-25T00:00:00Z', expiresAt: '2026-11-01T00:00:00Z', rewardMethod: 'SPONSOR_CASH',
            amount: 300, rewardedAt: null, endedAt: null }], offset: 0, limit: 100 })
      }
      if (path === '/api/processes/QB_REFERRAL_VIEW/latest') {
        return json(200, { output: { referralId: 'r1', publicationId: PUB, publicationName: 'Capitals week',
          status: 'REWARDED', referredAt: '2026-10-21T00:00:00Z', expiresAt: '2026-10-28T00:00:00Z',
          rewardMethod: 'SPONSOR_CASH', amount: 300, rewardedAt: '2026-10-22T00:00:00Z', endedAt: null,
          cash: { cashRewardId: 'c1', status: 'MARKED_PAID', code: 'C-ABCD1234', amount: 300,
            markedPaidAt: '2026-10-23T00:00:00Z', confirmBy: '2026-10-30T00:00:00Z', sponsorCompany: 'Capitals Inc' },
          redeem: null, digital: null, sponsorName: 'Capitals Inc', cover: null } })
      }
      return undefined
    } })
    window.history.replaceState(null, '', '/referrals')
    render(<App />)
    const row = await screen.findByTestId('referral-link-row')
    expect(row).toHaveTextContent('2 came · 1 passed')
    // Q123b: no list of friends one by one, no link to a reward from here (the row leads nowhere).
    expect(screen.queryByTestId('referral-row')).toBeNull()
    expect(within(row).queryByRole('link')).toBeNull()
    await expectAccessible()
    cleanup()
    window.history.replaceState(null, '', '/referral/r1')
    render(<App />)
    expect(await screen.findByTestId('cash-code')).toHaveTextContent('C-ABCD1234')
    await userEvent.click(screen.getByTestId('cash-confirm'))
    await waitFor(() => expect(screen.getByTestId('referral-page')).toBeInTheDocument())
  })

  // Q121b (board ②): the share card's grey line while the caller cannot share yet, and no button.
  const GATE = '/api/queries/qb.app.referrer-gate'
  const REDEEM = { ...POLICY, method: 'OFFLINE_REDEEM', amount: '100', description: 'A tasting pack', referrerRequires: 'PASSED' }
  const gate = (row: Record<string, unknown>) => (path: string) => path === GATE
    ? json(200, { items: [{ treeName: JSON.stringify({ en: 'Study Well', zh: '好好学习吧' }),
      nodeName: { en: 'Share with friends', zh: '分享给朋友' }, answered: false, passed: false, ...row }], offset: 0,
    limit: 1 }) : undefined

  it('says what to do first while the caller cannot share yet, as board ② draws it, with no button (Q121b)', async () => {
    server({ publicationPage: () => json(200, { items: [publication({ referral: JSON.stringify(REDEEM) })], offset: 0,
      limit: 1 }), extra: gate({ gateOpen: false }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    expect(await screen.findByTestId('referral-offer')).toHaveTextContent(
      'When a friend comes through your link and passes within 7 days, you get A tasting pack · worth 100 Kudos too, collected in store.')
    expect(await screen.findByTestId('referral-locked')).toHaveTextContent(
      'Pass this quiz yourself and light "Share with friends" on the Study Well skill map first, then you can share.')
    expect(screen.queryByTestId('referral-make')).toBeNull()
    await expectAccessible()
  })

  it('names only what is missing: the node once passed, the pass once the node is lit; the button once both (Q121b)',
    async () => {
      server({ publicationPage: () => json(200, { items: [publication({ referral: JSON.stringify(REDEEM) })],
        offset: 0, limit: 1 }), extra: gate({ gateOpen: false, answered: true, passed: true }) })
      window.history.replaceState(null, '', `/p/${PUB}`)
      const first = render(<App />)
      expect(await screen.findByTestId('referral-locked')).toHaveTextContent(
        'Light "Share with friends" on the Study Well skill map first, then you can share.')
      first.unmount()
      server({ publicationPage: () => json(200, { items: [publication({ referral: JSON.stringify(REDEEM) })],
        offset: 0, limit: 1 }), extra: gate({ gateOpen: true }) })
      const second = render(<App />)
      expect(await screen.findByTestId('referral-locked')).toHaveTextContent('Pass this quiz yourself first, then you can share.')
      second.unmount()
      server({ publicationPage: () => json(200, { items: [publication({ referral: JSON.stringify(REDEEM) })],
        offset: 0, limit: 1 }), extra: gate({ gateOpen: true, answered: true, passed: true }) })
      render(<App />)
      expect(await screen.findByTestId('referral-make')).toHaveTextContent('Make my share link')
      expect(screen.queryByTestId('referral-locked')).toBeNull()
    })

  it('writes the share card in the board\'s Chinese words (Q121b)', async () => {
    await changeLanguage('zh')
    try {
      server({ publicationPage: () => json(200, { items: [publication({ referral: JSON.stringify({ ...REDEEM,
        description: '古树普洱试饮装 1 份' }) })], offset: 0, limit: 1 }), extra: gate({ gateOpen: false }) })
      window.history.replaceState(null, '', `/p/${PUB}`)
      render(<App />)
      expect(await screen.findByTestId('referral-offer'))
        .toHaveTextContent('朋友经你的链接来，7 天内答题合格，你也得到古树普洱试饮装 1 份 · 值 100 学分，到店领取。')
      expect(await screen.findByTestId('referral-locked'))
        .toHaveTextContent('先自己合格，并点亮好好学习吧技能图上的「分享给朋友」，才能分享。')
    } finally {
      await changeLanguage('en')
    }
  })

  it('names a cash referral reward as a cash reward worth its Kudos, never in yen, in each language (Q121b)', async () => {
    const cash = { ...REDEEM, method: 'SPONSOR_CASH', amount: '500', description: null }
    const words = {
      en: 'When a friend comes through your link and passes within 7 days, you get Cash reward · worth 500 Kudos too.',
      zh: '朋友经你的链接来，7 天内答题合格，你也得到现金奖励 · 值 500 学分。',
      ja: '友だちがあなたのリンクから来て 7 日以内に合格すると、あなたも現金の報酬 · 500 クドス相当を受け取れます。',
    }
    try {
      for (const [language, text] of Object.entries(words)) {
        await changeLanguage(language as 'en' | 'zh' | 'ja')
        server({ publicationPage: () => json(200, { items: [publication({ referral: JSON.stringify(cash) })],
          offset: 0, limit: 1 }), extra: gate({ gateOpen: false }) })
        window.history.replaceState(null, '', `/p/${PUB}`)
        const view = render(<App />)
        const offer = await screen.findByTestId('referral-offer')
        expect(offer).toHaveTextContent(text)
        expect(offer.textContent).not.toMatch(/[¥￥]|JPY/)
        view.unmount()
      }
    } finally {
      await changeLanguage('en')
    }
  })
})

describe('customer matching (Q47)', () => {
  it('asks for more of the profile instead of the start when the quiz aims at other people', async () => {
    const { posted } = server({ publicationPage: () => json(200, { items: [publication({ canStart: false,
      matched: false })], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const notice = await screen.findByTestId('detail-not-matched')
    expect(notice).toHaveTextContent('Telling more about yourself may let you answer it.')
    expect(screen.queryByTestId('detail-start')).toBeNull()
    expect(screen.queryByTestId('detail-unavailable')).toBeNull()
    await userEvent.click(screen.getByTestId('detail-complete-profile'))
    await waitFor(() => expect(window.location.pathname).toMatch(/\/account\/profile$/))
    expect(posted('QB_ATTEMPT_START')).toEqual([])
  })

  it('shows what the Learner told and saves the whole of it, a criterion left empty cleared', async () => {
    const { posted } = server({ attributes: [
      { criterionKey: 'interest', valueCode: 'PETS' }, { criterionKey: 'gender', valueCode: 'FEMALE' },
      { criterionKey: 'occupation', valueCode: 'STUDENT' }] })
    window.history.replaceState(null, '', '/account/profile')
    render(<App />)
    const details = await screen.findByTestId('profile-details')
    // Every choice a chip (board ㉗b): the ones told are pressed, a single choice as much as a multiple one.
    expect(within(details).getByTestId('details-interest-PETS')).toHaveAttribute('aria-pressed', 'true')
    expect(within(details).getByTestId('details-gender-FEMALE')).toHaveAttribute('aria-pressed', 'true')
    expect(within(details).getByTestId('details-gender-MALE')).toHaveAttribute('aria-pressed', 'false')
    await userEvent.type(within(details).getByTestId('details-age'), '19x95')
    expect(within(details).getByTestId('details-age')).toHaveValue('1995')
    // 茶 right after 美食 (board ㉗, v215; Q119r).
    expect(within(details).getAllByTestId(/^details-interest-/).slice(0, 3).map((chip) => chip.dataset.testid))
      .toEqual(['details-interest-FOOD', 'details-interest-TEA', 'details-interest-TRAVEL'])
    await userEvent.click(within(details).getByTestId('details-interest-FOOD'))
    await userEvent.click(within(details).getByTestId('details-interest-TEA'))
    await userEvent.click(within(details).getByTestId('details-interest-PETS'))
    await expectAccessible()
    // One "Save" for the whole profile (Q121f, board ㉗b): the details are saved with it.
    await userEvent.click(screen.getByTestId('profile-save'))
    expect(await screen.findByTestId('profile-saved')).toBeInTheDocument()
    expect(posted('QB_PROFILE_ATTRIBUTES_SAVE')).toEqual([{ profileAnswers: [
      { key: 'age', number: 1995 }, { key: 'gender', options: ['FEMALE'] }, { key: 'occupation', options: ['STUDENT'] },
      { key: 'interest', options: ['FOOD', 'TEA'] }] }])
  })
})

describe('answering', () => {
  it('offers no language to choose and starts in the language the page reads in (Q121b)', async () => {
    const { posted } = server({ publicationPage: () => json(200, { items: [publication({ name: 'Capitals',
      languages: 'en,zh', displayLanguage: 'en' })], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    await userEvent.click(await screen.findByTestId('detail-start'))
    expect(screen.queryByTestId('detail-languages')).toBeNull()
    await waitFor(() => expect(posted('QB_ATTEMPT_START')).toEqual([{ publicationId: PUB, language: 'en' }]))
  })

  it('opens a start page at its top, however far the page it was reached from was scrolled', async () => {
    server({ publicationPage: () => json(200, { items: [publication()], offset: 0, limit: 1 }) })
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    await screen.findByTestId('detail')
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
    scrollTo.mockRestore()
  })

  it('says the skill point a publication lights while its node is not lit, and nothing once it is (Q121b, board ②)',
    async () => {
    const node = { treeId: 'tree-1', treeNodeId: 'node-1', treeName: { en: 'Coffee', zh: '咖啡', ja: 'コーヒー' },
      nodeName: { en: 'Latte art', zh: '拉花', ja: 'ラテアート' }, litInTree: 2, nodesInTree: 9 }
    server({ publicationPage: () => json(200, { items: [publication({ ...node, nodeLit: false })], offset: 0,
      limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    const { unmount } = render(<App />)
    const row = await screen.findByTestId('detail-outcome-skills')
    expect(row).toHaveTextContent('Coffee: Latte art')
    expect(row).toHaveTextContent('2/9')
    expect(row.closest('a') ?? row.querySelector('a')).toHaveAttribute('href', '/maps/tree-1')
    unmount()
    vi.restoreAllMocks()

    server({ publicationPage: () => json(200, { items: [publication({ ...node, nodeLit: true })], offset: 0,
      limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    const { unmount: again } = render(<App />)
    expect(await screen.findByTestId('detail-name')).toBeInTheDocument()
    expect(screen.queryByTestId('detail-outcome-skills')).toBeNull()
    again()
    vi.restoreAllMocks()

    // Bound to no node: no such row.
    server({ publicationPage: () => json(200, { items: [publication()], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    expect(await screen.findByTestId('detail-name')).toBeInTheDocument()
    expect(screen.queryByTestId('detail-outcome-skills')).toBeNull()
  })

  it('says how much is missing for an entry fee, and asks before paying one (Q88b)', async () => {
    const page = () => json(200, { items: [publication({ entryFee: 30 })], offset: 0, limit: 1 })
    const wallet = (held: string) => (path: string) => path === '/api/queries/qb.app.wallet'
      ? json(200, { items: [{ available: '100', totalEarned: '100', pendingCount: 0, pendingAmount: '0',
        inTransfer: '0', held, heldOpen: '0', heldUntil: null }], offset: 0, limit: 1 }) : undefined
    // Rewards just won are held back: 20 can be spent, 10 more are needed.
    server({ publicationPage: page, extra: wallet('80') })
    window.history.replaceState(null, '', `/p/${PUB}`)
    const { unmount } = render(<App />)
    expect(await screen.findByTestId('detail-entry-fee')).toHaveTextContent('30 Kudos')
    const short = await screen.findByTestId('detail-entry-fee-short')
    expect(short).toHaveTextContent('you can spend 20 Kudos: 10 Kudos more needed')
    expect(within(short).getByTestId('detail-earn-kudos')).toHaveAttribute('href', '/')
    expect(screen.queryByTestId('detail-start')).not.toBeInTheDocument()
    unmount()
    vi.restoreAllMocks()

    const { posted } = server({ publicationPage: page, extra: wallet('0') })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const start = await screen.findByTestId('detail-start')
    await waitFor(() => expect(start).toBeEnabled())
    expect(start).toHaveTextContent('Start the challenge · entry fee 30 Kudos')
    await userEvent.click(start)
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('100 Kudos now')
    expect(posted('QB_ATTEMPT_START')).toEqual([])
    await userEvent.click(within(dialog).getByRole('button', { name: /^Pay 30\sKudos and start$/ }))
    await waitFor(() => expect(posted('QB_ATTEMPT_START')).toEqual([{ publicationId: PUB }]))
  })

  it('still offers a start with an entry fee when the wallet cannot be read: the server checks it (Q88b)', async () => {
    const page = () => json(200, { items: [publication({ entryFee: 30 })], offset: 0, limit: 1 })
    server({ publicationPage: page, extra: (path: string) => path === '/api/queries/qb.app.wallet'
      ? json(500, { title: 'Internal Server Error', status: 500 }) : undefined })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const start = await screen.findByTestId('detail-start')
    await waitFor(() => expect(start).toBeEnabled(), { timeout: 10_000 })
    expect(screen.queryByTestId('detail-entry-fee-short')).not.toBeInTheDocument()
  }, 20_000)

  it('starts, saves answers and moves, submits after asking, and shows the result with the texts', async () => {
    const { posted } = server()
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    await userEvent.click(await screen.findByTestId('detail-start'))
    await waitFor(() => expect(window.location.pathname).toBe(`/play/${ATTEMPT}`))
    expect(posted('QB_ATTEMPT_START')).toEqual([{ publicationId: PUB }])

    // One question per page, its options in the attempt's order, without any sign of the correct ones.
    expect(await screen.findByTestId('play-progress')).toHaveTextContent('Question 1 of 2 · 0 answered')
    expect(screen.getByTestId('play-question')).toHaveTextContent('Capital of France?')
    const options = screen.getAllByTestId('play-option')
    expect(options.map((o) => o.textContent)).toEqual(['ALyon', 'BParis'])
    expect(screen.getByTestId('play-timer')).toHaveTextContent(/^[45]:\d\d$/)
    // Q114 D7: no "Previous" on the first question, its place kept.
    expect(screen.getByTestId('play-previous')).toHaveClass('invisible')
    // Only the taker's bottom navigation is gone while answering.
    expect(screen.queryByRole('navigation', { name: 'App' })).toBeNull()
    // Board ⑧: the first row is the Sponsor and the quiz, then the countdown; no head bar, no way back on screen.
    // T3: the company, as on every other taker page; never the contact person ('Alice').
    expect(await screen.findByTestId('play-sponsor-name')).toHaveTextContent('Capitals Inc')
    expect(screen.getByTestId('play-title')).toHaveTextContent('Capitals week')
    expect(screen.queryByTestId('header')).toBeNull()
    expect(screen.queryByTestId('header-back')).toBeNull()
    expect(within(screen.getByTestId('play-head')).queryByRole('button')).toBeNull()
    expect(screen.getByTestId('play-timer')).toHaveClass('text-[15px]', 'font-bold')
    // Q114 D4: as wide as the home's column, not the narrow one of the welcome step.
    expect(screen.getByRole('main')).toHaveClass('max-w-(--x-column)')
    expect(screen.getByRole('main')).not.toHaveClass('max-w-md')
    // Q114 D8: going back (the gesture, the browser's back) first says what leaving means; staying stays.
    act(() => window.history.back())
    const leave = await screen.findByRole('alertdialog', { name: 'Leave the quiz?' })
    expect(leave).toHaveTextContent('The time does not stop.')
    await userEvent.click(within(leave).getByRole('button', { name: 'Keep answering' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(window.location.pathname).toBe(`/play/${ATTEMPT}`)
    expect(screen.getByTestId('play-question')).toHaveTextContent('Capital of France?')
    // Asked again on the next back.
    act(() => window.history.back())
    expect(await screen.findByRole('alertdialog', { name: 'Leave the quiz?' })).toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Keep answering' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())

    await userEvent.click(screen.getByRole('checkbox', { name: /Paris/ }))
    await waitFor(() => expect(posted('QB_ATTEMPT_SAVE')).toEqual([
      { attemptId: ATTEMPT, currentIndex: null, answers: [{ questionNo: 1, selected: [1] }] }]), { timeout: 3000 })

    await userEvent.click(screen.getByTestId('play-next'))
    await waitFor(() => expect(posted('QB_ATTEMPT_SAVE')).toHaveLength(2))
    expect(posted('QB_ATTEMPT_SAVE')[1]).toEqual({ attemptId: ATTEMPT, currentIndex: 1, answers: [] })
    expect(screen.getByTestId('play-question')).toHaveTextContent('Capital of Japan?')
    // Focus moves to the new question for screen readers.
    expect(screen.getByTestId('play-question')).toHaveFocus()

    await userEvent.click(screen.getByRole('checkbox', { name: /Osaka/ }))
    await userEvent.click(screen.getByTestId('play-submit'))
    const confirm = await screen.findByTestId('play-confirm')
    expect(confirm).toHaveTextContent('Submit your answers?')
    expect(screen.getByTestId('play-confirm-text')).toHaveTextContent('You cannot change them afterwards.')
    await userEvent.click(within(confirm).getByRole('button', { name: 'Submit answers' }))

    await waitFor(() => expect(window.location.pathname).toBe(`/result/${ATTEMPT}`))
    expect(posted('QB_ATTEMPT_SUBMIT')).toEqual([{ attemptId: ATTEMPT, publicationId: PUB, currentIndex: 1,
      answers: [{ questionNo: 1, selected: [1] }, { questionNo: 2, selected: [2] }] }])
    // Board ③b: the score with the right answers and the pass mark; nothing to collect; the answers on the review page.
    expect(await screen.findByTestId('result-score')).toHaveTextContent('2 / 5 points · not passed')
    expect(screen.getByTestId('result-score')).toHaveAttribute('data-passed', 'false')
    expect(screen.getByTestId('result-score-line')).toHaveTextContent(/^1 right · pass mark 3/)
    expect(screen.getByTestId('result-none')).toBeInTheDocument()
    expect(screen.queryByTestId('result-reward')).toBeNull()
    expect(screen.queryByTestId('result-question')).toBeNull()
    expect(screen.getByTestId('result-review')).toHaveAttribute('href', `/result/${ATTEMPT}/review`)
    expect(screen.getByTestId('result-feed')).toHaveAttribute('href', '/')
  })

  it('stays on the question when submitting fails, saves the answers again and can submit again', async () => {
    let failures = 1
    const { posted } = server({ submit: () => (failures-- > 0
      ? json(503, { title: 'Service unavailable', status: 503 })
      : json(200, { output: SUBMITTED })) })
    storeStart(started())
    window.history.replaceState(null, '', `/play/${ATTEMPT}`)
    render(<App />)
    await screen.findByTestId('play-progress')
    await userEvent.click(screen.getByRole('checkbox', { name: /Paris/ }))
    await userEvent.click(screen.getByTestId('play-next'))
    const submitOnce = async () => {
      await userEvent.click(screen.getByTestId('play-submit'))
      await userEvent.click(within(await screen.findByTestId('play-confirm')).getByRole('button', { name: 'Submit answers' }))
    }
    await submitOnce()
    expect(await screen.findByTestId('play-submit-error')).toBeInTheDocument()
    expect(window.location.pathname).toBe(`/play/${ATTEMPT}`)
    await waitFor(() => expect(posted('QB_ATTEMPT_SAVE').at(-1)).toEqual({ attemptId: ATTEMPT, currentIndex: null,
      answers: [{ questionNo: 1, selected: [1] }] }), { timeout: 3000 })
    await submitOnce()
    await waitFor(() => expect(window.location.pathname).toBe(`/result/${ATTEMPT}`))
    expect(posted('QB_ATTEMPT_SUBMIT')).toHaveLength(2)
  })

  it('says a busy quiz is busy, starts it on the retry with the same key, and submits the same way', async () => {
    const busy = () => json(503, { status: 503, title: 'Busy', reason: 'QUEUE_FULL', retryAfter: 1,
      violations: [{ field: null, ruleCode: 'PROCESS_BUSY', message: 'Busy' }] })
    let startBusy = 1
    let submitBusy = 1
    const { posted, keys } = server({
      start: () => (startBusy-- > 0 ? busy() : json(200, { output: started() })),
      submit: () => (submitBusy-- > 0 ? busy() : json(200, { output: SUBMITTED })),
    })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    await userEvent.click(await screen.findByTestId('detail-start'))
    expect(await screen.findByTestId('detail-start-busy')).toHaveTextContent('Many people are answering this quiz')
    await waitFor(() => expect(window.location.pathname).toBe(`/play/${ATTEMPT}`), { timeout: 4000 })
    expect(posted('QB_ATTEMPT_START')).toHaveLength(2)
    const [firstStart, secondStart] = keys('QB_ATTEMPT_START')
    expect(firstStart).toBeTruthy()
    expect(secondStart).toBe(firstStart)

    await screen.findByTestId('play-progress')
    await userEvent.click(screen.getByTestId('play-next'))
    await userEvent.click(screen.getByTestId('play-submit'))
    await userEvent.click(within(await screen.findByTestId('play-confirm')).getByRole('button', { name: 'Submit answers' }))
    await waitFor(() => expect(screen.getByTestId('play-submitting')).toHaveAttribute('data-busy', 'true'))
    expect(screen.getByTestId('play-submitting')).toHaveTextContent('trying again')
    await waitFor(() => expect(window.location.pathname).toBe(`/result/${ATTEMPT}`), { timeout: 4000 })
    // Exactly once: the retry is the same submission (same key, same input), and nothing else was sent.
    expect(posted('QB_ATTEMPT_SUBMIT')).toHaveLength(2)
    expect(posted('QB_ATTEMPT_SUBMIT')[1]).toEqual(posted('QB_ATTEMPT_SUBMIT')[0])
    expect(posted('QB_ATTEMPT_SUBMIT')[0]).toMatchObject({ attemptId: ATTEMPT, publicationId: PUB })
    const [firstSubmit, secondSubmit] = keys('QB_ATTEMPT_SUBMIT')
    expect(secondSubmit).toBe(firstSubmit)
    expect(firstSubmit).not.toBe(firstStart)
  })

  it('stops retrying a quiz that stays busy, says so, and submits again with the same key', async () => {
    let busyFor = 6
    const { keys } = server({ submit: () => (busyFor-- > 0
      ? json(503, { status: 503, title: 'Busy', reason: 'WAIT_TIMEOUT', retryAfter: 0,
        violations: [{ field: null, ruleCode: 'PROCESS_BUSY', message: 'Busy' }] })
      : json(200, { output: SUBMITTED })) })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      storeStart(started())
      window.history.replaceState(null, '', `/play/${ATTEMPT}`)
      render(<App />)
      await screen.findByTestId('play-progress')
      await userEvent.click(screen.getByTestId('play-next'))
      await userEvent.click(screen.getByTestId('play-submit'))
      await userEvent.click(within(await screen.findByTestId('play-confirm')).getByRole('button',
        { name: 'Submit answers' }))
      for (let i = 0; i < 6 && !screen.queryByTestId('play-submit-error'); i++) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(10_000)
        })
      }
      expect(await screen.findByTestId('play-submit-error')).toHaveTextContent('Please try again in a moment')
      expect(keys('QB_ATTEMPT_SUBMIT')).toHaveLength(6)
      await userEvent.click(screen.getByTestId('play-submit'))
      await userEvent.click(within(await screen.findByTestId('play-confirm')).getByRole('button',
        { name: 'Submit answers' }))
      await waitFor(() => expect(window.location.pathname).toBe(`/result/${ATTEMPT}`))
      expect(new Set(keys('QB_ATTEMPT_SUBMIT')).size).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('saves the last answer before an automatic submission that queues past its time ends EXPIRED', async () => {
    let submits = 0
    const begun = Date.now()
    const late = started({ deadline: new Date(begun + 2_500).toISOString(), currentIndex: 1 })
    const { posted } = server({ start: () => json(200, { output: late }), submit: () => (submits++ === 0
      ? json(503, { status: 503, title: 'Busy', reason: 'WAIT_TIMEOUT', retryAfter: 1,
        violations: [{ field: null, ruleCode: 'PROCESS_BUSY', message: 'Busy' }] })
      : json(422, { status: 422, violations: [{ field: 'attemptId', ruleCode: 'QB_ATTEMPT_EXPIRED',
        message: 'Over' }] })) })
    storeStart(late)
    window.history.replaceState(null, '', `/play/${ATTEMPT}`)
    render(<App />)
    await screen.findByTestId('play-progress')
    // An answer within the last moment: its save would come after the deadline, when the submission starts.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, begun + 2_000 - Date.now())))
    })
    await userEvent.click(screen.getByRole('checkbox', { name: /Tokyo/ }))
    await waitFor(() => expect(window.location.pathname).toBe(`/result/${ATTEMPT}`), { timeout: 6_000 })
    expect(posted('QB_ATTEMPT_SUBMIT')).toHaveLength(2)
    // Saved before submitting, not dropped: the server's expiry finishes the attempt with it.
    expect(posted('QB_ATTEMPT_SAVE').at(-1)).toMatchObject({ answers: [{ questionNo: 2, selected: [1] }] })
    expect(posted('QB_ATTEMPT_SAVE').length).toBeGreaterThan(0)
  }, 15_000)

  it('continues an attempt through a busy quiz on the play page, saying so', async () => {
    let busyFor = 1
    const { keys } = server({ start: () => (busyFor-- > 0
      ? json(503, { status: 503, title: 'Busy', reason: 'QUEUE_FULL', retryAfter: 1,
        violations: [{ field: null, ruleCode: 'PROCESS_BUSY', message: 'Busy' }] })
      : json(200, { output: started({ resumed: true }) })) })
    storeStart(started())
    window.history.replaceState(null, '', `/play/${ATTEMPT}`)
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('play-loading')).toHaveTextContent('trying again'))
    expect(await screen.findByTestId('play-progress', {}, { timeout: 4_000 })).toHaveTextContent('Question 1 of 2')
    expect(keys('QB_ATTEMPT_START')).toHaveLength(2)
    expect(new Set(keys('QB_ATTEMPT_START')).size).toBe(1)
  })

  it('shows a rate limit\'s own text and does not retry it', async () => {
    const { posted } = server({ start: () => json(429, { status: 429, title: 'Too many requests',
      violations: [{ field: null, ruleCode: 'RATE_LIMITED', message: 'Too many tries: wait a minute.' }] }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    await userEvent.click(await screen.findByTestId('detail-start'))
    expect(await screen.findByTestId('detail-start-error')).toHaveTextContent('Too many tries: wait a minute.')
    expect(posted('QB_ATTEMPT_START')).toHaveLength(1)
    expect(screen.getByTestId('detail-start-busy')).toBeEmptyDOMElement()
  })

  it('continues an attempt after a reload at the question and with the answers saved', async () => {
    const { posted } = server({ start: () => json(200, { output: started({ resumed: true, currentIndex: 1,
      answers: [{ questionNo: 1, selected: [1] }, { questionNo: 2, selected: [2] }] }) }) })
    storeStart(started())
    window.history.replaceState(null, '', `/play/${ATTEMPT}`)
    render(<App />)
    expect(await screen.findByTestId('play-progress')).toHaveTextContent('Question 2 of 2')
    expect(posted('QB_ATTEMPT_START')).toEqual([{ publicationId: PUB }])
    expect(screen.getByRole('checkbox', { name: /Osaka/ })).toBeChecked()
    await userEvent.click(screen.getByTestId('play-previous'))
    expect(screen.getByRole('checkbox', { name: /Paris/ })).toBeChecked()
  })

  it('finds the publication of an attempt this tab never started, then continues it', async () => {
    const { posted } = server({ result: () => json(200, { output: finished({ status: 'IN_PROGRESS',
      deadline: started().deadline, score: null, questions: [], result: [] }) }) })
    window.history.replaceState(null, '', `/play/${ATTEMPT}`)
    render(<App />)
    expect(await screen.findByTestId('play-progress')).toHaveTextContent('Question 1 of 2')
    expect(posted('QB_ATTEMPT_START')).toEqual([{ publicationId: PUB }])
  })

  it('submits by itself when the time runs out, and says so', async () => {
    const now = Date.now()
    const { posted } = server({
      start: () => json(200, { output: started({ deadline: new Date(now + 1200).toISOString(),
        serverTime: new Date(now).toISOString() }) }),
    })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    await userEvent.click(await screen.findByTestId('detail-start'))
    await screen.findByTestId('play-progress')
    await userEvent.click(screen.getByRole('checkbox', { name: /Paris/ }))
    await waitFor(() => expect(window.location.pathname).toBe(`/result/${ATTEMPT}`), { timeout: 4000 })
    expect(posted('QB_ATTEMPT_SUBMIT')[0]).toMatchObject({ answers: [{ questionNo: 1, selected: [1] }] })
    expect(await screen.findByTestId('result-automatic')).toBeInTheDocument()
  })

  it('leads to the result of an attempt answered already (the refusal names no attempt)', async () => {
    server({
      start: () => json(422, { title: 'Refused', status: 422, violations: [
        { field: 'publicationId', ruleCode: 'QB_ATTEMPT_ALREADY_TAKEN', message: 'Answered already' }] }),
      result: () => json(200, { output: finished({ score: 5, passed: true, reward: 100, rewardStatus: 'PAID',
        result: [] }) }),
    })
    storeStart(started())
    window.history.replaceState(null, '', `/play/${ATTEMPT}`)
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe(`/result/${ATTEMPT}`))
    expect(await screen.findByTestId('result-reward')).toHaveAttribute('data-status', 'PAID')
  })

  it('leads to the result when the server says the time is over', async () => {
    server({ start: () => json(422, { title: 'Refused', status: 422, violations: [
      { field: 'publicationId', ruleCode: 'QB_ATTEMPT_EXPIRED', message: 'The time of the attempt is over' }] }) })
    storeStart(started())
    window.history.replaceState(null, '', `/play/${ATTEMPT}`)
    render(<App />)
    expect(await screen.findByTestId('play-expired')).toBeInTheDocument()
  })
})

describe('answering as the boards draw it (⑧ ⑧b ⑧c, Q120b)', () => {
  afterEach(async () => {
    await changeLanguage('en')
  })

  const busy = () => json(503, { status: 503, title: 'Busy', reason: 'QUEUE_FULL', retryAfter: 1,
    violations: [{ field: null, ruleCode: 'PROCESS_BUSY', message: 'Busy' }] })

  it('⑧: the first row, the progress, the kind above the question, the option rows and the bottom bar', async () => {
    await changeLanguage('zh')
    const { posted } = server()
    storeStart(started())
    window.history.replaceState(null, '', `/play/${ATTEMPT}`)
    render(<App />)
    // The first row in the board's order: the Sponsor, the quiz's title, the countdown; nothing to go back with.
    await screen.findByTestId('play-question')
    const head = screen.getByTestId('play-head')
    expect(await within(head).findByTestId('play-sponsor-name')).toHaveTextContent('Capitals Inc')
    expect(within(head).getByTestId('play-title')).toHaveTextContent('Capitals week')
    const order = [...head.querySelectorAll('[data-testid]')].map((e) => e.getAttribute('data-testid'))
    expect(order.indexOf('play-sponsor-name')).toBeLessThan(order.indexOf('play-title'))
    expect(order.indexOf('play-title')).toBeLessThan(order.indexOf('play-timer'))
    expect(within(head).queryByRole('button')).toBeNull()
    expect(screen.queryByTestId('header')).toBeNull()

    // The progress row: the number, the count and how many are answered, "题号" opening the numbers.
    expect(screen.getByTestId('play-progress')).toHaveTextContent('第 1 题 / 共 2 题 · 已答 0')
    const grid = screen.getByTestId('play-grid-open')
    expect(grid).toHaveTextContent('题号')
    expect(grid).toHaveAccessibleName('题目列表：第 1 题，共 2 题，已答 0 题')
    expect(screen.getByTestId('play-progress-bar')).toHaveAttribute('data-done', '0')

    // The kind, the points and what to choose, before the question.
    const choice = screen.getByTestId('play-choice')
    expect(choice).toHaveTextContent('多选 · 2 分 · 选出所有正确的选项')
    expect(choice.compareDocumentPosition(screen.getByTestId('play-question')) & Node.DOCUMENT_POSITION_FOLLOWING)
      .toBeTruthy()

    // Options are full-width rows, not framed cards; chosen, the whole row is marked.
    const rows = screen.getAllByTestId('play-option')
    rows.forEach((row) => {
      expect(row).toHaveAttribute('data-row')
      expect(row.className).not.toMatch(/rounded-\[16px\]/)
    })
    await userEvent.click(screen.getByRole('checkbox', { name: /Paris/ }))
    expect(screen.getAllByTestId('play-option')[1]).toHaveAttribute('data-checked', 'true')
    expect(screen.getAllByTestId('play-option')[1]).toHaveClass('bg-accent', 'font-bold')
    expect(screen.getByTestId('play-progress')).toHaveTextContent('已答 1')
    expect(screen.getByTestId('play-progress-bar')).toHaveAttribute('data-done', '50')

    // The bottom bar: saved automatically; no previous on the first question; next, then submit on the last.
    await waitFor(() => expect(posted('QB_ATTEMPT_SAVE')).toHaveLength(1), { timeout: 3000 })
    await waitFor(() => expect(screen.getByTestId('play-save-state')).toHaveTextContent('答案已自动保存'))
    expect(screen.getByTestId('play-previous')).toHaveClass('invisible')
    expect(screen.getByTestId('play-next')).toHaveTextContent('下一题')
    await userEvent.click(screen.getByTestId('play-next'))
    expect(screen.getByTestId('play-previous')).not.toHaveClass('invisible')
    expect(screen.getByTestId('play-previous')).toHaveTextContent('上一题')
    // ⑧: the outline pill of the boards, unfilled in the dark look too.
    expect(screen.getByTestId('play-previous')).toHaveClass('border-(--qb-outline)', 'dark:bg-transparent')
    expect(screen.getByTestId('play-submit')).toHaveTextContent('提交答案')
    expect(screen.queryByTestId('play-next')).toBeNull()
    expect(screen.getByTestId('play-choice')).toHaveTextContent('多选 · 3 分 · 选出所有正确的选项')
  })

  it('⑧: says when saving fails and when it is saving', async () => {
    await changeLanguage('zh')
    let fail = true
    server({ save: () => (fail ? json(500, { title: 'Internal Server Error', status: 500 }) : undefined) })
    storeStart(started())
    window.history.replaceState(null, '', `/play/${ATTEMPT}`)
    render(<App />)
    expect(await screen.findByTestId('play-save-state')).toHaveTextContent('答案已自动保存')
    await userEvent.click(screen.getByRole('checkbox', { name: /Paris/ }))
    await waitFor(() => expect(screen.getByTestId('play-save-state')).toHaveAttribute('data-state', 'failed'),
      { timeout: 4000 })
    expect(screen.getByTestId('play-save-state')).toHaveTextContent('尚未保存')
    fail = false
  })

  it('⑧b: the numbers, five to a row, answered and current marked; a tap goes to the question', async () => {
    await changeLanguage('zh')
    server()
    storeStart(started())
    window.history.replaceState(null, '', `/play/${ATTEMPT}`)
    render(<App />)
    await userEvent.click(await screen.findByRole('checkbox', { name: /Paris/ }))
    await userEvent.click(screen.getByTestId('play-grid-open'))
    const sheet = await screen.findByTestId('play-grid')
    expect(sheet).toHaveAccessibleName('共 2 题')
    expect(within(sheet).getByTestId('play-grid-legend')).toHaveTextContent('共 2 题已答 1没答 1')
    const cells = within(sheet).getAllByTestId('play-grid-cell')
    expect(cells.map((c) => c.textContent)).toEqual(['1', '2'])
    expect(cells[0]).toHaveAttribute('data-current', 'true')
    expect(cells[0]).toHaveAttribute('data-answered', 'true')
    expect(cells[0]).toHaveAccessibleName('第 1 题，已答')
    expect(cells[1]).not.toHaveAttribute('data-answered')
    expect(cells[1]).toHaveAccessibleName('第 2 题，未答')
    expect(sheet.querySelector('.grid-cols-5')).not.toBeNull()
    await userEvent.click(cells[1])
    await waitFor(() => expect(screen.queryByTestId('play-grid')).toBeNull())
    expect(screen.getByTestId('play-question')).toHaveTextContent('Capital of Japan?')
    expect(screen.getByTestId('play-progress')).toHaveTextContent('第 2 题 / 共 2 题 · 已答 1')
  })

  it('⑧c: before submitting, names the questions not answered; keep answering, or submit', async () => {
    await changeLanguage('zh')
    const { posted } = server()
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    await userEvent.click(await screen.findByTestId('detail-start'))
    await waitFor(() => expect(window.location.pathname).toBe(`/play/${ATTEMPT}`))
    await screen.findByTestId('play-question')
    await userEvent.click(screen.getByTestId('play-next'))
    await userEvent.click(screen.getByTestId('play-submit'))
    const confirm = await screen.findByTestId('play-confirm')
    expect(confirm).toHaveAccessibleName('提交答案吗？')
    expect(within(confirm).getByTestId('play-confirm-text'))
      .toHaveTextContent('还有 2 题没答：第 1 题、第 2 题。没答的不得分，提交后不能再修改。')
    const buttons = within(confirm).getAllByRole('button').map((b) => b.textContent)
    expect(buttons).toEqual(['继续答题', '提交答案'])
    await userEvent.click(within(confirm).getByTestId('play-confirm-cancel'))
    await waitFor(() => expect(screen.queryByTestId('play-confirm')).toBeNull())
    expect(posted('QB_ATTEMPT_SUBMIT')).toEqual([])

    // One answered: the other one named alone, by its number on the page.
    await userEvent.click(screen.getByRole('checkbox', { name: /Tokyo/ }))
    await userEvent.click(screen.getByTestId('play-submit'))
    expect(await screen.findByTestId('play-confirm-text'))
      .toHaveTextContent('还有 1 题没答：第 1 题。没答的不得分，提交后不能再修改。')
    await userEvent.click(screen.getByTestId('play-confirm-submit'))
    await waitFor(() => expect(window.location.pathname).toBe(`/result/${ATTEMPT}`))
    expect(posted('QB_ATTEMPT_SUBMIT')).toHaveLength(1)
    // The entry that asked before leaving is gone: back from the result goes to the quiz's page, not the answering.
    act(() => window.history.back())
    await waitFor(() => expect(window.location.pathname).toBe(`/p/${PUB}`))
  })

  it('⑧: leaving by back asks first; leaving goes back to the page before', async () => {
    server()
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    await userEvent.click(await screen.findByTestId('detail-start'))
    await screen.findByTestId('play-question')
    act(() => window.history.back())
    const leave = await screen.findByRole('alertdialog', { name: 'Leave the quiz?' })
    expect(window.location.pathname).toBe(`/play/${ATTEMPT}`)
    await userEvent.click(within(leave).getByRole('button', { name: 'Leave' }))
    await waitFor(() => expect(window.location.pathname).toBe(`/p/${PUB}`))
  })

  it('⑦d: grey placeholders while the attempt is read, with the busy note; no spinner', async () => {
    let startBusy = 1
    server({ start: () => (startBusy-- > 0 ? busy() : json(200, { output: started() })) })
    storeStart(started())
    window.history.replaceState(null, '', `/play/${ATTEMPT}`)
    render(<App />)
    const loading = await screen.findByTestId('play-loading')
    expect(loading.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(4)
    expect(loading.querySelector('svg.animate-spin')).toBeNull()
    await waitFor(() => expect(screen.getByTestId('play-loading')).toHaveTextContent('Many people'))
    expect(await screen.findByTestId('play-question', {}, { timeout: 4000 })).toBeInTheDocument()
  })

  it('⑧: a quiz of the platform\'s map is headed with its publishing Sponsor\'s round picture, never the mark (2026-12-15)', async () => {
    server({ publicationPage: () => json(200, { items: [publication({ treeOwnerKind: 'PLATFORM' })], offset: 0, limit: 1 }) })
    storeStart(started())
    window.history.replaceState(null, '', `/play/${ATTEMPT}`)
    render(<App />)
    await screen.findByTestId('play-question')
    const head = screen.getByTestId('play-head')
    await within(head).findByTestId('play-sponsor-name')
    expect(within(head).queryByTestId('brand-mark')).toBeNull()
    expect(within(head).getByTestId('sponsor-initial')).toHaveClass('rounded-full')
  })

  it('⑧: a Sponsor without an avatar is their initial', async () => {
    server()
    storeStart(started())
    window.history.replaceState(null, '', `/play/${ATTEMPT}`)
    render(<App />)
    await screen.findByTestId('play-question')
    const head = screen.getByTestId('play-head')
    await within(head).findByTestId('play-sponsor-name')
    expect(within(head).getByTestId('sponsor-initial')).toHaveTextContent('C')
    expect(within(head).queryByTestId('brand-mark')).toBeNull()
  })

  it('⑧: the first row keeps the countdown alone when the publication cannot be read', async () => {
    server({ publicationPage: () => json(404, { title: 'Not Found', status: 404 }) })
    storeStart(started())
    window.history.replaceState(null, '', `/play/${ATTEMPT}`)
    render(<App />)
    expect(await screen.findByTestId('play-head-loading')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByTestId('play-head-loading')).toBeNull())
    expect(screen.queryByTestId('play-sponsor-name')).toBeNull()
    expect(within(screen.getByTestId('play-head')).getByTestId('play-timer')).toBeInTheDocument()
  })

  it('is accessible while answering, with the numbers and the confirmation open', async () => {
    server()
    storeStart(started())
    window.history.replaceState(null, '', `/play/${ATTEMPT}`)
    render(<App />)
    await screen.findByTestId('play-sponsor-name')
    await expectAccessible()
    await userEvent.click(screen.getByTestId('play-grid-open'))
    await expectAccessible(await screen.findByTestId('play-grid'))
    await userEvent.click(screen.getAllByTestId('play-grid-cell')[1])
    await waitFor(() => expect(screen.queryByTestId('play-grid')).toBeNull())
    await userEvent.click(screen.getByTestId('play-submit'))
    await expectAccessible(await screen.findByTestId('play-confirm'))
  }, 60_000)
})

describe('a survey', () => {
  /** A survey's start (Q12): a single choice and a multiple choice, a point each, nothing correct. */
  const survey = (): StartOutput => started({ kind: 'SURVEY', questions: [
    { no: 1, stem: 'How often?', image: null, points: 1, selection: 'SINGLE',
      options: [{ no: 1, text: 'Daily', image: null }, { no: 2, text: 'Weekly', image: null }] },
    { no: 2, stem: 'Which ones?', image: null, points: 1, selection: 'MULTIPLE',
      options: [{ no: 1, text: 'Tea', image: null }, { no: 2, text: 'Coffee', image: null }] },
  ] })
  const done = { attemptId: ATTEMPT, status: 'SUBMITTED', score: 2, fullScore: 2, passScore: 2, passed: true,
    reward: 30, rewardStatus: 'PAID', message: null, kind: 'SURVEY', questions: [
      { no: 1, selected: [2], correct: [], points: 1, earned: 1 },
      { no: 2, selected: [1, 2], correct: [], points: 1, earned: 1 },
    ] }

  it('asks for one answer by radio buttons, submits only once every question is answered, and shows no score',
    async () => {
      const { posted } = server({ start: () => json(200, { output: survey() }),
        submit: () => json(200, { output: done }),
        result: () => json(200, { output: finished({ kind: 'SURVEY', score: 2, fullScore: 2, passScore: null,
          passed: true, reward: 30, rewardStatus: 'PAID', questions: survey().questions, result: done.questions }) }) })
      window.history.replaceState(null, '', `/p/${PUB}`)
      render(<App />)
      await userEvent.click(await screen.findByTestId('detail-start'))
      expect(await screen.findByTestId('play-question')).toHaveTextContent('How often?')
      expect(screen.getByTestId('play-choice')).toHaveTextContent('Single choice · Choose one')
      expect(screen.queryByText(/points/)).toBeNull()
      await userEvent.click(screen.getByRole('radio', { name: /Daily/ }))
      await userEvent.click(screen.getByRole('radio', { name: /Weekly/ }))
      // One option holds: the second replaces the first.
      expect(screen.getByRole('radio', { name: /Weekly/ })).toBeChecked()
      expect(screen.getByRole('radio', { name: /Daily/ })).not.toBeChecked()

      await userEvent.click(screen.getByTestId('play-next'))
      expect(screen.getByTestId('play-choice')).toHaveTextContent('Multiple choice · Choose one or more')
      expect(screen.getByTestId('play-submit')).toHaveAttribute('aria-disabled', 'true')
      expect(screen.getByTestId('play-incomplete')).toHaveTextContent('1 still open')
      await userEvent.click(screen.getByRole('checkbox', { name: /Tea/ }))
      await userEvent.click(screen.getByRole('checkbox', { name: /Coffee/ }))
      expect(screen.getByTestId('play-submit')).not.toHaveAttribute('aria-disabled')
      expect(screen.queryByTestId('play-incomplete')).toBeNull()
      await userEvent.click(screen.getByTestId('play-submit'))
      await userEvent.click(within(await screen.findByTestId('play-confirm')).getByRole('button',
        { name: 'Submit answers' }))

      await waitFor(() => expect(window.location.pathname).toBe(`/result/${ATTEMPT}`))
      expect(posted('QB_ATTEMPT_SUBMIT')).toEqual([{ attemptId: ATTEMPT, publicationId: PUB, currentIndex: 1,
        answers: [{ questionNo: 1, selected: [2] }, { questionNo: 2, selected: [1, 2] }] }])
      expect(await screen.findByTestId('result-survey')).toHaveAttribute('data-complete', 'true')
      expect(screen.queryByTestId('result-score')).toBeNull()
      expect(screen.getByTestId('result-reward')).toHaveAttribute('data-status', 'PAID')
      const questions = screen.getAllByTestId('result-question')
      expect(questions.map((q) => q.getAttribute('data-correct'))).toEqual([null, null])
      expect(within(questions[0]).getByTestId('result-mine')).toHaveTextContent('B. Weekly')
      expect(within(questions[1]).getByTestId('result-mine')).toHaveTextContent('A. Tea, B. Coffee')
    })

  it('says a survey cut short by its time earns nothing, read later from the record alone', async () => {
    server({ result: () => json(200, { output: finished({ kind: 'SURVEY', status: 'EXPIRED', score: 1, fullScore: 2,
      passScore: null, passed: false, reward: 0, rewardStatus: 'NONE', deadline: '2026-10-01T00:05:00Z',
      questions: survey().questions, result: [{ no: 1, selected: [1], correct: [], points: 1, earned: 1 },
        { no: 2, selected: [], correct: [], points: 1, earned: 0 }] }) }) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    expect(await screen.findByTestId('result-survey')).toHaveAttribute('data-complete', 'false')
    expect(screen.getByTestId('result-reward')).toHaveTextContent('Not every question was answered')
    expect(screen.queryByTestId('result-score')).toBeNull()
  })
})

describe('a result read later', () => {
  it('shows the questions, the answers chosen and the correct ones from the server, nothing kept in the tab',
    async () => {
      const { posted } = server({ result: () => json(200, { output: finished({ status: 'EXPIRED', reward: 0,
        rewardStatus: 'NONE', deadline: '2026-10-01T00:05:00Z' }) }) })
      window.history.replaceState(null, '', `/result/${ATTEMPT}`)
      render(<App />)
      expect(await screen.findByTestId('result-score')).toHaveTextContent('2 / 5 points · not passed')
      expect(screen.getByTestId('result-automatic')).toBeInTheDocument()
      expect(screen.getByTestId('result-none')).toBeInTheDocument()
      expect(screen.getByTestId('result-score-line')).toHaveTextContent(/^1 right · pass mark 3/)
      expect(await screen.findByTestId('result-name')).toHaveTextContent('Capitals week')
      // Q121c: the questions are on the review page; the texts there come from the server, not from this tab (Q20).
      expect(screen.queryByTestId('result-question')).toBeNull()
      expect(posted('QB_ATTEMPT_RESULT')).toEqual([{ attemptId: ATTEMPT }])
      await userEvent.click(screen.getByTestId('result-review'))
      const questions = await screen.findAllByTestId('review-question')
      expect(questions).toHaveLength(2)
      expect(questions[0]).toHaveTextContent('Capital of France?')
      expect(questions[0]).toHaveTextContent('Paris')
      expect(questions[1]).toHaveTextContent('Tokyo')
      // Texts only: no message key looked up in the wrong namespace shows through.
      expect(rawKeysIn(document.body.textContent ?? '')).toEqual([])
    })

  it('shows the Sponsor\'s explanation under a question once finished, as Markdown (Q119b)', async () => {
    server({ result: () => json(200, { output: finished({ result: SUBMITTED.questions.map((q, i) => ({ ...q,
      explanation: i === 0 ? 'Paris has been the **capital** since 987.' : null })) }) }) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    // Q121c: under the question on the review page, which the result leads to.
    await userEvent.click(await screen.findByTestId('result-review'))
    const questions = await screen.findAllByTestId('review-question')
    const explanation = within(questions[0]).getByTestId('review-explanation')
    expect(explanation.querySelector('strong')).toHaveTextContent('capital')
    expect(within(questions[1]).queryByTestId('review-explanation')).toBeNull()
    await expectAccessible()
  })

  it('waits while the server finishes an attempt whose time ran out', async () => {
    server({ result: () => json(200, { output: finished({ status: 'IN_PROGRESS', deadline: '2026-10-01T00:05:00Z',
      score: null, fullScore: null, passScore: null, passed: null, reward: null, rewardStatus: null, questions: [],
      result: [] }) }) })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    expect(await screen.findByTestId('result-finishing')).toBeInTheDocument()
  })

  it('sends an attempt still in time back to answering', async () => {
    const deadline = new Date(Date.now() + 120_000).toISOString()
    server({ result: () => json(200, { output: finished({ status: 'IN_PROGRESS', deadline, score: null, questions: [],
      result: [] }) }) })
    storeStart(started({ deadline }))
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe(`/play/${ATTEMPT}`))
  })

  it('falls back to the submission\'s own answer when the server cannot be read right after finishing', async () => {
    server({ result: () => json(503, { title: 'Service unavailable', status: 503 }) })
    storeStart(started())
    storeResult({ ...SUBMITTED, kind: 'QUIZ' } as SubmitOutput)
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    expect(await screen.findByTestId('result-score')).toHaveTextContent('2 / 5 points')
    expect(screen.getByTestId('result-score-line')).toHaveTextContent(/^1 right/)
  })

  it('says when there is no such attempt, whatever this tab kept', async () => {
    server({ result: () => json(404, { title: 'Not found', status: 404 }) })
    storeStart(started())
    storeResult({ ...SUBMITTED, kind: 'QUIZ' } as SubmitOutput)
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    expect(await screen.findByText('This page does not exist.')).toBeInTheDocument()
    expect(screen.queryByTestId('result-score')).toBeNull()
  })
})

describe('the history', () => {
  const row = (over: Record<string, unknown>) => ({ attemptId: ATTEMPT, publicationId: PUB, name: 'Capitals week',
    quizTitle: 'World capitals', cover: null, status: 'SUBMITTED', category: 'PASSED', passed: true, score: 5,
    fullScore: 5, reward: 100, rewardStatus: 'PAID', startedAt: '2026-10-01T01:05:00Z',
    submittedAt: '2026-10-01T01:07:00Z', deadline: '2026-10-01T01:10:00Z', ...over })

  it('lists finished attempts with score and reward, and filters the unfinished ones', async () => {
    const { calls } = server({ history: [row({})] })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    const item = await screen.findByTestId('history-row')
    // Q121d (⑥): the score on the cover, the state in the main colour with the reward paid.
    expect(within(item).getByTestId('history-badge')).toHaveTextContent('5/5')
    expect(within(item).getByTestId('history-state')).toHaveTextContent('Passed · 100 Kudos received')
    expect(within(item).getByTestId('history-state')).toHaveClass('text-primary')
    // The row is one link, to the result.
    expect(within(item).getByTestId('history-open')).toHaveAttribute('href', `/result/${ATTEMPT}`)
    expect(within(item).queryByTestId('history-line')).toBeNull()
    await expectAccessible()
    expect(screen.getByTestId('bottom-bar-history')).toHaveAttribute('aria-current', 'page')
    // Q114 C15: "Finished" is a tab of its own, at its own address.
    expect(screen.queryByRole('radio', { name: 'Finished' })).toBeNull()
    await userEvent.click(screen.getByTestId('page-tab-finished'))
    expect(window.location.pathname).toBe('/history/finished')
    await waitFor(() => expect(calls.some((c) => JSON.stringify(c.body).includes('"values":["PASSED","FAILED","TIMED_OUT"]')))
      .toBe(true))
    // The search opens from the header's button.
    expect(screen.queryByTestId('history-search')).toBeNull()
    await userEvent.click(screen.getByTestId('history-search-open'))
    expect(await screen.findByTestId('history-search')).toHaveFocus()
  })

  it('has the unfinished attempts as a tab of their own (Q113d-1)', async () => {
    const { calls } = server({ history: [row({ sponsorCompany: 'Capitals Inc' })] })
    window.history.replaceState(null, '', '/history/unfinished')
    render(<App />)
    const item = await screen.findByTestId('history-row')
    expect(within(item).getByTestId('history-meta')).toHaveTextContent(/^Capitals Inc · /)
    expect(screen.getByTestId('page-tab-unfinished')).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByTestId('history-show')).toBeNull()
    expect(calls.some((c) => JSON.stringify(c.body).includes('"values":["IN_PROGRESS"]'))).toBe(true)
    await expectAccessible()
  })

  it('shows a prize to collect as a line under its row, leading to the result (⑥)', async () => {
    server({ history: [row({ rewardStatus: 'REDEEM', rewardMethod: 'OFFLINE_REDEEM', redeemStatus: 'DUE',
      redeemDescription: 'A bowl of noodles', redeemExpiresAt: (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 3, 12).toISOString() })() })] })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    const line = await screen.findByTestId('history-line')
    expect(line).toHaveAttribute('href', `/result/${ATTEMPT}`)
    expect(within(line).getByTestId('history-line-text')).toHaveTextContent('A bowl of noodles · worth 100 Kudos · 3 days left')
    expect(within(line).getByTestId('history-action')).toHaveTextContent('Collect')
    // In the reward's colour, the pill near-black.
    expect(line).toHaveClass('text-qb-reward-foreground')
    expect(within(line).getByTestId('history-action')).toHaveClass('bg-foreground', 'h-8', 'rounded-full')
    expect(screen.getByTestId('history-state')).toHaveTextContent(/^Passed$/)
    await expectAccessible()
  })

  it('shows the cover on the left, and the Sponsor\'s round picture where the publication has none (⑥, ⑦c 7 as amended 12-19)', async () => {
    server({ history: [row({ cover: 'cover-1' }), row({ attemptId: 'other', cover: null })] })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    const [first, second] = await screen.findAllByTestId('history-row')
    const withCover = within(first).getByTestId('history-cover')
    expect(within(withCover).queryByTestId('cover-blank')).toBeNull()
    // ⑦c 7 (12-19): a list's small thumbnail without a cover is the Sponsor's round picture, no block, no drawing.
    const without = within(second).getByTestId('history-cover')
    expect(within(without).queryByTestId('cover-blank')).toBeNull()
    expect(within(without).getByTestId('thumb-blank')).toBeInTheDocument()
    expect(within(without).getByTestId('sponsor-initial')).toHaveClass('rounded-full', 'size-14')
    expect(without.querySelector('svg')).toBeNull()
    // The cover comes first in the row, before the name.
    const open = within(first).getByTestId('history-open')
    expect(open.firstElementChild).toBe(within(first).getByTestId('history-cover'))
  })

  it('says a prize already collected in the state line, with no line under it (⑥)', async () => {
    server({ history: [row({ rewardStatus: 'REDEEM', rewardMethod: 'OFFLINE_REDEEM', redeemStatus: 'REDEEMED' })] })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    expect(await screen.findByTestId('history-state')).toHaveTextContent('Passed · prize received')
    expect(screen.queryByTestId('history-line')).toBeNull()
    await expectAccessible()
  })

  it('says where a cash reward stands (Q22)', async () => {
    server({ history: [row({ rewardStatus: 'CASH', rewardMethod: 'SPONSOR_CASH', cashRewardId: 'c1',
      cashStatus: 'MARKED_PAID', cashCode: 'C-ABCD1234' })] })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    expect(await screen.findByTestId('history-line-text')).toHaveTextContent('Cash reward · worth 100 Kudos · code C-ABCD1234')
    expect(screen.getByTestId('history-action')).toHaveTextContent('Confirm receipt')
  })

  it('continues an attempt in progress where it was left', async () => {
    const deadline = new Date(Date.now() + 120_000).toISOString()
    const { posted } = server({ history: [row({ status: 'IN_PROGRESS', category: 'IN_PROGRESS', passed: null,
      score: null, reward: null, rewardStatus: null, submittedAt: null, deadline })],
    start: () => json(200, { output: started({ resumed: true, currentIndex: 1 }) }) })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    const button = await screen.findByTestId('history-line')
    // Q121d (⑥): the line under the row continues answering; the row itself leads to the start page (Q5).
    expect(button).toHaveAccessibleName('Continue: Capitals week')
    expect(screen.getByTestId('history-state')).toHaveTextContent('In progress · 2 min left')
    expect(screen.getByTestId('history-open')).toHaveAttribute('href', `/p/${PUB}`)
    await act(async () => userEvent.click(button))
    await waitFor(() => expect(window.location.pathname).toBe(`/play/${ATTEMPT}`))
    expect(await screen.findByTestId('play-progress')).toHaveTextContent('Question 2 of 2')
    // The play page took the started attempt as handed over: one start only.
    expect(posted('QB_ATTEMPT_START')).toHaveLength(1)
  })

  it('says a busy quiz is busy when continuing, and stops trying once the user leaves', async () => {
    const deadline = new Date(Date.now() + 120_000).toISOString()
    const { posted } = server({ history: [row({ status: 'IN_PROGRESS', category: 'IN_PROGRESS', passed: null,
      score: null, reward: null, rewardStatus: null, submittedAt: null, deadline })],
    start: () => json(503, { status: 503, title: 'Busy', reason: 'QUEUE_FULL', retryAfter: 1,
      violations: [{ field: null, ruleCode: 'PROCESS_BUSY', message: 'Busy' }] }) })
    window.history.replaceState(null, '', '/history')
    render(<App />)
    await act(async () => userEvent.click(await screen.findByTestId('history-line')))
    expect(await screen.findByTestId('history-continue-busy')).toHaveTextContent('Many people are answering')
    // Away to the home page: no more tries, and no late start takes the user back to the quiz.
    await userEvent.click(screen.getByTestId('bottom-bar-home'))
    await waitFor(() => expect(window.location.pathname).toBe('/'))
    const tries = posted('QB_ATTEMPT_START').length
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2_600))
    })
    expect(posted('QB_ATTEMPT_START')).toHaveLength(tries)
    expect(window.location.pathname).toBe('/')
  })
})

describe('single and multiple choice in a scored quiz', () => {
  it('shows a question with one correct option as a single choice with radio buttons, one with several as check boxes',
    async () => {
      const questions = started().questions
      const { posted } = server({ start: () => json(200, { output: started({ questions: [
        { ...questions[0], selection: 'SINGLE' }, { ...questions[1], selection: 'MULTIPLE' }] }) }) })
      window.history.replaceState(null, '', `/p/${PUB}`)
      render(<App />)
      await userEvent.click(await screen.findByTestId('detail-start'))

      // The server says which (D-Q5-2): one correct option is a single choice, and only one option holds.
      expect(await screen.findByTestId('play-choice')).toHaveAttribute('data-choice', 'single')
      expect(screen.getByTestId('play-choice')).toHaveTextContent('Single choice')
      // Q114 D9: the kind as a label; "multiple" (below) the stronger one.
      // Board ⑧: one line above the question, the kind, the points and what to choose (no label pill).
      expect(screen.getByTestId('play-choice')).toHaveTextContent(/^Single choice · \d+ points · Choose the correct option$/)
      expect(screen.queryByRole('checkbox')).toBeNull()
      await userEvent.click(screen.getByRole('radio', { name: /Paris/ }))
      await userEvent.click(screen.getByRole('radio', { name: /Lyon/ }))
      expect(screen.getByRole('radio', { name: /Lyon/ })).toBeChecked()
      expect(screen.getByRole('radio', { name: /Paris/ })).not.toBeChecked()
      await waitFor(() => expect(posted('QB_ATTEMPT_SAVE').at(-1)).toEqual(
        { attemptId: ATTEMPT, currentIndex: null, answers: [{ questionNo: 1, selected: [2] }] }), { timeout: 3000 })

      await userEvent.click(screen.getByTestId('play-next'))
      expect(screen.getByTestId('play-choice')).toHaveAttribute('data-choice', 'multiple')
      expect(screen.getByTestId('play-choice')).toHaveTextContent('Multiple choice')
      expect(screen.getByTestId('play-choice')).toHaveTextContent(/^Multiple choice · \d+ points · Choose every correct option$/)
      expect(screen.queryByRole('radio')).toBeNull()
      expect(screen.getAllByRole('checkbox')).toHaveLength(2)
    })
})

describe("the Sponsor's products (Q60b)", () => {
  const products = [
    { questionNo: 0, seq: 0, productId: 'p1', name: 'Rye loaf', description: null, image: null, price: '1200',
      currency: 'JPY', shopUrl: 'https://shop.example/rye' },
    { questionNo: 2, seq: 0, productId: 'p2', name: 'Butter', description: null, image: null, price: '300',
      currency: 'JPY', shopUrl: 'https://shop.example/butter' },
  ]

  it("shows no products on the result any more (removed by Q121c, decision 4)", async () => {
    server({ publicationProducts: products })
    window.history.replaceState(null, '', `/result/${ATTEMPT}`)
    render(<App />)
    expect(await screen.findByTestId('result-score')).toBeInTheDocument()
    expect(screen.queryByTestId('result-product-item')).toBeNull()
  })

  it("shows the quiz's products on its page", async () => {
    server({ publicationProducts: products })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const items = await screen.findAllByTestId('publication-products-item')
    expect(items).toHaveLength(1)
    expect(items[0]).toHaveTextContent('Rye loaf')
    expect(within(items[0]).getByTestId('publication-products-shop')).toHaveAttribute('href', 'https://shop.example/rye')
    // 2026-11-29 (the requester): "Related products"; the whole row is the link (an arrow at its end), no line
    // "View in the shop" of its own.
    expect(screen.getByRole('heading', { name: 'Related products' })).toBeInTheDocument()
    expect(within(items[0]).getByTestId('publication-products-shop')).toHaveTextContent('Rye loaf')
    // Q121b (board ②): a compact row, the price under the name.
    expect(screen.getByTestId('publication-products-list')).toHaveAttribute('data-compact', 'true')
    expect(within(items[0]).getByTestId('publication-products-price')).toBeInTheDocument()
    expect(items[0]).not.toHaveTextContent('View in the shop')
    await expectAccessible()
  })

  it("shows the products' pictures at 72 px on the quiz's page (Q121b, board ②)", async () => {
    server({ publicationProducts: [{ ...products[0], image: 'file-rye' }] })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const item = await screen.findByTestId('publication-products-item')
    await waitFor(() => expect(item.querySelector('.size-\\[72px\\]')).not.toBeNull())
  })
})

describe('how much of the video was played, recorded only (Q75; Q121b: nothing waits for it)', () => {
  const PLAYER = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
  const WATCH = JSON.stringify([{ no: 1, kind: 'VIDEO_LINK', title: 'Watch first', description: null, body: null,
    url: 'https://youtu.be/dQw4w9WgXcQ', pdf: null, audio: null, images: [], watchToAnswer: true, durationSec: 100 }])
  const required = () => json(200, { items: [publication({ watchRequired: true, videoDurationSec: 100, materials: WATCH })],
    offset: 0, limit: 1 })

  /** The player says something: a message from the stage's frame, as YouTube's player posts it. */
  function hear(frame: HTMLIFrameElement, data: unknown) {
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow, data: JSON.stringify(data) }))
    })
  }

  afterEach(() => forgetPlayback())

  it('lets the start through at once and reports the watching (D-Q75-4; Q121b)', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    const { posted } = server({ publicationPage: required })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const frame = await screen.findByTitle('Watch first') as HTMLIFrameElement
    const start = await screen.findByTestId('detail-start')
    expect(start).toBeEnabled()
    expect(screen.queryByTestId('detail-watch')).toBeNull()
    expect(start).toHaveTextContent('Start the challenge')
    // Sixty seconds of the video over sixty seconds: counted, not yet enough.
    hear(frame, { event: 'infoDelivery', info: { playerState: 1, currentTime: 0, duration: 100 } })
    now.mockReturnValue(1_060_000)
    hear(frame, { event: 'infoDelivery', info: { currentTime: 60 } })
    // A jump back is not watching: counting goes on from there.
    now.mockReturnValue(1_061_000)
    hear(frame, { event: 'infoDelivery', info: { currentTime: 20 } })
    // Thirty more seconds at pace: nine tenths, enough.
    now.mockReturnValue(1_091_000)
    hear(frame, { event: 'infoDelivery', info: { currentTime: 50 } })
    // (No axe here: it cannot look into the player's frame in jsdom; the start page is checked without one above.)
    await userEvent.click(start)
    await waitFor(() => expect(posted('QB_ATTEMPT_START')).toHaveLength(1))
    expect(posted('QB_ATTEMPT_START')[0]).toMatchObject({ publicationId: PUB,
      playback: { status: 'REPORTED', watchedSec: 90, ended: false, reportedDurationSec: 100 } })
  })

  it('takes the end of the video, whatever was watched', async () => {
    const { posted } = server({ publicationPage: required })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const frame = await screen.findByTitle('Watch first') as HTMLIFrameElement
    expect(await screen.findByTestId('detail-start')).toBeEnabled()
    hear(frame, { event: 'onStateChange', info: 0 })
    await userEvent.click(screen.getByTestId('detail-start'))
    await waitFor(() => expect(posted('QB_ATTEMPT_START')).toHaveLength(1))
    expect(posted('QB_ATTEMPT_START')[0]).toMatchObject({ playback: { status: 'REPORTED', watchedSec: 0, ended: true } })
  })

  it("does not count the home card's muted playback; the start page's counts (D-Q75-3)", async () => {
    const io = intersections()
    const now = vi.spyOn(Date, 'now').mockReturnValue(2_000_000)
    const { posted } = server({ feed: [{ ...CARD, video: PLAYER, watchRequired: true, videoDurationSec: 100 }],
      publicationPage: required })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    // The card does not say the video must be watched (no line about it on the home).
    expect(within(card).queryByTestId('feed-card-watch')).toBeNull()
    io.fire(card, true, MIDDLE)
    const frame = await screen.findByTitle('Video: Capitals week') as HTMLIFrameElement
    // And still does while it plays (the player takes the picture's place).
    expect(card).toHaveAttribute('data-playing', 'true')
    expect(within(card).queryByTestId('feed-card-watch')).toBeNull()
    hear(frame, { event: 'infoDelivery', info: { playerState: 1, currentTime: 0, muted: true } })
    now.mockReturnValue(2_050_000)
    hear(frame, { event: 'infoDelivery', info: { currentTime: 50 } })
    // The tap opens the start page with the same player; what played muted on the card did not count.
    await userEvent.click(screen.getByTestId('video-open'))
    // Q113c: the tap opens the video mode; its "Details" goes on to the start page, the player with it.
    await detailsFromVideoMode()
    await waitFor(() => expect(window.location.pathname).toBe(`/p/${PUB}`))
    expect(await screen.findByTestId('detail-start')).toBeEnabled()
    // From here it counts: fifty more seconds, then forty, make ninety.
    now.mockReturnValue(2_051_000)
    hear(frame, { event: 'infoDelivery', info: { currentTime: 51 } })
    now.mockReturnValue(2_141_000)
    hear(frame, { event: 'infoDelivery', info: { currentTime: 141 } })
    await userEvent.click(screen.getByTestId('detail-start'))
    await waitFor(() => expect(posted('QB_ATTEMPT_START')).toHaveLength(1))
    const sent = posted('QB_ATTEMPT_START')[0] as { playback: { status: string; watchedSec: number } }
    expect(sent.playback.status).toBe('REPORTED')
    expect(sent.playback.watchedSec).toBeGreaterThanOrEqual(90)
    // The fifty seconds played muted on the card are not in it.
    expect(sent.playback.watchedSec).toBeLessThan(100)
  })

  it('asks nothing of a publication whose video is not the one to watch, nor of an attempt in progress', async () => {
    const { posted } = server({ publicationPage: () => json(200, { items: [publication({ watchRequired: false,
      videoDurationSec: null })], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const start = await screen.findByTestId('detail-start')
    expect(start).toBeEnabled()
    await userEvent.click(start)
    await waitFor(() => expect(posted('QB_ATTEMPT_START')).toHaveLength(1))
    expect(posted('QB_ATTEMPT_START')[0]).not.toHaveProperty('playback')
  })
})

describe('a video file on any https address (F-S15)', () => {
  const FILE = 'https://videos.staging.quizbuks.com/quizbuks-demo-30s.mp4'
  const WATCH_FILE = JSON.stringify([{ no: 1, kind: 'VIDEO_LINK', title: 'Watch first', description: null, body: null,
    url: FILE, pdf: null, audio: null, images: [], watchToAnswer: true, durationSec: 30 }])
  const required = () => json(200, { items: [publication({ watchRequired: true, videoDurationSec: 30,
    materials: WATCH_FILE })], offset: 0, limit: 1 })

  /** The stage's `<video>` says something, as a browser's media element does. */
  function media(video: HTMLVideoElement, type: string, values: Partial<Record<'currentTime' | 'duration' | 'paused'
    | 'muted' | 'volume', number | boolean>> = {}) {
    for (const [name, value] of Object.entries(values)) Object.defineProperty(video, name, { value, configurable: true })
    act(() => {
      video.dispatchEvent(new Event(type))
    })
  }

  /** axe waits for media to have loaded (its media preload): jsdom loads none, so the element says it has. */
  function loaded() {
    document.querySelectorAll('video').forEach((video) => Object.defineProperty(video, 'readyState',
      { value: 4, configurable: true }))
  }

  beforeEach(() => resetVideoFailures())
  afterEach(() => forgetPlayback())

  it('plays a video file on the home card muted and by itself, in the app\'s one player', async () => {
    const io = intersections()
    server({ feed: [{ ...CARD, video: FILE, watchRequired: true, videoDurationSec: 30 }] })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    expect(card).toHaveAttribute('data-video')
    io.fire(card, true, MIDDLE)
    const video = await screen.findByTestId('video-stage-file') as HTMLVideoElement
    expect(video).toHaveAttribute('src', FILE)
    expect(video.muted).toBe(true)
    expect(video.autoplay).toBe(true)
    expect(video).toHaveAttribute('playsinline')
    // It fills the card's box as the cover under it does: no band of the cover beside the video (2026-11-28).
    expect(video).toHaveClass('object-cover')
    expect(within(card).getByTestId('video-slot')).toHaveAttribute('data-fit', 'fill')
    // On a card nothing in the player is for touching: no controls, a tap opens the start page.
    expect(video.controls).toBe(false)
    expect(screen.getByTestId('video-open')).toBeInTheDocument()
    expect(document.querySelector('iframe')).toBeNull()
    loaded()
    await expectAccessible()
  })

  it('starts nothing by itself for a viewer who asked for less motion', async () => {
    const io = intersections()
    const query = vi.spyOn(window, 'matchMedia').mockImplementation((text) => ({ matches: text.includes('reduce'),
      media: text, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(),
      removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as MediaQueryList)
    try {
      server({ feed: [{ ...CARD, video: FILE }] })
      render(<App />)
      const card = await screen.findByTestId('feed-card')
      io.fire(card, true, MIDDLE)
      // No player, and no video element at all: a file's place shows the sponsor's cover (here the placeholder), not
      // a `<video>` kept for its first frame (2026-11-28: an iPhone did not paint those, and they kept the playing one
      // from showing).
      expect(document.querySelector('video')).toBeNull()
      // No cover either: the place's own ground, no illustration (2026-11-30).
      expect(within(card).getByTestId('feed-card-picture')).toBeInTheDocument()
      expect(within(card).queryByTestId('feed-card-placeholder')).toBeNull()
    } finally {
      query.mockRestore()
    }
  })

  it('counts the watching of a video file on the start page and reports it at the start (Q75)', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    const { posted } = server({ publicationPage: required })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const video = await screen.findByTestId('video-stage-file') as HTMLVideoElement
    // 2026-11-29: no control bar on the start page; a tap on the video pauses it and plays it on, as in the video mode.
    expect(video.controls).toBe(false)
    const pause = vi.spyOn(video, 'pause').mockImplementation(() => {})
    const play = vi.spyOn(video, 'play').mockResolvedValue(undefined)
    const toggle = screen.getByTestId('video-page-toggle')
    expect(toggle).toHaveAccessibleName('Pause')
    await userEvent.click(toggle)
    expect(pause).toHaveBeenCalled()
    expect(toggle).toHaveAccessibleName('Play')
    await userEvent.click(toggle)
    expect(play).toHaveBeenCalled()
    expect(toggle).toHaveAccessibleName('Pause')
    const start = await screen.findByTestId('detail-start')
    expect(start).toBeEnabled()
    media(video, 'durationchange', { duration: 30 })
    media(video, 'play', { paused: false })
    media(video, 'timeupdate', { currentTime: 0, paused: false })
    now.mockReturnValue(1_028_000)
    media(video, 'timeupdate', { currentTime: 28 })
    await userEvent.click(start)
    await waitFor(() => expect(posted('QB_ATTEMPT_START')).toHaveLength(1))
    expect(posted('QB_ATTEMPT_START')[0]).toMatchObject({ publicationId: PUB,
      playback: { status: 'REPORTED', watchedSec: 28, ended: false, reportedDurationSec: 30 } })
  })

  it('turns the sound of a video file on within the tap that opens the start page (Q65)', async () => {
    const io = intersections()
    server({ feed: [{ ...CARD, video: FILE }], publicationPage: required })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    io.fire(card, true, MIDDLE)
    const video = await screen.findByTestId('video-stage-file') as HTMLVideoElement
    const play = vi.spyOn(video, 'play').mockResolvedValue(undefined)
    await userEvent.click(screen.getByTestId('video-open'))
    // Q113c: the tap opens the video mode; its "Details" goes on to the start page, the player with it.
    await detailsFromVideoMode()
    await waitFor(() => expect(window.location.pathname).toBe(`/p/${PUB}`))
    expect(video.muted).toBe(false)
    expect(play).toHaveBeenCalled()
    // The start page takes the same player over.
    await waitFor(() => expect(screen.getByTestId('video-slot')).toHaveAttribute('data-mode', 'page'))
    expect(screen.getByTestId('video-stage-file')).toBe(video)
  })

  it('gives the staged video file a full-screen key on the start page, not on a card (F-S16)', async () => {
    const request = vi.fn(() => Promise.resolve())
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true })
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { configurable: true, value: request })
    try {
      const io = intersections()
      server({ feed: [{ ...CARD, video: FILE }], publicationPage: required })
      render(<App />)
      const card = await screen.findByTestId('feed-card')
      io.fire(card, true, MIDDLE)
      await screen.findByTestId('video-stage-file')
      // On a card the whole of the player opens the start page: no key in it.
      expect(screen.queryByTestId('video-fullscreen')).toBeNull()
      await userEvent.click(screen.getByTestId('video-open'))
      // Q113c: the tap opens the video mode; its "Details" goes on to the start page, the player with it.
      await detailsFromVideoMode()
      await waitFor(() => expect(screen.getByTestId('video-slot')).toHaveAttribute('data-mode', 'page'))
      const key = await screen.findByTestId('video-fullscreen')
      expect(key).toHaveAccessibleName('Full screen')
      await userEvent.click(key)
      expect(request).toHaveBeenCalledTimes(1)
      // The stage itself goes full screen: the video, and the key with it.
      expect((request.mock.contexts as HTMLElement[])[0]).toBe(screen.getByTestId('video-stage'))
    } finally {
      delete (document as { fullscreenEnabled?: boolean }).fullscreenEnabled
      delete (HTMLElement.prototype as { requestFullscreen?: unknown }).requestFullscreen
    }
  })

  it('shows the cover and a link to the file when a video file does not play', async () => {
    const io = intersections()
    server({ feed: [{ ...CARD, video: FILE }], publicationPage: required })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    io.fire(card, true, MIDDLE)
    const video = await screen.findByTestId('video-stage-file') as HTMLVideoElement
    // The browser cannot play the file (`MEDIA_ERR_SRC_NOT_SUPPORTED`).
    Object.defineProperty(video, 'error', { value: { code: 4 }, configurable: true })
    media(video, 'error')
    await waitFor(() => expect(card).not.toHaveAttribute('data-video'))
    expect(screen.queryByTestId('video-stage-file')).toBeNull()
    // No link to the file on the card (the start page keeps the file among the materials).
    expect(within(card).queryByTestId('feed-card-open-video')).toBeNull()
    await expectAccessible()
    // The start page leads with the cover (none here: no picture, 2026-11-30); the file is among the materials.
    await userEvent.click(within(card).getByTestId('feed-card-link'))
    await screen.findByTestId('detail-name')
    expect(screen.queryByTestId('detail-hero')).toBeNull()
    expect(within(screen.getByTestId('materials')).getAllByTestId('material').length).toBeGreaterThan(0)
  })
})

describe('every place reads the video\'s own orientation (2026-12-24)', () => {
  // An upright file whose card says across (the official quizzes' files before the editor read their shape).
  const UPRIGHT = 'https://videos.quizbuks.com/quizbuks/upright.mp4'
  const ACROSS = 'https://videos.quizbuks.com/quizbuks/across.mp4'

  /** The probe's `<video>` answers as files of these sizes would (jsdom loads no media). */
  function filesAre(sizes: Record<string, [number, number]>) {
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(function (this: HTMLMediaElement) {
      const size = sizes[this.getAttribute('src') ?? '']
      queueMicrotask(() => {
        if (!size) {
          this.dispatchEvent(new Event('error'))
          return
        }
        Object.defineProperty(this, 'videoWidth', { value: size[0], configurable: true })
        Object.defineProperty(this, 'videoHeight', { value: size[1], configurable: true })
        this.dispatchEvent(new Event('loadedmetadata'))
      })
    })
  }

  beforeEach(() => resetVideoFailures())
  afterEach(() => {
    vi.restoreAllMocks()
    forgetPlayback()
  })

  it('draws the home\'s first posts in their files\' own shapes from the first paint', async () => {
    filesAre({ [UPRIGHT]: [1080, 1920], [ACROSS]: [1920, 1080] })
    server({ feed: [{ ...CARD, publicationId: 'pub-up', video: UPRIGHT, videoVertical: false },
      { ...CARD, publicationId: 'pub-across', video: ACROSS, videoVertical: false }] })
    render(<App />)
    const [upright, across] = await screen.findAllByTestId('feed-card')
    expect(within(upright).getByTestId('feed-card-picture').firstElementChild).toHaveClass('aspect-[9/16]', 'max-w-[287px]')
    expect(within(across).getByTestId('feed-card-picture').firstElementChild).toHaveClass('aspect-video')
    // The probes are gone before the posts are drawn: no `<video>` beside the home's player.
    expect(document.querySelector('[data-testid="video-shape-probe"]')).toBeNull()
  })

  it('keeps a post\'s box while it is on the screen, whatever the player later says (no jump)', async () => {
    server({ feed: [{ ...CARD, video: UPRIGHT, videoVertical: false }] })
    render(<App />)
    const card = await screen.findByTestId('feed-card')
    const box = within(card).getByTestId('feed-card-picture').firstElementChild!
    expect(box).toHaveClass('aspect-video')
    act(() => noteVideoShape(UPRIGHT, 1080, 1920))
    expect(box).toHaveClass('aspect-video')
  })

  it('waits on the start page for the file\'s shape, then draws an upright file in the board\'s vertical box (Q114 D1, M14)', async () => {
    filesAre({ [UPRIGHT]: [720, 1280] })
    const material = JSON.stringify([{ no: 1, kind: 'VIDEO_LINK', title: 'How to', description: null, body: null,
      url: UPRIGHT, pdf: null, audio: null, images: [], watchToAnswer: true, durationSec: 30 }])
    server({ publicationPage: () => json(200, { items: [publication({ video: UPRIGHT, videoVertical: false,
      watchRequired: true, videoDurationSec: 30, materials: material })], offset: 0, limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const hero = await screen.findByTestId('detail-hero')
    expect(hero).toHaveAttribute('data-vertical', 'true')
    expect(hero).toHaveClass('aspect-[9/16]', 'mx-auto', 'w-[min(100%,calc(70dvh*9/16))]')
    expect(hero).not.toHaveClass('aspect-video')
    // The app's player fills that box (cut at its edges, never letterboxed).
    expect(within(hero).getByTestId('video-slot')).toHaveAttribute('data-fit', 'cover')
  })

  it('draws an across file 16:9 even when its card says upright', async () => {
    noteVideoShape(ACROSS, 1920, 1080)
    server({ publicationPage: () => json(200, { items: [publication({ video: ACROSS, videoVertical: true })], offset: 0,
      limit: 1 }) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const hero = await screen.findByTestId('detail-hero')
    expect(hero).not.toHaveAttribute('data-vertical')
    expect(hero).toHaveClass('aspect-video')
  })

  it('opens an upright file in the video mode filling the screen, though its card says across', async () => {
    noteVideoShape(UPRIGHT, 1080, 1920)
    server({ feed: [{ ...CARD, video: UPRIGHT, videoVertical: false }] })
    window.history.replaceState(null, '', `/?video=${PUB}`)
    render(<App />)
    const viewer = await screen.findByTestId('shorts-viewer')
    expect(within(viewer).getByTestId('shorts-stage')).toHaveAttribute('data-orientation', 'vertical')
    expect(within(viewer).getByTestId('shorts-video-box')).toHaveClass('inset-0')
    expect(within(viewer).getByTestId('shorts-video-box')).not.toHaveClass('aspect-video')
  })

  it('follows in the video mode the shape the stage\'s <video> says as it loads the file', async () => {
    server({ feed: [{ ...CARD, video: UPRIGHT, videoVertical: false }] })
    window.history.replaceState(null, '', `/?video=${PUB}`)
    render(<App />)
    const viewer = await screen.findByTestId('shorts-viewer')
    expect(within(viewer).getByTestId('shorts-stage')).toHaveAttribute('data-orientation', 'landscape')
    const video = await waitFor(() => {
      const element = screen.getByTestId('video-stage').querySelector('video')
      expect(element).not.toBeNull()
      return element!
    })
    Object.defineProperty(video, 'videoWidth', { value: 1080, configurable: true })
    Object.defineProperty(video, 'videoHeight', { value: 1920, configurable: true })
    act(() => {
      video.dispatchEvent(new Event('loadedmetadata'))
    })
    expect(within(viewer).getByTestId('shorts-stage')).toHaveAttribute('data-orientation', 'vertical')
  })
})

describe("the start page as board ② draws it (Q121b)", () => {
  const PRODUCTS = [{ questionNo: 0, seq: 0, productId: 'p1', name: 'Rye loaf', description: null, image: null,
    price: '1200', currency: 'JPY', shopUrl: 'https://shop.example/rye' }]
  const open = async (search = '', over: Record<string, unknown> = {}, extra: Partial<Options> = {}) => {
    const api = server({ publicationPage: () => json(200, { items: [publication({ sponsorHandle: 'capitals',
      referral: JSON.stringify({ reward: 300, quota: 20, maxPerFriend: 1, days: 30, enabled: true }), ...over })],
    offset: 0, limit: 1 }), publicationProducts: PRODUCTS, ...extra })
    window.history.replaceState(null, '', `/p/${PUB}${search}`)
    render(<App />)
    await screen.findByTestId('detail-name')
    return api
  }

  it('has no tabs: one page, whatever the address asked for', async () => {
    for (const search of ['', '?tab=rules', '?tab=materials', '?tab=reward']) {
      await open(search)
      expect(screen.queryByTestId('detail-tabs')).toBeNull()
      expect(screen.queryByRole('tablist')).toBeNull()
      expect(screen.getByTestId('detail-rules-section')).toBeInTheDocument()
      cleanup()
      vi.restoreAllMocks()
    }
  })

  it('shows the parts in the board\'s order, the start in the flow after the rules, no bar at the foot', async () => {
    await open()
    await screen.findAllByTestId('publication-products-item')
    const order = ['detail-author-row', 'detail-name', 'detail-intro', 'detail-time', 'detail-outcome',
      'detail-rules-section', 'detail-action']
    const nodes = order.map((id) => screen.getByTestId(id))
    for (let i = 1; i < nodes.length; i++) {
      expect(nodes[i - 1].compareDocumentPosition(nodes[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    expect(within(screen.getByTestId('detail-action')).getByTestId('detail-start')).toHaveTextContent('Start the challenge')
    expect(screen.queryByTestId('detail-start-bar')).toBeNull()
    // No header of the frame's: the page has its own row at the top; ⑦e2 (decision 2): ← first in the Sponsor's row,
    // before the picture, outside the link to the Sponsor's page.
    expect(screen.queryByTestId('header-back')).toBeNull()
    const row = screen.getByTestId('detail-author-row')
    const back = within(row).getByTestId('detail-back')
    expect(row.firstElementChild).toBe(back)
    expect(back).toHaveAccessibleName('Back')
    expect(screen.getByTestId('detail-author')).not.toContainElement(back)
    expect(await screen.findByTestId('detail-contest-rules')).toBeInTheDocument()
    expect(await screen.findByTestId('referral-offer')).toBeInTheDocument()
    await expectAccessible()
  })

  it('has the menu ··· with not interested, block the Sponsor and report (board ㉓)', async () => {
    const { posted } = await open('', {}, { extra: (path: string) => path === '/api/processes/QB_BLOCK_ADD/latest'
      ? json(200, { output: { blockId: 'b-1', created: true } }) : undefined })
    await userEvent.click(screen.getByTestId('detail-more'))
    const menu = await screen.findByTestId('detail-menu')
    expect(within(menu).getAllByRole('button').map((b) => b.textContent))
      .toEqual(['Not interested in this quiz', 'Block Capitals Inc', 'Report', 'Cancel'])
    await userEvent.click(within(menu).getByTestId('detail-menu-not-interested'))
    await waitFor(() => expect(posted('QB_BLOCK_ADD')).toEqual([{ publicationId: PUB, kind: 'PUBLICATION' }]))
  })

  it('shows grey placeholders and a start that cannot be pressed while the page loads (board ②b)', async () => {
    server({ publicationPage: () => new Promise<Response>(() => {}) })
    window.history.replaceState(null, '', `/p/${PUB}`)
    render(<App />)
    const loading = await screen.findByTestId('detail-loading')
    expect(within(loading).queryByRole('progressbar')).toBeNull()
    const start = await screen.findByTestId('detail-loading-start')
    expect(start).toBeDisabled()
    expect(screen.queryByTestId('detail-start')).toBeNull()
    // P6: the board's shapes: a 22 px title bar, two 40 px rules with 8 px corners, the start grey with white words.
    expect(screen.getByTestId('detail-loading-title')).toHaveClass('h-[22px]', 'rounded-[8px]', 'mt-1.5')
    const rules = screen.getAllByTestId('detail-loading-rule')
    expect(rules).toHaveLength(2)
    for (const rule of rules) expect(rule).toHaveClass('h-10', 'rounded-[8px]')
    expect(start).toHaveClass('bg-qb-outline', 'text-background', 'disabled:opacity-100')
    expect(start).toHaveTextContent('Start the challenge')
    // P11: the shapes and the bar 14 px from the sides as ②b (the frame's page is 16).
    expect(screen.getByTestId('detail-loading-shapes')).toHaveClass('-mx-0.5')
    expect(start.parentElement).toHaveClass('px-3.5')
  })
})
