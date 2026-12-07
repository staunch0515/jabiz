import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device', emailLink: true }
const PAGE = { handle: 'acme-bakery', language: 'en', headline: 'Fresh bread daily', story: null, logo: null,
  cover: null, website: null, company: 'Acme' }
const LIVE = { publicationId: 'pub1', name: 'Bread quiz', quizTitle: 'Bread', kind: 'QUIZ',
  startAt: '2026-01-01T00:00:00Z', endAt: '2099-01-01T00:00:00Z', timeLimitSec: 300, questionCount: 5,
  maxReward: '500', rewardMethod: 'PLATFORM' }
const TREE = 't1'
const NAME = JSON.stringify({ en: 'Baking' })
/** The Sponsor's map: bread lit, sourdough after it. */
const NODES = [
  { treeId: TREE, ownerKind: 'SPONSOR', treeName: NAME, treeDescription: null, nodeId: 'n1',
    name: JSON.stringify({ en: 'Bread' }), description: null, seq: 1, refs: '[]', lit: true, unmet: '[]',
    condition: JSON.stringify({ op: 'ALL', items: [{ passed: true }] }) },
  { treeId: TREE, ownerKind: 'SPONSOR', treeName: NAME, treeDescription: null, nodeId: 'n2',
    name: JSON.stringify({ en: 'Sourdough' }), description: null, seq: 2, lit: false, unmet: '[]',
    refs: JSON.stringify([{ node: 'n1', tree: TREE, name: { en: 'Bread' }, lit: true }]),
    condition: JSON.stringify({ op: 'ALL', items: [{ node: 'n1' }, { passed: true }] }) },
]

/** Q118: a second map of the same Sponsor, its levels. */
const LEVELS = 't2'
const LEVEL_NODES = [
  { treeId: LEVELS, ownerKind: 'SPONSOR', treeName: JSON.stringify({ en: 'Tea levels' }), treeDescription: null,
    nodeId: 'l1', name: JSON.stringify({ en: 'Beginner' }), description: null, seq: 1, refs: '[]', lit: false,
    unmet: '[]', condition: JSON.stringify({ op: 'ALL', items: [{ passed: true }] }) },
]

/** The server for a taker on a Sponsor's page and "my maps" (F-S3c): the public templates and the map's reads. */
function server(options: { signedIn?: boolean; twoMaps?: boolean } = {}) {
  const pageNodes = options.twoMaps ? [...NODES, ...LEVEL_NODES] : NODES
  const asked: { path: string; params: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    const params = (body?.params ?? {}) as Record<string, unknown>
    asked.push({ path, params })
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return options.signedIn === false ? json(401, {}) : json(200, { userId: 'u1', displayName: 'Mei',
          email: 'mei@example.com', roles: ['QB_TAKER'], permissions: ['qb.me'], emailVerified: true,
          idleTimeoutSeconds: 0 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: [{ id: 'p1', version: 1, attributes: { displayName: 'Mei', countryCode: 'JP',
          city: null, preferredCurrency: 'JPY', revision: 1 } }], offset: 0, limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:me:QbUserSettings/query':
        return json(200, { items: [], offset: 0, limit: 1 })
      case '/api/queries/qb.app.inbox-unread':
        return json(200, { items: [{ messages: 0, broadcasts: 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.app.conversations-unread':
        return json(200, { items: [{ unread: 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/public/queries/qb.public.sponsor-page':
        return json(200, { items: [PAGE], offset: 0, limit: 1 })
      case '/api/public/queries/qb.public.sponsor-page-publications':
        return json(200, { items: [LIVE, { ...LIVE, publicationId: 'pub2', name: 'Sourdough' }], offset: 0,
          limit: 50 })
      case '/api/public/queries/qb.public.sponsor-page-products':
        return json(200, { items: [], offset: 0, limit: 50 })
      case '/api/public/queries/qb.public.sponsor-page-tree':
        return json(200, { items: pageNodes.map((node) => Object.fromEntries(
          Object.entries(node).filter(([key]) => key !== 'lit' && key !== 'unmet'))), offset: 0, limit: 500 })
      case '/api/queries/qb.app.trees': {
        const maps = [{ treeId: TREE, ownerKind: 'SPONSOR', ownerId: 's1', sponsorCompany: 'Acme',
          name: NAME, description: null, nodes: 2, litNodes: 1 }, { treeId: LEVELS, ownerKind: 'SPONSOR',
          ownerId: 's1', sponsorCompany: 'Acme', name: JSON.stringify({ en: 'Tea levels' }), description: null, kind: 'TIERS',
          nodes: 1, litNodes: 0 }]
        // Q122d: one map by its id (the skills page opened from a link), touched or not; else the Taker's.
        return json(200, { items: params.treeId ? maps.filter((map) => map.treeId === params.treeId)
          : options.twoMaps ? maps : maps.slice(0, 1), offset: 0, limit: 10 })
      }
      case '/api/queries/qb.app.tree':
        return json(200, { items: params.treeId === TREE ? NODES : params.treeId === LEVELS ? LEVEL_NODES : [],
          offset: 0, limit: 500 })
      case '/api/queries/qb.app.sponsor-achievements':
        return json(200, { items: [], offset: 0, limit: 200 })
      case '/api/queries/qb.app.feed':
        return json(200, { items: params.tree === TREE ? [{ ...LIVE, publicationId: 'pub2', name: 'Sourdough',
          treeId: TREE, treeNodeId: 'n2' }] : [], offset: 0, limit: 200 })
      default:
        return json(404, {})
    }
  })
  return { asked }
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
  window.history.replaceState(null, '', '/')
})

describe('a Sponsor\'s knowledge map on their page (F-S3c)', () => {
  it('shows the signed-in Taker how much of each map they lit, from their own reads (T4b ㉑d)', async () => {
    const { asked } = server()
    window.history.replaceState(null, '', '/s/acme-bakery?tab=system')
    render(<App />)
    const map = await screen.findByTestId('site-system-map')
    expect(within(map).getByRole('heading', { level: 2 })).toHaveTextContent('Baking')
    expect(await within(map).findByTestId('site-system-map-lit')).toHaveTextContent('You lit 1, 1 to go')
    expect(within(map).getByTestId('site-system-map-open')).toHaveAttribute('href', '/maps/t1')
    expect(asked.find((q) => q.path === '/api/queries/qb.app.trees')?.params).toEqual({ handle: 'acme-bakery' })
    expect(asked.some((q) => q.path === '/api/public/queries/qb.public.sponsor-page-tree')).toBe(false)
    await expectAccessible()
  })

  it('shows anybody the names and conditions, asking them to sign in for the rest', async () => {
    const { asked } = server({ signedIn: false })
    session.clear()
    window.history.replaceState(null, '', '/s/acme-bakery?tab=system')
    render(<App />)
    const map = await screen.findByTestId('sponsor-page-map')
    expect(within(map).getByTestId('sponsor-page-map-sign-in')).toHaveTextContent('Sign in')
    await userEvent.click(within(map).getByTestId('knowledge-map-view-list'))
    expect(within(map).getAllByTestId('knowledge-map-list-node').map((node) => node.getAttribute('data-state')))
      .toEqual(['', ''])
    expect(asked.some((q) => q.path.startsWith('/api/queries/'))).toBe(false)
    await expectAccessible()
  })

  it('shows each of the Sponsor\'s maps on its own, signed in or not (Q118)', async () => {
    server({ twoMaps: true })
    window.history.replaceState(null, '', '/s/acme-bakery?tab=system')
    const signedIn = render(<App />)
    await screen.findByTestId('site-system')
    // ㉑d: a tier map is a ladder, a knowledge map its own section.
    expect((await screen.findByTestId('site-system-tiers')).querySelector('h2')?.textContent).toBe('Tea levels')
    expect(screen.getByTestId('site-system-map').querySelector('h2')?.textContent).toBe('Baking')
    signedIn.unmount()
    vi.restoreAllMocks()

    server({ signedIn: false, twoMaps: true })
    session.clear()
    render(<App />)
    const shown = await screen.findByTestId('sponsor-page-map')
    const maps = within(shown).getAllByTestId('sponsor-page-public-map')
    expect(maps.map((one) => one.querySelector('h3')?.textContent)).toEqual(['Baking', 'Tea levels'])
    // Not merged: each map has its own nodes.
    await userEvent.click(within(maps[1]).getByTestId('knowledge-map-view-list'))
    expect(within(maps[1]).getAllByTestId('knowledge-map-list-node')).toHaveLength(1)
    await expectAccessible()
  })

  it('lists the quizzes on their own (the old levels are gone)', async () => {
    server({ signedIn: false })
    session.clear()
    window.history.replaceState(null, '', '/s/acme-bakery?tab=publications')
    render(<App />)
    expect(await screen.findAllByTestId('site-publication')).toHaveLength(2)
    expect(screen.queryByTestId('sponsor-page-level')).toBeNull()
    expect(screen.queryByTestId('sponsor-page-tree-soon')).toBeNull()
  })
})

describe('my knowledge maps (F-S3c)', () => {
  it('opens the skills page on a map, with what the Taker lit (T1: from the drawer\'s 技能 or the profile)', async () => {
    const { asked } = server()
    window.history.replaceState(null, '', '/maps/t1')
    render(<App />)
    // Q122d ⑱: the skills page, the map's tab chosen and its skills as a list.
    expect(await screen.findByRole('tab', { selected: true })).toHaveTextContent('Baking 1/2')
    expect(asked.find((q) => q.path === '/api/queries/qb.app.trees')?.params).toEqual({})
    // "Me" is the drawer's (Q113 §9.2): the left column of a wide screen marks it.
    expect(screen.getByTestId('side-rail-me')).toHaveAttribute('aria-current', 'page')
    // The feed's tree parameter says what can be started: the sourdough quiz from its skill.
    const sourdough = await screen.findByTestId('node-challenge')
    expect(asked.find((q) => q.path === '/api/queries/qb.app.feed')?.params).toMatchObject({ tree: TREE })
    expect(sourdough).toHaveAttribute('href', expect.stringContaining('/p/pub2'))
    await expectAccessible()
  })

  it('says a map the Taker may not see is not there', async () => {
    server()
    window.history.replaceState(null, '', '/maps/other')
    render(<App />)
    expect(await screen.findByTestId('maps-not-found')).toBeInTheDocument()
    expect(screen.queryByTestId('map-tabs')).toBeNull()
  })

  it('opens a map the Taker has not touched yet, from a link (Q122d)', async () => {
    const { asked } = server()
    window.history.replaceState(null, '', '/maps/t2')
    render(<App />)
    expect(await screen.findByRole('tab', { selected: true })).toHaveTextContent('Tea levels 0/1')
    expect(await screen.findByTestId('node-row')).toHaveAttribute('data-node', 'l1')
    expect(asked.filter((q) => q.path === '/api/queries/qb.app.trees').map((q) => q.params))
      .toEqual([{}, { treeId: 't2' }])
    // The Taker's own maps follow it.
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Tea levels 0/1', 'Baking 1/2'])
  })
})
