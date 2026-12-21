import {
  Button,
  cn,
  Input,
  notify,
  Label,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Textarea,
} from '@jabiz/ui'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Copy, ImagePlus, MoreHorizontal, MoveVertical } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { fieldProblem } from '../../qb/problems'
import type { ContentLanguage } from '../../qb/api'
import { copiedAssetId, withAssets, type AssetCopy } from '../../assets/copy'
import { LibraryActions } from '../../assets/LibraryActions'
import {
  confirmQuestions,
  DIFFICULTIES,
  moved,
  moveQuestion,
  questionAt,
  readQuestion,
  saveQuestion,
  UNGROUPED,
  type Difficulty,
  type EditOutput,
  type Question,
  type QuestionGroup,
  type QuestionRow,
  type Selection,
} from '../api'
import { FileField, formProblem, ProblemList, useEditing } from '../editing'
import { optionLetter } from '../editorSummary'
import { LIMITS } from '../limits'
import { QUIZZES_QUERY } from '../paths'
import { DeleteDialog } from './DeleteDialog'
import { MoveDialog } from './MoveDialog'
import './messages'
import '../editorMessages'

/** The question the panel shows: a saved one, or a new one at the end. */
export interface OpenedQuestion {
  questionId: string | null
  no: number
  /** A question written anew: its form's own key, kept once it is saved (so the form is not drawn again). */
  draftKey?: string
}

interface OptionDraft {
  key: string
  optionId: string | null
  text: string
  image: string | null
  correct: boolean
  /** The asset its image was copied from (F-C1b), until saved. */
  copy: AssetCopy<string | null> | null
}

let keys = 0
const newKey = () => `new-${++keys}`
const blank = (): OptionDraft => ({ key: newKey(), optionId: null, text: '', image: null, correct: false, copy: null })

/** The difficulty control's value for "not set" (a segment needs a value). */
const NO_DIFFICULTY = 'NONE'

/** The draft of a question as the panel edits it. */
interface Draft {
  questionId: string | null
  selection: Selection
  stem: string
  image: string | null
  /** The asset the question's image was copied from (F-C1b), until saved. */
  imageCopy: AssetCopy<string | null> | null
  options: OptionDraft[]
  explanation: string
  difficulty: Difficulty | null
  points: string
  group: string
}

function draftOf(question: Question | null): Draft {
  const correct = question?.options.filter((o) => o.correct).length ?? 0
  return {
    questionId: question?.questionId ?? null,
    selection: question?.selection ?? (correct > 1 ? 'MULTIPLE' : 'SINGLE'),
    stem: question?.stem ?? '',
    image: question?.image ?? null,
    imageCopy: null,
    options: question ? question.options.map((o) => ({ key: o.optionId, optionId: o.optionId, text: o.text ?? '',
      image: o.image, correct: o.correct, copy: null })) : [blank(), blank(), blank(), blank()],
    explanation: question?.explanation ?? '',
    difficulty: question?.difficulty ?? null,
    points: String(question?.points ?? 1),
    group: question?.groupId ?? UNGROUPED,
  }
}

const textOrNull = (text: string) => (text.trim() === '' ? null : text.trim())

/**
 * QB3: one question open at the right, 560 wide over the list (which stays where it is): "第 433 题", "已保存 · 14:00"
 * in a box of its own width, 上一题 / 下一题 / 关闭 (Esc). Every field is saved when left (`QB_QUESTION_SAVE`, the whole
 * question, as M-24); a problem is said under its field. Only the base language is edited here (translations in S9t).
 * Opening a question the AI wrote and nobody checked checks it (`QB_QUESTION_CONFIRM`).
 */
export function QuestionPanel({ opened, survey, language, total, full, known, groups, rate, prev, next, onMove, onClose,
  onCreated, onRenumbered }: {
  opened: OpenedQuestion
  survey: boolean
  /** The quiz's language: an image saved to the asset library is in it (F-C1). */
  language: ContentLanguage
  /** How many questions the quiz has (a move goes to a place from 1 to it). */
  total: number
  /** The quiz has as many questions as it may: no copy. */
  full: boolean
  /** The question at a place, when the list has read it (else it is read on its own). */
  known: (no: number) => QuestionRow | undefined
  groups: QuestionGroup[]
  /** The share of Takers who answered it right in the version in use, when known. */
  rate: number | undefined
  /** The questions before and after it in the list, if loaded. */
  prev: OpenedQuestion | null
  next: OpenedQuestion | null
  onMove: (to: OpenedQuestion) => void
  onClose: () => void
  /** A new question was saved: its id. */
  onCreated: (questionId: string) => void
  /** The question was moved to another place. */
  onRenumbered: (no: number) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  // A question created here stays the same form (not read again, not drawn anew: the focus and what is typed stay).
  const fresh = opened.draftKey !== undefined && opened.questionId !== null
  const question = useQuery({
    queryKey: [...QUIZZES_QUERY, 'question', opened.questionId ?? ''],
    queryFn: () => readQuestion(opened.questionId!),
    enabled: opened.questionId !== null && !fresh,
    // The panel keeps what it read: its own saves are what changed.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })
  const panel = useRef<HTMLElement>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('[role="dialog"][data-state="open"]')) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const title = opened.questionId === null && !question.data ? t('bankPage.panel.newLabel')
    : t('bankPage.panel.label', { no: opened.no })
  return (
    <aside ref={panel} role="dialog" aria-modal="false" aria-labelledby={`${id}-h`} data-testid="bank-panel"
      data-question={opened.questionId ?? 'new'}
      className="bg-card fixed right-0 bottom-0 z-30 flex w-[560px] max-w-full flex-col border-l shadow-[-12px_0_32px_rgb(0_0_0/0.10)] top-[var(--qb-sticky-top,4rem)]">
      {opened.questionId !== null && !fresh && question.isPending ? (
        <>
          <PanelHead id={id} title={title} saved={null} prev={prev} next={next} onMove={onMove} onClose={onClose} />
          <div className="flex flex-col gap-4 p-5" aria-busy data-testid="bank-panel-placeholder">
            <Skeleton className="h-8 w-40" /><Skeleton className="h-14 w-full" /><Skeleton className="h-40 w-full" />
          </div>
        </>
      ) : (
        <PanelForm key={opened.draftKey ?? opened.questionId ?? 'new'} id={id} title={title} question={question.data ?? null}
          survey={survey} language={language} total={total} full={full} known={known} groups={groups} rate={rate}
          opened={opened} prev={prev} next={next} onMove={onMove} onClose={onClose} onCreated={onCreated}
          onRenumbered={onRenumbered} />
      )}
    </aside>
  )
}

function PanelHead({ id, title, saved, prev, next, onMove, onClose }: { id: string; title: string
  saved: string | null; prev: OpenedQuestion | null; next: OpenedQuestion | null
  onMove: (to: OpenedQuestion) => void; onClose: () => void }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <div className="flex items-center gap-2 border-b px-5 py-3.5">
      <h2 id={`${id}-h`} className="flex-1 text-[19px] font-extrabold">{title}</h2>
      {/* Its own width, so the buttons beside it never move as it changes (QB3). */}
      <span role="status" className="text-muted-foreground w-28 flex-none truncate text-right text-[13px]"
        data-testid="bank-panel-saved">{saved ?? ''}</span>
      <Button variant="outline" className="rounded-full" disabled={!prev} data-testid="bank-panel-prev"
        onClick={() => prev && onMove(prev)}>{t('bankPage.panel.prev')}</Button>
      <Button variant="outline" className="rounded-full" disabled={!next} data-testid="bank-panel-next"
        onClick={() => next && onMove(next)}>{t('bankPage.panel.next')}</Button>
      <Button variant="outline" className="rounded-full" data-testid="bank-panel-close" onClick={onClose}>
        {t('bankPage.panel.close')}</Button>
    </div>
  )
}

function PanelForm({ id, title, question, survey, language, total, full, known, groups, rate, opened, prev, next, onMove,
  onClose, onCreated, onRenumbered }: {
  id: string; title: string; question: Question | null; survey: boolean; language: ContentLanguage; total: number
  full: boolean; known: (no: number) => QuestionRow | undefined; groups: QuestionGroup[]
  rate: number | undefined; opened: OpenedQuestion; prev: OpenedQuestion | null; next: OpenedQuestion | null
  onMove: (to: OpenedQuestion) => void; onClose: () => void; onCreated: (questionId: string) => void
  onRenumbered: (no: number) => void }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const editing = useEditing()
  const [draft, setDraft] = useState<Draft>(() => draftOf(question))
  const latest = useRef(draft)
  useLayoutEffect(() => {
    latest.current = draft
  }, [draft])
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [local, setLocal] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [moving, setMoving] = useState(false)
  // The options whose image and order are shown (S9 "···"): at first those that have an image.
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(
    () => new Set(question?.options.filter((o) => o.image).map((o) => o.optionId) ?? []))
  const [imageOpen, setImageOpen] = useState(false)
  const [aiUnconfirmed, setAiUnconfirmed] = useState(question?.aiUnconfirmed ?? false)

  const time = (at: string) => new Date(at).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })

  // Whether a save is under way, known at once: `save.isPending` changes only with the next render, so a field left and
  // a button pressed in the same moment (a blur, then the click that caused it) would both send the same revision.
  const inFlight = useRef(false)
  const save = useMutation({
    mutationFn: (current: Draft) => {
      const points = Number(current.points)
      return saveQuestion({
        quizId: editing.quizId,
        questionId: current.questionId,
        stem: textOrNull(current.stem),
        image: current.image,
        points: survey ? 1 : points,
        options: current.options.map((o) => ({ optionId: o.optionId, text: textOrNull(o.text), image: o.image,
          correct: !survey && o.correct, ...withAssets({ imageAssetId: copiedAssetId(o.copy, o.image) }) })),
        ...withAssets({ imageAssetId: copiedAssetId(current.imageCopy, current.image) }),
        baseRevision: editing.revision(),
        groupId: current.group === UNGROUPED ? '' : current.group,
        ...(survey ? { selection: current.selection }
          : { difficulty: current.difficulty ?? '', explanation: current.explanation.trim() }),
      })
    },
    onSuccess: async (output: EditOutput, sent) => {
      setSavedAt(t('bankPage.panel.saved', { time: time(output.editedAt) }))
      setAiUnconfirmed(false)
      // A new question and new options take the ids the server gave them, so the next save changes them. A copy from
      // the library is recorded once: saving again must not record it anew (F-C1b).
      setDraft((d) => ({ ...d, questionId: d.questionId ?? output.itemId,
        imageCopy: d.imageCopy === sent.imageCopy ? null : d.imageCopy,
        options: d.options.map((o, i) => {
          const same = sent.options[i]?.key === o.key
          return { ...o, optionId: same && output.partIds[i] ? output.partIds[i] : o.optionId,
            copy: same && o.copy === sent.options[i]?.copy ? null : o.copy }
        }) }))
      if (!sent.questionId && output.itemId) onCreated(output.itemId)
      await editing.edited(output)
    },
    onError: editing.failed,
    onSettled: () => {
      inFlight.current = false
    },
  })
  const confirm = useMutation({
    mutationFn: (questionId: string) => confirmQuestions(editing.quizId, [questionId], editing.revision()),
    onSuccess: async (output) => {
      setAiUnconfirmed(false)
      await editing.edited(output)
    },
    onError: editing.failed,
  })
  // QB2: opened is looked at; the AI's question is no longer "not checked".
  const confirmedOnce = useRef(false)
  useEffect(() => {
    if (confirmedOnce.current || !question?.aiUnconfirmed || editing.stale) return
    confirmedOnce.current = true
    confirm.mutate(question.questionId)
  }, [question, editing.stale, confirm])

  const questionNo = opened.no
  const at = async (no: number) => known(no) ?? await questionAt(editing.quizId, no)
  // F-S6b: one question to another place (`QB_QUESTION_MOVE`): before the question now there (going up) or after it
  // (going down); past the last, at the end.
  const move = useMutation({
    mutationFn: async (to: number) => {
      const place = to < questionNo ? to : to + 1
      const before = place > total ? null : await at(place)
      return moveQuestion(editing.quizId, latest.current.questionId!, before?.questionId ?? null, editing.revision())
    },
    onSuccess: async (output, to) => {
      notify.success(t('questions.moved', { number: to }))
      onRenumbered(to)
      await editing.edited(output)
    },
    onError: editing.failed,
  })
  // A copy is a new question with the same content, put right after this one; this one stays open.
  const copy = useMutation({
    mutationFn: async () => {
      const current = latest.current
      const saved = await saveQuestion({
        quizId: editing.quizId, questionId: null, stem: textOrNull(current.stem), image: current.image,
        points: survey ? 1 : Number(current.points) || 1,
        options: current.options.map((o) => ({ optionId: null, text: textOrNull(o.text), image: o.image,
          correct: !survey && o.correct })),
        baseRevision: editing.revision(),
        groupId: current.group === UNGROUPED ? '' : current.group,
        ...(survey ? { selection: current.selection }
          : { difficulty: current.difficulty ?? '', explanation: current.explanation.trim() }),
      })
      await editing.edited(saved)
      const after = questionNo + 1 > total ? null : await at(questionNo + 1)
      if (!after || !saved.itemId) return saved
      return moveQuestion(editing.quizId, saved.itemId, after.questionId, editing.revision())
    },
    onSuccess: async (output) => {
      notify.success(t('bankPage.panel.copied', { no: questionNo + 1 }))
      await editing.edited(output)
    },
    onError: editing.failed,
  })

  const again = useRef(false)
  /** Saves the question as it now is, when it can be (a new one once it has its text). */
  const persist = (patch?: Partial<Draft>) => {
    const current = patch ? { ...latest.current, ...patch } : latest.current
    if (patch) setDraft(current)
    if (editing.stale) return
    if (inFlight.current) {
      // Saved once the save under way is done, from the draft as it then is (with the ids that save gave).
      again.current = true
      return
    }
    if (current.questionId === null && current.stem.trim() === '') {
      setLocal(t('bankPage.panel.stemNeeded'))
      return
    }
    const n = Number(current.points)
    if (!survey && (!Number.isInteger(n) || n < LIMITS.minPoints || n > LIMITS.maxPoints)) {
      setLocal(t('questions.pointsRange', { min: LIMITS.minPoints, max: LIMITS.maxPoints.toLocaleString() }))
      return
    }
    setLocal(null)
    inFlight.current = true
    save.mutate(current)
  }
  // A change made while a save was under way is saved after it.
  useEffect(() => {
    if (inFlight.current || !again.current) return
    again.current = false
    persist()
  })
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))
  const setOption = (key: string, patch: Partial<OptionDraft>) =>
    setDraft((d) => ({ ...d, options: d.options.map((o) => (o.key === key ? { ...o, ...patch } : o)) }))
  const mark = (key: string) => {
    const options = latest.current.options.map((o) => latest.current.selection === 'MULTIPLE'
      ? (o.key === key ? { ...o, correct: !o.correct } : o)
      : { ...o, correct: o.key === key })
    persist({ options })
  }
  const setSelection = (selection: Selection) => {
    let seen = false
    // Single choice keeps one right answer: the first marked.
    const options = selection === 'SINGLE' ? latest.current.options.map((o) => {
      const keep = o.correct && !seen
      if (o.correct) seen = true
      return { ...o, correct: keep }
    }) : latest.current.options
    persist({ selection, options })
  }
  const imageName = (n?: number) => (n === undefined ? t('questions.image') : t('questions.optionImage', { number: n }))
  const storeImage = (value: string | null, n?: number) => (value ? { kind: 'IMAGE' as const,
    name: (draft.stem.trim() ? `${draft.stem.trim().slice(0, 80)} · ${imageName(n)}` : imageName(n)), language,
    content: { image: value } } : null)
  const setOptionImage = (key: string, image: string | null, copied: AssetCopy<string | null> | null) =>
    persist({ options: latest.current.options.map((o) => (o.key === key ? { ...o, image, copy: copied } : o)) })
  const moveOption = (index: number, by: -1 | 1) => persist({ options: moved(latest.current.options, index, by) })
  const unfold = (key: string) => setUnfolded((keys) => {
    const next = new Set(keys)
    if (!next.delete(key)) next.add(key)
    return next
  })
  const problem = (field: string) => fieldProblem(save.error, field)
  const busy = save.isPending || move.isPending || copy.isPending
  const saved = save.isPending ? t('bankPage.panel.saving') : savedAt
  const multiple = draft.selection === 'MULTIPLE'

  return (
    <>
      <PanelHead id={id} title={title} saved={saved} prev={prev} next={next} onMove={onMove} onClose={onClose} />
      <div className="flex flex-1 flex-col gap-[18px] overflow-y-auto px-5 py-[18px]">
        {rate !== undefined && (
          <p className="text-qb-desk-warn-foreground text-[13px]" data-testid="bank-panel-rate">
            {t('bankPage.panel.rate', { rate: Math.round(rate * 100) })}</p>
        )}
        {aiUnconfirmed && (
          <div className="bg-qb-desk-ai text-qb-desk-ai-foreground flex items-center gap-3 rounded-xl px-3 py-2 text-[13px]">
            <span className="flex-1">{t('bankPage.panel.aiNote')}</span>
            <Button size="sm" variant="outline" className="rounded-full" data-testid="bank-panel-confirm-ai"
              disabled={confirm.isPending || !draft.questionId || editing.stale}
              onClick={() => draft.questionId && confirm.mutate(draft.questionId)}>
              {t('bankPage.panel.confirmAi')}</Button>
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <span id={`${id}-type`} className="text-sm font-bold">{t('bankPage.panel.type')}</span>
          <SegmentedControl aria-labelledby={`${id}-type`} className="self-start rounded-full"
            data-testid="bank-panel-type" value={draft.selection} onChange={setSelection}
            options={(['SINGLE', 'MULTIPLE'] as const).map((s) => ({ value: s, label: t(`bankPage.selection.${s}`) }))} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-stem`} className="font-bold">{t('bankPage.panel.stem')}</Label>
          <Textarea id={`${id}-stem`} rows={2} value={draft.stem} maxLength={LIMITS.stem} autoFocus={!draft.questionId}
            aria-invalid={problem('stem') ? true : undefined} data-testid="bank-panel-stem"
            onChange={(event) => set({ stem: event.target.value })} onBlur={() => persist()} />
          {problem('stem') && <p className="text-destructive text-sm">{problem('stem')}</p>}
          {/* S9: the question's image is one small control until it has one or it is asked for. */}
          {!draft.image && !imageOpen ? (
            <Button type="button" variant="ghost" size="sm" className="self-start rounded-full"
              data-testid="bank-panel-image-open" onClick={() => setImageOpen(true)}>
              <ImagePlus aria-hidden />
              {t('questions.image')}
            </Button>
          ) : (
            <div className="flex flex-wrap items-start gap-3">
              <FileField kind="image" label={t('questions.image')}
                uploadLabel={draft.image ? t('questions.replaceImage') : t('questions.uploadImage')}
                value={draft.image} error={problem('image')} testId="bank-panel-image" disabled={editing.stale}
                onChange={(image) => persist({ image, imageCopy: null })} />
              <LibraryActions target="QUESTION_IMAGE" disabled={editing.stale} testId="bank-panel-image-library"
                name={imageName()} store={storeImage(draft.image)}
                onPick={(asset) => persist({ image: asset.image, imageCopy: { assetId: asset.assetId, value: asset.image } })}
                onStored={(assetId) => set({ imageCopy: { assetId, value: latest.current.image } })} />
            </div>
          )}
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-bold">{t('quizEditor.question.options')}</legend>
          {draft.options.map((option, index) => {
            const letter = optionLetter(index)
            const open = unfolded.has(option.key)
            return (
              <div key={option.key} className="flex flex-col gap-2" data-testid="bank-panel-option">
              <div className="flex items-center gap-2.5">
                <button type="button" role={multiple ? 'checkbox' : 'radio'} aria-checked={option.correct}
                  aria-label={t('bankPage.panel.correct', { letter })} disabled={survey}
                  data-testid="bank-panel-correct" onClick={() => mark(option.key)}
                  className={cn('flex size-5 flex-none items-center justify-center border-2 outline-none',
                    'focus-visible:ring-ring focus-visible:ring-2', multiple ? 'rounded-[5px]' : 'rounded-full',
                    option.correct ? 'border-primary' : 'border-muted-foreground/50')}>
                  {option.correct && <span className={cn('bg-primary size-2.5', multiple ? 'rounded-[2px]' : 'rounded-full')} />}
                </button>
                <span aria-hidden className="text-muted-foreground w-3.5 flex-none text-sm">{letter}</span>
                <Input aria-label={t('bankPage.panel.option', { letter })} value={option.text}
                  maxLength={LIMITS.option} autoComplete="off" data-testid="bank-panel-option-text"
                  data-chosen={option.correct || undefined} className="min-h-10 flex-1 text-[15px]"
                  onChange={(event) => setOption(option.key, { text: event.target.value })} onBlur={() => persist()} />
                <Button type="button" variant="ghost" size="icon" className="size-8 flex-none rounded-full"
                  aria-label={t('quizEditor.question.optionMore', { letter })} aria-expanded={open}
                  data-testid="bank-panel-option-more" onClick={() => unfold(option.key)}>
                  <MoreHorizontal aria-hidden />
                </Button>
                <Button type="button" variant="outline" size="icon" className="size-8 flex-none rounded-full"
                  aria-label={t('bankPage.panel.removeOption', { letter })} disabled={draft.options.length <= 2}
                  data-testid="bank-panel-option-remove"
                  onClick={() => persist({ options: latest.current.options.filter((o) => o.key !== option.key) })}>
                  <span aria-hidden>×</span>
                </Button>
              </div>
              {open && (
                <div className="flex flex-wrap items-start gap-3 ps-12" data-testid="bank-panel-option-extra">
                  <FileField kind="image" label={t('questions.optionImage', { number: index + 1 })}
                    uploadLabel={option.image ? t('questions.replaceOptionImage', { number: index + 1 })
                      : t('questions.uploadOptionImage', { number: index + 1 })}
                    value={option.image} disabled={editing.stale} testId="bank-panel-option-image"
                    onChange={(image) => setOptionImage(option.key, image, null)} />
                  <LibraryActions target="OPTION_IMAGE" disabled={editing.stale} testId="bank-panel-option-image-library"
                    name={imageName(index + 1)} store={storeImage(option.image, index + 1)}
                    onPick={(asset) => setOptionImage(option.key, asset.image,
                      { assetId: asset.assetId, value: asset.image })}
                    onStored={(assetId) => setOption(option.key, { copy: { assetId, value: option.image } })} />
                  <Button type="button" variant="outline" size="sm" disabled={index === 0}
                    aria-label={t('questions.optionUp', { number: index + 1 })} onClick={() => moveOption(index, -1)}>
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button type="button" variant="outline" size="sm" disabled={index === draft.options.length - 1}
                    aria-label={t('questions.optionDown', { number: index + 1 })} onClick={() => moveOption(index, 1)}>
                    <ArrowDown aria-hidden />
                  </Button>
                </div>
              )}
              </div>
            )
          })}
          <Button type="button" variant="outline" size="sm" className="self-start rounded-full border-dashed"
            disabled={draft.options.length >= LIMITS.options} data-testid="bank-panel-option-add"
            onClick={() => set({ options: [...latest.current.options, blank()] })}>
            {t('bankPage.panel.addOption')}</Button>
          {!survey && <p className="text-muted-foreground text-xs">{t('bankPage.panel.correctHint')}</p>}
          {problem('options') && <p className="text-destructive text-sm">{problem('options')}</p>}
        </fieldset>
        {!survey && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-explanation`} className="font-bold">{t('bankPage.panel.explanation')}</Label>
            <Textarea id={`${id}-explanation`} rows={3} value={draft.explanation} maxLength={LIMITS.explanation}
              aria-describedby={`${id}-explanation-hint`} data-testid="bank-panel-explanation"
              onChange={(event) => set({ explanation: event.target.value })} onBlur={() => persist()} />
            <p id={`${id}-explanation-hint`} className="text-muted-foreground text-xs">
              {t('bankPage.panel.explanationHint')}</p>
            {problem('explanation') && <p className="text-destructive text-sm">{problem('explanation')}</p>}
          </div>
        )}
        <div className="flex flex-wrap gap-[18px]">
          {!survey && (
            <div className="flex flex-col gap-1.5">
              <span id={`${id}-difficulty`} className="text-sm font-bold">{t('bankPage.panel.difficulty')}</span>
              <SegmentedControl aria-labelledby={`${id}-difficulty`} className="rounded-full"
                data-testid="bank-panel-difficulty" value={draft.difficulty ?? NO_DIFFICULTY}
                onChange={(difficulty) => persist({ difficulty: difficulty === NO_DIFFICULTY ? null
                  : difficulty as Difficulty })}
                options={[{ value: NO_DIFFICULTY, label: t('bankPage.panel.difficultyNone') },
                  ...DIFFICULTIES.map((d) => ({ value: d, label: t(`bankPage.difficulty.${d}`) }))]} />
            </div>
          )}
          {!survey && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-points`} className="font-bold">{t('bankPage.panel.points')}</Label>
              <span className="flex items-center gap-2">
                <Input id={`${id}-points`} type="number" inputMode="numeric" className="w-24" min={LIMITS.minPoints}
                  max={LIMITS.maxPoints} value={draft.points} data-testid="bank-panel-points"
                  aria-invalid={problem('points') || local ? true : undefined}
                  onChange={(event) => set({ points: event.target.value })} onBlur={() => persist()} />
                <span className="text-sm">{t('bankPage.panel.pointsUnit')}</span>
              </span>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <span id={`${id}-group`} className="text-sm font-bold">{t('bankPage.panel.group')}</span>
            <Select value={draft.group} onValueChange={(group) => persist({ group })}>
              <SelectTrigger aria-labelledby={`${id}-group`} className="w-40" data-testid="bank-panel-group">
                <SelectValue /></SelectTrigger>
              <SelectContent>
                {groups.map((g) => <SelectItem key={g.groupId} value={g.groupId}>{g.name}</SelectItem>)}
                <SelectItem value={UNGROUPED}>{t('bankPage.groups.ungrouped')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        {local && <p role="alert" className="text-destructive text-sm" data-testid="bank-panel-local">{local}</p>}
        <ProblemList problems={formProblem(save.error ?? confirm.error ?? move.error ?? copy.error,
          ['stem', 'image', 'options', 'explanation', 'points', 'difficulty'])} testId="bank-panel-problems" />
        <span className="bg-border h-px" />
        {/* Always drawn (disabled until a new question is saved), so nothing moves when it is. */}
        <div className="flex flex-wrap items-center gap-2" data-testid="bank-panel-actions">
          <Button variant="ghost" size="sm" className="rounded-full" data-testid="bank-panel-copy"
            disabled={!draft.questionId || editing.stale || busy || full} onClick={() => copy.mutate()}>
            <Copy aria-hidden />{t('bankPage.panel.copy')}</Button>
          <Button variant="ghost" size="sm" className="rounded-full" data-testid="bank-panel-move-up"
            disabled={!draft.questionId || editing.stale || busy || questionNo <= 1}
            onClick={() => move.mutate(questionNo - 1)}>
            <ArrowUp aria-hidden />{t('bankPage.panel.moveUp')}</Button>
          <Button variant="ghost" size="sm" className="rounded-full" data-testid="bank-panel-move-down"
            disabled={!draft.questionId || editing.stale || busy || questionNo >= total}
            onClick={() => move.mutate(questionNo + 1)}>
            <ArrowDown aria-hidden />{t('bankPage.panel.moveDown')}</Button>
          <Button variant="ghost" size="sm" className="rounded-full" data-testid="bank-panel-move-to"
            disabled={!draft.questionId || editing.stale || busy || total < 2} onClick={() => setMoving(true)}>
            <MoveVertical aria-hidden />{t('bankPage.panel.moveTo')}</Button>
          <Button variant="outline" size="sm" className="text-destructive ms-auto rounded-full" data-testid="bank-panel-delete"
            disabled={!draft.questionId || editing.stale || busy} onClick={() => setDeleting(true)}>
            {t('bankPage.panel.delete')}</Button>
        </div>
      </div>
      {moving && (
        <MoveDialog number={questionNo} max={total} onClose={() => setMoving(false)}
          onMove={(to) => {
            if (to !== questionNo) move.mutate(to)
          }} />
      )}
      {deleting && draft.questionId && (
        <DeleteDialog questionIds={[draft.questionId]} one={opened.no} onClose={() => setDeleting(false)}
          onDeleted={onClose} />
      )}
    </>
  )
}
