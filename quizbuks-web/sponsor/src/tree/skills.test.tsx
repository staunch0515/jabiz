import { configureClient, i18n, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { achievementMessages } from '../achievements/messages'
import { howOf, usedByOf, type MapVersions } from '../achievements/how'
import { onRoadFrom } from '../achievements/api'
import '../messages'
import { SPONSOR } from '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { changedNodes, draftOf, gapOf, itemChanged, type SkillNode } from './skills'
import { skillMessages } from './skillMessages'

/*
 * The skill maps and the achievement catalog (Q119j, boards S13 and S13b of the Sponsor canvas). The server is faked
 * at `fetch`, as the other pages' tests do.
 */

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }
const T = JSON.stringify
const MAP = { treeId: 't1', status: 'ACTIVE', revision: 3, createdAt: '2026-11-01T00:00:00Z', currentVersionId: 'v2',
  currentVersionNo: 2, name: T({ en: 'Tea guests' }), description: null, openVersionId: 'v3', openVersionNo: 3,
  openStatus: 'DRAFT', rejectReason: null, submittedAt: null, editedAt: null, nodes: 3, runningBound: 1 }
const MOUNTAIN = { ...MAP, treeId: 't2', currentVersionId: 'w1', currentVersionNo: 1, name: T({ en: 'Tea mountain' }),
  openVersionId: null, openVersionNo: null, openStatus: null, nodes: 32 }
const ACH_FIELD = 'a-field'
const ACH_OLD = 'a-old'
const node = (nodeId: string, name: string, condition: unknown, extra: Record<string, unknown> = {}) => ({
  nodeId, name: T({ en: name }), description: null, condition: T(condition), certificateNames: null,
  achievementId: null, litCount: 0, runningBound: 0, bound: '[]', ...extra })
const EFFECT = [
  node('n1', 'Newcomer', { op: 'ALL', items: [{ passed: true }] }, { litCount: 412, runningBound: 1,
    bound: T([{ publicationId: 'p1', name: 'First cup', status: 'LIVE' }]) }),
  node('n2', 'Middle guest', { op: 'ALL', items: [{ node: 'n1' }, { passed: true }] }, { litCount: 168 }),
  node('n3', 'Senior guest', { op: 'ALL', items: [{ node: 'n2' }, { achievement: ACH_OLD }] }, { litCount: 37 }),
]
const OPEN = [EFFECT[0], EFFECT[1], node('n3', 'Senior guest',
  { op: 'ALL', items: [{ node: 'n2' }, { achievement: ACH_FIELD }] }, { litCount: null })]
const ACHIEVEMENTS = [
  { achievementId: ACH_FIELD, name: T({ en: 'Tea field friend' }), description: null, status: 'ACTIVE', revision: 1,
    holders: 37, recordRule: null, ruleRevision: 0 },
  { achievementId: ACH_OLD, name: T({ en: 'Old tea guest' }), description: T({ en: 'Twenty cups' }), status: 'ACTIVE',
    revision: 2, holders: 21, recordRule: T({ finished: 20 }), ruleRevision: 1 },
  { achievementId: 'a-gone', name: T({ en: 'Gone' }), description: null, status: 'RETIRED', revision: 1, holders: 0,
    recordRule: null, ruleRevision: 0 },
]

const output = (extra: Record<string, unknown> = {}) => json(200, { output: { treeId: 't1', versionId: 'v3',
  versionNo: 3, status: 'DRAFT', revision: 4, nodeIds: {}, problems: [], approval: null, approvalRequestId: null,
  ...extra } })

function server({ maps = [MAP, MOUNTAIN], processes = {}, pending = [] as string[], achievements = ACHIEVEMENTS }: {
  maps?: unknown[]
  /** P28: the catalog's achievements (none: the empty catalog). */
  achievements?: unknown[]
  processes?: Record<string, (input: Record<string, unknown>) => Response>
  pending?: string[]
} = {}) {
  const sent: { name: string; input: Record<string, unknown> }[] = []
  const params: { path: string; params: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    if (pending.includes(path)) return new Promise<Response>(() => {})
    const process = /^\/api\/processes\/([^/]+)\//.exec(path)
    if (process && request.method === 'POST') {
      const body = await request.clone().json() as Record<string, unknown>
      sent.push({ name: process[1], input: body })
      const answer = processes[process[1]]
      return answer ? answer(body) : json(404, {})
    }
    const query = request.method === 'POST' && path.startsWith('/api/queries/')
      ? (await request.clone().json() as { params?: Record<string, unknown> }).params ?? {} : {}
    params.push({ path, params: query })
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 's1', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.publication.write'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: 'APPROVED' } }] })
      case '/api/queries/qb.sponsor.trees':
        return json(200, { items: maps, offset: 0, limit: 50 })
      case '/api/queries/qb.sponsor.tree': {
        const id = query.versionId
        return json(200, { items: id === 'v2' ? EFFECT : id === 'v3' ? OPEN : id === 'v9' ? [node('x1', 'Fresh', { op: 'ALL', items: [{ passed: true }] },
          { litCount: null })] : id === 'w1' ? [node('m1', 'Field', {
          op: 'ALL', items: [{ passed: true }] }, { achievementId: ACH_FIELD })] : [], offset: 0, limit: 500 })
      }
      case '/api/queries/qb.sponsor.tree-node-gap':
        return json(200, { items: [{ missing: 59 }], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.achievements':
        return json(200, { items: achievements, offset: 0, limit: 1000 })
      case '/api/queries/qb.sponsor.achievement-rule-preview':
        return json(200, { items: [{ answered: 300, meeting: query.finished === 5 ? 120 : 21, holding: 21 }] })
      case '/api/queries/qb.sponsor.package-state':
        return json(200, { items: [{ maxTrees: 10 }], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.condition-achievements':
        return json(200, { items: ACHIEVEMENTS.filter((a) => a.status === 'ACTIVE').map((a) => ({
          achievementId: a.achievementId, ownerId: 's1', name: a.name, official: false })) })
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/queries/qb.sponsor.conversations-unread':
        return json(200, { items: [{ unread: 0 }], offset: 0, limit: 1 })
      default:
        return json(200, { items: [], offset: 0, limit: 50 })
    }
  })
  return { sent, params }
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

const nodes = (rows: ReturnType<typeof node>[]): SkillNode[] => rows.map((row) => ({ nodeId: row.nodeId,
  name: JSON.parse(row.name), description: null, condition: JSON.parse(row.condition), certificateNames: null,
  achievementId: row.achievementId as string | null, litCount: row.litCount as number | null, runningBound: 0, bound: [] }))

describe('the skill page\'s rules (Q119j)', () => {
  it('has every text in every language', () => {
    for (const messages of [skillMessages, achievementMessages]) {
      const english = keyPaths(messages.en)
      for (const lng of LANGUAGES) {
        expect(keyPaths(messages[lng]), lng).toEqual(english)
        expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
        expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
      }
    }
  })

  it('names the nodes the draft changed and the conditions drawn dashed', () => {
    const effect = nodes(EFFECT)
    const draft = draftOf('t1', 3, { en: 'Tea guests' }, null, nodes(OPEN))
    expect(changedNodes(draft, effect).map((n) => n.name.en)).toEqual(['Senior guest'])
    const senior = draft.nodes[2]
    expect(itemChanged(senior, effect, { node: 'n2' })).toBe(false)
    expect(itemChanged(senior, effect, { achievement: ACH_FIELD })).toBe(true)
    expect(itemChanged(senior, effect, { achievement: ACH_OLD })).toBe(false)
  })

  it('counts the gap only for "all" of one node and an achievement', () => {
    expect(gapOf({ op: 'ALL', items: [{ node: 'n2' }, { achievement: 'a' }] })).toEqual({ node: 'n2', achievement: 'a' })
    expect(gapOf({ op: 'ANY', items: [{ node: 'n2' }, { achievement: 'a' }] })).toBeNull()
    expect(gapOf({ op: 'ALL', items: [{ node: 'n1' }, { node: 'n2' }, { achievement: 'a' }] })).toBeNull()
    expect(gapOf({ op: 'ALL', items: [{ node: 'n1' }, { passed: true }] })).toBeNull()
  })

  it('says how an achievement is earned and which nodes ask for it', () => {
    const maps: MapVersions[] = [
      { treeId: 't2', name: { en: 'Mountain' }, effect: [
        ...['a', 'b', 'c'].map((id) => nodes([node(id, id, { op: 'ALL', items: [{ passed: true }] })])[0]),
        nodes([node('all', 'All', { op: 'ALL', items: [{ node: 'a' }, { node: 'b' }, { node: 'c' }] },
          { achievementId: 'whole' })])[0],
        nodes([node('two', 'Two', { op: 'ALL', items: [{ node: 'a' }, { node: 'b' }] }, { achievementId: 'part' })])[0],
      ], open: null },
      { treeId: 't1', name: { en: 'Guests' }, effect: nodes(EFFECT),
        open: { versionNo: 3, nodes: [nodes([node('n9', 'Senior', { op: 'ALL', items: [{ passed: true }] },
          { achievementId: 'draft' })])[0]] } },
    ]
    expect(howOf({ achievementId: 'part', recordRule: null }, maps)).toMatchObject({ kind: 'node', all: 2 })
    expect(howOf({ achievementId: 'draft', recordRule: null }, maps)).toMatchObject({ kind: 'node', fromDraft: 3 })
    expect(howOf({ achievementId: 'x', recordRule: { finished: 5 } }, maps))
      .toEqual({ kind: 'record', items: [{ item: 'finished', value: 5 }] })
    expect(howOf({ achievementId: 'x', recordRule: null }, maps)).toEqual({ kind: 'none' })
    expect(usedByOf(ACH_OLD, maps).map((n) => n.en)).toEqual(['Senior guest'])
    // A threshold of 20 counts those who answered 5 to 19 times (the plan's rule: a quarter, rounded up).
    expect(onRoadFrom(20)).toBe(5)
    expect(onRoadFrom(5)).toBe(2)
  })
})

describe('the skill maps (S13)', () => {
  it('shows the tabs with their counts, the maps, the layers and the chosen node\'s panel', async () => {
    server()
    window.history.replaceState(null, '', '/skills')
    render(<App />)
    const tabs = await screen.findAllByTestId('skill-map-tab')
    // S-4: the count is of the version shown (w1 has one point), not the list's summary.
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Tea guests · 3 nodes', 'Tea mountain · 1 node'])
    expect(tabs[0]).toHaveAttribute('aria-pressed', 'true')
    expect(await screen.findByTestId('page-tab-count-maps')).toHaveTextContent('2 / 10')
    expect(await screen.findByTestId('page-tab-count-achievements')).toHaveTextContent('2')
    const canvas = await screen.findByTestId('skill-canvas')
    // The wide drawing and the phone's column are both in the page; CSS shows one.
    expect([...new Set(within(canvas).getAllByTestId('skill-node').map((n) => n.dataset.node))]).toEqual(['n1', 'n2', 'n3'])
    expect(screen.getByTestId('skill-status')).toHaveTextContent('Version 2 in use · version 3 draft changed “Senior guest”')
    expect(screen.getByLabelText('Node name')).toHaveValue('Newcomer')
    // Once there is a map, the pill offers another one; the drawing scrolls as a labelled, focusable region.
    expect(screen.getByTestId('skill-map-create')).toHaveTextContent('+ Another map')
    expect(screen.getByRole('region', { name: 'The map of Tea guests (scrolls both ways)' })).toHaveAttribute('tabindex', '0')
    expect(screen.getByTestId('skill-legend')).toHaveTextContent('Brown: publications bound')
    // Board S13 (v1796630019-7cc7): 「＋ 加一个点」 is a 36px rounded button at the right above the map.
    const add = screen.getByTestId('skill-add-node-card')
    expect(add).toHaveClass('h-9', 'rounded-full')
    expect(add.parentElement).toHaveClass('flex', 'justify-end')
    expect(i18n.getFixedT('zh', SPONSOR)('skills.addNode')).toBe('＋ 加一个点')
  })

  it('saves the draft a second after the last change, then submits it', async () => {
    const { sent } = server({ processes: { QB_TREE_DRAFT_SAVE: () => output(), QB_TREE_SUBMIT: () =>
      output({ status: 'REVIEW', revision: 5 }) } })
    window.history.replaceState(null, '', '/skills?map=t1&node=n2')
    render(<App />)
    const name = await screen.findByTestId('skill-node-name')
    await userEvent.clear(name)
    await userEvent.type(name, 'Middle')
    expect(sent.filter((s) => s.name === 'QB_TREE_DRAFT_SAVE')).toHaveLength(0)
    await waitFor(() => expect(sent.filter((s) => s.name === 'QB_TREE_DRAFT_SAVE')).toHaveLength(1), { timeout: 3000 })
    const saved = sent.find((s) => s.name === 'QB_TREE_DRAFT_SAVE')!.input
    expect(JSON.stringify(saved)).toContain('Middle')
    const submit = screen.getByTestId('skill-submit')
    await waitFor(() => expect(submit).toBeEnabled())
    await userEvent.click(submit)
    expect(await screen.findByTestId('skill-withdraw')).toBeInTheDocument()
  })

  it('counts who lit the node and still lacks the achievement, and gives the award as a gold pill', async () => {
    server()
    window.history.replaceState(null, '', '/skills?map=t1&node=n3')
    render(<App />)
    expect(await screen.findByTestId('skill-node-name')).toHaveValue('Senior guest')
    expect(screen.getByTestId('skill-award')).toBeInTheDocument()
    // The achievement item says where it is earned, as the catalog does.
    // The quoted map name is its own unbreakable span; the sub-line is matched whole.
    const sub = '37 hold it · earned by lighting Field in “Tea mountain”'
    expect(await screen.findByText((_, el) => el?.textContent === sub && el.tagName === 'SPAN'
      && !el.className.includes('whitespace-nowrap'))).toBeInTheDocument()
    expect(screen.getByText('“Tea mountain”')).toHaveClass('whitespace-nowrap')
    const medals = await screen.findAllByTestId('skill-medal')
    expect(medals.some((m) => m.closest('[data-dashed]'))).toBe(true)
  })

  it('draws no empty box under the award for a point nobody can have lit yet (P15)', async () => {
    const fresh = { ...MAP, treeId: 't3', currentVersionId: null, currentVersionNo: null, name: T({ en: 'New map' }),
      openVersionId: 'v9', openVersionNo: 1, nodes: 1, runningBound: 0 }
    server({ maps: [fresh] })
    window.history.replaceState(null, '', '/skills?map=t3&node=x1')
    render(<App />)
    expect(await screen.findByTestId('skill-node-name')).toHaveValue('Fresh')
    expect(screen.queryByTestId('skill-figures')).toBeNull()
    cleanup()
    vi.restoreAllMocks()
    // A point in use still says how many lit it and which publications it is bound to.
    server()
    window.history.replaceState(null, '', '/skills?map=t1&node=n1')
    render(<App />)
    expect(await screen.findByTestId('skill-figure-lit')).toBeInTheDocument()
    expect(screen.getByTestId('skill-figure-bound')).toHaveTextContent('First cup')
  })

  it('shows grey shapes while loading and hides the new map at the limit', async () => {
    server({ pending: ['/api/queries/qb.sponsor.trees'] })
    window.history.replaceState(null, '', '/skills')
    render(<App />)
    expect(await screen.findByTestId('skills-loading')).toBeInTheDocument()
    cleanup()
    vi.restoreAllMocks()
    server({ maps: Array.from({ length: 10 }, (_, i) => ({ ...MOUNTAIN, treeId: `m${i}` })) })
    render(<App />)
    expect(await screen.findAllByTestId('skill-map-tab')).toHaveLength(10)
    expect(screen.queryByTestId('skill-map-create')).toBeNull()
  })

  it('makes one map from "＋ 新建 → 技能" and drops the parameter, so a reload makes no second one (S-5)', async () => {
    const { sent } = server({ processes: { QB_TREE_CREATE: () => output({ treeId: 't9' }) } })
    window.history.replaceState(null, '', '/skills?new=1')
    render(<App />)
    await waitFor(() => expect(sent.filter((call) => call.name === 'QB_TREE_CREATE')).toHaveLength(1))
    await waitFor(() => expect(window.location.search).toBe('?map=t9'))
    expect(sent.filter((call) => call.name === 'QB_TREE_CREATE')).toHaveLength(1)
  })

  it('makes no map from "＋ 新建 → 技能" at the limit (S-5)', async () => {
    const { sent } = server({ maps: Array.from({ length: 10 }, (_, i) => ({ ...MOUNTAIN, treeId: `m${i}` })) })
    window.history.replaceState(null, '', '/skills?new=1')
    render(<App />)
    expect(await screen.findAllByTestId('skill-map-tab')).toHaveLength(10)
    await waitFor(() => expect(window.location.search).toBe(''))
    expect(sent.filter((call) => call.name === 'QB_TREE_CREATE')).toHaveLength(0)
  })

  it('says there is no map yet', async () => {
    server({ maps: [] })
    window.history.replaceState(null, '', '/skills')
    render(<App />)
    expect(await screen.findByTestId('skills-empty')).toHaveTextContent('Choose “+ Create a map”')
    expect(screen.getByTestId('skill-map-create')).toHaveTextContent('+ Create a map')
  })

  it.each(['light', 'dark'] as const)('passes axe in %s', async (appearance) => {
    server()
    document.documentElement.classList.toggle('dark', appearance === 'dark')
    window.history.replaceState(null, '', '/skills?map=t1&node=n3')
    const { container } = render(<App />)
    await screen.findByTestId('skill-canvas')
    await screen.findByTestId('skill-node-name')
    await expectAccessible(container)
    document.documentElement.classList.remove('dark')
  })
})

describe('the achievement catalog (S13b)', () => {
  it('P28 (S13b-1, ⑦d): with none, the panel is the new one, titled 「New achievement」, never 「Editing」', async () => {
    server({ achievements: [] })
    window.history.replaceState(null, '', '/skills/achievements')
    render(<App />)
    expect(await screen.findByTestId('achievements-empty')).toHaveTextContent('No achievement yet.')
    expect(screen.getByTestId('achievement-panel-state')).toHaveTextContent(/^New achievement$/)
    expect(screen.queryByText('Editing')).toBeNull()
  })

  it('P28 (S13b-1): an existing one is 「Editing」', async () => {
    server()
    window.history.replaceState(null, '', `/skills/achievements?achievement=${ACH_OLD}`)
    render(<App />)
    expect(await screen.findByLabelText('Achievement name')).toHaveValue('Old tea guest')
    expect(screen.getByTestId('achievement-panel-state')).toHaveTextContent(/^Editing$/)
  })

  it('lists how each is earned, who has it and which nodes ask for it', async () => {
    server()
    window.history.replaceState(null, '', '/skills/achievements')
    render(<App />)
    const rows = await screen.findAllByTestId('achievement-row')
    expect(rows.map((row) => row.dataset.achievement)).toEqual([ACH_FIELD, ACH_OLD, 'a-gone'])
    await waitFor(() => expect(rows[0]).toHaveTextContent('Light “Field” of “Tea mountain”'))
    expect(rows[0]).toHaveTextContent('37')
    expect(rows[1]).toHaveTextContent('Answer record: 20 finished')
    expect(rows[1]).toHaveTextContent('Senior guest')
    expect(rows[2]).toHaveTextContent('Gone (retired)')
    expect(rows[2]).toHaveTextContent('No one yet')
  })

  it('shows who holds it and who is on the way, and saves the rule', async () => {
    const { sent, params } = server({ processes: { QB_ACHIEVEMENT_SAVE: () => json(200, { output: {
      achievementId: ACH_OLD, status: 'ACTIVE', revision: 3 } }) } })
    window.history.replaceState(null, '', `/skills/achievements?achievement=${ACH_OLD}`)
    render(<App />)
    expect(await screen.findByLabelText('Achievement name')).toHaveValue('Old tea guest')
    expect(screen.getByTestId('achievement-holders')).toHaveTextContent('21 have earned it')
    expect(await screen.findByTestId('achievement-on-road')).toHaveTextContent('99 answered 5 to 19 times, on the way')
    expect(params.some((p) => p.path.endsWith('achievement-rule-preview') && p.params.finished === 5)).toBe(true)
    const value = screen.getByTestId('achievement-rule-value')
    await userEvent.clear(value)
    await userEvent.type(value, '25')
    await userEvent.click(screen.getByTestId('achievement-save'))
    await waitFor(() => expect(sent.find((s) => s.name === 'QB_ACHIEVEMENT_SAVE')?.input).toMatchObject({
      achievementId: ACH_OLD, baseRevision: 2, recordRule: { finished: 25 } }))
  })

  it('creates one from the head\'s button', async () => {
    server()
    window.history.replaceState(null, '', '/skills/achievements')
    render(<App />)
    await userEvent.click(await screen.findByTestId('achievement-create'))
    expect(await screen.findByTestId('achievement-name')).toHaveValue('New achievement')
    expect(screen.queryByTestId('achievement-retire')).toBeNull()
  })

  it.each(['light', 'dark'] as const)('passes axe in %s', async (appearance) => {
    server()
    document.documentElement.classList.toggle('dark', appearance === 'dark')
    window.history.replaceState(null, '', `/skills/achievements?achievement=${ACH_OLD}`)
    const { container } = render(<App />)
    await screen.findByTestId('achievement-on-road')
    await expectAccessible(container)
    document.documentElement.classList.remove('dark')
  })
})
