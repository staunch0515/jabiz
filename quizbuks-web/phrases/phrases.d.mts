export const CJK_CHAR: RegExp
export function hasCjk(text: string): boolean
export function phraseLanguage(language: string | null | undefined): 'ja' | 'zh' | null
export function mergePhrases(phrases: readonly string[], language: string): string[]
export function phraseBoundaries(phrases: readonly string[]): number[]
export const KEEP_WORDS: Readonly<Record<'zh' | 'ja', readonly string[]>>
export function keepTogether(phrases: readonly string[], words: readonly string[]): string[]
export const LONG_PHRASE: number
export function linePhrases(phrases: readonly string[], language: string, words?: readonly string[],
  fine?: { parse(text: string): string[] }): string[]
