import { useAuth } from '@jabiz/client'
import { Alert, AlertDescription, Button, Spinner } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, Flag, Gift, Link2Off, Mail, Minus, Play, QrCode } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { reviewPath } from '../frame/areas'
import { EntityLead } from '../frame/PageLead'
import { useClaimHead, useHideNav } from '../frame/Header'
import { Bone, Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import { scoreLine } from '../pages/ResultPage'
import { monthDay } from '../pages/result/model'
import { openReviewFromResult } from '../pages/ReviewPage'
import { refusedWith, useStartAttempt } from '../play/useStartAttempt'
import { playProblemText } from '../play/busy'
import { CODE } from '../qb/ids'
import { minuteNow } from '../qb/legal'
import { readAttemptResult, readPublication, type PublicationView } from '../qb/play'
import { problemText } from '../qb/problems'
import { Link, useLocation } from '../qb/router'
import { VideoPlayer } from '../qb/view/VideoPlayer'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { sponsorShown } from '../qb/sponsorShown'
import { sponsorPagePath } from '../qb/page'
import { cn } from '@jabiz/ui'
import {
  becomeSponsorQuery, maskedAddress, pushCodeOf, readBecomeSponsor, trialKeyOf, readBecomeSponsorGrant, sendSponsorLink,
  SPONSOR_SITE_PATH, type BecomeSponsorState,
} from './api'
import './messages'
import { questionsAnswered, wholeMinutes } from './model'
import { formatKudos } from '../qb/kudos'
import { useFirstVertical, useShapesReady } from '../qb/videoShape'

/** The pills of the page's foot: the main one near black, the other an outline (as ㊹ and ③ draw them). */
const MAIN_PILL = 'bg-foreground text-background hover:bg-foreground/90 dark:bg-primary dark:text-primary-foreground h-[50px] w-full rounded-full text-[17px] font-bold'
const OUTLINE = 'border-qb-outline bg-background text-foreground flex h-[46px] w-full items-center justify-center rounded-full border text-[15px] font-bold no-underline'
/** The tinted box of ㉕+ ㉕+d ㉕+g. */
const TINT = 'bg-primary/5 rounded-[16px] px-3.5 py-1'

/**
 * Becoming a Sponsor (Q124; boards ㉕+ ㉕+a ㉕+c ㉕+d ㉕+e ㉕+f ㉕+g, docs/quizbuks/plans/Q124-become-sponsor-push.md §2):
 * the gate quiz of the platform, open to anyone signed in (no scholar first, decision 6). The push code of an operator
 * (`?op=`, from `/r/<code>`) stays in the address, never on the device (decision 3): with it the band "由 X 推荐"
 * (㉕+), a stopped one says so (㉕+c); without it ㉕+a. A pass (㉕+d) says whose Sponsor the person becomes and mails a
 * sign-in link into the Sponsor pages (㉕+e, decision 5); a fail (㉕+f) is challenged again as often as wanted. A
 * Sponsor already sees ㉕+g. Who reviews the application is the server's (`qb.app.become-sponsor`), never chosen here;
 * the platform fee credit is the frozen amount of `qb.app.become-sponsor-grant` (decision 4).
 */
export function BecomeSponsorPage({ country }: { country: string | null }) {
  const { search } = useLocation()
  const { given, code } = pushCodeOf(search)
  const src = trialKeyOf(search)
  // T2: the page stands alone (its own first row, no bottom menu), as ㊹.
  useClaimHead()
  useHideNav()
  const state = useQuery({ queryKey: becomeSponsorQuery(code), queryFn: () => readBecomeSponsor(code), retry: false })
  const [rewatch, setRewatch] = useState(false)
  if (state.isPending) return <PageLoading />
  if (state.isError) {
    return <PageMessage testId="become-sponsor-error" title={problemText(state.error)} />
  }
  const s = state.data
  const inProgress = s.attemptStatus === 'IN_PROGRESS'
  // ㉕+g: a Sponsor already (an existing Sponsor keeps their operator, decision 3).
  if (s.sponsorStatus) return <AlreadySponsor state={s} />
  if (s.passed) return <Passed state={s} />
  // ㉕+c: a code that no longer works (stopped, its operator suspended, or never made); an attempt it started goes on.
  if (given && (!code || !s.codeActive) && !inProgress) return <Stopped />
  if (!s.gated || !s.publicationId) {
    return <NotOpen />
  }
  const finished = !!s.attemptId && !inProgress
  if (finished && !rewatch) return <Failed state={s} code={given ? code : null} src={src} onRewatch={() => setRewatch(true)} />
  return <Intro state={s} code={given ? code : null} src={src} country={country} resume={inProgress} autoplay={rewatch} />
}

/** The gate quiz is not set (the controlled parameter): nothing to challenge yet. */
function NotOpen() {
  const { t } = useTranslation(APP)
  return <PageMessage testId="become-sponsor-not-open" title={t('become.sponsor.notOpenTitle')} text={t('become.sponsor.notOpen')} />
}

function PageLoading() {
  return (
    <Loading className="gap-3 pt-2" data-testid="become-sponsor-loading">
      <Bone.Bar title width={60} />
      <Bone.Bar width={90} />
      <Bone.Media className="mt-2 aspect-video" />
      <Bone.Bar width={80} />
    </Loading>
  )
}

/** A centred message (words already in the page's language) with "去首页" at the foot (㉕+c's shape). */
function PageMessage({ title, text, testId, icon }: { title: string; text?: string; testId: string; icon?: ReactNode }) {
  const { t } = useTranslation(APP)
  return (
    <section className="flex flex-1 flex-col" data-testid={testId}>
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
        {icon}
        <h1 className="text-[22px] font-extrabold" data-testid={`${testId}-title`}>{title}</h1>
        {text && <p className="text-muted-foreground text-[15px] leading-[1.6]">{text}</p>}
      </div>
      <Foot><Link to="/" className={OUTLINE} data-testid="become-sponsor-home">{t('become.sponsor.home')}</Link></Foot>
    </section>
  )
}

/** ㉕+c: the link of a stopped code. */
function Stopped() {
  const { t } = useTranslation(APP)
  return (
    <PageMessage testId="become-sponsor-stopped" title={t('become.sponsor.stoppedTitle')} text={t('become.sponsor.stopped')}
      icon={<span aria-hidden className="bg-muted text-muted-foreground mb-2 flex size-16 items-center justify-center rounded-full">
        <Link2Off className="size-7" />
      </span>} />
  )
}

/** The foot of the page: on the bottom of the screen, its buttons one under the other. */
function Foot({ children }: { children: ReactNode }) {
  return (
    <div className="border-border bg-background sticky bottom-0 mt-auto -mx-4 flex flex-col gap-2.5 border-t px-4 pt-3 pb-6"
      data-testid="become-sponsor-foot">
      {children}
    </div>
  )
}

/** "由 X 推荐" over the page (㉕+ ㉕+g): the operator of the code the page came with. */
function RefBand({ operator }: { operator: string }) {
  return (
    <div className="bg-muted/70 -mx-4 -mt-4 mb-3 flex items-center gap-2 px-4 py-2.5 text-[14px]" data-testid="become-sponsor-ref">
      <QrCode aria-hidden className="text-primary size-[18px] shrink-0" />
      <span><Trans ns={APP} i18nKey="become.sponsor.refBy" values={{ operator }} components={{ b: <b /> }} /></span>
    </div>
  )
}

/**
 * The publisher's row (㉕+ ㉕+a, v277): the quiz's Sponsor, the official one as any other (the requester, 2026-12-15:
 * 「官方就是一个普通的发起方」): its round picture, its company and "发起方入驻"; grey while the quiz is on its way.
 */
function PublisherRow({ quiz, pending }: { quiz: PublicationView | null; pending: boolean }) {
  const { t } = useTranslation(APP)
  const name = sponsorShown(quiz)
  if (pending) return <Loading className="pt-1"><Bone.Bar width={45} /></Loading>
  if (!quiz || !name) return null
  return (
    <div className="flex items-center gap-2.5 pt-1" data-testid="become-sponsor-publisher">
      <SponsorPicture avatar={quiz.sponsorAvatar} name={name} />
      <span className="flex flex-col">
        <b className="text-[17px] font-extrabold" data-testid="become-sponsor-publisher-name">{name}</b>
        <span className="text-muted-foreground text-[13px]">{t('become.sponsor.brandMeta')}</span>
      </span>
    </div>
  )
}

/** A row of the tinted box: its icon (20 px), a title in bold and a line under it. */
function TintRow({ title, text, testId, icon }: { title: string; text: string; testId: string; icon: ReactNode }) {
  return (
    <div className="border-border/60 flex gap-2.5 border-t py-2.5 first:border-t-0" data-testid={testId}>
      <span aria-hidden className="flex size-5 shrink-0 pt-0.5 [&>svg]:size-5">{icon}</span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <b className="text-[15px]">{title}</b>
        <span className="text-muted-foreground text-[13px] leading-[1.55]">{text}</span>
      </span>
    </div>
  )
}

/** The frozen amount a pass earns (at the pass, else now). Nothing is said while it is read, or when it is 0. */
function useGrant(state: BecomeSponsorState) {
  const at = state.passedAt ?? minuteNow()
  return useQuery({ queryKey: ['qb', 'become-sponsor-grant', state.passedAt ?? 'now'],
    queryFn: () => readBecomeSponsorGrant(at), retry: false, staleTime: 60_000 })
}

function GrantRow({ state }: { state: BecomeSponsorState }) {
  const { t } = useTranslation(APP)
  const grant = useGrant(state)
  if (!grant.data) return null
  return <TintRow testId="become-sponsor-grant" icon={<Gift className="text-qb-reward" />} title={t(state.passed ? 'become.sponsor.grantPassed' : 'become.sponsor.grant',
    { amount: formatKudos(grant.data) })} text={t('become.sponsor.grantHint')} />
}

/** "将成为 X 的发起方" / "成为 X 的发起方": the operator the application goes to, and why when it fell back. */
function operatorLine(t: (key: string, values?: Record<string, unknown>) => string, state: BecomeSponsorState): string {
  return state.operatorReason === 'FALLBACK' ? t('become.sponsor.fallback') : ''
}

function useQuiz(publicationId: string | null, country: string | null) {
  const { i18n } = useTranslation(APP)
  const [at] = useState(minuteNow)
  return useQuery({
    queryKey: ['qb', 'become-sponsor-quiz', publicationId, country],
    queryFn: () => readPublication({ publicationId: publicationId!, at, country, languages: [i18n.language] }),
    enabled: !!publicationId, retry: false, staleTime: 60_000,
  })
}

/** ㉕+ (with a code) and ㉕+a (without): what it takes, the video, the rules, "开始挑战". */
function Intro({ state, code, src, country, resume, autoplay }: { state: BecomeSponsorState; code: string | null
  /** The prospecting trial the link came from (`?src=`), onto the attempt with the code. */
  src: string | null
  country: string | null; resume: boolean; autoplay: boolean }) {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const quiz = useQuiz(state.publicationId, country)
  const start = useStartAttempt()
  const q = quiz.data ?? null
  // 2026-12-24: the video in its own shape from its first paint (a file's metadata, `videoShape`).
  const shapesReady = useShapesReady(q?.video ? [q.video] : [], !!q)
  const operator = state.codeOperatorName
  const begin = () => start.mutate({ publicationId: state.publicationId!, language: q?.displayLanguage ?? null,
    pushCode: code, trialKey: src },
    { onError: (error) => {
      // The code was stopped meanwhile: the page reads again and says so (㉕+c).
      if (refusedWith(error, CODE.pushCodeStopped)) void queryClient.invalidateQueries({ queryKey: becomeSponsorQuery(code) })
    } })
  return (
    <section className="flex flex-1 flex-col" aria-labelledby="become-sponsor-title" data-testid="become-sponsor-intro"
      data-code={code ? 'true' : 'false'}>
      {code && operator && <RefBand operator={operator} />}
      <PublisherRow quiz={q} pending={quiz.isPending} />
      <h1 id="become-sponsor-title" className="pt-4 text-[26px] leading-[1.35] font-extrabold">
        {t('become.sponsor.titleRef')}
      </h1>
      <p className="text-muted-foreground pt-1.5 text-[15px] leading-[1.6]">{t('become.sponsor.lead')}</p>
      {quiz.isPending || (q && !shapesReady) ? <Loading className="pt-3"><Bone.Media className="aspect-video" /></Loading>
        : q && <QuizVideo quiz={q} autoplay={autoplay} />}
      <div className={cn(TINT, 'mt-3.5')} data-testid="become-sponsor-box">
        {state.operatorName && (
          // ㉕+a: from the App, the platform's: "成为发起方", no name (as no "由…推荐").
          <TintRow testId="become-sponsor-operator" icon={<Flag className="text-primary" />}
            title={state.operatorReason === 'PLATFORM' ? t('become.sponsor.title')
              : t('become.sponsor.becomeOf', { operator: state.operatorName })}
            text={[operatorLine(t, state), t('become.sponsor.becomeOfHint')].filter(Boolean).join(' ')} />
        )}
        <GrantRow state={state} />
      </div>
      {q && <Rules quiz={q} />}
      {start.isError && !refusedWith(start.error, CODE.pushCodeStopped) && (
        <Alert variant="destructive" className="mt-3" data-testid="become-sponsor-start-error">
          <AlertDescription>{playProblemText(start.error)}</AlertDescription>
        </Alert>
      )}
      <Foot>
        <Button className={MAIN_PILL} disabled={start.isPending || !state.publicationId} onClick={begin}
          data-testid="become-sponsor-start">
          {start.isPending ? <Spinner /> : <Play aria-hidden className="fill-current" />}
          {start.busy ? t('play.busy') : t(resume ? 'become.sponsor.resume' : 'become.sponsor.start')}
        </Button>
      </Foot>
    </section>
  )
}

/** The quiz's video (3:20 on the board; an upright one 9:16, at most 287 px across, at the left), else its cover. */
function QuizVideo({ quiz, autoplay }: { quiz: PublicationView; autoplay: boolean }) {
  const vertical = useFirstVertical(quiz.video, quiz.videoVertical) && !!quiz.video
  return (
    <div className={cn('bg-muted relative mt-3.5 overflow-hidden rounded-[14px]',
      vertical ? 'aspect-[9/16] w-full max-w-[287px]' : 'aspect-video')} data-testid="become-sponsor-video"
      data-vertical={vertical || undefined}>
      {quiz.video
        ? <VideoPlayer player={quiz.video} title={quiz.name} autoplay={autoplay} className="bg-muted size-full overflow-hidden" />
        : null}
    </div>
  )
}

/** The four rows under the box: questions, pass mark, time, chances (from the quiz, never written in). */
function Rules({ quiz }: { quiz: PublicationView }) {
  const { t } = useTranslation(APP)
  const count = questionsAnswered(quiz)
  const each = count > 0 && quiz.fullScore % count === 0 ? quiz.fullScore / count : null
  const minutes = wholeMinutes(quiz.timeLimitSec) ?? 0
  const rows: [string, string, string][] = [
    ['questions', t('become.sponsor.rules.questions'), each !== null
      ? t('become.sponsor.rules.questionsEach', { count, points: each }) : t('become.sponsor.rules.questionsText', { count })],
    ['pass', t('become.sponsor.rules.pass'), t('become.sponsor.rules.passText', { pass: quiz.passScore, full: quiz.fullScore })],
    ['time', t('become.sponsor.rules.time'), t('become.sponsor.rules.timeText', { count: Math.max(1, minutes) })],
    ['chances', t('become.sponsor.rules.chances'), t('become.sponsor.rules.chancesText')],
  ]
  return (
    <dl className="flex flex-col pt-2" data-testid="become-sponsor-rules">
      {rows.map(([key, label, text]) => (
        <div key={key} className="border-border flex justify-between gap-3 border-b py-2.5 text-[14px] last:border-b-0"
          data-testid={`become-sponsor-rule-${key}`}>
          <dt className="text-muted-foreground shrink-0">{label}</dt>
          <dd className="text-right">{text}</dd>
        </div>
      ))}
    </dl>
  )
}

/** The head of the finished pages (㉕+d ㉕+f): the brand, when it was finished, the quiz's name, the score. */
function ResultHead({ state, country }: { state: BecomeSponsorState; country: string | null }) {
  const { t, i18n } = useTranslation(APP)
  const result = useQuery({ queryKey: ['qb', 'attempt-result', state.attemptId], queryFn: () => readAttemptResult(state.attemptId!),
    enabled: !!state.attemptId, retry: false })
  const quiz = useQuiz(state.publicationId, country)
  const r = result.data ?? null
  const passed = state.passed
  return (
    <>
      {/* The quiz's Sponsor, the official one as any other (v277 ㉕+d ㉕+e ㉕+f): its round picture and company. */}
      <EntityLead id="become-sponsor-title" sponsor={{ avatar: quiz.data?.sponsorAvatar ?? null, name: sponsorShown(quiz.data) ?? '' }}
        name={sponsorShown(quiz.data) ?? ''}
        to={quiz.data?.sponsorHandle ? sponsorPagePath(quiz.data.sponsorHandle) : undefined}
        note={r?.submittedAt ? t('result.lead', { when: monthDay(r.submittedAt, i18n.language, true) }) : undefined} />
      {(r?.name ?? quiz.data?.name) && (
        <p className="mt-1.5 text-[17px] leading-snug font-bold" data-testid="become-sponsor-quiz-name">{r?.name ?? quiz.data?.name}</p>
      )}
      <div className="border-border mt-3.5 border-t" aria-hidden />
      {!r ? (
        <Loading className="py-5"><Bone.Bar title width={50} /></Loading>
      ) : (
        <div className="flex items-center gap-4 py-5">
          <span aria-hidden className={cn('flex size-13 shrink-0 items-center justify-center rounded-full',
            passed ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>
            {passed ? <Check className="size-[26px]" strokeWidth={2.6} /> : <Minus className="size-[26px]" />}
          </span>
          <p className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[30px] leading-none font-extrabold tabular-nums" data-testid="become-sponsor-score"
              data-passed={passed ? 'true' : 'false'}>
              {r.score ?? 0}{' '}
              <span className="text-muted-foreground text-[17px] font-semibold">
                {t('result.outOf', { full: r.fullScore ?? 0,
                  verdict: passed ? t('result.verdictPassed') : t('result.verdictFailed') })}
              </span>
            </span>
            <span className="text-muted-foreground text-sm" data-testid="become-sponsor-score-line">{scoreLine(t, r)}</span>
          </p>
        </div>
      )}
      <div className="border-border border-t" aria-hidden />
      {!passed && r && r.passScore !== null && (
        <div className="flex flex-col gap-1 py-4" data-testid="become-sponsor-gap">
          <b className="text-[16px]">{t('become.sponsor.gap', { count: Math.max(0, r.passScore - (r.score ?? 0)) })}</b>
          <span className="text-muted-foreground text-[14px] leading-[1.6]">{t('become.sponsor.gapHint')}</span>
        </div>
      )}
    </>
  )
}

/** ㉕+f: not passed; again as often as wanted, each time shuffled anew (the server's), or the video again. */
function Failed({ state, code, src, onRewatch }: { state: BecomeSponsorState; code: string | null; src: string | null
  onRewatch: () => void }) {
  const { t } = useTranslation(APP)
  // The next round in the language the quiz is shown in (the interface language when it offers it), as the first.
  const quiz = useQuiz(state.publicationId, null)
  const start = useStartAttempt()
  return (
    <section className="flex flex-1 flex-col" aria-labelledby="become-sponsor-title" data-testid="become-sponsor-failed">
      <ResultHead state={state} country={null} />
      {start.isError && (
        <Alert variant="destructive" className="mt-3" data-testid="become-sponsor-start-error">
          <AlertDescription>{playProblemText(start.error)}</AlertDescription>
        </Alert>
      )}
      <Foot>
        {/* Another round carries the code the page came with (decision 3: the code scanned decides); without one,
            the server carries the last round's. */}
        <Button className={MAIN_PILL} disabled={start.isPending}
          onClick={() => start.mutate({ publicationId: state.publicationId!, language: quiz.data?.displayLanguage ?? null,
            pushCode: code, trialKey: src })}
          data-testid="become-sponsor-retry">
          {start.isPending && <Spinner />}
          {start.busy ? t('play.busy') : t('become.sponsor.retry')}
        </Button>
        <button type="button" className={OUTLINE} onClick={onRewatch} data-testid="become-sponsor-rewatch">
          {t('become.sponsor.rewatch')}
        </button>
      </Foot>
    </section>
  )
}

/** ㉕+d (then ㉕+e once mailed): passed, whose Sponsor, the fee credit, and the way on to a computer. */
function Passed({ state }: { state: BecomeSponsorState }) {
  const { t } = useTranslation(APP)
  return (
    <section className="flex flex-1 flex-col" aria-labelledby="become-sponsor-title" data-testid="become-sponsor-passed">
      <ResultHead state={state} country={null} />
      <div className={cn(TINT, 'mt-4')} data-testid="become-sponsor-box">
        <TintRow testId="become-sponsor-operator" icon={<Check className="text-primary" strokeWidth={2.6} />}
          title={t('become.sponsor.passedTitle')}
          text={[t('become.sponsor.willBecome', { operator: state.operatorName ?? '' }), operatorLine(t, state)]
            .filter(Boolean).join(' ')} />
        <GrantRow state={state} />
      </div>
      <OnComputer />
      <Foot>
        {state.attemptId && (
          <Link to={reviewPath(state.attemptId)} onNavigate={() => openReviewFromResult(state.attemptId!)}
            className={OUTLINE} data-testid="become-sponsor-review">
            {t('become.sponsor.review')}
          </Link>
        )}
      </Foot>
    </section>
  )
}

/** ㉕+g: a Sponsor already; the Sponsor's work is on a computer. */
function AlreadySponsor({ state }: { state: BecomeSponsorState }) {
  const { t } = useTranslation(APP)
  return (
    <section className="flex flex-1 flex-col" aria-labelledby="become-sponsor-title" data-testid="become-sponsor-already">
      {state.codeOperatorName && <RefBand operator={state.codeOperatorName} />}
      <span aria-hidden className="bg-primary text-primary-foreground mt-4 flex size-13 items-center justify-center rounded-full">
        <Check className="size-[26px]" strokeWidth={2.6} />
      </span>
      <h1 id="become-sponsor-title" className="pt-4 text-[24px] leading-[1.35] font-extrabold">
        {t('become.sponsor.alreadyTitle', { operator: state.operatorName ?? '' })}
      </h1>
      <p className="text-muted-foreground pt-1.5 text-[15px] leading-[1.6]">{t('become.sponsor.already')}</p>
      <OnComputer />
    </section>
  )
}

/**
 * "发到我的邮箱，在电脑上打开" (㉕+d ㉕+g; sent, ㉕+e), or the Sponsor pages' address to type on a computer with the same
 * address. The mail's link signs in once within 30 minutes (decision 5).
 */
function OnComputer() {
  const { t } = useTranslation(APP)
  const { email } = useAuth()
  const masked = maskedAddress(email)
  const send = useMutation({ mutationFn: sendSponsorLink })
  const [copied, setCopied] = useState(false)
  const site = `${window.location.host}${SPONSOR_SITE_PATH}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${SPONSOR_SITE_PATH}/`)
      setCopied(true)
    } catch {
      // Not allowed here: the address stays on the screen to type.
    }
  }
  return (
    <section className="flex flex-col gap-3 pt-5" data-testid="become-sponsor-computer">
      <div className="flex flex-col gap-0.5">
        <b className="text-[16px]">{t('become.sponsor.nextTitle')}</b>
        <span className="text-muted-foreground text-[14px] leading-[1.6]">{t('become.sponsor.nextText')}</span>
      </div>
      {send.isSuccess ? (
        <>
          <div className="border-border flex gap-3 rounded-[14px] border p-3.5" data-testid="become-sponsor-sent">
            <Mail aria-hidden className="text-primary mt-0.5 size-5 shrink-0" />
            <span className="flex flex-col gap-0.5">
              <b className="text-[15px]">{t('become.sponsor.sentTitle', { email: masked })}</b>
              <span className="text-muted-foreground text-[13px] leading-[1.55]">{t('become.sponsor.sent')}</span>
            </span>
          </div>
          <Button variant="outline" className={OUTLINE} disabled={send.isPending} onClick={() => send.mutate()}
            data-testid="become-sponsor-resend">
            {send.isPending && <Spinner />}
            {t('become.sponsor.resend')}
          </Button>
        </>
      ) : (
        <Button className={MAIN_PILL} disabled={send.isPending} onClick={() => send.mutate()} data-testid="become-sponsor-mail">
          {send.isPending ? <Spinner /> : <Mail aria-hidden />}
          {t('become.sponsor.mail')}
        </Button>
      )}
      {send.isError && (
        <Alert variant="destructive" data-testid="become-sponsor-mail-error">
          <AlertDescription>{problemText(send.error)}</AlertDescription>
        </Alert>
      )}
      <p className="text-muted-foreground pt-1 text-[14px]">{t('become.sponsor.orBrowser')}</p>
      <div className="border-border flex items-center gap-2 rounded-[12px] border py-1.5 pr-1.5 pl-3.5" data-testid="become-sponsor-site">
        <span className="flex-1 truncate font-mono text-[15px]" data-testid="become-sponsor-site-address">{site}</span>
        <Button variant="ghost" size="sm" onClick={() => void copy()} data-testid="become-sponsor-copy">
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {t(copied ? 'become.sponsor.copied' : 'become.sponsor.copy')}
        </Button>
      </div>
      {masked && <p className="text-muted-foreground text-[13px]" data-testid="become-sponsor-same-email">
        {t('become.sponsor.sameEmail', { email: masked })}</p>}
    </section>
  )
}
