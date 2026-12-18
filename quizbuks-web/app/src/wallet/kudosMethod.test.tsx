import { configureClient, i18n, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { frameServer, json } from '../test/frameServer'
import { APP } from '../messages'
import { dotted } from './KudosMethodPage'
import { kudosMethodMessages } from './methodMessages'

/*
 * T1, boards ⑯c (平台支付学分), ⑯d (发起方直接付现金), ⑯e (到店兑换奖品) and ⑯f (电子奖品), canvas
 * v1796613468-6445: the words, their order, the colours of the rows' last lines and where each part leads, in the
 * boards' Chinese.
 */

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(async () => {
  session.clear()
  session.store('access', 'refresh')
  await i18n.changeLanguage('zh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  await i18n.changeLanguage('en')
})

const year = new Date().getFullYear()
/** A day of this year at noon, as the boards' "11月28日". */
const day = (month: number, date: number) => new Date(year, month - 1, date, 12).toISOString()
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()

const WALLET = { available: '120', totalEarned: '320', pendingCount: 0, pendingAmount: '0', inTransfer: '0',
  held: '50', heldOpen: '0', heldUntil: day(12, 3), usable: true }

function kudos(method: string, earned: number, settled: number, balance: number) {
  const rows = ['PLATFORM', 'SPONSOR_CASH', 'OFFLINE_REDEEM', 'DIGITAL_PRIZE'].map((m) => ({ method: m, earned: 0,
    settled: 0, lapsed: 0, balance: 0, rewards: 0, pendingCount: 0, pendingAmount: 0 }))
  return rows.map((row) => row.method === method ? { ...row, earned, settled, balance, rewards: 1 } : row)
}

function row(over: Record<string, unknown>): Record<string, unknown> {
  return { publicationId: 'p', quizTitle: 'q', cover: null, kind: 'QUIZ', status: 'SUBMITTED', category: 'PASSED',
    passed: true, score: 5, fullScore: 5, cashRewardId: null, cashStatus: null, cashCode: null, redemptionId: null,
    redeemStatus: null, redeemExpiresAt: null, redeemedAt: null, digitalPrizeId: null, digitalStatus: null,
    digitalSendBy: null, sponsorAvatar: null, prizeName: null, startedAt: day(1, 1), deadline: day(1, 1), ...over }
}

interface Setup {
  method: string
  figures: [number, number, number]
  rows: Record<string, unknown>[]
  states?: Record<string, unknown>[]
  wallet?: Record<string, unknown>
  never?: boolean
}

function server({ method, figures, rows, states = [], wallet = WALLET, never = false }: Setup) {
  const asked: Record<string, unknown>[] = []
  let confirmed = 0
  const fetches = frameServer({
    wallet,
    extra: (path, body) => {
      if (never && (path === '/api/queries/qb.app.kudos' || path === '/api/queries/qb.app.history')) {
        return undefined
      }
      if (path === '/api/queries/qb.app.kudos') return json(200, { items: kudos(method, ...figures), offset: 0, limit: 10 })
      if (path === '/api/queries/qb.app.history') return json(200, { items: rows, offset: 0, limit: 20 })
      if (path === '/api/queries/qb.app.platform-reward-states') {
        asked.push(body ?? {})
        return json(200, { items: states, offset: 0, limit: 20 })
      }
      if (path === '/api/processes/QB_CASH_REWARD_CONFIRM/latest') {
        confirmed += 1
        return json(200, { processSeqId: 1, status: 'COMPLETED', output: { cashRewardId: 'c1', status: 'CONFIRMED', revision: 2 } })
      }
      return undefined
    },
  })
  if (never) {
    const original = vi.mocked(globalThis.fetch).getMockImplementation()!
    vi.mocked(globalThis.fetch).mockImplementation(async (input: RequestInfo | URL) => {
      const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
      const path = new URL(request.url, window.location.origin).pathname
      if (path === '/api/queries/qb.app.kudos' || path === '/api/queries/qb.app.history') return new Promise(() => {})
      return original(input)
    })
  }
  return { fetches, asked, confirmed: () => confirmed }
}

async function open(method: string) {
  window.history.replaceState(null, '', `/wallet/kudos/${method}`)
  render(<App />)
  return screen.findByTestId('kudos-method')
}

const lines = (page: HTMLElement) => within(page).getAllByTestId('kudos-reward-line')
/** The words as read (the amounts' spaces are the formatter's no-break spaces). */
const words = (page: HTMLElement) => lines(page).map((line) => (line.textContent ?? '').replace(/\s/g, ' '))

describe('⑯c 平台支付学分', () => {
  it('is the board word for word: title, period, figures, sentence, the pay-out button and the rewards', async () => {
    const { asked } = server({
      method: 'PLATFORM', figures: [320, 200, 120],
      rows: [
        row({ attemptId: 'a1', name: '辣度、分量、浇头，你怎么选？', sponsorCompany: '老街面馆（样板）', reward: '50',
          rewardStatus: 'PAID', rewardMethod: 'PLATFORM', submittedAt: day(11, 28) }),
        row({ attemptId: 'a2', name: '一本书怎么读三遍', sponsorCompany: '山野书屋（样板）', reward: '45',
          rewardStatus: 'PAID', rewardMethod: 'PLATFORM', submittedAt: day(11, 20) }),
        row({ attemptId: 'a3', name: '秋茶上市：滇红的三种喝法', sponsorCompany: '云岭茶舍（样板）', reward: '120',
          rewardStatus: 'PAID', rewardMethod: 'PLATFORM', submittedAt: day(11, 8) }),
        row({ attemptId: 'a4', name: '等发起方的一份', sponsorCompany: 'LENOVO', reward: '30',
          rewardStatus: 'PENDING', rewardMethod: 'PLATFORM', submittedAt: day(11, 3) }),
      ],
      states: [
        { attemptId: 'a1', amount: '50', state: 'HELD', freeFrom: day(12, 3) },
        { attemptId: 'a2', amount: '45', state: 'TRANSFERABLE', freeFrom: null },
        { attemptId: 'a3', amount: '120', state: 'TRANSFERRED', freeFrom: null },
      ],
    })
    const page = await open('PLATFORM')
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('平台支付学分')
    // No back bar (the frame's sub-page head is claimed by the title row).
    expect(screen.queryByTestId('header-back')).toBeNull()
    expect(within(page).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['累计', '今年', '本月'])
    const figures = await within(page).findByTestId('kudos-method-figures')
    expect(within(figures).getAllByRole('term').map((term) => term.textContent)).toEqual(['获得', '已转出', '在这里'])
    expect(within(figures).getAllByRole('definition').map((value) => value.textContent)).toEqual(['320', '200', '120'])
    expect(within(figures).getByTestId('kudos-method-balance')).toHaveClass('text-primary')
    expect(within(page).getByTestId('kudos-method-note'))
      .toHaveTextContent('平台支付的学分留在这里。新到的先保留几天，然后可以转到银行。')
    expect(await within(page).findByTestId('kudos-method-payout')).toHaveTextContent('转出 70 学分到银行')
    expect(within(page).getByTestId('kudos-method-payout')).toHaveAttribute('href', '/wallet/transfer')
    expect(within(page).getByRole('heading', { level: 2 })).toHaveTextContent('哪些奖励')

    const rewards = within(page).getAllByTestId('kudos-reward')
    expect(rewards.map((r) => within(r).getByTestId('kudos-reward-title').textContent)).toEqual(
      ['辣度、分量、浇头，你怎么选？', '一本书怎么读三遍', '秋茶上市：滇红的三种喝法', '等发起方的一份'])
    expect(within(rewards[0]).getByTestId('kudos-reward-sub')).toHaveTextContent('老街面馆（样板）· 11月28日')
    await waitFor(() => expect(lines(page)).toHaveLength(4))
    expect(words(page)).toEqual([
      '50 学分 · 保留中，12月3日起可转', '45 学分 · 可转出', '120 学分 · 已转出', '30 学分 · 等发起方付款'])
    expect(lines(page).map((line) => line.dataset.tone)).toEqual(['owed', 'free', 'done', 'owed'])
    expect(lines(page)[0]).toHaveClass('text-qb-reward-foreground')
    // The whole row opens its result; there are no loose links or buttons on ⑯c's rows.
    expect(within(rewards[0]).getByTestId('kudos-reward-open')).toHaveAttribute('href', '/result/a1')
    expect(within(page).queryByTestId('kudos-reward-confirm')).toBeNull()
    // Only the paid rewards on the page are asked about.
    expect(asked.at(-1)).toMatchObject({ params: { attempts: ['a1', 'a2', 'a3'] } })
    await expectAccessible()
  }, 30_000)

  it('says "在这里" and offers no button while payouts are not open', async () => {
    server({ method: 'PLATFORM', figures: [45, 0, 45], wallet: { ...WALLET, held: '0', usable: false },
      rows: [row({ attemptId: 'a2', name: '一本书怎么读三遍', sponsorCompany: '山野书屋（样板）', reward: '45',
        rewardStatus: 'PAID', rewardMethod: 'PLATFORM', submittedAt: day(11, 20) })],
      states: [{ attemptId: 'a2', amount: '45', state: 'TRANSFERABLE', freeFrom: null }] })
    const page = await open('PLATFORM')
    await waitFor(() => expect(words(page)).toEqual(['45 学分 · 在这里']))
    expect(within(page).queryByTestId('kudos-method-payout')).toBeNull()
  })
})

describe('⑯d 发起方直接付现金', () => {
  it('is the board word for word, and "确认收到" confirms the cash', async () => {
    const { confirmed } = server({
      method: 'SPONSOR_CASH', figures: [500, 0, 500],
      rows: [row({ attemptId: 'a5', name: '一碗面的讲究', sponsorCompany: '老街面馆（样板）', reward: '500',
        rewardStatus: 'CASH', rewardMethod: 'SPONSOR_CASH', cashRewardId: 'c1', cashStatus: 'DUE',
        cashCode: '7K2F', submittedAt: day(11, 29) })],
    })
    const page = await open('SPONSOR_CASH')
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('发起方直接付现金')
    const figures = await within(page).findByTestId('kudos-method-figures')
    expect(within(figures).getAllByRole('term').map((term) => term.textContent)).toEqual(['获得', '已收到', '待收'])
    expect(within(figures).getAllByRole('definition').map((value) => value.textContent)).toEqual(['500', '0', '500'])
    expect(within(figures).getByTestId('kudos-method-balance')).toHaveClass('text-qb-reward-foreground')
    expect(within(page).getByTestId('kudos-method-note')).toHaveTextContent(
      /^现金由发起方直接付给你，不经过.+。收到后按"确认收到"，发起方那边就结清了。$/)
    expect(within(page).queryByTestId('kudos-method-payout')).toBeNull()
    const reward = await within(page).findByTestId('kudos-reward')
    expect(within(reward).getByTestId('kudos-reward-sub')).toHaveTextContent('老街面馆（样板）· 11月29日')
    // A cash reward is as many yen as it is worth in Kudos.
    expect(within(reward).getByTestId('kudos-reward-line')).toHaveTextContent('待收 ¥500（值 500 学分）· 编码 7K2F')
    expect(within(reward).getByTestId('kudos-reward-line')).toHaveAttribute('data-tone', 'owed')
    // A long code breaks the line before 「编码」, never inside the code (⑯d).
    expect(within(reward).getByTestId('kudos-reward-code-text')).toHaveTextContent(/^编码 7K2F$/)
    expect(within(reward).getByTestId('kudos-reward-code-text')).toHaveClass('whitespace-nowrap')
    await expectAccessible()
    await userEvent.click(within(reward).getByTestId('kudos-reward-confirm'))
    await waitFor(() => expect(confirmed()).toBe(1))
  }, 30_000)

  it('offers "确认收到" on every owed reward, marked paid or not, and greys what is received', async () => {
    server({ method: 'SPONSOR_CASH', figures: [700, 200, 500], rows: [
      row({ attemptId: 'a5', name: '一碗面的讲究', sponsorCompany: '老街面馆（样板）', reward: '500', rewardStatus: 'CASH',
        rewardMethod: 'SPONSOR_CASH', cashRewardId: 'c1', cashStatus: 'DUE', cashCode: '7K2F', submittedAt: day(11, 29) }),
      row({ attemptId: 'a6', name: '面馆的老汤', sponsorCompany: '老街面馆（样板）', reward: '200', rewardStatus: 'CASH',
        rewardMethod: 'SPONSOR_CASH', cashRewardId: 'c2', cashStatus: 'CONFIRMED', cashCode: 'Q9P1', submittedAt: day(10, 2) }),
    ] })
    const page = await open('SPONSOR_CASH')
    await waitFor(() => expect(lines(page)).toHaveLength(2))
    expect(words(page)).toEqual(['待收 ¥500（值 500 学分）· 编码 7K2F',
      '已收到 ¥200（值 200 学分）'])
    expect(lines(page)[1]).toHaveAttribute('data-tone', 'done')
    // ⑯d: the Sponsor pays outside the app, so the owed one has the button before it is marked paid; the board draws
    // no "等发起方付款" state. Nothing on the received one.
    const confirms = within(page).getAllByTestId('kudos-reward-confirm')
    expect(confirms).toHaveLength(1)
    expect(confirms[0]).toHaveTextContent('确认收到')
    expect(within(page).getAllByTestId('kudos-reward')[0]).toContainElement(confirms[0])
    expect(within(page).queryByTestId('kudos-reward-waiting')).toBeNull()
    expect(within(page).queryByTestId('kudos-reward-note')).toBeNull()
  })

  it('shows the Sponsor’s note under a reward marked paid (taker canvas v250), with "确认收到"', async () => {
    server({ method: 'SPONSOR_CASH', figures: [500, 0, 500], rows: [
      row({ attemptId: 'a5', name: '一碗面的讲究', sponsorCompany: '老街面馆（样板）', reward: '500', rewardStatus: 'CASH',
        rewardMethod: 'SPONSOR_CASH', cashRewardId: 'c1', cashStatus: 'MARKED_PAID', cashCode: '7K2F',
        cashNote: '已经转到你的 PayPay，备注里写了编码 7K2F。', submittedAt: day(11, 29) }),
    ] })
    const page = await open('SPONSOR_CASH')
    const reward = await within(page).findByTestId('kudos-reward')
    await waitFor(() => expect(within(reward).getByTestId('kudos-reward-note'))
      .toHaveTextContent('发起方附注：已经转到你的 PayPay，备注里写了编码 7K2F。'))
    expect(within(reward).getByTestId('kudos-reward-note')).toHaveClass('text-muted-foreground', 'text-[13px]')
    expect(within(reward).getByTestId('kudos-reward-confirm')).toHaveTextContent('确认收到')
    await expectAccessible()
  })
})

describe('⑯e 到店兑换奖品', () => {
  it('is the board word for word, with "领奖码" to the pass', async () => {
    server({
      method: 'OFFLINE_REDEEM', figures: [500, 400, 100],
      rows: [
        row({ attemptId: 'b1', name: '一片叶子背后的山', sponsorCompany: '云岭茶舍（样板）', reward: '100',
          rewardStatus: 'REDEEM', rewardMethod: 'OFFLINE_REDEEM', prizeName: '试饮装', redemptionId: 'r1',
          redeemStatus: 'DUE', redeemExpiresAt: inDays(29), submittedAt: new Date().toISOString() }),
        row({ attemptId: 'b2', name: '-20℃：我该怎么做？', sponsorCompany: '雪乡文旅（样板）', reward: '300',
          rewardStatus: 'REDEEM', rewardMethod: 'OFFLINE_REDEEM', prizeName: '雪乡门票', redemptionId: 'r2',
          redeemStatus: 'REDEEMED', redeemedAt: day(11, 2), submittedAt: day(10, 30) }),
        row({ attemptId: 'b3', name: '员工入职安全须知', sponsorCompany: '华擎重工集团（样板）', reward: '100',
          rewardStatus: 'REDEEM', rewardMethod: 'OFFLINE_REDEEM', prizeName: '安全帽', redemptionId: 'r3',
          redeemStatus: 'REDEEMED', submittedAt: day(10, 12) }),
        row({ attemptId: 'b4', name: '面馆的老汤', sponsorCompany: '老街面馆（样板）', reward: '50',
          rewardStatus: 'REDEEM', rewardMethod: 'OFFLINE_REDEEM', prizeName: '小菜一份', redemptionId: 'r4',
          redeemStatus: 'EXPIRED', redeemExpiresAt: day(10, 20), submittedAt: day(9, 20) }),
      ],
    })
    const page = await open('OFFLINE_REDEEM')
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('到店兑换奖品')
    const figures = await within(page).findByTestId('kudos-method-figures')
    expect(within(figures).getAllByRole('term').map((term) => term.textContent)).toEqual(['获得', '已领取', '待领取'])
    expect(within(figures).getAllByRole('definition').map((value) => value.textContent)).toEqual(['500', '400', '100'])
    expect(within(page).getByTestId('kudos-method-note'))
      .toHaveTextContent('到发起方的店里出示领奖码，店员交给你就算领了。每份奖品有领取期限。')
    await waitFor(() => expect(lines(page)).toHaveLength(4))
    expect(within(page).getAllByTestId('kudos-reward-sub')[0]).toHaveTextContent('云岭茶舍（样板）· 今天')
    expect(words(page)).toEqual([
      '试饮装 · 值 100 学分 · 还剩 29 天', '雪乡门票 · 值 300 学分 · 11月2日已领', '安全帽 · 值 100 学分 · 已领',
      '小菜一份 · 值 50 学分 · 10月20日过期，没领'])
    expect(lines(page).map((line) => line.dataset.tone)).toEqual(['owed', 'done', 'done', 'done'])
    const codes = within(page).getAllByTestId('kudos-reward-code')
    expect(codes).toHaveLength(1)
    expect(codes[0]).toHaveTextContent('领奖码')
    expect(codes[0]).toHaveAttribute('href', '/scan/pass/r1')
    await expectAccessible()
  }, 30_000)
})

describe('⑯f 电子奖品', () => {
  it('is the board word for word', async () => {
    server({ method: 'DIGITAL_PRIZE', figures: [120, 0, 120], rows: [
      row({ attemptId: 'd1', name: '笔记本电脑选购指南', sponsorCompany: 'LENOVO', reward: '120', rewardStatus: 'DIGITAL',
        rewardMethod: 'DIGITAL_PRIZE', prizeName: '电子优惠券', digitalPrizeId: 'g1', digitalStatus: 'DUE',
        digitalSendBy: inDays(3), submittedAt: day(11, 30) }),
    ] })
    const page = await open('DIGITAL_PRIZE')
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('电子奖品')
    const figures = await within(page).findByTestId('kudos-method-figures')
    expect(within(figures).getAllByRole('term').map((term) => term.textContent)).toEqual(['获得', '已收到', '待发来'])
    expect(within(figures).getAllByRole('definition').map((value) => value.textContent)).toEqual(['120', '0', '120'])
    expect(within(page).getByTestId('kudos-method-note'))
      .toHaveTextContent('电子奖品由发起方发来（兑换码、下载链接等），发来后在通知里也能看到。')
    expect(await within(page).findByTestId('kudos-reward-line'))
      .toHaveTextContent('电子优惠券 · 值 120 学分 · 等发起方发来')
    expect(within(page).getByTestId('kudos-reward-sub')).toHaveTextContent('LENOVO · 11月30日')
    expect(within(page).getByTestId('kudos-reward-open')).toHaveAttribute('href', '/result/d1')
    expect(within(page).queryByTestId('kudos-reward-note')).toBeNull()
    await expectAccessible()
  }, 30_000)

  it('reads "已发来" in the page’s colour with the Sponsor’s note under it (taker canvas v250)', async () => {
    server({ method: 'DIGITAL_PRIZE', figures: [120, 0, 120], rows: [
      row({ attemptId: 'd1', name: '笔记本电脑选购指南', sponsorCompany: 'LENOVO', reward: '120', rewardStatus: 'DIGITAL',
        rewardMethod: 'DIGITAL_PRIZE', prizeName: '电子优惠券', digitalPrizeId: 'g1', digitalStatus: 'DELIVERED',
        digitalNote: '兑换码在通知里，结账时输入，12月31日前有效。', submittedAt: day(11, 30) }),
    ] })
    const page = await open('DIGITAL_PRIZE')
    const line = await within(page).findByTestId('kudos-reward-line')
    expect(line).toHaveTextContent('电子优惠券 · 值 120 学分 · 已发来')
    expect(line).toHaveClass('text-foreground')
    expect(within(page).getByTestId('kudos-reward-note'))
      .toHaveTextContent('发起方附注：兑换码在通知里，结账时输入，12月31日前有效。')
    await expectAccessible()
  }, 30_000)
})

describe('empty and loading (⑦c ⑦d)', () => {
  // ⑦c rule 1: what is not there, then when there will be something; in the method's own words.
  it.each([
    ['PLATFORM', '还没有平台支付学分的奖励'],
    ['SPONSOR_CASH', '还没有发起方直接付现金的奖励'],
    ['OFFLINE_REDEEM', '还没有到店兑换的奖品'],
    ['DIGITAL_PRIZE', '还没有电子奖品'],
  ] as const)('says there is none yet for %s, and when there will be', async (method, title) => {
    server({ method, figures: [0, 0, 0], rows: [] })
    const page = await open(method)
    const empty = await within(page).findByTestId('kudos-empty')
    expect(within(empty).getByRole('heading')).toHaveTextContent(title)
    expect(empty).toHaveTextContent('答这种奖励的知识问答合格，就会记在这里')
  })

  it('shows grey shapes, not a spinner, while the first reads come', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    server({ method: 'PLATFORM', figures: [0, 0, 0], rows: [], never: true })
    window.history.replaceState(null, '', '/wallet/kudos/PLATFORM')
    render(<App />)
    const figures = await screen.findByTestId('kudos-method-loading')
    await vi.advanceTimersByTimeAsync(400)
    await waitFor(() => expect(figures).toHaveAttribute('data-phase', 'shown'))
    expect(screen.getByTestId('kudos-rewards-loading').querySelectorAll('[data-bone]').length).toBeGreaterThan(3)
    expect(screen.queryByRole('progressbar')).toBeNull()
  })
})

describe('the texts', () => {
  it('have the same keys in the three languages, none empty, and no currency name', () => {
    const english = keyPaths(kudosMethodMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(kudosMethodMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(APP, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(APP, lng), lng).toEqual([])
      expect(JSON.stringify(kudosMethodMessages[lng]), lng).not.toMatch(/JPY|yen|円|日元|¥|USD|\$/i)
    }
  })
})

describe('dotted (⑯d sub line)', () => {
  it('writes no space between a full-width closing bracket and the dot', () => {
    expect(dotted(['老街面馆（样板）', '11月29日'])).toBe('老街面馆（样板）· 11月29日')
    expect(dotted(['LENOVO', '11月30日'])).toBe('LENOVO · 11月30日')
    expect(dotted(['Old Street (sample)', 'Nov 29'])).toBe('Old Street (sample) · Nov 29')
    expect(dotted([undefined, '今天'])).toBe('今天')
    expect(dotted(['老街面馆', ''])).toBe('老街面馆')
  })
})
