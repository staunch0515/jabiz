import { configureClient, session } from '@jabiz/client'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expectAccessible } from '@jabiz/ui/testing'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import i18next from 'i18next'
import App from '../App'
import '../messages'
import { contentEn, contentJa, contentZh } from './messages'
import { shellMessages } from '../shell/messages'
import { tipText } from '../test/infoTips'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }

/**
 * The tests that draw a page of a large bank's rows (F-S6b, F-S6c, F-S6d): longer than the default 15 s when the whole suite runs in
 * parallel on a busy machine (each passes in a few seconds alone).
 */
const HEAVY_TIMEOUT = 30_000

const QUIZ = {
  quizId: 'q1', ownerId: 'u2', title: 'Coffee basics', language: 'zh', intro: 'About **coffee**.', cover: null, timeLimitSec: 300,
  status: 'DRAFT', removed: false, aiGenerated: false, latestVersionNo: 0, versionLabel: null, revision: 7,
  editedAt: '2026-10-14T01:00:00Z', changedSinceVersion: true, questionCount: 2, materialCount: 1, clonedFrom: null, translationLanguages: [],
}
const QUESTIONS = [
  { questionId: 'k2', quizId: 'q1', seq: 2, stem: 'Second?', image: null, points: 1 },
  { questionId: 'k1', quizId: 'q1', seq: 1, stem: 'First?', image: null, points: 2 },
]
const OPTIONS = [
  { optionId: 'o2', questionId: 'k1', quizId: 'q1', seq: 2, text: 'Tea', image: null, correct: false },
  { optionId: 'o1', questionId: 'k1', quizId: 'q1', seq: 1, text: 'Coffee', image: null, correct: true },
]
const MATERIALS = [
  { materialId: 'm1', quizId: 'q1', seq: 1, kind: 'LINK', title: 'Read more', description: null, body: null,
    url: 'https://example.com/coffee', pdf: null, audio: null },
]

type Answer = { status: number; body: unknown }

interface Server {
  /** The sponsor has no quiz yet. */
  noQuizzes?: boolean
  /** Answers to processes by name, in turn (the last one repeats). */
  processes?: Record<string, Answer[]>
  quiz?: Record<string, unknown> | null
  /** Q73a: the quiz's translations and materials of other languages. */
  translations?: Record<string, unknown>[]
  variants?: Record<string, unknown>[]
  /** Q73d-1: the quiz's latest AI translation job, if any. */
  aiTranslation?: Record<string, unknown> | null
  /** F-C1: the sponsor's asset library. */
  assets?: Record<string, unknown>[]
  /** F-S6: the quiz's questions as `qb.sponsor.quiz-questions` numbers them (else QUESTIONS in their order). */
  bank?: Record<string, unknown>[]
  /** F-S6: the bank's limits. */
  limits?: Record<string, unknown>
  /** F-S6: the quiz's import batches. */
  imports?: Record<string, unknown>[]
  /** F-S6c: the rows of `qb.sponsor.quiz-translations` (else QUESTIONS and OPTIONS with `translations`). */
  translationBank?: Record<string, unknown>[]
  /** Q119o: the rows of `qb.sponsor.quizzes` and of `qb.sponsor.quiz-changes` (else the default quiz, no changes). */
  quizRows?: Record<string, unknown>[]
  changes?: Record<string, unknown>[]
}

/** F-S6: the rows of `qb.sponsor.quiz-questions` of the default quiz: QUESTIONS in their order, numbered. */
function bankOf(questions: Record<string, unknown>[], options: Record<string, unknown>[]) {
  return [...questions].sort((a, b) => Number(a.seq) - Number(b.seq)).map((q, i) => ({
    questionId: q.questionId, questionNo: i + 1, stem: q.stem, image: q.image, points: q.points,
    selection: q.selection ?? null, difficulty: q.difficulty ?? null,
    optionCount: options.filter((o) => o.questionId === q.questionId).length,
    translated: 0, correctCount: options.filter((o) => o.questionId === q.questionId && o.correct).length,
    optionImages: options.some((o) => o.questionId === q.questionId && o.image) }))
}

/**
 * F-S6c: the rows of `qb.sponsor.quiz-translations` of the default quiz in a language: QUESTIONS in their order with
 * their options and translations. The server judges a translation's state by the hash of the base text; here the
 * hash 0000000000000000 stands for one made from another text.
 */
function translationBankOf(language: string, translations: Record<string, unknown>[]) {
  const of = (key: string) => translations.find((t) => t.language === language && t.elementKey === key)
  const state = (text: unknown, key: string) => !text ? 'none' : !of(key)?.text ? 'missing'
    : of(key)!.sourceHash === '0000000000000000' ? 'stale' : 'done'
  return [...QUESTIONS].sort((a, b) => a.seq - b.seq).map((q, i) => {
    const options = OPTIONS.filter((o) => o.questionId === q.questionId).sort((a, b) => a.seq - b.seq)
      .map((o, j) => ({ optionId: o.optionId, no: j + 1, text: o.text, image: o.image,
        translation: of(`option:${o.optionId}.text`)?.text ?? null, state: state(o.text, `option:${o.optionId}.text`),
        by: of(`option:${o.optionId}.text`)?.translatedBy ?? null, ownImage: of(`option:${o.optionId}.image`)?.image ?? null }))
    const stemState = state(q.stem, `question:${q.questionId}.stem`)
    return { questionId: q.questionId, questionNo: i + 1, stem: q.stem, image: q.image,
      stemText: of(`question:${q.questionId}.stem`)?.text ?? null, stemState,
      stemBy: of(`question:${q.questionId}.stem`)?.translatedBy ?? null,
      ownImage: of(`question:${q.questionId}.image`)?.image ?? null, options: JSON.stringify(options),
      pending: [stemState, ...options.map((o) => o.state)].filter((x) => x === 'missing' || x === 'stale').length }
  })
}

/** The server as the console sees it, for a signed-in, approved sponsor with one quiz. Records what was posted. */
function server(options: Server = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  const quiz = { current: options.quiz === undefined ? { ...QUIZ } : options.quiz }
  const turns = new Map<string, number>()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    const rows = (items: Record<string, unknown>[]) =>
      json(200, { items: items.map((attributes, i) => ({ id: String(i), version: 1, attributes })), offset: 0,
        limit: 100 })
    const process = /^\/api\/processes\/([A-Z_]+)\/latest$/.exec(path)
    if (process) {
      const answers = options.processes?.[process[1]] ?? [{ status: 404, body: {} }]
      const turn = turns.get(process[1]) ?? 0
      turns.set(process[1], turn + 1)
      const answer = answers[Math.min(turn, answers.length - 1)]
      return json(answer.status, answer.body)
    }
    const question = /^\/api\/datasets\/urn:jabiz:dataset:sponsor:QbQuestion\/entities\/(.+)$/.exec(path)
    if (question) {
      // F-S6d: an opened question is read alone (the editor's draft has none).
      const row = (options.bank ?? QUESTIONS).find((r) => r.questionId === question[1])
      return row ? json(200, { id: question[1], version: 1, attributes: { ...row, quizId: 'q1' } })
        : json(404, { detail: 'Not found' })
    }
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 'u2', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.content.write'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return rows([{ contactName: 'Sara', company: 'Acme', reviewStatus: 'APPROVED', revision: 1 }])
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbQuiz/entities/q1':
        return quiz.current ? json(200, { id: 'q1', version: 1, attributes: quiz.current })
          : json(404, { detail: 'Not found' })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbQuestion/query':
        return rows(QUESTIONS)
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbOption/query': {
        // F-S6b: one question's options when opened on its own.
        const byQuestion = (body?.filters as { field: string; value: string }[] | undefined)
          ?.find((f) => f.field === 'questionId')?.value
        return rows(byQuestion ? OPTIONS.filter((o) => o.questionId === byQuestion).sort((a, b) => a.seq - b.seq)
          : OPTIONS)
      }
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbMaterial/query':
        return rows([...MATERIALS, ...(options.variants ?? [])])
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbContentTranslation/query': {
        // F-S6c: by key when the filter names keys (the editor reads only the quiz's own).
        const keys = (body?.filters as { field: string; values?: string[] }[] | undefined)
          ?.find((f) => f.field === 'elementKey')?.values
        return rows((options.translations ?? []).filter((t) => !keys || keys.includes(String(t.elementKey))))
      }
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbMaterialImage/query':
        return rows([])
      case '/api/datasets/urn:jabiz:dataset:me:QbAsset/query':
        return rows(options.assets ?? [])
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:quiz-status':
        return json(200, [{ code: 'DRAFT', label: 'Draft' }, { code: 'VERSIONED', label: 'Versioned' }])
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:material-kind':
        return json(200, ['ARTICLE', 'LINK', 'VIDEO_LINK', 'PDF', 'IMAGES', 'AUDIO']
          .map((code) => ({ code, label: code === 'LINK' ? 'Web link' : code })))
      case '/api/queries/qb.sponsor.quizzes':
        return options.noQuizzes ? json(200, { items: [], offset: 0, limit: 20, total: 0 })
          : json(200, { items: options.quizRows ?? [{ ...QUIZ, publicationCount: 0, published: false }], offset: 0,
            limit: 20, total: (options.quizRows ?? [QUIZ]).length })
      case '/api/queries/qb.sponsor.quiz-counts':
        return json(200, { items: [{ allCount: 7, changedCount: 3, unpublishedCount: 1 }], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.quiz-changes':
        return json(200, { items: options.changes ?? [], offset: 0, limit: 20 })
      case '/api/queries/qb.sponsor.quiz-questions': {
        // As the template answers: searched by text or number, then the page asked for, counted.
        const params = (body?.params ?? {}) as { q?: string; no?: number; difficulty?: string }
        const all = (options.bank ?? bankOf(QUESTIONS, OPTIONS)).filter((row) =>
          (params.q === undefined || String(row.stem ?? '').toLowerCase().includes(params.q.toLowerCase()))
          && (params.no === undefined || row.questionNo === params.no)
          && (params.difficulty === undefined || (row.difficulty ?? 'NONE') === params.difficulty))
        const offset = Number(body?.offset ?? 0)
        const limit = Number(body?.limit ?? 50)
        return json(200, { items: all.slice(offset, offset + limit), offset, limit, total: all.length })
      }
      case '/api/queries/qb.sponsor.quiz-translations': {
        // As the template answers: searched by a question's or an option's text, only what needs doing, then the
        // page asked for, counted.
        const params = (body?.params ?? {}) as { language: string; q?: string; untranslated?: boolean }
        const has = (text: unknown) => params.q === undefined
          || String(text ?? '').toLowerCase().includes(params.q.toLowerCase())
        const all = (options.translationBank ?? translationBankOf(params.language, options.translations ?? []))
          .filter((row) => (has(row.stem) || (JSON.parse(String(row.options)) as { text: string }[])
            .some((o) => has(o.text))) && (!params.untranslated || Number(row.pending) > 0))
        const offset = Number(body?.offset ?? 0)
        const limit = Number(body?.limit ?? 50)
        return json(200, { items: all.slice(offset, offset + limit), offset, limit, total: all.length })
      }
      case '/api/queries/qb.sponsor.quiz-translation-progress': {
        // As the template answers: per other language, the texts missing and out of date (by the stand-in hash).
        const languages = String(quiz.current?.translationLanguages ?? '').split(',').filter(Boolean)
        return json(200, { items: languages.map((language) => {
          const of = (key: string) => (options.translations ?? [])
            .find((t) => t.language === language && t.elementKey === key)
          const texts: [string, unknown][] = [['quiz.title', quiz.current?.title], ['quiz.intro', quiz.current?.intro],
            ...QUESTIONS.map((q): [string, unknown] => [`question:${q.questionId}.stem`, q.stem]),
            ...OPTIONS.map((o): [string, unknown] => [`option:${o.optionId}.text`, o.text])]
          const states = texts.filter(([, text]) => text).map(([key]) => !of(key)?.text ? 'missing'
            : of(key)!.sourceHash === '0000000000000000' ? 'stale' : 'done')
          return { language, missing: states.filter((x) => x === 'missing').length,
            stale: states.filter((x) => x === 'stale').length, done: states.filter((x) => x === 'done').length }
        }), offset: 0, limit: 10 })
      }
      case '/api/queries/qb.sponsor.quiz-question-summary': {
        // As the template answers, from the bank's rows (their correct options) in their order.
        const bank = options.bank ?? bankOf(QUESTIONS, OPTIONS)
        const correct = (row: Record<string, unknown>) => Number(row.correctCount ?? 0)
        const unmarked = bank.filter((row) => correct(row) === 0)
        return json(200, { items: [{ quizId: 'q1', questionCount: bank.length,
          fullScore: bank.reduce((sum, row) => sum + Number(row.points ?? 1), 0),
          singleCount: bank.filter((row) => correct(row) === 1).length,
          multipleCount: bank.filter((row) => correct(row) > 1).length, unmarkedCount: unmarked.length,
          firstUnmarkedId: unmarked[0]?.questionId ?? null, firstUnmarkedNo: unmarked[0]?.questionNo ?? null,
          minPoints: Math.min(...bank.map((row) => Number(row.points ?? 1))),
          maxPoints: Math.max(...bank.map((row) => Number(row.points ?? 1))),
          unexplainedCount: bank.filter((row) => !row.explained).length }],
          offset: 0, limit: 1 })
      }
      case '/api/queries/qb.sponsor.quiz-limits':
        return json(200, { items: [options.limits ?? { maxQuestions: 1000, maxPerAttempt: 100, importBatch: 200 }],
          offset: 0, limit: 1 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbQuestionImport/query':
        return rows(options.imports ?? [])
      case '/api/queries/qb.sponsor.quiz-versions':
        return json(200, { items: [], offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.ai-usage':
        return json(200, { items: [{ month: '2026-10', enabled: true, jobs: 0, failedJobs: 0, inputTokens: 0,
          outputTokens: 0, monthlyTokens: 2000000, reservedTokens: 0, remainingTokens: 2000000, dailyJobs: 20,
          jobsToday: 0, monthEnds: '2026-10-31T15:00:00Z', dayEnds: '2026-10-18T15:00:00Z' }], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.ai-jobs': {
        const kind = (posted.at(-1)?.body.params as Record<string, unknown> | undefined)?.kind
        return json(200, { items: kind === 'TRANSLATION' && options.aiTranslation ? [options.aiTranslation] : [],
          offset: 0, limit: 1 })
      }
      default:
        return json(404, {})
    }
  })
  const processCalls = (name: string) =>
    posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body)
  return { posted, processCalls, quiz }
}

const edit = (revision: number, extra: Record<string, unknown> = {}) =>
  ({ status: 200, body: { output: { quizId: 'q1', revision, editedAt: '2026-10-14T02:00:00Z', itemId: null,
    partIds: [], ...extra } } })

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => vi.restoreAllMocks())

describe('the quiz list', () => {
  it('is titled with the area\'s name in each language (board S8: 知识问答, never the English word)', () => {
    expect([contentEn, contentZh, contentJa].map((m) => m.quizzes.title))
      .toEqual([shellMessages.en.shell.areas.quizzes, shellMessages.zh.shell.areas.quizzes, shellMessages.ja.shell.areas.quizzes])
    expect(contentZh.quizzes.title).toBe('知识问答')
  })

  it('lists the Sponsor\'s quizzes, searches by title and starts a new draft', async () => {
    const { posted, processCalls } = server({ processes: { QB_QUIZ_SAVE: [edit(1, { quizId: 'q9' })] } })
    window.history.replaceState(null, '', '/quizzes')
    render(<App />)
    const row = await screen.findByTestId('quiz-row')
    expect(within(row).getByRole('link', { name: 'Coffee basics' })).toHaveAttribute('href', '/quizzes/q1')
    // Q119a: one row, the version in words, its size, where it is used and how many answered.
    // Q119o (S8): a draft never versioned says so and goes on being written; never published, nobody counted.
    expect(within(row).getByTestId('quiz-state')).toHaveTextContent(/^Not saved as a version yet: draft of \d+ question/)
    expect(within(row).getByTestId('quiz-used')).toHaveTextContent('Never published')
    expect(within(row).getByTestId('quiz-answered')).toHaveTextContent(/^—$/)
    expect(within(row).getByTestId('quiz-continue')).toHaveAttribute('href', '/quizzes/q1')
    // The chips carry their counts ("全部" none), the search its board text.
    expect(await screen.findByTestId('quiz-filter-changed')).toHaveTextContent(/Draft changed\s*3/)
    expect(screen.getByTestId('quiz-filter-unpublished')).toHaveTextContent(/Never published\s*1/)
    expect(screen.getByTestId('quiz-filter-all')).toHaveTextContent(/^All$/)
    expect(screen.getByTestId('quiz-search')).toHaveAttribute('placeholder', 'Search titles or questions')
    expect(screen.getByRole('searchbox', { name: 'Search quizzes' })).toBeInTheDocument()
    // "···": copy, export, delete.
    await userEvent.click(within(row).getByTestId('quiz-more'))
    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual(['Copy', 'Export', 'Delete'])
    await userEvent.keyboard('{Escape}')
    // The chips ask the server: the drafts changed since their version, then those never published.
    await userEvent.click(screen.getByTestId('quiz-filter-changed'))
    await waitFor(() => expect(posted.some((p) => p.path === '/api/queries/qb.sponsor.quizzes'
      && JSON.stringify(p.body.filters) === JSON.stringify([{ field: 'changedSinceVersion', op: 'eq', value: true },
        { field: 'latestVersionNo', op: 'gt', value: 0 }])))
      .toBe(true))
    expect(screen.getByTestId('quiz-filter-changed')).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByTestId('quiz-filter-unpublished'))
    await waitFor(() => expect(posted.some((p) => p.path === '/api/queries/qb.sponsor.quizzes'
      && JSON.stringify(p.body.filters) === JSON.stringify([{ field: 'published', op: 'eq', value: false }])))
      .toBe(true))
    await userEvent.click(screen.getByTestId('quiz-filter-all'))
    await userEvent.type(screen.getByTestId('quiz-search'), 'cof')
    await waitFor(() => expect(posted.some((p) => p.path === '/api/queries/qb.sponsor.quizzes'
      && (p.body.params as Record<string, unknown>)?.q === 'cof')).toBe(true))

    // #901 check: 导入 then 新建知识问答, one button each, side by side in the head (no floating button on a phone).
    expect(screen.getAllByTestId('new-quiz')).toHaveLength(1)
    expect(screen.getByTestId('quiz-import').compareDocumentPosition(screen.getByTestId('new-quiz'))
      & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByTestId('quiz-import').parentElement).toContainElement(screen.getByTestId('new-quiz'))
    await userEvent.click(screen.getByTestId('new-quiz'))
    await userEvent.type(await screen.findByTestId('new-quiz-title'), 'Tea time')
    await userEvent.click(screen.getByTestId('new-quiz-create'))
    await waitFor(() => expect(window.location.pathname).toBe('/quizzes/q9'))
    expect(processCalls('QB_QUIZ_SAVE')).toEqual([{ title: 'Tea time', intro: null, cover: null,
      timeLimitSec: null, kind: 'QUIZ', language: 'en' }])
  })

  it('says a versioned quiz\'s state, size and publications as board S8, publishes with it, copies and deletes (Q119o)',
    async () => {
      const used = JSON.stringify([
        { no: 1, status: 'LIVE', startAt: '2026-11-01T00:00:00Z', endAt: null, node: null },
        { no: 2, status: 'DRAFT', startAt: '2026-12-10T00:00:00Z', endAt: null, node: null }])
      const { processCalls } = server({
        quizRows: [{ ...QUIZ, latestVersionNo: 3, versionLabel: 'v1.2', changedSinceVersion: true, questionCount: 10,
          materialCount: 3, publicationCount: 1, published: true, livePublications: 1, answered: 400, passed: 312,
          publications: used }],
        changes: [{ quizId: 'q1', versionLabel: 'v1.2', versionedAt: '2026-11-25T00:00:00Z', titleChanged: false,
          headingChanged: false, materialsChanged: false, changedNos: '7', removedCount: 0 }],
        processes: { QB_QUIZ_CLONE: [{ status: 200, body: { output: { quizId: 'q5' } } }],
          QB_QUIZ_DELETE: [edit(8)] },
      })
      window.history.replaceState(null, '', '/quizzes')
      render(<App />)
      const row = await screen.findByTestId('quiz-row')
      await waitFor(() => expect(within(row).getByTestId('quiz-state'))
        .toHaveTextContent('Version 3 in use · the draft changed question 7, not saved as a new version yet'))
      expect(within(row).getByTestId('quiz-size')).toHaveTextContent('10 questions · 3 materials')
      expect(within(row).getByTestId('quiz-used')).toHaveTextContent('2 publications: issue 1 running, issue 2 draft')
      expect(within(row).getByRole('link', { name: /2 publications/ })).toHaveAttribute('href', '/publications')
      expect(within(row).getByTestId('quiz-answered')).toHaveTextContent('312 passed')
      // Q119v (S8): the passed column keeps its width and aligns right from md.
      expect(within(row).getByTestId('quiz-answered')).toHaveClass('flex-[0_0_7rem]', 'md:text-end')
      expect(within(row).getByTestId('quiz-publish')).toHaveAttribute('href', '/publications/new?quiz=q1')

      await userEvent.click(within(row).getByTestId('quiz-more'))
      await userEvent.click(await screen.findByTestId('quiz-copy'))
      await userEvent.click(await screen.findByTestId('copy-confirm'))
      await waitFor(() => expect(window.location.pathname).toBe('/quizzes/q5'))
      expect(processCalls('QB_QUIZ_CLONE')).toEqual([{ quizId: 'q1', versionNo: null, title: 'Copy of Coffee basics' }])

      window.history.replaceState(null, '', '/quizzes')
      window.dispatchEvent(new PopStateEvent('popstate'))
      const again = await screen.findByTestId('quiz-row')
      await userEvent.click(within(again).getByTestId('quiz-more'))
      await userEvent.click(await screen.findByTestId('quiz-delete'))
      await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
      // The delete is of the draft as it is now: its revision read first.
      await waitFor(() => expect(processCalls('QB_QUIZ_DELETE')).toEqual([{ quizId: 'q1', baseRevision: 7 }]))
    })

  it('says there is no quiz yet in words, with one button that starts one and no picture (⑦c, 2026-12-16)', async () => {
    server({ noQuizzes: true })
    window.history.replaceState(null, '', '/quizzes')
    render(<App />)
    const empty = await screen.findByTestId('quizzes-empty')
    expect(within(empty).getByTestId('empty-title')).toHaveTextContent(/^No quizzes yet\.$/)
    expect(within(empty).getByTestId('empty-text')).toHaveTextContent(
      'Once you write its questions and save it as a version, it shows here and you can publish with it.')
    expect(empty.querySelector('svg, img')).toBeNull()
    // S8e: the head keeps only 导入; no chips and no search while there is nothing to filter.
    expect(screen.getByTestId('quiz-import')).toBeVisible()
    expect(screen.queryByTestId('new-quiz')).toBeNull()
    expect(screen.queryByTestId('quiz-search')).toBeNull()
    expect(screen.queryByTestId('quiz-filter')).toBeNull()
    await userEvent.click(within(empty).getByTestId('quizzes-empty-new'))
    expect(await screen.findByTestId('new-quiz-dialog')).toBeVisible()
  })

  it('writes a new quiz in the language the Sponsor picks (Q59a)', async () => {
    const { processCalls } = server({ processes: { QB_QUIZ_SAVE: [edit(1, { quizId: 'q9' })] } })
    window.history.replaceState(null, '', '/quizzes')
    render(<App />)
    await userEvent.click(await screen.findByTestId('new-quiz'))
    await userEvent.type(await screen.findByTestId('new-quiz-title'), 'お茶の時間')
    // The console's language first.
    expect(screen.getByTestId('new-quiz-language')).toHaveTextContent('English')
    await userEvent.click(screen.getByTestId('new-quiz-language'))
    await userEvent.click(await screen.findByRole('option', { name: '日本語' }))
    await userEvent.click(screen.getByTestId('new-quiz-create'))
    await waitFor(() => expect(window.location.pathname).toBe('/quizzes/q9'))
    expect(processCalls('QB_QUIZ_SAVE')).toEqual([{ title: 'お茶の時間', intro: null, cover: null,
      timeLimitSec: null, kind: 'QUIZ', language: 'ja' }])
  })

  it('makes a survey when the Sponsor chooses one (Q12)', async () => {
    const { processCalls } = server({ processes: { QB_QUIZ_SAVE: [edit(1, { quizId: 'q9' })] } })
    window.history.replaceState(null, '', '/quizzes')
    render(<App />)
    await userEvent.click(await screen.findByTestId('new-quiz'))
    await userEvent.type(await screen.findByTestId('new-quiz-title'), 'Tea habits')
    await userEvent.click(screen.getByTestId('new-quiz-kind-SURVEY'))
    await userEvent.click(screen.getByTestId('new-quiz-create'))
    await waitFor(() => expect(window.location.pathname).toBe('/quizzes/q9'))
    expect(processCalls('QB_QUIZ_SAVE')).toEqual([{ title: 'Tea habits', intro: null, cover: null,
      timeLimitSec: null, kind: 'SURVEY', language: 'en' }])
  })
})

describe('the quiz editor', () => {
  beforeEach(() => window.history.replaceState(null, '', '/quizzes/q1'))

  it('marks 题目 with ! while any question has no explanation (board S9: 「2 题还没写解析」)', async () => {
    const marked = bankOf(QUESTIONS, OPTIONS).map((row) => ({ ...row, correctCount: 1 }))
    const questionsMark = () => within(within(screen.getByTestId('editor-outline')).getByTestId('outline-questions'))
      .getByRole('img')
    server({ bank: marked.map((row, i) => ({ ...row, explained: i > 0 })) })
    const first = render(<App />)
    await waitFor(() => expect(screen.getByTestId('questions-summary'))
      .toHaveTextContent('1 without an explanation'))
    expect(questionsMark()).toHaveAccessibleName('Needs you')
    first.unmount()
    vi.restoreAllMocks()
    server({ bank: marked.map((row) => ({ ...row, explained: true })) })
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('questions-summary')).toHaveTextContent('full score'))
    expect(screen.getByTestId('questions-summary')).not.toHaveTextContent('without an explanation')
    expect(questionsMark()).toHaveAccessibleName('Complete')
  })

  it('is one page of sections, one open at a time, the list of them on the left and the Learner\'s card on the right (Q119b)', async () => {
    server()
    render(<App />)
    const outline = await screen.findByTestId('editor-outline')
    expect(within(outline).getAllByRole('link').map((link) => link.getAttribute('data-testid'))).toEqual([
      'outline-quiz', 'outline-materials', 'outline-questions', 'outline-products', 'outline-topics', 'outline-versions'])
    // S-2 (board S9): the questions open first; no version yet: the versions need the Sponsor.
    expect(screen.getByTestId('editor-section-questions')).toHaveAttribute('data-open', 'true')
    // Q119o (S9): a closed section is its name and a line of what it holds; under the outline, what the next version
    // still lacks.
    expect(screen.getByTestId('summary-versions')).toHaveTextContent('Not saved as a version yet')
    expect(screen.getByTestId('summary-materials')).toHaveTextContent('1 link')
    // Q119v (S9 at 390): the summary wraps under the name in the same column, 改 stays at the right.
    expect(screen.getByTestId('summary-materials')).toHaveClass('break-words')
    expect(screen.getByTestId('summary-materials').parentElement).toHaveClass('min-w-0', 'flex-1')
    await waitFor(() => expect(screen.getByTestId('editor-before-version')).toHaveTextContent(
      'Before version 1, still missing: the right answer of question 2. Changing the draft does not affect running publications.'))
    expect(screen.getByTestId('save-version')).toHaveTextContent('Save as version 1')
    expect(screen.getByTestId('editor-state')).toHaveTextContent('Not saved as a version yet')
    expect(screen.getByTestId('taker-sees-title')).toHaveTextContent('Coffee basics')
    // Opening another closes the open one; the outline opens a section too.
    await userEvent.click(screen.getByTestId('tab-quiz'))
    expect(await screen.findByTestId('heading-title')).toBeInTheDocument()
    expect(screen.getByTestId('editor-section-questions')).toHaveAttribute('data-open', 'false')
    // S9: the questions closed show the same line their open section heads with, each part on one line with its "·"
    // (the line breaks after a "·", never before one).
    await waitFor(() => expect(screen.getByTestId('summary-questions')).toHaveTextContent(
      '2 questions · full score 3 · single choice 1 · 2 questions without an explanation yet'))
    expect([...screen.getByTestId('summary-questions').querySelectorAll('[data-part]')].map((part) => part.textContent))
      .toEqual(['2 questions ·', 'full score 3 ·', 'single choice 1 ·', '2 questions without an explanation yet'])
    await userEvent.click(within(outline).getByTestId('outline-versions'))
    await waitFor(() => expect(screen.getByTestId('editor-section-versions')).toHaveAttribute('data-open', 'true'))
    expect(within(outline).getByTestId('outline-versions')).toHaveAttribute('aria-current', 'step')
    // S-2: a quiz of one language shows its one language in the switch.
    expect(screen.getByTestId('editor-language')).toBeInTheDocument()
    await expectAccessible()
  })

  it('saves the heading with the revision it read', async () => {
    const { processCalls } = server({ processes: { QB_QUIZ_SAVE: [edit(8)] } })
    window.history.replaceState(null, '', '/quizzes/q1?section=quiz')
    render(<App />)
    const title = await screen.findByTestId('heading-title')
    expect(title).toHaveValue('Coffee basics')
    await userEvent.clear(title)
    await userEvent.type(title, 'Coffee 101')
    await userEvent.click(screen.getByTestId('heading-save'))
    await waitFor(() => expect(screen.getByTestId('editor-section-quiz')).toHaveAttribute('data-open', 'false'))
    expect(processCalls('QB_QUIZ_SAVE')).toEqual([{ quizId: 'q1', title: 'Coffee 101', intro: 'About **coffee**.',
      cover: null, timeLimitSec: 300, language: 'zh', shuffleQuestions: true, baseRevision: 7 }])
  })

  it('turns the shuffling of the questions off with the heading, a survey not at all (F-S7)', async () => {
    const { processCalls } = server({ processes: { QB_QUIZ_SAVE: [edit(8)] } })
    window.history.replaceState(null, '', '/quizzes/q1?section=quiz')
    render(<App />)
    const shuffle = await screen.findByRole('switch', { name: 'Shuffle the questions' })
    expect(shuffle).toBeChecked()
    expect(shuffle).toHaveAccessibleDescription(/an order of their own/)
    await userEvent.click(shuffle)
    await userEvent.click(screen.getByTestId('heading-save'))
    await waitFor(() => expect(processCalls('QB_QUIZ_SAVE')).toHaveLength(1))
    expect(processCalls('QB_QUIZ_SAVE')).toEqual([expect.objectContaining({ quizId: 'q1', shuffleQuestions: false })])
  })

  it('shows no shuffling for a survey', async () => {
    server({ quiz: { ...QUIZ, kind: 'SURVEY' } })
    window.history.replaceState(null, '', '/quizzes/q1?section=quiz')
    render(<App />)
    await screen.findByTestId('heading-title')
    expect(screen.queryByTestId('heading-shuffle')).toBeNull()
  })

  it('previews the introduction as Markdown', async () => {
    server()
    window.history.replaceState(null, '', '/quizzes/q1?section=quiz')
    render(<App />)
    await userEvent.click(await screen.findByTestId('heading-intro-preview-toggle'))
    const preview = screen.getByTestId('heading-intro-preview')
    expect(within(preview).getByText('coffee').tagName).toBe('STRONG')
  })

  it('refuses a time limit that is not a whole number before asking the server', async () => {
    const { processCalls } = server()
    window.history.replaceState(null, '', '/quizzes/q1?section=quiz')
    render(<App />)
    const time = await screen.findByTestId('heading-time-limit')
    await userEvent.clear(time)
    await userEvent.type(time, '1.5')
    await userEvent.click(screen.getByTestId('heading-save'))
    expect(time).toHaveAccessibleDescription(/whole number/)
    expect(processCalls('QB_QUIZ_SAVE')).toEqual([])
    // Not saved: the heading stays open with the reason.
    expect(screen.getByTestId('editor-section-quiz')).toHaveAttribute('data-open', 'true')
  })

  it('asks to reload when the quiz changed elsewhere, and edits on from the new revision', async () => {
    const changed = { status: 422, body: { detail: 'Refused', violations: [{ field: 'baseRevision',
      ruleCode: 'QB_QUIZ_CHANGED', message: 'The quiz was changed meanwhile.' }] } }
    const { processCalls, quiz } = server({ processes: { QB_QUIZ_SAVE: [changed, edit(10)] } })
    // A frame may come before React shows the notice (a busy machine): the focus must not depend on it.
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      callback(0)
      return 0
    })
    window.history.replaceState(null, '', '/quizzes/q1?section=quiz')
    render(<App />)
    await userEvent.type(await screen.findByTestId('heading-title'), '!')
    await userEvent.click(screen.getByTestId('heading-save'))
    const stale = await screen.findByTestId('stale')
    expect(stale).toHaveTextContent('changed elsewhere')
    // The notice takes the focus, once shown, so that a screen reader reads it.
    await waitFor(() => expect(stale).toHaveFocus())
    // Held until reloaded; the form does not repeat the refusal.
    expect(screen.getByTestId('heading-save')).toBeDisabled()
    expect(screen.getByTestId('save-version')).toBeDisabled()
    expect(screen.queryByTestId('heading-error')).toBeNull()

    quiz.current = { ...QUIZ, title: 'Renamed elsewhere', revision: 9 }
    await userEvent.click(within(stale).getByTestId('reload'))
    await waitFor(() => expect(screen.queryByTestId('stale')).toBeNull())
    await waitFor(() => expect(screen.getByTestId('heading-title')).toHaveValue('Renamed elsewhere'))
    await userEvent.type(screen.getByTestId('heading-title'), '!')
    await userEvent.click(screen.getByTestId('heading-save'))
    await waitFor(() => expect(processCalls('QB_QUIZ_SAVE')).toHaveLength(2))
    expect(processCalls('QB_QUIZ_SAVE').map((b) => b.baseRevision)).toEqual([7, 9])
  })

  // QB1–QB3 (boards 1797821444-da09): the questions are rows of the bank page; one opens in the panel at the right.
  it('shows the questions as rows of the bank (QB2), opens one in the panel and moves it to a typed place', async () => {
    const { processCalls } = server({ processes: { QB_QUESTION_MOVE: [edit(8)] } })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    const first = await screen.findByTestId('bank-row-1')
    const second = screen.getByTestId('bank-row-2')
    expect([first, second].map((row) => row.getAttribute('data-question'))).toEqual(['k1', 'k2'])
    // A row: its number, first line, single or multiple choice and whether it is explained; no options until opened.
    expect(within(first).getByTestId('bank-row-stem')).toHaveTextContent('First?')
    expect(within(first).getByTestId('bank-row-selection')).toHaveTextContent('Single choice')
    expect(within(second).getByTestId('bank-row-selection')).toHaveTextContent('—')
    expect(within(first).getByTestId('bank-row-explained')).toHaveTextContent('No explanation')
    expect(screen.queryByTestId('bank-panel')).toBeNull()
    // Q79, F-F3: the staff are a tab of the Sponsor hub, not an entry of the menu.
    expect(screen.queryByTestId('menu-staff')).toBeNull()
    expect(screen.getByTestId('bank-count-text')).toHaveTextContent('2 questions')
    await userEvent.click(within(first).getByTestId('bank-row-stem'))
    const panel = await screen.findByTestId('bank-panel')
    expect(within(panel).getByRole('heading', { level: 2 })).toHaveTextContent('Question 1')
    await waitFor(() => expect(within(panel).getAllByTestId('bank-panel-option-text')
      .map((input) => (input as HTMLInputElement).value)).toEqual(['Coffee', 'Tea']))
    expect(within(panel).getAllByTestId('bank-panel-correct').map((box) => box.getAttribute('aria-checked')))
      .toEqual(['true', 'false'])
    // Adding stays possible while one is open; the image is one small control until used.
    expect(screen.getByTestId('bank-add')).toBeEnabled()
    expect(within(panel).getByTestId('bank-panel-image-open')).toBeInTheDocument()
    expect(within(panel).queryByTestId('bank-panel-image-library-pick')).toBeNull()
    // The footer's actions are drawn at once (nothing moves): copy, up, down, move to…, delete.
    expect(within(within(panel).getByTestId('bank-panel-actions')).getAllByRole('button').map((b) => b.textContent))
      .toEqual(['Copy this question', 'Move up', 'Move down', 'Move to question N…', 'Delete this question'])
    expect(within(panel).getByTestId('bank-panel-move-up')).toBeDisabled()
    await expectAccessible()
    // Closed unchanged: nothing saved.
    await userEvent.click(within(panel).getByTestId('bank-panel-close'))
    await waitFor(() => expect(screen.queryByTestId('bank-panel')).toBeNull())
    expect(processCalls('QB_QUESTION_SAVE')).toEqual([])
    // "Move to question N…" moves the one question (`QB_QUESTION_MOVE`); past the last place it goes to the end.
    await userEvent.click(within(screen.getByTestId('bank-row-1')).getByTestId('bank-row-stem'))
    const again = await screen.findByTestId('bank-panel')
    await waitFor(() => expect(within(again).getByTestId('bank-panel-move-to')).toBeEnabled())
    await userEvent.click(within(again).getByTestId('bank-panel-move-to'))
    const dialog = await screen.findByTestId('question-move-dialog')
    await userEvent.clear(within(dialog).getByTestId('question-move-place-input'))
    await userEvent.type(within(dialog).getByTestId('question-move-place-input'), '2')
    await userEvent.click(within(dialog).getByTestId('question-move-confirm'))
    await waitFor(() => expect(processCalls('QB_QUESTION_MOVE')).toEqual([{ quizId: 'q1', questionId: 'k1',
      beforeQuestionId: null, baseRevision: 7 }]))
    expect(processCalls('QB_QUESTION_REORDER')).toEqual([])
    // The panel follows it to its place.
    await waitFor(() => expect(within(again).getByRole('heading', { level: 2 })).toHaveTextContent('Question 2'))
  })

  // QB3: a new question written in the panel, saved field by field (its options in their order).
  it('saves a new question with its options in their order, written in the panel', async () => {
    const { processCalls } = server({ processes: { QB_QUESTION_SAVE: [edit(8, { itemId: 'k3' })] } })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await screen.findByTestId('bank-row-1')
    await userEvent.click(screen.getByTestId('bank-add'))
    const panel = await screen.findByTestId('bank-panel')
    expect(within(panel).getByRole('heading', { level: 2 })).toHaveTextContent('New question')
    await userEvent.type(within(panel).getByTestId('bank-panel-stem'), 'Which is a bean?')
    const texts = within(panel).getAllByTestId('bank-panel-option-text')
    await userEvent.type(texts[0], 'Rock')
    await userEvent.type(texts[1], 'Coffee')
    await userEvent.type(texts[2], 'Cocoa')
    // Each option's circle marks it right (D-Q5-2).
    await userEvent.click(within(panel).getAllByTestId('bank-panel-correct')[1])
    await userEvent.click(within(panel).getAllByTestId('bank-panel-option-remove')[3])
    // Its image and order are behind the option's "···".
    await userEvent.click(within(panel).getAllByTestId('bank-panel-option-more')[2])
    await userEvent.click(within(panel).getByRole('button', { name: 'Move option 3 up' }))
    await waitFor(() => expect(processCalls('QB_QUESTION_SAVE').at(-1)).toEqual({ quizId: 'q1', questionId: 'k3',
      stem: 'Which is a bean?', image: null, points: 1, baseRevision: 8, groupId: '', difficulty: '', explanation: '',
      options: [
        { optionId: null, text: 'Rock', image: null, correct: false },
        { optionId: null, text: 'Cocoa', image: null, correct: false },
        { optionId: null, text: 'Coffee', image: null, correct: true },
      ] }))
    // The first save made it; the panel stays the same form (titled by its number now).
    expect(processCalls('QB_QUESTION_SAVE')[0]).toMatchObject({ questionId: null, stem: 'Which is a bean?' })
    expect(within(screen.getByTestId('bank-panel')).getByTestId('bank-panel-stem')).toHaveValue('Which is a bean?')
  })

  // QB3: the difficulty is one of four segments, 「不设」 first (F-S7: it can be cleared again).
  it('saves a question\'s difficulty, chosen in the panel, and clears it with "Not set" (F-S7)', async () => {
    const { processCalls } = server({ processes: { QB_QUESTION_SAVE: [edit(8, { itemId: 'k3' })] } })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await screen.findByTestId('bank-row-1')
    await userEvent.click(screen.getByTestId('bank-add'))
    const panel = await screen.findByTestId('bank-panel')
    await userEvent.type(within(panel).getByTestId('bank-panel-stem'), 'Which is a bean?')
    await userEvent.type(within(panel).getAllByTestId('bank-panel-option-text')[0], 'Coffee')
    await userEvent.type(within(panel).getAllByTestId('bank-panel-option-text')[1], 'Rock')
    await userEvent.click(within(panel).getAllByTestId('bank-panel-correct')[0])
    const difficulty = within(panel).getByTestId('bank-panel-difficulty')
    expect(within(difficulty).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Not set', 'Easy', 'Medium', 'Hard'])
    expect(within(difficulty).getByRole('radio', { name: 'Not set' })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(within(difficulty).getByRole('radio', { name: 'Medium' }))
    await waitFor(() => expect(processCalls('QB_QUESTION_SAVE').at(-1)).toMatchObject({ difficulty: 'MEDIUM' }))
    await userEvent.click(within(difficulty).getByRole('radio', { name: 'Not set' }))
    await waitFor(() => expect(processCalls('QB_QUESTION_SAVE').at(-1)).toMatchObject({ questionId: 'k3', difficulty: '' }))
  })

  // QB3 for a survey (Q12): single or multiple choice, no points, no right answers, no explanation, no AI.
  it('asks a survey\'s question for single or multiple choice, without points or correct options (Q12)', async () => {
    const { processCalls } = server({ quiz: { ...QUIZ, kind: 'SURVEY' },
      processes: { QB_QUESTION_SAVE: [edit(8, { itemId: 'k3' })] } })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await screen.findByTestId('bank-row-1')
    expect(screen.queryByTestId('bank-ai')).toBeNull()
    expect(screen.queryByTestId('ai-generate')).toBeNull()
    await userEvent.click(screen.getByTestId('bank-add'))
    const panel = await screen.findByTestId('bank-panel')
    // Q119b: a survey has no right answer to explain.
    expect(within(panel).queryByTestId('bank-panel-explanation')).toBeNull()
    expect(within(panel).queryByTestId('bank-panel-points')).toBeNull()
    expect(within(panel).queryByTestId('bank-panel-difficulty')).toBeNull()
    for (const circle of within(panel).getAllByTestId('bank-panel-correct')) expect(circle).toBeDisabled()
    await userEvent.type(within(panel).getByTestId('bank-panel-stem'), 'Which do you drink?')
    await userEvent.click(within(panel).getAllByTestId('bank-panel-option-remove')[3])
    await userEvent.click(within(panel).getAllByTestId('bank-panel-option-remove')[2])
    const texts = within(panel).getAllByTestId('bank-panel-option-text')
    await userEvent.type(texts[0], 'Tea')
    await userEvent.type(texts[1], 'Coffee')
    await userEvent.click(within(within(panel).getByTestId('bank-panel-type')).getByRole('radio', { name: 'Multiple choice' }))
    await waitFor(() => expect(processCalls('QB_QUESTION_SAVE').at(-1)).toEqual({ quizId: 'q1', questionId: 'k3',
      stem: 'Which do you drink?', image: null, points: 1, baseRevision: 8, groupId: '', selection: 'MULTIPLE',
      options: [
        { optionId: null, text: 'Tea', image: null, correct: false },
        { optionId: null, text: 'Coffee', image: null, correct: false },
      ] }))
  })

  it('sends only the content field of a material\'s kind, and shows its address as text', async () => {
    const { processCalls } = server({ processes: { QB_MATERIAL_SAVE: [edit(8, { itemId: 'm2' })] } })
    render(<App />)
    await userEvent.click(await screen.findByTestId('tab-materials'))
    // Board S9: the address is plain text under the title, with 改 and ··· (上移 / 下移 / 删除) at the right.
    const url = (await screen.findAllByTestId('material-url')).find((el) => /example\.com\/coffee/.test(el.textContent ?? ''))!
    expect(url.tagName).toBe('SPAN')
    expect(screen.queryByRole('link', { name: /example\.com\/coffee/ })).toBeNull()
    expect(screen.getAllByTestId('material-edit')[0]).toHaveTextContent('Edit')
    await userEvent.click(screen.getAllByTestId('material-more')[0])
    expect(await screen.findByTestId('material-delete')).toBeInTheDocument()
    expect(screen.getByTestId('material-up')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByTestId('material-add'))
    const dialog = await screen.findByTestId('material-dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'VIDEO_LINK' }))
    await userEvent.type(within(dialog).getByTestId('material-title'), 'Watch')
    await userEvent.type(within(dialog).getByTestId('material-url'), ' https://example.com/v ')
    await userEvent.click(within(dialog).getByTestId('material-save'))
    await waitFor(() => expect(processCalls('QB_MATERIAL_SAVE')).toHaveLength(1))
    expect(processCalls('QB_MATERIAL_SAVE')[0]).toEqual({ quizId: 'q1', materialId: null, kind: 'VIDEO_LINK',
      title: 'Watch', description: null, url: 'https://example.com/v', baseRevision: 7, watchToAnswer: false,
      durationSec: null })
  })

  it('marks a video as the one watching which is enough to answer (Q19)', async () => {
    const { processCalls } = server({ processes: { QB_MATERIAL_SAVE: [edit(8, { itemId: 'm2' })] } })
    render(<App />)
    await userEvent.click(await screen.findByTestId('tab-materials'))
    await userEvent.click(await screen.findByTestId('material-add'))
    const dialog = await screen.findByTestId('material-dialog')
    // Only a video offers it.
    expect(within(dialog).queryByTestId('material-watch')).not.toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('radio', { name: 'VIDEO_LINK' }))
    await userEvent.type(within(dialog).getByTestId('material-title'), 'Watch')
    await userEvent.type(within(dialog).getByTestId('material-url'), 'https://youtu.be/dQw4w9WgXcQ')
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Show this video on the home page' }))
    await userEvent.click(within(dialog).getByTestId('material-save'))
    await waitFor(() => expect(processCalls('QB_MATERIAL_SAVE')).toHaveLength(1))
    expect(processCalls('QB_MATERIAL_SAVE')[0]).toMatchObject({ kind: 'VIDEO_LINK',
      url: 'https://youtu.be/dQw4w9WgXcQ', watchToAnswer: true })
  })

  it('offers watching first only for a video whose player says how much was watched (Q99)', async () => {
    server({})
    render(<App />)
    await userEvent.click(await screen.findByTestId('tab-materials'))
    await userEvent.click(await screen.findByTestId('material-add'))
    const dialog = await screen.findByTestId('material-dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'VIDEO_LINK' }))
    expect(within(dialog).getByTestId('material-url')).toHaveAccessibleDescription(/Bilibili \(b23\.tv short links too\), Niconico, Dailymotion/)
    await userEvent.type(within(dialog).getByTestId('material-url'), 'https://www.bilibili.com/video/BV1GJ411x7h7')
    const watch = within(dialog).getByRole('checkbox', { name: 'Show this video on the home page' })
    expect(watch).toBeDisabled()
    expect(within(dialog).getByTestId('material-watch-unavailable')).toHaveTextContent('cannot be the one shown on the home page')
    expect(watch).toHaveAccessibleDescription(/cannot be the one shown on the home page/)
    await userEvent.clear(within(dialog).getByTestId('material-url'))
    await userEvent.type(within(dialog).getByTestId('material-url'), 'https://vimeo.com/76979871')
    expect(watch).toBeEnabled()
    expect(within(dialog).queryByTestId('material-watch-unavailable')).toBeNull()
    await expectAccessible()
  })

  it('turns a b23.tv short link into the video\'s address, and says when an address does not play (Q99b)', async () => {
    const { processCalls } = server({ processes: { QB_VIDEO_LINK_RESOLVE: [
      { status: 200, body: { output: { url: 'https://www.bilibili.com/video/BV1GJ411x7h7' } } },
      { status: 422, body: { detail: 'Refused', violations: [{ field: 'url', ruleCode: 'QB_VIDEO_LINK_NOT_RESOLVED',
        message: 'The short link could not be turned into the address of one Bilibili video.' }] } }] } })
    render(<App />)
    await userEvent.click(await screen.findByTestId('tab-materials'))
    await userEvent.click(await screen.findByTestId('material-add'))
    const dialog = await screen.findByTestId('material-dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'VIDEO_LINK' }))
    const url = within(dialog).getByTestId('material-url')
    // An address the App does not play (F-S15: not https) is said to be only a link.
    await userEvent.type(url, 'http://video.example/1')
    expect(within(dialog).getByTestId('material-url-status')).toHaveTextContent('cannot play this address')
    // A short link is asked for once pasted, and replaced by the video's address.
    await userEvent.clear(url)
    await userEvent.click(url)
    await userEvent.paste('https://b23.tv/bMyOKXv')
    await waitFor(() => expect(url).toHaveValue('https://www.bilibili.com/video/BV1GJ411x7h7'))
    expect(processCalls('QB_VIDEO_LINK_RESOLVE')).toEqual([{ url: 'https://b23.tv/bMyOKXv' }])
    expect(within(dialog).getByTestId('material-url-status')).toHaveTextContent('turned into the video\'s full address')
    // One that leads nowhere says why.
    await userEvent.clear(url)
    await userEvent.click(url)
    await userEvent.paste('https://b23.tv/gone123')
    await waitFor(() => expect(within(dialog).getByTestId('material-url-status'))
      .toHaveTextContent('could not be turned into the address of one Bilibili video'))
    expect(url).toHaveValue('https://b23.tv/gone123')
    await expectAccessible()
  })

  it('previews a video file, reads its length, and requires the length for watching it (F-S15)', async () => {
    const { processCalls } = server({ processes: { QB_MATERIAL_SAVE: [edit(8, { itemId: 'm2' })] } })
    render(<App />)
    await userEvent.click(await screen.findByTestId('tab-materials'))
    await userEvent.click(await screen.findByTestId('material-add'))
    const dialog = await screen.findByTestId('material-dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'VIDEO_LINK' }))
    await userEvent.type(within(dialog).getByTestId('material-title'), 'Demo')
    const url = within(dialog).getByTestId('material-url')
    await userEvent.type(url, 'https://videos.staging.quizbuks.com/quizbuks-demo-30s.mp4')
    expect(within(dialog).getByTestId('material-url-status')).toHaveTextContent('Plays in the App')
    // Previewed for real at once, and its watching can be required.
    const probe = within(dialog).getByTestId('material-video-probe') as HTMLVideoElement
    expect(probe.tagName).toBe('VIDEO')
    expect(probe).toHaveAttribute('src', 'https://videos.staging.quizbuks.com/quizbuks-demo-30s.mp4')
    const watch = within(dialog).getByRole('checkbox', { name: 'Show this video on the home page' })
    expect(watch).toBeEnabled()
    await userEvent.click(watch)
    // Not saved before its length was read.
    await userEvent.click(within(dialog).getByTestId('material-save'))
    expect(await within(dialog).findByTestId('material-file-duration-needed'))
      .toHaveTextContent('wait until the preview has read the video\'s length')
    expect(processCalls('QB_MATERIAL_SAVE')).toEqual([])
    // The file's metadata says how long it is: filled in, and the save goes ahead.
    Object.defineProperty(probe, 'duration', { value: 30.2, configurable: true })
    act(() => {
      probe.dispatchEvent(new Event('loadedmetadata'))
    })
    await waitFor(() => expect(within(dialog).getByTestId('material-duration')).toHaveValue('0:30'))
    Object.defineProperty(probe, 'readyState', { value: 4, configurable: true })
    await expectAccessible()
    await userEvent.click(within(dialog).getByTestId('material-save'))
    await waitFor(() => expect(processCalls('QB_MATERIAL_SAVE')).toHaveLength(1))
    expect(processCalls('QB_MATERIAL_SAVE')[0]).toMatchObject({ kind: 'VIDEO_LINK', watchToAnswer: true,
      durationSec: 30, url: 'https://videos.staging.quizbuks.com/quizbuks-demo-30s.mp4' })
  })

  it('ticks "vertical" from an upright video file\'s own picture and saves it (2026-12-24)', async () => {
    const { processCalls } = server({ processes: { QB_MATERIAL_SAVE: [edit(8, { itemId: 'm2' })] } })
    render(<App />)
    await userEvent.click(await screen.findByTestId('tab-materials'))
    await userEvent.click(await screen.findByTestId('material-add'))
    const dialog = await screen.findByTestId('material-dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'VIDEO_LINK' }))
    await userEvent.type(within(dialog).getByTestId('material-title'), 'Upright')
    await userEvent.type(within(dialog).getByTestId('material-url'), 'https://cdn.example.com/upright.mp4')
    expect(within(dialog).getByTestId('material-vertical')).not.toBeChecked()
    const probe = within(dialog).getByTestId('material-video-probe') as HTMLVideoElement
    Object.defineProperty(probe, 'duration', { value: 20, configurable: true })
    Object.defineProperty(probe, 'videoWidth', { value: 1080, configurable: true })
    Object.defineProperty(probe, 'videoHeight', { value: 1920, configurable: true })
    act(() => {
      probe.dispatchEvent(new Event('loadedmetadata'))
    })
    await waitFor(() => expect(within(dialog).getByTestId('material-vertical')).toBeChecked())
    expect(within(dialog).getByTestId('material-vertical-hint'))
      .toHaveTextContent(/^Set from the video file itself \(an upright picture is a vertical video\)\.$/)
    await userEvent.click(within(dialog).getByTestId('material-save'))
    await waitFor(() => expect(processCalls('QB_MATERIAL_SAVE')).toHaveLength(1))
    expect(processCalls('QB_MATERIAL_SAVE')[0]).toMatchObject({ url: 'https://cdn.example.com/upright.mp4', vertical: true })
  })

  it('unticks "vertical" for an across video file (2026-12-24)', async () => {
    server()
    render(<App />)
    await userEvent.click(await screen.findByTestId('tab-materials'))
    await userEvent.click(await screen.findByTestId('material-add'))
    const dialog = await screen.findByTestId('material-dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'VIDEO_LINK' }))
    await userEvent.click(within(dialog).getByTestId('material-vertical'))
    await userEvent.type(within(dialog).getByTestId('material-url'), 'https://cdn.example.com/across.mp4')
    const probe = within(dialog).getByTestId('material-video-probe') as HTMLVideoElement
    Object.defineProperty(probe, 'videoWidth', { value: 1920, configurable: true })
    Object.defineProperty(probe, 'videoHeight', { value: 1080, configurable: true })
    act(() => {
      probe.dispatchEvent(new Event('loadedmetadata'))
    })
    await waitFor(() => expect(within(dialog).getByTestId('material-vertical')).not.toBeChecked())
  })

  it('says on the spot when a video file cannot be opened (F-S15)', async () => {
    server()
    render(<App />)
    await userEvent.click(await screen.findByTestId('tab-materials'))
    await userEvent.click(await screen.findByTestId('material-add'))
    const dialog = await screen.findByTestId('material-dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'VIDEO_LINK' }))
    await userEvent.type(within(dialog).getByTestId('material-url'), 'https://cdn.example.com/missing.mp4')
    const probe = within(dialog).getByTestId('material-video-probe') as HTMLVideoElement
    act(() => {
      probe.dispatchEvent(new Event('error'))
    })
    expect(await within(dialog).findByTestId('material-file-unplayable')).toHaveTextContent('cannot be opened')
  })

  it('previews a page of another site, says what a blank preview means, and does not take it as the video to watch (F-S15)',
    async () => {
    server()
    render(<App />)
    await userEvent.click(await screen.findByTestId('tab-materials'))
    await userEvent.click(await screen.findByTestId('material-add'))
    const dialog = await screen.findByTestId('material-dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'VIDEO_LINK' }))
    await userEvent.type(within(dialog).getByTestId('material-url'), 'https://player.example.com/embed/1')
    const preview = within(dialog).getByTestId('material-page-preview')
    const frame = preview.querySelector('iframe')!
    expect(frame).toHaveAttribute('src', 'https://player.example.com/embed/1')
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation')
    expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer')
    expect(within(dialog).getByTestId('material-page-hint')).toHaveTextContent('If this preview stays blank')
    expect(within(dialog).getByRole('checkbox', { name: 'Show this video on the home page' })).toBeDisabled()
    await expectAccessible()
  })

  it('takes the duration of the video to watch, read from its player or typed (Q75)', async () => {
    const { processCalls } = server({ processes: { QB_MATERIAL_SAVE: [edit(8, { itemId: 'm2' })] } })
    render(<App />)
    await userEvent.click(await screen.findByTestId('tab-materials'))
    await userEvent.click(await screen.findByTestId('material-add'))
    const dialog = await screen.findByTestId('material-dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'VIDEO_LINK' }))
    await userEvent.type(within(dialog).getByTestId('material-title'), 'Watch')
    await userEvent.type(within(dialog).getByTestId('material-url'), 'https://youtu.be/dQw4w9WgXcQ')
    // The duration is a video's; the preview that reads it comes with the tick.
    expect(within(dialog).getByTestId('material-duration')).toBeInTheDocument()
    expect(within(dialog).queryByTestId('material-video-probe')).not.toBeInTheDocument()
    // Before the preview's frame: axe cannot look into a frame in jsdom.
    await expectAccessible()
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Show this video on the home page' }))
    const probe = within(dialog).getByTestId('material-video-probe') as HTMLIFrameElement
    expect(probe.getAttribute('src')).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?enablejsapi=1&origin=/)
    // The player says how long the video is: filled in, until the sponsor types.
    window.dispatchEvent(new MessageEvent('message', { source: probe.contentWindow,
      data: JSON.stringify({ event: 'infoDelivery', info: { duration: 150.4 } }) }))
    await waitFor(() => expect(within(dialog).getByTestId('material-duration')).toHaveValue('2:30'))
    expect(within(dialog).getByText(/Read from the player/)).toBeInTheDocument()
    // A typed duration that cannot be read is pointed out and not sent as nothing.
    await userEvent.clear(within(dialog).getByTestId('material-duration'))
    await userEvent.type(within(dialog).getByTestId('material-duration'), '2:75')
    await userEvent.click(within(dialog).getByTestId('material-save'))
    expect(await within(dialog).findByTestId('material-duration-error')).toHaveTextContent('minutes:seconds')
    expect(processCalls('QB_MATERIAL_SAVE')).toHaveLength(0)
    await userEvent.clear(within(dialog).getByTestId('material-duration'))
    await userEvent.type(within(dialog).getByTestId('material-duration'), '3:05')
    await userEvent.click(within(dialog).getByTestId('material-save'))
    await waitFor(() => expect(processCalls('QB_MATERIAL_SAVE')).toHaveLength(1))
    expect(processCalls('QB_MATERIAL_SAVE')[0]).toMatchObject({ kind: 'VIDEO_LINK', watchToAnswer: true, durationSec: 185 })
  })

  it('marks a vertical video, and says a Shorts link is one anyway (F-S10)', async () => {
    const { processCalls } = server({ processes: { QB_MATERIAL_SAVE: [edit(8, { itemId: 'm2' })] } })
    render(<App />)
    await userEvent.click(await screen.findByTestId('tab-materials'))
    await userEvent.click(await screen.findByTestId('material-add'))
    const dialog = await screen.findByTestId('material-dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'VIDEO_LINK' }))
    await userEvent.type(within(dialog).getByTestId('material-title'), 'Upright')
    const url = within(dialog).getByTestId('material-url')
    await userEvent.type(url, 'https://www.youtube.com/shorts/dQw4w9WgXcQ')
    const box = within(dialog).getByRole('checkbox', { name: 'Vertical video' })
    expect(box).toBeChecked()
    expect(box).toBeDisabled()
    expect(within(dialog).getByTestId('material-vertical-hint')).toHaveTextContent('YouTube Shorts link')
    await userEvent.clear(url)
    await userEvent.type(url, 'https://www.bilibili.com/video/BV1GJ411x7h7')
    expect(box).not.toBeChecked()
    await userEvent.click(box)
    await expectAccessible()
    await userEvent.click(within(dialog).getByTestId('material-save'))
    await waitFor(() => expect(processCalls('QB_MATERIAL_SAVE')).toHaveLength(1))
    expect(processCalls('QB_MATERIAL_SAVE')[0]).toMatchObject({ kind: 'VIDEO_LINK', vertical: true })
  })

  it('lists every reason a version was refused', async () => {
    const changed = { status: 422, body: { detail: 'Refused', violations: [{ field: 'baseRevision',
      ruleCode: 'QB_QUIZ_CHANGED', message: 'The quiz was changed meanwhile.' }] } }
    server({ processes: { QB_QUIZ_SAVE: [changed], QB_QUIZ_PUBLISH_VERSION: [{ status: 422, body: { detail: 'Refused',
      violations: [
      { field: 'questions[0].options', ruleCode: 'QB_QUESTION_OPTION_COUNT', message: 'Question 1 needs 2 to 6 options.' },
      { field: 'questions[1].stem', ruleCode: 'QB_QUESTION_STEM_REQUIRED', message: 'Question 2 has no text.' },
    ] } }] } })
    render(<App />)
    await userEvent.click(await screen.findByTestId('save-version'))
    const problems = await screen.findByTestId('version-problems')
    expect(within(problems).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Question 1 needs 2 to 6 options.', 'Question 2 has no text.'])
    // Q78: one notice at a time: a page out of date is the more pressing one.
    await userEvent.click(screen.getByTestId('tab-quiz'))
    await userEvent.type(await screen.findByTestId('heading-title'), '!')
    await userEvent.click(screen.getByTestId('heading-save'))
    await screen.findByTestId('stale')
    expect(screen.queryByTestId('version-problems')).toBeNull()
  })

  it('says so when the quiz is not the Sponsor\'s', async () => {
    server({ quiz: null })
    render(<App />)
    expect(await screen.findByText('This quiz does not exist or is no longer yours.')).toBeInTheDocument()
  })
})

describe('the quiz editor as a real quiz opens it (S-2, board S9)', () => {
  beforeEach(() => window.history.replaceState(null, '', '/quizzes/q1'))

  it('opens on the questions, as the board draws it; ?section= still opens the section it names', async () => {
    server()
    const first = render(<App />)
    expect(await screen.findByTestId('editor-section-questions')).toHaveAttribute('data-open', 'true')
    expect(screen.getByTestId('editor-section-quiz')).toHaveAttribute('data-open', 'false')
    first.unmount()
    window.history.replaceState(null, '', '/quizzes/q1?section=quiz')
    render(<App />)
    expect(await screen.findByTestId('editor-section-quiz')).toHaveAttribute('data-open', 'true')
  })

  it('shows the language switch for a quiz of one language too, its language marked main', async () => {
    server()
    render(<App />)
    const switcher = await screen.findByTestId('editor-language')
    expect(within(switcher).getAllByRole('button').map((b) => b.textContent)).toEqual(['中文 · main'])
    expect(within(switcher).getByRole('button')).toHaveAttribute('aria-pressed', 'true')
  })

  it('writes the state as a tag beside the title', async () => {
    server()
    render(<App />)
    expect(await screen.findByTestId('editor-state')).toHaveAttribute('data-slot', 'badge')
    expect(screen.getByTestId('editor-state').closest('h1')).toHaveTextContent('Coffee basics')
  })

  it('shows the Learner\'s start page on a phone, the introduction rendered as Markdown, never its marks or raw HTML',
    async () => {
      server({ quiz: { ...QUIZ, intro: 'Five questions on **Yunling** tea. <b>bold</b>' } })
      render(<App />)
      const phone = await screen.findByTestId('editor-taker-sees')
      expect(phone).toHaveTextContent('The start page as Learners see it (Chinese)')
      expect(within(phone).getByTestId('taker-sees-title')).toHaveTextContent('Coffee basics')
      const intro = within(phone).getByTestId('taker-sees-intro')
      expect(within(intro).getByTestId('markdown-view')).toBeInTheDocument()
      expect(within(intro).getByText('Yunling').tagName).toBe('STRONG')
      expect(intro.textContent).not.toContain('**')
      expect(intro.querySelector('b')).toBeNull()
      await expectAccessible()
    })

  it('has no 「学者在这里看到」 lines in the open heading: the phone on the right shows it', async () => {
    server()
    window.history.replaceState(null, '', '/quizzes/q1?section=quiz')
    render(<App />)
    const section = await screen.findByTestId('editor-section-quiz')
    await within(section).findByTestId('heading-title')
    expect(section.querySelector('[data-testid^="shown-at-"]')).toBeNull()
    // The languages are one row of the section, without the old fieldset's paragraph.
    const row = within(section).getByTestId('heading-languages')
    expect(within(row).getByTestId('heading-language')).toBeInTheDocument()
    expect(within(row).getByTestId('translation-language-en')).toBeInTheDocument()
    expect(section).not.toHaveTextContent('Add the languages Learners may answer it in')
  })

  it('closes the heading with 收起, saving it only when changed', async () => {
    const { processCalls } = server({ processes: { QB_QUIZ_SAVE: [edit(8)] } })
    window.history.replaceState(null, '', '/quizzes/q1?section=quiz')
    render(<App />)
    const close = await screen.findByTestId('heading-save')
    expect(close).toHaveTextContent('Close')
    await userEvent.click(close)
    await waitFor(() => expect(screen.getByTestId('editor-section-quiz')).toHaveAttribute('data-open', 'false'))
    expect(processCalls('QB_QUIZ_SAVE')).toEqual([])
    await userEvent.click(screen.getByTestId('tab-quiz'))
    const title = await screen.findByTestId('heading-title')
    await userEvent.clear(title)
    await userEvent.type(title, 'Coffee 101')
    await userEvent.click(screen.getByTestId('heading-save'))
    await waitFor(() => expect(screen.getByTestId('editor-section-quiz')).toHaveAttribute('data-open', 'false'))
    expect(processCalls('QB_QUIZ_SAVE')).toEqual([expect.objectContaining({ title: 'Coffee 101', baseRevision: 7 })])
  })

  it('saves a changed heading before opening another section; a refused save keeps it open with the reason',
    async () => {
      const refused = { status: 400, body: { detail: 'Invalid', violations: [{ field: 'title', ruleCode: 'REQUIRED',
        message: 'Give the quiz a title.' }] } }
      const { processCalls } = server({ processes: { QB_QUIZ_SAVE: [refused, edit(8)] } })
      window.history.replaceState(null, '', '/quizzes/q1?section=quiz')
      render(<App />)
      const title = await screen.findByTestId('heading-title')
      await userEvent.clear(title)
      await userEvent.type(title, 'x')
      await userEvent.click(screen.getByTestId('tab-materials'))
      expect(await screen.findByText('Give the quiz a title.')).toBeInTheDocument()
      expect(screen.getByTestId('editor-section-quiz')).toHaveAttribute('data-open', 'true')
      expect(screen.getByTestId('heading-title')).toHaveValue('x')
      await userEvent.type(screen.getByTestId('heading-title'), 'y')
      await userEvent.click(within(screen.getByTestId('editor-outline')).getByTestId('outline-materials'))
      await waitFor(() => expect(screen.getByTestId('editor-section-materials')).toHaveAttribute('data-open', 'true'))
      expect(processCalls('QB_QUIZ_SAVE').map((b) => b.title)).toEqual(['x', 'xy'])
    })
})

describe('the quiz\'s other languages (Q73a)', () => {
  beforeEach(() => window.history.replaceState(null, '', '/quizzes/q1'))

  // The hash of "First?" (NFC, SHA-256, 16 hexadecimal characters), as languages.test.ts checks.
  const FIRST_HASH = '4a3c3009935c1351'

  /** Q119b: a language is chosen at the top of the page, then a section shows its texts in it. */
  async function inLanguage(language: string, section: 'quiz' | 'materials' | 'questions') {
    await userEvent.click(await screen.findByTestId(`editor-language-${language}`))
    // S-2: the editor opens on the questions.
    if (section !== 'questions') await userEvent.click(screen.getByTestId(`tab-${section}`))
  }

  it('adds a language, shows the texts side by side and saves each when its box is left', async () => {
    const { processCalls, posted } = server({
      quiz: { ...QUIZ, translationLanguages: 'en' },
      translations: [
        { translationId: 't1', quizId: 'q1', language: 'en', elementKey: 'question:k1.stem', text: 'First?',
          image: null, sourceHash: FIRST_HASH },
        { translationId: 't2', quizId: 'q1', language: 'en', elementKey: 'question:k2.stem', text: 'Old',
          image: null, sourceHash: '0000000000000000' },
      ],
      processes: { QB_TRANSLATION_SAVE: [edit(8)], QB_QUIZ_LANGUAGES_SET: [edit(8)] },
    })
    render(<App />)
    // Q119b: one switch at the top: the main language and English with how many texts it lacks.
    const switcher = await screen.findByTestId('editor-language')
    expect(within(switcher).getAllByRole('button').map((b) => b.getAttribute('data-testid')))
      .toEqual(['editor-language-zh', 'editor-language-en'])
    expect(within(switcher).getByTestId('editor-language-zh')).toHaveAttribute('aria-pressed', 'true')
    // F-S6c: the draft reads only the quiz's own translations, by key; the counts are the server's.
    const translationQueries = posted.filter((p) => p.path.endsWith(':QbContentTranslation/query'))
    expect(translationQueries.length).toBeGreaterThan(0)
    expect(translationQueries.every((p) => JSON.stringify(p.body.filters).includes(
      '{"field":"elementKey","op":"in","values":["quiz.title","quiz.intro","quiz.cover"]}'))).toBe(true)
    // English lacks: the title and introduction, question 2's text (out of date), and both options.
    await waitFor(() => expect(screen.getByTestId('editor-language-en')).toHaveTextContent('English · 5 to do'))
    expect(posted.some((p) => p.path === '/api/queries/qb.sponsor.quiz-translation-progress'
      && JSON.stringify(p.body.params) === '{"quizId":"q1"}')).toBe(true)
    await inLanguage('en', 'quiz')
    expect(screen.getByTestId('editor-sections')).toHaveAttribute('data-language', 'en')
    const panel = await screen.findByTestId('translations')
    // Q98b: the cover can be the language's own.
    expect(within(panel).getAllByTestId('translation-image')[0]).toHaveAttribute('data-key', 'quiz.cover')
    const title = within(panel).getAllByTestId('translation-text').find((row) => row.dataset.key === 'quiz.title')!
    await expectAccessible()
    // S9t: saved when the box is left, no save button.
    await userEvent.type(within(title).getByTestId('translation-input'), 'Coffee basics, in English')
    await userEvent.tab()
    await waitFor(() => expect(processCalls('QB_TRANSLATION_SAVE')).toEqual([{ quizId: 'q1', language: 'en',
      entries: [{ key: 'quiz.title', text: 'Coffee basics, in English' }], baseRevision: 7 }]))

    // The questions in English: done, out of date and missing, by the base's hashes.
    await userEvent.click(screen.getByTestId('tab-questions'))
    const questions = await screen.findByTestId('translation-questions')
    await waitFor(() => expect(within(questions).getAllByTestId('translation-text')
      .find((row) => row.dataset.key === 'question:k1.stem')).toHaveAttribute('data-state', 'done'))
    const rows = within(questions).getAllByTestId('translation-text')
    expect(rows.find((row) => row.dataset.key === 'question:k2.stem')).toHaveAttribute('data-state', 'stale')
    expect(rows.find((row) => row.dataset.key === 'option:o1.text')).toHaveAttribute('data-state', 'missing')
    // Pressing the language again goes to the first text it lacks.
    await userEvent.click(screen.getByTestId('editor-language-en'))
    expect(document.activeElement?.closest('[data-testid="translation-text"]')?.getAttribute('data-state'))
      .toMatch(/^(missing|stale)$/)
    // The materials: the base's shown in its place.
    await userEvent.click(screen.getByTestId('tab-materials'))
    expect(await screen.findByTestId('translation-material')).toHaveAttribute('data-own', 'no')

    // Another language, from the heading in the main language.
    await userEvent.click(screen.getByTestId('editor-language-zh'))
    await userEvent.click(screen.getByTestId('tab-quiz'))
    await userEvent.click(await screen.findByTestId('translation-language-ja'))
    await waitFor(() => expect(processCalls('QB_QUIZ_LANGUAGES_SET')).toEqual([{ quizId: 'q1',
      languages: ['en', 'ja'], baseRevision: 8 }]))
  })

  it('shows the AI\'s suggestions under the texts and writes the checked ones as the AI\'s (Q73d-1)', async () => {
    const { processCalls } = server({
      quiz: { ...QUIZ, translationLanguages: 'en' },
      aiTranslation: { aiJobId: 'j1', externalJobId: 'x1', kind: 'TRANSLATION', status: 'READY',
        params: JSON.stringify({ language: 'en', all: false }), candidateCount: 2, invalidCount: 0, acceptedCount: 0,
        requestedAt: '2026-10-14T01:00:00Z', finishedAt: '2026-10-14T01:01:00Z', expiresAt: '2026-10-21T01:01:00Z',
        candidates: JSON.stringify({ schema: 1, language: 'en', translations: [
          { no: 1, key: 'quiz.title', sourceHash: 'h', text: 'Coffee basics (AI)' },
          { no: 2, key: 'option:o1.text', sourceHash: 'h', text: 'Coffee (AI)' }] }) },
      processes: { QB_AI_TRANSLATION_ACCEPT: [edit(8)], QB_TRANSLATION_SAVE: [edit(9)] },
    })
    render(<App />)
    await inLanguage('en', 'quiz')
    expect(await screen.findByTestId('ai-translate-ready')).toHaveTextContent('2 AI translations')
    const panel = await screen.findByTestId('translations')
    const title = within(panel).getAllByTestId('translation-text').find((row) => row.dataset.key === 'quiz.title')!
    expect(within(title).getByTestId('ai-suggestion')).toHaveTextContent('Coffee basics (AI)')
    // Put in the box, then written as the AI's once checked; nothing before.
    await userEvent.click(within(title).getByTestId('ai-suggestion-use'))
    expect(within(title).getByTestId('translation-input')).toHaveValue('Coffee basics (AI)')
    await userEvent.click(within(title).getByTestId('translation-input'))
    await userEvent.tab()
    expect(processCalls('QB_AI_TRANSLATION_ACCEPT')).toEqual([])
    expect(processCalls('QB_TRANSLATION_SAVE')).toEqual([])
    await userEvent.click(within(title).getByTestId('ai-suggestion-reviewed'))
    await waitFor(() => expect(processCalls('QB_AI_TRANSLATION_ACCEPT')).toEqual([
      { aiJobId: 'j1', quizId: 'q1', baseRevision: 7,
        translations: [{ candidateNo: 1, text: 'Coffee basics (AI)', reviewed: true }] }]))

    // F-S6c: the questions' suggestions are shown with their texts; every one of the page used at once.
    await userEvent.click(screen.getByTestId('tab-questions'))
    const questions = await screen.findByTestId('translation-questions')
    await waitFor(() => expect(within(questions).getAllByTestId('translation-text').length).toBeGreaterThan(0))
    const option = within(questions).getAllByTestId('translation-text')
      .find((row) => row.dataset.key === 'option:o1.text')!
    expect(within(option).getByTestId('ai-suggestion')).toHaveTextContent('Coffee (AI)')
    await expectAccessible()
    await userEvent.click(within(questions).getByTestId('ai-translate-use-all'))
    expect(within(option).getByTestId('translation-input')).toHaveValue('Coffee (AI)')
    // Changed, it is the Sponsor's own: saved as such when left.
    await userEvent.clear(within(option).getByTestId('translation-input'))
    await userEvent.type(within(option).getByTestId('translation-input'), 'Coffee')
    expect(within(option).queryByTestId('ai-suggestion-reviewed')).toBeNull()
    await userEvent.tab()
    await waitFor(() => expect(processCalls('QB_TRANSLATION_SAVE')).toEqual([{ quizId: 'q1', language: 'en',
      baseRevision: 8, entries: [{ key: 'option:o1.text', text: 'Coffee' }] }]))
    expect(processCalls('QB_AI_TRANSLATION_ACCEPT')).toHaveLength(1)
  })

  it('asks the AI to translate the missing texts, telling what is sent (Q73d-1)', async () => {
    const { processCalls } = server({ quiz: { ...QUIZ, translationLanguages: 'en' },
      processes: { QB_AI_TRANSLATE_REQUEST: [{ status: 200, body: { output: { aiJobId: 'j2', externalJobId: 'x2',
        status: 'QUEUED', estimatedTokens: 1000 } } }] } })
    render(<App />)
    await inLanguage('en', 'questions')
    // S9t: in the line over the texts, with how many.
    await waitFor(() => expect(screen.getByTestId('ai-translate-generate')).toHaveTextContent('Translate these 6 with AI'))
    await userEvent.click(screen.getByTestId('ai-translate-generate'))
    const dialog = await screen.findByTestId('ai-translate-dialog')
    expect(within(dialog).getByTestId('ai-translate-sent')).toHaveTextContent('Never which answers are correct')
    await userEvent.click(within(dialog).getByTestId('ai-translate-submit'))
    await waitFor(() => expect(processCalls('QB_AI_TRANSLATE_REQUEST')).toEqual([{ quizId: 'q1', language: 'en',
      all: false, aiNoticeVersionNo: null }]))
  })

  it('makes a material of another language of the base\'s kind', async () => {
    const { processCalls } = server({ quiz: { ...QUIZ, translationLanguages: 'en' },
      processes: { QB_MATERIAL_SAVE: [edit(8, { itemId: 'm9' })] } })
    render(<App />)
    await inLanguage('en', 'materials')
    await userEvent.click(await screen.findByTestId('translation-material-edit'))
    const dialog = await screen.findByTestId('material-dialog')
    expect(within(dialog).queryByTestId('material-kind')).not.toBeInTheDocument()
    await userEvent.type(within(dialog).getByTestId('material-title'), 'Read more (EN)')
    await userEvent.type(within(dialog).getByTestId('material-url'), 'https://example.com/en')
    await userEvent.click(within(dialog).getByTestId('material-save'))
    await waitFor(() => expect(processCalls('QB_MATERIAL_SAVE')).toEqual([{ quizId: 'q1', materialId: null,
      kind: 'LINK', title: 'Read more (EN)', description: null, baseRevision: 7, variantOf: 'm1', language: 'en',
      url: 'https://example.com/en' }]))
  })

  /** F-S6c: 120 questions in English, as the template answers; question 2 already translated. */
  const TRANSLATION_BANK = Array.from({ length: 120 }, (_, i) => ({ questionId: `b${i + 1}`, questionNo: i + 1,
    stem: i === 60 ? 'Roast coffee?' : `Question ${i + 1}?`, image: i === 50 ? 'img51' : null,
    stemText: i === 1 ? 'Frage 2?' : null, stemState: i === 1 ? 'done' : 'missing', stemBy: null,
    ownImage: null, options: JSON.stringify([
      { optionId: `b${i + 1}o1`, no: 1, text: 'Yes', image: null, translation: i === 1 ? 'Ja' : null,
        state: i === 1 ? 'done' : 'missing', by: null, ownImage: null },
      { optionId: `b${i + 1}o2`, no: 2, text: 'No', image: null, translation: i === 1 ? 'Nein' : null,
        state: i === 1 ? 'done' : 'missing', by: null, ownImage: null }]),
    pending: i === 1 ? 0 : 3 }))
  const translationCalls = (posted: { path: string; body: Record<string, unknown> }[]) =>
    posted.filter((p) => p.path === '/api/queries/qb.sponsor.quiz-translations').map((p) => p.body)
      // Q119o: the editor reads the first few questions each language lacks for its "still missing" line.
      .filter((body) => body.limit !== 3)

  it('reads the questions a page at a time and saves a translation from the second page (F-S6c)', async () => {
    const { posted, processCalls } = server({ quiz: { ...QUIZ, translationLanguages: 'en', questionCount: 120 },
      translationBank: TRANSLATION_BANK, processes: { QB_TRANSLATION_SAVE: [edit(8)] } })
    render(<App />)
    await inLanguage('en', 'questions')
    await userEvent.click(await screen.findByTestId('translate-filter-all'))
    const questions = await screen.findByTestId('translation-questions')
    await waitFor(() => expect(within(questions).getAllByTestId('translation-text')).toHaveLength(150))
    expect(translationCalls(posted).at(-1)).toEqual({ params: { quizId: 'q1', language: 'en' }, offset: 0, limit: 50,
      count: true })
    expect(within(questions).getByTestId('translations-page')).toHaveTextContent('Page 1 of 3')
    const done = within(questions).getAllByTestId('translation-text').find((row) => row.dataset.key === 'question:b2.stem')!
    expect(done).toHaveAttribute('data-state', 'done')
    expect(within(done).getByTestId('translation-input')).toHaveValue('Frage 2?')

    await userEvent.click(within(questions).getByTestId('translations-next'))
    await waitFor(() => expect(within(questions).getAllByTestId('translation-text')[0])
      .toHaveAttribute('data-key', 'question:b51.stem'))
    expect(translationCalls(posted).at(-1)).toEqual({ params: { quizId: 'q1', language: 'en' }, offset: 50,
      limit: 50, count: true })
    // A question's own images, with it: question 51's.
    expect(within(within(questions).getByTestId('translation-page-images')).getByTestId('translation-image'))
      .toHaveAttribute('data-key', 'question:b51.image')
    await expectAccessible()

    const row = within(questions).getAllByTestId('translation-text')[0]
    expect(row).toHaveTextContent('Question 51')
    await userEvent.type(within(row).getByTestId('translation-input'), 'Frage 51?')
    await userEvent.tab()
    await waitFor(() => expect(processCalls('QB_TRANSLATION_SAVE')).toEqual([{ quizId: 'q1', language: 'en',
      entries: [{ key: 'question:b51.stem', text: 'Frage 51?' }], baseRevision: 7 }]))
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'done'))
  }, HEAVY_TIMEOUT)

  it('shows only what needs doing at first, and everything under "All" (S9t)', async () => {
    const { posted } = server({ quiz: { ...QUIZ, translationLanguages: 'en', questionCount: 120 },
      translationBank: TRANSLATION_BANK })
    render(<App />)
    await inLanguage('en', 'questions')
    const questions = await screen.findByTestId('translation-questions')
    await waitFor(() => expect(translationCalls(posted).at(-1)).toEqual({ params: { quizId: 'q1', language: 'en',
      untranslated: true }, offset: 0, limit: 50, count: true }))
    await waitFor(() => expect(within(questions).getAllByTestId('translate-question')).toHaveLength(50))
    expect(within(questions).queryAllByTestId('translation-text')
      .find((row) => row.dataset.key === 'question:b2.stem')).toBeUndefined()
    expect(screen.getByTestId('line-questions')).toHaveTextContent('120 questions · only those to do: 119 questions')
    await userEvent.click(within(questions).getByTestId('translations-next'))
    await waitFor(() => expect(translationCalls(posted).at(-1)).toMatchObject({ offset: 50 }))

    // Another filter starts again at the first page.
    await userEvent.click(screen.getByTestId('translate-filter-all'))
    await waitFor(() => expect(translationCalls(posted).at(-1)).toEqual({ params: { quizId: 'q1', language: 'en' },
      offset: 0, limit: 50, count: true }))
    await waitFor(() => expect(within(screen.getByTestId('translation-questions')).getAllByTestId('translation-text')
      .find((row) => row.dataset.key === 'question:b2.stem')).toBeDefined())
  }, HEAVY_TIMEOUT)

  it('reads every translation only for the preview, when it opens (F-S6c)', async () => {
    const { posted } = server({ quiz: { ...QUIZ, translationLanguages: 'en' }, translations: [
      { translationId: 't1', quizId: 'q1', language: 'en', elementKey: 'question:k1.stem', text: 'First, in English?',
        image: null, sourceHash: 'h' }] })
    window.history.replaceState(null, '', '/quizzes/q1/preview')
    render(<App />)
    expect(await screen.findByTestId('preview-language')).toBeInTheDocument()
    const filters = posted.filter((p) => p.path.endsWith(':QbContentTranslation/query')).map((p) => p.body.filters)
    expect(filters).toEqual([[{ field: 'quizId', op: 'eq', value: 'q1' }]])
  })

  it('previews the draft as board S14: what it changed since its version, each language\'s gaps and the questions in runs (Q119o)',
    async () => {
      server({ quiz: { ...QUIZ, translationLanguages: 'en', latestVersionNo: 3, changedSinceVersion: true },
        changes: [{ quizId: 'q1', versionLabel: 'v1.2', versionedAt: '2026-11-25T00:00:00Z', titleChanged: false,
          headingChanged: false, materialsChanged: false, changedNos: '2', removedCount: 0 }],
        translations: [{ translationId: 't1', quizId: 'q1', language: 'en', elementKey: 'question:k1.stem',
          text: 'First, in English?', image: null, sourceHash: 'h' }] })
      window.history.replaceState(null, '', '/quizzes/q1/preview')
      render(<App />)
      await waitFor(() => expect(screen.getByTestId('preview-line')).toHaveTextContent(
        "Draft (changed question 2 since version 3) · drawn with the Learner app's own parts · not an attempt, Learners do not see it"))
      expect(screen.getByTestId('preview-close')).toHaveAttribute('href', '/quizzes/q1')
      // S14's dark head stays dark in the dark look too: the fixed bar token, not the inverted ink.
      expect(screen.getByTestId('preview-head')).toHaveClass('bg-qb-desk-bar', 'text-qb-desk-bar-foreground')
      expect(screen.getByTestId('preview-head')).not.toHaveClass('bg-foreground')
      // The base language first; another one says how much it lacks.
      const languages = within(screen.getByRole('group', { name: "The preview's language" })).getAllByRole('button')
      expect(languages.map((b) => b.textContent)).toEqual(['中文', 'English · 4 missing'])
      expect(languages[0]).toHaveAttribute('aria-pressed', 'true')
      // The changed question is a run of its own, the others around it.
      const outline = screen.getByTestId('preview-screens')
      expect(within(outline).getByTestId('preview-screen-q1')).toHaveTextContent('Question 1')
      expect(within(outline).getByTestId('preview-screen-q1')).toHaveTextContent('1 without an explanation')
      expect(within(outline).getByTestId('preview-screen-q2')).toHaveTextContent('Question 2')
      // P29 (S14-1): the changed question keeps its 「改过」, with 「没解析」 beside it.
      expect(within(outline).getByTestId('preview-screen-q2')).toHaveTextContent('Changed · no explanation')
      expect(within(outline).getByTestId('preview-screen-q2')).not.toHaveTextContent('1 without an explanation')
      expect(within(outline).getByTestId('preview-screen-materials')).toHaveTextContent('Materials: 1 link')
      // Decision 1 (aced): the sentence on the order is behind the page title's ⓘ, not under the outline.
      expect(within(outline).queryByTestId('preview-shuffled')).toBeNull()
      expect(tipText('preview-shuffled'))
        .toBe("Each Learner gets the questions in an order of their own; here they are in the quiz's order.")
      // A draft has no publication: no reward to show.
      const gaps = screen.getByTestId('preview-gaps')
      expect(gaps).toHaveAttribute('data-count', '6')
      expect(within(gaps).getAllByTestId('preview-gap').map((line) => line.textContent)).toEqual([
        '· The title is not written in English: Learners choosing English see it in Chinese.',
        '· The introduction is not written in English: Learners choosing English read it in Chinese.',
        '· Questions 1, 2 are not written in English: Learners choosing English see them in Chinese.',
        '· Questions 1, 2 have no explanation: in the answers explained they show only right or wrong.'])
      // The question: its texts in the draft, its points, the time limit, and the language it is missing in.
      await userEvent.click(within(outline).getByTestId('preview-screen-q1'))
      const sources = within(screen.getByTestId('preview-sources')).getAllByTestId('preview-source')
      expect(sources.map((line) => line.textContent)).toEqual([
        'The question and its 2 optionsQuiz › Questions › question 1 (draft)Edit',
        'Single choice · 2 pointsQuiz › Questions: 2 points for this oneEdit',
        'Time limit 5:00Quiz › Name, introduction and cover: 5 minutes to answerEdit',
        'The question in EnglishNot written yetEdit'])
      expect(within(screen.getByTestId('preview-frame')).getByTestId('preview-clock')).toHaveTextContent('5:00')
      await userEvent.click(screen.getByTestId('preview-next'))
      expect(within(outline).getByTestId('preview-screen-q2')).toHaveAttribute('aria-current', 'page')
      expect(screen.getByTestId('preview-prev')).toHaveTextContent('‹ Question 1')
      await userEvent.click(within(outline).getByTestId('preview-screen-reward'))
      expect(within(screen.getByTestId('preview-frame')).getByTestId('preview-reward'))
        .toHaveTextContent('The reward and the skill lit come from the publication.')
      // #901 check: a draft's result has no 合格 badge; its home card says the reward comes from the publication,
      // with no 最高 0 and no count of answers.
      await userEvent.click(within(outline).getByTestId('preview-screen-result'))
      expect(within(screen.getByTestId('preview-frame')).getByTestId('preview-result')).toBeInTheDocument()
      expect(screen.queryByTestId('preview-passed')).toBeNull()
      await userEvent.click(within(outline).getByTestId('preview-screen-home'))
      const card = within(screen.getByTestId('preview-frame')).getByTestId('feed-card')
      expect(within(card).getByTestId('feed-card-reward-text')).toHaveTextContent('Reward set by the publication')
      expect(within(card).queryByTestId('feed-card-prize-value')).toBeNull()
      expect(within(card).queryByTestId('feed-card-completions')).toBeNull()
      // In English, the frame reads in English.
      await userEvent.click(languages[1])
      expect(screen.getByTestId('preview-frame')).toHaveAttribute('lang', 'en')
      await expectAccessible()
    })


  it.each([['zh', '改过 · 没解析', '1 题没解析'], ['ja', '変更あり · 解説なし', '1 問に解説なし']])(
    'tags a changed question without an explanation 「改过 · 没解析」, never only the count (P29, S14-1, %s)',
    async (language, changed, others) => {
      await i18next.changeLanguage(language)
      try {
        server({ quiz: { ...QUIZ, latestVersionNo: 3, changedSinceVersion: true },
          changes: [{ quizId: 'q1', versionLabel: 'v1.2', versionedAt: '2026-11-25T00:00:00Z', titleChanged: false,
            headingChanged: false, materialsChanged: false, changedNos: '2', removedCount: 0 }] })
        window.history.replaceState(null, '', '/quizzes/q1/preview')
        render(<App />)
        const outline = await screen.findByTestId('preview-screens')
        await waitFor(() => expect(within(outline).getByTestId('preview-screen-q2')).toHaveTextContent(changed))
        expect(within(outline).getByTestId('preview-screen-q1')).toHaveTextContent(others)
      } finally {
        await i18next.changeLanguage('en')
      }
    })
  it('keeps the base language while the quiz has others', async () => {
    server({ quiz: { ...QUIZ, translationLanguages: 'en' } })
    window.history.replaceState(null, '', '/quizzes/q1?section=quiz')
    render(<App />)
    expect(await screen.findByTestId('heading-language')).toBeDisabled()
  })
})

describe('the asset library in the quiz editor (F-C1)', () => {
  beforeEach(() => window.history.replaceState(null, '', '/quizzes/q1?section=quiz'))
  const asset = (more: Record<string, unknown>) => ({ sponsorId: 'u2', description: null, language: 'zh', tags: null,
    translations: null, image: null, pdf: null, audio: null, url: null, durationSec: null, body: null, usage: null,
    prizeMethod: null, prizeDescription: null, digitalDelivery: null, digitalSendDays: null, revision: 2,
    editedAt: '2026-11-01T00:00:00Z', ...more })
  const ASSETS = [
    asset({ assetId: 'a-cover', kind: 'IMAGE', name: 'Autumn cover', image: 'f-cover' }),
    asset({ assetId: 'a-intro', kind: 'TEXT', name: 'Welcome text', body: 'Welcome!', usage: 'QUIZ_INTRO' }),
    asset({ assetId: 'a-redeem', kind: 'TEXT', name: 'At the counter', body: 'Show it', usage: 'REDEEM_DESCRIPTION' }),
    asset({ assetId: 'a-link', kind: 'LINK', name: 'Our blog', description: 'Beans explained',
      url: 'https://example.com/blog' }),
  ]

  it('copies a cover and an introduction from the library and names them with the next save only', async () => {
    const { processCalls } = server({ assets: ASSETS, processes: { QB_QUIZ_SAVE: [edit(8), edit(9), edit(10)] } })
    render(<App />)
    await userEvent.click(await screen.findByTestId('heading-cover-library-pick'))
    const picker = await screen.findByTestId('asset-picker')
    // Only images suit a cover.
    expect((await within(picker).findAllByTestId('asset-picker-item')).map((item) => item.dataset.id))
      .toEqual(['a-cover'])
    await expectAccessible()
    await userEvent.click(within(picker).getByTestId('asset-picker-item'))
    expect(await screen.findByTestId('heading-cover-current')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('heading-intro-library-pick'))
    const intros = await screen.findAllByTestId('asset-picker-item')
    expect(intros.map((item) => item.dataset.id)).toEqual(['a-intro'])
    await userEvent.click(intros[0])
    await waitFor(() => expect(screen.getByTestId('heading-intro')).toHaveValue('Welcome!'))
    // The introduction changed after copying: it is no longer the asset's copy.
    await userEvent.type(screen.getByTestId('heading-intro'), ' Enjoy.')
    await userEvent.click(screen.getByTestId('heading-save'))
    await waitFor(() => expect(processCalls('QB_QUIZ_SAVE')).toHaveLength(1))
    expect(processCalls('QB_QUIZ_SAVE')[0]).toMatchObject({ cover: 'f-cover', coverAssetId: 'a-cover',
      intro: 'Welcome! Enjoy.' })
    expect(processCalls('QB_QUIZ_SAVE')[0]).not.toHaveProperty('introAssetId')
    // Saved again: the copy was recorded once; the record is not renewed (it would hide "older content").
    await userEvent.click(await screen.findByTestId('tab-quiz'))
    await userEvent.type(await screen.findByTestId('heading-title'), '!')
    await userEvent.click(screen.getByTestId('heading-save'))
    await waitFor(() => expect(processCalls('QB_QUIZ_SAVE')).toHaveLength(2))
    expect(processCalls('QB_QUIZ_SAVE')[1]).not.toHaveProperty('coverAssetId')
  })

  it('saves the introduction to the library, which then counts as its copy', async () => {
    const { processCalls } = server({ assets: ASSETS, processes: {
      QB_ASSET_SAVE: [{ status: 200, body: { output: { assetId: 'a-new', revision: 1 } } }],
      QB_QUIZ_SAVE: [edit(8)] } })
    render(<App />)
    await userEvent.click(await screen.findByTestId('heading-intro-library-store'))
    const dialog = await screen.findByTestId('asset-store-dialog')
    expect(within(dialog).getByTestId('asset-store-name')).toHaveValue('Coffee basics')
    await userEvent.click(within(dialog).getByTestId('asset-store-save'))
    await waitFor(() => expect(processCalls('QB_ASSET_SAVE')).toEqual([{ assetId: null, kind: 'TEXT',
      name: 'Coffee basics', description: null, language: 'zh', tags: [], confirmed: [], baseRevision: null,
      body: 'About **coffee**.', usage: 'QUIZ_INTRO' }]))
    await waitFor(() => expect(screen.queryByTestId('asset-store-dialog')).not.toBeInTheDocument())
    await userEvent.click(screen.getByTestId('heading-save'))
    await waitFor(() => expect(processCalls('QB_QUIZ_SAVE')).toHaveLength(1))
    expect(processCalls('QB_QUIZ_SAVE')[0]).toMatchObject({ introAssetId: 'a-new' })
  })

  // QB3 (restored): option images from the library, by keyboard, each named with its own option.
  it('copies option images by keyboard, each named with its own option, and drops a question image changed after',
    async () => {
      const photo = asset({ assetId: 'a-photo', kind: 'IMAGE', name: 'Bean photo', image: 'f-photo' })
      const { processCalls } = server({ assets: [...ASSETS, photo],
        processes: { QB_QUESTION_SAVE: [edit(8, { itemId: 'k3' })] } })
      window.history.replaceState(null, '', '/quizzes/q1/questions')
      render(<App />)
      await screen.findByTestId('bank-row-1')
      await userEvent.click(screen.getByTestId('bank-add'))
      const panel = await screen.findByTestId('bank-panel')
      await userEvent.type(within(panel).getByTestId('bank-panel-stem'), 'Which is a bean?')
      await userEvent.click(within(panel).getAllByTestId('bank-panel-option-remove')[3])
      await userEvent.click(within(panel).getAllByTestId('bank-panel-option-remove')[2])
      // The question's image from the library, then removed: no longer the asset's copy. (S9: one small control first.)
      await userEvent.click(within(panel).getByTestId('bank-panel-image-open'))
      await userEvent.click(within(panel).getByTestId('bank-panel-image-library-pick'))
      const images = await screen.findAllByTestId('asset-picker-item')
      expect(images.map((item) => item.dataset.id)).toEqual(['a-cover', 'a-photo'])
      await userEvent.click(images[0])
      await waitFor(() => expect(processCalls('QB_QUESTION_SAVE').at(-1)).toMatchObject({ image: 'f-cover',
        imageAssetId: 'a-cover' }))
      await userEvent.click(await within(panel).findByTestId('bank-panel-image-remove'))
      // Option 2's image with the keyboard: behind its "···", its own button (named by the option), the arrows, Enter.
      await userEvent.click(within(panel).getAllByTestId('bank-panel-option-more')[1])
      const pick = within(panel).getByRole('button', { name: 'Choose from the asset library: Image of option 2' })
      pick.focus()
      await userEvent.keyboard('{Enter}')
      const picker = await screen.findByTestId('asset-picker')
      await expectAccessible()
      await userEvent.keyboard('{ArrowDown}{Enter}')
      await waitFor(() => expect(screen.queryByTestId('asset-picker')).toBeNull())
      expect(within(within(panel).getAllByTestId('bank-panel-option')[1]).getByTestId('bank-panel-option-image-current'))
        .toBeInTheDocument()
      expect(picker).not.toBeInTheDocument()
      // The copy is named once, with the save that took it.
      await waitFor(() => expect(processCalls('QB_QUESTION_SAVE').some((call) =>
        (call.options as Record<string, unknown>[])[1]?.imageAssetId === 'a-photo')).toBe(true))
      // A new option first: option 2 keeps its image by its key, now in third place.
      await userEvent.click(within(panel).getByTestId('bank-panel-option-add'))
      await userEvent.click(within(panel).getAllByTestId('bank-panel-option-more')[2])
      await userEvent.click(within(panel).getByRole('button', { name: 'Move option 3 up' }))
      await waitFor(() => expect((processCalls('QB_QUESTION_SAVE').at(-1)!.options as unknown[])).toEqual([
        { optionId: null, text: null, image: null, correct: false },
        { optionId: null, text: null, image: null, correct: false },
        { optionId: null, text: null, image: 'f-photo', correct: false },
      ]))
      const sent = processCalls('QB_QUESTION_SAVE').at(-1)!
      expect(sent).not.toHaveProperty('imageAssetId')
      expect(sent.image).toBeNull()
    })

  // QB3 (restored): an option's image saved to the library counts as its copy at the next save.
  it('saves an option’s image to the library and names it with the save', async () => {
    const { processCalls } = server({ assets: ASSETS, processes: {
      QB_ASSET_SAVE: [{ status: 200, body: { output: { assetId: 'a-new', revision: 1 } } }],
      QB_QUESTION_SAVE: [edit(8, { itemId: 'k3' })] } })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await screen.findByTestId('bank-row-1')
    await userEvent.click(screen.getByTestId('bank-add'))
    const panel = await screen.findByTestId('bank-panel')
    await userEvent.click(within(panel).getAllByTestId('bank-panel-option-more')[0])
    await userEvent.click(within(panel).getAllByTestId('bank-panel-option-image-library-pick')[0])
    await userEvent.click((await screen.findAllByTestId('asset-picker-item'))[0])
    await waitFor(() => expect(screen.queryByTestId('asset-picker')).toBeNull())
    await userEvent.click(within(panel).getByRole('button', { name: 'Save to the asset library: Image of option 1' }))
    const store = await screen.findByTestId('asset-store-dialog')
    await expectAccessible()
    await userEvent.click(within(store).getByTestId('asset-store-save'))
    await waitFor(() => expect(processCalls('QB_ASSET_SAVE')).toMatchObject([{ kind: 'IMAGE', image: 'f-cover',
      name: 'Image of option 1', language: 'zh' }]))
    await waitFor(() => expect(screen.queryByTestId('asset-store-dialog')).toBeNull())
    // Saved once it has its text.
    await userEvent.type(within(panel).getByTestId('bank-panel-stem'), 'Which?')
    await userEvent.click(within(panel).getByTestId('bank-panel-explanation'))
    await waitFor(() => expect(processCalls('QB_QUESTION_SAVE')).toHaveLength(1))
    expect((processCalls('QB_QUESTION_SAVE')[0].options as Record<string, unknown>[])[0])
      .toMatchObject({ image: 'f-cover', imageAssetId: 'a-new' })
  })

  it('makes a new material from an asset, of the asset’s kind, naming it', async () => {
    const { processCalls } = server({ assets: ASSETS, processes: { QB_MATERIAL_SAVE: [edit(8, { itemId: 'm2' })] } })
    render(<App />)
    await userEvent.click(await screen.findByTestId('tab-materials'))
    await userEvent.click(await screen.findByTestId('material-add'))
    const dialog = await screen.findByTestId('material-dialog')
    await userEvent.click(within(dialog).getByTestId('material-library-pick'))
    const items = await screen.findAllByTestId('asset-picker-item')
    // Media of every material kind; no texts for an introduction or a description.
    expect(items.map((item) => item.dataset.id)).toEqual(['a-cover', 'a-link'])
    await userEvent.click(items[1])
    await waitFor(() => expect(within(dialog).getByTestId('material-url')).toHaveValue('https://example.com/blog'))
    expect(within(dialog).getByTestId('material-title')).toHaveValue('Our blog')
    await userEvent.click(within(dialog).getByTestId('material-save'))
    await waitFor(() => expect(processCalls('QB_MATERIAL_SAVE')).toHaveLength(1))
    expect(processCalls('QB_MATERIAL_SAVE')[0]).toMatchObject({ kind: 'LINK', title: 'Our blog',
      description: 'Beans explained', url: 'https://example.com/blog', assetId: 'a-link', baseRevision: 7 })
  })
})

describe('the question bank (F-S6b)', () => {
  beforeEach(() => window.history.replaceState(null, '', '/quizzes/q1'))

  /** 120 questions as the template numbers them; the draft holds only QUESTIONS. */
  const BANK = Array.from({ length: 120 }, (_, i) => ({ questionId: `b${i + 1}`, questionNo: i + 1,
    stem: i === 6 ? 'Roast coffee?' : `Question ${i + 1}?`, image: null, points: 1, selection: null,
    optionCount: 2, translated: 0 }))
  const BIG = { ...QUIZ, questionCount: 120 }
  const queryCalls = (posted: { path: string; body: Record<string, unknown> }[]) =>
    posted.filter((p) => p.path === '/api/queries/qb.sponsor.quiz-questions').map((p) => p.body)

  // QB2: the bank reads its rows 50 at a time as they come into view; an opened question is read alone.
  it('reads the list a page at a time and reads an opened question alone', async () => {
    const { posted } = server({ quiz: BIG, bank: BANK })
    // Every "more" row is in view at once: the pages are read one after another.
    vi.stubGlobal('IntersectionObserver', class {
      private readonly shown: IntersectionObserverCallback
      constructor(shown: IntersectionObserverCallback) {
        this.shown = shown
      }
      observe() {
        this.shown([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
      }
      disconnect() {}
    })
    try {
      window.history.replaceState(null, '', '/quizzes/q1/questions')
      render(<App />)
      await screen.findByTestId('bank-row-1')
      expect(queryCalls(posted)[0]).toMatchObject({ params: { quizId: 'q1' }, offset: 0, limit: 50, count: true })
      expect(screen.getByTestId('bank-count-text')).toHaveTextContent('120 questions')
      await waitFor(() => expect(screen.getByTestId('bank-row-120')).toBeInTheDocument())
      expect(queryCalls(posted).map((b) => [b.offset, b.limit])).toEqual([[0, 50], [50, 50], [100, 50]])
      await expectAccessible()

      // Not in the draft: its options are read when it opens.
      await userEvent.click(within(screen.getByTestId('bank-row-7')).getByTestId('bank-row-stem'))
      const panel = await screen.findByTestId('bank-panel')
      await waitFor(() => expect(within(panel).getByTestId('bank-panel-stem')).toHaveValue('Roast coffee?'))
      expect(posted.some((p) => p.path.endsWith(':QbOption/query')
        && JSON.stringify(p.body.filters).includes('"b7"'))).toBe(true)
    } finally {
      vi.unstubAllGlobals()
    }
  }, HEAVY_TIMEOUT)

  it('opens with the same requests whatever the size of the bank, the summary counted by the server (F-S6d)',
    async () => {
      const opened = async (options: Server) => {
        const { posted } = server(options)
        const view = render(<App />)
        await screen.findByTestId('editor-section-questions')
        // QB1: the section is a summary; the questions themselves are on the bank page.
        await waitFor(() => expect(screen.getByTestId('questions-summary')).toHaveTextContent(/full score|points each/))
        await waitFor(() => expect(screen.getByTestId('bank-summary-figure-count')).toHaveTextContent(/\d/))
        const paths = (vi.mocked(globalThis.fetch).mock.calls).map(([input]) => decodeURIComponent(new URL(
          input instanceof Request ? input.url : String(input), window.location.origin).pathname))
          // The session's own calls are read once per page load, not per quiz.
          .filter((path) => !path.startsWith('/api/auth/'))
        const summary = screen.getByTestId('questions-summary').textContent
        view.unmount()
        vi.restoreAllMocks()
        return { paths, posted, summary }
      }
      // 120 questions, the 7th with no correct option.
      const bank = BANK.map((row, i) => ({ ...row, points: 2, correctCount: i === 6 ? 0 : i % 2 === 0 ? 1 : 2 }))
      const big = await opened({ quiz: BIG, bank })
      const small = await opened({})
      // No question or option of the draft is read; the same requests either way.
      expect(big.paths.filter((p) => p.includes(':QbQuestion/') || p.includes(':QbOption/'))).toEqual([])
      expect([...new Set(big.paths)].sort()).toEqual([...new Set(small.paths)].sort())
      expect(big.paths.length).toBe(small.paths.length)
      expect(big.posted.find((p) => p.path === '/api/queries/qb.sponsor.quiz-question-summary')?.body)
        .toMatchObject({ params: { quizId: 'q1' } })
      // QB1's order: the kinds, then the points.
      expect(big.summary).toContain('120 questions · single choice 59 / multiple choice 60 · 2 points each · 1 without a right answer')
    })

  it('names the first question without a right answer in the line before the next version (S9)', async () => {
    const bank = BANK.map((row, i) => ({ ...row, correctCount: i === 76 ? 0 : 1, explained: true }))
    server({ quiz: BIG, bank })
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('editor-before-version')).toHaveTextContent(
      'Before version 1, still missing: the right answer of question 77.'))
    // QB1: the section says how many are unmarked; the bank page lists them.
    await waitFor(() => expect(screen.getByTestId('bank-summary-blocking'))
      .toHaveTextContent('mark the right answer of 1 question'))
    await expectAccessible()
  }, HEAVY_TIMEOUT)

  // QB3 (restored): 上移 / 下移 in the panel's footer move the one question (`QB_QUESTION_MOVE`).
  it('moves a question up from the panel, with QB_QUESTION_MOVE', async () => {
    const { processCalls } = server({ processes: { QB_QUESTION_MOVE: [edit(8)] } })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await userEvent.click(within(await screen.findByTestId('bank-row-2')).getByTestId('bank-row-stem'))
    const panel = await screen.findByTestId('bank-panel')
    await waitFor(() => expect(within(panel).getByTestId('bank-panel-move-up')).toBeEnabled())
    // The last question goes no further down.
    expect(within(panel).getByTestId('bank-panel-move-down')).toBeDisabled()
    await userEvent.click(within(panel).getByTestId('bank-panel-move-up'))
    await waitFor(() => expect(processCalls('QB_QUESTION_MOVE')).toEqual([{ quizId: 'q1', questionId: 'k2',
      beforeQuestionId: 'k1', baseRevision: 7 }]))
    // The whole-order reorder stays for others (the import tools, tests); the page does not send it.
    expect(processCalls('QB_QUESTION_REORDER')).toEqual([])
    await waitFor(() => expect(within(panel).getByRole('heading', { level: 2 })).toHaveTextContent('Question 1'))
  })

  // QB3 (restored): "Move to question N…" in a large quiz finds the question at the place, read alone if not listed.
  it('moves a question of a large quiz to a typed place, finding the question there', async () => {
    const { processCalls, posted } = server({ quiz: BIG, bank: BANK, processes: { QB_QUESTION_MOVE: [edit(8)] } })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await userEvent.click(within(await screen.findByTestId('bank-row-1')).getByTestId('bank-row-stem'))
    const panel = await screen.findByTestId('bank-panel')
    await waitFor(() => expect(within(panel).getByTestId('bank-panel-move-to')).toBeEnabled())
    await userEvent.click(within(panel).getByTestId('bank-panel-move-to'))
    const dialog = await screen.findByTestId('question-move-dialog')
    await userEvent.clear(within(dialog).getByTestId('question-move-place-input'))
    await userEvent.type(within(dialog).getByTestId('question-move-place-input'), '500')
    await userEvent.click(within(dialog).getByTestId('question-move-confirm'))
    expect(within(dialog).getByText('Choose a whole number from 1 to 120.')).toBeInTheDocument()
    await userEvent.clear(within(dialog).getByTestId('question-move-place-input'))
    await userEvent.type(within(dialog).getByTestId('question-move-place-input'), '60')
    await userEvent.click(within(dialog).getByTestId('question-move-confirm'))
    // Going down to 60: before the question now at 61, which the list has not read.
    await waitFor(() => expect(processCalls('QB_QUESTION_MOVE')).toEqual([{ quizId: 'q1', questionId: 'b1',
      beforeQuestionId: 'b61', baseRevision: 7 }]))
    expect(queryCalls(posted).some((b) => (b.params as Record<string, unknown>).no === 61)).toBe(true)
    // The panel follows it to its place.
    await waitFor(() => expect(within(panel).getByRole('heading', { level: 2 })).toHaveTextContent('Question 60'))
  })

  // QB3 (restored): 「复制这一题」 puts a copy right after it; 「删除这一题」 asks first.
  it('copies a question after itself and deletes one after confirming, from the panel', async () => {
    const { processCalls } = server({ processes: { QB_QUESTION_DELETE: [edit(9)],
      QB_QUESTION_SAVE: [edit(8, { itemId: 'k3' })], QB_QUESTION_MOVE: [edit(9)] } })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await userEvent.click(within(await screen.findByTestId('bank-row-1')).getByTestId('bank-row-stem'))
    const panel = await screen.findByTestId('bank-panel')
    await waitFor(() => expect(within(panel).getByTestId('bank-panel-copy')).toBeEnabled())
    await userEvent.click(within(panel).getByTestId('bank-panel-copy'))
    // The same content as a new question, put right after the original (before question 2).
    await waitFor(() => expect(processCalls('QB_QUESTION_MOVE')).toEqual([{ quizId: 'q1', questionId: 'k3',
      beforeQuestionId: 'k2', baseRevision: 8 }]))
    expect(processCalls('QB_QUESTION_SAVE')).toEqual([{ quizId: 'q1', questionId: null, stem: 'First?', image: null,
      points: 2, baseRevision: 7, groupId: '', difficulty: '', explanation: '', options: [
        { optionId: null, text: 'Coffee', image: null, correct: true },
        { optionId: null, text: 'Tea', image: null, correct: false }] }])
    await userEvent.click(within(panel).getByTestId('bank-panel-close'))

    await userEvent.click(within(screen.getByTestId('bank-row-2')).getByTestId('bank-row-stem'))
    const second = await screen.findByTestId('bank-panel')
    await waitFor(() => expect(within(second).getByTestId('bank-panel-delete')).toBeEnabled())
    await userEvent.click(within(second).getByTestId('bank-panel-delete'))
    const confirm = await screen.findByTestId('bank-delete-dialog')
    expect(confirm).toHaveTextContent('Delete question 2?')
    await expectAccessible()
    expect(processCalls('QB_QUESTION_DELETE')).toEqual([])
    await userEvent.click(within(confirm).getByTestId('bank-delete-confirm'))
    await waitFor(() => expect(processCalls('QB_QUESTION_DELETE')).toEqual([{ quizId: 'q1', questionId: 'k2',
      baseRevision: 9 }]))
  })

  // QB2 for a survey (Q12): its rows say single or multiple choice; no explanations, no AI.
  it('says a survey\'s rows by single or multiple choice, without explanations or AI (Q12)', async () => {
    server({ quiz: { ...QUIZ, kind: 'SURVEY' },
      bank: bankOf(QUESTIONS, OPTIONS).map((row, i) => ({ ...row, selection: i === 0 ? 'MULTIPLE' : null })) })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    const first = await screen.findByTestId('bank-row-1')
    expect(within(first).getByTestId('bank-row-selection')).toHaveTextContent('Multiple choice')
    expect(within(screen.getByTestId('bank-row-2')).getByTestId('bank-row-selection')).toHaveTextContent('—')
    for (const cell of screen.getAllByTestId('bank-row-explained')) expect(cell).toHaveTextContent('—')
    expect(screen.queryByTestId('bank-filter-unexplained')).toBeNull()
    expect(screen.getByTestId('bank-count-text')).toHaveTextContent(/^2 questions$/)
    expect(screen.queryByTestId('bank-ai')).toBeNull()
    expect(screen.queryByTestId('ai-generate')).toBeNull()
  })

  // QB2–QB3 (Q119b): the rows mark the questions without an explanation; the panel writes one.
  it('writes a scored question\'s explanation, and marks the questions without one (Q119b)', async () => {
    const bank = [
      { questionId: 'e1', questionNo: 1, stem: 'Explained?', image: null, points: 1, selection: null, difficulty: null,
        optionCount: 2, translated: 0, correctCount: 1, optionImages: false, explained: true },
      { questionId: 'e2', questionNo: 2, stem: 'Not yet?', image: null, points: 1, selection: null, difficulty: null,
        optionCount: 2, translated: 0, correctCount: 1, optionImages: false, explained: false },
    ]
    const { processCalls } = server({ bank, processes: { QB_QUESTION_SAVE: [edit(8, { itemId: 'k3' })] } })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    const first = await screen.findByTestId('bank-row-1')
    expect(within(first).getByTestId('bank-row-explained')).toHaveTextContent('Explained ✓')
    expect(within(screen.getByTestId('bank-row-2')).getByTestId('bank-row-explained')).toHaveTextContent('No explanation')
    expect(screen.getByTestId('bank-filter-unexplained')).toHaveTextContent('No explanation')
    await userEvent.click(screen.getByTestId('bank-add'))
    const panel = await screen.findByTestId('bank-panel')
    // The field is named 「解析」 alone; what Takers see of it is its description.
    const explanation = within(panel).getByTestId('bank-panel-explanation')
    expect(explanation).toHaveAccessibleName('Explanation')
    expect(explanation).toHaveAccessibleDescription(/Learners read it under "Answers explained"/)
    await userEvent.type(within(panel).getByTestId('bank-panel-stem'), 'Which is a bean?')
    const texts = within(panel).getAllByTestId('bank-panel-option-text')
    await userEvent.type(texts[0], 'Rock')
    await userEvent.type(texts[1], 'Coffee')
    await userEvent.click(within(panel).getAllByTestId('bank-panel-correct')[1])
    expect(explanation).toHaveAttribute('maxlength', '2000')
    await userEvent.type(explanation, 'Coffee **is** a bean.')
    await expectAccessible()
    await userEvent.click(within(panel).getByTestId('bank-panel-points'))
    await waitFor(() => expect(processCalls('QB_QUESTION_SAVE').at(-1)).toMatchObject({
      explanation: 'Coffee **is** a bean.' }))
  })

  const FILE = {
    format: 'quizbuks.quiz', formatVersion: 3, exportedAt: '2026-11-08T00:00:00Z',
    quiz: { kind: 'QUIZ', title: 'Beans', intro: null, timeLimitSec: null, cover: null, language: 'zh' },
    materials: [],
    questions: [1, 2, 3].map((n) => ({ stem: `Q${n}`, image: null, points: 1, selection: null,
      options: [{ text: 'A', image: null, correct: true }, { text: 'B', image: null, correct: false }] })),
    files: {},
    translations: { en: { texts: { 'q1.stem': 'E1', 'q3.stem': 'E3', title: 'Beans' }, images: {}, materials: [],
      hashes: { 'q3.stem': 'h3' } } },
  }
  const CHECKED = { status: 200, body: { output: { formatVersion: 3, currentVersion: 3, readers: [3], kind: 'QUIZ',
    title: 'Beans', questions: 3, materials: 0, files: [], language: 'zh', languages: ['en'] } } }
  const imported = (revision: number, questions: number) => ({ status: 200, body: { output: { quizId: 'q1',
    importId: `i${revision}`, questions, revision, skippedLanguages: ['en'] } } })

  it('imports a file\'s questions in batches of the limit, renumbered, with progress and the languages skipped',
    async () => {
      const { posted, processCalls } = server({ limits: { maxQuestions: 1000, maxPerAttempt: 100, importBatch: 2 },
        processes: { QB_QUIZ_IMPORT_CHECK: [CHECKED], QB_QUIZ_IMPORT_QUESTIONS: [imported(8, 2), imported(9, 1)] } })
      const summaryReads = () => posted.filter((call) => call.path.endsWith('qb.sponsor.quiz-question-summary')).length
      window.history.replaceState(null, '', '/quizzes/q1/questions')
      render(<App />)
      await screen.findByTestId('bank-list')
      await waitFor(() => expect(screen.getByTestId('bank-import')).toBeEnabled())
      // One read of the summary (F-S6d).
      await waitFor(() => expect(summaryReads()).toBe(1))
      await userEvent.upload(screen.getByTestId('bank-import-file'), new File([JSON.stringify(FILE)], 'beans.json',
        { type: 'application/json' }))
      expect(await screen.findByTestId('bank-import-summary')).toHaveTextContent('3 questions in 2 batches, 0 files.')
      await userEvent.click(screen.getByTestId('bank-import-confirm'))
      expect(await screen.findByTestId('bank-import-done')).toHaveTextContent('3 questions imported in 2 batches.')
      expect(screen.getByTestId('bank-import-skipped')).toHaveTextContent('English')
      const calls = processCalls('QB_QUIZ_IMPORT_QUESTIONS')
      expect(calls.map((c) => c.baseRevision)).toEqual([7, 8])
      const second = calls[1].document as typeof FILE
      expect(second.questions.map((q) => q.stem)).toEqual(['Q3'])
      expect(second.translations.en).toEqual({ texts: { 'q1.stem': 'E3' }, images: {}, materials: [],
        hashes: { 'q1.stem': 'h3' } })
      // The whole file, then each batch, checked by the server.
      expect(processCalls('QB_QUIZ_IMPORT_CHECK')).toHaveLength(3)
      // Read again once, after the last batch.
      await waitFor(() => expect(summaryReads()).toBe(2))
      await expectAccessible()
    })

  it('says what a batch takes by questions and bytes, from the numbers the server gives (F-F11b)', async () => {
    server({ limits: { maxQuestions: 1000, maxPerAttempt: 100, importBatch: 2, importBatchBytes: 3_145_728 },
      processes: { QB_QUIZ_IMPORT_CHECK: [CHECKED] } })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await screen.findByTestId('bank-list')
    await waitFor(() => expect(screen.getByTestId('bank-import')).toBeEnabled())
    await userEvent.upload(screen.getByTestId('bank-import-file'), new File([JSON.stringify(FILE)], 'beans.json',
      { type: 'application/json' }))
    expect(await screen.findByTestId('sponsor-bank-batch-info'))
      .toHaveTextContent('A batch takes at most 2 questions or 3 MB, whichever comes first.')
    expect(screen.getByTestId('bank-import-summary')).toHaveTextContent('3 questions in 2 batches')
    expect(screen.queryByTestId('bank-import-too-large')).toBeNull()
    expect(screen.getByTestId('bank-import-confirm')).toBeEnabled()
  })

  it('names the questions too large for one request and does not start (F-F11b)', async () => {
    const { processCalls } = server({ limits: { maxQuestions: 1000, maxPerAttempt: 100, importBatch: 2,
      importBatchBytes: 100 }, processes: { QB_QUIZ_IMPORT_CHECK: [CHECKED] } })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await screen.findByTestId('bank-list')
    await waitFor(() => expect(screen.getByTestId('bank-import')).toBeEnabled())
    await userEvent.upload(screen.getByTestId('bank-import-file'), new File([JSON.stringify(FILE)], 'beans.json',
      { type: 'application/json' }))
    expect(await screen.findByTestId('bank-import-too-large')).toHaveTextContent('Question 1, 2, 3 alone takes more than')
    expect(screen.getByTestId('bank-import-confirm')).toBeDisabled()
    expect(processCalls('QB_QUIZ_IMPORT_QUESTIONS')).toHaveLength(0)
    await expectAccessible()
  })

  it('stops at a refused batch, saying which and why; the batches before it stay', async () => {
    server({ limits: { maxQuestions: 1000, maxPerAttempt: 100, importBatch: 2 },
      processes: { QB_QUIZ_IMPORT_CHECK: [CHECKED], QB_QUIZ_IMPORT_QUESTIONS: [imported(8, 2),
        { status: 422, body: { detail: 'Refused', violations: [{ field: null, ruleCode: 'QB_QUIZ_TOO_MANY_QUESTIONS',
          message: 'A quiz has at most 3 questions.' }] } }] } })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await screen.findByTestId('bank-list')
    await waitFor(() => expect(screen.getByTestId('bank-import')).toBeEnabled())
    await userEvent.upload(screen.getByTestId('bank-import-file'), new File([JSON.stringify(FILE)], 'beans.json',
      { type: 'application/json' }))
    await userEvent.click(await screen.findByTestId('bank-import-confirm'))
    const problems = await screen.findByTestId('bank-import-problems')
    expect(problems).toHaveTextContent('Batch 2 of 2 was not imported. The 2 questions of the batches before it stay')
    expect(problems).toHaveTextContent('Importing the batch: A quiz has at most 3 questions.')
  })

  it('lists the import batches and undoes one, saying what was removed and what stayed', async () => {
    const { processCalls } = server({ imports: [
      { importId: 'i2', quizId: 'q1', questionCount: 2, importedAt: '2026-11-08T03:00:00Z', undoneAt: null,
        removedCount: null },
      { importId: 'i1', quizId: 'q1', questionCount: 5, importedAt: '2026-11-08T02:00:00Z',
        undoneAt: '2026-11-08T02:30:00Z', removedCount: 5 }],
    processes: { QB_QUESTION_IMPORT_UNDO: [{ status: 200, body: { output: { quizId: 'q1', revision: 8, removed: 1,
      kept: ['k9'] } } }] } })
    window.history.replaceState(null, '', '/quizzes/q1/questions')
    render(<App />)
    await screen.findByTestId('bank-list')
    const batches = await screen.findAllByTestId('bank-import-batch')
    expect(batches).toHaveLength(2)
    expect(batches[0]).toHaveTextContent('2 questions')
    expect(within(batches[1]).getByTestId('bank-import-batch-undone')).toHaveTextContent('5 removed')
    expect(within(batches[1]).queryByTestId('bank-import-batch-undo')).toBeNull()
    await userEvent.click(within(batches[0]).getByTestId('bank-import-batch-undo'))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(processCalls('QB_QUESTION_IMPORT_UNDO')).toEqual([{ quizId: 'q1', importId: 'i2',
      baseRevision: 7 }]))
    expect(await screen.findByTestId('bank-undo-result')).toHaveTextContent(
      '1 questions removed; 1 kept because they were changed.')
  })
})
