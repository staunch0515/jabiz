import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { reviewOf, reviewPath, routeOf } from '../frame/areas'
import { answerMessages } from '../qb/answer/messages'
import { reviewOutcome } from '../qb/answer/QuestionReview'
import { HeadsProvider } from '../frame/Header'
import type { AttemptResult } from '../qb/play'
import { currentPath } from '../qb/router'
import { openReviewFromResult, ReviewPage, ReviewView } from './ReviewPage'

/*
 * Q120c: the boards ③c Review, ③d ReviewWrong and ③e ReviewFail (artifact 1JTTSLyfTm81D6mgTVG5V1, version 175) as
 * assertions: their words, their order and their states, drawn from the boards' own ten questions.
 */

const EXPLAINED = '古树茶多长在海拔 1,200 米以上的山林里，和其他树木混生，有遮阴，昼夜温差大。'

/** The boards' ten questions: stem, multiple, options, correct (indexes), explanation. */
const BOARD: [string, boolean, string[], number[], string][] = [
  ['古树茶通常生长在怎样的环境里？', false, ['平原上集中成片的茶园', '海拔较高、有遮阴树的林间', '只在温室里', '沙漠绿洲'], [1], EXPLAINED],
  ['下面哪些是遮阴树对茶园的作用？', true, ['降低叶面温度', '让茶树长得更矮', '为鸟类和昆虫提供栖息地', '让茶叶颜色更深'], [0, 2],
    '遮阴树挡住正午的强光、给虫鸟安家，茶树因此少生病。它不会让茶树变矮，也不改变茶叶颜色。'],
  ['台地茶与古树茶相比，最主要的区别是什么？', false, ['茶叶颜色', '采摘季节完全不同', '种植密度与管理方式', '没有区别'], [2],
    '台地茶成行密植、修剪施肥，产量高；古树茶稀疏生长、少人管理。两者采摘季节大体相同。'],
  ['西双版纳属于哪种气候？', false, ['热带季风气候', '温带大陆性气候', '高原山地气候', '地中海气候'], [0], '西双版纳在北回归线以南，热带季风气候，一年分旱季和雨季。'],
  ['保护茶山的生物多样性，下面哪些做法有帮助？', true, ['大面积使用除草剂', '保留林下植被', '砍掉老茶树换新苗', '套种本地树种'], [1, 3],
    '林下植被和本地树种让茶山保持原来的样子；除草剂和砍老树正好相反。'],
  ['普洱春茶的头采一般在什么时候？', false, ['一月', '三月到四月', '七月', '十月以后'], [1], '春茶从三月开始，头采是一年里滋味最足的一批。'],
  ['海拔较高的茶山，茶叶通常有哪些特点？', true, ['昼夜温差大，内含物质积累多', '长得更快、产量更高', '香气更高', '发芽更晚'], [0, 2, 3],
    '山高气温低，茶树长得慢、发芽晚，但积累多、香气高；产量反而低。'],
  ['视频里，老茶农判断一棵茶树是不是古树，先看什么？', false, ['叶子的颜色', '树干的粗细和树皮', '树上挂的牌子', '树下的落叶'], [1],
    '视频 1:40 处：老茶农先摸树干，看粗细和树皮上的苔藓。'],
  ['雨季采的茶，和春茶比通常怎样？', false, ['滋味更厚', '滋味偏淡、产量大', '完全一样', '不能喝'], [1],
    '雨季茶树长得快，叶片含水多，滋味偏淡，但产量大、价格低。'],
  ['「山头茶」的说法，指的是什么？', false, ['茶叶来自山顶', '按产地的山头区分茶的风味', '山上随便采的茶', '一种茶具'], [1],
    '同是普洱，不同山头的土壤、海拔和树龄不同，风味也不同，所以按山头来叫。'],
]

/** ③c / ③d: nine right, the ninth not answered. */
const PASSED_CHOICES = [[1], [0, 2], [2], [0], [1, 3], [1], [0, 2, 3], [1], [], [1]]
/** ③e: the second missed C, the sixth and tenth wrong, the eighth not answered. */
const FAILED_CHOICES = [[1], [0], [2], [0], [1, 3], [0], [0, 2, 3], [], [1], [2]]

function attempt(choices: number[][], { explained = true, kind = 'QUIZ', status = 'COMPLETED' } = {}): AttemptResult {
  const result = BOARD.map(([, , , correct, explanation], i) => {
    const selected = choices[i].map((j) => j + 1)
    const right = selected.length === correct.length && correct.every((j) => selected.includes(j + 1))
    return { no: i + 1, selected, correct: correct.map((j) => j + 1), points: 5, earned: right ? 5 : 0,
      explanation: explained ? explanation : null }
  })
  const score = result.reduce((sum, r) => sum + r.earned, 0)
  return {
    attemptId: 'a-1', publicationId: 'p-1', name: '一片叶子背后的山', status, kind: kind as AttemptResult['kind'],
    deadline: null, serverTime: '2026-12-02T14:05:00Z', score, fullScore: 50, passScore: 40, passed: score >= 40,
    reward: null, rewardStatus: 'NONE',
    questions: BOARD.map(([stem, multiple, options], i) => ({ no: i + 1, stem, image: null, points: 5,
      options: options.map((text, j) => ({ no: j + 1, text, image: null })), selection: multiple ? 'MULTIPLE' : 'SINGLE' })),
    result, rewardMethod: 'PLATFORM', cash: null, redeem: null, digital: null,
  } as AttemptResult
}

const SPONSOR = '云岭茶舍（样板）'

function draw(data: AttemptResult, { onlyWrong = false, sponsor = SPONSOR as string | null } = {}) {
  return render(<HeadsProvider><ReviewView attempt={data} sponsor={sponsor} avatar={null} quizName={data.name}
    onlyWrong={onlyWrong} /></HeadsProvider>)
}

const questions = () => screen.queryAllByTestId('review-question')
const tagOf = (q: HTMLElement) => within(q).getByTestId('review-question-tag').textContent
const options = (q: HTMLElement) => within(q).getAllByTestId('review-option')

beforeEach(async () => {
  await i18next.changeLanguage('zh')
  window.history.replaceState(null, '', '/result/a-1/review')
})
afterEach(() => vi.restoreAllMocks())

describe('the review outcome', () => {
  const view = { options: [1, 2, 3, 4].map((no) => ({ no, text: null, image: null })) }
  it('is right, none, missed (with the letters left out, in the order shown) or wrong', () => {
    expect(reviewOutcome({ selected: [1, 3], correct: [3, 1] }, view)).toEqual({ kind: 'right' })
    expect(reviewOutcome({ selected: [], correct: [2] }, view)).toEqual({ kind: 'none' })
    expect(reviewOutcome({ selected: [2], correct: [1, 2, 3] }, view)).toEqual({ kind: 'missed', letters: ['A', 'C'] })
    // Left some out but chose a wrong one too: wrong, not "missed".
    expect(reviewOutcome({ selected: [2, 4], correct: [1, 2] }, view)).toEqual({ kind: 'wrong' })
    expect(reviewOutcome({ selected: [1], correct: [2] }, view)).toEqual({ kind: 'wrong' })
    // The letters follow the order the options were shown in.
    const shuffled = { options: [3, 1, 2].map((no) => ({ no, text: null, image: null })) }
    expect(reviewOutcome({ selected: [1], correct: [1, 3] }, shuffled)).toEqual({ kind: 'missed', letters: ['A'] })
  })
})

describe('③c Review: every question', () => {
  it('has the first row, the title and the score, the tabs and the counts', async () => {
    const { container } = draw(attempt(PASSED_CHOICES))
    // No ‹ in the first row (the requester's decision of 12-03, prototype v209).
    expect(screen.queryByTestId('review-back')).toBeNull()
    expect(within(screen.getByTestId('review-head')).queryAllByRole('button')).toHaveLength(0)
    expect(screen.getByTestId('review-sponsor-name')).toHaveTextContent(SPONSOR)
    expect(screen.getByTestId('review-quiz-name')).toHaveTextContent('一片叶子背后的山')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('答案解析')
    expect(screen.getByTestId('review-score')).toHaveTextContent('45 / 50 分 · 合格')
    const tabs = within(screen.getByRole('tablist', { name: '看哪些题' })).getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['全部 10', '答错和没答 1'])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('review-counts')).toHaveTextContent(/^答对 9 · 没答 1$/)
    await expectAccessible(container)
  })

  it('lists the ten questions in order, each with its head, tag, stem, options and explanation', () => {
    draw(attempt(PASSED_CHOICES))
    const all = questions()
    expect(all).toHaveLength(10)
    expect(all.map((q) => within(q).getByTestId('review-stem').textContent)).toEqual(BOARD.map(([stem]) => stem))
    expect(within(all[0]).getByTestId('review-question-head')).toHaveTextContent('第 1 题 · 单选 · 5 分')
    expect(within(all[1]).getByTestId('review-question-head')).toHaveTextContent('第 2 题 · 多选 · 5 分')
    expect(all[0]).toHaveAccessibleName('第 1 题，答对')
    expect(tagOf(all[0])).toBe('答对 +5')
    // The first: B chosen and right; the others plain.
    expect(options(all[0]).map((o) => o.dataset.mark)).toEqual(['plain', 'mine-right', 'plain', 'plain'])
    expect(within(options(all[0])[1]).getByTestId('review-option-note')).toHaveTextContent('你选的')
    expect(options(all[0])[1]).toHaveTextContent('海拔较高、有遮阴树的林间')
    // The ninth, not answered: B is the correct answer.
    expect(all[8]).toHaveAccessibleName('第 9 题，没答')
    expect(tagOf(all[8])).toBe('没答 · 0 分')
    expect(options(all[8]).map((o) => o.dataset.mark)).toEqual(['plain', 'correct', 'plain', 'plain'])
    expect(within(options(all[8])[1]).getByTestId('review-option-note')).toHaveTextContent('正确答案')
    const explanation = within(all[0]).getByTestId('review-explanation')
    expect(explanation).toHaveTextContent(`解析${EXPLAINED}`)
  })

  it('ends with who wrote the explanations and the way back to the result', () => {
    draw(attempt(PASSED_CHOICES))
    expect(screen.getByTestId('review-author')).toHaveTextContent(`解析由${SPONSOR}写`)
    const back = screen.getByTestId('review-to-result')
    expect(back).toHaveTextContent('回到答完页')
    expect(back).toHaveAttribute('href', '/result/a-1')
  })

  it('goes back to the result: the browser back when opened from it, else to its address', async () => {
    draw(attempt(PASSED_CHOICES))
    await userEvent.click(screen.getByTestId('review-to-result'))
    expect(currentPath()).toBe('/result/a-1')
    window.history.replaceState({ qbDepth: 1 }, '', '/result/a-1/review')
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {})
    openReviewFromResult('a-1')
    await userEvent.click(screen.getByTestId('review-to-result'))
    expect(back).toHaveBeenCalled()
  })
})

describe('③d ReviewWrong: only the wrong and unanswered', () => {
  it('shows only the ninth question, the second tab chosen', () => {
    draw(attempt(PASSED_CHOICES), { onlyWrong: true })
    expect(screen.getByTestId('review-tab-wrong')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('review-tab-all')).toHaveAttribute('aria-selected', 'false')
    expect(questions()).toHaveLength(1)
    expect(within(questions()[0]).getByTestId('review-question-head')).toHaveTextContent('第 9 题')
    expect(screen.getByTestId('review-counts')).toHaveTextContent('答对 9 · 没答 1')
  })

  it('changes tab in the address, without a new entry in the history', async () => {
    draw(attempt(PASSED_CHOICES))
    const length = window.history.length
    await userEvent.click(screen.getByTestId('review-tab-wrong'))
    expect(window.location.search).toBe('?show=wrong')
    await userEvent.click(screen.getByTestId('review-tab-all'))
    expect(window.location.search).toBe('')
    expect(window.history.length).toBe(length)
  })
})

describe('③e ReviewFail: not passed', () => {
  it('says not passed, counts all three, and marks missed and wrong answers', async () => {
    const { container } = draw(attempt(FAILED_CHOICES), { onlyWrong: true })
    expect(screen.getByTestId('review-score')).toHaveTextContent('30 / 50 分 · 没合格')
    expect(screen.getByTestId('review-counts')).toHaveTextContent(/^答对 6 · 答错 3 · 没答 1$/)
    expect(screen.getByTestId('review-tab-wrong')).toHaveTextContent('答错和没答 4')
    const shown = questions()
    expect(shown.map((q) => within(q).getByTestId('review-question-head').textContent?.split(' · ')[0]))
      .toEqual(['第 2 题', '第 6 题', '第 8 题', '第 10 题'])
    // The second: A chosen (right), C left out.
    expect(tagOf(shown[0])).toBe('少选了 C · 0 分')
    expect(shown[0]).toHaveAccessibleName('第 2 题，答错')
    expect(options(shown[0]).map((o) => o.dataset.mark)).toEqual(['mine-right', 'plain', 'correct', 'plain'])
    // The sixth: A chosen and wrong, B the correct answer.
    expect(tagOf(shown[1])).toBe('答错 · 0 分')
    expect(options(shown[1]).map((o) => o.dataset.mark)).toEqual(['mine-wrong', 'correct', 'plain', 'plain'])
    expect(within(options(shown[1])[0]).getByTestId('review-option-note')).toHaveTextContent('你选的')
    expect(tagOf(shown[2])).toBe('没答 · 0 分')
    await expectAccessible(container)
  })
})

describe('the other states', () => {
  it('has one tab only when every answer was right (㉕f)', () => {
    draw(attempt(BOARD.map(([, , , correct]) => correct)), { onlyWrong: true })
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['全部 10'])
    expect(questions()).toHaveLength(10)
    // Q123a ㉕f: every answer right, the line says so ("5 题全对" on the board) instead of the counts.
    expect(screen.getByTestId('review-counts')).toHaveTextContent(/^10 题全对$/)
    expect(screen.getByTestId('review-all-right')).toBeInTheDocument()
  })

  it('leaves out the explanation and its author where there is none, and the Sponsor when unknown', () => {
    draw(attempt(PASSED_CHOICES, { explained: false }))
    expect(screen.queryByTestId('review-explanation')).toBeNull()
    expect(screen.queryByTestId('review-author')).toBeNull()
    vi.restoreAllMocks()
  })

  it('has no Sponsor in the first row nor at the end when the publication cannot be read', () => {
    draw(attempt(PASSED_CHOICES), { sponsor: null })
    expect(screen.queryByTestId('review-sponsor-name')).toBeNull()
    expect(screen.queryByTestId('review-author')).toBeNull()
    expect(screen.getByTestId('review-quiz-name')).toHaveTextContent('一片叶子背后的山')
  })
})

describe('the page', () => {
  function json(status: number, body: unknown) {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }
  function serve(answer: () => Response | Promise<Response>, publication: Record<string, unknown> = {}) {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
      const path = new URL(request.url, window.location.origin).pathname
      if (path.includes('QB_ATTEMPT_RESULT')) return answer()
      if (path === '/api/queries/qb.app.publication') {
        return json(200, { items: [{ publicationId: 'p-1', name: '一片叶子背后的山', sponsorCompany: SPONSOR, ...publication }],
          offset: 0, limit: 1 })
      }
      return json(404, {})
    })
  }
  const wrap = (node: ReactNode) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return render(<QueryClientProvider client={client}><HeadsProvider>{node}</HeadsProvider></QueryClientProvider>)
  }

  it('shows grey placeholders while reading, then the review with the Sponsor', async () => {
    let answer: (r: Response) => void = () => {}
    serve(() => new Promise<Response>((resolve) => { answer = resolve }))
    wrap(<ReviewPage attemptId="a-1" />)
    expect(screen.getByTestId('review-loading').querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0)
    answer(json(200, { output: attempt(PASSED_CHOICES) }))
    expect(await screen.findByTestId('review')).toBeInTheDocument()
    expect(await screen.findByTestId('review-author')).toHaveTextContent(`解析由${SPONSOR}写`)
  })

  it('㊹f: the platform\'s own quiz reads as the platform\'s: its square mark and name, "解析由好好学习吧写", no ‹', async () => {
    serve(() => json(200, { output: attempt(PASSED_CHOICES) }), { sponsorCompany: 'Official Co', treeOwnerKind: 'PLATFORM' })
    wrap(<ReviewPage attemptId="a-1" />)
    expect(await screen.findByTestId('review-sponsor-name')).toHaveTextContent(/^好好学习吧$/)
    const head = screen.getByTestId('review-head')
    expect(within(head).getByTestId('brand-mark')).toBeInTheDocument()
    expect(within(head).queryByTestId('sponsor-initial')).toBeNull()
    expect(head).not.toHaveTextContent('‹')
    expect(within(head).queryByRole('link')).toBeNull()
    expect(screen.getByTestId('review-author')).toHaveTextContent(/^解析由好好学习吧写$/)
    expect(document.body).not.toHaveTextContent('Official Co')
  })

  it('sends a survey and an attempt not finished to the result page', async () => {
    serve(() => json(200, { output: attempt(PASSED_CHOICES, { kind: 'SURVEY' }) }))
    wrap(<ReviewPage attemptId="a-1" />)
    await waitFor(() => expect(currentPath()).toBe('/result/a-1'))
    vi.restoreAllMocks()
    window.history.replaceState(null, '', '/result/a-1/review')
    serve(() => json(200, { output: attempt(PASSED_CHOICES, { status: 'IN_PROGRESS' }) }))
    wrap(<ReviewPage attemptId="a-1" />)
    await waitFor(() => expect(currentPath()).toBe('/result/a-1'))
  })

  it('says not found for another taker\'s attempt or none', async () => {
    serve(() => json(404, { code: 'NOT_FOUND', title: 'Not found', status: 404 }))
    wrap(<ReviewPage attemptId="a-1" />)
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.queryByTestId('review')).toBeNull()
  })
})

describe('the address', () => {
  it('is a page of "Answered"', () => {
    expect(reviewPath('a 1')).toBe('/result/a%201/review')
    expect(reviewPath('a-1', true)).toBe('/result/a-1/review?show=wrong')
    expect(reviewOf('/result/a%201/review')).toBe('a 1')
    expect(reviewOf('/result/a-1')).toBeNull()
    expect(routeOf('/result/a-1/review')).toEqual({ page: 'review', area: 'history', nav: true })
  })

  it('has its words in every language', () => {
    for (const language of ['en', 'zh', 'ja'] as const) {
      const review = answerMessages[language].review
      expect(review.title).toBeTruthy()
      expect(review.tag.missed).toContain('{{letters}}')
      expect(review.author).toContain('{{sponsor}}')
    }
  })
})
