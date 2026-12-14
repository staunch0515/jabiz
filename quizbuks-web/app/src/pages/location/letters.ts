/*
 * The lists of countries and cities under their letters, with a column of letters to jump by (boards ㉟c ㉟d). In
 * Chinese a name's letter is the first letter of its pinyin; without pinyin data, it is found by the collation, which
 * orders Chinese by pinyin: the last of these characters (the first of each letter's syllables) not after the name's
 * first gives its letter. In English the letter is the English name's. In Japanese a name goes under its kana row (ア, カ,
 * サ …, as a Japanese reader looks a country up), by the first kana of its reading (`kanaRow`): a name in katakana is its
 * own reading; one that starts with kanji needs its reading given (the main session 2026-12-15: the English letters with
 * Japanese names under them read as a jumble).
 */

const PINYIN_FIRSTS: readonly [string, string][] = [
  ['A', '阿'], ['B', '八'], ['C', '嚓'], ['D', '哒'], ['E', '妸'], ['F', '发'], ['G', '旮'], ['H', '哈'], ['J', '讥'],
  ['K', '咔'], ['L', '垃'], ['M', '妈'], ['N', '拏'], ['O', '噢'], ['P', '妑'], ['Q', '七'], ['R', '呥'], ['S', '仨'],
  ['T', '它'], ['W', '穵'], ['X', '夕'], ['Y', '丫'], ['Z', '帀'],
]

const PINYIN = new Intl.Collator('zh-Hans-CN-u-co-pinyin')

/** The letter of a Latin name: its first letter without accents, or `#`. */
export function latinLetter(name: string): string {
  const first = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().charAt(0).toUpperCase()
  return first >= 'A' && first <= 'Z' ? first : '#'
}

/** The pinyin letter of a Chinese name, or the Latin letter of a Latin one. */
export function pinyinLetter(name: string): string {
  const first = name.trim().charAt(0)
  if (!/\p{Script=Han}/u.test(first)) return latinLetter(first)
  let letter = '#'
  for (const [each, character] of PINYIN_FIRSTS) {
    if (PINYIN.compare(first, character) >= 0) letter = each
    else break
  }
  return letter
}

const KANA_ROWS = ['ア', 'カ', 'サ', 'タ', 'ナ', 'ハ', 'マ', 'ヤ', 'ラ', 'ワ'] as const
const NEXT_ROW = ['カ', 'サ', 'タ', 'ナ', 'ハ', 'マ', 'ヤ', 'ラ', 'ワ', 'ン'] as const

/**
 * The kana row of a reading (its first kana, in hiragana or katakana; voiced and small ones go with their plain kana):
 * ア … ワ, or `#` when it does not start with kana.
 */
export function kanaRow(reading: string): string {
  const first = reading.trim().normalize('NFD').charAt(0)
  // Hiragana as katakana; the small kana are just before their plain ones, so they fall into the same row.
  const kana = first >= '\u3041' && first <= '\u3096' ? String.fromCharCode(first.charCodeAt(0) + 0x60) : first
  if (kana < '\u30a1' || kana > '\u30fa') return '#'
  for (let i = 0; i < KANA_ROWS.length; i += 1) {
    if (kana < NEXT_ROW[i]!) return KANA_ROWS[i]!
  }
  // ン, ヴ's forms (ヷ–ヺ) after it: ワ's row.
  return 'ワ'
}

/** The name of a kana row's section: ア行, カ行 …; any other letter as it is. */
export function rowLabel(letter: string): string {
  return (KANA_ROWS as readonly string[]).includes(letter) ? `${letter}行` : letter
}

/** One letter's part of a list. */
export interface LetterGroup<T> {
  letter: string
  items: T[]
}

/**
 * A list under its letters, in the letters' order (`#` last), each part ordered by the shown name in the interface's
 * language.
 */
export function byLetter<T>(items: readonly T[], letterOf: (item: T) => string, nameOf: (item: T) => string,
  language: string): LetterGroup<T>[] {
  const collator = new Intl.Collator(language.startsWith('zh') ? 'zh-Hans-CN-u-co-pinyin' : language)
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const letter = letterOf(item)
    groups.set(letter, [...(groups.get(letter) ?? []), item])
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)))
    .map(([letter, list]) => ({ letter, items: list.sort((a, b) => collator.compare(nameOf(a), nameOf(b))) }))
}

/** Whether a name contains what was typed, ignoring case and accents. */
export function matches(name: string, typed: string): boolean {
  const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase()
  return plain(name).includes(plain(typed.trim()))
}
