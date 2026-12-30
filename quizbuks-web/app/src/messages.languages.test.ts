import { i18n } from '@jabiz/client'
import { describe, expect, it } from 'vitest'
import { keyPaths } from './qb/messageKeys'
import './App'

// P23 (the Taker app walked in Japanese and English): every text the app registers, in any namespace (its own `app`,
// the per-feature ones, the shared `qb` and `qbview`, and what it adds to the platform's `ui` and `auth`), is there in
// Japanese and English whenever it is there in Chinese. The per-feature tests compare one namespace each; a
// Chinese-only `addMessages` elsewhere would otherwise show Chinese, or the key, to the others. Same as the Sponsor
// app's (P22).
import.meta.glob(['./**/*essages.ts', './**/words.ts', '!./**/node_modules/**'], { eager: true })

const store = () => (i18n as unknown as { store: { data: Record<string, Record<string, unknown>> } }).store.data
const at = (texts: unknown, key: string) =>
  key.split('.').reduce<unknown>((value, part) => (value as Record<string, unknown> | undefined)?.[part], texts)

/** The names of the languages, written in their own script wherever a language is chosen. */
const ENDONYMS = ['中文', '日本語']

describe('every text the Learner app shows in Chinese', () => {
  const namespaces = Object.keys(store().zh ?? {})

  it('covers the app\'s namespaces', () => {
    expect(namespaces).toEqual(expect.arrayContaining(['app', 'qb', 'qbview']))
  })

  it('is there in Japanese and in English', () => {
    const missing = namespaces.flatMap((ns) => keyPaths(store().zh[ns]).flatMap((key) =>
      (['ja', 'en'] as const).filter((lng) => typeof at(store()[lng]?.[ns], key) !== 'string')
        .map((lng) => `${lng} ${ns}:${key}`)))
    expect(missing).toEqual([])
  })

  it('is never Chinese or Japanese in English', () => {
    const cjk = namespaces.flatMap((ns) => keyPaths(store().en?.[ns] ?? {}).flatMap((key) => {
      const text = at(store().en[ns], key)
      return typeof text === 'string' && !ENDONYMS.includes(text) && /[぀-ヿ一-鿿]/.test(text)
        ? [`${ns}:${key} = ${text}`] : []
    }))
    expect(cjk).toEqual([])
  })
})
