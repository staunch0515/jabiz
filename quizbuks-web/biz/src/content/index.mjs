// The site's pages and languages; the texts of each language live in their own module (zh follows the prototype's
// boards word for word; ja and en have the same structure, checked by test/content.test.ts).
import { BRAND } from '../brand.mjs'
import { LEGAL_KINDS, PAGE_PATH } from '../templates/paths.mjs'
import en from './en.mjs'
import ja from './ja.mjs'
import zh from './zh.mjs'

export const LANGUAGES = ['en', 'zh', 'ja']
/** Every page, in the order of the page list (B-pages): the seven sections, contact, then the legal texts. */
export const PAGES = Object.keys(PAGE_PATH)

const CONTENT = { en, zh, ja }

/** Puts the brand's name in this language (Q61) wherever a text says `{brand}`. */
function named(value, name) {
  if (typeof value === 'string') return value.replaceAll('{brand}', name)
  if (typeof value === 'function') return (...args) => named(value(...args), name)
  if (Array.isArray(value)) return value.map((v) => named(v, name))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, named(v, name)]))
  return value
}

const cache = new Map()

export function contentOf(language) {
  const raw = CONTENT[language]
  if (!raw) throw new Error(`no content for language ${language}`)
  if (!cache.has(language)) {
    const content = named(raw, BRAND.names[language])
    // The legal pages' titles and descriptions: the text's name, the site's name.
    for (const slug of Object.keys(LEGAL_KINDS)) {
      content.meta[`legal-${slug}`] = { title: `${content.legalNames[slug]} · ${BRAND.names[language]}`, description: content.legalNames[slug] }
    }
    cache.set(language, content)
  }
  return cache.get(language)
}
