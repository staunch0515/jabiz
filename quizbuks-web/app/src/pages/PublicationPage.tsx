import { readPublicationProducts } from '../share/api'
import { quizProducts } from '../qb/products'
import { countProductClick } from '../share/counting'
import { ProductCards } from '../qb/view/ProductCards'
import { QBVIEW } from '../qb/view/messages'
import { i18n, useAuth } from '@jabiz/client'
import { Alert, AlertDescription, Button, ConfirmDialog, PageState, cn } from '@jabiz/ui'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { MailWarning, Play, UserRoundSearch } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { playProblemText } from '../play/busy'
import { useStartAttempt } from '../play/useStartAttempt'
import { ACCOUNT_DETAILS_PATH } from './AccountPage'
import { QB } from '../qb/messages'
import { shownLanguages } from '../qb/api'
import { useSoundSetting } from '../qb/SoundSettings'
import { linkLanguageOf } from '../linkLanguage'
import { readPublication, readTiers, recordView, type PublicationView } from '../qb/play'
import { problemText } from '../qb/problems'
import { Link, useLocation } from '../qb/router'
import { FrameLink } from '../frame/FrameLink'
import { prefersStillVideo, trackable } from '../qb/video'
import { VideoPlayer } from '../qb/view/VideoPlayer'
import { VideoSlot } from '../video/stage'
import { StartPageExposure } from '../exposure/ExposureWatch'
import { queueReport } from '../exposure/reporter'
import { clock, satisfied, shortfallSec, toInput, usePlayback } from '../video/playback'
import { CONTENT_TABS, FORMER_TABS, PublicationContent, useDuration, type ContentTab, type ContentTabs } from '../qb/view/PublicationContent'
import { useChromeOffset } from '../frame/Header'
import { chromeOpacity } from '../frame/scrollChrome'
import { formatKudos } from '../qb/kudos'
import { readWallet, transferable, WALLET_QUERY } from '../wallet/api'
import { ReferralPanel } from '../referral/ReferralPanel'
import { ReportButton } from '../report/ReportButton'
import { legalPath } from '../qb/legal'
import { claimReferral, forgetReferral, pendingReferral } from '../referral/api'
import { useMainlandChina } from '../qb/region'
import { BlockMenu } from '../blocks/BlockMenu'
import { BlockedNotice } from '../blocks/BlockedNotice'

/** Whole minutes from now until a time, at least 0 (by the device's clock: a hint only). */
export function minutesUntil(time: string | null, now: number = Date.now()): number {
  const end = time ? Date.parse(time) : NaN
  return Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / 60_000)) : 0
}

/**
 * The start bar's button (Q113 §9.1 "详情页", the prototype's 答题详情: x.com's main action, a near-black pill at the
 * right of the bar, its hint at the left).
 */
const PILL = 'bg-foreground text-background hover:bg-foreground/90 h-9 shrink-0 rounded-full px-4 text-[15px] font-bold'

/**
 * Q88b (D-Q88-10, D-Q88-16): the start of a quiz charging an entry fee. It is paid from the Kudos that can be
 * transferred (rewards still held back cannot pay it); short, the page says how much is missing and where Kudos are
 * earned instead of offering the start; otherwise starting asks first. The server decides (`QB_ENTRY_FEE_SHORT`).
 */
export function EntryFeeStart({ fee, disabled, busy, describedBy, onStart, className = PILL }: { fee: number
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
          <Link to="/" className="text-primary underline" data-testid="detail-earn-kudos">{t('detail.earnKudos')}</Link>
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
          <Play aria-hidden />
          {t('detail.startWithFee', { fee: formatKudos(fee) })}
        </Button>
      } />
  )
}

/** What the caller can do: start, continue the attempt in progress, see their result, or nothing now. */
function Action({ publication, onLanguage }: { publication: PublicationView; onLanguage: (language: string) => void }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const { emailVerified } = useAuth()
  const start = useStartAttempt()
  const duration = useDuration()
  const mine = publication.myAttemptId
  const inProgress = mine && publication.myStatus === 'IN_PROGRESS' && minutesUntil(publication.myDeadline) > 0
  // Q75 (D-Q75-4): a video to watch first. Without the app's player (less motion asked for) nothing can be heard:
  // the start goes with an UNKNOWN report (D-Q75-6). The server applies the same rule to what is sent.
  const playback = usePlayback(publication.publicationId)
  const noPlayer = prefersStillVideo()
  const watching = publication.watchRequired && !inProgress && !mine
  const watched = !watching || noPlayer || satisfied(playback, publication.videoDurationSec)
  const report = noPlayer && !toInput(playback) ? { status: 'UNKNOWN' as const } : toInput(playback)
  // Q88b: the entry fee a new start pays (an attempt in progress paid it already).
  const fee = publication.entryFee ?? 0
  const begin = () => {
    // F-S13: going on to answer a horizontal publication using another's video (statistics only).
    if (!inProgress && emailVerified && publication.exposed && !publication.videoVertical) {
      queueReport({ publicationId: publication.publicationId, kind: 'GO', surface: 'START' })
    }
    start.mutate({ publicationId: publication.publicationId,
      language: inProgress ? null : publication.displayLanguage,
      playback: inProgress ? null : report })
  }

  let action
  if (mine && !inProgress) {
    action = (
      <div className="flex items-center gap-3">
        <p className="text-muted-foreground min-w-0 flex-1 text-[13px] leading-4" data-testid="detail-answered">{t('detail.answered')}</p>
        <Button asChild variant="outline" className="h-9 shrink-0 rounded-full px-4 text-[15px] font-bold">
          <Link to={`/result/${mine}`} data-testid="detail-result">{t('detail.seeResult')}</Link>
        </Button>
      </div>
    )
  } else if (!emailVerified) {
    action = (
      <Alert variant="warning" data-testid="detail-verify-first">
        <MailWarning aria-hidden />
        <AlertDescription className="text-current">{t('detail.verifyFirst')}</AlertDescription>
      </Alert>
    )
  } else if (inProgress || publication.canStart) {
    action = (
      <>
        {/* Q73b: a publication in several languages is answered in the one chosen before starting; the page reads
            itself in it. An attempt in progress keeps the language it started in. */}
        {!inProgress && publication.languages.length > 1 && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-labelledby="detail-language-label"
            data-testid="detail-languages">
            <span className="text-muted-foreground text-sm" id="detail-language-label">{t('detail.answerIn')}</span>
            {publication.languages.map((language) => (
              <Button key={language} type="button" size="sm"
                variant={language === publication.displayLanguage ? 'secondary' : 'ghost'}
                aria-pressed={language === publication.displayLanguage}
                lang={language} data-testid={`detail-language-${language}`}
                onClick={() => onLanguage(language)}>
                {tQb(`languages.${language}`)}
              </Button>
            ))}
            <span className="text-muted-foreground basis-full text-xs">{t('detail.languageFixed')}</span>
          </div>
        )}
        {/* The bar of the prototype: what to know before starting at the left (the timer, the video still to watch), the
            button at the right. */}
        <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-[13px] leading-4">
        <p className="text-muted-foreground" id="detail-start-hint">
          {inProgress ? t('detail.continueHint') : t('detail.startHint', { time: duration(publication.timeLimitSec) })}
        </p>
        {watching && !noPlayer && (
          <p id="detail-watch-hint" role="status" aria-live="polite" data-testid="detail-watch"
            data-watched={watched || undefined} data-playback={playback.status ?? undefined}>
            {playback.status === 'UNKNOWN' ? t('detail.playbackUnknown')
              : watched ? t('detail.watched')
                : publication.videoDurationSec != null
                  ? t('detail.watchProgress', { watched: clock(playback.watchedSec), total: clock(publication.videoDurationSec),
                    left: shortfallSec(playback, publication.videoDurationSec) })
                  : t('detail.watchToEnd')}
          </p>
        )}
        </div>
        {!inProgress && fee > 0 ? (
          <EntryFeeStart fee={fee} disabled={start.isPending || !watched} busy={start.isPending}
            describedBy={watching && !noPlayer ? 'detail-start-hint detail-watch-hint' : 'detail-start-hint'}
            onStart={begin} />
        ) : (
          <Button className={PILL} disabled={start.isPending || !watched} aria-busy={start.isPending || undefined}
            aria-describedby={watching && !noPlayer ? 'detail-start-hint detail-watch-hint' : 'detail-start-hint'}
            data-testid="detail-start" onClick={begin}>
            <Play aria-hidden />
            {/* Q114 C6: while the video is still to be watched the button says how long, as the video mode's does. */}
            {inProgress
              ? t('detail.continue', { count: minutesUntil(publication.myDeadline) })
              : !watched && publication.videoDurationSec != null
                ? t('shorts.watchLeft', { count: shortfallSec(playback, publication.videoDurationSec) })
                : t('detail.start')}
          </Button>
        )}
        </div>
      </>
    )
  } else if (!publication.matched) {
    // Q47: aimed at people the caller's profile does not (yet) say they are.
    action = (
      <Alert data-testid="detail-not-matched">
        <UserRoundSearch aria-hidden />
        <AlertDescription className="text-current flex flex-col items-start gap-2">
          <span>{t('detail.notMatched')}</span>
          <Link to={ACCOUNT_DETAILS_PATH} className="text-primary underline" data-testid="detail-complete-profile">
            {t('detail.completeProfile')}
          </Link>
        </AlertDescription>
      </Alert>
    )
  } else {
    action = (
      <Button className={cn(PILL, 'self-end')} disabled data-testid="detail-unavailable">{t('detail.unavailable')}</Button>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      {action}
      <p className="text-muted-foreground text-sm empty:hidden" role="status" data-testid="detail-start-busy">
        {start.busy ? t('play.busy') : ''}
      </p>
      {start.isError && (
        <Alert variant="destructive" data-testid="detail-start-error">
          <AlertDescription>{playProblemText(start.error) || tQb('failed')}</AlertDescription>
        </Alert>
      )}
    </div>
  )
}

/**
 * The tab an address asks for (`?tab=`): the materials when none or an unknown one; a tab of before (F-F4c: `about`,
 * `reward`) opens the one its content is under now (Q113b-2), so old links and bookmarks still lead there.
 */
export function tabOf(search: string): ContentTab {
  const asked = new URLSearchParams(search).get('tab') ?? ''
  return CONTENT_TABS.find((tab) => tab === asked) ?? FORMER_TABS[asked] ?? 'materials'
}

/**
 * The start bar stays at the foot of the screen, so what the keyboard focuses while moving through the page is not
 * left under it (WCAG 2.4.11): the page scrolls it clear, by the bar's own height and the bottom menu's.
 */
function useStartBarClearance(bar: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    const element = bar.current
    if (!active || !element) return undefined
    const root = document.documentElement
    const apply = () => {
      root.style.scrollPaddingBottom =
        `calc(${element.offsetHeight}px + var(--bottom-bar-height, 0px) + env(safe-area-inset-bottom, 0px))`
    }
    apply()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply)
    observer?.observe(element)
    return () => {
      observer?.disconnect()
      root.style.scrollPaddingBottom = ''
    }
  }, [bar, active])
}

/**
 * A publication's page (U-20 – U-23; templates `qb.app.publication` and `qb.app.publication-tiers`): the materials
 * under the title, the introduction, the facts and reward tiers, the completions, and the big start button. Opening
 * it records the first view (`QB_VIEW`) of a verified taker.
 */
export function PublicationPage({ publicationId, country }: { publicationId: string; country: string | null }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const { emailVerified } = useAuth()
  // A start page opens at its top: the page it was reached from (the feed, a list) may be scrolled down, and the
  // browser keeps that position across the app's own navigation. Before paint, so the top is never seen.
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [publicationId])
  const [at] = useState(() => new Date().toISOString())
  // Q73b: the page in the language chosen on it, else the first of the taker's quiz languages it offers.
  const settings = useSoundSetting()
  // A link's ?lang= (a share link, a poster, an invitation) is the first choice on the page it opened.
  const [chosen, setChosen] = useState<string | null>(() => linkLanguageOf(window.location.pathname))
  const shown = shownLanguages(settings.data, i18n.language)
  const languages = chosen ? [chosen, ...shown.filter((l) => l !== chosen)] : shown
  // F-S11: from mainland China, a publication with a video that cannot be played there says it is not available.
  const region = useMainlandChina()
  const request = { publicationId, at, country, languages, mainlandChina: region.mainlandChina }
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
  // F-F4c: the tab is in the address (`?tab=`, the page's own path stays what `itemPage` and `scanTarget` read).
  const location = useLocation()
  const tab = tabOf(location.search)
  const tabPath = (to: ContentTab) => {
    const query = new URLSearchParams(location.search)
    if (to === 'materials') query.delete('tab')
    else query.set('tab', to)
    const text = query.toString()
    return text ? `${location.path}?${text}` : location.path
  }
  const startBar = useRef<HTMLDivElement>(null)
  const dim = chromeOpacity(useChromeOffset())
  useStartBarClearance(startBar, !!publication.data)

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

  if (publication.isPending || (publication.data === null && claiming)) return <PageState kind="loading" />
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
  const productList = quizProducts(products.data)
  // F-F4c: what only the app has goes under the tab it belongs to (F-F4 section 2.5).
  const extra: ContentTabs['extra'] = {
    // At the end of the reward, under the rules (Q113b-2: the tab "Reward" of before).
    reward: <ReferralPanel publication={p} />,
    // 2026-11-28 (the requester): no block for the sponsor's page under the materials: the sponsor's line at the top
    // already leads there.
    materials: productList.length > 0 ? (
      <ProductCards products={productList}
        title={tView('products.related')} testId="publication-products" onOpen={countProductClick} />) : undefined,
    rules: (
      // Q49a: the official rules of a quiz with a reward (Apple 5.3, Google Play's contest policy), and reporting it
      // (Apple 1.2).
      <div className="flex flex-wrap items-center justify-between gap-2" data-testid="detail-footer">
        {(tiers.data ?? []).length > 0
          ? <Link to={legalPath('CONTEST_RULES')} className="text-muted-foreground text-sm underline"
            data-testid="detail-contest-rules">{t('contestRules')}</Link>
          : <span />}
        <span className="flex items-center gap-1">
          {/* The server takes reports of verified takers only (as it records views). */}
          {emailVerified && <ReportButton publicationId={p.publicationId} name={p.name} />}
          {/* F-S8: not interested, or block its quiz, Sponsor or video provider. */}
          <BlockMenu item={p} />
        </span>
      </div>),
  }
  return (
    <article className="flex flex-col gap-3 pt-3" aria-labelledby="detail-title" data-testid="detail">
      {/* F-S8: blocked after starting it: the attempt stays reachable (its result, or the rest of its time). */}
      {blocks.length > 0 && <BlockedNotice item={p} blocks={blocks} />}
      {/* Q65: the home's player carries on here, its sound on from the tap that opened the page; a viewer who
          asked for less motion gets a player that waits for their own tap. */}
      <PublicationContent publication={p} tiers={tiers.data ?? []} linkSponsor autoplay={!prefersStillVideo()}
        video={prefersStillVideo() ? undefined : (player, title) => (
          // F-S13: a horizontal video of another's counts its exposure here, once on the screen long enough.
          <StartPageExposure publicationId={p.publicationId} video={player} durationSec={p.videoDurationSec}
            active={emailVerified && p.exposed === true && p.videoVertical !== true && player === p.video}>
            {trackable(player)
              ? <VideoSlot id={`page:${p.publicationId}`} player={player} title={title} mode="page"
                publicationId={p.publicationId} fit={p.videoVertical && player === p.video ? 'cover' : undefined}
                className="bg-muted relative size-full" />
              // Q99b: another site's player is the page's own (the app cannot hand it the sound) and starts the same
              // way.
              // In the flow (not absolute): the exposure's watch around it measures this box on the screen (F-S13).
              : <VideoPlayer player={player} title={title} autoplay className="bg-muted size-full overflow-hidden" />}
          </StartPageExposure>
        )}
        tabs={{ current: tab, path: tabPath, extra, renderLink: (item, props) => (
          <FrameLink to={item.path} replace {...props} />) }} />
      {/* F-F4c: the start stays at the foot of the screen (above the bottom menu of a phone) while the page scrolls;
          at the end of the page it sits in the flow, so the last line is never under it. */}
      {/* §9.1a: on a phone it fades with the bottom menu as the page scrolls, and stays usable. */}
      <div ref={startBar} data-testid="detail-start-bar" style={{ '--start-bar-dim': dim } as CSSProperties}
        className="bg-background sticky bottom-[calc(var(--bottom-bar-height)+env(safe-area-inset-bottom))] z-10 -mx-4 border-t px-4 py-3 opacity-(--start-bar-dim) transition-opacity duration-170 ease-linear md:bottom-0 md:opacity-100">
        <Action publication={p} onLanguage={setChosen} />
      </div>
    </article>
  )
}
