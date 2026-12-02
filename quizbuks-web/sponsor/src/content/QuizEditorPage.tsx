import { QuizProductsPanel } from '../products/QuizProductsPanel'
import { formatDateTime } from '@jabiz/client'
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  ConfirmDialog,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuContent,
  DropdownMenu,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  notify,
  PageHeader,
  PageState,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck, Copy, MoreHorizontal, RefreshCw, Save, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AiQuestionsPanel } from '../ai/AiQuestionsPanel'
import { SPONSOR } from '../messages'
import { QB } from '../qb/messages'
import { fieldProblem } from '../qb/problems'
import { Link, navigate } from '../qb/router'
import { cloneQuiz, deleteQuiz, isStale, publishVersion, readDraft, type LanguageStatus, type Quiz } from './api'
import { EditingProvider, failedRemoval, formProblem, ProblemList, type Editing } from './editing'
import { HeadingForm } from './HeadingForm'
import { QuizTopicsField } from '../topics/QuizTopicsField'
import { LIMITS } from './limits'
import { MaterialsPanel } from './MaterialsPanel'
import { draftQuery, quizPath, QUIZZES_PATH, QUIZZES_QUERY, versionsQuery } from './paths'
import { QuestionsPanel } from './QuestionsPanel'
import { AiTranslationStrip, HeadingInLanguage, LanguagesForm, MaterialsInLanguage, QuestionsInLanguage,
  useLanguagesLeft } from './TranslationsPanel'
import { EditorLanguageProvider, LanguageSwitch, useEditorLanguage } from '../editor/EditorLanguage'
import { SectionCard, SectionOutline, type EditorSection } from '../editor/EditorSections'
import { draftIn } from '../preview/model'
import { Thumbnail } from './ContentImage'
import type { Draft } from './api'
import { useQuizStatusLabel } from './QuizListPage'
import { VersionsPanel } from './VersionsPanel'
import { PreviewButton } from '../preview/PreviewButton'
import { previewOfQuiz } from '../preview/paths'

/** A copy of the draft as a new quiz (M-28), under a title of the sponsor's choice. */
function CopyDialog({ quiz, open, onOpenChange }: { quiz: Quiz; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const id = useId()
  const [title, setTitle] = useState(() => t('editor.copyOf', { title: quiz.title }).slice(0, LIMITS.title))
  const copy = useMutation({
    mutationFn: () => cloneQuiz(quiz.quizId, null, title.trim()),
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

/** The editor's sections (Q119b, S9), in the page's order; their buttons keep the tabs' test ids (`tab-<key>`). */
const EDITOR_SECTIONS = ['quiz', 'materials', 'questions', 'products', 'topics', 'versions'] as const
type SectionKey = (typeof EDITOR_SECTIONS)[number]

/**
 * One quiz's editor (M-21 – M-24, M-27, M-28): its heading, questions and materials, saved part by part, and its
 * versions. Every edit sends the revision the page last saw; when the quiz changed meanwhile (another window, another
 * person) the server refuses it (`QB_QUIZ_CHANGED`) and the page asks to reload before editing on. "Save version"
 * checks the draft is complete and lists every problem at once.
 */
export function QuizEditorPage({ quizId }: { quizId: string }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const queryClient = useQueryClient()
  const statusLabel = useQuizStatusLabel()
  const draft = useQuery({ queryKey: draftQuery(quizId), queryFn: () => readDraft(quizId) })
  // One section open at a time (Q119b): the heading first.
  // Q119c (S14): the preview's "edit" links open the section they name (`?section=questions`).
  const [open, setOpen] = useState<SectionKey | null>(() => {
    const asked = new URLSearchParams(window.location.search).get('section')
    return EDITOR_SECTIONS.includes(asked as SectionKey) ? asked as SectionKey : 'quiz'
  })
  const revealQuestions = useCallback(() => setOpen('questions'), [])
  const [stale, setStale] = useState(false)
  // Forms start from the quiz as read; a reload starts them again.
  const [generation, setGeneration] = useState(0)
  const [copying, setCopying] = useState(false)
  const [deleting, setDeleting] = useState(false)
  // The last "save version": the label saved, or the problems that stopped it.
  const [versionOutcome, setVersionOutcome] = useState<{ label?: string; problems?: string[];
    incomplete?: LanguageStatus[] } | null>(null)
  const staleRef = useRef<HTMLDivElement>(null)

  // The revision the page knows: the one first read, then each of its own edits'. A newer one read afterwards is
  // someone else's change, which the forms do not show: the page is out of date.
  const known = useRef<number | null>(null)
  useEffect(() => {
    const revision = draft.data?.quiz.revision
    if (revision === undefined) return
    if (known.current === null) known.current = revision
    else if (revision > known.current) setStale(true)
  }, [draft.data])

  // A refusal as out of date moves the focus to the notice, once it is shown: after React commits it (an effect), not
  // in the next frame, which may come first.
  const focusStale = useRef(false)
  const markStale = useCallback(() => {
    if (staleRef.current) staleRef.current.focus()
    else focusStale.current = true
    setStale(true)
  }, [])
  useEffect(() => {
    if (!stale || !focusStale.current) return
    focusStale.current = false
    staleRef.current?.focus()
  }, [stale])

  const editing = useMemo<Editing>(() => ({
    quizId,
    revision: () => known.current ?? draft.data?.quiz.revision ?? 0,
    edited: async (output) => {
      known.current = output.revision
      // What "save version" said is about the content before this edit.
      setVersionOutcome(null)
      await queryClient.invalidateQueries({ queryKey: QUIZZES_QUERY })
    },
    failed: (error) => {
      if (isStale(error)) markStale()
    },
    stale,
  }), [quizId, queryClient, draft.data, stale, markStale])

  const reload = async () => {
    known.current = null
    await queryClient.invalidateQueries({ queryKey: QUIZZES_QUERY })
    setStale(false)
    setGeneration((g) => g + 1)
  }

  const version = useMutation({
    mutationFn: () => publishVersion(quizId, editing.revision()),
    onMutate: () => setVersionOutcome(null),
    onSuccess: async (output) => {
      // Q73a: the languages left out of the version, said once with it.
      setVersionOutcome({ label: output.label, incomplete: output.incomplete ?? [] })
      notify.success(t('editor.versionSaved', { label: output.label }))
      await queryClient.invalidateQueries({ queryKey: QUIZZES_QUERY })
      await queryClient.invalidateQueries({ queryKey: versionsQuery(quizId) })
    },
    onError: (error) => {
      editing.failed(error)
      setVersionOutcome({ problems: formProblem(error, []) })
    },
  })

  const remove = () => deleteQuiz(quizId, editing.revision()).then(
    async () => {
      notify.success(t('editor.deleted'))
      navigate(QUIZZES_PATH)
      await queryClient.invalidateQueries({ queryKey: QUIZZES_QUERY })
    },
    (error: unknown) => failedRemoval(editing, error),
  )

  if (draft.isPending) return <PageState kind="loading" />
  if (draft.isError) {
    return <PageState kind="error" titleAs="h1" description={tQb('failed')}
      action={<Button variant="outline" onClick={() => void draft.refetch()}>{tQb('retry')}</Button>} />
  }
  if (!draft.data) {
    return <PageState kind="notFound" titleAs="h1" description={t('editor.notFound')}
      action={<Button variant="outline" onClick={() => navigate(QUIZZES_PATH)}>{t('editor.backToList')}</Button>} />
  }
  const { quiz } = draft.data
  const versionProblems = versionOutcome?.problems ?? []

  return (
    <EditingProvider value={editing}>
      {/* Q119b: the texts to do are mostly the questions': their section opens when none is on screen. */}
      <LanguagesProvider draft={draft.data} reveal={revealQuestions}>
      <section className="flex flex-col gap-4" data-testid="quiz-editor" data-revision={quiz.revision}>
        <PageHeader
          breadcrumb={
            <nav aria-label={t('editor.breadcrumb')} className="text-sm">
              <Link to={QUIZZES_PATH} className="text-muted-foreground underline-offset-4 hover:underline">
                {t('quizzes.title')}
              </Link>
            </nav>
          }
          title={
            <span className="flex flex-wrap items-center gap-2">
              <span data-testid="editor-title">{quiz.title}</span>
              {quiz.kind === 'SURVEY' && <Badge variant="secondary" data-testid="editor-survey">{t('quizzes.kinds.SURVEY')}</Badge>}
            </span>
          }
          description={
            <span className="flex flex-wrap items-center gap-2" data-testid="editor-state">
              <Badge variant={quiz.status === 'VERSIONED' ? 'secondary' : 'outline'}>{statusLabel(quiz.status)}</Badge>
              {quiz.versionLabel && <Badge variant="outline" data-testid="editor-version">{quiz.versionLabel}</Badge>}
              {quiz.versionLabel && quiz.changedSinceVersion && (
                <span className="text-muted-foreground text-sm">{t('quizzes.changedSinceVersion')}</span>
              )}
              <span className="text-muted-foreground text-sm">
                {t('editor.editedAt', { time: formatDateTime(quiz.editedAt) })}
              </span>
            </span>
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {/* Q119b: the one switch of the texts' language, for every section. */}
              <LanguageSwitch />
              <Button disabled={version.isPending || stale} aria-busy={version.isPending || undefined}
                data-testid="save-version" onClick={() => version.mutate()}>
                <Save aria-hidden />
                {t('editor.saveVersion')}
              </Button>
              <PreviewButton to={previewOfQuiz(quiz.quizId)} />
              {/* Q78: copy and delete side by side from `sm` up, in a menu below it. */}
              <div className="hidden gap-2 sm:flex">
                <Button variant="outline" disabled={stale} data-testid="copy-quiz" onClick={() => setCopying(true)}>
                  <Copy aria-hidden />
                  {t('editor.copy')}
                </Button>
                <Button variant="outline" disabled={stale} data-testid="delete-quiz" onClick={() => setDeleting(true)}>
                  <Trash2 aria-hidden />
                  {t('editor.delete')}
                </Button>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="sm:hidden" aria-label={t('editor.more')} data-testid="editor-more">
                    <MoreHorizontal aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem disabled={stale} onSelect={() => setCopying(true)}>
                    <Copy aria-hidden />
                    {t('editor.copy')}
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={stale} variant="destructive" onSelect={() => setDeleting(true)}>
                    <Trash2 aria-hidden />
                    {t('editor.delete')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <ConfirmDialog destructive title={t('editor.deleteTitle')} description={t('editor.deleteText')}
                confirmLabel={t('editor.delete')} cancelLabel={t('common.cancel')} onConfirm={remove}
                open={deleting} onOpenChange={setDeleting} />
            </div>
          } />
        {/* Q78: one notice at a time, the most pressing first: out of date, a refused version, languages left out
            of the version, the version saved. */}
        {stale ? (
          <Alert variant="warning" ref={staleRef} tabIndex={-1} data-testid="stale">
            <AlertTitle>{t('editor.staleTitle')}</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3">
              <span>{t('editor.staleText')}</span>
              <Button size="sm" data-testid="reload" onClick={() => void reload()}>
                <RefreshCw aria-hidden />
                {t('editor.reload')}
              </Button>
            </AlertDescription>
          </Alert>
        ) : versionProblems.length > 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">{t('editor.versionRefused')}</p>
            <ProblemList problems={versionProblems} testId="version-problems" />
          </div>
        ) : (versionOutcome?.incomplete?.length ?? 0) > 0 ? (
          <Alert variant="warning" data-testid="version-incomplete">
            <AlertTitle>{t('translations.leftOutTitle')}</AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-4">
                {versionOutcome!.incomplete!.map((status) => (
                  <li key={status.language}>{t('translations.leftOut', {
                    language: tQb(`languages.${status.language}`), missing: status.missing.length,
                    stale: status.stale.length, materials: status.materials.length })}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : versionOutcome?.label ? (
          <p role="status" className="text-success flex items-center gap-2 text-sm" data-testid="version-saved">
            <CircleCheck aria-hidden className="size-4" />
            {t('editor.versionSaved', { label: versionOutcome.label })}
          </p>
        ) : null}
        <QuizEditorBody draft={draft.data} generation={generation} stale={stale} open={open} setOpen={setOpen} />
        {copying && <CopyDialog quiz={quiz} open onOpenChange={setCopying} />}
      </section>
      </LanguagesProvider>
    </EditingProvider>
  )
}

/** Q119b: the quiz's languages for the page's switch, what each still lacks counted. */
function LanguagesProvider({ draft, reveal, children }: { draft: Draft; reveal: () => void; children: ReactNode }) {
  const left = useLanguagesLeft(draft)
  return (
    <EditorLanguageProvider base={draft.quiz.language} others={draft.quiz.translationLanguages} left={left}
      revealPending={reveal}>
      {children}
    </EditorLanguageProvider>
  )
}

/**
 * The editor's three columns (Q119b, docs/quizbuks/plans/Q119-sponsor-pages.md S9): the sections on the left with
 * their marks; in the middle each section, the open one in full and the others as a line of what they hold; on the
 * right what Takers see of the quiz in the language shown. In the main language the sections change the content; in
 * another one each text is written beside the original, the rest being the main language's.
 */
function QuizEditorBody({ draft, generation, stale, open, setOpen }: { draft: Draft; generation: number
  stale: boolean; open: SectionKey | null; setOpen: (key: SectionKey | null) => void }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const language = useEditorLanguage()
  const current = language?.current ?? draft.quiz.language
  const translating = current !== draft.quiz.language
  const { quiz, materials } = draft
  const sections: (EditorSection & { key: SectionKey })[] = [
    { key: 'quiz', title: t('editor.tabs.quiz'), mark: quiz.title.trim() !== '' ? 'done' : 'todo',
      summary: [quiz.title, quiz.translationLanguages.length > 0
        ? quiz.translationLanguages.map((l) => tQb(`languages.${l}`)).join(' · ') : null].filter(Boolean).join(' · ') },
    { key: 'materials', title: t('editor.tabs.materialsCount', { n: materials.length }),
      mark: materials.length > 0 ? 'done' : 'none',
      summary: materials.map((m) => m.title).filter(Boolean).slice(0, 3).join(' · ') },
    { key: 'questions', title: t('editor.tabs.questionsCount', { n: quiz.questionCount }),
      mark: quiz.questionCount > 0 ? 'done' : 'todo' },
    { key: 'products', title: t('products.quiz.tab'), mark: 'none' },
    { key: 'topics', title: t('editorPage.topics'), mark: 'none' },
    { key: 'versions', title: t('editor.tabs.versions'),
      mark: quiz.versionLabel && !quiz.changedSinceVersion ? 'done' : 'todo',
      summary: quiz.versionLabel ? (quiz.changedSinceVersion
        ? `${quiz.versionLabel} · ${t('quizzes.changedSinceVersion')}` : quiz.versionLabel) : t('quizzes.noVersion') },
  ]
  const body = (key: SectionKey) => {
    switch (key) {
      case 'quiz':
        return translating
          ? <HeadingInLanguage draft={draft} language={current} generation={generation} />
          : <><HeadingForm key={generation} quiz={quiz} /><LanguagesForm draft={draft} /></>
      case 'materials':
        return translating ? <MaterialsInLanguage draft={draft} language={current} />
          : <MaterialsPanel materials={materials} language={quiz.language} />
      case 'questions':
        return translating ? <QuestionsInLanguage draft={draft} language={current} generation={generation} />
          : <>
            {/* AI does not write a survey's questions (Q12, D-Q12-9). */}
            {quiz.kind !== 'SURVEY' && <AiQuestionsPanel quiz={quiz} materials={materials} />}
            <QuestionsPanel survey={quiz.kind === 'SURVEY'} language={quiz.language} count={quiz.questionCount} />
          </>
      case 'products':
        return <QuizProductsPanel quizId={quiz.quizId} />
      case 'topics':
        return <QuizTopicsField quiz={quiz} />
      case 'versions':
        return <VersionsPanel quizId={quiz.quizId} stale={stale} />
    }
  }
  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)_18rem] lg:items-start xl:grid-cols-[14rem_minmax(0,1fr)_20rem]">
      <aside className="lg:sticky lg:top-[calc(var(--qb-sticky-top,4rem)+1rem)]">
        <SectionOutline sections={sections} open={open} onOpen={(key) => setOpen(key as SectionKey)} />
      </aside>
      <div className="flex min-w-0 flex-col gap-3" data-testid="editor-sections" data-language={current}>
        {translating && (
          <div className="flex flex-col gap-3" data-testid="editor-translating">
            <p className="text-muted-foreground text-sm">
              {t('editorPage.inLanguage', { language: tQb(`languages.${current}`) })}
            </p>
            <AiTranslationStrip draft={draft} language={current} />
          </div>
        )}
        {sections.map((section) => (
          <SectionCard key={section.key} section={section} open={open === section.key}
            onToggle={() => setOpen(open === section.key ? null : section.key)}>
            {body(section.key)}
          </SectionCard>
        ))}
      </div>
      <TakerSees draft={draft} language={current} />
    </div>
  )
}

/** What Takers see of the quiz's card in the language shown (Q119b, the editor's right column). */
function TakerSees({ draft, language }: { draft: Draft; language: Draft['quiz']['language'] }) {
  const { t } = useTranslation(SPONSOR)
  const shown = draftIn(draft, language)
  return (
    <aside aria-labelledby="taker-sees-title" data-testid="editor-taker-sees" data-language={language}
      className="bg-card flex flex-col gap-3 rounded-2xl border p-4 lg:sticky lg:top-[calc(var(--qb-sticky-top,4rem)+1rem)]">
      <h2 id="taker-sees-title" className="text-muted-foreground text-sm font-semibold">{t('editorPage.takerSees')}</h2>
      <div className="overflow-hidden rounded-xl border">
        {shown.quiz.cover && <Thumbnail fileId={shown.quiz.cover} width={480} className="aspect-video w-full" />}
        <div className="flex flex-col gap-1.5 p-3" lang={language}>
          <p className="font-semibold" data-testid="taker-sees-title">{shown.quiz.title}</p>
          {shown.quiz.intro && <p className="text-muted-foreground line-clamp-4 text-sm whitespace-pre-line">{shown.quiz.intro}</p>}
        </div>
      </div>
    </aside>
  )
}
