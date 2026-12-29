import { Alert, AlertDescription, Button, Checkbox, PageState, RadioGroup, RadioGroupItem, Sheet, SheetContent,
  SheetDescription, SheetTitle, Skeleton, cn } from '@jabiz/ui'
import { ApiError } from '@jabiz/client'
import { ChevronDown, Clock } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { FileImage } from '../FileImage'
import { CODE } from '../ids'
import { QB } from '../messages'
import { answeredBy, unanswered as unansweredOf, type Given, type SaveInput, type SaveOutput, type StartOutput,
  type SubmitInput, type SubmitOutput } from '../play'
import { QB_OUTLINE } from '../outline'
import { navigate } from '../router'
import { SponsorPicture } from '../view/SponsorPicture'
import { formatRemaining, threshold, useCountdown } from './countdown'
import { isBusy, playProblemText, retryWhenBusy } from './busy'
import { AnswerSaver } from './saver'
import './messages'

/** An attempt started (or continued), with the offset of the server's clock from the device's. */
export interface Started {
  output: StartOutput
  offset: number
}

/**
 * How an attempt is answered (F-S4c): the Taker app's processes (`QB_ATTEMPT_*`; the Sponsor's challenges went in Q125c),
 * where a finished attempt's result is, and what the app keeps of a submission (the Taker app's tab storage).
 */
export interface AnswerFlow {
  save: (input: SaveInput) => Promise<SaveOutput>
  submit: (input: SubmitInput, idempotencyKey: string) => Promise<SubmitOutput>
  resultPath: (attemptId: string) => string
  onSubmitted?: (result: SubmitOutput) => void
  onAutoSubmitted?: (attemptId: string) => void
  /**
   * Called before the player leaves for the result by itself (submitted, the time up, finished elsewhere): the Taker
   * app takes down the history entry that asks before leaving by the back gesture (Q120b).
   */
  beforeLeave?: () => Promise<void>
}

/**
 * The first row of the Taker's answering (board ⑧): the sponsor's picture and name, and the quiz's title; `'loading'`
 * while they are read (grey placeholders), null when they could not be (the row keeps the countdown alone). The
 * Sponsor app's challenges pass none: their page has its own head.
 */
export type PlayHead = { sponsorName: string; sponsorAvatar: string | null; title: string } | 'loading' | null

/** Whether a call was refused with one of these codes. */
export function refusedWith(error: unknown, ...codes: string[]): boolean {
  return error instanceof ApiError && error.violations.some((v) => codes.includes(v.ruleCode))
}

/** The grace after the deadline in which a submission is still taken (`PlayLimits.SUBMIT_GRACE`). */
export const SUBMIT_GRACE_MS = 5_000

/** An option's letter in the order shown (A, B, C…). */
export const letter = (index: number) => String.fromCharCode(65 + index)

/** The answers as the server gives them, by question number. */
function answerMap(answers: Given[]): Map<number, number[]> {
  return new Map(answers.map((a) => [a.questionNo, [...a.selected]]))
}

type SaveState = 'idle' | 'saving' | 'saved' | 'failed'

/** The countdown, always on screen; screen readers hear it only at its thresholds (a minute, ten seconds). */
function Timer({ left }: { left: number }) {
  const { t } = useTranslation(QB)
  const reached = threshold(left)
  const low = reached !== null
  return (
    <>
      <span role="timer" aria-label={t('answer.timeLeft')} data-testid="play-timer" data-low={low || undefined}
        // Board ⑧: 15 px bold with a 16 px clock; red in the last minute (Q114 D5, kept).
        className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[15px] font-bold tabular-nums',
          low ? 'bg-destructive text-destructive-foreground' : 'bg-muted')}>
        <Clock aria-hidden className="size-4" />
        {formatRemaining(left)}
      </span>
      <span className="sr-only" aria-live="polite" data-testid="play-timer-announcement">
        {reached === 60_000 ? t('answer.oneMinuteLeft') : reached === 10_000 ? t('answer.tenSecondsLeft') : ''}
      </span>
    </>
  )
}

/** Board ⑧'s first row: the sponsor and the quiz, then the countdown; no way back in it (the back gesture asks). */
function HeadRow({ head, children }: { head: PlayHead | undefined; children: ReactNode }) {
  return (
    <div className="flex min-h-10 items-center gap-2" data-testid="play-head">
      {head === 'loading' ? (
        <div aria-hidden className="flex min-w-0 flex-1 items-center gap-2" data-testid="play-head-loading">
          <Skeleton className="ml-1 size-10 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-3 w-40" />
          </div>
        </div>
      ) : head ? (
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <SponsorPicture avatar={head.sponsorAvatar}
            name={head.sponsorName || head.title} className="ml-1" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-[15px] font-bold" data-testid="play-sponsor-name">{head.sponsorName}</span>
            <span className="text-muted-foreground truncate text-[13px]" data-testid="play-title">{head.title}</span>
          </span>
        </span>
      ) : <span className="flex-1" />}
      {children}
    </div>
  )
}

/**
 * The grey placeholder of the answering page while its attempt is read (⑦d: no spinner): the first row, the progress,
 * the question and four options, as board ⑧ lays them out.
 */
export function PlayPlaceholder({ note, ...rest }: { note?: string; 'data-testid'?: string }) {
  return (
    <section className="flex flex-col gap-4 pt-1.5" aria-busy="true" {...rest}>
      <HeadRow head="loading"><Skeleton className="h-8 w-20 rounded-full" /></HeadRow>
      <div aria-hidden className="flex flex-col gap-4">
        <Skeleton className="mx-1 h-4 w-44" />
        <Skeleton className="mx-1 h-1 rounded-full" />
        <Skeleton className="mt-3 h-3 w-36" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-2/3" />
      </div>
      <div aria-hidden className="-mx-4 flex flex-col border-t">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex min-h-[58px] items-center gap-3 border-b px-4">
            <Skeleton className="size-[22px] rounded-full" />
            <Skeleton className="h-4 flex-1" />
          </div>
        ))}
      </div>
      {note && <p className="text-muted-foreground text-center text-sm" role="status">{note}</p>}
    </section>
  )
}

/** A black pill of the bottom bar and the sheets (board ⑧: 48 px, the whole width left). */
const DARK_PILL = 'bg-foreground text-background hover:bg-foreground/90 h-12 rounded-full text-base font-bold'
/** 上一题 and 继续答题: the boards' outline pill (#cfd9d6 line, no fill, in the dark look too). */
const LIGHT_PILL = `${QB_OUTLINE} h-12 rounded-full text-base font-bold`

/**
 * One question per page (U-30 – U-32, U-41; boards ⑧ ⑧b ⑧c, Q120b), shared by the Learner app and the Sponsor app's
 * challenges (F-S4c): the first row (the sponsor, the quiz, the countdown by the server's clock), the progress that
 * opens the question numbers, the options as full-width rows (radio buttons for a single choice, check boxes
 * otherwise), and the bottom bar with previous and next; answers saved as they change, the current question on every
 * move. Submitting asks first, naming the questions not answered; when the time runs out the answers are submitted
 * without asking.
 */
export function Player({ started, flow, head }: { started: Started; flow: AnswerFlow; head?: PlayHead }) {
  const { t } = useTranslation(QB)
  const { output, offset } = started
  const questions = output.questions
  const total = questions.length
  const [index, setIndex] = useState(() => Math.min(Math.max(output.currentIndex, 0), Math.max(total - 1, 0)))
  const [answers, setAnswers] = useState(() => answerMap(output.answers))
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [submitting, setSubmitting] = useState<'manual' | 'auto' | null>(null)
  const [busy, setBusy] = useState(false)
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [gridOpen, setGridOpen] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const firstRender = useRef(true)
  // One key for this attempt's submission, whoever retries it: a lost answer's retry returns the first one.
  const [submitKey] = useState(() => crypto.randomUUID())
  // Aborted when the player goes away: a busy submission stops trying (the server finishes it when its time is up).
  const page = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    page.current = controller
    return () => controller.abort()
  }, [])
  const attemptId = output.attemptId
  // To the result, by itself: what keeps the back gesture asking is taken down first.
  const toResult = useCallback(async () => {
    await flow.beforeLeave?.()
    navigate(flow.resultPath(attemptId), { replace: true })
  }, [flow, attemptId])
  // The player is keyed by the attempt: one saver for its life.
  const [saver] = useState(() => new AnswerSaver({
    attemptId,
    save: (input) => {
      setSaveState('saving')
      return flow.save(input)
    },
    onSaved: () => setSaveState('saved'),
    onError: () => setSaveState('failed'),
    // The attempt is over: its time ran out (the countdown submits) or it was submitted elsewhere (its result).
    isFatal: (error) => refusedWith(error, CODE.attemptExpired, CODE.attemptNotInProgress),
    onFatal: (error) => {
      setSaveState('idle')
      if (refusedWith(error, CODE.attemptNotInProgress)) void toResult()
    },
  }))
  // Leaving the page saves what is pending (the server keeps it for continuing).
  useEffect(() => () => void saver.flush(), [saver])

  // Each move to another question puts focus on its heading, so screen readers read where they are.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    heading.current?.focus()
  }, [index])

  const allAnswers = (): Given[] =>
    [...answers].filter(([, selected]) => selected.length > 0).map(([questionNo, selected]) => ({ questionNo, selected }))

  const submit = useCallback(async (how: 'manual' | 'auto') => {
    if (submitting) return
    setSubmitting(how)
    setConfirmOpen(false)
    setGridOpen(false)
    setSubmitError(null)
    if (how === 'auto') flow.onAutoSubmitted?.(attemptId)
    // Saves what is still pending first (saving is not queued): a submission that queues past the deadline and its
    // grace ends EXPIRED, and the server then finishes the attempt with the saved answers - all of them.
    await saver.settle()
    const signal = page.current?.signal
    // By the server's clock: past the deadline and the grace a submission is refused, retrying is no use.
    const inTime = () => Date.now() + offset < Date.parse(output.deadline) + SUBMIT_GRACE_MS
    try {
      // The publication is the queue's key before its lock; a busy answer is tried again with the same key.
      const input = { attemptId, publicationId: output.publicationId, currentIndex: index, answers: allAnswers() }
      const result = await retryWhenBusy(() => flow.submit(input, submitKey), { onBusy: setBusy, signal,
        shouldRetry: inTime })
      if (signal?.aborted) return
      flow.onSubmitted?.(result)
      await toResult()
    } catch (error) {
      if (signal?.aborted) return
      // Too late, or finished meanwhile, or still busy when its time ran out: the server finishes it with the saved
      // answers; the result page waits for it.
      if (how === 'auto' || refusedWith(error, CODE.attemptExpired, CODE.attemptFinished, CODE.attemptNotInProgress)
        || (isBusy(error) && !inTime())) {
        if (refusedWith(error, CODE.attemptExpired) || isBusy(error)) flow.onAutoSubmitted?.(attemptId)
        await toResult()
        return
      }
      // Still in progress (offline, a refusal to read): answering, and saving, go on; submitting can be tried again.
      // What stopping dropped is saved again: every answer as the page has it.
      saver.resume()
      answers.forEach((selected, questionNo) => saver.answer(questionNo, selected))
      setSubmitError(error)
      setSubmitting(null)
      setBusy(false)
    }
    // allAnswers reads the current answers; the callback is rebuilt when they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitting, attemptId, output.publicationId, output.deadline, offset, index, answers, saver, submitKey, toResult])

  const left = useCountdown(output.deadline, offset, () => void submit('auto'))
  // Shortly before the deadline what is pending is saved (saving is refused after it): should the automatic
  // submission then queue past its grace, the server finishes the attempt with these answers.
  const closing = left > 0 && left <= 2_000
  useEffect(() => {
    if (closing) void saver.flush()
  }, [closing, saver])

  if (total === 0) return <PageState kind="empty" description={t('answer.noQuestions')} />
  const question = questions[index]
  const chosen = answers.get(question.no) ?? []
  // A survey (Q12) is submitted only with every question answered (a single choice by one option). A scored
  // question with one correct option is a single choice too (the server says which, D-Q5-2): radio buttons.
  const survey = output.kind === 'SURVEY'
  const single = question.selection === 'SINGLE'
  const open = unansweredOf(questions, answers)
  const unanswered = open.length
  const done = total - unanswered
  const blocked = survey && unanswered > 0
  const last = index === total - 1
  // Numbered as shown (the page's "question n"), not by the server's numbers.
  const shownNo = (questionNo: number) => questions.findIndex((q) => q.no === questionNo) + 1
  const openList = open.map((no) => t('answer.questionNo', { n: shownNo(no) })).join(t('answer.listJoin'))
  const locked = submitting !== null

  const choose = (next: number[]) => {
    setAnswers((current) => new Map(current).set(question.no, next))
    setSaveState('idle')
    saver.answer(question.no, next)
  }
  const toggle = (option: number, on: boolean) =>
    choose(on ? [...new Set([...chosen, option])] : chosen.filter((o) => o !== option))
  const go = (to: number) => {
    setIndex(to)
    void saver.move(to)
  }
  const hint = survey ? t(single ? 'answer.hintOne' : 'answer.hintAny')
    : `${t('answer.pointsShort', { count: question.points })} · ${t(single ? 'answer.hintCorrect' : 'answer.hintAll')}`

  return (
    <section className="flex min-h-dvh flex-col" data-testid="play" aria-labelledby="play-question"
      data-submitting={locked || undefined}>
      {/* Board ⑧: the first row and the progress stay at the top, the countdown always on screen. */}
      <div className={cn('bg-background sticky z-[5] -mx-4 flex flex-col gap-2.5 border-b px-2.5 pt-1.5 pb-2.5',
        head === undefined ? 'top-12' : 'top-0')}>
        <HeadRow head={head}><Timer left={left} /></HeadRow>
        <button type="button" onClick={() => setGridOpen(true)} data-testid="play-grid-open"
          aria-label={t('answer.gridLabel', { n: index + 1, total, done })}
          className="mx-1 flex flex-col gap-1.5 text-left">
          <span className="flex w-full items-center gap-1.5 text-sm">
            <span data-testid="play-progress">
              <b className="text-[15px]">{t('answer.at', { n: index + 1 })}</b>{' '}
              <span className="text-muted-foreground">{t('answer.ofTotal', { total, done })}</span>
            </span>
            <span className="text-primary ml-auto flex items-center gap-0.5 font-bold">
              {t('answer.grid')}
              <ChevronDown aria-hidden className="size-4" />
            </span>
          </span>
          <span aria-hidden className="bg-muted relative h-1 w-full overflow-hidden rounded-full">
            <span className="bg-primary absolute inset-y-0 left-0 rounded-full transition-[width]"
              data-testid="play-progress-bar" data-done={Math.round((done / total) * 100)}
              style={{ width: `${(done / total) * 100}%` }} />
          </span>
        </button>
      </div>
      <fieldset className="flex flex-col gap-3.5 pt-5" aria-describedby="play-hint" disabled={locked}>
        {/* Safari keeps a box for a legend even with display: contents and shrinks it, so the question wrapped mid-word; w-full gives that box the full column. */}
        <legend className="contents w-full">
          {/* Board ⑧: the kind, the points and what to choose, above the question. */}
          <span id="play-hint" className="text-muted-foreground text-[13px]" data-testid="play-choice"
            data-choice={single ? 'single' : 'multiple'}>
            {t(single ? 'answer.kindSingle' : 'answer.kindMultiple')} · {hint}
          </span>
          <h1 id="play-question" ref={heading} tabIndex={-1}
            className="text-[19px] leading-[1.45] font-bold outline-none" data-testid="play-question">
            <span className="sr-only">{t('answer.at', { n: index + 1 })} {t('answer.ofTotal', { total, done })}: </span>
            {question.stem}
          </h1>
        </legend>
        {question.image && (
          <FileImage fileId={question.image} variant="w640" alt={t('answer.questionImage')}
            className="max-h-64 w-full rounded-md object-contain" />
        )}
        <OptionList single={single} value={chosen} onChoose={(option) => choose([option])}>
          {question.options.map((option, i) => {
            const id = `option-${question.no}-${option.no}`
            const checked = chosen.includes(option.no)
            return (
              <li key={option.no} className="border-b">
                {/* Board ⑧ (no frames round the options): a full-width row; chosen, the whole row light green. */}
                <label htmlFor={id} data-testid="play-option" data-row data-checked={checked || undefined}
                  className={cn('flex min-h-[58px] cursor-pointer items-center gap-3 px-4 py-3.5 text-base leading-[1.45]',
                    checked ? 'bg-accent font-bold' : 'hover:bg-accent/60')}>
                  {single
                    ? <RadioGroupItem id={id} value={String(option.no)}
                      className="data-[state=checked]:border-primary size-[22px] border-2 [&_svg]:size-2.5" />
                    : <Checkbox id={id} checked={checked} onCheckedChange={(value) => toggle(option.no, value === true)}
                      className="size-[22px] rounded-[5px] border-2" />}
                  <span aria-hidden className="text-muted-foreground w-3.5 shrink-0 text-[15px] font-semibold">{letter(i)}</span>
                  <span className="flex flex-1 flex-col gap-2">
                    {option.text && <span>{option.text}</span>}
                    {option.image && (
                      <FileImage fileId={option.image} variant="w320" alt={option.text ? '' : t('answer.optionImage',
                        { letter: letter(i) })} className="max-h-40 w-full rounded-md object-contain" />
                    )}
                  </span>
                </label>
              </li>
            )
          })}
        </OptionList>
      </fieldset>
      {submitError !== null && (
        <Alert variant="destructive" className="mt-4" data-testid="play-submit-error">
          <AlertDescription>{playProblemText(submitError)}</AlertDescription>
        </Alert>
      )}
      {blocked && last && (
        <p id="play-incomplete" className="text-muted-foreground mt-4 text-sm" data-testid="play-incomplete">
          {t('answer.surveyIncomplete', { count: unanswered })}{' '}
          <Button variant="link" className="h-auto p-0" onClick={() => go(questions.findIndex((q) => q.no === open[0]))}
            data-testid="play-first-unanswered">
            {t('answer.toUnanswered')}
          </Button>
        </p>
      )}
      {/* Board ⑧: the bottom bar, fixed: the saving, previous and next (submit on the last question). */}
      <nav aria-label={t('answer.navigation')}
        className="bg-background sticky bottom-0 z-[5] -mx-4 mt-auto flex flex-col gap-2 border-t px-4 pt-2.5 pb-[max(1.375rem,env(safe-area-inset-bottom))]">
        {locked ? (
          <p className="text-muted-foreground text-center text-xs" role="status" data-testid="play-submitting"
            data-busy={busy || undefined}>
            {busy ? t('answer.busy') : submitting === 'auto' ? t('answer.timeUp') : t('answer.submitting')}
          </p>
        ) : (
          <p className={cn('text-center text-xs', saveState === 'failed' ? 'text-destructive' : 'text-muted-foreground')}
            role="status" data-testid="play-save-state" data-state={saveState}>
            {saveState === 'saving' ? t('answer.saving') : saveState === 'failed' ? t('answer.saveFailed')
              : t('answer.autoSaved')}
          </p>
        )}
        <div className="flex gap-2.5">
          {/* Q114 D7: none on the first question, its place kept. */}
          <Button variant="outline" disabled={index === 0 || locked} onClick={() => go(index - 1)}
            data-testid="play-previous" className={cn(LIGHT_PILL, 'w-[110px] shrink-0', index === 0 && 'invisible')}
            aria-hidden={index === 0 || undefined}>
            {t('answer.previous')}
          </Button>
          {last ? (
            // aria-disabled rather than disabled: the button keeps its focus and says why it waits.
            <Button onClick={() => !blocked && !locked && setConfirmOpen(true)}
              aria-disabled={blocked || locked || undefined}
              aria-describedby={blocked ? 'play-incomplete' : undefined} data-testid="play-submit"
              className={cn(DARK_PILL, 'flex-1', (blocked || locked) && 'cursor-not-allowed opacity-50')}>
              {t('answer.submit')}
            </Button>
          ) : (
            <Button onClick={() => go(index + 1)} disabled={locked} data-testid="play-next"
              className={cn(DARK_PILL, 'flex-1')}>
              {t('answer.next')}
            </Button>
          )}
        </div>
      </nav>
      {/* Board ⑧b: the question numbers, five to a row; a tap goes to the question. */}
      <Sheet open={gridOpen} onOpenChange={setGridOpen}>
        <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} data-testid="play-grid"
          aria-label={t('answer.grid')}
          className="mx-auto max-w-(--x-column) gap-3 rounded-t-[20px] px-4 pt-2 pb-6">
          <span aria-hidden className="bg-border mx-auto mt-1 h-1 w-10 rounded-full" />
          <div className="text-muted-foreground flex items-center gap-3.5 text-[13px]" data-testid="play-grid-legend">
            <SheetTitle className="text-foreground mr-auto text-base font-bold" data-testid="play-grid-title">
              {t('answer.gridTitle', { total })}
            </SheetTitle>
            <span className="flex items-center gap-1">
              <span aria-hidden className="border-primary bg-accent size-3 rounded-[4px] border" />
              {t('answer.gridDone', { count: done })}
            </span>
            <span className="flex items-center gap-1">
              <span aria-hidden className="size-3 rounded-[4px] border" />
              {t('answer.gridLeft', { count: unanswered })}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, i) => {
              const answered = answeredBy(q, answers.get(q.no) ?? [])
              const current = i === index
              return (
                <button key={q.no} type="button" data-testid="play-grid-cell" data-current={current || undefined}
                  data-answered={answered || undefined} aria-current={current ? 'step' : undefined}
                  aria-label={t(answered ? 'answer.cellDone' : 'answer.cellLeft', { n: i + 1 })}
                  onClick={() => {
                    setGridOpen(false)
                    if (i !== index) go(i)
                  }}
                  className={cn('h-11 rounded-[12px] border text-[15px] font-bold',
                    answered ? 'border-primary bg-accent text-primary' : 'text-muted-foreground',
                    current && 'border-foreground border-2')}>
                  {i + 1}
                </button>
              )
            })}
          </div>
        </SheetContent>
      </Sheet>
      {/* Board ⑧c: before submitting, the questions not answered by their numbers. */}
      <Sheet open={confirmOpen} onOpenChange={setConfirmOpen}>
        <SheetContent side="bottom" showCloseButton={false} data-testid="play-confirm"
          className="mx-auto max-w-(--x-column) gap-2.5 rounded-t-[24px] px-4 pt-[22px] pb-6">
          <SheetTitle className="text-[19px] font-extrabold">{t('answer.confirmTitle')}</SheetTitle>
          <SheetDescription className="text-[15px] leading-[1.6]" data-testid="play-confirm-text">
            {unanswered > 0 ? t('answer.confirmLeft', { count: unanswered, list: openList }) : t('answer.confirmAll')}
          </SheetDescription>
          <div className="mt-2 flex gap-2.5">
            <Button variant="outline" className={cn(LIGHT_PILL, 'flex-1')} onClick={() => setConfirmOpen(false)}
              data-testid="play-confirm-cancel">
              {t('answer.keepAnswering')}
            </Button>
            <Button className={cn(DARK_PILL, 'flex-1')} onClick={() => void submit('manual')}
              data-testid="play-confirm-submit">
              {t('answer.submit')}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </section>
  )
}

/**
 * The options of a question: check boxes, or radio buttons for a single choice (a survey's, Q12, or a scored question
 * with one correct option), which hold one option. Board ⑧: full-width rows between thin lines.
 */
function OptionList({ single, value, onChoose, children }: { single: boolean; value: number[];
  onChoose: (option: number) => void; children: ReactNode }) {
  const list = <ul className="-mx-4 mt-1 flex flex-col border-t" data-testid="play-options">{children}</ul>
  if (!single) return list
  return (
    <RadioGroup value={value.length === 1 ? String(value[0]) : ''} aria-labelledby="play-question"
      onValueChange={(next) => onChoose(Number(next))}>
      {list}
    </RadioGroup>
  )
}
