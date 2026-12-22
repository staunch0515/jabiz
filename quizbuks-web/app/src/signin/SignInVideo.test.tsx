import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import '../messages'
import { signInVideoPlayer, signInVideoSeconds, videoLanguage } from './videoConfig'

/*
 * v285 (boards ㉞ ㉞b ㉞g ㉟ ㉞h ㉞i; the requester 2026-12-18): the row "看视频：怎么注册和登录" under the sign-in form, the
 * video full screen over the page, and back to the step it was opened from with the address kept.
 */

const ZH = 'https://videos.example.com/signin-zh.mp4'
const EN = 'https://videos.example.com/signin-en.mp4'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** The index page's values, as the server writes them (platform 17g). */
function setMeta(values: Record<string, string>) {
  document.querySelectorAll('meta[name^="signin-video-"]').forEach((meta) => meta.remove())
  for (const [name, content] of Object.entries(values)) {
    const meta = document.createElement('meta')
    meta.name = name
    meta.content = content
    document.head.appendChild(meta)
  }
}

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  configureClient({ entry: 'app' })
  session.clear()
  window.history.replaceState(null, '', '/login')
  setMeta({ 'signin-video-zh': ZH, 'signin-video-ja': 'none', 'signin-video-en': EN, 'signin-video-seconds': '105' })
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const path = new URL(request.url, window.location.origin).pathname
    if (path === '/api/auth/entries/app') {
      return json(200, { name: 'app', selfRegistration: true, requireVerifiedEmail: false, appPath: '/',
        sessionPersistence: 'device', emailLink: true, unifiedSignIn: true })
    }
    if (path === '/api/auth/oidc/providers') return json(200, [])
    if (path === '/api/auth/email-link') return new Response(null, { status: 202, headers: { 'Content-Length': '0' } })
    if (path === '/api/auth/me') return json(401, {})
    return json(404, {})
  })
})
afterEach(async () => {
  vi.restoreAllMocks()
  setMeta({})
  await changeLanguage('en')
})

async function openSignIn(language: 'zh' | 'ja' | 'en' = 'zh') {
  await changeLanguage(language)
  render(<App />)
  return screen.findByTestId('continue-email')
}

describe('the configuration', () => {
  it('takes the page language\'s video, and none where it has no playable address', () => {
    expect(videoLanguage('zh-CN')).toBe('zh')
    expect(videoLanguage('ja')).toBe('ja')
    expect(videoLanguage('fr')).toBe('en')
    expect(signInVideoPlayer('zh')).toBe(ZH)
    expect(signInVideoPlayer('en')).toBe(EN)
    // Not set (the deployment's `none`), a placeholder left in development, http, a page that is no video.
    expect(signInVideoPlayer('ja')).toBeNull()
    for (const value of ['{{jabiz:signin-video-zh}}', 'http://videos.example.com/a.mp4', 'https://example.com/page', '']) {
      setMeta({ 'signin-video-zh': value })
      expect(signInVideoPlayer('zh')).toBeNull()
    }
  })

  it('says the length set, 105 s when none is', () => {
    expect(signInVideoSeconds()).toBe(105)
    setMeta({ 'signin-video-seconds': '75' })
    expect(signInVideoSeconds()).toBe(75)
    setMeta({ 'signin-video-seconds': '{{jabiz:signin-video-seconds}}' })
    expect(signInVideoSeconds()).toBe(105)
  })
})

describe('the row on the sign-in page', () => {
  it('㉞2: under the form one line, the title alone; the whole row is the button', async () => {
    await openSignIn()
    const row = await screen.findByTestId('signin-video-entry')
    expect(row.tagName).toBe('BUTTON')
    expect(row).toHaveAttribute('data-line')
    expect(within(row).getByTestId('signin-video-title')).toHaveTextContent('看视频：怎么注册和登录')
    // ㉞2 (v298): the length and the line under the title are the player's, not this step's.
    expect(within(row).queryByTestId('signin-video-sub')).toBeNull()
    expect(row).toHaveClass('h-11')
    // Under the form and the other ways, in the entry's `below`.
    expect(row.closest('[data-slot="entry-below"]')).not.toBeNull()
    expect(screen.getByTestId('continue-email').compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await expectAccessible()
  })

  it('㉞b: also when brought here from a quiz', async () => {
    window.history.replaceState(null, '', '/login?next=%2Fp%2Fpub1')
    await openSignIn()
    expect(await screen.findByTestId('signin-video-entry')).toBeInTheDocument()
  })

  it('in Japanese and English its own words; none where the language has no video', async () => {
    await openSignIn('en')
    expect(await screen.findByTestId('signin-video-title')).toHaveTextContent('Watch: how to sign up and sign in')
    expect(screen.queryByTestId('signin-video-sub')).toBeNull()
    await changeLanguage('ja')
    await waitFor(() => expect(screen.queryByTestId('signin-video-entry')).toBeNull())
  })

  it('is not there without any video', async () => {
    setMeta({ 'signin-video-zh': 'none', 'signin-video-ja': 'none', 'signin-video-en': 'none' })
    await openSignIn()
    expect(screen.queryByTestId('signin-video-entry')).toBeNull()
  })
})

describe('the video (㉞h ㉞i)', () => {
  it('plays full screen with no bar at the top; × back to the same step with the address kept', async () => {
    const email = await openSignIn()
    await userEvent.type(email, 'mei@example.com')
    await userEvent.click(await screen.findByTestId('signin-video-entry'))
    const video = await screen.findByTestId('signin-video')
    expect(video).toHaveAttribute('aria-modal', 'true')
    // The video mode's player (⑤): the stage in its full-screen mode with the language's file.
    expect(await screen.findByTestId('video-stage-file')).toHaveAttribute('src', ZH)
    expect(screen.getByTestId('video-stage')).toHaveAttribute('data-mode', 'short')
    expect(within(video).getByTestId('shorts-progress')).toBeInTheDocument()
    // ㉞h: the bar 4px with no dot (the requester 12-19; ⑤'s own bar keeps its dot).
    const progress = within(video).getByTestId('shorts-progress')
    expect(progress.querySelector('[data-qb="progress-dot"]')).toBeNull()
    expect(progress.firstElementChild).toHaveClass('h-1')
    expect(within(video).getByTestId('signin-video-close')).toHaveTextContent('返回登录')
    expect(within(video).getByTestId('signin-video-time')).toHaveTextContent('0:00 / 1:45')
    expect(within(video).queryByRole('link')).toBeNull()
    await userEvent.click(within(video).getByTestId('signin-video-close'))
    await waitFor(() => expect(screen.queryByTestId('signin-video')).toBeNull())
    expect(screen.getByTestId('continue-email')).toHaveValue('mei@example.com')
    expect(screen.getByTestId('signin-video-entry')).toHaveFocus()
  })

  it('closes with the back gesture too', async () => {
    await openSignIn()
    await userEvent.click(await screen.findByTestId('signin-video-entry'))
    await screen.findByTestId('signin-video')
    window.history.back()
    await waitFor(() => expect(screen.queryByTestId('signin-video')).toBeNull())
    expect(window.location.pathname).toBe('/login')
  })

  it('ended: "看完了", 回到登录 back to ㉟ with the address, 再看一遍 from the start', async () => {
    const email = await openSignIn()
    await userEvent.type(email, 'mei@example.com{Enter}')
    expect(await screen.findByTestId('continue-link-sent')).toHaveTextContent('mei@example.com')
    // ㉟: the row under 换一个邮箱.
    const row = await screen.findByTestId('signin-video-entry')
    expect(row.closest('[data-testid="continue-sent-step"]')).not.toBeNull()
    // ㉟ keeps its two lines (㉞2 changed the first step only).
    expect(within(row).getByTestId('signin-video-sub')).toHaveTextContent('1 分 45 秒 · 也教你把 QuizBuks 放到手机桌面')
    await userEvent.click(row)
    fireEvent(await screen.findByTestId('video-stage-file'), new Event('ended'))
    const end = await screen.findByTestId('signin-video-end')
    expect(end).toHaveTextContent('看完了')
    expect(end).toHaveTextContent('回到登录，你填的邮箱还在。')
    expect(within(end).getByTestId('signin-video-return')).toHaveTextContent('回到登录')
    expect(within(end).getByTestId('signin-video-again')).toHaveTextContent('再看一遍')
    expect(screen.getByTestId('signin-video-time')).toHaveTextContent('1:45 / 1:45')
    await expectAccessible()
    await userEvent.click(within(end).getByTestId('signin-video-again'))
    await waitFor(() => expect(screen.queryByTestId('signin-video-end')).toBeNull())
    expect(screen.getByTestId('signin-video-time')).toHaveTextContent('0:00 / 1:45')
    fireEvent(screen.getByTestId('video-stage-file'), new Event('ended'))
    await userEvent.click(await screen.findByTestId('signin-video-return'))
    await waitFor(() => expect(screen.queryByTestId('signin-video')).toBeNull())
    expect(screen.getByTestId('continue-link-sent')).toHaveTextContent('mei@example.com')
  }, 60_000)

  it('has no row on the password step (㉞c)', async () => {
    const email = await openSignIn()
    await userEvent.type(email, 'mei@example.com{Enter}')
    await userEvent.click(await screen.findByTestId('continue-use-password'))
    await screen.findByTestId('continue-password-step')
    expect(screen.queryByTestId('signin-video-entry')).toBeNull()
  })
})
