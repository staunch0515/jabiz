import { Input, Label } from '@jabiz/ui'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { ANSWERED_CRITERIA, type Answer, type Criterion } from '../qb/audience'
import { QB } from '../qb/messages'
import './account/messages'
import { Chip } from './location/Chip'

/**
 * Q119r: options the Sponsor side has that board ㉗ does not draw yet (茶: whether Takers are offered it waits for the
 * requester), so the form leaves them out; a stored one stays told.
 */
const NOT_ON_THE_FORM: Readonly<Record<string, readonly string[]>> = { interest: ['TEA'] }

/** The query of the caller's own answers. */
export const ANSWERS_QUERY = ['qb', 'audience', 'answers'] as const

/** What the taker told for matching (Q47), as the profile edits it: the options by criterion, and the birth year. */
export interface DetailsValues {
  options: Record<string, string[]>
  birthYear: string
}

/** The values of the stored answers. */
export function detailsOf(answers: readonly Answer[]): DetailsValues {
  const number = answers.find((answer) => answer.key === 'age')?.number
  return {
    options: Object.fromEntries(answers.filter((answer) => answer.options).map((answer) => [answer.key, answer.options!])),
    birthYear: number == null ? '' : String(number),
  }
}

/** The answers to save (`QB_PROFILE_ATTRIBUTES_SAVE` takes all of them each time): what is told, nothing else. */
export function toAnswers(values: DetailsValues): Answer[] {
  return ANSWERED_CRITERIA.flatMap((criterion): Answer[] => {
    if (criterion.kind === 'RANGE') {
      const number = Number(values.birthYear.trim())
      return values.birthYear.trim() === '' || !Number.isInteger(number) ? [] : [{ key: criterion.key, number }]
    }
    const options = values.options[criterion.key] ?? []
    return options.length === 0 ? [] : [{ key: criterion.key, options }]
  })
}

/** Whether two sets of values tell the same. */
export function sameDetails(a: DetailsValues, b: DetailsValues): boolean {
  return JSON.stringify(toAnswers(a)) === JSON.stringify(toAnswers(b))
}

/**
 * What a taker tells of themself for matching (Q47; board ㉗ under the line): every criterion optional, said first.
 * Gender, occupation and interests are pills (one, one, any); the year of birth stays a year typed in (the requester's
 * decision 13, 2026-12-03: an age is computed from it), after gender. Saved with the profile's "Save" (`ProfileForm`).
 */
export function DetailsFields({ values, onChange, disabled = false }: {
  values: DetailsValues
  onChange: (values: DetailsValues) => void
  disabled?: boolean
}) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const id = useId()
  const choose = (criterion: Criterion, option: string) => {
    const chosen = values.options[criterion.key] ?? []
    const on = chosen.includes(option)
    const next = criterion.multiple
      ? criterion.options.filter((each) => (each === option ? !on : chosen.includes(each)))
      : on ? [] : [option]
    onChange({ ...values, options: { ...values.options, [criterion.key]: next } })
  }
  return (
    <div className="flex flex-col" data-testid="profile-details">
      <p className="text-muted-foreground pt-3.5 text-sm leading-relaxed" data-testid="details-hint">
        {t('set.profile.optional')}
      </p>
      {ANSWERED_CRITERIA.map((criterion) => {
        const title = t(`set.profile.${criterion.key === 'age' ? 'birthYear' : criterion.key}`)
        if (criterion.kind === 'RANGE') {
          return (
            <div key={criterion.key} className="flex flex-col gap-2.5 pt-3.5 pb-1">
              <Label htmlFor={`${id}-${criterion.key}`} className="text-[15px] font-bold">{title}</Label>
              <Input id={`${id}-${criterion.key}`} inputMode="numeric" maxLength={4} value={values.birthYear}
                placeholder={t('set.profile.birthYearPlaceholder')} autoComplete="bday-year" disabled={disabled}
                className="h-11 w-40" data-testid={`details-${criterion.key}`}
                onChange={(event) => onChange({ ...values, birthYear: event.target.value.replace(/\D/g, '') })} />
            </div>
          )
        }
        const chosen = values.options[criterion.key] ?? []
        return (
          <fieldset key={criterion.key} className="flex flex-col gap-2.5 pt-3.5 pb-1" data-testid={`details-${criterion.key}`}>
            {/* Floated, as the board draws it: a legend in the fieldset's border would ignore its top padding and touch
                the group above. */}
            <legend className="float-left w-full text-[15px] font-bold">{title}</legend>
            <div className="flex flex-wrap gap-2">
              {criterion.options.filter((option) => !NOT_ON_THE_FORM[criterion.key]?.includes(option)
                || chosen.includes(option)).map((option) => (
                <Chip key={option} on={chosen.includes(option)} disabled={disabled} onClick={() => choose(criterion, option)}
                  data-testid={`details-${criterion.key}-${option}`}>
                  {tQb(`audience.${criterion.key}Options.${option}`)}
                </Chip>
              ))}
            </div>
          </fieldset>
        )
      })}
    </div>
  )
}
