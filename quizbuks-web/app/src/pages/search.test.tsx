import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { frameServer } from '../test/frameServer'
import { lengthText } from './SearchResultRow'
import { searchTabOf, searchTabPath } from './SearchPage'
import { fixDay } from '../test/fixedDay'

// The dates these rows show hold on one day, not on the day the tests run (Q123d).
fixDay()

/*
 * Q122a: the board ⑫ Search (artifact 1JTTSLyfTm81D6mgTVG5V1, version 149) and its lines of ⑦c as assertions: the
 * box, the two tabs with their numbers, the rows, and the empty states, in the board's language.
 */

const card = (over: Record<string, unknown>) => ({ publicationId: 'p1', name: '古树普洱的三种冲泡', quizTitle: '普洱入门',
  cover: null, videoDurationSec: 95, maxReward: 100, completions: 12, passes: 12, sponsorName: '李云', sponsorCompany: '云岭茶舍',
  sponsorAvatar: null, sponsorCountry: 'CN', sponsorHandle: 'yunling', startAt: '2026-11-25T00:00:00Z',
  endAt: '2099-01-01T00:00:00Z', timeLimitSec: 300, questionCount: 5, fullScore: 10, ...over })

// The first ends in six and a half hours (under a day: the warning colour), pays a prize, lights three nodes and has a
// video; the second pays Kudos, lights nothing and has a cover the server cannot give (Q122a2: the grey ground) and no
// video (its length is not shown, as on the home).
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
const QUIZZES = [
  card({ endAt: inHours(6.5), rewardMethod: 'OFFLINE_REDEEM', redeemDescription: '古树普洱试饮装。到店出示领奖码。',
    gainNodes: 3, gainAchievement: '普洱入门', video: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ' }),
  card({ publicationId: 'p2', name: '白茶的年份怎么看', videoDurationSec: 724, sponsorCompany: '福鼎白茶坊', cover: 'gone',
    rewardMethod: 'PLATFORM', maxReward: 50, endAt: inHours(24 * 3 + 5.5) }),
]
const SPONSORS = [{ sponsorId: 's1', handle: 'yunling', company: '云岭茶舍', avatar: null, open: 2 }]

const tab = (key: 'quizzes' | 'sponsors') => screen.getByTestId(`search-tab-${key}`)

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(async () => {
  await i18next.changeLanguage('zh')
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})
afterAll(() => i18next.changeLanguage('en'))

describe('the search\'s addresses', () => {
  it('keeps the tab in the address, the quizzes unless it says the Sponsors', () => {
    expect(searchTabOf('?q=tea')).toBe('quizzes')
    expect(searchTabOf('?q=tea&tab=sponsors')).toBe('sponsors')
    expect(searchTabPath('茶', 'quizzes')).toBe('/search?q=%E8%8C%B6')
    expect(searchTabPath('茶', 'sponsors')).toBe('/search?q=%E8%8C%B6&tab=sponsors')
  })

  it('writes a video\'s length as the cover does', () => {
    expect(lengthText(95)).toBe('1:35')
    expect(lengthText(724)).toBe('12:04')
    expect(lengthText(3730)).toBe('1:02:10')
  })
})

describe('the search (⑫)', () => {
  it('shows the quizzes found as rows, both tabs with their numbers, the quizzes first', async () => {
    const { posted } = frameServer({ feed: QUIZZES, sponsorHits: SPONSORS })
    window.history.replaceState(null, '', '/search?q=茶')
    render(<App />)
    const rows = await screen.findAllByTestId('search-row')
    // The tabs: "知识问答 2 / 发起方 1", the quizzes current.
    // ⑫: the number in plain text after the name, no filled circle (board check 2026-12-08).
    expect(tab('quizzes').textContent).toBe('知识问答 2')
    expect(tab('sponsors').textContent).toBe('发起方 1')
    expect(tab('sponsors').querySelector('[data-slot="badge"], .rounded-full')).toBeNull()
    expect(tab('quizzes')).toHaveAttribute('aria-current', 'page')
    expect(tab('sponsors')).toHaveAttribute('href', '/search?q=%E8%8C%B6&tab=sponsors')
    // The rows in the server's order: the video's picture with its length, the title, the Sponsor; each a link to the
    // quiz. A cover that cannot be read leaves the grey ground, never a broken image (Q122a2); no video, no length.
    expect(rows.map((row) => within(row).getByTestId('search-row-title').textContent))
      .toEqual(['古树普洱的三种冲泡', '白茶的年份怎么看'])
    expect(within(rows[0]).getByTestId('video-poster')).toHaveAttribute('src', expect.stringContaining('dQw4w9WgXcQ'))
    expect(within(rows[0]).getByTestId('search-row-length')).toHaveTextContent('1:35')
    expect(within(rows[1]).queryByTestId('search-row-length')).toBeNull()
    await new Promise((settle) => setTimeout(settle, 50))
    expect(within(rows[1]).getByTestId('search-row-cover').querySelector('img')).toBeNull()
    expect(within(rows[1]).getByTestId('search-row-cover')).toHaveClass('bg-muted')
    expect(within(rows[0]).getByTestId('search-row-sponsor')).toHaveTextContent(/^云岭茶舍·\s*还剩 6 小时$/)
    expect(within(rows[0]).getByTestId('feed-card-left')).toHaveAttribute('data-soon', 'true')
    expect(within(rows[1]).getByTestId('search-row-sponsor')).toHaveTextContent(/^福鼎白茶坊·\s*还剩 3 天 5 小时$/)
    expect(within(rows[1]).getByTestId('feed-card-left')).not.toHaveAttribute('data-soon')
    // What passing earns: a prize by its name and what it is worth, the Kudos otherwise.
    expect(within(rows[0]).getByTestId('search-row-reward')).toHaveTextContent('古树普洱试饮装 · 值 100 学分')
    expect(within(rows[1]).getByTestId('search-row-reward')).toHaveTextContent('最高 50 学分')
    // What passing lights; nothing when it lights nothing.
    expect(within(rows[0]).getByTestId('search-row-gains')).toHaveTextContent('点亮 3 个技能点 · 成就「普洱入门」')
    expect(within(rows[0]).getByTestId('search-row-gains').querySelector('svg')).toHaveClass('size-3.5')
    // Q122a3: the line wraps as the board's, never cut with an ellipsis.
    expect(within(rows[0]).getByTestId('search-row-gains-text')).not.toHaveClass('truncate')
    expect(within(rows[0]).getByTestId('search-row-gains-text')).toHaveClass('break-words')
    expect(within(rows[1]).queryByTestId('search-row-gains')).toBeNull()
    expect(rows[0]).toHaveAttribute('href', '/p/p1')
    // The numbers are counted with the first page.
    expect(posted.find((p) => p.path === '/api/queries/qb.app.feed')?.body).toMatchObject({ count: true,
      params: { q: '茶' } })
    // The box: the words, and the ✕ that empties it.
    expect(screen.getByTestId('feed-search')).toHaveValue('茶')
    expect(screen.getByTestId('feed-search-form')).toHaveClass('border-primary', 'border-2', 'bg-background')
    expect(screen.getByTestId('feed-search-erase')).toHaveAccessibleName('清除')
    expect(screen.queryByTestId('feed-search-submit')).toBeNull()
    await expectAccessible()
  })

  it('shows the Sponsors found on their tab, each leading to its page', async () => {
    frameServer({ feed: QUIZZES, sponsorHits: SPONSORS })
    window.history.replaceState(null, '', '/search?q=茶')
    render(<App />)
    await screen.findAllByTestId('search-row')
    await userEvent.click(tab('sponsors'))
    const sponsors = await screen.findAllByTestId('search-sponsor')
    expect(window.location.search).toBe('?q=%E8%8C%B6&tab=sponsors')
    expect(tab('sponsors')).toHaveAttribute('aria-current', 'page')
    expect(sponsors).toHaveLength(1)
    expect(sponsors[0]).toHaveTextContent('云岭茶舍')
    expect(within(sponsors[0]).getByTestId('search-sponsor-open')).toHaveTextContent('2 个知识问答进行中')
    expect(sponsors[0]).toHaveAttribute('href', '/s/yunling')
    await expectAccessible()
  })

  it('finds a Sponsor without a page by its company, whose row searches its quizzes (T3), and has no filters button', async () => {
    const { posted } = frameServer({ feed: QUIZZES, sponsorHits: [
      { sponsorId: 's1', handle: 'yunling', company: '云岭茶舍', avatar: null, open: 2 },
      { sponsorId: 's2', handle: null, company: 'QuizBuks Demo Co', avatar: null, open: 1 }] })
    window.history.replaceState(null, '', '/search?q=Demo&tab=sponsors')
    render(<App />)
    const sponsors = await screen.findAllByTestId('search-sponsor', {}, { timeout: 10_000 })
    expect(sponsors).toHaveLength(2)
    expect(sponsors[1]).toHaveTextContent('QuizBuks Demo Co')
    expect(within(sponsors[1]).getByTestId('search-sponsor-open')).toHaveTextContent('1 个知识问答进行中')
    expect(sponsors[0]).toHaveAttribute('href', '/s/yunling')
    expect(sponsors[1]).toHaveAttribute('data-page', 'false')
    expect(sponsors[1]).toHaveAttribute('href', `/search?q=${encodeURIComponent('QuizBuks Demo Co')}`)
    expect(posted.find((p) => p.path === '/api/queries/qb.app.search-sponsors')?.body).toMatchObject({
      params: { q: 'Demo' } })
    // Board ⑫: the head is the avatar and the box; no 筛选 button.
    expect(screen.queryByTestId('feed-filters-open')).toBeNull()
    await expectAccessible()
  })

  it('says nothing was found of either kind, and to try other words (⑦c)', async () => {
    frameServer({ feed: [], sponsorHits: [] })
    window.history.replaceState(null, '', '/search?q=茶')
    render(<App />)
    const empty = await screen.findByTestId('search-empty')
    expect(within(empty).getByRole('heading')).toHaveTextContent('没有找到“茶”的知识问答或发起方')
    expect(empty).toHaveTextContent('换个说法试试。')
    // No filters: no button.
    expect(screen.queryByTestId('search-clear-filters')).toBeNull()
    // A number of none is not written.
    expect(tab('quizzes')).toHaveTextContent(/^知识问答$/)
    expect(tab('sponsors')).toHaveTextContent(/^发起方$/)
    await expectAccessible()
    // The requester (2026-12-04): as the board, no "显示答过的" under it (the answered ones are searched from ⑥'s head).
    expect(screen.queryByTestId('search-show-answered')).toBeNull()
    expect(screen.queryByText('答过的知识问答不在这里显示。')).toBeNull()
  })

  it('offers to clear the filters when they found nothing, and clearing them searches again (⑦c)', async () => {
    window.localStorage.setItem('qb.feed.method', 'OFFLINE_REDEEM')
    const { posted } = frameServer({ feed: [], sponsorHits: [] })
    window.history.replaceState(null, '', '/search?q=茶')
    render(<App />)
    const clear = await screen.findByTestId('search-clear-filters')
    expect(clear).toHaveTextContent('清除筛选')
    expect(posted.find((p) => p.path === '/api/queries/qb.app.feed')?.body).toMatchObject({
      params: { method: 'OFFLINE_REDEEM' } })
    await userEvent.click(clear)
    expect(window.localStorage.getItem('qb.feed.method')).toBe('ALL')
    await screen.findByTestId('search-empty')
    expect(screen.queryByTestId('search-clear-filters')).toBeNull()
    expect(posted.filter((p) => p.path === '/api/queries/qb.app.feed').at(-1)?.body).toMatchObject({
      params: { method: null } })
    window.localStorage.removeItem('qb.feed.method')
  })

  it('names only the kind of its tab when the other has some (not drawn: decided)', async () => {
    frameServer({ feed: QUIZZES, sponsorHits: [] })
    window.history.replaceState(null, '', '/search?q=茶&tab=sponsors')
    render(<App />)
    const empty = await screen.findByTestId('search-empty')
    expect(within(empty).getByRole('heading')).toHaveTextContent('没有找到“茶”的发起方')
    expect(empty).not.toHaveTextContent('换个说法试试')
    expect(screen.queryByTestId('empty-action-row')).toBeNull()
  })

  it('draws grey rows while the first page comes, no spinner (⑦d)', async () => {
    frameServer({ feed: QUIZZES, sponsorHits: SPONSORS })
    vi.mocked(globalThis.fetch).mockImplementation(((original) => async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input)
      if (url.includes('qb.app.feed')) return new Promise<Response>(() => {})
      return original(input, init)
    })(vi.mocked(globalThis.fetch).getMockImplementation()!))
    window.history.replaceState(null, '', '/search?q=茶')
    render(<App />)
    const loading = await screen.findByTestId('search-loading')
    expect(await within(loading).findAllByTestId('search-row-placeholder')).toHaveLength(4)
    expect(document.querySelector('[data-slot="spinner"]')).toBeNull()
  })
})
