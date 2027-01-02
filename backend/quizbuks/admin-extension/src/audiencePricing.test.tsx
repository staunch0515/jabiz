import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, AppearanceProvider, EXTENSION_NAMESPACE, Toaster } from '@jabiz/admin'
import { expectAccessible } from '@jabiz/admin/testing'
import { AudienceConditionPage } from './AudienceConditionPage'
import { AudiencePricesPage, AudienceRulesPage, OperatorAudiencePricesPage } from './AudiencePricingPages'
import { AUDIENCE_PRICING } from './ids'
import { messages } from './messages'

const server = vi.hoisted(() => ({
  rules: [] as Record<string, unknown>[],
  lists: [] as Record<string, unknown>[],
  own: [] as Record<string, unknown>[],
  conditions: [] as Record<string, unknown>[],
  runProcess: vi.fn(),
  runQuery: vi.fn(),
}))

vi.mock('@jabiz/admin', async (original) => {
  const actual = await original<typeof import('@jabiz/admin')>()
  return {
    ...actual,
    runProcess: server.runProcess,
    runQuery: server.runQuery,
    UserName: ({ id }: { id: string | null }) => <span data-testid="user-name">{id}</span>,
  }
})

const NORTH = '0192f0a0-0000-7000-8000-00000000e001'

beforeAll(async () => {
  await i18next.use(initReactI18next).init({ lng: 'en', resources: { en: { [EXTENSION_NAMESPACE]: messages.en } } })
})

beforeEach(() => {
  server.rules = [
    { ruleKey: 'interest', enabled: false, billable: true, sortOrder: 5, updatedAt: '2026-11-01T01:00:00Z', updatedBy: 'u1',
      definition: JSON.stringify({ name: { en: 'Interests' }, source: 'ANSWER', kind: 'MULTI',
        options: [{ code: 'TEA', name: { en: 'Tea', zh: '茶' } }, { code: 'TRAVEL', name: { en: 'Travel' } }] }) },
    { ruleKey: 'city', enabled: true, billable: true, sortOrder: 10, updatedAt: null, updatedBy: null,
      definition: JSON.stringify({ name: { en: 'City' }, source: 'PROFILE', kind: 'OPTIONS' }) },
    { ruleKey: 'topicLevel', enabled: true, billable: true, sortOrder: 155, updatedAt: null, updatedBy: null,
      definition: JSON.stringify({ name: { en: 'Recent level in a topic' }, source: 'COMPUTED', kind: 'PARAMS',
        params: [{}, {}, {}, {}] }) }]
  server.conditions = server.rules
  server.lists = [{ priceListId: 'l2', owner: NORTH, operatorName: 'North', minimumFee: 500, prices: '{"city":50}',
    reason: 'Ours', updatedAt: '2026-11-02T01:00:00Z', updatedBy: 'u2' }]
  server.own = []
  server.runProcess.mockReset().mockResolvedValue({})
  server.runQuery.mockReset().mockImplementation(async (template: string) => ({ items:
    template === AUDIENCE_PRICING.rulesTemplate ? server.rules
      : template === AUDIENCE_PRICING.catalogTemplate || template === AUDIENCE_PRICING.operatorCatalogTemplate
        ? server.conditions
      : template === AUDIENCE_PRICING.pricesTemplate ? server.lists : server.own }))
})

function renderPage(page: React.ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppearanceProvider>
        <MemoryRouter>{page}</MemoryRouter>
        <Toaster />
      </AppearanceProvider>
    </QueryClientProvider>,
  )
}

describe('the audience rules page (Q47c)', () => {
  it('lists what the server knows, where each comes from, and saves them all', async () => {
    const { container } = renderPage(<AudienceRulesPage />)
    const rows = await screen.findAllByTestId('audience-rule-row')
    expect(rows.map((row) => row.dataset.rule)).toEqual(['interest', 'city', 'topicLevel'])
    expect(within(rows[0]).getByTestId('audience-rule-enabled')).not.toBeChecked()
    expect(rows[1]).toHaveTextContent('As shipped')
    expect(rows[2]).toHaveTextContent('Worked out · 4 values to set')
    // Only what is data can be edited here.
    expect(within(rows[0]).getByTestId('audience-condition-edit')).toHaveAttribute('href', '/qb/audience/rules/interest')
    expect(within(rows[2]).queryByTestId('audience-condition-edit')).toBeNull()
    await expectAccessible(container)
    await userEvent.click(within(rows[1]).getByTestId('audience-rule-billable'))
    await userEvent.click(screen.getByTestId('audience-rules-save'))
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledWith(AUDIENCE_PRICING.rulesSet, { rules: [
      { ruleKey: 'interest', enabled: false, billable: true, sortOrder: 5 },
      { ruleKey: 'city', enabled: true, billable: false, sortOrder: 10 },
      { ruleKey: 'topicLevel', enabled: true, billable: true, sortOrder: 155 }] }))
  })
})

describe('the page of a condition', () => {
  const at = (ruleKey: string) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppearanceProvider>
        <MemoryRouter initialEntries={[`/qb/audience/rules/${ruleKey}`]}>
          <Routes>
            <Route path="/qb/audience/rules/:ruleKey" element={<AudienceConditionPage />} />
            <Route path="/qb/audience/rules" element={<p>the list</p>} />
          </Routes>
        </MemoryRouter>
      </AppearanceProvider>
    </QueryClientProvider>)

  it('adds one with its options, shown as learners will see it', async () => {
    const { container } = render(at('new'))
    await userEvent.type(screen.getByTestId('condition-name-en'), 'Education')
    await userEvent.click(screen.getByTestId('condition-option-add'))
    const inputs = screen.getAllByTestId('condition-option-en')
    await userEvent.type(inputs[0], 'High school')
    await userEvent.type(inputs[1], 'College')
    await userEvent.type(inputs[2], 'University')
    await userEvent.click(screen.getAllByTestId('condition-option-remove')[1])
    expect(screen.getByTestId('condition-preview')).toHaveTextContent('EducationHigh schoolUniversity')
    await expectAccessible(container)
    await userEvent.click(screen.getByTestId('condition-save'))
    expect(await screen.findByText('the list')).toBeInTheDocument()
    expect(server.runProcess).toHaveBeenCalledWith(AUDIENCE_PRICING.conditionSave, { ruleKey: null,
      name: { en: 'Education' }, question: null, answerKind: 'SINGLE', options: [{ code: null, name: { en: 'High school' } },
        { code: null, name: { en: 'University' } }], unit: null, min: null, max: null, codeChars: null, enabled: true,
      billable: true })
  })

  it('adds a number with its bounds and unit', async () => {
    render(at('new'))
    await userEvent.type(screen.getByTestId('condition-name-en'), 'Children')
    await userEvent.click(screen.getByTestId('condition-kind-NUMBER'))
    await userEvent.type(screen.getByTestId('condition-min'), '0')
    await userEvent.type(screen.getByTestId('condition-max'), '15')
    await userEvent.type(screen.getByTestId('condition-unit-en'), 'children')
    await userEvent.click(screen.getByTestId('condition-save'))
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledWith(AUDIENCE_PRICING.conditionSave,
      expect.objectContaining({ answerKind: 'NUMBER', options: null, min: 0, max: 15, unit: { en: 'children' } })))
  })

  it('changes one: its texts and options, never how it is answered; a refusal is shown', async () => {
    server.runProcess.mockRejectedValue(new ApiError(422, { detail: 'Refused', violations: [
      { field: 'options', ruleCode: 'QB_CRITERION_OPTION_USED', message: 'Somebody chose this option.' }] }))
    render(at('interest'))
    expect(await screen.findByTestId('condition-kind-fixed')).toHaveTextContent('Pick several')
    await userEvent.click(screen.getByTestId('condition-option-add'))
    await userEvent.type(screen.getAllByTestId('condition-option-en')[2], 'Music')
    await userEvent.click(screen.getByTestId('condition-save'))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(server.runProcess).toHaveBeenCalledWith(AUDIENCE_PRICING.conditionSave, expect.objectContaining({
      ruleKey: 'interest', answerKind: 'MULTI', enabled: false, options: [{ code: 'TEA', name: { en: 'Tea', zh: '茶' } },
        { code: 'TRAVEL', name: { en: 'Travel' } }, { code: null, name: { en: 'Music' } }] }))
  })

  it('has no page for a plugin', async () => {
    render(at('topicLevel'))
    expect(await screen.findByText('There is no such condition to change.')).toBeInTheDocument()
  })
})

describe('the audience prices pages (Q47c)', () => {
  it('has no list of headquarters\' own: asks for an operator first, then saves its list with a reason', async () => {
    const { container } = renderPage(<AudiencePricesPage />)
    expect(await screen.findByTestId('price-list-pick')).toBeInTheDocument()
    expect(screen.queryByTestId('price-list-form')).toBeNull()
    // Only operators are offered (the lists read are theirs); nothing says "direct".
    await userEvent.click(screen.getByTestId('price-list-owner'))
    const options = await screen.findAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual(['North'])
    expect(screen.queryByText(/direct/i)).toBeNull()
    await userEvent.keyboard('{Escape}')
    await expectAccessible(container)

    await userEvent.type(screen.getByTestId('price-list-operator-id'), NORTH)
    expect(await screen.findByTestId('price-list-minimum')).toHaveValue('500')
    const save = screen.getByTestId('price-list-save')
    // A reason is needed, and only whole amounts.
    expect(save).toBeDisabled()
    await userEvent.type(screen.getByTestId('price-list-reason'), 'New season')
    const minimum = screen.getByTestId('price-list-minimum')
    await userEvent.clear(minimum)
    await userEvent.type(minimum, '1.5')
    expect(save).toBeDisabled()
    await userEvent.clear(minimum)
    await userEvent.type(minimum, '800')
    await userEvent.click(save)
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledWith(AUDIENCE_PRICING.pricesSet, { owner: NORTH,
      minimumFee: 800, reason: 'New season', prices: [{ ruleKey: 'city', dailyPrice: 50 }] }))
  })

  it('shows a condition nobody priced as free, and prices it', async () => {
    renderPage(<OperatorAudiencePricesPage />)
    const field = (await screen.findAllByTestId('price-list-price')).find((f) => f.dataset.rule === 'topicLevel')!
    expect(field).toHaveValue('')
    expect(field).toHaveAttribute('placeholder', 'No price: free')
    await userEvent.type(field, '50')
    await userEvent.type(screen.getByTestId('price-list-reason'), 'New')
    await userEvent.click(screen.getByTestId('price-list-save'))
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledWith(AUDIENCE_PRICING.operatorPricesSet,
      { owner: null, minimumFee: 0, reason: 'New', prices: [{ ruleKey: 'topicLevel', dailyPrice: 50 }] }))
  })

  it('lets an operator save its own and shows the server\'s refusal of a member who is not the lead', async () => {
    server.runProcess.mockRejectedValue(new ApiError(422, { detail: 'Refused', violations: [
      { field: null, ruleCode: 'QB_OPERATOR_NOT_LEAD', message: 'Only the operator\'s lead may do this.' }] }))
    const { container } = renderPage(<OperatorAudiencePricesPage />)
    expect(await screen.findByTestId('price-list-none')).toBeInTheDocument()
    await expectAccessible(container)
    await userEvent.type(screen.getByTestId('price-list-reason'), 'Ours')
    await userEvent.click(screen.getByTestId('price-list-save'))
    await waitFor(() => expect(server.runProcess).toHaveBeenCalledWith(AUDIENCE_PRICING.operatorPricesSet,
      expect.objectContaining({ owner: null, minimumFee: 0 })))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})
