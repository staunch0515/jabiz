import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { handledPrize, NO_TOTALS, PLACE, staffServer, TOTALS } from './staffServer'
import { fixDay } from '../test/fixedDay'

// The dates these rows show hold on one day, not on the day the tests run (Q123d).
fixDay()

vi.mock('qrcode', () => ({ default: { toString: vi.fn(async (text: string) => `<svg>${text}</svg>`) } }))

/** The list's end comes into view at once: each page after the first is asked for as the list grows. */
class SeenAtOnce {
  private readonly callback: IntersectionObserverCallback
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback
  }
  observe() {
    queueMicrotask(() => this.callback([{ isIntersecting: true } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver))
  }
  unobserve() {}
  disconnect() {}
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(async () => {
  session.clear()
  session.store('access', 'refresh')
  vi.stubGlobal('IntersectionObserver', SeenAtOnce)
  await changeLanguage('zh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  await changeLanguage('en')
})

describe('what the staff member handed over (boards ㊼ ㊼b ㊼c)', () => {
  it('starts with its title and the Sponsor, then the three figures and the zone, then the periods', async () => {
    staffServer({ staffOf: PLACE, totals: TOTALS, handled: [handledPrize(1)] })
    window.history.replaceState(null, '', '/staff/handled')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('交付记录')
    expect(screen.getByTestId('lead-note')).toHaveTextContent('云岭茶舍（样板） · 你在柜台交给学者的奖品')
    expect(await screen.findByTestId('staff-handled-today')).toHaveTextContent('今天3 份值 300 学分')
    expect(screen.getByTestId('staff-handled-week')).toHaveTextContent('7 天4 份值 400 学分')
    expect(screen.getByTestId('staff-handled-this-month')).toHaveTextContent('本月4 份值 400 学分')
    expect(screen.getByTestId('staff-handled-zone')).toHaveTextContent('按日本时间计算')
    expect(within(screen.getByTestId('staff-handled-period')).getAllByRole('radio').map((r) => r.textContent))
      .toEqual(['今天', '7 天', '本月', '全部'])
    // ㊼: the switch spans the column in four equal parts.
    expect(screen.getByTestId('staff-handled-period')).toHaveClass('w-full', 'auto-cols-fr')
    // No "show more", no button to the code.
    expect(screen.queryByTestId('staff-handled-more')).toBeNull()
    expect(screen.queryByTestId('staff-handled-code')).toBeNull()
    expect(document.body.textContent).not.toMatch(/顾客/)
  })

  it('writes a row as the prize and its value, then the time, the Learner and the quiz; the end of the list', async () => {
    staffServer({ staffOf: PLACE, totals: TOTALS, handled: [handledPrize(1)] })
    window.history.replaceState(null, '', '/staff/handled')
    render(<App />)
    const row = await screen.findByTestId('staff-handled-row')
    expect(row).toHaveTextContent('古树普洱试饮装 1 份值 100 学分')
    expect(within(row).getByTestId('staff-handled-row-line')).toHaveTextContent('14:12 · 学者 张** · 一片叶子背后的山')
    expect(await screen.findByTestId('list-end')).toHaveTextContent('没有更多了')
    await expectAccessible()
  })

  it('loads on as the list is scrolled, and groups "全部" by month with dates', async () => {
    const all = [
      ...Array.from({ length: 22 }, (_, i) => handledPrize(i + 1)),
      handledPrize(99, { redeemedAt: '2026-11-28T03:00:00Z' }),
    ]
    const { queries } = staffServer({ staffOf: PLACE, totals: TOTALS, handled: { TODAY: all.slice(0, 22), ALL: all } })
    window.history.replaceState(null, '', '/staff/handled')
    render(<App />)
    await waitFor(() => expect(screen.getAllByTestId('staff-handled-row')).toHaveLength(22))
    expect(queries('qb.app.staff-handled').map((b) => b.offset)).toEqual([0, 20])
    expect(screen.queryAllByTestId('staff-handled-month')).toHaveLength(0)
    await userEvent.click(within(screen.getByTestId('staff-handled-period')).getByRole('radio', { name: '全部' }))
    // ㊼b: 全部 keeps the switch across the column, as every other period.
    expect(screen.getByTestId('staff-handled-period')).toHaveClass('w-full', 'auto-cols-fr')
    await waitFor(() => expect(screen.getAllByTestId('staff-handled-row')).toHaveLength(23))
    const months = screen.getAllByTestId('staff-handled-month')
    expect(months.map((m) => [m.tagName, m.textContent])).toEqual([['H2', '12月'], ['H2', '11月']])
    expect(within(screen.getAllByTestId('staff-handled-row')[0]).getByTestId('staff-handled-row-line'))
      .toHaveTextContent('12月2日 14:12 · 学者 张** · 一片叶子背后的山')
    expect(await screen.findByTestId('list-end')).toHaveTextContent('没有更多了')
  })

  it('writes the figures at 0 and an empty line of the period\'s own (㊼c)', async () => {
    staffServer({ staffOf: PLACE, totals: NO_TOTALS, handled: [] })
    window.history.replaceState(null, '', '/staff/handled')
    render(<App />)
    expect(await screen.findByTestId('staff-handled-today')).toHaveTextContent('今天0 份值 0 学分')
    expect(screen.getByTestId('staff-handled-week')).toHaveTextContent('7 天0 份值 0 学分')
    expect(screen.getByTestId('staff-handled-this-month')).toHaveTextContent('本月0 份值 0 学分')
    expect(await screen.findByTestId('staff-handled-none')).toHaveTextContent('今天还没有交给学者的奖品')
    // ㊼c: one plain grey line, no heading.
    expect(within(screen.getByTestId('staff-handled-none')).queryByRole('heading')).toBeNull()
    expect(within(screen.getByTestId('staff-handled-none')).getByText('今天还没有交给学者的奖品')).toHaveClass('text-muted-foreground', 'text-[15px]')
    const period = screen.getByTestId('staff-handled-period')
    for (const [name, text] of [['7 天', '这 7 天还没有交给学者的奖品'], ['本月', '这个月还没有交给学者的奖品'],
      ['全部', '你还没有交给学者的奖品']]) {
      await userEvent.click(within(period).getByRole('radio', { name }))
      await waitFor(() => expect(screen.getByTestId('staff-handled-none')).toHaveTextContent(text))
    }
    await expectAccessible()
  })

  it('says so to a Learner on no staff', async () => {
    staffServer()
    window.history.replaceState(null, '', '/staff/handled')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('你不是发起方的店员')
  })
})
