import { readPublicationProducts } from '../share/api'
import { VideoPublication } from './VideoPublication'
import { quizProducts } from '../qb/products'
import { countProductClick } from '../share/counting'
import { ProductCards } from '../qb/view/ProductCards'
import { QBVIEW } from '../qb/view/messages'
import { i18n, useAuth } from '@jabiz/client'
import {
  Alert,
  AlertDescription,
  Button,
  ConfirmDialog,
  PageState,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  Skeleton,
  cn,
} from '@jabiz/ui'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Ban, ChevronRight, createLucideIcon, Ellipsis, EyeOff, Flag, MailWarning, UserRoundSearch } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { playProblemText } from '../play/busy'
import { useStartAttempt } from '../play/useStartAttempt'
import { ACCOUNT_DETAILS_PATH } from './AccountPage'
import { QB } from '../qb/messages'
import { shownLanguages } from '../qb/api'
import { useSoundSetting } from '../qb/SoundSettings'
import { readAchievementHolders, readPublication, readTiers, recordView, type PublicationView } from '../qb/play'
import { problemText } from '../qb/problems'
import { Link } from '../qb/router'
import { prefersStillVideo, trackable } from '../qb/video'
import { VideoPlayer } from '../qb/view/VideoPlayer'
import { VideoSlot } from '../video/stage'
import { StartPageExposure } from '../exposure/ExposureWatch'
import { queueReport } from '../exposure/reporter'
import { toInput, usePlayback } from '../video/playback'
import { PublicationContent } from '../qb/view/PublicationContent'
import { BackButton } from '../frame/BackButton'
import { useClaimHead, useHideNav, useHidePhoneNav } from '../frame/Header'
import { Bone, Loading } from '../frame/Placeholder'
import { formatKudos } from '../qb/kudos'
import { readWallet, transferable, WALLET_QUERY } from '../wallet/api'
import { ReferralPanel } from '../referral/ReferralPanel'
import { ReportSheet, SHEET_CLASS, SheetHandle } from '../report/ReportSheet'
import { legalPath } from '../qb/legal'
import { claimReferral, forgetReferral, pendingReferral } from '../referral/api'
import { useMainlandChina } from '../qb/region'
import { useBlock } from '../blocks/BlockMenu'
import { BlockedNotice } from '../blocks/BlockedNotice'
import { mapPath } from '../maps/paths'
import { gateOfParam } from '../become/api'
import { BecomeScholarFirst, notScholar, useScholarNeeded } from '../become/scholar'
import type { OfficialView } from '../qb/view/PublicationContent'
import { useShapesReady } from '../qb/videoShape'
import { videoPlayersOf } from '../qb/view/Materials'

/** The official rules' document, as board ② draws it before "有奖活动规则". */
const RulesIcon = createLucideIcon('qb-rules', [['path', { d: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7', key: 'r' }]])

/** Whole minutes from now until a time, at least 0 (by the device's clock: a hint only). */
export function minutesUntil(time: string | null, now: number = Date.now()): number {
  const end = time ? Date.parse(time) : NaN
  return Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / 60_000)) : 0
}

/**
 * The start (boards ② ②b: full width, 52 px, a near-black pill, 17/700 "开始挑战"; ㊹b ㉕b: 50 px). Exported for the
 * video mode's entry fee (Q113c), which gives its own look.
 */
export const START = 'bg-foreground text-background hover:bg-foreground/90 h-[52px] w-full rounded-full text-[17px] font-bold'

/**
 * The bar the start sits in (T5; boards ②b ㊹b ㉕b): stuck to the foot of the screen, white, a line on top, 12 px above
 * the button and 24 below it (the phone's safe area added); the page's own padding at the sides.
 */
const START_BAR = 'bg-background sticky bottom-0 z-10 -mx-4 flex flex-col gap-2 border-t pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]'

/**
 * Q88b (D-Q88-10, D-Q88-16): the start of a quiz charging an entry fee. It is paid from the Kudos that can be
 * transferred (rewards still held back cannot pay it); short, the page says how much is missing and where Kudos are
 * earned instead of offering the start; otherwise starting asks first. The server decides (`QB_ENTRY_FEE_SHORT`).
 */
export function EntryFeeStart({ fee, disabled, busy, describedBy, onStart, className = START }: { fee: number
  disabled: boolean; busy: boolean; describedBy?: string; onStart: () => void
  /** The button's look (Q113c: the video mode's, on black). */
  className?: string }) {
  const { t } = useTranslation(APP)
  const wallet = useQuery({ queryKey: [...WALLET_QUERY, 'entry-fee'], queryFn: readWallet })
  // Unread (an error): the start is still offered, without the figures; the server checks the fee (QB_ENTRY_FEE_SHORT).
  const usable = wallet.data ? transferable(wallet.data) : null
  if (usable !== null && usable < fee) {
    return (
      <Alert data-testid="detail-entry-fee-short">
        <AlertDescription className="text-current flex flex-col items-start gap-2">
          <span>{t('detail.entryFeeShort', { fee: formatKudos(fee), available: formatKudos(usable),
            short: formatKudos(fee - usable) })}</span>
          <Button asChild variant="outline" className="h-11 w-full rounded-full text-[15px] font-bold">
            <Link to="/" data-testid="detail-earn-kudos">{t('detail.earnKudos')}</Link>
          </Button>
        </AlertDescription>
      </Alert>
    )
  }
  return (
    <ConfirmDialog title={t('detail.entryFeeConfirm', { fee: formatKudos(fee) })}
      description={usable === null ? undefined
        : t('detail.entryFeeConfirmText', { fee: formatKudos(fee), available: formatKudos(usable) })}
      confirmLabel={t('detail.entryFeePay', { fee: formatKudos(fee) })} onConfirm={onStart}
      trigger={
        <Button className={className} disabled={disabled || wallet.isPending} aria-busy={busy || undefined}
          aria-describedby={describedBy} data-testid="detail-start" data-entry-fee={fee}>
          {t('detail.startWithFee', { fee: formatKudos(fee) })}
        </Button>
      } />
  )
}

/**
 * ⑦c ②: every place of the prize is taken (the reward card says 奖品已发完). The quiz can still be answered, only
 * without this reward, which a line above the start says.
 */
export function prizesGone(p: Pick<PublicationView, 'winners' | 'maxWinners'>): boolean {
  return typeof p.maxWinners === 'number' && typeof p.winners === 'number' && p.winners >= p.maxWinners
}

/**
 * What the caller can do, under the rules (board ②): start the challenge, continue the attempt in progress, see their
 * result, or why not now. Q121b (the requester, 2026-12): no language to choose (the start sends the page's language)
 * and no video to watch first; how much of a video was played is still sent with the start, recorded only (Q75).
 */
function Action({ publication, country, official }: { publication: PublicationView; country: string | null
  /** ㊹b ㉕b: the platform's own quiz, whose start is 50 px. */
  official: boolean }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const { emailVerified } = useAuth()
  const start = useStartAttempt()
  const mine = publication.myAttemptId
  const inProgress = mine && publication.myStatus === 'IN_PROGRESS' && minutesUntil(publication.myDeadline) > 0
  // Q126: a fail that does not count (the official Sponsor's quiz that gives nothing): 再挑战 instead of the result.
  const retake = !!mine && !inProgress && publication.myRetakeable === true && publication.canStart
  const playback = usePlayback(publication.publicationId)
  const report = prefersStillVideo() && !toInput(playback) ? { status: 'UNKNOWN' as const } : toInput(playback)
  // Q88b: the entry fee a new start pays (an attempt in progress paid it already).
  const fee = publication.entryFee ?? 0
  // Q123a (board ㊹e): while the scholar gate is on and not lit, a new start of a Sponsor's quiz becomes the way to ㊹.
  const scholar = useScholarNeeded(publication)
  const begin = () => {
    // F-S13: going on to answer a horizontal publication using another's video (statistics only).
    if (!inProgress && emailVerified && publication.exposed && !publication.videoVertical) {
      queueReport({ publicationId: publication.publicationId, kind: 'GO', surface: 'START' })
    }
    start.mutate({ publicationId: publication.publicationId,
      language: inProgress ? null : publication.displayLanguage,
      playback: inProgress ? null : report })
  }

  const start50 = official ? cn(START, 'h-[50px]') : START
  // The states that are one button sit in the bar at the foot; a notice (verify the email, not aimed at the caller,
  // become a scholar first ㊹e) stays in the page's flow, where the boards draw it.
  let bar = true
  let action
  if (mine && !inProgress && !retake) {
    action = (
      <>
        <p className="text-muted-foreground text-center text-[14px]" data-testid="detail-answered">{t('detail.answered')}</p>
        <Button asChild variant="outline" className="h-[52px] w-full rounded-full text-[17px] font-bold">
          <Link to={`/result/${mine}`} data-testid="detail-result">{t('detail.seeResult')}</Link>
        </Button>
      </>
    )
  } else if (!emailVerified) {
    bar = false
    action = (
      <Alert variant="warning" data-testid="detail-verify-first">
        <MailWarning aria-hidden />
        <AlertDescription className="text-current">{t('detail.verifyFirst')}</AlertDescription>
      </Alert>
    )
  } else if (!inProgress && (scholar.needed || notScholar(start.error))) {
    bar = false
    action = <BecomeScholarFirst gate={scholar.gate} country={country} />
  } else if (inProgress) {
    action = (
      <Button className={start50} disabled={start.isPending} aria-busy={start.isPending || undefined}
        data-testid="detail-start" onClick={begin}>
        {t('detail.continue', { count: minutesUntil(publication.myDeadline) })}
      </Button>
    )
  } else if (retake) {
    action = (
      <>
        <p className="text-muted-foreground text-center text-[14px]" data-testid="detail-retake-note">{t('detail.retakeNote')}</p>
        <Button className={start50} disabled={start.isPending} aria-busy={start.isPending || undefined}
          data-testid="detail-retake" onClick={begin}>
          {t('detail.retake')}
        </Button>
      </>
    )
  } else if (publication.canStart) {
    action = (
      <>
        {prizesGone(publication) && (
          <p className="text-muted-foreground text-center text-[14px]" data-testid="detail-prizes-gone">{t('detail.prizesGone')}</p>
        )}
        {fee > 0
          ? <EntryFeeStart fee={fee} disabled={start.isPending} busy={start.isPending} onStart={begin} className={start50} />
          : (
            <Button className={start50} disabled={start.isPending} aria-busy={start.isPending || undefined}
              data-testid="detail-start" onClick={begin}>
              {t('detail.start')}
            </Button>
          )}
      </>
    )
  } else if (!publication.matched) {
    // Q47: aimed at people the caller's profile does not (yet) say they are.
    bar = false
    action = (
      <Alert data-testid="detail-not-matched">
        <UserRoundSearch aria-hidden />
        <AlertDescription className="text-current flex flex-col items-start gap-2">
          <span>{t('detail.notMatched')}</span>
          <Button asChild variant="outline" className="h-11 w-full rounded-full text-[15px] font-bold">
            <Link to={ACCOUNT_DETAILS_PATH} data-testid="detail-complete-profile">{t('detail.completeProfile')}</Link>
          </Button>
        </AlertDescription>
      </Alert>
    )
  } else {
    action = <Button className={start50} disabled data-testid="detail-unavailable">{t('detail.unavailable')}</Button>
  }
  return (
    <div className={bar ? cn(START_BAR, official ? 'px-4' : 'px-3.5', 'mt-auto') : 'flex flex-col gap-2 pt-2 pb-8'} data-testid="detail-action" data-bar={bar || undefined}>
      {action}
      <p className="text-muted-foreground text-center text-sm empty:hidden" role="status" data-testid="detail-start-busy">
        {start.busy ? t('play.busy') : ''}
      </p>
      {start.isError && !notScholar(start.error) && (
        <Alert variant="destructive" data-testid="detail-start-error">
          <AlertDescription>{playProblemText(start.error) || tQb('failed')}</AlertDescription>
        </Alert>
      )}
    </div>
  )
}

/**
 * The words of a quiz on the platform's own map (㊹b ㉕b; the data's PLATFORM, never who publishes it), or none for a
 * quiz on a Sponsor's map. Its publisher is named and drawn as any Sponsor (v277).
 */
function usePlatformMapWords(publication: PublicationView | null): OfficialView | undefined {
  const { t } = useTranslation(APP)
  const { t: tView } = useTranslation(QBVIEW)
  if (!publication || publication.treeOwnerKind !== 'PLATFORM') return undefined
  const gates = (publication.nodeGates ?? []).map(gateOfParam).filter((gate) => gate !== null)
  return {
    tagline: t('become.official.author'),
    openEnded: t('become.official.openEnded', { passed: tView('passed', { count: publication.passes }) }),
    noReward: t('become.official.noReward'),
    noRewardHint: t('become.official.noRewardHint'),
    // ㊹b ㉕b: "开放：…" (the result says "开放了"), what it means before passing, and the row on to it.
    gates: gates.map((gate) => ({ title: t('become.gates.opens', { what: t(`become.gates.${gate}`) }),
      hint: t(`become.gates.${gate}Hint`), to: '/' })),
    // P11b: ㊹b (the scholar's quiz) has no title under its video.
    noVideoCaption: gates.includes('scholar'),
  }
}

/**
 * The "···" of the author row (Q121b, board ㉓; decision 6 of 2026-12-03): not interested in this quiz, block its
 * Sponsor, report the Sponsor, and 取消. Blocking and reporting are writes: an unverified account has no menu.
 */
function PublicationMenu({ publication }: { publication: PublicationView }) {
  const { t } = useTranslation(APP)
  const { emailVerified } = useAuth()
  const block = useBlock()
  const [open, setOpen] = useState(false)
  const [reporting, setReporting] = useState(false)
  const sponsor = publication.sponsorCompany ?? publication.sponsorName
  if (!emailVerified) return null
  const act = (then: () => void) => () => {
    setOpen(false)
    then()
  }
  return (
    <>
      <Button type="button" variant="ghost" size="icon" className="text-muted-foreground -mr-2 size-11 shrink-0 rounded-full"
        aria-label={t('shorts.more')} disabled={block.isPending} onClick={() => setOpen(true)} data-testid="detail-more">
        <Ellipsis aria-hidden className="size-[22px]" />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" showCloseButton={false} className={SHEET_CLASS} data-testid="detail-menu">
          <SheetHandle />
          <SheetTitle className="sr-only">{t('shorts.more')}</SheetTitle>
          <SheetDescription className="sr-only">{publication.name}</SheetDescription>
          <button type="button" className={MENU_ROW}
            onClick={act(() => block.mutate({ publicationId: publication.publicationId, kind: 'PUBLICATION' }))}
            data-testid="detail-menu-not-interested">
            <EyeOff aria-hidden className="size-[22px] shrink-0" />
            {t('shorts.menu.notInterested')}
          </button>
          {sponsor && (
            <button type="button" className={MENU_ROW}
              onClick={act(() => block.mutate({ publicationId: publication.publicationId, kind: 'SPONSOR' }))}
              data-testid="detail-menu-block-sponsor">
              <Ban aria-hidden className="size-[22px] shrink-0" />
              <span className="truncate">{t('shorts.menu.block', { name: sponsor })}</span>
            </button>
          )}
          {sponsor && (
            <button type="button" className={cn(MENU_ROW, 'text-destructive')} onClick={act(() => setReporting(true))}
              data-testid="detail-menu-report">
              <Flag aria-hidden className="size-[22px] shrink-0" />
              {t('shorts.menu.report')}
            </button>
          )}
          <Button type="button" variant="outline" className="mt-3 h-12 w-full rounded-full text-[16px] font-bold"
            onClick={() => setOpen(false)} data-testid="detail-menu-cancel">{t('report.cancel')}</Button>
        </SheetContent>
      </Sheet>
      {sponsor && <ReportSheet publicationId={publication.publicationId} sponsor={sponsor} open={reporting}
        onOpenChange={setReporting} />}
    </>
  )
}

/** A row of the ㉓ menu: 56 px, 16/700, a 22 px icon. */
const MENU_ROW = 'flex h-14 w-full items-center gap-3 text-left text-[16px] font-bold'

/**
 * Board ②b: while the page is read, its shapes in grey (the author row, the title, two lines of the introduction, the
 * 16:9 video, the reward card, two rules) and the start, disabled, in a bar at the foot.
 */
function StartPlaceholder() {
  const { t } = useTranslation(APP)
  return (
    <Loading className="flex-1 gap-2.5 pt-2" data-testid="detail-loading">
      {/* P6: the board's sizes (title 22 px tall, the lines 12, the second line of the author 10, the rules 40 with
          8 px corners) and its spacing (10 between, 6 more above the title, 8 more above the video and the card), 14 px
          from the sides as the board (the frame's page is 16). */}
      <div className="-mx-0.5 flex flex-col gap-2.5" data-testid="detail-loading-shapes">
        <div className="flex items-center gap-2">
          <Bone.Circle />
          <div className="flex flex-1 flex-col gap-1.5">
            <Bone.Bar width={40} />
            <Bone.Bar width={25} className="h-2.5" />
          </div>
        </div>
        <Bone.Bar width={70} className="mt-1.5 h-[22px] rounded-[8px]" data-testid="detail-loading-title" />
        <Bone.Bar width={95} />
        <Bone.Bar width={60} />
        <Bone.Media className="mt-2 rounded-[16px]" />
        <Skeleton className="mt-2 h-[68px] w-full rounded-[16px] motion-reduce:animate-none" />
        <Skeleton className="mt-1 h-10 w-full rounded-[8px] motion-reduce:animate-none" data-testid="detail-loading-rule" />
        <Skeleton className="h-10 w-full rounded-[8px] motion-reduce:animate-none" data-testid="detail-loading-rule" />
      </div>
      <div className={cn(START_BAR, 'px-3.5', 'mt-auto')}>
        {/* The board's grey start with white words, not faded: it is there, only not yet ready. */}
        <Button className={cn(START, 'bg-qb-outline text-background disabled:opacity-100')} disabled
          data-testid="detail-loading-start">{t('detail.start')}</Button>
      </div>
    </Loading>
  )
}

/**
 * A publication's page, the start page of boards ② and ②b (Q121b; templates `qb.app.publication` and
 * `qb.app.publication-tiers`): the content of `PublicationContent` and the start under it, its own head (no back bar,
 * the frame's head claimed). Opening it records the first view (`QB_VIEW`) of a verified taker.
 */
export function PublicationPage({ publicationId, country }: { publicationId: string; country: string | null }) {
  useClaimHead()
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const { emailVerified } = useAuth()
  // A start page opens at its top: the page it was reached from (the feed, a list) may be scrolled down, and the
  // browser keeps that position across the app's own navigation. Before paint, so the top is never seen.
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [publicationId])
  const [at] = useState(() => new Date().toISOString())
  // The rule of 2026-12-14: the page reads in the Taker's interface language, else the author's original; a link
  // carries no language (Q59b / Q73b replaced). Q121b: nothing to choose on the page.
  const settings = useSoundSetting()
  const languages = shownLanguages(i18n.language)
  // F-S11: from mainland China, a publication with a video that cannot be played there says it is not available.
  const region = useMainlandChina()
  const request = { publicationId, at, country, languages, mainlandChina: region.mainlandChina,
    addressCountry: region.addressCountry }
  // Q70: how many referral claims this page made: the page is read again after one (a new key, so that a claim
  // answered while the first read is on its way is not lost in that read).
  const [claims, setClaims] = useState(0)
  const publication = useQuery({ queryKey: ['qb', 'publication', request, i18n.language, claims],
    queryFn: () => readPublication(request), enabled: !settings.isPending && !region.pending,
    placeholderData: keepPreviousData })
  const tiers = useQuery({ queryKey: ['qb', 'publication-tiers', publicationId, at, country],
    queryFn: () => readTiers(request),
    enabled: !!publication.data })
  // Q60b: the products the sponsor shows with the quiz (question 0); quietly none when they cannot be read.
  const products = useQuery({ queryKey: ['qb', 'publication-products', publicationId],
    queryFn: () => readPublicationProducts(publicationId), enabled: !!publication.data, retry: false })
  const { t: tView } = useTranslation(QBVIEW)
  // The funnel's first view; a failure (a banned caller, a publication gone) changes nothing on the page.
  const [viewed, setViewed] = useState<string | null>(null)
  // The view also claims an invitation addressed to the caller (Q25): a page the first read did not find is read once
  // more after it, and until then "not available" is not shown, so an invitee never sees it flash before the quiz.
  const [settledFor, setSettledFor] = useState<string | null>(null)
  useEffect(() => {
    if (emailVerified) {
      recordView(publicationId).then(() => setViewed(publicationId)).catch(() => setSettledFor(publicationId))
    }
  }, [publicationId, emailVerified])
  const readAgain = useRef(false)
  const { data: found, fetchStatus, refetch } = publication
  useEffect(() => {
    if (viewed === publicationId && !readAgain.current && found === null && fetchStatus === 'idle') {
      readAgain.current = true
      void refetch().finally(() => setSettledFor(publicationId))
    }
  }, [viewed, publicationId, found, fetchStatus, refetch])
  const claiming = emailVerified && settledFor !== publicationId
  // Q70: a friend's link opened (noted at boot): claimed once the caller is verified, then forgotten; counted or not,
  // the page reads itself again to show it.
  useEffect(() => {
    const key = emailVerified ? pendingReferral(publicationId) : null
    if (!key) return
    forgetReferral()
    claimReferral(key).then(() => setClaims((n) => n + 1)).catch(() => undefined)
  }, [publicationId, emailVerified])

  // Q123a (boards ㊹b ㉕b): a quiz on the platform's own map reads as the platform's, with what passing opens.
  const official = usePlatformMapWords(publication.data ?? null)
  // T2 (㊹b ㉕b): the platform's own quiz stands alone, without the bottom menu, as the boards draw it.
  useHideNav(publication.data?.treeOwnerKind === 'PLATFORM')
  // T5 (② ②b draw no bottom menu): a phone shows the start page without it, the start in its bar at the screen's foot.
  // A page that shows no publication (not found, an error, blocked, not in this region) keeps the menu as a way on.
  const read = publication.data
  useHidePhoneNav(publication.isPending || (!!read && (!!read.myAttemptId
    || (!read.regionBlocked && !read.addressBlocked && (read.blocks ?? []).length === 0))))
  const achievementId = publication.data?.achievementId ?? null
  const holders = useQuery({ queryKey: ['qb', 'achievement-holders', achievementId],
    queryFn: () => readAchievementHolders(achievementId!), enabled: !!achievementId && !publication.data?.nodeLit,
    retry: false })

  // 2026-12-24: the page is drawn once its videos' shapes are known (a file's metadata, at most a moment; `videoShape`),
  // so that an upright video's box is 9:16 from the first paint.
  const shapesReady = useShapesReady(read ? videoPlayersOf(read.materials ?? [], read.video ?? null) : [], !!read)

  if (publication.isPending || (publication.data === null && claiming) || (!!read && !shapesReady)) return <StartPlaceholder />
  if (publication.isError) {
    return <PageState kind="error" description={problemText(publication.error)}
      action={<Button variant="outline" onClick={() => void publication.refetch()}>{tQb('retry')}</Button>} />
  }
  const p = publication.data
  if (!p) {
    return <PageState kind="notFound" titleAs="h1" title={t('detail.notFound')}
      description={`${t('detail.notFoundHint')} ${t('detail.invitedHint')}`}
      action={<Button asChild variant="outline"><Link to="/">{t('detail.backHome')}</Link></Button>}
      data-testid="detail-not-found" />
  }
  if (p.regionBlocked && !p.myAttemptId) {
    // F-S11 (A3-16): reached from a notice or a link in mainland China: why it cannot be opened, nothing of it shown.
    return <PageState kind="notFound" titleAs="h1" title={t('detail.regionUnavailable')}
      description={t('detail.regionUnavailableHint')}
      action={<Button asChild variant="outline"><Link to="/">{t('detail.backHome')}</Link></Button>}
      data-testid="detail-region-unavailable" />
  }
  if (p.addressBlocked && !p.myAttemptId) {
    // IP-REGION: it is answered from certain countries only, and this address is in none of them (or unknown).
    return <PageState kind="notFound" titleAs="h1" title={t('detail.addressUnavailable')}
      description={t('detail.addressUnavailableHint')}
      action={<Button asChild variant="outline"><Link to="/">{t('detail.backHome')}</Link></Button>}
      data-testid="detail-address-unavailable" />
  }
  const blocks = p.blocks ?? []
  if (blocks.length > 0 && !p.myAttemptId) {
    // F-S8: a link to a publication the caller blocked: that they did, and the way to unblock; nothing of it shown.
    return (
      <section className="flex flex-col gap-4" aria-labelledby="detail-blocked-title" data-testid="detail-blocked-page">
        <h1 id="detail-blocked-title" className="text-xl font-semibold">{t('blocks.noticeTitle')}</h1>
        <BlockedNotice item={p} blocks={blocks} />
        <Button asChild variant="outline" className="self-start"><Link to="/">{t('detail.backHome')}</Link></Button>
      </section>
    )
  }
  // Q127: a video publication has no start page: the video mode opens on it.
  if (p.kind === 'VIDEO') {
    return <VideoPublication publication={p} at={at} country={country} languages={languages}
      mainlandChina={region.mainlandChina} />
  }
  const productList = quizProducts(products.data)
  const map = p.treeId ? mapPath(p.treeId) : null
  return (
    <article className="flex flex-1 flex-col gap-3 pt-3" aria-labelledby="detail-title" data-testid="detail">
      {/* F-S8: blocked after starting it: the attempt stays reachable (its result, or the rest of its time). */}
      {blocks.length > 0 && <BlockedNotice item={p} blocks={blocks} />}
      {/* Q65: the home's player carries on here, its sound on from the tap that opened the page; a viewer who
          asked for less motion gets a player that waits for their own tap. */}
      <PublicationContent publication={p} tiers={tiers.data ?? []} linkSponsor autoplay={!prefersStillVideo()}
        // T2 (㊹b): the platform's own quiz has no ··· (nothing to block or report of the platform).
        more={official ? undefined : <PublicationMenu publication={p} />}
        // Board ⑦e2 (decision 2): ← at the left of the Sponsor's row, the first row of the page.
        back={<BackButton testId="detail-back" />}
        achievementHolders={holders.data ?? null}
        official={official}
        links={{ skills: map, achievement: map }}
        video={prefersStillVideo() ? undefined : (player, title, { vertical }) => (
          // F-S13: a horizontal video of another's counts its exposure here, once on the screen long enough.
          <StartPageExposure publicationId={p.publicationId} video={player} durationSec={p.videoDurationSec}
            active={emailVerified && p.exposed === true && p.videoVertical !== true && player === p.video}>
            {trackable(player)
              ? <VideoSlot id={`page:${p.publicationId}`} player={player} title={title} mode="page"
                publicationId={p.publicationId} fit={vertical ? 'cover' : undefined}
                // P11b (㊹b ㊹e): the card's length for the page's controls (the player's own for another video).
                durationSec={player === p.video ? p.videoDurationSec : null}
                className="bg-muted relative size-full" />
              // Q99b: another site's player is the page's own (the app cannot hand it the sound) and starts the same
              // way.
              // In the flow (not absolute): the exposure's watch around it measures this box on the screen (F-S13).
              : <VideoPlayer player={player} title={title} autoplay className="bg-muted size-full overflow-hidden" />}
          </StartPageExposure>
        )}
        extra={{
          // Q60b: the Sponsor's products for the quiz, three and "N more" (board ②).
          products: productList.length > 0 ? (
            <ProductCards products={productList} compact limit={3}
              title={tView('products.related')} testId="publication-products" onOpen={countProductClick} />) : undefined,
          // Q70: the share card (decision 5 of 2026-12-03; not drawn on board ②).
          share: <ReferralPanel publication={p} />,
          // Q49a: the official rules of a quiz with a reward (Apple 5.3, Google Play's contest policy), a full row.
          // T2 (㊹b ㉕b): the platform's own quiz has no prize, so no contest rules.
          rules: (tiers.data ?? []).length > 0 && !official ? (
            // Board ②: a green document, the words, ›, at least 48 px.
            <Link to={legalPath('CONTEST_RULES')} data-testid="detail-contest-rules"
              className="flex min-h-12 items-center gap-2.5 text-[15px]">
              <RulesIcon aria-hidden className="text-primary size-5 shrink-0" data-testid="detail-contest-rules-icon" />
              <span className="flex-1">{t('contestRules')}</span>
              <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
            </Link>) : undefined,
        }} />
      <Action publication={p} country={country} official={!!official} />
    </article>
  )
}
