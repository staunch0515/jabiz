import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { choiceOf, readQuestionSummary } from './api'
import { QUIZZES_QUERY } from './paths'
import './messages'

/** What the editor's right column shows of a question (Q119o, S9: the phone). */
export interface ShownQuestion {
  no: number
  stem: string
  options: { text: string; correct: boolean }[]
  points: number
  survey: boolean
}

/**
 * The questions' summary (`qb.sponsor.quiz-question-summary`), read by the editor's header, its questions' section and
 * the question bank. Fresh until an edit invalidates the quizzes' queries: the second reader does not read it again
 * (F-S6d: opening the editor costs the same requests whatever the size).
 */
export function useQuestionSummary(quizId: string) {
  return useQuery({ queryKey: [...QUIZZES_QUERY, 'question-summary', quizId], queryFn: () => readQuestionSummary(quizId),
    staleTime: Infinity })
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
