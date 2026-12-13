import { languages } from '@jabiz/client'

/*
 * The language a link or a QR code carries (Q59b, docs/quizbuks/plans/Q59-languages.md): `?lang=ja|zh|en`, the quiz's,
 * added by the sponsor console's share links and posters, the business site's links and the invitation mail. It is the
 * CONTENT's language for the page it opened (Q73b: a publication offering it reads in it, `linkLanguageOf`), never the
 * interface's: the interface goes by the visitor's own choice, or on a first visit by country (the requester,
 * 2026-12-13), so a link never chooses a language for anyone. The publication opens either way (links are not limited
 * by the language switches).
 */

const PARAM = 'lang'

/** Q73b: the language the link opened its page in, for that page only (a publication offering it reads in it). */
let opened: { path: string; language: string } | null = null

/** The language a link carried for the page at `path` (the one it opened), else null. */
export function linkLanguageOf(path: string): string | null {
  return opened && opened.path === path ? opened.language : null
}

/**
 * Notes a link's language for its page before the app renders (from main.tsx) and takes the parameter out of the
 * address, so that it is not carried on to other pages or into a link the taker shares. The interface's language is
 * left as it is.
 */
export function applyLinkLanguage(win: Window = window) {
  const url = new URL(win.location.href)
  const language = url.searchParams.get(PARAM)
  if (language === null) return
  url.searchParams.delete(PARAM)
  win.history.replaceState(win.history.state, '', `${url.pathname}${url.search}${url.hash}`)
  opened = (languages as readonly string[]).includes(language) ? { path: url.pathname, language } : null
}
