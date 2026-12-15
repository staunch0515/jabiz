/*
 * Links once carried a language (`?lang=`, Q59b / Q73b: share links, posters, the business site, invitation mails).
 * Since the rule of 2026-12-14 everything a Taker sees follows their interface language (else the author's original),
 * so the parameter chooses nothing. Links and posters already printed still carry it: it is only taken out of the
 * address, so that it is not carried on to other pages or into a link the Taker shares.
 */

const PARAM = 'lang'

/** Takes an old link's `?lang=` out of the address before the app renders (from main.tsx); nothing else. */
export function dropLinkLanguage(win: Window = window) {
  const url = new URL(win.location.href)
  if (!url.searchParams.has(PARAM)) return
  url.searchParams.delete(PARAM)
  win.history.replaceState(win.history.state, '', `${url.pathname}${url.search}${url.hash}`)
}
