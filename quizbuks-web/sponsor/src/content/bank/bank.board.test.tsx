import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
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

function server(over: { empty?: boolean } = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    const total = over.empty ? 0 : 1000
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
        return json(200, { id: 'q1', version: 1, attributes: { ...QUIZ, questionCount: total } })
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
    for (const action of ['move', 'difficulty', 'points', 'delete', 'clear']) {
      expect(within(batch).getByTestId(`bank-batch-${action}`)).toBeInTheDocument()
    }
    await userEvent.click(within(batch).getByTestId('bank-batch-clear'))
    expect(await screen.findByTestId('bank-count')).toBeInTheDocument()
  })
})

describe('board QB6: an empty bank', () => {
  it('says there are no questions yet and offers the three ways to add them', async () => {
    server({ empty: true })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    const empty = await screen.findByTestId('bank-empty')
    expect(within(empty).getByTestId('bank-empty-add')).toBeInTheDocument()
    expect(within(empty).getByTestId('bank-empty-import')).toBeInTheDocument()
    expect(within(empty).getByTestId('bank-empty-ai')).toBeInTheDocument()
  })
})
