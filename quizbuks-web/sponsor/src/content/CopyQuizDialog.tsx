import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  notify,
} from '@jabiz/ui'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { fieldProblem } from '../qb/problems'
import { navigate } from '../qb/router'
import { cloneQuiz } from './api'
import { formProblem, ProblemList } from './editing'
import { LIMITS } from './limits'
import { quizPath, QUIZZES_QUERY } from './paths'

/**
 * A copy of the draft as a new quiz (M-28), under a title of the sponsor's choice; from the library's "···" (Q119o, S8).
 */
export function CopyQuizDialog({ quizId, title: quizTitle, open, onOpenChange }: {
  quizId: string
  title: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const id = useId()
  const [title, setTitle] = useState(() => t('editor.copyOf', { title: quizTitle }).slice(0, LIMITS.title))
  const copy = useMutation({
    mutationFn: () => cloneQuiz(quizId, null, title.trim()),
    onSuccess: async (output) => {
      onOpenChange(false)
      notify.success(t('editor.copied'))
      await queryClient.invalidateQueries({ queryKey: QUIZZES_QUERY })
      navigate(quizPath(output.quizId))
    },
  })
  const problem = fieldProblem(copy.error, 'title')
  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (!copy.isPending) onOpenChange(next)
    }}>
      <DialogContent data-testid="copy-dialog">
        <form noValidate className="flex flex-col gap-4" onSubmit={(event: FormEvent) => {
          event.preventDefault()
          copy.mutate()
        }}>
          <DialogHeader>
            <DialogTitle>{t('editor.copyTitle')}</DialogTitle>
            <DialogDescription>{t('editor.copyHint')}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-title`}>{t('editor.quizTitle')}</Label>
            <Input id={`${id}-title`} value={title} maxLength={LIMITS.title} autoComplete="off"
              aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${id}-error` : undefined}
              data-testid="copy-title" onChange={(event) => setTitle(event.target.value)} />
            {problem && <p id={`${id}-error`} className="text-destructive text-sm">{problem}</p>}
          </div>
          <ProblemList problems={formProblem(copy.error, ['title'])} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={copy.isPending} onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={copy.isPending} aria-busy={copy.isPending || undefined}
              data-testid="copy-confirm">
              {t('editor.copy')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
