import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { APP } from '../messages'
import { passMessages } from '../pass/messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { redeemLink } from './api'
import { staffMessages } from './messages'
import { counterPrize, handledPrize, ISSUED, PLACE, staffServer } from './staffServer'

// jsdom has no canvas: the QR code is drawn as text.
vi.mock('qrcode', () => ({ default: { toString: vi.fn(async (text: string) => `<svg>${text}</svg>`) } }))

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(async () => {
  session.clear()
  session.store('access', 'refresh')
  await changeLanguage('zh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  await changeLanguage('en')
})

/** Every text of the staff pages and the counter's pass, in every language. */
function allTexts(): string[] {
  const out: string[] = []
  const walk = (value: unknown) => {
    if (typeof value === 'string') out.push(value)
    else if (value && typeof value === 'object') Object.values(value).forEach(walk)
  }
  for (const lng of LANGUAGES) {
    walk(staffMessages[lng])
    walk(passMessages[lng].pass.counter)
  }
  return out
}

describe('the staff texts', () => {
  it('are in every language, and never call a Learner a customer', () => {
    const english = keyPaths(staffMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(staffMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(APP, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(APP, lng), lng).toEqual([])
    }
    // The requester (no-customer-word): a Taker is 学者 / 学者 / Taker, on the staff's pages too.
    expect(allTexts().filter((text) => /顾客|お客様|customer/i.test(text))).toEqual([])
    expect(redeemLink('a b', 'https://quizbuks.com')).toBe('https://quizbuks.com/redeem/a%20b')
  })
})

describe('the counter (board ㊱)', () => {
  it('starts with the Sponsor and four tabs, at the counter code', async () => {
    const { processCalls } = staffServer({ staffOf: PLACE, counter: [counterPrize({}),
      counterPrize({ redemptionId: 'r2' })], processes: { QB_STAFF_REDEEM_CODE_ISSUE: ISSUED } })
    window.history.replaceState(null, '', '/staff')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('云岭茶舍（样板）')
    expect(screen.getByTestId('lead-note')).toHaveTextContent('柜台 · 店员')
    expect(screen.getByTestId('lead-link')).toHaveAttribute('href', '/s/yunling')
    // The four tabs, in the board's order; "待确认" with its count as a pill (the requester 2026-12-04).
    await waitFor(() => expect(screen.getByTestId('staff-tab-pending')).toHaveTextContent('待确认2'))
    expect(['code', 'look', 'pending', 'today'].map((key) => screen.getByTestId(`staff-tab-${key}`).textContent))
      .toEqual(['柜台码', '查领奖码', '待确认2', '今天'])
    const pill = within(screen.getByTestId('staff-tab-pending')).getByText('2')
    expect(pill).toHaveClass('rounded-full')
    expect(screen.getByTestId('staff-tab-code')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('staff-tab-look')).toHaveAttribute('href', '/staff?tab=look')
    // The code: the image, the ask and the two lines; no link text, no time it works until.
    const code = await screen.findByTestId('staff-code')
    const image = await within(code).findByTestId('staff-code-image')
    expect(image).toHaveAttribute('data-link', `${window.location.origin}/redeem/staff-key-1`)
    expect(image).toHaveAttribute('width', '280')
    // ㊱: framed as the board, 16 px corners and the outline line.
    expect(image).toHaveClass('rounded-[16px]', 'border-(--qb-outline)')
    expect(code).toHaveTextContent('请学者用"扫码"扫这个码扫了就直接领取，不用你再点确认。码每分钟自动更新，截图无效。')
    expect(code).not.toHaveTextContent('/redeem/')
    expect(processCalls('QB_STAFF_REDEEM_CODE_ISSUE')).toEqual([{}])
    // T5: the counter is one of ⑭'s short rows, not one of its seven: none of those is marked.
    expect(within(screen.getByTestId('side-rail-rows')).queryAllByRole('link', { current: 'page' })).toEqual([])
    expect(document.body.textContent).not.toMatch(/顾客/)
    await expectAccessible()
  })

  it('writes no count on "待确认" when nothing waits, and says so in the tab', async () => {
    staffServer({ staffOf: PLACE, counter: [] })
    window.history.replaceState(null, '', '/staff?tab=pending')
    render(<App />)
    const claims = await screen.findByTestId('staff-claims')
    expect(screen.getByTestId('staff-tab-pending')).toHaveTextContent(/^待确认$/)
    expect(screen.getByTestId('staff-tab-pending')).toHaveAttribute('aria-current', 'page')
    expect(claims).toHaveTextContent('扫了店里打印的码的学者，要你看一眼再确认')
    expect(within(claims).getByTestId('staff-claims-none')).toHaveTextContent('没有要确认的领取')
  })

  it('lists the claims to confirm with the Learner, the time and the minutes left, and answers them', async () => {
    const { processCalls } = staffServer({ staffOf: PLACE, counter: [counterPrize({})],
      processes: { QB_STAFF_REDEMPTION_CONFIRM: { status: 200, body: { output: { redemptionId: 'r1',
        status: 'REDEEMED', revision: 2 } } } } })
    window.history.replaceState(null, '', '/staff?tab=pending')
    render(<App />)
    const claim = await screen.findByTestId('staff-claim')
    expect(within(claim).getByTestId('staff-claim-prize')).toHaveTextContent('古树普洱试饮装 1 份')
    expect(within(claim).getByTestId('staff-claim-taker')).toHaveTextContent('学者 张** · 15:40 扫码')
    expect(within(claim).getByTestId('staff-claim-left')).toHaveTextContent('4 分钟内')
    // "不给" first (one share), then "已交给学者" (two).
    expect(within(claim).getAllByRole('button').map((b) => b.textContent)).toEqual(['不给', '已交给学者'])
    expect(processCalls('QB_STAFF_REDEEM_CODE_ISSUE')).toEqual([])
    await expectAccessible()
    await userEvent.click(within(claim).getByTestId('staff-claim-confirm'))
    await waitFor(() => expect(processCalls('QB_STAFF_REDEMPTION_CONFIRM')).toEqual([{ redemptionId: 'r1' }]))
  })

  it('shows today\'s prizes by the deployment\'s day, and the way to the whole record', async () => {
    const { queries } = staffServer({ staffOf: PLACE, handled: [handledPrize(1), handledPrize(2,
      { description: '茶点一份', redeemedAt: '2026-12-02T04:05:00Z' })] })
    window.history.replaceState(null, '', '/staff?tab=today')
    render(<App />)
    expect(await screen.findByTestId('staff-today-title')).toHaveTextContent('今天已交付 2 份')
    // ㊱'s 今天 tab: the count as a small grey line, the rows in the regular weight.
    expect(screen.getByTestId('staff-today-title')).toHaveClass('text-muted-foreground', 'text-[13px]', 'font-normal')
    await waitFor(() => expect(screen.getAllByTestId('staff-today-item').map((row) => row.textContent))
      .toEqual(['古树普洱试饮装 1 份14:12', '茶点一份13:05']))
    expect(screen.getByTestId('staff-handled-link')).toHaveTextContent('看全部交付记录')
    expect(screen.getByTestId('staff-handled-link')).toHaveAttribute('href', '/staff/handled')
    expect(queries('qb.app.staff-handled').map((b) => (b.params as { period: string }).period)).toContain('TODAY')
  })

  it('says so when nothing was handed over today', async () => {
    staffServer({ staffOf: PLACE, handled: [] })
    window.history.replaceState(null, '', '/staff?tab=today')
    render(<App />)
    expect(await screen.findByTestId('staff-today-title')).toHaveTextContent('今天已交付 0 份')
    expect(screen.getByTestId('staff-today-none')).toHaveTextContent('这段期间没有交付')
  })

  it('says so when the staff member is removed while the counter is open', async () => {
    const removed = { status: 422, body: { title: 'Rejected', status: 422, detail: '你不是发起方的店员。',
      violations: [{ field: null, ruleCode: 'QB_NOT_STAFF', message: '你不是发起方的店员。' }] } }
    const { setStaffOf } = staffServer({ staffOf: PLACE, counter: [counterPrize({})],
      processes: { QB_STAFF_REDEMPTION_CONFIRM: removed } })
    window.history.replaceState(null, '', '/staff?tab=pending')
    render(<App />)
    const claim = await screen.findByTestId('staff-claim')
    setStaffOf(null)
    await userEvent.click(within(claim).getByTestId('staff-claim-confirm'))
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('你不是发起方的店员'))
  })

  it('tells a Learner on no staff so with one way on, and asks for no code', async () => {
    const { processCalls } = staffServer()
    window.history.replaceState(null, '', '/staff')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('你不是发起方的店员')
    expect(screen.getByTestId('staff-to-account')).toHaveAttribute('href', '/account/id')
    expect(screen.getByTestId('staff-to-account')).toHaveTextContent('前往账户')
    expect(processCalls('QB_STAFF_REDEEM_CODE_ISSUE')).toEqual([])
  })
})

describe('the prize pass at the counter (board ㊱b)', () => {
  const PASS = { passId: 'pass-1', redemptionId: 'r1', publicationName: '一片叶子背后的山',
    description: '古树普洱试饮装 1 份', amount: 100, takerName: '张**', status: 'DUE',
    passExpiresAt: '2099-01-01T00:01:00Z', score: 45 }

  it('reads the digits, shows the prize on its card, goes back with "不是这个", and hands it over', async () => {
    const { processCalls } = staffServer({ staffOf: PLACE, pass: PASS,
      processes: { QB_STAFF_REDEMPTION_PASS_REDEEM: { status: 200, body: { output: { redemptionId: 'r1',
        status: 'REDEEMED', revision: 2 } } } } })
    window.history.replaceState(null, '', '/staff?tab=look')
    render(<App />)
    const look = await screen.findByTestId('staff-customer-pass')
    expect(within(look).getByTestId('staff-scan-taker')).toHaveTextContent('扫学者的码')
    expect(within(look).getByTestId('staff-scan-taker')).toHaveAttribute('href', '/scan')
    expect(within(look).getByTestId('staff-pass-or')).toHaveTextContent('或输入学者报的 6 位数字')
    expect(within(look).getByLabelText('6 位数字')).toBe(within(look).getByTestId('staff-pass-digits'))
    expect(within(look).getByTestId('staff-pass-read')).toHaveTextContent('查询')
    expect(within(look).getByTestId('staff-pass-read')).toBeDisabled()
    await userEvent.type(within(look).getByTestId('staff-pass-digits'), '482 913')
    await userEvent.click(within(look).getByTestId('staff-pass-read'))
    const card = await screen.findByTestId('pass-prize')
    expect(within(card).getByTestId('pass-prize-description')).toHaveTextContent('古树普洱试饮装 1 份')
    expect(card).toHaveTextContent('学者张**来自一片叶子背后的山 · 45 分价值100 学分')
    expect(within(card).getAllByRole('button').map((b) => b.textContent)).toEqual(['交给学者', '不是这个'])
    expect(processCalls('QB_STAFF_REDEMPTION_PASS_CHECK')).toEqual([{ typedDigits: '482913' }])
    await expectAccessible()
    // "不是这个": back to the input, nothing handed over.
    await userEvent.click(within(card).getByTestId('pass-not-this'))
    expect(await screen.findByTestId('staff-pass-digits')).toHaveValue('')
    expect(processCalls('QB_STAFF_REDEMPTION_PASS_REDEEM')).toEqual([])
    await userEvent.type(screen.getByTestId('staff-pass-digits'), '482913')
    await userEvent.click(screen.getByTestId('staff-pass-read'))
    await userEvent.click(await screen.findByTestId('pass-hand-over'))
    await waitFor(() => expect(processCalls('QB_STAFF_REDEMPTION_PASS_REDEEM')).toEqual([{ passId: 'pass-1' }]))
    const handed = await screen.findByTestId('pass-handed')
    expect(handed).toHaveTextContent('已交付古树普洱试饮装 1 份 · 学者的手机上也显示了"已领取"下一位学者')
    await userEvent.click(within(handed).getByTestId('pass-next'))
    expect(await screen.findByTestId('staff-pass-digits')).toHaveValue('')
    expect(document.body.textContent).not.toMatch(/顾客/)
  })
})
