import { i18n } from '@jabiz/client'
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  PageState,
  RadioGroup,
  RadioGroupItem,
} from '@jabiz/ui'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { EmptyState } from '../EmptyState'
import { contentLanguageOf, type ContentLanguage } from '../qb/api'
import { QB } from '../qb/messages'
import { fieldProblem, generalProblem } from '../qb/problems'
import { Link, navigate } from '../qb/router'
import { readQuizStatuses, saveQuiz, searchQuizzes, type QuizKind, type QuizRow } from './api'
import { Thumbnail } from './ContentImage'
import { LIMITS } from './limits'
import { quizPath, QUIZZES_QUERY } from './paths'
import { QuizLanguageField } from './QuizLanguageField'
import { ExportQuizButton, ImportQuizButton } from './QuizTransfer'
import { FilterChips, Row, RowFigure, RowList, RowMain, RowPager, RowsLoading } from '../rows/RowList'
import '../rows/messages'
import { CoverPlaceholder } from '../qb/Illustrations'
import { AreaPageHeader } from '../shell/AreaPageHeader'
import { mainAction } from '../shell/mainAction'

/** The labels of the quiz states, from the server's dictionary (the code until it answered). */
export function useQuizStatusLabel() {
  const statuses = useQuery({ queryKey: ['qb', 'dict', 'quiz-status'], queryFn: readQuizStatuses, staleTime: Infinity })
  return (code: string) => statuses.data?.find((item) => item.code === code)?.label ?? code
}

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
 * A quiz as one row (Q119a, S8): its cover; its title (the link to its editor) with its kind; which version is in use,
 * in words, and whether the draft changed since; its size; which publications use it; how many answered; and the
 * export.
 */
function QuizRowItem({ quiz }: { quiz: QuizRow }) {
  const { t, i18n: { language } } = useTranslation(SPONSOR)
  const n = (value: number) => value.toLocaleString(language)
  const changed = quiz.versionLabel !== null && quiz.changedSinceVersion
  return (
    <Row testId="quiz-row" data={{ quiz: quiz.quizId }}>
      <span className="h-10 w-14 shrink-0 overflow-hidden rounded-md">
        {quiz.cover
          ? <Thumbnail fileId={quiz.cover} width={112} className="size-full" />
          : <CoverPlaceholder seed={quiz.quizId} className="size-full" />}
      </span>
      <RowMain
        title={(
          <Link to={quizPath(quiz.quizId)} data-testid="quiz-link"
            className="underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:underline">
            {quiz.title}
          </Link>
        )}
        badges={<>
          {quiz.kind === 'SURVEY' && <Badge variant="secondary" data-testid="quiz-survey">{t('quizzes.kinds.SURVEY')}</Badge>}
          {quiz.aiGenerated && <Badge variant="outline">{t('quizzes.ai')}</Badge>}
        </>}
        sub={(
          <span data-testid="quiz-state" data-changed={changed ? 'true' : undefined}
            className={changed || quiz.versionLabel === null ? 'text-warning' : undefined}>
            {quiz.versionLabel === null ? t('rows.quizzes.noVersion')
              : t('rows.quizzes.inUse', { version: quiz.versionLabel })}
            {changed && ` · ${t('rows.quizzes.changedSince')}`}
          </span>
        )} />
      <RowFigure className="flex-[0_0_9rem]" testId="quiz-size"
        value={<span className="text-sm font-medium">{t('rows.quizzes.size', { count: quiz.questionCount })}</span>}
        label={t('rows.quizzes.materials', { count: quiz.materialCount })} />
      <RowFigure className="flex-[0_0_11rem]" testId="quiz-used"
        value={<span className="text-sm font-medium">{quiz.publicationCount === 0 ? t('rows.quizzes.unused')
          : t('rows.quizzes.used', { count: quiz.publicationCount })}</span>}
        label={quiz.livePublications > 0 ? t('rows.quizzes.live', { count: quiz.livePublications }) : undefined} />
      <span className="text-muted-foreground flex-[0_0_8rem] text-sm" data-testid="quiz-answered">
        {quiz.answered > 0 ? t('rows.quizzes.answered', { count: quiz.answered, formatted: n(quiz.answered) })
          : t('rows.quizzes.noAnswers')}
      </span>
      {/* What pressing the row does, drawn as a button (the row's link already says where it goes). */}
      <span aria-hidden className="ms-auto inline-flex h-8 items-center rounded-full border px-3 text-sm font-medium">
        {quiz.versionLabel === null ? t('rows.quizzes.continue') : t('rows.quizzes.open')}
      </span>
      <span className="relative z-10 flex items-center gap-1">
        {/* The export keeps its own question about a large file: a button of the row, not an entry of a menu. */}
        <ExportQuizButton quizId={quiz.quizId} title={quiz.title} />
      </span>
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
  const label = t('quizzes.table')
  const chips = (['all', 'changed', 'unpublished'] as const).map((key) => ({ key, label: t(`rows.quizzes.${key}`) }))

  return (
    <section className="flex flex-col gap-4" data-testid="quiz-list">
      <AreaPageHeader title={t('quizzes.title')} description={t('quizzes.intro')}
        primaryAction={mainAction({ label: t('quizzes.new'), icon: Plus, testId: 'new-quiz',
          onClick: () => setCreating(true) })}
        actions={<ImportQuizButton />} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <FilterChips chips={chips} value={filter} testId="quiz-filter" onChange={(next) => {
          setFilter(next)
          setPageIndex(0)
        }} />
        <form role="search" className="flex w-full max-w-xs flex-col gap-2" onSubmit={(event) => event.preventDefault()}>
          <Label htmlFor={`${id}-search`} className="sr-only">{t('quizzes.search')}</Label>
          <Input id={`${id}-search`} type="search" value={search} maxLength={LIMITS.title} autoComplete="off"
            placeholder={t('quizzes.search')} data-testid="quiz-search" onChange={(event) => {
              setSearch(event.target.value)
              // A new search starts on the first page.
              setPageIndex(0)
            }} />
        </form>
      </div>
      {quizzes.isError
        ? <PageState kind="error" description={tQb('failed')}
          action={<Button variant="outline" onClick={() => void quizzes.refetch()}>{tQb('retry')}</Button>} />
        : quizzes.isPending ? <RowsLoading label={label} />
          : rows.length === 0
            ? <div className="py-6 text-center">
              {q || filter !== 'all' ? t('quizzes.noMatch') : <EmptyState testId="quizzes-empty">{t('quizzes.none')}</EmptyState>}
            </div>
            : (
              <>
                <RowList label={label} testId="quiz-rows" className={quizzes.isPlaceholderData ? 'opacity-60' : undefined}>
                  {rows.map((quiz) => <QuizRowItem key={quiz.quizId} quiz={quiz} />)}
                </RowList>
                <RowPager pageIndex={pageIndex} pageSize={PAGE_SIZE} total={quizzes.data?.total} onPage={setPageIndex} />
              </>
            )}
      <NewQuizDialog open={creating} onOpenChange={setCreating} />
    </section>
  )
}
