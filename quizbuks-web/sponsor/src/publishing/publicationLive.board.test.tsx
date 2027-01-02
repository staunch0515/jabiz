import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CATALOG_PATH, catalogRows } from '../test/audienceCatalog'
import App from '../App'
import '../messages'
import { tipText } from '../test/infoTips'

/**
 * Q119p: a running publication's page as board S12 draws it (canvas MoDRs v30), in Chinese, at the board's 「今天」
 * (12月2日 14:00): 「进行中 · 今天 20:00 截止」 by the title, no 修改于; the sections 实况 · 知识问答 · 名称与封面 · 时间 · 奖励 ·
 * 合格后得到 · 谁能看、谁能答 · 分享与推广 · 费用 (no 概况), each closed one with its line and 「看」; the live figures
 * 「12 / 50 份试饮装已送出」, 「合格率 29%」, 「6 小时 后截止 今天 20:00」 and 「14:00 更新」; the ways on as buttons.
 */
function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
const rows = (items: Record<string, unknown>[]) =>
  json(200, { items: items.map((attributes, i) => ({ id: String(i), version: 1, attributes })), offset: 0, limit: 100 })
const T = JSON.stringify

const NOW = new Date(2026, 11, 2, 14, 0)
const at = (month: number, day: number, hour: number) => new Date(2026, month - 1, day, hour, 0).toISOString()

const LIVE = {
  publicationId: 'p3', publisherKind: 'SPONSOR', publisherId: 'u2', quizId: 'q1', versionId: 'v3', versionLabel: 'v1.2',
  name: '一片叶子背后的山', series: '一叶一山', issueNo: 3, regions: 'JP,CN', startAt: at(11, 26, 10), endAt: at(12, 2, 20),
  timeLimitSec: 300,
  passScore: 40, budgetCap: null, maxWinners: 50, fullScore: 50, maxReward: '100', maxSpend: null, tierCount: 1,
  status: 'LIVE', rewardMethod: 'OFFLINE_REDEEM', prizeName: '试饮装', redeemDescription: '到店出示领奖码',
  audience: 'PUBLIC', revision: 6, editedAt: at(11, 24, 18), submittedAt: at(11, 24, 18), approvedAt: at(11, 25, 9),
  languages: 'zh,ja,en', translations: T({ ja: { name: { text: '一枚の葉の向こうの山' } }, en: { name: { text: 'The mountain' } } }),
  referral: T({ quota: 3, method: 'OFFLINE_REDEEM', amount: 0, description: null, referrerRequires: 'NONE',
    refereeRules: [], days: 7 }),
  treeId: 'tea', treeNodeId: 'ancient',
}
const node = (nodeId: string, name: string, condition: unknown, achievementId: string | null = null) => ({
  nodeId, name: T({ zh: name }), description: null, condition: T(condition), certificateNames: null, achievementId,
  litCount: 0, runningBound: 0, bound: '[]' })

/** P28: the publication's fields to change, paths whose answer never comes, and paths that fail. */
function server(over: { live?: Record<string, unknown>; hold?: string[]; fail?: string[] } = {}) {
  const live = { ...LIVE, ...over.live }
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    if (over.hold?.includes(path)) return new Promise<Response>(() => {})
    if (over.fail?.includes(path)) return json(500, { title: 'boom' })
    switch (path) {
      case CATALOG_PATH:
        return json(200, { items: catalogRows(), offset: 0, limit: 500 })
      case '/api/auth/entries/sponsor':
        return json(200, { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
          sessionPersistence: 'tab' })
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 'u2', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.publication.write'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return rows([{ contactName: 'Sara', company: '云岭茶舍', reviewStatus: 'APPROVED', revision: 1 }])
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbPublication/entities/p3':
        return json(200, { id: 'p3', version: 1, attributes: live })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbRewardTier/query':
        return rows([{ tierId: 't1', publicationId: 'p3', seq: 1, fromScore: 40, toScore: 50, reward: '100' }])
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:region':
        return json(200, [{ code: 'JP', label: '日本' }, { code: 'CN', label: '中国' }])
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:reward-method':
        return json(200, [{ code: 'OFFLINE_REDEEM', label: '发起方线下兑付' }])
      case '/api/queries/qb.sponsor.quiz-versions':
        return json(200, { items: [{ versionId: 'v3', versionNo: 3, label: 'v1.2', title: '一片叶子背后的山',
          questionCount: 10, fullScore: 50, versionedAt: '2026-11-20T00:00:00Z', contentHash: 'h', languages: 'zh,ja,en',
          language: 'zh' }], offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.analytics.overview':
        return json(200, { items: [{ publicationId: 'p3', name: LIVE.name, status: 'LIVE', views: 380, starts: 45,
          completions: 41, passes: 12, passed: 12, winners: 12, funnelViews: 380, basedOn: 41, minGroup: 5, suppressed: false }],
        offset: 0, limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:me:QbSponsorPage/query':
        return rows([{ handle: 'yunling', language: 'zh', headline: '每天现泡的云南茶', status: 'PUBLISHED', revision: 3 }])
      case '/api/queries/qb.sponsor.publication-prizes':
        return json(200, { items: [{ collected: 9, waiting: 3 }], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.referrals':
        return json(200, { items: ['r1', 'r2', 'r3'].map((referralId) => ({ referralId, status: 'REFERRED',
          referredAt: at(11, 27, 19), expiresAt: at(12, 4, 19), amount: 0, rewardedAt: null, fundsShort: false })),
        offset: 0, limit: 200 })
      case '/api/queries/qb.sponsor.trees':
        return json(200, { items: [{ treeId: 'tea', status: 'ACTIVE', revision: 1, currentVersionId: 'tv1',
          currentVersionNo: 1, name: T({ zh: '茶山' }), description: null, openVersionId: null, openVersionNo: null,
          openStatus: null, rejectReason: null, submittedAt: null, editedAt: null, nodes: 4, runningBound: 1 }],
        offset: 0, limit: 50 })
      case '/api/queries/qb.sponsor.tree':
        return json(200, { items: [
          node('ancient', '古茶树', { op: 'ALL', items: [{ passed: true }] }),
          node('altitude', '海拔与气候', { op: 'ALL', items: [{ node: 'ancient' }] }),
          node('season', '采摘季节', { op: 'ALL', items: [{ node: 'altitude' }] }, 'a1'),
          // Needs a pass of its own: not lit by this one.
          node('roots', '根系', { op: 'ALL', items: [{ node: 'ancient' }, { passed: true }] }),
        ], offset: 0, limit: 500 })
      case '/api/queries/qb.sponsor.achievements':
        return json(200, { items: [{ achievementId: 'a1', name: T({ zh: '古树茶寻访者' }), description: null,
          status: 'ACTIVE', revision: 1, holders: 0, recordRule: null, ruleRevision: 0 }], offset: 0, limit: 1000 })
      case '/api/processes/QB_AUDIENCE_FEE_QUOTE/latest':
        return json(200, { output: { quote: { enabled: false, owner: 'direct', days: 0, items: [], subtotal: 0,
          minimumFee: 0, fee: 0 }, rules: [] } })
      default:
        return path.startsWith('/api/queries/') ? json(200, { items: [], offset: 0, limit: 100, total: 0 })
          : path.startsWith('/api/dictionaries/') ? json(200, []) : json(404, {})
    }
  })
}

beforeAll(async () => {
  configureClient({ entry: 'sponsor' })
  await changeLanguage('zh')
})
afterAll(async () => { await changeLanguage('en') })
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('board S12 进行中的发布', () => {
  it('heads it with its state and end, lists the board\'s sections with their lines and 「看」, and the live figures', async () => {
    server()
    window.history.replaceState(null, '', '/publications/p3')
    await act(async () => { render(<App />) })
    expect(await screen.findByTestId('publication-title')).toHaveTextContent('一片叶子背后的山 · 第 3 期')
    // The state in the Sponsor's own words straight away, never the code while a dictionary is on its way (the
    // status dictionary is not answered here: CI showed 「LIVE」 when the assertion ran before it answered).
    expect(screen.getByTestId('publication-status')).toHaveTextContent(/^进行中今天 20:00 截止$/)
    expect(screen.getByTestId('publication-when')).toHaveTextContent(/^今天 20:00 截止$/)
    expect(screen.queryByText(/修改于/)).toBeNull()

    const outline = screen.getByTestId('editor-outline')
    expect(within(outline).getAllByRole('link').map((link) => link.textContent)).toEqual(['实况', '知识问答', '名称与封面',
      '时间', '奖励', '合格后得到', '谁能看、谁能答', '分享与推广', '费用'])
    // Q119v A12: the state and its end on the title's line.
    const titleLine = screen.getByTestId('publication-title-line')
    expect(titleLine).toContainElement(screen.getByTestId('publication-title'))
    expect(titleLine).toContainElement(screen.getByTestId('publication-status'))
    // Q119v A10: the outline and the note in a left column, the sections, then the actions and the start page.
    const columns = screen.getByTestId('publication-columns')
    expect(columns).toHaveClass('lg:grid-cols-[11rem_minmax(0,1fr)_20rem]')
    expect([...columns.children].map((child) => child.getAttribute('data-testid')))
      .toEqual(['publication-outline-column', 'publication-sections', 'publication-aside'])
    expect(screen.getByTestId('publication-outline-column')).toContainElement(outline)
    expect(tipText('publication-frozen-note')).toMatch(/^提交后内容不再改。要改，在「···」里复制成新发布。$/)
    // 4277: the three dots are spaced like the button's, not read as 「…」.
    act(() => screen.getByTestId('publication-frozen-note').focus())
    const dots = (await screen.findAllByTestId('publication-frozen-dots'))[0]
    expect(dots.querySelector('svg.lucide-ellipsis')).not.toBeNull()
    expect(dots).toHaveTextContent('···')
    act(() => screen.getByTestId('publication-frozen-note').blur())
    // S-4: the header as drawn: 语言 · 分享与二维码 · 暂停 · ···; the rest of the ways in 「···」, the aside is the start page.
    const head = screen.getByTestId('publication-head-actions')
    expect(within(head).getByTestId('editor-language')).toBeInTheDocument()
    expect(within(head).getByTestId('publication-qr')).toHaveTextContent(/^分享与二维码$/)
    expect(within(head).getByTestId('publication-pause')).toHaveTextContent(/^暂停$/)
    expect(within(head).getByTestId('publication-more')).toBeInTheDocument()
    expect(screen.queryByTestId('publication-analytics-link')).toBeNull()
    // S-4: narrow, no row of outline chips (the sections are the cards themselves).
    expect(outline.parentElement).toHaveClass('max-lg:hidden')
    expect(screen.getByTestId('tab-quiz')).toHaveTextContent(/看$/)

    // 实况: the four figures, read at 14:00.
    const live = await screen.findByTestId('publication-live')
    await waitFor(() => expect(within(live).getByTestId('live-answered')).toHaveTextContent('41人答了看过的 380 人'))
    expect(within(live).getByTestId('live-passed')).toHaveTextContent('12人合格合格率 29%')
    // Q119s: of them, handed over and waiting for the Sponsor at the counter.
    await waitFor(() => expect(within(live).getByTestId('live-prizes'))
      .toHaveTextContent(/^12 \/ 50份试饮装已送出9 份已领 · 3 份等你确认$/))
    expect(within(live).getByTestId('live-when')).toHaveTextContent('6 小时后截止今天 20:00')
    // P28 (S12-3): at the 实况 card's top right, on its heading's row, not under it.
    expect(screen.getByTestId('tab-live').parentElement).toContainElement(screen.getByTestId('live-updated'))
    expect(within(live).queryByTestId('live-updated')).toBeNull()
    expect(screen.getByTestId('live-updated')).toHaveTextContent('14:00 更新')

    // The closed sections' lines, as the board.
    const line = (key: string) => screen.getByTestId(`publication-summary-${key}`)
    await waitFor(() => expect(line('quiz'))
      .toHaveTextContent(/^「一片叶子背后的山」第 3 版 · 10 题、每题 5 分 · 40 分合格（满分 50）$/))
    // P28 (S12-4): the languages after the series (as S11 writes it), never the name.
    expect(line('name')).toHaveTextContent(/^系列「一叶一山」第 3 期 · 中文、日文、英文都有$/)
    expect(line('time')).toHaveTextContent(/^11月26日 10:00 开始 · 12月2日 20:00 截止$/)
    await waitFor(() => expect(line('reward'))
      .toHaveTextContent(/^到店兑换 · 40–50 分得试饮装 1 份（值 100 学分）· 共 50 份$/))
    await waitFor(() => expect(line('gain'))
      .toHaveTextContent(/^点亮「茶山」的古茶树、海拔与气候、采摘季节 · 成就「古树茶寻访者」$/))
    await waitFor(() => expect(line('audience')).toHaveTextContent(/^所有学者 · 居住的国家或地区：日本、中国$/))
    // 需求方 2026-12-15: all three languages offered, so no grey line under it.
    expect(screen.queryByTestId('audience-languages-unseen')).toBeNull()
    await waitFor(() => expect(line('share'))
      .toHaveTextContent(/^分享奖励开：朋友 7 天内合格，分享的人也得试饮装 1 份 · 已有 3 位朋友来过$/))
    await waitFor(() => expect(line('fees')).toHaveTextContent(/^没有按条件计费的项目 · 预付 0$/))

    // 实况 is always open, with no 「收起」; 每天答题的人 above 最难的 3 道题 at any width.
    const liveCard = screen.getByTestId('editor-section-live')
    expect(within(liveCard).getByRole('heading', { level: 2 })).toHaveTextContent(/^实况$/)
    expect(within(liveCard).queryByText('收起')).toBeNull()
    expect(within(live).getByTestId('live-hardest').parentElement).toHaveClass('flex-col')
    // 分享与推广 open: the prize named, with what it is worth, as the closed line names it.
    await userEvent.click(screen.getByTestId('tab-share'))
    await waitFor(() => expect(screen.getByTestId('summary-referral')).toHaveTextContent('试饮装 1 份（值 100 学分）'))
    // Q119s: the 推荐 table names the reward as the line does, not its worth.
    const rewards = await screen.findAllByTestId('publication-referral-reward')
    expect(rewards.map((cell) => cell.textContent?.trim())).toEqual(['试饮装 1 份', '试饮装 1 份', '试饮装 1 份'])
    expect(screen.getByTestId('editor-section-live')).toHaveAttribute('data-open', 'true')

    // Q119s: 学者看到的开始答题页（中文）, drawn from the same data as the App's start page (beside the sections on wide
    // screens, after them on narrow ones).
    const panel = screen.getByTestId('start-page-panel')
    expect(within(screen.getByRole('complementary', { name: '状态与下一步' })).getByTestId('start-page-panel')).toBe(panel)
    expect(within(panel).getByTestId('start-page-panel-label')).toHaveTextContent(/^学者看到的开始答题页（中文）$/)
    await waitFor(() => expect(within(panel).getByTestId('start-page-panel-author')).toHaveTextContent(/^云岭茶舍 · 一叶一山$/))
    expect(within(panel).getByTestId('start-page-panel-name')).toHaveTextContent(/^一片叶子背后的山 · 第 3 期$/)
    expect(within(panel).getByTestId('start-page-panel-time')).toHaveTextContent(/^还剩 6 小时 · 12 人合格$/)
    const outcome = within(panel).getByTestId('start-page-panel-outcome')
    expect(outcome).toHaveTextContent(/^合格后你会得到/)
    expect(within(panel).getByTestId('start-page-panel-prize')).toHaveTextContent(/^试饮装 1 份 · 值 100 学分$/)
    await waitFor(() => expect(within(panel).getByTestId('start-page-panel-gains'))
      .toHaveTextContent(/^点亮 3 个技能点 · 成就「古树茶寻访者」$/))
    expect(panel).toHaveTextContent('开始挑战')
    expect(within(panel).queryByRole('button')).toBeNull()
    expect(within(panel).getByTestId('start-page-panel-note')).toHaveTextContent(/^和学者端的开始答题页同一套数据$/)

    await expectAccessible()
    // 「···」: 预览 · 复制成新发布 · 导出设置 · 分析 · 此发布的交易 · 在技能图上 · 复制分享链接 · 删除.
    await userEvent.click(within(head).getByTestId('publication-more'))
    expect(await screen.findByTestId('publication-copy')).toHaveTextContent(/^复制成新发布$/)
    for (const id of ['preview-open', 'publication-export', 'publication-analytics-link', 'publication-transactions',
      'publication-tree']) expect(screen.getByTestId(id)).toBeInTheDocument()
  })

  it('names Chinese when it offers only Chinese, with the grey line to copy it (需求方 2026-12-15, S12 另一种)', async () => {
    server({ live: { languages: 'zh', translations: null } })
    window.history.replaceState(null, '', '/publications/p3')
    await act(async () => { render(<App />) })
    await waitFor(() => expect(screen.getByTestId('publication-summary-audience')).toHaveTextContent(/^所有用中文的学者 · 居住的国家或地区：日本、中国$/))
    const unseen = screen.getByTestId('audience-languages-unseen')
    expect(unseen).toHaveTextContent(/^用日文、英文的学者看不到：在「···」里复制成新发布，加上这两种语言的版本就能看到。$/)
    expect(unseen).toHaveClass('text-muted-foreground')
    expect(unseen.querySelector('a, button')).toBeNull()
  })

  it('P28 (S12-2, ⑦c): grey bars for the closed sections until their data is in, never a blank or a guess', async () => {
    server({ hold: ['/api/queries/qb.sponsor.quiz-versions', '/api/queries/qb.sponsor.trees',
      '/api/datasets/urn:jabiz:dataset:sponsor:QbPublicationCriterion/query', '/api/dictionaries/urn:jabiz:dict:quizbuks:region',
      '/api/processes/QB_AUDIENCE_FEE_QUOTE/latest', '/api/queries/qb.sponsor.referrals'] })
    window.history.replaceState(null, '', '/publications/p3')
    await act(async () => { render(<App />) })
    for (const key of ['quiz', 'gain', 'audience', 'share', 'fees']) {
      expect(await screen.findByTestId(`publication-summary-${key}-loading`)).toHaveAccessibleName('正在读取')
      expect(screen.queryByTestId(`publication-summary-${key}`)).toBeNull()
    }
    expect(screen.queryByText('还没选知识问答', { exact: false })).toBeNull()
    expect(screen.queryByText('所有学者', { exact: false })).toBeNull()
    expect(screen.getByTestId('publication-summary-time')).toHaveTextContent(/^11月26日 10:00 开始 · 12月2日 20:00 截止$/)
  })

  it('P28 (S12-1), P29b: 全球 is everyone, so it is not printed, and the code never shows, even when the regions\' names '
    + 'could not be read', async () => {
    server({ live: { regions: 'GLOBAL' }, fail: ['/api/dictionaries/urn:jabiz:dict:quizbuks:region'] })
    window.history.replaceState(null, '', '/publications/p3')
    await act(async () => { render(<App />) })
    await waitFor(() => expect(screen.getByTestId('publication-summary-audience')).toHaveTextContent(/^所有学者$/))
    expect(screen.queryByText(/GLOBAL/)).toBeNull()
  })

  it('P28 (S12, ⑦c): the chart, the hardest questions and the language are grey until read, never 0 bars', async () => {
    server({ hold: ['/api/queries/qb.sponsor.analytics.trend', '/api/queries/qb.sponsor.analytics.trend-totals',
      '/api/queries/qb.sponsor.analytics.questions', '/api/queries/qb.sponsor.quiz-version'] })
    window.history.replaceState(null, '', '/publications/p3')
    await act(async () => { render(<App />) })
    expect(await screen.findByTestId('live-days-loading')).toHaveAccessibleName('正在读取')
    expect(screen.getByTestId('live-hardest-loading')).toHaveAccessibleName('正在读取')
    expect(within(screen.getByTestId('live-days')).queryByRole('list')).toBeNull()
    expect(screen.queryByText('答的人还不够多。')).toBeNull()
    // The preview's language is not known before the version is read: no 「（中文）」 guessed.
    expect(screen.getByTestId('start-page-panel-label-loading')).toBeInTheDocument()
    expect(screen.queryByText(/开始答题页（/)).toBeNull()
  })

  it('P28 (S12, ⑦d): when the figures fail, no numbers under them and 「— 人合格」 in the preview', async () => {
    server({ fail: ['/api/queries/qb.sponsor.analytics.overview'] })
    window.history.replaceState(null, '', '/publications/p3')
    await act(async () => { render(<App />) })
    await screen.findByTestId('live-error')
    expect(await screen.findByTestId('live-days-missing')).toHaveTextContent(/^—$/)
    expect(screen.getByTestId('live-hardest-missing')).toHaveTextContent(/^—$/)
    expect(screen.queryByTestId('live-days-loading')).toBeNull()
    expect(screen.queryByText('答的人还不够多。')).toBeNull()
    const time = await screen.findByTestId('start-page-panel-time')
    expect(time).toHaveTextContent(/^还剩 .+ · — 人合格$/)
  })

  it('P28 (S12, ⑦d): a chart that could not be read says so with 「重试」, which reads it again', async () => {
    let fail = true
    server({})
    const mocked = vi.mocked(globalThis.fetch)
    const answer = mocked.getMockImplementation()!
    mocked.mockImplementation(async (input, init) => {
      const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
      if (fail && new URL(request.url, window.location.origin).pathname === '/api/queries/qb.sponsor.analytics.trend') {
        return new Response(JSON.stringify({ title: 'boom' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
      }
      return answer(input, init)
    })
    window.history.replaceState(null, '', '/publications/p3')
    await act(async () => { render(<App />) })
    const error = await screen.findByTestId('live-error')
    expect(screen.getByTestId('live-days-missing')).toBeInTheDocument()
    fail = false
    await userEvent.click(within(error).getByRole('button', { name: '重试' }))
    await waitFor(() => expect(screen.queryByTestId('live-error')).toBeNull())
    expect(within(screen.getByTestId('live-days')).getByRole('list')).toBeInTheDocument()
  })

  it('P28 (⑦d): live figures that could not be read say so with 「重试」', async () => {
    server({ fail: ['/api/queries/qb.sponsor.analytics.overview'] })
    window.history.replaceState(null, '', '/publications/p3')
    await act(async () => { render(<App />) })
    const error = await screen.findByTestId('live-error')
    expect(error).toHaveTextContent('没能读到实况数字。')
    expect(within(error).getByRole('button', { name: '重试' })).toBeInTheDocument()
  })
})
