import { ApiError } from '@jabiz/client'
import { Button } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { GraduationCap, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { minuteNow } from '../qb/legal'
import { readPublication, type PublicationView } from '../qb/play'
import { useMainlandChina } from '../qb/region'
import { Link } from '../qb/router'
import { needsScholar, usePlatformGates, type PlatformGate } from './api'
import './messages'
import { questionsAnswered, wholeMinutes } from './model'
import { BECOME_SCHOLAR_PATH } from './paths'

/** The server's refusal of a start before becoming a scholar (Q123a). */
export const NOT_SCHOLAR = 'QB_NOT_SCHOLAR'

export function notScholar(error: unknown): boolean {
  return error instanceof ApiError && error.violations.some((v) => v.ruleCode === NOT_SCHOLAR)
}

/** The scholar gate's official quiz, read once and shared (㊹ and the sentence of ㊹e use the same read). */
export function useScholarQuiz(gate: PlatformGate | undefined, country: string | null, enabled = true) {
  const { i18n } = useTranslation(APP)
  const { mainlandChina, pending } = useMainlandChina()
  const publicationId = gate?.publicationId ?? null
  return useQuery({
    queryKey: ['qb', 'scholar-intro', publicationId, country, mainlandChina],
    queryFn: () => readPublication({ publicationId: publicationId!, at: minuteNow(), country, mainlandChina,
      languages: [i18n.language] }),
    enabled: enabled && !!publicationId && !pending,
    retry: false,
  })
}

/**
 * Whether this publication asks its reader to become a scholar first (board ㊹e): the gate is on, they have not lit
 * its node, and the publication is not on the gate's own map (its quizzes are how to become one).
 */
export function useScholarNeeded(publication: Pick<PublicationView, 'treeId'> | null) {
  const gates = usePlatformGates()
  const gate = gates.data?.scholar
  const needed = needsScholar(gate) && (!publication || !gate?.treeId || publication.treeId !== gate.treeId)
  return { gate, needed }
}

/** "看 2 分钟视频、答 5 道题" when the quiz is read, else the short sentence. */
export function useScholarSentence(gate: PlatformGate | undefined, country: string | null, enabled = true) {
  const { t } = useTranslation(APP)
  const quiz = useScholarQuiz(gate, country, enabled).data ?? null
  const minutes = wholeMinutes(quiz?.videoDurationSec)
  return quiz && minutes != null
    ? t('become.scholar.needed', { minutes: t('become.minutes', { count: minutes }), count: questionsAnswered(quiz) })
    : t('become.scholar.neededShort')
}

/** ㊹e: the sentence and the whole-row "先成为学者" in place of the start. */
export function BecomeScholarFirst({ gate, country }: { gate: PlatformGate | undefined; country: string | null }) {
  const { t } = useTranslation(APP)
  const sentence = useScholarSentence(gate, country)
  return (
    <div className="flex flex-col gap-3" data-testid="detail-not-scholar">
      <p className="text-[15px] leading-relaxed">{sentence}</p>
      <Button asChild className="h-[52px] w-full rounded-full text-[17px] font-bold">
        <Link to={BECOME_SCHOLAR_PATH} data-testid="detail-become-scholar">
          <GraduationCap aria-hidden />
          {t('become.scholar.action')}
        </Link>
      </Button>
    </div>
  )
}

/**
 * ㊹d: the home's first row while the reader must still become a scholar: the play mark, the sentence and "开始挑战",
 * the whole row one link to the official quiz (to ㊹ while its page is not known).
 */
export function FeedScholarNotice() {
  const { t } = useTranslation(APP)
  const { gate, needed } = useScholarNeeded(null)
  if (!needed) return null
  const to = gate?.publicationId ? `/p/${encodeURIComponent(gate.publicationId)}` : BECOME_SCHOLAR_PATH
  return (
    <Link to={to} data-testid="feed-scholar-notice"
      className="bg-primary/5 text-foreground -mx-4 flex items-center gap-3 px-4 py-3 no-underline">
      <span aria-hidden className="border-qb-reward bg-primary flex size-[30px] shrink-0 items-center justify-center rounded-full border-2">
        <Play className="size-3 fill-white text-white" />
      </span>
      <span className="flex-1 text-[14px] leading-normal">{t('become.scholar.notice')}</span>
      <span className="bg-primary text-primary-foreground flex h-8 shrink-0 items-center rounded-full px-3 text-[13.5px] font-bold">
        {t('become.scholar.start')}
      </span>
    </Link>
  )
}
