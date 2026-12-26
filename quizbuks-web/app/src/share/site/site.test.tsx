import { configureClient, i18n, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../messages'
import { APP } from '../../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../../qb/messageKeys'
import { siteMessages } from './messages'
import { publicationFilterOf, sitePath, siteTabOf, SITE_TABS } from './paths'
import { emptyTitle, keepRow, PublicationsTab, stateText, type SiteRow } from './PublicationsTab'
import { eventWhen, RecordTab } from './RecordTab'
import { AboutTab } from './AboutTab'
import { ShopTab } from './ShopTab'
import type { PublicSponsorPage } from '../api'

/*
 * T4: the boards ㉑ ㉑g ㉑b (taker canvas v226), their Chinese words and order, as tests. The boards' "today" is
 * 12月2日 14:00 (docs/quizbuks/prototypes.md); the page's now here is that, on this machine's clock.
 */

/** A time on this machine's clock (the page reads days and hours in the device's time zone). */
const local = (month: number, day: number, hour = 12, minute = 0) => new Date(2026, month - 1, day, hour, minute).toISOString()
const AT = local(12, 2, 14)
const HANDLE = 'yunling'
const COMPANY = '云岭茶舍（样板）'

type Rows = Record<string, unknown>[]

interface Server {
  record?: Record<string, unknown>
  events?: Rows
  eventsTotal?: number
  prizes?: Rows
  criteria?: Rows
  /** The feed's rows by whether answered ones are included. */
  feed?: (includeAnswered: boolean) => { items: Rows; total: number }
  past?: Rows
  replyBucket?: string | null
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function server(options: Server) {
  const asked: { path: string; body: Record<string, unknown> | null }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    asked.push({ path, body })
    const params = (body?.params ?? {}) as Record<string, unknown>
    switch (path) {
      case '/api/client/region':
        return json(200, { country: 'JP', mainlandChina: false })
      case '/api/queries/qb.app.sponsor-record':
        return json(200, { items: [options.record ?? {}], offset: 0, limit: 1 })
      case '/api/queries/qb.app.sponsor-events': {
        const all = options.events ?? []
        return json(200, { items: all.slice(0, Number(body?.limit ?? 5)), offset: 0, limit: body?.limit,
          total: options.eventsTotal ?? all.length })
      }
      case '/api/queries/qb.app.prizes':
        return json(200, { items: options.prizes ?? [], offset: 0, limit: 50 })
      case '/api/queries/qb.app.sponsor-criteria':
        return json(200, { items: options.criteria ?? [], offset: 0, limit: 50 })
      case '/api/queries/qb.app.feed': {
        const page = options.feed?.(params.includeAnswered === true) ?? { items: [], total: 0 }
        return json(200, { items: page.items.slice(0, Number(body?.limit ?? 100)), offset: 0, limit: body?.limit,
          total: page.total })
      }
      case '/api/queries/qb.app.sponsor-past-publications': {
        // ㉑b2: the chip 「视频」 asks for the ended videos alone, by the list's filter.
        const kinds = ((body?.filters ?? []) as { field: string; values: string[] }[]).find((f) => f.field === 'kind')?.values
        const all = (options.past ?? []).filter((row) => !kinds || kinds.includes(String(row.kind)))
        return json(200, { items: all, offset: 0, limit: 20, total: all.length })
      }
      case '/api/queries/qb.app.sponsor-reply-time':
        return json(200, { items: [{ replies: options.replyBucket ? 7 : 2, bucket: options.replyBucket ?? null }],
          offset: 0, limit: 1 })
      default:
        return json(404, {})
    }
  })
  return asked
}

function wrap(children: ReactNode) {
  return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}</QueryClientProvider>
}

/** ㉑'s numbers, prize, questions and 往来 as the board writes them. */
const RECORD = { firstAt: local(9, 18), answered: 6, passed: 5, kudos: 580, prizesGot: 3, prizesOpen: 1,
  achievements: 4, conversationId: 'c1' }
const EVENTS: Rows = [
  { kind: 'MESSAGE', ref: 'c1:m9', at: local(12, 1, 18, 42), body: '周末也营业，到店报领奖码就行。' },
  { kind: 'RESULT', ref: 'a1', at: local(12, 2, 14, 5), title: '一片叶子背后的山', passed: true, score: 45,
    fullScore: 50 },
  { kind: 'PRIZE', ref: 'REDEEM:r1', at: local(12, 2, 14, 5), title: '古树普洱试饮装 1 份', amount: 100 },
  { kind: 'ACHIEVEMENT', ref: 'w1', at: local(12, 2, 14, 5), title: '古树茶寻访者' },
  { kind: 'COLLECTED', ref: 'r0', at: local(11, 15), title: '品鉴杯 1 只', amount: 200 },
]
const DUE = { kind: 'REDEEM', prizeId: 'r1', attemptId: 'a1', publicationId: 'p1', publicationName: '一片叶子背后的山',
  sponsorCompany: COMPANY, sponsorHandle: HANDLE, amount: 100, description: null, prizeName: '古树普洱试饮装 1 份',
  status: 'DUE', dueAt: null, expiresAt: local(12, 31) }
const QUESTION = { criterionKey: 'k', answerKind: 'SINGLE', question: '{}', options: '[]', status: 'ACTIVE' }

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
  window.history.replaceState(null, '', '/')
})

describe('the site\'s texts (T4)', () => {
  it('has every text in every language', () => {
    const english = keyPaths(siteMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(siteMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(APP, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(APP, lng), lng).toEqual([])
    }
  })

  it('knows its tabs and addresses, an old tab read as the one that took its place', () => {
    expect(SITE_TABS).toEqual(['record', 'publications', 'contrib', 'system', 'shop', 'about'])
    expect(siteTabOf('', ['record', 'publications'])).toBe('record')
    expect(siteTabOf('?tab=quizzes', ['record', 'publications'])).toBe('publications')
    expect(siteTabOf('?tab=products', ['record', 'shop'])).toBe('shop')
    expect(siteTabOf('?tab=record', ['publications', 'shop'])).toBe('publications')
    expect(sitePath('a b', 'publications', 'new')).toBe('/s/a%20b?tab=publications&filter=new')
    expect(sitePath('ab', 'publications', 'all')).toBe('/s/ab?tab=publications')
    expect(publicationFilterOf('?tab=publications&filter=ended')).toBe('ended')
    expect(publicationFilterOf('?filter=nonsense')).toBe('all')
  })

  it('says when a 往来 was as the board does: 今天, 昨天 18:42, 11月15日', () => {
    const t = i18n.getFixedT('zh', APP)
    expect(eventWhen(local(12, 2, 9), AT, 'zh', t)).toBe('今天')
    expect(eventWhen(local(12, 1, 18, 42), AT, 'zh', t)).toBe('昨天 18:42')
    expect(eventWhen(local(11, 15), AT, 'zh', t)).toBe('11月15日')
  })
})

describe('board ㉑ 学历', () => {
  it('draws the first day, the six numbers, the prize to collect, the questions, the latest 往来 and the rest', async () => {
    server({ record: RECORD, events: EVENTS, eventsTotal: 38, prizes: [DUE], criteria: [QUESTION, QUESTION, QUESTION],
      feed: (answered) => answered ? { items: [], total: 0 } : { items: [{ publicationId: 'x' }], total: 8 } })
    render(wrap(<RecordTab handle={HANDLE} company={COMPANY} country="JP" at={AT} />))
    expect(await screen.findByTestId('site-record-since')).toHaveTextContent('你 9月18日第一次在这里答题')
    const numbers = screen.getByTestId('site-record-numbers')
    expect(within(numbers).getAllByRole('link').map((link) => link.textContent))
      .toEqual(['6答过', '5合格', '580得到学分', '3领到奖品', '1待领奖品', '4成就'])
    expect(screen.getByTestId('site-record-answered')).toHaveAttribute('href', '/history/finished')
    expect(screen.getByTestId('site-record-kudos')).toHaveAttribute('href', '/wallet')
    expect(screen.getByTestId('site-record-prizesOpen')).toHaveAttribute('href', '/history/prizes')
    // The gold card: the prize to collect here, 领取 to the pass.
    const prize = await screen.findByTestId('site-record-prize')
    expect(prize).toHaveTextContent('古树普洱试饮装 1 份 待领取')
    expect(prize).toHaveTextContent('还剩 29 天 · 到店出示领奖码')
    expect(prize).toHaveTextContent('领取')
    expect(prize).toHaveAttribute('href', '/scan/pass/r1')
    // ㉑+: the Sponsor's questions.
    const questions = await screen.findByTestId('sponsor-questions')
    expect(questions).toHaveTextContent('回答 3 个问题')
    expect(questions).toHaveTextContent('只用来决定你能看到它的哪些知识问答')
    // 往来, newest first, each leading to where it is.
    expect(await screen.findByText('往来 · 最近 5 条')).toBeInTheDocument()
    const events = screen.getAllByTestId('site-event')
    expect(events.map((event) => event.textContent?.replace(/\u00a0/g, ' '))).toEqual([
      '云岭茶舍（样板）回复了你：周末也营业，到店报领奖码就行。昨天 18:42',
      '「一片叶子背后的山」合格，45 / 50 分今天',
      '得到奖品 古树普洱试饮装 1 份（值 100 学分）今天',
      '获得成就「古树茶寻访者」今天',
      '在柜台领到 品鉴杯 1 只（值 200 学分）11月15日',
    ])
    expect(events.map((event) => event.getAttribute('href'))).toEqual(['/conversations/c1', '/result/a1',
      '/history/prizes', '/account/certificates', '/history/prizes'])
    expect(screen.getByTestId('site-events-all')).toHaveTextContent('看全部往来 · 38 条')
    const liveNew = await screen.findByTestId('site-record-live-new')
    expect(liveNew).toHaveTextContent('还有 8 个进行中的没答过')
    expect(liveNew).toHaveAttribute('href', '/s/yunling?tab=publications&filter=new')
    await expectAccessible()
  })

  it('opens the rest of the 往来 in place', async () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ kind: 'RESULT', ref: `a${i}`, at: local(11, 20),
      title: `Q${i}`, passed: false, score: 1, fullScore: 5 }))
    const asked = server({ record: RECORD, events: many })
    render(wrap(<RecordTab handle={HANDLE} company={COMPANY} country="JP" at={AT} />))
    expect(await screen.findAllByTestId('site-event')).toHaveLength(5)
    expect(screen.getAllByTestId('site-event')[0]).toHaveTextContent('「Q0」没合格，1 / 5 分')
    await userEvent.click(screen.getByTestId('site-events-all'))
    await waitFor(() => expect(screen.getAllByTestId('site-event')).toHaveLength(7))
    expect(screen.queryByTestId('site-events-all')).toBeNull()
    expect(asked.filter((q) => q.path === '/api/queries/qb.app.sponsor-events').map((q) => q.body?.limit))
      .toEqual([5, 100])
  })

  it('says a long prize name in full in the 往来, never cut in the middle of the sentence (P23)', async () => {
    const long = 'Ancient pu-erh tasting set for two, with cups'
    server({ record: RECORD, events: [{ kind: 'PRIZE', ref: 'REDEEM:r9', at: local(12, 2, 14, 5), title: long, amount: 40 }] })
    render(wrap(<RecordTab handle={HANDLE} company={COMPANY} country="JP" at={AT} />))
    expect(await screen.findByTestId('site-event')).toHaveTextContent(`得到奖品 ${long}（值 40 学分）`)
  })

  it('leaves out the prize card, the questions, the 往来 and the line under them when there are none', async () => {
    server({ record: { ...RECORD, prizesOpen: 0 }, feed: () => ({ items: [], total: 0 }) })
    render(wrap(<RecordTab handle={HANDLE} company={COMPANY} country="JP" at={AT} />))
    expect(await screen.findByTestId('site-record-numbers')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByTestId('site-events-loading')).toBeNull())
    expect(screen.queryByTestId('site-record-prize')).toBeNull()
    expect(screen.queryByTestId('sponsor-questions')).toBeNull()
    expect(screen.queryByTestId('site-events')).toBeNull()
    expect(screen.queryByTestId('site-record-live-new')).toBeNull()
    // Amber only when a prize waits: 待领奖品 0 is plain.
    expect(screen.getByTestId('site-record-prizesOpen').querySelector('.text-warning')).toBeNull()
  })

  it('says 今天 with no space after 你, and colours 待领奖品 amber when one waits', async () => {
    server({ record: { ...RECORD, firstAt: local(12, 2, 9) } })
    render(wrap(<RecordTab handle={HANDLE} company={COMPANY} country="JP" at={AT} />))
    expect(await screen.findByTestId('site-record-since')).toHaveTextContent(/^你今天第一次在这里答题$/)
    expect(screen.getByTestId('site-record-prizesOpen').querySelector('.text-warning')).toHaveTextContent('1')
  })

  it('is grey shapes while read (⑦d), no spinner', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}))
    render(wrap(<RecordTab handle={HANDLE} company={COMPANY} country="JP" at={AT} />))
    const loading = screen.getByTestId('site-record-loading')
    expect(loading).toHaveAttribute('role', 'status')
    await waitFor(() => expect(loading.querySelectorAll('[data-bone]').length).toBeGreaterThan(0))
  })
})

describe('board ㉑g 还没答过', () => {
  it('says the taker has not answered here, and leads to its publications', async () => {
    server({ record: { ...RECORD, firstAt: null, answered: 0, passed: 0 } })
    render(wrap(<RecordTab handle={HANDLE} company={COMPANY} country="JP" at={AT} />))
    const none = await screen.findByTestId('site-record-new')
    expect(within(none).getByRole('heading', { level: 2 })).toHaveTextContent('你还没在这里答过题')
    expect(none).toHaveTextContent('答了云岭茶舍（样板）的知识问答，你在这里的成绩、学分、奖品和成就会记在这里。')
    expect(screen.getByTestId('site-record-new-action')).toHaveTextContent('看它的发布')
    expect(screen.getByTestId('site-record-new-action')).toHaveAttribute('href', '/s/yunling?tab=publications')
    expect(screen.queryByTestId('site-record-numbers')).toBeNull()
    await expectAccessible()
  })
})

const card = (id: string, name: string, extra: Record<string, unknown>) => ({ publicationId: id, name, quizTitle: name,
  kind: 'QUIZ', maxReward: 50, rewardMethod: 'PLATFORM', startAt: local(12, 1, 9), endAt: local(12, 8, 15),
  timeLimitSec: 300, questionCount: 5, fullScore: 50, completions: 0, ...extra })

describe('board ㉑b 发布', () => {
  const LIVE = [
    card('p1', '一片叶子背后的山', { rewardMethod: 'OFFLINE_REDEEM', prizeName: '古树普洱试饮装', maxReward: 100,
      gainNodes: 3, gainAchievement: '古树茶寻访者', endAt: local(12, 2, 20), myAttemptId: 'a1', myPassed: true,
      myStatus: 'SUBMITTED' }),
    card('p2', '饮茶习惯与选茶指南', { gainNodes: 1 }),
    card('p3', '台地茶和古树茶，喝得出来吗', { maxReward: 60, gainNodes: 1, startAt: local(11, 20),
      endAt: local(12, 22, 15) }),
  ]
  const PAST = [
    { publicationId: 'e1', name: '秋茶上市：滇红的三种喝法', kind: 'QUIZ', endAt: local(11, 10), maxReward: 120,
      rewardMethod: 'PLATFORM', gainNodes: 2, gainAchievement: '滇红入门', myPassed: true, answered: true },
  ]

  it('lists the going ones, then the ended, under their month, with the four chips and their numbers', async () => {
    server({ feed: () => ({ items: LIVE, total: LIVE.length }), past: PAST })
    render(wrap(<PublicationsTab handle={HANDLE} country="JP" at={AT} filter="all" />))
    const chips = await screen.findAllByRole('tab')
    expect(chips.map((chip) => chip.textContent)).toEqual(['全部 4', '进行中 3', '视频', '没答过 2', '已结束 1'])
    expect(chips[0]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByTestId('site-publication-month').map((month) => month.textContent)).toEqual(['12月', '11月'])
    const rows = screen.getAllByTestId('site-publication')
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(['/p/p1', '/p/p2', '/p/p3', '/p/e1'])
    expect(rows[0]).toHaveTextContent('古树普洱试饮装 · 值 100 学分')
    expect(within(rows[0]).getByTestId('site-publication-gains')).toHaveTextContent('点亮 3 个技能点 · 成就「古树茶寻访者」')
    expect(within(rows[0]).getByTestId('site-publication-state')).toHaveTextContent('进行中 · 还剩 6 小时 · 你合格')
    expect(rows[1]).toHaveTextContent('最高 50 学分')
    expect(within(rows[1]).getByTestId('site-publication-state')).toHaveTextContent('进行中 · 还剩 6 天')
    expect(within(rows[3]).getByTestId('site-publication-state')).toHaveTextContent('11月10日结束 · 你合格')
    await expectAccessible()
  })

  it('keeps only the going ones never answered under 没答过, and says when a filter has none', async () => {
    server({ feed: () => ({ items: LIVE, total: LIVE.length }), past: [] })
    const { unmount } = render(wrap(<PublicationsTab handle={HANDLE} country="JP" at={AT} filter="new" />))
    await waitFor(() => expect(screen.getAllByTestId('site-publication').map((row) => row.getAttribute('href')))
      .toEqual(['/p/p2', '/p/p3']))
    unmount()
    render(wrap(<PublicationsTab handle={HANDLE} country="JP" at={AT} filter="ended" />))
    expect(await screen.findByTestId('site-publications-empty')).toHaveTextContent(/^还没有已结束的发布$/)
    // ⑦c rule 3, ㉑b: a chip at 0 shows no number.
    expect((await screen.findAllByRole('tab')).map((chip) => chip.textContent)).toEqual(['全部 3', '进行中 3', '视频', '没答过 2', '已结束'])
  })

  it('says by its filter why a list is empty, and draws no 0 on the chips (⑦c rule 3, ㉑b)', async () => {
    const answered = LIVE.map((card, i) => ({ ...card, myAttemptId: `a${i}` }))
    server({ feed: () => ({ items: answered, total: answered.length }), past: PAST })
    const { unmount } = render(wrap(<PublicationsTab handle={HANDLE} country="JP" at={AT} filter="new" />))
    expect(await screen.findByTestId('site-publications-empty')).toHaveTextContent(/^进行中的你都答过了$/)
    expect(screen.getAllByRole('tab').map((chip) => chip.textContent)).toEqual(['全部 4', '进行中 3', '视频', '没答过', '已结束 1'])
    unmount()
    server({ feed: () => ({ items: [], total: 0 }), past: PAST })
    render(wrap(<PublicationsTab handle={HANDLE} country="JP" at={AT} filter="live" />))
    expect(await screen.findByTestId('site-publications-empty')).toHaveTextContent(/^现在没有进行中的发布$/)
    expect(screen.getAllByRole('tab').map((chip) => chip.textContent)).toEqual(['全部 1', '进行中', '视频', '没答过', '已结束 1'])
  })

  it('words the empty list by its filter in every language', () => {
    const counts = { all: 2, live: 1, video: 0, new: 0, ended: 1 }
    const say = (key: string) => key
    expect(emptyTitle('all', { all: 0, live: 0, video: 0, new: 0, ended: 0 }, say)).toBe('site.publications.none')
    expect(emptyTitle('new', counts, say)).toBe('site.publications.noneNew')
    expect(emptyTitle('new', { ...counts, live: 0 }, say)).toBe('site.publications.noneLive')
    expect(emptyTitle('live', { ...counts, live: 0 }, say)).toBe('site.publications.noneLive')
    expect(emptyTitle('ended', { ...counts, ended: 0 }, say)).toBe('site.publications.noneEnded')
    expect(emptyTitle('video', counts, say)).toBe('site.publications.noneVideo')
  })

  describe('with video publications (Q127, board ㉑b2)', () => {
    const VIDEOS = [
      card('v1', '春茶采摘的一天', { kind: 'VIDEO', rewardMethod: 'NONE', maxReward: 0, videoDurationSec: 72,
        startAt: local(12, 1, 10), viewedAt: local(12, 2, 9), video: 'https://www.youtube.com/embed/abc' }),
      card('v2', '古树茶园的雾', { kind: 'VIDEO', rewardMethod: 'NONE', maxReward: 0, videoDurationSec: 125,
        startAt: local(11, 30), video: 'https://www.youtube.com/embed/def' }),
    ]
    const ENDED = [
      { publicationId: 'ev1', name: '秋茶开采', kind: 'VIDEO', endAt: local(11, 30, 12), maxReward: 0,
        rewardMethod: 'NONE', videoDurationSec: 58, viewedAt: local(11, 20), myPassed: false, answered: false },
      { publicationId: 'ev2', name: '茶山的秋天', kind: 'VIDEO', endAt: local(11, 30), maxReward: 0,
        rewardMethod: 'NONE', videoDurationSec: 100, viewedAt: null, myPassed: false, answered: false },
      ...PAST,
    ]
    const feed = () => ({ items: [...LIVE, ...VIDEOS], total: LIVE.length + VIDEOS.length })

    it('lists a video among the quizzes on one grey line: its kind, its length, watched or the day it ended', async () => {
      server({ feed, past: ENDED })
      render(wrap(<PublicationsTab handle={HANDLE} country="JP" at={AT} filter="all" />))
      const chips = await screen.findAllByRole('tab')
      // 进行中 and 没答过 count quizzes alone (㉑b2: 「进行中」不含视频).
      expect(chips.map((chip) => chip.textContent)).toEqual(['全部 8', '进行中 3', '视频 4', '没答过 2', '已结束 3'])
      const videos = screen.getAllByTestId('site-publication').filter((row) => row.dataset.kind === 'VIDEO')
      expect(videos.map((row) => row.getAttribute('href'))).toEqual(['/p/v1', '/p/v2', '/p/ev1', '/p/ev2'])
      expect(videos.map((row) => within(row).getByTestId('site-publication-video').textContent)).toEqual([
        '视频 · 1 分 12 秒 · 看过', '视频 · 2 分 05 秒', '视频 · 58 秒 · 看过', '视频 · 1 分 40 秒 · 11月30日结束'])
      for (const row of videos) {
        // ▶ on the thumbnail; no reward, no gains, no "进行中" of a quiz.
        expect(within(row).getByTestId('site-publication-play')).toBeInTheDocument()
        expect(within(row).queryByTestId('site-publication-state')).toBeNull()
        expect(within(row).queryByTestId('site-publication-gains')).toBeNull()
        expect(row).not.toHaveTextContent(/学分|你合格/)
      }
      await expectAccessible()
    })

    it('keeps the videos alone under 视频, going and ended, and counts the ended ones by the template', async () => {
      const asked = server({ feed, past: ENDED })
      render(wrap(<PublicationsTab handle={HANDLE} country="JP" at={AT} filter="video" />))
      const rows = await screen.findAllByTestId('site-publication')
      expect(rows.map((row) => row.getAttribute('href'))).toEqual(['/p/v1', '/p/v2', '/p/ev1', '/p/ev2'])
      expect(screen.getByTestId('site-filter-video')).toHaveAttribute('aria-selected', 'true')
      const filtered = asked.filter((q) => q.path === '/api/queries/qb.app.sponsor-past-publications'
        && Array.isArray(q.body?.filters))
      expect(filtered[0].body?.filters).toEqual([{ field: 'kind', op: 'in', values: ['VIDEO'] }])
    })

    it('leaves the videos out of 进行中', async () => {
      server({ feed, past: ENDED })
      render(wrap(<PublicationsTab handle={HANDLE} country="JP" at={AT} filter="live" />))
      const rows = await screen.findAllByTestId('site-publication')
      expect(rows.map((row) => row.getAttribute('href'))).toEqual(['/p/p1', '/p/p2', '/p/p3'])
    })

    it('leaves the videos out of 没答过 and says when there is no video', async () => {
      server({ feed: () => ({ items: LIVE, total: LIVE.length }), past: PAST })
      const { unmount } = render(wrap(<PublicationsTab handle={HANDLE} country="JP" at={AT} filter="video" />))
      expect(await screen.findByTestId('site-publications-empty')).toHaveTextContent(/^这里还没有视频$/)
      unmount()
      vi.restoreAllMocks()
      server({ feed, past: [] })
      render(wrap(<PublicationsTab handle={HANDLE} country="JP" at={AT} filter="new" />))
      const rows = await screen.findAllByTestId('site-publication')
      expect(rows.map((row) => row.getAttribute('href'))).toEqual(['/p/p2', '/p/p3'])
    })

    it.each([
      ['ja', '動画 4', '動画 · 1分12秒 · 視聴済み'],
      ['en', 'Video 4', 'Video · 1 min 12 s · Watched'],
    ] as const)('says them in %s', async (language, chip, line) => {
      await i18n.changeLanguage(language)
      try {
        server({ feed, past: ENDED })
        render(wrap(<PublicationsTab handle={HANDLE} country="JP" at={AT} filter="video" />))
        expect(await screen.findByTestId('site-filter-video')).toHaveTextContent(chip)
        expect(screen.getAllByTestId('site-publication-video')[0]).toHaveTextContent(line)
      } finally {
        await i18n.changeLanguage('zh')
      }
    })
  })

  it('asks the feed for this Sponsor only, answered ones included', async () => {
    const asked = server({ feed: () => ({ items: [], total: 0 }), past: [] })
    render(wrap(<PublicationsTab handle={HANDLE} country="JP" at={AT} filter="all" />))
    expect(await screen.findByTestId('site-publications-empty')).toHaveTextContent('这里还没有发布')
    expect(screen.getAllByRole('tab').map((chip) => chip.textContent)).toEqual(['全部', '进行中', '视频', '没答过', '已结束'])
    const feed = asked.find((q) => q.path === '/api/queries/qb.app.feed')
    expect(feed?.body?.params).toMatchObject({ sponsor: HANDLE, includeAnswered: true, at: AT, country: 'JP' })
    const past = asked.find((q) => q.path === '/api/queries/qb.app.sponsor-past-publications')
    expect(past?.body?.params).toMatchObject({ handle: HANDLE, at: AT, language: 'zh' })
  })

  it('filters and says states by pure rules', () => {
    const row: SiteRow = { publicationId: 'x', name: 'x', cover: null, monthOf: AT, live: true, endAt: AT, reward: '',
      gainNodes: null, gainAchievement: null, passed: false, answered: true }
    expect(keepRow(row, 'live')).toBe(true)
    expect(keepRow(row, 'new')).toBe(false)
    expect(keepRow({ ...row, live: false }, 'ended')).toBe(true)
    const t = i18n.getFixedT('zh', APP)
    const tView = i18n.getFixedT('zh', 'qbview')
    expect(stateText({ live: false, endAt: local(10, 20), passed: false }, AT, 'zh', t, tView))
      .toBe('10月20日结束')
  })
})

describe('board ㉑f 介绍 (T4)', () => {
  const PAGE = { handle: HANDLE, company: COMPANY, language: 'zh', displayLanguage: 'zh', story: '做茶十二年。',
    website: 'https://yunling-tea.example.com', verifiedDomain: null } as unknown as PublicSponsorPage

  it('says how soon the Sponsor replies under 发消息, the server having counted enough replies', async () => {
    const asked = server({ record: RECORD, replyBucket: 'DAY' })
    render(wrap(<AboutTab page={PAGE} handle={HANDLE} signedIn at={AT} />))
    const message = await screen.findByTestId('site-about-message')
    await waitFor(() => expect(message).toHaveTextContent('发消息一般一天内回复'))
    // v230: the section is 「联系」, its only row 发消息 (no 门店: no address, hours, photos or official account).
    const contact = screen.getByRole('region', { name: '联系' })
    expect(within(contact).getAllByRole('link')).toEqual([message])
    expect(asked.find((a) => a.path.endsWith('qb.app.sponsor-reply-time'))?.body?.params)
      .toEqual({ handle: HANDLE, at: AT })
    expect(screen.getByTestId('site-about-website')).toHaveTextContent('网店yunling-tea.example.com')
    await expectAccessible(screen.getByTestId('site-about'))
  })

  it('leaves the line out when the server has too few replies to say', async () => {
    server({ record: RECORD, replyBucket: null })
    render(wrap(<AboutTab page={PAGE} handle={HANDLE} signedIn at={AT} />))
    const message = await screen.findByTestId('site-about-message')
    await waitFor(() => expect(message).toHaveTextContent('发消息你和它的对话'))
    expect(message).not.toHaveTextContent('回复')
  })

  it('says the verified company as plain small text after a green shield, not a pill (v228)', async () => {
    server({ record: RECORD, replyBucket: null })
    render(wrap(<AboutTab page={{ ...PAGE, verifiedDomain: 'yunling-tea.com' }} handle={HANDLE} signedIn at={AT} />))
    const line = await screen.findByTestId('site-about-verified')
    expect(line).toHaveTextContent(/^已实名认证 · yunling-tea\.com$/)
    expect(line).toHaveClass('text-muted-foreground', 'text-[13px]')
    expect(line.querySelector('svg')).toHaveClass('text-primary')
    expect(screen.queryByTestId('sponsor-verified')).toBeNull()
    await expectAccessible(screen.getByTestId('site-about'))
  })
})

describe('board ㉑e 商品 (T4)', () => {
  it('says the count after the outward mark, and prices in yen as ¥ (never JP¥)', () => {
    render(wrap(<ShopTab company={COMPANY} products={[{ productId: 'x1', name: '2024 春茶 · 古树普洱饼 357g',
      description: null, image: null, price: 168, currency: 'JPY', shopUrl: 'https://example.com/shop', code: null,
    } as never]} />))
    const count = screen.getByTestId('site-shop-count')
    expect(count.querySelector('svg')).not.toBeNull()
    expect(count).toHaveTextContent(`1 件 · 点了去${COMPANY}的网店购买`)
    expect(screen.getByTestId('site-product')).toHaveTextContent('¥168')
    expect(screen.getByTestId('site-product')).not.toHaveTextContent('JP¥')
  })
})
