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
import { tipText } from '../test/infoTips'
import { sourceHash } from '../content/languages'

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
  nodeId, name: T({ en: name }), description: null, condition: T(condition), certificateNames: null, certificateOwn: false,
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

/** S13t: the Sponsor's language (the originals'), and other templates' rows a test gives. */
let sponsorLanguage = 'en'
let extraQueries: Record<string, unknown[]> = {}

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
        // S13t: the originals are in the Sponsor's language (English here, the tests' interface language).
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: 'APPROVED', language: sponsorLanguage,
          company: 'Yunling Tea House' } }] })
      case '/api/queries/qb.sponsor.trees':
        return json(200, { items: maps, offset: 0, limit: 50 })
      case '/api/queries/qb.sponsor.tree': {
        const id = query.versionId
        return json(200, { items: id === 'v2' ? EFFECT : id === 'v3' ? OPEN : id === 'v8' ? [{ ...node('l1', '', { op: 'ALL', items: [] }, { litCount: null }), name: T({}) }]
          : id === 'v9' ? [node('x1', 'Fresh', { op: 'ALL', items: [{ passed: true }] },
          { litCount: null })] : id === 'w1' ? [node('m1', 'Field', {
          op: 'ALL', items: [{ passed: true }] }, { achievementId: ACH_FIELD })]
          // S13t 588d: a node granting an achievement with a certificate name of its own, and one granting none.
          : id === 'v7' ? [node('c1', 'Plain', { op: 'ALL', items: [{ passed: true }] }, { litCount: null }),
            node('c2', 'Granting', { op: 'ALL', items: [{ node: 'c1' }] }, { litCount: null, achievementId: ACH_FIELD,
              certificateOwn: true, certificateNames: T({ en: 'Field certificate' }) })] : [], offset: 0, limit: 500 })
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
        return json(200, { items: extraQueries[path.slice('/api/queries/'.length)] ?? [], offset: 0, limit: 50 })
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
  sponsorLanguage = 'en'
  extraQueries = {}
  vi.restoreAllMocks()
  cleanup()
  window.history.replaceState(null, '', '/')
})

const nodes = (rows: ReturnType<typeof node>[]): SkillNode[] => rows.map((row) => ({ nodeId: row.nodeId,
  name: JSON.parse(row.name), description: null, condition: JSON.parse(row.condition), certificateNames: null, certificateOwn: false,
  achievementId: row.achievementId as string | null, litCount: row.litCount as number | null, runningBound: 0, bound: [], translations: {} }))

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
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Tea guests · Knowledge tree · 3 nodes',
      'Tea mountain · Knowledge tree · 1 node'])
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

  it('opens the new map card from "＋ 新建 → 技能" and drops the parameter, so a reload opens none (S-5, S13c)', async () => {
    const { sent } = server()
    window.history.replaceState(null, '', '/skills?new=1')
    render(<App />)
    expect(await screen.findByTestId('new-map-card')).toBeInTheDocument()
    await waitFor(() => expect(window.location.search).toBe(''))
    expect(sent.filter((call) => call.name === 'QB_TREE_CREATE')).toHaveLength(0)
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

describe('another map: its kind (S13c)', () => {
  const zh = () => i18n.getFixedT('zh', SPONSOR)

  it('says the board\'s words in Chinese: the two kinds, the card, the draft\'s head and a pill', () => {
    const t = zh()
    expect(t('skills.kinds.KNOWLEDGE')).toBe('知识树')
    expect(t('skills.kinds.TIERS')).toBe('层级树')
    expect(t('skills.newMap')).toBe('＋ 再建一张图')
    expect(t('skills.newMapCard.title')).toBe('再建一张图')
    expect(t('skills.newMapCard.knowledge')).toBe('学者学到了什么。一个点是一块知识，答对绑定的发布就点亮；点和点之间可以有前后。')
    expect(t('skills.newMapCard.tiers')).toBe('学者在你这里是哪一层。一个点是一层，从下往上一层层点亮；学者算作点亮的最高一层。')
    expect(t('skills.newMapCard.tiersUse')).toBe('发布的「谁能看、谁能答」可以用「是我的哪一层」')
    expect(t('skills.newMapCard.knowledgeExample', { name: '茶山', count: 32 })).toBe('例：茶山（32 个点）')
    expect(t('skills.newMapCard.name')).toBe('图的名称')
    expect(t('skills.newMapCard.nameHint')).toBe('学者在技能页上看到这个名称。各语言的名称建好后在图里写。')
    expect(t('skills.newMapCard.afterTiers')).toBe('建好是一份草稿，先有「第 1 层」，往上加层；提交审核通过才给学者看。')
    expect(t('skills.newMapCard.create', { kind: t('skills.kinds.TIERS') })).toBe('建这张层级树')
    expect(t('skills.newMapCard.cancel')).toBe('取消')
    expect(t('skills.kindHead.label')).toBe('这张图是')
    expect(t('skills.kindHead.hint')).toBe('种类跟着草稿一起审核；已在用的版本不变。改了种类，学者看到的样子跟着变：知识树是一张网，层级树是一道梯子。')
    expect(t('skills.addLayer')).toBe('＋ 加一层')
    expect(t('skills.layer', { n: 1 })).toBe('第 1 层')
    expect(t('skills.mapTab', { name: '茶山', kind: t('skills.kinds.KNOWLEDGE'), count: 32 })).toBe('茶山 · 知识树 · 32 个点')
  })

  it('makes a level tree with its first layer: kind, name, then the draft saved as the editor saves it', async () => {
    const { sent } = server({ processes: {
      QB_TREE_CREATE: () => output({ treeId: 't9', versionNo: 1, revision: 1 }),
      QB_TREE_DRAFT_SAVE: () => output({ treeId: 't9', versionNo: 1, revision: 2 }) } })
    window.history.replaceState(null, '', '/skills')
    render(<App />)
    const open = await screen.findByTestId('skill-map-create')
    expect(open).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(open)
    expect(screen.getByTestId('skill-map-create')).toHaveAttribute('aria-expanded', 'true')
    const card = screen.getByTestId('new-map-card')
    expect(within(card).getByRole('heading')).toHaveTextContent('Another map')
    const kinds = within(card).getAllByRole('radio')
    expect(kinds.map((k) => k.querySelector('.font-extrabold')?.textContent)).toEqual(['Knowledge tree', 'Level tree'])
    // A knowledge tree first; its note is the Sponsor's knowledge tree as the pill counts it.
    expect(kinds[0]).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('new-map-kind-KNOWLEDGE-note')).toHaveTextContent('For example: Tea guests (3 nodes)')
    expect(screen.getByTestId('new-map-create')).toBeDisabled()
    await userEvent.click(screen.getByTestId('new-map-kind-TIERS'))
    expect(kinds[1]).toHaveAttribute('aria-checked', 'true')
    expect(tipText('new-map-after')).toContain('It starts as a draft with “Layer 1”')
    await userEvent.type(screen.getByTestId('new-map-name'), 'Tea levels')
    expect(screen.getByTestId('new-map-create')).toHaveTextContent('Create this Level tree')
    await userEvent.click(screen.getByTestId('new-map-create'))
    await waitFor(() => expect(window.location.search).toBe('?map=t9'))
    expect(sent.find((s) => s.name === 'QB_TREE_CREATE')?.input).toEqual({ ownerKind: 'SPONSOR',
      name: { en: 'Tea levels' }, kind: 'TIERS' })
    const first = sent.find((s) => s.name === 'QB_TREE_DRAFT_SAVE')?.input
    expect(first).toMatchObject({ treeId: 't9', baseRevision: 1, kind: 'TIERS', name: { en: 'Tea levels' } })
    // 「第 1 层」 is its place: no name and no condition yet, for the Sponsor to write.
    expect(first?.nodes).toEqual([expect.objectContaining({ nodeId: null, name: {},
      condition: { op: 'ALL', items: [] } })])
  })

  it('holds a new level tree back from review from the start: its first layer\'s problems are shown', async () => {
    const levels = { ...MAP, treeId: 't9', name: T({ en: 'Tea levels' }), kind: 'TIERS', currentVersionId: null,
      currentVersionNo: null, openVersionId: 'v8', openVersionNo: 1, nodes: 1, runningBound: 0 }
    const problems = [{ nodeId: 'l1', code: 'QB_TREE_NAME_REQUIRED', params: {} },
      { nodeId: 'l1', code: 'QB_TREE_EMPTY_GROUP', params: {} }]
    server({ maps: [levels, MOUNTAIN], processes: {
      QB_TREE_CREATE: () => output({ treeId: 't9', versionNo: 1, revision: 1 }),
      QB_TREE_DRAFT_SAVE: () => output({ treeId: 't9', versionId: 'v8', versionNo: 1, revision: 2,
        nodeIds: { 'level-1': 'l1' }, problems }) } })
    window.history.replaceState(null, '', '/skills?map=t2')
    render(<App />)
    await userEvent.click(await screen.findByTestId('skill-map-create'))
    await userEvent.click(screen.getByTestId('new-map-kind-TIERS'))
    await userEvent.type(screen.getByTestId('new-map-name'), 'Tea levels{Enter}')
    await waitFor(() => expect(window.location.search).toBe('?map=t9'))
    // As after adding a layer: no submitting, and what is missing is said, before anything is touched.
    expect(await screen.findByTestId('skill-ladder')).toBeInTheDocument()
    expect(screen.getByTestId('skill-submit')).toBeDisabled()
    expect(screen.getByTestId('skill-node-problems')).toHaveTextContent('Write this layer’s name.')
  })

  it('makes a knowledge tree with nothing more, and cancelling makes nothing', async () => {
    const { sent } = server({ processes: { QB_TREE_CREATE: () => output({ treeId: 't9' }) } })
    window.history.replaceState(null, '', '/skills')
    render(<App />)
    await userEvent.click(await screen.findByTestId('skill-map-create'))
    await userEvent.click(screen.getByTestId('new-map-cancel'))
    expect(screen.queryByTestId('new-map-card')).toBeNull()
    expect(await screen.findByTestId('skill-canvas')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('skill-map-create'))
    await userEvent.type(screen.getByTestId('new-map-name'), 'Tea mountain 2{Enter}')
    await waitFor(() => expect(window.location.search).toBe('?map=t9'))
    expect(sent.find((s) => s.name === 'QB_TREE_CREATE')?.input).toMatchObject({ kind: 'KNOWLEDGE' })
    expect(sent.filter((s) => s.name === 'QB_TREE_DRAFT_SAVE')).toHaveLength(0)
  })

  it('changes the draft\'s kind on its head, saved with the draft; a level tree adds layers', async () => {
    const tiers = { ...MAP, kind: 'TIERS' }
    const { sent } = server({ maps: [tiers, MOUNTAIN], processes: { QB_TREE_DRAFT_SAVE: () => output() } })
    window.history.replaceState(null, '', '/skills?map=t1')
    render(<App />)
    const tabs = await screen.findAllByTestId('skill-map-tab')
    expect(tabs[0]).toHaveTextContent('Tea guests · Level tree · 3 nodes')
    const head = await screen.findByTestId('skill-kind-head')
    expect(head).toHaveTextContent('This map is a')
    expect(within(head).getByRole('radio', { name: 'Level tree' })).toHaveAttribute('aria-checked', 'true')
    // A ladder: layer 1 first in the list (drawn at the bottom), the add button last (above the top layer).
    const ladder = screen.getByTestId('skill-ladder')
    expect(within(ladder).getAllByTestId('skill-level').map((l) => l.getAttribute('data-level'))).toEqual(['1', '2', '3'])
    expect(within(ladder).getAllByRole('listitem').at(-1)).toContainElement(screen.getByTestId('skill-add-node-card'))
    expect(screen.getByTestId('skill-add-node-card')).toHaveTextContent('+ Add a layer')
    await userEvent.click(screen.getByTestId('skill-add-node-card'))
    // The new layer is named by its place, has no condition yet, and the panel says so; no depth label of a knowledge tree.
    const levels = within(ladder).getAllByTestId('skill-level')
    expect(levels).toHaveLength(4)
    expect(within(levels[3]).getByTestId('skill-level-label')).toHaveTextContent('Layer 4')
    expect(levels[3]).toHaveTextContent('No condition to light it yet')
    expect(screen.getByTestId('skill-panel-level')).toHaveTextContent('Layer 4')
    expect(screen.getByTestId('skill-node-name')).toHaveValue('')
    expect(screen.getByTestId('skill-condition-unset')).toHaveTextContent('No condition to light it yet')
    expect(screen.queryByText(/Layer \d+ · editing/)).toBeNull()
    await waitFor(() => expect(sent.filter((s) => s.name === 'QB_TREE_DRAFT_SAVE')).toHaveLength(1), { timeout: 3000 })
    const added = sent.find((s) => s.name === 'QB_TREE_DRAFT_SAVE')!.input
    expect(added.kind).toBe('TIERS')
    expect((added.nodes as { name: unknown, condition: unknown }[]).at(-1)).toMatchObject({ name: {},
      condition: { op: 'ALL', items: [] } })
    await userEvent.click(within(head).getByRole('radio', { name: 'Knowledge tree' }))
    expect(screen.getByTestId('skill-add-node-card')).toHaveTextContent('+ Add a node')
    await waitFor(() => expect(sent.filter((s) => s.name === 'QB_TREE_DRAFT_SAVE')).toHaveLength(2), { timeout: 3000 })
    const knowledge = sent.filter((s) => s.name === 'QB_TREE_DRAFT_SAVE')[1].input
    expect(knowledge.kind).toBe('KNOWLEDGE')
    // The layer without a name keeps the one it showed: a knowledge tree's node needs one.
    expect((knowledge.nodes as { name: unknown }[]).at(-1)?.name).toEqual({ en: 'Layer 4' })
  })

  it('keeps the kind while the draft is in review', async () => {
    server({ maps: [{ ...MAP, openStatus: 'REVIEW' }, MOUNTAIN] })
    window.history.replaceState(null, '', '/skills?map=t1')
    render(<App />)
    const head = await screen.findByTestId('skill-kind-head')
    for (const radio of within(head).getAllByRole('radio')) expect(radio).toBeDisabled()
  })

  it.each(['light', 'dark'] as const)('passes axe with the card open in %s', async (appearance) => {
    server()
    document.documentElement.classList.toggle('dark', appearance === 'dark')
    window.history.replaceState(null, '', '/skills?new=1')
    const { container } = render(<App />)
    await screen.findByTestId('new-map-card')
    await userEvent.click(screen.getByTestId('new-map-kind-TIERS'))
    await expectAccessible(container)
    document.documentElement.classList.remove('dark')
  })
})

describe('the texts in other languages (S13t, S13bt)', () => {
  it('writes the originals in the Sponsor\'s language, whatever the interface\'s', async () => {
    sponsorLanguage = 'zh'
    const { sent } = server({ maps: [{ ...MAP, name: T({ zh: '茶客', en: 'Tea guests' }) }],
      processes: { QB_TREE_DRAFT_SAVE: () => output() } })
    window.history.replaceState(null, '', '/skills?map=t1')
    render(<App />)
    // The interface is English; the map's name shown to edit is its Chinese original.
    const tab = (await screen.findAllByTestId('skill-map-tab'))[0]
    await userEvent.click(tab)
    expect(await screen.findByTestId('skill-map-name')).toHaveValue('茶客')
    await userEvent.type(screen.getByTestId('skill-map-name'), '们')
    await waitFor(() => expect(sent.filter((s) => s.name === 'QB_TREE_DRAFT_SAVE')).toHaveLength(1), { timeout: 6000 })
    // Only the original's cell goes: the English one is a translation, kept by the server.
    expect(sent.find((s) => s.name === 'QB_TREE_DRAFT_SAVE')!.input.name).toEqual({ zh: '茶客们' })
    // The switch: 中文 · main first, the others with what they lack; its ⓘ says the originals do not follow the UI.
    expect(screen.getByTestId('editor-language-zh')).toHaveTextContent('中文 · main')
    expect(screen.getByTestId('editor-language-ja')).toBeInTheDocument()
    expect(screen.getByTestId('skill-language-tip')).toHaveAccessibleName('About: Language of the texts')
  })

  it('shows a language\'s texts beside the originals and saves one with the draft when its box is left', async () => {
    const { sent } = server({ processes: { QB_TREE_DRAFT_SAVE: () => output() } })
    window.history.replaceState(null, '', '/skills?map=t1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('editor-language-ja'))
    const board = await screen.findByTestId('skill-translate')
    expect(board).toHaveAttribute('data-language', 'ja')
    // Nothing is in Japanese yet: the map's name and the three nodes' names are to do.
    await waitFor(() => expect(screen.getByTestId('skill-translate-line')).toHaveTextContent('4 texts'))
    expect(screen.getByTestId('skill-translate-filter-pending')).toHaveTextContent('4')
    // At 390 (S13t): the short 「差 N」, 「要处理的」 first, the switch one full row.
    expect(screen.getByTestId('skill-translate-line-short')).toHaveTextContent('4 to do')
    expect(screen.getByTestId('skill-translate-line-short')).toHaveClass('lg:hidden')
    expect(screen.getByTestId('skill-translate-filter-pending')).toHaveClass('max-lg:order-first')
    expect(screen.getByTestId('editor-language')).toHaveClass('max-md:w-full', 'max-md:flex-nowrap')
    const outline = screen.getByTestId('skill-translate-outline')
    expect(within(outline).getAllByRole('button').map((b) => b.textContent)).toEqual([
      '!Map name and description1 to do', '!Newcomer1 to do', '!Middle guest1 to do', '!Senior guest1 to do'])
    const part = screen.getAllByTestId('skill-translate-part').find((p) => p.dataset.part === 'node.n2')!
    const row = within(part).getByTestId('translation-text')
    expect(row).toHaveAttribute('data-state', 'missing')
    expect(within(row).getByTestId('translation-source')).toHaveTextContent('Middle guest')
    const box = within(row).getByTestId('translation-input')
    expect(box).toHaveAttribute('placeholder', 'Not translated yet')
    await userEvent.type(box, '中級の客')
    await userEvent.tab()
    await waitFor(() => expect(sent.filter((s) => s.name === 'QB_TREE_DRAFT_SAVE')).toHaveLength(1), { timeout: 6000 })
    expect(sent.find((s) => s.name === 'QB_TREE_DRAFT_SAVE')!.input.translations).toEqual([
      { node: 'n2', language: 'ja', field: 'name', text: '中級の客' }])
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'done'))
    // The Taker's phone follows the box in use (the next one now: still the original, dashed) or the outline's choice.
    expect(screen.getByTestId('skill-preview-name')).toHaveTextContent('Senior guest')
    expect(screen.getByTestId('skill-preview-name')).toHaveAttribute('data-done', 'false')
    await userEvent.click(within(outline).getByRole('button', { name: /Middle guest/ }))
    expect(screen.getByTestId('skill-preview-name')).toHaveTextContent('中級の客')
    expect(screen.getByTestId('skill-preview-name')).toHaveAttribute('data-done', 'true')
  })

  it('marks a translation whose original changed 「改过」 and keeps it with 「…不用改」', async () => {
    const fresh = await sourceHash('Tea guests')
    expect(fresh).toMatch(/^[0-9a-f]{16}$/)
    const { sent } = server({ maps: [{ ...MAP, translations: T({ ja: {
      name: { text: 'お茶の客', hash: '0000000000000000' } } }) }],
    processes: { QB_TREE_DRAFT_SAVE: () => output() } })
    window.history.replaceState(null, '', '/skills?map=t1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('editor-language-ja'))
    const part = (await screen.findAllByTestId('skill-translate-part')).find((p) => p.dataset.part === 'map')!
    const row = within(part).getAllByTestId('translation-text').find((r) => r.dataset.field === 'name')!
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'stale'))
    expect(row).toHaveTextContent('changed')
    await userEvent.click(within(row).getByTestId('translation-keep'))
    await waitFor(() => expect(sent.filter((s) => s.name === 'QB_TREE_DRAFT_SAVE')).toHaveLength(1), { timeout: 6000 })
    expect(sent.find((s) => s.name === 'QB_TREE_DRAFT_SAVE')!.input.translations).toEqual([
      { node: null, language: 'ja', field: 'name', text: 'お茶の客' }])
    // Done now, and it stays in the list it was in (the list is not taken again until 「要处理的」 is pressed).
    await waitFor(() => expect(screen.getAllByTestId('skill-translate-part').find((p) => p.dataset.part === 'map')!
      .querySelector('[data-field="name"]')).toHaveAttribute('data-state', 'done'))
  })

  it('puts the AI\'s suggestion in the box with 「Use」 and saves the checked ones together', async () => {
    extraQueries = {
      'qb.sponsor.ai-usage': [{ enabled: true, remainingTokens: 1000 }],
      'qb.sponsor.ai-skill-jobs': [{ aiJobId: 'j1', kind: 'SKILL_TEXTS', status: 'READY',
        params: T({ language: 'ja', subject: 'tree:t1' }),
        candidates: T({ translations: [{ no: 1, key: 'node.n1.name', text: '新しい客' }] }) }],
    }
    const { sent } = server({ processes: { QB_TREE_DRAFT_SAVE: () => output(),
      QB_AI_SKILL_TRANSLATE_ACCEPT: () => json(200, { output: { status: 'ACCEPTED' } }) } })
    window.history.replaceState(null, '', '/skills?map=t1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('editor-language-ja'))
    expect(await screen.findByTestId('skill-translate-ready')).toBeInTheDocument()
    const part = (await screen.findAllByTestId('skill-translate-part')).find((p) => p.dataset.part === 'node.n1')!
    expect(within(part).getByTestId('ai-suggestion')).toHaveTextContent('新しい客')
    await userEvent.click(within(part).getByTestId('ai-suggestion-use'))
    expect(within(part).getByTestId('translation-input')).toHaveValue('新しい客')
    // Not saved on leaving the box: only once checked.
    const save = screen.getByTestId('skill-translate-save-checked')
    expect(save).toBeDisabled()
    await userEvent.click(within(part).getByTestId('ai-suggestion-reviewed'))
    expect(save).toHaveTextContent('Save the 1 checked')
    await userEvent.click(save)
    await waitFor(() => expect(sent.some((s) => s.name === 'QB_AI_SKILL_TRANSLATE_ACCEPT')).toBe(true), { timeout: 6000 })
    expect(sent.find((s) => s.name === 'QB_TREE_DRAFT_SAVE')!.input.translations).toEqual([
      { node: 'n1', language: 'ja', field: 'name', text: '新しい客' }])
    expect(sent.find((s) => s.name === 'QB_AI_SKILL_TRANSLATE_ACCEPT')!.input).toEqual({ aiJobId: 'j1', used: 1 })
  })

  it('saves an achievement\'s translation when its box is left (S13bt)', async () => {
    const { sent } = server({ processes: { QB_ACHIEVEMENT_SAVE: () => json(200, { output: {
      achievementId: ACH_OLD, status: 'ACTIVE', revision: 3 } }) } })
    window.history.replaceState(null, '', '/skills/achievements')
    render(<App />)
    await userEvent.click(await screen.findByTestId('editor-language-zh'))
    const part = (await screen.findAllByTestId('skill-translate-part'))
      .find((p) => p.dataset.part === `achievement.${ACH_OLD}`)!
    // Retired ones are not earned any more: not listed.
    expect(screen.queryAllByTestId('skill-translate-part').map((p) => p.dataset.part)).not.toContain('achievement.a-gone')
    const row = within(part).getAllByTestId('translation-text').find((r) => r.dataset.field === 'description')!
    await userEvent.type(within(row).getByTestId('translation-input'), '二十杯')
    await userEvent.tab()
    await waitFor(() => expect(sent.some((s) => s.name === 'QB_ACHIEVEMENT_SAVE')).toBe(true))
    expect(sent.find((s) => s.name === 'QB_ACHIEVEMENT_SAVE')!.input).toEqual({ achievementId: ACH_OLD,
      baseRevision: 2, name: { en: 'Old tea guest' }, description: { en: 'Twenty cups' },
      recordRule: { finished: 20 }, translations: [{ node: null, language: 'zh', field: 'description', text: '二十杯' }] })
  })

  it('names the certificate only on a node granting an achievement; empty, its name (S13t 588d)', async () => {
    const CERT = { ...MAP, openVersionId: 'v7', openVersionNo: 3 }
    const { sent } = server({ maps: [CERT], processes: { QB_TREE_DRAFT_SAVE: () => output() } })
    window.history.replaceState(null, '', '/skills?map=t1&node=c1')
    render(<App />)
    // A node granting none issues no certificate: no field.
    expect(await screen.findByTestId('skill-node-name')).toHaveValue('Plain')
    expect(screen.queryByTestId('skill-node-certificate')).toBeNull()
    cleanup()
    window.history.replaceState(null, '', '/skills?map=t1&node=c2')
    render(<App />)
    const field = await screen.findByTestId('skill-node-certificate')
    expect(field).toHaveValue('Field certificate')
    expect(screen.getByText('Empty: the achievement name, “Tea field friend”')).toBeInTheDocument()
    // Emptied: none of its own; only the original's cell goes, the plain node's certificate as read.
    await userEvent.clear(field)
    await waitFor(() => expect(sent.filter((s) => s.name === 'QB_TREE_DRAFT_SAVE')).toHaveLength(1), { timeout: 6000 })
    const nodesSent = sent.find((s) => s.name === 'QB_TREE_DRAFT_SAVE')!.input.nodes as
      { certificateNames: unknown; achievementId: unknown }[]
    expect(nodesSent.map((n) => [n.achievementId, n.certificateNames])).toEqual([[null, null], [ACH_FIELD, null]])
  })

  it('lists a certificate name to translate only on a node granting an achievement (S13t 588d)', async () => {
    server({ maps: [{ ...MAP, openVersionId: 'v7', openVersionNo: 3 }] })
    window.history.replaceState(null, '', '/skills?map=t1')
    render(<App />)
    await userEvent.click(await screen.findByTestId('editor-language-ja'))
    const parts = await screen.findAllByTestId('skill-translate-part')
    const plain = parts.find((p) => p.dataset.part === 'node.c1')!
    const granting = parts.find((p) => p.dataset.part === 'node.c2')!
    expect(plain).toHaveTextContent('Plain · grants no achievement, no certificate name')
    expect(granting).toHaveTextContent('Granting · grants “Tea field friend”')
    expect(within(plain).queryAllByTestId('translation-text').map((r) => r.dataset.field)).not.toContain('certificate')
    expect(within(granting).getAllByTestId('translation-text').map((r) => r.dataset.field)).toContain('certificate')
  })

  it('has every text of the translate view in every language', () => {
    const english = keyPaths(bundle(SPONSOR, 'en')).filter((k) => k.startsWith('skillTexts.'))
    expect(english.length).toBeGreaterThan(20)
    for (const lng of LANGUAGES) {
      expect(keyPaths(bundle(SPONSOR, lng)).filter((k) => k.startsWith('skillTexts.'))).toEqual(english)
      expect(emptyTexts(SPONSOR, lng)).toEqual([])
    }
    // The board's words (S13t): 证书上的名称 with its hint, the AI's 「保存已确认的 N 段」.
    const zh = i18n.getFixedT('zh', SPONSOR)
    expect(zh('skillTexts.certificate')).toBe('证书上的名称')
    // S13t 588d: only a node granting an achievement has it; the parts say whether a node grants one.
    expect(zh('skillTexts.certificateHint', { name: '高级茶客' })).toBe('空着就用成就名称「高级茶客」')
    expect(zh('skillTexts.grants', { title: '第 3 层 · 高级茶客', achievement: '高级茶客' }))
      .toBe('第 3 层 · 高级茶客 · 颁成就「高级茶客」')
    expect(zh('skillTexts.grantsNone', { title: '第 2 层 · 中级茶客' })).toBe('第 2 层 · 中级茶客 · 不颁成就，没有证书名')
    expect(zh('skillTexts.saveConfirmed', { count: 1 })).toBe('保存已确认的 1 段')
  })
})
