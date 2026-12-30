import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { TEA, TEA_ROWS, TEA_ROWS_NEW, TEA_STARTABLE, TEA_STARTABLE_NEW } from '../qb/tree/teaMountain.fixture'
import '../messages'

/*
 * Q122d: the skills page as the boards ⑱ ⑱b ⑱c ⑱c2 ⑱c3 (v188, v124) write it, in Chinese, on the map "茶山" of
 * 云岭茶舍 (qb/tree/teaMountain.fixture.ts).
 */

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device', emailLink: true }
const DAY = 24 * 3_600_000

const MAPS = [
  { treeId: TEA, ownerKind: 'SPONSOR', ownerId: 's1', sponsorCompany: '云岭茶舍（样板）', sponsorAvatar: null,
    sponsorHandle: 'yunling', name: JSON.stringify({ zh: '茶山' }), description: null, nodes: 12, litNodes: 5 },
  { treeId: 'tiers', ownerKind: 'SPONSOR', ownerId: 's1', sponsorCompany: '云岭茶舍（样板）', sponsorAvatar: null,
    sponsorHandle: 'yunling', name: JSON.stringify({ zh: '茶客层级' }), description: null, nodes: 3, litNodes: 2 },
]

/** ⑱c2: 古树茶's quiz gives a prize at the counter; the others the platform's credits (⑱c "最高 60 学分"). */
const PRIZES: Record<string, Record<string, unknown>> = {
  gt: { rewardMethod: 'OFFLINE_REDEEM', redeemDescription: '古树普洱试饮装 1 份\n到柜台出示领取。', maxReward: '100' },
}

function card(node: string, name: string) {
  return { publicationId: `p-${node}`, name, quizTitle: name, kind: 'QUIZ', startAt: '2026-11-01T00:00:00Z',
    endAt: new Date(Date.now() + 20.5 * DAY).toISOString(), timeLimitSec: 300, questionCount: 10, maxReward: '60',
    rewardMethod: 'PLATFORM', treeId: TEA, treeNodeId: node, cover: null, completions: 3, passes: 3, ...PRIZES[node] }
}

const feedParams: Record<string, unknown>[] = []

function server(options: { rows?: Record<string, unknown>[]; startable?: Record<string, string>;
  maps?: unknown[] } = {}) {
  const rows = options.rows ?? TEA_ROWS
  const startable = options.startable ?? TEA_STARTABLE
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    const params = (body?.params ?? {}) as Record<string, unknown>
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 'u1', displayName: '小林', email: 'lin@example.com', roles: ['QB_TAKER'],
          permissions: ['qb.me'], emailVerified: true, idleTimeoutSeconds: 0 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: [{ id: 'p1', version: 1, attributes: { displayName: '小林', countryCode: 'CN',
          city: null, preferredCurrency: 'CNY', revision: 1 } }], offset: 0, limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:me:QbUserSettings/query':
        return json(200, { items: [], offset: 0, limit: 1 })
      case '/api/queries/qb.app.inbox-unread':
        return json(200, { items: [{ messages: 0, broadcasts: 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.app.conversations-unread':
        return json(200, { items: [{ unread: 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/queries/qb.app.trees':
        return json(200, { items: options.maps ?? MAPS, offset: 0, limit: 100 })
      case '/api/queries/qb.app.tree':
        return json(200, { items: params.treeId === TEA ? rows : [], offset: 0, limit: 500 })
      case '/api/queries/qb.app.tree-lit-counts':
        return json(200, { items: [{ nodeId: 'sc', litCount: 37 }, { nodeId: 'gt', litCount: 412 }], offset: 0,
          limit: 500 })
      case '/api/queries/qb.app.feed':
        feedParams.push(params)
        return json(200, { items: params.tree === TEA
          ? Object.entries(startable).map(([node, name]) => card(node, name)) : [], offset: 0, limit: 200 })
      default:
        return json(404, {})
    }
  })
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(async () => {
  feedParams.length = 0
  session.clear()
  session.store('access', 'refresh')
  window.localStorage.clear()
  await changeLanguage('zh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  cleanup()
  window.history.replaceState(null, '', '/')
  await changeLanguage('en')
})

const texts = (elements: HTMLElement[]) => elements.map((element) => element.textContent)

describe('技能 ⑱: the maps and the list', () => {
  it('asks for the skills one can challenge in the languages the taker sees, as the home does (T3)', async () => {
    server()
    window.history.replaceState(null, '', '/maps')
    render(<App />)
    await screen.findAllByTestId('node-group', {}, { timeout: 10_000 })
    expect(await screen.findAllByTestId('node-challenge', {}, { timeout: 10_000 })).toHaveLength(2)
    expect(feedParams.length).toBeGreaterThan(0)
    for (const params of feedParams) expect(params.languages).toBe('zh')
  })

  it('shows the maps, who drew the chosen one and its skills grouped by layer (v290)', async () => {
    server()
    window.history.replaceState(null, '', '/maps')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: '技能' })).toBeInTheDocument()
    expect(texts(await screen.findAllByTestId('map-tab'))).toEqual(['茶山 5/12', '茶客层级 2/3'])
    expect(screen.getAllByTestId('map-tab')[0]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('map-all')).toHaveTextContent('技能图：全部（2）')
    const owner = screen.getByTestId('map-owner')
    expect(owner).toHaveTextContent('云岭茶舍（样板）')
    expect(within(owner).getByTestId('map-progress')).toHaveTextContent('点亮 5 个，还差 7 个')
    expect(within(owner).getByTestId('map-owner-link')).toHaveAttribute('href', expect.stringContaining('/s/yunling'))
    // The list is the default.
    expect(screen.getByTestId('map-view-list')).toHaveAttribute('aria-checked', 'true')
    // Board ⑱ (v290): by layer from the shallowest, in a layer those nearest to lighting first; 已点亮 folded last.
    const groups = await screen.findAllByTestId('node-group')
    expect(groups.map((group) => group.querySelector('h2')?.textContent ?? group.textContent))
      .toEqual(['第 1 层 · 2 个', '第 2 层 · 1 个', '第 3 层 · 2 个', '第 4 层 · 2 个', '已点亮 5 个'])
    const rows = screen.getAllByTestId('node-row')
    expect(rows.map((row) => within(row).getByTestId('node-row-name').textContent)).toEqual([
      '压饼', '盖碗', '遮阴树与生物多样性', '台地茶', '山头与产区', '茶园半熟人', '古树茶的年份'])
    // No parent after the name (skills have no area); the list is of one map, so no map name either.
    expect(screen.queryAllByTestId('node-row-meta')).toHaveLength(0)
    // One sentence a row.
    expect(rows.map((row) => within(row).queryByTestId('node-row-summary')?.textContent)).toEqual([
      '还差 1 个条件', '还没有开放的知识问答', '条件都满足了，还没有开放的知识问答', '只差答题合格', '只差答题合格',
      '还差 2 个条件', '先点亮「山头与产区」才能看到'])
    expect(within(rows[3]).getByTestId('node-row-summary')).toHaveClass('text-primary')
    expect(within(rows[0]).getByTestId('node-row-summary')).toHaveClass('text-warning')
    // Tapping a row opens all its conditions in place, each ticked when met, and 「在图上看」.
    expect(screen.queryByTestId('node-conditions')).toBeNull()
    await userEvent.click(within(rows[4]).getByTestId('node-row-toggle'))
    expect(within(rows[4]).getByTestId('node-row-toggle')).toHaveAttribute('aria-expanded', 'true')
    const opened = within(rows[4]).getByTestId('node-conditions')
    expect(within(opened).getByTestId('node-conditions-head')).toHaveTextContent('全部满足就点亮（3 个条件）')
    expect(within(opened).getAllByTestId('node-condition').map((item) => [item.dataset.met,
      item.textContent?.replace(/^(已满足|还没满足)：/, '')])).toEqual([
      ['true', '先点亮「采摘季节」（答之前必须点亮）'],
      ['true', '「古茶树」「土壤」「茶农的一天」里至少点亮 2 个（你已点亮 3 个）'],
      ['false', '答「台地茶和古树茶，喝得出来吗」合格'],
    ])
    await userEvent.click(within(rows[0]).getByTestId('node-row-toggle'))
    const yb = within(rows[0]).getByTestId('node-conditions')
    expect(within(yb).getAllByTestId('node-condition').map((item) => item.textContent?.replace(/^(已满足|还没满足)：/, '')))
      .toContain('有成就「茶叶加工安全」（茶研社颁发）')
    // Both stay open: each row opens on its own.
    expect(within(rows[4]).getByTestId('node-conditions')).toBeInTheDocument()
    const challenges = screen.getAllByTestId('node-challenge')
    expect(texts(challenges)).toEqual(['挑战', '挑战'])
    expect(challenges[1]).toHaveAttribute('href', expect.stringContaining('/p/p-sc'))
    // 已点亮 folds; opening it lists them with their day.
    await userEvent.click(screen.getByTestId('node-lit-toggle'))
    expect(screen.getAllByTestId('node-row')).toHaveLength(12)
    expect(screen.getAllByTestId('node-row')[7]).toHaveTextContent('9月18日点亮')
    await expectAccessible()
  })

  it('lists every skill not lit, with nothing folded but 已点亮 (v290: no "还有 N 个等下一场")', async () => {
    server({ startable: {} })
    window.history.replaceState(null, '', '/maps')
    render(<App />)
    const groups = await screen.findAllByTestId('node-group')
    expect(groups.filter((group) => group.dataset.layer).flatMap((group) => within(group).getAllByTestId('node-row')))
      .toHaveLength(7)
    expect(screen.queryByTestId('node-more-waiting')).toBeNull()
  })

  it('says 技能图：全部（N） in Japanese and English too', async () => {
    for (const [language, text] of [['ja', 'スキルマップ：すべて（2）'], ['en', 'Skill maps: all (2)']] as const) {
      await changeLanguage(language)
      server()
      window.history.replaceState(null, '', '/maps')
      render(<App />)
      expect(await screen.findByTestId('map-all')).toHaveTextContent(text)
      cleanup()
    }
  })

  it('chooses another map from all of them', async () => {
    server()
    window.history.replaceState(null, '', '/maps')
    render(<App />)
    await userEvent.click(await screen.findByTestId('map-all'))
    const sheet = await screen.findByTestId('map-all-sheet')
    expect(within(sheet).getByText('全部的图')).toBeInTheDocument()
    expect(texts(within(sheet).getAllByTestId('map-all-item')).map((text) => text?.replace(/\s+/g, '')))
      .toEqual(['云茶山云岭茶舍（样板）5/12', '云茶客层级云岭茶舍（样板）2/3'])
    await userEvent.click(within(sheet).getAllByTestId('map-all-item')[1])
    expect(window.location.pathname).toBe('/maps/tiers')
    expect(window.localStorage.getItem('qb.maps.tree')).toBe('tiers')
  })
})

describe('技能 ⑱d: the row of maps (P6)', () => {
  it('⑱ (Q126): the platform\'s map is drawn by the platform\'s mark, a Sponsor\'s by their initial', async () => {
    const platform = { treeId: 'platform', ownerKind: 'PLATFORM', ownerId: null, sponsorCompany: null,
      sponsorAvatar: null, sponsorHandle: null, name: JSON.stringify({ zh: '好好学习吧技能图' }), description: null,
      nodes: 12, litNodes: 1 }
    server({ maps: [platform, ...MAPS] })
    window.history.replaceState(null, '', '/maps/platform')
    render(<App />)
    const owner = await screen.findByTestId('map-owner')
    await waitFor(() => expect(within(screen.getByTestId('map-owner')).getByTestId('brand-mark')).toBeInTheDocument())
    expect(within(screen.getByTestId('map-owner')).queryByTestId('sponsor-initial')).toBeNull()
    expect(owner).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('map-all'))
    const items = await screen.findAllByTestId('map-all-item')
    expect(within(items[0]).getByTestId('brand-mark')).toBeInTheDocument()
    expect(within(items[1]).queryByTestId('brand-mark')).toBeNull()
  })

  it('⑱: a Sponsor\'s map, the official Sponsor\'s too, is drawn by the Sponsor\'s round picture (2026-12-15)', async () => {
    server({ maps: MAPS })
    window.history.replaceState(null, '', '/maps')
    render(<App />)
    await waitFor(() => expect(within(screen.getByTestId('map-owner')).getByTestId('sponsor-initial')).toBeInTheDocument())
    expect(within(screen.getByTestId('map-owner')).queryByTestId('brand-mark')).toBeNull()
  })

  it('brings the chosen map\'s pill into sight when it is further along the row', async () => {
    const platform = { treeId: 'platform', ownerKind: 'PLATFORM', ownerId: null, sponsorCompany: null,
      sponsorAvatar: null, sponsorHandle: null, name: JSON.stringify({ zh: '好好学习吧技能图' }), description: null,
      nodes: 12, litNodes: 1 }
    server({ maps: [platform, ...MAPS] })
    // jsdom lays nothing out: each pill 150 px wide, side by side, in a row showing 200 px.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const index = this.dataset.testid === 'map-tab' ? [...this.parentElement!.children].indexOf(this) : 0
      const left = this.dataset.testid === 'map-tab' ? index * 158 - (this.parentElement!.scrollLeft ?? 0) : 0
      return { left, right: left + 150, top: 0, bottom: 34, width: 150, height: 34, x: left, y: 0,
        toJSON: () => ({}) } as DOMRect
    })
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(150)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(466)
    window.history.replaceState(null, '', '/maps/tea')
    render(<App />)
    const tabs = await screen.findAllByTestId('map-tab')
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('map-tabs').scrollLeft).toBe(158)
    // A pill further on (茶客层级): the row still fades on the right; at its end it does not, so the last pill shows.
    expect(screen.getByTestId('map-tabs')).toHaveAttribute('data-more', 'true')
    const list = screen.getByTestId('map-tabs')
    list.scrollLeft = 266
    fireEvent.scroll(list)
    expect(list).toHaveAttribute('data-more', 'false')
  })

  it('draws the title, 以X为中心 and 全局 with the boards\' own marks', async () => {
    server()
    window.history.replaceState(null, '', '/maps/tea?node=sc')
    render(<App />)
    expect((await screen.findByTestId('map-mode-center')).querySelector('svg')).toHaveClass('lucide-x-centre')
    // The three tracks (树|列表, 以X为中心|全局, → ↓) keep the boards' 12 px corners, which the brand's theme squares.
    expect(screen.getByTestId('map-view')).toHaveClass('rounded-(--segmented-radius)')
    expect(screen.getByRole('radiogroup', { name: '看法' })).toHaveClass('rounded-(--segmented-radius)')
    expect(screen.getByTestId('map-mode-global').querySelector('svg')).toHaveClass('lucide-x-whole-map')
    // Board ⑦e (v289): the page's name stands alone in the top bar, no icon before it.
    expect(screen.getByTestId('maps').querySelector('svg.lucide-x-map')).toBeNull()
  })
})

describe('技能 ⑱b: none yet', () => {
  it('says there are no skills and leads to the home', async () => {
    server({ maps: [] })
    window.history.replaceState(null, '', '/maps')
    render(<App />)
    const empty = await screen.findByTestId('maps-empty')
    expect(within(empty).getByRole('heading')).toHaveTextContent('还没有技能')
    expect(empty).toHaveTextContent('答了发起方的知识问答，它的技能会出现在这里；合格就点亮技能点。')
    expect(within(empty).getByRole('link', { name: '去首页找知识问答' })).toHaveAttribute('href', '/')
    await expectAccessible()
  })
})

describe('技能 ⑱c ⑱c2 ⑱c3: the centre view', () => {
  it('⑱c: a skill that can be challenged, what it needs and where it leads', async () => {
    server()
    window.history.replaceState(null, '', '/maps')
    render(<App />)
    // v290: a row opens its conditions in place; 「在图上看」 puts it in the middle.
    const rows = await screen.findAllByTestId('node-row')
    await userEvent.click(within(rows[4]).getByTestId('node-row-toggle'))
    await userEvent.click(within(rows[4]).getByRole('button', { name: '在图上看' }))
    expect(window.location.search).toBe('?node=sc')
    expect(screen.getByTestId('map-view-tree')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('center-title')).toHaveTextContent('以山头与产区为中心')
    expect(screen.getByTestId('center-view')).toHaveTextContent('可挑战 2 个点一个，放到中间')
    expect(texts(screen.getAllByTestId('center-startable-item'))).toEqual(['台地茶', '山头与产区'])
    expect(screen.getByTestId('center-path')).toHaveTextContent('茶山 · 第 3 层，共 4 层')
    const graph = screen.getByTestId('center-graph')
    expect(graph).toHaveTextContent('需要先有')
    expect(graph).toHaveTextContent('点亮后通往')
    const placed = (role: string) => within(graph).getAllByTestId('center-node')
      .filter((node) => node.dataset.role === role).map((node) => node.dataset.node)
    expect(placed('before')).toEqual(['cz', 'gt', 'tr', 'nt'])
    expect(placed('after')).toEqual(['gn', 'bz'])
    expect(texts(within(graph).getAllByTestId('center-edge-label'))).toEqual(['至少2'])
    expect(texts(within(graph).getAllByTestId('center-note'))).toEqual(['要先点亮中间'])
    expect(within(graph).getAllByTestId('center-lock')).toHaveLength(2)
    expect(screen.getByTestId('state-legend')).toHaveTextContent('已点亮可挑战等下一场1还差条件锁定')

    const detail = screen.getByTestId('node-detail')
    expect(within(detail).getByTestId('node-detail-meta')).toHaveTextContent('第 3 层 · 可挑战')
    expect(texts(within(detail).getAllByTestId('condition-item'))).toEqual([
      '答之前先点亮：采摘季节已点亮，所以这里的知识问答对你开放',
      '至少点亮 2 个（你已点亮 3 个）古茶树土壤茶农的一天',
      expect.stringMatching(/^答这里的一个知识问答并合格现在开放 1 个台地茶和古树茶，喝得出来吗进行中 · 截止 \d+月\d+日 · 最高 60/),
    ])
    expect(within(detail).getByTestId('node-start')).toHaveTextContent('开始挑战')
    expect(within(detail).getByTestId('node-publication')).toHaveAttribute('href', expect.stringContaining('/p/p-sc'))
    expect(texts(within(detail).getAllByTestId('node-after-item'))).toEqual([
      '解锁「古树茶的年份」：它的知识问答对你开放', '离成就「茶园半熟人」更近一步（你已 2 个，共 4 个）'])
    expect(await within(detail).findByTestId('node-lit-count')).toHaveTextContent('已有 37 人点亮')
    await expectAccessible()

    // A tap on a skill puts it in the middle.
    await userEvent.click(within(graph).getByRole('button', { name: '古树茶的年份：锁定' }))
    expect(screen.getByTestId('center-title')).toHaveTextContent('以古树茶的年份为中心')
    expect(window.localStorage.getItem('qb.maps.center.tea')).toBe('gn')
  })

  it('⑱c2: the first look starts at the first start that can be challenged', async () => {
    server({ rows: TEA_ROWS_NEW, startable: TEA_STARTABLE_NEW })
    window.localStorage.setItem('qb.maps.view', 'tree')
    window.history.replaceState(null, '', '/maps')
    render(<App />)
    expect(await screen.findByTestId('center-title')).toHaveTextContent('以古茶树为中心')
    expect(screen.getByTestId('center-path')).toHaveTextContent('茶山 · 第 1 层，共 4 层')
    const graph = screen.getByTestId('center-graph')
    expect(within(graph).getByTestId('center-start')).toHaveTextContent('起点')
    expect(texts(within(graph).getAllByTestId('center-note'))).toEqual(['跟着自动点亮', '跟着自动点亮', '「至少 2」之一'])
    const detail = screen.getByTestId('node-detail')
    expect(within(detail).getAllByTestId('condition-item')[0]).toHaveTextContent('这是起点不需要先点亮别的技能')
    expect(texts(within(detail).getAllByTestId('node-after-item'))).toEqual([
      '「海拔与气候」「采摘季节」跟着自动点亮，一次点亮 3 个', '得到成就「古树茶寻访者」',
      '离成就「茶园半熟人」更近一步（你已 0 个，共 4 个）'])
    expect(await within(detail).findByTestId('node-lit-count')).toHaveTextContent('已有 412 人点亮')
    expect(within(detail).getByTestId('node-publication-reward')).toHaveTextContent(/^古树普洱试饮装 1 份（值 100 学分）$/)
    await expectAccessible()
  })

  it('⑱c3: a locked skill in the middle points to the quiz that opens it', async () => {
    server()
    window.history.replaceState(null, '', '/maps/tea?node=gn')
    render(<App />)
    expect(await screen.findByTestId('center-title')).toHaveTextContent('以古树茶的年份为中心')
    expect(screen.getByTestId('center-path')).toHaveTextContent('茶山 · 第 4 层，共 4 层')
    expect(within(screen.getByTestId('center-graph')).getByTestId('center-top')).toHaveTextContent('最高的一层')
    const detail = screen.getByTestId('node-detail')
    expect(within(detail).getByTestId('node-detail-meta')).toHaveTextContent('第 4 层 · 锁定')
    const items = within(detail).getAllByTestId('condition-item')
    expect(items[0]).toHaveTextContent(/^答之前先点亮：山头与产区它现在可挑战，合格以后这里就解锁台地茶和古树茶，喝得出来吗点亮「山头与产区」 · 截止 \d+月\d+日开始挑战，先点亮山头与产区$/)
    expect(within(items[0]).getByTestId('node-publication')).toHaveAttribute('href', expect.stringContaining('/p/p-sc'))
    expect(items[1]).toHaveTextContent('答这里的一个知识问答并合格解锁以后才看得到这里的知识问答')
    expect(within(detail).queryAllByTestId('node-after-item')).toEqual([])
    await expectAccessible()
  })

  it('says a map the Learner may not see is not there', async () => {
    server()
    window.history.replaceState(null, '', '/maps/other')
    render(<App />)
    expect(await screen.findByTestId('maps-not-found')).toHaveTextContent('你看不到这张图。')
  })
})

describe('技能 ⑱c ⑱d ⑱d2 ⑱e ⑱f ⑱g: centred or whole, and the marks', () => {
  const lessMotion = (reduce: boolean) => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: reduce && query.includes('reduce'), media: query, onchange: null, addListener: () => {},
      removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    }) as MediaQueryList)
  }
  beforeEach(() => {
    if (typeof window.matchMedia !== 'function') {
      Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: () => null })
    }
  })

  it('⑱c: "看法" — centred on the skill or whole — and "?" beside it', async () => {
    server()
    window.history.replaceState(null, '', '/maps/tea?node=sc')
    render(<App />)
    const seeing = await screen.findByRole('radiogroup', { name: '看法' })
    expect(within(seeing).getAllByRole('radio').map((radio) => [radio.textContent, radio.getAttribute('aria-checked')]))
      .toEqual([['以山头与产区为中心', 'true'], ['全局', 'false']])
    expect(screen.getByRole('button', { name: '图上的记号是什么意思' })).toHaveTextContent('?')
    // The switch replaces the old title: one "以…为中心" on the page.
    expect(screen.getAllByText('以山头与产区为中心')).toHaveLength(1)
    // It sits between "树 / 列表" and the centre view.
    const body = screen.getByTestId('map-view-body')
    const order = [screen.getByTestId('map-view'), screen.getByTestId('map-seeing'), screen.getByTestId('center-view')]
    expect(order.every((element) => body.contains(element))).toBe(true)
    expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('⑱e: "?" opens the marks, twelve rows in the board\'s order', async () => {
    server()
    window.history.replaceState(null, '', '/maps/tea?node=sc')
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: '图上的记号是什么意思' }))
    const sheet = await screen.findByTestId('marks-help')
    expect(within(sheet).getByRole('heading', { name: '图上的记号' })).toBeInTheDocument()
    expect(texts(within(sheet).getAllByTestId('marks-row')).map((text) => text?.replace(/^\d/, ''))).toEqual([
      '已点亮：浅绿实心，打勾',
      '可挑战：深绿，外面一圈光，点它开始挑战',
      '等下一场：条件够了，知识问答还没开',
      '还差条件：角上的数字是还差几条',
      '锁定：答之前要先点亮前面的，现在看不到它的知识问答',
      '自动点亮：角上的闪电，前面的点亮了它就亮',
      expect.stringMatching(/^奖章：成就条件，先有这个成就才算（成就可以在任何一张图或答题中得到，比如.+颁发的）$/),
      '金色外圈：点亮后得到成就',
      '至少2至少 2：连进来的几个里，点亮够数就行',
      '任一任一：连进来的点亮一个就行',
      '锁：答之前要先点亮这条线另一头的',
      '绿色的线：已经满足；灰色的线：还没满足',
    ])
    // P6 (⑱e v205): the lock on a line in grey, and one green line beside 绿色的线.
    const rows = within(sheet).getAllByTestId('marks-row')
    expect(rows[10].querySelector('circle')).toHaveClass('stroke-muted-foreground')
    expect(rows[11].querySelectorAll('path')).toHaveLength(1)
    expect(rows[11].querySelector('path')).toHaveClass('stroke-primary/50')
    await expectAccessible()
  })

  it('⑱d on a phone: the whole map ends above the bottom menu, its buttons and small map in sight (P6)', async () => {
    server()
    // jsdom lays nothing out: the map starts 315 px down, the bottom menu at 790 (a 390 × 844 phone).
    const real = HTMLElement.prototype.getBoundingClientRect
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const rect = (top: number, height: number) => ({ left: 0, right: 390, top, bottom: top + height, width: 390,
        height, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
      if (this.dataset.testid === 'global-graph') return rect(315, 560)
      if (this.dataset.slot === 'bottom-bar') return rect(790, 54)
      return real.call(this)
    })
    const bar = document.createElement('nav')
    bar.dataset.slot = 'bottom-bar'
    document.body.append(bar)
    try {
      window.history.replaceState(null, '', '/maps/tea?node=sc&mode=global')
      render(<App />)
      const graph = await screen.findByTestId('global-graph')
      expect(graph).toHaveAttribute('data-height', '475')
      expect(graph).toHaveStyle({ height: '475px' })
    } finally {
      bar.remove()
    }
  })

  it('⑱d ⑱d2: the whole map, its count, every skill and medal named, 横向 and 纵向', async () => {
    server()
    window.history.replaceState(null, '', '/maps/tea?node=sc')
    render(<App />)
    await userEvent.click(await screen.findByRole('radio', { name: '全局' }))
    expect(window.location.search).toBe('?mode=global')
    expect(window.localStorage.getItem('qb.maps.mode')).toBe('global')
    expect(screen.getByRole('radio', { name: '全局' })).toHaveAttribute('aria-checked', 'true')
    const view = await screen.findByTestId('global-view')
    expect(within(view).getByTestId('global-summary')).toHaveTextContent('茶山 · 点亮 5 / 12')
    const graph = within(view).getByRole('group', { name: '茶山的全局技能图：点亮 5 个，共 12 个，可以拖动和缩放' })
    const links = within(graph).getAllByRole('link').map((link) => link.getAttribute('aria-label'))
    expect(links).toHaveLength(13)
    expect(links).toEqual(expect.arrayContaining(['古茶树：已点亮', '台地茶：可挑战', '山头与产区：可挑战',
      '盖碗：等下一场', '压饼：还差条件', '古树茶的年份：锁定', '成就「茶叶加工安全」：还没得到']))
    expect(texts(within(graph).getAllByTestId('global-badge'))).toEqual(['至少2'])
    expect(within(graph).getAllByTestId('global-lock')).toHaveLength(3)
    expect(within(view).getByTestId('state-legend')).toHaveTextContent('已点亮可挑战等下一场1还差条件锁定')
    expect(within(view).getByTestId('global-hint')).toHaveTextContent('拖动、双指缩放；点一个技能点，以它为中心')
    const direction = within(view).getByRole('radiogroup', { name: '方向' })
    expect(direction).toHaveClass('rounded-[var(--segmented-radius,12px)]')
    expect(within(direction).getAllByRole('radio').map((radio) => [radio.getAttribute('aria-label'),
      radio.getAttribute('aria-checked')])).toEqual([['横向', 'true'], ['纵向', 'false']])
    await expectAccessible()

    await userEvent.click(within(direction).getByRole('radio', { name: '纵向' }))
    expect(screen.getByTestId('global-view')).toHaveAttribute('data-direction', 'down')
    expect(window.localStorage.getItem('qb.maps.direction')).toBe('down')
    // Zoom with the keyboard.
    const zoom = within(screen.getByTestId('global-view')).getByTestId('global-zoom').textContent
    screen.getByTestId('global-graph').focus()
    await userEvent.keyboard('+')
    expect(screen.getByTestId('global-zoom').textContent).not.toBe(zoom)
  })

  it('remembers the whole map and its direction on the device', async () => {
    server()
    window.localStorage.setItem('qb.maps.view', 'tree')
    window.localStorage.setItem('qb.maps.mode', 'global')
    window.localStorage.setItem('qb.maps.direction', 'down')
    window.history.replaceState(null, '', '/maps')
    render(<App />)
    expect(await screen.findByTestId('global-view')).toHaveAttribute('data-direction', 'down')
  })

  it('⑱f ⑱g: a tap on a skill centres on it, at once with less motion', async () => {
    lessMotion(true)
    server()
    window.history.replaceState(null, '', '/maps/tea?mode=global')
    render(<App />)
    await userEvent.click(await screen.findByRole('link', { name: '古树茶的年份：锁定' }))
    expect(window.location.search).toBe('?node=gn')
    expect(screen.getByRole('radio', { name: '以古树茶的年份为中心' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('center-view')).toHaveAttribute('data-center', 'gn')
    expect(window.localStorage.getItem('qb.maps.mode')).toBe('center')
    // A medal leads to the skill naming it.
    await userEvent.click(screen.getByRole('radio', { name: '全局' }))
    await userEvent.click(await screen.findByRole('link', { name: '成就「茶叶加工安全」：还没得到' }))
    expect(screen.getByTestId('center-view')).toHaveAttribute('data-center', 'yb')
  })

  it('⑱g: with motion, unrelated skills fade during the 0.3 s push-in, then the centre view', async () => {
    lessMotion(false)
    server()
    window.history.replaceState(null, '', '/maps/tea?mode=global')
    render(<App />)
    await userEvent.click(await screen.findByRole('link', { name: '山头与产区：可挑战' }))
    const faded = screen.getAllByTestId('global-node').filter((node) => node.classList.contains('opacity-0'))
      .map((node) => node.dataset.node)
    expect(faded).toEqual(expect.arrayContaining(['gw', 'yb', 'hb', 'td', 'zy']))
    expect(faded).not.toContain('cz')
    expect(faded).not.toContain('gn')
    expect(await screen.findByTestId('center-view', {}, { timeout: 2000 })).toHaveAttribute('data-center', 'sc')
  })
})
