import { i18n } from '@jabiz/client'
import {
  Alert,
  AlertDescription,
  Button,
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
  PageState,
  RadioGroup,
  RadioGroupItem,
  notify,
} from '@jabiz/ui'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Download, MoreHorizontal, Plus, Trash2 } from 'lucide-react'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { EmptyState } from '../EmptyState'
import { contentLanguageOf, type ContentLanguage } from '../qb/api'
import { QB } from '../qb/messages'
import { fieldProblem, generalProblem, problemText } from '../qb/problems'
import { Link, navigate } from '../qb/router'
import { deleteQuiz, readDraft, readQuizChanges, readQuizCounts, saveQuiz, searchQuizzes,
  type QuizChanges, type QuizKind, type QuizRow } from './api'
import { CopyQuizDialog } from './CopyQuizDialog'
import { passedLine, hasUnsavedChanges, rowAction, sizeLine, stateLine, usedLine } from './library'
import { Thumbnail } from './ContentImage'
import { LIMITS } from './limits'
import { publishFromQuizPath, quizPath, QUIZZES_QUERY } from './paths'
import { PUBLICATIONS_PATH } from '../publishing/paths'
import { QuizLanguageField } from './QuizLanguageField'
import { ImportQuizButton, useQuizExport } from './QuizTransfer'
import { FilterChips, Row, RowList, RowMain, RowPager, RowsLoading } from '../rows/RowList'
import '../rows/messages'
import { CoverBlank } from '../qb/view/CoverBlank'
import { AreaPageHeader } from '../shell/AreaPageHeader'

/** Waits until typing paused before searching. */
function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

/**
 * Starts a quiz with only its title (a draft may be incomplete, M-22) and its kind, a scored quiz or a survey (Q12:
 * chosen now, never changed), and opens it.
 */
function NewQuizDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<QuizKind>('QUIZ')
  // Q59a: in the console's language unless the sponsor picks another.
  const [language, setLanguage] = useState<ContentLanguage>(() => contentLanguageOf(i18n.language))
  const create = useMutation({
    mutationFn: () => saveQuiz({ title: title.trim(), intro: null, cover: null, timeLimitSec: null, kind, language }),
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
        setTitle('')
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
          <QuizLanguageField value={language} onChange={setLanguage} testId="new-quiz-language" />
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

const PAGE_SIZE = 20

type QuizFilter = 'all' | 'changed' | 'unpublished'

/**
 * A quiz as one row (Q119a; Q119o, board S8): its cover; its title (the link to its editor) with the version in use
 * and what the draft changed since, in words; its size; which publications use it (a link to them); how many
 * passed (「N 人合格」); "用它发布" (a new publication of it) or, without a version, "接着写"; and "···" with copy, export, delete.
 */
function QuizRowItem({ quiz, changes }: { quiz: QuizRow; changes: QuizChanges | undefined }) {
  const { t, i18n: { language } } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const [copying, setCopying] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const exporting = useQuizExport(quiz.quizId)
  const changed = hasUnsavedChanges(quiz)
  const action = rowAction(quiz)
  const remove = async () => {
    try {
      // The list does not carry the draft's revision: the delete is of the draft as it is now.
      const draft = await readDraft(quiz.quizId)
      if (draft) await deleteQuiz(quiz.quizId, draft.quiz.revision)
      notify.success(t('editor.deleted'))
    } catch (error) {
      notify.error(problemText(error))
    } finally {
      await queryClient.invalidateQueries({ queryKey: QUIZZES_QUERY })
    }
  }
  return (
    <Row testId="quiz-row" data={{ quiz: quiz.quizId }}>
      <span className="h-[54px] w-24 shrink-0 overflow-hidden rounded-[10px]" data-testid="row-cover">
        {quiz.cover
          ? <Thumbnail fileId={quiz.cover} width={192} className="size-full" />
          : <CoverBlank className="size-full" />}
      </span>
      <RowMain
        title={(
          <Link to={quizPath(quiz.quizId)} data-testid="quiz-link"
            className="underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:underline">
            {quiz.title}
          </Link>
        )}
        sub={(
          <span data-testid="quiz-state" data-changed={changed ? 'true' : undefined}
            className={changed || quiz.latestVersionNo === 0 ? 'text-warning' : undefined}>
            {stateLine(t, quiz, changes)}
          </span>
        )} />
      <span className="flex-[0_0_8rem] text-sm" data-testid="quiz-size">{sizeLine(t, quiz)}</span>
      <span className="relative z-10 flex-[0_0_14rem] text-sm" data-testid="quiz-used">
        {quiz.publications.length === 0 ? usedLine(t, quiz.publications, language)
          : <Link to={PUBLICATIONS_PATH} className="underline-offset-4 hover:underline">
            {usedLine(t, quiz.publications, language)}
          </Link>}
      </span>
      <span className="text-muted-foreground flex-[0_0_7rem] text-sm md:text-end" data-testid="quiz-answered">
        {passedLine(t, quiz)}
      </span>
      <span className="relative z-10 ms-auto flex items-center gap-1">
        {/* One width for 用它发布 and 接着写, so every row's columns line up (S8): as wide as the longer of the two in
            this language (P22: "Publish with it" did not fit the fixed 6rem); the other label only takes up its room. */}
        <Button asChild variant="outline" size="sm" className="min-w-24 rounded-full">
          <Link to={action === 'publish' ? publishFromQuizPath(quiz.quizId) : quizPath(quiz.quizId)}
            data-testid={action === 'publish' ? 'quiz-publish' : 'quiz-continue'}>
            <span className="grid justify-items-center">
              <span className="col-start-1 row-start-1">{t(`rows.quizzes.${action}`)}</span>
              <span aria-hidden className="invisible col-start-1 row-start-1" data-testid="quiz-action-room">
                {t(`rows.quizzes.${action === 'publish' ? 'continue' : 'publish'}`)}
              </span>
            </span>
          </Link>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" className="size-[38px] rounded-full"
              aria-label={t('rows.quizzes.more', { title: quiz.title })}
              disabled={exporting.progress !== null} aria-busy={exporting.progress !== null || undefined}
              data-testid="quiz-more">
              <MoreHorizontal aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setCopying(true)} data-testid="quiz-copy">
              <Copy aria-hidden />
              {t('rows.quizzes.copy')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={exporting.start} data-testid="quiz-export">
              <Download aria-hidden />
              {t('rows.quizzes.export')}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)} data-testid="quiz-delete">
              <Trash2 aria-hidden />
              {t('rows.quizzes.delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </span>
      {exporting.dialog}
      {copying && <CopyQuizDialog quizId={quiz.quizId} title={quiz.title} open onOpenChange={setCopying} />}
      <ConfirmDialog destructive title={t('editor.deleteTitle')} description={t('editor.deleteText')}
        confirmLabel={t('editor.delete')} cancelLabel={t('common.cancel')} onConfirm={remove}
        open={deleting} onOpenChange={setDeleting} />
    </Row>
  )
}

/**
 * The sponsor's quizzes (M-20; Q119a, docs/quizbuks/plans/Q119-sponsor-pages.md S8): one row each, the last changed
 * first, a page at a time; chips for the drafts that changed since their version and those never published, and the
 * search by title, topic or word (`qb.sponsor.quizzes`). "New quiz" starts a draft.
 */
export function QuizListPage({ adding = false }: { adding?: boolean } = {}) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const id = useId()
  const [search, setSearch] = useState('')
  const q = useDebounced(search, 300)
  const [filter, setFilter] = useState<QuizFilter>('all')
  const [pageIndex, setPageIndex] = useState(0)
  // The global "+ New" opens the dialog (`?new=1`, F-F3).
  const [creating, setCreating] = useState(adding)

  const quizzes = useQuery({
    queryKey: [...QUIZZES_QUERY, 'list', q, filter, pageIndex],
    queryFn: () => searchQuizzes({
      q,
      changed: filter === 'changed' ? true : undefined,
      published: filter === 'unpublished' ? false : undefined,
      offset: pageIndex * PAGE_SIZE,
      limit: PAGE_SIZE,
      sorts: [{ field: 'editedAt', asc: false }],
    }),
    placeholderData: keepPreviousData,
  })

  const rows = quizzes.data?.items ?? []
  // Q119o (S8): the chips' counts, and what each shown draft changed since its version (only those with changes).
  const counts = useQuery({ queryKey: [...QUIZZES_QUERY, 'counts'], queryFn: readQuizCounts })
  const changedIds = rows.filter(hasUnsavedChanges).map((quiz) => quiz.quizId)
  const changes = useQuery({
    queryKey: [...QUIZZES_QUERY, 'changes', changedIds],
    queryFn: () => readQuizChanges(changedIds),
    enabled: changedIds.length > 0,
  })
  const label = t('quizzes.table')
  const chips = (['all', 'changed', 'unpublished'] as const).map((key) => {
    // "全部" carries no number on the board; the others keep the number's place while it is read (2026-12-20).
    if (key === 'all') return { key, label: t(`rows.quizzes.${key}`) }
    return { key, label: t(`rows.quizzes.${key}`), count: counts.data?.[key] ?? null, pending: counts.isPending }
  })

  // S8e: no quiz at all (not merely none matching): the card's one green button starts one, so the head keeps only
  // 导入, and the chips and the search are not shown.
  const none = quizzes.data !== undefined && rows.length === 0 && search === '' && q === '' && filter === 'all'
  const clear = () => {
    setSearch('')
    setFilter('all')
    setPageIndex(0)
  }

  // S8: 导入, then 新建知识问答, both at the right of the head, on a phone too (no floating button).
  return (
    <section className="flex flex-col gap-4" data-testid="quiz-list">
      <AreaPageHeader title={t('quizzes.title')} description={t('quizzes.intro')}
        actions={(
          <>
            <ImportQuizButton />
            {!none && (
              <Button className="h-11 px-5" data-testid="new-quiz" onClick={() => setCreating(true)}>
                <Plus aria-hidden />
                {t('quizzes.new')}
              </Button>
            )}
          </>
        )} />
      {!none && <div className="flex flex-wrap items-end justify-between gap-4">
        <FilterChips chips={chips} value={filter} testId="quiz-filter" onChange={(next) => {
          setFilter(next)
          setPageIndex(0)
        }} />
        <form role="search" className="flex w-full max-w-xs flex-col gap-2" onSubmit={(event) => event.preventDefault()}>
          <Label htmlFor={`${id}-search`} className="sr-only">{t('quizzes.searchLabel')}</Label>
          <Input id={`${id}-search`} type="search" value={search} maxLength={LIMITS.title} autoComplete="off"
            className="px-4" placeholder={t('quizzes.search')} data-testid="quiz-search" onChange={(event) => {
              setSearch(event.target.value)
              // A new search starts on the first page.
              setPageIndex(0)
            }} />
        </form>
      </div>}
      {quizzes.isError
        ? <PageState kind="error" description={tQb('failed')}
          action={<Button variant="outline" onClick={() => void quizzes.refetch()}>{tQb('retry')}</Button>} />
        : quizzes.isPending ? <RowsLoading label={label} />
          : rows.length === 0
            ? none
              ? <EmptyState testId="quizzes-empty" title={t('quizzes.emptyTitle')} description={t('quizzes.emptyText')}
                action={{ label: t('quizzes.new'), onClick: () => setCreating(true), testId: 'quizzes-empty-new' }} />
              : <EmptyState testId="quizzes-no-match" title={t('quizzes.noMatch')}
                action={{ label: t('quizzes.clearFilters'), onClick: clear, testId: 'quizzes-clear-filters', quiet: true }} />
            : (
              <>
                <RowList label={label} testId="quiz-rows" className={quizzes.isPlaceholderData ? 'opacity-60' : undefined}>
                  {rows.map((quiz) => <QuizRowItem key={quiz.quizId} quiz={quiz} changes={changes.data?.get(quiz.quizId)} />)}
                </RowList>
                <RowPager pageIndex={pageIndex} pageSize={PAGE_SIZE} total={quizzes.data?.total} onPage={setPageIndex} />
              </>
            )}
      <NewQuizDialog open={creating} onOpenChange={setCreating} />
    </section>
  )
}
