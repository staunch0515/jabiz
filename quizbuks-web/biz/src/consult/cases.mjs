// The cases page's catalog as the AI consultation reads it (content.ai.ConsultPrompt): the groups and their cases in
// one language, from the same texts the page renders, so that the AI names only cases a visitor can find on the page.
import { contentOf } from '../content/index.mjs'

/** The cases of `language`: each group with its title, what it is for, and its cases (name, what is learned, the reward). */
export function consultCases(language) {
  const { cases } = contentOf(language)
  return cases.groups.map((group) => ({
    group: group.title,
    about: group.text,
    cases: group.items.map(([name, learn, get]) => ({ name, learn, get })),
  }))
}

/** The file the backend reads: pretty JSON with a final newline, so that a change reads as a diff. */
export function consultCasesFile(language) {
  return `${JSON.stringify(consultCases(language), null, 2)}\n`
}
