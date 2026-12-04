import { Button } from '@jabiz/ui'
import { Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Bone, Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import { BrandMark } from '../qb/Illustrations'
import { pickText, type I18nText } from '../qb/legal'
import { Link, Redirect } from '../qb/router'
import { videoLength } from '../qb/view/FeedCard'
import { FileImage } from '../qb/FileImage'
import { i18nOf } from '../pages/result/LitGains'
import { needsScholar, usePlatformGates } from './api'
import { useScholarQuiz } from './scholar'
import './messages'
import { brandName } from './messages'
import { questionsAnswered, wholeMinutes } from './model'

/** Where a publication's page is. */
export const publicationHref = (publicationId: string) => `/p/${encodeURIComponent(publicationId)}`

/**
 * Becoming a scholar (Q123a, board ㊹): right after the welcome step while the scholar gate is on and the caller has not
 * lit its node. The brand's row, the title, what it takes (the official quiz's video minutes and questions, from the
 * publication), the node with what lighting it does, the quiz as a row, a sentence on looking around first; at the foot
 * "开始挑战" (the quiz's page) and "先看看" (the home). Once a scholar, or while the gate is off, the home.
 */
export function ScholarIntro({ country }: { country: string | null }) {
  const { t, i18n } = useTranslation(APP)
  const language = i18n.language
  const gates = usePlatformGates()
  const gate = gates.data?.scholar
  const publicationId = gate?.publicationId ?? null
  const publication = useScholarQuiz(gate, country)
  if (gates.isSuccess && !needsScholar(gate)) return <Redirect to="/" />
  const brand = brandName(language)
  const loading = gates.isPending || (!!publicationId && publication.isPending)
  const quiz = publication.data ?? null
  const nodeName = pickText(i18nOf(gate?.nodeName) as I18nText | null, language).text
  const minutes = wholeMinutes(quiz?.videoDurationSec)
  const count = quiz ? questionsAnswered(quiz) : 0
  return (
    <section className="flex min-h-full flex-col" aria-labelledby="scholar-intro-title" data-testid="scholar-intro">
      <div className="flex items-center gap-2.5 pt-1">
        <BrandMark className="size-10 shrink-0" />
        <span className="text-[18px] font-extrabold">{brand}</span>
      </div>
      <h1 id="scholar-intro-title" className="pt-[18px] text-[26px] leading-[1.35] font-extrabold">{t('become.scholar.title')}</h1>
      {loading ? (
        <Loading className="gap-3 pt-3" data-testid="scholar-intro-loading">
          <Bone.Bar width={95} />
          <Bone.Bar width={70} />
          <Bone.Media className="mt-2 h-20" />
        </Loading>
      ) : !quiz ? (
        <p className="text-muted-foreground pt-2 text-[15px] leading-[1.7]" data-testid="scholar-intro-none">
          {t('become.scholar.none')}
        </p>
      ) : (
        <>
          <p className="text-foreground/85 pt-2 text-[15px] leading-[1.7]" data-testid="scholar-intro-text">
            {minutes != null
              ? t('become.scholar.intro', { minutes: t('become.minutes', { count: minutes }), count })
              : t('become.scholar.introNoVideo', { count })}
          </p>
          {nodeName && (
            <div className="border-border mt-4 flex items-center gap-3 rounded-[18px] border px-3 py-3"
              data-testid="scholar-intro-node">
              <span aria-hidden className="border-primary/35 bg-primary/10 flex size-10 shrink-0 items-center justify-center rounded-full border-2">
                <span className="bg-primary size-5 rounded-full" />
              </span>
              <span className="flex min-w-0 flex-col">
                <b className="text-[16px]">{nodeName}</b>
                <span className="text-muted-foreground text-[13px]">{t('become.scholar.nodeHint')}</span>
              </span>
            </div>
          )}
          <Link to={publicationHref(quiz.publicationId)} data-testid="scholar-intro-video"
            className="bg-muted/60 text-foreground mt-3.5 flex items-center gap-2.5 rounded-xl p-2 no-underline">
            <span className="bg-primary/80 relative h-11 w-[72px] shrink-0 overflow-hidden rounded-lg">
              {quiz.cover && <FileImage fileId={quiz.cover} variant="w640" alt="" className="size-full object-cover" />}
              {videoLength(quiz.videoDurationSec) && (
                <span className="absolute right-1 bottom-0.5 text-[10px] font-bold text-white">
                  {videoLength(quiz.videoDurationSec)}
                </span>
              )}
            </span>
            <span className="flex min-w-0 flex-col">
              <b className="truncate text-[15px]">{quiz.name}</b>
              <span className="text-muted-foreground text-[12.5px]">{t('become.scholar.quizMeta', { brand, count })}</span>
            </span>
          </Link>
        </>
      )}
      <p className="text-muted-foreground pt-3.5 text-[13px] leading-[1.6]" data-testid="scholar-intro-guest">
        {t('become.scholar.guest')}
      </p>
      <div className="border-border bg-background sticky bottom-0 mt-auto -mx-4 flex flex-col gap-2.5 border-t px-4 pt-3 pb-6">
        {quiz && (
          <Button asChild className="h-[50px] rounded-full text-[17px]">
            <Link to={publicationHref(quiz.publicationId)} data-testid="scholar-intro-start">
              <Play aria-hidden className="fill-current" />
              {t('become.scholar.start')}
            </Link>
          </Button>
        )}
        <Button asChild variant="outline" className="border-qb-outline h-[46px] rounded-full text-[15px]">
          <Link to="/" data-testid="scholar-intro-later">{t('become.scholar.later')}</Link>
        </Button>
      </div>
    </section>
  )
}
