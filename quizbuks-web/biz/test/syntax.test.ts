import { readFileSync } from 'node:fs'
import { parse } from 'acorn'
import { describe, expect, it } from 'vitest'

// The script as the build serves it (scripts/build.mjs strips the `export` keywords: a classic script in <head>).
const served = readFileSync(new URL('../src/assets/site.js', import.meta.url), 'utf8').replace(/^export /gm, '')

describe('the site script on older in-app browsers (2026-12-25, Taiyuan: WeChat showed the English page)', () => {
  it('parses as ES2017: one newer token and such an engine runs none of it, the language redirect included', () => {
    // Fails on `?.`, `??`, `??=`, object spread, numeric separators, `catch` without a binding and regular-expression lookbehind.
    expect(() => parse(served, { ecmaVersion: 2017, sourceType: 'script' })).not.toThrow()
  })

  it('the check itself refuses the newer syntax', () => {
    for (const newer of ['a?.b', 'a ?? b', 'x = { ...a }', 'try { a() } catch { b() }', '"a|b".split(/(?<!x)\\|/)']) {
      expect(() => parse(newer, { ecmaVersion: 2017, sourceType: 'script' }), newer).toThrow()
    }
  })
})
