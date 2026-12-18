// Writes the cases page's catalog for the AI consultation into the backend's resources
// (backend/quizbuks/src/main/resources/quizbuks/consult/cases.<language>.json). Run it after changing the cases:
// `node scripts/consult-cases.mjs`; test/consult-cases.test.ts fails while the files differ from the page.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LANGUAGES } from '../src/content/index.mjs'
import { consultCasesFile } from '../src/consult/cases.mjs'

export const CASES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../../backend/quizbuks/src/main/resources/quizbuks/consult')

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(CASES_DIR, { recursive: true })
  for (const language of LANGUAGES) writeFileSync(join(CASES_DIR, `cases.${language}.json`), consultCasesFile(language))
}
