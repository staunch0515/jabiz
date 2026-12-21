import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { sourceHash } from './languages'
import { ranges, tidy } from './TranslateView'
import { tipText } from '../test/infoTips'

/**
 * Board S9t (QuizEditTranslate, canvas MoDRs 1796781074-7c80), in Chinese: the quiz editor with English shown. Only
 * what is translated in the outline (「名称、简介与封面」✓, 「资料 · 2 份用中文」, 「题目 · 差 2」), where products are
 * translated and what a version saved now leaves out; 「English：42 处里已译 40 · 还没译 1 · 原文改过 1」, 「全部 / 要处理的
 * 2」 and 「AI 翻译这 2 处」; question 7 side by side (题干 changed since its English, 解析 not translated yet), the
 * limits, 「看全部 10 题的英文」, what is done folded, and question 7 on the phone in English.
 */
function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
const rows = (items: Record<string, unknown>[]) =>
  json(200, { items: items.map((attributes, i) => ({ id: String(i), version: 1, attributes })), offset: 0, limit: 100 })

const TITLE = '一片叶子背后的山'
const INTRO = '跟着一片茶叶，从古茶树走到茶杯。'
const QUIZ = {
  quizId: 'q1', ownerId: 'u2', title: TITLE, language: 'zh', intro: INTRO, cover: 'f-cover', timeLimitSec: 300,
  status: 'VERSIONED', removed: false, aiGenerated: false, latestVersionNo: 3, versionLabel: 'v3', revision: 7,
  editedAt: '2026-12-02T05:00:00Z', changedSinceVersion: true, questionCount: 10, materialCount: 3, clonedFrom: null,
  translationLanguages: 'ja,en', kind: 'QUIZ',
}
const MATERIALS = [
  { materialId: 'm1', quizId: 'q1', seq: 1, kind: 'VIDEO_LINK', title: '古茶树', description: null, body: null,
    url: 'https://example.com/v', pdf: null, audio: null },
  { materialId: 'm2', quizId: 'q1', seq: 2, kind: 'ARTICLE', title: '遮阴树', description: null, body: '正文',
    url: null, pdf: null, audio: null },
  { materialId: 'm3', quizId: 'q1', seq: 3, kind: 'ARTICLE', title: '鸟和虫', description: null, body: '正文',
    url: null, pdf: null, audio: null },
]
const VARIANTS = [
  { materialId: 'm1en', quizId: 'q1', seq: 4, kind: 'VIDEO_LINK', title: 'Old tea trees', description: null,
    body: null, url: 'https://example.com/v-en', pdf: null, audio: null, variantOf: 'm1', language: 'en' },
]
const EN = ['Shade trees fertilize the tea trees',
  'They block harsh sun, their fallen leaves feed the soil, and they bring birds and insects that eat pests',
  'Shade trees make tea trees grow faster', 'Shade trees have nothing to do with it']
const ZH = ['遮阴树会给茶树施肥', '挡强光、落叶成养分、引来吃害虫的鸟和虫', '遮阴树让茶树长得更快', '和遮阴树没有关系']
const STEM = '遮阴树为什么能让古茶树更健康？'
const STEM_EN = 'Why are shade trees good for old tea trees?'
const EXPLANATION = '遮阴树挡住正午的强光，落叶变成养分，还引来吃害虫的鸟和虫，古茶树因此长得慢而稳，滋味也更厚。'

/** Question 7 as `qb.sponsor.quiz-translations` answers: its text out of date, its explanation not translated. */
function seven(pending = true) {
  return { questionId: 'k7', questionNo: 7, stem: STEM, image: null, stemText: STEM_EN,
    stemState: pending ? 'stale' : 'done', stemBy: 'SPONSOR', ownImage: null,
    options: JSON.stringify(ZH.map((text, i) => ({ optionId: `k7o${i + 1}`, no: i + 1, text, image: null,
      translation: EN[i], state: 'done', by: 'SPONSOR', ownImage: null }))),
    explanation: EXPLANATION, explanationText: null, explanationState: pending ? 'missing' : 'done',
    explanationBy: null, pending: pending ? 2 : 0 }
}
function other(no: number) {
  return { questionId: `k${no}`, questionNo: no, stem: `第 ${no} 个问题？`, image: null, stemText: `Question ${no}?`,
    stemState: 'done', stemBy: 'SPONSOR', ownImage: null, options: JSON.stringify([
      { optionId: `k${no}o1`, no: 1, text: '是', image: null, translation: 'Yes', state: 'done', by: null, ownImage: null },
      { optionId: `k${no}o2`, no: 2, text: '否', image: null, translation: 'No', state: 'done', by: null, ownImage: null }]),
    explanation: null, explanationText: null, explanationState: 'none', explanationBy: null, pending: 0 }
}

interface Over {
  /** English lacks nothing (question 7 translated, the counts 0). */
  complete?: boolean
  /** The counts read after this many saves are those of an English that lacks nothing. */
  completeAfterSaves?: number
  processes?: Record<string, { status: number; body: unknown }>
}

function server(hashes: { title: string; intro: string }, over: Over = {}) {
  const posted: { path: string; body: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (request.method === 'POST') posted.push({ path, body })
    const process = /^\/api\/processes\/([A-Z_]+)\/latest$/.exec(path)
    if (process) {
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
        return json(200, { id: 'q1', version: 1, attributes: QUIZ })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbMaterial/query':
        return rows([...MATERIALS, ...VARIANTS])
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbMaterialImage/query':
        return rows([])
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbContentTranslation/query':
        return rows(['ja', 'en'].flatMap((language) => [
          { translationId: `t-${language}-title`, quizId: 'q1', language, elementKey: 'quiz.title',
            text: language === 'en' ? 'A Leaf, and the Mountain Behind It' : '一枚の葉の向こうの山', image: null,
            sourceHash: hashes.title },
          { translationId: `t-${language}-intro`, quizId: 'q1', language, elementKey: 'quiz.intro',
            text: language === 'en' ? 'Follow a tea leaf from an old tree to the cup.' : '一枚の茶葉を追って。',
            image: null, sourceHash: hashes.intro }]))
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:material-kind':
        return json(200, [{ code: 'VIDEO_LINK', label: '视频' }, { code: 'ARTICLE', label: '文章' }])
      case '/api/queries/qb.sponsor.quiz-translation-progress': {
        const complete = over.complete || (over.completeAfterSaves !== undefined && posted
          .filter((p) => p.path === '/api/processes/QB_TRANSLATION_SAVE/latest').length >= over.completeAfterSaves)
        return json(200, { items: [
          { language: 'en', missing: complete ? 0 : 1, stale: complete ? 0 : 1, done: complete ? 42 : 40 },
          { language: 'ja', missing: 0, stale: 0, done: 42 }], offset: 0, limit: 10 })
      }
      case '/api/queries/qb.sponsor.quiz-translations': {
        const params = (body?.params ?? {}) as { untranslated?: boolean }
        const all = Array.from({ length: 10 }, (_, i) => (i === 6 ? seven(!over.complete) : other(i + 1)))
          .filter((row) => !params.untranslated || row.pending > 0)
        const offset = Number(body?.offset ?? 0)
        const limit = Number(body?.limit ?? 50)
        return json(200, { items: all.slice(offset, offset + limit), offset, limit, total: all.length })
      }
      case '/api/queries/qb.sponsor.quiz-question-groups':
        return json(200, { items: [{ groupId: 'g1', name: '茶山与产区', seq: 1, questionCount: 6 },
          { groupId: 'UNGROUPED', name: '', seq: 99, questionCount: 4 }], offset: 0, limit: 200 })
      case '/api/queries/qb.sponsor.quiz-question-summary':
        return json(200, { items: [{ quizId: 'q1', questionCount: 10, fullScore: 50, singleCount: 10, multipleCount: 0,
          unmarkedCount: 0, minPoints: 5, maxPoints: 5, unexplainedCount: 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.quiz-changes':
        return json(200, { items: [{ quizId: 'q1', changedPlaces: 1 }], offset: 0, limit: 20 })
      case '/api/queries/qb.sponsor.quiz-versions':
        return json(200, { items: [], offset: 0, limit: 100 })
      case '/api/queries/qb.sponsor.ai-usage':
        return json(200, { items: [{ month: '2026-12', enabled: true, jobs: 0, failedJobs: 0, inputTokens: 0,
          outputTokens: 0, monthlyTokens: 2000000, reservedTokens: 0, remainingTokens: 2000000, dailyJobs: 20,
          jobsToday: 0, monthEnds: '2026-12-31T15:00:00Z', dayEnds: '2026-12-02T15:00:00Z' }], offset: 0, limit: 1 })
      case '/api/queries/qb.sponsor.ai-jobs':
        return json(200, { items: [], offset: 0, limit: 1 })
      default:
        return json(404, {})
    }
  })
  const processCalls = (name: string) =>
    posted.filter((p) => p.path === `/api/processes/${name}/latest`).map((p) => p.body)
  const translationQueries = () => posted.filter((p) => p.path === '/api/queries/qb.sponsor.quiz-translations')
    .map((p) => p.body).filter((b) => b.limit !== 3)
  return { processCalls, translationQueries }
}

const edit = (revision: number) => ({ status: 200, body: { output: { quizId: 'q1', revision,
  editedAt: '2026-12-02T06:00:00Z', itemId: null, partIds: [] } } })

let hashes: { title: string; intro: string }
beforeAll(async () => {
  configureClient({ entry: 'sponsor' })
  await changeLanguage('zh')
  hashes = { title: (await sourceHash(TITLE))!, intro: (await sourceHash(INTRO))! }
})
afterAll(() => changeLanguage('en'))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
  window.history.replaceState(null, '', '/quizzes/q1')
})
afterEach(() => vi.restoreAllMocks())

const text = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim()

/** The editor in English, as the board opens it. */
async function inEnglish() {
  const chip = await screen.findByTestId('editor-language-en')
  await waitFor(() => expect(chip).toHaveTextContent('English · 差 2 处'))
  await userEvent.click(chip)
  return screen.findByTestId('translate-view')
}

describe('board S9t: the quiz editor in English', () => {
  it('draws the outline, the line, the filter and question 7 side by side as the board does', async () => {
    server(hashes)
    render(<App />)
    const view = await inEnglish()
    // The head: English chosen, its own preview, the version as in S9.
    expect(screen.getByTestId('editor-language-en')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('preview-open')).toHaveTextContent('用英文答一遍')
    expect(screen.getByTestId('preview-open')).toHaveAttribute('href', expect.stringContaining('?language=en'))
    expect(screen.getByTestId('save-version')).toHaveTextContent('存成第 4 版')

    // The outline: only what is translated, each with what it lacks.
    const outline = screen.getByTestId('editor-outline')
    expect(outline).toHaveAccessibleName('这个知识问答的各节（English）')
    expect(within(outline).getAllByRole('link').map(text)).toEqual(['名称、简介与封面', '资料 2 份用中文', '题目 差 2'])
    expect(within(outline).getByTestId('outline-questions')).toHaveAttribute('aria-current', 'step')
    // Decision 1 (aced): the sentence under the outline is behind the page title's ⓘ.
    expect(within(outline.parentElement!).queryByText(/商品的英文/)).toBeNull()
    expect(tipText('translate-elsewhere')).toBe('商品的英文在「云岭茶舍 › 商品」里写（打开商品，用上面的语言切换）；主题词和版本不用译。')
    expect(screen.getByTestId('translate-left-out')).toHaveTextContent(
      'English 还差 2 处。现在存成第 4 版，English 不进这一版，发布里就选不到 English；中文、日本語照常。')

    // The line, the filter (only what needs doing, at first) and the AI.
    await waitFor(() => expect(within(view).getByTestId('translate-line'))
      .toHaveTextContent('English：42 处里已译 40 · 还没译 1 · 原文改过 1'))
    expect(text(within(view).getByTestId('translate-line').querySelector('b'))).toBe('42 处')
    expect(within(view).getByTestId('translate-filter-all')).toHaveAttribute('aria-pressed', 'false')
    expect(within(view).getByTestId('translate-filter-pending')).toHaveTextContent('要处理的 2')
    expect(within(view).getByTestId('translate-filter-pending')).toHaveAttribute('aria-pressed', 'true')
    expect(await within(view).findByTestId('ai-translate-generate')).toHaveTextContent('AI 翻译这 2 处')

    // The parts before the questions, folded with what they hold.
    await waitFor(() => expect(screen.getByTestId('summary-quiz'))
      .toHaveTextContent('A Leaf, and the Mountain Behind It · 简介已译 · 封面用中文的那张'))
    expect(screen.getByTestId('summary-materials'))
      .toHaveTextContent('视频有英文版（自己的一份） · 文章 2 份没有英文版，选 English 的学者看到中文的')
    expect(screen.getByTestId('tab-quiz')).toHaveTextContent('改')

    // The questions: only question 7.
    expect(screen.getByTestId('tab-questions')).toHaveTextContent('题目 · English')
    await waitFor(() => expect(screen.getByTestId('line-questions')).toHaveTextContent('10 题 · 只看要处理的：第 7 题'))
    const question = await screen.findByTestId('translate-question')
    expect(question).toHaveAttribute('data-no', '7')
    expect(within(question).getByRole('heading', { name: '第 7 题' })).toBeInTheDocument()
    expect(within(question).getByTestId('translate-question-state')).toHaveTextContent('原文改过 1 · 还没译 1')
    const table = within(question).getByRole('table', { name: '第 7 题的中文与英文' })
    expect(within(table).getAllByRole('columnheader').map(text)).toEqual(['位置', '中文（原文）', 'English'])
    const rowsOf = within(table).getAllByTestId('translation-text')
    expect(rowsOf.map((row) => text(within(row).getByRole('rowheader')))).toEqual(['题干', 'A', 'B', 'C', 'D', '解析'])
    expect(rowsOf.map((row) => row.dataset.state)).toEqual(['stale', 'done', 'done', 'done', 'done', 'missing'])
    const stem = rowsOf[0]
    expect(within(stem).getByTestId('translation-source')).toHaveTextContent(`${STEM}改过`)
    expect(within(stem).getByTestId('translation-input')).toHaveValue(STEM_EN)
    expect(within(stem).getByTestId('translation-input')).toHaveAccessibleName('题干 的英文')
    expect(within(stem).getByTestId('translation-stale-note')).toHaveTextContent('中文在这次英文之后改过，看英文要不要跟着改')
    expect(within(stem).getByTestId('translation-keep')).toHaveTextContent('英文不用改')
    expect(within(rowsOf[5]).getByTestId('translation-input')).toHaveValue('')
    expect(within(rowsOf[5]).getByTestId('translation-input')).toHaveAttribute('placeholder', '还没译')
    expect(within(rowsOf[5]).getByTestId('translation-input')).toHaveAttribute('maxlength', '2000')
    expect(within(rowsOf[1]).getByTestId('translation-input')).toHaveAttribute('maxlength', '300')
    expect(within(rowsOf[1]).queryByTestId('translation-keep')).toBeNull()
    // S0i (QuizEditTranslate): the limits are behind the ⓘ after 「题目 · English」.
    expect(screen.queryByTestId('translate-limits')).toBeNull()
    expect(tipText('translate-questions-tip')).toBe('每处至多同原文的字数上限（题干 1,000 字、选项 300 字、'
      + '解析 2,000 字）。改了自动存进草稿；只有填了、而且原文没再改过的，才算译好。')
    expect(screen.getByTestId('translate-show-all')).toHaveTextContent('看全部 10 题的英文')

    // What is done, folded after the questions.
    expect(screen.getByTestId('summary-done')).toHaveTextContent('第 1–6、8–10 题 · 名称、简介 · 共 40 处；点「全部」看、也能改')
    expect(screen.getByTestId('translate-done')).toHaveTextContent('已译好的')
    expect(screen.getByTestId('translate-done')).toHaveTextContent('看')

    // The phone: question 7 in English.
    const phone = screen.getByTestId('editor-question-phone')
    expect(phone).toHaveAccessibleName('学者答题时看到的第 7 题（English）')
    expect(within(phone).getByTestId('phone-stem')).toHaveTextContent(STEM_EN)
    expect(within(phone).getAllByTestId('phone-option').map(text)).toEqual(EN.map((e, i) => `${'ABCD'[i]} ${e}`))
    expect(within(phone).getByText('Next')).toBeInTheDocument()
    expect(within(phone).getByTestId('phone-caption'))
      .toHaveTextContent('跟着左边的英文变；没译的那处，这里写「还没译」，学者在这一版里看不到 English。')
    await expectAccessible()
  })

  it('keeps an English text whose Chinese changed, and saves a new one when its box is left', async () => {
    const { processCalls } = server(hashes, { completeAfterSaves: 2, processes: { QB_TRANSLATION_SAVE: edit(8) } })
    render(<App />)
    await inEnglish()
    const question = await screen.findByTestId('translate-question')
    const [stem, , , , , explanation] = within(question).getAllByTestId('translation-text')

    // 「英文不用改」: the same text again, which records the present Chinese.
    await userEvent.click(within(stem).getByTestId('translation-keep'))
    await waitFor(() => expect(stem).toHaveAttribute('data-state', 'done'))
    expect(processCalls('QB_TRANSLATION_SAVE')).toEqual([{ quizId: 'q1', language: 'en', baseRevision: 7,
      entries: [{ key: 'question:k7.stem', text: STEM_EN }] }])
    expect(within(stem).queryByTestId('translation-keep')).toBeNull()
    expect(within(question).getByTestId('translate-question-state')).toHaveTextContent('还没译 1')

    // The explanation, typed and left: saved by itself, no save button.
    const box = within(explanation).getByTestId('translation-input')
    await userEvent.type(box, 'Shade trees block the noon sun.')
    expect(processCalls('QB_TRANSLATION_SAVE')).toHaveLength(1)
    await userEvent.tab()
    await waitFor(() => expect(explanation).toHaveAttribute('data-state', 'done'))
    expect(processCalls('QB_TRANSLATION_SAVE').at(-1)).toEqual({ quizId: 'q1', language: 'en', baseRevision: 8,
      entries: [{ key: 'question:k7.explanation', text: 'Shade trees block the noon sun.' }] })
    expect(within(question).getByTestId('translate-question-state')).toHaveTextContent('译好了')
    // English now lacks nothing, and the question stays where it was until the filter is chosen again.
    await waitFor(() => expect(screen.getByTestId('translate-line')).toHaveTextContent('还没译 0 · 原文改过 0'))
    expect(screen.getAllByTestId('translate-question')).toHaveLength(1)
    expect(screen.getByTestId('translate-filter-pending')).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows every question under 「全部」 and from 「看全部 10 题的英文」', async () => {
    const { translationQueries } = server(hashes)
    render(<App />)
    await inEnglish()
    await screen.findByTestId('translate-question')
    expect(translationQueries().at(-1)).toEqual({ params: { quizId: 'q1', language: 'en', untranslated: true },
      offset: 0, limit: 50, count: true })
    await userEvent.click(screen.getByTestId('translate-show-all'))
    await waitFor(() => expect(screen.getAllByTestId('translate-question')).toHaveLength(10))
    expect(translationQueries().at(-1)).toEqual({ params: { quizId: 'q1', language: 'en' }, offset: 0, limit: 50,
      count: true })
    expect(screen.getByTestId('translate-filter-all')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('line-questions')).toHaveTextContent(/^10 题$/)
    expect(screen.queryByTestId('translate-show-all')).toBeNull()
    expect(screen.queryByTestId('translate-done')).toBeNull()
    await userEvent.click(screen.getByTestId('translate-filter-pending'))
    await waitFor(() => expect(screen.getAllByTestId('translate-question')).toHaveLength(1))
  })

  it('QB2: opened from the bank page with a group chosen, reads only that group\'s questions', async () => {
    window.history.replaceState(null, '', '/quizzes/q1?group=g1')
    const { translationQueries } = server(hashes)
    render(<App />)
    await inEnglish()
    await screen.findByTestId('translate-question')
    await waitFor(() => expect(screen.getByTestId('translate-group')).toHaveTextContent('茶山与产区'))
    expect(translationQueries().at(-1)).toEqual({ params: { quizId: 'q1', language: 'en', untranslated: true,
      groupId: 'g1' }, offset: 0, limit: 50, count: true })
  })

  it('shows everything when English lacks nothing, and says nothing is left out', async () => {
    server(hashes, { complete: true })
    render(<App />)
    const chip = await screen.findByTestId('editor-language-en')
    await waitFor(() => expect(chip).toHaveAttribute('data-left', '0'))
    expect(chip).toHaveTextContent(/^English$/)
    await userEvent.click(chip)
    await waitFor(() => expect(screen.getByTestId('translate-line'))
      .toHaveTextContent('English：42 处里已译 42 · 还没译 0 · 原文改过 0'))
    expect(screen.getByTestId('translate-filter-all')).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(screen.getAllByTestId('translate-question')).toHaveLength(10))
    expect(screen.queryByTestId('translate-left-out')).toBeNull()
    expect(text(within(screen.getByTestId('editor-outline')).getByTestId('outline-questions'))).toBe('题目')
    expect(screen.getByTestId('ai-translate-generate')).toHaveTextContent('AI 翻译')
    expect(screen.getByTestId('editor-question-phone')).toBeInTheDocument()
    expect(screen.getByTestId('phone-caption')).toHaveTextContent(/^跟着左边的英文变。$/)
  })

  it('asks the AI for the texts to do, as the dialog always did', async () => {
    const { processCalls } = server(hashes, { processes: { QB_AI_TRANSLATE_REQUEST: { status: 200, body: { output: {
      aiJobId: 'j2', externalJobId: 'x2', status: 'QUEUED', estimatedTokens: 1000 } } } } })
    render(<App />)
    await inEnglish()
    await userEvent.click(await screen.findByTestId('ai-translate-generate'))
    const dialog = await screen.findByTestId('ai-translate-dialog')
    await userEvent.click(within(dialog).getByTestId('ai-translate-submit'))
    await waitFor(() => expect(processCalls('QB_AI_TRANSLATE_REQUEST')).toEqual([{ quizId: 'q1', language: 'en',
      all: false, aiNoticeVersionNo: null }]))
  })
})

describe('the words around the names', () => {
  it('drops a space only between two Chinese or Japanese characters', () => {
    expect(tidy('日本語 还差 2 处')).toBe('日本語还差 2 处')
    expect(tidy('English 还差 2 处，选不到 English；中文、日本語照常')).toBe('English 还差 2 处，选不到 English；中文、日本語照常')
    expect(tidy('选不到 日本語；')).toBe('选不到日本語；')
  })

  it('writes question numbers as ranges', () => {
    expect(ranges([1, 2, 3, 4, 5, 6, 8, 9, 10], '、')).toBe('1–6、8–10')
    expect(ranges([3], '、')).toBe('3')
    expect(ranges([], '、')).toBe('')
  })
})
