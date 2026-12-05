import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { shareLink } from './paths'
import '../messages'

// The QR code (Q21) is drawn by `qrcode`; jsdom has no canvas, so the drawing is mocked and the files are checked.
vi.mock('qrcode', () => ({ default: {
  toString: vi.fn(async (text: string) => `<svg>${text}</svg>`),
  toCanvas: vi.fn(async () => undefined),
} }))

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }

const DRAFT = {
  publicationId: 'p1', publisherKind: 'SPONSOR', publisherId: 'u2', quizId: 'q1', versionId: 'v1', versionLabel: 'v1.0',
  name: 'Coffee week',
  regions: 'GLOBAL', startAt: '2026-11-01T00:00:00Z', endAt: '2026-11-08T00:00:00Z', timeLimitSec: 300,
  passScore: 2, budgetCap: null, maxWinners: null, fullScore: 2, maxReward: null, maxSpend: null, tierCount: 0,
  status: 'DRAFT', rejectReason: null, rejectCode: null, revision: 3, editedAt: '2026-10-14T01:00:00Z',
}
const SNAPSHOT = { title: 'Coffee basics', intro: 'Two **easy** questions about beans.', cover: null, timeLimitSec: 300,
  materials: [{ no: 1, kind: 'ARTICLE', title: 'Bean guide', description: 'Arabica and robusta', body: 'Arabica is **sweet**.',
    url: null, pdf: null, audio: null, images: [] }],
  questions: [{ no: 1, stem: 'Which bean is sweeter?', image: null, points: 2,
    options: [{ no: 1, text: 'Arabica', image: null, correct: true }, { no: 2, text: 'Robusta', image: null, correct: false }] }] }
const VERSIONS = [{ versionId: 'v1', versionNo: 1, label: 'v1.0', title: 'Coffee basics', questionCount: 2,
  fullScore: 2, versionedAt: '2026-10-13T00:00:00Z', contentHash: 'h' }]
const ROW = {
  publicationId: 'p1', name: 'Coffee week', quizTitle: 'Coffee basics', versionLabel: 'v1.0', status: 'LIVE',
  regions: 'GLOBAL,JP', starts: 12, completions: 10, passes: 6, winners: 5, maxWinners: 50, spent: '500',
  fundsShort: true, budgetCap: '1000', maxSpend: '1000', startAt: '2026-10-01T00:00:00Z',
  endAt: '2099-01-01T00:00:00Z', rejectReason: null, rejectCode: null, editedAt: '2026-10-14T01:00:00Z',
}

type Answer = { status: number; body: unknown }

interface Server {
  processes?: Record<string, Answer[]>
  /** Q119d: the Sponsor's custom items (`qb.sponsor.criteria` rows). */
  customItems?: Record<string, unknown>[]
  /** Q73d-2: the latest AI job of the publication's texts. */
  aiTexts?: Record<string, unknown>
  publication?: Record<string, unknown> | null
  tiers?: Record<string, unknown>[]
  /** Holds the answers to searches of the quizzes (with `q`) until it resolves. */
  quizSearch?: Promise<void>
  versions?: Record<string, unknown>[]
  /** The sponsor's reward methods setting (Q22); none means the platform's Kudos only. */
  methods?: string
  /** The highest reward one attempt may win (`qb.sponsor.reward-methods`); none for no cap. */
  maxReward?: number
  /** Q88b: whether entry fees are offered (the switch, `qb.sponsor.reward-methods`). */
  entryFees?: boolean
  cashRewards?: Record<string, unknown>[]
  /** The digital prizes (Q33), and a publication's code pool: its counts and its codes. */
  digitalPrizes?: Record<string, unknown>[]
  digitalPool?: { available: number; issued: number; revoked: number }
  digitalCodes?: Record<string, unknown>[]
  /** Q74: who handed the prizes over, with their figures. */
  handlers?: Record<string, unknown>[]
  /** The prizes of the redeem page (Q22b), answered to every search of `qb.sponsor.redemptions`. */
  redemptions?: Record<string, unknown>[]
  /** The invitation list of an invited publication (Q25), answered to every search and summed up. */
  invitations?: Record<string, unknown>[]
  /** The sponsor's own mail server (Q29); none before one is saved. */
  mailServer?: Record<string, unknown> | null
  /** The draft's stored matching conditions (Q47), one row per option or range. */
  conditions?: Record<string, unknown>[]
  publications?: Record<string, unknown>[]
  /** The sponsor's staff (Q39). */
  staff?: Record<string, unknown>[]
  /** F-C1: the sponsor's asset library. */
  assets?: Record<string, unknown>[]
  /** F-S3d: the nodes the wizard may bind a publication to. */
  bindable?: Record<string, unknown>[]
  /** F-M5: the funds check of a draft (nothing set aside by default) and a publication's prepayments. */
  funds?: Record<string, unknown>
  prepayments?: Record<string, unknown>[]
  /** F-M7: the credit notes of the publication. */
  creditNotes?: Record<string, unknown>[]
  distribution?: Record<string, unknown>
  distributionSettlements?: Record<string, unknown>[]
}

/** The server as the console sees it, for a signed-in, approved sponsor. Records what was posted. */
function server(options: Server = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  const uploads: { policy: string | null; name: string }[] = []
  const publication = { current: options.publication === undefined ? { ...DRAFT } : options.publication }
  const turns = new Map<string, number>()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    // Q64: an upload's form, read before a Request is made of it (jsdom's cannot hold one).
    if (!(input instanceof Request) && init?.method === 'POST'
      && new URL(String(input), window.location.origin).pathname === '/api/files') {
      const policy = new URL(String(input), window.location.origin).searchParams.get('policy')
      uploads.push({ policy, name: ((init.body as FormData).get('file') as File).name })
      return json(201, { fileId: `up-${uploads.length}` })
    }
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    const rows = (items: Record<string, unknown>[]) =>
      json(200, { items: items.map((attributes, i) => ({ id: String(i), version: 1, attributes })), offset: 0,
        limit: 100 })
    const process = /^\/api\/processes\/([A-Z_]+)\/latest$/.exec(path)
    if (process) {
      if (process[1] === 'QB_PUBLICATION_FUNDS_CHECK' && !options.processes?.[process[1]]) {
        return json(200, { output: options.funds ?? { items: [], total: 0, available: 5000, shortfall: 0,
          billingMode: 'PREPAID', enough: true } })
      }
      const answers = options.processes?.[process[1]] ?? [{ status: 404, body: {} }]
      const turn = turns.get(process[1]) ?? 0
      turns.set(process[1], turn + 1)
      const answer = answers[Math.min(turn, answers.length - 1)]
      return json(answer.status, answer.body)
    }
    // A content image's record: no variants (a small picture), as the server says of one.
    if (/^\/api\/files\/[^/]+$/.test(path)) return json(200, { fileId: path.split('/').at(-1), variants: [] })
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 'u2', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.publication.write'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return rows([{ contactName: 'Sara', company: 'Acme', reviewStatus: 'APPROVED', revision: 1 }])
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbPublication/entities/p1':
        return publication.current ? json(200, { id: 'p1', version: 1, attributes: publication.current })
          : json(404, { detail: 'Not found' })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbRewardTier/query':
        return rows(options.tiers ?? [])
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbPublicationCriterion/query':
        return rows(options.conditions ?? [])
      case '/api/queries/qb.sponsor.reward-methods':
        return json(200, { items: [{ methods: options.methods ?? 'PLATFORM', own: Boolean(options.methods),
          maxRewardPerAttempt: options.maxReward ?? null, entryFeeEnabled: options.entryFees ?? false }], offset: 0,
          limit: 1 })
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:reward-method':
        return json(200, [{ code: 'PLATFORM', label: 'Kudos paid by QuizBuks' },
          { code: 'SPONSOR_CASH', label: 'Cash from the Sponsor' },
          { code: 'OFFLINE_REDEEM', label: "Prize at the Sponsor's place" },
          { code: 'DIGITAL_PRIZE', label: 'Digital prize' }])
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:digital-delivery':
        return json(200, [{ code: 'POOL', label: 'One code each from a pool' },
          { code: 'SHARED', label: 'One code for everyone' }, { code: 'SPONSOR_SENT', label: 'Sent by the Sponsor' }])
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:digital-prize-status':
        return json(200, [{ code: 'DUE', label: 'To be sent by the Sponsor' }, { code: 'DELIVERED', label: 'Delivered' },
          { code: 'CONFIRMED', label: 'Confirmed' }, { code: 'DISPUTED', label: 'Disputed' }])
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:digital-code-status':
        return json(200, [{ code: 'AVAILABLE', label: 'Available' }, { code: 'ISSUED', label: 'Handed out' },
          { code: 'REVOKED', label: 'Taken back' }])
      case '/api/queries/qb.sponsor.digital-prizes':
        return json(200, { items: options.digitalPrizes ?? [], offset: 0, limit: 20, total: options.digitalPrizes?.length ?? 0 })
      case '/api/queries/qb.sponsor.digital-pool-summary':
        return json(200, { items: [{ publicationId: 'p1', ...(options.digitalPool ?? { available: 0, issued: 0, revoked: 0 }) }],
          offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.digital-codes':
        return json(200, { items: options.digitalCodes ?? [], offset: 0, limit: 20, total: options.digitalCodes?.length ?? 0 })
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:cash-reward-status':
        return json(200, [{ code: 'DUE', label: 'To be paid by the Sponsor' }, { code: 'MARKED_PAID', label: 'Paid, awaiting confirmation' },
          { code: 'CONFIRMED', label: 'Confirmed' }, { code: 'DISPUTED', label: 'Disputed' }])
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:redemption-status':
        return json(200, [{ code: 'DUE', label: 'To be collected' }, { code: 'CLAIMED', label: 'Claimed, awaiting the Sponsor' },
          { code: 'REDEEMED', label: 'Collected' }, { code: 'EXPIRED', label: 'Expired' }, { code: 'VOID', label: 'Void' }])
      case '/api/queries/qb.sponsor.redemptions': {
        const filter = (body as { filters?: { field: string; value: string }[] } | null)?.filters?.find((f) => f.field === 'status')
        const by = (body as { params?: { handledBy?: string } } | null)?.params?.handledBy
        const items = (options.redemptions ?? []).filter((row) => !filter || row.status === filter.value)
          .filter((row) => !by || (by === 'SELF' ? row.handledBySelf === true : row.redeemedBy === by))
        return json(200, { items, offset: 0, limit: 20, total: items.length })
      }
      case '/api/queries/qb.sponsor.redemption-handlers':
        return json(200, { items: options.handlers ?? [], offset: 0, limit: 100 })
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:publication-audience':
        return json(200, [{ code: 'PUBLIC', label: 'Everyone in the regions' },
          { code: 'INVITED', label: 'Invited e-mail addresses only' }])
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:invitation-status':
        return json(200, [{ code: 'ADDED', label: 'Added' }, { code: 'QUEUED', label: 'Sending' },
          { code: 'SENT', label: 'Sent' }, { code: 'STARTED', label: 'Started' }, { code: 'ANSWERED', label: 'Answered' }])
      case '/api/queries/qb.sponsor.invitations':
        return json(200, { items: options.invitations ?? [], offset: 0, limit: 20, total: options.invitations?.length ?? 0 })
      case '/api/queries/qb.sponsor.mail-server': {
        // Once saved, the row exists (as it does in the system), whatever the test started with.
        const set = posted.find((c) => c.path === '/api/processes/QB_MAIL_SERVER_SET/latest')?.body as
          { input?: Record<string, unknown> } | undefined
        const row = options.mailServer ?? (set ? { ...VERIFIED_SERVER, ...set.input, verifiedAt: null, lastError: 'Could not connect to host',
          testedAt: '2026-10-21T00:00:00Z' } : null)
        return json(200, { items: row ? [row] : [], offset: 0, limit: 1 })
      }
      case '/api/queries/qb.sponsor.invitation-summary': {
        const rows = options.invitations ?? []
        const count = (status: string) => rows.filter((row) => row.status === status).length
        return json(200, { items: [{ publicationId: 'p1', total: rows.length, added: count('ADDED'), queued: count('QUEUED'),
          sent: count('SENT'), started: count('STARTED'), answered: count('ANSWERED') }], offset: 0, limit: 1 })
      }
      case '/api/queries/qb.sponsor.publication-prepayments':
        return json(200, { items: options.prepayments ?? [], offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.fee-credit-notes':
        return json(200, { items: options.creditNotes ?? [], offset: 0, limit: 100, total: options.creditNotes?.length ?? 0 })
      case '/api/queries/qb.sponsor.publication-distribution':
        return json(200, { items: options.distribution ? [options.distribution] : [], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.publication-distribution-settlements':
        return json(200, { items: options.distributionSettlements ?? [], offset: 0, limit: 120 })
      case '/api/queries/qb.sponsor.criteria':
        return json(200, { items: options.customItems ?? [], offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.staff':
        return json(200, { items: options.staff ?? [], offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.cash-rewards':
        return json(200, { items: options.cashRewards ?? [], offset: 0, limit: 20, total: options.cashRewards?.length ?? 0 })
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:publication-status':
        return json(200, [{ code: 'DRAFT', label: 'Draft' }, { code: 'PENDING_REVIEW', label: 'In review' },
          { code: 'LIVE', label: 'Live' }, { code: 'PAUSED', label: 'Paused' }])
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:region':
        return json(200, [{ code: 'GLOBAL', label: 'Global' }, { code: 'JP', label: 'Japan' },
          { code: 'ASIA', label: 'Asia' }])
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:publication-end-reason':
        return json(200, [{ code: 'EXPIRED', label: 'End time reached' }])
      case '/api/queries/qb.sponsor.publications': {
        // Q119a: the list asks by a group of states (`in`); the rows of those states answer.
        const states = ((body as { filters?: { op: string; values?: string[] }[] } | null)?.filters ?? [])
          .find((filter) => filter.op === 'in')?.values
        const items = (options.publications ?? [ROW]).filter((row) => !states || states.includes(String(row.status)))
        return json(200, { items, offset: 0, limit: 20, total: items.length })
      }
      case '/api/queries/qb.sponsor.quizzes':
        if ((body as { params?: { q?: string } } | null)?.params?.q) await options.quizSearch
        return json(200, { items: [{ quizId: 'q1', title: 'Coffee basics', versionLabel: 'v1.0', latestVersionNo: 1,
          status: 'VERSIONED' }], offset: 0, limit: 20, total: 1 })
      case '/api/queries/qb.sponsor.quiz-version':
        return json(200, { items: [{ versionId: 'v1', versionNo: 1, label: 'v1.0', title: 'Coffee basics',
          language: 'zh', questionCount: 1, quizId: 'q1', timeLimitSec: 300, materialCount: 1, content: JSON.stringify(SNAPSHOT) }],
          offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.quiz-versions':
        return json(200, { items: options.versions ?? VERSIONS, offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.ai-jobs':
        return json(200, { items: options.aiTexts ? [options.aiTexts] : [], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.tree-bindable-nodes':
        return json(200, { items: options.bindable ?? [], offset: 0, limit: 500 })
      case '/api/datasets/urn:jabiz:dataset:me:QbAsset/query':
        return json(200, { items: (options.assets ?? []).map((attributes, i) => ({ id: String(i), version: 1,
          attributes })), offset: 0, limit: 200 })
      default:
        return json(404, {})
    }
  })
  const processCalls = (name: string) =>
    posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body)
  return { posted, processCalls, publication, uploads }
}

const VERIFIED_SERVER = { sponsorId: 'u2', host: 'smtp.example.com', port: 587, tls: 'STARTTLS', username: 'shop',
  fromAddress: 'shop@example.com', fromName: 'The Shop', verifiedAt: '2026-10-20T00:00:00Z',
  testedAt: '2026-10-20T00:00:00Z', lastError: null }

const saved = (revision: number, extra: Record<string, unknown> = {}) =>
  ({ status: 200, body: { output: { publicationId: 'p1', status: 'DRAFT', revision, editedAt: '2026-10-14T02:00:00Z',
    fullScore: 2, maxReward: '100', maxSpend: null, tierIds: [], problems: [], ...extra } } })

/** Q119c: opens a section of the draft by its heading (what was typed in the open one is saved quietly first). */
const openSection = async (key: string) => userEvent.click(await screen.findByTestId(`tab-${key}`))

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => vi.restoreAllMocks())

describe('the publication list', () => {
  it('shows each publication as a row with its quiz, answers, what is left and its time, searched on the server', async () => {
    const { posted } = server()
    window.history.replaceState(null, '', '/publications')
    render(<App />)
    // Q119a: unfiltered, grouped by state; the running one under "Running".
    const group = await screen.findByTestId('publication-group-live')
    const row = await within(group).findByTestId('publication-row')
    expect(within(row).getByRole('link', { name: 'Coffee week' })).toHaveAttribute('href', '/publications/p1')
    expect(row).toHaveTextContent('Coffee basics v1.0')
    expect(within(row).getByTestId('publication-answered')).toHaveTextContent('10 answered6 passed')
    expect(within(row).getByTestId('publication-left')).toHaveTextContent('45 of 50 prizes left')
    expect(within(row).getByTestId('publication-funds-short')).toBeInTheDocument()
    expect(row).not.toHaveTextContent('JPY')
    expect(screen.queryByTestId('publication-group-draft')).toBeNull()
    expect(screen.queryByTestId('publication-show-ended')).toBeNull()
    await expectAccessible()

    // A chip shows one group as a list of pages.
    await userEvent.click(screen.getByTestId('publication-filter-live'))
    await waitFor(() => expect(posted.some((p) => p.path === '/api/queries/qb.sponsor.publications'
      && JSON.stringify(p.body.filters) === JSON.stringify([{ field: 'status', op: 'in',
        values: ['LIVE', 'PAUSED', 'FUNDS_SHORT'] }]) && p.body.limit === 20)).toBe(true))
    expect(await screen.findByTestId('publication-rows')).toBeInTheDocument()
    await userEvent.type(screen.getByTestId('publication-search'), 'cof')
    await waitFor(() => expect(posted.some((p) => p.path === '/api/queries/qb.sponsor.publications'
      && (p.body.params as Record<string, unknown>)?.q === 'cof')).toBe(true))
  })

  it('groups the running, scheduled and draft ones, each saying its time, with the ended a press away', async () => {
    server({ publications: [
      { ...ROW, fundsShort: false },
      { ...ROW, publicationId: 'p2', name: 'Autumn', status: 'SCHEDULED', completions: 0, passes: 0, winners: 0,
        startAt: '2099-02-01T01:00:00Z' },
      { ...ROW, publicationId: 'p3', name: 'Winter', status: 'DRAFT', versionLabel: null, quizTitle: null,
        rejectReason: 'Fix the title' },
      { ...ROW, publicationId: 'p4', name: 'Spring', status: 'ENDED', endAt: '2026-04-01T00:00:00Z' },
    ] })
    window.history.replaceState(null, '', '/publications')
    render(<App />)
    const scheduled = await screen.findByTestId('publication-group-scheduled')
    expect(within(scheduled).getByTestId('publication-answered')).toHaveTextContent('Not started yet')
    expect(within(scheduled).getByTestId('publication-when')).toHaveTextContent(/^Starts /)
    const draft = await screen.findByTestId('publication-group-draft')
    expect(within(draft).getByTestId('publication-sent-back')).toBeInTheDocument()
    expect(within(draft).getByTestId('publication-row')).toHaveTextContent('No quiz chosen')
    expect(within(draft).getByTestId('publication-when')).toHaveTextContent(/^Last changed /)
    expect(screen.queryByText('Spring')).toBeNull()
    await userEvent.click(await screen.findByTestId('publication-show-ended'))
    expect(screen.getByTestId('publication-filter-ended')).toHaveAttribute('aria-pressed', 'true')
    const ended = await screen.findByTestId('publication-rows')
    expect(within(ended).getByRole('link', { name: 'Spring' })).toBeInTheDocument()
    expect(within(ended).getByTestId('publication-when')).toHaveTextContent(/^Ended /)
  })

  it('shows a group past its first rows page by page, from a button', async () => {
    const { posted } = server({ publications: Array.from({ length: 3 }, (_, i) => ({ ...ROW, publicationId: `d${i}`,
      name: `Draft ${i}`, status: 'DRAFT' })) })
    // The server says there are more than it gave: the group offers the whole of it.
    const fetchMock = vi.mocked(globalThis.fetch)
    const answer = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (input, init) => {
      const response = await answer(input, init)
      if (!String(input instanceof Request ? input.url : input).includes('qb.sponsor.publications')) return response
      const page = await response.clone().json() as { items: unknown[]; total: number }
      return json(200, { ...page, total: page.items.length > 0 ? 80 : 0 })
    })
    window.history.replaceState(null, '', '/publications')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-group-draft-all'))
    expect(screen.getByTestId('publication-filter-draft')).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(posted.some((p) => p.path === '/api/queries/qb.sponsor.publications'
      && p.body.limit === 20 && JSON.stringify(p.body.filters) === JSON.stringify([{ field: 'status', op: 'in',
        values: ['DRAFT'] }]))).toBe(true))
  })

  it('opens filtered to the publications running low on exposures from the home\'s to-do link, and can be switched off (F-M8e)', async () => {
    const { posted } = server()
    window.history.replaceState(null, '', '/publications?exposureLow=1')
    render(<App />)
    await screen.findByTestId('publication-row')
    const asked = () => posted.filter((p) => p.path === '/api/queries/qb.sponsor.publications')
      .map((p) => (p.body.params as Record<string, unknown>) ?? {})
    expect(asked().some((params) => params.exposureLow === true)).toBe(true)
    await userEvent.click(screen.getByTestId('publication-exposure-clear'))
    await waitFor(() => expect(screen.queryByTestId('publication-exposure-low')).toBeNull())
    await waitFor(() => expect(asked().at(-1)?.exposureLow).toBeUndefined())
  })
})

describe('the version a publication shows (Q34b)', () => {
  it('names it, and says when the quiz has a newer one this publication does not show', async () => {
    server({ publication: { ...DRAFT, status: 'LIVE' }, versions: [
      { versionId: 'v2', versionNo: 2, label: 'v2.0', title: 'Coffee basics', questionCount: 2, fullScore: 2,
        versionedAt: '2026-10-20T00:00:00Z', contentHash: 'b' },
      { versionId: 'v1', versionNo: 1, label: 'v1.0', title: 'Coffee basics', questionCount: 2, fullScore: 2,
        versionedAt: '2026-10-10T00:00:00Z', contentHash: 'a' }] })
    window.history.replaceState(null, '', '/publications/p1/questions')
    render(<App />)
    const notice = await screen.findByTestId('publication-version')
    expect(notice).toHaveTextContent('Takers see version v1.0 of the quiz')
    expect(await within(notice).findByTestId('publication-version-newer')).toHaveTextContent('version v2.0')
  })
})

describe('mainland China cannot see a quiz with a foreign video (F-S11)', () => {
  const YOUTUBE = JSON.stringify(['https://www.youtube.com/watch?v=dQw4w9WgXcQ'])
  const BILIBILI = JSON.stringify(['https://www.bilibili.com/video/BV1GJ411x7h7'])

  it('says so in the audience step and where the publication is checked, and still lets it be submitted', async () => {
    server({ versions: [{ ...VERSIONS[0], videoLinks: YOUTUBE, mainlandSites: 'bilibili,youku,tencent' }],
      processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    expect(await screen.findByTestId('publication-mainland-audience')).toHaveTextContent(
      'Takers in mainland China cannot see or answer this publication')
    await expectAccessible()
    await userEvent.click(screen.getByTestId('publication-next'))
    await screen.findByTestId('publication-referral')
    await openSection('check')
    expect(await screen.findByTestId('publication-mainland-check')).toHaveTextContent('you can still submit')
    expect(screen.getByTestId('publication-submit')).toBeEnabled()
  })

  it('says nothing for a video mainland China plays, or for regions that do not reach it', async () => {
    server({ versions: [{ ...VERSIONS[0], videoLinks: BILIBILI, mainlandSites: null }] })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    await screen.findByTestId('publication-regions')
    expect(screen.queryByTestId('publication-mainland-audience')).toBeNull()
  })

  it('says so on a publication that runs, and for a switch in review to such a version', async () => {
    server({ publication: { ...DRAFT, status: 'LIVE', pendingVersionId: 'v2', pendingVersionLabel: 'v2.0' }, versions: [
      { versionId: 'v2', versionNo: 2, label: 'v2.0', title: 'Coffee basics', questionCount: 2, fullScore: 2,
        versionedAt: '2026-10-20T00:00:00Z', contentHash: 'b', videoLinks: YOUTUBE },
      { versionId: 'v1', versionNo: 1, label: 'v1.0', title: 'Coffee basics', questionCount: 2, fullScore: 2,
        versionedAt: '2026-10-10T00:00:00Z', contentHash: 'a', videoLinks: BILIBILI }] })
    window.history.replaceState(null, '', '/publications/p1/audience')
    render(<App />)
    expect(await screen.findByTestId('publication-mainland-pending')).toHaveTextContent('once switched')
    expect(screen.queryByTestId('publication-mainland')).toBeNull()
  })
})

describe('switching the version of a publication that runs (Q51)', () => {
  const TWO = [
    { versionId: 'v2', versionNo: 2, label: 'v2.0', title: 'Coffee basics', questionCount: 2, fullScore: 2,
      versionedAt: '2026-10-20T00:00:00Z', contentHash: 'b' },
    { versionId: 'v1', versionNo: 1, label: 'v1.0', title: 'Coffee basics', questionCount: 2, fullScore: 2,
      versionedAt: '2026-10-10T00:00:00Z', contentHash: 'a' }]
  const switched = { status: 200, body: { output: { publicationId: 'p1', status: 'LIVE', revision: 4 } } }

  it('asks for the switch to the newest version, said to be reviewed, with the revision seen', async () => {
    const { processCalls } = server({ publication: { ...DRAFT, status: 'LIVE' }, versions: TWO,
      processes: { QB_PUBLICATION_SWITCH_VERSION: [switched] } })
    window.history.replaceState(null, '', '/publications/p1/questions')
    render(<App />)
    const notice = await screen.findByTestId('publication-version')
    expect(await within(notice).findByTestId('publication-version-newer')).toHaveTextContent('the switch is reviewed')
    await userEvent.click(within(notice).getByTestId('publication-switch'))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Takers who answered do not answer again')
    await expectAccessible()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Switch to v2.0' }))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SWITCH_VERSION')).toEqual([
      { publicationId: 'p1', versionId: 'v2', baseRevision: 3 }]))
  })

  it('shows the switch in review, which can be withdrawn, and never offers a second', async () => {
    const { processCalls } = server({ publication: { ...DRAFT, status: 'LIVE', pendingVersionId: 'v2',
      pendingVersionLabel: 'v2.0', pendingSince: '2026-10-21T00:00:00Z' }, versions: TWO,
      processes: { QB_PUBLICATION_SWITCH_WITHDRAW: [switched] } })
    window.history.replaceState(null, '', '/publications/p1/questions')
    render(<App />)
    const pending = await screen.findByTestId('publication-switch-pending')
    expect(pending).toHaveTextContent('The switch to version v2.0 is in review')
    expect(pending).toHaveTextContent('Takers see version v1.0 until it is approved')
    expect(screen.queryByTestId('publication-switch')).toBeNull()
    await userEvent.click(within(pending).getByTestId('publication-switch-withdraw'))
    const dialog = await screen.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Withdraw the switch' }))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SWITCH_WITHDRAW')).toEqual([
      { publicationId: 'p1', baseRevision: 3 }]))
  })

  it('offers no switch to another full score, nor after an administrator took it down', async () => {
    server({ publication: { ...DRAFT, status: 'LIVE' }, versions: [{ ...TWO[0], fullScore: 3 }, TWO[1]] })
    window.history.replaceState(null, '', '/publications/p1/questions')
    const { unmount } = render(<App />)
    expect(await screen.findByTestId('publication-version-newer'))
      .toHaveTextContent('its full score is 3, not 2')
    expect(screen.queryByTestId('publication-switch')).toBeNull()
    unmount()
    vi.restoreAllMocks()
    server({ publication: { ...DRAFT, status: 'PAUSED', pausedBy: 'ADMIN' }, versions: TWO })
    render(<App />)
    expect(await screen.findByTestId('publication-version-newer')).toHaveTextContent('publish again to use it')
    expect(screen.queryByTestId('publication-switch')).toBeNull()
  })

  it('says why the last switch was rejected or not made', async () => {
    server({ publication: { ...DRAFT, status: 'LIVE', switchRejectReason: 'The cover is misleading.' }, versions: TWO })
    window.history.replaceState(null, '', '/publications/p1/questions')
    const { unmount } = render(<App />)
    expect(await screen.findByTestId('publication-switch-rejected'))
      .toHaveTextContent('The switch to another version was rejected: The cover is misleading.')
    unmount()
    vi.restoreAllMocks()
    server({ publication: { ...DRAFT, status: 'ENDED', switchRejectCode: 'QB_PUBLICATION_SWITCH_ENDED' } })
    render(<App />)
    expect(await screen.findByTestId('publication-switch-rejected'))
      .toHaveTextContent('was not made: the publication ended first.')
  })
})

describe('the preview (Q34b)', () => {
  it('draws the card, the quiz page and the questions as Takers see them, without the right answers', async () => {
    server({ publication: { ...DRAFT, status: 'LIVE', rewardMethod: 'OFFLINE_REDEEM', redeemDescription: 'A free espresso',
      maxReward: 100 } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('preview-open'))
    expect(window.location.pathname).toBe('/publications/p1/preview')
    const frame = await screen.findByTestId('preview-frame')
    // One page heading (the preview's); the publication's name is a heading under it.
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(within(frame).getByRole('heading', { level: 2, name: 'Coffee week' })).toBeInTheDocument()
    // The quiz page first: the taker app's own layout, from the version's snapshot and the sponsor's profile.
    // Q114 C1: as the taker sees it, without the quiz's own title.
    expect(within(frame).queryByTestId('detail-quiz-title')).toBeNull()
    expect(within(frame).getByTestId('detail-sponsor')).toHaveTextContent('Acme')
    // Q121b (board ②): the App's start page, one page without tabs: the introduction, the materials, what passing
    // brings, the rules.
    expect(within(frame).getByText('easy').tagName).toBe('STRONG')
    expect(within(frame).queryByTestId('page-tab-materials')).toBeNull()
    expect(within(frame).getByTestId('material-title')).toHaveTextContent('Bean guide')
    expect(within(frame).getByTestId('detail-rules')).toHaveTextContent('5 min, the timer starts when you start')
    expect(within(frame).getByTestId('detail-outcome-prize')).toHaveTextContent('A free espresso')
    expect(within(frame).getByTestId('detail-intro')).toBeInTheDocument()
    expect(within(frame).getByTestId('preview-start')).toBeDisabled()
    await expectAccessible()
    // The home's card leads nowhere here.
    await userEvent.click(screen.getByTestId('preview-screen-home'))
    const card = within(screen.getByTestId('preview-frame')).getByTestId('feed-card')
    expect(card.querySelector('a')).toBeNull()
    expect(card).toHaveTextContent('Coffee week')
    // Q121a (①): the prize by its name and what it is worth; no time left (a preview has no now).
    expect(within(card).getByTestId('feed-card-reward-text')).toHaveTextContent('A free espresso')
    expect(within(card).getByTestId('feed-card-prize-value')).toHaveTextContent(/^· worth /)
    expect(within(card).queryByTestId('feed-card-left')).toBeNull()
    // The questions: the options, never which is right.
    await userEvent.click(screen.getByTestId('preview-screen-questions'))
    const question = within(screen.getByTestId('preview-frame')).getByTestId('preview-question')
    expect(question).toHaveTextContent('Which bean is sweeter?')
    expect(within(question).getAllByTestId('preview-option').map((o) => o.textContent)).toEqual(['AArabica', 'BRobusta'])
    expect(question).not.toHaveTextContent(/right/i)
  })

  it('lists the screens with what Takers will meet, marks the right answers on request and shows each result (Q119c)',
    async () => {
      server({ publication: { ...DRAFT, status: 'LIVE' } })
      window.history.replaceState(null, '', '/publications/p1/preview')
      render(<App />)
      await screen.findByTestId('preview-frame')
      const outline = screen.getByRole('navigation', { name: 'Screen' })
      expect(within(outline).getAllByRole('button').map((b) => b.dataset.testid)).toEqual(['preview-screen-home',
        'preview-screen-page', 'preview-screen-questions', 'preview-screen-result'])
      expect(screen.getByTestId('preview-screen-page')).toHaveAttribute('aria-current', 'page')
      // The one question has no explanation: the result screen says so, and so does the list of what Takers meet.
      expect(within(screen.getByTestId('preview-screen-result')).getByTestId('preview-screen-mark'))
        .toHaveTextContent('1 without an explanation')
      const gaps = screen.getByTestId('preview-gaps')
      expect(gaps).toHaveAttribute('data-count', '1')
      expect(within(gaps).getByTestId('preview-gap')).toHaveTextContent('Question 1 has no explanation')
      // Where the texts come from: each line goes where it is changed.
      // Submitted, its content is frozen: the line leads to where it is read.
      const reward = within(screen.getByTestId('preview-sources')).getByRole('link', { name: /Reward and prizes/ })
      expect(reward).toHaveAttribute('href', '/publications/p1/rewards')
      expect(reward).toHaveTextContent('View')

      // The questions, the right answers marked only when asked.
      await userEvent.click(screen.getByTestId('preview-screen-questions'))
      const options = () => within(screen.getByTestId('preview-frame')).getAllByTestId('preview-option')
      expect(options()[0]).not.toHaveAttribute('data-correct')
      await userEvent.click(screen.getByTestId('preview-mark-correct'))
      expect(options().map((o) => o.dataset.correct)).toEqual(['true', 'false'])
      expect(options()[0]).toHaveTextContent('Right')
      expect(within(screen.getByTestId('preview-sources')).getByRole('link', { name: /Questions and options/ }))
        .toHaveAttribute('href', '/quizzes/q1?section=questions')
      await expectAccessible()

      // The result, by the gap's line: passed first, then not passed and a full score.
      await userEvent.click(within(gaps).getByTestId('preview-gap'))
      const result = within(screen.getByTestId('preview-frame')).getByTestId('preview-result')
      expect(result).toHaveAttribute('data-outcome', 'pass')
      expect(within(result).getByTestId('preview-passed')).toHaveTextContent('Passed')
      expect(within(result).getByTestId('preview-score')).toHaveTextContent('Score 2 / 2')
      await userEvent.click(within(screen.getByTestId('preview-outcome')).getByRole('radio', { name: 'Not passed' }))
      const failed = within(screen.getByTestId('preview-frame')).getByTestId('preview-result')
      expect(within(failed).getByTestId('preview-score')).toHaveTextContent('Score 0 / 2')
      expect(within(failed).getByTestId('result-correct')).toHaveTextContent('A. Arabica')
      expect(within(failed).getByTestId('result-mine')).toHaveTextContent('B. Robusta')
      await expectAccessible()
    })
})

describe('the publication wizard', () => {
  it('marks no section before a save, and keeps a section open while what is typed in it cannot be sent (Q119c)',
    async () => {
      const { processCalls } = server({})
      window.history.replaceState(null, '', '/publications/p1?section=time')
      render(<App />)
      const outline = await screen.findByTestId('editor-outline')
      // The marks come from a save's problems: a draft just opened is not said to be complete.
      expect(within(outline).queryAllByRole('img')).toHaveLength(0)
      await userEvent.type(await screen.findByTestId('publication-time-limit'), 'x')
      await openSection('reward')
      expect(screen.getByTestId('publication-wizard')).toHaveAttribute('data-section', 'time')
      expect(screen.getByTestId('publication-time-limit')).toBeVisible()
      expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(0)
    })

  it('creates a draft by its first save and opens it at the next section', async () => {
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [saved(1, { publicationId: 'p9' })] } })
    window.history.replaceState(null, '', '/publications/new')
    render(<App />)
    await openSection('name')
    await userEvent.type(await screen.findByTestId('publication-name'), 'Tea week')
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(window.location.pathname).toBe('/publications/p9'))
    expect(window.location.search).toBe('?section=time')
    expect(processCalls('QB_PUBLICATION_SAVE')).toEqual([{ publicationId: null, versionId: null, name: 'Tea week',
      cover: null, regions: [], startAt: null, endAt: null, timeLimitSec: null, passScore: null, pickCount: null, entryFee: 0, budgetCap: null,
      maxWinners: null, exposureRequested: null, tiers: [], baseRevision: null, rewardMethod: 'PLATFORM', redeemDescription: null, audience: 'PUBLIC', referral: null,
      treeId: null, treeNodeId: null }])
  })

  it('binds the publication to a node of the Sponsor\'s map in what passing gains, and can unbind it (F-S3d)', async () => {
    const { processCalls } = server({
      bindable: [{ treeId: 't1', ownerKind: 'SPONSOR', treeName: JSON.stringify({ en: 'Baking' }), nodeId: 'n1',
        name: JSON.stringify({ en: 'Bread' }), description: null, seq: 1 }],
      processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await openSection('gain')
    const field = await screen.findByTestId('publication-node-field')
    // Q119c (S11): the field of the section "what passing gains".
    expect(within(screen.getByTestId('editor-section-gain')).getByTestId('publication-node-field')).toBe(field)
    await userEvent.click(within(field).getByTestId('publication-node'))
    await userEvent.click(await screen.findByRole('option', { name: 'Bread · Baking' }))
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ treeId: 't1', treeNodeId: 'n1' })
    await expectAccessible()
  })

  it('makes a node Sponsors light a challenge: one tier of 0, no reward or audience fields (F-S4c)', async () => {
    const { processCalls } = server({
      bindable: [{ treeId: 'c1', ownerKind: 'SPONSOR', subjectKind: 'SPONSOR', treeName: JSON.stringify({ en: 'Skills' }),
        nodeId: 'n1', name: JSON.stringify({ en: 'Getting started' }), description: null, seq: 1 }],
      processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=gain')
    render(<App />)
    const field = await screen.findByTestId('publication-node-field')
    await userEvent.click(within(field).getByTestId('publication-node'))
    await userEvent.click(await screen.findByRole('option', { name: 'Getting started · Skills' }))
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    const sent = processCalls('QB_PUBLICATION_SAVE')[0] as { tiers: { fromScore: number; reward: number }[];
      entryFee: number; referral: unknown; audience: string }
    expect(sent).toMatchObject({ treeId: 'c1', treeNodeId: 'n1', entryFee: 0, referral: null, audience: 'PUBLIC' })
    expect(sent.tiers).toHaveLength(1)
    expect(sent.tiers[0]).toMatchObject({ fromScore: 0, reward: 0 })
    await waitFor(() => expect(screen.getByTestId('publication-wizard')).toHaveAttribute('data-section', 'audience'))
    await openSection('reward')
    expect(await screen.findByTestId('publication-challenge-note')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-method')).toBeNull()
    expect(screen.queryByTestId('publication-budget')).toBeNull()
    expect(screen.queryByTestId('publication-max-winners')).toBeNull()
    await expectAccessible()
  })

  it('says where to make a node when there is none to choose (F-S3d)', async () => {
    server()
    window.history.replaceState(null, '', '/publications/new')
    render(<App />)
    await openSection('gain')
    const field = await screen.findByTestId('publication-node-field')
    await waitFor(() => expect(field).toHaveTextContent('No node to choose yet'))
  })

  it('offers the version\'s other languages with the publication\'s texts in them (Q73b)', async () => {
    const { processCalls } = server({ versions: [{ ...VERSIONS[0], language: 'en', languages: 'en,zh,ja' }],
      processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=name')
    render(<App />)
    const section = await screen.findByTestId('publication-languages')
    // Nothing chosen: the base only, no texts asked.
    expect(within(section).getByTestId('publication-language-en')).toBeChecked()
    expect(within(section).queryByTestId('publication-texts-zh')).toBeNull()
    await userEvent.click(within(section).getByTestId('publication-language-zh'))
    const texts = within(section).getByTestId('publication-texts-zh')
    expect(texts).toHaveTextContent('Coffee week')
    await userEvent.type(within(texts).getByTestId('publication-text-zh-name'), '咖啡周')
    await userEvent.click(within(section).getByTestId('publication-language-main-zh'))
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ languages: ['zh', 'en'],
      translations: { zh: { name: '咖啡周' } } })
  })

  it('keeps a cover of its own for each other language offered, and sends it with the save (Q98b)', async () => {
    const { processCalls } = server({ versions: [{ ...VERSIONS[0], language: 'en', languages: 'en,zh' }],
      publication: { ...DRAFT, languages: 'en,zh', translations: JSON.stringify({ zh: { name: { text: '咖啡周' } } }),
        coverZh: 'f-zh' },
      processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=name')
    render(<App />)
    const texts = await screen.findByTestId('publication-texts-zh')
    expect(within(texts).getByTestId('publication-cover-zh')).toBeInTheDocument()
    expect(texts).toHaveTextContent('Cover in 中文')
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ languages: ['en', 'zh'], covers: { zh: 'f-zh' } })
  })

  it('shows the AI\'s suggestions of the publication\'s texts, each used as confirmed (Q73d-2)', async () => {
    const { processCalls } = server({ versions: [{ ...VERSIONS[0], language: 'en', languages: 'en,zh' }],
      publication: { ...DRAFT, languages: 'en,zh' },
      aiTexts: { aiJobId: 'j7', externalJobId: 'x7', kind: 'PUBLICATION_TEXTS', status: 'READY',
        params: JSON.stringify({ language: 'zh', publicationId: 'p1' }), candidateCount: 1, invalidCount: 0,
        acceptedCount: 0, requestedAt: '2026-10-14T01:00:00Z', finishedAt: '2026-10-14T01:01:00Z',
        expiresAt: '2026-10-21T01:01:00Z', candidates: JSON.stringify({ schema: 1, language: 'zh', translations: [
          { no: 1, key: 'publication.name', sourceHash: 'h', text: '咖啡周（AI）' }] }) },
      processes: { QB_AI_PUBLICATION_TEXTS_ACCEPT: [{ status: 200, body: { output: { aiJobId: 'j7',
        status: 'ACCEPTED' } } }], QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=name')
    render(<App />)
    const texts = await screen.findByTestId('publication-texts-zh')
    expect(await within(texts).findByTestId('publication-ai-suggestion')).toHaveTextContent('咖啡周（AI）')
    await userEvent.click(within(texts).getByTestId('publication-ai-suggestion-use'))
    expect(within(texts).getByTestId('publication-text-zh-name')).toHaveValue('咖啡周（AI）')
    await waitFor(() => expect(processCalls('QB_AI_PUBLICATION_TEXTS_ACCEPT')).toEqual([{ aiJobId: 'j7',
      publicationId: 'p1', used: 1 }]))
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ translations: { zh: { name: '咖啡周（AI）' } } })
  })

  it('marks a translation of an older name and sends it as confirmed when still right (Q73c)', async () => {
    const { processCalls } = server({ versions: [{ ...VERSIONS[0], language: 'en', languages: 'en,zh' }],
      publication: { ...DRAFT, languages: 'en,zh',
        translations: JSON.stringify({ zh: { name: { text: '咖啡周', hash: '0000000000000000' } } }) },
      processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=name')
    render(<App />)
    const texts = await screen.findByTestId('publication-texts-zh')
    expect(await within(texts).findByTestId('publication-text-stale')).toHaveTextContent('Out of date')
    await userEvent.click(within(texts).getByTestId('publication-text-confirm'))
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ translations: { zh: { name: '咖啡周' } },
      confirmed: ['zh.name'] })
  })

  it('uploads the publication\'s own cover and sends it with the save (Q64)', async () => {
    const { processCalls, uploads } = server({ processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=name')
    render(<App />)
    const field = await screen.findByTestId('publication-cover')
    expect(screen.getByTestId('publication-cover-hint'))
      .toHaveTextContent("shown on the home card and the start page. When empty, the quiz's cover is used.")
    expect(within(field).queryByTestId('publication-cover-current')).toBeNull()
    await userEvent.upload(within(field).getByTestId('publication-cover-upload'),
      new File(['x'], 'My photo.png', { type: 'image/png' }))
    expect(await within(field).findByTestId('publication-cover-current')).toBeInTheDocument()
    // The content images' policy, under a neutral name (takers read the file's metadata).
    expect(uploads).toEqual([{ policy: 'qb.content.image', name: 'image.png' }])
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ publicationId: 'p1', cover: 'up-1' })
  })

  it('removes the publication\'s own cover: the save sends none, the quiz\'s is shown (Q64)', async () => {
    const { processCalls } = server({ publication: { ...DRAFT, cover: 'own-1' },
      processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=name')
    render(<App />)
    const field = await screen.findByTestId('publication-cover')
    await userEvent.click(await within(field).findByTestId('publication-cover-remove'))
    expect(within(field).queryByTestId('publication-cover-current')).toBeNull()
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ publicationId: 'p1', cover: null })
  })

  it('chooses the newest version with the quiz, and names the draft after it while it has no name', async () => {
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [saved(1, { publicationId: 'p9' })] } })
    window.history.replaceState(null, '', '/publications/new')
    render(<App />)
    // Q119c: the quiz is the first section; the name is another, and leaving this one saves the new draft.
    await userEvent.click(await screen.findByTestId('publication-quiz'))
    await userEvent.click(await screen.findByRole('option', { name: /Coffee basics/ }))
    await waitFor(() => expect(screen.getByTestId('publication-version'))
      .toHaveTextContent('v1.0: 2 questions, full score 2'))
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    // The server makes a draft only with a name, which is a later section (Q119c).
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ publicationId: null, versionId: 'v1',
      name: 'Coffee basics' })
  })

  it('keeps the quizzes shown while a search is on its way: the open list never holds anything else', async () => {
    let answer = () => {}
    server({ quizSearch: new Promise<void>((resolve) => { answer = resolve }) })
    window.history.replaceState(null, '', '/publications/new')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-quiz'))
    expect(await screen.findByRole('option', { name: /Coffee basics/ })).toBeInTheDocument()
    await userEvent.type(screen.getByPlaceholderText('Search your quizzes'), 'Coffee')
    // The search goes out after the pause in typing and is not answered yet.
    await new Promise((resolve) => setTimeout(resolve, 400))
    const list = screen.getByRole('listbox')
    expect(within(list).getByRole('option', { name: /Coffee basics/ })).toBeInTheDocument()
    expect(list.querySelector('[role="status"], .animate-spin')).toBeNull()
    answer()
    expect(await within(list).findByRole('option', { name: /Coffee basics/ })).toBeInTheDocument()
  })

  it('saves the audience and tiers, then lists every problem and holds the submission', async () => {
    const problems = [
      { field: 'tiers[0].fromScore', code: 'QB_TIER_NOT_FROM_ZERO', message: 'The lowest tier must start at score 0.' },
      { field: 'startAt', code: 'QB_PUBLICATION_FIELD_REQUIRED', message: 'This field is required before submitting.' },
      { field: null, code: 'QB_SPONSOR_NOT_APPROVED', message: 'Your Sponsor account is not approved yet.' },
    ]
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [saved(4, { tierIds: ['t9'], problems })] } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    await userEvent.click(await screen.findByTestId('tier-add'))
    const tier = screen.getByTestId('tier')
    expect(within(tier).getByTestId('tier-from')).toHaveValue('0')
    expect(within(tier).getByTestId('tier-to')).toHaveValue('2')
    await userEvent.type(within(tier).getByTestId('tier-reward'), '100')
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    // Q47: who it is for is a section of its own.
    await openSection('audience')
    const regions = await screen.findByTestId('publication-regions')
    await userEvent.click(await within(regions).findByRole('checkbox', { name: 'Japan' }))
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(2))
    await openSection('check')

    const listed = await screen.findByTestId('publication-problems')
    expect(within(listed).getAllByTestId('problem').map((li) => li.textContent)).toEqual([
      'Reward tiers: The lowest tier must start at score 0.',
      'Starts: This field is required before submitting.',
      'Your Sponsor account is not approved yet.',
    ])
    expect(screen.getByTestId('publication-submit')).toBeDisabled()
    expect(processCalls('QB_PUBLICATION_SAVE').at(-1)).toEqual({ publicationId: 'p1', versionId: 'v1', name: 'Coffee week',
      cover: null, regions: ['GLOBAL', 'JP'], startAt: '2026-11-01T00:00:00Z', endAt: '2026-11-08T00:00:00Z', timeLimitSec: 300,
      passScore: 2, pickCount: null, entryFee: 0, budgetCap: null, maxWinners: null, exposureRequested: null, baseRevision: 4, rewardMethod: 'PLATFORM', redeemDescription: null, audience: 'PUBLIC', referral: null,
      treeId: null, treeNodeId: null, tiers: [{ tierId: 't9', fromScore: 0, toScore: 2, reward: 100 }] })
    // The conditions were not touched: not sent.
    expect(processCalls('QB_PUBLICATION_AUDIENCE_SAVE')).toEqual([])
  })

  it('moves the focus to the heading of the section the next button opened', async () => {
    server({ processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    await screen.findByTestId('publication-regions')
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(screen.getByTestId('publication-wizard')).toHaveAttribute('data-section', 'share'))
    expect(document.activeElement).toBe(screen.getByTestId('tab-share'))
  })

  it('sends the questions drawn per Taker and anticipates the full score they give (Q81)', async () => {
    const { processCalls } = server({ versions: [{ ...VERSIONS[0], questionCount: 4, fullScore: 4 }],
      processes: { QB_PUBLICATION_SAVE: [saved(4, { fullScore: 3 }), saved(5, { fullScore: 3 })] } })
    window.history.replaceState(null, '', '/publications/p1?section=quiz')
    render(<App />)
    const pick = await screen.findByTestId('publication-pick-count')
    await waitFor(() => expect(pick).toHaveAccessibleDescription(/4 questions/))
    await userEvent.type(pick, '3')
    // Three one-point questions of four: the pass mark is asked up to 3, not the version's 4.
    await waitFor(() => expect(screen.getByTestId('publication-pass-score')).toHaveAccessibleDescription(/\(3\)/))
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ pickCount: 3, passScore: 2 })
    await openSection('check')
    const summary = await screen.findByTestId('publication-summary')
    expect(within(summary).getByTestId('summary-pick')).toHaveTextContent('3 of 4 at random')
  })

  it('draws by difficulty: each level\'s count with what the version has, sent and summed (F-S7)', async () => {
    const { processCalls } = server({ versions: [{ ...VERSIONS[0], questionCount: 6, fullScore: 6, shuffled: true,
      easyCount: 2, mediumCount: 2, hardCount: 1 }],
      processes: { QB_PUBLICATION_SAVE: [saved(4, { fullScore: 3 }), saved(5, { fullScore: 3 })] } })
    window.history.replaceState(null, '', '/publications/p1?section=quiz')
    render(<App />)
    await screen.findByTestId('publication-pick-count')
    await userEvent.click(screen.getByRole('switch', { name: 'Draw by difficulty' }))
    expect(screen.queryByTestId('publication-pick-count')).toBeNull()
    // One of the six has no difficulty: said before submitting.
    expect(await screen.findByTestId('publication-difficulty-unset')).toHaveTextContent('1 questions')
    const easy = screen.getByRole('textbox', { name: 'Easy questions' })
    await waitFor(() => expect(easy).toHaveAccessibleDescription('The version has 2.'))
    await userEvent.type(easy, '2')
    await userEvent.type(screen.getByRole('textbox', { name: 'Hard questions' }), '1')
    expect(screen.getByTestId('publication-quota-total')).toHaveTextContent('3 questions per Taker')
    await waitFor(() => expect(screen.getByTestId('publication-pass-score')).toHaveAccessibleDescription(/\(3\)/))
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ pickCount: null,
      pickByDifficulty: { EASY: 2, HARD: 1 } })
    await openSection('check')
    const summary = await screen.findByTestId('publication-summary')
    expect(within(summary).getByTestId('summary-by-difficulty')).toHaveTextContent('Easy 2 · Hard 1')
    expect(within(summary).getByTestId('summary-question-order')).toHaveTextContent('Shuffled for each Taker')
  })

  it('offers the entry fee only while it is offered, sends it and shows it in the summary (Q88b)', async () => {
    server({ processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    const { unmount } = render(<App />)
    await screen.findByTestId('tier-add')
    expect(screen.queryByTestId('publication-entry-fee')).not.toBeInTheDocument()
    unmount()
    vi.restoreAllMocks()

    const { processCalls } = server({ entryFees: true,
      processes: { QB_PUBLICATION_SAVE: [saved(4), saved(5)] } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    const fee = await screen.findByTestId('publication-entry-fee')
    expect(fee).toHaveAccessibleDescription(/not refunded/)
    await userEvent.type(fee, '30')
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ entryFee: 30 })
    await openSection('check')
    const summary = await screen.findByTestId('publication-summary')
    expect(within(summary).getByTestId('summary-entry-fee')).toHaveTextContent('30 Kudos')
    await expectAccessible()
  })

  it('asks a survey for its one reward and sends the pass mark and tiers it stands for (Q12)', async () => {
    const { processCalls } = server({ versions: [{ ...VERSIONS[0], kind: 'SURVEY' }],
      processes: { QB_PUBLICATION_SAVE: [saved(4, { tierIds: ['t1', 't2'] })] } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    const reward = await screen.findByTestId('publication-survey-reward')
    expect(screen.queryByTestId('tier-add')).toBeNull()
    await userEvent.type(reward, '50')
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ passScore: 2, tiers: [
      { tierId: null, fromScore: 0, toScore: 1, reward: 0 }, { tierId: null, fromScore: 2, toScore: 2, reward: 50 }] })
    await openSection('quiz')
    await screen.findByTestId('publication-quiz')
    expect(screen.queryByTestId('publication-pass-score')).toBeNull()
  })

  it('refuses a tier value that is not a whole number before asking the server', async () => {
    const { processCalls } = server()
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    await userEvent.click(await screen.findByTestId('tier-add'))
    const from = screen.getByTestId('tier-from')
    await userEvent.clear(from)
    await userEvent.type(from, '1.5')
    await userEvent.click(screen.getByTestId('publication-next'))
    expect(from).toHaveAccessibleDescription(/whole number/)
    expect(from).toHaveAttribute('aria-invalid', 'true')
    expect(processCalls('QB_PUBLICATION_SAVE')).toEqual([])
  })

  it('submits a draft without problems with the revision it saved, then shows it in review', async () => {
    const pending = { status: 200, body: { output: { publicationId: 'p1', status: 'PENDING_REVIEW', revision: 5,
      approval: 'PENDING', approvalRequestId: 'r1' } } }
    const tiers = [{ tierId: 't1', publicationId: 'p1', seq: 1, fromScore: 0, toScore: 2, reward: '100' }]
    const { processCalls, publication } = server({ tiers, processes: {
      QB_PUBLICATION_SAVE: [saved(4, { tierIds: ['t1'], maxSpend: null })], QB_PUBLICATION_SUBMIT: [pending] } })
    window.history.replaceState(null, '', '/publications/p1?section=fees')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-next'))
    expect(await screen.findByTestId('publication-ready')).toBeInTheDocument()
    const summary = screen.getByTestId('publication-summary')
    expect(within(summary).getByTestId('summary-max-spend')).toHaveTextContent('No limit')
    expect(within(summary).getByTestId('summary-tier')).toHaveTextContent('100 Kudos')

    publication.current = { ...DRAFT, status: 'PENDING_REVIEW', revision: 5, approvalRequestId: 'r1' }
    await userEvent.click(screen.getByTestId('publication-submit'))
    await userEvent.click(await screen.findByRole('button', { name: 'Submit' }))
    expect(await screen.findByTestId('publication-view')).toHaveAttribute('data-status', 'PENDING_REVIEW')
    expect(processCalls('QB_PUBLICATION_SUBMIT')).toEqual([{ publicationId: 'p1', baseRevision: 4 }])
    expect(screen.getByTestId('publication-withdraw')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-pause')).toBeNull()
  })

  it('shows what submitting sets aside, the total and what is available (F-M5)', async () => {
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [saved(4)] },
      funds: { items: [{ purpose: 'AUDIENCE', amount: 1100, chargeAmount: 1000 },
        { purpose: 'DISTRIBUTION', amount: 550, chargeAmount: 0, unit: 0.4, atFloor: false }], total: 1650,
      available: 5000, shortfall: 0,
      billingMode: 'PREPAID', enough: true } })
    window.history.replaceState(null, '', '/publications/p1?section=fees')
    render(<App />)
    const funds = await screen.findByTestId('publication-funds')
    const items = within(funds).getAllByTestId('publication-funds-item')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Audience rules: 1,100 Kudos')
    expect(items[1]).toHaveTextContent('Distribution fee: 550 Kudos')
    expect(within(items[1]).getByTestId('publication-funds-unit')).toHaveTextContent('(0.4 Kudos a start)')
    expect(within(items[0]).queryByTestId('publication-funds-unit')).toBeNull()
    expect(within(funds).getByTestId('publication-funds-total')).toHaveTextContent('1,650 Kudos')
    expect(within(funds).getByTestId('publication-funds-available')).toHaveTextContent('5,000 Kudos')
    expect(within(funds).queryByTestId('publication-funds-short')).toBeNull()
    expect(funds).toHaveTextContent('A prepayment is not a fee')
    expect(processCalls('QB_PUBLICATION_FUNDS_CHECK').every((c) => c.publicationId === 'p1')).toBe(true)
    await expectAccessible()
  })

  it('says how much is short and links to the fee account to top up (F-M5)', async () => {
    server({ processes: { QB_PUBLICATION_SAVE: [saved(4)] },
      funds: { items: [{ purpose: 'EXPOSURE', amount: 3000, chargeAmount: 3000 }], total: 3000, available: 1000,
        shortfall: 2000, billingMode: 'PREPAID', enough: false } })
    window.history.replaceState(null, '', '/publications/p1?section=fees')
    render(<App />)
    const short = await screen.findByTestId('publication-funds-short')
    expect(short).toHaveTextContent('Short by 2,000 Kudos.')
    expect(within(short).getByTestId('publication-funds-topup')).toHaveAttribute('href', '/money/account')
    await expectAccessible()
  })

  it('says nothing is set aside when the total is 0 (F-M5)', async () => {
    server({ processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=fees')
    render(<App />)
    expect(await screen.findByTestId('publication-funds-none')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-funds-item')).toBeNull()
    expect(screen.queryByTestId('publication-funds-topup')).toBeNull()
  })

  it('shows the server\'s refusal for funds and checks the funds again (F-M5)', async () => {
    const refused = { status: 422, body: { detail: 'Refused', violations: [
      { field: null, ruleCode: 'QB_PUBLICATION_FUNDS', message: 'Not enough is available: 1,000 Kudos short.' }] } }
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [saved(4)], QB_PUBLICATION_SUBMIT: [refused] } })
    window.history.replaceState(null, '', '/publications/p1?section=fees')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-next'))
    const read = processCalls('QB_PUBLICATION_FUNDS_CHECK').length
    await userEvent.click(await screen.findByTestId('publication-submit'))
    await userEvent.click(await screen.findByRole('button', { name: 'Submit' }))
    expect(await screen.findByTestId('publication-submit-problems')).toHaveTextContent('Not enough is available')
    // The funds are shown in their own section: read again there.
    await openSection('fees')
    await waitFor(() => expect(processCalls('QB_PUBLICATION_FUNDS_CHECK').length).toBeGreaterThan(read))
  })

  it('lists every reason a submission was refused', async () => {
    const refused = { status: 422, body: { detail: 'Refused', violations: [
      { field: 'endAt', ruleCode: 'QB_PUBLICATION_END_PASSED', message: 'The end time has passed.' },
      { field: null, ruleCode: 'QB_REVIEW_NOT_CONFIGURED', message: 'Publications cannot be reviewed yet.' },
    ] } }
    server({ processes: { QB_PUBLICATION_SAVE: [saved(4)], QB_PUBLICATION_SUBMIT: [refused] } })
    window.history.replaceState(null, '', '/publications/p1?section=fees')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-next'))
    await userEvent.click(await screen.findByTestId('publication-submit'))
    await userEvent.click(await screen.findByRole('button', { name: 'Submit' }))
    const listed = await screen.findByTestId('publication-submit-problems')
    expect(within(listed).getAllByTestId('problem').map((li) => li.textContent)).toEqual([
      'Ends: The end time has passed.', 'Publications cannot be reviewed yet.'])
  })

  it('asks to reload when the publication changed elsewhere', async () => {
    const changed = { status: 422, body: { detail: 'Refused', violations: [{ field: 'baseRevision',
      ruleCode: 'QB_PUBLICATION_CHANGED', message: 'The publication was changed in another window.' }] } }
    const { processCalls, publication } = server({ processes: { QB_PUBLICATION_SAVE: [changed, saved(9)] } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-save'))
    const stale = await screen.findByTestId('publication-stale')
    expect(screen.getByTestId('publication-next')).toBeDisabled()
    expect(screen.queryByTestId('publication-save-problems')).toBeNull()

    publication.current = { ...DRAFT, name: 'Renamed elsewhere', revision: 8 }
    await userEvent.click(within(stale).getByTestId('publication-reload'))
    await openSection('name')
    await waitFor(() => expect(screen.getByTestId('publication-name')).toHaveValue('Renamed elsewhere'))
    await userEvent.click(screen.getByTestId('publication-save'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(2))
    expect(processCalls('QB_PUBLICATION_SAVE').map((b) => b.baseRevision)).toEqual([3, 8])
  })

  it('shows why a draft was sent back', async () => {
    server({ publication: { ...DRAFT, rejectReason: 'The rewards are too high.' } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    expect(await screen.findByTestId('publication-sent-back-reason')).toHaveTextContent('The rewards are too high.')
  })

  it('words a draft sent back by a ban, not its code', async () => {
    server({ publication: { ...DRAFT, rejectCode: 'QB_USER_BANNED' } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    const reason = await screen.findByTestId('publication-sent-back-reason')
    expect(reason).toHaveTextContent('Your account was suspended while it was in review')
    expect(reason).not.toHaveTextContent('QB_USER_BANNED')
  })

  it('words a draft sent back because its shared video was taken down in review (F-S12)', async () => {
    server({ publication: { ...DRAFT, rejectCode: 'QB_SHARED_VIDEO_TAKEN_DOWN' } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    const reason = await screen.findByTestId('publication-sent-back-reason')
    expect(reason).toHaveTextContent('Its shared video was taken down while it was in review')
    expect(reason).not.toHaveTextContent('QB_SHARED_VIDEO_TAKEN_DOWN')
  })
})

describe('referrals welcome (Q70)', () => {
  it('sends the referral policy as set, "not a regular" ticked by default, and shows it in the summary', async () => {
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=share')
    render(<App />)
    const section = await screen.findByTestId('publication-referral')
    expect(within(section).queryByTestId('publication-referral-quota')).toBeNull()
    await userEvent.click(within(section).getByTestId('publication-referral-on'))
    expect(within(section).getByTestId('publication-referral-rule-NOT_REGULAR')).toBeChecked()
    await userEvent.type(within(section).getByTestId('publication-referral-quota'), '20')
    await userEvent.type(within(section).getByTestId('publication-referral-amount'), '300')
    await userEvent.click(within(section).getByTestId('publication-referral-requires-ANSWERED'))
    await userEvent.click(within(section).getByTestId('publication-referral-rule-NEW_TO_PLATFORM'))
    await expectAccessible()
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ referral: { quota: 20, method: 'PLATFORM',
      amount: 300, description: null, referrerRequires: 'ANSWERED', refereeRules: ['NOT_REGULAR', 'NEW_TO_PLATFORM'],
      days: 7 } })
    await openSection('check')
    await waitFor(() => expect(screen.getByTestId('summary-referral')).toHaveTextContent('20 places'))
  })

  it('sends none while switched off', async () => {
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=share')
    render(<App />)
    await screen.findByTestId('publication-referral')
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ referral: null })
  })
})

describe('the reward method (Q22)', () => {
  it('offers no choice while only the platform pays, and sends the platform\'s method', async () => {
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    await screen.findByTestId('tier-add')
    expect(screen.queryByTestId('publication-method')).toBeNull()
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ rewardMethod: 'PLATFORM', redeemDescription: null, audience: 'PUBLIC' })
  })

  it('offers the allowed methods, asks a prize for its name and description, and shows them in the summary', async () => {
    const { processCalls } = server({ methods: 'PLATFORM,SPONSOR_CASH,OFFLINE_REDEEM',
      processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    const choice = await screen.findByTestId('publication-method')
    expect(within(choice).getAllByRole('radio')).toHaveLength(3)
    expect(screen.queryByTestId('publication-redeem')).toBeNull()
    await userEvent.click(within(choice).getByTestId('publication-method-OFFLINE_REDEEM'))
    // Q123e: the prize's name, at most 40 characters, before its description.
    const prizeName = await screen.findByTestId('publication-prize-name')
    expect(prizeName).toHaveAttribute('maxlength', '40')
    expect(prizeName).toBeRequired()
    expect(screen.getByText('The name takers see on the home page, e.g. A tasting pack of old-tree pu-erh')).toBeInTheDocument()
    await userEvent.type(prizeName, ' A coffee ')
    await userEvent.type(await screen.findByTestId('publication-redeem'), 'A coffee at our counter')
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ rewardMethod: 'OFFLINE_REDEEM',
      prizeName: 'A coffee', redeemDescription: 'A coffee at our counter' })
    await openSection('check')
    await waitFor(() => expect(screen.getByTestId('summary-reward-method')).toHaveTextContent("Prize at the Sponsor's place"))
    expect(screen.getByTestId('summary-redeem')).toHaveTextContent('A coffee at our counter')
    expect(screen.getByTestId('summary-prize-name')).toHaveTextContent('A coffee')
  })

  it('shows the highest reward one attempt may win when the platform caps it (Q28)', async () => {
    server({ methods: 'PLATFORM', maxReward: 500, processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    expect(await screen.findByTestId('publication-reward-cap')).toHaveTextContent('The highest reward one attempt may win is 500 Kudos.')
    expect(screen.queryByTestId('publication-method')).toBeNull()
  })

  it('starts a new draft with the first method allowed when the platform\'s is not', async () => {
    const { processCalls } = server({ methods: 'SPONSOR_CASH', processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/new')
    render(<App />)
    await openSection('name')
    await userEvent.type(screen.getByTestId('publication-name'), 'Cash week')
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ rewardMethod: 'SPONSOR_CASH' })
  })

  it('saves a draft from its first page with an allowed method when the one it keeps is no longer allowed', async () => {
    // A draft saved while the platform's Kudos was allowed; the method is chosen on the policy step, which the first
    // page's save never reaches, so the save must not send the method the sponsor may no longer use.
    const { processCalls } = server({ methods: 'SPONSOR_CASH,OFFLINE_REDEEM', processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=quiz')
    render(<App />)
    await screen.findByTestId('publication-wizard')
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ rewardMethod: 'SPONSOR_CASH' })
  })

  it('lists the cash rewards owed and marks one paid with a note', async () => {
    const reward = { cashRewardId: 'c1', code: 'C-ABCD1234', publicationId: 'p1', publicationName: 'Coffee week',
      takerName: 'Mei', amount: '100', status: 'DUE', dueAt: '2026-10-20T01:00:00Z', payBy: '2026-11-03T01:00:00Z',
      markedPaidAt: null, markedPaidNote: null, confirmBy: null, confirmedAt: null, disputedAt: null,
      disputeNote: null, resolution: null, resolveNote: null }
    const { processCalls } = server({ cashRewards: [reward], processes: { QB_CASH_REWARD_MARK_PAID: [
      { status: 200, body: { output: { cashRewardId: 'c1', status: 'MARKED_PAID', revision: 2 } } }] } })
    window.history.replaceState(null, '', '/cash-rewards')
    render(<App />)
    const row = await screen.findByTestId('cash-row')
    expect(row).toHaveTextContent('C-ABCD1234')
    expect(row).toHaveTextContent('Mei')
    expect(row).toHaveTextContent('100 Kudos')
    await waitFor(() => expect(within(row).getByTestId('cash-status')).toHaveTextContent('To be paid by the Sponsor'))
    await userEvent.click(within(row).getByTestId('cash-mark'))
    await userEvent.type(await screen.findByTestId('cash-mark-note'), 'Receipt 17')
    await userEvent.click(screen.getByTestId('cash-mark-confirm'))
    await waitFor(() => expect(processCalls('QB_CASH_REWARD_MARK_PAID')).toEqual([{ cashRewardId: 'c1', note: 'Receipt 17' }]))
    await waitFor(() => expect(screen.queryByTestId('cash-mark-dialog')).toBeNull())
  })

  it('shows the cash rewards as cards on request: the Taker as the title, the status a badge, the button at the foot (Q80)', async () => {
    const reward = { cashRewardId: 'c1', code: 'C-ABCD1234', publicationId: 'p1', publicationName: 'Coffee week',
      takerName: 'Mei', amount: '100', status: 'DUE', dueAt: '2026-10-20T01:00:00Z', payBy: '2026-11-03T01:00:00Z',
      markedPaidAt: null, markedPaidNote: null, confirmBy: null, confirmedAt: null, disputedAt: null,
      disputeNote: null, resolution: null, resolveNote: null }
    server({ cashRewards: [reward] })
    window.history.replaceState(null, '', '/cash-rewards')
    render(<App />)
    await screen.findByTestId('cash-row')
    await userEvent.click(within(screen.getByTestId('data-table-view')).getByRole('radio', { name: 'Cards' }))
    const card = await screen.findByTestId('cash-row')
    expect(card).toHaveAttribute('data-slot', 'data-table-card')
    expect(card.querySelector('[data-slot="data-table-card-title"]')).toHaveTextContent('Mei')
    expect(within(card).getByTestId('cash-code')).toHaveTextContent('C-ABCD1234')
    expect(within(card).getByTestId('cash-status')).toBeInTheDocument()
    expect(within(card).getByTestId('cash-mark')).toBeInTheDocument()
    expect(card).toHaveTextContent('100 Kudos')
    await expectAccessible()
    window.localStorage.clear()
  })
})

describe('digital prizes (Q33)', () => {
  it('asks a digital prize for its delivery and description, sends the shared content once typed, and sums it up', async () => {
    const { processCalls } = server({ methods: 'PLATFORM,DIGITAL_PRIZE', processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    const choice = await screen.findByTestId('publication-method')
    expect(screen.queryByTestId('publication-digital-delivery')).toBeNull()
    await userEvent.click(within(choice).getByTestId('publication-method-DIGITAL_PRIZE'))
    const delivery = await screen.findByTestId('publication-digital-delivery')
    expect(within(delivery).getAllByRole('radio')).toHaveLength(3)
    await waitFor(() => expect(delivery).toHaveTextContent('One code for everyone'))
    expect(screen.queryByTestId('publication-digital-content')).toBeNull()
    // A pool says what it needs; the shared way asks for the content, which is a secret.
    await userEvent.click(within(delivery).getByTestId('publication-digital-delivery-POOL'))
    expect(screen.getByTestId('publication-digital-pool-note')).toBeInTheDocument()
    await userEvent.click(within(delivery).getByTestId('publication-digital-delivery-SHARED'))
    expect(screen.queryByTestId('publication-digital-pool-note')).toBeNull()
    await userEvent.type(screen.getByTestId('publication-digital-description'), 'A month of streaming')
    const content = screen.getByTestId('publication-digital-content')
    expect(content).toHaveAttribute('autocomplete', 'off')
    expect(content).toHaveAccessibleDescription(/never shown again/)
    await userEvent.type(content, 'STREAM-2026')
    await expectAccessible()
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ rewardMethod: 'DIGITAL_PRIZE', digitalDelivery: 'SHARED',
      digitalDescription: 'A month of streaming', digitalContent: 'STREAM-2026', digitalSendDays: null })
    await openSection('check')
    await waitFor(() => expect(screen.getByTestId('summary-reward-method')).toHaveTextContent('Digital prize'))
    expect(screen.getByTestId('summary-digital-delivery')).toHaveTextContent('One code for everyone')
    expect(screen.getByTestId('summary-digital')).toHaveTextContent('A month of streaming')
    expect(screen.queryByTestId('summary-digital-send-days')).toBeNull()
  })

  it('leaves the sealed content alone when nothing is typed, and asks the days of a prize the Sponsor sends', async () => {
    const { processCalls } = server({ methods: 'DIGITAL_PRIZE', processes: { QB_PUBLICATION_SAVE: [saved(4), saved(5)] },
      publication: { ...DRAFT, rewardMethod: 'DIGITAL_PRIZE', digitalDelivery: 'SHARED', digitalDescription: 'A month' } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    const content = await screen.findByTestId('publication-digital-content')
    expect(content).toHaveValue('')
    await userEvent.click(screen.getByTestId('publication-save'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ digitalDelivery: 'SHARED', digitalDescription: 'A month' })
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).not.toHaveProperty('digitalContent')

    await userEvent.click(screen.getByTestId('publication-digital-delivery-SPONSOR_SENT'))
    expect(screen.queryByTestId('publication-digital-content')).toBeNull()
    await userEvent.type(screen.getByTestId('publication-digital-send-days'), '7')
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(2))
    expect(processCalls('QB_PUBLICATION_SAVE')[1]).toMatchObject({ digitalDelivery: 'SPONSOR_SENT', digitalSendDays: 7 })
    await openSection('check')
    expect(await screen.findByTestId('summary-digital-send-days')).toHaveTextContent('7 days')
  })

  it('shows the code pool of a pooled prize: loads codes, lists their hints and takes the unused back', async () => {
    const codes = [
      { codeId: 'k1', seq: 1, hint: '…AAAA', status: 'ISSUED', loadedAt: '2026-10-20T01:00:00Z', issuedAt: '2026-10-21T01:00:00Z', revokedAt: null },
      { codeId: 'k2', seq: 2, hint: '…BBBB', status: 'AVAILABLE', loadedAt: '2026-10-20T01:00:00Z', issuedAt: null, revokedAt: null },
      { codeId: 'k3', seq: 3, hint: null, status: 'REVOKED', loadedAt: '2026-10-20T01:00:00Z', issuedAt: null, revokedAt: '2026-10-22T01:00:00Z' },
    ]
    const { processCalls } = server({
      publication: { ...DRAFT, status: 'ENDED', endedAt: '2026-10-23T00:00:00Z', endReason: 'EXPIRED',
        rewardMethod: 'DIGITAL_PRIZE', digitalDelivery: 'POOL', digitalDescription: 'A coffee voucher', maxWinners: 2 },
      digitalPool: { available: 1, issued: 1, revoked: 1 },
      digitalCodes: codes,
      processes: {
        QB_DIGITAL_CODES_LOAD: [{ status: 200, body: { output: { publicationId: 'p1', loaded: 2, available: 3 } } }],
        QB_DIGITAL_CODES_REVOKE: [{ status: 200, body: { output: { publicationId: 'p1', revoked: 3, available: 0 } } }],
      },
    })
    window.history.replaceState(null, '', '/publications/p1/rewards')
    render(<App />)
    const pool = await screen.findByTestId('digital-pool')
    expect(await within(pool).findByTestId('digital-pool-available')).toHaveTextContent('1')
    expect(within(pool).getByTestId('digital-pool-issued')).toHaveTextContent('1')
    expect(within(pool).getByTestId('digital-pool-revoked')).toHaveTextContent('1')
    await waitFor(() => expect(screen.getByTestId('summary-digital-delivery')).toHaveTextContent('One code each from a pool'))
    expect(screen.getByTestId('summary-digital')).toHaveTextContent('A coffee voucher')
    const rows = await within(pool).findAllByTestId('digital-code-row')
    expect(rows.map((row) => row.getAttribute('data-status'))).toEqual(['ISSUED', 'AVAILABLE', 'REVOKED'])
    expect(within(rows[0]).getByTestId('digital-code-hint')).toHaveTextContent('…AAAA')
    await waitFor(() => expect(within(rows[1]).getByTestId('digital-code-status')).toHaveTextContent('Available'))
    expect(within(rows[2]).queryByTestId('digital-code-hint')).toBeNull()
    await expectAccessible()

    // Nothing to load until something is typed; the lines go as one text.
    expect(within(pool).getByTestId('digital-pool-load')).toBeDisabled()
    await userEvent.type(within(pool).getByTestId('digital-pool-lines'), 'CODE-1\n\nCODE-2')
    await userEvent.click(within(pool).getByTestId('digital-pool-load'))
    await waitFor(() => expect(processCalls('QB_DIGITAL_CODES_LOAD')).toEqual([{ publicationId: 'p1', pastedCodes: 'CODE-1\n\nCODE-2' }]))
    await waitFor(() => expect(within(pool).getByTestId('digital-pool-lines')).toHaveValue(''))
    expect(await screen.findByText('2 codes loaded; 3 available.')).toBeInTheDocument()

    await userEvent.click(within(pool).getByTestId('digital-pool-revoke'))
    await userEvent.click(await screen.findByRole('button', { name: 'Take back the unused codes' }))
    await waitFor(() => expect(processCalls('QB_DIGITAL_CODES_REVOKE')).toEqual([{ publicationId: 'p1' }]))
    expect(await screen.findByText('3 codes taken back.')).toBeInTheDocument()
  })

  it('offers no taking back while the publication runs, and shows the pool under a draft\'s wizard', async () => {
    server({ publication: { ...DRAFT, status: 'LIVE', rewardMethod: 'DIGITAL_PRIZE', digitalDelivery: 'POOL',
      digitalDescription: 'A coffee voucher', maxWinners: 2 }, digitalPool: { available: 2, issued: 0, revoked: 0 } })
    window.history.replaceState(null, '', '/publications/p1/rewards')
    render(<App />)
    const pool = await screen.findByTestId('digital-pool')
    expect(await within(pool).findByTestId('digital-pool-available')).toHaveTextContent('2')
    expect(within(pool).queryByTestId('digital-pool-revoke')).toBeNull()
  })

  it('shows the pool below a draft\'s wizard with the way to take codes back', async () => {
    server({ methods: 'DIGITAL_PRIZE', publication: { ...DRAFT, rewardMethod: 'DIGITAL_PRIZE', digitalDelivery: 'POOL',
      digitalDescription: 'A coffee voucher' }, digitalPool: { available: 2, issued: 0, revoked: 0 } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    expect(await screen.findByTestId('publication-wizard')).toBeInTheDocument()
    const pool = await screen.findByTestId('digital-pool')
    expect(await within(pool).findByTestId('digital-pool-revoke')).toBeEnabled()
  })

  it('lists the digital prizes with their states, searched and filtered on the server', async () => {
    const prize = (over: Record<string, unknown>) => ({ digitalPrizeId: 'd1', publicationId: 'p1', publicationName: 'Coffee week',
      takerName: 'Mei', amount: '100', description: 'A coffee voucher', delivery: 'POOL', hint: '…AAAA', status: 'DELIVERED',
      dueAt: '2026-10-20T01:00:00Z', sendBy: null, deliveredAt: '2026-10-20T01:00:00Z', deliveredBy: 'SYSTEM',
      openedAt: '2026-10-20T02:00:00Z', confirmBy: '2026-11-03T01:00:00Z', confirmedAt: null, disputedAt: null,
      disputeNote: null, resolution: null, resolveNote: null, ...over })
    const { posted } = server({ digitalPrizes: [
      prize({}),
      prize({ digitalPrizeId: 'd2', takerName: 'Ken', delivery: 'SPONSOR_SENT', hint: null, status: 'DUE', deliveredAt: null,
        deliveredBy: null, openedAt: null, confirmBy: null, sendBy: '2026-10-23T01:00:00Z' }),
      prize({ digitalPrizeId: 'd3', takerName: 'Lee', status: 'DISPUTED', disputedAt: '2026-10-21T01:00:00Z',
        disputeNote: 'The code was already used.' }),
    ] })
    window.history.replaceState(null, '', '/digital-prizes')
    render(<App />)
    const rows = await screen.findAllByTestId('digital-row')
    expect(rows.map((row) => row.getAttribute('data-status'))).toEqual(['DELIVERED', 'DUE', 'DISPUTED'])
    expect(rows[0]).toHaveTextContent('Mei')
    expect(within(rows[0]).getByRole('link', { name: 'Coffee week' })).toHaveAttribute('href', '/publications/p1')
    expect(within(rows[0]).getByTestId('digital-description')).toHaveTextContent('A coffee voucher')
    expect(within(rows[0]).getByTestId('digital-hint')).toHaveTextContent('…AAAA')
    expect(rows[0]).toHaveTextContent('100 Kudos')
    await waitFor(() => expect(within(rows[0]).getByTestId('digital-delivery')).toHaveTextContent('One code each from a pool'))
    await waitFor(() => expect(within(rows[0]).getByTestId('digital-status')).toHaveTextContent('Delivered'))
    expect(rows[0]).toHaveTextContent('Taker confirms by')
    expect(within(rows[0]).getByTestId('digital-opened')).toHaveTextContent('First shown')
    expect(rows[1]).toHaveTextContent('Send by')
    expect(within(rows[1]).queryByTestId('digital-hint')).toBeNull()
    expect(within(rows[2]).getByTestId('digital-dispute-note')).toHaveTextContent('Taker: The code was already used.')
    await expectAccessible()

    await userEvent.type(screen.getByTestId('digital-search'), 'mei{Enter}')
    await waitFor(() => expect(posted.some((p) => p.path === '/api/queries/qb.sponsor.digital-prizes'
      && (p.body.params as Record<string, unknown>)?.q === 'mei')).toBe(true))
    await userEvent.click(screen.getByTestId('digital-status-filter'))
    await userEvent.click(await screen.findByRole('option', { name: 'Disputed' }))
    await waitFor(() => expect(posted.some((p) => p.path === '/api/queries/qb.sponsor.digital-prizes'
      && JSON.stringify(p.body.filters) === JSON.stringify([{ field: 'status', op: 'eq', value: 'DISPUTED' }]))).toBe(true))
  })
})

describe('the redeem page (Q22b)', () => {
  const issued = (kind: string, key: string) => ({ status: 200, body: { output: { redeemKey: key, kind,
    issuedAt: '2026-10-20T01:00:00Z', expiresAt: kind === 'ROTATING' ? '2026-10-20T01:02:00Z' : null } } })
  const prize = (over: Record<string, unknown>) => ({ redemptionId: 'r1', code: 'C-ABCD1234', publicationId: 'p1',
    publicationName: 'Coffee week', takerName: 'Mei', amount: '100', description: 'A coffee at our counter',
    status: 'DUE', dueAt: '2026-10-20T00:00:00Z', expiresAt: '2026-11-19T00:00:00Z', claimKind: null, claimedAt: null,
    confirmBy: null, redeemedAt: null, ...over })

  it('shows the rotating code as a link into the app, and the printed one on request with its files', async () => {
    const { processCalls } = server({ processes: { QB_REDEEM_CODE_ISSUE: [issued('ROTATING', 'rot-key-1'),
      issued('PRINTED', 'print-key-1')] } })
    window.history.replaceState(null, '', '/redeem')
    render(<App />)
    const link = await screen.findByTestId('redeem-rotating-link')
    expect(link).toHaveTextContent(`${window.location.origin}/taker/redeem/rot-key-1`)
    await screen.findByTestId('redeem-rotating-image')
    expect(screen.getByTestId('redeem-rotating-expires')).toHaveTextContent('This code works until')
    expect(processCalls('QB_REDEEM_CODE_ISSUE')).toEqual([{ kind: 'ROTATING' }])
    expect(screen.queryByTestId('redeem-printed-link')).toBeNull()
    await userEvent.click(screen.getByTestId('redeem-printed-show'))
    expect(await screen.findByTestId('redeem-printed-link')).toHaveTextContent("/taker/redeem/print-key-1")
    await waitFor(() => expect(processCalls('QB_REDEEM_CODE_ISSUE')).toEqual([{ kind: 'ROTATING' }, { kind: 'PRINTED' }]))
    expect(screen.getByTestId('redeem-printed-png')).toBeEnabled()
    expect(screen.getByTestId('redeem-printed-poster')).toBeEnabled()
    expect(screen.getByTestId('redeem-today')).toHaveTextContent('Nothing collected yet today.')
  })

  it('looks up a Taker\'s pass by its digits and hands the prize over (Q89c)', async () => {
    const { processCalls } = server({ processes: {
      QB_REDEEM_CODE_ISSUE: [issued('ROTATING', 'rot-key-9')],
      QB_REDEMPTION_PASS_CHECK: [{ status: 200, body: { output: { passId: 'pass-1', redemptionId: 'r1',
        publicationName: 'Coffee week', description: 'A coffee at our counter', amount: 100, takerName: 'Mei',
        status: 'DUE', passExpiresAt: '2099-01-01T00:01:00Z' } } }],
      QB_REDEMPTION_PASS_REDEEM: [{ status: 200, body: { output: { redemptionId: 'r1', status: 'REDEEMED',
        revision: 2 } } }] } })
    window.history.replaceState(null, '', '/redeem')
    render(<App />)
    const section = await screen.findByTestId('redeem-customer-pass')
    expect(within(section).getByTestId('redeem-pass-read')).toBeDisabled()
    await userEvent.type(within(section).getByTestId('redeem-pass-digits'), '123 456')
    await userEvent.click(within(section).getByTestId('redeem-pass-read'))
    expect(await within(section).findByTestId('redeem-pass-description')).toHaveTextContent('A coffee at our counter')
    expect(within(section).getByTestId('redeem-pass-taker')).toHaveTextContent('Mei')
    expect(processCalls('QB_REDEMPTION_PASS_CHECK')).toEqual([{ typedDigits: '123456' }])
    await userEvent.click(within(section).getByTestId('redeem-pass-hand-over'))
    await waitFor(() => expect(processCalls('QB_REDEMPTION_PASS_REDEEM')).toEqual([{ passId: 'pass-1' }]))
    expect(await within(section).findByTestId('redeem-pass-next')).toBeInTheDocument()
    await expectAccessible()
  })

  it('lists the claims from the printed code and confirms or declines them, and shows every prize', async () => {
    const { processCalls } = server({
      redemptions: [prize({ status: 'CLAIMED', claimKind: 'PRINTED', claimedAt: '2026-10-20T01:00:00Z',
        confirmBy: '2099-01-01T00:10:00Z' }), prize({ redemptionId: 'r2', code: 'C-00000002', takerName: 'Aki',
        status: 'REDEEMED', redeemedAt: '2026-10-20T00:30:00Z' })],
      processes: { QB_REDEEM_CODE_ISSUE: [issued('ROTATING', 'rot-key-2')],
        QB_REDEMPTION_CONFIRM: [{ status: 200, body: { output: { redemptionId: 'r1', status: 'REDEEMED', revision: 2 } } }] },
    })
    window.history.replaceState(null, '', '/redeem')
    render(<App />)
    const claim = await screen.findByTestId('redeem-claim')
    expect(claim).toHaveTextContent('C-ABCD1234')
    expect(claim).toHaveTextContent('Mei')
    expect(claim).toHaveTextContent('A coffee at our counter')
    await userEvent.click(within(claim).getByTestId('redeem-claim-confirm'))
    await waitFor(() => expect(processCalls('QB_REDEMPTION_CONFIRM')).toEqual([{ redemptionId: 'r1' }]))
    const rows = await screen.findAllByTestId('redemption-row')
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.getAttribute('data-status'))).toEqual(['CLAIMED', 'REDEEMED'])
    await waitFor(() => expect(within(rows[1]).getByTestId('redemption-status')).toHaveTextContent('Collected'))
  })

  it('names who handed each prize over, filters by them and sums them up (Q39, Q74)', async () => {
    const { posted } = server({
      redemptions: [prize({ status: 'REDEEMED', redeemedAt: '2026-10-20T00:30:00Z', redeemedByName: 'Kai',
        redeemedBy: 'kai-id', handledBySelf: false }),
      prize({ redemptionId: 'r2', code: 'C-00000002', status: 'REDEEMED', redeemedAt: '2026-10-20T00:40:00Z',
        redeemedByName: null, redeemedBy: 'u2', handledBySelf: true }),
      prize({ redemptionId: 'r3', code: 'C-00000003', status: 'DUE' })],
      handlers: [
        { handlerId: 'kai-id', self: false, name: 'Kai', todayCount: 1, todayValue: 300, weekCount: 4,
          weekValue: 1200, monthCount: 9, monthValue: 2700, totalCount: 20, totalValue: 6000, zone: 'Asia/Tokyo' },
        { handlerId: 'u2', self: true, name: null, todayCount: 1, todayValue: 300, weekCount: 1, weekValue: 300,
          monthCount: 1, monthValue: 300, totalCount: 1, totalValue: 300, zone: 'Asia/Tokyo' }],
      processes: { QB_REDEEM_CODE_ISSUE: [issued('ROTATING', 'rot-key-3')] },
    })
    window.history.replaceState(null, '', '/redeem')
    render(<App />)
    const rows = await screen.findAllByTestId('redemption-row')
    expect(within(rows[0]).getByTestId('redemption-staff')).toHaveTextContent('Kai')
    expect(within(rows[1]).getByTestId('redemption-staff')).toHaveTextContent('You')
    expect(within(rows[2]).queryByTestId('redemption-staff')).toBeNull()
    // The figures by handler.
    const handlers = await screen.findAllByTestId('redeem-handler-row')
    expect(handlers[0]).toHaveTextContent('Kai')
    expect(handlers[0]).toHaveTextContent('20 prizes')
    expect(handlers[1]).toHaveTextContent('You')
    expect(screen.getByTestId('redeem-handlers')).toHaveTextContent('Asia/Tokyo')
    // Only Kai's.
    await userEvent.click(screen.getByTestId('redemption-handler-filter'))
    await userEvent.click(await screen.findByRole('option', { name: 'Kai' }))
    await waitFor(() => expect(screen.getAllByTestId('redemption-row')).toHaveLength(1))
    expect(posted.some((p) => p.path === '/api/queries/qb.sponsor.redemptions'
      && (p.body.params as Record<string, unknown>)?.handledBy === 'kai-id')).toBe(true)
    await expectAccessible()
  })
})

describe('the staff (Q39)', () => {
  const KAI = '01a0f4fe-4660-7000-8000-000000000001'
  const found = (onStaff: boolean) => ({ status: 200, body: { output: { userId: KAI, displayName: 'Kai', onStaff } } })
  const done = { status: 200, body: { output: { userId: KAI, changed: true } } }

  it('looks an ID up, shows whose it is and adds them; the list shows the staff', async () => {
    const { processCalls } = server({ processes: { QB_SPONSOR_STAFF_FIND: [found(false)], QB_SPONSOR_STAFF_ADD: [done] } })
    window.history.replaceState(null, '', '/staff')
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('staff-list')).toHaveTextContent('No staff yet.'))
    await userEvent.type(screen.getByLabelText('Their staff code or ID'), `  ${KAI} `)
    await userEvent.click(screen.getByTestId('staff-find'))
    expect(await screen.findByTestId('staff-candidate')).toHaveTextContent('This ID is Kai.')
    expect(processCalls('QB_SPONSOR_STAFF_FIND')).toEqual([{ userId: KAI }])
    await userEvent.click(screen.getByRole('button', { name: 'Add Kai' }))
    await waitFor(() => expect(processCalls('QB_SPONSOR_STAFF_ADD')).toEqual([{ userId: KAI }]))
    await waitFor(() => expect(screen.queryByTestId('staff-candidate')).toBeNull())
    await expectAccessible()
  })

  it('says the server\'s reason for an ID that cannot be added, and offers no button for one already added', async () => {
    server({ processes: { QB_SPONSOR_STAFF_FIND: [{ status: 422, body: { title: 'Rejected', status: 422,
      detail: 'This ID is not a Taker\'s.', violations: [{ field: 'userId', ruleCode: 'QB_STAFF_NOT_A_TAKER',
        message: 'This ID is not a Taker\'s.' }] } }, found(true)] } })
    window.history.replaceState(null, '', '/staff')
    render(<App />)
    await userEvent.type(await screen.findByLabelText('Their staff code or ID'), 'nobody')
    await userEvent.click(screen.getByTestId('staff-find'))
    expect(await screen.findByTestId('staff-find-failed')).toHaveTextContent("This ID is not a Taker's.")
    await userEvent.clear(screen.getByLabelText('Their staff code or ID'))
    await userEvent.type(screen.getByLabelText('Their staff code or ID'), KAI)
    await userEvent.click(screen.getByTestId('staff-find'))
    expect(await screen.findByTestId('staff-candidate')).toHaveTextContent('Kai is already on your staff.')
    expect(screen.queryByTestId('staff-add-confirm')).toBeNull()
  })

  it('takes the staff code from the Taker\'s account page as well as their ID (Q121e)', async () => {
    const { processCalls } = server({ processes: { QB_SPONSOR_STAFF_FIND: [found(false)], QB_SPONSOR_STAFF_ADD: [done] } })
    window.history.replaceState(null, '', '/staff')
    render(<App />)
    const input = await screen.findByLabelText('Their staff code or ID')
    expect(input).toHaveAccessibleDescription('The staff code on their account page in the app (ST-XXXX-XX), or their ID.')
    await userEvent.type(input, ' ST-8K2F-4Q ')
    await userEvent.click(screen.getByTestId('staff-find'))
    expect(await screen.findByTestId('staff-candidate')).toHaveTextContent('Kai')
    // The server tells the code from an ID; the one added is the user it names.
    expect(processCalls('QB_SPONSOR_STAFF_FIND')).toEqual([{ userId: 'ST-8K2F-4Q' }])
    await userEvent.click(screen.getByRole('button', { name: 'Add Kai' }))
    await waitFor(() => expect(processCalls('QB_SPONSOR_STAFF_ADD')).toEqual([{ userId: KAI }]))
  })

  it('removes a staff member after the Sponsor confirms', async () => {
    const { processCalls } = server({ staff: [{ userId: KAI, displayName: 'Kai', addedAt: '2026-10-20T00:00:00Z' }],
      processes: { QB_SPONSOR_STAFF_REMOVE: [done] } })
    window.history.replaceState(null, '', '/staff')
    render(<App />)
    const row = await screen.findByTestId('staff-row')
    expect(row).toHaveTextContent('Kai')
    expect(row).toHaveTextContent(KAI)
    await expectAccessible()
    await userEvent.click(within(row).getByTestId('staff-remove'))
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(processCalls('QB_SPONSOR_STAFF_REMOVE')).toEqual([{ userId: KAI }]))
  })

  it('shows the staff as cards on request: the name as the title, the ID under it, the removal at the foot (Q80)', async () => {
    server({ staff: [{ userId: KAI, displayName: 'Kai', addedAt: '2026-10-20T00:00:00Z' }] })
    window.history.replaceState(null, '', '/staff')
    render(<App />)
    await screen.findByTestId('staff-row')
    await userEvent.click(within(screen.getByTestId('data-table-view')).getByRole('radio', { name: 'Cards' }))
    const card = await screen.findByTestId('staff-row')
    expect(card).toHaveAttribute('data-slot', 'data-table-card')
    expect(card.querySelector('[data-slot="data-table-card-title"]')).toHaveTextContent('Kai')
    expect(card).toHaveTextContent(KAI)
    expect(within(card).getByTestId('staff-remove')).toBeInTheDocument()
    window.localStorage.clear()
  })
})

describe('the tabs of a submitted publication (F-F3c)', () => {
  const LIVE = { ...DRAFT, status: 'LIVE', revision: 6, budgetCap: '1000', maxReward: '100', maxSpend: '1000',
    entryFee: 30, audience: 'INVITED' }
  const open = async (path: string, publication: Record<string, unknown> = LIVE) => {
    server({ publication })
    window.history.replaceState(null, '', path)
    render(<App />)
    return screen.findByTestId('publication-view')
  }

  it('is one page of sections, the live figures first, each old tab address opening its section (Q119c)', async () => {
    const view = await open('/publications/p1')
    const outline = within(screen.getByTestId('editor-outline'))
    expect(outline.getAllByRole('link').map((link) => link.getAttribute('data-testid'))).toEqual(['outline-live',
      'outline-overview', 'outline-questions', 'outline-rewards', 'outline-audience', 'outline-share', 'outline-fees'])
    // Live first: answered, passed, prizes given of the most, the time; the other parts are closed.
    expect(view).toHaveAttribute('data-tab', 'live')
    expect(await screen.findByTestId('publication-live')).toBeInTheDocument()
    expect(screen.getByTestId('live-prizes')).toBeInTheDocument()
    expect(screen.queryByTestId('summary-audience')).toBeNull()
    expect(screen.getByTestId('publication-status')).toBeInTheDocument()
    expect(screen.getByTestId('publication-pause')).toBeInTheDocument()
    expect(screen.getByTestId('publication-analytics-link')).toBeInTheDocument()
    await expectAccessible()
    // The overview: the entry fee's income, the dates.
    await userEvent.click(screen.getByTestId('tab-overview'))
    expect(screen.getByTestId('summary-entry-fee')).toHaveTextContent('30 Kudos')
    expect(screen.getByTestId('publication-entry-fees')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-live')).toBeNull()
    cleanup()
    // An old tab's address opens its section.
    const audience = await open('/publications/p1/audience')
    expect(audience).toHaveAttribute('data-tab', 'audience')
    expect(await screen.findByTestId('summary-audience')).toHaveTextContent('Invited e-mail addresses only')
  })

  it('opens one section at a time, each showing its blocks', async () => {
    await open('/publications/p1')
    await userEvent.click(screen.getByTestId('tab-questions'))
    expect(await screen.findByTestId('publication-version')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('tab-audience'))
    expect(await screen.findByTestId('summary-audience')).toHaveTextContent('Invited e-mail addresses only')
    expect(await screen.findByTestId('invitations')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-version')).toBeNull()
    await userEvent.click(screen.getByTestId('tab-rewards'))
    expect(await screen.findByTestId('summary-reward-method')).toBeInTheDocument()
    expect(screen.getByTestId('summary-max-spend')).toHaveTextContent('1,000 Kudos')
    expect(screen.queryByTestId('invitations')).toBeNull()
    await userEvent.click(screen.getByTestId('tab-fees'))
    expect(await screen.findByTestId('publication-fees-hint')).toBeInTheDocument()
    expect(screen.queryByTestId('summary-max-spend')).toBeNull()
    await expectAccessible()
  })

  it('shows what its submission set aside and what became of it, on the fees tab (F-M5)', async () => {
    server({ publication: LIVE, prepayments: [
      { prepaymentId: 'pp1', purpose: 'AUDIENCE', mode: 'PREPAID', amount: 1000, remaining: 400, status: 'OPEN',
        frozenAt: '2026-10-14T01:00:00Z', chargedAt: '2026-10-15T01:00:00Z', releasedAt: null, releaseReason: null },
      { prepaymentId: 'pp2', purpose: 'DISTRIBUTION', mode: 'PREPAID', amount: 500, remaining: 500, status: 'RELEASED',
        frozenAt: '2026-10-10T01:00:00Z', chargedAt: null, releasedAt: '2026-10-12T01:00:00Z',
        releaseReason: 'WITHDRAWN' }] })
    window.history.replaceState(null, '', '/publications/p1/fees')
    render(<App />)
    const section = await screen.findByTestId('publication-prepayments')
    const rows = within(section).getAllByTestId('publication-prepayment')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Audience rules')
    expect(rows[0]).toHaveTextContent('Set aside 1,000 Kudos, left 400 Kudos')
    expect(within(rows[0]).getByTestId('publication-prepayment-charged')).toHaveTextContent('Charged 600 Kudos')
    expect(within(rows[0]).getByTestId('publication-prepayment-state')).toHaveTextContent('Held')
    expect(rows[1]).toHaveAttribute('data-status', 'RELEASED')
    expect(within(rows[1]).getByTestId('publication-prepayment-state')).toHaveTextContent('Given back (you withdrew it)')
    expect(section).toHaveTextContent('A prepayment is not a fee')
    await expectAccessible()
  })

  it('lists the credit notes of the publication, filtered by it, on the fees tab (F-M7)', async () => {
    const { posted } = server({ publication: LIVE, creditNotes: [
      { creditNoteId: 'cn1', creditNoteNo: 'QBC-2026-00001', invoiceNo: 'QBF-2026-00001', publicationId: 'p1',
        reason: 'AUDIENCE_UNUSED', endReason: 'WITHDRAWN', usedDays: 3, amount: '400', tax: '40', total: '440',
        refundedCash: '100', refundedCredit: '340', voidedCredit: '40', used: '0', creditLeft: '340',
        issuedAt: '2026-11-05T00:00:00Z', documentNo: null }] })
    window.history.replaceState(null, '', '/publications/p1/fees')
    render(<App />)
    const section = await screen.findByTestId('publication-credit-notes')
    const row = within(section).getByTestId('publication-credit-note')
    expect(within(row).getByTestId('publication-credit-note-number')).toHaveTextContent('QBC-2026-00001')
    expect(row).toHaveTextContent('Days used: 3')
    expect(row).toHaveTextContent('Credit note 440 Kudos (400 Kudos and tax 40 Kudos)')
    expect(within(row).getByTestId('publication-credit-note-given-back'))
      .toHaveTextContent('Given back: cash 100 Kudos, credit 340 Kudos · of which 40 Kudos voided, past its date')
    const asked = posted.find((p) => p.path === '/api/queries/qb.sponsor.fee-credit-notes')
    expect(asked?.body).toMatchObject({ filters: [{ field: 'publicationId', op: 'eq', value: 'p1' }] })
    await expectAccessible()
  })

  it('shows no credit note section while there are none (F-M7)', async () => {
    await open('/publications/p1/fees')
    expect(await screen.findByTestId('publication-fees-hint')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-credit-notes')).toBeNull()
  })

  it('shows the distribution fee: the price per start, the starts since the last settlement and each month (F-M6)',
    async () => {
      server({ publication: LIVE,
        distribution: { unit: 1, atFloor: true, starts: 5, settledStarts: 3, pendingStarts: 2, charged: 3,
          pendingEstimate: 2, settlements: 1, finalSettled: false },
        distributionSettlements: [{ settlementId: 's1', period: '2026-10', starts: 3, toStarts: 3, unit: 1,
          atFloor: true, amount: 3, tax: 0, total: 3, final: false, chargeId: 'c1',
          settledAt: '2026-11-01T15:37:00Z' }] })
      window.history.replaceState(null, '', '/publications/p1/fees')
      render(<App />)
      const section = await screen.findByTestId('publication-distribution')
      expect(within(section).getByTestId('publication-distribution-unit')).toHaveTextContent(
        '(1 Kudos a start, the least price)')
      expect(within(section).getByTestId('publication-distribution-pending')).toHaveTextContent(
        '2 people started since the last settlement: about 2 Kudos so far')
      expect(await within(section).findByTestId('publication-distribution-settlement')).toHaveTextContent(
        '2026-10: 3 people, 3 Kudos and tax 0 Kudos')
      expect(section).toHaveTextContent('Takers get every reward you set')
      await expectAccessible()
    })

  it('shows no distribution section for a publication without a price per start (F-M6)', async () => {
    server({ publication: LIVE, distribution: { unit: null, atFloor: false, starts: 0, settledStarts: 0,
      pendingStarts: 0, charged: 0, pendingEstimate: 0, settlements: 0, finalSettled: false } })
    window.history.replaceState(null, '', '/publications/p1/fees')
    render(<App />)
    expect(await screen.findByTestId('publication-fees-hint')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-distribution')).toBeNull()
  })

  it('shows no prepayment section while there are no rows (F-M5)', async () => {
    await open('/publications/p1/fees')
    expect(await screen.findByTestId('publication-fees-hint')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-prepayments')).toBeNull()
  })

  it('shows the share link and the QR code on its tab, as in the dialog', async () => {
    await open('/publications/p1/share')
    expect(await screen.findByTestId('publication-share-panel')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('publication-qr-link')).toHaveTextContent(shareLink('p1', 'zh')))
    expect(await screen.findByTestId('publication-qr-image')).toBeInTheDocument()
    expect(screen.getByTestId('publication-qr-poster')).toBeEnabled()
    expect(screen.queryByTestId('publication-qr-dialog')).toBeNull()
    expect(screen.getByTestId('tab-share')).toHaveAttribute('aria-expanded', 'true')
    await expectAccessible()
  })

  it('sends the address of a tab of a draft back to the draft, which keeps the wizard', async () => {
    server({ publication: DRAFT })
    window.history.replaceState(null, '', '/publications/p1/rewards')
    render(<App />)
    expect(await screen.findByTestId('publication-wizard')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/publications/p1')
    expect(screen.queryByTestId('page-tab-rewards')).toBeNull()
  })
})

describe('a submitted publication', () => {
  it('is shown frozen, and pauses after the Sponsor confirms', async () => {
    const pausedOut = { status: 200, body: { output: { publicationId: 'p1', status: 'PAUSED', revision: 7,
      approval: null, approvalRequestId: null } } }
    const { processCalls, publication } = server({ publication: { ...DRAFT, status: 'LIVE', revision: 6,
      budgetCap: '1000', maxReward: '100', maxSpend: '1000' }, processes: { QB_PUBLICATION_PAUSE: [pausedOut] } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    const view = await screen.findByTestId('publication-view')
    expect(view).toHaveTextContent('Coffee week')
    // F-F3c: the money is under the rewards tab.
    await userEvent.click(screen.getByTestId('tab-rewards'))
    expect(await screen.findByTestId('summary-max-spend')).toHaveTextContent('1,000 Kudos')
    expect(screen.queryByTestId('publication-wizard')).toBeNull()
    expect(screen.queryByTestId('publication-delete')).toBeNull()

    publication.current = { ...DRAFT, status: 'PAUSED', revision: 7, pausedAt: '2026-10-14T03:00:00Z' }
    await userEvent.click(screen.getByTestId('publication-pause'))
    await userEvent.click(await screen.findByRole('button', { name: 'Pause' }))
    await waitFor(() => expect(screen.getByTestId('publication-view')).toHaveAttribute('data-status', 'PAUSED'))
    expect(processCalls('QB_PUBLICATION_PAUSE')).toEqual([{ publicationId: 'p1' }])
    expect(screen.getByTestId('publication-resume')).toBeInTheDocument()
  })

  it('copies the share link of a live publication (Q15), and offers none once it is paused', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    server({ publication: { ...DRAFT, status: 'LIVE', revision: 6, budgetCap: '1000', maxReward: '100',
      maxSpend: '1000' } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-share'))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/taker/p/p1?lang=zh`))
    expect(shareLink('a b', null, 'https://quizbuks.com')).toBe('https://quizbuks.com/taker/p/a%20b')
    expect(shareLink('a b', 'zh', 'https://quizbuks.com')).toBe('https://quizbuks.com/taker/p/a%20b?lang=zh')
  })

  it('shows the QR code of a live publication with its link, and saves the poster (Q21)', async () => {
    const saved: string[] = []
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      fillRect() {}, fillText() {}, drawImage() {}, measureText: (text: string) => ({ width: text.length * 60 }),
    }) as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(new Blob(['png'])))
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:qr')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download)
    })
    server({ publication: { ...DRAFT, status: 'LIVE', revision: 6, budgetCap: '1000', maxReward: '100',
      maxSpend: '1000' } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-qr'))
    const dialog = await screen.findByTestId('publication-qr-dialog')
    const image = await within(dialog).findByTestId('publication-qr-image')
    expect(decodeURIComponent(image.getAttribute('src')!.split(',')[1]))
      .toBe(`<svg>${window.location.origin}/taker/p/p1?lang=zh</svg>`)
    expect(image).toHaveAccessibleName('QR code leading to Coffee week')
    expect(within(dialog).getByTestId('publication-qr-link')).toHaveTextContent(`${window.location.origin}/taker/p/p1?lang=zh`)

    await userEvent.click(within(dialog).getByTestId('publication-qr-poster'))
    await waitFor(() => expect(saved).toEqual(['Coffee week poster.png']))
    await userEvent.click(within(dialog).getByTestId('publication-qr-svg'))
    await waitFor(() => expect(saved).toEqual(['Coffee week poster.png', 'Coffee week QR.svg']))
    await userEvent.click(within(dialog).getByTestId('publication-qr-png'))
    await waitFor(() => expect(saved).toEqual(['Coffee week poster.png', 'Coffee week QR.svg', 'Coffee week QR.png']))
  })

  it('shares the link in each language the publication offers, its name in it (Q73b)', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null)
    server({ publication: { ...DRAFT, status: 'LIVE', revision: 6, languages: 'zh,ja',
      translations: JSON.stringify({ ja: { name: { text: 'コーヒー週間', hash: 'h' } } }) } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-qr'))
    const dialog = await screen.findByTestId('publication-qr-dialog')
    expect(within(dialog).getByTestId('publication-qr-link')).toHaveTextContent('/taker/p/p1?lang=zh')
    await userEvent.click(within(within(dialog).getByTestId('publication-qr-language'))
      .getByRole('radio', { name: '日本語' }))
    expect(within(dialog).getByTestId('publication-qr-link')).toHaveTextContent('/taker/p/p1?lang=ja')
    expect(await within(dialog).findByTestId('publication-qr-image')).toHaveAccessibleName('QR code leading to コーヒー週間')
  })

  it('offers no share link for a paused publication', async () => {
    server({ publication: { ...DRAFT, status: 'PAUSED', revision: 7, pausedAt: '2026-10-14T03:00:00Z' } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    expect(await screen.findByTestId('publication-view')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-share')).toBeNull()
    expect(screen.queryByTestId('publication-qr')).toBeNull()
  })

  it('says an administrator paused it, with the reason, and offers no resume (Q10b)', async () => {
    server({ publication: { ...DRAFT, status: 'PAUSED', revision: 8, pausedAt: '2026-10-14T03:00:00Z',
      pausedBy: 'ADMIN', adminReason: 'Reported as misleading' } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    expect(await screen.findByTestId('publication-admin-notice')).toHaveTextContent('Paused by QuizBuks')
    expect(screen.getByTestId('publication-admin-reason')).toHaveTextContent('Reason: Reported as misleading')
    expect(screen.queryByTestId('publication-resume')).toBeNull()
    expect(screen.queryByTestId('publication-pause')).toBeNull()
    // Taken down: not copied either (review M-d).
    expect(screen.queryByTestId('publication-copy')).toBeNull()
  })

  it('words the pause of a ban without the ban\'s reason (Q10b, review L3)', async () => {
    server({ publication: { ...DRAFT, status: 'PAUSED', revision: 8, pausedAt: '2026-10-14T03:00:00Z',
      pausedBy: 'ADMIN', adminReason: 'QB_ACCOUNT_SUSPENDED' } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    expect(await screen.findByTestId('publication-admin-reason'))
      .toHaveTextContent('Reason: Your account was suspended.')
  })

  it('says an administrator ended it', async () => {
    server({ publication: { ...DRAFT, status: 'ENDED', revision: 8, endedAt: '2026-10-14T03:00:00Z',
      endReason: 'ADMIN', adminReason: 'Fraudulent' } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    expect(await screen.findByTestId('publication-admin-notice')).toHaveTextContent('Ended by QuizBuks')
    expect(screen.getByTestId('publication-admin-reason')).toHaveTextContent('Fraudulent')
  })

  it('says so when the publication is not the Sponsor\'s', async () => {
    server({ publication: null })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    expect(await screen.findByText('This publication does not exist or is not yours.')).toBeInTheDocument()
  })
})

describe('customer matching (Q47)', () => {
  const audienceSaved = (revision: number) => ({ status: 200, body: { output: { publicationId: 'p1', status: 'DRAFT',
    revision, approval: null, approvalRequestId: null } } })

  it('lists the conditions as rows, the regions first, and adds or removes one (Q119c)', async () => {
    server({ conditions: [{ publicationId: 'p1', criterionKey: 'age', minValue: 20, maxValue: 39 }] })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    const rows = await screen.findByRole('list', { name: 'Conditions' })
    await within(rows).findByTestId('audience-age')
    const items = within(rows).getAllByRole('listitem')
    expect(within(items[0]).getByTestId('publication-regions')).toBeInTheDocument()
    expect(items[1]).toHaveTextContent(/Age.*Taker's profile.*between/)
    // What is not used yet is offered under where it comes from.
    const offered = screen.getByRole('group', { name: "From the Taker's profile" })
    expect(within(offered).getAllByRole('button').map((b) => b.textContent))
      .toEqual(['Gender', 'Occupation', 'Interests'])
    await userEvent.click(screen.getByTestId('audience-gender-on'))
    expect(within(rows).getByTestId('audience-gender')).toHaveTextContent('is one of')
    await userEvent.click(screen.getByRole('button', { name: 'Remove the condition on Age' }))
    expect(within(rows).queryByTestId('audience-age')).toBeNull()
    expect(within(offered).getByTestId('audience-age-on')).toBeEnabled()
    await expectAccessible()
  })

  it('offers the Sponsor\'s custom items as conditions, with a number compared and the takers left (Q119d)', async () => {
    const cups = { itemId: 'i1', criterionKey: 'c-cups', answerKind: 'NUMBER', question: JSON.stringify({ en: 'Cups a week?' }),
      unit: JSON.stringify({ en: 'cups' }), options: '[]', minValue: 0, maxValue: 50, breaks: null, status: 'ACTIVE',
      sortOrder: 10, revision: 1, figures: null, countedAt: null, usedBy: null }
    const teas = { ...cups, itemId: 'i2', criterionKey: 'c-teas', answerKind: 'MULTI',
      question: JSON.stringify({ en: 'Which teas?' }), unit: null, minValue: null, maxValue: null, sortOrder: 20,
      options: JSON.stringify([{ code: 'o1', name: { en: 'Green' } }, { code: 'o2', name: { en: 'Black' } }]) }
    const { processCalls } = server({
      customItems: [cups, teas],
      processes: {
        QB_PUBLICATION_SAVE: [saved(4)],
        QB_PUBLICATION_AUDIENCE_SAVE: [audienceSaved(5)],
        QB_AUDIENCE_COUNT: [{ status: 200, body: { output: { count: 120, fewerThan: null, steps: [
          { key: 'c-cups', count: 300, fewerThan: null }, { key: 'c-teas', count: null, fewerThan: 20 }] } } }],
      },
    })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    const custom = await screen.findByTestId('audience-add-custom')
    expect(within(custom).getAllByRole('button').map((b) => b.textContent)).toEqual(['Cups a week?', 'Which teas?'])
    expect(within(custom).getByTestId('audience-new-item')).toHaveAttribute('href', '/scholars/custom-items')
    await userEvent.click(screen.getByTestId('audience-c-cups-on'))
    // A number: at least, its upper bound the item's own.
    await userEvent.clear(screen.getByTestId('audience-c-cups-min'))
    await userEvent.type(screen.getByTestId('audience-c-cups-min'), '3')
    expect(screen.queryByTestId('audience-c-cups-max')).toBeNull()
    await userEvent.click(screen.getByTestId('audience-c-teas-on'))
    await userEvent.click(screen.getByTestId('audience-c-teas-o2'))
    expect(screen.getByTestId('audience-prompt-note')).toBeInTheDocument()
    await expectAccessible()
    await userEvent.click(screen.getByTestId('audience-count-button'))
    expect(await screen.findByTestId('audience-c-cups-left')).toHaveTextContent('300 left')
    expect(screen.getByTestId('audience-c-teas-left')).toHaveTextContent('Fewer than 20 left')
    expect(processCalls('QB_PUBLICATION_AUDIENCE_SAVE')[0]).toMatchObject({ criteria: [
      { key: 'c-cups', min: 3, max: 50 }, { key: 'c-teas', options: ['o2'] }] })
    expect(processCalls('QB_AUDIENCE_COUNT')).toEqual([{ publicationId: 'p1', order: ['c-cups', 'c-teas'] }])
  })

  it('shows the stored conditions, saves them with the draft, and counts the Takers rounded', async () => {
    const { processCalls } = server({
      conditions: [{ publicationId: 'p1', criterionKey: 'age', minValue: 20, maxValue: 39 }],
      processes: {
        QB_PUBLICATION_SAVE: [saved(4), saved(6)],
        QB_PUBLICATION_AUDIENCE_SAVE: [audienceSaved(5), audienceSaved(7)],
        QB_AUDIENCE_COUNT: [{ status: 200, body: { output: { count: null, fewerThan: 20 } } },
          { status: 200, body: { output: { count: 120, fewerThan: null } } }],
      },
    })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    const age = await screen.findByTestId('audience-age')
    expect(await within(age).findByTestId('audience-age-min')).toHaveValue('20')
    expect(within(age).getByTestId('audience-age-max')).toHaveValue('39')
    // Nothing chosen of gender until it is switched on.
    expect(screen.queryByTestId('audience-gender-FEMALE')).toBeNull()
    await userEvent.click(screen.getByTestId('audience-gender-on'))
    await userEvent.click(screen.getByTestId('audience-gender-NO_ANSWER'))
    await userEvent.click(screen.getByTestId('audience-gender-FEMALE'))
    await expectAccessible()

    // Counting saves the draft and its conditions first, then counts what is stored.
    await userEvent.click(screen.getByTestId('audience-count-button'))
    expect(await screen.findByTestId('audience-count-result')).toHaveTextContent('Fewer than 20 Takers')
    expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1)
    expect(processCalls('QB_PUBLICATION_AUDIENCE_SAVE')).toEqual([{ publicationId: 'p1', baseRevision: 4, criteria: [
      { key: 'gender', options: ['FEMALE', 'NO_ANSWER'] }, { key: 'age', min: 20, max: 39 }] }])
    // Q119d: in the order shown, for the takers left after each condition.
    expect(processCalls('QB_AUDIENCE_COUNT')).toEqual([{ publicationId: 'p1', order: ['gender', 'age'] }])

    // A change clears the count; the next save carries the revision the conditions' save answered.
    await userEvent.click(screen.getByTestId('audience-age-off'))
    expect(screen.getByTestId('audience-count-result')).toBeEmptyDOMElement()
    await userEvent.click(screen.getByTestId('audience-count-button'))
    await waitFor(() => expect(screen.getByTestId('audience-count-result')).toHaveTextContent('About 120 Takers'))
    expect(processCalls('QB_PUBLICATION_SAVE')[1]).toMatchObject({ baseRevision: 5 })
    expect(processCalls('QB_PUBLICATION_AUDIENCE_SAVE')[1]).toEqual({ publicationId: 'p1', baseRevision: 6, criteria: [
      { key: 'gender', options: ['FEMALE', 'NO_ANSWER'] }] })

    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(3))
    await openSection('check')
    expect(await screen.findByTestId('summary-conditions')).toHaveTextContent('Gender: Female, Prefer not to say')
  })

  it('asks for an option before sending, and keeps the draft\'s revision when the conditions are refused', async () => {
    const refused = { status: 422, body: { detail: 'Refused', violations: [{ field: 'criteria[0].options',
      ruleCode: 'QB_AUDIENCE_OPTION', message: 'Not an option of this criterion.' }] } }
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [saved(4), saved(6)],
      QB_PUBLICATION_AUDIENCE_SAVE: [refused, audienceSaved(7)] } })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    await userEvent.click(await screen.findByTestId('audience-interest-on'))
    await userEvent.click(screen.getByTestId('publication-save'))
    // Switched on without an option: nothing is sent.
    expect(processCalls('QB_PUBLICATION_SAVE')).toEqual([])
    await userEvent.click(screen.getByTestId('audience-interest-PETS'))
    await userEvent.click(screen.getByTestId('publication-save'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_AUDIENCE_SAVE')).toHaveLength(1))
    expect(await screen.findByTestId('publication-save-problems')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('publication-save'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(2))
    // The draft's save went through the first time: the second carries its revision, not a stale one.
    expect(processCalls('QB_PUBLICATION_SAVE')[1]).toMatchObject({ baseRevision: 4 })
    expect(screen.queryByTestId('publication-stale')).toBeNull()
  })
})

describe('condition fees (Q47c)', () => {
  const rules = (dailyPrice: number) => [
    { ruleKey: 'gender', enabled: true, billable: true, sortOrder: 10, dailyPrice },
    { ruleKey: 'age', enabled: true, billable: false, sortOrder: 20, dailyPrice: 0 },
    { ruleKey: 'occupation', enabled: true, billable: true, sortOrder: 30, dailyPrice: 0 },
    { ruleKey: 'interest', enabled: false, billable: true, sortOrder: 40, dailyPrice: 0 },
  ]
  const quote = (fee: Record<string, unknown>, dailyPrice = 100) => ({ status: 200, body: { output: {
    quote: { enabled: true, owner: 'direct', days: 7, items: [], subtotal: 0, minimumFee: 0, fee: 0, ...fee },
    rules: rules(dailyPrice) } } })

  it('shows the daily prices, closes the closed rule, and the fee the server quotes, read again after a save', async () => {
    const { processCalls } = server({
      processes: {
        QB_PUBLICATION_SAVE: [saved(4)],
        QB_PUBLICATION_AUDIENCE_SAVE: [{ status: 200, body: { output: { publicationId: 'p1', status: 'DRAFT',
          revision: 5, approval: null, approvalRequestId: null } } }],
        QB_AUDIENCE_FEE_QUOTE: [quote({}),
          quote({ items: [{ ruleKey: 'gender', dailyPrice: 100 }], subtotal: 700, minimumFee: 1000, fee: 1000 })],
      },
    })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    expect(await screen.findByTestId('audience-gender-price')).toHaveTextContent('100')
    // Not charged for: no price.
    expect(screen.queryByTestId('audience-age-price')).toBeNull()
    expect(screen.getByTestId('audience-interest-closed')).toBeInTheDocument()
    expect(screen.getByTestId('audience-interest-on')).toBeDisabled()
    expect(screen.getByTestId('audience-fee-none')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('audience-gender-on'))
    await userEvent.click(screen.getByTestId('audience-gender-FEMALE'))
    await expectAccessible()
    await userEvent.click(screen.getByTestId('publication-save'))
    expect(await screen.findByTestId('audience-fee-total')).toHaveTextContent('1,000')
    expect(screen.getByTestId('audience-fee-line')).toHaveTextContent('100 Kudos × 7 days')
    expect(screen.getByTestId('audience-fee-minimum')).toBeInTheDocument()
    // F-M7: charged by the day, with no promise of a refund.
    expect(screen.getByTestId('audience-fee')).toHaveTextContent('charged by the day')
    expect(screen.getByTestId('audience-fee')).toHaveTextContent('do not count on a refund')
    expect(processCalls('QB_AUDIENCE_FEE_QUOTE')).toEqual([{ publicationId: 'p1' }, { publicationId: 'p1' }])
  })

  it('charges each custom item as a line of its own, named by its question (Q119d §9)', async () => {
    const cups = { itemId: 'i1', criterionKey: 'c-cups', answerKind: 'NUMBER', question: JSON.stringify({ en: 'Cups a week?' }),
      unit: null, options: '[]', minValue: 0, maxValue: 50, breaks: null, status: 'ACTIVE', sortOrder: 10, revision: 1,
      figures: null, countedAt: null, usedBy: null }
    const teas = { ...cups, itemId: 'i2', criterionKey: 'c-teas', answerKind: 'MULTI',
      question: JSON.stringify({ en: 'Which teas?' }), maxValue: null, sortOrder: 20,
      options: JSON.stringify([{ code: 'o1', name: { en: 'Green' } }]) }
    server({ customItems: [cups, teas], processes: { QB_AUDIENCE_FEE_QUOTE: [quote({ items: [
      { ruleKey: 'gender', criterionKey: 'gender', dailyPrice: 100 },
      { ruleKey: 'custom', criterionKey: 'c-cups', dailyPrice: 30 },
      { ruleKey: 'custom', criterionKey: 'c-teas', dailyPrice: 30 }], subtotal: 1120, fee: 1120 })] } })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    await waitFor(() => expect(screen.getAllByTestId('audience-fee-line')).toHaveLength(3))
    const lines = screen.getAllByTestId('audience-fee-line')
    expect(lines[0]).toHaveTextContent('Gender: 100 Kudos × 7 days')
    expect(lines[1]).toHaveTextContent('Custom items · Cups a week?: 30 Kudos × 7 days')
    expect(lines[2]).toHaveTextContent('Custom items · Which teas?: 30 Kudos × 7 days')
    expect(screen.getByTestId('audience-fee-total')).toHaveTextContent('1,120')
  })

  it('shows nothing while conditions are not charged for', async () => {
    server({ processes: { QB_AUDIENCE_FEE_QUOTE: [{ status: 200, body: { output: {
      quote: { enabled: false, owner: 'direct', days: 7, items: [], subtotal: 0, minimumFee: 0, fee: 0 },
      rules: rules(100) } } }] } })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    expect(await screen.findByTestId('audience-gender')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('audience-interest-closed')).toBeInTheDocument())
    expect(screen.queryByTestId('audience-gender-price')).toBeNull()
    expect(screen.queryByTestId('audience-fee')).toBeNull()
  })
})

describe('invitation-only publications (Q25)', () => {
  it('asks for the list instead of the regions and saves the audience', async () => {
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [saved(4, { tierIds: ['t1'] })] } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    await userEvent.click(await screen.findByTestId('tier-add'))
    await userEvent.type(within(screen.getByTestId('tier')).getByTestId('tier-reward'), '100')
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    await openSection('audience')
    expect(await screen.findByTestId('publication-regions')).toBeInTheDocument()
    expect(screen.getByTestId('publication-conditions')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('publication-audience-INVITED'))
    expect(screen.queryByTestId('publication-regions')).toBeNull()
    expect(screen.queryByTestId('publication-conditions')).toBeNull()
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(2))
    expect(processCalls('QB_PUBLICATION_SAVE')[1]).toMatchObject({ audience: 'INVITED', regions: [] })
    await openSection('check')
    expect(await screen.findByTestId('summary-audience')).toHaveTextContent('Invited e-mail addresses only')
  })

  it('shows the list of a live invited publication, adds addresses, sends and removes', async () => {
    const live = { ...DRAFT, status: 'LIVE', audience: 'INVITED', regions: 'GLOBAL', approvedAt: '2026-10-15T00:00:00Z' }
    const { processCalls } = server({
      publication: live,
      mailServer: VERIFIED_SERVER,
      invitations: [
        { invitationId: 'i1', email: 'alice@example.com', status: 'SENT', addedAt: '2026-10-15T01:00:00Z', sentCount: 1,
          lastSentAt: '2026-10-15T02:00:00Z', startedAt: null, answeredAt: null, score: null, reward: null },
        { invitationId: 'i2', email: 'bob@example.com', status: 'ANSWERED', addedAt: '2026-10-15T01:00:00Z', sentCount: 1,
          lastSentAt: '2026-10-15T02:00:00Z', startedAt: '2026-10-16T01:00:00Z', answeredAt: '2026-10-16T01:05:00Z',
          score: 2, reward: '100' },
        { invitationId: 'i3', email: 'carol@example.com', status: 'ADDED', addedAt: '2026-10-17T01:00:00Z', sentCount: 0,
          lastSentAt: null, startedAt: null, answeredAt: null, score: null, reward: null },
      ],
      processes: {
        QB_INVITATION_ADD: [{ status: 200, body: { output: { publicationId: 'p1', added: 2, skipped: 1, total: 5 } } }],
        QB_INVITATION_SEND: [{ status: 200, body: { output: { publicationId: 'p1', queued: 3, remainingToday: 1997 } } }],
        QB_INVITATION_REMOVE: [{ status: 200, body: { output: { invitationId: 'i3' } } }],
      },
    })
    window.history.replaceState(null, '', '/publications/p1/audience')
    render(<App />)
    const section = await screen.findByTestId('invitations')
    // The dictionary's label replaces the code once the server answered.
    await waitFor(() => expect(screen.getByTestId('summary-audience')).toHaveTextContent('Invited e-mail addresses only'))
    expect(screen.queryByText('Regions')).toBeNull()
    expect(await within(section).findByTestId('invitations-summary'))
      .toHaveTextContent('3 invited · 1 not yet sent · 1 sent · 0 started · 1 answered')
    const rows = await within(section).findAllByTestId('invitation-row')
    expect(rows.map((row) => row.getAttribute('data-status'))).toEqual(['SENT', 'ANSWERED', 'ADDED'])
    expect(within(rows[1]).getByTestId('invitation-answer')).toHaveTextContent('score 2')
    // An answered or started invitation stays; the others may go.
    expect(within(rows[1]).queryByTestId('invitation-remove')).toBeNull()
    expect(within(rows[2]).getByTestId('invitation-remove')).toBeInTheDocument()

    await userEvent.type(within(section).getByTestId('invitations-addresses'), 'Dan@example.com, eve@example.com\nalice@example.com')
    await userEvent.click(within(section).getByTestId('invitations-add'))
    await waitFor(() => expect(processCalls('QB_INVITATION_ADD')).toEqual([{ publicationId: 'p1',
      emails: ['Dan@example.com', 'eve@example.com', 'alice@example.com'] }]))
    expect(within(section).getByTestId('invitations-addresses')).toHaveValue('')

    await userEvent.click(within(section).getByTestId('invitations-send'))
    await userEvent.click(await screen.findByRole('button', { name: 'Send the invitations' }))
    await waitFor(() => expect(processCalls('QB_INVITATION_SEND')).toEqual([{ publicationId: 'p1' }]))

    await userEvent.click(within(rows[2]).getByTestId('invitation-remove'))
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(processCalls('QB_INVITATION_REMOVE')).toEqual([{ invitationId: 'i3' }]))
  })
})

describe('the mail server (Q29)', () => {
  it('saves the settings, sends the test mail and shows the server verified', async () => {
    const { processCalls } = server({ mailServer: null, processes: {
      QB_MAIL_SERVER_SET: [{ status: 200, body: { output: { sponsorId: 'u2', verified: true, error: null,
        testedAt: '2026-10-20T00:00:00Z', sentTo: 'sara@example.com' } } }],
    } })
    window.history.replaceState(null, '', '/mail-server')
    render(<App />)
    expect(await screen.findByTestId('mail-server-status')).toHaveAttribute('data-status', 'NONE')
    await userEvent.type(screen.getByTestId('mail-server-host'), 'smtp.example.com')
    await userEvent.type(screen.getByTestId('mail-server-username'), 'shop')
    await userEvent.type(screen.getByTestId('mail-server-password'), 'secret-1')
    await userEvent.type(screen.getByTestId('mail-server-from'), 'shop@example.com')
    await userEvent.type(screen.getByTestId('mail-server-from-name'), 'The Shop')
    await userEvent.click(screen.getByTestId('mail-server-save'))
    await waitFor(() => expect(processCalls('QB_MAIL_SERVER_SET')).toEqual([{ host: 'smtp.example.com', port: 587,
      tls: 'STARTTLS', username: 'shop', password: 'secret-1', fromAddress: 'shop@example.com', fromName: 'The Shop' }]))
    expect(await screen.findByTestId('mail-server-result')).toHaveAttribute('data-verified', 'true')
    expect(screen.getByTestId('mail-server-result')).toHaveTextContent('sent to sara@example.com')
    // The password is never kept on the page.
    expect(screen.getByTestId('mail-server-password')).toHaveValue('')
  })

  it('shows the first save\'s answer when the test mail did not leave (the row appears with the save)', async () => {
    const { processCalls } = server({ mailServer: null, processes: {
      QB_MAIL_SERVER_SET: [{ status: 200, body: { output: { sponsorId: 'u2', verified: false,
        error: 'Could not connect to host', testedAt: '2026-10-21T00:00:00Z', sentTo: null } } }],
    } })
    window.history.replaceState(null, '', '/mail-server')
    render(<App />)
    expect(await screen.findByTestId('mail-server-status')).toHaveAttribute('data-status', 'NONE')
    await userEvent.type(screen.getByTestId('mail-server-host'), 'smtp.example.com')
    await userEvent.type(screen.getByTestId('mail-server-username'), 'shop')
    await userEvent.type(screen.getByTestId('mail-server-password'), 'secret-1')
    await userEvent.type(screen.getByTestId('mail-server-from'), 'shop@example.com')
    await userEvent.click(screen.getByTestId('mail-server-save'))
    await waitFor(() => expect(processCalls('QB_MAIL_SERVER_SET')).toHaveLength(1))
    // The row now exists, so the status changes; the answer to this save stays on the page.
    expect(await screen.findByTestId('mail-server-status')).toHaveAttribute('data-status', 'FAILED')
    expect(await screen.findByTestId('mail-server-result')).toHaveAttribute('data-verified', 'false')
    expect(screen.getByTestId('mail-server-result')).toHaveTextContent('Could not connect to host')
    // The settings typed stay in the form, the password field is blank: the stored one is kept.
    expect(screen.getByTestId('mail-server-host')).toHaveValue('smtp.example.com')
    expect(screen.getByTestId('mail-server-password')).toHaveValue('')
  })

  it('shows the server\'s answer when the test mail did not leave, and the refusal of a setting on its field', async () => {
    server({ mailServer: { ...VERIFIED_SERVER, verifiedAt: null, lastError: '535 Authentication failed' },
      processes: { QB_MAIL_SERVER_SET: [
        { status: 422, body: { violations: [{ field: 'host', ruleCode: 'QB_MAIL_SERVER_INVALID',
          message: 'The platform cannot use this setting: host must be a public host name, not localhost.' }] } },
        { status: 200, body: { output: { sponsorId: 'u2', verified: false, error: 'Could not connect to host',
          testedAt: '2026-10-21T00:00:00Z', sentTo: null } } },
      ] } })
    window.history.replaceState(null, '', '/mail-server')
    render(<App />)
    expect(await screen.findByTestId('mail-server-status')).toHaveAttribute('data-status', 'FAILED')
    expect(screen.getByTestId('mail-server-status')).toHaveTextContent('535 Authentication failed')
    // The stored settings are shown; the password is not asked again.
    expect(screen.getByTestId('mail-server-host')).toHaveValue('smtp.example.com')
    expect(screen.getByTestId('mail-server-password')).not.toBeRequired()
    await userEvent.click(screen.getByTestId('mail-server-save'))
    const host = screen.getByTestId('mail-server-host')
    await waitFor(() => expect(host).toHaveAttribute('aria-invalid', 'true'))
    expect(host).toHaveAccessibleDescription(/public host name/)
    await userEvent.click(screen.getByTestId('mail-server-save'))
    expect(await screen.findByTestId('mail-server-result')).toHaveAttribute('data-verified', 'false')
    expect(screen.getByTestId('mail-server-result')).toHaveTextContent('Could not connect to host')
  })

  it('removes the server after confirming', async () => {
    const { processCalls } = server({ mailServer: VERIFIED_SERVER, processes: {
      QB_MAIL_SERVER_REMOVE: [{ status: 200, body: { output: { sponsorId: 'u2' } } }] } })
    window.history.replaceState(null, '', '/mail-server')
    render(<App />)
    expect(await screen.findByTestId('mail-server-status')).toHaveAttribute('data-status', 'VERIFIED')
    await userEvent.click(screen.getByTestId('mail-server-remove'))
    await userEvent.click(await screen.findByRole('button', { name: 'Remove the mail server' }))
    await waitFor(() => expect(processCalls('QB_MAIL_SERVER_REMOVE')).toEqual([{}]))
  })

  it('holds the invitations of a live publication until a server is verified', async () => {
    const live = { ...DRAFT, status: 'LIVE', audience: 'INVITED', regions: 'GLOBAL', approvedAt: '2026-10-15T00:00:00Z' }
    server({ publication: live, mailServer: null, invitations: [
      { invitationId: 'i3', email: 'carol@example.com', status: 'ADDED', addedAt: '2026-10-17T01:00:00Z', sentCount: 0,
        lastSentAt: null, startedAt: null, answeredAt: null, score: null, reward: null }] })
    window.history.replaceState(null, '', '/publications/p1/audience')
    render(<App />)
    const section = await screen.findByTestId('invitations')
    expect(await within(section).findByTestId('invitations-needs-server')).toHaveTextContent('own mail server')
    expect(within(section).getByTestId('invitations-send')).toBeDisabled()
    await userEvent.click(within(section).getByRole('link', { name: 'Set up the mail server' }))
    expect(window.location.pathname).toBe('/company/mail-server')
  })
})

describe('copying a publication and moving its settings (Q102)', () => {
  const LIVE = { ...DRAFT, status: 'LIVE', revision: 6, passScore: 2, fullScore: 2 }
  const TIERS = [{ tierId: 't1', publicationId: 'p1', fromScore: 0, toScore: 1, reward: '0' },
    { tierId: 't2', publicationId: 'p1', fromScore: 2, toScore: 2, reward: '50' }]

  it('copies onto the same version from the next hour for as many days, and opens the last step', async () => {
    const { processCalls } = server({ publication: LIVE, tiers: TIERS,
      processes: { QB_PUBLICATION_COPY: [saved(1)] } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-copy'))
    const dialog = await screen.findByTestId('publication-copy-dialog')
    await waitFor(() => expect(within(dialog).getByTestId('transfer-version')).toHaveTextContent('v1.0'))
    expect(within(dialog).getByTestId('transfer-days')).toHaveValue('7')
    await expectAccessible(dialog)
    await userEvent.type(within(dialog).getByTestId('transfer-name'), 'Coffee week 2')
    await userEvent.click(within(dialog).getByTestId('publication-copy-confirm'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_COPY')).toHaveLength(1))
    const call = processCalls('QB_PUBLICATION_COPY')[0] as Record<string, string | null>
    expect(call).toMatchObject({ publicationId: 'p1', name: 'Coffee week 2', versionId: null })
    expect(Date.parse(call.endAt!) - Date.parse(call.startAt!)).toBe(7 * 86_400_000)
    expect(Date.parse(call.startAt!)).toBeGreaterThan(Date.now())
    // Same full score: nothing saved again.
    expect(processCalls('QB_PUBLICATION_SAVE')).toEqual([])
    await waitFor(() => expect(window.location.search).toBe('?section=check'))
  })

  it('rescales the pass mark and tiers when the copy\'s version has another full score', async () => {
    const versions = [{ ...VERSIONS[0], versionId: 'v2', versionNo: 2, label: 'v2.0', fullScore: 4 }, VERSIONS[0]]
    const { processCalls } = server({ publication: LIVE, tiers: TIERS, versions,
      processes: { QB_PUBLICATION_COPY: [saved(1, { fullScore: 4 })], QB_PUBLICATION_SAVE: [saved(2, { fullScore: 4 })] } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-copy'))
    const dialog = await screen.findByTestId('publication-copy-dialog')
    await userEvent.click(within(dialog).getByTestId('transfer-version'))
    await userEvent.click(await screen.findByRole('option', { name: /v2\.0/ }))
    await userEvent.click(within(dialog).getByTestId('publication-copy-confirm'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_COPY')[0]).toMatchObject({ versionId: 'v2' })
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ publicationId: 'p1', baseRevision: 1, passScore: 4,
      tiers: [{ fromScore: 0, toScore: 3, reward: 0 }, { fromScore: 4, toScore: 4, reward: 50 }] })
  })

  it('exports the settings into a file and imports one into a new draft on the version chosen', async () => {
    const files: Blob[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      files.push(blob as Blob)
      return 'blob:settings'
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    const { processCalls } = server({ publication: { ...LIVE, budgetCap: '1000' }, tiers: TIERS,
      conditions: [{ criterionKey: 'gender', valueCode: 'FEMALE' }],
      processes: { QB_PUBLICATION_SAVE: [saved(1)], QB_PUBLICATION_AUDIENCE_SAVE: [{ status: 200,
        body: { output: { publicationId: 'p1', status: 'DRAFT', revision: 2 } } }] } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-export'))
    await waitFor(() => expect(files).toHaveLength(1))
    const text = await files[0].text()
    expect(JSON.parse(text)).toMatchObject({ format: 'quizbuks.publication-settings', name: 'Coffee week',
      budgetCap: 1000, conditions: [{ key: 'gender', options: ['FEMALE'] }] })
    expect(text).not.toContain('versionId')
    cleanup()

    window.history.replaceState(null, '', '/publications')
    render(<App />)
    await screen.findByTestId('publication-list')
    await userEvent.upload(screen.getByTestId('publication-import-file'),
      new File([text], 'Coffee-week.publication.json', { type: 'application/json' }))
    const dialog = await screen.findByTestId('publication-import-dialog')
    expect(within(dialog).getByTestId('publication-import-summary')).toHaveTextContent('Coffee week')
    // F-S7: the settings carry no draw by difficulty; it is set again against the version's questions.
    expect(within(dialog).getByTestId('publication-import-difficulty')).toHaveTextContent(
      'set the number of questions of each difficulty again in the draft')
    expect(within(dialog).getByTestId('publication-import-confirm')).toBeDisabled()
    await userEvent.click(within(dialog).getByTestId('transfer-quiz'))
    await userEvent.click(await screen.findByRole('option', { name: /Coffee basics/ }))
    await waitFor(() => expect(within(dialog).getByTestId('transfer-version')).toHaveTextContent('v1.0'))
    await expectAccessible(dialog)
    await userEvent.click(within(dialog).getByTestId('publication-import-confirm'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_AUDIENCE_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ publicationId: null, versionId: 'v1',
      name: 'Coffee week', passScore: 2, budgetCap: 1000, regions: ['GLOBAL'] })
    expect(processCalls('QB_PUBLICATION_AUDIENCE_SAVE')[0]).toMatchObject({ publicationId: 'p1', baseRevision: 1,
      criteria: [{ key: 'gender', options: ['FEMALE'] }] })
    await waitFor(() => expect(window.location.pathname).toBe('/publications/p1'))
  })

  it('says a file that is not settings is not', async () => {
    server()
    window.history.replaceState(null, '', '/publications')
    render(<App />)
    await screen.findByTestId('publication-list')
    await userEvent.upload(screen.getByTestId('publication-import-file'),
      new File(['{"format":"quizbuks.quiz"}'], 'quiz.json', { type: 'application/json' }))
    expect(await screen.findByTestId('publication-import-refused'))
      .toHaveTextContent('This is not a publication settings file.')
    expect(screen.queryByTestId('publication-import-confirm')).toBeNull()
  })
})

describe('the asset library in the wizard (F-C1)', () => {
  const asset = (more: Record<string, unknown>) => ({ sponsorId: 's1', description: null, language: 'en', tags: null,
    translations: null, image: null, pdf: null, audio: null, url: null, durationSec: null, body: null, usage: null,
    prizeMethod: null, prizeDescription: null, digitalDelivery: null, digitalSendDays: null, revision: 2,
    editedAt: '2026-11-01T00:00:00Z', ...more })
  const ASSETS = [
    asset({ assetId: 'a-cover', kind: 'IMAGE', name: 'Autumn cover', image: 'f-cover' }),
    asset({ assetId: 'a-redeem', kind: 'TEXT', name: 'At the counter', body: 'Show this at the counter',
      usage: 'REDEEM_DESCRIPTION' }),
    asset({ assetId: 'a-coffee', kind: 'PRIZE', name: 'Free coffee', prizeMethod: 'OFFLINE_REDEEM',
      prizeDescription: 'A coffee of your choice' }),
    asset({ assetId: 'a-card', kind: 'PRIZE', name: 'Gift card', prizeMethod: 'DIGITAL_PRIZE',
      prizeDescription: 'A card', digitalDelivery: 'POOL' }),
  ]

  it('copies a cover from the library and names it with the save', async () => {
    const { processCalls } = server({ assets: ASSETS, processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=name')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-cover-library-pick'))
    const items = await screen.findAllByTestId('asset-picker-item')
    expect(items.map((item) => item.dataset.id)).toEqual(['a-cover'])
    await userEvent.click(items[0])
    expect(await within(screen.getByTestId('publication-cover')).findByTestId('publication-cover-current'))
      .toBeInTheDocument()
    await userEvent.click(screen.getByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ cover: 'f-cover',
      assets: { coverAssetId: 'a-cover', redeemAssetId: null, digitalAssetId: null, prizeAssetId: null } })
  })

  it('fills the prize from a prize card of an allowed method, and its description from a text', async () => {
    const { processCalls } = server({ assets: ASSETS, methods: 'PLATFORM,SPONSOR_CASH,OFFLINE_REDEEM',
      processes: { QB_PUBLICATION_SAVE: [saved(4), saved(5)] } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    await screen.findByTestId('publication-method')
    await userEvent.click(screen.getByTestId('publication-prize-library-pick'))
    const picker = await screen.findByTestId('asset-picker')
    const cards = await within(picker).findAllByTestId('asset-picker-item')
    expect(cards.map((item) => item.dataset.id)).toEqual(['a-coffee', 'a-card'])
    // A digital prize is not among this sponsor's methods: listed, not chosen.
    expect(cards[1]).toHaveAttribute('aria-disabled', 'true')
    await expectAccessible()
    await userEvent.click(cards[0])
    await waitFor(() => expect(screen.getByTestId('publication-redeem')).toHaveValue('A coffee of your choice'))
    expect(screen.getByTestId('publication-method-OFFLINE_REDEEM')).toHaveAttribute('data-state', 'checked')
    await userEvent.click(screen.getByTestId('publication-save'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ rewardMethod: 'OFFLINE_REDEEM',
      redeemDescription: 'A coffee of your choice', assets: { prizeAssetId: 'a-coffee' } })
    // Now the description alone from a text of its use; the prize card's copy changed, so it is not named.
    await userEvent.click(screen.getByTestId('publication-redeem-library-pick'))
    const texts = await screen.findAllByTestId('asset-picker-item')
    expect(texts.map((item) => item.dataset.id)).toEqual(['a-redeem'])
    await userEvent.click(texts[0])
    await waitFor(() => expect(screen.getByTestId('publication-redeem')).toHaveValue('Show this at the counter'))
    await userEvent.click(screen.getByTestId('publication-save'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(2))
    expect(processCalls('QB_PUBLICATION_SAVE')[1]).toMatchObject({ redeemDescription: 'Show this at the counter',
      assets: { redeemAssetId: 'a-redeem', prizeAssetId: null } })
  })

  it('fills the referral prize’s description from a text of its use', async () => {
    const referral = asset({ assetId: 'a-referral', kind: 'TEXT', name: 'Friend gift', body: 'A cookie for you',
      usage: 'REFERRAL_DESCRIPTION' })
    const { processCalls } = server({ assets: [...ASSETS, referral], methods: 'PLATFORM,OFFLINE_REDEEM',
      processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=share')
    render(<App />)
    const section = await screen.findByTestId('publication-referral')
    await userEvent.click(within(section).getByTestId('publication-referral-on'))
    await userEvent.type(within(section).getByTestId('publication-referral-quota'), '5')
    await userEvent.click(within(section).getByTestId('publication-referral-method-OFFLINE_REDEEM'))
    await userEvent.click(within(section).getByTestId('publication-referral-library-pick'))
    const items = await screen.findAllByTestId('asset-picker-item')
    expect(items.map((item) => item.dataset.id)).toEqual(['a-referral'])
    await userEvent.click(items[0])
    await waitFor(() => expect(within(section).getByTestId('publication-referral-description'))
      .toHaveValue('A cookie for you'))
    await expectAccessible()
    await userEvent.click(screen.getByTestId('publication-save'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ referral: { description: 'A cookie for you' },
      assets: { referralAssetId: 'a-referral' } })
  })

  it('sends no assets when nothing was chosen', async () => {
    const { processCalls } = server({ assets: ASSETS, processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-next'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).not.toHaveProperty('assets')
  })
})
