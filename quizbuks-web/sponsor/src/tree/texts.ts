import { useQuery } from '@tanstack/react-query'
import { hashesOf } from '../content/languages'
import type { ContentLanguage } from '../qb/api'
import type { I18nText } from '../qb/legal'

/*
 * The texts of a Sponsor's skill maps and achievements in three languages (boards S13t, S13bt; backend
 * `tree.SkillTexts`). The original of each text is in the Sponsor's language (`QbSponsor.language`), whatever the
 * interface's: the editors write only its cell. The other languages are translations, each with the hash of the
 * original it was made from (`{language: {field: {text, hash}}}`, as `translations` of the rows): one whose original
 * changed since is kept but out of date (「改过」), and Takers of that language read the original until it is looked at
 * again. A translation is saved alone (`translations` of `QB_TREE_DRAFT_SAVE` / `QB_ACHIEVEMENT_SAVE`).
 */

export const LANGUAGES: readonly ContentLanguage[] = ['zh', 'ja', 'en']
/** The language of the originals when the Sponsor has none recorded (as the server: `SkillTexts.FALLBACK_LANGUAGE`). */
export const FALLBACK_LANGUAGE: ContentLanguage = 'ja'

export type TextField = 'name' | 'description' | 'certificate'

/** The longest each field may be (`QbTrees.NAME_LENGTH` / `DESCRIPTION_LENGTH`, as the server checks). */
export const MAX_LENGTH: Record<TextField, number> = { name: 120, description: 1000, certificate: 120 }

export interface StoredText {
  text: string
  /** The hash of the original it was made from; null for one written on this page (made from the present original). */
  hash: string | null
}

export type Translations = Partial<Record<string, Partial<Record<TextField, StoredText>>>>

/** One translation given alone, as the saves take it (`SkillTexts.Translation`). */
export interface TranslationInput {
  /** The node (its id, or a new node's key); none for the map's own texts and an achievement's. */
  node: string | null
  language: ContentLanguage
  field: TextField
  /** Blank removes it. */
  text: string
}

const blank = (text: string | null | undefined) => !text || text.trim() === ''

/** The Sponsor's language, the originals'. */
export function baseOf(language: string | null | undefined): ContentLanguage {
  return LANGUAGES.includes(language as ContentLanguage) ? language as ContentLanguage : FALLBACK_LANGUAGE
}

/**
 * The language a text's original is in: the Sponsor's when it has one there; else (written before S13t, in the page's
 * language then) the first there is by the languages' codes, as the server and Takers take it.
 */
export function sourceOf(base: ContentLanguage, texts: I18nText | null | undefined): ContentLanguage {
  if (!texts || !blank(texts[base])) return base
  const first = Object.keys(texts).sort().find((language) => !blank(texts[language]))
  return (first as ContentLanguage | undefined) ?? base
}

/** A text's original; '' when there is none. */
export function originalOf(base: ContentLanguage, texts: I18nText | null | undefined): string {
  return texts?.[sourceOf(base, texts)] ?? ''
}

/** The texts to save for a field: the original only (the translations are kept by the server, or given alone). */
export function originalCell(base: ContentLanguage, texts: I18nText | null | undefined): I18nText | null {
  const text = originalOf(base, texts)
  return blank(text) ? null : { [sourceOf(base, texts)]: text }
}

/** The texts with their original changed (the cell it is in); the translations stay as they are, kept apart. */
export function withOriginal(base: ContentLanguage, texts: I18nText | null | undefined, value: string): I18nText | null {
  const source = sourceOf(base, texts)
  return value === '' ? null : { [source]: value }
}

export function parseTranslations(value: unknown): Translations {
  if (value == null || value === '') return {}
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) as unknown : value
    if (!parsed || typeof parsed !== 'object') return {}
    const out: Translations = {}
    for (const [language, fields] of Object.entries(parsed as Record<string, unknown>)) {
      if (!fields || typeof fields !== 'object') continue
      for (const [field, stored] of Object.entries(fields as Record<string, unknown>)) {
        const s = stored as { text?: unknown; hash?: unknown } | null
        if (!s || typeof s.text !== 'string') continue
        out[language] = { ...out[language], [field]: { text: s.text, hash: typeof s.hash === 'string' ? s.hash : null } }
      }
    }
    return out
  } catch {
    return {}
  }
}

/**
 * The translations of a row as the editor holds them: those stored, and the texts Takers read in a language that
 * has none stored (a row written before S13t: a translation of the original beside it).
 */
export function translationsOf(base: ContentLanguage, stored: Translations, texts: Partial<Record<TextField,
  I18nText | null | undefined>>): Translations {
  const out: Translations = { ...stored }
  for (const [field, cells] of Object.entries(texts) as [TextField, I18nText | null | undefined][]) {
    const source = sourceOf(base, cells)
    for (const [language, text] of Object.entries(cells ?? {})) {
      if (language === source || blank(text) || out[language]?.[field]) continue
      out[language] = { ...out[language], [field]: { text: text!, hash: null } }
    }
  }
  return out
}

/** The translations with one set (made from the present original) or removed (blank). */
export function withTranslation(translations: Translations, language: string, field: TextField, text: string):
  Translations {
  const fields = { ...translations[language] }
  if (blank(text)) delete fields[field]
  else fields[field] = { text, hash: null }
  return { ...translations, [language]: fields }
}

/** The translations once a field's original changed: those made on this page are now of the one before. */
export function afterOriginalChange(translations: Translations, field: TextField): Translations {
  const out: Translations = {}
  for (const [language, fields] of Object.entries(translations)) {
    const stored = fields?.[field]
    out[language] = stored && stored.hash === null ? { ...fields, [field]: { ...stored, hash: CHANGED } } : fields
  }
  return out
}

/** The hash of a translation whose original changed on this page (never a real hash: those are hex). */
const CHANGED = 'changed'

/** The hashes of the originals, by text; computed in the browser as the server does (`ContentLanguages.sourceHash`). */
export type Hashes = ReadonlyMap<string, string | null>

export function useHashes(texts: readonly string[]): Hashes | undefined {
  const unique = [...new Set(texts.filter((t) => !blank(t)))].sort()
  return useQuery({ queryKey: ['qb', 'skill-text-hashes', unique], queryFn: () => hashesOf(unique),
    staleTime: Infinity }).data
}

/** What a text needs in a language: none (no original), missing, out of date or done. */
export type PlaceState = 'none' | 'missing' | 'stale' | 'done'

export function stateOf(original: string, stored: StoredText | undefined, hashes: Hashes | undefined): PlaceState {
  if (blank(original)) return 'none'
  if (!stored || blank(stored.text)) return 'missing'
  if (stored.hash === null) return 'done'
  if (stored.hash === CHANGED) return 'stale'
  const hash = hashes?.get(original)
  return hash === undefined || hash === stored.hash ? 'done' : 'stale'
}
