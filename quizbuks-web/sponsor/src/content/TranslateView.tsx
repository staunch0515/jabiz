import { Button, Checkbox, cn, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from '@jabiz/ui'
import { i18n } from '@jabiz/client'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { createContext, useCallback, useContext, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AI_QUERY } from '../ai/AiQuestionsPanel'
import { acceptAiTranslations, type AiJob } from '../ai/api'
import { AiTranslatePanel, useAiTranslationJob } from '../ai/AiTranslatePanel'
import { useEditorLanguage } from '../editor/EditorLanguage'
import { SectionOutline, type EditorSection, type SectionMark } from '../editor/EditorSections'
import { SPONSOR } from '../messages'
import { readMySponsor, type ContentLanguage } from '../qb/api'
import { QB } from '../qb/messages'
import { fieldProblem } from '../qb/problems'
import { SPONSOR_QUERY } from '../profile/api'
import { readQuestionGroups, saveTranslations, searchTranslations, UNGROUPED, type Draft, type TranslationRow } from './api'
import './bank/messages'
import { formProblem, useEditing } from './editing'
import { QuestionPhone, TakerSees } from './EditorPhone'
import { languageName, optionLetter } from './editorSummary'
import {
  COVER_KEY,
  explanationKey,
  incompleteMaterials,
  INTRO_KEY,
  materialComplete,
  optionImageKey,
  optionTextKey,
  questionImageKey,
  sourceTexts,
  stemKey,
  textState,
  TITLE_KEY,
  translationsIn,
  variantOf,
  type TextState,
} from './languages'
import { LIMITS, TRANSLATION_PAGE } from './limits'
import { useKindLabel } from './MaterialsPanel'
import { ImagesList, MaterialsInLanguage, useHashes, useReadyJob, useTranslationProgress,
  type ImageRow } from './TranslationsPanel'
import { groupsQuery } from './paths'
import './editorMessages'
import './translateMessages'
import { InfoTip } from '../infotip/InfoTip'

/**
 * The quiz editor while another language is shown (board S9t, QuizEditTranslate, canvas MoDRs 1796781074-7c80): only
 * what is translated - the name, introduction and cover, the materials, the questions - each text of the base beside
 * its translation, by default only those missing or out of date; how far the language is; what Takers see in it.
 * Texts are saved one at a time when the box is left (`QB_TRANSLATION_SAVE`, the same text again to keep one whose
 * original changed: the save records the present original's hash), the AI's checked ones as the AI's
 * (`QB_AI_TRANSLATION_ACCEPT`). A language with texts to do is left out of the next version (Q73).
 */
export type TranslateSection = 'quiz' | 'materials' | 'questions'
type Filter = 'pending' | 'all'

const TEXT_LIMITS = { title: LIMITS.title, intro: LIMITS.intro, stem: LIMITS.stem, option: LIMITS.option,
  explanation: LIMITS.explanation }

/** In a Chinese or Japanese sentence, no space between a name and the words around it unless the name is Latin. */
export function tidy(text: string): string {
  return text.replace(/([\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]) (?=[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef])/g, '$1')
}

/** Question numbers as ranges: 1–6、8–10. */
export function ranges(nos: readonly number[], and: string): string {
  const sorted = [...new Set(nos)].sort((a, b) => a - b)
  const parts: string[] = []
  for (let i = 0; i < sorted.length; i++) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++
    parts.push(j > i ? `${sorted[i]}–${sorted[j]}` : String(sorted[i]))
    i = j
  }
  return parts.join(and)
}

/** One text of the base and its translation, as a row of the side-by-side tables. */
export interface Pair {
  key: string
  what: string
  source: string
  maxLength: number
  rows: number
  state: TextState
  saved: string | null
}

/** A text saved on this page since the texts were read: its translation and state now. */
interface Saved {
  text: string
  state: TextState
}

interface Store {
  language: ContentLanguage
  typed: Record<string, string>
  type: (key: string, text: string) => void
  saved: Record<string, Saved>
  errors: Record<string, string>
  busy: Record<string, boolean>
  /** Saves a text as the Sponsor's (the same text again keeps one whose original changed). */
  save: (key: string, text: string) => void
  ai: AiJob | null
  suggestions: Map<string, { no: number; text: string }>
  /** AI suggestions put in the box, and whether each was checked. */
  used: Record<string, boolean>
  use: (keys: string[]) => void
  check: (key: string, checked: boolean) => void
  /** The question whose box was last entered, for the phone. */
  focused: number | null
  setFocused: (no: number | null) => void
}

const StoreContext = createContext<Store | null>(null)
const useStore = () => useContext(StoreContext)!

/** The record without one key. */
function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([k]) => k !== key))
}

/** A row's translation and state now: what this page saved, else what was read. */
function current(store: Store, pair: Pair): { text: string; state: TextState } {
  const saved = store.saved[pair.key]
  return saved ? saved : { text: pair.saved ?? '', state: pair.state }
}

function useStoreValue(language: ContentLanguage): Store {
  const { t } = useTranslation(SPONSOR)
  const editing = useEditing()
  const queryClient = useQueryClient()
  const ai = useReadyJob(editing.quizId, language)
  const [typed, setTyped] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState<Record<string, Saved>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<Record<string, boolean>>({})
  const [used, setUsed] = useState<Record<string, boolean>>({})
  const [focused, setFocused] = useState<number | null>(null)
  // One save at a time, each with the revision the one before it left.
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  const suggestions = useMemo(() => new Map((ai?.translations ?? []).map((c) => [c.key, { no: c.no, text: c.text }])),
    [ai])

  const run = useCallback((key: string, text: string, work: () => Promise<{ revision: number }>) => {
    setBusy((b) => ({ ...b, [key]: true }))
    const next = chain.current.then(work).then(async (output) => {
      await editing.edited(output as Parameters<typeof editing.edited>[0])
      setSaved((s) => ({ ...s, [key]: { text, state: text.trim() === '' ? 'missing' : 'done' } }))
      setErrors((e) => without(e, key))
    }, (error: unknown) => {
      editing.failed(error)
      const reason = fieldProblem(error, 'entries[0].text') ?? fieldProblem(error, 'translations[0].text')
        ?? formProblem(error, []).join(' ')
      if (reason) setErrors((e) => ({ ...e, [key]: t('translate.saveFailed', { reason }) }))
    }).finally(() => setBusy((b) => ({ ...b, [key]: false })))
    chain.current = next
  }, [editing, t])

  const save = useCallback((key: string, text: string) => {
    if (editing.stale) return
    run(key, text, () => saveTranslations(editing.quizId, language,
      [{ key, text: text.trim() === '' ? null : text }], editing.revision()))
  }, [editing, language, run])

  const check = useCallback((key: string, checked: boolean) => {
    setUsed((u) => ({ ...u, [key]: checked }))
    const suggestion = suggestions.get(key)
    if (!checked || !ai || !suggestion || editing.stale) return
    const text = typed[key] ?? suggestion.text
    run(key, text, async () => {
      const output = await acceptAiTranslations(ai.aiJobId, editing.quizId,
        [{ candidateNo: suggestion.no, text, reviewed: true as const }], editing.revision())
      await queryClient.invalidateQueries({ queryKey: AI_QUERY })
      return output
    })
  }, [ai, editing, queryClient, run, suggestions, typed])

  return {
    language, typed, saved, errors, busy, save, ai, suggestions, used, check, focused, setFocused,
    type: (key, text) => {
      setTyped((v) => ({ ...v, [key]: text }))
      // A suggestion changed is the Sponsor's own text.
      if (key in used && text !== suggestions.get(key)?.text) {
        setUsed((u) => without(u, key))
      }
    },
    use: (keys) => {
      setTyped((v) => ({ ...v, ...Object.fromEntries(keys.map((k) => [k, suggestions.get(k)!.text])) }))
      setUsed((u) => ({ ...u, ...Object.fromEntries(keys.map((k) => [k, false])) }))
    },
  }
}

/** The AI's suggestions for these rows that are still worth showing (not put in the box, not already saved). */
function usable(store: Store, pairs: Pair[]): string[] {
  return pairs.filter((pair) => {
    const suggestion = store.suggestions.get(pair.key)
    return suggestion && !(pair.key in store.used) && suggestion.text !== current(store, pair).text
  }).map((pair) => pair.key)
}

/** One row: what it is, the base's text, and the translation's box under which what to do about it. */
function PairRow({ pair, questionNo }: { pair: Pair; questionNo: number | null }) {
  const { t } = useTranslation(SPONSOR)
  const store = useStore()
  const id = useId()
  const names = useNames(store.language)
  const now = current(store, pair)
  const value = store.typed[pair.key] ?? now.text
  const suggestion = store.suggestions.get(pair.key)
  const pending = now.state === 'missing' || now.state === 'stale'
  const stale = now.state === 'stale'
  const error = store.errors[pair.key]
  const inUse = pair.key in store.used
  return (
    <div role="row" data-testid="translation-text" data-key={pair.key} data-state={now.state}
      className={cn('flex flex-col gap-2 border-b px-3.5 py-2.5 last:border-b-0 sm:flex-row sm:items-start sm:gap-3.5',
        pending && 'bg-qb-desk-warn/30')}>
      <span role="rowheader" className="text-sm font-semibold sm:w-16 sm:shrink-0 sm:pt-2">{pair.what}</span>
      <span role="cell" className="min-w-0 text-sm leading-relaxed whitespace-pre-line sm:flex-1 sm:pt-2"
        data-testid="translation-source">
        {pair.source}
        {stale && <span className="text-warning block text-xs font-semibold">{t('translate.changed')}</span>}
      </span>
      <span role="cell" className="flex min-w-0 flex-col gap-1.5 sm:flex-1">
        <Textarea id={id} rows={pair.rows} value={value} maxLength={pair.maxLength} lang={store.language}
          aria-label={t('translate.input', { what: pair.what, language: names.language })}
          placeholder={t('translate.placeholder')} aria-invalid={error ? true : undefined}
          aria-busy={store.busy[pair.key] || undefined} data-testid="translation-input"
          // Board S9t: what is still to do has the alert border (the theme's input rule would win over a plain class).
          className={cn('min-h-0 resize-y', pending && 'border-qb-desk-alert!')}
          onFocus={() => questionNo !== null && store.setFocused(questionNo)}
          onChange={(event) => store.type(pair.key, event.target.value)}
          onBlur={() => {
            if (value === now.text) return
            // A suggestion put in the box is saved once checked, as the AI's.
            if (inUse && value === suggestion?.text) return
            store.save(pair.key, value)
          }} />
        {error && <p className="text-destructive text-sm" data-testid="translation-error">{error}</p>}
        {stale && (
          <span className="flex items-start justify-between gap-2">
            <span className="text-warning min-w-0 flex-1 text-xs leading-normal" data-testid="translation-stale-note">
              {tidy(t('translate.staleNote', { base: names.base, language: names.language }))}
            </span>
            <Button type="button" size="sm" variant="outline" className="h-8 shrink-0 rounded-full"
              disabled={store.busy[pair.key]} data-testid="translation-keep"
              onClick={() => store.save(pair.key, now.text)}>
              {tidy(t('translate.keep', { language: names.language }))}
            </Button>
          </span>
        )}
        {suggestion && !inUse && suggestion.text !== now.text && (
          <span className="bg-muted/50 flex flex-col gap-1 rounded-md p-2" data-testid="ai-suggestion">
            <span className="text-muted-foreground text-xs">{t('ai.translate.candidate')}</span>
            <span className="text-sm whitespace-pre-line" lang={store.language}>{suggestion.text}</span>
            <Button type="button" size="sm" variant="outline" className="w-fit" data-testid="ai-suggestion-use"
              onClick={() => store.use([pair.key])}>{t('ai.translate.use')}</Button>
          </span>
        )}
        {inUse && (
          <span className="flex items-center gap-2">
            <Checkbox id={`${id}-reviewed`} checked={store.used[pair.key]} data-testid="ai-suggestion-reviewed"
              disabled={store.busy[pair.key]}
              onCheckedChange={(checked) => store.check(pair.key, checked === true)} />
            <Label htmlFor={`${id}-reviewed`} className="font-normal">{t('ai.translate.reviewed')}</Label>
          </span>
        )}
      </span>
    </div>
  )
}

/** The names a sentence uses: the base's and the language's in the page's language, and the language's own. */
/**
 * Decision 1 (aced): where the products' translations are written, behind an ⓘ after the editor's title while another
 * language is open (the sentence was under the outline on S9t).
 */
export function TranslateTitleTip({ title }: { title: string }) {
  const { t } = useTranslation(SPONSOR)
  const editing = useEditorLanguage()
  const sponsor = useQuery({ queryKey: SPONSOR_QUERY, queryFn: readMySponsor })
  const language = editing?.current ?? editing?.base
  const names = useNames(language ?? 'zh')
  if (!editing || !language || language === editing.base) return null
  const company = sponsor.data?.company?.trim() || t('shell.areas.company')
  return (
    <InfoTip label={title} testId="translate-elsewhere">
      {tidy(t('translate.elsewhere', { language: names.language, company }))}
    </InfoTip>
  )
}

function useNames(language: ContentLanguage) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const editing = useEditorLanguage()
  const base = editing?.base ?? language
  return { base: languageName(t, base), language: languageName(t, language), name: tQb(`languages.${language}`),
    baseName: tQb(`languages.${base}`) }
}

/** The rows of one table with its column heads (S9t: "中文（原文） | English"). */
function PairTable({ label, pairs, questionNo }: { label: string; pairs: Pair[]; questionNo: number | null }) {
  const { t } = useTranslation(SPONSOR)
  const store = useStore()
  const names = useNames(store.language)
  return (
    <div role="table" aria-label={tidy(label)} className="flex flex-col">
      <div role="row" className="text-muted-foreground hidden gap-3.5 border-b px-3.5 py-2 text-xs font-semibold sm:flex">
        <span role="columnheader" className="w-16 shrink-0"><span className="sr-only">{t('translate.part')}</span></span>
        <span role="columnheader" className="flex-1">{t('translate.source', { base: names.baseName })}</span>
        <span role="columnheader" className="flex-1">{names.name}</span>
      </div>
      {pairs.map((pair) => <PairRow key={pair.key} pair={pair} questionNo={questionNo} />)}
    </div>
  )
}

/** A question's texts as rows: its text, its options' (A, B …) and its explanation, those the base has. */
export function pairsOf(row: TranslationRow, what: (part: 'stem' | 'explanation') => string): Pair[] {
  const blank = (text: string | null) => !text || text.trim() === ''
  return [
    ...(blank(row.stem) ? [] : [{ key: stemKey(row.questionId), what: what('stem'), source: row.stem!,
      maxLength: LIMITS.stem, rows: 1, state: row.stemState as TextState, saved: row.stemText }]),
    ...row.options.filter((o) => !blank(o.text)).map((o): Pair => ({ key: optionTextKey(o.optionId),
      what: optionLetter(o.no - 1), source: o.text!, maxLength: LIMITS.option, rows: 1, state: o.state as TextState,
      saved: o.translation })),
    ...(blank(row.explanation) ? [] : [{ key: explanationKey(row.questionId), what: what('explanation'),
      source: row.explanation!, maxLength: LIMITS.explanation, rows: 3, state: row.explanationState as TextState,
      saved: row.explanationText }]),
  ]
}

/** How many of the rows are out of date and how many missing, now. */
function counts(store: Store, pairs: Pair[]) {
  const states = pairs.map((pair) => current(store, pair).state)
  return { stale: states.filter((s) => s === 'stale').length, missing: states.filter((s) => s === 'missing').length }
}

/** One question: its number and what it lacks, its texts side by side, and its own images in the language. */
function QuestionTable({ row }: { row: TranslationRow }) {
  const { t } = useTranslation(SPONSOR)
  const store = useStore()
  const names = useNames(store.language)
  const pairs = pairsOf(row, (part) => t(`translate.rows.${part}`))
  const { stale, missing } = counts(store, pairs)
  const images: ImageRow[] = [
    ...(row.image ? [{ key: questionImageKey(row.questionId), base: row.image, own: row.ownImage,
      what: t('translations.questionImage', { n: row.no }) }] : []),
    ...row.options.flatMap((o) => o.image ? [{ key: optionImageKey(o.optionId), base: o.image, own: o.ownImage,
      what: t('translations.optionImage', { n: row.no, m: o.no }) }] : []),
  ]
  const lacks = [stale > 0 ? t('translate.questionStale', { count: stale }) : null,
    missing > 0 ? t('translate.questionMissing', { count: missing }) : null].filter(Boolean)
  return (
    <div className="overflow-hidden rounded-xl border" data-testid="translate-question" data-no={row.no}>
      <div className="bg-background flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3.5 py-2.5">
        <h3 className="flex-1 text-[0.9375rem] font-bold">{t('translate.question', { no: row.no })}</h3>
        <span className={cn('text-sm font-semibold', lacks.length > 0 ? 'text-warning' : 'text-success')}
          data-testid="translate-question-state">
          {lacks.length > 0 ? lacks.join(' · ') : t('translate.questionDone')}
        </span>
      </div>
      <PairTable label={t('translate.table', { no: row.no, base: names.base, language: names.language })}
        pairs={pairs} questionNo={row.no} />
      {images.length > 0 && (
        <div className="flex flex-col gap-2 border-t p-3.5" data-testid="translation-page-images">
          <h4 className="text-sm font-semibold">{t('translate.images', { no: row.no })}</h4>
          <ImagesList language={store.language} images={images} />
        </div>
      )}
    </div>
  )
}

/** "全部" in the group choice: no group asked for. */
const ALL_GROUPS = 'all'

/** The questions' page as read, kept while the page saves (only a new filter, page or reload reads it again). */
function useQuestionPage(quizId: string, language: ContentLanguage, filter: Filter, group: string | null, page: number,
  generation: number) {
  return useQuery({
    queryKey: ['qb', 'translate-view', quizId, language, filter, group, page, generation],
    queryFn: () => searchTranslations({ quizId, language, untranslated: filter === 'pending', groupId: group,
      offset: page * TRANSLATION_PAGE, limit: TRANSLATION_PAGE }),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })
}

/** The title and introduction as rows (those the base has). */
function headingPairs(draft: Draft, language: ContentLanguage, hashes: ReturnType<typeof useHashes>,
  what: (part: 'title' | 'intro') => string): Pair[] {
  const saved = translationsIn(draft, language)
  return sourceTexts({ ...draft, questions: [] }, TEXT_LIMITS)
    .filter((s) => s.text && s.text.trim() !== '')
    .map((s) => ({ key: s.key, what: what(s.key === TITLE_KEY ? 'title' : 'intro'), source: s.text!,
      maxLength: s.maxLength, rows: s.key === INTRO_KEY ? 3 : 1,
      state: hashes ? textState(s, saved.get(s.key), hashes) : 'missing', saved: saved.get(s.key)?.text ?? null }))
}

/** A part not open: its name, its line and a button (「改」, or 「看」 for what is done). */
function FoldedRow({ sectionKey, name, summary, action, onOpen, testId }: { sectionKey: string; name: string
  summary: ReactNode; action: string; onOpen: () => void; testId: string }) {
  return (
    <section id={`section-${sectionKey}`} data-testid={`editor-section-${sectionKey}`} data-open="false"
      className="scroll-mt-24">
      <h2 className="text-base">
        <button type="button" aria-expanded={false} data-testid={testId} onClick={onOpen}
          className={cn('bg-card hover:bg-accent/40 flex w-full items-center gap-3 rounded-2xl border px-5 py-4 text-left',
            'focus-visible:ring-ring outline-none focus-visible:ring-2')}>
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="font-semibold sm:w-32 sm:shrink-0">{name}</span>
            <span className="text-muted-foreground min-w-0 flex-[1_1_16rem] text-sm font-normal break-words"
              data-testid={`summary-${sectionKey}`}>{summary}</span>
          </span>
          <span aria-hidden className="text-primary inline-flex shrink-0 items-center text-sm font-bold">
            {action}
          </span>
        </button>
      </h2>
    </section>
  )
}

/** A part open: its name in the language, a line, and its body. */
function OpenSection({ sectionKey, title, line, tip, children }: { sectionKey: string; title: string; line?: ReactNode
  /** S0i: what the section is about, behind an ⓘ after its title. */
  tip?: ReactNode
  children: ReactNode }) {
  return (
    <section id={`section-${sectionKey}`} data-testid={`editor-section-${sectionKey}`} data-open="true"
      aria-labelledby={`section-${sectionKey}-title`}
      className="bg-card border-primary flex scroll-mt-24 flex-col gap-3.5 rounded-2xl border-2 p-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5">
        <h2 className="flex flex-1 items-center text-xl font-extrabold" data-testid={`tab-${sectionKey}`}>
          <span id={`section-${sectionKey}-title`}>{title}</span>
          {tip && <InfoTip label={title} testId={`translate-${sectionKey}-tip`}>{tip}</InfoTip>}
        </h2>
        {line && <span className="text-muted-foreground text-sm" data-testid={`line-${sectionKey}`}>{line}</span>}
      </div>
      {children}
    </section>
  )
}

/**
 * The editor's three columns in another language (S9t): on the left only the parts translated, each with what it
 * lacks, where products are translated, and what a version saved now leaves out; in the middle how far the language
 * is, the filter and the AI, the parts (one open) and what is done folded; on the right the question as Takers see it
 * in the language.
 */
export function TranslateEditor({ draft, language, generation, open, onOpen }: { draft: Draft
  language: ContentLanguage; generation: number; open: TranslateSection | null
  onOpen: (key: TranslateSection) => void }) {
  const store = useStoreValue(language)
  return (
    <StoreContext.Provider value={store}>
      <TranslateColumns draft={draft} language={language} generation={generation} open={open} onOpen={onOpen} />
    </StoreContext.Provider>
  )
}

function TranslateColumns({ draft, language, generation, open, onOpen }: { draft: Draft
  language: ContentLanguage; generation: number; open: TranslateSection | null
  onOpen: (key: TranslateSection) => void }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const store = useStore()
  const names = useNames(language)
  const switcher = useEditorLanguage()
  const kindLabel = useKindLabel()
  const { quiz, materials } = draft
  const progress = useTranslationProgress(draft).data?.find((p) => p.language === language)
  const job = useAiTranslationJob(quiz.quizId).data ?? null
  const sentence = (key: string, values: Record<string, unknown>) => tidy(t(key, values))

  // The name and introduction (from the draft), and their states by the base's hashes.
  const headingTexts = useMemo(() => sourceTexts({ ...draft, questions: [] }, TEXT_LIMITS), [draft])
  const hashes = useHashes(headingTexts)
  const heading = headingPairs(draft, language, hashes, (part) => t(`translate.rows.${part}`))
  const headingStates = heading.map((pair) => current(store, pair).state)
  const headingLeft = hashes ? headingStates.filter((s) => s === 'missing' || s === 'stale').length : 0

  const textsLeft = progress ? progress.missing + progress.stale : null
  const questionsLeft = textsLeft === null ? null : Math.max(0, textsLeft - headingLeft)
  const left = switcher?.left[language] ?? 0
  const incomplete = incompleteMaterials(draft, language).length
  const inBase = materials.filter((m) => !variantOf(draft, m, language)).length

  // S9t: only what needs doing at first; everything when nothing does. Decided once, when the counts first arrive:
  // translating the last text keeps its row where it is rather than switching to everything.
  // QB2: "去翻译" without "只看还没译的" asks for every question (`?filter=all`).
  const [chosen, setChosen] = useState<Filter | null>(
    () => (new URLSearchParams(window.location.search).get('filter') === 'all' ? 'all' : null))
  if (chosen === null && textsLeft !== null) setChosen(textsLeft === 0 ? 'all' : 'pending')
  const filter: Filter = chosen ?? 'pending'
  const [page, setPage] = useState(0)
  const choose = (next: Filter) => {
    setChosen(next)
    setPage(0)
    onOpen('questions')
  }
  // QB2: one group's questions only (opened from the bank page with its group chosen: `?group=`); null for all.
  const [group, setGroup] = useState<string | null>(() => new URLSearchParams(window.location.search).get('group'))
  const groups = useQuery({ queryKey: groupsQuery(quiz.quizId), queryFn: () => readQuestionGroups(quiz.quizId) })
  const groupList = groups.data?.groups ?? []
  const chooseGroup = (next: string) => {
    setGroup(next === ALL_GROUPS ? null : next)
    setPage(0)
    onOpen('questions')
  }
  const list = useQuestionPage(quiz.quizId, language, filter, group, page, generation)
  const rows = list.data?.items ?? []
  const total = list.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / TRANSLATION_PAGE))
  const what = (part: 'stem' | 'explanation') => t(`translate.rows.${part}`)
  const pendingNos = rows.filter((row) => {
    const { stale, missing } = counts(store, pairsOf(row, what))
    return stale + missing > 0
  }).map((row) => row.no)

  const mark = (todo: boolean, done: boolean): SectionMark => (todo ? 'todo' : done ? 'done' : 'none')
  const sections: (EditorSection & { key: TranslateSection })[] = [
    { key: 'quiz', title: t('quizEditor.sections.quiz'), mark: mark(headingLeft > 0, hashes !== null),
      note: headingLeft > 0 ? t('translate.left', { count: headingLeft }) : undefined },
    { key: 'materials', title: t('quizEditor.sections.materials'), mark: mark(incomplete > 0, materials.length > 0),
      note: incomplete > 0 ? t('translate.materialsIncomplete', { count: incomplete })
        : inBase > 0 ? t('translate.materialsBase', { count: inBase, base: names.base }) : undefined },
    { key: 'questions', title: t('quizEditor.sections.questions'),
      mark: mark((questionsLeft ?? 0) > 0, questionsLeft === 0),
      note: (questionsLeft ?? 0) > 0 ? t('translate.left', { count: questionsLeft }) : undefined },
  ]

  // The name's line: the translated name, the introduction, the cover.
  const own = translationsIn(draft, language)
  const titlePair = heading.find((pair) => pair.key === TITLE_KEY)
  const introPair = heading.find((pair) => pair.key === INTRO_KEY)
  const titleNow = titlePair ? current(store, titlePair) : null
  const introState = introPair ? current(store, introPair).state : null
  const headingLine = [
    !titleNow || titleNow.state === 'missing' ? t('translate.heading.titleMissing')
      : titleNow.state === 'stale' ? t('translate.heading.titleStale', { title: titleNow.text }) : titleNow.text,
    introState === 'done' ? t('translate.heading.introDone') : introState === 'missing'
      ? t('translate.heading.introMissing') : introState === 'stale' ? t('translate.heading.introStale') : null,
    quiz.cover ? (own.get(COVER_KEY)?.image ? sentence('translate.heading.coverOwn', { language: names.language })
      : sentence('translate.heading.coverBase', { base: names.base })) : null,
  ].filter(Boolean).join(' · ')

  // The materials' line: by kind, those with their own version in the language and those shown in the base's.
  const kinds = [...new Set(materials.map((m) => m.kind))]
  const materialsLine = materials.length === 0 ? t('translate.materials.none') : kinds.flatMap((kind) => {
    const ofKind = materials.filter((m) => m.kind === kind)
    const owns = ofKind.map((m) => variantOf(draft, m, language)).filter((v) => v !== undefined)
    const bases = ofKind.length - owns.length
    const values = { kind: kindLabel(kind), language: names.language, base: names.base, name: names.name }
    return [
      ...(owns.some((v) => !materialComplete(v!)) ? [sentence('translate.materials.incomplete', values)]
        : owns.length > 0 ? [sentence(owns.length === 1 ? 'translate.materials.ownOne' : 'translate.materials.ownMany',
          { ...values, count: owns.length })] : []),
      ...(bases > 0 ? [sentence(bases === 1 ? 'translate.materials.baseOne' : 'translate.materials.baseMany',
        { ...values, count: bases })] : []),
    ]
  }).join(' · ')

  // What is done, folded under the questions while only what needs doing is shown.
  const allPendingKnown = list.data !== undefined && total <= TRANSLATION_PAGE
  const doneQuestions = allPendingKnown
    ? Array.from({ length: quiz.questionCount }, (_, i) => i + 1).filter((no) => !pendingNos.includes(no)) : []
  const doneHeading = heading.filter((pair) => current(store, pair).state === 'done').map((pair) => pair.what)
  const doneLine = [
    doneQuestions.length > 0 ? t('translate.doneQuestions', { ranges: ranges(doneQuestions, t('translate.and')) }) : null,
    doneHeading.length > 0 ? doneHeading.join(t('translate.and')) : null,
    progress ? t('translate.doneTotal', { count: progress.done }) : null,
  ].filter(Boolean).join(' · ') + t('translate.doneTail')

  const others = [switcher?.base ?? quiz.language, ...(switcher?.languages ?? [])
    .filter((l) => l !== language && l !== (switcher?.base ?? quiz.language) && (switcher?.left[l] ?? 0) === 0)]
    .map((l) => tQb(`languages.${l}`))

  const shownNo = store.focused !== null && rows.some((row) => row.no === store.focused) ? store.focused
    : (rows.find((row) => pendingNos.includes(row.no)) ?? rows[0])?.no ?? null
  const shownRow = rows.find((row) => row.no === shownNo)

  const pendingLine = filter === 'pending' && total > 0
    ? (total <= 5 && allPendingKnown ? t('translate.onlyPendingNos', { nos: rows.map((r) => r.no).join(t('translate.and')) })
      : t('translate.onlyPendingCount', { count: total }))
    : null
  const questionsLine = [t('translate.questions', { count: quiz.questionCount }), pendingLine].filter(Boolean)
    .join(' · ')
  const shownPairs = rows.flatMap((row) => pairsOf(row, what))
  const suggested = usable(store, shownPairs)

  const body = (key: TranslateSection) => {
    switch (key) {
      case 'quiz':
        return (
          <div className="flex flex-col gap-4" data-testid="translations">
            {heading.length > 0 && (
              <div className="overflow-hidden rounded-xl border">
                <PairTable label={t('translate.headingTable', { base: names.base, language: names.language })}
                  pairs={heading} questionNo={null} />
              </div>
            )}
            <ImagesList language={language} images={[{ key: COVER_KEY, base: quiz.cover,
              own: own.get(COVER_KEY)?.image ?? null, what: t('translations.cover') }]} />
          </div>
        )
      case 'materials':
        return <MaterialsInLanguage draft={draft} language={language} />
      case 'questions':
        return (
          <div className="flex flex-col gap-3.5" data-testid="translation-questions">
            {suggested.length > 0 && (
              <Button type="button" variant="outline" size="sm" className="w-fit" data-testid="ai-translate-use-all"
                onClick={() => store.use(suggested)}>{t('translations.useAllPage')}</Button>
            )}
            {list.data && rows.length === 0 && (
              <p className="text-muted-foreground text-sm" data-testid="translations-no-questions">
                {filter === 'pending' ? t('translations.nothingPending') : t('questions.none')}
              </p>
            )}
            {rows.map((row) => <QuestionTable key={row.questionId} row={row} />)}
            {pages > 1 && (
              <nav aria-label={t('bank.pages')} className="flex flex-wrap items-center gap-2" data-testid="translations-pages">
                <Button variant="outline" size="sm" disabled={page === 0} data-testid="translations-previous"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}>
                  <ChevronLeft aria-hidden />
                  {t('bank.previous')}
                </Button>
                <span className="text-sm" aria-live="polite" data-testid="translations-page">
                  {t('bank.pageOf', { page: page + 1, pages })}
                </span>
                <Button variant="outline" size="sm" disabled={page + 1 >= pages} data-testid="translations-next"
                  onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}>
                  {t('bank.next')}
                  <ChevronRight aria-hidden />
                </Button>
              </nav>
            )}
            {filter === 'pending' && (
              <Button type="button" variant="outline" className="w-fit rounded-full" data-testid="translate-show-all"
                onClick={() => choose('all')}>
                {sentence('translate.showAll', { count: quiz.questionCount, language: names.language })}
              </Button>
            )}
          </div>
        )
    }
  }

  const summaries: Record<TranslateSection, string> = {
    quiz: headingLine,
    materials: materialsLine,
    questions: questionsLeft ? t('translate.left', { count: questionsLeft }) : t('translate.questions',
      { count: quiz.questionCount }),
  }

  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)_18rem] lg:items-start xl:grid-cols-[14rem_minmax(0,1fr)_20rem]">
      <aside className="flex flex-col gap-3 lg:sticky lg:top-[calc(var(--qb-sticky-top,4rem)+1rem)]">
        <SectionOutline sections={sections} open={open} onOpen={(key) => onOpen(key as TranslateSection)}
          label={t('translate.outline', { name: names.name })} />
        {left > 0 && (
          <p className="text-warning px-3 text-sm leading-relaxed" data-testid="translate-left-out">
            {sentence('translate.leftOut', { name: names.name, count: left, no: quiz.latestVersionNo + 1,
              others: others.join(t('translate.and')) })}
          </p>
        )}
      </aside>
      <div className="flex min-w-0 flex-col gap-3" data-testid="editor-sections" data-language={language}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="translate-view">
          <span className="flex-[1_1_15rem] text-[0.9375rem]" data-testid="translate-line">
            {progress ? (
              <>
                {t('translate.lineHead', { name: names.name })}
                <b>{t('translate.places', { count: progress.missing + progress.stale + progress.done })}</b>
                {t('translate.lineDone', { count: progress.done })}
                {' · '}{t('translate.lineMissing', { count: progress.missing })}
                {' · '}{t('translate.lineStale', { count: progress.stale })}
              </>
            ) : t('translate.lineHead', { name: names.name })}
          </span>
          <div role="group" aria-label={t('translate.filter')} className="flex gap-1.5">
            {(['all', 'pending'] as const).map((value) => (
              <Button key={value} type="button" size="sm" aria-pressed={filter === value}
                variant={filter === value ? 'default' : 'outline'} data-testid={`translate-filter-${value}`}
                className={cn('h-8 rounded-full', filter === value && 'bg-foreground text-background hover:bg-foreground/90')}
                onClick={() => choose(value)}>
                {value === 'all' ? t('translate.all') : t('translate.pending', { count: textsLeft ?? 0 })}
              </Button>
            ))}
          </div>
          {(groupList.length > 0 || group !== null) && (
            <Select value={group ?? ALL_GROUPS} onValueChange={chooseGroup}>
              <SelectTrigger size="sm" aria-label={t('bankPage.translateDialog.group')} className="h-8 w-40"
                data-testid="translate-group"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_GROUPS}>{t('bankPage.groups.all')}</SelectItem>
                {groupList.map((g) => <SelectItem key={g.groupId} value={g.groupId}>{g.name}</SelectItem>)}
                <SelectItem value={UNGROUPED}>{t('bankPage.groups.ungrouped')}</SelectItem>
              </SelectContent>
            </Select>
          )}
          <AiTranslatePanel bare language={language} job={job}
            generateLabel={textsLeft ? t('translate.ai', { count: textsLeft }) : undefined} />
        </div>
        {sections.map((section) => open === section.key ? (
          <OpenSection key={section.key} sectionKey={section.key}
            title={t('translate.section', { section: section.title, name: names.name })}
            line={section.key === 'questions' ? questionsLine : undefined}
            // S0i (S9t): the length limits and when a text is saved, behind the 「题目 · English」 ⓘ.
            tip={section.key === 'questions' ? t('translate.limits', { stem: LIMITS.stem.toLocaleString(i18n.language),
              option: LIMITS.option.toLocaleString(i18n.language),
              explanation: LIMITS.explanation.toLocaleString(i18n.language) }) : undefined}>
            {body(section.key)}
          </OpenSection>
        ) : (
          <FoldedRow key={section.key} sectionKey={section.key} testId={`tab-${section.key}`} name={section.title}
            summary={summaries[section.key]} action={t('quizEditor.edit')} onOpen={() => onOpen(section.key)} />
        ))}
        {filter === 'pending' && (progress?.done ?? 0) > 0 && (
          <FoldedRow sectionKey="done" testId="translate-done" name={t('translate.doneName')} summary={doneLine}
            action={t('translate.view')} onOpen={() => choose('all')} />
        )}
      </div>
      {open === 'questions' && shownRow ? (
        <TranslatedQuestion row={shownRow} total={Math.max(quiz.questionCount, shownRow.no)}
          timeLimitSec={quiz.timeLimitSec} language={language} incomplete={left > 0} />
      ) : <TakerSees draft={draft} language={language} />}
    </div>
  )
}

/** The question as Takers see it in the language (S9t's right column), as typed on the left. */
function TranslatedQuestion({ row, total, timeLimitSec, language, incomplete }: { row: TranslationRow; total: number
  timeLimitSec: number | null; language: ContentLanguage
  /** The language still lacks texts: Takers do not get it in the next version. */
  incomplete: boolean }) {
  const { t } = useTranslation(SPONSOR)
  const store = useStore()
  const names = useNames(language)
  const pairs = pairsOf(row, (part) => t(`translate.rows.${part}`))
  const text = (key: string) => {
    const pair = pairs.find((p) => p.key === key)
    return pair ? (store.typed[key] ?? current(store, pair).text).trim() : ''
  }
  const stem = text(stemKey(row.questionId))
  const options = row.options.map((o) => ({ text: text(optionTextKey(o.optionId)), correct: false }))
  return (
    <QuestionPhone shown={{ no: row.no, stem, options, points: 0, survey: false }} total={total}
      timeLimitSec={timeLimitSec} language={language} titleName={names.name} missing={t('translate.placeholder')} buttonInLanguage
      caption={tidy(t(incomplete ? 'translate.phoneMissing' : 'translate.phone', { language: names.language,
        name: names.name }))} />
  )
}
