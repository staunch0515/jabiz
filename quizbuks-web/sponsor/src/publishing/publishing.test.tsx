import { configureClient, session } from '@jabiz/client'
import { QueryClient } from '@tanstack/react-query'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CATALOG_PATH, catalogRows } from '../test/audienceCatalog'
import App from '../App'
import { DRAFT_SECTIONS, type DraftSection } from './sections'
import { PUBLICATIONS_QUERY, shareLink } from './paths'
import { publishingEn, publishingJa, publishingZh } from './messages'
import '../messages'
import { eventually, fieldTipText, tipText } from '../test/infoTips'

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
  /** Q119w: held answers of the publications searched by name. */
  publicationSearch?: Promise<void>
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
      // Q119p: the check on opening a draft says what its first save would (without one: nothing read).
      const asked = process[1] === 'QB_PUBLICATION_CHECK' && !options.processes?.[process[1]]
        ? (options.processes?.QB_PUBLICATION_SAVE ?? []).filter((answer) => answer.status === 200).slice(0, 1)
        : options.processes?.[process[1]]
      const answers = asked?.length ? asked : [{ status: 404, body: {} }]
      const turn = turns.get(process[1]) ?? 0
      turns.set(process[1], turn + 1)
      const answer: { status: number; body: unknown; wait?: Promise<void> } = answers[Math.min(turn, answers.length - 1)]
      if (answer.wait) await answer.wait
      return json(answer.status, answer.body)
    }
    // A content image's record: no variants (a small picture), as the server says of one.
    if (/^\/api\/files\/[^/]+$/.test(path)) return json(200, { fileId: path.split('/').at(-1), variants: [] })
    switch (path) {
      case CATALOG_PATH:
        return json(200, { items: catalogRows(), offset: 0, limit: 500 })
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
        if ((body as { params?: { q?: string } } | null)?.params?.q) await options.publicationSearch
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
      case '/api/queries/qb.sponsor.shared-videos':
        return json(200, { items: [{ sharedVideoId: 'sv1', providerId: 'u9', providerCompany: 'Cat Co',
          title: JSON.stringify({ zh: '猫', ja: '猫', en: 'Cats' }), url: 'https://vimeo.com/76979871', durationSec: 95,
          vertical: false, topics: '', status: 'APPROVED' }], offset: 0, limit: 1 })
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
// Q119p (S11): a section opens from the outline; 检查并提交 has no card while closed.
const openSection = async (key: string) => userEvent.click(await screen.findByTestId(`outline-${key}`))
/**
 * Q119p (S11 saves by itself, with no save or next buttons): what the Sponsor does instead of "save, next section":
 * opens the next section, which saves what was typed in the one left.
 */
const next = async () => {
  const open = (await screen.findByTestId('publication-wizard')).getAttribute('data-section') as DraftSection
  const shown = DRAFT_SECTIONS.filter((key) => screen.queryByTestId(`outline-${key}`))
  const following = shown[shown.indexOf(open) + 1]
  // Its card where there is one (检查并提交 has none while closed), else the outline.
  await userEvent.click(screen.queryByTestId(`tab-${following}`) ?? screen.getByTestId(`outline-${following}`))
}
/**
 * Changes the draft and changes it back (its name: a letter typed and deleted), as a Sponsor who edits it does: the
 * next section opened saves the draft as it is (an unchanged draft is not saved again).
 */
/** Q119p: 「＋ 加条件」, then the item. */
const addCondition = async (key: string) => {
  await screen.findByTestId('audience-add')
  await userEvent.click(await screen.findByTestId(`audience-${key}-on`))
}
/** Q119p: a row's values, pressed: what to tick or type (the board does not draw how they change). */
const valuesOf = async (key: string) => {
  await userEvent.click(await screen.findByTestId(`audience-${key}-values`))
  return screen.findByTestId(`audience-${key}-editor`)
}

/** Q119p: the regions' row's values, pressed: the regions to tick (the board does not draw how they change). */
const regionsPicker = async () => {
  await userEvent.click(await screen.findByTestId('audience-regions-values'))
  return screen.findByTestId('publication-regions')
}
const changeAndRevert = async () => {
  const open = (await screen.findByTestId('publication-wizard')).getAttribute('data-section')
  if (open !== 'name') await openSection('name')
  await userEvent.type(await screen.findByTestId('publication-name'), 'x{Backspace}')
  if (open !== 'name' && open) await openSection(open)
}
/** Saves what was typed now, as closing the section does, and opens it again. */
const saveNow = async () => {
  const open = (await screen.findByTestId('publication-wizard')).getAttribute('data-section')
  // Q119p (S11): an open section has no "Done"; leaving it for another saves, and it is opened again.
  await userEvent.click(screen.getByTestId(`outline-${open === 'quiz' ? 'name' : 'quiz'}`))
  await userEvent.click(screen.getByTestId(`outline-${open}`))
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => vi.restoreAllMocks())

/** P29b (S11c): a section's row in the check's recap, and a row of what submitting sets aside. */
const recapRow = (section: string) => waitFor(() => {
  const row = document.querySelector<HTMLElement>(`[data-testid="check-recap-row"][data-section="${section}"]`)
  if (!row) throw new Error(`no recap row ${section}`)
  return row
})
const reserveRow = (kind: string) => waitFor(() => {
  const row = document.querySelector<HTMLElement>(`[data-testid="check-reserve-row"][data-kind="${kind}"]`)
  if (!row) throw new Error(`no reserve row ${kind}`)
  return row
})

describe('the publication list', () => {
  it('shows each publication as a row with its quiz, answers, what is left and its time, searched on the server', async () => {
    const { posted } = server()
    window.history.replaceState(null, '', '/publications')
    render(<App />)
    // Q119a: unfiltered, grouped by state; the running one under "Running".
    const group = await screen.findByTestId('publication-group-live')
    const row = await within(group).findByTestId('publication-row')
    expect(within(row).getByRole('link', { name: 'Coffee week' })).toHaveAttribute('href', '/publications/p1')
    expect(row).toHaveTextContent('Quiz “Coffee basics” version 1')
    expect(within(row).getByTestId('publication-answered')).toHaveTextContent(/^6 passed$/)
    expect(within(row).getByTestId('publication-left')).toHaveTextContent('500 / 1,000 Kudos budget left')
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

  it('keeps the groups while a search runs, and says the results are busy until its rows come (Q119w)', async () => {
    // CI (sponsor.spec): a row's menu was opened on the groups before the search had applied, then replaced.
    let answer = () => {}
    server({ publicationSearch: new Promise<void>((resolve) => { answer = resolve }) })
    window.history.replaceState(null, '', '/publications')
    render(<App />)
    const results = await screen.findByTestId('publication-results')
    await within(await screen.findByTestId('publication-group-live')).findByTestId('publication-row')
    expect(results).toHaveAttribute('aria-busy', 'false')
    await userEvent.type(screen.getByTestId('publication-search'), 'cof')
    // Typed, then asked: busy throughout, the groups' rows on screen (never an empty list).
    expect(results).toHaveAttribute('aria-busy', 'true')
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(results).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByTestId('publication-groups')).toBeInTheDocument()
    expect(screen.getAllByTestId('publication-row')).toHaveLength(1)
    answer()
    await waitFor(() => expect(results).toHaveAttribute('aria-busy', 'false'))
    expect(screen.queryByTestId('publication-groups')).toBeNull()
    expect(within(screen.getByTestId('publication-rows')).getAllByTestId('publication-row')).toHaveLength(1)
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
    // Board S10: a draft has sent nothing; no "paid out 0" nor what is left.
    expect(within(draft).getByTestId('publication-left')).toHaveTextContent(/^$/)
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
    expect(notice).toHaveTextContent('Learners see version 1 of the quiz')
    expect(await within(notice).findByTestId('publication-version-newer')).toHaveTextContent('version v2.0')
  })
})

describe('the exposures of another Sponsor\'s shared video (F-M8)', () => {
  it('asks how many to buy when the shared video is the one shown', async () => {
    server({ publication: { ...DRAFT, sharedVideoId: 'sv1' } })
    window.history.replaceState(null, '', '/publications/p1?section=share')
    render(<App />)
    expect(await screen.findByTestId('publication-exposure-requested')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-exposure-own-video')).not.toBeInTheDocument()
  })

  // The requester, 2026-12-28: a publication that shows its own video on the home page is an ordinary quiz.
  it('asks for none and says why when the quiz shows its own video on the home page', async () => {
    server({ publication: { ...DRAFT, sharedVideoId: 'sv1' }, versions: [{ ...VERSIONS[0], ownVideoLeads: true }] })
    window.history.replaceState(null, '', '/publications/p1?section=share')
    render(<App />)
    expect(await screen.findByTestId('publication-exposure-own-video')).toHaveTextContent(
      'Exposure fee: none, because this publication shows its own video on the home page')
    expect(screen.queryByTestId('publication-exposure-requested')).not.toBeInTheDocument()
    await expectAccessible()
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
      'Learners in mainland China cannot see or answer this publication')
    await expectAccessible()
    await next()
    await screen.findByTestId('publication-referral')
    await openSection('check')
    // P29b (S11c): a reminder that does not stop submitting.
    expect(await screen.findByTestId('check-reminders')).toHaveTextContent('1 reminder · does not stop submitting')
    expect(screen.getByTestId('check-reminder')).toHaveTextContent('cannot be played in mainland China')
    expect(screen.getByTestId('publication-submit')).toBeEnabled()
  })

  it('says nothing for a video mainland China plays, or for regions that do not reach it', async () => {
    server({ versions: [{ ...VERSIONS[0], videoLinks: BILIBILI, mainlandSites: null }] })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    await screen.findByTestId('audience-regions')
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
    expect(dialog).toHaveTextContent('Learners who answered do not answer again')
    await expectAccessible()
    await userEvent.click(within(dialog).getByRole('button', { name: /^Switch to version/ }))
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
    expect(pending).toHaveTextContent('Learners see version 1 until it is approved')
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

  // The owner 2026-12-16: drawing 1 of the bank's questions, it scores 2 whatever the bank; a newer version whose bank
  // scores 4 can serve it, so the switch is offered (the server checks the draw itself).
  it('offers the switch to a drawing publication when the newer bank scores at least its full score', async () => {
    server({ publication: { ...DRAFT, status: 'LIVE', pickCount: 1 }, versions: [{ ...TWO[0], fullScore: 4 }, TWO[1]] })
    window.history.replaceState(null, '', '/publications/p1/questions')
    render(<App />)
    expect(await screen.findByTestId('publication-switch')).toBeInTheDocument()
    expect(screen.queryByText(/its full score is 4/)).toBeNull()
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
  it('draws the card, the quiz page and the questions as Learners see them, without the right answers', async () => {
    server({ publication: { ...DRAFT, status: 'LIVE', rewardMethod: 'OFFLINE_REDEEM', redeemDescription: 'A free espresso',
      maxReward: 100 } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-more'))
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
    await userEvent.click(screen.getByTestId('preview-screen-q1'))
    const question = within(screen.getByTestId('preview-frame')).getByTestId('preview-question')
    expect(question).toHaveTextContent('Which bean is sweeter?')
    expect(within(question).getAllByTestId('preview-option').map((o) => o.textContent)).toEqual(['Arabica', 'Robusta'])
    expect(question).not.toHaveTextContent(/right/i)
  })

  it('is a page of its own as board S14: the screens, the question on a phone, whom it is shown as, where each text comes from and what Learners meet (Q119o)',
    async () => {
      server({ publication: { ...DRAFT, status: 'LIVE' } })
      window.history.replaceState(null, '', '/publications/p1/preview')
      render(<App />)
      await screen.findByTestId('preview-frame')
      // Without the app's frame: the dark header closes the preview.
      expect(screen.queryByTestId('wordmark')).toBeNull()
      expect(screen.getByTestId('preview-close')).toHaveAttribute('href', '/publications/p1')
      expect(screen.getByTestId('preview-close')).toHaveTextContent('Close the preview')
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Preview · Coffee week')
      expect(screen.getByTestId('preview-line'))
        .toHaveTextContent("drawn with the Learner app's own parts · not an attempt, Learners do not see it")
      const outline = screen.getByRole('navigation', { name: 'The screens Learners see' })
      expect(within(outline).getAllByRole('button').map((b) => b.dataset.testid)).toEqual(['preview-screen-home',
        'preview-screen-page', 'preview-screen-materials', 'preview-screen-q1', 'preview-screen-result',
        'preview-screen-why', 'preview-screen-reward'])
      expect(outline).toHaveTextContent('Before answering')
      expect(outline).toHaveTextContent('Answering · 1 questions')
      expect(within(outline).getByTestId('preview-screen-q1')).toHaveTextContent('Question 1')
      expect(screen.getByTestId('preview-screen-page')).toHaveAttribute('aria-current', 'page')
      // The one question has no explanation: its run and the answers explained say so, and what Takers will meet.
      expect(within(screen.getByTestId('preview-screen-why')).getByTestId('preview-screen-mark'))
        .toHaveTextContent('1 without an explanation')
      const gaps = screen.getByTestId('preview-gaps')
      expect(gaps).toHaveAttribute('data-count', '1')
      // #901 check: the places Takers will meet are on the orange caution panel.
      expect(gaps).toHaveClass('bg-qb-caution', 'text-qb-caution-foreground')
      expect(within(gaps).getByRole('heading')).toHaveTextContent('Learners will meet 1 thing')
      expect(within(gaps).getByTestId('preview-gap'))
        .toHaveTextContent('· Question 1 has no explanation: in the answers explained it shows only right or wrong.')
      // Where the texts come from: each line goes where it is changed; submitted, where it is read.
      const reward = within(screen.getByTestId('preview-sources')).getByRole('link', { name: /Reward and prizes/ })
      expect(reward).toHaveAttribute('href', '/publications/p1/rewards')
      expect(reward).toHaveTextContent('Publication › Reward')
      expect(reward).toHaveTextContent('View')

      // The question on a phone, with the questions before and after it; the right answers marked only when asked.
      await userEvent.click(screen.getByTestId('preview-screen-q1'))
      expect(screen.getByTestId('preview-screen-q1')).toHaveAttribute('aria-current', 'page')
      const frame = screen.getByTestId('preview-frame')
      expect(within(frame).getByTestId('preview-progress')).toHaveTextContent('1 / 1')
      expect(within(frame).getByTestId('preview-choice')).toHaveTextContent('Single choice · 2 points')
      expect(within(frame).getByTestId('preview-taker-next')).toBeDisabled()
      expect(screen.queryByTestId('preview-prev')).toBeNull()
      const options = () => within(screen.getByTestId('preview-frame')).getAllByTestId('preview-option')
      expect(options()[0]).not.toHaveAttribute('data-correct')
      await userEvent.click(screen.getByRole('checkbox', { name: 'Mark the right answers' }))
      expect(options().map((o) => o.dataset.correct)).toEqual(['true', 'false'])
      expect(options()[0]).toHaveTextContent('Right')
      const texts = within(screen.getByTestId('preview-sources')).getAllByTestId('preview-source')
      expect(texts[0]).toHaveTextContent('The question and its 2 options')
      expect(texts[0]).toHaveTextContent('Quiz › Questions › question 1')
      expect(within(texts[0]).getByRole('link')).toHaveAttribute('href', '/quizzes/q1?section=questions')
      expect(texts[1]).toHaveTextContent('Single choice · 2 points')
      expect(texts[1]).toHaveTextContent('Quiz › Questions: 2 points each')
      // The tablet's width.
      await userEvent.click(screen.getByTestId('preview-tablet'))
      expect(screen.getByTestId('preview-frame')).toHaveAttribute('data-device', 'tablet')
      await expectAccessible()

      // The result: passed first, then as chosen; the answers explained and the reward follow it.
      await userEvent.click(screen.getByTestId('preview-screen-result'))
      expect(screen.getByTestId('preview-screen-result')).toHaveTextContent('Result: passed')
      const result = within(screen.getByTestId('preview-frame')).getByTestId('preview-result')
      expect(result).toHaveAttribute('data-outcome', 'pass')
      expect(within(result).getByTestId('preview-passed')).toHaveTextContent('Passed')
      expect(within(result).getByTestId('preview-score')).toHaveTextContent('Score 2 / 2')
      await userEvent.click(screen.getByRole('combobox', { name: 'Result page as' }))
      expect((await screen.findAllByRole('option')).map((o) => o.textContent))
        .toEqual(['Passed · 2 points', 'Not passed · 0 points', 'Full score · 2 points'])
      await userEvent.click(screen.getByRole('option', { name: 'Not passed · 0 points' }))
      expect(screen.getByTestId('preview-screen-result')).toHaveTextContent('Result: not passed')
      expect(within(screen.getByTestId('preview-frame')).getByTestId('preview-score')).toHaveTextContent('Score 0 / 2')
      await userEvent.click(screen.getByTestId('preview-screen-why'))
      const why = within(screen.getByTestId('preview-frame')).getByTestId('preview-why')
      expect(within(why).getByTestId('result-correct')).toHaveTextContent('A. Arabica')
      expect(within(why).getByTestId('result-mine')).toHaveTextContent('B. Robusta')
      await userEvent.click(screen.getByTestId('preview-screen-reward'))
      expect(within(screen.getByTestId('preview-frame')).getByTestId('preview-reward'))
        .toHaveTextContent('Not passed: no reward and no skill lit.')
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
    await next()
    await waitFor(() => expect(window.location.pathname).toBe('/publications/p9'))
    expect(window.location.search).toBe('?section=time')
    expect(processCalls('QB_PUBLICATION_SAVE')).toEqual([{ publicationId: null, versionId: null, name: 'Tea week',
      cover: null, regions: [], startAt: null, endAt: null, timeLimitSec: null, passScore: null, pickCount: null, entryFee: 0, budgetCap: null,
      maxWinners: null, exposureRequested: null, tiers: [], baseRevision: null, rewardMethod: 'PLATFORM', redeemDescription: null, audience: 'PUBLIC', placement: 'FEED', referral: null,
      treeId: null, treeNodeId: null, series: null, issueNo: null }])
  })

  it('saves a series and its issue from the name section (P25, not drawn on S11 yet: the owner agreed on 12-10)', async () => {
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await openSection('name')
    const section = screen.getByTestId('editor-section-name')
    await userEvent.type(await within(section).findByTestId('publication-series'), 'One leaf')
    await userEvent.type(within(section).getByTestId('publication-issue'), '3')
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ series: 'One leaf', issueNo: 3 })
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
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ treeId: 't1', treeNodeId: 'n1' })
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
    // Q119b: the texts of another language are written with the head's switch on it, not under the base's fields.
    expect(within(section).queryByTestId('publication-texts-zh')).toBeNull()
    await userEvent.click(await screen.findByTestId('editor-language-zh'))
    const texts = await screen.findByTestId('publication-texts-zh')
    expect(texts).toHaveTextContent('Coffee week')
    expect(screen.queryByTestId('publication-language-zh')).toBeNull()
    await userEvent.type(within(texts).getByTestId('publication-text-zh-name'), '咖啡周')
    await userEvent.click(screen.getByTestId('editor-language-en'))
    await userEvent.click(await screen.findByTestId('publication-language-main-zh'))
    await next()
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
    await userEvent.click(await screen.findByTestId('editor-language-zh'))
    const texts = await screen.findByTestId('publication-texts-zh')
    expect(within(texts).getByTestId('publication-cover-zh')).toBeInTheDocument()
    expect(texts).toHaveTextContent('Cover in 中文')
    await changeAndRevert()
    await next()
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
    await userEvent.click(await screen.findByTestId('editor-language-zh'))
    const texts = await screen.findByTestId('publication-texts-zh')
    expect(await within(texts).findByTestId('publication-ai-suggestion')).toHaveTextContent('咖啡周（AI）')
    await userEvent.click(within(texts).getByTestId('publication-ai-suggestion-use'))
    expect(within(texts).getByTestId('publication-text-zh-name')).toHaveValue('咖啡周（AI）')
    await waitFor(() => expect(processCalls('QB_AI_PUBLICATION_TEXTS_ACCEPT')).toEqual([{ aiJobId: 'j7',
      publicationId: 'p1', used: 1 }]))
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ translations: { zh: { name: '咖啡周（AI）' } } })
  })

  // Staging 12-12: 「AI 翻译」 on a publication's Japanese texts blanked the whole page. The dialog read the quiz
  // editor's context (for the quiz's own quote), which the publication page has none of, and threw while rendering.
  it('opens the AI translation of a publication\'s texts into Japanese and asks for it, the page kept', async () => {
    const { processCalls } = server({ versions: [{ ...VERSIONS[0], language: 'zh', languages: 'zh,ja' }],
      publication: { ...DRAFT, languages: 'zh,ja' },
      processes: { QB_AI_PUBLICATION_TRANSLATE_REQUEST: [{ status: 200, body: { output: { aiJobId: 'j8',
        externalJobId: 'x8', status: 'QUEUED', estimatedTokens: 100 } } }], QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=name')
    render(<App />)
    await userEvent.click(await screen.findByTestId('editor-language-ja'))
    const texts = await screen.findByTestId('publication-texts-ja')
    await userEvent.click(within(texts).getByTestId('publication-ai-translate-ja'))
    const dialog = await screen.findByTestId('ai-translate-dialog')
    expect(screen.getByTestId('publication-wizard')).toBeInTheDocument()
    await waitFor(() => expect(within(dialog).getByTestId('ai-translate-submit')).toBeEnabled())
    await userEvent.click(within(dialog).getByTestId('ai-translate-submit'))
    await waitFor(() => expect(processCalls('QB_AI_PUBLICATION_TRANSLATE_REQUEST')).toEqual([{ quizId: 'q1',
      publicationId: 'p1', language: 'ja', all: false, aiNoticeVersionNo: null }]))
    expect(screen.getByTestId('publication-wizard')).toBeInTheDocument()
    expect(screen.queryByTestId('page-failed')).toBeNull()
  })

  it('marks a translation of an older name and sends it as confirmed when still right (Q73c)', async () => {
    const { processCalls } = server({ versions: [{ ...VERSIONS[0], language: 'en', languages: 'en,zh' }],
      publication: { ...DRAFT, languages: 'en,zh',
        translations: JSON.stringify({ zh: { name: { text: '咖啡周', hash: '0000000000000000' } } }) },
      processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=name')
    render(<App />)
    await userEvent.click(await screen.findByTestId('editor-language-zh'))
    const texts = await screen.findByTestId('publication-texts-zh')
    expect(await within(texts).findByTestId('publication-text-stale')).toHaveTextContent('Out of date')
    await userEvent.click(within(texts).getByTestId('publication-text-confirm'))
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ translations: { zh: { name: '咖啡周' } },
      confirmed: ['zh.name'] })
  })

  it('uploads the publication\'s own cover and sends it with the save (Q64)', async () => {
    const { processCalls, uploads } = server({ processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=name')
    render(<App />)
    const field = await screen.findByTestId('publication-cover')
    // S11 (4277): the file's limits, what the cover is for and where Takers see it, behind the ⓘ after 「封面」.
    expect(field).not.toHaveTextContent('JPEG')
    const coverTip = tipText('publication-cover-hint')
    expect(coverTip).toMatch(/^JPEG/)
    expect(coverTip).toContain("shown on the home card and the start page. When empty, the quiz's cover is used.")
    expect(coverTip).toContain('Learners see this:')
    // 名称: its limit and where Takers see it in one ⓘ; nothing under the field.
    expect(screen.queryByTestId('shown-at-publicationName')).toBeNull()
    expect(fieldTipText(screen.getByTestId('publication-name'))).toContain('Learners see this:')
    expect(within(field).queryByTestId('publication-cover-current')).toBeNull()
    await userEvent.upload(within(field).getByTestId('publication-cover-upload'),
      new File(['x'], 'My photo.png', { type: 'image/png' }))
    expect(await within(field).findByTestId('publication-cover-current')).toBeInTheDocument()
    // The content images' policy, under a neutral name (takers read the file's metadata).
    expect(uploads).toEqual([{ policy: 'qb.content.image', name: 'image.png' }])
    await next()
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
    await next()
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
      .toHaveTextContent('Version 1: 2 questions, full score 2'))
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    // The server makes a draft only with a name, which is a later section (Q119c).
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ publicationId: null, versionId: 'v1',
      name: 'Coffee basics' })
  })

  it('opens with the quiz of the library\'s "用它发布" chosen (Q119o, S8: ?quiz=)', async () => {
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [saved(1, { publicationId: 'p9' })] } })
    window.history.replaceState(null, '', '/publications/new?quiz=q1')
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('publication-version'))
      .toHaveTextContent('Version 1: 2 questions, full score 2'))
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ versionId: 'v1', name: 'Coffee basics' })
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
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    // Q47: who it is for is a section of its own.
    await openSection('audience')
    const regions = await regionsPicker()
    await userEvent.click(await within(regions).findByRole('checkbox', { name: 'Japan' }))
    await userEvent.keyboard('{Escape}')
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(2))
    await openSection('check')

    // P29b (S11c): 「还差 N 项才能提交」, one row per item the outline lists, in its order, with 「去设」; no button, no recap.
    const listed = await screen.findByTestId('publication-problems')
    expect(screen.getByTestId('publication-wizard')).not.toHaveTextContent(/save again/i)
    expect(screen.getByTestId('check-todo-count')).toHaveTextContent('3 more items before you can submit')
    expect(screen.queryByTestId('check-recap')).toBeNull()
    expect(screen.queryByTestId('publication-check-submit')).toBeNull()
    expect(within(listed).getAllByTestId('check-go-set')).toHaveLength(3)
    expect(within(listed).getAllByTestId('check-todo-row-text').map((li) => li.textContent)).toEqual([
      // The time is the board's one row, 「还没设开始」 here.
      'No start yet',
      'Reward tiers: The lowest tier must start at score 0.',
      'Your Sponsor account is not approved yet.',
    ])
    // 「提交审核」 with something still to do opens the check, which lists it; nothing is submitted.
    await openSection('quiz')
    await userEvent.click(screen.getByTestId('publication-submit'))
    expect(screen.getByTestId('publication-wizard')).toHaveAttribute('data-section', 'check')
    expect(processCalls('QB_PUBLICATION_SUBMIT')).toEqual([])
    expect(processCalls('QB_PUBLICATION_SAVE').at(-1)).toEqual({ publicationId: 'p1', versionId: 'v1', name: 'Coffee week',
      cover: null, regions: ['GLOBAL', 'JP'], startAt: '2026-11-01T00:00:00Z', endAt: '2026-11-08T00:00:00Z', timeLimitSec: 300,
      passScore: 2, pickCount: null, entryFee: 0, budgetCap: null, maxWinners: null, exposureRequested: null, baseRevision: 4, rewardMethod: 'PLATFORM', redeemDescription: null, audience: 'PUBLIC', placement: 'FEED', referral: null,
      treeId: null, treeNodeId: null, series: null, issueNo: null, tiers: [{ tierId: 't9', fromScore: 0, toScore: 2, reward: 100 }] })
    // The conditions were not touched: not sent.
    expect(processCalls('QB_PUBLICATION_AUDIENCE_SAVE')).toEqual([])
  })

  it('moves the focus to the heading of the section the next button opened', async () => {
    server({ processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    await screen.findByTestId('audience-regions')
    await changeAndRevert()
    await next()
    await waitFor(() => expect(screen.getByTestId('publication-wizard')).toHaveAttribute('data-section', 'share'))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('tab-share')))
  })

  it('sends the questions drawn per Learner and anticipates the full score they give (Q81)', async () => {
    const { processCalls } = server({ versions: [{ ...VERSIONS[0], questionCount: 4, fullScore: 4 }],
      processes: { QB_PUBLICATION_SAVE: [saved(4, { fullScore: 3 }), saved(5, { fullScore: 3 })] } })
    window.history.replaceState(null, '', '/publications/p1?section=quiz')
    render(<App />)
    // QB5: the draw is one of four; "from all questions" says how many there are under it.
    await userEvent.click(await screen.findByRole('radio', { name: 'Draw from all questions' }))
    await eventually(() => expect(screen.getByTestId('publication-draw-random-hint')).toHaveTextContent(/4 questions/))
    const pick = await screen.findByTestId('publication-pick-count')
    await userEvent.type(pick, '3')
    // Three one-point questions of four: the pass mark is asked up to 3, not the version's 4.
    await eventually(() => expect(fieldTipText(screen.getByTestId('publication-pass-score'))).toMatch(/\(3\)/))
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ pickCount: 3, passScore: 2 })
    await openSection('check')
    expect(await recapRow('quiz')).toHaveTextContent('3 questions')
  })

  it('draws by difficulty: each level\'s count with what the version has, sent and summed (F-S7)', async () => {
    const { processCalls } = server({ versions: [{ ...VERSIONS[0], questionCount: 6, fullScore: 6, shuffled: true,
      easyCount: 2, mediumCount: 2, hardCount: 1 }],
      processes: { QB_PUBLICATION_SAVE: [saved(4, { fullScore: 3 }), saved(5, { fullScore: 3 })] } })
    window.history.replaceState(null, '', '/publications/p1?section=quiz')
    render(<App />)
    // QB5: by difficulty is one of the four draws; the count of k at random is then not asked.
    await userEvent.click(await screen.findByRole('radio', { name: 'Draw by difficulty' }))
    expect(screen.queryByTestId('publication-pick-count')).toBeNull()
    // One of the six has no difficulty: said before submitting.
    expect(await screen.findByTestId('publication-difficulty-unset')).toHaveTextContent('1 questions')
    const easy = screen.getByRole('textbox', { name: 'Easy questions' })
    await eventually(() => expect(easy).toHaveAccessibleDescription('The version has 2.'))
    await userEvent.type(easy, '2')
    await userEvent.type(screen.getByRole('textbox', { name: 'Hard questions' }), '1')
    expect(screen.getByTestId('publication-group-total')).toHaveTextContent('3 questions per Learner')
    await eventually(() => expect(fieldTipText(screen.getByTestId('publication-pass-score'))).toMatch(/\(3\)/))
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ pickCount: null,
      pickByDifficulty: { EASY: 2, HARD: 1 } })
    await openSection('check')
    expect(await recapRow('quiz')).toHaveTextContent('3 questions')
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
    expect(fieldTipText(fee)).toMatch(/not refunded/)
    await userEvent.type(fee, '30')
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ entryFee: 30 })
    await openSection('check')
    expect(await recapRow('reward')).toHaveTextContent('entry fee 30 Kudos')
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
    await next()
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
    await next()
    expect(from).toHaveAccessibleDescription(/whole number/)
    expect(from).toHaveAttribute('aria-invalid', 'true')
    expect(processCalls('QB_PUBLICATION_SAVE')).toEqual([])
  })

  it('marks every section done on a draft without problems, and writes the check in the board\'s words (P29b, S11c)',
    async () => {
      const tiers = [{ tierId: 't1', publicationId: 'p1', seq: 1, fromScore: 0, toScore: 2, reward: '100' }]
      // 「所有学者」 is a publication in all three languages, on a version that has them.
      const { publication } = server({ tiers, versions: [{ ...VERSIONS[0], languages: 'ja,zh,en' }], processes: {
        QB_PUBLICATION_SAVE: [saved(4, { tierIds: ['t1'], maxSpend: null })] } })
      publication.current = { ...DRAFT, maxWinners: 30, languages: 'ja,zh,en' }
      window.history.replaceState(null, '', '/publications/p1?section=fees')
      render(<App />)
      await next()
      expect(await screen.findByTestId('publication-ready')).toBeInTheDocument()
      // Board S11c: the outline is all green under 「都写好了，可以提交审核。」, share, fees and the check included.
      await waitFor(() => {
        const marks = [...document.querySelectorAll<HTMLElement>('[data-mark]')].map((mark) => mark.dataset.mark)
        expect(marks.length).toBeGreaterThanOrEqual(9)
        expect(new Set(marks)).toEqual(new Set(['done']))
      })
      expect(await recapRow('time')).toHaveTextContent(/^Time\s*Starts .+ · ends .+Change$/)
      // 「共 30 份」: where the reserve's 「× 30」 comes from.
      expect(await recapRow('reward')).toHaveTextContent('30 in all')
      // Regions 全球 and no other condition: 「所有学者」, 全球 not printed.
      expect(await recapRow('audience')).toHaveTextContent(/^Who can see and answer\s*All Learners\s*Change$/)
    })

  it.each([
    ['counted', { status: 200, body: { output: { count: 640, fewerThan: null } } }, 'about 640 Learners now'],
    ['too few', { status: 200, body: { output: { count: null, fewerThan: 20 } } }, 'fewer than 20 Learners now'],
    ['not counted', { status: 500, body: { title: 'boom' } }, null],
  ] as const)('ends who can answer with 「现在约 640 人」 in the check, or leaves it out (P29c, S11c: %s)',
    async (_case, answer, figure) => {
      const tiers = [{ tierId: 't1', publicationId: 'p1', seq: 1, fromScore: 0, toScore: 2, reward: '100' }]
      server({ tiers, processes: { QB_PUBLICATION_SAVE: [saved(4, { tierIds: ['t1'], maxSpend: null })],
        QB_AUDIENCE_COUNT: [answer] } })
      window.history.replaceState(null, '', '/publications/p1?section=fees')
      render(<App />)
      await next()
      expect(await screen.findByTestId('publication-ready')).toBeInTheDocument()
      const row = await recapRow('audience')
      if (figure) {
        await waitFor(() => expect(within(row).getByTestId('check-recap-row-figure')).toHaveTextContent(`· ${figure}`))
      } else {
        await waitFor(() => expect(within(row).queryByTestId('check-recap-row-figure-placeholder')).toBeNull())
        expect(within(row).queryByTestId('check-recap-row-figure')).toBeNull()
        expect(row).not.toHaveTextContent(/Learners now/)
      }
    })

  it('submits a draft without problems with the revision it read and checked, then shows it in review', async () => {
    const pending = { status: 200, body: { output: { publicationId: 'p1', status: 'PENDING_REVIEW', revision: 5,
      approval: 'PENDING', approvalRequestId: 'r1' } } }
    const tiers = [{ tierId: 't1', publicationId: 'p1', seq: 1, fromScore: 0, toScore: 2, reward: '100' }]
    const { processCalls, publication } = server({ tiers, processes: {
      QB_PUBLICATION_SAVE: [saved(4, { tierIds: ['t1'], maxSpend: null })], QB_PUBLICATION_SUBMIT: [pending] } })
    window.history.replaceState(null, '', '/publications/p1?section=fees')
    render(<App />)
    await next()
    expect(await screen.findByTestId('publication-ready')).toBeInTheDocument()
    expect(await recapRow('reward')).toHaveTextContent('100 Kudos')
    expect(screen.getByTestId('publication-check-submit')).toBeEnabled()

    publication.current = { ...DRAFT, status: 'PENDING_REVIEW', revision: 5, approvalRequestId: 'r1' }
    await userEvent.click(screen.getByTestId('publication-submit'))
    await userEvent.click(await screen.findByRole('button', { name: 'Submit for review' }))
    expect(await screen.findByTestId('publication-view')).toHaveAttribute('data-status', 'PENDING_REVIEW')
    expect(processCalls('QB_PUBLICATION_SUBMIT')).toEqual([{ publicationId: 'p1', baseRevision: 3 }])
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
    await next()
    const read = processCalls('QB_PUBLICATION_FUNDS_CHECK').length
    await userEvent.click(await screen.findByTestId('publication-submit'))
    await userEvent.click(await screen.findByRole('button', { name: 'Submit for review' }))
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
    await next()
    await userEvent.click(await screen.findByTestId('publication-submit'))
    await userEvent.click(await screen.findByRole('button', { name: 'Submit for review' }))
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
    await changeAndRevert()
    await saveNow()
    const stale = await screen.findByTestId('publication-stale')
    expect(screen.getByTestId('publication-submit')).toBeDisabled()
    expect(screen.queryByTestId('publication-save-problems')).toBeNull()

    publication.current = { ...DRAFT, name: 'Renamed elsewhere', revision: 8 }
    await userEvent.click(within(stale).getByTestId('publication-reload'))
    await openSection('name')
    await waitFor(() => expect(screen.getByTestId('publication-name')).toHaveValue('Renamed elsewhere'))
    await changeAndRevert()
    await saveNow()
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
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ referral: { quota: 20, method: 'PLATFORM',
      amount: 300, description: null, referrerRequires: 'ANSWERED', refereeRules: ['NOT_REGULAR', 'NEW_TO_PLATFORM'],
      days: 7 } })
    await openSection('check')
    expect(await recapRow('share')).toHaveTextContent('Share rewards on')
  })

  it('sends none while switched off', async () => {
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=share')
    render(<App />)
    await screen.findByTestId('publication-referral')
    await changeAndRevert()
    await next()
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
    await changeAndRevert()
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ rewardMethod: 'PLATFORM', redeemDescription: null, audience: 'PUBLIC' })
  })

  it('offers the allowed methods, asks a prize for its name and description, and shows them in the summary', async () => {
    const { processCalls } = server({ methods: 'PLATFORM,SPONSOR_CASH,OFFLINE_REDEEM', tiers: [{ tierId: 't1', publicationId: 'p1', seq: 1, fromScore: 0, toScore: 2, reward: '100' }],
      processes: { QB_PUBLICATION_SAVE: [saved(4, { tierIds: ['t1'] })] } })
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
    expect(fieldTipText(prizeName)).toBe('The name Learners see on the home page, e.g. A tasting pack of old-tree pu-erh')
    await userEvent.type(prizeName, ' A coffee ')
    await userEvent.type(await screen.findByTestId('publication-redeem'), 'A coffee at our counter')
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ rewardMethod: 'OFFLINE_REDEEM',
      prizeName: 'A coffee', redeemDescription: 'A coffee at our counter' })
    await openSection('check')
    expect(await recapRow('reward')).toHaveTextContent('A coffee')
    expect(await reserveRow('yours')).toHaveTextContent('The prize is given in store')
  })

  it('shows the highest reward one attempt may win when the platform caps it (Q28)', async () => {
    server({ methods: 'PLATFORM', maxReward: 500, processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    expect(await screen.findByTestId('publication-reward-cap')).toHaveTextContent('The highest reward one attempt may win is 500 Kudos.')
    expect(screen.queryByTestId('publication-method')).toBeNull()
  })

  it('keeps what is typed while a new draft\'s first save runs, and saves it on the saved draft\'s page', async () => {
    let answer = () => {}
    const first = { ...saved(4), wait: new Promise<void>((resolve) => { answer = resolve }) }
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [first, saved(5)] } })
    window.history.replaceState(null, '', '/publications/new')
    render(<App />)
    await openSection('name')
    await userEvent.type(screen.getByTestId('publication-name'), 'Cash week')
    await next()
    // A new draft's first save can be slow to start on a loaded machine (CI): give it room.
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1), { timeout: 10_000 })
    // Typed while it saves; then the saved draft opens at its own address.
    await openSection('name')
    await userEvent.type(screen.getByTestId('publication-name'), ' two')
    answer()
    await waitFor(() => expect(window.location.pathname).toBe('/publications/p1'))
    expect(await screen.findByTestId('publication-name')).toHaveValue('Cash week two')
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(2), { timeout: 4000 })
    expect(processCalls('QB_PUBLICATION_SAVE')[1]).toMatchObject({ publicationId: 'p1', name: 'Cash week two' })
  }, 30_000)

  it('keeps what is typed after a new draft\'s first save answers, before its page opens (Q119w)', async () => {
    // CI (a11y, 「Access draft」): the name typed between the save's answer and the saved draft's page was lost.
    let release = () => {}
    let held = false
    const invalidate = QueryClient.prototype.invalidateQueries
    vi.spyOn(QueryClient.prototype, 'invalidateQueries').mockImplementation(async function (this: QueryClient,
      ...args: Parameters<QueryClient['invalidateQueries']>) {
      const done = invalidate.apply(this, args)
      // The list read again after the first save: held, so the page stays the new draft's meanwhile.
      if (!held && JSON.stringify(args[0]?.queryKey) === JSON.stringify(PUBLICATIONS_QUERY)) {
        held = true
        await new Promise<void>((resolve) => { release = resolve })
      }
      return done
    })
    let answer = () => {}
    const first = { ...saved(4), wait: new Promise<void>((resolve) => { answer = resolve }) }
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [first, saved(5)] } })
    window.history.replaceState(null, '', '/publications/new')
    render(<App />)
    await openSection('name')
    await userEvent.type(screen.getByTestId('publication-name'), 'Cash week')
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1), { timeout: 10_000 })
    await openSection('name')
    answer()
    await waitFor(() => expect(held).toBe(true))
    expect(window.location.pathname).toBe('/publications/new')
    await userEvent.type(screen.getByTestId('publication-name'), ' two')
    release()
    await waitFor(() => expect(window.location.pathname).toBe('/publications/p1'))
    expect(await screen.findByTestId('publication-name')).toHaveValue('Cash week two')
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(2), { timeout: 4000 })
    expect(processCalls('QB_PUBLICATION_SAVE')[1]).toMatchObject({ publicationId: 'p1', name: 'Cash week two' })
  }, 30_000)

  it('keeps the field typed in, and its selection, when a new draft\'s page opens at its address (S-2, CI 「Access draft」)', async () => {
    // CI (a11y dark, run 47841208160): the name field was focused and selected on the new draft's page as its first
    // save answered; the page then showed a spinner and a new wizard, and the text typed next went nowhere.
    let answer = () => {}
    const first = { ...saved(4), wait: new Promise<void>((resolve) => { answer = resolve }) }
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [first, saved(5)] } })
    window.history.replaceState(null, '', '/publications/new')
    render(<App />)
    await openSection('name')
    await userEvent.type(screen.getByTestId('publication-name'), 'Cash week')
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1), { timeout: 10_000 })
    await openSection('name')
    const before = screen.getByTestId<HTMLInputElement>('publication-name')
    before.focus()
    before.setSelectionRange(0, 4)
    answer()
    await waitFor(() => expect(window.location.pathname).toBe('/publications/p1'))
    // No spinner in between: the saved draft's field is there at once, focused, with the same selection.
    const after = screen.getByTestId<HTMLInputElement>('publication-name')
    expect(after).toHaveFocus()
    expect([after.selectionStart, after.selectionEnd]).toEqual([0, 4])
    // As a browser types into the focused field over its selection (user-event keeps its own record of selections).
    // Nothing changed since the save: the draft as read (the mock's 「Coffee week」), typed over where it was selected.
    expect(after).toHaveValue('Coffee week')
    await userEvent.type(after, 'Fund', { skipClick: true, initialSelectionStart: 0, initialSelectionEnd: 4 })
    expect(after).toHaveValue('Fundee week')
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(2), { timeout: 4000 })
    expect(processCalls('QB_PUBLICATION_SAVE')[1]).toMatchObject({ publicationId: 'p1', name: 'Fundee week' })
  }, 30_000)

  it('gives the opened section\'s heading the focus, but not from a field clicked before it moves (Q119p)', async () => {
    server({})
    window.history.replaceState(null, '', '/publications/new')
    render(<App />)
    await openSection('name')
    await waitFor(() => expect(screen.getByTestId('tab-name')).toHaveFocus())
    await openSection('time')
    // Clicked at once, before the next frame: what is typed goes to the field (CI typed into the heading).
    fireEvent.click(screen.getByTestId('outline-name'))
    const name = screen.getByTestId('publication-name')
    name.focus()
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(name).toHaveFocus()
    await userEvent.type(name, 'Cash week')
    expect(name).toHaveValue('Cash week')
  })

  it('starts a new draft with the first method allowed when the platform\'s is not', async () => {
    const { processCalls } = server({ methods: 'SPONSOR_CASH', processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/new')
    render(<App />)
    await openSection('name')
    await userEvent.type(screen.getByTestId('publication-name'), 'Cash week')
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1), { timeout: 10_000 })
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ rewardMethod: 'SPONSOR_CASH' })
  }, 30_000)

  it('saves a draft from its first page with an allowed method when the one it keeps is no longer allowed', async () => {
    // A draft saved while the platform's Kudos was allowed; the method is chosen on the policy step, which the first
    // page's save never reaches, so the save must not send the method the sponsor may no longer use.
    const { processCalls } = server({ methods: 'SPONSOR_CASH,OFFLINE_REDEEM', processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1?section=quiz')
    render(<App />)
    await screen.findByTestId('publication-wizard')
    await changeAndRevert()
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ rewardMethod: 'SPONSOR_CASH' })
  })
})

describe('digital prizes (Q33)', () => {
  it('asks a digital prize for its delivery and description, sends the shared content once typed, and sums it up', async () => {
    const { processCalls } = server({ methods: 'PLATFORM,DIGITAL_PRIZE',
      tiers: [{ tierId: 't1', publicationId: 'p1', seq: 1, fromScore: 0, toScore: 2, reward: '100' }],
      processes: { QB_PUBLICATION_SAVE: [saved(4, { tierIds: ['t1'] })] } })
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
    expect(fieldTipText(content)).toMatch(/never shown again/)
    await userEvent.type(content, 'STREAM-2026')
    await expectAccessible()
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ rewardMethod: 'DIGITAL_PRIZE', digitalDelivery: 'SHARED',
      digitalDescription: 'A month of streaming', digitalContent: 'STREAM-2026', digitalSendDays: null })
    await openSection('check')
    expect(await recapRow('reward')).toHaveTextContent('Digital prize')
    expect(await reserveRow('yours')).toHaveTextContent('You send the prize yourself')
  })

  it('names the reward fields as decided 2026-12-16: the prize name, an optional how-to-use, where to collect', async () => {
    const field = (m: typeof publishingEn) => m.publishing.field
    expect([publishingZh, publishingJa, publishingEn].map((m) => [field(m).prizeName, field(m).digitalDescription,
      field(m).redeemDescription])).toEqual([['奖品名称', '使用说明（选填）', '领取地点与说明'],
      ['賞品名', '使い方（任意）', '受け取り場所と説明'], ['Prize name', 'How to use (optional)', 'Where to collect and details']])
    expect(publishingZh.publishing.field.digitalDescriptionHint).toBe('怎么使用、有效期、使用限制（最多 {{max}} 个字符）。学者在答题前看到；'
      + '获奖者与码一起看到。不填则只显示奖品名称。')
    expect(publishingZh.publishing.field.redeemDescriptionHint).toBe('在哪里、何时领取，以及使用限制（最多 {{max}} 个字符）。学者在答题前看到。')
    expect(publishingZh.publishing.field.digitalContent).toBe('每位获奖者得到的码或链接')

    // A digital prize saved with its name and no how-to-use text: nothing is asked of it, it is sent as none.
    const { processCalls } = server({ methods: 'DIGITAL_PRIZE', processes: { QB_PUBLICATION_SAVE: [saved(4)] },
      publication: { ...DRAFT, rewardMethod: 'DIGITAL_PRIZE', digitalDelivery: 'SPONSOR_SENT', digitalDescription: null,
        prizeName: 'Streaming month' } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    const description = await screen.findByTestId('publication-digital-description')
    expect(description).toHaveValue('')
    expect(description).not.toBeRequired()
    expect(screen.getByLabelText('How to use (optional)')).toBe(description)
    // S0i: its hint is behind the ⓘ after its name.
    expect(fieldTipText(description)).toMatch(/Left blank, only the prize name is shown/)
    // S11r: the prize name is marked required (* after the label, hidden from readers: the control is required).
    const prizeName = screen.getByTestId('publication-prize-name')
    expect(prizeName).toBeRequired()
    expect(prizeName).toHaveAccessibleName('Prize name')
    expect(document.querySelectorAll('[data-testid$="-prize-name-required"]')).toHaveLength(1)
    expect(document.querySelectorAll('[data-testid$="-digital-description-required"]')).toHaveLength(0)
    expect(screen.queryByTestId('shown-at-prizeDescription')).toBeNull()
    await changeAndRevert()
    await saveNow()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ rewardMethod: 'DIGITAL_PRIZE',
      prizeName: 'Streaming month', digitalDescription: null })
    expect(screen.queryByText(/required/i)).toBeNull()
  })

  it('marks where to collect a prize required and says why (S11r)', async () => {
    server({ methods: 'OFFLINE_REDEEM', publication: { ...DRAFT, rewardMethod: 'OFFLINE_REDEEM', prizeName: 'Tea pack',
      redeemDescription: '' } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    const redeem = await screen.findByTestId('publication-redeem')
    expect(redeem).toBeRequired()
    expect(redeem).toHaveAccessibleName('Where to collect and details')
    // S0i: the hint and why it is required are behind the ⓘ after its name.
    const tip = fieldTipText(redeem)
    // Board 4277 (S11): one paragraph, the length and where Takers read it, then why it is required.
    expect(tip).toBe('Where and when to collect it, and any limits on its use (up to 500 characters). Learners read this '
      + 'before answering. It is collected in person, so where must be written: this field is required.')
    expect(document.querySelectorAll('[data-testid$="-redeem-required"]')).toHaveLength(1)
    expect(screen.queryByTestId('shown-at-prizeDescription')).toBeNull()
    expect(publishingZh.publishing.field.redeemDescriptionNote).toBe('现场领取必须写地点，所以这一栏必填。')
  })

  it('leaves the sealed content alone when nothing is typed, and asks the days of a prize the Sponsor sends', async () => {
    const { processCalls } = server({ methods: 'DIGITAL_PRIZE', processes: { QB_PUBLICATION_SAVE: [saved(4), saved(5)] },
      publication: { ...DRAFT, rewardMethod: 'DIGITAL_PRIZE', digitalDelivery: 'SHARED', digitalDescription: 'A month' } })
    window.history.replaceState(null, '', '/publications/p1?section=reward')
    render(<App />)
    const content = await screen.findByTestId('publication-digital-content')
    expect(content).toHaveValue('')
    await changeAndRevert()
    await saveNow()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ digitalDelivery: 'SHARED', digitalDescription: 'A month' })
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).not.toHaveProperty('digitalContent')

    await userEvent.click(screen.getByTestId('publication-digital-delivery-SPONSOR_SENT'))
    expect(screen.queryByTestId('publication-digital-content')).toBeNull()
    await userEvent.type(screen.getByTestId('publication-digital-send-days'), '7')
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(2))
    expect(processCalls('QB_PUBLICATION_SAVE')[1]).toMatchObject({ digitalDelivery: 'SPONSOR_SENT', digitalSendDays: 7 })
    await openSection('check')
    expect(await reserveRow('yours')).toHaveTextContent('You send the prize yourself')
  })

  it('S8e: an empty code pool is the card alone, two sentences and no button (the 加载码 form above stays)', async () => {
    server({
      publication: { ...DRAFT, rewardMethod: 'DIGITAL_PRIZE', digitalDelivery: 'POOL', digitalDescription: 'A coffee voucher',
        maxWinners: 2 },
      digitalPool: { available: 0, issued: 0, revoked: 0 },
      digitalCodes: [],
    })
    window.history.replaceState(null, '', '/publications/p1/rewards')
    render(<App />)
    const pool = await screen.findByTestId('digital-pool')
    const empty = await within(pool).findByTestId('digital-pool-empty')
    expect(within(empty).getByTestId('empty-title')).toHaveTextContent('No codes yet.')
    expect(within(empty).getByTestId('empty-text')).toHaveTextContent(
      'Once you load codes, one is handed out each time a Learner passes.')
    expect(within(empty).queryByRole('button')).toBeNull()
    expect(within(pool).getByTestId('digital-pool-load')).toBeInTheDocument()
    // No header row, no table / cards switch, no count and no pages.
    expect(within(pool).queryByRole('table')).toBeNull()
    expect(within(pool).queryByRole('columnheader')).toBeNull()
    expect(within(pool).queryByRole('navigation')).toBeNull()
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
    // Q119p (S12): the board's sections, no marks on a page that cannot change.
    expect(outline.getAllByRole('link').map((link) => link.getAttribute('data-testid'))).toEqual(['outline-live',
      'outline-quiz', 'outline-name', 'outline-time', 'outline-reward', 'outline-gain', 'outline-audience',
      'outline-share', 'outline-fees'])
    expect(within(screen.getByTestId('editor-outline')).queryAllByRole('img')).toHaveLength(0)
    // Each closed section says 「看」 (View), not 「改」 (Change).
    expect(screen.getByTestId('tab-quiz')).toHaveTextContent(/View$/)
    // Q119p (S12): 实况 is always open, a heading with no "Done".
    expect(screen.getByTestId('tab-live').tagName).toBe('H2')
    expect(screen.getByTestId('tab-live')).not.toHaveTextContent(/Done$/)
    // Live first: answered, passed, prizes given of the most, the time; the other parts are closed.
    expect(view).toHaveAttribute('data-tab', 'live')
    expect(await screen.findByTestId('publication-live')).toBeInTheDocument()
    expect(screen.getByTestId('live-prizes')).toBeInTheDocument()
    // S12 at 390: the time (「今天 20:00 截止」) breaks only at its spaces, never one character alone on a line.
    expect(screen.getByTestId('live-when-value')).toHaveClass('break-keep')
    expect(screen.queryByTestId('summary-audience')).toBeNull()
    expect(screen.getByTestId('publication-status')).toBeInTheDocument()
    expect(screen.getByTestId('publication-when')).toBeInTheDocument()
    expect(screen.getByTestId('publication-pause')).toBeInTheDocument()
    // S-4 (S12): the other ways on are in 「···」.
    expect(screen.getByTestId('publication-more')).toBeInTheDocument()
    await expectAccessible()
    // The rewards: the entry fee and its income.
    await userEvent.click(screen.getByTestId('tab-reward'))
    expect(screen.getByTestId('summary-entry-fee')).toHaveTextContent('30 Kudos')
    expect(screen.getByTestId('publication-entry-fees')).toBeInTheDocument()
    // Q119p (S12): 实况 stays open whichever section is opened.
    expect(screen.getByTestId('publication-live')).toBeInTheDocument()
    cleanup()
    // An old tab's address opens its section.
    const audience = await open('/publications/p1/audience')
    expect(audience).toHaveAttribute('data-tab', 'audience')
    expect(await screen.findByTestId('summary-audience')).toHaveTextContent('Only people I invite')
  })

  it('opens one section at a time, each showing its blocks', async () => {
    await open('/publications/p1')
    await userEvent.click(screen.getByTestId('tab-quiz'))
    expect(await screen.findByTestId('publication-version')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('tab-audience'))
    expect(await screen.findByTestId('summary-audience')).toHaveTextContent('Only people I invite')
    expect(await screen.findByTestId('publication-invitations')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-version')).toBeNull()
    await userEvent.click(screen.getByTestId('tab-reward'))
    expect(await screen.findByTestId('summary-reward-method')).toBeInTheDocument()
    expect(screen.getByTestId('summary-max-spend')).toHaveTextContent('1,000 Kudos')
    expect(screen.queryByTestId('publication-invitations')).toBeNull()
    await userEvent.click(screen.getByTestId('tab-fees'))
    expect(await screen.findByTestId('publication-fees-hint')).toBeInTheDocument()
    expect(screen.queryByTestId('summary-max-spend')).toBeNull()
    await expectAccessible()
  })

  it('shows what its submission set aside and what became of it, on the fees tab (F-M5)', async () => {
    server({ publication: LIVE, prepayments: [
      { prepaymentId: 'pp1', purpose: 'AUDIENCE', mode: 'PREPAID', amount: 1000, remaining: 400, charged: 600, status: 'OPEN',
        frozenAt: '2026-10-14T01:00:00Z', chargedAt: '2026-10-15T01:00:00Z', releasedAt: null, releaseReason: null },
      { prepaymentId: 'pp2', purpose: 'DISTRIBUTION', mode: 'PREPAID', amount: 500, remaining: 0, charged: 0, status: 'RELEASED',
        frozenAt: '2026-10-10T01:00:00Z', chargedAt: null, releasedAt: '2026-10-12T01:00:00Z',
        releaseReason: 'WITHDRAWN' },
      // Q127: charged in part, the rest given back at its end. Nothing is left in it, and what it paid is what the
      // server says, not all of it.
      { prepaymentId: 'pp3', purpose: 'AUDIENCE', mode: 'PREPAID', amount: 770, remaining: 0, charged: 550,
        status: 'RELEASED', frozenAt: '2026-10-01T01:00:00Z', chargedAt: '2026-10-03T02:00:00Z',
        releasedAt: '2026-10-08T01:00:00Z', releaseReason: 'ENDED' }] })
    window.history.replaceState(null, '', '/publications/p1/fees')
    render(<App />)
    const section = await screen.findByTestId('publication-prepayments')
    const rows = within(section).getAllByTestId('publication-prepayment')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('Audience rules')
    expect(rows[0]).toHaveTextContent('Set aside 1,000 Kudos, left 400 Kudos')
    expect(within(rows[0]).getByTestId('publication-prepayment-charged')).toHaveTextContent('Charged 600 Kudos')
    expect(within(rows[0]).getByTestId('publication-prepayment-state')).toHaveTextContent('Held')
    expect(rows[1]).toHaveAttribute('data-status', 'RELEASED')
    expect(within(rows[1]).getByTestId('publication-prepayment-state')).toHaveTextContent('Given back (you withdrew it)')
    expect(within(rows[1]).queryByTestId('publication-prepayment-charged')).toBeNull()
    expect(within(rows[2]).getByTestId('publication-prepayment-charged')).toHaveTextContent('Charged 550 Kudos')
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
      expect(section).toHaveTextContent('Learners get every reward you set')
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
    await waitFor(() => expect(screen.getByTestId('publication-qr-link')).toHaveTextContent(shareLink('p1')))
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
    await userEvent.click(screen.getByTestId('tab-reward'))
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
    await userEvent.click(await screen.findByTestId('publication-more'))
    await userEvent.click(await screen.findByTestId('publication-share'))
    // The rule of 2026-12-14: the page is in the visitor's interface language, so the link carries none.
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/taker/p/p1`))
    expect(shareLink('a b', 'https://quizbuks.com')).toBe('https://quizbuks.com/taker/p/a%20b')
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
      .toBe(`<svg>${window.location.origin}/taker/p/p1</svg>`)
    expect(image).toHaveAccessibleName('QR code leading to Coffee week')
    expect(within(dialog).getByTestId('publication-qr-link')).toHaveTextContent(`${window.location.origin}/taker/p/p1`)

    await userEvent.click(within(dialog).getByTestId('publication-qr-poster'))
    await waitFor(() => expect(saved).toEqual(['Coffee week poster.png']))
    await userEvent.click(within(dialog).getByTestId('publication-qr-svg'))
    await waitFor(() => expect(saved).toEqual(['Coffee week poster.png', 'Coffee week QR.svg']))
    await userEvent.click(within(dialog).getByTestId('publication-qr-png'))
    await waitFor(() => expect(saved).toEqual(['Coffee week poster.png', 'Coffee week QR.svg', 'Coffee week QR.png']))
  })

  it('shares one link with no language, whatever languages the publication offers (rule of 2026-12-14)', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null)
    server({ publication: { ...DRAFT, status: 'LIVE', revision: 6, languages: 'zh,ja',
      translations: JSON.stringify({ ja: { name: { text: 'コーヒー週間', hash: 'h' } } }) } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-qr'))
    const dialog = await screen.findByTestId('publication-qr-dialog')
    expect(within(dialog).getByTestId('publication-qr-link').textContent).toMatch(/\/taker\/p\/p1$/)
    expect(within(dialog).queryByTestId('publication-qr-language')).toBeNull()
  })

  it('offers no share link for a paused publication', async () => {
    server({ publication: { ...DRAFT, status: 'PAUSED', revision: 7, pausedAt: '2026-10-14T03:00:00Z' } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    expect(await screen.findByTestId('publication-view')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-qr')).toBeNull()
    await userEvent.click(screen.getByTestId('publication-more'))
    expect(await screen.findByTestId('publication-export')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-share')).toBeNull()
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
    await userEvent.click(screen.getByTestId('publication-more'))
    expect(await screen.findByTestId('publication-export')).toBeInTheDocument()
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

  it('lists the conditions as rows, the regions first, and adds or removes one (Q119c, Q119p)', async () => {
    server({ conditions: [{ publicationId: 'p1', criterionKey: 'age', minValue: 20, maxValue: 39 }] })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    // The board's help line, the two pills and 「满足以下全部」.
    expect(await screen.findByTestId('publication-audience')).toHaveAttribute('role', 'radiogroup')
    expect(screen.getByTestId('publication-audience-PUBLIC')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('publication-audience-PUBLIC')).toHaveTextContent('By conditions')
    const rows = await screen.findByRole('list', { name: 'Meeting all of these' })
    await within(rows).findByTestId('audience-age')
    const items = within(rows).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent(/^Country or region of residence.*Learner's profile.*Is one of.*Global/)
    expect(items[1]).toHaveTextContent(/^Age.*Learner's profile.*Between.*20 – 39 years/)
    // One way to compare, still not drawn as disabled (board S11).
    expect(screen.getByRole('combobox', { name: 'How Age compares' })).toBeEnabled()
    // 「＋ 加条件」 is always open: every item under where it comes from, those in use too, found by its name.
    const offered = within(screen.getByTestId('audience-add')).getByRole('group', { name: "From the Learner's profile" })
    expect(within(offered).getAllByRole('button').map((b) => b.textContent))
      // P30 (S11-2): the board's order while headquarters saved none.
      .toEqual(['Country or region of residence', 'City', 'Postal code', 'Age', 'Gender', 'Language used', 'Occupation', 'Interests'])
    expect(screen.getByTestId('audience-age-on')).toHaveAttribute('data-added', 'true')
    await userEvent.type(screen.getByTestId('audience-find'), 'gen')
    expect(within(offered).getAllByRole('button').map((b) => b.textContent)).toEqual(['Gender'])
    await userEvent.click(screen.getByTestId('audience-gender-on'))
    expect(within(rows).getByTestId('audience-gender-cmp')).toHaveTextContent('Is one of')
    expect(within(rows).getByTestId('audience-gender-values')).toHaveTextContent('Choose')
    await userEvent.click(screen.getByRole('button', { name: 'Remove the condition on Age' }))
    expect(within(rows).queryByTestId('audience-age')).toBeNull()
    await userEvent.clear(screen.getByTestId('audience-find'))
    expect(screen.getByTestId('audience-age-on')).toHaveAttribute('data-added', 'false')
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
        QB_AUDIENCE_COUNT: [{ status: 200, body: { output: { count: 120, fewerThan: null,
          reached: { key: 'regions', count: 9600, fewerThan: null }, steps: [
            { key: 'c-cups', count: 300, fewerThan: null }, { key: 'c-teas', count: null, fewerThan: 20 }] } } }],
      },
    })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    await screen.findByTestId('audience-add')
    const custom = await screen.findByTestId('audience-add-custom')
    expect(within(custom).getAllByRole('button').map((b) => b.textContent)).toEqual(['Cups a week?', 'Which teas?'])
    expect(within(custom).getByTestId('audience-new-item')).toHaveAttribute('href', '/scholars/custom-items')
    await userEvent.click(screen.getByTestId('audience-c-cups-on'))
    // A number: at least, its upper bound the item's own; the row reads 「至少 · 3 次」, with no "from".
    const cupsEditor = await valuesOf('c-cups')
    await userEvent.clear(within(cupsEditor).getByTestId('audience-c-cups-min'))
    await userEvent.type(within(cupsEditor).getByTestId('audience-c-cups-min'), '3')
    expect(within(cupsEditor).queryByTestId('audience-c-cups-max')).toBeNull()
    expect(within(cupsEditor).queryByText('From')).toBeNull()
    await userEvent.keyboard('{Escape}')
    expect(screen.getByTestId('audience-c-cups-cmp')).toHaveTextContent('At least')
    expect(screen.getByTestId('audience-c-cups-values')).toHaveTextContent('3 cups')
    await addCondition('c-teas')
    await userEvent.click(within(await valuesOf('c-teas')).getByTestId('audience-c-teas-o2'))
    await userEvent.keyboard('{Escape}')
    // The note names the items and the Sponsor.
    expect(screen.getByTestId('audience-prompt-note')).toHaveTextContent(
      'Learners who have not answered “Cups a week?”, “Which teas?” do not see this publication; their home shows "Answer Acme\'s 2 questions to see more".')
    await expectAccessible()
    // Saved by itself, then counted by itself: the regions' row and each condition's Takers left.
    await saveNow()
    expect(await screen.findByTestId('audience-c-cups-left')).toHaveTextContent('300 left')
    expect(screen.getByTestId('audience-c-teas-left')).toHaveTextContent('Fewer than 20 left')
    expect(screen.getByTestId('audience-regions-left')).toHaveTextContent('9,600 left')
    expect(screen.getByTestId('audience-count-result')).toHaveTextContent('About 120 Learners')
    expect(processCalls('QB_PUBLICATION_AUDIENCE_SAVE')[0]).toMatchObject({ criteria: [
      { key: 'c-cups', min: 3, max: 50 }, { key: 'c-teas', options: ['o2'] }] })
    expect(processCalls('QB_AUDIENCE_COUNT').at(-1)).toEqual({ publicationId: 'p1', order: ['c-cups', 'c-teas'] })
  })

  it('shows the stored conditions, saves them with the draft, and counts the Learners rounded by itself', async () => {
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
    expect(within(age).getByTestId('audience-age-values')).toHaveTextContent('20 – 39 years')
    const ageEditor = await valuesOf('age')
    expect(within(ageEditor).getByTestId('audience-age-min')).toHaveValue('20')
    expect(within(ageEditor).getByTestId('audience-age-max')).toHaveValue('39')
    await userEvent.keyboard('{Escape}')
    // Counted when the draft opens, with no button: 「现在满足条件的学者 …」.
    expect(screen.queryByTestId('audience-count-button')).toBeNull()
    await waitFor(() => expect(screen.getByTestId('audience-count-result')).toHaveTextContent('Fewer than 20 Learners'))
    expect(processCalls('QB_AUDIENCE_COUNT')).toEqual([{ publicationId: 'p1', order: ['age'] }])
    // Nothing chosen of gender until it is added.
    await addCondition('gender')
    const gender = await valuesOf('gender')
    await userEvent.click(within(gender).getByTestId('audience-gender-NO_ANSWER'))
    await userEvent.click(within(gender).getByTestId('audience-gender-FEMALE'))
    await userEvent.keyboard('{Escape}')
    await expectAccessible()

    // Saved with the draft, then counted again, in the order shown (the takers left after each condition).
    await saveNow()
    await waitFor(() => expect(screen.getByTestId('audience-count-result')).toHaveTextContent('About 120 Learners'))
    expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1)
    // P30 (S11-2): in the board's order (年龄 before 性别) while headquarters saved none.
    expect(processCalls('QB_PUBLICATION_AUDIENCE_SAVE')).toEqual([{ publicationId: 'p1', baseRevision: 4, criteria: [
      { key: 'age', min: 20, max: 39 }, { key: 'gender', options: ['FEMALE', 'NO_ANSWER'] }] }])
    expect(processCalls('QB_AUDIENCE_COUNT').at(-1)).toEqual({ publicationId: 'p1', order: ['age', 'gender'] })

    // The next save carries the revision the conditions' save answered.
    await userEvent.click(screen.getByTestId('audience-age-off'))
    await saveNow()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_AUDIENCE_SAVE')).toHaveLength(2))
    expect(processCalls('QB_PUBLICATION_SAVE')[1]).toMatchObject({ baseRevision: 5 })
    expect(processCalls('QB_PUBLICATION_AUDIENCE_SAVE')[1]).toEqual({ publicationId: 'p1', baseRevision: 6, criteria: [
      { key: 'gender', options: ['FEMALE', 'NO_ANSWER'] }] })
    await openSection('check')
    expect(await recapRow('audience')).toHaveTextContent('Gender: Female, Prefer not to say')
  })

  it('asks for an option before sending, and keeps the draft\'s revision when the conditions are refused', async () => {
    const refused = { status: 422, body: { detail: 'Refused', violations: [{ field: 'criteria[0].options',
      ruleCode: 'QB_AUDIENCE_OPTION', message: 'Not an option of this criterion.' }] } }
    const { processCalls } = server({ processes: { QB_PUBLICATION_SAVE: [saved(4), saved(6)],
      QB_PUBLICATION_AUDIENCE_SAVE: [refused, audienceSaved(7)] } })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    await addCondition('interest')
    await saveNow()
    // Added without an option: nothing is sent, and the head says so.
    expect(processCalls('QB_PUBLICATION_SAVE')).toEqual([])
    expect(screen.getByTestId('publication-saved-at')).toHaveTextContent('Draft · not saved')
    await userEvent.click(within(await valuesOf('interest')).getByTestId('audience-interest-PETS'))
    await userEvent.keyboard('{Escape}')
    // Left for another section: saved, and refused (coming back would be a second save, which is the Sponsor's).
    await openSection('quiz')
    await waitFor(() => expect(processCalls('QB_PUBLICATION_AUDIENCE_SAVE')).toHaveLength(1))
    expect(await screen.findByTestId('publication-save-problems')).toBeInTheDocument()
    // A refused save is not tried again by itself.
    await new Promise((resolve) => setTimeout(resolve, 1500))
    expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1)
    await saveNow()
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

  it('shows the daily prices where a condition is added, closes the closed rule, and the fee the server quotes in 费用, read again after a save', async () => {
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
    await screen.findByTestId('audience-add')
    expect(await screen.findByTestId('audience-gender-price')).toHaveTextContent('100')
    // Not charged for: no price.
    expect(screen.queryByTestId('audience-age-price')).toBeNull()
    expect(screen.getByTestId('audience-interest-closed')).toBeInTheDocument()
    expect(screen.getByTestId('audience-interest-on')).toBeDisabled()
    await userEvent.click(screen.getByTestId('audience-gender-on'))
    await userEvent.click(within(await valuesOf('gender')).getByTestId('audience-gender-FEMALE'))
    await userEvent.keyboard('{Escape}')
    await expectAccessible()
    await openSection('fees')
    expect(await screen.findByTestId('audience-fee-total')).toHaveTextContent('1,000')
    expect(screen.getByTestId('audience-fee-line')).toHaveTextContent('100 Kudos × 7 days')
    expect(screen.getByTestId('audience-fee-minimum')).toBeInTheDocument()
    // F-M7: charged by the day, with no promise of a refund.
    expect(screen.getByTestId('audience-fee')).toHaveTextContent('charged by the day')
    expect(screen.getByTestId('audience-fee')).toHaveTextContent('do not count on a refund')
    expect(processCalls('QB_AUDIENCE_FEE_QUOTE')).toEqual([{ publicationId: 'p1' }, { publicationId: 'p1' }])
  })

  it('charges each custom item as a line of its own, named by its short name or else its question (Q119d §9, Q119q)', async () => {
    const cups = { itemId: 'i1', criterionKey: 'c-cups', answerKind: 'NUMBER', question: JSON.stringify({ en: 'Cups a week?' }),
      unit: null, options: '[]', minValue: 0, maxValue: 50, breaks: null, status: 'ACTIVE', sortOrder: 10, revision: 1,
      figures: null, countedAt: null, usedBy: null }
    const teas = { ...cups, itemId: 'i2', criterionKey: 'c-teas', answerKind: 'MULTI', name: JSON.stringify({ en: 'Usual teas' }),
      question: JSON.stringify({ en: 'Which teas?' }), maxValue: null, sortOrder: 20,
      options: JSON.stringify([{ code: 'o1', name: { en: 'Green' } }]) }
    server({ customItems: [cups, teas], processes: { QB_AUDIENCE_FEE_QUOTE: [quote({ items: [
      { ruleKey: 'gender', criterionKey: 'gender', dailyPrice: 100 },
      { ruleKey: 'custom', criterionKey: 'c-cups', dailyPrice: 30 },
      { ruleKey: 'custom', criterionKey: 'c-teas', dailyPrice: 30 }], subtotal: 1120, fee: 1120 })] } })
    window.history.replaceState(null, '', '/publications/p1?section=fees')
    render(<App />)
    await waitFor(() => expect(screen.getAllByTestId('audience-fee-line')).toHaveLength(3))
    const lines = screen.getAllByTestId('audience-fee-line')
    expect(lines[0]).toHaveTextContent('Gender: 100 Kudos × 7 days')
    expect(lines[1]).toHaveTextContent('Custom items · Cups a week?: 30 Kudos × 7 days')
    expect(lines[2]).toHaveTextContent('Custom items · Usual teas: 30 Kudos × 7 days')
    expect(screen.getByTestId('audience-fee-total')).toHaveTextContent('1,120')
  })

  it('shows nothing while conditions are not charged for', async () => {
    server({ processes: { QB_AUDIENCE_FEE_QUOTE: [{ status: 200, body: { output: {
      quote: { enabled: false, owner: 'direct', days: 7, items: [], subtotal: 0, minimumFee: 0, fee: 0 },
      rules: rules(100) } } }] } })
    window.history.replaceState(null, '', '/publications/p1?section=audience')
    render(<App />)
    await screen.findByTestId('audience-add')
    expect(await screen.findByTestId('audience-gender-on')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('audience-interest-closed')).toBeInTheDocument())
    expect(screen.queryByTestId('audience-gender-price')).toBeNull()
    await userEvent.keyboard('{Escape}')
    await openSection('fees')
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
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    await openSection('audience')
    expect(await screen.findByTestId('audience-regions')).toBeInTheDocument()
    expect(screen.getByTestId('publication-conditions')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('publication-audience-INVITED'))
    expect(screen.queryByTestId('audience-regions')).toBeNull()
    expect(screen.queryByTestId('publication-conditions')).toBeNull()
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(2))
    expect(processCalls('QB_PUBLICATION_SAVE')[1]).toMatchObject({ audience: 'INVITED', regions: [] })
    await openSection('check')
    expect(await recapRow('audience')).toHaveTextContent('Only people I invite')
  })

  it('leads from a live invited publication to its list on the Learners\' invitation lists (Q119e, S19b)', async () => {
    const live = { ...DRAFT, status: 'LIVE', audience: 'INVITED', regions: 'GLOBAL', approvedAt: '2026-10-15T00:00:00Z' }
    server({
      publication: live,
      mailServer: VERIFIED_SERVER,
      invitations: [
        { invitationId: 'i1', email: 'alice@example.com', status: 'SENT', addedAt: '2026-10-15T01:00:00Z', sentCount: 1 },
        { invitationId: 'i2', email: 'bob@example.com', status: 'ANSWERED', addedAt: '2026-10-15T01:00:00Z', sentCount: 1 },
        { invitationId: 'i3', email: 'carol@example.com', status: 'ADDED', addedAt: '2026-10-17T01:00:00Z', sentCount: 0 },
      ],
    })
    window.history.replaceState(null, '', '/publications/p1/audience')
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('summary-audience')).toHaveTextContent('Only people I invite'))
    expect(screen.queryByText('Regions')).toBeNull()
    const row = await screen.findByTestId('publication-invitations')
    await waitFor(() => expect(row).toHaveTextContent('Invitation list · 3 people'))
    expect(row).toHaveAttribute('href', expect.stringContaining('/scholars/invitations?publication=p1'))
  })
})

describe('copying a publication and moving its settings (Q102)', () => {
  const LIVE = { ...DRAFT, status: 'LIVE', revision: 6, passScore: 2, fullScore: 2 }
  const TIERS = [{ tierId: 't1', publicationId: 'p1', fromScore: 0, toScore: 1, reward: '0' },
    { tierId: 't2', publicationId: 'p1', fromScore: 2, toScore: 2, reward: '50' }]

  it('copies onto the same version from the next hour for as many days, and opens the last step', async () => {
    // The next hour is after the moment the test starts (not after "now" at the end: the hour may turn meanwhile).
    const started = Date.now()
    const { processCalls } = server({ publication: LIVE, tiers: TIERS,
      processes: { QB_PUBLICATION_COPY: [saved(1)] } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-more'))
    await userEvent.click(await screen.findByTestId('publication-copy'))
    const dialog = await screen.findByTestId('publication-copy-dialog')
    await waitFor(() => expect(within(dialog).getByTestId('transfer-version')).toHaveTextContent('Version 1'))
    expect(within(dialog).getByTestId('transfer-days')).toHaveValue('7')
    await expectAccessible(dialog)
    await userEvent.type(within(dialog).getByTestId('transfer-name'), 'Coffee week 2')
    await userEvent.click(within(dialog).getByTestId('publication-copy-confirm'))
    await waitFor(() => expect(processCalls('QB_PUBLICATION_COPY')).toHaveLength(1))
    const call = processCalls('QB_PUBLICATION_COPY')[0] as Record<string, string | null>
    expect(call).toMatchObject({ publicationId: 'p1', name: 'Coffee week 2', versionId: null })
    expect(Date.parse(call.endAt!) - Date.parse(call.startAt!)).toBe(7 * 86_400_000)
    expect(Date.parse(call.startAt!)).toBeGreaterThan(started)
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
    await userEvent.click(await screen.findByTestId('publication-more'))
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

  it('exports the settings into a file', async () => {
    const files: Blob[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      files.push(blob as Blob)
      return 'blob:settings'
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    server({ publication: { ...LIVE, budgetCap: '1000' }, tiers: TIERS,
      conditions: [{ criterionKey: 'gender', valueCode: 'FEMALE' }] })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('publication-more'))
    await userEvent.click(await screen.findByTestId('publication-export'))
    await waitFor(() => expect(files).toHaveLength(1))
    const text = await files[0].text()
    expect(JSON.parse(text)).toMatchObject({ format: 'quizbuks.publication-settings', name: 'Coffee week',
      budgetCap: 1000, conditions: [{ key: 'gender', options: ['FEMALE'] }] })
    expect(text).not.toContain('versionId')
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
    await next()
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
    await saveNow()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ rewardMethod: 'OFFLINE_REDEEM',
      redeemDescription: 'A coffee of your choice', assets: { prizeAssetId: 'a-coffee' } })
    // Now the description alone from a text of its use; the prize card's copy changed, so it is not named.
    await userEvent.click(screen.getByTestId('publication-redeem-library-pick'))
    const texts = await screen.findAllByTestId('asset-picker-item')
    expect(texts.map((item) => item.dataset.id)).toEqual(['a-redeem'])
    await userEvent.click(texts[0])
    await waitFor(() => expect(screen.getByTestId('publication-redeem')).toHaveValue('Show this at the counter'))
    await saveNow()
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
    await saveNow()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).toMatchObject({ referral: { description: 'A cookie for you' },
      assets: { referralAssetId: 'a-referral' } })
  })

  it('sends no assets when nothing was chosen', async () => {
    const { processCalls } = server({ assets: ASSETS, processes: { QB_PUBLICATION_SAVE: [saved(4)] } })
    window.history.replaceState(null, '', '/publications/p1')
    render(<App />)
    await changeAndRevert()
    await next()
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1))
    expect(processCalls('QB_PUBLICATION_SAVE')[0]).not.toHaveProperty('assets')
  })
})
