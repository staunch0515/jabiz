import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import type { ReactNode } from 'react'
import { initReactI18next } from 'react-i18next'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, AppearanceProvider, EXTENSION_NAMESPACE } from '@jabiz/admin'
import { expectAccessible } from '@jabiz/admin/testing'
import FeatureApplicationPage from './FeatureApplicationPage'
import ReviewsPage from './ReviewsPage'
import { featureMessages } from './feature-messages'
import { FEATURE_PROCESS, PERMISSION, TEMPLATE } from './ids'
import { messages } from './messages'

type Row = Record<string, unknown>

/** The server as the application pages see it through `@jabiz/admin`. */
const server = vi.hoisted(() => ({
  permissions: new Set<string>(),
  entry: 'operator',
  rows: [] as Record<string, unknown>[],
  runQuery: vi.fn(),
  runProcess: vi.fn(),
  get: vi.fn(),
}))

vi.mock('@jabiz/admin', async (original) => {
  const actual = await original<typeof import('@jabiz/admin')>()
  return {
    ...actual,
    api: { GET: server.get },
    unwrap: async (call: Promise<unknown>) => call,
    runQuery: server.runQuery,
    runProcess: server.runProcess,
    useAuth: () => ({ can: (p: string) => server.permissions.has(p), entry: server.entry }),
    ApprovalPanel: ({ requestId }: { requestId: string }) => (
      <div data-testid="approval-panel" data-request={requestId}>decide</div>
    ),
  }
})

const ROW = '0192f0a0-0000-7000-8000-00000000f001'

const application = (change: Row = {}): Row => ({ featureRowId: ROW, userId: 'u1', feature: 'SPONSOR_CASH',
  status: 'PENDING', note: 'We pay at the counter.', appliedAt: '2026-12-12T01:00:00Z', approvalRequestId: 'r1',
  cashLimit: null, decidedAt: '2026-12-01T01:00:00Z', rejectReason: 'Verify your company first.', company: 'Acme',
  approvedAt: '2026-11-01T01:00:00Z', verified: true, granted: 'OFFLINE_REDEEM,DIGITAL_PRIZE',
  runningPublications: 2, endedPublications: 5, reports: 0, ...change })

beforeAll(async () => {
  await i18next.use(initReactI18next).init({ lng: 'en', resources: { en: { [EXTENSION_NAMESPACE]: messages.en } } })
})

beforeEach(() => {
  server.entry = 'operator'
  server.permissions = new Set([PERMISSION.reviewSponsor])
  server.rows = [application()]
  server.runQuery.mockReset().mockImplementation(async (id: string, options: {
    count?: boolean; params?: Row
  } = {}) => {
    let items = id === TEMPLATE.featureApplications ? server.rows : []
    if (options.params?.status) items = items.filter((row) => row.status === options.params?.status)
    if (options.params?.featureRowId) items = items.filter((row) => row.featureRowId === options.params?.featureRowId)
    return { items, offset: 0, limit: 20, ...(options.count ? { total: items.length } : {}) }
  })
  server.runProcess.mockReset().mockResolvedValue({ featureRowId: ROW, status: 'PENDING' })
  server.get.mockReset().mockImplementation(async (path: string) => {
    if (path === '/api/dictionaries/{urn}') {
      return [{ code: 'PENDING', label: 'In review' }, { code: 'GRANTED', label: 'Open' },
        { code: 'SPONSOR_CASH', label: 'Cash' }, { code: 'OFFLINE_REDEEM', label: 'In-person redemption' },
        { code: 'DIGITAL_PRIZE', label: 'Digital prize' }]
    }
    throw new ApiError(404, { detail: 'Not found' })
  })
})

function renderAt(path: string, route: string, element: ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppearanceProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path={route} element={element} />
            <Route path="*" element={<p data-testid="elsewhere">elsewhere</p>} />
          </Routes>
        </MemoryRouter>
      </AppearanceProvider>
    </QueryClientProvider>,
  )
}

describe('Applications for reward methods and features (Q125, board O2)', () => {
  it('have every text in every language', () => {
    const keys = (value: object, prefix = ''): string[] => Object.entries(value).flatMap(([key, child]) =>
      typeof child === 'object' && child !== null ? keys(child, `${prefix}${key}.`) : [`${prefix}${key}`])
    const english = keys(featureMessages.en)
    expect(keys(featureMessages.zh)).toEqual(english)
    expect(keys(featureMessages.ja)).toEqual(english)
  })

  it('wait in their own tab of the review queue, the first to arrive at the top', async () => {
    renderAt('/qb/reviews?tab=features', '/qb/reviews', <ReviewsPage />)
    await waitFor(() => expect(screen.getByTestId('tab-feature-applications'))
      .toHaveTextContent('Feature applications (1)'))
    const row = await screen.findByTestId('queue-feature')
    expect(within(row).getByTestId('queue-feature-link')).toHaveAttribute('href', `/qb/feature-applications/${ROW}`)
    expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.featureApplications, expect.objectContaining({
      params: { status: 'PENDING' }, sorts: [{ field: 'appliedAt', asc: true }] }))
  })

  it("are not in the platform's read-across view, which decides none", async () => {
    server.entry = 'admin'
    renderAt('/qb/reviews?tab=features', '/qb/reviews', <ReviewsPage />)
    expect(await screen.findByTestId('tab-sponsors')).toBeInTheDocument()
    expect(screen.queryByTestId('tab-feature-applications')).toBeNull()
    expect(server.runQuery).not.toHaveBeenCalledWith(TEMPLATE.featureApplications, expect.anything())
  })

  it('are not offered to those who do not review Sponsors', async () => {
    server.permissions = new Set([PERMISSION.reviewPublication])
    renderAt('/qb/reviews?tab=features', '/qb/reviews', <ReviewsPage />)
    expect(await screen.findByTestId('tab-publications')).toBeInTheDocument()
    expect(screen.queryByTestId('tab-feature-applications')).toBeNull()
    expect(server.runQuery).not.toHaveBeenCalledWith(TEMPLATE.featureApplications, expect.anything())
  })

  it('show what the decision rests on, take a cash limit and offer the approval panel', async () => {
    const { container } = renderAt(`/qb/feature-applications/${ROW}`, '/qb/feature-applications/:featureRowId',
      <FeatureApplicationPage />)
    expect(await screen.findByTestId('feature-application')).toHaveAttribute('data-status', 'PENDING')
    const facts = screen.getByTestId('feature-application-facts')
    expect(facts).toHaveTextContent('Verified')
    expect(facts).toHaveTextContent('2 running · 5 ended')
    expect(facts).toHaveTextContent('Verify your company first.')
    expect(screen.getByTestId('feature-application-note')).toHaveTextContent('We pay at the counter.')
    expect(screen.getByTestId('approval-panel')).toHaveAttribute('data-request', 'r1')
    await userEvent.type(screen.getByTestId('feature-application-limit-input'), '500')
    await userEvent.click(screen.getByTestId('feature-application-limit-save'))
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledWith(FEATURE_PROCESS.limitSet,
      { featureRowId: ROW, cashLimit: '500' }))
    expect(await screen.findByTestId('feature-application-limit-saved')).toBeInTheDocument()
    await expectAccessible(container)
  })

  it('take no cash limit for another item, and say when the application is decided', async () => {
    server.rows = [application({ feature: 'AI', status: 'GRANTED', rejectReason: null })]
    renderAt(`/qb/feature-applications/${ROW}`, '/qb/feature-applications/:featureRowId', <FeatureApplicationPage />)
    expect(await screen.findByTestId('feature-application-not-pending')).toBeInTheDocument()
    expect(screen.queryByTestId('feature-application-limit')).toBeNull()
    expect(screen.queryByTestId('approval-panel')).toBeNull()
  })

  it("say why the server refused a cash limit", async () => {
    server.runProcess.mockRejectedValue(new ApiError(422, { detail: 'The limit is a whole number of Kudos above 0.' }))
    renderAt(`/qb/feature-applications/${ROW}`, '/qb/feature-applications/:featureRowId', <FeatureApplicationPage />)
    await userEvent.type(await screen.findByTestId('feature-application-limit-input'), '1')
    await userEvent.click(screen.getByTestId('feature-application-limit-save'))
    expect(await screen.findByTestId('feature-application-limit-problem')).toBeInTheDocument()
  })
})
