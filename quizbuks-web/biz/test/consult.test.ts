import { describe, expect, it } from 'vitest'
import { CONSULT_ROUND_KEY, CONSULT_VISITOR_KEY, consultView, parseTurn, readRound, visitorKeyOf, withCount,
  writesBelow } from '../src/assets/site.js'

/* B11 (boards AiStates, AiPhoneStates): what the drawer shows of a round as the platform reads it. */

const question = (text: string, options: string[], extra = {}) => JSON.stringify({ kind: 'QUESTION', text, options, ...extra })
const OPENING = question('你做什么行业？', ['餐饮', '零售与自有品牌', '美容美发与健身', '教育培训', 'B2B 软件与服务', '其他行业（在下面写）'])
const PLAN = JSON.stringify({ kind: 'PLAN', text: '好，方案在这里：', options: [], cases: ['茶与农产品'],
  steps: [{ area: 'QUIZ', text: '一段视频加 3 题。' }, { area: 'NOPE', text: 'x' }] })
const ai = (seq: number, body: string) => ({ seq, role: 'AI', body, state: null })
const me = (seq: number, body: string, state = 'ANSWERED') => ({ seq, role: 'PERSON', body, state })

function store(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial))
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k), map }
}

describe('the AI\'s turns', () => {
  it('reads a question and a plan, keeping only the platform\'s areas', () => {
    expect(parseTurn(OPENING)?.options).toHaveLength(6)
    const plan = parseTurn(PLAN)!
    expect(plan.kind).toBe('PLAN')
    expect(plan.steps).toEqual([{ area: 'QUIZ', text: '一段视频加 3 题。' }])
    expect(plan.cases).toEqual(['茶与农产品'])
    expect(parseTurn(question('q', [], { notAvailable: '不替你投广告。' }))?.notAvailable).toBe('不替你投广告。')
  })

  it('reads nothing it does not know', () => {
    expect(parseTurn('')).toBeNull()
    expect(parseTurn('not json')).toBeNull()
    expect(parseTurn(JSON.stringify({ kind: 'HTML', text: '<b>' }))).toBeNull()
    expect(parseTurn(null)).toBeNull()
  })

  it('knows the options that ask to write below, in three languages', () => {
    expect(writesBelow('其他行业（在下面写）')).toBe(true)
    expect(writesBelow('その他の業種（下に書く）')).toBe(true)
    expect(writesBelow('Another industry (write below)')).toBe(true)
    expect(writesBelow('餐饮')).toBe(false)
  })
})

describe('the drawer\'s states', () => {
  it('① before a round: the opening question, five free answers', () => {
    const view = consultView({ open: true, opening: OPENING, status: null, answers: 0, maxAnswers: 5, messages: [] })
    expect(view.messages).toHaveLength(1)
    expect(view.question?.turn?.text).toBe('你做什么行业？')
    expect([view.chip, view.left, view.lastOne, view.waiting, view.failed]).toEqual(['left', 5, false, false, false])
  })

  it('② and ③: each answer counts at once, answers stay above, the AI is answering', () => {
    const read = { open: true, status: 'OPEN', answers: 1, maxAnswers: 5, messages: [ai(1, OPENING), me(2, '零售与自有品牌', 'QUEUED')] }
    const view = consultView(read)
    expect(view.waiting).toBe(true)
    expect(view.left).toBe(3)
    expect(view.question).toBeNull()
    // While the page sends the answer, it is shown and counted before the platform has it.
    const sending = consultView({ ...read, answers: 0, messages: [ai(1, OPENING)] }, { sending: '餐饮' })
    expect(sending.messages.at(-1)).toEqual({ role: 'PERSON', text: '餐饮', state: 'QUEUED' })
    expect(sending.left).toBe(4)
  })

  it('④ one answer left: the chip turns orange', () => {
    const messages = [ai(1, OPENING), me(2, 'a'), ai(3, question('q2', ['x'])), me(4, 'b'), ai(5, question('q3', ['x'])),
      me(6, 'c'), ai(7, question('q4', ['x'])), me(8, 'd'), ai(9, question('q5', ['x']))]
    const view = consultView({ open: true, status: 'OPEN', answers: 4, maxAnswers: 5, messages })
    expect([view.left, view.lastOne, view.chip]).toEqual([1, true, 'left'])
    expect(view.question?.turn?.text).toBe('q5')
  })

  it('⑤ the plan: the answers are used up and nothing more is asked', () => {
    const view = consultView({ open: true, status: 'PLANNED', answers: 5, maxAnswers: 5, messages: [ai(1, OPENING), me(2, 'a'), ai(3, PLAN)] })
    expect([view.planned, view.chip, view.question]).toEqual([true, 'usedUp', null])
  })

  it('⑦ a failed answer: shown, not counted, tried again', () => {
    const read = { open: true, status: 'OPEN', answers: 0, maxAnswers: 5, messages: [ai(1, OPENING), me(2, '餐饮', 'FAILED')] }
    const view = consultView(read)
    expect([view.failed, view.left, view.question]).toEqual([true, 5, null])
    // Not sent at all (busy, the hour's answers): kept as typed, shown as not answered.
    const unsent = consultView({ ...read, messages: [ai(1, OPENING)] }, { unsent: '餐饮' })
    expect(unsent.failed).toBe(true)
    expect(unsent.messages.at(-1)).toEqual({ role: 'PERSON', text: '餐饮', state: 'FAILED' })
  })

  it('fills in the count', () => {
    expect(withCount('还可以回答 {n} 次 · 免费', 3)).toBe('还可以回答 3 次 · 免费')
  })
})

describe('what the browser keeps', () => {
  it('makes the visitor\'s key once and keeps it', () => {
    const s = store()
    const key = visitorKeyOf(s, () => '0190f1c2-7a3b-4c5d-8e9f-0a1b2c3d4e5f')
    expect(key).toBe('0190f1c2-7a3b-4c5d-8e9f-0a1b2c3d4e5f')
    expect(visitorKeyOf(s, () => 'other')).toBe(key)
    expect(s.map.get(CONSULT_VISITOR_KEY)).toBe(key)
    // No storage: still a key (the round works), the same one for the rest of the page.
    const pageKey = visitorKeyOf(null, () => '0190f1c2-7a3b-4c5d-8e9f-0a1b2c3d4e50')
    expect(pageKey).toBe('0190f1c2-7a3b-4c5d-8e9f-0a1b2c3d4e50')
    expect(visitorKeyOf(null, () => 'other')).toBe(pageKey)
    // Something else under the name is replaced.
    expect(visitorKeyOf(store({ [CONSULT_VISITOR_KEY]: 'x' }), () => '0190f1c2-7a3b-4c5d-8e9f-0a1b2c3d4e5e')).toBe('0190f1c2-7a3b-4c5d-8e9f-0a1b2c3d4e5e')
  })

  it('reads the round only when whole', () => {
    expect(readRound(store({ [CONSULT_ROUND_KEY]: JSON.stringify({ consultId: 'c', roundKey: 'k' }) }))).toEqual({ consultId: 'c', roundKey: 'k' })
    expect(readRound(store({ [CONSULT_ROUND_KEY]: JSON.stringify({ consultId: 'c' }) }))).toBeNull()
    expect(readRound(store({ [CONSULT_ROUND_KEY]: '{' }))).toBeNull()
    expect(readRound(null)).toBeNull()
  })
})
