import {
  Button,
  cn,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Label,
  Skeleton,
} from '@jabiz/ui'
import { useMutation } from '@tanstack/react-query'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { Phrases } from '../../qb/phrases/Phrases'
import { fieldProblem } from '../../qb/problems'
import {
  createQuestionGroup,
  deleteQuestionGroup,
  renameQuestionGroup,
  reorderQuestionGroups,
  UNGROUPED,
  type QuestionGroup,
} from '../api'
import { formProblem, ProblemList, useEditing } from '../editing'
import { droppedGroup, movedGroup } from './model'
import './messages'

/** QB0 rule 4's name length (`ContentLimits.GROUP_NAME_LENGTH`). */
export const GROUP_NAME_LENGTH = 40

const ROW = 'flex h-[52px] items-center gap-2 border-t pr-2.5 pl-3 text-[15px]'

/**
 * QB2's left column: "分组 5" and "＋ 新建分组", then 全部, each group with its count (⋮⋮ dragged to reorder, "···" to
 * rename, move up or down, or delete it, its questions becoming ungrouped), and 未分组. A group pressed narrows the list.
 */
export function GroupsPanel({ groups, ungrouped, total, selected, onSelect, max }: {
  /** The groups in their order; undefined while read. */
  groups: QuestionGroup[] | undefined
  ungrouped: number
  total: number
  /** The group shown (`UNGROUPED`), or null for all. */
  selected: string | null
  onSelect: (group: string | null) => void
  /** The most groups (0: not known). */
  max: number
}) {
  const { t } = useTranslation(SPONSOR)
  const editing = useEditing()
  const id = useId()
  const [naming, setNaming] = useState<{ group: QuestionGroup | null } | null>(null)
  const [deleting, setDeleting] = useState<QuestionGroup | null>(null)
  const [dragged, setDragged] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const ids = (groups ?? []).map((g) => g.groupId)

  const reorder = useMutation({
    mutationFn: (order: string[]) => reorderQuestionGroups(editing.quizId, order, editing.revision()),
    onSuccess: async (output, order) => {
      setAnnouncement(t('bankPage.groups.moved', { n: order.indexOf(dragged ?? '') + 1 }))
      await editing.edited(output)
    },
    onError: editing.failed,
  })
  const remove = useMutation({
    mutationFn: (group: QuestionGroup) => deleteQuestionGroup(editing.quizId, group.groupId, editing.revision()),
    onSuccess: async (output, group) => {
      if (selected === group.groupId) onSelect(null)
      await editing.edited(output)
    },
    onError: editing.failed,
  })
  const move = (groupId: string, order: string[]) => {
    if (order.join() === ids.join()) return
    setDragged(groupId)
    reorder.mutate(order)
  }
  const full = max > 0 && ids.length >= max

  /** A row; its count null while the groups are read (its place kept, grey). */
  const row = (key: string, name: string, count: number | null, group?: QuestionGroup) => {
    const current = selected === (key === 'all' ? null : key)
    return (
      <li key={key} className={cn(ROW, current && 'bg-muted shadow-[inset_3px_0_0_var(--foreground)]',
        group && dragged === group.groupId && reorder.isPending && 'opacity-60')}
        draggable={group !== undefined && !editing.stale}
        onDragStart={group ? (event) => {
          event.dataTransfer.effectAllowed = 'move'
          setDragged(group.groupId)
        } : undefined}
        onDragOver={group ? (event) => event.preventDefault() : undefined}
        onDrop={group ? (event) => {
          event.preventDefault()
          if (dragged && dragged !== group.groupId) move(dragged, droppedGroup(ids, dragged, group.groupId))
        } : undefined}
        data-testid={`bank-group-${key}`} data-current={current || undefined}>
        <span aria-hidden className={cn('w-3.5 flex-none text-[13px]', group && 'text-muted-foreground cursor-grab')}>
          {group ? '⋮⋮' : ''}</span>
        <button type="button" aria-current={current ? 'true' : undefined} onClick={() => onSelect(key === 'all' ? null : key)}
          className={cn('flex h-full min-w-0 flex-1 items-center gap-2 text-left outline-none',
            'focus-visible:ring-ring rounded focus-visible:ring-2')}>
          <span className={cn('min-w-0 flex-1 truncate', current ? 'font-extrabold' : 'font-medium')}>{name}</span>
          {count === null ? (
            <span aria-hidden className="relative flex-none text-sm" data-testid="bank-group-count-placeholder">
              <span className="invisible">00</span>
              <Skeleton className="absolute inset-x-0 top-1/2 h-3.5 -translate-y-1/2" />
            </span>
          ) : <span className="text-muted-foreground flex-none text-sm">{count.toLocaleString()}</span>}
        </button>
        {group ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-7 flex-none rounded-full"
                aria-label={t('bankPage.groups.more', { name: group.name })} data-testid={`bank-group-menu-${group.groupId}`}
                disabled={editing.stale}>
                <span aria-hidden>···</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem data-testid="bank-group-rename" onSelect={() => setNaming({ group })}>
                {t('bankPage.groups.rename')}</DropdownMenuItem>
              <DropdownMenuItem data-testid="bank-group-up" disabled={ids[0] === group.groupId}
                onSelect={() => move(group.groupId, movedGroup(ids, group.groupId, -1))}>
                {t('bankPage.groups.up')}</DropdownMenuItem>
              <DropdownMenuItem data-testid="bank-group-down" disabled={ids.at(-1) === group.groupId}
                onSelect={() => move(group.groupId, movedGroup(ids, group.groupId, 1))}>
                {t('bankPage.groups.down')}</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" data-testid="bank-group-delete" onSelect={() => setDeleting(group)}>
                {t('bankPage.groups.delete')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : <span className="w-7 flex-none" />}
      </li>
    )
  }

  return (
    <nav aria-labelledby={`${id}-h`} data-testid="bank-groups"
      className="bg-card w-[260px] flex-none self-start overflow-hidden rounded-2xl border">
      <div className="bg-muted/30 flex h-[52px] items-center gap-2 border-b pr-2.5 pl-4">
        <h2 id={`${id}-h`} className="flex-1 text-base font-extrabold" data-testid="bank-groups-heading">
          {t('bankPage.groups.heading')}{' '}
          <span className="text-muted-foreground font-semibold">{groups ? groups.length.toLocaleString() : ''}</span>
        </h2>
        <Button variant="outline" size="sm" className="h-[34px] rounded-full" data-testid="bank-group-new"
          disabled={!groups || full || editing.stale} title={full ? t('bankPage.groups.full', { max }) : undefined}
          onClick={() => setNaming({ group: null })}>
          {t('bankPage.groups.new')}
        </Button>
      </div>
      {/* While read: the same list, 全部 and 未分组 as they will be, their counts grey (most quizzes have no group). */}
      <ul className="-mt-px" aria-busy={groups === undefined || undefined}>
        {row('all', t('bankPage.groups.all'), groups ? total : null)}
        {(groups ?? []).map((g) => row(g.groupId, g.name, g.questionCount, g))}
        {row(UNGROUPED, t('bankPage.groups.ungrouped'), groups ? ungrouped : null)}
      </ul>
      <p role="status" className="sr-only">{announcement}</p>
      {!!(reorder.error || remove.error) && <div className="p-3">
        <ProblemList problems={formProblem(reorder.error ?? remove.error, [])} /></div>}
      {naming && <NameDialog group={naming.group} onClose={() => setNaming(null)}
        onCreated={(groupId) => onSelect(groupId)} />}
      <ConfirmDialog destructive open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}
        title={deleting ? t('bankPage.groups.deleteTitle', { name: deleting.name }) : ''}
        description={deleting ? t('bankPage.groups.deleteText', { count: deleting.questionCount }) : ''}
        confirmLabel={t('bankPage.groups.deleteConfirm')} cancelLabel={t('bankPage.deleteDialog.cancel')}
        onConfirm={async () => {
          if (deleting) await remove.mutateAsync(deleting).catch(() => undefined)
          setDeleting(null)
        }} />
    </nav>
  )
}

/** "新建分组" or "改名": one name, not translated, Takers never see it. */
function NameDialog({ group, onClose, onCreated }: { group: QuestionGroup | null; onClose: () => void
  onCreated: (groupId: string) => void }) {
  const { t } = useTranslation(SPONSOR)
  const editing = useEditing()
  const id = useId()
  const [name, setName] = useState(group?.name ?? '')
  const save = useMutation({
    mutationFn: () => group
      ? renameQuestionGroup(editing.quizId, group.groupId, name.trim(), editing.revision())
      : createQuestionGroup(editing.quizId, name.trim(), editing.revision()),
    onSuccess: async (output) => {
      await editing.edited(output)
      if (!group && output.itemId) onCreated(output.itemId)
      onClose()
    },
    onError: editing.failed,
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }
  const problem = fieldProblem(save.error, 'name')
  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent data-testid="bank-group-dialog">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle><Phrases>{group ? t('bankPage.groups.renameTitle', { name: group.name })
              : t('bankPage.groups.newTitle')}</Phrases></DialogTitle>
            <DialogDescription>{t('bankPage.groups.nameHint')}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-name`}>{t('bankPage.groups.name')}</Label>
            <Input id={`${id}-name`} value={name} maxLength={GROUP_NAME_LENGTH} autoFocus autoComplete="off"
              aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${id}-error` : undefined}
              data-testid="bank-group-name" onChange={(event) => setName(event.target.value)} />
            {problem && <p id={`${id}-error`} className="text-destructive text-sm">{problem}</p>}
          </div>
          <ProblemList problems={formProblem(save.error, ['name'])} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>
              {t('bankPage.deleteDialog.cancel')}</Button>
            <Button type="submit" disabled={save.isPending || name.trim() === '' || editing.stale}
              data-testid="bank-group-save">
              {group ? t('bankPage.groups.save') : t('bankPage.groups.create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
