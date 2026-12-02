import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { SPONSOR } from '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { placeOf } from '../shell/areas'
import { pageOf } from '../shell/routes'
import { NO_TODO, TODO_COLUMNS, type TodoCounts } from './api'
import { homeMessages } from './messages'
import { prizesBadge, TODO_ORDER, TODO_PATH, todoItems } from './todo'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }

const ALL: TodoCounts = { claimsToConfirm: 2, digitalToSend: 3, fundsShort: 1, rewardsWaiting: 4, invoicesOverdue: 1, feeInvoicesUncovered: 2,
  publicationsInReview: 2, pageInReview: 1, sharedVideosInReview: 1, videoUsesToConfirm: 5, creditsExpiring: 1, exposureLow: 2 }

interface Options {
  status?: string
  counts?: TodoCounts | 'fail'
  unread?: number
  /** Every part of the hub's checklist that is needed, set up. */
  complete?: boolean
  /** F-M9 b1: the AI credit's standing (`low`), or that it could not be read. */
  low?: boolean | 'fail'
  /** The template's `aiCreditCheck` (the fee is on and a low amount is set): the credit is read only when 1. */
  check?: 0 | 1
  /** Q119a: the running publications, the week's totals and the wallet the home shows (none: nothing). */
  live?: Record<string, unknown>[]
  totals?: Record<string, unknown>
  wallet?: Record<string, unknown> | 'fail'
}

/** The server of an approved (or not) sponsor; what is not named answers "not found". Records the todo asks. */
function server({ status = 'APPROVED', counts = NO_TODO, unread = 0, complete = true, low = false, check = 1, live = [],
  totals, wallet }: Options = {}) {
  const asked: Record<string, unknown>[] = []
  const standing: Record<string, unknown>[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    const page = (items: unknown[]) => json(200, { items, offset: 0, limit: items.length })
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 's1', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.publication.write'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: status, company: 'Acme',
          contactName: 'Sara' } }] })
      case '/api/queries/qb.sponsor.todo':
        asked.push((body?.params ?? {}) as Record<string, unknown>)
        return counts === 'fail' ? json(403, { title: 'Forbidden' }) : page([{ ...counts, aiCreditCheck: check }])
      case '/api/processes/QB_AI_CREDIT_STANDING/latest':
        standing.push(body ?? {})
        return low === 'fail' ? json(403, { title: 'Forbidden' }) : json(200, { output: { feeOn: true, remaining: 100,
          reserved: 0, unbilledWithTax: 0, available: 100, returnable: 100, minPurchase: 1000, lowAmount: 500, low } })
      case '/api/queries/qb.sponsor.conversations-unread':
        return page([{ unread }])
      case '/api/queries/qb.sponsor.publications':
        return json(200, { items: live, offset: 0, limit: 10, total: live.length })
      case '/api/queries/qb.sponsor.analytics.trend-totals':
        return page(totals ? [totals] : [])
      case '/api/queries/qb.sponsor.wallet':
        return wallet === 'fail' ? json(403, { title: 'Forbidden' }) : page(wallet ? [wallet] : [])
      case '/api/datasets/urn:jabiz:dataset:me:QbSponsorPage/query':
        return json(200, { items: complete ? [{ id: 'p', version: 1, attributes: { status: 'PUBLISHED',
          handle: 'acme' } }] : [] })
      default:
        // What the checklist reads (products, staff, the mail server): none set up.
        if (path.startsWith('/api/datasets/')) return json(200, { items: [] })
        if (path.startsWith('/api/queries/')) return page([])
        return json(404, {})
    }
  })
  return { asked, standing }
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('the to-do items (F-F3b)', () => {
  it('leave out what has nothing to do, in the list\'s order', () => {
    const none = { counts: NO_TODO, unreadConversations: 0, onboardingInReview: false, profileMissing: 0,
      aiCreditLow: false }
    expect(todoItems(none)).toEqual([])
    expect(todoItems({ ...none, counts: undefined })).toEqual([])
    expect(todoItems({ ...none, counts: { ...NO_TODO, invoicesOverdue: 2, claimsToConfirm: 1 }, unreadConversations: 7,
      onboardingInReview: true, profileMissing: 2, aiCreditLow: true }).map((item) => [item.key, item.count])).toEqual([
      ['claimsToConfirm', 1], ['unreadConversations', 7], ['invoicesOverdue', 2], ['aiCreditLow', 1],
      ['onboardingInReview', 1], ['profileMissing', 2]])
    // It comes after the credits about to expire and before the publications' exposures.
    expect(todoItems({ ...none, counts: { ...NO_TODO, creditsExpiring: 1, exposureLow: 1 }, aiCreditLow: true })
      .map((item) => item.key)).toEqual(['creditsExpiring', 'aiCreditLow', 'exposureLow'])
  })

  it('have a place for every column and every one of them leads to a page of an area', () => {
    for (const column of TODO_COLUMNS) expect(TODO_ORDER, column).toContain(column)
    expect(new Set(TODO_ORDER).size).toBe(TODO_ORDER.length)
    for (const key of TODO_ORDER) {
      const path = TODO_PATH[key]
      const url = new URL(path, 'https://quizbuks.test')
      expect(pageOf(url.pathname, url.search, { kudos: true, benefits: true }), path).not.toBeNull()
      expect(placeOf(url.pathname), path).not.toBeNull()
    }
  })

  it('count the prizes badge as claims and digital prizes together', () => {
    expect(prizesBadge(undefined)).toBe(0)
    expect(prizesBadge({ ...NO_TODO, claimsToConfirm: 2, digitalToSend: 3, fundsShort: 9 })).toBe(5)
  })

  it('are worded in every language, with no retired names', () => {
    const english = keyPaths(homeMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(homeMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
      expect(JSON.stringify(homeMessages[lng])).not.toMatch(/后台|管理画面|コンソール|console|back office/i)
    }
    for (const key of TODO_ORDER) expect(homeMessages.en.home.todo.items[key], key).toBeTruthy()
  })
})

describe('the home\'s to-do list (F-F3b)', () => {
  it('shows every item with its count, leading straight to the page that handles it', async () => {
    const { asked } = server({ counts: ALL, unread: 6, complete: false, low: true })
    window.history.replaceState(null, '', '/home')
    render(<App />)
    const todo = await screen.findByTestId('todo')
    await waitFor(() => expect(within(todo).getAllByRole('link').length).toBe(TODO_ORDER.length - 1))
    const expected: [string, string, string][] = [
      ['claimsToConfirm', '2', '/scholars/prizes'],
      ['digitalToSend', '3', '/scholars/prizes/digital'],
      ['unreadConversations', '6', '/scholars/conversations'],
      ['fundsShort', '1', '/publications?status=FUNDS_SHORT'],
      ['rewardsWaiting', '4', '/money/wallet'],
      ['invoicesOverdue', '1', '/money/bills'],
      ['feeInvoicesUncovered', '2', '/money/bills'],
      ['creditsExpiring', '1', '/money/account'],
      ['aiCreditLow', '1', '/money/ai'],
      ['exposureLow', '2', '/publications?exposureLow=1'],
      ['publicationsInReview', '2', '/publications?status=PENDING_REVIEW'],
      ['pageInReview', '1', '/company/page'],
      ['sharedVideosInReview', '1', '/quizzes/library/media'],
      ['videoUsesToConfirm', '5', '/quizzes/library/media'],
      ['profileMissing', '1', '/company'],
    ]
    expect(within(todo).getAllByRole('link').map((link) => link.getAttribute('data-testid')))
      .toEqual(expected.map(([key]) => `todo-${key}`))
    for (const [key, count, path] of expected) {
      const link = within(todo).getByTestId(`todo-${key}`)
      expect(link, key).toHaveAttribute('data-count', count)
      expect(link, key).toHaveAttribute('href', expect.stringContaining(path))
      expect(link, key).toHaveTextContent(count)
    }
    expect(within(todo).getByTestId('todo-claimsToConfirm')).toHaveTextContent('Prize claims waiting for you to confirm')
    // The server is asked the time of the client's minute (the credit's notice runs from it).
    expect(asked[0]).toEqual({ at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/) })
    // Q119a: the Takers' area counts the claims, the digital prizes (5) and the conversations waiting (6).
    await waitFor(() => expect(screen.getByTestId('menu-scholars')).toHaveTextContent('Takers11'))
    await expectAccessible()
  })

  it('shows the AI credit running low only when the server says so, and a failure shows nothing', async () => {
    server({ low: true })
    window.history.replaceState(null, '', '/home')
    const { unmount } = render(<App />)
    const row = await screen.findByTestId('todo-aiCreditLow')
    expect(row).toHaveTextContent('AI credit is running low')
    expect(row).toHaveAttribute('href', expect.stringContaining('/money/ai'))
    await expectAccessible()
    unmount()
    vi.restoreAllMocks()
    server({ low: 'fail' })
    render(<App />)
    // Not reading the credit does not stop the rest of the list from being known.
    expect(await screen.findByTestId('todo-empty')).toBeInTheDocument()
    expect(screen.queryByTestId('todo-aiCreditLow')).toBeNull()
  })

  it('reads the AI credit once when the template asks for it, and never when it does not', async () => {
    const asking = server({ low: true, check: 1 })
    window.history.replaceState(null, '', '/home')
    const { unmount } = render(<App />)
    await screen.findByTestId('todo-aiCreditLow')
    expect(asking.standing).toHaveLength(1)
    // The standing is not read again on the page coming back to the front or on focus (and has no interval).
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(asking.standing).toHaveLength(1)
    unmount()
    vi.restoreAllMocks()
    const quiet = server({ low: true, check: 0 })
    render(<App />)
    expect(await screen.findByTestId('todo-empty')).toBeInTheDocument()
    expect(quiet.standing).toEqual([])
    expect(screen.queryByTestId('todo-aiCreditLow')).toBeNull()
  })

  it('never lists the check as an item', async () => {
    server({ counts: NO_TODO, check: 1, low: false })
    window.history.replaceState(null, '', '/home')
    render(<App />)
    expect(await screen.findByTestId('todo-empty')).toBeInTheDocument()
    expect(screen.queryByTestId('todo-aiCreditCheck')).toBeNull()
  })

  it('does not read the AI credit before the approval', async () => {
    const { standing } = server({ status: 'PENDING', complete: false, low: true })
    window.history.replaceState(null, '', '/home')
    render(<App />)
    await screen.findByTestId('todo-onboardingInReview')
    expect(standing).toEqual([])
    expect(screen.queryByTestId('todo-aiCreditLow')).toBeNull()
  })

  it('follows a link to the page it names', async () => {
    server({ counts: { ...NO_TODO, claimsToConfirm: 1 } })
    window.history.replaceState(null, '', '/home')
    render(<App />)
    await userEvent.click(await screen.findByTestId('todo-claimsToConfirm'))
    await waitFor(() => expect(window.location.pathname).toBe('/scholars/prizes'))
  })

  it('shows nothing for a count of zero, and says all is done when nothing is left', async () => {
    server({ counts: { ...NO_TODO, invoicesOverdue: 1 } })
    window.history.replaceState(null, '', '/home')
    render(<App />)
    const todo = await screen.findByTestId('todo')
    expect(await within(todo).findAllByRole('link')).toHaveLength(1)
    expect(within(todo).getByTestId('todo-invoicesOverdue')).toHaveAttribute('href', expect.stringContaining('/money/bills'))
    expect(within(todo).queryByTestId('todo-claimsToConfirm')).toBeNull()
    expect(within(todo).queryByTestId('todo-empty')).toBeNull()
    // The Takers' area has no badge when there is nothing for them.
    expect(screen.getByTestId('menu-scholars')).not.toHaveTextContent(/\d/)
  })

  it('says all is done once everything is read and nothing is left', async () => {
    server()
    window.history.replaceState(null, '', '/home')
    render(<App />)
    expect(await screen.findByTestId('todo-empty')).toHaveTextContent('All done')
    await expectAccessible()
  })

  it('does not say all is done when the counts could not be read', async () => {
    server({ counts: 'fail' })
    window.history.replaceState(null, '', '/home')
    render(<App />)
    await screen.findByTestId('dashboard-hero')
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(screen.queryByTestId('todo-empty')).toBeNull()
  })

  it('before the approval lists only the application and the profile, and asks the server for no counts', async () => {
    const { asked } = server({ status: 'PENDING', complete: false })
    window.history.replaceState(null, '', '/home')
    render(<App />)
    const todo = await screen.findByTestId('todo')
    await waitFor(() => expect(within(todo).getAllByRole('link').length).toBeGreaterThan(0))
    expect(within(todo).getAllByRole('link').map((link) => link.getAttribute('data-testid')))
      .toEqual(['todo-onboardingInReview', 'todo-profileMissing'])
    expect(asked).toEqual([])
    expect(screen.queryByTestId('metric-answering')).toBeNull()
  })
})


describe('the home of an approved Sponsor (Q119a, S7)', () => {
  const LIVE = { publicationId: 'p1', name: 'One leaf, one mountain', quizTitle: 'Tea hills', versionLabel: 'v3',
    status: 'LIVE', rewardMethod: 'OFFLINE_REDEEM', regions: 'JP', starts: 50, completions: 41, passes: 12, winners: 12,
    maxWinners: 50, spent: '0', fundsShort: false, budgetCap: null, maxSpend: null, startAt: '2026-11-01T00:00:00Z',
    endAt: '2099-01-01T00:00:00Z', rejectReason: null, rejectCode: null, editedAt: '2026-11-01T00:00:00Z' }

  it('lists the running publications, the last seven days and the money, each leading on', async () => {
    server({ live: [LIVE], totals: { views: 0, starts: 60, completions: 55, passes: 21, winners: 21, spent: '420',
      zone: 'Asia/Tokyo' }, wallet: { balance: 4000, held: 0, cashBalance: 96000, unpaidCount: 0, unpaidTotal: 0 } })
    window.history.replaceState(null, '', '/home')
    render(<App />)
    expect(await screen.findByTestId('dashboard-date')).toBeInTheDocument()
    const live = await screen.findByTestId('home-live')
    const row = await within(live).findByTestId('publication-row')
    expect(within(row).getByRole('link', { name: 'One leaf, one mountain' })).toHaveAttribute('href', '/publications/p1')
    expect(within(row).getByTestId('publication-answered')).toHaveTextContent('41 answered12 passed')
    expect(within(row).getByTestId('publication-left')).toHaveTextContent('38 of 50 prizes left')
    expect(within(live).getByTestId('home-live-all')).toHaveAttribute('href', '/publications')
    await waitFor(() => expect(screen.getByTestId('home-week-answered')).toHaveTextContent('55'))
    expect(screen.getByTestId('home-week-passed')).toHaveTextContent('21')
    expect(screen.getByTestId('home-week-paid')).toHaveTextContent('420 Kudos')
    await waitFor(() => expect(screen.getByTestId('home-money-fee')).toHaveTextContent('96,000 Kudos'))
    // This Sponsor may not pay in Kudos (no reward methods read): no Kudos wallet line (Q28).
    expect(screen.queryByTestId('home-money-wallet')).toBeNull()
    expect(screen.getByTestId('home-money-invoices')).toHaveTextContent('No unpaid invoices.')
    expect(screen.getByTestId('home-money-open')).toHaveAttribute('href', '/money')
    await expectAccessible()
  })

  it('leaves out the money card when the wallet cannot be read, rather than loading forever', async () => {
    server({ wallet: 'fail' })
    window.history.replaceState(null, '', '/home')
    render(<App />)
    await screen.findByTestId('home-week')
    await waitFor(() => expect(screen.queryByTestId('home-money')).toBeNull())
  })

  it('says when nothing runs, and leads to the unpaid invoices', async () => {
    server({ wallet: { balance: 0, held: 0, cashBalance: 0, unpaidCount: 2, unpaidTotal: 3000 } })
    window.history.replaceState(null, '', '/home')
    render(<App />)
    expect(await screen.findByTestId('home-live-none')).toHaveTextContent('Nothing is running now.')
    expect(await screen.findByTestId('home-money-invoices')).toHaveTextContent('2 unpaid invoices: 3,000 Kudos')
    expect(screen.getByTestId('home-money-invoices')).toHaveAttribute('href', '/money/bills')
  })
})
