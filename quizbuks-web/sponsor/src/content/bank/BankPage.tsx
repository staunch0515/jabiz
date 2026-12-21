import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Checkbox,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Input,
  Label,
  notify,
  PageState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@jabiz/ui'
import { useInfiniteQuery, useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw, Search } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AiQuestionsPanel } from '../../ai/AiQuestionsPanel'
import { SPONSOR } from '../../messages'
import type { ContentLanguage } from '../../qb/api'
import { QB } from '../../qb/messages'
import { Phrases } from '../../qb/phrases/Phrases'
import { navigate } from '../../qb/router'
import { HeadPlaceholder, Loading, RowsPlaceholder } from '../../shell/Placeholder'
import {
  DIFFICULTIES,
  isStale,
  readBankLimits,
  readDraft,
  readQuestionGroups,
  readQuestionRates,
  searchQuestions,
  searchTranslations,
  setQuestionDifficulty,
  setQuestionGroup,
  setQuestionPoints,
  UNGROUPED,
  type Difficulty,
  type QuestionGroup,
  type QuestionRow,
  type QuestionSortField,
  type Selection,
} from '../api'
import { ImportBatches, ImportQuestionsButton } from '../BankImport'
import { EditingProvider, formProblem, ProblemList, useEditing, type Editing } from '../editing'
import { languageName } from '../editorSummary'
import { LIMITS, QUESTION_PAGE } from '../limits'
import { BANK_LIMITS_QUERY, draftQuery, groupsQuery, quizPath, QUIZZES_PATH, QUIZZES_QUERY } from '../paths'
import { useQuestionSummary } from '../questionSummary'
import { useQuizExport } from '../QuizTransfer'
import { BankEmpty, BankNoMatch } from './BankEmpty'
import { DeleteDialog, type Doomed } from './DeleteDialog'
import { GroupsPanel } from './GroupsPanel'
import { deleteWhere, groupName, isFiltered, NO_FILTERS, noMatchText, templateFilters, type BankFilters } from './model'
import { QuestionPanel, type OpenedQuestion } from './QuestionPanel'
import { BankTargetProvider, type BankTarget } from './target'
import './messages'

/** How long "撤销" stays after a batch change (QB4). */
const UNDO_MS = 10_000
/** The rows read at once when every matching question is chosen. */
const ALL_PAGE = 100

/** QB2's grid: one width per column, the same for the head and every row. */
const COLUMNS = {
  check: 'w-[34px] flex-none',
  no: 'w-[74px] flex-none',
  stem: 'min-w-0 flex-1',
  selection: 'w-16 flex-none',
  difficulty: 'w-14 flex-none',
  points: 'w-14 flex-none',
  group: 'w-[104px] flex-none truncate',
  explained: 'w-[84px] flex-none',
}
const ROW = 'flex h-[52px] items-center gap-3 px-[18px]'

interface Sorting {
  field: QuestionSortField
  asc: boolean
}

/** A batch change that can be taken back for a while ("已把 5 题移到「冲泡与品鉴」 · 撤销"). */
interface Undo {
  text: string
  run: () => Promise<void>
}

/**
 * QB2: a quiz's question bank, `/quizzes/<id>/questions`, a page of the quizzes (desktop only): the head (back to the
 * quiz, "<名称> · 题目", the draft's state, translate, export, import, AI, add), the search and filters across the page,
 * the count line (or, with questions chosen, the batch bar in its place), then the groups and the list side by side,
 * their heads one height. Every change is the draft's, saved at once with the revision the page last saw.
 */
export function BankPage({ quizId }: { quizId: string }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const queryClient = useQueryClient()
  const draft = useQuery({ queryKey: draftQuery(quizId), queryFn: () => readDraft(quizId) })
  const [stale, setStale] = useState(false)
  const known = useRef<number | null>(null)
  // A newer revision read while one of this page's own saves is under way may be that save's (the panel saves again as
  // soon as the last save is done, and the reload after it can read the next one): judged again once none is.
  const saving = useIsMutating()
  useEffect(() => {
    const revision = draft.data?.quiz.revision
    if (revision === undefined) return
    if (known.current === null) known.current = revision
    else if (saving === 0 && revision > known.current) setStale(true)
  }, [draft.data, saving])
  const editing = useMemo<Editing>(() => ({
    quizId,
    revision: () => known.current ?? draft.data?.quiz.revision ?? 0,
    edited: async (output) => {
      known.current = Math.max(known.current ?? 0, output.revision)
      await queryClient.invalidateQueries({ queryKey: QUIZZES_QUERY })
    },
    failed: (error) => {
      if (isStale(error)) setStale(true)
    },
    stale,
  }), [quizId, queryClient, draft.data, stale])
  const reload = async () => {
    known.current = null
    setStale(false)
    await queryClient.invalidateQueries({ queryKey: QUIZZES_QUERY })
  }

  if (draft.isPending) {
    return (
      <Loading data-testid="bank-page-placeholder">
        <HeadPlaceholder actions={5} />
        <RowsPlaceholder rows={8} />
      </Loading>
    )
  }
  if (draft.isError) {
    return <PageState kind="error" titleAs="h1" description={tQb('failed')}
      action={<Button variant="outline" onClick={() => void draft.refetch()}>{tQb('retry')}</Button>} />
  }
  if (!draft.data) {
    return <PageState kind="notFound" titleAs="h1" description={t('editor.notFound')}
      action={<Button variant="outline" onClick={() => navigate(QUIZZES_PATH)}>{t('editor.backToList')}</Button>} />
  }
  return (
    <EditingProvider value={editing}>
      <Bank draft={draft.data} stale={stale} onReload={() => void reload()} />
    </EditingProvider>
  )
}

function Bank({ draft, stale, onReload }: { draft: NonNullable<Awaited<ReturnType<typeof readDraft>>>; stale: boolean
  onReload: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const { quiz, materials } = draft
  const quizId = quiz.quizId
  const survey = quiz.kind === 'SURVEY'
  const editing = useEditing()
  const summary = useQuestionSummary(quizId)
  const limits = useQuery({ queryKey: BANK_LIMITS_QUERY, queryFn: readBankLimits })
  const groups = useQuery({ queryKey: groupsQuery(quizId), queryFn: () => readQuestionGroups(quizId) })
  const rates = useQuery({ queryKey: [...QUIZZES_QUERY, 'question-rates', quizId],
    queryFn: () => readQuestionRates(quizId), enabled: quiz.latestVersionNo > 0 && !survey, retry: false })
  const groupList = useMemo(() => groups.data?.groups ?? [], [groups.data])
  const total = summary.data?.questionCount ?? quiz.questionCount

  const [filters, setFiltersNow] = useState<BankFilters>(NO_FILTERS)
  const [sorting, setSorting] = useState<Sorting>({ field: 'questionNo', asc: true })
  const [chosen, setChosen] = useState<Map<string, QuestionRow>>(() => new Map())
  const [allMatched, setAllMatched] = useState(false)
  const [opened, setOpened] = useState<OpenedQuestion | null>(null)
  const [undo, setUndo] = useState<Undo | null>(null)
  const [deleting, setDeleting] = useState<{ rows: Doomed[]; where: string } | null>(null)
  const [target, setTarget] = useState<string>(UNGROUPED)

  // QB4: a change of the filters takes the selection back, and says so.
  const setFilters = useCallback((next: BankFilters | ((f: BankFilters) => BankFilters)) => {
    setFiltersNow(next)
    setChosen((current) => {
      if (current.size > 0) notify.info(t('bankPage.filtersChanged'))
      return current.size > 0 ? new Map() : current
    })
    setAllMatched(false)
  }, [t])
  const pickGroup = (group: string | null) => {
    setFilters((f) => ({ ...f, group }))
    if (group) setTarget(group)
  }

  const params = { search: filters.search, difficulty: filters.difficulty, filters: templateFilters(filters),
    sort: { field: sorting.field, asc: sorting.asc } }
  const list = useInfiniteQuery({
    queryKey: [...QUIZZES_QUERY, 'bank', quizId, params],
    queryFn: ({ pageParam }) => searchQuestions({ quizId, offset: pageParam, limit: QUESTION_PAGE, ...params }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const read = pages.reduce((sum, page) => sum + page.items.length, 0)
      return read < last.total && last.items.length > 0 ? read : undefined
    },
    placeholderData: (previous) => previous,
  })
  const rows = useMemo(() => list.data?.pages.flatMap((page) => page.items) ?? [], [list.data])
  const matched = list.data?.pages[0]?.total ?? 0
  const filtered = isFiltered(filters)

  // The undo offer goes after a while, or when something else is done.
  useEffect(() => {
    if (!undo) return
    const timer = setTimeout(() => setUndo(null), UNDO_MS)
    return () => clearTimeout(timer)
  }, [undo])

  const clearChosen = () => {
    setChosen(new Map())
    setAllMatched(false)
  }
  const chooseAll = useMutation({
    mutationFn: async () => {
      const all: QuestionRow[] = []
      for (let offset = 0; offset < matched; offset += ALL_PAGE) {
        const page = await searchQuestions({ quizId, offset, limit: ALL_PAGE, ...params })
        all.push(...page.items)
        if (page.items.length < ALL_PAGE) break
      }
      return all
    },
    onSuccess: (all) => {
      setChosen(new Map(all.map((row) => [row.questionId, row])))
      setAllMatched(true)
    },
  })
  const chosenRows = [...chosen.values()]
  const ids = chosenRows.map((row) => row.questionId)

  /** Runs one batch change after another, each with the revision the last left. */
  const batch = useMutation({
    mutationFn: async ({ run }: { run: () => Promise<{ revision: number }>; text: string; undo?: Undo['run'] }) => {
      const output = await run()
      await editing.edited(output)
    },
    onSuccess: (_, { text, undo: back }) => {
      clearChosen()
      if (back) setUndo({ text, run: back })
      else notify.success(text)
    },
    onError: editing.failed,
  })
  const moveTo = (groupId: string) => {
    const before = chosenRows.map((row) => ({ id: row.questionId, group: row.groupId ?? UNGROUPED }))
    const name = groupName(t, groupList, groupId) ?? ''
    batch.mutate({
      run: () => setQuestionGroup(quizId, ids, groupId === UNGROUPED ? '' : groupId, editing.revision()),
      text: t('bankPage.batch.moved', { count: ids.length, group: name }),
      undo: async () => {
        for (const [group, members] of byKey(before, (b) => b.group)) {
          const output = await setQuestionGroup(quizId, members.map((m) => m.id), group === UNGROUPED ? '' : group,
            editing.revision())
          await editing.edited(output)
        }
      },
    })
  }
  const setDifficulty = (difficulty: Difficulty | '') => {
    const before = chosenRows.map((row) => ({ id: row.questionId, difficulty: row.difficulty ?? '' }))
    batch.mutate({
      run: () => setQuestionDifficulty(quizId, ids, difficulty, editing.revision()),
      text: t('bankPage.batch.difficultySet', { count: ids.length,
        difficulty: difficulty ? t(`bankPage.difficulty.${difficulty}`) : t('bankPage.batch.noDifficulty') }),
      undo: async () => {
        for (const [value, members] of byKey(before, (b) => b.difficulty)) {
          const output = await setQuestionDifficulty(quizId, members.map((m) => m.id), value as Difficulty | '',
            editing.revision())
          await editing.edited(output)
        }
      },
    })
  }
  const [pointsOpen, setPointsOpen] = useState(false)
  const runUndo = useMutation({
    mutationFn: async (offer: Undo) => offer.run(),
    onSuccess: () => {
      setUndo(null)
      notify.success(t('bankPage.batch.undone'))
    },
    onError: editing.failed,
  })

  // The head's buttons, pressed again by the empty page's (QB6).
  const head = useRef<HTMLDivElement>(null)
  const press = (testId: string) =>
    head.current?.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)?.click()
  const exporting = useQuizExport(quizId)
  const translations = useTranslationGaps(quizId, quiz.translationLanguages)
  const [translating, setTranslating] = useState(false)
  const max = limits.data?.maxQuestions || 1000
  const full = total >= max
  const drafts = useRef(0)
  const add = () => setOpened({ questionId: null, no: total + 1, draftKey: `new-${++drafts.current}` })

  const openedIndex = opened?.questionId ? rows.findIndex((row) => row.questionId === opened.questionId) : -1
  const neighbour = (index: number): OpenedQuestion | null => {
    const row = rows[index]
    return row ? { questionId: row.questionId, no: row.no } : null
  }
  const bankTarget = useMemo<BankTarget>(() => ({ groups: groupList, target, setTarget }), [groupList, target])
  const loadedChosen = rows.filter((row) => chosen.has(row.questionId)).length
  const pageState: boolean | 'indeterminate' = loadedChosen === 0 ? false
    : loadedChosen === rows.length ? true : 'indeterminate'

  return (
    <BankTargetProvider value={bankTarget}>
      <section className="flex flex-col gap-3" data-testid="bank-page" data-revision={quiz.revision}>
        <div ref={head} className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Button variant="outline" className="h-11 flex-none rounded-full px-[18px] text-[15px] font-bold" data-testid="bank-back"
            onClick={() => navigate(quizPath(quizId))}>{t('bankPage.back')}</Button>
          <div className="flex min-w-0 flex-[1_1_360px] flex-wrap items-center gap-x-3 gap-y-2.5">
            <h1 className="text-[28px] font-extrabold" data-testid="bank-title">
              <Phrases>{quiz.title}</Phrases>
              <span className="text-muted-foreground font-bold">{t('bankPage.titleSuffix')}</span>
            </h1>
            <span className="bg-muted text-muted-foreground flex h-[26px] items-center rounded-full px-2.5 text-[13px] font-bold"
              data-testid="bank-draft-state">
              {quiz.latestVersionNo > 0 ? t('bankPage.state.inUse', { no: quiz.latestVersionNo }) : t('bankPage.state.draft')}
            </span>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" className="rounded-full" data-testid="bank-translate"
              disabled={stale} onClick={() => setTranslating(true)}>
              {translations.most > 0 ? t('bankPage.translate', { count: translations.most }) : t('bankPage.translateDone')}
              <span aria-hidden className="text-[10px]">▾</span>
            </Button>
            <Button variant="outline" className="rounded-full" data-testid="bank-export"
              disabled={exporting.progress !== null} aria-busy={exporting.progress !== null || undefined}
              onClick={exporting.start}>{t('bankPage.export')}</Button>
            <ImportQuestionsButton limits={limits.data} count={total} />
            {!survey && <span className="contents" data-testid="bank-ai">
              <AiQuestionsPanel quiz={quiz} materials={materials} part="button" /></span>}
            <Button className="bg-foreground text-background hover:bg-foreground/90 rounded-full" data-testid="bank-add"
              disabled={full || stale} onClick={add}>{t('bankPage.add')}</Button>
          </div>
        </div>
        {exporting.dialog}
        {stale && (
          <Alert variant="warning" data-testid="stale">
            <AlertTitle>{t('editor.staleTitle')}</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3">
              <span>{t('editor.staleText')}</span>
              <Button size="sm" data-testid="reload" onClick={onReload}>
                <RefreshCw aria-hidden />
                {t('editor.reload')}
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {!survey && <AiQuestionsPanel quiz={quiz} materials={materials} part="card" />}
        <Filters filters={filters} setFilters={setFilters} survey={survey} languages={quiz.translationLanguages}
          minPoints={summary.data?.minPoints ?? 0} maxPoints={summary.data?.maxPoints ?? 0} />
        {/* QB4: one line, one height: the count, or with questions chosen the batch bar in its place. */}
        <div role="status" data-testid={chosen.size > 0 ? 'bank-batch' : 'bank-count'}
          className={cn('flex h-[52px] items-center gap-3',
            chosen.size > 0 ? 'bg-qb-desk-bar text-qb-desk-bar-foreground rounded-2xl px-4' : 'px-1')}>
          {chosen.size > 0 ? (
            <>
              <span className="text-[15px] font-bold" data-testid="bank-batch-count">
                {t('bankPage.batch.chosen', { count: chosen.size, n: chosen.size.toLocaleString() })}</span>
              {filtered || matched > rows.length ? (
                allMatched
                  ? <Button variant="ghost" size="sm" className={BAR_OUTLINE} data-testid="bank-batch-all"
                    onClick={() => {
                      setChosen(new Map(rows.filter((row) => chosen.has(row.questionId)).slice(0, QUESTION_PAGE)
                        .map((row) => [row.questionId, row])))
                      setAllMatched(false)
                    }}>{t('bankPage.batch.page')}</Button>
                  : <Button variant="ghost" size="sm" className={BAR_OUTLINE} data-testid="bank-batch-all"
                    disabled={chooseAll.isPending} onClick={() => chooseAll.mutate()}>
                    {t('bankPage.batch.all', { count: matched, n: matched.toLocaleString() })}</Button>
              ) : null}
              <span className="flex-1" />
              <BatchMenu label={t('bankPage.batch.move')} testId="bank-batch-move" disabled={batch.isPending || stale}
                items={[...groupList.map((g) => ({ key: g.groupId, label: g.name })),
                  { key: UNGROUPED, label: t('bankPage.groups.ungrouped') }]} onPick={moveTo} />
              {!survey && <BatchMenu label={t('bankPage.batch.difficulty')} testId="bank-batch-difficulty"
                disabled={batch.isPending || stale}
                items={[...DIFFICULTIES.map((d) => ({ key: d, label: t(`bankPage.difficulty.${d}`) })),
                  { key: '', label: t('bankPage.batch.noDifficulty') }]}
                onPick={(d) => setDifficulty(d as Difficulty | '')} />}
              {!survey && <Button variant="ghost" className={BAR_BUTTON} data-testid="bank-batch-points"
                disabled={batch.isPending || stale} onClick={() => setPointsOpen(true)}>{t('bankPage.batch.points')}</Button>}
              <Button variant="ghost" data-testid="bank-batch-delete"
                className="bg-qb-desk-warn text-qb-desk-warn-foreground hover:bg-qb-desk-warn/90 hover:text-qb-desk-warn-foreground rounded-full"
                disabled={batch.isPending || stale}
                onClick={() => setDeleting({ rows: chosenRows.map((row) => ({ questionId: row.questionId, groupId: row.groupId })),
                  where: deleteWhere(t, filters, groupList, allMatched) })}>{t('bankPage.batch.delete')}</Button>
              <Button variant="ghost" className={BAR_OUTLINE} data-testid="bank-batch-clear" onClick={clearChosen}>
                {t('bankPage.batch.clear')}</Button>
            </>
          ) : (
            <>
              <span className="flex-1 text-[15px] font-bold" data-testid="bank-count-text">
                {undo ? undo.text : filtered && list.data
                  ? t('bankPage.countMatched', { total: total.toLocaleString(), count: matched.toLocaleString() })
                  : t('bankPage.count', { count: total, n: total.toLocaleString() })}
              </span>
              {undo && <Button variant="outline" className="rounded-full" data-testid="bank-batch-undo"
                disabled={runUndo.isPending} onClick={() => runUndo.mutate(undo)}>{t('bankPage.batch.undo')}</Button>}
              {/* "清除筛选" keeps its place, shown or not (QB2). */}
              <span className="flex min-w-[108px] flex-none justify-end">
                <Button variant="outline" className={cn('rounded-full', !filtered && 'invisible')}
                  aria-hidden={!filtered || undefined} tabIndex={filtered ? undefined : -1}
                  data-testid="bank-clear-filters" onClick={() => setFilters(NO_FILTERS)}>
                  {t('bankPage.clearFilters')}</Button>
              </span>
            </>
          )}
        </div>
        <ProblemList problems={formProblem(batch.error ?? runUndo.error ?? chooseAll.error, [])} />
        <div className="flex items-start gap-5">
          <GroupsPanel groups={groups.data?.groups} ungrouped={groups.data?.ungrouped ?? 0} total={total}
            selected={filters.group} onSelect={pickGroup} max={limits.data?.groups ?? 0} />
          <main className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="bg-card overflow-hidden rounded-2xl border" data-testid="bank-list">
            {/* Only the head and the rows are the table: placeholders, the empty state and the rows still to read follow it. */}
            <div role="table" aria-label={t('bankPage.list.label')} aria-rowcount={matched + 1}>
              <div role="row" className={cn(ROW, 'bg-muted/30 border-b')}>
                <span role="columnheader" className={cn(COLUMNS.check, 'flex')}>
                  <Checkbox aria-label={t('bankPage.list.selectPage')} checked={pageState} data-testid="bank-check-page"
                    disabled={rows.length === 0}
                    onCheckedChange={() => {
                      const next = new Map(chosen)
                      if (pageState === true) rows.forEach((row) => next.delete(row.questionId))
                      else rows.forEach((row) => next.set(row.questionId, row))
                      setChosen(next)
                      setAllMatched(false)
                    }} />
                </span>
                <SortHead field="questionNo" label={t('bankPage.list.no')} sorting={sorting} onSort={setSorting} width={COLUMNS.no} />
                <span role="columnheader" className={cn(COLUMNS.stem, 'text-muted-foreground text-[13px] font-bold')}>
                  {t('bankPage.list.stem')}</span>
                <SortHead field="selection" label={t('bankPage.list.selection')} sorting={sorting} onSort={setSorting}
                  width={COLUMNS.selection} />
                <SortHead field="difficulty" label={t('bankPage.list.difficulty')} sorting={sorting} onSort={setSorting}
                  width={COLUMNS.difficulty} />
                <SortHead field="points" label={t('bankPage.list.points')} sorting={sorting} onSort={setSorting}
                  width={COLUMNS.points} />
                <SortHead field="groupName" label={t('bankPage.list.group')} sorting={sorting} onSort={setSorting}
                  width={COLUMNS.group} />
                <SortHead field="explained" label={t('bankPage.list.explained')} sorting={sorting} onSort={setSorting}
                  width={COLUMNS.explained} />
              </div>
              {rows.map((row, index) => (
                <QuestionLine key={row.questionId} row={row} first={index === 0} survey={survey}
                  chosen={chosen.has(row.questionId)} open={opened?.questionId === row.questionId}
                  onChoose={(on) => {
                    const next = new Map(chosen)
                    if (on) next.set(row.questionId, row)
                    else next.delete(row.questionId)
                    setChosen(next)
                    setAllMatched(false)
                  }}
                  onOpen={() => setOpened({ questionId: row.questionId, no: row.no })} />
              ))}
            </div>
              {list.isPending ? (
                <PlaceholderRows count={8} />
              ) : list.isError ? (
                <p className="text-destructive p-6 text-sm">{t('common.failed', { defaultValue: '' }) || String(list.error)}</p>
              ) : rows.length === 0 ? (
                filtered
                  ? <BankNoMatch text={noMatchText(t, filters, groupList, (l) => languageName(t, l))}
                    onClear={() => setFilters(NO_FILTERS)} />
                  : <BankEmpty max={max} onAdd={add} onImport={() => press('bank-import')}
                    onAi={() => press('ai-generate')}
                    ai={survey ? null : t('quizEditor.questions.aiPlain')} />
              ) : list.hasNextPage ? (
                <MoreRows count={Math.min(5, matched - rows.length)} loading={list.isFetchingNextPage}
                  onShown={() => void list.fetchNextPage()} />
              ) : null}
            </div>
            {/* F-S6b: the import batches, each undoable, stay with the questions they brought (only when there are any). */}
            <ImportBatches />
          </main>
        </div>
        {opened && (
          <QuestionPanel opened={opened} survey={survey} language={quiz.language} total={total} full={full}
            known={(no) => rows.find((row) => row.no === no)} groups={groupList}
            rate={opened.questionId ? rates.data?.get(opened.no) : undefined}
            prev={openedIndex > 0 ? neighbour(openedIndex - 1) : null}
            next={openedIndex >= 0 ? neighbour(openedIndex + 1) : null}
            onMove={setOpened} onClose={() => setOpened(null)}
            onCreated={(questionId) => setOpened((o) => (o ? { ...o, questionId } : o))}
            onRenumbered={(no) => setOpened((o) => (o ? { ...o, no } : o))} />
        )}
        {deleting && (
          <DeleteDialog questionIds={deleting.rows.map((r) => r.questionId)} rows={deleting.rows} where={deleting.where}
            onClose={() => setDeleting(null)} onDeleted={() => {
              setDeleting(null)
              clearChosen()
            }} />
        )}
        {pointsOpen && (
          <PointsDialog count={ids.length} busy={batch.isPending} onClose={() => setPointsOpen(false)}
            onSave={(points) => {
              setPointsOpen(false)
              batch.mutate({ run: () => setQuestionPoints(quizId, ids, points, editing.revision()),
                text: t('bankPage.batch.pointsSet', { count: ids.length, points }) })
            }} />
        )}
        {translating && (
          <TranslateDialog quizId={quizId} languages={quiz.translationLanguages} counts={translations.counts}
            groups={groupList} group={filters.group} onClose={() => setTranslating(false)} />
        )}
      </section>
    </BankTargetProvider>
  )
}

/** Groups items by a key, keeping the first appearance's order. */
function byKey<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const item of items) {
    const k = key(item)
    map.set(k, [...(map.get(k) ?? []), item])
  }
  return map
}

/** Per other language, how many questions still lack a text there; the most of them for the head's button. */
function useTranslationGaps(quizId: string, languages: readonly ContentLanguage[]) {
  const gaps = useQuery({
    queryKey: [...QUIZZES_QUERY, 'bank-translation-gaps', quizId, languages],
    queryFn: () => Promise.all(languages.map(async (language) =>
      [language, (await searchTranslations({ quizId, language, untranslated: true, offset: 0, limit: 1 })).total] as const)),
    enabled: languages.length > 0,
  })
  const counts = new Map<ContentLanguage, number>(gaps.data ?? [])
  return { counts, most: Math.max(0, ...counts.values()) }
}

/** A column's head that sorts by it; pressed again, the other way. */
function SortHead({ field, label, sorting, onSort, width }: { field: QuestionSortField; label: string
  sorting: Sorting; onSort: (sorting: Sorting) => void; width: string }) {
  const { t } = useTranslation(SPONSOR)
  const active = sorting.field === field
  return (
    <span role="columnheader" aria-sort={active ? (sorting.asc ? 'ascending' : 'descending') : undefined}
      className={width}>
      <button type="button" data-testid={`bank-sort-${field}`} aria-label={t('bankPage.list.sortBy', { column: label })}
        onClick={() => onSort({ field, asc: active ? !sorting.asc : true })}
        className={cn('h-7 text-left text-[13px] font-bold outline-none focus-visible:ring-ring rounded focus-visible:ring-2',
          active ? 'text-foreground' : 'text-muted-foreground')}>
        {label}
        {/* The arrow's place is kept: the head does not move as the sort changes. */}
        <span aria-hidden className={cn('ml-1 inline-block w-2.5', !active && 'invisible')}>{sorting.asc ? '↑' : '↓'}</span>
      </button>
    </span>
  )
}

/** One question of the list: number, text (with "AI 出的 · 未确认"), type, difficulty, points, group, explanation. */
function QuestionLine({ row, first, survey, chosen, open, onChoose, onOpen }: { row: QuestionRow; first: boolean
  survey: boolean; chosen: boolean; open: boolean; onChoose: (on: boolean) => void; onOpen: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const selection = row.selection ?? (row.correctCount > 1 ? 'MULTIPLE' : row.correctCount === 1 ? 'SINGLE' : null)
  return (
    <div role="row" aria-selected={open} data-testid={`bank-row-${row.no}`} data-question={row.questionId}
      onClick={onOpen}
      className={cn(ROW, 'cursor-pointer text-sm', !first && 'border-t',
        open ? 'bg-qb-desk-choice shadow-[inset_3px_0_0_var(--primary)]' : chosen ? 'bg-qb-desk-choice/50'
          : 'hover:bg-muted/30')}>
      <span role="cell" className={cn(COLUMNS.check, 'flex')} onClick={(event) => event.stopPropagation()}>
        <Checkbox aria-label={t('bankPage.list.select', { no: row.no })} checked={chosen}
          data-testid={`bank-check-${row.no}`} onCheckedChange={(checked) => onChoose(checked === true)} />
      </span>
      <span role="cell" className={cn(COLUMNS.no, 'font-bold')}>{t('bankPage.list.row', { no: row.no })}</span>
      <span role="cell" className={cn(COLUMNS.stem, 'flex items-center gap-2')}>
        <button type="button" className="min-w-0 truncate text-left text-[15px] outline-none focus-visible:underline"
          data-testid="bank-row-stem" onClick={(event) => {
            event.stopPropagation()
            onOpen()
          }}>
          {row.stem ?? t('quizEditor.questions.noStem')}
        </button>
        {row.aiUnconfirmed && (
          <span className="bg-qb-desk-ai text-qb-desk-ai-foreground inline-flex h-[22px] flex-none items-center rounded-full px-2 text-xs font-bold"
            data-testid="bank-row-ai">{t('bankPage.list.ai')}</span>
        )}
      </span>
      <span role="cell" className={COLUMNS.selection} data-testid="bank-row-selection">{selection ? t(`bankPage.selection.${selection}`) : t('bankPage.list.none')}</span>
      <span role="cell" className={COLUMNS.difficulty}>
        {row.difficulty ? t(`bankPage.difficulty.${row.difficulty}`) : t('bankPage.list.none')}</span>
      <span role="cell" className={COLUMNS.points}>{survey ? t('bankPage.list.none')
        : t('bankPage.list.pointsValue', { count: row.points })}</span>
      <span role="cell" className={COLUMNS.group}>{row.groupName ?? t('bankPage.groups.ungrouped')}</span>
      <span role="cell" className={COLUMNS.explained} data-testid="bank-row-explained">
        {survey ? t('bankPage.list.none') : row.explained ? t('bankPage.list.explainedYes')
          : <span className="text-qb-desk-warn-foreground font-bold">{t('bankPage.list.explainedNo')}</span>}
      </span>
    </div>
  )
}

function PlaceholderRows({ count }: { count: number }) {
  return (
    <div aria-busy>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={cn(ROW, i > 0 && 'border-t')} data-testid="bank-row-placeholder">
          <span className={COLUMNS.check}><Skeleton className="size-4" /></span>
          <span className={COLUMNS.no}><Skeleton className="h-4 w-14" /></span>
          <span className={COLUMNS.stem}><Skeleton className="h-4 w-3/4" /></span>
          <span className={COLUMNS.selection}><Skeleton className="h-4 w-8" /></span>
          <span className={COLUMNS.difficulty}><Skeleton className="h-4 w-6" /></span>
          <span className={COLUMNS.points}><Skeleton className="h-4 w-8" /></span>
          <span className={COLUMNS.group}><Skeleton className="h-4 w-16" /></span>
          <span className={COLUMNS.explained}><Skeleton className="h-4 w-12" /></span>
        </div>
      ))}
    </div>
  )
}

/** The rows not read yet, grey (QB2: no spinner); seen, they ask for the next page. */
function MoreRows({ count, loading, onShown }: { count: number; loading: boolean; onShown: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = ref.current
    if (!element || loading || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) onShown()
    }, { rootMargin: '400px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [loading, onShown])
  return (
    <div ref={ref} className="border-t" role="status" aria-label={t('bankPage.list.loading')}>
      <PlaceholderRows count={Math.max(1, count)} />
    </div>
  )
}

/** QB4's "移到分组 ▾" and "改难度 ▾": the choices in a menu. */
function BatchMenu({ label, testId, items, onPick, disabled }: { label: string; testId: string
  items: { key: string; label: string }[]; onPick: (key: string) => void; disabled?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className={BAR_BUTTON} data-testid={testId} disabled={disabled}>
          {label}<span aria-hidden className="text-[10px]">▾</span></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((item) => (
          <DropdownMenuItem key={item.key || 'none'} data-testid={`${testId}-${item.key || 'none'}`}
            onSelect={() => onPick(item.key)}>{item.label}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** "全部" in the group choices (not a group's id; the translation view reads no `group` then). */
const ALL_GROUPS = 'all'

/** QB4: the batch bar is a dark band; its buttons are light on it, "删除" warm, "选中全部…" and "取消选择" outlined. */
const BAR_BUTTON = 'bg-qb-desk-bar-foreground/10 text-qb-desk-bar-foreground hover:bg-qb-desk-bar-foreground/20 '
  + 'hover:text-qb-desk-bar-foreground rounded-full'
const BAR_OUTLINE = 'border-qb-desk-bar-foreground/40 text-qb-desk-bar-foreground hover:bg-qb-desk-bar-foreground/15 '
  + 'hover:text-qb-desk-bar-foreground rounded-full border'

/** QB2's filters: the search, then 题型 · 难度 · 分值 · 没有解析 · 没标正确答案 · 还没翻译 · AI 出的未确认. */
function Filters({ filters, setFilters, survey, languages, minPoints, maxPoints }: { filters: BankFilters
  setFilters: (next: BankFilters | ((f: BankFilters) => BankFilters)) => void; survey: boolean
  languages: readonly ContentLanguage[]; minPoints: number; maxPoints: number }) {
  const { t } = useTranslation(SPONSOR)
  const [text, setText] = useState(filters.search)
  // Cleared from outside ("清除筛选"): the box empties too.
  const [cleared, setCleared] = useState(filters.search)
  if (cleared !== filters.search) {
    setCleared(filters.search)
    if (filters.search === '') setText('')
  }
  // The text is looked for once typing pauses.
  useEffect(() => {
    if (text === filters.search) return
    const timer = setTimeout(() => setFilters((f) => ({ ...f, search: text })), 300)
    return () => clearTimeout(timer)
  }, [text, filters.search, setFilters])
  const set = (patch: Partial<BankFilters>) => setFilters((f) => ({ ...f, ...patch }))
  const points = maxPoints > 0 && maxPoints - minPoints <= 20
    ? Array.from({ length: maxPoints - minPoints + 1 }, (_, i) => minPoints + i) : []
  const name = (key: string) => t(`bankPage.filters.${key}`)
  const chosen = (key: string, value: string | null) => value ? t('bankPage.filters.chosen', { name: name(key), value }) : name(key)
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="bank-filters">
      <span className="relative flex-[0_0_260px]">
        <Search aria-hidden className="text-muted-foreground pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
        <Input type="search" aria-label={t('bankPage.search')} placeholder={t('bankPage.searchPlaceholder')} value={text}
          maxLength={100} className="h-10 rounded-full pl-9" data-testid="bank-search"
          onChange={(event) => setText(event.target.value)} />
      </span>
      {!survey && <ChoiceChip testId="bank-filter-selection" label={chosen('selection',
        filters.selection ? t(`bankPage.selection.${filters.selection}`) : null)} on={filters.selection !== null}
        value={filters.selection ?? ''} onChange={(v) => set({ selection: (v || null) as Selection | null })}
        items={[{ key: '', label: name('any') }, { key: 'SINGLE', label: t('bankPage.selection.SINGLE') },
          { key: 'MULTIPLE', label: t('bankPage.selection.MULTIPLE') }]} />}
      {!survey && <ChoiceChip testId="bank-filter-difficulty" label={chosen('difficulty', filters.difficulty === 'NONE'
        ? name('none') : filters.difficulty ? t(`bankPage.difficulty.${filters.difficulty}`) : null)}
        on={filters.difficulty !== null} value={filters.difficulty ?? ''}
        onChange={(v) => set({ difficulty: (v || null) as Difficulty | 'NONE' | null })}
        items={[{ key: '', label: name('any') }, ...DIFFICULTIES.map((d) => ({ key: d, label: t(`bankPage.difficulty.${d}`) })),
          { key: 'NONE', label: name('none') }]} />}
      {!survey && <ChoiceChip testId="bank-filter-points" label={chosen('points', filters.points !== null
        ? t('bankPage.filters.pointsValue', { count: filters.points }) : null)} on={filters.points !== null}
        value={filters.points === null ? '' : String(filters.points)}
        onChange={(v) => set({ points: v === '' ? null : Number(v) })}
        items={[{ key: '', label: name('any') }, ...points.map((p) => ({ key: String(p),
          label: t('bankPage.filters.pointsValue', { count: p }) }))]} />}
      {!survey && <ToggleChip testId="bank-filter-unexplained" label={name('unexplained')} on={filters.unexplained}
        onChange={(on) => set({ unexplained: on })} />}
      {!survey && <ToggleChip testId="bank-filter-unmarked" label={name('unmarked')} on={filters.unmarked}
        onChange={(on) => set({ unmarked: on })} />}
      <ChoiceChip testId="bank-filter-untranslated" disabled={languages.length === 0}
        title={languages.length === 0 ? name('noLanguages') : undefined}
        label={chosen('untranslated', filters.untranslated ? languageName(t, filters.untranslated) : null)}
        on={filters.untranslated !== null} value={filters.untranslated ?? ''}
        onChange={(v) => set({ untranslated: (v || null) as ContentLanguage | null })}
        items={[{ key: '', label: name('any') }, ...languages.map((l) => ({ key: l, label: languageName(t, l) }))]} />
      {!survey && <ToggleChip testId="bank-filter-ai" label={name('ai')} on={filters.ai} onChange={(on) => set({ ai: on })} />}
    </div>
  )
}

const CHIP = 'h-[34px] rounded-full px-3 text-sm font-medium'
const CHIP_ON = 'bg-foreground text-background border-foreground hover:bg-foreground/90 hover:text-background font-bold'

function ToggleChip({ testId, label, on, onChange }: { testId: string; label: string; on: boolean
  onChange: (on: boolean) => void }) {
  return (
    <Button variant="outline" aria-pressed={on} data-testid={testId} className={cn(CHIP, on && CHIP_ON)}
      onClick={() => onChange(!on)}>{label}</Button>
  )
}

function ChoiceChip({ testId, label, on, value, items, onChange, disabled, title }: { testId: string; label: string
  on: boolean; value: string; items: { key: string; label: string }[]; onChange: (value: string) => void
  disabled?: boolean; title?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" aria-pressed={on} data-testid={testId} disabled={disabled} title={title}
          className={cn(CHIP, on && CHIP_ON)}>
          {label}<span aria-hidden className="text-[10px]">▾</span></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {items.map((item) => <DropdownMenuRadioItem key={item.key || 'any'} value={item.key}
            data-testid={`${testId}-${item.key || 'any'}`}>{item.label}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** QB4's "改分值": one number for all the questions chosen. */
function PointsDialog({ count, busy, onClose, onSave }: { count: number; busy: boolean; onClose: () => void
  onSave: (points: number) => void }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const [value, setValue] = useState('5')
  const n = Number(value)
  const valid = Number.isInteger(n) && n >= LIMITS.minPoints && n <= LIMITS.maxPoints
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent data-testid="bank-points-dialog">
        <form className="flex flex-col gap-4" noValidate onSubmit={(event) => {
          event.preventDefault()
          if (valid) onSave(n)
        }}>
          <DialogHeader>
            <DialogTitle><Phrases>{t('bankPage.batch.pointsTitle', { count })}</Phrases></DialogTitle>
            <DialogDescription className="sr-only">{t('bankPage.batch.pointsLabel')}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-points`}>{t('bankPage.batch.pointsLabel')}</Label>
            <Input id={`${id}-points`} type="number" inputMode="numeric" className="w-28" min={LIMITS.minPoints}
              max={LIMITS.maxPoints} value={value} autoFocus data-testid="bank-points-value"
              aria-invalid={!valid || undefined} onChange={(event) => setValue(event.target.value)} />
            {!valid && <p className="text-destructive text-sm">{t('questions.pointsRange',
              { min: LIMITS.minPoints, max: LIMITS.maxPoints.toLocaleString() })}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t('bankPage.deleteDialog.cancel')}</Button>
            <Button type="submit" disabled={!valid || busy} data-testid="bank-points-save">{t('bankPage.batch.pointsSave')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The head's "翻译 ▾": into which language, only the questions not translated yet, which group (the one chosen on
 * the left, at first); "去翻译" opens the editor's translation view (S9t) in that language and group.
 */
function TranslateDialog({ quizId, languages, counts, groups, group, onClose }: { quizId: string
  languages: readonly ContentLanguage[]; counts: Map<ContentLanguage, number>; groups: QuestionGroup[]
  group: string | null; onClose: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const [language, setLanguage] = useState<ContentLanguage | undefined>(() =>
    [...languages].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))[0])
  const [only, setOnly] = useState(true)
  const [inGroup, setInGroup] = useState<string>(group ?? ALL_GROUPS)
  const go = () => {
    if (!language) return
    const groupPart = inGroup === ALL_GROUPS ? '' : `&group=${encodeURIComponent(inGroup)}`
    navigate(`${quizPath(quizId)}?section=questions&language=${language}${only ? '' : '&filter=all'}${groupPart}`)
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent data-testid="bank-translate-dialog">
        <DialogHeader>
          <DialogTitle><Phrases>{t('bankPage.translateDialog.title')}</Phrases></DialogTitle>
          {languages.length === 0 && <DialogDescription>{t('bankPage.translateDialog.none')}</DialogDescription>}
        </DialogHeader>
        {languages.length > 0 && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label id={`${id}-language`}>{t('bankPage.translateDialog.language')}</Label>
              <Select value={language} onValueChange={(v) => setLanguage(v as ContentLanguage)}>
                <SelectTrigger aria-labelledby={`${id}-language`} className="w-48" data-testid="bank-translate-language">
                  <SelectValue /></SelectTrigger>
                <SelectContent>
                  {languages.map((l) => <SelectItem key={l} value={l}>{languageName(t, l)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id={`${id}-only`} checked={only} data-testid="bank-translate-only"
                onCheckedChange={(checked) => setOnly(checked === true)} />
              <Label htmlFor={`${id}-only`}>{t('bankPage.translateDialog.only',
                { count: language ? counts.get(language) ?? 0 : 0 })}</Label>
            </div>
            {groups.length > 0 && (
              <div className="flex flex-col gap-2">
                <Label id={`${id}-group`}>{t('bankPage.translateDialog.group')}</Label>
                <Select value={inGroup} onValueChange={setInGroup}>
                  <SelectTrigger aria-labelledby={`${id}-group`} className="w-48" data-testid="bank-translate-group">
                    <SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_GROUPS}>{t('bankPage.groups.all')}</SelectItem>
                    {groups.map((g) => <SelectItem key={g.groupId} value={g.groupId}>{g.name}</SelectItem>)}
                    <SelectItem value={UNGROUPED}>{t('bankPage.groups.ungrouped')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t('bankPage.deleteDialog.cancel')}</Button>
          {languages.length > 0 && <Button data-testid="bank-translate-go" disabled={!language} onClick={go}>
            {t('bankPage.translateDialog.go')}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

