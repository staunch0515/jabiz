import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { frameServer, prize } from '../test/frameServer'
import { createDecoder } from '../scan/decoder'

vi.mock('qrcode', () => ({ default: { toString: vi.fn(async (text: string) => `<svg>${text}</svg>`) } }))
vi.mock('../scan/decoder', () => ({ createDecoder: vi.fn() }))

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.mocked(createDecoder).mockResolvedValue({ decode: vi.fn(async () => null) })
  const stream = { getTracks: () => [{ stop: vi.fn() }], getVideoTracks: () => [] } as unknown as MediaStream
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true,
    value: { getUserMedia: vi.fn(async () => stream) } })
})
afterEach(() => {
  vi.restoreAllMocks()
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined })
})

const DUE = prize()
const SECOND = prize({ prizeId: 'r2', attemptId: 'a2', publicationName: 'Tea week', description: 'A pot of tea' })
const OTHERS = [
  prize({ kind: 'CASH', prizeId: 'c1', status: 'DUE' }),
  prize({ prizeId: 'r3', status: 'CLAIMED' }),
]

describe('the scanner\'s second tab (Q121e ⑬)', () => {
  it('counts the passes that can be shown and leads to them; no pass is shown above the camera', async () => {
    frameServer({ prizes: [DUE, SECOND, ...OTHERS] })
    window.history.replaceState(null, '', '/scan')
    render(<App />)
    const tab = await screen.findByTestId('scan-tab-pass')
    await waitFor(() => expect(tab).toHaveTextContent('Show my pass 2'))
    expect(screen.queryByTestId('pass-show')).toBeNull()
    await userEvent.click(tab)
    expect(window.location.pathname).toBe('/scan/pass')
    expect(await screen.findAllByTestId('my-pass')).toHaveLength(2)
    // ㊵: the gift's box has the board's 12 px corners.
    expect(screen.getAllByTestId('my-pass-icon')[0]).toHaveClass('rounded-[12px]')
  })
})

describe('the tab "Show my pass" (F-F4)', () => {
  it('lists the prizes to collect, each with its pass, and does not start the camera', async () => {
    frameServer({ prizes: [DUE, SECOND, ...OTHERS] })
    window.history.replaceState(null, '', '/scan/pass')
    render(<App />)
    const passes = await screen.findAllByTestId('my-pass')
    expect(passes).toHaveLength(2)
    // ㊵: the prize and its worth, the Sponsor, how long it is good for, and "出示".
    expect(within(passes[0]).getByTestId('my-pass-prize')).toHaveTextContent('A bowl of noodles · worth 100 Kudos')
    // The worth stays on one line however the name wraps.
    expect(within(passes[0]).getByTestId('my-pass-worth')).toHaveClass('whitespace-nowrap')
    expect(within(passes[0]).getByTestId('my-pass-sponsor')).toHaveTextContent('Ramen B')
    expect(within(passes[0]).getByTestId('my-pass-left')).toHaveTextContent(/days left$/)
    expect(within(passes[1]).getByTestId('pass-show')).toHaveAttribute('href', '/scan/pass/r2')
    expect(screen.getByTestId('my-passes-intro'))
      .toHaveTextContent('Show it to the staff at the counter: they scan it or type the 6 digits.')
    expect(screen.getByTestId('scan-tab-pass')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('scan-tab-pass')).toHaveTextContent('Show my pass2')
    // The number is a pill (the requester 2026-12-04).
    expect(screen.getByTestId('scan-tab-count')).toHaveTextContent(/^2$/)
    expect(screen.getByTestId('scan-tab-count')).toHaveClass('rounded-full')
    // Scanning is the floating button's (Q113 §9.2): no entry of the bottom menu is marked.
    expect(document.querySelector('[data-slot="bottom-bar"] [aria-current]')).toBeNull()
    // The tabs come first: no head bar, no way back (the requester: back by the gesture).
    expect(screen.queryByTestId('header-back')).toBeNull()
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled()
    await expectAccessible()
    await userEvent.click(within(passes[0]).getByTestId('pass-show'))
    expect(window.location.pathname).toBe('/scan/pass/r1')
    expect(await screen.findByTestId('pass-qr')).toBeInTheDocument()
  })

  it('has an empty state of the board\'s two sentences, without a button', async () => {
    frameServer({ prizes: [] })
    window.history.replaceState(null, '', '/scan/pass')
    render(<App />)
    const empty = await screen.findByTestId('my-passes-empty')
    expect(empty).toHaveTextContent('No prize pass to show')
    expect(within(empty).queryByRole('link')).toBeNull()
    expect(within(empty).queryByRole('button')).toBeNull()
    // No pass: no number on the tab.
    expect(screen.queryByTestId('scan-tab-count')).toBeNull()
    await expectAccessible()
  })

  it('goes back to the camera on the first tab', async () => {
    frameServer({ prizes: [] })
    window.history.replaceState(null, '', '/scan/pass')
    render(<App />)
    await screen.findByTestId('my-passes-empty')
    await userEvent.click(screen.getByTestId('scan-tab-scan'))
    expect(await screen.findByTestId('scan-page')).toBeInTheDocument()
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalled())
  })
})
