import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor } from '@testing-library/react'
import i18next from 'i18next'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { frameServer, prize } from '../test/frameServer'

vi.mock('qrcode', () => ({ default: { toString: vi.fn(async (text: string) => `<svg>${text}</svg>`) } }))

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  await i18next.changeLanguage('en')
})

const DUE = prize({ sponsorCompany: '云岭茶舍（样板）', description: '古树普洱试饮装 1 份', amount: 100 })

describe('a prize\'s pass (Q121e board ㊶)', () => {
  it('shows, in the board\'s order, the Sponsor, the prize and its worth, the QR, the digits, the time and the hint', async () => {
    await i18next.changeLanguage('zh')
    const { posted } = frameServer({ prizes: [DUE] })
    window.history.replaceState(null, '', '/scan/pass/r1')
    render(<App />)
    const page = await screen.findByTestId('pass-page')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('云岭茶舍（样板）')
    expect(screen.getByTestId('lead-note')).toHaveTextContent('领奖码')
    expect(screen.getByTestId('pass-prize')).toHaveTextContent('古树普洱试饮装 1 份')
    expect(screen.getByTestId('pass-worth')).toHaveTextContent('值 100 学分')
    expect(await screen.findByTestId('pass-qr')).toBeInTheDocument()
    expect(page).toHaveTextContent('扫不了就报数字')
    expect(screen.getByTestId('pass-digits')).toHaveTextContent('123 456')
    // ㊶: the page font at 36 px, weight 800, no extra spacing (not monospace).
    expect(screen.getByTestId('pass-digits')).toHaveClass('text-[36px]', 'font-extrabold', 'tracking-normal')
    expect(screen.getByTestId('pass-digits')).not.toHaveClass('font-mono')
    expect(screen.getByRole('timer')).toHaveTextContent(/^还有 \d+ 秒有效$/)
    expect(screen.getByTestId('pass-hint')).toHaveTextContent('请给柜台的店员看。过期会自动换新码，只能用一次。')
    const order = ['pass-prize', 'pass-worth', 'pass-qr', 'pass-digits', 'pass-left', 'pass-hint']
      .map((id) => screen.getByTestId(id))
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    // No dialog, no "换一个新码" button (it renews by itself), no × or ‹.
    expect(screen.queryByTestId('pass-dialog')).toBeNull()
    expect(screen.queryByTestId('pass-renew')).toBeNull()
    expect(page.textContent).not.toMatch(/[×‹]/)
    // ㊶ (v202) draws no bottom menu and no scan button; the wide screen's left column stays.
    expect(screen.queryByTestId('bottom-menu')).toBeNull()
    expect(screen.queryByTestId('page-fab')).toBeNull()
    expect(screen.getByTestId('side-rail')).toBeInTheDocument()
    expect(posted.filter((p) => p.path === '/api/processes/QB_REDEMPTION_PASS_ISSUE/latest').map((p) => p.body))
      .toEqual([{ redemptionId: 'r1' }])
    await expectAccessible()
  })

  it('turns to "已领取，请享用！" with the time once the counter hands the prize over', async () => {
    await i18next.changeLanguage('zh')
    const row = { ...DUE }
    frameServer({ prizes: [row] })
    window.history.replaceState(null, '', '/scan/pass/r1')
    render(<App />)
    await screen.findByTestId('pass-digits')
    Object.assign(row, { status: 'REDEEMED', redeemedAt: '2026-12-02T07:20:00Z' })
    const done = await screen.findByTestId('pass-collected', {}, { timeout: 5_000 })
    expect(done).toHaveTextContent('已领取，请享用！')
    // "12月2日 16:20", in the device's zone: no year, no dashes.
    expect(screen.getByTestId('pass-collected-at')).toHaveTextContent(/^12月2日 \d{2}:20$/)
    expect(screen.queryByTestId('pass-digits')).toBeNull()
    await expectAccessible()
  })

  it('renews the pass by itself when it runs out', async () => {
    const { posted } = frameServer({ prizes: [DUE], passExpiresAt: () => new Date(Date.now() + 1_500).toISOString() })
    window.history.replaceState(null, '', '/scan/pass/r1')
    render(<App />)
    await screen.findByTestId('pass-digits')
    await waitFor(() => expect(posted.filter((p) => p.path === '/api/processes/QB_REDEMPTION_PASS_ISSUE/latest'))
      .toHaveLength(2), { timeout: 5_000 })
  })

  it('says a prize no longer to collect cannot be collected, and leads back to the passes', async () => {
    frameServer({ prizes: [prize({ status: 'EXPIRED' })] })
    window.history.replaceState(null, '', '/scan/pass/r1')
    render(<App />)
    expect(await screen.findByTestId('pass-gone')).toHaveTextContent('This prize cannot be collected any more.')
    expect(screen.getByRole('link', { name: 'Show my pass' })).toHaveAttribute('href', '/scan/pass')
  })
})
