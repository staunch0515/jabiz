import { Input, Label } from '@jabiz/ui'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import type { Answer, Criterion } from '../qb/audience'
import { textIn } from '../qb/text'
import './account/messages'
import { Chip } from './location/Chip'

/** The query of the caller's own answers. */
export const ANSWERS_QUERY = ['qb', 'audience', 'answers'] as const

/** The query of what the profile asks for matching. */
export const QUESTIONS_QUERY = ['qb', 'audience', 'questions'] as const

/** What the taker told for matching (Q47), as the profile edits it: the options by question, and what is typed. */
export interface DetailsValues {
  options: Record<string, string[]>
  /** A number or a code as typed, by question. */
  typed: Record<string, string>
}

/** Whether a question is answered by options (the others are typed: a number, a year or a code). */
const picked = (question: Criterion) => question.options.length > 0

/** The values of the stored answers. */
export function detailsOf(questions: readonly Criterion[], answers: readonly Answer[]): DetailsValues {
  const values: DetailsValues = { options: {}, typed: {} }
  for (const question of questions) {
    const answer = answers.find((each) => each.key === question.key)
    if (picked(question)) values.options[question.key] = answer?.options ?? []
    else values.typed[question.key] = answer?.number != null ? String(answer.number) : answer?.options?.[0] ?? ''
  }
  return values
}

/** The answers to save (`QB_PROFILE_ATTRIBUTES_SAVE` takes all of them each time): what is told, nothing else. */
export function toAnswers(questions: readonly Criterion[], values: DetailsValues): Answer[] {
  return questions.flatMap((question): Answer[] => {
    const { key } = question
    const typed = (values.typed[key] ?? '').trim()
    const options = picked(question) ? values.options[key] ?? [] : question.kind === 'SET' && typed ? [typed] : []
    if (options.length > 0) return [{ key, options }]
    return question.kind === 'RANGE' && typed ? [{ key, number: Number(typed) }] : []
  })
}

/** Whether two sets of values tell the same. */
export const sameDetails = (questions: readonly Criterion[], a: DetailsValues, b: DetailsValues): boolean =>
  JSON.stringify(toAnswers(questions, a)) === JSON.stringify(toAnswers(questions, b))

/**
 * What a taker tells of themself for matching (Q47; board ㉗ under the line), as the server asks it (`readQuestions`):
 * every question optional, said first. Options are pills (one, or any); a number, a year of birth (the requester's
 * decision 13, 2026-12-03: an age is computed from it) and a code are typed in. Saved with the profile's "Save"
 * (`ProfileForm`).
 */
export function DetailsFields({ questions, values, onChange, disabled = false }: {
  questions: readonly Criterion[]
  values: DetailsValues
  onChange: (values: DetailsValues) => void
  disabled?: boolean
}) {
  const { t, i18n } = useTranslation(APP)
  const id = useId()
  const choose = (question: Criterion, option: string) => {
    const chosen = values.options[question.key] ?? []
    const on = chosen.includes(option)
    const next = question.multiple
      ? question.options.map((each) => each.code).filter((each) => (each === option ? !on : chosen.includes(each)))
      : on ? [] : [option]
    onChange({ ...values, options: { ...values.options, [question.key]: next } })
  }
  return (
    <div className="flex flex-col" data-testid="profile-details">
      <p className="text-muted-foreground pt-3.5 text-sm leading-relaxed" data-testid="details-hint">
        {t('set.profile.optional')}
      </p>
      {questions.map((question) => {
        const { key } = question
        const name = textIn(question.question ?? question.name, i18n.language)
        if (!picked(question)) {
          const number = question.kind === 'RANGE'
          const unit = textIn(question.unit, i18n.language)
          const bounded = number && !question.year
          return (
            <div key={key} className="flex flex-col gap-2.5 pt-3.5 pb-1">
              <Label htmlFor={`${id}-${key}`} className="text-[15px] font-bold">{name}</Label>
              <div className="flex items-center gap-2">
                <Input id={`${id}-${key}`} inputMode={number ? 'numeric' : undefined}
                  maxLength={question.year ? 4 : number ? String(question.max ?? 999_999).length : 20}
                  value={values.typed[key] ?? ''} disabled={disabled} className="h-11 w-40"
                  placeholder={question.year ? t('set.profile.birthYearPlaceholder') : undefined}
                  autoComplete={question.year ? 'bday-year' : 'off'} data-testid={`details-${key}`}
                  aria-describedby={bounded ? `${id}-${key}-hint` : undefined}
                  onChange={(event) => onChange({ ...values, typed: { ...values.typed,
                    [key]: number ? event.target.value.replace(/\D/g, '') : event.target.value.toUpperCase() } })} />
                {bounded && <span id={`${id}-${key}-hint`} className="text-muted-foreground text-sm">
                  {`${unit} (${question.min}–${question.max})`.trim()}</span>}
              </div>
            </div>
          )
        }
        const chosen = values.options[key] ?? []
        return (
          <fieldset key={key} className="flex flex-col gap-2.5 pt-3.5 pb-1" data-testid={`details-${key}`}>
            {/* Floated, as the board draws it: a legend in the fieldset's border would ignore its top padding and touch
                the group above. */}
            <legend className="float-left w-full text-[15px] font-bold">
              {question.multiple ? t('set.profile.several', { name }) : name}
            </legend>
            <div className="flex flex-wrap gap-2">
              {question.options.map(({ code, name: text }) => (
                <Chip key={code} on={chosen.includes(code)} disabled={disabled} onClick={() => choose(question, code)}
                  data-testid={`details-${key}-${code}`}>
                  {textIn(text, i18n.language)}
                </Chip>
              ))}
            </div>
          </fieldset>
        )
      })}
    </div>
  )
}
