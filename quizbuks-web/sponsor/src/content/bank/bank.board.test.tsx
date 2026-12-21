import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import '../../messages'

/**
 * Boards QB1, QB2, QB4 and QB6 (canvas MoDRs 1797821444-da09), in Chinese: the editor's questions section as a summary
 * (「1,000 题（上限 1,000）」, 「5 组 · 未分组 20 题」, the groups' counts, what stops the next version, 「管理题目」) and the
 * bank page (back, 「<名称> · 题目」, the head's actions, the filters, 「共 1,000 题」, the groups, the list), its batch bar
 * and its empty state.
 */
function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
const rows = (items: Record<string, unknown>[]) =>
  json(200, { items: items.map((attributes, i) => ({ id: String(i), version: 1, attributes })), offset: 0, limit: 100 })

const TITLE = '云南茶知识千题'
const QUIZ = {
  quizId: 'q1', ownerId: 'u2', title: TITLE, language: 'zh', intro: '一千题。', cover: null, timeLimitSec: 1200,
  status: 'VERSIONED', removed: false, aiGenerated: false, latestVersionNo: 2, versionLabel: 'v2', revision: 7,
  editedAt: '2026-12-02T05:00:00Z', changedSinceVersion: true, questionCount: 1000, materialCount: 0, clonedFrom: null,
  translationLanguages: '', kind: 'QUIZ',
}
const GROUPS = [
  { groupId: 'g1', name: '茶山与产区', seq: 1, questionCount: 240 },
  { groupId: 'g2', name: '品种与树龄', seq: 2, questionCount: 210 },
  { groupId: 'g3', name: '制茶工艺', seq: 3, questionCount: 230 },
  { groupId: 'g4', name: '冲泡与品鉴', seq: 4, questionCount: 180 },
  { groupId: 'g5', name: '茶史与茶俗', seq: 5, questionCount: 120 },
  { groupId: 'UNGROUPED', name: '', seq: 99, questionCount: 20 },
]
function question(no: number) {
  return { questionId: `k${no}`, questionNo: no, stem: `第 ${no} 个问题？`, image: null, points: 5, selection: 'SINGLE',
    difficulty: 'HARD', optionCount: 4, translated: 0, correctCount: 1, optionImages: false, explained: true,
    groupId: 'g3', groupName: '制茶工艺', aiUnconfirmed: no === 3 }
}

function server(over: { empty?: boolean; languages?: string
  processes?: Record<string, { status: number; body: unknown }>
  sent?: (name: string, body: Record<string, unknown>) => Promise<void> | void } = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    const total = over.empty ? 0 : 1000
    const process = /^\/api\/processes\/([A-Z_]+)\/latest$/.exec(path)
    if (process) {
      await over.sent?.(process[1], body)
      const answer = over.processes?.[process[1]] ?? { status: 404, body: {} }
      return json(answer.status, answer.body)
    }
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
          sessionPersistence: 'tab' })
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 'u2', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.content.write'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return rows([{ contactName: 'Sara', company: '云岭茶舍', reviewStatus: 'APPROVED', revision: 1 }])
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbQuiz/entities/q1':
        return json(200, { id: 'q1', version: 1, attributes: { ...QUIZ, questionCount: total,
          translationLanguages: over.languages ?? '' } })
      case '/api/queries/qb.sponsor.quiz-question-summary':
        return json(200, { items: [{ quizId: 'q1', questionCount: total, fullScore: total * 5, singleCount: 640,
          multipleCount: 360, unmarkedCount: over.empty ? 0 : 3, minPoints: 5, maxPoints: 5,
          unexplainedCount: over.empty ? 0 : 12, groupCount: over.empty ? 0 : 5, ungroupedCount: over.empty ? 0 : 20,
          aiUnconfirmedCount: 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.quiz-question-groups':
        return json(200, { items: over.empty ? [{ groupId: 'UNGROUPED', name: '', seq: 99, questionCount: 0 }] : GROUPS,
          offset: 0, limit: 200 })
      case '/api/queries/qb.sponsor.quiz-limits':
        return json(200, { items: [{ maxQuestions: 1000, maxPerAttempt: 100, importBatch: 200, groups: 50 }],
          offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.quiz-questions': {
        const offset = Number(body?.offset ?? 0)
        const limit = Number(body?.limit ?? 50)
        const items = over.empty ? [] : Array.from({ length: Math.min(limit, total - offset) }, (_, i) => question(offset + i + 1))
        return json(200, { items, offset, limit, total })
      }
      case '/api/queries/qb.sponsor.quiz-translations':
        return json(200, { items: [], offset: 0, limit: 1, total: 30 })
      case '/api/queries/qb.sponsor.quiz-versions':
      case '/api/queries/qb.sponsor.quiz-changes':
      case '/api/queries/qb.sponsor.ai-jobs':
      case '/api/queries/qb.sponsor.quiz-group-draws':
        return json(200, { items: [], offset: 0, limit: 100 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbMaterial/query':
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbMaterialImage/query':
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbContentTranslation/query':
        return rows([])
      default:
        return json(404, {})
    }
  })
  const processCalls = (name: string) => posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body)
  return { processCalls }
}

const text = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim()

beforeAll(async () => {
  configureClient({ entry: 'sponsor' })
  await changeLanguage('zh')
})
afterAll(() => changeLanguage('en'))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => vi.restoreAllMocks())

describe('board QB1: the questions section is a summary', () => {
  it('shows the four figures, the groups, what stops the next version and 管理题目', async () => {
    server()
    window.history.replaceState(null, '', '/quizzes/q1?section=questions')
    render(<App />)
    const summary = await screen.findByTestId('bank-summary')
    // Each figure: the number, and under it what it counts.
    const figure = (key: string) => [...within(summary).getByTestId(`bank-summary-figure-${key}`).children].map(text)
    await waitFor(() => expect(figure('count')).toEqual(['1,000', '题（上限 1,000）']))
    expect(figure('groups')).toEqual(['5', '组 · 未分组 20 题'])
    // The line in the board's order and words.
    expect(text(within(summary).getByTestId('questions-summary')))
      .toBe('1,000 题 · 单选 640 / 多选 360 · 每题 5 分 · 3 题没标正确答案 · 12 题没有解析 · 5 组')
    expect(figure('unmarked')).toEqual(['3', '题没标正确答案'])
    expect(figure('unexplained')).toEqual(['12', '题没有解析'])
    await waitFor(() => expect(text(within(summary).getByTestId('bank-summary-groups')))
      .toBe('茶山与产区 240 · 品种与树龄 210 · 制茶工艺 230 · 冲泡与品鉴 180 · 茶史与茶俗 120 · 未分组 20'))
    expect(text(within(summary).getByTestId('bank-summary-blocking'))).toBe('存成新版本之前要先标好 3 题的正确答案。')
    const manage = within(summary).getByTestId('bank-manage')
    expect(manage).toHaveTextContent('管理题目')
    expect(manage).toHaveAttribute('href', expect.stringContaining('/quizzes/q1/questions'))
    // The questions are no longer listed in the editor.
    expect(screen.queryByTestId('bank-list')).toBeNull()
  })
})

describe('board QB2: the question bank page', () => {
  it('draws the head, the filters, the count, the groups and the list', async () => {
    server()
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    const { container } = render(<App />)
    expect(await screen.findByTestId('bank-back')).toHaveTextContent('回到知识问答')
    await waitFor(() => expect(text(screen.getByTestId('bank-title'))).toBe(`${TITLE} · 题目`))
    expect(text(screen.getByTestId('bank-draft-state'))).toBe('草稿 · 已自动保存 · 第 2 版在用')
    expect(screen.getByTestId('bank-export')).toHaveTextContent('导出')
    expect(screen.getByTestId('bank-add')).toHaveTextContent('＋ 加一题')
    for (const filter of ['selection', 'difficulty', 'points', 'unexplained', 'unmarked', 'ai']) {
      expect(screen.getByTestId(`bank-filter-${filter}`)).toBeInTheDocument()
    }
    await waitFor(() => expect(text(screen.getByTestId('bank-count-text'))).toBe('共 1,000 题'))
    const groups = screen.getByTestId('bank-groups')
    await waitFor(() => expect(within(groups).getByTestId('bank-group-g3')).toHaveTextContent('制茶工艺'))
    expect(within(groups).getByTestId('bank-group-new')).toHaveTextContent('＋ 新建分组')
    expect(within(groups).getByTestId('bank-group-UNGROUPED')).toHaveTextContent('未分组')
    const list = screen.getByTestId('bank-list')
    const headers = within(list).getAllByRole('columnheader')
    expect(headers.map((h) => text(h)?.replace(/[↑↓]/g, '')).slice(1)).toEqual(['题号', '题干', '题型', '难度', '分值', '组', '解析'])
    // 「题号 ↑」: sorted by number; the other arrows keep their place unseen.
    expect(headers[1]).toHaveAttribute('aria-sort', 'ascending')
    const first = await within(list).findByTestId('bank-row-1')
    expect(first).toHaveTextContent('第 1 个问题？')
    expect(first).toHaveTextContent('制茶工艺')
    expect(within(list).getByTestId('bank-row-3')).toHaveTextContent('AI 出的 · 未确认')
    await expectAccessible(container)
  })

  it('QB4: checking rows turns the count line into the batch bar in the same place', async () => {
    server()
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await userEvent.click(await screen.findByTestId('bank-check-1'))
    await userEvent.click(screen.getByTestId('bank-check-2'))
    const batch = await screen.findByTestId('bank-batch')
    expect(within(batch).getByTestId('bank-batch-count')).toHaveTextContent('已选 2 题')
    // A dark band; the chosen rows tinted; the head's box half-chosen (「—」).
    expect(batch).toHaveClass('bg-qb-desk-bar', 'text-qb-desk-bar-foreground')
    expect(screen.getByTestId('bank-row-1')).toHaveClass('bg-qb-desk-choice/50')
    expect(screen.getByTestId('bank-check-page')).toHaveAttribute('data-state', 'indeterminate')
    for (const action of ['move', 'difficulty', 'points', 'delete', 'clear']) {
      expect(within(batch).getByTestId(`bank-batch-${action}`)).toBeInTheDocument()
    }
    // QB4b: the confirmation has no ✕ (取消 and Esc close it) and asks before deleting.
    await userEvent.click(within(batch).getByTestId('bank-batch-delete'))
    const dialog = await screen.findByTestId('bank-delete-dialog')
    expect(within(dialog).getByRole('heading')).toHaveTextContent('删除 2 题？')
    expect(within(dialog).queryByRole('button', { name: /close|关闭/i })).toBeNull()
    expect(within(dialog).getByTestId('bank-delete-confirm')).toHaveTextContent('删除 2 题')
    await userEvent.click(within(dialog).getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByTestId('bank-delete-dialog')).toBeNull())
    await userEvent.click(within(batch).getByTestId('bank-batch-clear'))
    expect(await screen.findByTestId('bank-count')).toBeInTheDocument()
  })
})

describe('board QB2: the AI, the import and the translation go by group', () => {
  const FILE = {
    format: 'quizbuks.quiz', formatVersion: 3, exportedAt: '2026-11-08T00:00:00Z',
    quiz: { kind: 'QUIZ', title: 'Beans', intro: null, timeLimitSec: null, cover: null, language: 'zh' },
    materials: [],
    questions: [1, 2].map((n) => ({ stem: `Q${n}`, image: null, points: 5, selection: null,
      options: [{ text: 'A', image: null, correct: true }, { text: 'B', image: null, correct: false }] })),
    files: {},
    translations: {},
  }
  const IMPORT = {
    QB_QUIZ_IMPORT_CHECK: { status: 200, body: { output: { formatVersion: 3, currentVersion: 3, readers: [3],
      kind: 'QUIZ', title: 'Beans', questions: 2, materials: 0, files: [], language: 'zh', languages: [] } } },
    QB_QUIZ_IMPORT_QUESTIONS: { status: 200, body: { output: { quizId: 'q1', importId: 'i1', questions: 2,
      revision: 8, skippedLanguages: [] } } },
  }
  const importFile = async () => {
    await waitFor(() => expect(screen.getByTestId('bank-import')).toBeEnabled())
    await userEvent.upload(screen.getByTestId('bank-import-file'), new File([JSON.stringify(FILE)], 'beans.json',
      { type: 'application/json' }))
    return screen.findByTestId('bank-import-dialog')
  }

  it('imports into the group chosen on the left (「放进哪个组」)', async () => {
    const { processCalls } = server({ processes: IMPORT })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await userEvent.click(within(await screen.findByTestId('bank-group-g3')).getAllByRole('button')[0])
    const dialog = await importFile()
    expect(within(dialog).getByText('放进哪个组')).toBeInTheDocument()
    expect(within(dialog).getByTestId('bank-import-group')).toHaveTextContent('制茶工艺')
    await userEvent.click(within(dialog).getByTestId('bank-import-confirm'))
    await waitFor(() => expect(processCalls('QB_QUIZ_IMPORT_QUESTIONS')).toHaveLength(1))
    expect(processCalls('QB_QUIZ_IMPORT_QUESTIONS')[0]).toMatchObject({ quizId: 'q1', groupId: 'g3' })
  })

  it('imports into no group (no groupId) when 「未分组」 is chosen', async () => {
    const { processCalls } = server({ processes: IMPORT })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await screen.findByTestId('bank-group-g3')
    const dialog = await importFile()
    expect(within(dialog).getByTestId('bank-import-group')).toHaveTextContent('未分组')
    await userEvent.click(within(dialog).getByTestId('bank-import-confirm'))
    await waitFor(() => expect(processCalls('QB_QUIZ_IMPORT_QUESTIONS')).toHaveLength(1))
    expect(processCalls('QB_QUIZ_IMPORT_QUESTIONS')[0]).not.toHaveProperty('groupId')
  })

  it('「翻译」 offers the group chosen on the left and opens S9t with it', async () => {
    server({ languages: 'en' })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await userEvent.click(within(await screen.findByTestId('bank-group-g3')).getAllByRole('button')[0])
    await userEvent.click(screen.getByTestId('bank-translate'))
    const dialog = await screen.findByTestId('bank-translate-dialog')
    expect(within(dialog).getByText('组')).toBeInTheDocument()
    expect(within(dialog).getByTestId('bank-translate-group')).toHaveTextContent('制茶工艺')
    await userEvent.click(within(dialog).getByTestId('bank-translate-go'))
    await waitFor(() => expect(window.location.search).toContain('group=g3'))
    expect(window.location.search).toContain('language=en')
  })
})

describe('board QB6: an empty bank', () => {
  it('says there are no questions yet and offers the three ways to add them', async () => {
    server({ empty: true })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    const empty = await screen.findByTestId('bank-empty')
    expect(text(empty.querySelector('p'))).toBe(
      '一题一题加，或者从文件导入，也可以让 AI 根据资料出题。一个知识问答至多 1,000 题。')
    expect(within(empty).getByTestId('bank-empty-add')).toBeInTheDocument()
    expect(within(empty).getByTestId('bank-empty-import')).toBeInTheDocument()
    expect(within(empty).getByTestId('bank-empty-ai')).toBeInTheDocument()
  })
})

describe('board QB3: the panel saves one change at a time', () => {
  it('a change made just as a waiting save goes out waits for it (one save at a time, each from the last revision)', async () => {
    let saves = 0
    let releaseFirst = () => {}
    const first = new Promise<void>((resolve) => { releaseFirst = resolve })
    const removeNow = () =>
      fireEvent.click(within(screen.getByTestId('bank-panel')).getAllByTestId('bank-panel-option-remove').at(-1)!)
    const { processCalls } = server({
      empty: true,
      processes: { QB_QUESTION_SAVE: { status: 200, body: { output: { quizId: 'q1', itemId: 'n1',
        partIds: ['o1', 'o2', 'o3', 'o4'], revision: 8, editedAt: '2026-12-02T05:01:00Z' } } } },
      sent: async (name) => {
        if (name !== 'QB_QUESTION_SAVE') return
        saves++
        if (saves === 1) await first
        // The waiting save has just gone out, before the page draws again: another option is removed this moment.
        if (saves === 2) removeNow()
      },
    })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('bank-add')).toBeEnabled())
    await userEvent.click(screen.getByTestId('bank-add'))
    const panel = await screen.findByTestId('bank-panel')
    const stem = within(panel).getByTestId('bank-panel-stem')
    fireEvent.change(stem, { target: { value: '哪一种是茶？' } })
    fireEvent.blur(stem)
    await waitFor(() => expect(saves).toBe(1))
    removeNow()
    releaseFirst()
    await waitFor(() => expect(processCalls('QB_QUESTION_SAVE')).toHaveLength(3))
    await new Promise((resolve) => setTimeout(resolve, 50))
    const calls = processCalls('QB_QUESTION_SAVE')
    expect(calls).toHaveLength(3)
    // Never two at once from the same revision: each after the one before was answered.
    expect(calls.map((c) => c.baseRevision)).toEqual([7, 8, 8])
    expect(calls.map((c) => (c.options as unknown[]).length)).toEqual([4, 3, 2])
  })
})
