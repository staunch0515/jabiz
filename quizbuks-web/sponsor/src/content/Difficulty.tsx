import {
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@jabiz/ui'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { DIFFICULTIES, type Difficulty } from './api'

export { type Difficulty } from './api'

/** The value the selects use for "no difficulty" (a select item cannot have an empty value). */
const NONE = 'NONE'

/** F-S7: a question's difficulty, chosen in the question open in place (none, easy, medium, hard). */
export function DifficultyField({ value, onChange }: { value: Difficulty | null; onChange: (value: Difficulty | null) => void }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${id}-difficulty`}>{t('difficulty.label')}</Label>
      <Select value={value ?? NONE} onValueChange={(next) => onChange(next === NONE ? null : next as Difficulty)}>
        <SelectTrigger id={`${id}-difficulty`} className="w-48" aria-describedby={`${id}-difficulty-hint`}
          data-testid="question-difficulty">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{t('difficulty.none')}</SelectItem>
          {DIFFICULTIES.map((level) => <SelectItem key={level} value={level}>{t(`difficulty.levels.${level}`)}</SelectItem>)}
        </SelectContent>
      </Select>
      <p id={`${id}-difficulty-hint`} className="text-muted-foreground text-sm">{t('difficulty.hint')}</p>
    </div>
  )
}
