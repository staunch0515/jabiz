import { APPLY_PATH } from '../apply/paths'
import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { SPONSOR } from '../messages'
import type { Announcement } from '../notices/api'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { placeOf } from '../shell/areas'
import { pageOf } from '../shell/routes'
import { NO_TODO, type TodayReading, type TodoCounts } from './api'
import { todayMessages } from './messages'
import { formatYen } from './TodayPage'
import {
  actionMessages, aiCreditLeft, aiCreditShare, daysLeft, excerpt, TODO_ACTION, TODO_ORDER, TODO_PATH, todoItems,
  waited, type TodoInput,
} from './todo'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }

/** The boards' "today": 2 December 2026, 14:00 (the device's time). */
const NOW = new Date(2026, 11, 2, 14, 0)
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString()

/** Board D1's example: three things need the Sponsor, two publications run, and the money. */
const D1_TODAY = {
  claimsOldestAt: at(2, 13, 48), claimsPublications: 1, claimsPublicationName: '初冬品茶挑战',
  walletAvailable: 124000, walletMaxOutstanding: 90000, walletDailySpend: 20000, walletRunwayDays: 6, walletRunway: 1,
  inReview: 1, scheduled: 1, drafts: 2, ended: 9, everSubmitted: 1,
}

const D1_LIVE = [
  { publicationId: 'p1', name: '初冬品茶挑战', quizTitle: '认识普洱', versionLabel: 'v1', status: 'LIVE',
    rewardMethod: 'OFFLINE_REDEEM', regions: 'JP', starts: 128, completions: 120, passes: 61, winners: 40, maxWinners: 100,
    rewardValue: '3000', spent: '0', fundsShort: false, budgetCap: null, maxSpend: null, startAt: at(1, 9),
    endAt: at(7, 20), editedAt: at(1, 9), series: '一叶一山', issueNo: 3, prizeName: '试饮装' },
  { publicationId: 'p2', name: '茶山知识周', quizTitle: '茶山与产区', versionLabel: 'v2', status: 'LIVE',
    rewardMethod: 'PLATFORM', regions: 'JP', starts: 42, completions: 40, passes: 30, winners: 30, maxWinners: null,
    rewardValue: '1000', spent: '30000', fundsShort: false, budgetCap: '120000', maxSpend: null, startAt: at(1, 9),
    endAt: at(14, 20), editedAt: at(1, 9), treeName: { zh: '茶山' }, nodeName: { zh: '山头与产区' } },
]

const D1_CONVERSATION = { conversationId: 'c1', publicationId: 'p1', publicationName: '初冬品茶挑战', takerName: '林小满',
  status: 'OPEN', closedBy: null, lastMessageAt: at(2, 11, 20), lastSender: 'TAKER',
  lastBody: '请问熟茶那一题的答案解析里说的年份是指什么？', unread: true, waitingReply: true }

const D1_WALLET = { balance: 124000, held: 0, cashBalance: 8600, cashHeld: 0, feeCreditBalance: 0, unpaidCount: 0,
  unpaidTotal: 0 }

/** The AI credit: 10,000 bought, 7,200 left (72%). */
const D1_MOVEMENTS = [
  { movementId: 'm2', kind: 'CHARGE', amount: 2800, credit: 0, cash: 2800, balance: 7200, movedAt: at(1, 0) },
  { movementId: 'm1', kind: 'BUY', amount: 10000, credit: 0, cash: 10000, balance: 10000, movedAt: at(1, 0) },
]

interface Options {
  status?: string
  intro?: string | null
  counts?: Partial<TodoCounts>
  today?: Partial<typeof D1_TODAY> | 'fail' | 'hang'
  unread?: number
  conversations?: Record<string, unknown>[]
  inbox?: Record<string, unknown>[]
  live?: Record<string, unknown>[] | 'fail' | 'hang'
  wallet?: Record<string, unknown> | 'hang'
  movements?: Record<string, unknown>[]
  totals?: Record<string, unknown>
  sponsor?: 'hang'
  /** S-5: the six lines of the setup (S30–32 设置进度) all done unless false. */
  setupDone?: boolean
}

const hang = () => new Promise<Response>(() => {})

/** The server of a sponsor; what is not named answers with nothing. Counts the reads of the live publications. */
function server({ status = 'APPROVED', intro = '一家在云岭的小茶舍', counts = {}, today = D1_TODAY, unread = 1,
  conversations = [D1_CONVERSATION], inbox = [], live = D1_LIVE, wallet = D1_WALLET, movements = D1_MOVEMENTS,
  totals = { views: 0, starts: 128, completions: 120, passes: 61, winners: 40, spent: '0', zone: 'Asia/Tokyo' },
  sponsor, setupDone = true }: Options = {}) {
  const reads = { live: 0 }
  let liveAnswer = live
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const url = new URL(request.url, window.location.origin)
    const path = decodeURIComponent(url.pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    const page = (items: unknown[]) => json(200, { items, offset: 0, limit: items.length, total: items.length })
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 's1', displayName: '王小禾', email: 'xiaohe@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.publication.write', 'qb.sponsor.me'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        if (sponsor === 'hang') return hang()
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: status, company: '云岭茶舍（样板）',
          contactName: '王小禾', intro } }] })
      case '/api/datasets/urn:jabiz:dataset:me:QbSponsorPage/query':
        return json(200, { items: [{ id: 'pg', version: 1, attributes: { handle: 'yunling', status: 'PUBLISHED' } }] })
      case '/api/queries/qb.sponsor.reward-methods':
        return page([{ methods: 'PLATFORM,OFFLINE_REDEEM', maxRewardPerAttempt: null }])
      case '/api/queries/qb.sponsor.todo':
        return page([{ ...NO_TODO, claimsToConfirm: 3, ...counts, aiCreditCheck: 0 }])
      case '/api/queries/qb.sponsor.today':
        if (today === 'hang') return hang()
        return today === 'fail' ? json(500, { title: 'Failed' }) : page([{ ...D1_TODAY, ...today }])
      case '/api/queries/qb.sponsor.conversations-unread':
        return page([{ unread }])
      case '/api/queries/qb.sponsor.conversations':
        return page(conversations)
      case '/api/queries/qb.sponsor.inbox':
        return page(body?.params?.unread ? inbox.filter((item) => item.unread) : inbox)
      case '/api/queries/qb.sponsor.publications':
        reads.live += 1
        if (liveAnswer === 'hang') return hang()
        if (liveAnswer === 'fail') {
          liveAnswer = live === 'fail' ? D1_LIVE : liveAnswer
          return json(500, { title: 'Failed' })
        }
        return json(200, { items: liveAnswer, offset: 0, limit: 10, total: liveAnswer.length })
      case '/api/queries/qb.sponsor.analytics.trend-totals':
        return page([totals])
      case '/api/queries/qb.sponsor.wallet':
        return wallet === 'hang' ? hang() : page([wallet])
      case '/api/queries/qb.sponsor.ai-credit-movements':
        return page(movements)
      // S-5: the reads of the setup's six lines (company/useSetup), done unless setupDone is false.
      case '/api/datasets/urn:jabiz:dataset:me:QbSponsorProduct/query':
        return json(200, { items: setupDone ? [{ id: 'pr1', version: 1, attributes: { productId: 'pr1', name: '普洱',
          status: 'LISTED', seq: 0, revision: 1 } }] : [], offset: 0, limit: 200 })
      case '/api/queries/qb.sponsor.staff':
        return page(setupDone ? [{ userId: 'u2', displayName: '阿凯', addedAt: '2026-09-10T00:00:00Z', monthCount: 0,
          month: 12 }] : [])
      case '/api/queries/qb.sponsor.mail-server':
        return page(setupDone ? [{ host: 'smtp.example.com', port: 587, tls: 'STARTTLS', username: 'u',
          fromAddress: 'mail@example.com', verifiedAt: '2026-10-20T00:00:00Z' }] : [])
      case '/api/queries/qb.sponsor.verification':
        return page([setupDone ? { verificationId: 'v1', status: 'APPROVED', verified: true,
          verifiedAt: '2026-10-12T00:00:00Z' } : {}])
      case '/api/dictionaries/urn:jabiz:dict:quizbuks:reward-method':
        return json(200, [{ code: 'PLATFORM', label: '平台支付 Kudos' }, { code: 'OFFLINE_REDEEM', label: '发起方线下兑付' }])
      default:
        if (path.startsWith('/api/datasets/')) return json(200, { items: [] })
        if (path.startsWith('/api/queries/')) return page([])
        return json(404, {})
    }
  })
  return reads
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  session.clear()
  session.store('access', 'refresh')
  await changeLanguage('zh')
})
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  await changeLanguage('en')
})

async function openToday() {
  window.history.replaceState(null, '', '/home')
  render(<App />)
  return screen.findByTestId('today')
}

/** The text as read, with the formatter's no-break spaces as plain ones. */
const texts = (elements: HTMLElement[]) => elements.map((element) => element.textContent?.replace(/[\u00a0\u202f]/g, ' '))

describe('Today, board D1 (S1)', () => {
  it('says who and when, what needs the Sponsor, what runs and the money, in the board\'s words and order', async () => {
    server()
    const page = await openToday()
    const head = within(page).getByTestId('today-head')
    await waitFor(() => expect(within(head).getByTestId('today-head-line'))
      .toHaveTextContent('12月2日 星期三 · 这 7 天 128 位学者挑战，61 位合格'))
    expect(within(head).getByRole('heading', { level: 1 })).toHaveTextContent('云岭茶舍（样板）')

    const todo = within(page).getByTestId('todo')
    await waitFor(() => expect(within(todo).getByRole('heading', { level: 2 })).toHaveTextContent('要你处理的 · 3 件'))
    const rows = within(todo).getAllByRole('link')
    expect(rows.map((row) => row.getAttribute('data-testid')))
      .toEqual(['todo-claimsToConfirm', 'todo-unreadConversations', 'todo-walletRunway'])
    expect(texts(rows)).toEqual([
      '3 位学者在店里等你确认领奖初冬品茶挑战 · 最早的一位等了 12 分钟确认',
      '学者林小满发来一条消息“请问熟茶那一题的答案解析……” · 11:20回复',
      '学分钱包按现在的速度还够 6 天进行中的发布最多还要付 90,000 学分，钱包里有 124,000充值',
    ])
    expect(rows.map((row) => within(row).getByTestId('todo-dot').getAttribute('data-waiting')))
      .toEqual(['true', 'true', 'false'])
    expect(rows.map((row) => new URL(row.getAttribute('href')!, 'https://x.test').pathname))
      .toEqual(['/scholars/prizes', '/scholars/conversations', '/money/wallet'])

    const live = within(page).getByTestId('today-live')
    expect(within(live).getByRole('heading', { level: 2 })).toHaveTextContent('进行中的发布')
    await waitFor(() => expect(within(live).getAllByTestId('today-live-row')).toHaveLength(2))
    await waitFor(() => expect(texts(within(live).getAllByTestId('today-live-row'))).toEqual([
      // Board S7: name and what it is · method | N 人合格 | what is left | when it ends. No 「挑战 N」.
      '初冬品茶挑战一叶一山 · 第 3 期 · 到店兑换61人合格试饮装还剩 60 / 100 份还剩 5 天',
      '茶山知识周茶山 · 山头与产区 · 平台支付学分30人合格预算还剩 90,000 / 120,000 学分还剩 12 天',
    ]))
    expect(within(live).getAllByTestId('today-live-row')[0]).toHaveAttribute('href', '/publications/p1')
    expect(within(live).getByTestId('today-rest')).toHaveTextContent('审核中 1 · 排期中 1 · 草稿 2 · 已结束 9')
    expect(within(live).getByTestId('today-rest')).toHaveAttribute('href', '/publications')

    const money = within(page).getByTestId('today-money')
    expect(within(money).getByRole('heading', { level: 2 })).toHaveTextContent('钱')
    await waitFor(() => expect(within(money).getByTestId('today-money-ai')).toHaveTextContent('AI 额度 还剩 72%'))
    expect(within(money).getByTestId('today-money-wallet')).toHaveTextContent('学分钱包 124,000 学分')
    expect(within(money).getByTestId('today-money-fee')).toHaveTextContent('平台费账户 ¥ 8,600')
    expect(within(money).getByTestId('today-money-line')).toHaveAttribute('href', '/money')
    expect(page).toHaveAttribute('aria-busy', 'false')
    await expectAccessible()
  })

  it('leaves out a count of zero and says all is done when nothing is left', async () => {
    server({ counts: { claimsToConfirm: 0 }, today: { claimsOldestAt: null as unknown as string, walletRunway: 0 },
      unread: 0, conversations: [] })
    const page = await openToday()
    expect(await within(page).findByTestId('todo-empty'))
      .toHaveTextContent('都处理完了。有学者来领奖、发来消息时，会出现在这里。')
    expect(within(page).getByTestId('todo').querySelector('h2')).toHaveTextContent(/^要你处理的$/)
  })

  it('lists the platform\'s messages that ask for something, and leaves out what is only in review', async () => {
    server({ today: { walletRunway: 0 }, unread: 0, conversations: [],
      counts: { claimsToConfirm: 3, publicationsInReview: 2, pageInReview: 1, sharedVideosInReview: 1 },
      inbox: [
        { itemKind: 'MESSAGE', itemId: 'i1', type: 'MESSAGE', title: { zh: '企业认证需要补充材料' }, body: {},
          action: 'VERIFICATION', at: at(2, 9, 5), unread: true },
        { itemKind: 'BROADCAST', itemId: 'i2', type: 'NEWS', title: { zh: '新功能' }, body: {}, action: null,
          at: at(2, 9), unread: true },
      ] })
    const page = await openToday()
    await waitFor(() => expect(within(page).getAllByRole('link', { name: /要你|学者|平台/ }).length).toBeGreaterThan(0))
    const todo = within(page).getByTestId('todo')
    await waitFor(() => expect(within(todo).getByTestId('todo-platformMessages'))
      .toHaveTextContent('平台的消息：企业认证需要补充材料09:05查看'))
    expect(within(todo).getAllByRole('link').map((row) => row.getAttribute('data-testid')))
      .toEqual(['todo-claimsToConfirm', 'todo-platformMessages'])
    expect(within(todo).getByTestId('todo-platformMessages')).toHaveAttribute('href', '/company/inbox')
  })
})

describe('Today of a new Sponsor, board D1b (S1)', () => {
  it('welcomes them, shows the three steps and the introduction, and no running publications or money', async () => {
    server({ counts: { claimsToConfirm: 0 }, today: { ...D1_TODAY, claimsOldestAt: null as unknown as string, walletRunway: 0, everSubmitted: 0,
      inReview: 0, scheduled: 0, drafts: 0, ended: 0 }, unread: 0, conversations: [], intro: null,
      wallet: { ...D1_WALLET, feeCreditBalance: 3000 } })
    const page = await openToday()
    await waitFor(() => expect(within(page).getByTestId('today-head-line'))
      .toHaveTextContent('12月2日 星期三 · 欢迎成为发起方'))
    expect(await within(page).findByTestId('todo-empty')).toHaveTextContent('都处理完了。')
    const first = await within(page).findByTestId('today-first')
    expect(within(first).getByRole('heading', { level: 2 })).toHaveTextContent('第一个发布，三步')
    await waitFor(() => expect(within(first).getByTestId('today-first-3'))
      .toHaveTextContent('准备平台费赠送额度 ¥ 3,000 已到账，第一个发布通常够用'))
    expect(within(first).getByTestId('today-first-1'))
      .toHaveTextContent('1写一个知识问答几道题、正确答案和解析；可以让 AI 先出一稿开始写')
    expect(within(first).getByTestId('today-first-1')).toHaveAttribute('href', '/quizzes?new=1')
    expect(within(first).getByTestId('today-first-2'))
      .toHaveTextContent('2把它发布出去定时间、合格线、奖励和谁能挑战，提交平台审核')
    const intro = within(page).getByTestId('today-intro')
    expect(intro).toHaveTextContent('让学者认识你公开主页还没写介绍学者点你的名字时看到：封面、介绍')
    expect(within(page).queryByTestId('today-live')).toBeNull()
    expect(within(page).queryByTestId('today-money')).toBeNull()
    expect([...page.querySelectorAll('h2')].map((h) => h.textContent))
      .toEqual(['要你处理的', '第一个发布，三步', '让学者认识你'])
    await expectAccessible()
  })

  it('before the approval shows the application\'s one row and nothing else', async () => {
    server({ status: 'PENDING' })
    const page = await openToday()
    const todo = within(page).getByTestId('todo')
    await waitFor(() => expect(within(todo).getAllByRole('link').map((row) => row.textContent))
      .toEqual(['入驻申请审核中查看']))
    expect(within(page).getByTestId('today-head-line')).toHaveTextContent('欢迎成为发起方')
    expect(within(page).queryByTestId('today-first')).toBeNull()
    expect(within(page).queryByTestId('today-live')).toBeNull()
    expect(within(page).queryByTestId('today-money')).toBeNull()
  })
})

describe('Today loading and failing, board D1c (S1)', () => {
  it('shows grey placeholders in each block while loading', async () => {
    server({ today: 'hang', live: 'hang', wallet: 'hang' })
    const page = await openToday()
    await waitFor(() => expect(within(page).getByTestId('today-head-line')).toBeInTheDocument())
    expect(page).toHaveAttribute('aria-busy', 'true')
    for (const block of ['todo', 'today-live', 'today-money']) {
      const section = within(page).getByTestId(block)
      expect(section.querySelectorAll('[data-slot="skeleton"]').length, block).toBeGreaterThan(0)
    }
    expect([...page.querySelectorAll('h2')].map((h) => h.textContent)).toEqual(['要你处理的', '进行中的发布', '钱'])
    await expectAccessible()
  })

  it('says only in the failed block that it failed, and "Try again" reads that block again', async () => {
    const reads = server({ live: 'fail' })
    const page = await openToday()
    const live = await within(page).findByTestId('today-live')
    expect(await within(live).findByTestId('today-live-error'))
      .toHaveTextContent('没能加载进行中的发布。其他部分不受影响。再试一次')
    // The other blocks are as ever.
    await waitFor(() => expect(within(page).getAllByTestId(/^todo-(claims|unread|wallet)/)).toHaveLength(3))
    await waitFor(() => expect(within(page).getByTestId('today-money-fee')).toHaveTextContent('¥ 8,600'))
    await expectAccessible()
    const before = reads.live
    await userEvent.click(within(live).getByTestId('today-live-retry'))
    await waitFor(() => expect(within(live).getAllByTestId('today-live-row')).toHaveLength(2))
    expect(reads.live).toBe(before + 1)
  })

  it('says the hour of a publication ending today (board S7: 今天 20:00 截止)', async () => {
    server({ live: [{ ...D1_LIVE[0], endAt: at(2, 20) }] })
    const page = await openToday()
    const live = await within(page).findByTestId('today-live')
    await waitFor(() => expect(within(live).getByTestId('today-live-ends')).toHaveTextContent(/^今天 20:00 截止$/))
  })

  it('says when "Needs you" could not be read rather than "all done"', async () => {
    server({ today: 'fail' })
    const page = await openToday()
    expect(await within(page).findByTestId('todo-error')).toHaveTextContent('没能加载要你处理的。其他部分不受影响。')
    expect(within(page).queryByTestId('todo-empty')).toBeNull()
  })
})

describe('the to-do rows (S1, pure)', () => {
  const none: TodoInput = { review: 'APPROVED', counts: NO_TODO, today: undefined, unreadConversations: 0, inbox: [],
    aiCreditLow: false, profileMissing: 0 }
  const reading = (walletRunway: boolean): TodayReading => ({ claimsOldestAt: null, claimsPublications: 0,
    claimsPublicationName: null, walletAvailable: 0, walletMaxOutstanding: 0, walletDailySpend: 0,
    walletRunwayDays: null, walletRunway, inReview: 0, scheduled: 0, drafts: 0, ended: 0, everSubmitted: true })
  const message = (action: Announcement['action'], unread = true) => ({ itemKind: 'MESSAGE', itemId: String(action),
    type: 'MESSAGE', kind: null, title: {}, body: {}, markdown: false, action, actionId: null, at: NOW.toISOString(),
    expiresAt: null, readAt: null, unread }) as Announcement

  it('leave out what has nothing to do, in the order: who waits, the platform, money, the rest', () => {
    expect(todoItems(none)).toEqual([])
    expect(todoItems({ ...none, counts: undefined })).toEqual([])
    expect(todoItems({ ...none, counts: { ...NO_TODO, invoicesOverdue: 2, claimsToConfirm: 1, digitalToSend: 1,
      publicationsInReview: 3, pageInReview: 1, sharedVideosInReview: 1, exposureLow: 1 }, unreadConversations: 7,
    today: reading(true), inbox: [message('CASH'), message(null), message('REDEEM', false)], profileMissing: 2,
    aiCreditLow: true }).map((item) => [item.key, item.count, item.action, item.waiting])).toEqual([
      ['claimsToConfirm', 1, 'confirm', true], ['unreadConversations', 7, 'reply', true],
      ['digitalToSend', 1, 'send', true], ['platformMessages', 1, 'open', false], ['walletRunway', 1, 'topUp', false],
      ['invoicesOverdue', 2, 'pay', false], ['aiCreditLow', 1, 'buy', false], ['exposureLow', 1, 'open', false],
      ['profileMissing', 2, 'complete', false]])
  })

  it('before the approval are one row: apply, in review or sent back', () => {
    const counts = { ...NO_TODO, claimsToConfirm: 3 }
    expect(todoItems({ ...none, review: 'NONE', counts }).map((item) => item.key)).toEqual(['onboardingApply'])
    expect(todoItems({ ...none, review: 'PENDING', counts }).map((item) => item.key)).toEqual(['onboardingInReview'])
    expect(todoItems({ ...none, review: 'REJECTED', counts }).map((item) => item.key)).toEqual(['onboardingRejected'])
  })

  it('each lead to a page of an area, with an action word', () => {
    expect(new Set(TODO_ORDER).size).toBe(TODO_ORDER.length)
    for (const key of TODO_ORDER) {
      // Q119h (board S5): applying has a page of its own, outside the areas.
      if (TODO_PATH[key] === APPLY_PATH) continue
      const url = new URL(TODO_PATH[key], 'https://quizbuks.test')
      expect(pageOf(url.pathname, url.search, { kudos: true, benefits: true }), key).not.toBeNull()
      expect(placeOf(url.pathname), key).not.toBeNull()
      expect(TODO_ACTION[key], key).toBeTruthy()
    }
  })

  it('count only the unread messages with an action as the platform asking', () => {
    expect(actionMessages([message('CASH'), message(null), message('HELP', false)]).map((m) => m.action)).toEqual(['CASH'])
  })

  it('say how long somebody waited in minutes, hours or days', () => {
    expect(waited(new Date(NOW.getTime() - 12 * 60_000).toISOString(), NOW)).toEqual({ unit: 'minutes', count: 12 })
    expect(waited(NOW.toISOString(), NOW)).toEqual({ unit: 'minutes', count: 1 })
    expect(waited(new Date(NOW.getTime() - 125 * 60_000).toISOString(), NOW)).toEqual({ unit: 'hours', count: 2 })
    expect(waited(new Date(NOW.getTime() - 50 * 3_600_000).toISOString(), NOW)).toEqual({ unit: 'days', count: 2 })
  })

  it('quote the start of a message on one line', () => {
    expect(excerpt('请问熟茶那一题的答案解析里说的年份是指什么？', 12)).toBe('请问熟茶那一题的答案解析……')
    expect(excerpt('Short\nline', 28)).toBe('Short line')
    expect(excerpt(null, 12)).toBe('')
  })

  it('count the calendar days left, 0 on the last day', () => {
    expect(daysLeft(at(7, 20), NOW)).toBe(5)
    expect(daysLeft(at(7, 1), NOW)).toBe(5)
    expect(daysLeft(at(2, 23), NOW)).toBe(0)
  })

  it('take the AI credit\'s share of what was bought since it was last empty', () => {
    expect(aiCreditShare([])).toBeNull()
    expect(aiCreditShare(D1_MOVEMENTS)).toBe(72)
    expect(aiCreditShare([{ kind: 'CHARGE', amount: 500, balance: 1500 }, { kind: 'BUY', amount: 2000, balance: 2000 },
      { kind: 'CHARGE', amount: 100, balance: 0 }, { kind: 'BUY', amount: 9000, balance: 100 }])).toBe(75)
    expect(aiCreditShare([{ kind: 'EXPIRE', amount: 10, balance: 0 }])).toBeNull()
  })

  it('write the fee account in yen', () => {
    expect(formatYen(8600, 'zh')).toBe('¥ 8,600')
    expect(formatYen(3000.4, 'en')).toBe('¥ 3,000')
  })

  it('are worded in every language, with no retired names', () => {
    const english = keyPaths(todayMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(todayMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
      expect(JSON.stringify(todayMessages[lng])).not.toMatch(/后台|管理画面|コンソール|console|back office|顾客|客户|お客様|customer/i)
    }
    for (const key of TODO_ORDER) expect(todayMessages.en.today.todo.items[key], key).toBeTruthy()
  })
})

// The act import keeps the language switch inside React's batch in the tests that need it.
void act

describe('one figure on two pages (S-5)', () => {
  it('says as many left of the setup on 今天 as 发起方资料 does', async () => {
    // Approved and the page published; no products, staff, verification or mail server: 4 of the 6 lines left.
    server({ setupDone: false })
    const page = await openToday()
    const row = await within(page).findByTestId('todo-profileMissing')
    expect(row).toHaveTextContent('发起方资料还差 4 项')
    cleanup()
    window.history.replaceState(null, '', '/company')
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('company-setup-count')).toHaveTextContent('2 / 6'))
    expect(screen.getByTestId('company-setup')).toHaveTextContent('还差 4 项。')
  })
})

describe('P29: the money line\'s AI credit and a running row\'s reward (S7-2, S7-3, board D1)', () => {
  const AI_OUT = [{ movementId: 'm2', kind: 'CHARGE', amount: 10000, credit: 0, cash: 0, balance: 0, movedAt: at(1, 0) },
    { movementId: 'm1', kind: 'BUY', amount: 10000, credit: 0, cash: 10000, balance: 10000, movedAt: at(1, 0) }]

  it('leaves the AI row out for a Sponsor who never had AI credit', async () => {
    server({ movements: [] })
    const money = await within(await openToday()).findByTestId('today-money', {}, { timeout: 5000 })
    await waitFor(() => expect(within(money).getByTestId('today-money-fee')).toBeInTheDocument())
    await act(async () => { await Promise.resolve() })
    expect(within(money).queryByTestId('today-money-ai')).toBeNull()
  })

  it('says 「还剩 0%」 only once the bought credit ran out', async () => {
    server({ movements: AI_OUT })
    const money = await within(await openToday()).findByTestId('today-money', {}, { timeout: 5000 })
    await waitFor(() => expect(within(money).getByTestId('today-money-ai')).toHaveTextContent('AI 额度 还剩 0%'))
  })

  it('works the credit out from its movements', () => {
    expect(aiCreditLeft([])).toBeNull()
    expect(aiCreditLeft(AI_OUT)).toBe(0)
    expect(aiCreditLeft([{ kind: 'EXPIRE', amount: 10, balance: 0 }])).toBe(0)
    expect(aiCreditLeft([{ kind: 'CHARGE', amount: 10, balance: 50 }])).toBeNull()
    expect(aiCreditLeft([{ kind: 'CHARGE', amount: 2800, balance: 7200 }, { kind: 'BUY', amount: 10000, balance: 10000 }]))
      .toBe(72)
  })

  it.each([
    ['zh', '茶山 · 山头与产区 · 平台支付学分', '人合格', '预算还剩 90,000 / 120,000 学分', '还剩 12 天'] as const,
    ['ja', '茶山 · 山头与产区 · プラットフォームのクドス', '人が合格', '予算の残り 90,000 / 120,000 クドス', '残り 12 日'] as const,
    ['en', '茶山 · 山头与产区 · Kudos', 'passed', '90,000 / 120,000 Kudos budget left', '12 days left'] as const,
  ])('draws S7\'s row: the number of Takers who passed large, its word under it, no 「挑战」 (%s)',
    async (lng, sub, passed, left, ends) => {
      server({ live: [D1_LIVE[1]] })
      await changeLanguage(lng)
      const live = await within(await openToday()).findByTestId('today-live', {}, { timeout: 5000 })
      const plain = (id: string) => within(live).getByTestId(id).textContent?.replace(/[\u00a0\u202f]/g, ' ')
      await waitFor(() => expect(plain('today-live-method')).toBe(sub))
      const passes = within(live).getByTestId('today-live-passes')
      expect([...passes.children].map((child) => child.textContent)).toEqual(['30', passed])
      expect(passes.firstElementChild).toHaveClass('text-xl', 'font-extrabold')
      expect(plain('today-live-left')).toBe(left)
      expect(plain('today-live-ends')).toBe(ends)
      expect(within(live).getByTestId('today-live-row')).not.toHaveTextContent(/挑战|Challenges|挑戦/)
    })

  it('says what a publication is for when it is neither in a series nor bound (S7 「高级茶客专享 · 到店兑换」)', async () => {
    server({ live: [{ ...D1_LIVE[0], series: null, issueNo: null, tiers: [{ zh: '高级茶客' }] }] })
    const live = await within(await openToday()).findByTestId('today-live', {}, { timeout: 5000 })
    await waitFor(() => expect(within(live).getByTestId('today-live-method')).toHaveTextContent(/^高级茶客专享 · 到店兑换$/))
  })
})
