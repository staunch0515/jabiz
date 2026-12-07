import { Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@jabiz/ui'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { CONTENT_LANGUAGES, type ContentLanguage } from '../qb/api'
import { QB } from '../qb/messages'

/** The language a quiz is written in (Q59a): takers see the quizzes of the languages they choose. */
export function QuizLanguageField({ value, onChange, testId, locked = false, inline = false }: {
  value: ContentLanguage
  onChange: (language: ContentLanguage) => void
  testId: string
  /** Q73a (D-Q73-6): the base language stays while the quiz has other languages. */
  locked?: boolean
  /** S-2 (the editor's languages row): the name and the select on one line, the hint only when it is locked. */
  inline?: boolean
}) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const id = useId()
  const hint = !inline || locked
  return (
    <div className={inline ? 'flex flex-wrap items-center gap-x-3 gap-y-1' : 'flex flex-col gap-2'}>
      <Label htmlFor={id}>{t('editor.language')}</Label>
      <Select value={value} disabled={locked} onValueChange={(next) => onChange(next as ContentLanguage)}>
        <SelectTrigger id={id} className="w-48" aria-describedby={hint ? `${id}-hint` : undefined} data-testid={testId}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {CONTENT_LANGUAGES.map((language) => (
            <SelectItem key={language} value={language}>{tQb(`languages.${language}`)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint && (
        <p id={`${id}-hint`} className={inline ? 'text-muted-foreground basis-full text-xs' : 'text-muted-foreground text-xs'}>
          {locked ? t('translations.baseLocked') : t('editor.languageHint')}
        </p>
      )}
    </div>
  )
}
