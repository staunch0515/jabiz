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
import { APPROVAL_PROCESS, FEATURE_PROCESS, PERMISSION, TEMPLATE } from './ids'
import { messages } from './messages'

type Row = Record<string, unknown>

/** The server as the application pages see it through `@jabiz/admin`. */
const server = vi.hoisted(() => ({
  permissions: new Set<string>(),
  entry: 'operator',
  rows: [] as Record<string, unknown>[],
  environment: 'test',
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
  }
})

const ROW = '0192f0a0-0000-7000-8000-00000000f001'

const application = (change: Row = {}): Row => ({ featureRowId: ROW, userId: 'u1', feature: 'SPONSOR_CASH',
  status: 'PENDING', note: 'We pay at the counter.', appliedAt: '2026-12-12T01:00:00Z', approvalRequestId: 'r1',
  cashLimit: null, decidedAt: '2026-12-01T01:00:00Z', rejectReason: 'Verify your company first.', company: 'Acme',
  approvedAt: '2026-11-01T01:00:00Z', verified: true, verifiedDomain: 'acme.example', usable: 'PLATFORM,OFFLINE_REDEEM,DIGITAL_PRIZE,BENEFIT_SPONSOR',
  runningPublications: 2, endedPublications: 5, reports: 0, ...change })

beforeAll(async () => {
  await i18next.use(initReactI18next).init({ lng: 'en', resources: { en: { [EXTENSION_NAMESPACE]: messages.en } } })
})

beforeEach(() => {
  server.entry = 'operator'
  server.environment = 'test'
  server.permissions = new Set([PERMISSION.reviewSponsor])
  server.rows = [application()]
  server.runQuery.mockReset().mockImplementation(async (id: string, options: {
    count?: boolean; params?: Row
  } = {}) => {
    let items = id === TEMPLATE.featureApplications || id === TEMPLATE.featureApplicationsAcross ? server.rows : []
    if (options.params?.status) {
      items = items.filter((row) => row.status === options.params?.status || row.changeStatus === options.params?.status)
    }
    if (options.params?.featureRowId) items = items.filter((row) => row.featureRowId === options.params?.featureRowId)
    return { items, offset: 0, limit: 20, ...(options.count ? { total: items.length } : {}) }
  })
  server.runProcess.mockReset().mockResolvedValue({ featureRowId: ROW, status: 'PENDING' })
  server.get.mockReset().mockImplementation(async (path: string) => {
    if (path === '/api/dictionaries/{urn}') {
      return [{ code: 'PENDING', label: 'In review' }, { code: 'GRANTED', label: 'Open' },
        { code: 'SPONSOR_CASH', label: 'Cash' }, { code: 'OFFLINE_REDEEM', label: 'In-person redemption' },
        { code: 'DIGITAL_PRIZE', label: 'Digital prize' }, { code: 'PLATFORM', label: 'Kudos' },
        { code: 'BENEFIT_SPONSOR', label: 'Sponsored benefits' }]
    }
    if (path === '/api/auth/entries/{name}') return { environment: server.environment }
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

  it('wait beside the application chosen, the first to arrive at the top, as board O2 draws them', async () => {
    const { container } = renderAt('/qb/reviews?tab=features', '/qb/reviews', <ReviewsPage />)
    await waitFor(() => expect(screen.getByTestId('tab-feature-applications'))
      .toHaveTextContent('Feature applications (1)'))
    const row = await screen.findByTestId('queue-feature')
    expect(row).toHaveTextContent('Acme')
    expect(row).toHaveTextContent('Joined November 1')
    expect(within(row).getByTestId('queue-feature-link')).toHaveAttribute('aria-current', 'true')
    expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.featureApplications, expect.objectContaining({
      params: { status: 'PENDING', firstLaunch: false }, sorts: [{ field: 'appliedAt', asc: true }] }))
    // The first is open on the right: what the item is, and what the decision rests on, in the board's words.
    const chosen = await screen.findByTestId('feature-application')
    expect(chosen).toHaveAttribute('data-status', 'PENDING')
    expect(screen.getByTestId('feature-application-what'))
      .toHaveTextContent('A transfer to the Learner’s bank account, paid once the Sponsor confirms.')
    expect(screen.getByTestId('feature-fact-approvedAt')).toHaveTextContent('Approved November 1 · yours')
    expect(screen.getByTestId('feature-fact-verified')).toHaveTextContent('Verified · acme.example')
    // Everything usable now, the default methods too, in the order of the seven items (the template's order).
    expect(screen.getByTestId('feature-fact-granted'))
      .toHaveTextContent('Kudos, In-person redemption, Digital prize, Sponsored benefits')
    expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.featureApplications, expect.objectContaining({
      params: { featureRowId: ROW, firstLaunch: false } }))
    expect(screen.getByTestId('feature-fact-publications')).toHaveTextContent('Running 2 · ended 5')
    expect(screen.getByTestId('feature-fact-reports')).toHaveTextContent('None')
    expect(screen.getByTestId('feature-fact-last')).toHaveTextContent('Not approved December 1: Verify your company first.')
    expect(screen.getByTestId('feature-application-note')).toHaveTextContent('We pay at the counter.')
    expect(screen.getByTestId('feature-application-grant')).toHaveTextContent('Open')
    expect(screen.getByTestId('feature-application-reject')).toHaveTextContent('Not approve…')
    await expectAccessible(container)
  })

  it('say "never applied" and count the reports', async () => {
    server.rows = [application({ feature: 'AI', decidedAt: null, rejectReason: null, reports: 3 })]
    renderAt(`/qb/reviews?tab=features&item=${ROW}`, '/qb/reviews', <ReviewsPage />)
    expect(await screen.findByTestId('feature-fact-last')).toHaveTextContent('Never applied')
    expect(screen.getByTestId('feature-fact-reports')).toHaveTextContent('3')
    expect(screen.getByTestId('feature-application-what')).toHaveTextContent('Writes and translates questions with AI credit.')
    expect(screen.queryByTestId('feature-application-limit-input')).toBeNull()
  })

  it('open cash with the most per attempt: the limit saved, then the approval of the request that binds it', async () => {
    // Q125b: setting the limit asks for the review again; the request it names is the one approved.
    server.runProcess.mockImplementation(async (id: string) => (id === APPROVAL_PROCESS
      ? { status: 'APPROVED' } : { featureRowId: ROW, status: 'PENDING', approvalRequestId: 'r2' }))
    renderAt(`/qb/reviews?tab=features&item=${ROW}`, '/qb/reviews', <ReviewsPage />)
    await userEvent.click(await screen.findByTestId('feature-application-grant'))
    // No limit yet: asked for first, nothing decided.
    expect(await screen.findByText('Enter the most Kudos per attempt first.')).toBeInTheDocument()
    expect(server.runProcess).not.toHaveBeenCalled()
    await userEvent.type(screen.getByTestId('feature-application-limit-input'), '3000')
    await userEvent.click(screen.getByTestId('feature-application-grant'))
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledWith(APPROVAL_PROCESS,
      { requestId: 'r2', decision: 'APPROVE', reason: undefined }))
    expect(server.runProcess.mock.calls.map((call) => call[0])).toEqual([FEATURE_PROCESS.limitSet, APPROVAL_PROCESS])
    expect(server.runProcess).toHaveBeenCalledWith(FEATURE_PROCESS.limitSet, { featureRowId: ROW, cashLimit: '3000' })
  })

  it('change open cash\'s limit on a second application, as board O2b draws it (Q125b2)', async () => {
    server.rows = [application({ status: 'GRANTED', changeStatus: 'PENDING', cashLimit: '3000', proposedCashLimit: null,
      requestedCashLimit: '5000', cashLimitSetAt: '2026-12-11T01:00:00Z', rejectReason: null })]
    server.runProcess.mockImplementation(async (id: string) => (id === APPROVAL_PROCESS
      ? { status: 'APPROVED' } : { featureRowId: ROW, status: 'GRANTED', approvalRequestId: 'r3' }))
    const { container } = renderAt('/qb/reviews?tab=features', '/qb/reviews', <ReviewsPage />)
    expect(await screen.findByTestId('queue-feature')).toHaveTextContent('Cash · limit change')
    const chosen = await screen.findByTestId('feature-application')
    expect(chosen).toHaveTextContent('Change the limit of “Cash”')
    expect(screen.getByTestId('feature-application-what')).toHaveTextContent(
      'Cash is open already. Approved or not, cash stays open; until it is changed it is paid up to the limit now.')
    // The board's order: joined, verified, the limit now, what the Sponsor would like, then the rest.
    expect([...within(screen.getByTestId('feature-application-facts')).getAllByRole('term')].map((term) =>
      term.textContent)).toEqual(['Joined', 'Company verification', 'Limit now', 'The Sponsor would like', 'Open now',
      'Publications', 'Reports by Learners', 'Last limit change'])
    expect(screen.getByTestId('feature-fact-current')).toHaveTextContent(/Up to 3,000 .+ each time · set by you on December 11/)
    expect(screen.getByTestId('feature-fact-wanted')).toHaveTextContent(/Up to 5,000 .+ each time/)
    expect(screen.getByTestId('feature-fact-last')).toHaveTextContent('Never applied')
    // Filled in with what the Sponsor would like; 「改上限」.
    expect(screen.getByTestId('feature-application-limit-input')).toHaveValue('5000')
    expect(chosen).toHaveTextContent('Filled in with what the Sponsor would like; it is yours to decide. Now it is 3,000.')
    expect(screen.getByTestId('feature-application-grant')).toHaveTextContent('Change the limit')
    await expectAccessible(container)
    await userEvent.click(screen.getByTestId('feature-application-reject'))
    expect(chosen).toHaveTextContent('cash stays open at 3,000.')
    await userEvent.click(screen.getByTestId('feature-application-grant'))
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledWith(APPROVAL_PROCESS,
      { requestId: 'r3', decision: 'APPROVE', reason: undefined }))
    expect(server.runProcess).toHaveBeenCalledWith(FEATURE_PROCESS.limitSet, { featureRowId: ROW, cashLimit: '5000' })
  })

  it('send an application back only with a reason', async () => {
    server.rows = [application({ feature: 'AI' })]
    server.runProcess.mockResolvedValue({ status: 'REJECTED' })
    const { container } = renderAt(`/qb/reviews?tab=features&item=${ROW}`, '/qb/reviews', <ReviewsPage />)
    await userEvent.click(await screen.findByTestId('feature-application-reject'))
    const reason = await screen.findByTestId('feature-application-reason')
    // The cursor is in the box as it opens.
    expect(reason).toHaveFocus()
    await expectAccessible(container)
    await userEvent.click(screen.getByTestId('feature-application-reject'))
    // Empty: said under the box, the cursor back in it, nothing sent.
    expect(await screen.findByTestId('feature-application-reason-required')).toHaveTextContent('Write the reason first.')
    expect(reason).toHaveAttribute('aria-invalid', 'true')
    expect(reason).toHaveFocus()
    expect(server.runProcess).not.toHaveBeenCalled()
    await userEvent.type(reason, 'Finish your company verification first.')
    expect(screen.queryByTestId('feature-application-reason-required')).toBeNull()
    await userEvent.click(screen.getByTestId('feature-application-reject'))
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledWith(APPROVAL_PROCESS,
      { requestId: 'r1', decision: 'REJECT', reason: 'Finish your company verification first.' }))
  })

  it("say why the server refused the limit, and decide nothing", async () => {
    server.runProcess.mockRejectedValue(new ApiError(422, { detail: 'The limit is a whole number of Kudos above 0.' }))
    renderAt(`/qb/reviews?tab=features&item=${ROW}`, '/qb/reviews', <ReviewsPage />)
    await userEvent.type(await screen.findByTestId('feature-application-limit-input'), '1')
    await userEvent.click(screen.getByTestId('feature-application-grant'))
    expect(await screen.findByTestId('feature-application-problem')).toBeInTheDocument()
    expect(server.runProcess).not.toHaveBeenCalledWith(APPROVAL_PROCESS, expect.anything())
  })

  it('say when the application is decided', async () => {
    server.rows = [application({ feature: 'AI', status: 'GRANTED' })]
    renderAt(`/qb/reviews?tab=features&item=${ROW}`, '/qb/reviews', <ReviewsPage />)
    expect(await screen.findByTestId('feature-application-not-pending')).toBeInTheDocument()
    expect(screen.queryByTestId('feature-application-grant')).toBeNull()
  })

  it("are read by the platform across operators, by the operator chosen, without deciding", async () => {
    server.entry = 'admin'
    server.permissions = new Set([PERMISSION.usersRead, PERMISSION.operatorsRead])
    server.rows = [application({ operatorId: 'op1', operatorName: 'Tokyo Ops' })]
    renderAt(`/qb/reviews?tab=features&operator=op1`, '/qb/reviews', <ReviewsPage />)
    const row = await screen.findByTestId('queue-feature')
    expect(row).toHaveTextContent('Joined November 1 · Tokyo Ops')
    expect(screen.getByRole('heading', { name: 'Feature applications waiting for the operators' })).toBeInTheDocument()
    expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.featureApplicationsAcross, expect.objectContaining({
      params: { status: 'PENDING', firstLaunch: false }, filters: [{ field: 'operatorId', op: 'eq', value: 'op1' }] }))
    expect(server.runQuery).not.toHaveBeenCalledWith(TEMPLATE.featureApplications, expect.anything())
    expect(await screen.findByTestId('feature-application-read-only')).toHaveTextContent('The Sponsor’s operator decides.')
    expect(screen.getByTestId('feature-fact-approvedAt')).toHaveTextContent('Approved November 1 · Tokyo Ops')
    expect(screen.queryByTestId('feature-application-grant')).toBeNull()
    expect(screen.queryByTestId('feature-application-limit-input')).toBeNull()
  })

  it('ask as a first launch on production and staging, as the server decides there', async () => {
    server.environment = 'Staging'
    renderAt(`/qb/reviews?tab=features&item=${ROW}`, '/qb/reviews', <ReviewsPage />)
    await screen.findByTestId('feature-fact-granted')
    expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.featureApplications, expect.objectContaining({
      params: { featureRowId: ROW, firstLaunch: true } }))
  })

  it('say "none" when nothing is usable', async () => {
    server.rows = [application({ usable: '' })]
    renderAt(`/qb/reviews?tab=features&item=${ROW}`, '/qb/reviews', <ReviewsPage />)
    expect(await screen.findByTestId('feature-fact-granted')).toHaveTextContent('None')
  })

  it('are not offered to those who do not review Sponsors', async () => {
    server.permissions = new Set([PERMISSION.reviewPublication])
    renderAt('/qb/reviews?tab=features', '/qb/reviews', <ReviewsPage />)
    expect(await screen.findByTestId('tab-publications')).toBeInTheDocument()
    expect(screen.queryByTestId('tab-feature-applications')).toBeNull()
    expect(server.runQuery).not.toHaveBeenCalledWith(TEMPLATE.featureApplications, expect.anything())
  })

  it('open from their old address beside the queue', async () => {
    renderAt(`/qb/feature-applications/${ROW}`, '/qb/feature-applications/:featureRowId', <FeatureApplicationPage />)
    expect(await screen.findByTestId('elsewhere')).toBeInTheDocument()
  })
})
