import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import type { ReactNode } from 'react'
import { initReactI18next } from 'react-i18next'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, AppearanceProvider, EXTENSION_NAMESPACE, Toaster } from '@jabiz/admin'
import { expectAccessible } from '@jabiz/admin/testing'
import ProspectPage from './ProspectPage'
import ProspectSettingsPage from './ProspectSettingsPage'
import ProspectsPage from './ProspectsPage'
import { PERMISSION, PROSPECT_PROCESS, TEMPLATE } from './ids'
import { messages } from './messages'

type Row = Record<string, unknown>

/** The server as the prospecting pages see it through `@jabiz/admin`. */
const server = vi.hoisted(() => ({
  permissions: new Set<string>(),
  prospects: [] as Record<string, unknown>[],
  setting: {} as Record<string, unknown>,
  directions: [] as Record<string, unknown>[],
  switchRows: [] as Record<string, unknown>[],
  changes: [] as Record<string, unknown>[],
  runQuery: vi.fn(),
  runProcess: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
}))

vi.mock('@jabiz/admin', async (original) => {
  const actual = await original<typeof import('@jabiz/admin')>()
  return {
    ...actual,
    api: { GET: server.get, POST: server.post },
    unwrap: async (call: Promise<unknown>) => call,
    runQuery: server.runQuery,
    runProcess: server.runProcess,
    useAuth: () => ({ can: (p: string) => server.permissions.has(p) }),
    UserName: ({ id }: { id: string | null }) => <span data-testid="user-name">{id}</span>,
  }
})

const PROSPECT = '0192f0a0-0000-7000-8000-00000000e001'

const trial = () => ({
  title: 'Know your sencha',
  intro: 'Five questions.',
  questions: [1, 2, 3, 4, 5].map((n) => ({ stem: `Question ${n}`, options: [
    { text: `Right ${n}`, correct: true }, { text: 'Wrong a', correct: false }, { text: 'Wrong b', correct: false },
    { text: 'Wrong c', correct: false }] })),
})

const prospect = (change: Row = {}): Row => ({ prospectId: PROSPECT, owner: 'op-1', domain: 'greenleaf.example',
  websiteUrl: 'https://greenleaf.example/', company: 'Green Leaf Tea', status: 'DRAFTED', foundAt: '2026-11-02T01:00:00Z',
  language: 'ja', country: 'JP', sellsOnline: true, shopify: true, publicEmail: 'info@greenleaf.example',
  refusesMarketing: false, score: 85, scoreReasons: JSON.stringify(['Teas with a story']),
  products: JSON.stringify([{ name: 'Sencha', description: 'A green tea' }]), trial: JSON.stringify(trial()),
  mailSubject: 'A quiz about your sencha', mailBody: 'Your sencha caught our eye.', revision: 4, ...change })

beforeAll(async () => {
  await i18next.use(initReactI18next).init({ lng: 'en', resources: { en: { [EXTENSION_NAMESPACE]: messages.en } } })
})

beforeEach(() => {
  server.permissions = new Set([PERMISSION.prospectUse, PERMISSION.operatorUse])
  server.prospects = [prospect()]
  server.setting = { owner: 'op-1', enabled: true, dailyCap: 10, minScore: 70, monthlyCostCap: '50.00',
    senderName: 'Kansai Partners', senderAddress: 'Osaka', senderContact: 'ops@kansai.example', revision: 2,
    serverHost: 'smtp.kansai.example', serverPort: 465, serverTls: 'SMTPS', serverUsername: 'ops',
    fromAddress: 'ops@kansai.example', fromName: 'Kansai', verifiedAt: '2026-11-01T01:00:00Z', lastError: null }
  server.directions = [{ directionId: 'd1', name: 'Tea shops', brief: 'Independent tea shops', country: 'JP',
    language: 'ja', active: true, perSearch: 5, lastSearchAt: null, revision: 1, found: 3, sent: 1 }]
  server.switchRows = [
    { paramKey: 'qb.prospect.enabled', value: 'false', paramExists: true },
    { paramKey: 'qb.prospect.model', value: 'claude-opus-5-5', paramExists: true },
    { paramKey: 'qb.prospect.effort', value: 'medium', paramExists: true },
  ]
  server.changes = []
  server.post.mockReset().mockImplementation(async () => ({ items: server.changes }))
  server.runQuery.mockReset().mockImplementation(async (id: string, options: { count?: boolean } = {}) => {
    const items = id === TEMPLATE.operatorProspects || id === TEMPLATE.adminProspects ? server.prospects
      : id === TEMPLATE.operatorProspectSetting || id === TEMPLATE.adminProspectSetting ? [server.setting]
        : id === TEMPLATE.operatorProspectDirections || id === TEMPLATE.adminProspectDirections ? server.directions
          : id === TEMPLATE.adminProspectSwitch ? server.switchRows
            : id === TEMPLATE.operators ? [{ operatorId: 'op-1', name: 'Kanto Partners', contactEmail: 'ops@kanto.example' }]
              : []
    return { items, offset: 0, limit: 20, ...(options.count ? { total: items.length } : {}) }
  })
  server.runProcess.mockReset().mockImplementation(async (name: string) =>
    (name === PROSPECT_PROCESS.mailServerSet ? { verified: true, error: null, sentTo: 'me@kansai.example' }
      : { prospectId: PROSPECT, status: 'APPROVED', revision: 3 }))
  server.get.mockReset().mockImplementation(async (path: string) => {
    if (path === '/api/dictionaries/{urn}') return [{ code: 'DRAFTED', label: 'To review' }]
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
        <Toaster />
      </AppearanceProvider>
    </QueryClientProvider>,
  )
}

describe('the businesses found', () => {
  it('lists the drafts first, from the operator’s own template', async () => {
    const { container } = renderAt('/qb/prospects', '/qb/prospects', <ProspectsPage />)
    const row = await screen.findByTestId('prospect-row')
    expect(within(row).getByTestId('prospect-link')).toHaveAttribute('href', `/qb/prospects/${PROSPECT}`)
    expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.operatorProspects, expect.objectContaining({
      params: { status: 'DRAFTED', q: undefined } }))
    expect(screen.queryByTestId('prospects-owner')).not.toBeInTheDocument()
    await expectAccessible(container)
  })

  it('reads an operator’s, chosen by name, through the platform’s template (F-S1b)', async () => {
    server.permissions = new Set([PERMISSION.adminProspect, PERMISSION.operatorsRead])
    renderAt('/qb/prospects?owner=op-1', '/qb/prospects', <ProspectsPage />)
    await screen.findByTestId('prospect-row')
    expect(server.runQuery).toHaveBeenCalledWith(TEMPLATE.adminProspects, expect.objectContaining({
      params: { owner: 'op-1', status: 'DRAFTED', q: undefined } }))
    await waitFor(() => expect(screen.getByTestId('prospects-owner')).toHaveTextContent('Kanto Partners'))
  })

  it('asks the platform to choose an operator first: it has no prospecting of its own (F-S1)', async () => {
    server.permissions = new Set([PERMISSION.adminProspect, PERMISSION.operatorsRead])
    renderAt('/qb/prospects', '/qb/prospects', <ProspectsPage />)
    expect(await screen.findByText('Choose an operator to read its prospecting.')).toBeInTheDocument()
    expect(server.runQuery).not.toHaveBeenCalledWith(TEMPLATE.adminProspects, expect.anything())
    expect(screen.queryByTestId('prospect-settings-link')).not.toBeInTheDocument()
  })
})

describe('a draft', () => {
  it('shows the research, and approves the mail and the quiz as edited, with the revision read', async () => {
    const { container } = renderAt(`/qb/prospects/${PROSPECT}`, '/qb/prospects/:prospectId', <ProspectPage />)
    expect(await screen.findByTestId('prospect-research')).toHaveTextContent('info@greenleaf.example')
    expect(screen.getByTestId('prospect-research')).toHaveTextContent('Teas with a story')
    expect(screen.getAllByTestId('trial-question')).toHaveLength(5)
    await expectAccessible(container)
    const user = userEvent.setup()
    const subject = screen.getByTestId('draft-subject')
    await user.clear(subject)
    await user.type(subject, ' Our quiz ')
    const second = screen.getAllByTestId('trial-question')[0]
    await user.click(within(second).getAllByRole('radio')[1])
    await user.click(screen.getByTestId('draft-approve'))
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledWith(PROSPECT_PROCESS.approve, expect.objectContaining({
      prospectId: PROSPECT, mailSubject: 'Our quiz', mailBody: 'Your sencha caught our eye.', baseRevision: 4 })))
    const sent = server.runProcess.mock.calls[0][1] as { trial: { questions: { options: { correct: boolean }[] }[] } }
    expect(sent.trial.questions[0].options.map((o) => o.correct)).toEqual([false, true, false, false])
  })

  it('discards with a block', async () => {
    renderAt(`/qb/prospects/${PROSPECT}`, '/qb/prospects/:prospectId', <ProspectPage />)
    const user = userEvent.setup()
    await user.click(await screen.findByTestId('draft-discard'))
    const dialog = await screen.findByTestId('discard-dialog')
    await user.click(within(dialog).getByTestId('discard-block'))
    await user.click(within(dialog).getByTestId('discard-submit'))
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledWith(PROSPECT_PROCESS.discard,
      { prospectId: PROSPECT, block: true, note: null }))
  })

  it('offers nothing to decide once sent, nor on another owner’s for headquarters', async () => {
    server.prospects = [prospect({ status: 'SENT', sentAt: '2026-11-03T01:00:00Z' })]
    renderAt(`/qb/prospects/${PROSPECT}`, '/qb/prospects/:prospectId', <ProspectPage />)
    expect(await screen.findByTestId('prospect-read-only')).toBeInTheDocument()
    expect(screen.queryByTestId('draft-approve')).not.toBeInTheDocument()
  })

  it('shows headquarters another owner’s draft without the buttons', async () => {
    server.permissions = new Set([PERMISSION.prospectUse, PERMISSION.adminProspect])
    renderAt(`/qb/prospects/${PROSPECT}?owner=op-1`, '/qb/prospects/:prospectId', <ProspectPage />)
    await screen.findByTestId('prospect-draft')
    expect(screen.queryByTestId('draft-approve')).not.toBeInTheDocument()
  })
})

describe('the settings', () => {
  it('saves the settings with the revision read, tests the mail server and adds a direction', async () => {
    const { container } = renderAt('/qb/prospects/settings', '/qb/prospects/settings', <ProspectSettingsPage />)
    expect(await screen.findByTestId('server-state')).toHaveTextContent('Verified')
    expect(await screen.findByTestId('direction-row')).toHaveTextContent('Tea shops')
    await expectAccessible(container)
    const user = userEvent.setup()
    await user.click(screen.getByTestId('setting-save'))
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledWith(PROSPECT_PROCESS.settingsSave,
      expect.objectContaining({ enabled: true, dailyCap: 10, monthlyCostCap: '50.00', baseRevision: 2 })))
    await user.click(screen.getByTestId('server-save'))
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledWith(PROSPECT_PROCESS.mailServerSet,
      expect.objectContaining({ host: 'smtp.kansai.example', port: 465, tls: 'SMTPS', password: null })))
    await user.click(screen.getByTestId('direction-add'))
    await user.type(screen.getByTestId('direction-name'), 'Sake breweries')
    await user.type(screen.getByTestId('direction-brief'), 'Small breweries with a shop')
    await user.click(screen.getByTestId('direction-save'))
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledWith(PROSPECT_PROCESS.directionSave,
      expect.objectContaining({ name: 'Sake breweries', brief: 'Small breweries with a shop', perSearch: 5,
        active: true })))
  })
})

describe('the platform switch (F-F8, T9)', () => {
  const headquarters = () => {
    server.permissions = new Set([PERMISSION.prospectUse, PERMISSION.adminProspect, PERMISSION.controlPropose,
      PERMISSION.approvalRead])
  }

  it('shows the three in force, the open proposals and when the search runs, and warns while it is off', async () => {
    headquarters()
    server.changes = [{ id: 'c1', attributes: { changeId: 'c1', status: 'PROPOSED', targetEntity: 'SysParam',
      changeValues: JSON.stringify({ paramKey: 'qb.prospect.effort', value: 'high' }), proposedBy: 'u-2',
      reason: 'Deeper research' } }, { id: 'c2', attributes: { changeId: 'c2', status: 'PROPOSED',
      targetEntity: 'SysParam', changeValues: JSON.stringify({ paramKey: 'qb.topup.bank.min', value: '1000' }),
      proposedBy: 'u-2', reason: 'Another' } }]
    const { container } = renderAt('/qb/prospects/settings?owner=op-1', '/qb/prospects/settings',
      <ProspectSettingsPage />)
    const values = await screen.findByTestId('switch-values')
    expect(within(values).getByText('Off')).toBeInTheDocument()
    expect(within(values).getByText('claude-opus-5-5')).toBeInTheDocument()
    // The owner prospects every day (the setting) while the platform switch is off.
    expect(await screen.findByTestId('switch-off-warning')).toBeInTheDocument()
    const proposals = await screen.findAllByTestId('switch-proposal')
    expect(proposals).toHaveLength(1)
    expect(proposals[0]).toHaveTextContent('Deeper research')
    expect(screen.getByTestId('switch-run-time')).toHaveTextContent('UTC')
    expect(screen.getByTestId('switch-run-time')).toHaveTextContent(/23:17|11:17\sPM/)
    expect(server.post).toHaveBeenCalledWith('/api/datasets/{resourceId}/query', expect.objectContaining({
      params: { path: { resourceId: 'urn:jabiz:dataset:platform:SysControlChange' } } }))
    await expectAccessible(container)
  })

  it('proposes only what changed, with the reason, and asks for one first', async () => {
    headquarters()
    renderAt('/qb/prospects/settings', '/qb/prospects/settings', <ProspectSettingsPage />)
    const user = userEvent.setup()
    await user.click(await screen.findByTestId('switch-enabled'))
    await user.click(screen.getByTestId('switch-propose'))
    expect(await screen.findByText('Give a reason.')).toBeInTheDocument()
    expect(server.runProcess).not.toHaveBeenCalled()
    await user.type(screen.getByTestId('switch-reason'), ' Start prospecting ')
    await user.click(screen.getByTestId('switch-propose'))
    expect(await screen.findByTestId('switch-proposed')).toHaveTextContent('Proposed')
    expect(server.runProcess).toHaveBeenCalledTimes(1)
    expect(server.runProcess).toHaveBeenCalledWith('CONTROL_CHANGE_PROPOSE', { targetEntity: 'SysParam',
      values: { paramKey: 'qb.prospect.enabled', value: 'true' }, reason: 'Start prospecting' })
  })

  it('proposes the setup\'s values of the ones never published', async () => {
    headquarters()
    server.switchRows = [{ paramKey: 'qb.prospect.enabled', value: null, paramExists: false }]
    renderAt('/qb/prospects/settings', '/qb/prospects/settings', <ProspectSettingsPage />)
    const user = userEvent.setup()
    expect((await screen.findAllByText('Not published yet')).length).toBe(3)
    await user.type(screen.getByTestId('switch-reason'), 'First values')
    await user.click(screen.getByTestId('switch-propose'))
    await screen.findByTestId('switch-proposed')
    expect(server.runProcess.mock.calls.map((call) => (call[1] as { values: Row }).values)).toEqual([
      // A change that creates a parameter gives its kind and description, the same as QB_SETUP proposes.
      { paramKey: 'qb.prospect.enabled', valueKind: { type: 'bool' }, value: 'false',
        description: 'Whether AI prospecting runs (finding and researching businesses)' },
      { paramKey: 'qb.prospect.model', valueKind: { type: 'code', dictUrn: 'urn:jabiz:dict:quizbuks:ai-model',
        allowedValues: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'] }, value: 'claude-opus-5-5',
        description: 'Claude model that finds and researches businesses' },
      { paramKey: 'qb.prospect.effort', valueKind: { type: 'code', dictUrn: 'urn:jabiz:dict:quizbuks:ai-effort',
        allowedValues: ['low', 'medium', 'high'] }, value: 'medium',
        description: 'Claude\'s effort (thinking depth and cost) when prospecting' }])
  })

  it('shows the values without a form to whoever cannot propose, and no proposals without approval.read', async () => {
    server.permissions = new Set([PERMISSION.prospectUse, PERMISSION.adminProspect])
    server.setting = { ...server.setting, enabled: false }
    renderAt('/qb/prospects/settings', '/qb/prospects/settings', <ProspectSettingsPage />)
    expect(await screen.findByTestId('switch-no-propose')).toBeInTheDocument()
    expect(screen.queryByTestId('switch-form')).not.toBeInTheDocument()
    expect(screen.queryByTestId('switch-off-warning')).not.toBeInTheDocument()
    expect(server.post).not.toHaveBeenCalled()
  })

  it('is not shown to an operator\'s member', async () => {
    renderAt('/qb/prospects/settings', '/qb/prospects/settings', <ProspectSettingsPage />)
    await screen.findByTestId('server-state')
    expect(screen.queryByTestId('prospect-switch')).not.toBeInTheDocument()
    expect(server.runQuery).not.toHaveBeenCalledWith(TEMPLATE.adminProspectSwitch, expect.anything())
  })
})
