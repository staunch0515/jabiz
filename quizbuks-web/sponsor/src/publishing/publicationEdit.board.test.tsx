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
 * Q119p: the draft's page as board S11 draws it (canvas MoDRs v30), in Chinese: 「草稿 · 已自动保存」 and 「提交审核」 in the
 * head (no save, preview, copy, export or delete), the marks and 「还差 3 项才能提交：时间、奖励、英文的名称」 from the check
 * when it opens, the closed sections' lines, and 谁能看、谁能答's rows, 「剩 N」, the count by itself and the note naming the
 * item and the Sponsor.
 */
function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
const rows = (items: Record<string, unknown>[]) =>
  json(200, { items: items.map((attributes, i) => ({ id: String(i), version: 1, attributes })), offset: 0, limit: 100 })

const DRAFT = {
  publicationId: 'p4', publisherKind: 'SPONSOR', publisherId: 'u2', quizId: 'q1', versionId: 'v3', versionLabel: 'v1.2',
  name: '遮阴树与生物多样性 · 第 4 期', regions: 'JP,CN', startAt: null, endAt: null, timeLimitSec: 300, passScore: 40,
  budgetCap: null, maxWinners: null, fullScore: 50, maxReward: null, maxSpend: null, tierCount: 0, status: 'DRAFT',
  rejectReason: null, rejectCode: null, revision: 3, editedAt: '2026-12-02T04:52:00Z', languages: 'zh,ja,en',
  translations: JSON.stringify({ ja: { name: { text: '遮光樹と生物多様性' } } }), treeId: 'tea', treeNodeId: 'shade',
}
const CUPS = { itemId: 'i1', criterionKey: 'c-cups', answerKind: 'NUMBER', name: JSON.stringify({ zh: '每周喝几次茶' }),
  question: JSON.stringify({ zh: '你平时一周大概喝几次茶？' }),
  unit: JSON.stringify({ zh: '次' }), options: '[]', minValue: 0, maxValue: 50, breaks: null, status: 'ACTIVE',
  sortOrder: 10, revision: 1, figures: null, countedAt: null, usedBy: null }
const CHECK = { publicationId: 'p4', status: 'DRAFT', revision: 3, editedAt: DRAFT.editedAt, fullScore: 50, maxReward: null,
  maxSpend: null, tierIds: [], problems: ['startAt', 'endAt', 'tiers', 'translations.en.name']
    .map((field) => ({ field, code: 'QB_X', message: 'x', params: null })) }

/** S-5: the draft, its conditions and the check's problems, for the case 「没有条件就是所有学者」. */
interface Over { draft?: Record<string, unknown>; criteria?: Record<string, unknown>[]; problems?: string[]
  /** P28: paths whose answer never comes (to see the page while they load), and paths that fail. */
  hold?: string[]; fail?: string[]
  /** The quiz version's languages (`zh,ja,en` unless given). */
  versionLanguages?: string }

function server(over: Over = {}) {
  const draft = { ...DRAFT, ...over.draft }
  const check = over.problems ? { ...CHECK, problems: over.problems.map((field) => ({ field, code: 'QB_X', message: 'x',
    params: null })) } : CHECK
  const posted: { path: string; body: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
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
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbPublication/entities/p4':
        return json(200, { id: 'p4', version: 1, attributes: draft })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbRewardTier/query':
        return rows([])
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbPublicationCriterion/query':
        return rows(over.criteria ?? [
          { publicationId: 'p4', criterionKey: 'age', minValue: 20, maxValue: 45 },
          { publicationId: 'p4', criterionKey: 'interest', valueCode: 'TEA' },
          { publicationId: 'p4', criterionKey: 'interest', valueCode: 'TRAVEL' },
          { publicationId: 'p4', criterionKey: 'c-cups', minValue: 3, maxValue: 50 },
        ])
      case '/api/queries/qb.sponsor.criteria':
        return json(200, { items: [CUPS], offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.reward-methods':
        return json(200, { items: [{ methods: 'PLATFORM,OFFLINE_REDEEM', own: true, maxRewardPerAttempt: null,
          entryFeeEnabled: false }], offset: 0, limit: 1 })
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:region':
        return json(200, [{ code: 'JP', label: '日本' }, { code: 'CN', label: '中国' }])
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:reward-method':
        return json(200, [{ code: 'PLATFORM', label: '平台支付 Kudos' }, { code: 'OFFLINE_REDEEM', label: '发起方线下兑付' }])
      case '/api/queries/qb.sponsor.quiz-versions':
        return json(200, { items: [{ versionId: 'v3', versionNo: 3, label: 'v1.2', title: '一片叶子背后的山',
          questionCount: 10, fullScore: 50, versionedAt: '2026-11-20T00:00:00Z', contentHash: 'h', languages: over.versionLanguages ?? 'zh,ja,en',
          language: 'zh' }], offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.quizzes':
        return json(200, { items: [{ quizId: 'q1', title: '一片叶子背后的山', versionLabel: 'v1.2', latestVersionNo: 3,
          status: 'VERSIONED' }], offset: 0, limit: 20, total: 1 })
      case '/api/queries/qb.sponsor.tree-bindable-nodes':
        return json(200, { items: [{ treeId: 'tea', ownerKind: 'SPONSOR', subjectKind: 'TAKER',
          treeName: JSON.stringify({ zh: '茶山' }), nodeId: 'shade', name: JSON.stringify({ zh: '遮阴树与生物多样性' }) }],
        offset: 0, limit: 500 })
      case '/api/queries/qb.sponsor.publications':
        return json(200, { items: [{ publicationId: 'p4', name: DRAFT.name, status: 'DRAFT', waiting: 23,
          treeName: JSON.stringify({ zh: '茶山' }), nodeName: JSON.stringify({ zh: '遮阴树与生物多样性' }) }], offset: 0,
        limit: 1, total: 1 })
      case '/api/processes/QB_PUBLICATION_CHECK/latest':
        return json(200, { output: check })
      case '/api/processes/QB_AUDIENCE_FEE_QUOTE/latest':
        return json(200, { output: { quote: { enabled: false, owner: 'direct', days: 0, items: [], subtotal: 0,
          minimumFee: 0, fee: 0 }, rules: [
          // Headquarters' order as board S11's catalog.
          { ruleKey: 'city', enabled: true, billable: true, sortOrder: 10, dailyPrice: 0 },
          { ruleKey: 'age', enabled: true, billable: true, sortOrder: 20, dailyPrice: 0 },
          { ruleKey: 'gender', enabled: true, billable: true, sortOrder: 30, dailyPrice: 0 },
          { ruleKey: 'language', enabled: true, billable: true, sortOrder: 40, dailyPrice: 0 },
          { ruleKey: 'occupation', enabled: true, billable: true, sortOrder: 50, dailyPrice: 0 },
          { ruleKey: 'interest', enabled: true, billable: true, sortOrder: 60, dailyPrice: 0 },
          { ruleKey: 'tenure', enabled: true, billable: true, sortOrder: 70, dailyPrice: 0 },
          { ruleKey: 'passes', enabled: true, billable: true, sortOrder: 80, dailyPrice: 0 },
          { ruleKey: 'platformAchievement', enabled: true, billable: true, sortOrder: 85, dailyPrice: 0 },
          { ruleKey: 'custom', enabled: true, billable: true, sortOrder: 90, dailyPrice: 0 }] } })
      case '/api/processes/QB_AUDIENCE_COUNT/latest':
        return json(200, { output: { count: 640, fewerThan: null, reached: { key: 'regions', count: 9600, fewerThan: null },
          steps: [{ key: 'age', count: 5100, fewerThan: null }, { key: 'interest', count: 1830, fewerThan: null },
            { key: 'c-cups', count: 640, fewerThan: null }] } })
      case '/api/processes/QB_PUBLICATION_SAVE/latest':
        return json(200, { output: { ...check, revision: 4 } })
      default:
        return path.startsWith('/api/queries/') ? json(200, { items: [], offset: 0, limit: 100, total: 0 })
          : path.startsWith('/api/dictionaries/') ? json(200, []) : json(404, {})
    }
  })
  return { processCalls: (name: string) => posted.filter((p) => p.path === `/api/processes/${name}/latest`) }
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

describe('board S11 编辑发布（草稿）', () => {
  it('heads the draft with 「草稿 · 已自动保存」 and 「提交审核」, and marks it from the check when it opens', async () => {
    const { processCalls } = server()
    window.history.replaceState(null, '', '/publications/p4?section=audience')
    await act(async () => { render(<App />) })
    expect(await screen.findByTestId('publication-title')).toHaveTextContent('遮阴树与生物多样性 · 第 4 期')
    expect(await screen.findByTestId('publication-saved-at')).toHaveTextContent('草稿 · 已自动保存')
    expect(screen.getByTestId('publication-submit')).toHaveTextContent('提交审核')
    // Not in the head any more (they are in the list's 「···」): no save, preview, copy, export, delete or 修改于.
    for (const gone of ['publication-save', 'publication-next', 'preview-button', 'publication-copy',
      'publication-export', 'publication-delete']) expect(screen.queryByTestId(gone)).toBeNull()
    expect(screen.queryByText(/修改于/)).toBeNull()

    // The check's marks: ✓ / ! as the board, and nothing on 分享与推广, 费用, 检查并提交.
    const outline = screen.getByTestId('editor-outline')
    await waitFor(() => expect(within(screen.getByTestId('outline-time')).getByRole('img')).toHaveAccessibleName('要你处理'))
    expect(within(screen.getByTestId('outline-quiz')).getByRole('img')).toHaveAccessibleName('已完成')
    expect(within(screen.getByTestId('outline-name')).getByRole('img')).toHaveAccessibleName('要你处理')
    expect(within(screen.getByTestId('outline-gain')).getByRole('img')).toHaveAccessibleName('已完成')
    for (const key of ['share', 'fees', 'check']) expect(within(screen.getByTestId(`outline-${key}`)).queryByRole('img')).toBeNull()
    expect(within(outline.parentElement!).getByTestId('publication-todo'))
      .toHaveTextContent('还差 3 项才能提交：时间、奖励、英文的名称')
    expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(0)
    // The status a pill by the title; the marks only in the outline: none on the cards, and the open section is its
    // heading alone (no mark, no 「收起」); 检查并提交 is an entry of the outline, not a card.
    expect(screen.getByRole('heading', { level: 1 })).toContainElement(screen.getByTestId('publication-saved-at'))
    for (const key of ['quiz', 'name', 'time', 'reward', 'gain', 'share', 'fees']) {
      expect(within(screen.getByTestId(`tab-${key}`)).queryByRole('img')).toBeNull()
    }
    const open = screen.getByTestId('editor-section-audience')
    expect(within(open).getByRole('heading', { level: 2 })).toHaveTextContent(/^谁能看、谁能答$/)
    expect(within(open).queryByText('收起')).toBeNull()
    expect(screen.queryByTestId('editor-section-check')).toBeNull()
    expect(screen.getAllByTestId(/^editor-section-/).map((card) => card.dataset.testid?.slice(15)))
      .toEqual(['quiz', 'name', 'time', 'reward', 'gain', 'audience', 'share', 'fees'])

    // The closed sections' lines, the ones not done orange.
    expect(screen.getByTestId('publication-summary-quiz'))
      .toHaveTextContent('「一片叶子背后的山」第 3 版 · 10 题、每题 5 分 · 40 分合格（满分 50）')
    expect(screen.getByTestId('publication-summary-name')).toHaveTextContent(/^中文、日文已写；英文的名称还没写$/)
    expect(screen.getByTestId('publication-summary-name')).toHaveClass('text-warning')
    expect(screen.getByTestId('publication-summary-time')).toHaveTextContent(/^还没设：开始和截止$/)
    expect(screen.getByTestId('publication-summary-reward')).toHaveTextContent(/^还没设：奖励方式、分数档位、份数$/)
    await waitFor(() => expect(screen.getByTestId('publication-summary-gain'))
      .toHaveTextContent(/^点亮「茶山」的「遮阴树与生物多样性」（23 人在等）；奖励在上一节$/))
    expect(screen.getByTestId('publication-summary-share')).toHaveTextContent(/^不开分享奖励 · 不用共享视频$/)
    expect(screen.getByTestId('publication-summary-fees'))
      .toHaveTextContent('按条件计费的项目 3 个（年龄、兴趣、每周喝几次茶），提交时算出金额；平台还没开始收')
  })

  it('switches the content language in the head: 「中文 · 主」「日本語」「English · 差 1 处」, each with its texts', async () => {
    server()
    window.history.replaceState(null, '', '/publications/p4?section=audience')
    await act(async () => { render(<App />) })
    const head = await screen.findByTestId('publication-head-actions')
    const group = await within(head).findByRole('group', { name: '内容语言' }, { timeout: 5000 })
    await waitFor(() => expect(within(group).getAllByRole('button').map((b) => b.textContent))
      .toEqual(['中文 · 主', '日本語', 'English · 差 1 处']))
    // The head as the board: the languages before 「提交审核」.
    expect(group.compareDocumentPosition(within(head).getByTestId('publication-submit')))
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(screen.getByTestId('editor-language-zh')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('editor-language-en')).toHaveClass('text-warning')
    expect(screen.getByTestId('editor-language-ja')).not.toHaveClass('text-warning')

    // Another language opens 名称与封面 with that language's texts only, the base's beside them.
    await userEvent.click(screen.getByTestId('editor-language-ja'))
    expect(screen.getByTestId('editor-language-ja')).toHaveAttribute('aria-pressed', 'true')
    const name = await screen.findByTestId('editor-section-name')
    expect(within(name).getByTestId('publication-text-ja-name')).toHaveValue('遮光樹と生物多様性')
    expect(within(name).queryByTestId('publication-texts-en')).toBeNull()
    expect(within(name).queryByTestId('publication-language-zh')).toBeNull()

    await userEvent.click(screen.getByTestId('editor-language-en'))
    expect(within(name).getByTestId('publication-text-en-name')).toHaveValue('')
    expect(within(name).queryByTestId('publication-texts-ja')).toBeNull()

    // Back to the base: the languages offered and the main one, no texts of another language.
    await userEvent.click(screen.getByTestId('editor-language-zh'))
    expect(within(name).getByTestId('publication-language-zh')).toBeInTheDocument()
    expect(within(name).queryByTestId('publication-texts-en')).toBeNull()
    await expectAccessible()
  })

  it('counts 谁能看、谁能答 without a condition as done: 「所有学者」, ✓, not in 「还差」 (S-5)', async () => {
    // The server's check names no regions any more (PublicationReadiness): no condition is every Taker.
    server({ draft: { regions: null, passScore: null }, criteria: [], problems: ['passScore', 'startAt', 'endAt', 'tiers'] })
    window.history.replaceState(null, '', '/publications/p4?section=audience')
    await act(async () => { render(<App />) })
    await waitFor(() => expect(within(screen.getByTestId('outline-time')).getByRole('img')).toHaveAccessibleName('要你处理'))
    expect(within(screen.getByTestId('outline-audience')).getByRole('img')).toHaveAccessibleName('已完成')
    expect(screen.getByTestId('publication-todo')).toHaveTextContent('还差 3 项才能提交：合格分、时间、奖励')
    expect(screen.getByTestId('publication-todo')).not.toHaveTextContent('受众')
  })

  it('names the languages in the check and under it, for a publication in Chinese only (需求方 2026-12-15, S11c 另一种)', async () => {
    // The quiz has Japanese and English, the publication ticks neither: (b), tick them in 「名称与封面」.
    server({ draft: { languages: 'zh', translations: null, startAt: '2026-12-12T01:00:00Z', endAt: '2026-12-19T11:00:00Z' },
      problems: [] })
    window.history.replaceState(null, '', '/publications/p4?section=check')
    await act(async () => { render(<App />) })
    const row = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-testid="check-recap-row"][data-section="audience"]')
      expect(found).not.toBeNull()
      return found!
    })
    await waitFor(() => expect(within(row).getByTestId('check-recap-row-text')).toHaveTextContent(/ · 用中文的学者$/))
    expect(within(row).getByTestId('check-recap-row-text')).toHaveTextContent(/^按条件 4 条：居住在日本或中国 · /)
    expect(within(row).getByTestId('check-recap-row-note'))
      .toHaveTextContent(/^用日文、英文的学者看不到：在「名称与封面」里勾上日文、英文就能看到。$/)
    expect(screen.getByTestId('publication-summary-audience')).toHaveTextContent(/ · 用中文的学者$/)
  })

  it('sends to 「名称与封面」 when the quiz has English and the publication does not tick it (case b, S11 1797268822-27f7)', async () => {
    server({ draft: { languages: 'zh,ja' }, problems: ['startAt', 'endAt', 'tiers'] })
    window.history.replaceState(null, '', '/publications/p4?section=audience')
    await act(async () => { render(<App />) })
    const section = await screen.findByTestId('editor-section-audience')
    await waitFor(() => expect(within(section).getByTestId('audience-count')).toHaveTextContent('现在满足条件、用中文或日文的学者约 640 人'))
    expect(within(section).getByTestId('audience-languages-unseen'))
      .toHaveTextContent(/^用英文的学者看不到：在「名称与封面」里勾上英文就能看到。$/)
  })

  it('sends to the quiz when its version is in Chinese only: no switch at the top (case a)', async () => {
    server({ draft: { languages: 'zh', translations: null }, versionLanguages: 'zh' })
    window.history.replaceState(null, '', '/publications/p4?section=audience')
    await act(async () => { render(<App />) })
    const section = await screen.findByTestId('editor-section-audience')
    await waitFor(() => expect(within(section).getByTestId('audience-count')).toHaveTextContent('现在满足条件、用中文的学者'))
    await waitFor(() => expect(within(section).getByTestId('audience-languages-unseen')).toHaveTextContent(
      /^用日文、英文的学者看不到：所用的知识问答还没有这两种语言。先在知识问答里加上（知识问答编辑器顶上切到日本語、English），再在「知识问答」一节换成新的版本，就能看到。$/))
    // The place it would otherwise send to is indeed not there.
    expect(screen.queryByRole('button', { name: /English/ })).toBeNull()
  })

  it('shows the start page Learners will see beside the sections, with what is still unset (S-5)', async () => {
    server()
    window.history.replaceState(null, '', '/publications/p4?section=audience')
    await act(async () => { render(<App />) })
    const aside = await screen.findByTestId('publication-draft-aside')
    const panel = within(aside).getByTestId('start-page-panel')
    expect(within(panel).getByTestId('start-page-panel-label')).toHaveTextContent(/^学者看到的开始答题页/)
    expect(within(panel).getByTestId('start-page-panel-name')).toHaveTextContent('遮阴树与生物多样性 · 第 4 期')
    expect(within(panel).getByTestId('start-page-panel-time')).toHaveTextContent(/^时间还没设$/)
    expect(within(panel).getByTestId('start-page-panel-time')).toHaveClass('text-warning')
    expect(within(panel).getByTestId('start-page-panel-prize')).toHaveTextContent(/^奖励还没设$/)
    expect(within(panel).getByTestId('start-page-panel-prize')).toHaveClass('text-warning')
    expect(within(panel).getByText('开始挑战')).toBeInTheDocument()
    expect(within(aside).getByTestId('start-page-panel-note')).toHaveTextContent(/^对应学者端 ② 开始答题页$/)
  })

  it('draws 谁能看、谁能答 as the board: the pills, 「满足以下全部」, the rows with 「剩 N」, the count and the note', async () => {
    server()
    window.history.replaceState(null, '', '/publications/p4?section=audience')
    await act(async () => { render(<App />) })
    const section = await screen.findByTestId('editor-section-audience')
    // 需求方 2026-12-15 (S11 of 1797262083-2dc2): the hint names the publication's languages.
    // S0i (PubEdit): the hint is behind the ⓘ after 「谁能看、谁能答」.
    expect(section).not.toHaveTextContent('满足下面全部条件')
    expect(tipText('section-audience-tip', section)).toBe('满足下面全部条件、并且用这个发布所提供的语言的学者，首页上才看得到这个发布，也才能答。没有条件就是用这些语言的所有学者。')
    expect(within(section).getByTestId('publication-audience-PUBLIC')).toHaveTextContent('按条件')
    expect(within(section).getByTestId('publication-audience-INVITED')).toHaveTextContent('只给我邀请的人')
    const list = await within(section).findByRole('list', { name: '满足以下全部' })
    await waitFor(() => expect(within(list).getByTestId('audience-c-cups-left')).toHaveTextContent('剩 约 640'))
    const items = within(list).getAllByRole('listitem')
    // What a row shows (the comparison's hidden native select left out).
    const shown = (item: HTMLElement) => {
      const copy = item.cloneNode(true) as HTMLElement
      copy.querySelectorAll('select').forEach((select) => select.remove())
      return copy.textContent
    }
    expect(items.map(shown)).toEqual([
      // IP-REGION: the line under the regions is not on the board; it says the address must be there too.
      '居住的国家或地区学者资料是其中之一日本中国剩 9,600'
        + '学者资料里的国家和上网地址（IP）都在这些地区，才能开始答题和打开电子奖品。用 VPN 的人仍可能绕过。',
      '年龄学者资料在之间20 – 45 岁剩 5,100',
      '兴趣学者资料包含任一茶旅行剩 1,830',
      '每周喝几次茶自定义项目至少3 次剩 约 640',
    ])
    // 需求方 2026-12-15 (S11): English's name is not written, so only Chinese and Japanese Takers see it, and the grey
    // line under the panel says so: words only, no link or button.
    await waitFor(() => expect(within(section).getByTestId('audience-count')).toHaveTextContent('现在满足条件、用中文或日文的学者约 640 人'))
    const unseen = within(section).getByTestId('audience-languages-unseen')
    expect(unseen).toHaveTextContent(/^用英文的学者看不到：加上英文的版本就能看到（在顶上切到 English 写）。$/)
    expect(unseen.querySelector('a, button')).toBeNull()
    expect(within(section).getByTestId('audience-count-panel').compareDocumentPosition(unseen) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(section).queryByRole('button', { name: /统计/ })).toBeNull()
    expect(within(section).getByTestId('audience-prompt-note')).toHaveTextContent(
      '没回答「每周喝几次茶」的学者看不到这个发布；他们在首页会看到"回答云岭茶舍的 1 个问题，就能看到更多"。')
    // The comparisons are not drawn disabled, whatever their choices.
    for (const select of within(list).getAllByRole('combobox')) expect(select).toBeEnabled()
    // The count first, in the pale panel, the note beside it.
    const panel = within(section).getByTestId('audience-count-panel')
    // S11q: the count is the panel's first block, in a cell shared with the link-only words (same height in both).
    expect(panel.firstElementChild).toBe(within(panel).getByTestId('placement-count'))
    expect(within(panel).getByTestId('placement-count').firstElementChild)
      .toContainElement(within(panel).getByTestId('audience-count'))
    expect(within(panel).getByTestId('audience-count-result')).toHaveTextContent('约 640 人')
    expect(panel).toContainElement(within(section).getByTestId('audience-prompt-note'))
    // 「＋ 加条件」, always open under the conditions: 「找条件项目」 beside it, then every item in its group's column,
    // those in use too.
    const add = within(section).getByTestId('audience-add')
    expect(list.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(add).toHaveTextContent(/^＋ 加条件/)
    expect(within(add).getByTestId('audience-find')).toHaveAttribute('placeholder', '找条件项目')
    const profile = within(add).getByRole('group', { name: '学者资料' })
    // In headquarters' order of the rules (here the board's): the board's three groups (P30: 在我这里 too).
    expect(within(profile).getAllByRole('button').map((b) => b.textContent))
      .toEqual(['居住的国家或地区', '城市', '邮编', '年龄', '性别', '使用的语言', '职业', '兴趣'])
    expect(within(add).getAllByRole('group').map((group) => group.getAttribute('aria-label')))
      .toEqual(['学者资料', '在我这里', '在好好学习吧', '自定义项目'])
    // P30: 在我这里's five, as the board's catalog names them (the tier graph's name follows once read: audienceHere.test).
    expect(within(within(add).getByRole('group', { name: '在我这里' })).getAllByRole('button').map((b) => b.textContent))
      .toEqual(['答过某个知识问答', '合格过某个知识问答', '在这里答完几次', expect.stringMatching(/^是我的哪一层/), '有我的某个成就'])
    expect(within(within(add).getByRole('group', { name: '在好好学习吧' })).getAllByRole('button').map((b) => b.textContent))
      .toEqual(['成为学者多久', '一共合格几次', '有平台的某个成就', '某个主题的近期水平'])
    expect(within(add).getByTestId('audience-add-custom')).toHaveTextContent('每周喝几次茶新建一个项目')
    // Q119r: searching hides the groups (and headings) with nothing found; none found says so.
    await userEvent.type(within(add).getByTestId('audience-find'), '合格')
    // P30: 「合格过某个知识问答」 (在我这里) and 「一共合格几次」 (在好好学习吧).
    expect(within(add).getAllByRole('group').map((group) => group.getAttribute('aria-label')))
      .toEqual(['在我这里', '在好好学习吧'])
    expect(within(add).queryByTestId('audience-new-item')).toBeNull()
    await userEvent.clear(within(add).getByTestId('audience-find'))
    await userEvent.type(within(add).getByTestId('audience-find'), '茶')
    expect(within(add).getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual(['自定义项目'])
    await userEvent.type(within(add).getByTestId('audience-find'), '没有这个')
    expect(within(add).queryAllByRole('group')).toHaveLength(0)
    expect(add).toHaveTextContent('没有找到条件项目')
    await userEvent.clear(within(add).getByTestId('audience-find'))
    await expectAccessible()
  })

  it('saves by itself after a change, and 「提交审核」 with something still to do opens the check', async () => {
    const { processCalls } = server()
    window.history.replaceState(null, '', '/publications/p4?section=time')
    await act(async () => { render(<App />) })
    await userEvent.type(await screen.findByTestId('publication-time-limit'), '0')
    await waitFor(() => expect(processCalls('QB_PUBLICATION_SAVE')).toHaveLength(1), { timeout: 4000 })
    await waitFor(() => expect(screen.getByTestId('publication-saved-at')).toHaveTextContent('草稿 · 已自动保存'))
    await userEvent.click(screen.getByTestId('publication-submit'))
    expect(screen.getByTestId('publication-wizard')).toHaveAttribute('data-section', 'check')
    expect(processCalls('QB_PUBLICATION_SUBMIT')).toHaveLength(0)
  })

  it('P28 (S11-4, ⑦c): shows grey bars for the closed sections until their data is in, never a guess', async () => {
    server({ hold: ['/api/processes/QB_PUBLICATION_CHECK/latest', '/api/queries/qb.sponsor.quiz-versions',
      '/api/queries/qb.sponsor.tree-bindable-nodes', '/api/datasets/urn:jabiz:dataset:sponsor:QbPublicationCriterion/query',
      '/api/dictionaries/urn:jabiz:dict:quizbuks:region', '/api/processes/QB_AUDIENCE_FEE_QUOTE/latest',
      '/api/queries/qb.sponsor.quiz-version'] })
    window.history.replaceState(null, '', '/publications/p4?section=share')
    await act(async () => { render(<App />) })
    expect(await screen.findByTestId('publication-title')).toHaveTextContent('遮阴树与生物多样性 · 第 4 期')
    for (const key of ['quiz', 'name', 'gain', 'audience', 'fees']) {
      expect(await screen.findByTestId(`publication-summary-${key}-loading`)).toHaveAccessibleName('正在读取')
      expect(screen.queryByTestId(`publication-summary-${key}`)).toBeNull()
    }
    // The preview's caption names no language before the version is read (it is not the interface's).
    expect(screen.getByTestId('start-page-panel-label-loading')).toHaveAccessibleName('正在读取')
    expect(screen.queryByText(/开始答题页（/)).toBeNull()
    for (const wrong of ['还没选知识问答', '所有学者', '不点亮技能点，只有上一节的奖励']) {
      expect(screen.queryByText(wrong, { exact: false })).toBeNull()
    }
    // What the draft itself says is shown at once.
    expect(screen.getByTestId('publication-summary-time')).toHaveTextContent(/^还没设：开始和截止$/)
    expect(screen.getByTestId('publication-summary-reward')).toHaveTextContent(/^还没设：/)
  })

  it('P28 (⑦d): says the fees could not be read instead of an empty line', async () => {
    server({ fail: ['/api/processes/QB_AUDIENCE_FEE_QUOTE/latest'] })
    window.history.replaceState(null, '', '/publications/p4?section=share')
    await act(async () => { render(<App />) })
    expect(await screen.findByTestId('publication-summary-fees')).toHaveTextContent(/^没能读到费用$/)
  })

  it('P28 (S11-4, S12-4): the 名称与封面 line lists the languages after the series, never the name', async () => {
    server({ draft: { series: '一叶一山', issueNo: 4 } })
    window.history.replaceState(null, '', '/publications/p4')
    await act(async () => { render(<App />) })
    await waitFor(() => expect(screen.getByTestId('publication-summary-name'))
      .toHaveTextContent(/^系列「一叶一山」第 4 期 · 中文、日文已写；英文的名称还没写$/))
  })

  it('P28 (S12-4): a draft of its version\'s language only says that language is written, not its name', async () => {
    server({ draft: { languages: '', translations: null }, problems: ['startAt'] })
    window.history.replaceState(null, '', '/publications/p4')
    await act(async () => { render(<App />) })
    await waitFor(() => expect(screen.getByTestId('publication-summary-name')).toHaveTextContent(/^中文已写$/))
  })
})
