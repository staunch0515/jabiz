import {
  Button,
  Checkbox,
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
  notify,
  RadioGroup,
  RadioGroupItem,
  Skeleton,
  Textarea,
  cn,
} from '@jabiz/ui'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Copy, ImagePlus, MoreHorizontal, MoveVertical, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { fieldProblem } from '../qb/problems'
import {
  choiceOf,
  deleteQuestion,
  moved,
  moveQuestion,
  questionAt,
  readBankLimits,
  readQuestion,
  readQuestionSummary,
  saveQuestion,
  searchQuestions,
  type Material,
  type Question,
  type QuestionRow,
  type QuestionSummary,
  type Quiz,
  type Selection,
} from './api'
import { ImportBatches, ImportQuestionsButton } from './BankImport'
import {
  failedRemoval,
  FileField,
  formProblem,
  newKey,
  ProblemList,
  textOrNull,
  useEditing,
  wholeOrNull,
} from './editing'
import { LIMITS, QUESTION_PAGE } from './limits'
import { BANK_LIMITS_QUERY, QUIZZES_QUERY } from './paths'
import type { ContentLanguage } from '../qb/api'
import { copiedAssetId, useAssetCopy, withAssets, type AssetCopy } from '../assets/copy'
import { LibraryActions } from '../assets/LibraryActions'
import { DifficultyField, type Difficulty } from './Difficulty'
import { AiQuestionsPanel } from '../ai/AiQuestionsPanel'
import { optionLetter, questionsLine, rateLine } from './editorSummary'
import { DotParts } from '../rows/DotParts'
import './editorMessages'
import { InfoTip, tipFreeAutoFocus, WithTip } from '../infotip/InfoTip'

interface OptionDraft {
  key: string
  optionId: string | null
  text: string
  image: string | null
  correct: boolean
}

const blankOption = (): OptionDraft => ({ key: newKey(), optionId: null, text: '', image: null, correct: false })

const FIELDS = ['stem', 'image', 'points', 'options', 'selection', 'explanation'] as const

/** What the editor's right column shows of the question open (Q119o, S9: the phone). */
export interface ShownQuestion {
  no: number
  stem: string
  options: { text: string; correct: boolean }[]
  points: number
  survey: boolean
}

/**
 * One question open in place (Q119o, board S9 "第 7 题 · 正在改"; it was a dialog): its text, the options with a
 * circle to mark each right one (several make it multiple choice), the explanation Takers read after answering, the
 * difficulty, and "收起", which saves what changed (M-24: the whole question at once, `QB_QUESTION_SAVE`) and closes it.
 * The board leaves out the points, the images and the options' order; they stay, compact (nothing is taken away).
 */
function QuestionEditor({ question, number, survey, language = 'ja', rate, onClosed, onShown }: {
  /** The question to change; a new one at the end when null. */
  question: Question | null
  /** Its place, from 1. */
  number: number
  survey: boolean
  /** The quiz's language: an image saved to Media & texts is in it (F-C1). */
  language?: ContentLanguage
  /** The share of Takers who answered it right, when known (`qb.sponsor.quiz-question-rates`). */
  rate: number | undefined
  /** Closed: the saved question's id (a new one's from the output), none when nothing was saved. */
  onClosed: (questionId: string | null) => void
  onShown: (shown: ShownQuestion | null) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const editing = useEditing()
  const id = useId()
  const [stem, setStem] = useState(question?.stem ?? '')
  const [image, setImage] = useState<string | null>(question?.image ?? null)
  const [points, setPoints] = useState(String(question?.points ?? 1))
  const [selection, setSelection] = useState<Selection>(question?.selection ?? 'SINGLE')
  const [difficulty, setDifficulty] = useState<Difficulty | null>(question?.difficulty ?? null)
  const [explanation, setExplanation] = useState(question?.explanation ?? '')
  const [options, setOptions] = useState<OptionDraft[]>(() => question
    ? question.options.map((o) => ({ key: o.optionId, optionId: o.optionId, text: o.text ?? '', image: o.image,
      correct: o.correct }))
    : [blankOption(), blankOption()])
  const [opened, setOpened] = useState<string | null>(null)
  // S9: the question's image is one small control until it has one or it is asked for, so stem and options sit together.
  const [imageOpen, setImageOpen] = useState(false)
  const [dirty, setDirty] = useState(question === null)
  const [local, setLocal] = useState<string | null>(null)
  const optionsRef = useRef<HTMLDivElement>(null)
  const imageCopy = useAssetCopy<string | null>()
  const [optionCopies, setOptionCopies] = useState<Record<string, AssetCopy<string | null>>>({})
  const choseOption = (key: string, assetId: string, value: string | null) =>
    setOptionCopies((copies) => ({ ...copies, [key]: { assetId, value } }))
  const imageName = (n?: number) => (n === undefined ? t('questions.image') : t('questions.optionImage', { number: n }))
  const storeImage = (value: string | null, n?: number) => (value ? { kind: 'IMAGE' as const,
    name: (stem.trim() ? `${stem.trim().slice(0, 80)} · ${imageName(n)}` : imageName(n)), language,
    content: { image: value } } : null)

  // The phone of the right column follows what is typed.
  useEffect(() => {
    onShown({ no: number, stem, options: options.map((o) => ({ text: o.text, correct: o.correct })),
      points: wholeOrNull(points) ?? 1, survey })
  }, [number, stem, options, points, survey, onShown])
  useEffect(() => () => onShown(null), [onShown])

  const changed = <T,>(set: (value: T) => void) => (value: T) => {
    set(value)
    setDirty(true)
  }

  const save = useMutation({
    mutationFn: () => saveQuestion({
      quizId: editing.quizId,
      questionId: question?.questionId ?? null,
      stem: textOrNull(stem),
      image,
      points: survey ? 1 : wholeOrNull(points) ?? 1,
      options: options.map((o) => ({ optionId: o.optionId, text: textOrNull(o.text), image: o.image,
        correct: !survey && o.correct,
        ...withAssets({ imageAssetId: copiedAssetId(optionCopies[o.key] ?? null, o.image) }) })),
      ...withAssets({ imageAssetId: imageCopy.idFor(image) }),
      baseRevision: editing.revision(),
      ...(survey ? { selection } : { difficulty: difficulty ?? '', explanation: explanation.trim() }),
    }),
    onSuccess: async (output) => {
      notify.success(t('questions.saved', { number }))
      onClosed(question?.questionId ?? output.itemId)
      await editing.edited(output)
    },
    onError: editing.failed,
  })

  const close = (event?: FormEvent) => {
    event?.preventDefault()
    if (!dirty) {
      onClosed(null)
      return
    }
    const n = wholeOrNull(points)
    if (!survey && (n === null || n < LIMITS.minPoints || n > LIMITS.maxPoints)) {
      setLocal(t('questions.pointsRange', { min: LIMITS.minPoints, max: LIMITS.maxPoints.toLocaleString() }))
      return
    }
    setLocal(null)
    save.mutate()
  }

  const change = (key: string, patch: Partial<OptionDraft>) => {
    setOptions((list) => list.map((o) => (o.key === key ? { ...o, ...patch } : o)))
    setDirty(true)
  }
  const focusOption = (index: number) => requestAnimationFrame(() =>
    optionsRef.current?.querySelectorAll<HTMLTextAreaElement>('textarea[data-option-text]')[index]?.focus())

  const problem = (field: string) => fieldProblem(save.error, field)
  const pointsProblem = local ?? problem('points')
  return (
    <form noValidate onSubmit={close} className="flex flex-col gap-4 p-4" data-testid="question-editor"
      aria-labelledby={`${id}-title`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span aria-hidden className="text-muted-foreground select-none">⋮⋮</span>
        <h3 id={`${id}-title`} className="font-semibold" data-testid="question-editing">
          {t('quizEditor.question.editing', { no: number })}
        </h3>
        {!survey && rate !== undefined && (
          <span className={cn('text-sm', rate < 0.5 ? 'text-warning' : 'text-muted-foreground')}
            data-testid="question-rate">{rateLine(t, rate)}</span>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-stem`}>{t('quizEditor.question.stem')}</Label>
        <Textarea id={`${id}-stem`} value={stem} rows={2} maxLength={LIMITS.stem}
          aria-invalid={problem('stem') ? true : undefined}
          aria-describedby={problem('stem') ? `${id}-stem-error` : undefined}
          data-testid="question-stem" onChange={(event) => changed(setStem)(event.target.value)} />
        {problem('stem') && <p id={`${id}-stem-error`} className="text-destructive text-sm">{problem('stem')}</p>}
        {!image && !imageOpen ? (
          <Button type="button" variant="ghost" size="sm" className="self-start" data-testid="question-image-open"
            onClick={() => setImageOpen(true)}>
            <ImagePlus aria-hidden />
            {t('questions.image')}
          </Button>
        ) : (
        <div className="flex flex-wrap items-start gap-3">
          <FileField kind="image" label={t('questions.image')}
            uploadLabel={image ? t('questions.replaceImage') : t('questions.uploadImage')}
            value={image} onChange={changed(setImage)} error={problem('image')} testId="question-image" />
          <LibraryActions target="QUESTION_IMAGE" disabled={editing.stale} testId="question-image-library"
            name={imageName()} store={storeImage(image)}
            onPick={(asset) => {
              changed(setImage)(asset.image)
              imageCopy.chose(asset.assetId, asset.image)
            }}
            onStored={(assetId) => imageCopy.chose(assetId, image)} />
        </div>
        )}
      </div>
      {survey && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{t('questions.selection')}</legend>
          <RadioGroup value={selection} onValueChange={(next) => changed(setSelection)(next as Selection)}
            className="flex flex-wrap gap-4" data-testid="question-selection">
            {(['SINGLE', 'MULTIPLE'] as const).map((value) => (
              <div key={value} className="flex items-center gap-2">
                <RadioGroupItem id={`${id}-${value}`} value={value} data-testid={`question-selection-${value}`} />
                <Label htmlFor={`${id}-${value}`}>{t(`questions.selections.${value}`)}</Label>
              </div>
            ))}
          </RadioGroup>
        </fieldset>
      )}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">
          {survey ? t('quizEditor.question.surveyOptions') : t('quizEditor.question.options')}
          {/* Decision 6 (aced): the short bracket beside the control is behind an ⓘ. */}
          {!survey && <InfoTip label={t('quizEditor.question.options')} testId="question-options-hint">
            {t('quizEditor.question.optionsHint')}</InfoTip>}
        </legend>
        <div ref={optionsRef} className="flex flex-col gap-2">
          {options.map((option, index) => {
            const letter = optionLetter(index)
            return (
              <div key={option.key} data-testid="option"
                className={cn('flex flex-col gap-2 rounded-lg border px-3 py-2 max-sm:px-2',
                  option.correct && 'border-primary bg-primary/5')}>
                {/* One row at every width (S9 at 390): the text wraps inside its field, never cut; ··· and × stay beside it.
                    Q119v check: on a phone the letter and the two buttons take less room, the text more. */}
                <div className="flex items-start gap-2 max-sm:gap-1.5" data-testid="option-row">
                  {!survey && (
                    <Checkbox className="mt-2 size-5 shrink-0 rounded-full" checked={option.correct} data-testid="option-correct"
                      aria-label={t('quizEditor.question.markRight', { letter })}
                      onCheckedChange={(checked) => change(option.key, { correct: checked === true })} />
                  )}
                  <span aria-hidden className="mt-2 w-4 shrink-0 text-sm font-semibold max-sm:w-3"
                    data-testid="option-letter">{letter}</span>
                  <Textarea value={option.text} maxLength={LIMITS.option} autoComplete="off" data-option-text rows={1}
                    aria-label={t('quizEditor.question.option', { letter })} data-testid="option-text"
                    className="min-h-9 min-w-0 flex-1 resize-none py-1.5 max-sm:px-2"
                    onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault() }}
                    onChange={(event) => change(option.key, { text: event.target.value.replace(/\r?\n/g, ' ') })} />
                  <div className="flex shrink-0 items-center gap-1 pt-0.5 max-sm:gap-0" data-testid="option-controls">
                  <Button type="button" variant="ghost" size="icon-sm" className="max-sm:size-7" aria-expanded={opened === option.key}
                    aria-label={t('quizEditor.question.optionMore', { letter })} data-testid="option-more"
                    onClick={() => setOpened(opened === option.key ? null : option.key)}>
                    <MoreHorizontal aria-hidden />
                  </Button>
                  <Button type="button" variant="ghost" size="icon-sm" className="max-sm:size-7" data-testid="option-remove"
                    aria-label={t('questions.optionRemove', { number: index + 1 })}
                    onClick={() => {
                      setOptions((list) => list.filter((o) => o.key !== option.key))
                      setDirty(true)
                      focusOption(Math.max(0, index - 1))
                    }}>
                    <X aria-hidden />
                  </Button>
                  </div>
                </div>
                {opened === option.key && (
                  <div className="flex flex-wrap items-start gap-3 ps-8">
                    <FileField kind="image" label={t('questions.optionImage', { number: index + 1 })}
                      uploadLabel={option.image ? t('questions.replaceOptionImage', { number: index + 1 })
                        : t('questions.uploadOptionImage', { number: index + 1 })}
                      value={option.image} onChange={(fileId) => change(option.key, { image: fileId })}
                      testId="option-image" />
                    <LibraryActions target="OPTION_IMAGE" disabled={editing.stale} testId="option-image-library"
                      name={imageName(index + 1)} store={storeImage(option.image, index + 1)}
                      onPick={(asset) => {
                        change(option.key, { image: asset.image })
                        choseOption(option.key, asset.assetId, asset.image)
                      }}
                      onStored={(assetId) => choseOption(option.key, assetId, option.image)} />
                    <Button type="button" variant="outline" size="sm" disabled={index === 0}
                      aria-label={t('questions.optionUp', { number: index + 1 })}
                      onClick={() => {
                        setOptions((list) => moved(list, index, -1))
                        setDirty(true)
                      }}>
                      <ArrowUp aria-hidden />
                    </Button>
                    <Button type="button" variant="outline" size="sm" disabled={index === options.length - 1}
                      aria-label={t('questions.optionDown', { number: index + 1 })}
                      onClick={() => {
                        setOptions((list) => moved(list, index, 1))
                        setDirty(true)
                      }}>
                      <ArrowDown aria-hidden />
                    </Button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <Button type="button" variant="ghost" className="self-start" disabled={options.length >= LIMITS.options}
          data-testid="option-add" onClick={() => {
            setOptions((list) => [...list, blankOption()])
            setDirty(true)
            focusOption(options.length)
          }}>
          <Plus aria-hidden />
          {t('quizEditor.question.addOption')}
        </Button>
      </fieldset>
      {!survey && (
        <div className="flex flex-col gap-2">
          <WithTip label={t('quizEditor.question.explanation')} tip={t('quizEditor.question.explanationHint')}
            testId="question-explanation-hint">
            <Label htmlFor={`${id}-explanation`}>{t('quizEditor.question.explanation')}</Label>
          </WithTip>
          <Textarea id={`${id}-explanation`} value={explanation} rows={3} maxLength={LIMITS.explanation}
            aria-invalid={problem('explanation') ? true : undefined}
            aria-describedby={problem('explanation') ? `${id}-explanation-error` : undefined}
            data-testid="question-explanation" onChange={(event) => changed(setExplanation)(event.target.value)} />
          {problem('explanation') && (
            <p id={`${id}-explanation-error`} className="text-destructive text-sm">{problem('explanation')}</p>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-end gap-4">
        {!survey && <DifficultyField value={difficulty} onChange={changed(setDifficulty)} />}
        {!survey && (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-points`}>{t('quizEditor.question.points')}</Label>
            <Input id={`${id}-points`} type="number" inputMode="numeric" className="w-24" value={points}
              min={LIMITS.minPoints} max={LIMITS.maxPoints} step={1} required
              aria-invalid={pointsProblem ? true : undefined}
              aria-describedby={pointsProblem ? `${id}-points-error` : undefined}
              data-testid="question-points" onChange={(event) => changed(setPoints)(event.target.value)} />
          </div>
        )}
        <Button type="submit" variant="outline" className="ms-auto" disabled={save.isPending || editing.stale}
          aria-busy={save.isPending || undefined} data-testid="question-save">
          {t('quizEditor.question.close')}
        </Button>
      </div>
      {pointsProblem && <p id={`${id}-points-error`} className="text-destructive text-sm">{pointsProblem}</p>}
      <ProblemList problems={formProblem(save.error, FIELDS)} testId="question-error" />
    </form>
  )
}

/** A scored question's badge: single or multiple choice, and its points. */
export function useScoredBadge(): (correct: number, points: number) => string {
  const { t } = useTranslation(SPONSOR)
  return (correct, points) => {
    const choice = choiceOf(correct)
    const value = t('questions.pointsValue', { points })
    return choice ? `${t(`questions.selections.${choice}`)} · ${value}` : value
  }
}


/** F-S6b: "move to" a typed place, for a quiz too large to list every place. */
function MoveDialog({ number, max, onMove, onClose }: { number: number; max: number
  onMove: (to: number) => void; onClose: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const [value, setValue] = useState(String(number))
  const [problem, setProblem] = useState<string | null>(null)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent onOpenAutoFocus={tipFreeAutoFocus} data-testid="question-move-dialog">
        <form noValidate className="flex flex-col gap-4" onSubmit={(event) => {
          event.preventDefault()
          const to = wholeOrNull(value)
          if (to === null || to < 1 || to > max) {
            setProblem(t('bank.moveRange', { max }))
            return
          }
          onClose()
          onMove(to)
        }}>
          <DialogHeader>
            <DialogTitle>{t('bank.moveTitle', { number })}</DialogTitle>
            <DialogDescription>{t('bank.moveHint', { max })}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-place`}>{t('bank.movePlace')}</Label>
            <Input id={`${id}-place`} type="number" inputMode="numeric" className="w-32" min={1} max={max} step={1}
              value={value} aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? `${id}-error` : undefined} data-testid="question-move-place-input"
              onChange={(event) => setValue(event.target.value)} />
            {problem && <p id={`${id}-error`} className="text-destructive text-sm">{problem}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" data-testid="question-move-confirm">{t('bank.moveSave')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}


/** The key of one question read on its own (F-S6b), under the quizzes' key so that an edit reads it again. */
const questionQuery = (questionId: string) => [...QUIZZES_QUERY, 'question', questionId] as const

/**
 * The questions of the quiz in their order (M-24; Q119o, board S9), a page at a time (F-S6b: `qb.sponsor.quiz-questions`,
 * 50 a page): above them "题目" with their line (how many, the points, single and multiple choice, how many without an
 * explanation), "AI 出题 · 本月还能出约 N 题", "导入" and "＋ 加一题"; each a row - ⋮⋮ to drag it to another place, its
 * number, its first line, single or multiple choice, whether it has an explanation, and "···" (copy, move to…, delete).
 * Pressing a row opens it in place; the questions after the one open fold into one line ("第 8 – 10 题") until pressed.
 * A move is one question to another place (`QB_QUESTION_MOVE`). A survey's (Q12) say single or multiple choice.
 */
/** The summary a quiz most often has while its own is read (only the length of its line matters). */
function likelySummary(count: number): QuestionSummary {
  return { questionCount: count, fullScore: count * 10, single: count, multiple: 0, unmarked: 0, firstUnmarked: null,
    minPoints: 10, maxPoints: 10, unexplained: count }
}

export function QuestionsPanel({ survey = false, language, count: quizCount, quiz, materials, rates, onShown, foldSlot }: {
  survey?: boolean
  /** The quiz's language (an image saved to Media & texts is in it, F-C1). */
  language?: ContentLanguage
  /** The quiz's questions as its row counts them, until the summary is read. */
  count: number
  /** For AI's questions (none for a survey: Q12, D-Q12-9). */
  quiz: Quiz
  materials: Material[]
  /** The share of Takers who answered each question right, by its number (S9 "学者答对的只有 18%"). */
  rates?: ReadonlyMap<number, number>
  /** What the right column shows of the question open (null: none open). */
  onShown: (shown: ShownQuestion | null) => void
  /**
   * Where the questions folded after the open one go: the page's place after the section (S9 draws "第 8 – 10 题" as a
   * line like the closed sections); in the panel itself without one.
   */
  foldSlot?: HTMLElement | null
}) {
  const { t } = useTranslation(SPONSOR)
  const editing = useEditing()
  const queryClient = useQueryClient()
  const inSlot = (node: ReactNode) => (foldSlot ? createPortal(node, foldSlot) : node)
  // The question open in place: an existing one by its id (read on its own), or a new one at the end.
  const [opened, setOpened] = useState<{ questionId: string | null; no: number } | null>(null)
  // The questions after the open one are folded into a line until it is pressed.
  const [unfolded, setUnfolded] = useState(false)
  const [page, setPage] = useState(0)
  const [moving, setMoving] = useState<QuestionRow | null>(null)
  const [deleting, setDeleting] = useState<QuestionRow | null>(null)
  const [dragged, setDragged] = useState<QuestionRow | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const limits = useQuery({ queryKey: BANK_LIMITS_QUERY, queryFn: readBankLimits, staleTime: 60_000 })
  const list = useQuery({
    queryKey: [...QUIZZES_QUERY, 'questions', editing.quizId, '', page, null],
    queryFn: () => searchQuestions({ quizId: editing.quizId, search: '', offset: page * QUESTION_PAGE,
      limit: QUESTION_PAGE, difficulty: null }),
    placeholderData: keepPreviousData,
  })
  const rows = list.data?.items ?? []
  const total = list.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / QUESTION_PAGE))
  const summary = useQuestionSummary(editing.quizId)
  const count = summary.data?.questionCount ?? quizCount
  const max = limits.data?.maxQuestions
  const full = max !== undefined && count >= max
  const openQuestion = useQuery({
    queryKey: questionQuery(opened?.questionId ?? ''),
    queryFn: () => readQuestion(opened!.questionId!),
    enabled: !!opened?.questionId,
  })

  // A page emptied by deletions shows the last one there is (adjusted while rendering, as React advises).
  if (list.data && !list.isPlaceholderData && rows.length === 0 && page > 0 && page > pages - 1) setPage(pages - 1)

  const open = (row: { questionId: string; no: number }) => {
    setUnfolded(false)
    setOpened({ questionId: row.questionId, no: row.no })
  }

  const move = useMutation({
    mutationFn: async ({ row, to }: { row: QuestionRow; to: number }) => {
      // Before the question now at the place (going up) or after it (going down); past the last, at the end.
      const place = to < row.no ? to : to + 1
      const before = place > count ? null
        : rows.find((r) => r.no === place) ?? await questionAt(editing.quizId, place)
      return moveQuestion(editing.quizId, row.questionId, before?.questionId ?? null, editing.revision())
    },
    onSuccess: async (output, { to }) => {
      setPage(Math.floor((to - 1) / QUESTION_PAGE))
      setAnnouncement(t('questions.moved', { number: to }))
      await editing.edited(output)
    },
    onError: editing.failed,
  })

  // A copy is a new question with the same content, put right after the original.
  const copy = useMutation({
    mutationFn: async (row: QuestionRow) => {
      const question = await queryClient.fetchQuery({ queryKey: questionQuery(row.questionId),
        queryFn: () => readQuestion(row.questionId) })
      if (!question) throw new Error('not found')
      const saved = await saveQuestion({
        quizId: editing.quizId, questionId: null, stem: question.stem, image: question.image, points: question.points,
        options: question.options.map((o) => ({ optionId: null, text: o.text, image: o.image, correct: o.correct })),
        baseRevision: editing.revision(),
        ...(survey ? { selection: question.selection } : { difficulty: question.difficulty ?? '',
          explanation: question.explanation ?? '' }),
      })
      await editing.edited(saved)
      const next = row.no + 1 > count ? null
        : rows.find((r) => r.no === row.no + 1) ?? await questionAt(editing.quizId, row.no + 1)
      if (!next || !saved.itemId) return saved
      return moveQuestion(editing.quizId, saved.itemId, next.questionId, editing.revision())
    },
    onSuccess: async (output, row) => {
      notify.success(t('quizEditor.questions.copied', { no: row.no }))
      await editing.edited(output)
    },
    onError: editing.failed,
  })

  const remove = (row: QuestionRow) =>
    deleteQuestion(editing.quizId, row.questionId, editing.revision()).then(
      async (output) => {
        notify.success(t('questions.deleted', { number: row.no }))
        if (opened?.questionId === row.questionId) setOpened(null)
        await editing.edited(output)
      },
      (error: unknown) => failedRemoval(editing, error),
    )

  const openIndex = opened?.questionId ? rows.findIndex((r) => r.questionId === opened.questionId) : -1
  const folded = openIndex >= 0 && !unfolded ? rows.slice(openIndex + 1) : []
  const shownRows = folded.length > 0 ? rows.slice(0, openIndex + 1) : rows
  const busy = move.isPending || copy.isPending

  const kindOf = (row: QuestionRow) => survey
    ? row.selection ? t(`quizEditor.questions.${row.selection === 'MULTIPLE' ? 'multiple' : 'single'}`)
      : t('questions.noSelection')
    : choiceOf(row.correctCount) === 'MULTIPLE' ? t('quizEditor.questions.multiple')
      : choiceOf(row.correctCount) === 'SINGLE' ? t('quizEditor.questions.single') : t('quizEditor.questions.unmarked')

  const editorOf = (questionId: string | null, no: number) => {
    const question = questionId ? openQuestion.data ?? null : null
    if (questionId && !question) {
      return <p role="status" className="text-muted-foreground p-4 text-sm">{t('bank.loading')}</p>
    }
    return (
      <QuestionEditor key={questionId ?? 'new'} question={question} number={no} survey={survey} language={language}
        rate={rates?.get(no)} onShown={onShown} onClosed={(savedId) => {
          setOpened(null)
          // A new question is the last: its page.
          if (questionId === null && savedId) setPage(Math.floor(count / QUESTION_PAGE))
        }} />
    )
  }

  return (
    <div className="flex flex-col gap-4" data-testid="questions-panel">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="questions-toolbar">
        <div className="flex min-w-0 flex-[1_1_12rem] flex-col gap-0.5">
          <h2 id="section-questions-title" className="text-lg font-bold">{t('quizEditor.sections.questions')}</h2>
          {/* Two lines' height whatever it says, read or not: how long it comes is known only once read (in CI's
              fonts a likely line was a line longer than the read one on a phone, and one line short at 1440). */}
          <span className="text-muted-foreground min-h-[2lh] text-sm" data-testid="questions-summary">
            {/* Each part on one line when it fits ("2 题还没写解析" not split), the parts wrapping between them. */}
            {!survey && count > 0 && summary.isPending ? (
              // The rest of the line (points, kinds, explanations) grey while it is read: the line as it will most
              // likely read (one point each, single choice, none explained yet) held unseen, so it wraps as it will
              // with any font (2026-12-20: it came a line longer and the questions moved down; in CI's fonts a bar
              // of a set width was still a line short).
              <span className="relative block">
                <span className="invisible" aria-hidden>
                  <DotParts line={questionsLine(t, count, likelySummary(count), survey)} />
                </span>
                <span className="absolute inset-0">
                  <span data-testid="questions-count">{questionsLine(t, count, undefined, survey)}</span>
                  {' · '}
                  <Skeleton aria-hidden className="inline-block h-3.5 w-64 max-w-[60%] align-middle" />
                </span>
              </span>
            ) : (
              <span data-testid="questions-count">
                <DotParts line={questionsLine(t, count, summary.data, survey)} />
              </span>
            )}
          </span>
        </div>
        {/* AI 出题 · 导入 · ＋ 加一题 stay together in one row at the right of the count line (S9). */}
        <div className="flex flex-wrap items-center gap-2" data-testid="questions-actions">
          {!survey && <AiQuestionsPanel quiz={quiz} materials={materials} part="button" />}
          <ImportQuestionsButton limits={limits.data} count={count} />
          {/* Board S9 draws 「＋ 加一题」 in ink, beside the outlined 「导入」. */}
          <Button disabled={full || editing.stale} data-testid="question-add"
            className="bg-foreground text-background hover:bg-foreground/90"
            onClick={() => setOpened({ questionId: null, no: count + 1 })}>
            <Plus aria-hidden />
            {t('quizEditor.questions.add')}
          </Button>
        </div>
      </div>
      {!survey && <AiQuestionsPanel quiz={quiz} materials={materials} part="card" />}
      <p role="status" className="sr-only">{announcement}</p>
      <ProblemList problems={formProblem(move.error ?? copy.error, [])} />
      <ImportBatches />
      {count === 0 && !opened
        ? <p className="text-muted-foreground text-sm" data-testid="questions-empty">{t('questions.none')}</p>
        : (
          <>
            <ol className={cn('flex flex-col rounded-xl border', list.isPlaceholderData && 'opacity-60')}
              data-testid="questions-list">
              {/* While the page of questions is read: a grey row for each (as many as the quiz counts, one page at
                  most), a row's height, where the rows come (2026-12-20: an empty frame gave way to them). */}
              {list.isPending && Array.from({ length: Math.min(count, QUESTION_PAGE) }, (_, index) => (
                // The row's own parts in grey, wrapping as the row does: number, first line (260 px at least, its own
                // line when narrower), kind and explanation, the ⋯ button.
                <li key={`placeholder-${index}`} aria-hidden data-testid="question-placeholder"
                  className={cn(index > 0 && 'border-t')}>
                  <div className="flex items-center gap-3 px-3 py-2.5">
                    <span className="invisible">⋮⋮</span>
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="relative shrink-0 text-sm font-semibold">
                        <span className="invisible">{t('quizEditor.questions.no', { no: index + 1 })}</span>
                        <Skeleton className="absolute inset-x-0 top-1/2 h-3.5 -translate-y-1/2" />
                      </span>
                      <span className="flex h-[1lh] min-w-0 flex-[1_1_260px] items-center"><Skeleton className="h-4 w-2/3" /></span>
                      <span className="relative shrink-0 text-sm">
                        <span className="invisible">{t('quizEditor.questions.single')}</span>
                        <Skeleton className="absolute inset-x-0 top-1/2 h-3.5 -translate-y-1/2" />
                      </span>
                      {!survey && (
                        <span className="relative w-20 shrink-0 text-sm">
                          <span className="invisible">{t('quizEditor.questions.unexplained')}</span>
                          <span className="absolute inset-x-0 top-0 flex h-[1lh] items-center"><Skeleton className="h-3.5 w-12" /></span>
                        </span>
                      )}
                    </span>
                    <Skeleton className="size-[34px] shrink-0 rounded-full" />
                  </div>
                </li>
              ))}
              {shownRows.map((row, index) => {
                const isOpen = opened?.questionId === row.questionId
                return (
                  <li key={row.questionId} data-testid="question" data-question={row.questionId} data-no={row.no}
                    data-open={isOpen ? 'true' : undefined}
                    className={cn(index > 0 && 'border-t', isOpen && 'bg-secondary/40',
                      dragged?.questionId === row.questionId && 'opacity-50')}
                    onDragOver={(event) => {
                      if (dragged && dragged.questionId !== row.questionId) event.preventDefault()
                    }}
                    onDrop={(event) => {
                      event.preventDefault()
                      if (dragged && dragged.questionId !== row.questionId) move.mutate({ row: dragged, to: row.no })
                      setDragged(null)
                    }}>
                    {isOpen ? editorOf(row.questionId, row.no) : (
                      <div className="flex items-center gap-3 px-3 py-2.5">
                        <span draggable={!editing.stale && !busy} aria-hidden title={t('quizEditor.questions.drag', { no: row.no })}
                          className="text-muted-foreground cursor-grab select-none" data-testid="question-drag"
                          onDragStart={(event) => {
                            event.dataTransfer.effectAllowed = 'move'
                            setDragged(row)
                          }}
                          onDragEnd={() => setDragged(null)}>⋮⋮</span>
                        {/* The stem takes its own line on a phone (S9 at 390), beside the number elsewhere. */}
                        <button type="button" className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-left outline-none focus-visible:underline"
                          disabled={editing.stale} data-testid="question-open" onClick={() => open(row)}>
                          <span className="shrink-0 text-sm font-semibold">{t('quizEditor.questions.no', { no: row.no })}</span>
                          <span className="min-w-0 flex-[1_1_260px]" data-testid="question-first-line">
                            {row.stem ?? <span className="text-muted-foreground">{t('quizEditor.questions.noStem')}</span>}
                          </span>
                          <span className={cn('shrink-0 text-sm', !survey && row.correctCount === 0
                            ? 'text-warning' : 'text-muted-foreground')} data-testid="question-kind">{kindOf(row)}</span>
                          {!survey && (
                            <span className={cn('w-20 shrink-0 text-sm', row.explained ? 'text-muted-foreground' : 'text-warning')}
                              data-testid={row.explained ? 'question-explained' : 'question-unexplained'}>
                              {row.explained ? t('quizEditor.questions.explained') : t('quizEditor.questions.unexplained')}
                            </span>
                          )}
                        </button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="outline" size="icon-sm" className="size-[34px] rounded-full" disabled={editing.stale || busy}
                              aria-label={t('quizEditor.questions.more', { no: row.no })} data-testid="question-more">
                              <MoreHorizontal aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem disabled={full} data-testid="question-copy" onSelect={() => copy.mutate(row)}>
                              <Copy aria-hidden />
                              {t('quizEditor.questions.copy')}
                            </DropdownMenuItem>
                            <DropdownMenuItem data-testid="question-move" onSelect={() => setMoving(row)}>
                              <MoveVertical aria-hidden />
                              {t('quizEditor.questions.move')}
                            </DropdownMenuItem>
                            <DropdownMenuItem variant="destructive" data-testid="question-delete"
                              onSelect={() => setDeleting(row)}>
                              <Trash2 aria-hidden />
                              {t('quizEditor.questions.delete')}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    )}
                  </li>
                )
              })}
              {opened && opened.questionId === null && (
                <li className={cn('bg-secondary/40', shownRows.length > 0 && 'border-t')} data-testid="question"
                  data-open="true" data-no={opened.no}>
                  {editorOf(null, opened.no)}
                </li>
              )}
            </ol>
            {folded.length > 0 && inSlot(
              <button type="button" data-testid="questions-folded" onClick={() => setUnfolded(true)}
                className="bg-card hover:bg-accent/40 focus-visible:ring-ring flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border px-5 py-4 text-left outline-none focus-visible:ring-2">
                <span className="font-semibold">
                  {folded.length === 1 ? t('quizEditor.questions.foldOne', { no: folded[0].no })
                    : t('quizEditor.questions.fold', { from: folded[0].no, to: folded[folded.length - 1].no })}
                </span>
                <span className="text-muted-foreground min-w-0 flex-[1_1_16rem] text-sm">
                  {folded.map((r) => r.stem ?? t('quizEditor.questions.noStem')).join(' · ')}
                </span>
                <span aria-hidden className="text-primary ms-auto inline-flex items-center text-sm font-bold">
                  {t('quizEditor.edit')}
                </span>
              </button>,
            )}
            {pages > 1 && (
              <nav aria-label={t('bank.pages')} className="flex flex-wrap items-center justify-center gap-2"
                data-testid="questions-pages">
                <Button variant="outline" size="sm" disabled={page === 0} data-testid="questions-previous"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}>
                  <ChevronLeft aria-hidden />
                  {t('bank.previous')}
                </Button>
                <span className="text-sm" aria-live="polite" data-testid="questions-page">
                  {t('bank.pageOf', { page: page + 1, pages })}
                </span>
                <Button variant="outline" size="sm" disabled={page + 1 >= pages} data-testid="questions-next"
                  onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}>
                  {t('bank.next')}
                  <ChevronRight aria-hidden />
                </Button>
              </nav>
            )}
          </>
        )}
      {moving && (
        <MoveDialog number={moving.no} max={count} onClose={() => setMoving(null)}
          onMove={(to) => {
            if (to !== moving.no) move.mutate({ row: moving, to })
          }} />
      )}
      <ConfirmDialog destructive open={deleting !== null} onOpenChange={(next) => !next && setDeleting(null)}
        title={deleting ? t('questions.deleteTitle', { number: deleting.no }) : ''}
        description={t('questions.deleteText')} confirmLabel={t('quizEditor.questions.delete')}
        cancelLabel={t('common.cancel')} onConfirm={() => (deleting ? remove(deleting) : undefined)} />
    </div>
  )
}

/**
 * The questions' summary (`qb.sponsor.quiz-question-summary`), read by the editor's header and the questions' section.
 * Fresh until an edit invalidates the quizzes' queries: the second reader does not read it again (F-S6d: opening the
 * editor costs the same requests whatever the size).
 */
export function useQuestionSummary(quizId: string) {
  return useQuery({ queryKey: [...QUIZZES_QUERY, 'question-summary', quizId], queryFn: () => readQuestionSummary(quizId),
    staleTime: Infinity })
}
