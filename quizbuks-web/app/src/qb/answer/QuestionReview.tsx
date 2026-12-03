import { cn, MarkdownView } from '@jabiz/ui'
import { CircleCheck, CircleX } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { QB } from '../messages'
import type { QuestionResult, QuestionView } from '../play'
import { letter } from './Player'
import './messages'

/*
 * A finished attempt's questions (Q20), shared by the Taker app's result page and the Sponsor app's challenge result
 * (F-S4c): what was chosen, and for a scored question whether it was right, the right answer where it differs and the
 * points. Q113d-1 (as x.com's list): a row across the column, its mark in a column of its own (40 px), a divider under
 * it; the list is drawn across the page by the caller.
 */

/** The texts of a question's options, in the order they were shown (letters), for the chosen numbers. */
export function optionTexts(question: QuestionView | undefined, numbers: number[]): string[] {
  if (!question) return []
  return question.options
    .map((option, i) => ({ option, label: letter(i) }))
    .filter(({ option }) => numbers.includes(option.no))
    .map(({ option, label }) => (option.text ? `${label}. ${option.text}` : label))
}

/** A survey's question (Q12): what was chosen, never right or wrong. */
export function SurveyRow({ result, question, index, extra }: { result: QuestionResult; question?: QuestionView;
  index: number; extra?: ReactNode }) {
  const { t } = useTranslation(QB)
  const mine = optionTexts(question, result.selected)
  return (
    <li className="border-border flex gap-2 border-b px-4 py-3" data-testid="result-question">
      <span aria-hidden className="text-muted-foreground flex w-10 shrink-0 justify-center pt-0.5 text-sm font-bold">
        {index + 1}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="font-bold">{t('review.question', { n: index + 1 })}</p>
        {question?.stem && <p>{question.stem}</p>}
        {question && (
          <dl className="text-muted-foreground grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
            <dt>{t('review.yourAnswer')}</dt>
            <dd data-testid="result-mine">{mine.length > 0 ? mine.join(', ') : t('review.noAnswer')}</dd>
          </dl>
        )}
        {extra}
      </div>
    </li>
  )
}

export function QuestionRow({ result, question, index, extra }: { result: QuestionResult; question?: QuestionView;
  index: number; extra?: ReactNode }) {
  const { t } = useTranslation(QB)
  // Scoring's rule: right when the options chosen are exactly the correct ones.
  const right = result.correct.length > 0 && [...result.selected].sort().join() === [...result.correct].sort().join()
  const Icon = right ? CircleCheck : CircleX
  const mine = optionTexts(question, result.selected)
  const correct = optionTexts(question, result.correct)
  return (
    <li className="border-border flex gap-2 border-b px-4 py-3" data-testid="result-question"
      data-correct={right ? 'true' : 'false'}>
      <span className="flex w-10 shrink-0 justify-center">
        <Icon aria-hidden className={cn('size-6', right ? 'text-success' : 'text-destructive')} strokeWidth={2.2} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="flex min-h-5 flex-wrap gap-x-1">
          <span className="font-bold">{t('review.question', { n: index + 1 })}</span>
          <span className="text-muted-foreground">· {right ? t('review.right') : t('review.wrong')}</span>
          <span className="text-muted-foreground">· {t('review.earned', { earned: result.earned, points: result.points })}</span>
        </p>
        {question?.stem && <p>{question.stem}</p>}
        {question && (
          <dl className="text-muted-foreground grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
            <dt>{t('review.yourAnswer')}</dt>
            <dd className="text-foreground" data-testid="result-mine">{mine.length > 0 ? mine.join(', ') : t('review.noAnswer')}</dd>
            {/* Q65: the right answer only where it differs from the taker's. */}
            {!right && (
              <>
                <dt>{t('review.correctAnswer')}</dt>
                <dd className="text-foreground" data-testid="result-correct">{correct.join(', ')}</dd>
              </>
            )}
          </dl>
        )}
        {/* Q119b: the Sponsor's explanation, Markdown rendered here (never raw HTML). */}
        {result.explanation && (
          <div className="bg-muted/60 mt-1 flex flex-col gap-1 rounded-lg px-3 py-2" data-testid="result-explanation">
            <p className="text-muted-foreground text-xs font-semibold">{t('review.explanation')}</p>
            <MarkdownView text={result.explanation} />
          </div>
        )}
        {/* Q60b: what the app shows after the answer (the Taker app: the Sponsor's product for this question). */}
        {extra}
      </div>
    </li>
  )
}


// ---- the answer review page (Q120c, boards ③c ③d ③e) ------------------------------------------------------------

/**
 * How a scored question came out (Q120c): right (the options chosen are exactly the correct ones), none (nothing
 * chosen), missed (only correct options chosen, some left out: the letters of those, in the order shown) or wrong.
 */
export type ReviewOutcome =
  | { kind: 'right' }
  | { kind: 'none' }
  | { kind: 'missed'; letters: string[] }
  | { kind: 'wrong' }

export function reviewOutcome(result: Pick<QuestionResult, 'selected' | 'correct'>,
  question: Pick<QuestionView, 'options'> | undefined): ReviewOutcome {
  const { selected, correct } = result
  if (selected.length === 0) return { kind: 'none' }
  const extra = selected.some((no) => !correct.includes(no))
  const left = correct.filter((no) => !selected.includes(no))
  if (!extra && left.length === 0 && correct.length > 0) return { kind: 'right' }
  if (!extra && left.length > 0) {
    const shown = question?.options.map((option) => option.no) ?? [...correct].sort((a, b) => a - b)
    const letters = shown.flatMap((no, i) => (left.includes(no) ? [letter(i)] : []))
    return { kind: 'missed', letters }
  }
  return { kind: 'wrong' }
}

/** Whether a question is one the review's second tab lists ("wrong and unanswered"). */
export const reviewedWrong = (outcome: ReviewOutcome) => outcome.kind !== 'right'

/** How an option is marked: chosen and correct, chosen and not, correct and not chosen, or neither. */
export type OptionMark = 'mine-right' | 'mine-wrong' | 'correct' | 'plain'

function optionMark(no: number, result: Pick<QuestionResult, 'selected' | 'correct'>): OptionMark {
  const mine = result.selected.includes(no)
  const ok = result.correct.includes(no)
  return mine ? (ok ? 'mine-right' : 'mine-wrong') : ok ? 'correct' : 'plain'
}

/** One option across the column (③c): its mark (round for one answer, square for several), letter, text and note. */
export function ReviewOption({ letter: label, text, mark, multiple }: { letter: string; text: string | null;
  mark: OptionMark; multiple: boolean }) {
  const { t } = useTranslation(QB)
  const chosen = mark === 'mine-right' || mark === 'mine-wrong'
  const strong = mark !== 'plain'
  return (
    <li data-testid="review-option" data-mark={mark}
      className={cn('border-border flex min-h-[50px] items-center gap-3 border-b px-4 py-[11px] text-[15.5px] leading-[1.45]',
        mark === 'mine-right' && 'bg-primary/10', mark === 'mine-wrong' && 'bg-destructive/10')}>
      <span aria-hidden className={cn('flex size-[22px] shrink-0 items-center justify-center border-2 text-[13px] font-black',
        multiple ? 'rounded-[5px]' : 'rounded-full',
        mark === 'mine-right' && 'border-primary bg-primary text-primary-foreground',
        mark === 'mine-wrong' && 'border-destructive bg-destructive text-white',
        mark === 'correct' && 'border-primary bg-background text-primary',
        mark === 'plain' && 'border-input bg-background')}>
        {mark === 'mine-wrong' ? '✕' : mark === 'plain' ? '' : '✓'}
      </span>
      <span aria-hidden className="text-muted-foreground w-3.5 shrink-0 text-[14.5px] font-semibold">{label}</span>
      <span className={cn('min-w-0 flex-1', strong && 'font-bold')}>
        <span className="sr-only">{label}. </span>{text}
      </span>
      {strong && (
        <span data-testid="review-option-note"
          className={cn('shrink-0 text-[12.5px] font-extrabold', mark === 'mine-wrong' ? 'text-destructive' : 'text-primary')}>
          {chosen ? t('review.mine') : t('review.correctOne')}
        </span>
      )}
    </li>
  )
}

/**
 * A finished question on the answer review page (Q120c, ③c): its number, kind and points with how it came out, the
 * stem, every option across the column marked as chosen and correct, and the Sponsor's explanation.
 */
export function ReviewQuestion({ result, question, index }: { result: QuestionResult; question?: QuestionView;
  index: number }) {
  const { t } = useTranslation(QB)
  const outcome = reviewOutcome(result, question)
  const multiple = question?.selection ? question.selection === 'MULTIPLE' : result.correct.length > 1
  const n = index + 1
  const tag = outcome.kind === 'right' ? t('review.tag.right', { earned: result.earned })
    : outcome.kind === 'none' ? t('review.tag.none', { earned: result.earned })
      : outcome.kind === 'missed'
        ? t('review.tag.missed', { letters: outcome.letters.join(t('review.letterSeparator')), earned: result.earned })
        : t('review.tag.wrong', { earned: result.earned })
  const said = outcome.kind === 'right' ? 'right' : outcome.kind === 'none' ? 'none' : 'wrong'
  return (
    <li data-testid="review-question" data-outcome={outcome.kind} aria-label={t(`review.aria.${said}`, { n })}
      className="border-muted border-b-8 pt-[18px] pb-4">
      <p className="text-muted-foreground flex items-center gap-2 px-4 text-[13px]" data-testid="review-question-head">
        <span>
          <b className="text-foreground text-sm">{t('review.question', { n })}</b>
          {' · '}{multiple ? t('review.kind.multiple') : t('review.kind.single')}
          {' · '}{t('review.points', { count: result.points })}
        </span>
        <span data-testid="review-question-tag"
          className={cn('ml-auto flex h-6 shrink-0 items-center rounded-full px-2.5 text-[13px] font-extrabold',
            outcome.kind === 'right' ? 'bg-primary/10 text-primary' : 'bg-destructive/10 text-destructive')}>
          {tag}
        </span>
      </p>
      {question?.stem && (
        <h2 className="mt-2 mb-2.5 px-4 text-[17px] leading-[1.45] font-bold" data-testid="review-stem">{question.stem}</h2>
      )}
      {question && (
        <ul className="border-border border-t">
          {question.options.map((option, i) => (
            <ReviewOption key={option.no} letter={letter(i)} text={option.text}
              mark={optionMark(option.no, result)} multiple={multiple} />
          ))}
        </ul>
      )}
      {result.explanation && (
        // The word "Explanation" leads the text's first line (floated, so the text runs on beside it and under it).
        <div className="text-foreground/85 mx-4 mt-3 flow-root text-sm leading-[1.6]" data-testid="review-explanation">
          <b className="text-foreground float-left mr-2 leading-[1.6]">{t('review.explanation')}</b>
          <MarkdownView text={result.explanation} />
        </div>
      )}
    </li>
  )
}
