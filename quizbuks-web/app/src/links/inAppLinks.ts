/*
 * Which links the taker app opens inside itself (board ④; the requester, 2026-12-11: "学者页面，所有的外部链接都应该不出
 * quizbuks系统 … 页面下面有一个x来返回"). A link to another site is shown over the app in a frame (`InAppBrowser`); a link
 * to the app's own site stays the app's navigation. The decisions are here, apart from the view, so that they are
 * tested on their own.
 */

/** Marks an anchor (or a part of the page) whose links keep the browser's own handling. */
export const IN_APP_OFF = '[data-in-app="off"]'

/**
 * Parts of the page whose links are not taken yet. The video stream is being reworked in another package (P33); its
 * "open on the video's site" link moves to the in-app view once that has merged.
 */
const NOT_YET = '[data-testid="shorts-viewer"]'

/**
 * The address an anchor's tap should open in the app, or null when the tap keeps the browser's own handling: links of
 * the app's own origin (in-app navigation), other schemes (`mailto:`, `tel:`), downloads, links marked
 * `data-in-app="off"`, and taps that ask the browser for a new tab or window (a modifier key, a middle button).
 */
export function inAppTarget(anchor: HTMLAnchorElement, event: Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>,
  origin: string = window.location.origin): URL | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null
  if (anchor.hasAttribute('download') || anchor.closest(IN_APP_OFF) || anchor.closest(NOT_YET)) return null
  const href = anchor.getAttribute('href')
  if (!href) return null
  let url: URL
  try {
    url = new URL(href, window.location.href)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (url.origin === origin) return null
  return url
}

/**
 * Sites that do not let other sites show them in a frame (`X-Frame-Options` or `frame-ancestors`): the view goes
 * straight to its "open in the browser" panel instead of a frame the browser leaves empty or fills with its own
 * error. The frame cannot tell the page that refused it from one that loaded (another site's frame is closed to the
 * app), so this is the list of well-known ones; any other site that refuses is caught by the view's timeout, by the
 * hosts the taker already opened in the browser, or by the bar's "open in the browser" button, always there.
 */
const REFUSING_HOSTS = [
  'youtube.com', 'youtu.be', 'x.com', 'twitter.com', 'facebook.com', 'instagram.com', 'tiktok.com', 'github.com',
  'google.com', 'linkedin.com', 'amazon.com', 'amazon.co.jp', 'amazon.cn', 'apps.apple.com', 'play.google.com',
]

function hostIs(host: string, domain: string): boolean {
  return host === domain || host.endsWith('.' + domain)
}

/** Why a link is not shown in the frame: an address the app's https page cannot frame, or a site known to refuse. */
export type FrameRefusal = 'insecure' | 'refuses' | 'remembered'

/** Whether the view shows the "open in the browser" panel at once, and why; null to try the frame. */
export function refusal(url: URL, storage: Storage | null = sessionStore()): FrameRefusal | null {
  if (url.protocol !== 'https:') return 'insecure'
  const host = url.hostname.toLowerCase()
  if (REFUSING_HOSTS.some((domain) => hostIs(host, domain))) return 'refuses'
  if (rememberedHosts(storage).includes(host)) return 'remembered'
  return null
}

const KEY = 'qb.inApp.browserHosts'
const MAX_REMEMBERED = 50

function sessionStore(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

function rememberedHosts(storage: Storage | null): string[] {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((h): h is string => typeof h === 'string') : []
  } catch {
    return []
  }
}

/**
 * Notes, for the tab, a site the frame did not show (it timed out, or the taker went to the browser for it): its next
 * link opens the panel at once rather than a frame that stays empty again.
 */
export function rememberBrowserHost(url: URL, storage: Storage | null = sessionStore()) {
  const host = url.hostname.toLowerCase()
  const hosts = rememberedHosts(storage).filter((h) => h !== host)
  hosts.push(host)
  try {
    storage?.setItem(KEY, JSON.stringify(hosts.slice(-MAX_REMEMBERED)))
  } catch {
    // Blocked storage: the next link tries the frame again.
  }
}

/** How long the frame may take to load before the view says the site did not open here (approved plan, 8 s). */
export const FRAME_TIMEOUT_MS = 8_000
