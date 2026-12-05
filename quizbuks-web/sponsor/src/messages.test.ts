import { describe, expect, it } from 'vitest'
import { SPONSOR } from './messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from './qb/messageKeys'

describe('the Sponsor app texts', () => {
  it('have the same keys in every language, none of them empty', () => {
    const english = keyPaths(bundle(SPONSOR, 'en'))
    expect(english.length).toBeGreaterThan(10)
    for (const lng of LANGUAGES) {
      expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(english)
      expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
    }
  })
})

describe('the Chinese texts', () => {
  // Q123d: the Sponsor app speaks to the Sponsor as "你", never "您" (the requester, 2026-12-05), like the app and the
  // server's texts. Every feature keeps its texts in its own messages.ts, so the guard reads all of them as written.
  it('say 你, never 您', () => {
    const sources = import.meta.glob<string>(['./**/messages.ts', '!./**/node_modules/**'],
      { query: '?raw', import: 'default', eager: true })
    expect(Object.keys(sources).length).toBeGreaterThan(10)
    const formal = Object.entries(sources).flatMap(([file, text]) =>
      text.split('\n').flatMap((line, i) => (line.includes('您') ? [`${file}:${i + 1}`] : [])))
    expect(formal).toEqual([])
  })
})

describe('the Chinese and Japanese texts', () => {
  // Q119n (walk, boards S8, S9, S10): the English word "Quiz" was left in Chinese texts (the quiz list's title, the
  // editor's first section, the publication list and wizard). A quiz is 知识问答 / クイズ there.
  it('never say the English word "Quiz"', () => {
    const texts = (value: unknown, path: string): string[] => typeof value === 'string'
      ? (/\bQuiz/.test(value) ? [path] : [])
      : typeof value === 'object' && value !== null
        ? Object.entries(value).flatMap(([key, inner]) => texts(inner, `${path}.${key}`))
        : []
    expect(['zh', 'ja'].flatMap((lng) => texts(bundle(SPONSOR, lng), lng))).toEqual([])
  })
})
