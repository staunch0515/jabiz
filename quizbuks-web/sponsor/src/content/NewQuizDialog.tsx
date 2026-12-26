import { i18n } from '@jabiz/client'
import { Alert, AlertDescription, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader,
  DialogTitle, Input, Label, RadioGroup, RadioGroupItem } from '@jabiz/ui'
import { useMutation } from '@tanstack/react-query'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { contentLanguageOf, type ContentLanguage } from '../qb/api'
import { fieldProblem, generalProblem } from '../qb/problems'
import { navigate } from '../qb/router'
import { saveQuiz, type QuizKind } from './api'
import { LIMITS } from './limits'
import { quizPath } from './paths'
import { QuizLanguageField } from './QuizLanguageField'

/**
 * Starts a quiz with only its title (a draft may be incomplete, M-22) and its kind, a scored quiz or a survey (Q12:
 * chosen now, never changed), and opens it.
 */
export function NewQuizDialog({ open, onOpenChange, from }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /**
   * Q127 (board V4q): opened from a video publication's 「给这条视频加上题目」 — the title starts as the video's, one
   * line says what the draft carries along, and the draft is made by `create` (which carries the video and its three
   * languages; the content language is then the publication's, so it is not asked).
   */
  from?: { title: string; note: string; create: (title: string, kind: QuizKind) => Promise<{ quizId: string }> }
}) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const [title, setTitle] = useState(from?.title ?? '')
  const [kind, setKind] = useState<QuizKind>('QUIZ')
  // Q59a: in the console's language unless the sponsor picks another.
  const [language, setLanguage] = useState<ContentLanguage>(() => contentLanguageOf(i18n.language))
  const create = useMutation({
    mutationFn: (): Promise<{ quizId: string }> => (from ? from.create(title.trim(), kind)
      : saveQuiz({ title: title.trim(), intro: null, cover: null, timeLimitSec: null, kind, language })),
    onSuccess: (output) => {
      onOpenChange(false)
      navigate(quizPath(output.quizId))
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    create.mutate()
  }
  const problem = fieldProblem(create.error, 'title')
  const general = generalProblem(create.error, ['title'])
  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (!next) {
        setTitle(from?.title ?? '')
        setKind('QUIZ')
        setLanguage(contentLanguageOf(i18n.language))
        create.reset()
      }
      onOpenChange(next)
    }}>
      <DialogContent data-testid="new-quiz-dialog">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t('quizzes.new')}</DialogTitle>
            <DialogDescription>{t('quizzes.newHint')}</DialogDescription>
            {from && <p className="text-sm font-bold" data-testid="new-quiz-carries">{from.note}</p>}
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-title`}>{t('editor.quizTitle')}</Label>
            <Input id={`${id}-title`} value={title} required maxLength={LIMITS.title} autoComplete="off"
              aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${id}-title-error` : undefined}
              data-testid="new-quiz-title" onChange={(event) => setTitle(event.target.value)} />
            {problem && <p id={`${id}-title-error`} className="text-destructive text-sm">{problem}</p>}
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">{t('quizzes.kind')}</legend>
            <RadioGroup value={kind} onValueChange={(next) => setKind(next as QuizKind)} data-testid="new-quiz-kind">
              {(['QUIZ', 'SURVEY'] as const).map((value) => (
                <div key={value} className="flex items-start gap-2">
                  <RadioGroupItem id={`${id}-${value}`} value={value} aria-describedby={`${id}-${value}-hint`}
                    data-testid={`new-quiz-kind-${value}`} />
                  <span className="flex flex-col gap-0.5">
                    <Label htmlFor={`${id}-${value}`}>{t(`quizzes.kinds.${value}`)}</Label>
                    <span id={`${id}-${value}-hint`} className="text-muted-foreground text-xs">
                      {t(`quizzes.kindHints.${value}`)}
                    </span>
                  </span>
                </div>
              ))}
            </RadioGroup>
          </fieldset>
          {!from && <QuizLanguageField value={language} onChange={setLanguage} testId="new-quiz-language" />}
          {general && (
            <Alert variant="destructive"><AlertDescription>{general}</AlertDescription></Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={create.isPending} aria-busy={create.isPending || undefined}
              data-testid="new-quiz-create">
              {t('quizzes.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
