import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { PLACE, staffServer } from '../staff/staffServer'

// jsdom has no canvas: the QR code is drawn as text.
vi.mock('qrcode', () => ({ default: { toString: vi.fn(async (text: string) => `<svg>${text}</svg>`) } }))

const PRIZE = { passId: 'pass-1', redemptionId: 'r1', publicationName: 'Fridge quiz', description: 'Beef noodles',
  amount: 30, takerName: 'M**', status: 'DUE', passExpiresAt: '2099-01-01T00:01:00Z', score: null }
const REDEEMED = { status: 200, body: { output: { redemptionId: 'r1', status: 'REDEEMED', revision: 2 } } }

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => vi.restoreAllMocks())

describe('a Learner\'s prize pass at the counter (Q89c; board ㊱b)', () => {
  it('is read at the staff desk by its digits and the prize handed over', async () => {
    const { processCalls } = staffServer({ staffOf: PLACE, pass: PRIZE,
      processes: { QB_STAFF_REDEMPTION_PASS_REDEEM: REDEEMED } })
    window.history.replaceState(null, '', '/staff?tab=look')
    render(<App />)
    const section = await screen.findByTestId('staff-customer-pass')
    await userEvent.type(within(section).getByTestId('staff-pass-digits'), '123 456')
    await userEvent.click(within(section).getByTestId('staff-pass-read'))
    expect(await screen.findByTestId('pass-prize-description')).toHaveTextContent('Beef noodles')
    // The Taker's name only by its first character (Q121e); a prize won without a score shows the quiz alone.
    expect(screen.getByTestId('pass-prize-taker')).toHaveTextContent('M**')
    expect(screen.getByTestId('pass-prize-from')).toHaveTextContent(/^Fridge quiz$/)
    // ㊱b: the card's 16 px corners, 交给学者 in ink, 不是这个 the outline pill (unfilled in dark).
    expect(screen.getByTestId('pass-prize-description').parentElement).toHaveClass('rounded-[16px]')
    expect(screen.getByTestId('pass-hand-over')).toHaveClass('bg-foreground', 'text-background')
    expect(screen.getByTestId('pass-not-this')).toHaveClass('border-(--qb-outline)', 'bg-transparent')
    expect(processCalls('QB_STAFF_REDEMPTION_PASS_CHECK')).toEqual([{ typedDigits: '123456' }])
    await expectAccessible()
    await userEvent.click(screen.getByTestId('pass-hand-over'))
    await waitFor(() => expect(processCalls('QB_STAFF_REDEMPTION_PASS_REDEEM')).toEqual([{ passId: 'pass-1' }]))
    expect(await screen.findByTestId('pass-next')).toHaveTextContent('Next Learner')
  })

  it('opens from a scan at a staff member\'s phone as the desk, and is only a Learner\'s pass to anybody else',
    async () => {
      const { processCalls } = staffServer({ staffOf: PLACE, pass: PRIZE })
      window.history.replaceState(null, '', '/pass/pass-key-1')
      const { unmount } = render(<App />)
      expect(await screen.findByTestId('pass-prize-description')).toHaveTextContent('Beef noodles')
      expect(processCalls('QB_STAFF_REDEMPTION_PASS_CHECK')).toEqual([{ scannedPass: 'pass-key-1' }])
      // The desk itself, at "查领奖码", with no bar to go back.
      expect(screen.getByTestId('staff-desk')).toHaveAttribute('data-tab', 'look')
      expect(screen.getByTestId('staff-tab-look')).toHaveAttribute('aria-current', 'page')
      expect(screen.queryByTestId('sub-head')).toBeNull()
      // "不是这个" goes on at the desk, reading another.
      await userEvent.click(screen.getByTestId('pass-not-this'))
      await waitFor(() => expect(window.location.pathname + window.location.search).toBe('/staff?tab=look'))
      expect(await screen.findByTestId('staff-pass-digits')).toHaveValue('')
      unmount()
      vi.restoreAllMocks()

      const other = staffServer()
      window.history.replaceState(null, '', '/pass/pass-key-1')
      render(<App />)
      expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('This is a Learner\'s prize pass')
      expect(other.processCalls('QB_STAFF_REDEMPTION_PASS_CHECK')).toEqual([])
    })
})
