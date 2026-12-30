import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import type { ReactNode } from 'react'
import { initReactI18next } from 'react-i18next'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, AppearanceProvider, EXTENSION_NAMESPACE, Toaster } from '@jabiz/admin'
import { expectAccessible } from '@jabiz/admin/testing'
import { COVER, PDF, PICTURE, SNAPSHOT_JSON } from './fixtures'
import { textIn } from './hooks'
import { APPROVAL_PROCESS, DATASET, TEMPLATE, PROCESS } from './ids'
import { messages } from './messages'
import { videoPublicationMessages } from './video-publication-messages'
import PublicationReviewPage from './PublicationReviewPage'
import ReviewsPage from './ReviewsPage'
import SponsorReviewPage from './SponsorReviewPage'
import UserSummaryPage from './UserSummaryPage'
import UsersPage from './UsersPage'

type Row = Record<string, unknown>

/** The server as the pages see it through `@jabiz/admin`: datasets, templates and dictionaries. */
const server = vi.hoisted(() => ({
  permissions: new Set<string>(),
  /** The entry signed in at: the operators' own decides its queue; any other reads every operator's. */
  entry: undefined as string | undefined,
  entities: new Map<string, Row | Error | (() => Row | Error)>(),
  datasets: new Map<string, Row[]>(),
  templates: new Map<string, Row[] | Error>(),
  runQuery: vi.fn(),
  runProcess: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
  decided: vi.fn(),
  /** The request's state APPROVAL_DECIDE answers with: APPROVED closes it, PENDING leaves it to the next level. */
  decision: 'APPROVED',
}))

vi.mock('@jabiz/admin', async (original) => {
  const actual = await original<typeof import('@jabiz/admin')>()
  return {
    ...actual,
    api: { GET: server.get, POST: server.post },
    unwrap: async (call: Promise<unknown>) => call,
    runQuery: server.runQuery,
    runProcess: server.runProcess,
    useAuth: () => ({ entry: server.entry, can: (p: string) => server.permissions.has('*') || server.permissions.has(p) }),
    // The platform's own parts that call the server themselves stand in by what they were given.
    FilePreview: ({ fileId, field }: { fileId: string; field: { image?: boolean } }) => (
      <span data-testid="file" data-file={fileId} data-image={field.image === true} />
    ),
    UserName: ({ id }: { id: string | null }) => <span data-testid="user-name">{id}</span>,
    ApprovalPanel: ({ requestId, onDecided }: { requestId: string; onDecided?: (status: string) => void }) => (
      <button type="button" data-testid="approval-panel" data-request={requestId}
        onClick={() => {
          server.decided(requestId)
          onDecided?.(server.decision)
        }}>
        decide
      </button>
    ),
  }
})

const SPONSOR_ID = '0192f0a0-0000-7000-8000-0000000005a1'
const PUBLICATION_ID = '0192f0a0-0000-7000-8000-0000000000b1'
const VERSION_ID = '0192f0a0-0000-7000-8000-0000000000e1'
const REQUEST_ID = '0192f0a0-0000-7000-8000-0000000000a1'

function publication(status = 'PENDING_REVIEW'): Row {
  return {
    publicationId: PUBLICATION_ID, publisherKind: 'SPONSOR', publisherId: SPONSOR_ID, quizId: 'quiz-1',
    versionId: VERSION_ID, versionLabel: 'v1',
    name: 'Spring run', regions: 'JP,ASIA', startAt: '2026-11-01T00:00:00Z', endAt: '2026-11-08T00:00:00Z',
    timeLimitSec: 300, passScore: 3, fullScore: 5, budgetCap: 10000, maxReward: 100, maxSpend: 5000, maxWinners: 50,
    status, approvalRequestId: REQUEST_ID, submittedAt: '2026-10-15T01:00:00Z',
    rejectReason: status === 'DRAFT' ? 'Too easy.' : null,
  }
}

const SPONSOR: Row = {
  userId: SPONSOR_ID, contactName: 'Rhea', company: 'Rhea Co', intro: 'We ask **questions**.', avatar: 'avatar-1',
  reviewStatus: 'PENDING', termsAcceptedAt: '2026-10-14T00:00:00Z', approvalRequestId: 'sponsor-request',
  submittedAt: '2026-10-14T00:00:00Z',
}

const USER: Row = {
  userId: SPONSOR_ID, userName: 'rhea@example.com', email: 'rhea@example.com', emailVerified: true, enabled: true,
  displayName: 'Rhea', countryCode: 'JP', countryName: { en: 'Japan', ja: '日本', zh: '日本' }, city: 'Kyoto', registeredAt: '2026-10-01T00:00:00Z',
  sponsorStatus: 'APPROVED', company: 'Rhea Co', banned: false,
}

beforeAll(async () => {
  await i18next.use(initReactI18next).init({ lng: 'en', resources: { en: { [EXTENSION_NAMESPACE]: messages.en } } })
})

beforeEach(() => {
  server.permissions = new Set(['qb.review.publication', 'qb.review.sponsor', 'qb.admin.quiz.read',
    'qb.admin.users.read', 'qb.admin.publication.read'])
  server.entities = new Map<string, Row | Error | (() => Row | Error)>([
    [`${DATASET.publication}/${PUBLICATION_ID}`, publication()],
    [`${DATASET.version}/${VERSION_ID}`, { versionId: VERSION_ID, label: 'v1', title: 'World capitals',
      contentHash: 'a'.repeat(64), versionedAt: '2026-10-14T00:00:00Z', content: SNAPSHOT_JSON }],
  ])
  server.datasets = new Map([
    [DATASET.tier, [{ seq: 1, fromScore: 3, toScore: 4, reward: 10 }, { seq: 0, fromScore: 0, toScore: 2, reward: 0 },
      { seq: 2, fromScore: 5, toScore: 5, reward: 100 }]],
    [DATASET.sponsor, [SPONSOR]],
    [DATASET.ban, []],
    [DATASET.sponsorMethods, []],
    // F-C1d: the Sponsor's page also shows their asset library (assets.test.tsx).
    [DATASET.asset, []],
  ])
  server.templates = new Map<string, Row[] | Error>([
    [TEMPLATE.publications, [{ ...publication(), quizTitle: 'World capitals', sponsorCompany: 'Rhea Co' }]],
    [TEMPLATE.rewardDefaults, [{ paramKey: 'qb.reward.default-methods', value: 'OFFLINE_REDEEM', paramExists: true,
      seq: 1 }, { paramKey: 'qb.reward.max-per-attempt', value: '0', paramExists: true, seq: 2 }]],
    [TEMPLATE.quizTakedowns, []],
    [TEMPLATE.publicationFunds, [{ publicationId: PUBLICATION_ID, fundsShort: true, pendingCount: 2,
      pendingAmount: 300 }]],
    [TEMPLATE.sponsors, [{ onboardingId: 'o1', ...SPONSOR, email: 'rhea@example.com' }]],
    [TEMPLATE.users, [USER]],
    [TEMPLATE.attempts, [{ attemptId: 'a1', publicationId: PUBLICATION_ID, name: 'Spring run', status: 'SUBMITTED',
      startedAt: '2026-10-15T00:00:00Z', score: 4, fullScore: 5, passed: true, rewardStatus: 'PAID' }]],
    [TEMPLATE.attemptRewards, [{ attemptId: 'a1', name: 'Spring run', submittedAt: '2026-10-15T00:05:00Z',
      reward: 7777, fee: 0, rewardStatus: 'PAID' }]],
    [TEMPLATE.transfers, [{ transferId: 't1', amount: 1200, fee: 0, net: 1200, status: 'PAID',
      createdAt: '2026-10-15T00:00:00Z' }]],
    [TEMPLATE.payoutAccounts, [{ status: 'ENABLED', payoutsEnabled: true, externalAccountId: 'acct_1234567890WXYZ' }]],
    [TEMPLATE.topUps, [{ topUpId: 'u1', amount: 5000, status: 'PAID', createdAt: '2026-10-10T00:00:00Z' }]],
  ])
  server.get.mockReset().mockImplementation(async (path: string, options: { params: { path: Record<string, string> } }) => {
    if (path === '/api/dictionaries/{urn}') return []
    const { resourceId, id } = options.params.path
    const found = server.entities.get(`${resourceId}/${id}`)
    const value = typeof found === 'function' ? found() : found
    if (value === undefined) throw new ApiError(404, { detail: 'Not found' })
    if (value instanceof Error) throw value
    return { id, attributes: value }
  })
  server.post.mockReset().mockImplementation(async (_path: string,
    options: { params: { path: { resourceId: string } }; body: { filters?: { field: string; value: unknown }[] } }) => {
    const rows = server.datasets.get(options.params.path.resourceId)
    if (!rows) throw new ApiError(403, { detail: 'Forbidden' })
    const matching = rows.filter((row) => (options.body.filters ?? []).every((f) => row[f.field] === undefined
      || row[f.field] === f.value))
    return { items: matching.map((attributes) => ({ attributes })) }
  })
  server.runQuery.mockReset().mockImplementation(async (id: string,
    options: { offset?: number; limit?: number; count?: boolean } = {}) => {
    const rows = server.templates.get(id)
    if (rows instanceof Error) throw rows
    const all = rows ?? []
    const offset = options.offset ?? 0
    const limit = options.limit ?? 100
    return { items: all.slice(offset, offset + limit), offset, limit, ...(options.count ? { total: all.length } : {}) }
  })
  server.decided.mockReset()
  server.runProcess.mockReset().mockResolvedValue({})
  server.decision = 'APPROVED'
  server.entry = undefined
})

function renderAt(path: string, route: string, element: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AppearanceProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path={route} element={element} />
            <Route path="*" element={<p data-testid="elsewhere">elsewhere</p>} />
          </Routes>
        </MemoryRouter>
        <Toaster />
      </AppearanceProvider>
    </QueryClientProvider>,
  )
}

const renderPublication = () =>
  renderAt(`/qb/reviews/publications/${PUBLICATION_ID}`, '/qb/reviews/publications/:publicationId', <PublicationReviewPage />)

describe('ReviewsPage', () => {
  it('lists the publications waiting for review, the longest waiting first, linking to their review', async () => {
    renderAt('/qb/reviews', '/qb/reviews', <ReviewsPage />)
    const link = await screen.findByTestId('queue-publication-link')
    expect(link).toHaveTextContent('Spring run')
    expect(link).toHaveAttribute('href', `/qb/reviews/publications/${PUBLICATION_ID}`)
    expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.publications, {
      params: { inReview: true },
      filters: [],
      sorts: [{ field: 'waitingSince', asc: true }],
      offset: 0,
      limit: 20,
      count: true,
    })
    expect(screen.getByTestId('tab-publications')).toHaveTextContent('Publications (1)')
    await userEvent.click(screen.getByTestId('tab-sponsors'))
    const sponsor = await screen.findByTestId('queue-sponsor-link')
    expect(sponsor).toHaveTextContent('Rhea Co')
    expect(sponsor).toHaveAttribute('href', `/qb/reviews/sponsors/${SPONSOR_ID}`)
  })

  it('shows a running publication\'s switch of version among them (Q51)', async () => {
    server.templates.set(TEMPLATE.publications, [{ ...publication('LIVE'), quizTitle: 'World capitals',
      pendingVersionLabel: 'v2', pendingRequestId: 'switch-request', waitingSince: '2026-10-20T00:00:00Z' }])
    renderAt('/qb/reviews', '/qb/reviews', <ReviewsPage />)
    expect(await screen.findByTestId('queue-publication-switch')).toHaveTextContent('World capitals · v1 → v2')
  })

  it('sorts the queue on the server by the column clicked, from the first page (Q53a)', async () => {
    renderAt('/qb/reviews', '/qb/reviews', <ReviewsPage />)
    await screen.findByTestId('queue-publication-link')
    await userEvent.click(screen.getByRole('button', { name: 'Waiting since' }))
    await waitFor(() => expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.publications, expect.objectContaining({
      sorts: [{ field: 'waitingSince', asc: true }], offset: 0 })))
    await userEvent.click(screen.getByRole('button', { name: 'Waiting since' }))
    await waitFor(() => expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.publications, expect.objectContaining({
      sorts: [{ field: 'waitingSince', asc: false }] })))
    // A column the template does not sort by has no button.
    expect(screen.queryByRole('button', { name: 'Budget' })).toBeNull()
  })

  it('offers only the queues the user may review', async () => {
    server.permissions = new Set(['qb.review.publication'])
    renderAt('/qb/reviews?tab=sponsors', '/qb/reviews', <ReviewsPage />)
    expect(await screen.findByTestId('queue-publication-link')).toBeInTheDocument()
    expect(screen.queryByTestId('tab-sponsors')).not.toBeInTheDocument()
    expect(server.runQuery).not.toHaveBeenCalledWith(TEMPLATE.sponsors, expect.anything())
  })

  it('shows the platform every operator\'s queues, read only, by the operator chosen (F-S1b)', async () => {
    server.permissions = new Set(['qb.admin.publication.read', 'qb.admin.users.read', 'qb.admin.operators.read'])
    server.templates.set(TEMPLATE.publications, [{ ...publication('PENDING_REVIEW'), operatorId: 'op-kanto',
      operatorName: 'Kanto Partners' }])
    server.templates.set(TEMPLATE.operators, [{ operatorId: 'op-kanto', name: 'Kanto Partners' }])
    const { container } = renderAt('/qb/reviews?operator=op-kanto', '/qb/reviews', <ReviewsPage />)
    const row = await screen.findByTestId('queue-publication')
    expect(within(row).getByTestId('row-operator')).toHaveTextContent('Kanto Partners')
    expect(screen.getByTestId('tab-sponsors')).toBeInTheDocument()
    expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.publications, expect.objectContaining({
      filters: [{ field: 'operatorId', op: 'eq', value: 'op-kanto' }] }))
    expect(screen.getByText(/Read only: each operator decides its own Sponsors/)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('reviews-operator')).toHaveTextContent('Kanto Partners'))
    await expectAccessible(container)
  })
})

describe('PublicationReviewPage', () => {
  it('shows the settings, the tiers and the whole frozen version with the correct answers', async () => {
    renderPublication()
    expect(await screen.findByRole('heading', { level: 1, name: 'Spring run' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('publication-sponsor')).toHaveTextContent('Rhea Co'))
    // The Sponsor's name comes with the publication's row (the company, as Takers read it): the page asks for no
    // Sponsor's record, which an operator's member may not read.
    expect(server.post.mock.calls.filter(([, o]) => o?.params?.path?.resourceId === DATASET.sponsor)).toHaveLength(0)
    expect(screen.getByTestId('publication-sponsor')).toHaveAttribute('href', `/qb/users/${SPONSOR_ID}`)
    const settings = screen.getByTestId('publication-settings')
    expect(settings).toHaveTextContent('3 of 5')
    expect(settings).toHaveTextContent('300 s')
    // The administration shows the ledger's real currency.
    expect(settings).toHaveTextContent(/10,000/)
    expect(settings).toHaveTextContent(/JPY|¥|￥/)
    expect(within(screen.getByTestId('publication-tiers')).getAllByTestId('publication-tier').map((r) => r.textContent))
      .toEqual([expect.stringMatching(/^0 – 2/), expect.stringMatching(/^3 – 4/), expect.stringMatching(/^5 – 5/)])

    const preview = await screen.findByTestId('version-preview')
    expect(within(preview).getByTestId('preview-title')).toHaveTextContent('World capitals')
    const questions = within(preview).getAllByTestId('preview-question')
    expect(questions).toHaveLength(2)
    expect(questions[0]).toHaveTextContent('Capital of France?')
    expect(questions[1]).toHaveTextContent('Capital of Japan?')
    // One correct option each: single choices, as the taker is shown them (D-Q5-2).
    expect(questions[0]).toHaveTextContent('Single choice')
    const options = within(preview).getAllByTestId('preview-option')
    expect(options.map((o) => o.getAttribute('data-correct'))).toEqual(['true', 'false', 'false', 'true'])
    expect(options[0]).toHaveTextContent('Paris')
    expect(within(options[0]).getByText('Correct answer')).toBeInTheDocument()
    expect(within(options[1]).queryByText('Correct answer')).not.toBeInTheDocument()
    expect(options[3]).toHaveTextContent('(image only)')
    // Every file is shown by its own preview: the cover, the pictures, and PDFs and sounds as downloads.
    const files = within(preview).getAllByTestId('file')
    expect(files.map((f) => f.getAttribute('data-file'))).toEqual(expect.arrayContaining([COVER, PICTURE, PDF]))
    expect(files.find((f) => f.getAttribute('data-file') === PDF)).toHaveAttribute('data-image', 'false')
    expect(within(preview).getAllByTestId('preview-material')).toHaveLength(6)
    // F-S7: a version without the fixed order shuffles its questions for each Taker; no draw by difficulty.
    expect(screen.getByTestId('review-question-order')).toHaveTextContent('Shuffled for each Learner')
    expect(screen.queryByTestId('review-pick-by-difficulty')).toBeNull()
  })

  it('shows a draw by difficulty and a version in the fixed order (F-S7)', async () => {
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, { ...publication(), pickCount: 3,
      pickByDifficulty: '{"EASY":2,"HARD":1}' })
    server.entities.set(`${DATASET.version}/${VERSION_ID}`, { versionId: VERSION_ID, label: 'v1',
      title: 'World capitals', contentHash: 'a'.repeat(64), versionedAt: '2026-10-14T00:00:00Z',
      content: JSON.stringify({ ...JSON.parse(SNAPSHOT_JSON) as Record<string, unknown>, questionOrder: 'fixed' }) })
    renderPublication()
    expect(await screen.findByTestId('review-pick-by-difficulty')).toHaveTextContent('Easy 2 · Hard 1')
    expect(await screen.findByTestId('review-question-order')).toHaveTextContent('Fixed order (as in the quiz)')
  })

  it('opens web links in a new tab and makes no other link live', async () => {
    renderPublication()
    const preview = await screen.findByTestId('version-preview')
    const links = within(preview).getAllByTestId('material-link')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute('href', 'https://video.example/watch?v=1')
    expect(links[0]).toHaveAttribute('target', '_blank')
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer')
    expect(preview).toHaveTextContent('javascript:alert(3)')
    // The introduction's Markdown: no script, no javascript: link.
    const intro = within(preview).getByTestId('preview-intro')
    expect(intro.querySelector('script')).toBeNull()
    for (const anchor of preview.querySelectorAll('a')) {
      expect(anchor.getAttribute('href') ?? '').not.toMatch(/^javascript:/i)
    }
    expect(within(intro).getByText('notes').tagName).toBe('STRONG')
  })

  it('offers the decision while the publication waits, and reads again until its state follows', async () => {
    let reads = 0
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, () => {
      reads += 1
      return publication(reads <= 2 ? 'PENDING_REVIEW' : 'SCHEDULED')
    })
    renderPublication()
    const panel = await screen.findByTestId('approval-panel')
    expect(panel).toHaveAttribute('data-request', REQUEST_ID)
    await userEvent.click(panel)
    expect(server.decided).toHaveBeenCalledWith(REQUEST_ID)
    expect(screen.queryByTestId('approval-panel')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('publication-review')).toHaveAttribute('data-status', 'SCHEDULED'),
      { timeout: 5_000 })
    expect(screen.getByTestId('publication-not-pending')).toBeInTheDocument()
    const settled = reads
    await new Promise((resolve) => setTimeout(resolve, 2_500))
    expect(reads).toBe(settled)
  }, 15_000)

  it('shows the texts in each language offered and decides only once each is ticked as read (Q73b)', async () => {
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, { ...publication(), languages: 'zh,en',
      translations: JSON.stringify({ zh: { name: { text: '春季赛', hash: 'h' } } }) })
    server.entities.set(`${DATASET.version}/${VERSION_ID}`, { versionId: VERSION_ID, label: 'v1', title: 'World capitals',
      contentHash: 'a'.repeat(64), versionedAt: '2026-10-14T00:00:00Z', content: JSON.stringify({
        ...JSON.parse(SNAPSHOT_JSON), schema: 2, translations: { zh: { texts: { title: '首都' }, images: {}, materials: [] } } }) })
    renderPublication()
    const zh = await screen.findByTestId('publication-language-zh')
    expect(screen.getByTestId('publication-language-list')).toHaveTextContent('Chinese (main)English (base)')
    expect(within(zh).getByTestId('publication-language-text')).toHaveTextContent('NameSpring run春季赛')
    expect(screen.getByTestId('publication-needs-languages')).toBeInTheDocument()
    expect(screen.queryByTestId('approval-panel')).not.toBeInTheDocument()
    await userEvent.click(within(zh).getByTestId('publication-language-seen-zh'))
    expect(await screen.findByTestId('approval-panel')).toBeInTheDocument()
  })

  it('asks the AI to compare a language\'s translations and lists what differs, for reference (Q73d-2)', async () => {
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, { ...publication(), languages: 'zh,en',
      translations: JSON.stringify({ zh: { name: { text: '春季赛', hash: 'h' } } }) })
    server.entities.set(`${DATASET.version}/${VERSION_ID}`, { versionId: VERSION_ID, label: 'v1', title: 'World capitals',
      contentHash: 'a'.repeat(64), versionedAt: '2026-10-14T00:00:00Z', content: JSON.stringify({
        ...JSON.parse(SNAPSHOT_JSON), schema: 2, translations: { zh: { texts: { title: '首都' }, images: {}, materials: [] } } }) })
    server.templates.set(TEMPLATE.translationCheck, [{ aiJobId: 'j1', status: 'READY', requestedAt: '2026-10-15T02:00:00Z',
      candidates: JSON.stringify({ schema: 1, language: 'zh', verdicts: [
        { no: 1, key: 'title', consistent: false, note: 'Not the same title' },
        { no: 2, key: 'publication.name', consistent: true, note: '' }] }) }])
    renderPublication()
    const check = await screen.findByTestId('publication-check-zh')
    const difference = await within(check).findByTestId('publication-check-difference')
    expect(difference).toHaveTextContent('Title')
    expect(difference).toHaveTextContent('首都')
    expect(difference).toHaveTextContent('Not the same title')
    expect(within(check).getAllByTestId('publication-check-difference')).toHaveLength(1)
    await userEvent.click(within(check).getByTestId('publication-check-run-zh'))
    expect(server.runProcess).toHaveBeenCalledWith('QB_AI_TRANSLATION_CHECK_REQUEST', { publicationId: PUBLICATION_ID,
      language: 'zh' })
    // For reference only: the decision still waits for the reviewer's own tick, not for the AI.
    expect(screen.getByTestId('publication-needs-languages')).toBeInTheDocument()
  })

  it('shows a publication of several languages by answer language, below the minimum group held back (Q73e-1)',
    async () => {
      server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, { ...publication('LIVE'), languages: 'zh,en' })
      server.templates.set(TEMPLATE.publicationLanguages, [
        { language: 'zh', starts: 12, completions: 10, passRate: '0.8', averageScore: '4.2', minGroup: 5 },
        { language: 'en', starts: 3, completions: 2, passRate: null, averageScore: null, minGroup: 5 }])
      renderPublication()
      const section = await screen.findByTestId('publication-language-figures')
      const rows = within(section).getAllByTestId('publication-language-figure')
      expect(rows.map((r) => r.dataset.language)).toEqual(['zh', 'en'])
      expect(rows[0]).toHaveTextContent('80%')
      expect(rows[1]).toHaveTextContent('Fewer than 5')
    })

  it('says mainland China cannot see a publication whose reviewed version has a foreign video (F-S11)', async () => {
    const next = '0192f0a0-0000-7000-8000-0000000000e3'
    const withVideo = (url: string) => JSON.stringify({ ...JSON.parse(SNAPSHOT_JSON), materials: [{ no: 1,
      kind: 'VIDEO_LINK', title: 'Film', description: null, body: null, url, pdf: null, audio: null, images: [] }] })
    // The publication runs on a Bilibili version (fine) and asks to switch to a YouTube one, for JP and ASIA.
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, { ...publication('LIVE'),
      pendingVersionId: next, pendingVersionLabel: 'v2', pendingRequestId: 'switch-request',
      pendingSince: '2026-10-20T00:00:00Z' })
    server.entities.set(`${DATASET.version}/${VERSION_ID}`, { versionId: VERSION_ID, label: 'v1', title: 'World capitals',
      contentHash: 'a'.repeat(64), versionedAt: '2026-10-14T00:00:00Z',
      content: withVideo('https://www.bilibili.com/video/BV1GJ411x7h7') })
    server.entities.set(`${DATASET.version}/${next}`, { versionId: next, label: 'v2', title: 'World capitals, revised',
      contentHash: 'b'.repeat(64), versionedAt: '2026-10-19T00:00:00Z',
      content: withVideo('https://youtu.be/dQw4w9WgXcQ') })
    server.templates.set(TEMPLATE.videoSites, [{ sites: 'bilibili,youku,tencent' }])
    renderPublication()
    expect(await screen.findByTestId('publication-mainland')).toHaveTextContent('mainland China')
  })

  const versionWithVideo = (url: string) => ({ versionId: VERSION_ID, label: 'v1', title: 'World capitals',
    contentHash: 'a'.repeat(64), versionedAt: '2026-10-14T00:00:00Z', content: JSON.stringify({
      ...JSON.parse(SNAPSHOT_JSON), materials: [{ no: 1, kind: 'VIDEO_LINK', title: 'Film', description: null, body: null,
        url, pdf: null, audio: null, images: [] }] }) })

  it('says the publication is vertical when its video is a Shorts link (F-S10)', async () => {
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, publication('LIVE'))
    server.entities.set(`${DATASET.version}/${VERSION_ID}`, versionWithVideo('https://www.youtube.com/shorts/dQw4w9WgXcQ'))
    renderPublication()
    expect(await screen.findByTestId('publication-vertical')).toHaveTextContent('Vertical video')
  })

  it('marks the pages of other sites the version frames, and no video of a known site or file (F-S15)', async () => {
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, publication('LIVE'))
    server.entities.set(`${DATASET.version}/${VERSION_ID}`, versionWithVideo('https://player.example.com/embed/1'))
    renderPublication()
    const notice = await screen.findByTestId('publication-embedded')
    expect(notice).toHaveTextContent('Embedded pages not of a known site')
    const link = within(notice).getByRole('link', { name: 'https://player.example.com/embed/1' })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    await expectAccessible()
  })

  it('says nothing of embedding for a video file (F-S15)', async () => {
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, publication('LIVE'))
    server.entities.set(`${DATASET.version}/${VERSION_ID}`, versionWithVideo('https://cdn.example.com/clip.mp4'))
    renderPublication()
    expect(await screen.findByTestId('version-preview')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-embedded')).not.toBeInTheDocument()
  })

  it('says nothing of a horizontal video (F-S10)', async () => {
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, publication('LIVE'))
    server.entities.set(`${DATASET.version}/${VERSION_ID}`, versionWithVideo('https://www.youtube.com/watch?v=dQw4w9WgXcQ'))
    renderPublication()
    expect(await screen.findByTestId('version-preview')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-vertical')).not.toBeInTheDocument()
  })

  it('reviews a running publication\'s switch with the version it asks for (Q51)', async () => {
    const next = '0192f0a0-0000-7000-8000-0000000000e2'
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, { ...publication('LIVE'),
      pendingVersionId: next, pendingVersionLabel: 'v2', pendingRequestId: 'switch-request',
      pendingSince: '2026-10-20T00:00:00Z' })
    server.entities.set(`${DATASET.version}/${next}`, { versionId: next, label: 'v2', title: 'World capitals, revised',
      contentHash: 'b'.repeat(64), versionedAt: '2026-10-19T00:00:00Z', content: SNAPSHOT_JSON })
    renderPublication()
    expect(await screen.findByTestId('publication-switch')).toHaveTextContent('from version v1 to v2')
    const panel = await screen.findByTestId('approval-panel')
    expect(panel).toHaveAttribute('data-request', 'switch-request')
    expect(within(await screen.findByTestId('version-preview')).getByTestId('preview-title'))
      .toHaveTextContent('World capitals')
    expect(screen.getByTestId('publication-settings')).toHaveTextContent('World capitals, revised')
  })

  it('links a content administrator to taking a running publication down (Q10b)', async () => {
    server.permissions = new Set([...server.permissions, 'qb.admin.content.write'])
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, publication('LIVE'))
    renderPublication()
    const pause = await screen.findByTestId('publication-admin-pause')
    expect(pause).toHaveAttribute('href',
      `/processes/QB_PUBLICATION_ADMIN_PAUSE/1?publicationId=${PUBLICATION_ID}`)
    expect(screen.getByTestId('publication-admin-end')).toHaveAttribute('href',
      `/processes/QB_PUBLICATION_ADMIN_END/1?publicationId=${PUBLICATION_ID}`)
    expect(screen.queryByTestId('publication-admin-resume')).not.toBeInTheDocument()
  })

  it('offers an administrator\'s pause its resume, with the reason', async () => {
    server.permissions = new Set([...server.permissions, 'qb.admin.content.write'])
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, { ...publication('PAUSED'), pausedBy: 'ADMIN',
      adminReason: 'Reported as misleading' })
    renderPublication()
    expect(await screen.findByTestId('publication-admin-resume')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-admin-pause')).not.toBeInTheDocument()
    expect(screen.getByTestId('publication-admin-paused')).toBeInTheDocument()
    expect(screen.getByTestId('publication-not-pending')).toHaveTextContent('Reported as misleading')
  })

  it('shows the takedowns of the quiz before the decision (Q10b, review M-d)', async () => {
    server.templates.set(TEMPLATE.quizTakedowns, [{ publicationId: 'p-old', name: 'Old run', status: 'ENDED',
      endReason: 'ADMIN', endedAt: '2026-10-10T00:00:00Z', adminReason: 'Copied answers' },
    { publicationId: 'p-ban', name: 'Banned run', status: 'PAUSED', pausedBy: 'ADMIN',
      pausedAt: '2026-10-11T00:00:00Z', adminReason: 'QB_ACCOUNT_SUSPENDED' }])
    renderPublication()
    const section = await screen.findByTestId('publication-takedowns')
    expect(within(section).getAllByTestId('publication-takedown')).toHaveLength(2)
    expect(section).toHaveTextContent('Copied answers')
    expect(section).toHaveTextContent('Account suspended')
    expect(section).not.toHaveTextContent('QB_ACCOUNT_SUSPENDED')
    expect(await screen.findByTestId('approval-panel')).toBeInTheDocument()
  })

  it('offers no decision while the takedowns of the quiz cannot be read', async () => {
    server.templates.set(TEMPLATE.quizTakedowns, new ApiError(500, { detail: 'Down' }))
    renderPublication()
    expect(await screen.findByTestId('publication-takedowns-failed', {}, { timeout: 5_000 })).toBeInTheDocument()
    expect(screen.queryByTestId('approval-panel')).not.toBeInTheDocument()
    expect(screen.getByTestId('publication-needs-content')).toBeInTheDocument()
  }, 10_000)

  it('words a ban\'s pause without the ban\'s reason (Q10b, review L3)', async () => {
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, { ...publication('PAUSED'), pausedBy: 'ADMIN',
      adminReason: 'QB_ACCOUNT_SUSPENDED' })
    renderPublication()
    const notPending = await screen.findByTestId('publication-not-pending')
    expect(notPending).toHaveTextContent('Account suspended')
    expect(notPending).not.toHaveTextContent('QB_ACCOUNT_SUSPENDED')
  })

  it('offers nothing to take down without the permission, or once ended', async () => {
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, publication('LIVE'))
    const { unmount } = renderPublication()
    expect(await screen.findByTestId('publication-not-pending')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-admin')).not.toBeInTheDocument()
    unmount()
    server.permissions = new Set([...server.permissions, 'qb.admin.content.write'])
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, publication('ENDED'))
    renderPublication()
    expect(await screen.findByTestId('publication-not-pending')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-admin')).not.toBeInTheDocument()
  })

  it('offers no decision once the publication left the review, and shows why it was sent back', async () => {
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, publication('DRAFT'))
    renderPublication()
    expect(await screen.findByTestId('publication-not-pending')).toHaveTextContent('Too easy.')
    expect(screen.queryByTestId('approval-panel')).not.toBeInTheDocument()
  })

  it('shows no content and no decision to whom the version is refused', async () => {
    server.permissions = new Set(['qb.admin.publication.read', 'qb.admin.finance.read'])
    server.entities.set(`${DATASET.version}/${VERSION_ID}`, new ApiError(403, { detail: 'Forbidden' }))
    renderPublication()
    expect(await screen.findByText(/do not include the quiz content/)).toBeInTheDocument()
    expect(screen.queryByTestId('version-preview')).not.toBeInTheDocument()
    expect(screen.queryByTestId('approval-panel')).not.toBeInTheDocument()
  })

  it('says when there is no such publication', async () => {
    server.entities.delete(`${DATASET.publication}/${PUBLICATION_ID}`)
    renderPublication()
    expect(await screen.findByText('There is no such publication.')).toBeInTheDocument()
  })
})

describe('PublicationReviewPage, the publication\'s own cover (Q64)', () => {
  it('shows the cover the publication will show, or that the quiz\'s is used', async () => {
    renderPublication()
    const settings = await screen.findByTestId('publication-settings')
    expect(settings).toHaveTextContent("The quiz's cover")
    expect(within(settings).queryByTestId('publication-cover')).not.toBeInTheDocument()
  })

  it('shows its own cover with the settings it is approved with', async () => {
    server.entities.set(`${DATASET.publication}/${PUBLICATION_ID}`, { ...publication(), cover: 'own-cover' })
    renderPublication()
    const cover = await screen.findByTestId('publication-cover')
    expect(within(cover).getByTestId('file')).toHaveAttribute('data-file', 'own-cover')
  })
})

describe('PublicationReviewPage, what the decision waits for', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('offers no decision while the tiers cannot be read, and says so', async () => {
    server.datasets.delete(DATASET.tier)
    renderPublication()
    expect(await screen.findByTestId('version-preview')).toBeInTheDocument()
    const settings = screen.getByTestId('publication-settings')
    expect(await within(settings).findByRole('alert')).toHaveTextContent('Forbidden')
    expect(screen.queryByTestId('publication-tiers')).not.toBeInTheDocument()
    expect(screen.getByTestId('publication-needs-content')).toBeInTheDocument()
    expect(screen.queryByTestId('approval-panel')).not.toBeInTheDocument()
  })

  it('reads the tiers and the version for the request the publication waits for', async () => {
    renderPublication()
    await screen.findByTestId('approval-panel')
    const tierCalls = server.post.mock.calls.filter(([, o]) => o.params.path.resourceId === DATASET.tier)
    expect(tierCalls).toHaveLength(1)
    expect(server.get.mock.calls.filter(([, o]) => o?.params?.path?.resourceId === DATASET.version)).toHaveLength(1)
  })

  it('shows the Sponsor\'s funds to finance only', async () => {
    renderPublication()
    await screen.findByTestId('version-preview')
    expect(screen.queryByTestId('publication-funds')).not.toBeInTheDocument()
    expect(server.runQuery).not.toHaveBeenCalledWith(TEMPLATE.publicationFunds, expect.anything())
  })

  it('shows the funds to finance', async () => {
    server.permissions.add('qb.admin.finance.read')
    renderPublication()
    const funds = await screen.findByTestId('publication-funds')
    expect(funds).toHaveTextContent('Yes')
    expect(funds).toHaveTextContent(/300/)
  })

  it('says when only this level was approved, without waiting for a state', async () => {
    server.decision = 'PENDING'
    renderPublication()
    await userEvent.click(await screen.findByTestId('approval-panel'))
    expect(await screen.findByTestId('decision-level')).toBeInTheDocument()
    expect(screen.queryByTestId('decision-updating')).not.toBeInTheDocument()
    expect(screen.queryByTestId('approval-panel')).not.toBeInTheDocument()
  })

  it('stops waiting after a while, says the state has not updated, and reads again on request', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderPublication()
    const panel = await screen.findByTestId('approval-panel')
    await act(async () => panel.click())
    expect(await screen.findByTestId('decision-updating')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000)
    })
    expect(await screen.findByTestId('decision-not-updated')).toBeInTheDocument()
    const reads = server.get.mock.calls.filter(([, o]) => o?.params?.path?.resourceId === DATASET.publication).length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })
    expect(server.get.mock.calls.filter(([, o]) => o?.params?.path?.resourceId === DATASET.publication))
      .toHaveLength(reads)
    await act(async () => screen.getByTestId('decision-reload').click())
    expect(await screen.findByTestId('decision-updating')).toBeInTheDocument()
  })
})

describe('ReviewsPage paging', () => {
  it('pages the queue and counts all of it', async () => {
    server.templates.set(TEMPLATE.publications, Array.from({ length: 25 }, (_, i) => ({
      ...publication(), publicationId: `p-${i}`, name: `Run ${i}` })))
    renderAt('/qb/reviews', '/qb/reviews', <ReviewsPage />)
    expect(await screen.findAllByTestId('queue-publication')).toHaveLength(20)
    await waitFor(() => expect(screen.getByTestId('tab-publications')).toHaveTextContent('Publications (25)'))
  })
})

describe('SponsorReviewPage', () => {
  it('shows the application with the address and offers the decision while it waits', async () => {
    renderAt(`/qb/reviews/sponsors/${SPONSOR_ID}`, '/qb/reviews/sponsors/:userId', <SponsorReviewPage />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Rhea Co' })).toBeInTheDocument()
    const application = screen.getByTestId('sponsor-application')
    expect(application).toHaveTextContent('Rhea')
    expect(await screen.findByTestId('sponsor-email')).toHaveTextContent('rhea@example.com (verified)')
    expect(within(screen.getByTestId('sponsor-intro')).getByText('questions').tagName).toBe('STRONG')
    expect(within(application).getByTestId('file')).toHaveAttribute('data-file', 'avatar-1')
    expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.users, { params: { userId: SPONSOR_ID }, limit: 1 })
    expect(screen.getByTestId('approval-panel')).toHaveAttribute('data-request', 'sponsor-request')
  })

  it('offers no decision without the permission to review Sponsors', async () => {
    server.permissions = new Set(['qb.admin.users.read'])
    renderAt(`/qb/reviews/sponsors/${SPONSOR_ID}`, '/qb/reviews/sponsors/:userId', <SponsorReviewPage />)
    // F-S1: the Sponsor's operator decides it; the platform reads it.
    expect(await screen.findByText(/The Sponsor’s operator decides this application/)).toBeInTheDocument()
    expect(screen.queryByTestId('approval-panel')).not.toBeInTheDocument()
    // Q22: the methods are shown to everyone, changed only with the permission; without a setting of their own the
    // parameter's default (Q28).
    expect(await screen.findByTestId('sponsor-methods-current'))
      .toHaveTextContent("Allowed now, by the platform's default: OFFLINE_REDEEM")
    expect(screen.queryByTestId('sponsor-methods-save')).toBeNull()
  })

  it('lets an administrator allow cash rewards, keeping the default\'s prize (Q22, Q28)', async () => {
    server.permissions.add('qb.admin.reward-methods')
    renderAt(`/qb/reviews/sponsors/${SPONSOR_ID}`, '/qb/reviews/sponsors/:userId', <SponsorReviewPage />)
    await userEvent.click(await screen.findByTestId('sponsor-method-SPONSOR_CASH'))
    // Q33: the fourth method is offered too, and stays off unless chosen.
    expect(screen.getByTestId('sponsor-method-DIGITAL_PRIZE')).toHaveAttribute('data-state', 'unchecked')
    await userEvent.type(screen.getByTestId('sponsor-methods-note'), 'Trusted shop')
    await userEvent.click(screen.getByTestId('sponsor-methods-save'))
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledWith(PROCESS.rewardMethodsSet,
      { userId: SPONSOR_ID, methods: ['SPONSOR_CASH', 'OFFLINE_REDEEM'], note: 'Trusted shop' }))
  })
})

describe('SponsorReviewPage, a change of profile (Q119k)', () => {
  it('sets the proposed name, logo and introduction beside the approved ones and decides the change', async () => {
    server.datasets.set(DATASET.sponsor, [{ ...SPONSOR, reviewStatus: 'APPROVED', approvalRequestId: 'onboarding',
      approvedAt: '2026-10-15T00:00:00Z', changeStatus: 'PENDING', changeCompany: 'Rhea Quiz Co',
      changeIntro: 'We ask **questions**.', changeAvatar: 'avatar-2', changeRequestId: 'change-request',
      changeSubmittedAt: '2026-12-02T05:05:00Z' }])
    renderAt(`/qb/reviews/sponsors/${SPONSOR_ID}`, '/qb/reviews/sponsors/:userId', <SponsorReviewPage />)
    const change = await screen.findByTestId('sponsor-change')
    expect(within(change).getByTestId('sponsor-change-company')).toHaveTextContent('Rhea Co')
    expect(within(change).getByTestId('sponsor-change-company')).toHaveTextContent('Rhea Quiz Co')
    expect(within(change).getByTestId('sponsor-change-company')).toHaveAttribute('data-changed', 'true')
    expect(within(change).getByTestId('sponsor-change-intro')).toHaveTextContent('Unchanged')
    expect(within(change).getByTestId('approval-panel')).toHaveAttribute('data-request', 'change-request')
    // The application was decided long ago: no panel of its own.
    expect(screen.getAllByTestId('approval-panel')).toHaveLength(1)
  })
})

describe('SponsorReviewPage, the company in three languages (boards S33i, S5bi)', () => {
  const ai = (text: string) => ({ company: { text, hash: 'h', origin: 'AI' } })
  it('lists the names under the company row, the AI\'s marked, without changing the layout', async () => {
    server.datasets.set(DATASET.sponsor, [{ ...SPONSOR, companyLanguage: 'en', companyTranslations: JSON.stringify({
      ja: ai('レア'), zh: { company: { text: '瑞亚', hash: 'h', origin: 'SPONSOR' } } }) }])
    renderAt(`/qb/reviews/sponsors/${SPONSOR_ID}`, '/qb/reviews/sponsors/:userId', <SponsorReviewPage />)
    const names = await screen.findByTestId('sponsor-company-names')
    expect(names).toHaveTextContent('Rhea Co')
    expect(within(names).getByTestId('sponsor-company-ja')).toHaveTextContent('レア')
    expect(within(within(names).getByTestId('sponsor-company-ja')).getByTestId('sponsor-company-ai'))
      .toHaveTextContent('AI')
    expect(within(names).getByTestId('sponsor-company-zh')).toHaveTextContent('瑞亚')
    expect(within(within(names).getByTestId('sponsor-company-zh')).queryByTestId('sponsor-company-ai')).toBeNull()
    expect(screen.getByTestId('approval-panel')).toHaveAttribute('data-request', 'sponsor-request')
  })

  it('says when the name is not translated', async () => {
    server.datasets.set(DATASET.sponsor, [{ ...SPONSOR, companyUntranslated: true }])
    renderAt(`/qb/reviews/sponsors/${SPONSOR_ID}`, '/qb/reviews/sponsors/:userId', <SponsorReviewPage />)
    expect(await screen.findByTestId('sponsor-company-untranslated'))
      .toHaveTextContent('Same in every language (not translated)')
  })
})

describe('UserSummaryPage', () => {
  const renderUser = () => renderAt(`/qb/users/${SPONSOR_ID}`, '/qb/users/:userId', <UserSummaryPage />)

  it('asks nothing about an address that names no user id', async () => {
    renderAt('/qb/users/not-a-user', '/qb/users/:userId', <UserSummaryPage />)
    expect(await screen.findByText('There is no such user.')).toBeInTheDocument()
    expect(server.runQuery).not.toHaveBeenCalled()
  })

  it('shows the profile and attempts, and no money without finance', async () => {
    renderUser()
    expect(await screen.findByRole('heading', { level: 1, name: 'Rhea' })).toBeInTheDocument()
    expect(screen.getByTestId('user-profile')).toHaveTextContent('Japan, Kyoto')
    expect(screen.getByTestId('user-ban')).toHaveTextContent('Not banned')
    expect(screen.getByTestId('user-application')).toHaveAttribute('href', `/qb/reviews/sponsors/${SPONSOR_ID}`)
    expect(await within(screen.getByTestId('user-attempts')).findByText('Spring run')).toBeInTheDocument()
    expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.attempts,
      { filters: [{ field: 'userId', op: 'eq', value: SPONSOR_ID }], offset: 0, limit: 20 })
    expect(screen.queryByTestId('user-finance')).not.toBeInTheDocument()
    expect(screen.getByTestId('user-attempts')).not.toHaveTextContent(/7,777/)
    for (const template of [TEMPLATE.transfers, TEMPLATE.topUps, TEMPLATE.payoutAccounts, TEMPLATE.attemptRewards]) {
      expect(server.runQuery).not.toHaveBeenCalledWith(template, expect.anything())
    }
  })

  it('shows transfers, the payout account by its last four characters and top-ups to finance', async () => {
    server.permissions.add('qb.admin.finance.read')
    renderUser()
    const finance = await screen.findByTestId('user-finance')
    expect(await within(finance).findByText('WXYZ')).toBeInTheDocument()
    expect(finance).not.toHaveTextContent('acct_1234567890WXYZ')
    expect(finance).toHaveTextContent(/1,200/)
    expect(finance).toHaveTextContent(/5,000/)
    expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.topUps,
      { filters: [{ field: 'sponsorId', op: 'eq', value: SPONSOR_ID }], offset: 0, limit: 20 })
    expect(await within(screen.getByTestId('user-rewards')).findByText(/7,777/)).toBeInTheDocument()
  })

  it('shows the acceptances of the terms (Q7b)', async () => {
    server.templates.set(TEMPLATE.consents, [{ consentId: 'c1', kind: 'TERMS_APP', versionNo: 3,
      acceptedAt: '2026-10-16T00:00:00Z', entry: 'app', source: 'RECONSENT', effectiveAt: '2026-10-15T00:00:00Z' }])
    renderUser()
    const consents = await screen.findByTestId('user-consents')
    expect(await within(consents).findByText('app')).toBeInTheDocument()
    expect(consents).toHaveTextContent('3')
    expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.consents,
      { params: { userId: SPONSOR_ID }, offset: 0, limit: 20 })
  })

  it('shows the certificates the user holds, with their numbers, issuer and state (Q77, F-S5b)', async () => {
    server.templates.set(TEMPLATE.certificates, [
      { certificateId: 'cert-1', source: 'CERTIFICATION', subjectKind: 'USER', certification: 'SPONSOR_APPLY',
        holderName: 'Mei', heldFrom: '2026-10-01T00:00:00Z', validUntil: '2099-10-01T00:00:00Z',
        verifyKey: '0123456789abcdef0123456789abcdef', language: 'en', issuedAt: '2026-10-02T00:00:00Z',
        shared: true, revokedAt: null },
      { certificateId: 'cert-2', source: 'NODE', subjectKind: 'USER', certification: null, litId: 'lit-1',
        treeId: 'tree-1', nodeId: 'node-1', certificateNames: JSON.stringify({ en: 'Fair dealing' }),
        issuerName: 'Beans Platform', holderName: 'Mei', heldFrom: '2026-11-02T00:00:00Z', validUntil: null,
        verifyKey: 'fedcba9876543210fedcba9876543210', language: null, issuedAt: '2026-11-02T00:00:00Z',
        shared: true, revokedAt: '2026-11-05T00:00:00Z' }])
    renderUser()
    const certificates = await screen.findByTestId('user-certificates')
    const numbers = await within(certificates).findAllByTestId('certificate-number')
    expect(numbers[0]).toHaveTextContent('0123456789abcdef0123456789abcdef')
    expect(certificates).toHaveTextContent('May apply to become a Sponsor')
    expect(certificates).toHaveTextContent('Mei')
    // A node's certificate: its name, issuer, the day it was lit (no end), and that it was revoked.
    expect(certificates).toHaveTextContent('Fair dealing')
    expect(certificates).toHaveTextContent('Beans Platform')
    expect(certificates).toHaveTextContent('Lit on')
    expect(within(certificates).getAllByTestId('certificate-state').map((badge) => badge.textContent))
      .toEqual(['Valid', 'Revoked'])
    expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.certificates,
      { params: { userId: SPONSOR_ID }, offset: 0, limit: 20 })
  })

  it('shows the ban with its reason', async () => {
    server.templates.set(TEMPLATE.users, [{ ...USER, banned: true }])
    server.datasets.set(DATASET.ban, [{ userId: SPONSOR_ID, banned: true, reason: 'Shared answers.',
      bannedAt: '2026-10-12T00:00:00Z', bannedBy: 'boss' }])
    renderUser()
    expect(await screen.findByText('Shared answers.')).toBeInTheDocument()
    expect(screen.getByTestId('user-ban')).toHaveAttribute('data-banned', 'true')
  })
})

describe('the users list (Q53c-2)', () => {
  it('colours the Sponsor status and a ban, and shows an empty list with a drawing', async () => {
    server.templates.set(TEMPLATE.users, [{ ...USER, banned: true }])
    const { unmount } = renderAt('/qb/users', '/qb/users', <UsersPage />)
    const banned = await screen.findByTestId('user-banned')
    expect(banned).toHaveAttribute('data-status', 'BANNED')
    expect(banned.className).toMatch(/bg-destructive/)
    expect(document.querySelector('[data-status="APPROVED"]')?.className).toMatch(/bg-success/)
    unmount()

    server.templates.set(TEMPLATE.users, [])
    renderAt('/qb/users', '/qb/users', <UsersPage />)
    const empty = await screen.findByTestId('empty-state')
    expect(empty.querySelector('svg')).toHaveAttribute('data-art', 'people')
  })
})

describe('textIn', () => {
  it('shows a multilingual name in the interface language, else English, else Japanese', () => {
    const name = { en: 'Japan', ja: '日本', zh: '日本' }
    expect(textIn(name, 'zh-CN')).toBe('日本')
    expect(textIn(name, 'fr')).toBe('Japan')
    expect(textIn({ ja: '日本' }, 'fr')).toBe('日本')
    expect(textIn(null, 'en')).toBe('')
  })
})

describe('exposure videos in review (Q127 F)', () => {
  const VIDEO_ID = '0192f0a0-0000-7000-8000-0000000000c1'
  const VIDEO_REQUEST = '0192f0a0-0000-7000-8000-0000000000c2'
  const OTHER_ID = '0192f0a0-0000-7000-8000-0000000000c3'
  const OTHER_REQUEST = '0192f0a0-0000-7000-8000-0000000000c4'

  const video = (over: Row = {}): Row => ({
    publicationId: VIDEO_ID, publisherKind: 'SPONSOR', publisherId: SPONSOR_ID, quizId: null, versionId: null,
    form: 'VIDEO', name: 'Spring tea', lead: 'How we pick the leaves', languages: 'en,ja',
    translations: JSON.stringify({ ja: { name: { text: '春のお茶', hash: 'h' }, lead: { text: '茶葉の選び方', hash: 'h' } } }),
    video: 'https://cdn.example.com/tea.mp4', videoDurationSec: 95, videoVertical: true, viewsPlanned: 1200,
    exposureUnit: 3, audience: 'PUBLIC', regions: 'JP', startAt: null, endAt: null,
    status: 'PENDING_REVIEW', approvalRequestId: VIDEO_REQUEST, submittedAt: '2026-12-20T01:00:00Z', ...over,
  })
  const figures = (over: Row = {}): Row => ({ publicationId: VIDEO_ID, viewsPlanned: 1200, views: 0, billable: 0,
    remaining: 1200, openEnded: true, unit: 3, free: false, operatorId: 'op-1', operatorName: 'Kanto Partners',
    ...over })
  const queueRow = (over: Row = {}): Row => ({ ...video(), kind: 'VIDEO', waitingSince: '2026-12-20T01:00:00Z',
    sponsorCompany: 'Vio Tea', ...over })
  const renderVideo = () =>
    renderAt(`/qb/reviews/publications/${VIDEO_ID}`, '/qb/reviews/publications/:publicationId', <PublicationReviewPage />)

  beforeEach(() => {
    server.entities.set(`${DATASET.publication}/${VIDEO_ID}`, video())
    server.templates.set(TEMPLATE.videoPublication, [figures()])
  })

  it('has every text in every language', () => {
    const keys = (value: object, prefix = ''): string[] => Object.entries(value).flatMap(([key, child]) =>
      typeof child === 'object' && child !== null ? keys(child, `${prefix}${key}.`) : [`${prefix}${key}`])
    const english = keys(videoPublicationMessages.en)
    expect(keys(videoPublicationMessages.zh)).toEqual(english)
    expect(keys(videoPublicationMessages.ja)).toEqual(english)
    expect(videoPublicationMessages.zh.kinds.VIDEO).toBe('曝光视频')
    expect(videoPublicationMessages.ja.kinds.VIDEO).toBe('露出動画')
    expect(videoPublicationMessages.zh.fee).toBe('曝光费')
    expect(videoPublicationMessages.ja.fee).toBe('露出料')
    expect(JSON.stringify(videoPublicationMessages.zh)).not.toContain('您')
  })

  it('shows the video, its length and direction, who sees it, its end, the Learners planned and the fee', async () => {
    const { container } = renderVideo()
    const section = await screen.findByTestId('video-review')
    expect(within(section).getByTestId('video-review-kind')).toHaveTextContent('Exposure video')
    const link = within(section).getByTestId('video-review-link')
    expect(link).toHaveAttribute('href', 'https://cdn.example.com/tea.mp4')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(within(section).getByTestId('video-review-length')).toHaveTextContent('1:35')
    expect(within(section).getByTestId('video-review-direction')).toHaveTextContent('Vertical')
    expect(within(section).getByTestId('video-review-end')).toHaveTextContent('No end date')
    expect(within(section).getByTestId('video-review-planned')).toHaveTextContent('1,200')
    await waitFor(() => expect(within(section).getByTestId('video-review-unit'))
      .toHaveTextContent(/^3 Kudos per Learner who watches, the floor of the distribution price of Kanto Partners/))
    expect(section).toHaveTextContent('How we pick the leaves')
    // Not yet on: no viewers; no quiz, tiers or version; no amounts without finance.
    expect(within(section).queryByTestId('video-review-watched')).not.toBeInTheDocument()
    expect(screen.queryByTestId('publication-tiers')).not.toBeInTheDocument()
    expect(screen.queryByTestId('video-review-fee')).not.toBeInTheDocument()
    expect(server.runQuery).not.toHaveBeenCalledWith(TEMPLATE.videoPublicationFee, expect.anything())
    expect(server.post).not.toHaveBeenCalledWith(expect.anything(),
      expect.objectContaining({ params: { path: { resourceId: DATASET.tier } } }))
    await expectAccessible(container)
  })

  it('decides once the title and lead of each other language are ticked as read', async () => {
    renderVideo()
    const ja = await screen.findByTestId('publication-language-ja')
    expect(ja).toHaveTextContent('春のお茶')
    expect(ja).toHaveTextContent('茶葉の選び方')
    expect(screen.queryByTestId('approval-panel')).not.toBeInTheDocument()
    await userEvent.click(within(ja).getByTestId('publication-language-seen-ja'))
    const panel = await screen.findByTestId('approval-panel')
    expect(panel).toHaveAttribute('data-request', VIDEO_REQUEST)
  })

  it('offers no decision while the viewers and the fee cannot be read', async () => {
    server.entities.set(`${DATASET.publication}/${VIDEO_ID}`, video({ languages: 'en', translations: null }))
    server.templates.set(TEMPLATE.videoPublication, new ApiError(503, { detail: 'Busy' }))
    renderVideo()
    expect(await screen.findByTestId('video-review-figures-failed')).toBeInTheDocument()
    expect(screen.getByTestId('publication-needs-content')).toHaveTextContent(/once the video, its viewers/)
    expect(screen.queryByTestId('approval-panel')).not.toBeInTheDocument()
  })

  it('says a Sponsor on the free list pays no exposure fee, and that an end was given', async () => {
    server.entities.set(`${DATASET.publication}/${VIDEO_ID}`, video({ languages: 'en', translations: null,
      exposureUnit: null, endAt: '2027-01-31T00:00:00Z', videoVertical: false }))
    server.templates.set(TEMPLATE.videoPublication, [figures({ unit: null, free: true, openEnded: false })])
    renderVideo()
    await waitFor(() => expect(screen.getByTestId('video-review-unit'))
      .toHaveTextContent('None: this Sponsor is on the list that pays no exposure fee'))
    expect(screen.getByTestId('video-review-end')).toHaveTextContent(/or when the planned viewers have all watched/)
    expect(screen.getByTestId('video-review-direction')).toHaveTextContent('Horizontal')
    expect(await screen.findByTestId('approval-panel')).toBeInTheDocument()
  })

  it('shows a running video its viewers, and finance the amounts', async () => {
    server.permissions.add('qb.admin.finance.read')
    server.entities.set(`${DATASET.publication}/${VIDEO_ID}`, video({ status: 'LIVE', languages: 'en',
      translations: null, endAt: '2027-12-20T00:00:00Z' }))
    server.templates.set(TEMPLATE.videoPublication, [figures({ views: 300, remaining: 900 })])
    server.templates.set(TEMPLATE.videoPublicationFee, [{ publicationId: VIDEO_ID, frozen: 3960, charged: 990,
      released: 0, releasedAt: null }])
    renderVideo()
    expect(await screen.findByTestId('video-review-watched')).toHaveTextContent('300 of 1,200 (900 left)')
    const fee = await screen.findByTestId('video-review-fee')
    expect(fee).toHaveTextContent('3,960')
    expect(fee).toHaveTextContent('990')
    expect(screen.getByTestId('video-review-end')).toHaveTextContent('No end date')
    expect(screen.queryByTestId('approval-panel')).not.toBeInTheDocument()
  })

  it('warns of a video that is a page of another site', async () => {
    server.entities.set(`${DATASET.publication}/${VIDEO_ID}`, video({ video: 'https://pages.example.com/watch/1' }))
    renderVideo()
    expect(await screen.findByTestId('video-review-other-site')).toBeInTheDocument()
  })

  it('names the kind in the queue and approves the ticked exposure videos one after another', async () => {
    server.templates.set(TEMPLATE.publications, [
      { ...publication(), quizTitle: 'World capitals', kind: 'QUIZ' },
      queueRow(),
      queueRow({ publicationId: OTHER_ID, name: 'Autumn tea', approvalRequestId: OTHER_REQUEST }),
    ])
    server.entry = 'operator'
    server.runProcess.mockImplementation(async (_process: string, input: { requestId: string }) => {
      if (input.requestId === OTHER_REQUEST) throw new ApiError(422, { detail: 'Refused' })
      return { status: 'APPROVED' }
    })
    renderAt('/qb/reviews', '/qb/reviews', <ReviewsPage />)
    const rows = await screen.findAllByTestId('queue-publication')
    expect(rows.map((row) => within(row).getByTestId('queue-publication-kind').textContent))
      .toEqual(['Quiz', 'Exposure video', 'Exposure video'])
    expect(within(rows[1]).getByTestId('queue-publication-video')).toHaveTextContent('1:35 · 1,200 planned viewers')
    // The Sponsor by its company's name, as Takers read it, not its contact person's.
    expect(within(rows[1]).getByTestId('queue-publication-sponsor')).toHaveTextContent(/^Vio Tea$/)
    // The column is named for the three kinds; a video's budget is a dash to who reads no amounts, never blank.
    expect(screen.getByRole('columnheader', { name: 'Content' })).toBeInTheDocument()
    expect(within(rows[1]).getByTestId('queue-publication-fee')).toHaveTextContent('—')
    expect(server.runQuery).not.toHaveBeenCalledWith(TEMPLATE.videoPublicationFee, expect.anything())
    // A quiz cannot be ticked; nothing is approved until something is.
    expect(within(rows[0]).queryByTestId('queue-tick')).not.toBeInTheDocument()
    expect(screen.getByTestId('queue-approve-selected')).toBeDisabled()
    await userEvent.click(screen.getByTestId('queue-tick-all'))
    expect(screen.getByTestId('queue-approve-selected')).toHaveTextContent('Approve the selected (2)')
    await userEvent.click(screen.getByTestId('queue-approve-selected'))
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledTimes(2))
    expect(server.runProcess).toHaveBeenNthCalledWith(1, APPROVAL_PROCESS, { requestId: VIDEO_REQUEST, decision: 'APPROVE' })
    expect(server.runProcess).toHaveBeenNthCalledWith(2, APPROVAL_PROCESS, { requestId: OTHER_REQUEST, decision: 'APPROVE' })
    expect(await screen.findByText('1 approved, 1 not approved and still waiting.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('queue-approve-selected')).toHaveTextContent('(0)'))
    // The approved one cannot be ticked again while the queue still lists it; the refused one can.
    const after = screen.getAllByTestId('queue-tick')
    expect(after.map((tick) => tick.getAttribute('data-approved'))).toEqual(['true', 'false'])
    expect(after[0]).toBeDisabled()
    expect(after[1]).toBeEnabled()
  })

  it('offers the platform, reading every operator\'s queue, nothing to tick', async () => {
    server.permissions = new Set(['qb.admin.publication.read', 'qb.review.publication', 'qb.admin.operators.read'])
    server.templates.set(TEMPLATE.publications, [queueRow({ operatorId: 'op-1', operatorName: 'Kanto Partners' })])
    server.templates.set(TEMPLATE.operators, [{ operatorId: 'op-1', name: 'Kanto Partners' }])
    renderAt('/qb/reviews', '/qb/reviews', <ReviewsPage />)
    await screen.findByTestId('queue-publication')
    expect(screen.queryByTestId('queue-approve-bar')).not.toBeInTheDocument()
    expect(screen.queryByTestId('queue-tick')).not.toBeInTheDocument()
  })

  it('shows finance what a video\'s exposure fee sets aside in the budget column', async () => {
    server.permissions.add('qb.admin.finance.read')
    server.templates.set(TEMPLATE.publications, [queueRow()])
    server.templates.set(TEMPLATE.videoPublicationFee, [{ publicationId: VIDEO_ID, frozen: 3960, charged: 0,
      released: 0, releasedAt: null }])
    renderAt('/qb/reviews', '/qb/reviews', <ReviewsPage />)
    await waitFor(() => expect(screen.getByTestId('queue-publication-fee')).toHaveTextContent('3,960'))
  })
})
