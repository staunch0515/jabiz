import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  notify,
} from '@jabiz/ui'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { Phrases } from '../../qb/phrases/Phrases'
import { deleteQuestion, deleteQuestions, readDraft, readGroupDraws, readQuestionGroups, UNGROUPED } from '../api'
import { formProblem, ProblemList, useEditing } from '../editing'
import { draftQuery, groupsQuery, QUIZZES_QUERY } from '../paths'
import './messages'

/** A question to delete, with the group it is in (null: none), when known. */
export interface Doomed {
  questionId: string
  groupId?: string | null
}

/**
 * QB4b: "删除 37 题？" — what goes (from the draft, for good), that the saved version and its publications stay, and,
 * for each group losing questions that a running publication draws from, how many remain and whether that is enough.
 */
export function DeleteDialog({ questionIds, rows, one, where, onClose, onDeleted }: {
  questionIds: string[]
  /** The questions with their groups, for what remains of each group. */
  rows?: Doomed[]
  /** One question from the panel: its number. */
  one?: number
  /** Whose questions: "「制茶工艺」组中难度为「难」" or "选中". */
  where?: string
  onClose: () => void
  onDeleted: (count: number) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const editing = useEditing()
  const draft = useQuery({ queryKey: draftQuery(editing.quizId), queryFn: () => readDraft(editing.quizId) })
  const groups = useQuery({ queryKey: groupsQuery(editing.quizId), queryFn: () => readQuestionGroups(editing.quizId) })
  const draws = useQuery({ queryKey: [...QUIZZES_QUERY, 'group-draws', editing.quizId],
    queryFn: () => readGroupDraws(editing.quizId) })
  const count = questionIds.length
  const remove = useMutation({
    mutationFn: () => count === 1 ? deleteQuestion(editing.quizId, questionIds[0], editing.revision())
      : deleteQuestions(editing.quizId, questionIds, editing.revision()),
    onSuccess: async (output) => {
      notify.success(t('bankPage.batch.deleted', { count }))
      await editing.edited(output)
      onDeleted(count)
    },
    onError: editing.failed,
  })
  const versionNo = draft.data?.quiz.latestVersionNo ?? 0
  // Per group losing questions: how many remain, and the running publications drawing from it.
  const removed = new Map<string, number>()
  for (const row of rows ?? []) {
    const key = row.groupId ?? UNGROUPED
    removed.set(key, (removed.get(key) ?? 0) + 1)
  }
  const lines = [...removed].flatMap(([groupId, gone]) => {
    const group = groups.data?.groups.find((g) => g.groupId === groupId)
    if (!group) return []
    const left = Math.max(0, group.questionCount - gone)
    const drawn = (draws.data ?? []).filter((d) => d.groupId === groupId)
    if (drawn.length === 0 && removed.size > 1) return []
    return [
      t('bankPage.deleteDialog.groupLeft', { group: group.name, count: left }),
      ...drawn.map((d) => d.count <= left ? t('bankPage.deleteDialog.drawOk', { name: d.name, count: d.count })
        : t('bankPage.deleteDialog.drawShort', { name: d.name, count: d.count })),
    ]
  })
  return (
    <Dialog open onOpenChange={(open) => !open && !remove.isPending && onClose()}>
      <DialogContent data-testid="bank-delete-dialog" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="text-[22px] font-extrabold"><Phrases>{one !== undefined ? t('bankPage.deleteDialog.one', { no: one })
            : t('bankPage.deleteDialog.title', { count })}</Phrases></DialogTitle>
          <DialogDescription className="text-foreground text-[15px] leading-relaxed">
            {t('bankPage.deleteDialog.what', { count, where: where ?? t('bankPage.deleteDialog.whereChosen') })}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 text-[15px] leading-relaxed">
          <p>{versionNo > 0
            ? t('bankPage.deleteDialog.versionedNone', { no: versionNo, next: versionNo + 1 })
            : t('bankPage.deleteDialog.unversioned')}</p>
          {lines.length > 0 && <p data-testid="bank-delete-groups"
            className="bg-qb-desk-warn text-qb-desk-warn-foreground rounded-xl px-3 py-2.5">{lines.join(' ')}</p>}
        </div>
        <ProblemList problems={formProblem(remove.error, [])} />
        <DialogFooter>
          <Button variant="outline" disabled={remove.isPending} onClick={onClose}>
            {t('bankPage.deleteDialog.cancel')}</Button>
          <Button className="bg-qb-desk-warn-foreground text-qb-desk-warn hover:bg-qb-desk-warn-foreground/90" disabled={remove.isPending || editing.stale} aria-busy={remove.isPending || undefined}
            data-testid="bank-delete-confirm" onClick={() => remove.mutate()}>
            {one !== undefined ? t('bankPage.deleteDialog.oneConfirm') : t('bankPage.deleteDialog.confirm', { count })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
