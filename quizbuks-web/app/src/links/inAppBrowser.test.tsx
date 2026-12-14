import { changeLanguage } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { BRAND } from '../qb/brand'
import { PAGE_SANDBOX } from '../qb/video'
import { InAppBrowser } from './InAppBrowser'
import { FRAME_TIMEOUT_MS, inAppTarget, refusal, rememberBrowserHost } from './inAppLinks'

const TAP = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }

function anchor(href: string, attrs: Record<string, string> = {}, parent?: HTMLElement): HTMLAnchorElement {
  const a = document.createElement('a')
  a.href = href
  for (const [k, v] of Object.entries(attrs)) a.setAttribute(k, v)
  ;(parent ?? document.body).append(a)
  return a
}

beforeEach(async () => {
  window.sessionStorage.clear()
  window.history.replaceState(null, '', '/history')
  await changeLanguage('en')
})
afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('which links open inside the app (board ④, the requester 2026-12-11)', () => {
  it('takes links to other sites, http or https', () => {
    expect(inAppTarget(anchor('https://shop.example.com/tea?x=1'), TAP)?.href).toBe('https://shop.example.com/tea?x=1')
    expect(inAppTarget(anchor('http://old.example.com/'), TAP)?.hostname).toBe('old.example.com')
  })

  it("leaves the app's own pages to the app's navigation, and other schemes, downloads and marked links alone", () => {
    expect(inAppTarget(anchor('/sponsor/'), TAP)).toBeNull()
    expect(inAppTarget(anchor(`${window.location.origin}/legal/terms`), TAP)).toBeNull()
    expect(inAppTarget(anchor('mailto:help@example.com'), TAP)).toBeNull()
    expect(inAppTarget(anchor('tel:0123'), TAP)).toBeNull()
    expect(inAppTarget(anchor('https://files.example.com/a.pdf', { download: '' }), TAP)).toBeNull()
    expect(inAppTarget(anchor('https://pay.example.com/', { 'data-in-app': 'off' }), TAP)).toBeNull()
  })

  it('leaves taps that ask for a new tab to the browser', () => {
    const a = anchor('https://shop.example.com/')
    expect(inAppTarget(a, { ...TAP, metaKey: true })).toBeNull()
    expect(inAppTarget(a, { ...TAP, ctrlKey: true })).toBeNull()
    expect(inAppTarget(a, { ...TAP, button: 1 })).toBeNull()
  })

  it('takes the video stream’s link to the video’s own site too (P34b, after P33)', () => {
    const viewer = document.createElement('div')
    viewer.dataset.testid = 'shorts-viewer'
    document.body.append(viewer)
    const url = inAppTarget(anchor('https://www.youtube.com/watch?v=x', { 'data-testid': 'shorts-open-video' }, viewer), TAP)
    expect(url?.href).toBe('https://www.youtube.com/watch?v=x')
    // A site known to refuse frames: the view says so at once, with the browser button (board ④b).
    expect(refusal(url!)).toBe('refuses')
  })

  it('goes straight to the panel for http, for sites known to refuse frames and for sites sent to the browser', () => {
    expect(refusal(new URL('http://old.example.com/'))).toBe('insecure')
    expect(refusal(new URL('https://www.youtube.com/watch?v=x'))).toBe('refuses')
    expect(refusal(new URL('https://m.facebook.com/page'))).toBe('refuses')
    expect(refusal(new URL('https://notyoutube.com/'))).toBeNull()
    expect(refusal(new URL('https://shop.example.com/a'))).toBeNull()
    rememberBrowserHost(new URL('https://shop.example.com/a'))
    expect(refusal(new URL('https://shop.example.com/b'))).toBe('remembered')
    expect(refusal(new URL('https://other.example.com/'))).toBeNull()
  })
})

function page(href: string) {
  return render(
    <>
      <main>
        <a href={href} target="_blank" rel="noopener noreferrer" data-testid="link">Material</a>
        <a href="/maps" data-testid="own">Maps</a>
      </main>
      <InAppBrowser />
    </>,
  )
}

describe('the in-app view (board ④)', () => {
  it('shows the page inside the app, framed as other sites’ video pages, with board ④’s bar', async () => {
    await changeLanguage('zh')
    page('https://shop.example.com/tea')
    fireEvent.click(screen.getByTestId('link'))
    const view = await screen.findByTestId('in-app-browser')
    const frame = screen.getByTestId('in-app-frame')
    expect(frame).toHaveAttribute('src', 'https://shop.example.com/tea')
    expect(frame).toHaveAttribute('sandbox', PAGE_SANDBOX)
    expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer')
    expect(view).toHaveAttribute('role', 'dialog')
    // The bar: 「× 返回<品牌>」 left, the host in the middle, 「在浏览器中打开」 right.
    const back = screen.getByTestId('in-app-back')
    expect(back).toHaveTextContent(`返回${BRAND.names.zh}`)
    // ④ v256: a plain × before the words, no square behind it.
    expect(back.querySelectorAll('svg')).toHaveLength(1)
    expect(back.querySelector('svg')).toHaveClass('lucide-x', 'size-[18px]')
    expect(back).toHaveClass('rounded-full', 'h-11', 'bg-foreground', 'text-background')
    expect(screen.getByTestId('in-app-host')).toHaveTextContent('shop.example.com')
    expect(screen.getByRole('button', { name: '在浏览器中打开' })).toHaveAttribute('data-testid', 'in-app-open-browser')
    const bar = back.parentElement!
    expect([...bar.children].map((c) => c.getAttribute('data-testid') ?? c.textContent))
      .toEqual(['in-app-back', 'shop.example.com', 'in-app-open-browser'])
    expect(bar).toHaveClass('min-h-[76px]', 'border-t')
    // The round browser button is the boards' outline: a line and no fill, in the dark too (like ②'s 查看结果).
    expect(screen.getByTestId('in-app-open-browser')).toHaveClass('bg-transparent', 'dark:bg-transparent', 'border-(--qb-outline)', 'size-11', 'rounded-full')
  })

  it('covers the page underneath: the page area is opaque, loading shows ⑦d grey placeholders (prototype review of #1099)', async () => {
    page('https://videos.example.com/watch')
    fireEvent.click(screen.getByTestId('link'))
    await screen.findByTestId('in-app-browser')
    const area = screen.getByTestId('in-app-page')
    // The theme's background token, the same in the dark appearance (the token changes, the class does not).
    expect(area).toHaveClass('bg-background')
    expect(area).toContainElement(screen.getByTestId('in-app-frame'))
    expect(screen.getByTestId('in-app-loading')).toHaveClass('bg-background')
    expect(screen.getByTestId('in-app-frame')).toHaveClass('invisible')
    // The other site's canvas is white in both appearances (a browser's own for a page without a background).
    expect(screen.getByTestId('in-app-frame')).toHaveClass('bg-white')
    expect(screen.getByTestId('in-app-frame')).not.toHaveClass('bg-background')
  })

  it('leaves links to the app’s own pages alone', () => {
    page('https://shop.example.com/tea')
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    screen.getByTestId('own').dispatchEvent(click)
    expect(screen.queryByTestId('in-app-browser')).toBeNull()
  })

  it('enters a history entry; × goes back, and back (button or gesture) closes it without leaving the app', async () => {
    page('https://shop.example.com/tea')
    const before = window.history.length
    fireEvent.click(screen.getByTestId('link'))
    expect(window.history.length).toBe(before + 1)
    expect(window.history.state).toMatchObject({ qbInAppLink: true })
    expect(window.location.pathname).toBe('/history')
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {
      window.history.replaceState(null, '', '/history')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    fireEvent.click(screen.getByTestId('in-app-back'))
    expect(back).toHaveBeenCalledOnce()
    expect(screen.queryByTestId('in-app-browser')).toBeNull()
    expect(window.location.pathname).toBe('/history')

    // The browser's back (or the swipe) pops the entry: the view closes.
    fireEvent.click(screen.getByTestId('link'))
    expect(await screen.findByTestId('in-app-browser')).toBeInTheDocument()
    act(() => {
      window.history.replaceState(null, '', '/history')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(screen.queryByTestId('in-app-browser')).toBeNull()
  })

  it('keeps the page’s own history state (depth, the answering guard) in its entry', () => {
    window.history.replaceState({ qbDepth: 2, qbPlayGuard: true }, '', '/history')
    page('https://shop.example.com/tea')
    fireEvent.click(screen.getByTestId('link'))
    expect(window.history.state).toEqual({ qbDepth: 2, qbPlayGuard: true, qbInAppLink: true })
  })

  it('shows grey shapes until the page loads, then the page', () => {
    vi.useFakeTimers()
    page('https://shop.example.com/tea')
    fireEvent.click(screen.getByTestId('link'))
    expect(screen.getByTestId('in-app-browser')).toHaveAttribute('data-phase', 'loading')
    expect(screen.getByTestId('in-app-loading')).toBeInTheDocument()
    expect(screen.getByTestId('in-app-frame')).toHaveClass('invisible')
    fireEvent.load(screen.getByTestId('in-app-frame'))
    expect(screen.getByTestId('in-app-browser')).toHaveAttribute('data-phase', 'loaded')
    expect(screen.getByTestId('in-app-frame')).not.toHaveClass('invisible')
    act(() => vi.advanceTimersByTime(FRAME_TIMEOUT_MS + 1))
    expect(screen.queryByTestId('in-app-refused')).toBeNull()
  })

  it('says plainly that a site did not open here after 8 s, with the browser button; a late load still shows it', () => {
    vi.useFakeTimers()
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    page('https://slow.example.com/')
    fireEvent.click(screen.getByTestId('link'))
    act(() => vi.advanceTimersByTime(FRAME_TIMEOUT_MS - 1))
    expect(screen.queryByTestId('in-app-refused')).toBeNull()
    act(() => vi.advanceTimersByTime(1))
    const panel = screen.getByTestId('in-app-refused')
    expect(panel).toHaveAttribute('data-reason', 'timeout')
    expect(panel).toHaveTextContent(`This site does not open inside ${BRAND.names.en}`)
    expect(panel).toHaveTextContent('slow.example.com does not let other apps show its pages.')
    fireEvent.click(screen.getByTestId('in-app-refused-open'))
    expect(open).toHaveBeenCalledWith('https://slow.example.com/', '_blank', 'noopener,noreferrer')
    expect(refusal(new URL('https://slow.example.com/other'))).toBe('remembered')
    fireEvent.load(screen.getByTestId('in-app-frame'))
    expect(screen.queryByTestId('in-app-refused')).toBeNull()
  })

  it('draws the refused panel as board ④b: the mark, the title, the reason with the host, the dark pill across', async () => {
    await changeLanguage('zh')
    page('https://www.youtube.com/watch?v=x')
    fireEvent.click(screen.getByTestId('link'))
    const panel = screen.getByTestId('in-app-refused')
    expect(panel).toHaveClass('bg-card', 'items-center', 'justify-center', 'text-center', 'px-7')
    expect([...panel.children].map((c) => c.tagName + (c.getAttribute('data-testid') ? `#${c.getAttribute('data-testid')}` : '')))
      .toEqual(['SPAN', 'H2#in-app-refused-title', 'P#in-app-refused-reason', 'BUTTON#in-app-refused-open'])
    expect(screen.getByRole('heading', { level: 2, name: `这个网站不允许在${BRAND.names.zh}里打开` }))
      .toHaveClass('text-[19px]', 'font-bold')
    expect(screen.getByTestId('in-app-refused-reason')).toHaveTextContent('www.youtube.com 不让别的 App 显示它的页面，可以在浏览器里看。')
    expect(screen.getByTestId('in-app-refused-open')).toHaveTextContent('在浏览器中打开')
    expect(screen.getByTestId('in-app-refused-open')).toHaveClass('w-full', 'h-12', 'rounded-full', 'bg-foreground', 'text-background')
    expect(screen.queryByTestId('in-app-frame')).toBeNull()
    await expectAccessible(screen.getByTestId('in-app-browser'))
  })

  it('goes straight to the panel for an http address, without a frame', () => {
    page('http://old.example.com/')
    fireEvent.click(screen.getByTestId('link'))
    expect(screen.queryByTestId('in-app-frame')).toBeNull()
    expect(screen.getByTestId('in-app-refused')).toHaveAttribute('data-reason', 'insecure')
    expect(screen.getByTestId('in-app-refused')).toHaveTextContent('old.example.com is not a secure (https) address')
    expect(screen.getByTestId('in-app-host')).toHaveTextContent('old.example.com')
  })

  it('opens the browser from the bar at any time and remembers the site for the tab', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    page('https://shop.example.com/tea')
    fireEvent.click(screen.getByTestId('link'))
    fireEvent.click(screen.getByTestId('in-app-open-browser'))
    expect(open).toHaveBeenCalledWith('https://shop.example.com/tea', '_blank', 'noopener,noreferrer')
    expect(refusal(new URL('https://shop.example.com/x'))).toBe('remembered')
  })

  it('takes a link inside Markdown and other content alike (one handler for the whole app)', () => {
    render(
      <>
        <article><p>See <a href="https://docs.example.com/guide">the guide</a>.</p></article>
        <InAppBrowser />
      </>,
    )
    fireEvent.click(screen.getByText('the guide'))
    expect(screen.getByTestId('in-app-frame')).toHaveAttribute('src', 'https://docs.example.com/guide')
  })

  it('is accessible', async () => {
    page('https://shop.example.com/tea')
    fireEvent.click(screen.getByTestId('link'))
    await expectAccessible(screen.getByTestId('in-app-browser'))
  })
})

describe('no page goes around the view', () => {
  it('opens other sites with window.open only from the view’s browser button', () => {
    const sources = import.meta.glob(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
    const opening = Object.entries(sources).filter(([, text]) => /window\.open\(/.test(text)).map(([path]) => path)
    expect(opening).toEqual(['./InAppBrowser.tsx'])
  })
})
