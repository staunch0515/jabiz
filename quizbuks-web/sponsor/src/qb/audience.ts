import { api, runProcess, runQuery, unwrap } from '@jabiz/client'
import { AUDIENCE } from './ids'

/*
 * Customer matching (docs/quizbuks/plans/Q47-audience.md): the conditions a sponsor may aim a publication by, and what a
 * taker tells of themselves for them. Which conditions there are is the server's catalogue (backend/quizbuks,
 * `audience/README.md`): headquarters add those takers answer, and a computed one is a folder of the backend. No page
 * lists them, and no page has their names.
 */

/** A text by language (`zh`, `en`, `ja`). */
export type Texts = Record<string, string>

/** Where a list of values is read: a template's rows of one `kind` (`valueId`, `name`). */
export interface Values {
  template: string
  kind: string
}

/** One value a sponsor sets for a computed condition: picked from a list, or a number within bounds. */
export interface Param {
  name: string
  type: 'VALUE' | 'NUMBER'
  label: Texts
  values?: Values
  min?: number
  max?: number
  default?: number
  unit?: Texts
}

/** A condition as the catalogue describes it; the kinds a taker answers are `SINGLE` … `YEAR`. */
interface Definition {
  key: string
  name: Texts
  group: 'profile' | 'here' | 'platform' | 'custom'
  source: 'ANSWER' | 'PROFILE' | 'COMPUTED' | 'CUSTOM'
  kind: 'OPTIONS' | 'RANGE' | 'PARAMS' | 'CUSTOM' | 'SINGLE' | 'MULTI' | 'NUMBER' | 'CODE' | 'YEAR'
  question?: Texts | null
  multiple?: boolean
  options?: { code: string; name: Texts }[]
  values?: Values
  pattern?: string
  min?: number | null
  max?: number | null
  atLeast?: boolean
  codeChars?: 'DIGITS' | 'ALNUM' | null
  unit?: Texts | null
  params?: Param[]
  summary?: Texts
  display?: string
}

export interface Criterion {
  key: string
  name: Texts
  /** What the profile asks, where it is not the name. */
  question?: Texts
  group: Definition['group']
  /** `SET`: any of some options; `RANGE`: between two numbers; `PARAMS`: the values of a computation. */
  kind: 'SET' | 'RANGE' | 'PARAMS' | 'CUSTOM'
  /** A set's fixed options in their order, with their names; none for `values` or an open one (`pattern`). */
  options: readonly { code: string; name: Texts }[]
  /** A set whose options are read from a list. */
  values?: Values
  /** What an option of an open set looks like (a code as typed, a city). */
  pattern?: string
  /** A taker may have several options (interests); otherwise one. */
  multiple: boolean
  min?: number
  max?: number
  /** A range only the least of is set (「至少 N 个月」). */
  atLeast: boolean
  /** A taker tells the year they were born; the range is of ages. */
  year: boolean
  unit?: Texts
  params: readonly Param[]
  /** A PARAMS condition in a line, `{name}` for each of its values. */
  summary?: Texts
  /** The special editor and names it has (`city`, `postal`); none: what its kind says. */
  display?: string
}

const TYPED = { DIGITS: '[0-9]', ALNUM: '[A-Z0-9]' } as const

/** The condition a catalogue's row describes. */
export function criterionFrom(definition: Definition): Criterion {
  const { kind, min, max } = definition
  return {
    key: definition.key,
    name: definition.name,
    ...(definition.question ? { question: definition.question } : {}),
    group: definition.group,
    kind: kind === 'PARAMS' || kind === 'CUSTOM' ? kind
      : kind === 'RANGE' || kind === 'NUMBER' || kind === 'YEAR' ? 'RANGE' : 'SET',
    options: definition.options ?? [],
    ...(definition.values ? { values: definition.values } : {}),
    ...(kind === 'CODE' ? { pattern: `${TYPED[definition.codeChars ?? 'ALNUM']}{${min},${max}}` }
      : definition.pattern ? { pattern: definition.pattern } : {}),
    multiple: kind === 'MULTI' || definition.multiple === true,
    ...(min == null ? {} : { min }),
    ...(max == null ? {} : { max }),
    atLeast: definition.atLeast === true,
    year: kind === 'YEAR',
    ...(definition.unit ? { unit: definition.unit } : {}),
    params: definition.params ?? [],
    ...(definition.summary ? { summary: definition.summary } : {}),
    ...(definition.display ? { display: definition.display } : {}),
  }
}

type Row = Record<string, unknown>

const criteriaOf = (rows: readonly Row[]) =>
  rows.map((row) => criterionFrom(JSON.parse(String(row.definition)) as Definition))

/** Every condition there is, in headquarters' order (the sponsor's pages). */
export const readCatalog = async (): Promise<Criterion[]> =>
  criteriaOf((await runQuery<Row>(AUDIENCE.catalog, { params: {}, limit: 500 })).items)

/** What the taker's profile asks, in headquarters' order. */
export const readQuestions = async (): Promise<Criterion[]> =>
  criteriaOf((await runQuery<Row>(AUDIENCE.questions, { params: { at: new Date().toISOString() }, limit: 500 })).items)

/** `AudienceCriteria.AnswerInput`: what a taker tells of one criterion, their options (a code as typed) or a number. */
export interface Answer {
  key: string
  options?: string[] | null
  number?: number | null
}

/** `AudienceCriteria.ConditionInput`: a publication's options of a criterion, the bounds of a range, or its values. */
export interface Condition {
  key: string
  options?: string[] | null
  min?: number | null
  max?: number | null
  params?: Record<string, string | number | null> | null
}

/** Whether a condition is set: an option, both bounds or every value (the server refuses it otherwise). */
export const isComplete = (condition: Condition): boolean => condition.params
  ? Object.values(condition.params).every((value) => value != null && value !== '')
  : condition.options ? condition.options.length > 0 : condition.min != null && condition.max != null

/** `ProfileAttributeProcesses.AttributesOutput`. */
export interface AttributesOutput {
  answered: number
}

/** Stored rows (one per option, or one number) gathered into one answer per question, in the questions' order. */
export function answersOf(questions: readonly Criterion[], rows: readonly Row[]): Answer[] {
  const byKey = new Map<string, Answer>()
  for (const row of rows) {
    const key = String(row.criterionKey)
    const answer = byKey.get(key) ?? { key }
    if (row.valueCode != null) {
      answer.options = [...(answer.options ?? []), String(row.valueCode)]
    } else if (row.valueNumber != null) {
      answer.number = Number(row.valueNumber)
    }
    byKey.set(key, answer)
  }
  return questions.flatMap((question) => {
    const answer = byKey.get(question.key)
    if (!answer) return []
    const codes = question.options.map((option) => option.code)
    return [answer.options && codes.length > 0
      ? { ...answer, options: codes.filter((code) => answer.options!.includes(code)) } : answer]
  })
}

/** The caller's own answers to what their profile asks (the `me:` dataset holds the caller's rows only). */
export async function readMyAnswers(questions: readonly Criterion[]): Promise<Answer[]> {
  if (questions.length === 0) return []
  const page = await unwrap(api.POST('/api/datasets/{resourceId}/query', {
    params: { path: { resourceId: AUDIENCE.myAttributes } },
    // Not the answers to Sponsors' custom items (Q119d), which are in the same view.
    body: { filters: [{ field: 'criterionKey', op: 'in', values: questions.map((question) => question.key) }],
      limit: 500 },
  }))
  return answersOf(questions, (page.items ?? []).map((item) => (item.attributes ?? {}) as Row))
}

/** The caller's own postal code, as its criterion's value (`US:98122`); null when they gave none. */
export async function readMyPostalKey(): Promise<string | null> {
  const page = await unwrap(api.POST('/api/datasets/{resourceId}/query', {
    params: { path: { resourceId: AUDIENCE.myAttributes } },
    body: { filters: [{ field: 'criterionKey', op: 'in', values: ['postal'] }], limit: 1 },
  }))
  const row = (page.items ?? []).map((item) => (item.attributes ?? {}) as Row)
    .find((each) => each.criterionKey === 'postal')
  return row?.valueCode == null ? null : String(row.valueCode)
}

/** Saves the whole of what the caller tells: a criterion left out is cleared. */
export const saveMyAnswers = (answers: Answer[]) =>
  runProcess<AttributesOutput>(AUDIENCE.attributesSave, { profileAnswers: answers })
