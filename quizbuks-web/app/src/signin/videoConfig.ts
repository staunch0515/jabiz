import { trackable, videoPlayer } from '../qb/video'

/*
 * The video "how to sign up and sign in" (boards ㉞ ㉞b ㉞g ㉟ ㉞h ㉞i, v285; the requester 2026-12-18): one video per
 * language, set where the app is deployed. The addresses are index values of the /taker SPA (platform 17g:
 * `jabiz.web.spa[i].index-values.signin-video-<zh|ja|en>`, from `QB_SIGNIN_VIDEO_<ZH|JA|EN>`), read from the index page's
 * `<meta>`; the length its row says is `signin-video-seconds` (`QB_SIGNIN_VIDEO_SECONDS`, 105 when not set). A language
 * without a video has no row: no player that opens on nothing. In development the page keeps its `{{jabiz:…}}`
 * placeholders, which are no address.
 */

/** The languages a video is set for. */
export type SignInVideoLanguage = 'zh' | 'ja' | 'en'

/** The length the row says when the deployment does not: the film as planned, 1 min 45 s. */
export const DEFAULT_SIGNIN_VIDEO_SECONDS = 105

function meta(name: string): string | null {
  if (typeof document === 'undefined') return null
  return document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content?.trim() || null
}

/** The video's language for the page's: Chinese and Japanese their own, any other English. */
export function videoLanguage(language: string): SignInVideoLanguage {
  const code = language.toLowerCase()
  if (code === 'zh' || code.startsWith('zh-')) return 'zh'
  if (code === 'ja' || code.startsWith('ja-')) return 'ja'
  return 'en'
}

/**
 * The player of the language's video, or null when there is none: no address, or one the app's full-screen player does
 * not play with its own progress bar (only YouTube, Vimeo and a video file say where they are).
 */
export function signInVideoPlayer(language: string): string | null {
  const player = videoPlayer(meta(`signin-video-${videoLanguage(language)}`))
  return player && trackable(player) ? player : null
}

/** The length the row says, in seconds. */
export function signInVideoSeconds(): number {
  const value = meta('signin-video-seconds')
  return value && /^\d{1,4}$/.test(value) && Number(value) > 0 ? Number(value) : DEFAULT_SIGNIN_VIDEO_SECONDS
}
