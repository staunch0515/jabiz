import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LANGUAGES } from '../src/content/index.mjs'
import { consultCases, consultCasesFile } from '../src/consult/cases.mjs'
import { CASES_DIR } from '../scripts/consult-cases.mjs'

// The AI consultation (boards SAI, B11) recommends cases by name from the cases page: the backend's copy is the page's.
describe('the cases the AI consultation reads', () => {
  it.each(LANGUAGES)('are the cases page\'s in %s (run node scripts/consult-cases.mjs after changing them)', (language) => {
    expect(readFileSync(join(CASES_DIR, `cases.${language}.json`), 'utf8')).toBe(consultCasesFile(language))
  })

  it('are 56 cases in 10 groups in every language', () => {
    for (const language of LANGUAGES) {
      const groups = consultCases(language)
      expect(groups).toHaveLength(10)
      expect(groups.flatMap((group: { cases: unknown[] }) => group.cases)).toHaveLength(56)
    }
  })
})
