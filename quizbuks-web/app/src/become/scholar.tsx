import { ApiError } from '@jabiz/client'
import { Button, cn } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { minuteNow } from '../qb/legal'
import { readPublication, type PublicationView } from '../qb/play'
import { useMainlandChina } from '../qb/region'
import { Link } from '../qb/router'
import { NodeGlyph } from '../qb/tree/NodeGlyph'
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

/**
 * ㊹e: "…：看 2 分钟视频、答 5 道题。" once the quiz is read; without the video's length (the card keeps none) "…：答 5 道题。";
 * the short sentence until the quiz is read.
 */
export function useScholarSentence(gate: PlatformGate | undefined, country: string | null, enabled = true) {
  const { t } = useTranslation(APP)
  const quiz = useScholarQuiz(gate, country, enabled).data ?? null
  if (!quiz) return t('become.scholar.neededShort')
  const minutes = wholeMinutes(quiz.videoDurationSec)
  const count = questionsAnswered(quiz)
  return minutes != null
    ? t('become.scholar.needed', { minutes: t('become.minutes', { count: minutes }), count })
    : t('become.scholar.neededNoVideo', { count })
}

/** The gate's node as ㊹d and ㊹e draw it beside their sentence: 42 px, to be challenged, with the gold ring (as ㊹b's). */
function GateGlyph() {
  return (
    <svg aria-hidden width={42} height={42} className="shrink-0" data-testid="scholar-gate-glyph">
      <NodeGlyph cx={21} cy={21} r={11} state="CAN_ANSWER" gate />
    </svg>
  )
}

/** The tinted, rounded box of ㊹d and ㊹e: the glyph, then what follows. */
const GATE_BOX = 'bg-primary/5 text-foreground flex items-center gap-2 rounded-[14px] px-3 py-2.5'

/** ㊹e: at the end of the page, the sentence in its box and the whole-row "先成为学者" in place of the start. */
export function BecomeScholarFirst({ gate, country }: { gate: PlatformGate | undefined; country: string | null }) {
  const { t } = useTranslation(APP)
  const sentence = useScholarSentence(gate, country)
  return (
    <div className="flex flex-col gap-2.5" data-testid="detail-not-scholar">
      <div className={GATE_BOX}>
        <GateGlyph />
        <p className="text-[14px] leading-normal" data-testid="detail-not-scholar-text">{sentence}</p>
      </div>
      <Button asChild className="h-[52px] w-full rounded-full text-[17px] font-bold">
        <Link to={BECOME_SCHOLAR_PATH} data-testid="detail-become-scholar">{t('become.scholar.action')}</Link>
      </Button>
    </div>
  )
}

/**
 * ㊹d: the home's first row while the reader must still become a scholar: in the tinted box the gate's node, the
 * sentence and "开始挑战", the whole box one link to ㊹ (the board's: ㊹ says what it takes, its start leads on).
 */
export function FeedScholarNotice() {
  const { t } = useTranslation(APP)
  const { needed } = useScholarNeeded(null)
  if (!needed) return null
  return (
    <Link to={BECOME_SCHOLAR_PATH} data-testid="feed-scholar-notice" className={cn(GATE_BOX, 'mt-2 mb-1 -mx-0.5 no-underline')}>
      <GateGlyph />
      <span className="flex-1 text-[14px] leading-normal">{t('become.scholar.notice')}</span>
      <span className="bg-primary text-primary-foreground flex h-8 shrink-0 items-center rounded-full px-3 text-[13.5px] font-bold">
        {t('become.scholar.start')}
      </span>
    </Link>
  )
}
