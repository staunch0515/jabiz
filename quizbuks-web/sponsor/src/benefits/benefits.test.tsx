import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { changeLanguage } from '@jabiz/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { SPONSOR } from '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { conversationPath, idOf, newPurchasePath, PURCHASES_PATH, purchasePath, sideOf } from './api'
import { BenefitsListPage, howOf } from './BenefitsPages'
import { benefitsMessages } from './messages'
import { s20Messages } from './s20Messages'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }

const NOODLES = { offerId: 'o1', kind: 'GOODS', name: 'Beef noodles', description: 'One bowl', image1: null,
  unitValue: 30, pickupAddress: 'Ramen B, Shibuya', pickupHours: '11:00-21:00', terms: null,
  editedAt: '2026-11-03T00:00:00Z', providerCompany: 'Ramen B', conversationId: null }

const PENDING = { purchaseId: 'p1', offerId: 'o1', otherCompany: 'Fridge A', kind: 'GOODS', title: 'Beef noodles',
  unitValue: 30, pickupAddress: 'Ramen B, Shibuya', pickupHours: '11:00-21:00', terms: null, quantity: 100,
  paidAmount: 3000, paidOn: '2026-11-03', proof1: 'f1', note: 'Paid by transfer', status: 'PENDING_PROVIDER',
  submittedAt: '2026-11-03T01:00:00Z', confirmedAt: null, confirmedRevision: null, declineReason: null,
  editedAt: '2026-11-03T01:00:00Z', revision: 3 }

const DIGITAL_CONFIRMED = { ...PENDING, purchaseId: 'p2', kind: 'DIGITAL', title: 'Film pass', pickupAddress: null,
  pickupHours: null, status: 'CONFIRMED', confirmedAt: '2026-11-03T02:00:00Z', confirmedRevision: 3 }

const CONFIRMED_WITH_STATS = { ...PENDING, purchaseId: 'p3', status: 'CONFIRMED', confirmedAt: '2026-11-03T02:00:00Z',
  confirmedRevision: 3, allocated: 60, given: 10, issued: 25, collected: 20, expired: 2, voided: 1,
  suspendedAt: null, suspendReason: null, voidUnused: null }

/** The server for an approved sponsor; `held` is whether it holds the sponsor's benefit certification. */
function server({ held = true, digital = false, confirmed = false, offers = [] }: { held?: boolean; digital?: boolean;
  confirmed?: boolean; offers?: Record<string, unknown>[] } = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    const params = (body?.params ?? {}) as Record<string, unknown>
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 's1', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.publication.write', 'qb.benefit.use'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: 'APPROVED' } }] })
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/queries/qb.sponsor.benefit-access':
        return json(200, { items: [
          { certification: 'BENEFIT_PROVIDER', open: false, treeId: 't1', nodeId: 'n1',
            nodeName: { en: 'Fair dealing', zh: '公平交易', ja: '公正な取引' } },
          { certification: 'BENEFIT_SPONSOR', open: held, treeId: null, nodeId: null, nodeName: null },
        ], offset: 0, limit: 10 })
      case '/api/queries/qb.sponsor.benefit-catalog':
        return json(200, { items: held ? ([NOODLES, ...offers.map((o) => ({ ...o, providerCompany: 'Me', images: [] }))] as Record<string, unknown>[]).filter((o) => !params.offerId || o.offerId === params.offerId) : [],
          offset: 0, limit: 200 })
      case '/api/queries/qb.sponsor.benefit-offers':
        return json(200, { items: offers, offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.benefit-conversations':
        return json(200, { items: [{ conversationId: 'c1', offerId: 'o1', offerName: 'Beef noodles',
          otherCompany: 'Ramen B', lastMessageAt: '2026-11-03T01:00:00Z', lastSender: 'PROVIDER',
          lastBody: '30 each is fine', unread: true }], offset: 0, limit: 200 })
      case '/api/queries/qb.sponsor.benefit-inquiries':
        return json(200, { items: [{ conversationId: 'c2', offerId: 'o2', offerName: 'Haircut', otherCompany: 'Fridge A',
          lastMessageAt: '2026-11-02T01:00:00Z', lastSender: 'SPONSOR', lastBody: 'Hello', unread: true }],
        offset: 0, limit: 200 })
      case '/api/queries/qb.sponsor.benefit-orders':
        return json(200, { items: [confirmed ? CONFIRMED_WITH_STATS : digital ? DIGITAL_CONFIRMED : PENDING], offset: 0,
          limit: 200 })
      case '/api/queries/qb.sponsor.benefit-order-incidents':
        return json(200, { items: [{ incidentId: 'i1', purchaseId: 'p3', redemptionId: null, kind: 'NOT_FULFILLED',
          note: 'Closed on Monday', recordedAt: '2026-11-03T03:00:00Z', recordedBy: 'SPONSOR', resolution: null,
          resolvedAt: null, resolvedBy: null }], offset: 0, limit: 100 })
      case '/api/processes/QB_BENEFIT_PURCHASE_SUSPEND/latest':
        return json(200, { output: { purchaseId: 'p3', status: 'SUSPENDED', paused: 2 } })
      case '/api/processes/QB_BENEFIT_INCIDENT_RESOLVE/latest':
        return json(200, { output: { incidentId: 'i1', resolved: true } })
      case '/api/queries/qb.sponsor.benefit-publications':
        return json(200, { items: params.purchaseId === 'p2' ? [{ publicationId: 'pub1', name: 'Film quiz', status: 'DRAFT',
          rewardMethod: 'DIGITAL_PRIZE', digitalDelivery: 'POOL', maxWinners: 50, benefitPurchaseId: 'p2',
          sponsorCompany: 'Fridge A', available: 0, issued: 0 }] : [], offset: 0, limit: 200 })
      case '/api/queries/qb.sponsor.benefit-digital-pool-summary':
        return json(200, { items: [{ available: 0, issued: 0, revoked: 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.benefit-digital-codes':
        return json(200, { items: [], offset: 0, limit: 20, total: 0 })
      case '/api/processes/QB_DIGITAL_CODES_LOAD/latest':
        return json(200, { output: { publicationId: 'pub1', loaded: 2, available: 2 } })
      case '/api/queries/qb.sponsor.benefit-purchases':
        return json(200, { items: [], offset: 0, limit: 200 })
      case '/api/processes/QB_BENEFIT_CONVERSATION_OPEN/latest':
        return json(200, { output: { conversationId: 'c1', messageId: 'm1', created: true } })
      case '/api/processes/QB_BENEFIT_PURCHASE_SAVE/latest':
        return json(200, { output: { purchaseId: 'p9', status: 'DRAFT', revision: 1 } })
      case '/api/processes/QB_BENEFIT_PURCHASE_CONFIRM/latest':
        return json(200, { output: { purchaseId: 'p1', status: 'CONFIRMED', revision: 4 } })
      default:
        return json(404, {})
    }
  })
  const calls = (name: string) => posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body)
  return { calls, posted }
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
  window.history.replaceState(null, '', '/')
})

describe('sponsored benefits (Q89a)', () => {
  it('have every text in every language, and read their paths', () => {
    const english = keyPaths(benefitsMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(benefitsMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
    }
    expect(idOf(purchasePath('p 1', 'PROVIDER').split('?')[0], PURCHASES_PATH)).toBe('p 1')
    expect(idOf('/benefits/purchases', PURCHASES_PATH)).toBeNull()
    expect(sideOf('?as=provider')).toBe('PROVIDER')
    expect(sideOf('')).toBe('SPONSOR')
    expect(conversationPath('c1', 'SPONSOR')).toBe('/benefits/conversations/c1')
    expect(newPurchasePath('o1')).toBe('/benefits/purchases/new?offer=o1')
  })

  it('record a new purchase of a catalog benefit', async () => {
    const { calls } = server()
    window.history.replaceState(null, '', newPurchasePath('o1'))
    render(<App />)
    await userEvent.type(await screen.findByTestId('benefit-purchase-quantity'), '100')
    await userEvent.type(screen.getByTestId('benefit-purchase-paid'), '3000')
    await userEvent.type(screen.getByTestId('benefit-purchase-paid-on'), '2026-11-03')
    await userEvent.click(screen.getByTestId('benefit-purchase-save'))
    await waitFor(() => expect(calls('QB_BENEFIT_PURCHASE_SAVE')).toEqual([{ offerId: 'o1', quantity: '100',
      paidAmount: '3000', paidOn: '2026-11-03', proofs: [], note: null }]))
    await waitFor(() => expect(window.location.pathname).toBe('/benefits/purchases/p9'))
  })

  it('let the provider confirm the revision it reads', async () => {
    const { calls } = server()
    window.history.replaceState(null, '', purchasePath('p1', 'PROVIDER'))
    render(<App />)
    expect(await screen.findByTestId('benefit-purchase-state')).toHaveTextContent('Waiting for the provider')
    expect(screen.getByTestId('benefit-purchase-answer')).toHaveTextContent('Paid by transfer')
    await expectAccessible()
    await userEvent.click(screen.getByTestId('benefit-purchase-confirm'))
    const dialog = await screen.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm: received and will provide' }))
    await waitFor(() => expect(calls('QB_BENEFIT_PURCHASE_CONFIRM')).toEqual([{ purchaseId: 'p1', baseRevision: 3 }]))
  })

  it('let the provider of a digital product load the codes of a buyer\'s publication (Q89b-2)', async () => {
    const { calls } = server({ digital: true })
    window.history.replaceState(null, '', purchasePath('p2', 'PROVIDER'))
    render(<App />)
    const row = await screen.findByTestId('benefit-provided-row')
    expect(row).toHaveTextContent('Film quiz')
    expect(row).toHaveTextContent('Fridge A')
    await userEvent.click(within(row).getByTestId('benefit-provided-codes'))
    await userEvent.type(await within(row).findByTestId('digital-pool-lines'), 'CODE-1{enter}CODE-2')
    await userEvent.click(within(row).getByTestId('digital-pool-load'))
    await waitFor(() => expect(calls('QB_DIGITAL_CODES_LOAD')).toEqual([
      { publicationId: 'pub1', pastedCodes: 'CODE-1\nCODE-2' }]))
    await expectAccessible()
  })

  it('show what became of a confirmed purchase, suspend it, and settle an incident (Q89d-1)', async () => {
    const { calls } = server({ confirmed: true })
    window.history.replaceState(null, '', purchasePath('p3', 'PROVIDER'))
    render(<App />)
    expect(await screen.findByTestId('benefit-stat-left')).toHaveTextContent('30')
    expect(screen.getByTestId('benefit-stat-collected')).toHaveTextContent('20')
    const incident = await screen.findByTestId('benefit-incident')
    expect(incident).toHaveTextContent('Closed on Monday')
    expect(incident).toHaveTextContent('By the other side')
    await expectAccessible()
    await userEvent.type(within(incident).getByTestId('benefit-incident-resolution-input'), 'Handed over Tuesday')
    await userEvent.click(within(incident).getByTestId('benefit-incident-resolve'))
    await waitFor(() => expect(calls('QB_BENEFIT_INCIDENT_RESOLVE')).toEqual([
      { incidentId: 'i1', resolution: 'Handed over Tuesday' }]))
    await userEvent.click(screen.getByTestId('benefit-suspend'))
    const dialog = await screen.findByTestId('benefit-suspend-dialog')
    await userEvent.type(within(dialog).getByTestId('benefit-suspend-reason-input'), 'Shop closed')
    await userEvent.click(within(dialog).getByTestId('benefit-suspend-void'))
    await userEvent.click(within(dialog).getByTestId('benefit-suspend-send'))
    await waitFor(() => expect(calls('QB_BENEFIT_PURCHASE_SUSPEND')).toEqual([
      { purchaseId: 'p3', reason: 'Shop closed', voidUnused: true }]))
  })
})

function wrap(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{children}</QueryClientProvider>)
}

const MY_OFFER = { offerId: 'o7', kind: 'DIGITAL', name: 'Film pass', description: 'One film', image1: null,
  unitValue: 120, pickupAddress: null, pickupHours: null, terms: null, status: 'LISTED', revision: 2 }

// Boards S20–S23 (Q119g): one page of four filters, the strip with the two roles, the rows as drawn.
describe('benefit partners (S20–S23)', () => {
  afterEach(async () => {
    document.documentElement.classList.remove('dark')
    await changeLanguage('en')
  })

  it('has every text of the board in every language', () => {
    const english = keyPaths(s20Messages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(s20Messages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
    }
  })

  it('says how the Taker gets each kind', async () => {
    await changeLanguage('zh')
    const { t } = await import('i18next').then((m) => ({ t: m.default.getFixedT('zh', SPONSOR) }))
    expect(howOf({ kind: 'DIGITAL', pickupAddress: null, pickupHours: null }, t)).toBe('兑换码，合格后自动发给学者')
    expect(howOf({ kind: 'SERVICE', pickupAddress: '涩谷店', pickupHours: '11:00-21:00' }, t))
      .toBe('学者到店出示领奖码 · 涩谷店 · 11:00-21:00')
    expect(howOf({ kind: 'GOODS', pickupAddress: '涩谷店', pickupHours: null }, t)).toBe('学者到店领取 · 涩谷店')
    expect(howOf({ kind: 'GOODS', pickupAddress: null, pickupHours: null }, t)).toBe('寄到你店里，由你交给学者')
  })

  it('shows what others offer as drawn: the strip, the four filters with their counts, search, kind and the rows', async () => {
    await changeLanguage('zh')
    const { calls, posted } = server({ offers: [MY_OFFER] })
    const { container } = wrap(<BenefitsListPage filter="catalog" search="" />)
    const offer = await screen.findByTestId('benefit-offer')
    const strip = screen.getByTestId('benefit-access')
    expect(strip).toHaveTextContent('发起方之间互相提供商品、服务、数字产品，买来当作给学者的奖品。价格你们直接谈、直接付款，平台只记录采购。')
    expect(within(strip).getByText('价格你们直接谈、直接付款').tagName).toBe('STRONG')
    // At 390 the text takes the whole line; the roles go under it.
    expect(within(strip).getByTestId('benefit-access-intro')).toHaveClass('max-sm:basis-full')
    const roles = await within(strip).findAllByTestId('benefit-access-row')
    // Buying first, as drawn; the closed role names the node to light.
    expect(roles.map((r) => r.getAttribute('data-certification'))).toEqual(['BENEFIT_SPONSOR', 'BENEFIT_PROVIDER'])
    expect(roles[0]).toHaveTextContent('✓ 可以买')
    expect(roles[1]).toHaveTextContent('还不能提供 · 点亮「公平交易」')
    const pills = within(screen.getByTestId('benefits-filters')).getAllByRole('link')
    await waitFor(() => expect(pills.map((p) => p.textContent)).toEqual(
      ['别人提供的', '我提供的 · 1', '洽谈 · 2 条新', '采购单 · 1']))
    expect(pills[0]).toHaveAttribute('aria-current', 'page')
    expect(pills.map((p) => p.getAttribute('href'))).toEqual(
      ['/benefits', '/benefits/offers', '/benefits/conversations', '/benefits/purchases'])
    // Board S20: the search pill and 全部种类 at the right end of the tab row.
    const row = screen.getByTestId('benefits-filter-row')
    const search = within(row).getByTestId('benefit-catalog-search')
    expect(search).toHaveAttribute('placeholder', '按名称或提供方找')
    expect(search).toHaveAttribute('type', 'search') // the pill is desk.css's search rule
    // P22: the whole row on a phone, so the English "Search by name or provider" is not cut; 240 px from sm up.
    expect(search).toHaveClass('w-full', 'sm:w-60')
    expect(within(row).getByTestId('benefit-catalog-kind')).toHaveTextContent('全部种类')
    expect(screen.getByTestId('benefits-filters').compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Board S20: 全部种类 a pill; the buttons in a fixed 220px column so 每份值 lines up.
    expect(screen.getByTestId('benefit-catalog-kind')).toHaveClass('!rounded-full')
    expect(within(offer).getByTestId('benefit-row-actions')).toHaveClass('sm:w-[220px]')
    // At 390 the value sits right-aligned on the buttons' line, not under the thumbnail.
    expect(within(offer).getByTestId('benefit-row-end')).toHaveClass('max-sm:w-full', 'justify-end')
    expect(within(within(offer).getByTestId('benefit-row-end')).getByTestId('benefit-row-figure')).toHaveTextContent('每份值')
    expect(offer).toHaveTextContent('Beef noodles')
    expect(offer).toHaveTextContent('Ramen B · 实物')
    expect(within(offer).getByTestId('benefit-row-how')).toHaveTextContent('学者到店领取 · Ramen B, Shibuya · 11:00-21:00')
    expect(offer).toHaveTextContent('每份值')
    expect(offer).toHaveTextContent('30 学分')
    expect(within(offer).getByTestId('benefit-ask')).toHaveTextContent('联系提供方')
    expect(within(offer).getByTestId('benefit-buy')).toHaveTextContent('登记采购')
    expect(within(offer).getByTestId('benefit-buy')).toHaveAttribute('href', newPurchasePath('o1'))
    await expectAccessible(container)
    document.documentElement.classList.add('dark')
    await expectAccessible(container)
    await userEvent.type(search, 'Ramen')
    await waitFor(() => expect(posted.some((p) => p.path === '/api/queries/qb.sponsor.benefit-catalog'
      && (p.body.params as Record<string, unknown>)?.q === 'Ramen')).toBe(true))
    await userEvent.click(within(await screen.findByTestId('benefit-offer')).getByTestId('benefit-ask'))
    await userEvent.type(await screen.findByTestId('benefit-ask-body'), 'How much for 100?')
    await userEvent.click(screen.getByTestId('benefit-ask-send'))
    await waitFor(() => expect(calls('QB_BENEFIT_CONVERSATION_OPEN')).toEqual([
      { offerId: 'o1', body: 'How much for 100?' }]))
  })

  it('lists only other Sponsors\' offers under 别人提供的 (S20): one\'s own are under 我提供的', async () => {
    await changeLanguage('zh')
    server({ offers: [MY_OFFER] })
    wrap(<BenefitsListPage filter="catalog" search="" />)
    await screen.findByTestId('benefit-offer')
    await waitFor(() => expect(screen.getByTestId('benefits-filters')).toHaveTextContent('我提供的 · 1'))
    expect(screen.getAllByTestId('benefit-offer').map((row) => row.getAttribute('data-id'))).toEqual(['o1'])
    expect(screen.queryByText('Film pass')).toBeNull()
  })

  it('says where other Sponsors\' benefits appear when the catalog shows nothing (walk B S20-4)', async () => {
    server({ held: false })
    wrap(<BenefitsListPage filter="catalog" search="" />)
    expect(await screen.findByTestId('benefit-catalog-empty')).toHaveTextContent(
      'No benefits to show.Benefits other Sponsors offer are listed here once they open them.')
    const roles = await screen.findAllByTestId('benefit-access-row')
    expect(roles.map((r) => r.getAttribute('data-held'))).toEqual(['false', 'false'])
    expect(roles[0]).toHaveTextContent('Cannot buy yet')
  })

  it('keeps the provider\'s editor under "offered by me", in the same rows', async () => {
    await changeLanguage('zh')
    server({ offers: [MY_OFFER] })
    const { container } = wrap(<BenefitsListPage filter="offers" search="" />)
    const row = await screen.findByTestId('benefit-offer-row')
    expect(screen.getByTestId('benefits-filter-offers')).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByTestId('benefit-catalog-search')).toBeNull()
    expect(row).toHaveTextContent('Film pass')
    expect(row).toHaveTextContent('数字产品 · ')
    expect(within(row).getByTestId('benefit-row-how')).toHaveTextContent('兑换码，合格后自动发给学者')
    expect(row).toHaveTextContent('120 学分')
    await expectAccessible(container)
    await userEvent.click(within(row).getByTestId('benefit-offer-edit'))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByTestId('benefit-offer-add'))
    // P32b2: adding an offer is the page's green action, not ink.
    expect(screen.getByTestId('benefit-offer-add')).not.toHaveClass('bg-foreground')
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('lists the inquiries of either side, the new ones marked', async () => {
    server()
    const { container, unmount } = wrap(<BenefitsListPage filter="conversations" search="" />)
    const row = await screen.findByTestId('benefit-conversation-row')
    expect(row).toHaveAttribute('data-unread', 'true')
    expect(row).toHaveTextContent('Beef noodles')
    expect(row).toHaveTextContent('30 each is fine')
    // Walk B S20-1: the time as people read one, to the minute (never 「2026-12-10 17:33:47」).
    // As the boards write it (「12月10日 22:08」, as the prize rows): no seconds, no ISO date, and no year in the current
    // one (the row's message is from 2026; `dateTime` tests a past year).
    expect(row.textContent).not.toMatch(/\d{1,2}:\d{2}:\d{2}|\d{4}-\d{2}-\d{2}/)
    expect(row.textContent).toMatch(/\d{1,2}:\d{2}/)
    if (new Date().getFullYear() === 2026) expect(row.textContent).not.toContain('2026')
    expect(within(row).getByTestId('benefit-conversation-open')).toHaveAttribute('href', conversationPath('c1', 'SPONSOR'))
    expect(screen.getByTestId('benefit-side-sponsor')).toHaveAttribute('aria-current', 'page')
    await expectAccessible(container)
    unmount()
    wrap(<BenefitsListPage filter="conversations" search="?as=provider" />)
    const received = await screen.findByTestId('benefit-conversation-row')
    expect(received).toHaveTextContent('Haircut')
    expect(within(received).getByTestId('benefit-conversation-open'))
      .toHaveAttribute('href', conversationPath('c2', 'PROVIDER'))
  })

  it('says who sees the catalog without technical words (walk B S20-4)', () => {
    for (const lng of ['en', 'zh', 'ja'] as const) {
      const hint = (s20Messages[lng] as { s20: { emptyHint: string } }).s20.emptyHint
      expect(hint, lng).not.toMatch(/role|角色|役割/)
    }
  })

  it('lists the purchases of either side with their state', async () => {
    server()
    const { container } = wrap(<BenefitsListPage filter="purchases" search="?as=provider" />)
    const row = await screen.findByTestId('benefit-purchase-row')
    expect(row).toHaveTextContent('Beef noodles')
    expect(row).toHaveTextContent('Fridge A · Goods')
    expect(within(row).getByTestId('benefit-purchase-status')).toHaveTextContent('Waiting for the provider')
    expect(within(row).getByTestId('benefit-purchase-open')).toHaveAttribute('href', purchasePath('p1', 'PROVIDER'))
    expect(screen.getByTestId('benefits-filter-purchases')).toHaveTextContent('Purchases · 1')
    await expectAccessible(container)
  })
})
