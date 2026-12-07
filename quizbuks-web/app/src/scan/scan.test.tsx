import { configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { APP } from '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { createDecoder, decodeImage } from './decoder'
import { CAMERA } from './ScanPage'
import { scanMessages } from './messages'
import { scanTarget, targetPath } from './target'
import { fixDay } from '../test/fixedDay'

// The dates these rows show hold on one day, not on the day the tests run (Q123d).
fixDay()

vi.mock('./decoder', () => ({ createDecoder: vi.fn(), decodeImage: vi.fn() }))

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
  sessionPersistence: 'device' }
const ORIGIN = window.location.origin

/** The server for a verified taker in Japan; the redeem code `k1` is the sponsor's screen with no prize to collect. */
function server() {
  const posted: { path: string; body: unknown }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin))
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    if (request.method === 'POST') posted.push({ path, body: await request.clone().json().catch(() => null) })
    switch (path) {
      case '/api/auth/entries/app':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 'u1', displayName: 'Kai', email: 'kai@example.com', roles: ['QB_TAKER'],
          permissions: ['qb.me', 'qb.account.read'], emailVerified: true, idleTimeoutSeconds: 0 })
      case '/api/datasets/urn:jabiz:dataset:me:QbProfile/query':
        return json(200, { items: [{ id: 'p1', version: 1, attributes: { displayName: 'Kai', countryCode: 'JP',
          city: null, preferredCurrency: 'JPY', revision: 1 } }], offset: 0, limit: 1 })
      case '/api/queries/qb.app.inbox-unread':
        return json(200, { items: [{ messages: 0, broadcasts: 0 }], offset: 0, limit: 1 })
      case '/api/queries/qb.me.consents':
        return json(200, { items: [], offset: 0, limit: 20 })
      case '/api/queries/qb.app.staff-of':
        return json(200, { items: [], offset: 0, limit: 1 })
      case '/api/processes/QB_REDEEM_TOKEN_CHECK/latest':
        return json(200, { output: { sponsorCompany: 'Capitals Inc', kind: 'ROTATING', prizes: [] } })
      default:
        return json(404, {})
    }
  })
  return { posted }
}

/**
 * A camera whose stream's tracks record being stopped (with a torch when `torch`), and a decoder reading `texts` one
 * picture after another.
 */
function camera(texts: (string | null)[], getUserMedia?: () => Promise<MediaStream>, torch = false) {
  const stopTrack = vi.fn()
  const track = { stop: stopTrack, getCapabilities: () => ({ torch }), applyConstraints: vi.fn(async () => undefined) }
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true,
    value: { getUserMedia: vi.fn(getUserMedia ?? (async () => stream)) } })
  const queue = [...texts]
  vi.mocked(createDecoder).mockResolvedValue({ decode: vi.fn(async () => (queue.length ? queue.shift()! : null)) })
  return { stopTrack, track, getUserMedia: navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn> }
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
})
afterEach(() => {
  vi.restoreAllMocks()
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined })
})

describe('the scanner texts', () => {
  it('are in every language', () => {
    const english = keyPaths(scanMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(scanMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(APP, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(APP, lng), lng).toEqual([])
    }
  })
})

describe('what a scanned code opens (Q52)', () => {
  it('opens this site\'s publications and redeem codes, under the app\'s path or at the root of old codes', () => {
    expect(scanTarget('https://quizbuks.com/taker/redeem/k%201', 'https://quizbuks.com', '/taker/'))
      .toEqual({ page: 'redeem', id: 'k 1' })
    expect(scanTarget(' https://quizbuks.com/taker/p/pub-1?shell=android ', 'https://quizbuks.com', '/taker/'))
      .toEqual({ page: 'p', id: 'pub-1' })
    expect(scanTarget('https://quizbuks.com/redeem/k1', 'https://quizbuks.com', '/taker/'))
      .toEqual({ page: 'redeem', id: 'k1' })
    expect(scanTarget(`${ORIGIN}/redeem/k1`)).toEqual({ page: 'redeem', id: 'k1' })
    expect(targetPath({ page: 'redeem', id: 'k 1' })).toBe('/redeem/k%201')
  })

  it('opens nothing else: another site, another page of the app, plain text', () => {
    const site = 'https://quizbuks.com'
    for (const text of ['https://quizbuks.com.evil.example/taker/redeem/k1', 'http://quizbuks.com/taker/redeem/k1',
      'https://evil.example/taker/redeem/k1', 'https://quizbuks.com/taker/play/a1', 'https://quizbuks.com/taker/result/a1',
      'https://quizbuks.com/taker/', 'https://quizbuks.com/admin/redeem/k1', 'javascript:alert(1)', 'k1', '']) {
      expect(scanTarget(text, site, '/taker/'), text).toBeNull()
    }
  })
})

describe('the scanner (Q52)', () => {
  it('is the floating button of a first-level page, starts the camera, ignores a foreign code and opens the scanned redeem code', async () => {
    const { posted } = server()
    const { stopTrack, getUserMedia } = camera([null, 'https://evil.example/redeem/x', `${ORIGIN}/redeem/k1`])
    window.history.replaceState(null, '', '/history')
    render(<App />)
    // Q113 §9.2: scanning is the floating button (and the left column's main button), no longer in a menu at the top.
    expect(screen.queryByTestId('app-menu')).toBeNull()
    await userEvent.click(await screen.findByTestId('page-fab'))
    expect(window.location.pathname).toBe('/scan')
    expect(await screen.findByTestId('scan-page')).toBeInTheDocument()
    // Board ⑬: no way back on the screen (back by the gesture), not even the frame's head behind the camera.
    expect(screen.queryByTestId('header-back')).toBeNull()
    expect(screen.queryByTestId('header')).toBeNull()
    // The back camera, no sound.
    expect(getUserMedia).toHaveBeenCalledWith({ video: CAMERA, audio: false })
    expect(CAMERA).toMatchObject({ width: { ideal: 1920 }, height: { ideal: 1080 } })
    // A code of another site is said to be none of QuizBuks's, and the camera keeps looking.
    expect(await screen.findByText(/This is not a QuizBuks code/)).toBeInTheDocument()
    await expectAccessible()
    // This site's redeem code opens its page in place of the scanner, and the camera stops.
    expect(await screen.findByTestId('redeem-page')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/redeem/k1')
    expect(stopTrack).toHaveBeenCalled()
    expect(posted.filter((p) => p.path === '/api/processes/QB_REDEEM_TOKEN_CHECK/latest').map((p) => p.body))
      .toEqual([{ scannedKey: 'k1' }])
    // The scanner is not in the history: back leaves the prize for where the person was. The prize is a page of scanning.
    // Scanning is the floating button's (Q113 §9.2): no entry of the bottom menu is marked.
    expect(document.querySelector('[data-slot="bottom-bar"] [aria-current]')).toBeNull()
  })

  it('opens a publication\'s page from a shop\'s poster', async () => {
    server()
    camera([`${ORIGIN}/p/pub-1`])
    window.history.replaceState(null, '', '/scan')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/p/pub-1'))
  })

  it('says how to scan otherwise when the camera is refused, and tries again on request', async () => {
    server()
    const { getUserMedia } = camera([], async () => {
      throw new DOMException('denied', 'NotAllowedError')
    })
    window.history.replaceState(null, '', '/scan')
    render(<App />)
    expect(await screen.findByTestId('scan-denied')).toHaveTextContent('Allow it in your phone\'s settings')
    // The pass is one tap away without the camera (F-F4).
    expect(screen.getByTestId('scan-tab-pass')).toHaveAttribute('href', '/scan/pass')
    await expectAccessible()
    await userEvent.click(screen.getByTestId('scan-again'))
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2))
  })

  it('says so where the browser has no camera access, and leads to the passes, which need none', async () => {
    server()
    vi.mocked(createDecoder).mockReset()
    window.history.replaceState(null, '', '/scan')
    render(<App />)
    expect(await screen.findByTestId('scan-unavailable')).toHaveTextContent('camera app')
    expect(screen.queryByTestId('scan-again')).toBeNull()
    await userEvent.click(screen.getByTestId('scan-tab-pass'))
    await waitFor(() => expect(window.location.pathname).toBe('/scan/pass'))
  })

  it('stops the camera when the person leaves the scanner', async () => {
    server()
    const { stopTrack } = camera([])
    window.history.replaceState(null, '', '/scan')
    render(<App />)
    await screen.findByTestId('scan-page')
    await waitFor(() => expect(createDecoder).toHaveBeenCalled())
    await userEvent.click(screen.getByTestId('scan-tab-pass'))
    await waitFor(() => expect(stopTrack).toHaveBeenCalled())
  })

  it('is the whole screen as board ⑬ draws it: the two tabs, what to aim at and "从相册选图"', async () => {
    server()
    camera([])
    await i18next.changeLanguage('zh')
    try {
      window.history.replaceState(null, '', '/scan')
      render(<App />)
      const page = await screen.findByTestId('scan-page')
      // No bottom menu, no header: the camera is the screen.
      expect(document.querySelector('[data-slot="bottom-bar"]')).toBeNull()
      // Board ⑬ v117: nothing at the top left, no "关闭", no × or ‹ (back by the gesture).
      expect(screen.queryByTestId('scan-close')).toBeNull()
      expect(page).not.toHaveTextContent('关闭')
      expect(page.textContent).not.toMatch(/[×‹]/)
      // The frame: 24px corners, everything around it dimmed.
      expect(screen.getByTestId('scan-frame').className).toMatch(/rounded-\[24px\]/)
      expect(screen.getByTestId('scan-frame').className).toMatch(/shadow-\[0_0_0_100vmax/)
      expect(screen.getByTestId('scan-tab-scan')).toHaveTextContent('扫码')
      expect(screen.getByTestId('scan-tab-scan')).toHaveAttribute('aria-current', 'page')
      // No pass to show: no number on the tab.
      expect(screen.getByTestId('scan-tab-pass')).toHaveTextContent(/^出示领奖码$/)
      expect(page).toHaveTextContent('对准二维码')
      expect(screen.getByTestId('scan-aims').textContent).toBe('柜台上的码：领奖品海报、包装上的码：打开知识问答')
      expect(screen.getByTestId('scan-from-photo')).toHaveTextContent('从相册选图')
      // T3: "输入码" beside it, as board ⑬ draws; no shortcut to a pass above the camera.
      expect(screen.getByTestId('scan-type-code')).toHaveTextContent('输入码')
      expect(screen.getByTestId('scan-from-photo').parentElement).toBe(screen.getByTestId('scan-type-code').parentElement)
      expect(screen.queryByTestId('pass-show')).toBeNull()
      // A camera without a torch shows no torch button.
      await waitFor(() => expect(createDecoder).toHaveBeenCalled())
      expect(screen.queryByTestId('scan-torch')).toBeNull()
    } finally {
      await i18next.changeLanguage('en')
    }
  })

  it('"输入码" opens what a scan of the typed link would, and says so for anything else (T3)', async () => {
    server()
    camera([])
    await i18next.changeLanguage('zh')
    try {
      window.history.replaceState(null, '', '/scan')
      render(<App />)
      await userEvent.click(await screen.findByTestId('scan-type-code'))
      const sheet = await screen.findByTestId('scan-code-sheet')
      expect(within(sheet).getByRole('heading')).toHaveTextContent('输入码')
      expect(sheet).toHaveTextContent('输入或粘贴码下面印的链接。')
      // The sheet of ⑲d (board check 2026-12-08): no corner ×, 「码」 only for screen readers.
      expect(sheet.querySelector('svg.lucide-x')).toBeNull()
      expect(within(sheet).getByText('码')).toHaveClass('sr-only')
      expect(within(sheet).getByTestId('scan-code-close')).toHaveClass('sr-only')
      const input = within(sheet).getByTestId('scan-code-input')
      await userEvent.type(input, 'https://example.com/p/pub-1')
      await userEvent.click(within(sheet).getByTestId('scan-code-open'))
      expect(await within(sheet).findByTestId('scan-code-foreign')).toHaveTextContent('的码。请核对后再试。')
      await expectAccessible(sheet)
      await userEvent.clear(input)
      expect(within(sheet).queryByTestId('scan-code-foreign')).toBeNull()
      await userEvent.type(input, `${ORIGIN}/p/pub-1`)
      await userEvent.click(within(sheet).getByTestId('scan-code-open'))
      await waitFor(() => expect(window.location.pathname).toBe('/p/pub-1'))
    } finally {
      await i18next.changeLanguage('en')
    }
  })

  it('closes "输入码" with a swipe down, as the other sheets (board check 2026-12-08)', async () => {
    server()
    camera([])
    window.history.replaceState(null, '', '/scan')
    render(<App />)
    await userEvent.click(await screen.findByTestId('scan-type-code'))
    const sheet = await screen.findByTestId('scan-code-sheet')
    fireEvent.pointerDown(sheet, { clientY: 100 })
    fireEvent.pointerUp(sheet, { clientY: 200 })
    await waitFor(() => expect(screen.queryByTestId('scan-code-sheet')).toBeNull())
  })

  it('turns the torch on and off where the camera has one', async () => {
    server()
    const { track } = camera([], undefined, true)
    window.history.replaceState(null, '', '/scan')
    render(<App />)
    const torch = await screen.findByTestId('scan-torch')
    expect(torch).toHaveAccessibleName('Turn the torch on')
    await userEvent.click(torch)
    await waitFor(() => expect(torch).toHaveAttribute('aria-pressed', 'true'))
    expect(track.applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] })
    expect(torch).toHaveAccessibleName('Turn the torch off')
  })

  it("reads a code in a photo: this site's code opens, a photo with none says so", async () => {
    server()
    camera([])
    window.history.replaceState(null, '', '/scan')
    render(<App />)
    const input = await screen.findByTestId('scan-photo-input')
    vi.mocked(decodeImage).mockResolvedValueOnce(null)
    await userEvent.upload(input, new File(['x'], 'a.png', { type: 'image/png' }))
    expect(await screen.findByText(/No code was found in this photo/)).toBeInTheDocument()
    vi.mocked(decodeImage).mockResolvedValueOnce(`${ORIGIN}/p/pub-1`)
    await userEvent.upload(input, new File(['y'], 'b.png', { type: 'image/png' }))
    await waitFor(() => expect(window.location.pathname).toBe('/p/pub-1'))
  })
})
