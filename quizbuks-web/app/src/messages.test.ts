import { describe, expect, it } from 'vitest'
import { APP } from './messages'
import { QB } from './qb/messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from './qb/messageKeys'

describe('the app texts', () => {
  it('have the same keys in every language, none of them empty', () => {
    const english = keyPaths(bundle(APP, 'en'))
    expect(english.length).toBeGreaterThan(10)
    for (const lng of LANGUAGES) {
      expect(keyPaths(bundle(APP, lng)), lng).toEqual(english)
      expect(emptyTexts(APP, lng), lng).toEqual([])
    }
  })
})

/** The value of a key path in a bundle. */
function at(texts: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], texts)
}

describe('the Chinese texts', () => {
  // Q122b: the app speaks to the Taker as "你", never "您" (the requester, 2026-12; the platform's auth texts too). The
  // account's deletion texts are the settings page's package (Q121f) and change there.
  const OTHERS = /^account\.deletion\./
  it('say 你, never 您', async () => {
    await import('./wallet/messages')
    for (const namespace of [APP, QB]) {
      const texts = bundle(namespace, 'zh')
      const formal = keyPaths(texts).filter((key) => !OTHERS.test(key) && String(at(texts, key)).includes('您'))
      expect(formal, namespace).toEqual([])
    }
  })
})
