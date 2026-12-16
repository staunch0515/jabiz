/**
 * A list of names in a sentence, joined as the reader's language joins them: Chinese with 、 (the boards' own, "A、B、C"),
 * other languages by `Intl.ListFormat` ("A, B, and C"; Japanese "A、B、C"). Never one language's joiner for all.
 */
export function joinList(items: readonly string[], language: string): string {
  if (language.split('-')[0] === 'zh') return items.join('、')
  return new Intl.ListFormat(language, { style: 'long', type: 'conjunction' }).format(items)
}
