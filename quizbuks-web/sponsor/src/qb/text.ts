/**
 * The one way the apps take a text in the reader's language (the three languages, package 1, 2026-12-14): the
 * reader's language, else the author's original language (`original`, when known), else - the author's language
 * unknown - the first written in the order of the languages' codes. Never a fixed order of languages. The same as the
 * database's `qb_text` (migration V176) and the server's `content.QbTexts`: change the three together.
 */

/**
 * The language the platform (and an operator) writes its own texts in: the original of the help, the platform's maps,
 * the topic words and the system's messages and announcements (`QbTexts.PLATFORM_ORIGINAL` on the server).
 */
export const PLATFORM_ORIGINAL = 'zh'

/** A text in several languages, by language code (`en`, `zh`, `ja`). */
export type I18nText = Record<string, string>

/** A text, and the language it is in when that is not the one asked (for the element's `lang` attribute). */
export interface Picked {
  text: string
  lang?: string
}

/** A text as the server gives it: the object, its JSON, or one plain text for every language; null for none. */
export function i18nTextOf(value: unknown): I18nText | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as I18nText
  if (typeof value !== 'string' || value.trim() === '') return null
  try {
    const parsed: unknown = JSON.parse(value)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as I18nText
  } catch {
    // Not JSON: the same text in every language.
  }
  return { en: value, zh: value, ja: value }
}

const written = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

/**
 * A text in `language` (its base: `zh-CN` reads `zh`): the reader's, else the author's (`original`), else the first
 * written by code; empty when there is none. Accepts what `i18nTextOf` does.
 */
export function pickText(value: unknown, language: string, original?: string | null): Picked {
  const texts = i18nTextOf(value)
  if (!texts) return { text: '' }
  const reader = language.split('-')[0]
  if (written(texts[reader])) return { text: texts[reader] }
  const author = original?.split('-')[0]
  if (author && written(texts[author])) return { text: texts[author], lang: author }
  const first = Object.keys(texts).sort().find((code) => written(texts[code]))
  return first ? { text: texts[first], lang: first } : { text: '' }
}

/** As `pickText`, the text only. */
export function textIn(value: unknown, language: string, original?: string | null): string {
  return pickText(value, language, original).text
}
