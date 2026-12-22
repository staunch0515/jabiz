import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from 'i18next'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { resetServerClock } from '../qb/legal'
import { parseTurn, waiting } from './api'
import { ConsultEntry, OPENING_OPTIONS, shortFigures } from './ConsultDrawer'
import { formatKudos } from '../qb/kudos'
import { consultMessages } from './messages'

const auth = vi.hoisted(() => ({ permissions: new Set<string>(['qb.ai-consult.use', 'qb.ai.use']) }))

vi.mock('@jabiz/client', async (original) => ({
  ...(await original<typeof import('@jabiz/client')>()),
  useAuth: () => ({ permissions: auth.permissions }),
}))

type Row = Record<string, unknown>

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const QUESTION = JSON.stringify({ kind: 'QUESTION', text: '想在什么时候之前看到效果？', options: ['这个月', '下个月', '不急，慢慢来'] })
const PLAN = JSON.stringify({
  kind: 'PLAN', text: '看了云岭茶舍现在的数据：23 人在等下一场。方案在这里：', options: [],
  cases: ['等待的时间', '难懂的好产品', '体验树与路径'],
  steps: [{ area: 'PUBLICATION', text: '开第 4 期，下个月 1 日开始。' }, { area: 'QUIZ', text: '把今年的新茶做成一份。' },
    { area: 'SKILLS', text: '把新茶挂到「茶山」图上。' }, { area: 'AUDIENCE', text: '店附近的地区。' }],
})

const message = (seq: number, role: 'AI' | 'PERSON', body: string, extra: Row = {}) => ({
  messageId: `m${seq}`, seq, role, body, jobStatus: null, aiJobId: null, feeYen: null, ...extra,
})

interface Server {
  consults?: Row[]
  /** The thread in turn (the last repeats). */
  threads?: Row[][]
  mustAccept?: boolean
  feeOn?: boolean
  remaining?: number
  refusal?: { code: string; message: string }
}

function server(options: Server = {}) {
  const asked: { path: string; body: Row | null }[] = []
  let reads = 0
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    asked.push({ path, body })
    const page = (items: unknown[]) => json(200, { items, offset: 0, limit: items.length })
    switch (path) {
      case '/api/queries/qb.sponsor.ai-consults':
        return page(options.consults ?? [])
      case '/api/queries/qb.sponsor.ai-consult-messages': {
        const threads = options.threads ?? [[]]
        return page(threads[Math.min(reads++, threads.length - 1)]!)
      }
      case '/api/processes/QB_AI_CREDIT_STANDING/latest':
        return json(200, { output: { feeOn: options.feeOn ?? true, remaining: options.remaining ?? 1968, reserved: 0,
          unbilledWithTax: 0, available: options.remaining ?? 1968, returnable: 0, minPurchase: 100, lowAmount: 100,
          low: false } })
      case '/api/queries/qb.me.consents':
        return page([{ kind: 'AI_NOTICE', versionId: 'v', versionNo: 2, title: { zh: 'AI 使用说明' },
          changeSummary: null, requiresConsent: true, effectiveAt: '2026-10-01T00:00:00Z', toAccept: 2,
          accepted: options.mustAccept ? null : 2, mustAccept: options.mustAccept ?? false }])
      case '/api/public/queries/qb.public.legal':
        return page([{ kind: 'AI_NOTICE', versionNo: 2, title: { zh: 'AI 使用说明' }, body: { zh: '会发给 AI。' },
          changeSummary: null, requiresConsent: true, effectiveAt: '2026-10-01T00:00:00Z', upcomingVersionNo: null,
          upcomingEffectiveAt: null }])
      case '/api/processes/QB_AI_CONSULT_VISITOR_BECAME_SPONSOR/latest':
        return json(200, { output: { marked: 1 } })
      case '/api/processes/QB_AI_CONSULT_ASK/latest':
        if (options.refusal) {
          return json(422, { title: 'Refused', violations: [{ ruleCode: options.refusal.code,
            message: options.refusal.message }] })
        }
        return json(200, { output: { consultId: 'c1', aiJobId: 'j1', externalJobId: 'x1', status: 'QUEUED',
          estimatedTokens: 18000 } })
      default:
        return json(404, {})
    }
  })
  return { of: (p: string) => asked.filter((a) => a.path === p).map((a) => a.body) }
}

function wrap() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><ConsultEntry sponsorName="云岭茶舍" /></QueryClientProvider>)
}

async function openDrawer() {
  const user = userEvent.setup()
  await user.click(await screen.findByTestId('consult-open'))
  return { user, drawer: await screen.findByTestId('consult-drawer') }
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(async () => {
  auth.permissions = new Set(['qb.ai-consult.use', 'qb.ai.use'])
  session.clear()
  session.store('access', 'refresh')
  resetServerClock()
  await i18n.changeLanguage('zh')
})
afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('the AI consultation (boards SAI, SAI-s; SAI-m withdrawn 2026-12-21)', () => {
  it('is not there for a clerk', async () => {
    auth.permissions = new Set(['qb.ai.use'])
    server()
    wrap()
    expect(screen.queryByTestId('consult-open')).toBeNull()
  })

  it('is not there on a phone (SAI-m withdrawn 2026-12-21: sponsor pages have no phone version)', async () => {
    const width = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    try {
      server()
      wrap()
      await new Promise((r) => setTimeout(r, 0))
      expect(screen.queryByTestId('consult-open')).toBeNull()
      expect(screen.queryByTestId('consult-drawer')).toBeNull()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
    }
  })

  it('① opens on the platform\'s question with full-width options, the credit and the notice', async () => {
    const calls = server()
    wrap()
    expect(await screen.findByTestId('consult-open')).toHaveTextContent('AI 咨询')
    // SAI-h rule 5: the words always (the sparkle alone only in a header measured `tight`); the name as a title too.
    expect(screen.getByTestId('consult-open-words')).toHaveTextContent('AI 咨询')
    expect(screen.getByTestId('consult-open-words')).toHaveClass('group-data-[fit=tight]/head:hidden')
    expect(screen.getByRole('button', { name: 'AI 咨询' })).toHaveAttribute('title', 'AI 咨询')
    const { user, drawer } = await openDrawer()
    // Board SAI: while open the header's button shows as chosen; the drawer has its own round ×.
    expect(screen.getByTestId('consult-open')).toHaveAttribute('aria-expanded', 'true')
    expect(drawer).toHaveAttribute('data-consult', 'under-header')
    expect(within(drawer).getByTestId('consult-close')).toHaveAccessibleName('关闭')
    expect(within(drawer).getByRole('heading', { name: 'AI 咨询' })).toBeInTheDocument()
    expect(await within(drawer).findByTestId('consult-credit')).toHaveTextContent('AI 额度剩余 1,968 学分')
    expect(within(drawer).getByTestId('consult-credit-chip')).toHaveClass('bg-qb-desk-ok')
    expect(within(drawer).getByRole('link', { name: '买额度' })).toHaveAttribute('href', expect.stringMatching(/\/money\/ai$/))
    const opening = await within(drawer).findByTestId('consult-opening')
    expect(opening).toHaveTextContent('我能看到云岭茶舍的知识问答、发布、技能与成就和奖励。我先问几个问题，再给你一份方案。')
    expect(opening).toHaveTextContent('这次最想解决什么？')
    // Everything the AI says has its sparkle on the left; the options are radio rows.
    expect(within(opening).getAllByTestId('consult-ai-mark')).toHaveLength(2)
    expect(within(opening).getAllByRole('radio').map((b) => b.textContent)).toEqual(
      ['让更多人来店里', '推新品', '老客多回来几次', '合格的人少', '员工培训', '其他（在下面写）'])
    expect(within(drawer).getByTestId('consult-input')).toHaveAttribute('placeholder', '也可以自己写')
    expect(within(drawer).getByTestId('consult-notice')).toHaveTextContent(
      '对话内容会发给 AI 服务处理，并由平台保存，供改进服务；请勿输入个人信息。 AI 使用说明 · 隐私政策')
    await expectAccessible(drawer)

    await user.click(within(opening).getByRole('radio', { name: '让更多人来店里' }))
    await waitFor(() => expect(calls.of('/api/processes/QB_AI_CONSULT_ASK/latest')).toEqual([
      { consultId: null, answer: '让更多人来店里', language: 'zh', aiNoticeVersionNo: null }]))
  })

  it('② shows the answers above and gray placeholders while the AI answers', async () => {
    server({
      consults: [{ consultId: 'c1', language: 'zh', answers: 1, status: 'OPEN' }],
      threads: [[message(1, 'AI', '{}'), message(2, 'PERSON', '让更多人来店里', { jobStatus: 'ANSWERED', feeYen: 30 }),
        message(3, 'AI', QUESTION), message(4, 'PERSON', '下个月', { jobStatus: 'QUEUED' })]],
    })
    wrap()
    const { drawer } = await openDrawer()
    expect(await within(drawer).findByTestId('consult-loading')).toBeInTheDocument()
    expect(within(drawer).getAllByTestId('consult-person').map((p) => p.textContent)).toEqual(['让更多人来店里', '下个月'])
    const question = within(drawer).getByTestId('consult-question')
    expect(question).toHaveTextContent('想在什么时候之前看到效果？')
    // Answered: its options no longer answer; the one picked stays marked.
    expect(within(question).getByTestId('consult-ai-mark')).toBeInTheDocument()
    const picked = within(question).getByRole('radio', { name: '下个月' })
    expect(picked).toHaveAttribute('aria-checked', 'true')
    expect(picked).toHaveClass('bg-qb-desk-choice')
    expect(within(question).getByRole('radio', { name: '这个月' })).toBeDisabled()
    expect(within(question).getByTestId('consult-used')).toHaveTextContent('本次用了 30 学分 AI 额度')
    // No plan yet: the box offers writing one's own answer (SAI-s); 「接着问…」 only under the plan (③).
    expect(within(drawer).getByTestId('consult-input')).toHaveAttribute('placeholder', '也可以自己写')
    expect(within(drawer).getByTestId('consult-send')).toBeDisabled()
  })

  it('③ the plan: cases, steps with "do it", the fees in the page\'s words and the usage', async () => {
    server({
      consults: [{ consultId: 'c1', language: 'zh', answers: 5, status: 'PLANNED' }],
      threads: [[message(1, 'AI', '{}'), message(2, 'PERSON', '让更多人来店里', { jobStatus: 'ANSWERED', feeYen: 32 }),
        message(3, 'AI', PLAN)]],
    })
    wrap()
    const { drawer } = await openDrawer()
    const plan = await within(drawer).findByTestId('consult-plan')
    expect(plan).toHaveTextContent('方案只用好好学习吧现有的功能')
    expect(within(plan).getByTestId('consult-cases')).toHaveTextContent('等待的时间 · 难懂的好产品 · 体验树与路径')
    expect(within(plan).getByTestId('consult-go-PUBLICATION')).toHaveTextContent('新建发布')
    expect(within(plan).getByTestId('consult-go-QUIZ')).toHaveTextContent('新建知识问答')
    expect(within(plan).getByTestId('consult-go-SKILLS')).toHaveTextContent('打开技能与成就')
    expect(within(plan).getByTestId('consult-step-AUDIENCE')).toHaveTextContent('受众 店附近的地区。')
    expect(within(plan).queryByTestId('consult-go-AUDIENCE')).toBeNull()
    expect(within(plan).getByTestId('consult-fees')).toHaveTextContent('配送费按开始答题的人数，受众规则费按自定义项目按天，'
      + '曝光费只在用别人共享的视频时付；从平台费账户付，先用赠送额度。单价见价目表。')
    expect(within(plan).getByTestId('consult-used')).toHaveTextContent('本次用了 32 学分 AI 额度')
    await expectAccessible(drawer)
    // Board SAI-s ③: under the plan the Sponsor asks on ("接着问"), each answer charged as any.
    expect(within(drawer).getByTestId('consult-input')).toHaveAttribute('placeholder', '接着问，比如「第 4 期的奖励给多少合适？」')
  })

  it('④ credit short: what is left, the server\'s figures and the way to buy; the conversation stays', async () => {
    server({ remaining: 6, refusal: { code: 'QB_AI_CREDIT_SHORT',
      message: 'AI 额度不足以发起这次请求：最多可能花费 40 学分，目前可用 6 学分。请先购买 AI 额度。' } })
    wrap()
    const { user, drawer } = await openDrawer()
    expect(await within(drawer).findByTestId('consult-credit')).toHaveTextContent('AI 额度剩余 6 学分')
    await user.click(await within(drawer).findByRole('radio', { name: '推新品' }))
    const short = await within(drawer).findByTestId('consult-short')
    // SAI-s ④: the chip turns orange and the AI says it in its warm card.
    expect(within(drawer).getByTestId('consult-credit-chip')).toHaveClass('bg-qb-desk-caution')
    expect(short).toHaveClass('bg-qb-desk-caution')
    expect(short.parentElement?.parentElement?.querySelector('[data-testid="consult-ai-mark"]')).not.toBeNull()
    expect(short).toHaveTextContent('AI 额度不够了：')
    expect(short).toHaveTextContent('最多可能花费 40 学分，目前可用 6 学分')
    expect(short).toHaveTextContent('买了额度就能接着问；之前的对话都留着。')
    // 「买额度」 is the button: the server's 「请先购买 AI 额度」 is not said again (only its figures are).
    expect(short).not.toHaveTextContent('请先购买')
    expect(short).toHaveTextContent('AI 额度不够了：最多可能花费 40 学分，目前可用 6 学分。买了额度就能接着问；之前的对话都留着。')
    expect(within(short).getByRole('link', { name: '买额度' })).toBeInTheDocument()
  })

  it('④ takes the two figures from the server\'s text in each language, without its "buy first"', () => {
    const t = (key: string, values?: Record<string, unknown>) => `${key}|${values?.needed}|${values?.available}`
    expect(shortFigures('AI 额度不足以发起这次请求：最多可能花费 1,163 学分，目前可用 0 学分。请先购买 AI 额度。', t))
      .toBe(`consult.short.figures|${formatKudos(1163)}|${formatKudos(0)}`)
    expect(shortFigures('AI クレジットが不足しているため、このリクエストはできません。最大 40 クドスかかる可能性があり、利用できるのは 6 クドスです。先に AI クレジットを購入してください。', t))
      .toBe(`consult.short.figures|${formatKudos(40)}|${formatKudos(6)}`)
    expect(shortFigures('Your AI credit is not enough for this request: it may cost up to 40 Kudos and 6 Kudos is available. Buy AI credit first.', t))
      .toBe(`consult.short.figures|${formatKudos(40)}|${formatKudos(6)}`)
    expect(shortFigures('Something else.', t)).toBe('Something else. ')
  })

  it('⑤ an answer that failed is not charged and is tried again', async () => {
    const calls = server({
      consults: [{ consultId: 'c1', language: 'zh', answers: 0, status: 'OPEN' }],
      threads: [[message(1, 'AI', '{}'), message(2, 'PERSON', '让更多人来店里', { jobStatus: 'FAILED' })]],
    })
    wrap()
    const { user, drawer } = await openDrawer()
    const failed = await within(drawer).findByTestId('consult-failed')
    expect(failed).toHaveTextContent('AI 现在有点忙，没能回答。')
    expect(failed).toHaveTextContent('这次没有扣额度，请稍后再试。')
    expect(failed).toHaveClass('bg-qb-desk-caution')
    await user.click(within(failed).getByRole('button', { name: '再试一次' }))
    await waitFor(() => expect(calls.of('/api/processes/QB_AI_CONSULT_ASK/latest')).toEqual([
      { consultId: 'c1', retry: true, language: 'zh', aiNoticeVersionNo: null }]))
  })

  it('asks the AI notice first and sends its version', async () => {
    const calls = server({ mustAccept: true })
    wrap()
    const { user, drawer } = await openDrawer()
    const option = await within(drawer).findByRole('radio', { name: '推新品' })
    await within(drawer).findByTestId('ai-notice')
    await user.click(option)
    expect(calls.of('/api/processes/QB_AI_CONSULT_ASK/latest')).toEqual([])
    await user.click(within(drawer).getByTestId('ai-notice-agree'))
    await user.click(option)
    await waitFor(() => expect(calls.of('/api/processes/QB_AI_CONSULT_ASK/latest')).toEqual([
      { consultId: null, answer: '推新品', language: 'zh', aiNoticeVersionNo: 2 }]))
  })
})

describe('the business site\'s visitor who became a Sponsor (board B12 ✓)', () => {
  const KEY = '0190f1c2-7a3b-4c5d-8e9f-0a1b2c3d4e5f'
  const MARKED = '/api/processes/QB_AI_CONSULT_VISITOR_BECAME_SPONSOR/latest'

  it('sends the key this browser kept on the business site once, and never without one', async () => {
    let calls = server()
    wrap().unmount()
    await new Promise((r) => setTimeout(r, 0))
    expect(calls.of(MARKED)).toEqual([])

    localStorage.setItem('qb.consult.visitor', KEY)
    calls = server()
    wrap().unmount()
    await waitFor(() => expect(localStorage.getItem('qb.consult.visitor.marked')).toBe(KEY))
    expect(calls.of(MARKED)).toEqual([{ visitorKey: KEY }])

    calls = server()
    wrap().unmount()
    await new Promise((r) => setTimeout(r, 0))
    expect(calls.of(MARKED)).toEqual([])
  })

  it('is not sent for a clerk', async () => {
    auth.permissions = new Set(['qb.ai.use'])
    localStorage.setItem('qb.consult.visitor', KEY)
    const calls = server()
    wrap()
    await new Promise((r) => setTimeout(r, 0))
    expect(calls.of(MARKED)).toEqual([])
  })
})

describe('the consultation\'s data', () => {
  it('reads the stored turn and only the platform\'s areas', () => {
    expect(parseTurn(PLAN)?.steps.map((s) => s.area)).toEqual(['PUBLICATION', 'QUIZ', 'SKILLS', 'AUDIENCE'])
    expect(parseTurn(JSON.stringify({ kind: 'PLAN', text: 't', steps: [{ area: 'PRICES', text: 'x' }] }))?.steps).toEqual([])
    expect(parseTurn('not json')).toBeNull()
    expect(parseTurn(JSON.stringify({ kind: 'ESSAY' }))).toBeNull()
    expect(waiting([{ messageId: 'm', seq: 2, role: 'PERSON', text: 'x', turn: null, state: 'QUEUED', feeYen: null }]))
      .toBe(true)
    expect(waiting([])).toBe(false)
  })

  it('has its texts in the three languages', () => {
    const keys = (value: unknown, prefix = ''): string[] => typeof value === 'object' && value
      ? Object.entries(value).flatMap(([k, v]) => keys(v, `${prefix}${k}.`)) : [prefix]
    expect(keys(consultMessages.ja)).toEqual(keys(consultMessages.zh))
    expect(keys(consultMessages.en)).toEqual(keys(consultMessages.zh))
  })

  it('shows the opening options the server stores (ConsultMessages.SPONSOR_OPENING)', () => {
    const java = readFileSync(resolve(__dirname,
      '../../../../backend/quizbuks/src/main/java/com/jabiz/quizbuks/consult/ConsultMessages.java'), 'utf8')
      .replace(/"\s*\+\s*"/g, '')
    for (const options of Object.values(OPENING_OPTIONS)) {
      for (const option of options) expect(java).toContain(`"${option}"`)
    }
  })
})
