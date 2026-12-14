import { CONTENT_LANGUAGES, type ContentLanguage } from '../qb/api'

/**
 * Three languages, package 2 (board S33i): a Sponsor's company or brand in the other languages, as the server stores
 * it (`identity.CompanyNames`: `{language: {company: {text, hash, origin, confirmed}}}`). Pure functions; the page
 * only shows and sends, the server decides (which row is the AI's is never the page's to say).
 */
export interface StoredName {
  text: string
  hash: string | null
  /** `AI` or `SPONSOR`. */
  origin: string
  confirmed: boolean
}

/** What a row says beside it (board S33i): 你填的 is the original's; the others' as below. */
export type NameState = 'ai' | 'confirmed' | 'edited' | 'stale' | 'empty'

/** One other language's row as the page holds it while editing. */
export interface NameRow {
  text: string
  confirmed: boolean
}

export function parseStoredNames(value: string | null | undefined): Partial<Record<ContentLanguage, StoredName>> {
  const out: Partial<Record<ContentLanguage, StoredName>> = {}
  if (!value) return out
  try {
    const parsed = JSON.parse(value) as Record<string, { company?: { text?: unknown; hash?: unknown; origin?: unknown;
      confirmed?: unknown } }>
    for (const language of CONTENT_LANGUAGES) {
      const entry = parsed?.[language]?.company
      if (typeof entry?.text === 'string') {
        out[language] = { text: entry.text, hash: typeof entry.hash === 'string' ? entry.hash : null,
          origin: entry.origin === 'AI' ? 'AI' : 'SPONSOR', confirmed: entry.confirmed === true }
      }
    }
  } catch {
    return {}
  }
  return out
}

/** The original's language first, then the other two in the platform's order (board S33i: 中文 · 日本語 · English). */
export function nameLanguages(original: ContentLanguage): ContentLanguage[] {
  const order: ContentLanguage[] = ['zh', 'ja', 'en']
  return [original, ...order.filter((l) => l !== original)]
}

/** The original's language as stored: a language of the platform, else Chinese (`CompanyNames.language`). */
export function originalLanguage(value: string | null | undefined): ContentLanguage {
  return (CONTENT_LANGUAGES as readonly string[]).includes(value ?? '') ? value as ContentLanguage : 'zh'
}

/** The rows the editor starts from: the stored text and box. */
export function rowsOf(stored: Partial<Record<ContentLanguage, StoredName>>, original: ContentLanguage):
  Partial<Record<ContentLanguage, NameRow>> {
  const rows: Partial<Record<ContentLanguage, NameRow>> = {}
  for (const language of nameLanguages(original).slice(1)) {
    const name = stored[language]
    rows[language] = { text: name?.text ?? '', confirmed: name?.confirmed ?? false }
  }
  return rows
}

/**
 * The mark of a row (board S33i). Unchanged as stored: an AI row unticked is 「AI」 (with the box), ticked
 * 「已确认」's box only; the Sponsor's row 「你改过」, or 「原文改过」 when it (or a ticked AI row) translates an older
 * original. Typed over: 「你改过」. Empty: nothing (the AI fills it).
 */
export function nameState(row: NameRow | undefined, stored: StoredName | undefined, originalHash: string | null):
  NameState {
  const text = (row?.text ?? '').trim()
  if (!text) return 'empty'
  if (!stored || stored.text !== text) return 'edited'
  const ticked = row?.confirmed ?? stored.confirmed
  if (stored.origin === 'AI' && !ticked) return 'ai'
  if (originalHash && stored.hash && stored.hash !== originalHash) return 'stale'
  return stored.origin === 'AI' ? 'confirmed' : 'edited'
}

/** What the save sends (`CompanyNames.Given` by language): every other language, empty ones for the AI. */
export function namesToSave(rows: Partial<Record<ContentLanguage, NameRow>>, original: ContentLanguage):
  Record<string, { text: string | null; confirmed: boolean }> {
  const out: Record<string, { text: string | null; confirmed: boolean }> = {}
  for (const language of nameLanguages(original).slice(1)) {
    const row = rows[language]
    const text = (row?.text ?? '').trim()
    out[language] = { text: text === '' ? null : text, confirmed: row?.confirmed ?? false }
  }
  return out
}
