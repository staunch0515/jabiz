import { QuizProductsPanel } from '../products/QuizProductsPanel'
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  cn,
  MarkdownView,
  notify,
  PageHeader,
  PageState,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { QB } from '../qb/messages'
import { Link, navigate } from '../qb/router'
import { isStale, publishVersion, readDraft, readQuestionRates, readQuizChanges, readVersions,
  searchTranslations, type LanguageStatus, type QuizChanges } from './api'
import { EditingProvider, formProblem, ProblemList, type Editing } from './editing'
import { HeadingForm, type LeaveHeading } from './HeadingForm'
import { QuizTopicsField } from '../topics/QuizTopicsField'
import { MaterialsPanel } from './MaterialsPanel'
import { draftQuery, QUIZZES_PATH, QUIZZES_QUERY, versionsQuery } from './paths'
import { QuestionsPanel, type ShownQuestion, useQuestionSummary } from './QuestionsPanel'
import { AiTranslationStrip, HeadingInLanguage, LanguagesForm, MaterialsInLanguage, QuestionsInLanguage,
  useLanguagesLeft } from './TranslationsPanel'
import { EditorLanguageProvider, LanguageSwitch, useEditorLanguage } from '../editor/EditorLanguage'
import { SectionOutline, type EditorSection, type SectionMark } from '../editor/EditorSections'
import { draftIn } from '../preview/model'
import { Thumbnail } from './ContentImage'
import type { Draft } from './api'
import { VersionsPanel } from './VersionsPanel'
import { beforeVersionLine, headerState, headingSummary, languageName, materialsSummary, optionLetter,
  productsSummary, questionsLine, topicsSummary, versionsSummary, type LanguageGap } from './editorSummary'
import { DotParts } from '../rows/DotParts'
import { readMyProducts, readMyQuizLinks } from '../products/api'
import { PRODUCTS_QUERY } from '../products/ProductsPage'
import { useTopicList } from '../topics/TopicParts'
import { topicName } from '../qb/topics'
import type { ContentLanguage } from '../qb/api'
import { previewOfQuiz } from '../preview/paths'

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
  const draft = useQuery({ queryKey: draftQuery(quizId), queryFn: () => readDraft(quizId) })
  // Q119o (S9): what the draft changed since its version, for the header ("草稿改了 1 处") and the versions' line.
  const versioned = (draft.data?.quiz.latestVersionNo ?? 0) > 0
  const changes = useQuery({ queryKey: [...QUIZZES_QUERY, 'changes', [quizId]], queryFn: () => readQuizChanges([quizId]),
    enabled: versioned })
  // One section open at a time (Q119b). S-2 (board S9): the questions first, as the board draws the page; the heading
  // is one line until opened.
  // Q119c (S14): the preview's "edit" links open the section they name (`?section=questions`).
  const [open, setShown] = useState<SectionKey | null>(() => {
    const asked = new URLSearchParams(window.location.search).get('section')
    return EDITOR_SECTIONS.includes(asked as SectionKey) ? asked as SectionKey : 'questions'
  })
  // S-2: the heading open and changed is saved before another section opens; refused, it stays open with the reason.
  const leaveHeading = useRef<LeaveHeading | null>(null)
  const setOpen = useCallback(async (key: SectionKey | null) => {
    const leave = leaveHeading.current
    if (leave && key !== 'quiz' && !(await leave())) return
    setShown(key)
  }, [])
  const revealQuestions = useCallback(() => void setOpen('questions'), [setOpen])
  const [stale, setStale] = useState(false)
  // Forms start from the quiz as read; a reload starts them again.
  const [generation, setGeneration] = useState(0)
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
              {/* S-2 (board S9): the state is a tag beside the title. */}
              <Badge variant="secondary" className="rounded-full font-sans text-sm" data-testid="editor-state"
                data-changed={quiz.latestVersionNo > 0 && quiz.changedSinceVersion ? 'true' : undefined}>
                {headerState(t, quiz, changes.data?.get(quiz.quizId))}
              </Badge>
            </span>
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {/* Q119b: the one switch of the texts' language, for every section; S-2: also for one language. */}
              <LanguageSwitch single />
              <Button asChild variant="outline">
                <Link to={previewOfQuiz(quiz.quizId)} data-testid="preview-open">{t('quizEditor.preview')}</Link>
              </Button>
              <Button disabled={version.isPending || stale} aria-busy={version.isPending || undefined}
                data-testid="save-version" onClick={() => version.mutate()}>
                {t('quizEditor.saveAs', { no: quiz.latestVersionNo + 1 })}
              </Button>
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
        <QuizEditorBody draft={draft.data} generation={generation} stale={stale} open={open} setOpen={setOpen}
          changes={changes.data?.get(quiz.quizId)} leaveHeading={leaveHeading} />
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

/** The most questions the "still missing" line names in a language before it counts them instead. */
const NAMED_QUESTIONS = 3

/**
 * Per other language, what it still lacks (S9 "英文的第 7 题"): the questions holding the gap when they are all of it
 * and few, else only how many texts.
 */
function useLanguageGaps(draft: Draft): LanguageGap[] {
  const left = useLanguagesLeft(draft)
  const languages = draft.quiz.translationLanguages.filter((l) => (left[l] ?? 0) > 0)
  const pages = useQuery({
    queryKey: [...QUIZZES_QUERY, 'translation-gaps', draft.quiz.quizId, languages, left],
    queryFn: () => Promise.all(languages.map((language) => searchTranslations({ quizId: draft.quiz.quizId, language,
      untranslated: true, offset: 0, limit: NAMED_QUESTIONS }))),
    enabled: languages.length > 0,
  })
  return languages.map((language, index) => {
    const count = left[language] ?? 0
    const page = pages.data?.[index]
    const pending = page?.items.reduce((sum, row) => sum + row.pending, 0) ?? 0
    const named = page && page.total <= NAMED_QUESTIONS && pending === count
    return { language, count, questionNos: named ? page.items.map((row) => row.no) : [] }
  })
}

/**
 * A closed section (Q119o, board S9): its name, the line of what it holds, and "改"; the button keeps the tabs' test id
 * (`tab-<key>`).
 */
function SummaryRow({ section, onOpen }: { section: EditorSection; onOpen: () => void }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <section id={`section-${section.key}`} data-testid={`editor-section-${section.key}`} data-open="false"
      className="scroll-mt-24">
      <h2 className="text-base">
        <button type="button" aria-expanded={false} data-testid={`tab-${section.key}`} onClick={onOpen}
          className={cn('bg-card hover:bg-accent/40 flex w-full items-center gap-3 rounded-2xl border px-5 py-4 text-left',
            'focus-visible:ring-ring outline-none focus-visible:ring-2')}>
          {/* One layout for every closed section (S9 at 390): the name and its line in one column, the line under the
              name when narrow, "改" at the right. */}
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-semibold">{section.title}</span>
            {section.summary && (
              <span className="text-muted-foreground min-w-0 flex-[1_1_16rem] text-sm font-normal break-words"
                data-testid={`summary-${section.key}`}>{section.summary}</span>
            )}
          </span>
          <span aria-hidden className="inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-sm font-medium">
            {t('quizEditor.edit')}
          </span>
        </button>
      </h2>
    </section>
  )
}

/**
 * The editor's three columns (Q119b; Q119o, board S9): on the left the sections with their marks (✓ nothing missing,
 * ! the next version waits on it) and what saving the next version still lacks; in the middle the open section in full
 * and the others as a line of what they hold with "改"; on the right what Takers see - the question open, on a phone,
 * else the quiz's card. In the main language the sections change the content; in another one each text is written
 * beside the original.
 */
function QuizEditorBody({ draft, generation, stale, open, setOpen, changes, leaveHeading }: { draft: Draft
  generation: number; stale: boolean; open: SectionKey | null; setOpen: (key: SectionKey | null) => Promise<void>
  changes: QuizChanges | undefined; leaveHeading: MutableRefObject<LeaveHeading | null> }) {
  const { t, i18n: { language: uiLanguage } } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const language = useEditorLanguage()
  const current = language?.current ?? draft.quiz.language
  const translating = current !== draft.quiz.language
  const { quiz, materials } = draft
  const [shown, setShown] = useState<ShownQuestion | null>(null)
  const onShown = useCallback((next: ShownQuestion | null) => setShown(next), [])
  // The place after the questions' section where its folded questions go (S9: "第 8 – 10 题" as a line of its own).
  const [foldSlot, setFoldSlot] = useState<HTMLDivElement | null>(null)
  const summary = useQuestionSummary(quiz.quizId)
  const versions = useQuery({ queryKey: versionsQuery(quiz.quizId), queryFn: () => readVersions(quiz.quizId),
    enabled: quiz.latestVersionNo > 0 })
  const products = useQuery({ queryKey: PRODUCTS_QUERY, queryFn: readMyProducts })
  const links = useQuery({ queryKey: ['qb', 'quiz-products', quiz.quizId], queryFn: () => readMyQuizLinks(quiz.quizId) })
  // Only for a quiz with a version that ran; the figures need `qb.stats.read`, without which none is shown.
  const rates = useQuery({ queryKey: [...QUIZZES_QUERY, 'question-rates', quiz.quizId],
    queryFn: () => readQuestionRates(quiz.quizId), enabled: quiz.latestVersionNo > 0 && quiz.kind !== 'SURVEY',
    retry: false })
  const { words, language: topicLanguage } = useTopicList()
  const gaps = useLanguageGaps(draft)

  const linked = [...new Set((links.data ?? []).map((link) => link.productId))]
  const productNames = linked.map((id) => products.data?.find((p) => p.productId === id)?.name).filter(Boolean) as string[]
  const topicNames = [...(quiz.topics ?? []).map((code) => topicName(code, words, topicLanguage)),
    ...(quiz.customTopics ?? [])]
  const questions = summary.data?.questionCount ?? quiz.questionCount
  const unmarked = quiz.kind === 'SURVEY' ? 0 : summary.data?.unmarked ?? 0
  const gapsLeft = gaps.some((gap) => gap.count > 0)
  const mark = (done: boolean, todo = false): SectionMark => (todo ? 'todo' : done ? 'done' : 'none')
  const sections: (EditorSection & { key: SectionKey })[] = [
    { key: 'quiz', title: t('quizEditor.sections.quiz'), mark: mark(true, quiz.title.trim() === ''),
      summary: headingSummary(t, quiz) },
    { key: 'materials', title: t('quizEditor.sections.materials'), mark: mark(materials.length > 0),
      summary: materialsSummary(t, materials) },
    { key: 'questions', title: t('quizEditor.sections.questions'),
      mark: mark(true, questions === 0 || unmarked > 0 || gapsLeft),
      // S9: closed, the same line the open section heads with ("10 题 · 每题 5 分，满分 50 · …").
      summary: <DotParts line={questionsLine(t, questions, summary.data, quiz.kind === 'SURVEY')} /> },
    { key: 'products', title: t('quizEditor.sections.products'), mark: mark(linked.length > 0),
      summary: productsSummary(t, productNames) },
    { key: 'topics', title: t('quizEditor.sections.topics'), mark: mark(topicNames.length > 0),
      summary: topicsSummary(t, topicNames) },
    { key: 'versions', title: t('quizEditor.sections.versions'), mark: mark(quiz.latestVersionNo > 0),
      summary: versionsSummary(t, quiz, versions.data ?? [], changes, uiLanguage) },
  ]
  const body = (key: SectionKey) => {
    switch (key) {
      case 'quiz':
        return translating
          ? <HeadingInLanguage draft={draft} language={current} generation={generation} />
          : <HeadingForm key={generation} quiz={quiz} leaveRef={leaveHeading} languages={<LanguagesForm draft={draft} />}
            onClose={() => {
              // Closed by its own "收起": saved already, nothing to ask again.
              leaveHeading.current = null
              void setOpen(null)
            }} />
      case 'materials':
        return translating ? <MaterialsInLanguage draft={draft} language={current} />
          : <MaterialsPanel materials={materials} language={quiz.language} />
      case 'questions':
        return translating ? <QuestionsInLanguage draft={draft} language={current} generation={generation} />
          : <QuestionsPanel survey={quiz.kind === 'SURVEY'} language={quiz.language} count={quiz.questionCount}
            quiz={quiz} materials={materials} rates={rates.data} onShown={onShown} foldSlot={foldSlot} />
      case 'products':
        return <QuizProductsPanel quizId={quiz.quizId} />
      case 'topics':
        return <QuizTopicsField quiz={quiz} />
      case 'versions':
        return <VersionsPanel quizId={quiz.quizId} stale={stale} />
    }
  }
  const before = beforeVersionLine(t, quiz.latestVersionNo + 1, { questions,
    summary: quiz.kind === 'SURVEY' ? undefined : summary.data, gaps, title: quiz.title })
  // The questions' panel heads its own section ("题目" with its line and buttons, S9); the others carry their name.
  const ownHeading = (key: SectionKey) => key === 'questions' && !translating
  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)_18rem] lg:items-start xl:grid-cols-[14rem_minmax(0,1fr)_20rem]">
      <aside className="flex flex-col gap-3 lg:sticky lg:top-[calc(var(--qb-sticky-top,4rem)+1rem)]">
        <SectionOutline sections={sections} open={open} onOpen={(key) => void setOpen(key as SectionKey)} />
        <p className="text-muted-foreground px-3 text-xs leading-relaxed" data-testid="editor-before-version">{before}</p>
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
        {sections.map((section) => open === section.key ? (
          <section key={section.key} id={`section-${section.key}`} data-testid={`editor-section-${section.key}`}
            data-open="true" aria-labelledby={`section-${section.key}-title`}
            className="bg-card flex scroll-mt-24 flex-col gap-6 rounded-2xl border px-5 py-5">
            {!ownHeading(section.key) && (
              <h2 id={`section-${section.key}-title`} className="text-lg font-bold">{section.title}</h2>
            )}
            {body(section.key)}
          </section>
        ) : <SummaryRow key={section.key} section={section} onOpen={() => void setOpen(section.key)} />).flatMap((node, index) =>
          sections[index].key === 'questions' && open === 'questions' && !translating
            ? [node, <div key="questions-fold" ref={setFoldSlot} className="contents" />] : [node])}
      </div>
      {shown && open === 'questions' && !translating
        ? <QuestionPhone shown={shown} total={Math.max(questions, shown.no)} timeLimitSec={quiz.timeLimitSec}
          language={current} />
        : <TakerSees draft={draft} language={current} />}
    </div>
  )
}

/**
 * The phone of the right column (board S9: a dark frame, 280 px wide): what Takers see in the Taker app.
 */
function Phone({ titleId, title, language, testId, children }: { titleId: string; title: string
  language: ContentLanguage; testId: string; children: ReactNode }) {
  return (
    <aside aria-labelledby={titleId} data-testid={testId} data-language={language}
      className="flex flex-col items-center gap-3 lg:sticky lg:top-[calc(var(--qb-sticky-top,4rem)+1rem)]">
      <h2 id={titleId} className="text-muted-foreground self-stretch text-center text-sm font-semibold">{title}</h2>
      <div className="bg-background border-foreground flex w-full max-w-[17.5rem] flex-col overflow-hidden rounded-[1.875rem]
        border-8" lang={language}>
        {children}
      </div>
    </aside>
  )
}

/**
 * The question open, as Takers see it while answering (Q119o, board S9's right column): on a phone, its place of how
 * many, the time limit, its text and options, "下一题".
 */
function QuestionPhone({ shown, total, timeLimitSec, language }: { shown: ShownQuestion; total: number
  timeLimitSec: number | null; language: ContentLanguage }) {
  const { t } = useTranslation(SPONSOR)
  const clock = timeLimitSec && timeLimitSec > 0
    ? `${Math.floor(timeLimitSec / 60)}:${String(timeLimitSec % 60).padStart(2, '0')}` : null
  return (
    <Phone titleId="question-phone-title" testId="editor-question-phone" language={language}
      title={t('quizEditor.phone.title', { no: shown.no, language: languageName(t, language) })}>
      <div className="text-muted-foreground flex items-center justify-between border-b px-3.5 pt-3.5 pb-2 text-xs font-semibold">
        <span data-testid="phone-progress">{shown.no} / {total}</span>
        {clock && <span data-testid="phone-clock">{clock}</span>}
      </div>
      <p className="p-3.5 font-semibold" data-testid="phone-stem">{shown.stem}</p>
      {/* Plain rows with a thin line and a circle, as the Taker app draws options (S9, as S14's phone). */}
      <ul className="flex flex-col">
        {shown.options.map((option, index) => (
          <li key={index} className="flex items-center gap-2.5 border-t px-3.5 py-3 text-sm" data-testid="phone-option">
            <span aria-hidden className="border-muted-foreground/60 size-4 shrink-0 rounded-full border-2" />
            <span>{optionLetter(index)}{'\u3000'}{option.text}</span>
          </li>
        ))}
      </ul>
      <div className="border-t px-3.5 pt-3 pb-4">
        <span className="bg-primary text-primary-foreground block rounded-full py-2 text-center text-sm font-semibold">
          {t('quizEditor.phone.next')}
        </span>
      </div>
    </Phone>
  )
}

/**
 * What Takers see of the quiz on its start page, in the language shown (S-2, the editor's right column while no
 * question is open): on the same phone, the cover, the title and the introduction rendered from its Markdown (never
 * its marks; raw HTML dropped), three lines as the start page shows before "展开全文".
 */
function TakerSees({ draft, language }: { draft: Draft; language: Draft['quiz']['language'] }) {
  const { t } = useTranslation(SPONSOR)
  const shown = draftIn(draft, language)
  return (
    <Phone titleId="taker-sees-title-label" testId="editor-taker-sees" language={language}
      title={t('quizEditor.phone.start', { language: languageName(t, language) })}>
      {shown.quiz.cover && <Thumbnail fileId={shown.quiz.cover} width={480} className="aspect-video w-full" />}
      <div className="flex flex-col gap-1.5 p-3.5">
        <p className="font-semibold" data-testid="taker-sees-title">{shown.quiz.title}</p>
        {shown.quiz.intro && (
          <div className="text-muted-foreground line-clamp-3 text-sm" data-testid="taker-sees-intro">
            <MarkdownView text={shown.quiz.intro} lang={language} />
          </div>
        )}
      </div>
      <div className="px-3.5 pt-1 pb-4">
        <span className="bg-primary text-primary-foreground block rounded-full py-2 text-center text-sm font-semibold">
          {t('quizEditor.phone.startButton')}
        </span>
      </div>
    </Phone>
  )
}
