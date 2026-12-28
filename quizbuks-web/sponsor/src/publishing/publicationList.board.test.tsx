import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { missingItems } from './missing'
import '../messages'
import { tipText } from '../test/infoTips'

/**
 * Q119p: the publication list as board S10 draws it (canvas MoDRs v30), in Chinese: the rows of each state, the
 * drafts' 「还差 N 项 · …」 and 「23 人在等这一场」, the named prize, the chips' counts, the 「···」 and the texts.
 */
function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const name = (text: string) => JSON.stringify({ zh: text, en: text })
const base = { regions: 'JP', starts: 0, completions: 0, passes: 0, winners: 0, maxWinners: null, spent: '0',
  fundsShort: false, budgetCap: null, maxSpend: null, rejectReason: null, rejectCode: null, rewardMethod: 'PLATFORM',
  editedAt: '2026-11-30T03:00:00Z', startAt: null, endAt: null }
const ROWS = [
  { ...base, publicationId: 'p3', name: '一片叶子背后的山', quizTitle: '一片叶子背后的山', versionLabel: 'v1.2',
    status: 'LIVE', rewardMethod: 'OFFLINE_REDEEM', prizeName: '试饮装', completions: 41, passes: 12, winners: 12,
    maxWinners: 50, startAt: '2026-11-26T01:00:00Z', endAt: '2099-12-02T11:00:00Z',
    // P30: its 「是我的哪一层」 condition names one level (the template's JSON list of names).
    tiers: JSON.stringify([{ zh: '高级茶客', en: 'Senior tea lover' }]) },
  { ...base, publicationId: 'p5', name: '台地茶和古树茶，喝得出来吗', quizTitle: '台地茶与古树茶', versionLabel: 'v1.1',
    status: 'LIVE', completions: 12, passes: 7, budgetCap: '5000', spent: '420', startAt: '2026-11-20T01:00:00Z',
    endAt: '2099-12-22T11:00:00Z' },
  { ...base, publicationId: 'p6', name: '秋茶上市：滇红的三种喝法', quizTitle: '滇红的三种喝法', versionLabel: 'v1.0',
    status: 'SCHEDULED', budgetCap: '3000', startAt: '2099-12-05T01:00:00Z', endAt: '2099-12-20T11:00:00Z' },
  { ...base, publicationId: 'p4', name: '遮阴树与生物多样性 · 第 4 期', quizTitle: '一片叶子背后的山', versionLabel: 'v1.2',
    status: 'DRAFT', treeName: name('茶山'), nodeName: name('遮阴树与生物多样性'), waiting: 23 },
  { ...base, publicationId: 'p7', name: '冷泡入门', quizTitle: null, versionLabel: null, status: 'DRAFT',
    rewardMethod: 'OFFLINE_REDEEM', editedAt: '2026-11-21T03:00:00Z' },
  ...Array.from({ length: 14 }, (_, i) => ({ ...base, publicationId: `e${i}`, name: `旧 ${i}`, status: 'ENDED',
    endAt: '2026-10-01T00:00:00Z' })),
]
/** The chips that carry a count: 全部 · 进行中 · 排期中 · 草稿 · 已结束. */
const CHIP_COUNT = 5
const problem = (field: string) => ({ field, code: 'QB_X', message: 'x', params: null })
const CHECKS: Record<string, unknown[]> = {
  p4: [problem('startAt'), problem('endAt'), problem('tiers'), problem('maxWinners'), problem('translations.en.name')],
  // S-5: no condition is every Taker (board S11 「没有条件就是所有学者」): the server's check names no regions, so 受众 is
  // not among what is left (board S10 still draws 「…、受众」 on this row; main's decision, 12-08).
  p7: [problem('versionId'), problem('startAt'), problem('tiers')],
}

/**
 * P28: which reads never answer or fail: the chips' counts (`limit: 1`), a group's rows (`limit: 50`, by its first
 * state), and the drafts' checks.
 */
/** P28: the drafts' checks fail while this is set (`failOnce`), as a server that comes back. */
const checkBroken = { now: true }

interface Over { counts?: 'hold' | 'fail' | 'failOnce'; group?: { state: string; mode: 'fail' }; check?: 'hold' | 'fail' | 'failOnce'
  /** S8e: the Sponsor has no publication at all. */
  none?: boolean }

function server(over: Over = {}) {
  let countFailures = 0
  const posted: { path: string; body: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    if (path === '/api/processes/QB_PUBLICATION_CHECK/latest' && over.check === 'hold') return new Promise<Response>(() => {})
    if (path === '/api/processes/QB_PUBLICATION_CHECK/latest' && over.check === 'fail') return json(500, { title: 'boom' })
    if (path === '/api/processes/QB_PUBLICATION_CHECK/latest' && over.check === 'failOnce' && checkBroken.now) {
      return json(500, { title: 'boom' })
    }
    if (path === '/api/processes/QB_PUBLICATION_CHECK/latest') {
      const id = String((body as { publicationId: string }).publicationId)
      return json(200, { output: { publicationId: id, status: 'DRAFT', revision: 1, editedAt: base.editedAt,
        fullScore: 50, maxReward: null, maxSpend: null, tierIds: [], problems: CHECKS[id] ?? [] } })
    }
    if (path === '/api/auth/entries/sponsor') {
      return json(200, { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
        sessionPersistence: 'tab' })
    }
    if (path === '/api/auth/oidc/providers') return json(200, [])
    if (path === '/api/auth/me') {
      return json(200, { userId: 'u2', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
        permissions: ['qb.publication.write'], emailVerified: true, idleTimeoutSeconds: 1800 })
    }
    if (path === '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query') {
      return json(200, { items: [{ id: 's', version: 1, attributes: { contactName: 'Sara', company: '云岭茶舍',
        reviewStatus: 'APPROVED', revision: 1 } }], offset: 0, limit: 100 })
    }
    if (path === '/api/dictionaries/urn:jabiz:dict:quizbuks:reward-method') {
      return json(200, [{ code: 'PLATFORM', label: '平台支付 Kudos' }, { code: 'OFFLINE_REDEEM', label: '发起方线下兑付' }])
    }
    if (path === '/api/dictionaries/urn:jabiz:dict:quizbuks:region') return json(200, [{ code: 'JP', label: '日本' }])
    if (path === '/api/queries/qb.sponsor.publications') {
      const states = ((body as { filters?: { op: string; values?: string[] }[] } | null)?.filters ?? [])
        .find((filter) => filter.op === 'in')?.values
      const items = (over.none ? [] : ROWS).filter((row) => !states || states.includes(row.status))
      const limit = Number((body as { limit?: number } | null)?.limit ?? 20)
      if (limit === 1 && over.counts === 'hold') return new Promise<Response>(() => {})
      if (limit === 1 && (over.counts === 'fail' || (over.counts === 'failOnce' && countFailures < CHIP_COUNT))) {
        countFailures += 1
        return json(500, { title: 'boom' })
      }
      if (limit === 50 && over.group && states?.[0] === over.group.state) return json(500, { title: 'boom' })
      return json(200, { items: items.slice(0, limit), offset: 0, limit, total: items.length })
    }
    return json(404, {})
  })
  return posted
}

beforeAll(async () => {
  configureClient({ entry: 'sponsor' })
  await changeLanguage('zh')
})
afterAll(async () => { await changeLanguage('en') })
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => vi.restoreAllMocks())

describe('board S8e: no publication yet', () => {
  it('has the card with its one green button, and no 新建发布 in the head, no chips and no search', async () => {
    server({ none: true })
    window.history.replaceState(null, '', '/publications')
    await act(async () => { render(<App />) })
    const empty = await screen.findByTestId('publications-empty')
    expect(within(empty).getByTestId('empty-title')).toHaveTextContent(/^还没有发布。$/)
    expect(within(empty).getByTestId('empty-text')).toHaveTextContent(/^用存好版本的知识问答新建发布，提交并通过后学者就能看到。$/)
    expect(within(empty).getByTestId('publications-empty-new')).toHaveTextContent('新建发布')
    expect(screen.queryByTestId('new-publication')).toBeNull()
    expect(screen.queryByTestId('publication-search')).toBeNull()
    expect(screen.queryByTestId('publication-filter-all')).toBeNull()
    await userEvent.click(within(empty).getByTestId('publications-empty-new'))
    await waitFor(() => expect(window.location.pathname).toMatch(/^\/publications\/new/))
  })
})

describe('board S10 发布列表', () => {
  it('says the drafts lack, the named prize, the budget once, with the chips counted and a 「···」 on every row', async () => {
    const posted = server()
    window.history.replaceState(null, '', '/publications')
    await act(async () => { render(<App />) })
    // S0i (Publications): the page's intro is behind the ⓘ after 「发布」.
    expect(tipText(await screen.findByTestId('page-intro-tip').then(() => 'page-intro-tip')))
      .toBe('把知识问答的一个版本放给学者答，定好时间、奖励和谁能答。')
    expect(screen.getByTestId('publication-search')).toHaveAttribute('placeholder', '搜索发布或知识问答')
    // 新建发布 is in the head, at the right of the head's buttons (on a phone too: not a floating button).
    const newButton = screen.getByTestId('new-publication')
    expect(newButton).toHaveTextContent('新建发布')
    expect(newButton.parentElement!.lastElementChild).toBe(newButton)
    // The chips with how many each holds (全部 20 · 进行中 3 …, here 19 · 2 · 1 · 2 · 14).
    await waitFor(() => expect(screen.getByTestId('publication-filter-all-count')).toHaveTextContent('19'))
    expect(screen.getByTestId('publication-filter-live-count')).toHaveTextContent('2')
    expect(screen.getByTestId('publication-filter-scheduled-count')).toHaveTextContent('1')
    // S-4: the board's word on the chip (it also holds drafts in review).
    expect(screen.getByTestId('publication-filter-scheduled')).toHaveTextContent(/^排期中\s*1$/)
    expect(screen.getByTestId('publication-filter-draft-count')).toHaveTextContent('2')
    expect(screen.getByTestId('publication-filter-ended-count')).toHaveTextContent('14')

    const live = await screen.findByTestId('publication-group-live')
    const [leaf, terrace] = within(live).getAllByTestId('publication-row')
    expect(within(leaf).getByTestId('publication-sub')).toHaveTextContent('知识问答「一片叶子背后的山」第 3 版 · 到店兑换')
    expect(within(leaf).getByTestId('publication-answered')).toHaveTextContent(/^12 人合格$/)
    // P30 (S10): 「高级茶客专享」 on the row whose 「是我的哪一层」 names that level; none on the others.
    expect(within(leaf).getByTestId('publication-tiers')).toHaveTextContent(/^高级茶客专享$/)
    expect(within(terrace).queryByTestId('publication-tiers')).toBeNull()
    // Q119v (S10): the figure column has one width in every group, so the figures line up under each other.
    expect(within(leaf).getByTestId('publication-answered')).toHaveClass('flex-[0_0_11rem]')
    expect(within(leaf).getByTestId('publication-left')).toHaveTextContent(/^试饮装还剩 38 \/ 50 份$/)
    // The unit once: 「预算还剩 4,580 / 5,000 学分」.
    expect(within(terrace).getByTestId('publication-left')).toHaveTextContent(/^预算还剩 4,580 \/ 5,000 学分$/)

    const scheduled = screen.getByTestId('publication-group-scheduled')
    // The requester, 2026-12-28: the group also holds what is still in review, so its note says both.
    expect(scheduled).toHaveTextContent('审核中或已通过，到时间自动开始')
    expect(scheduled).not.toHaveTextContent('审核通过，到时间自动开始')
    expect(within(scheduled).getByTestId('publication-left')).toHaveTextContent(/^预算 3,000 学分$/)

    const drafts = screen.getByTestId('publication-group-draft')
    const [fourth, cold] = within(drafts).getAllByTestId('publication-row')
    for (const row of [fourth, cold]) expect(within(row).getByTestId('publication-answered')).toHaveClass('flex-[0_0_11rem]')
    expect(within(fourth).getByTestId('publication-sub'))
      .toHaveTextContent(/^知识问答「一片叶子背后的山」第 3 版 · 绑定茶山「遮阴树与生物多样性」$/)
    await waitFor(() => expect(within(fourth).getByTestId('publication-answered'))
      .toHaveTextContent('还差 3 项时间、奖励、英文的名称'))
    expect(within(fourth).getByTestId('publication-left')).toHaveTextContent(/^23 人在等这一场$/)
    expect(within(cold).getByTestId('publication-sub')).toHaveTextContent(/^还没选知识问答$/)
    await waitFor(() => expect(within(cold).getByTestId('publication-answered'))
      .toHaveTextContent(/^还差 3 项知识问答、时间、奖励$/))
    expect(within(cold).getByTestId('publication-left')).toHaveTextContent(/^$/)
    expect(drafts).not.toHaveTextContent('已发出')
    // The check reads each draft without saving it.
    expect(posted.filter((p) => p.path === '/api/processes/QB_PUBLICATION_SAVE/latest')).toHaveLength(0)

    // 「···」 on every row, named with it.
    expect(screen.getAllByTestId('publication-menu')).toHaveLength(5)
    // 「···」: a round outlined 40px button.
    expect(screen.getAllByTestId('publication-menu')[0]).toHaveClass('size-10', 'rounded-full')
    expect(screen.getByRole('button', { name: '「冷泡入门」的更多操作' })).toBeInTheDocument()
    expect(screen.getByTestId('publication-show-ended')).toHaveTextContent(/^看已结束的 14 个发布$/)
    await expectAccessible()
  })

  it('never names the quiz in the 还差 list while the subline shows it chosen (S-4)', async () => {
    // The draft has its quiz; its pass mark is what the quiz section still lacks: the list names that, not 「知识问答」.
    const before = CHECKS.p4
    CHECKS.p4 = [problem('passScore'), problem('startAt'), problem('tiers')]
    try {
      server()
      window.history.replaceState(null, '', '/publications')
      await act(async () => { render(<App />) })
      const drafts = await screen.findByTestId('publication-group-draft')
      const [chosen, none] = within(drafts).getAllByTestId('publication-row')
      expect(within(chosen).getByTestId('publication-sub')).toHaveTextContent(/^知识问答「一片叶子背后的山」第 3 版/)
      await waitFor(() => expect(within(chosen).getByTestId('publication-answered'))
        .toHaveTextContent(/^还差 3 项合格分、时间、奖励$/))
      // No quiz chosen: the subline says so and the list starts with it.
      expect(within(none).getByTestId('publication-sub')).toHaveTextContent(/^还没选知识问答$/)
      await waitFor(() => expect(within(none).getByTestId('publication-answered'))
        .toHaveTextContent(/^还差 3 项知识问答、/))
    } finally {
      CHECKS.p4 = before
    }
  })

  it('offers a draft\'s preview, copy, settings export and delete in its 「···」, and a running one\'s without delete', async () => {
    server()
    window.history.replaceState(null, '', '/publications')
    await act(async () => { render(<App />) })
    const drafts = await screen.findByTestId('publication-group-draft')
    await userEvent.click(within(drafts).getAllByTestId('publication-menu')[0])
    expect(screen.getByTestId('publication-menu-preview')).toHaveTextContent('预览')
    expect(screen.getByTestId('publication-menu-copy')).toHaveTextContent('复制')
    expect(screen.getByTestId('publication-menu-export')).toHaveTextContent('导出设置')
    expect(screen.getByTestId('publication-menu-delete')).toHaveTextContent('删除')
    await userEvent.keyboard('{Escape}')
    const live = screen.getByTestId('publication-group-live')
    await userEvent.click(within(live).getAllByTestId('publication-menu')[0])
    expect(screen.getByTestId('publication-menu-copy')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-menu-delete')).toBeNull()
  })
})

describe('the missing items', () => {
  it('name a section once each, in the page\'s order, then a language\'s missing name by its language', () => {
    expect(missingItems([problem('tiers'), problem('startAt'), problem('translations.en.name'), problem('endAt'),
      problem('versionId'), problem('translations.en.intro'), problem('maxWinners')])).toEqual([
      { kind: 'section', section: 'quiz' },
      { kind: 'section', section: 'time' },
      { kind: 'section', section: 'reward' },
      { kind: 'translation', language: 'en', field: 'name' },
      { kind: 'translation', language: 'en', field: 'text' },
    ])
    expect(missingItems([])).toEqual([])
  })

  it('name a chosen quiz\'s pass mark and draw on their own, and the quiz alone once none is chosen (S-4)', () => {
    expect(missingItems([problem('startAt'), problem('pickCount'), problem('passScore')])).toEqual([
      { kind: 'quizField', field: 'passScore' },
      { kind: 'quizField', field: 'pickCount' },
      { kind: 'section', section: 'time' },
    ])
    expect(missingItems([problem('passScore'), problem('versionId')])).toEqual([{ kind: 'section', section: 'quiz' }])
  })

  it('P28 (S10-3, ⑦c): a chip\'s count is a grey placeholder while it is counted', async () => {
    server({ counts: 'hold' })
    window.history.replaceState(null, '', '/publications')
    await act(async () => { render(<App />) })
    expect(await screen.findByTestId('publication-filter-live-count-loading')).toHaveAccessibleName('正在数')
    for (const key of ['all', 'live', 'scheduled', 'draft', 'ended']) {
      expect(screen.getByTestId(`publication-filter-${key}-count-loading`)).toBeInTheDocument()
      expect(screen.queryByTestId(`publication-filter-${key}-count`)).toBeNull()
    }
    // Not 「还没有发布」 while 全部 is not counted yet.
    expect(screen.queryByTestId('publications-empty')).toBeNull()
  })

  it('P28 (S10-3, ⑦d): counts that failed leave the chips without a number and say so once, with 「重试」', async () => {
    server({ counts: 'failOnce' })
    window.history.replaceState(null, '', '/publications')
    await act(async () => { render(<App />) })
    const error = await screen.findByTestId('publication-counts-error')
    expect(error).toHaveTextContent('没能数出各有几个发布。')
    for (const key of ['all', 'live', 'scheduled', 'draft', 'ended']) {
      expect(screen.queryByTestId(`publication-filter-${key}-count`)).toBeNull()
      expect(screen.queryByTestId(`publication-filter-${key}-count-loading`)).toBeNull()
    }
    expect(screen.getByTestId('publication-filter-live')).toHaveTextContent(/^进行中$/)
    await userEvent.click(within(error).getByRole('button', { name: '重试' }))
    await waitFor(() => expect(screen.getByTestId('publication-filter-all-count')).toHaveTextContent('19'))
    expect(screen.queryByTestId('publication-counts-error')).toBeNull()
  })

  it('P28 (S10-2, ⑦d): a group that failed keeps its heading and says so with its own 「重试」', async () => {
    server({ group: { state: 'LIVE', mode: 'fail' } })
    window.history.replaceState(null, '', '/publications')
    await act(async () => { render(<App />) })
    const group = await screen.findByTestId('publication-group-live')
    expect(within(group).getByRole('heading', { level: 2 })).toHaveTextContent('进行中')
    const error = within(group).getByTestId('publication-group-live-error')
    expect(error).toHaveTextContent('这一组没能加载。')
    expect(within(error).getByRole('button', { name: '重试' })).toBeInTheDocument()
    // The other groups are shown as usual.
    expect(await screen.findByTestId('publication-group-draft')).toBeInTheDocument()
  })

  it('P28 (S10-4, ⑦c): a draft\'s figures are a grey placeholder until its check answers', async () => {
    server({ check: 'hold' })
    window.history.replaceState(null, '', '/publications')
    await act(async () => { render(<App />) })
    const group = await screen.findByTestId('publication-group-draft')
    await waitFor(() => expect(within(group).getAllByTestId('publication-answered')).toHaveLength(2))
    for (const figures of within(group).getAllByTestId('publication-answered')) {
      expect(figures).toHaveAttribute('data-loading', 'true')
      expect(figures).not.toHaveTextContent('草稿')
    }
  })

  it('P28 (S10-4, ⑦d): a check that failed says 「草稿」 and that it could not be checked', async () => {
    server({ check: 'fail' })
    window.history.replaceState(null, '', '/publications')
    await act(async () => { render(<App />) })
    const group = await screen.findByTestId('publication-group-draft')
    await waitFor(() => expect(within(group).getAllByTestId('publication-answered')[0])
      .toHaveTextContent(/^草稿没查到还差几项重试$/))
  })

  it('P28 (S10-4, ⑦d): the failed check has its own 「重试」, which asks again', async () => {
    checkBroken.now = true
    server({ check: 'failOnce' })
    window.history.replaceState(null, '', '/publications')
    await act(async () => { render(<App />) })
    const group = await screen.findByTestId('publication-group-draft')
    const retry = (await within(group).findAllByTestId('publication-check-retry'))[0]
    expect(retry).toHaveAccessibleName('重试')
    const row = retry.closest('li')!
    checkBroken.now = false
    await userEvent.click(retry)
    // Only that draft's check is asked again; the row then says what is left.
    await waitFor(() => expect(within(row).getByTestId('publication-answered')).toHaveTextContent(/^还差/))
    expect(within(row).queryByTestId('publication-check-retry')).toBeNull()
  })
})
