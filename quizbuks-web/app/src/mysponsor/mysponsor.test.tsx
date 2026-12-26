import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { openSponsorConsole } from './navigate'

vi.mock('./navigate', () => ({ SPONSOR_CONSOLE: '/sponsor/', openSponsorConsole: vi.fn() }))

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device' }
const USER = '01a0f4fe-4660-7000-8000-0000000000bb'

const ACCOUNT = { company: 'Capitals Inc', contactName: 'Kai', avatar: null, reviewStatus: 'APPROVED',
  approvedAt: '2026-10-01T00:00:00Z' }
const FIGURES = { live: 1, paused: 1, fundsShort: 0, answering: 3, spentToday: 400, available: 12000,
  pendingCount: 0, pendingAmount: 0, budgetRemaining: 5000, zone: 'Asia/Tokyo', refreshedAt: '2026-10-31T01:00:00Z' }
const pub = (over: Record<string, unknown>) => ({ publicationId: 'pub-1', name: 'Capitals week', cover: null,
  status: 'LIVE', pausedBy: null, rewardMethod: 'PLATFORM', starts: 12, completions: 9, passes: 6, answering: 3,
  spent: 600, budgetCap: 1000, startAt: '2026-10-20T00:00:00Z', endAt: '2026-11-20T00:00:00Z', ...over })

interface Server {
  account?: Record<string, unknown> | null
  figures?: Record<string, unknown>
  publications?: Record<string, unknown>[]
  inbox?: Record<string, unknown>[]
  /** The platform's sign-up guard refuses the join (the gate's node not lit). */
  refuseJoin?: boolean
  /** The join needs a verified address (403 EMAIL_NOT_VERIFIED). */
  unverifiedJoin?: boolean
  /** The join answers once this settles. */
  holdJoin?: Promise<void>
  /** Q124: the gate quiz is set up (`qb.app.become-sponsor`'s `gated`); otherwise the page says it is not open. */
  gated?: boolean
}

/** The server as the app sees it, for a verified taker who may also be a sponsor. Records what was posted. */
function server(options: Server = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  let publications = options.publications ?? [pub({})]
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    if (path === '/api/auth/account/entries/sponsor/join') {
      if (options.holdJoin) await options.holdJoin
      if (options.unverifiedJoin) {
        return json(403, { title: 'Forbidden', status: 403, detail: 'Joining an entry requires a verified address',
          violations: [{ field: null, ruleCode: 'EMAIL_NOT_VERIFIED', message: 'Verify your address first.' }] })
      }
      return options.refuseJoin
        ? json(403, { title: 'Sign-up refused', status: 403, code: 'SIGN_UP_REFUSED',
          detail: 'Light the node first: then you can apply to become a Sponsor.' })
        : new Response(null, { status: 204 })
    }
    const process = /^\/api\/processes\/([A-Z_]+)\/latest$/.exec(path)
    if (process) {
      const id = (body as { publicationId: string }).publicationId
      const status = process[1] === 'QB_PUBLICATION_PAUSE' ? 'PAUSED' : 'LIVE'
      publications = publications.map((p) => (p.publicationId === id
        ? { ...p, status, pausedBy: status === 'PAUSED' ? 'SPONSOR' : null } : p))
      return json(200, { output: { publicationId: id, status } })
    }
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: USER, displayName: 'Kai', email: 'kai@example.com', roles: ['QB_TAKER'],
          permissions: ['qb.me', 'qb.sponsor.app'], emailVerified: true, idleTimeoutSeconds: 0 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: [{ id: 'p1', version: 1, attributes: { displayName: 'Kai', countryCode: 'JP',
          city: null, preferredCurrency: 'JPY', revision: 1 } }], offset: 0, limit: 1 })
      case '/api/queries/qb.app.inbox-unread':
        return json(200, { items: [{ messages: 0, broadcasts: 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.app.inbox':
        return json(200, { items: options.inbox ?? [], offset: 0, limit: 20 })
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/queries/qb.app.my-sponsor': {
        const account = options.account === undefined ? ACCOUNT : options.account
        return json(200, { items: account ? [account] : [], offset: 0, limit: 1 })
      }
      case '/api/queries/qb.sponsor.dashboard':
        return json(200, { items: [options.figures ?? FIGURES], offset: 0, limit: 1 })
      case '/api/queries/qb.app.sponsor-publications':
        return json(200, { items: publications, offset: 0, limit: 100 })
      case '/api/queries/qb.app.platform-gates':
        return json(200, { items: [], offset: 0, limit: 2 })
      case '/api/queries/qb.app.become-sponsor': {
        const account = options.account === undefined ? ACCOUNT : options.account
        return json(200, { items: [{ gated: options.gated ?? false, publicationId: options.gated ? 'gate-1' : null,
          attemptId: null, attemptStatus: null, passed: false, round: null, passedAt: null, codeGiven: false,
          codeActive: null, codeOperatorName: null, operatorName: 'Capitals Partners', operatorIntro: null,
          operatorPlatform: false, operatorReason: 'PLATFORM',
          sponsorStatus: account ? account.reviewStatus : null }], offset: 0, limit: 1 })
      }
      case '/api/queries/qb.sponsor.video-views-daily':
        return json(200, { items: [{ day: '2026-12-02', views: 86, today: true }, { day: '2026-12-01', views: 214 },
          { day: '2026-11-30', views: 198 }], offset: 0, limit: 7 })
      case '/api/queries/qb.sponsor.analytics.trend':
        return json(200, { items: [{ day: '2026-10-30', completions: 4, passes: 3, spent: 300 },
          { day: '2026-10-31', completions: 5, passes: 3, spent: 300 }], offset: 0, limit: 10 })
      default:
        return json(404, {})
    }
  })
  const processCalls = (name: string) =>
    posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body)
  const joined = () => posted.filter((p) => p.path === '/api/auth/account/entries/sponsor/join').length
  return { processCalls, joined }
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.mocked(openSponsorConsole).mockClear()
  window.history.replaceState(null, '', '/')
})

describe('a Sponsor in the app (Q68)', () => {
  it('offers the Sponsor page in the menu only, not in the home\'s bar (⑦e, v289)', async () => {
    server({ figures: { ...FIGURES, fundsShort: 1 } })
    window.history.replaceState(null, '', '/')
    render(<App />)
    expect(await screen.findByTestId('home')).toBeInTheDocument()
    expect(screen.queryByTestId('header-my-sponsor')).toBeNull()
    await userEvent.click(await screen.findByTestId('head-avatar'))
    expect(await screen.findByTestId('drawer-my-sponsor')).toHaveAttribute('href', '/my-sponsor')
  })

  it('shows nothing of the kind to a Taker who is no Sponsor', async () => {
    server({ account: null })
    window.history.replaceState(null, '', '/')
    render(<App />)
    expect(await screen.findByTestId('home')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByTestId('header-my-sponsor')).toBeNull())
  })

  it('shows today\'s figures and the publications on, with their last seven days', async () => {
    server()
    window.history.replaceState(null, '', '/my-sponsor')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'My Sponsor account' })).toBeInTheDocument()
    expect(screen.getByTestId('my-sponsor-company')).toHaveTextContent('Capitals Inc')
    expect(screen.getByTestId('my-sponsor-status')).toHaveTextContent('Approved')
    expect(await screen.findByTestId('my-sponsor-answering')).toHaveTextContent('3')
    expect(screen.getByTestId('my-sponsor-available')).toHaveTextContent('12,000 Kudos')
    const row = await screen.findByTestId('my-sponsor-publication')
    expect(within(row).getByTestId('my-sponsor-counts')).toHaveTextContent('Answered: 9')
    expect(within(row).getByTestId('my-sponsor-counts')).toHaveTextContent('Spent: 600 Kudos of 1,000 Kudos')
    await userEvent.click(within(row).getByText('Last 7 days'))
    const table = await within(row).findByTestId('my-sponsor-week-table')
    expect(within(table).getAllByRole('row')).toHaveLength(3)
    // Nothing that moves Kudos here: the console is linked for that.
    expect(screen.getByTestId('my-sponsor-console')).toHaveAttribute('href', '/sponsor/')
    await expectAccessible()
  })

  it('opens the Sponsor app with the same button for a Sponsor not in it yet, joining first without a word', async () => {
    const api = server({ account: { ...ACCOUNT, joined: false } })
    window.history.replaceState(null, '', '/my-sponsor')
    render(<App />)
    const open = await screen.findByTestId('my-sponsor-console')
    // The requester (2026-12-12): they are a Sponsor already, so nothing says "apply" or "join".
    expect(open).toHaveTextContent('Open QuizBuks for Sponsors')
    expect(open).toHaveAttribute('href', '/sponsor/')
    expect(screen.getByTestId('my-sponsor')).not.toHaveTextContent(/apply|join/i)
    await expectAccessible()
    await userEvent.click(open)
    await waitFor(() => expect(openSponsorConsole).toHaveBeenCalledTimes(1))
    expect(api.joined()).toBe(1)
  })

  it('says in its own words why the Sponsor app does not open, in the hint\'s place, and opens nothing', async () => {
    const api = server({ account: { ...ACCOUNT, joined: false }, refuseJoin: true })
    window.history.replaceState(null, '', '/my-sponsor')
    render(<App />)
    await userEvent.click(await screen.findByTestId('my-sponsor-console'))
    const refused = await screen.findByTestId('my-sponsor-console-refused')
    // Not the server's reason (the guard's text is wrong for a Sponsor), and no red box: a line of text.
    expect(refused).toHaveTextContent('The Sponsor app cannot be opened right now. Try again later')
    expect(refused).not.toHaveTextContent('Light the node')
    expect(refused.tagName).toBe('P')
    expect(screen.queryByText(/are handled in the Sponsor app on a computer/)).toBeNull()
    expect(api.joined()).toBe(1)
    expect(openSponsorConsole).not.toHaveBeenCalled()
    // The button is back, to try again.
    expect(screen.getByTestId('my-sponsor-console')).toHaveTextContent('Open QuizBuks for Sponsors')
  })

  it('asks to verify the address when that is what stops it', async () => {
    server({ account: { ...ACCOUNT, joined: false }, unverifiedJoin: true })
    window.history.replaceState(null, '', '/my-sponsor')
    render(<App />)
    await userEvent.click(await screen.findByTestId('my-sponsor-console'))
    expect(await screen.findByTestId('my-sponsor-console-refused'))
      .toHaveTextContent('The Sponsor app cannot be opened right now: verify your email address first.')
  })

  it('shows "Opening…" on a greyed button while joining', async () => {
    let release!: () => void
    server({ account: { ...ACCOUNT, joined: false }, holdJoin: new Promise<void>((resolve) => { release = resolve }) })
    window.history.replaceState(null, '', '/my-sponsor')
    render(<App />)
    await userEvent.click(await screen.findByTestId('my-sponsor-console'))
    const opening = await screen.findByRole('button', { name: 'Opening…' })
    expect(opening).toBeDisabled()
    expect(opening.querySelector('[data-slot="spinner"], .animate-spin')).toBeNull()
    release()
    await waitFor(() => expect(openSponsorConsole).toHaveBeenCalledTimes(1))
  })

  it('only follows the link for a Sponsor who is in the Sponsor app', async () => {
    const api = server({ account: { ...ACCOUNT, joined: true } })
    window.history.replaceState(null, '', '/my-sponsor')
    render(<App />)
    const open = await screen.findByTestId('my-sponsor-console')
    expect(open).toHaveAttribute('href', '/sponsor/')
    // jsdom does not navigate; the page joins nothing and calls nothing of its own.
    await userEvent.click(open)
    expect(api.joined()).toBe(0)
    expect(openSponsorConsole).not.toHaveBeenCalled()
  })

  it('shows a Sponsor already that they are one, with nothing to challenge (Q124 ㉕+g)', async () => {
    server({ account: { ...ACCOUNT, joined: false } })
    window.history.replaceState(null, '', '/become-sponsor')
    render(<App />)
    expect(await screen.findByTestId('become-sponsor-already')).toBeInTheDocument()
    expect(screen.queryByTestId('become-sponsor-start')).toBeNull()
  })

  it('shows an exposure video by who watched and how many are left, and pauses it in its own words (Q127 V6)', async () => {
    const api = server({ publications: [
      pub({ publicationId: 'vid-1', name: 'A morning of tea picking', kind: 'VIDEO', viewsPlanned: 5000, views: 1240 }),
      pub({ publicationId: 'vid-2', name: 'Old tree leaves', kind: 'VIDEO', status: 'PAUSED', pausedBy: 'SPONSOR',
        viewsPlanned: 1000, views: 212, endAt: null }),
    ] })
    window.history.replaceState(null, '', '/my-sponsor')
    render(<App />)
    const rows = await screen.findAllByTestId('my-sponsor-publication')
    const counts = within(rows[0]).getByTestId('my-sponsor-counts')
    expect(counts).toHaveTextContent('Watched: 1,240')
    expect(counts).toHaveTextContent('Left: 3,760')
    expect(counts).not.toHaveTextContent('Answered')
    // No end date: it ends when the Takers booked have all watched.
    expect(within(rows[1]).getByTestId('my-sponsor-until')).toHaveTextContent('Ends when all have watched')
    expect(within(rows[1]).getByTestId('my-sponsor-counts')).toHaveTextContent('Left: 788')
    // The last seven days: the day and the Takers who watched, nothing else.
    await userEvent.click(within(rows[0]).getByText('Last 7 days'))
    const table = await within(rows[0]).findByTestId('my-sponsor-week-table')
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Day', 'Watched'])
    expect(within(table).getAllByRole('row')).toHaveLength(4)
    await userEvent.click(within(rows[0]).getByTestId('my-sponsor-pause'))
    expect(await screen.findByText('Until you resume it, it no longer appears on Takers\' home or among the videos.'))
      .toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }))
    await waitFor(() => expect(api.processCalls('QB_PUBLICATION_PAUSE')).toEqual([{ publicationId: 'vid-1' }]))
    await expectAccessible()
  })

  it('pauses and resumes a publication after asking, and not one an administrator paused', async () => {
    const api = server({ publications: [pub({}), pub({ publicationId: 'pub-2', name: 'Rivers', status: 'PAUSED',
      pausedBy: 'ADMIN' })] })
    window.history.replaceState(null, '', '/my-sponsor')
    render(<App />)
    const rows = await screen.findAllByTestId('my-sponsor-publication')
    expect(within(rows[1]).queryByTestId('my-sponsor-resume')).toBeNull()
    expect(within(rows[1]).getByTestId('my-sponsor-admin-paused')).toBeInTheDocument()
    await userEvent.click(within(rows[0]).getByTestId('my-sponsor-pause'))
    await userEvent.click(await screen.findByRole('button', { name: 'Pause' }))
    await waitFor(() => expect(api.processCalls('QB_PUBLICATION_PAUSE')).toEqual([{ publicationId: 'pub-1' }]))
    const resume = await within(screen.getAllByTestId('my-sponsor-publication')[0]).findByTestId('my-sponsor-resume')
    await userEvent.click(resume)
    await userEvent.click(await screen.findByRole('button', { name: 'Resume' }))
    await waitFor(() => expect(api.processCalls('QB_PUBLICATION_RESUME')).toEqual([{ publicationId: 'pub-1' }]))
  })

  it('tells a Sponsor in review to finish onboarding on a computer', async () => {
    server({ account: { ...ACCOUNT, reviewStatus: 'PENDING' } })
    window.history.replaceState(null, '', '/my-sponsor')
    render(<App />)
    expect(await screen.findByTestId('my-sponsor-onboarding')).toBeInTheDocument()
    expect(screen.queryByTestId('my-sponsor-figures')).toBeNull()
  })

  it('leads a Sponsor\'s own message to the Sponsor page and says the console handles it', async () => {
    server({ inbox: [{ itemKind: 'MESSAGE', itemId: 'm1', type: 'REWARD', category: 'SPONSOR', kind: 'CASH_CONFIRMED',
      sender: null, sponsorName: null, title: { en: 'A cash reward was confirmed' }, body: { en: 'Mei confirmed it.' },
      markdown: false, publicationId: 'pub-1', action: 'CASH', actionId: 'c1', at: '2026-10-31T01:00:00Z',
      expiresAt: null, readAt: '2026-10-31T01:01:00Z', clickedAt: null, unread: false }] })
    window.history.replaceState(null, '', '/inbox/message/m1')
    render(<App />)
    expect(await screen.findByTestId('inbox-item-console'))
      .toHaveTextContent('handled in the Sponsor app on a computer')
    expect(screen.getByTestId('inbox-item-go')).toHaveTextContent('Open My Sponsor account')
  })

  it('gives a Sponsor the Sponsor\'s category in the inbox', async () => {
    server()
    window.history.replaceState(null, '', '/inbox')
    render(<App />)
    // Q113d-1: in the panel of the filters.
    await userEvent.click(await screen.findByTestId('inbox-more'))
    await userEvent.click(await screen.findByTestId('inbox-filter-open'))
    await userEvent.click(await screen.findByTestId('inbox-category'))
    expect(await screen.findByRole('option', { name: 'Sponsor' })).toBeInTheDocument()
  })

  it('leads a Taker who is no Sponsor from the settings to "成为发起方" (Q123a ㉖+, Q124)', async () => {
    server({ account: null, gated: true })
    window.history.replaceState(null, '', '/settings')
    render(<App />)
    const row = await screen.findByTestId('account-menu-become-sponsor')
    expect(row).toHaveAttribute('href', '/become-sponsor')
    await userEvent.click(row)
    // Q124: the challenge comes first; joining the Sponsor entry is after the pass (become-sponsor.test.tsx).
    expect(await screen.findByTestId('become-sponsor-start')).toBeInTheDocument()
    await expectAccessible()
  })

  it('offers nothing to challenge while the gate quiz is not set up (B-02)', async () => {
    server({ account: null })
    window.history.replaceState(null, '', '/become-sponsor')
    render(<App />)
    expect(await screen.findByTestId('become-sponsor-not-open')).toBeInTheDocument()
    expect(screen.queryByTestId('become-sponsor-start')).toBeNull()
  })

  it('shows nothing of it to a Sponsor', async () => {
    server()
    window.history.replaceState(null, '', '/settings')
    render(<App />)
    expect(await screen.findByTestId('me-settings')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByTestId('account-menu-become-sponsor')).toBeNull())
  })
})
