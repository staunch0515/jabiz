import { i18n } from '@jabiz/client'
import { Fragment, useSyncExternalStore } from 'react'
import { BRAND } from '../brand'
import { hasCjk, linePhrases, phraseLanguage } from '../../../../phrases/phrases.mjs'

/*
 * Where Chinese and Japanese short lines may break (需求方 2026-12-19: 「わかりにく／い」「愿／意来店」): a heading, a
 * title, a button or a label in <Phrases> breaks only between BudouX's phrases (joined by the shared rules in
 * quizbuks-web/phrases: our own words and the brand stay whole, no phrase of one character), with <wbr> between them
 * and `word-break: keep-all` on the span (index.css, `.qb-phrases`). The text is rendered by React: nothing changes
 * React's text nodes from outside. Long paragraphs are not wrapped; they break as usual, strictly.
 *
 * The model of the page's language is a chunk of its own (ja ≈ 14 KB, zh ≈ 25 KB gzipped), loaded before the first
 * paint (main.tsx, `phrasesReady`) and on a change of language; until it is there a text is one phrase.
 */

type Parser = { parse(text: string): string[] }
type Lang = 'ja' | 'zh'

const parsers: Partial<Record<Lang, Parser>> = {}
const loading: Partial<Record<Lang, Promise<void>>> = {}
const listeners = new Set<() => void>()
let version = 0
let following = false

function changed() {
  version++
  for (const listener of listeners) listener()
}

const LOADERS: Record<Lang, () => Promise<{ parser: Parser }>> = {
  ja: () => import('./ja'),
  zh: () => import('./zh'),
}

/** Loads the model of `language` (nothing for a language other than Chinese or Japanese); never rejects. */
export function loadPhrases(language: string | undefined): Promise<void> {
  const lang = phraseLanguage(language)
  if (!lang || parsers[lang]) return Promise.resolve()
  return (loading[lang] ??= LOADERS[lang]().then(
    (module) => {
      parsers[lang] = module.parser
      changed()
    },
    () => {
      delete loading[lang]
    },
  ))
}

/**
 * Before the first paint (main.tsx, after `languageReady`): the model of the interface language, at most `waitMs`;
 * later changes of language load theirs. A slower model only means the first lines break as before until it arrives.
 */
export function phrasesReady(waitMs = 1500): Promise<void> {
  if (!following) {
    following = true
    i18n.on('languageChanged', (language: string) => {
      changed()
      void loadPhrases(language)
    })
  }
  return Promise.race([loadPhrases(i18n.language), new Promise<void>((resolve) => setTimeout(resolve, waitMs))])
}

/** For tests: a parser given instead of the chunk. */
export function setPhraseParserForTests(language: Lang, parser: Parser): void {
  parsers[language] = parser
  changed()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const snapshot = () => version

/** The phrases of `text` in `language` (one phrase while its model is not loaded, or for other languages). */
export function phrasesOf(text: string, language: string | undefined): string[] {
  const lang = phraseLanguage(language)
  const parser = lang ? parsers[lang] : undefined
  if (!lang || !parser || !hasCjk(text)) return [text]
  return linePhrases(parser.parse(text), lang, Object.values(BRAND.names))
}

/**
 * A short text that breaks only between phrases. `lang` is the text's language when it is not the interface's (a
 * quiz's title in its own language); the span carries it then.
 */
export function Phrases({ children, lang }: { children: string; lang?: string }) {
  useSyncExternalStore(subscribe, snapshot, snapshot)
  const language = lang ?? i18n.language
  const parts = phrasesOf(children, language)
  return (
    <span className="qb-phrases" lang={lang}>
      {parts.length < 2 ? children : parts.map((part, k) => (
        <Fragment key={k}>
          {k > 0 && <wbr />}
          {part}
        </Fragment>
      ))}
    </span>
  )
}
