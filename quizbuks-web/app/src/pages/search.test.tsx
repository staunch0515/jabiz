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

/*
 * Q122a: the board ⑫ Search (artifact 1JTTSLyfTm81D6mgTVG5V1, version 149) and its lines of ⑦c as assertions: the
 * box, the two tabs with their numbers, the rows, and the empty states, in the board's language.
 */

const card = (over: Record<string, unknown>) => ({ publicationId: 'p1', name: '古树普洱的三种冲泡', quizTitle: '普洱入门',
  cover: null, videoDurationSec: 95, maxReward: 100, completions: 12, sponsorName: '李云', sponsorCompany: '云岭茶舍',
  sponsorAvatar: null, sponsorCountry: 'CN', sponsorHandle: 'yunling', startAt: '2026-11-25T00:00:00Z',
  endAt: '2099-01-01T00:00:00Z', timeLimitSec: 300, questionCount: 5, fullScore: 10, ...over })

const QUIZZES = [
  card({}),
  card({ publicationId: 'p2', name: '白茶的年份怎么看', videoDurationSec: 724, sponsorCompany: '福鼎白茶坊' }),
]
const SPONSORS = [{ handle: 'yunling', company: '云岭茶舍', avatar: null, open: 2 }]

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
    expect(tab('quizzes')).toHaveTextContent('知识问答2')
    expect(tab('sponsors')).toHaveTextContent('发起方1')
    expect(tab('quizzes')).toHaveAttribute('aria-current', 'page')
    expect(tab('sponsors')).toHaveAttribute('href', '/search?q=%E8%8C%B6&tab=sponsors')
    // The rows in the server's order: the length on the cover, the title, the Sponsor; each a link to the quiz.
    expect(rows.map((row) => within(row).getByTestId('search-row-title').textContent))
      .toEqual(['古树普洱的三种冲泡', '白茶的年份怎么看'])
    expect(within(rows[0]).getByTestId('search-row-length')).toHaveTextContent('1:35')
    expect(within(rows[1]).getByTestId('search-row-length')).toHaveTextContent('12:04')
    expect(within(rows[0]).getByTestId('search-row-sponsor')).toHaveTextContent('云岭茶舍')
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

  it('says nothing was found of either kind, and to try other words (⑦c)', async () => {
    frameServer({ feed: [], sponsorHits: [] })
    window.history.replaceState(null, '', '/search?q=茶')
    render(<App />)
    const empty = await screen.findByTestId('search-empty')
    expect(within(empty).getByRole('heading')).toHaveTextContent('没有找到“茶”的知识问答或发起方')
    expect(empty).toHaveTextContent('换个说法试试')
    // No filters: no button.
    expect(screen.queryByTestId('search-clear-filters')).toBeNull()
    // A number of none is not written.
    expect(tab('quizzes')).toHaveTextContent(/^知识问答$/)
    expect(tab('sponsors')).toHaveTextContent(/^发起方$/)
    await expectAccessible()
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
