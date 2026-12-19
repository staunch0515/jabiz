// Where the business site's Chinese and Japanese short lines may break (headings, card titles, buttons, labels):
// BudouX's phrases, joined by the shared rules (../../phrases/phrases.mjs: no phrase of one character), with <wbr>
// between them; site.css keeps everything else together there (word-break: keep-all). The pages are built in Node,
// so the break points are in the HTML and no script runs for them.
import { Parser, jaWordModel, loadDefaultJapaneseParser, loadDefaultSimplifiedChineseParser } from 'budoux'
import { hasCjk, linePhrases, phraseLanguage } from '../../phrases/phrases.mjs'
import { BRAND } from './brand.mjs'

const parsers = {}
const parserOf = (lang) => (parsers[lang] ??= lang === 'ja' ? loadDefaultJapaneseParser() : loadDefaultSimplifiedChineseParser())

// Japanese has a model of words as well: long phrases are cut into them (LONG_PHRASE in the shared rules).
const words = { ja: new Parser(jaWordModel) }

let current = 'en'

/** The language of the page being rendered; renderPage sets it before it renders a page (the build is synchronous). */
export function setPhraseLanguage(language) {
  current = language
}

/** The phrases of `text` in the page's language (one phrase when it is not Chinese or Japanese). */
export function phrasesOf(text, language = current) {
  const s = String(text ?? '')
  const lang = phraseLanguage(language)
  if (!lang || !hasCjk(s)) return [s]
  return linePhrases(parserOf(lang).parse(s), lang, Object.values(BRAND.names), words[lang])
}
