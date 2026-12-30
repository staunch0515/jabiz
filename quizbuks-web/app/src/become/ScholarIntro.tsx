import { Alert, AlertDescription, Button, cn, Spinner } from '@jabiz/ui'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useClaimHead, useHideNav } from '../frame/Header'
import { Bone, Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import { playProblemText } from '../play/busy'
import { useStartAttempt } from '../play/useStartAttempt'
import type { PublicationView } from '../qb/play'
import { Phrases } from '../qb/phrases/Phrases'
import { Link, Redirect } from '../qb/router'
import { sponsorShown } from '../qb/sponsorShown'
import { INLINE_VIDEO_ATTRIBUTES, isShorts, videoKind } from '../qb/video'
import { noteVideoElement, useFirstVertical, useShapesReady } from '../qb/videoShape'
import { useVideoFailed, videoError } from '../qb/videoFailures'
import { leadVideo, videoPlayersOf } from '../qb/view/Materials'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { VideoPlayer } from '../qb/view/VideoPlayer'
import { VideoPoster } from '../qb/view/VideoPoster'
import { needsScholar, usePlatformGates } from './api'
import './messages'
import { questionsAnswered, rightToPass } from './model'
import { useScholarQuiz } from './scholar'

/** Where a publication's page is (board ㊹b, the official quiz's rules). */
export const publicationHref = (publicationId: string) => `/p/${encodeURIComponent(publicationId)}`

/** The fixed bar's main button (board ㊹2: dark, 50 px, full width). */
const MAIN_PILL = 'bg-foreground text-background hover:bg-foreground/90 dark:bg-primary dark:text-primary-foreground h-[50px] w-full rounded-full text-[17px] font-bold'

/**
 * Becoming a scholar (board ㊹2, v294, replacing ㊹): right after the welcome step while the scholar gate is on and the
 * caller has not lit its node. The title and one sentence (how many questions, from the official quiz), the quiz's
 * video as a still that plays where it is (16:9, or 9:16 for an upright video, 2026-12-24), the quiz as a block leading to its rules (㊹b: its title, the Sponsor's
 * round picture and company, "N 题 · 答对 M 题合格" from the quiz), and in a bar fixed at the foot "开始挑战", which starts
 * the attempt and goes straight to the first question. Once a scholar, or while the gate is off, the home.
 */
export function ScholarIntro({ country }: { country: string | null }) {
  const { t } = useTranslation(APP)
  // T2: the page stands alone (no bar with ←, no bottom menu); the first line is the title.
  useClaimHead()
  useHideNav()
  const gates = usePlatformGates()
  const gate = gates.data?.scholar
  const publicationId = gate?.publicationId ?? null
  const publication = useScholarQuiz(gate, country)
  const start = useStartAttempt()
  // 2026-12-24: drawn once the video's shape is known (a file's metadata, `videoShape`): an upright video is 9:16 from
  // the first paint, never a strip in a 16:9 box.
  const quiz = publication.data ?? null
  const shapesReady = useShapesReady(quiz ? videoPlayersOf(quiz.materials ?? [], quiz.video ?? null) : [], !!quiz)
  if (gates.isSuccess && !needsScholar(gate)) return <Redirect to="/" />
  const loading = gates.isPending || (!!publicationId && publication.isPending) || (!!quiz && !shapesReady)
  const count = quiz ? questionsAnswered(quiz) : 0
  return (
    <section className="flex flex-1 flex-col" aria-labelledby="scholar-intro-title" data-testid="scholar-intro">
      <h1 id="scholar-intro-title" className="pt-6 text-[26px] leading-[1.3] font-extrabold text-balance">
        <Phrases>{t('become.scholar.page.title')}</Phrases>
      </h1>
      {loading ? (
        <Loading className="gap-3 pt-2" data-testid="scholar-intro-loading">
          <Bone.Bar width={90} />
          <Bone.Media className="mt-3 aspect-video rounded-[12px]" />
          <Bone.Bar width={60} />
          <Bone.Bar width={45} />
        </Loading>
      ) : !quiz ? (
        <p className="text-muted-foreground pt-2 text-[16px] leading-[1.6]" data-testid="scholar-intro-none">
          {t('become.scholar.none')}
        </p>
      ) : (
        <>
          <p className="text-foreground/85 pt-2 text-[16px] leading-[1.6]" data-testid="scholar-intro-text">
            {t('become.scholar.page.lead', { count })}
          </p>
          <VideoStill quiz={quiz} />
          <QuizBlock quiz={quiz} />
        </>
      )}
      <div className="border-border bg-background sticky bottom-0 mt-auto -mx-4 flex flex-col gap-2.5 border-t px-4 pt-3 pb-6"
        data-testid="scholar-intro-bar">
        {start.isError && (
          <Alert variant="destructive" data-testid="scholar-intro-start-error">
            <AlertDescription>{playProblemText(start.error)}</AlertDescription>
          </Alert>
        )}
        <Button className={MAIN_PILL} disabled={!quiz || start.isPending} data-testid="scholar-intro-start"
          onClick={() => quiz && start.mutate({ publicationId: quiz.publicationId, language: quiz.displayLanguage ?? null })}>
          {start.isPending && <Spinner />}
          {start.busy ? t('play.busy') : t('become.scholar.page.start')}
        </Button>
      </div>
    </section>
  )
}

/**
 * The quiz's video as ㊹2 draws it: a 16:9 still with a play circle, the video's own first picture. A video file is its
 * own first frame (the page shows one video, so the one `<video>` is painted; tapping it plays it there with sound and
 * the browser's controls). Another site's player shows that site's picture of it where there is one (YouTube), else the
 * quiz's cover, else the player's black ground; tapping puts the player in its place, started. No video (or one that
 * failed to play): no still.
 */
function VideoStill({ quiz }: { quiz: PublicationView }) {
  const { t } = useTranslation(APP)
  const found = leadVideo(quiz.materials ?? [], quiz.video ?? null, quiz.videoShared)
  const failed = useVideoFailed(found?.player)
  const [playing, setPlaying] = useState(false)
  const media = useRef<HTMLVideoElement>(null)
  // 2026-12-24: the video's own shape (`videoShape`; the card's flag for the card's video, a Shorts link upright).
  const vertical = useFirstVertical(found?.player,
    found ? (found.card ? quiz.videoVertical === true : isShorts(found.material?.url)) : false)
  if (!found || failed) return null
  const player = found.player
  const file = videoKind(player) === 'file'
  const title = found.material?.title ?? quiz.name
  const play = () => {
    setPlaying(true)
    const video = media.current
    if (video) {
      video.muted = false
      video.controls = true
      void video.play().catch(() => undefined)
    }
  }
  // An upright video as the home draws it (Q113 §9.3): 9:16, at most 287 px across, at the left.
  const box = cn('relative mt-5 w-full overflow-hidden rounded-[12px] bg-black',
    vertical ? 'aspect-[9/16] max-w-[287px]' : 'aspect-video')
  if (playing && !file) {
    return <VideoPlayer player={player} title={title} autoplay className={box} />
  }
  return (
    <div className={box} data-testid="scholar-intro-video" data-kind={file ? 'file' : 'site'}
      data-vertical={vertical || undefined}>
      {file ? (
        // `#t=0.1`: the browser paints the first frame of a video that has not played (preload of its metadata).
        <video ref={media} {...INLINE_VIDEO_ATTRIBUTES} src={playing ? player : `${player}#t=0.1`} title={title}
          aria-label={title} className="absolute inset-0 size-full object-contain" playsInline preload="metadata"
          muted={!playing} controls={playing} controlsList="nofullscreen" data-testid="scholar-intro-still"
          onError={(event) => videoError(event.currentTarget, player)}
          onLoadedMetadata={(event) => noteVideoElement(event.currentTarget, player)} />
      ) : (
        <VideoPoster player={player} cover={quiz.cover} />
      )}
      {!playing && (
        <button type="button" onClick={play} aria-label={t('become.scholar.page.play', { name: title })}
          data-testid="scholar-intro-play"
          className="focus-visible:ring-ring absolute inset-0 flex items-center justify-center outline-none focus-visible:ring-2">
          <span className="flex size-14 items-center justify-center rounded-full bg-black/55">
            <svg width={22} height={22} aria-hidden><path d="M7 4l12 7-12 7z" fill="#ffffff" /></svg>
          </span>
        </button>
      )}
    </div>
  )
}

/** The quiz as ㊹2 draws it under the video: its title, the Sponsor (24 px round picture and company), the facts. */
function QuizBlock({ quiz }: { quiz: PublicationView }) {
  const { t } = useTranslation(APP)
  const count = questionsAnswered(quiz)
  const right = rightToPass(quiz)
  const sponsor = sponsorShown(quiz)
  return (
    <Link to={publicationHref(quiz.publicationId)} data-testid="scholar-intro-quiz"
      aria-label={t('become.scholar.page.rules', { name: quiz.name })}
      className="text-foreground focus-visible:ring-ring mt-3 flex flex-col gap-1.5 rounded-[8px] no-underline outline-none focus-visible:ring-2">
      <span className="text-[18px] leading-[1.35] font-bold" data-testid="scholar-intro-quiz-name">
        <Phrases>{quiz.name}</Phrases>
      </span>
      {sponsor && (
        <span className="text-foreground/85 flex items-center gap-2 text-[14px]" data-testid="scholar-intro-publisher">
          <SponsorPicture avatar={quiz.sponsorAvatar} name={sponsor} size={32} className="size-6 text-[11px]" />
          <span className="truncate">{sponsor}</span>
        </span>
      )}
      <span className="text-muted-foreground text-[13px]" data-testid="scholar-intro-facts">
        {right != null
          ? t('become.scholar.page.facts', { count, right })
          : t('become.scholar.page.factsPoints', { count, pass: quiz.passScore })}
      </span>
    </Link>
  )
}
