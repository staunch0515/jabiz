import { Button, cn } from '@jabiz/ui'
import { ArrowLeft, Ellipsis, Gift, Play } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent,
  type PointerEvent, type ReactNode, type WheelEvent } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useBlock } from '../blocks/BlockMenu'
import { ExposureWatch, useExposureSettings } from '../exposure/ExposureWatch'
import { queueReport } from '../exposure/reporter'
import { APP } from '../messages'
import { serverNow } from '../qb/legal'
import { sponsorPagePath } from '../qb/page'
import { cardProgress, type FeedCard } from '../qb/play'
import { Link, navigate } from '../qb/router'
import { prefersStillVideo, trackable, videoKind } from '../qb/video'
import { useVideoFailed, videoFailed } from '../qb/videoFailures'
import { isVertical, useVideoShapes } from '../qb/videoShape'
import { formatKudos } from '../qb/kudos'
import { GainMark, gainsOf, PublishedText, RewardText, rewardParts } from '../qb/view/FeedCard'
import { LazyImage } from '../qb/view/LazyImage'
import { QBVIEW } from '../qb/view/messages'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { VideoPlayer } from '../qb/view/VideoPlayer'
import { VideoPoster } from '../qb/view/VideoPoster'
import { ReportSheet } from '../report/ReportSheet'
import { SharePostButton } from '../share/SharePostButton'
import { crossFade, openWithSound, restartIfEnded, stagePlayer, useStage, useStageTime, VideoSlot } from '../video/stage'
import { Controls } from './Controls'
import { dragOffset, FADE_MS, isDrag, LEAVING, pullStyle, releaseOf, SETTLE_EASE, SETTLE_MS, wheelStep,
  WHEEL_MIN_DELTA } from './gesture'
import { Progress } from './Progress'
import { OpenTimeText } from '../qb/view/OpenTimeText'
import { ShortsMenu } from './ShortsMenu'
import { VideoViewWatch } from '../videoview/VideoViewWatch'
import { otherSite, siteOf } from './site'

/**
 * P33 (the owner, 2026-12-11: "the video the mode was opened on is the first one; going back from it leaves the mode,
 * as on X"): the mode's list is the home's from its anchor on, the anchor being the tapped card. A block that moves the
 * mode to a card before it (none after) or takes the anchor away makes that card the anchor.
 */
export function anchorOf(cards: readonly FeedCard[], startId: string, anchor: string): string {
  const anchorAt = cards.findIndex((card) => card.publicationId === anchor)
  const startAt = cards.findIndex((card) => card.publicationId === startId)
  return anchorAt >= 0 && (startAt < 0 || startAt >= anchorAt) ? anchor : startId
}

/** The mode's pages: the home's cards from the anchor on (all of them while it is not among them). */
export function fromAnchor(cards: readonly FeedCard[], anchor: string): readonly FeedCard[] {
  const at = cards.findIndex((card) => card.publicationId === anchor)
  return at > 0 ? cards.slice(at) : cards
}

/** What the video mode blocks from its menu (board ⑤): the publication ("not interested"), or its Sponsor. */
export type ShortsBlockKind = 'PUBLICATION' | 'SPONSOR'

/** The pages kept laid out on either side of the one shown (⑤c rule 2: the next ones are ready). */
const AROUND = 2

/** The round keys at the top (board ⑤: 44px, on a translucent black). */
const TOP_KEY = 'size-11 rounded-full bg-black/50 text-white backdrop-blur-sm hover:bg-black/60 hover:text-white'
/** The main key of the foot (board ⑤: white, "开始挑战"), and its outlined form ("合格 45/50"). */
const MAIN_KEY = 'h-10 shrink-0 rounded-full bg-white px-[18px] text-[15px] font-bold text-black hover:bg-white/90'
const OUTLINED_KEY = 'h-10 shrink-0 rounded-full border border-white/50 bg-transparent px-3.5 text-sm font-bold text-white hover:bg-white/10 hover:text-white'

/** The server's time, again each half minute (the "… left" under the Sponsor; whether an attempt is still in time). */
function useServerClock(): number {
  const [now, setNow] = useState(() => serverNow())
  useEffect(() => {
    const timer = setInterval(() => setNow(serverNow()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/** The Sponsor's picture (board ⑤: 40px): their own, else their initial; the official Sponsor's as any other's. */
function SponsorAvatar({ card }: { card: FeedCard }) {
  const name = [card.sponsorCompany, card.sponsorName, card.name].find((text) => !!text?.trim()) ?? card.name
  return <SponsorPicture avatar={card.sponsorAvatar} name={name} className="text-base" />
}

/** The Sponsor's page, when it has one; else the same content, not a link. */
function SponsorLink({ card, className, children, hidden = false }: { card: FeedCard; className?: string
  children: ReactNode
  /** A second way to the same page (the picture beside the name): out of the tab order and of assistive technology. */
  hidden?: boolean }) {
  const { t } = useTranslation(QBVIEW)
  const sponsor = card.sponsorCompany ?? card.sponsorName
  if (!card.sponsorHandle || !sponsor) return <span className={className}>{children}</span>
  return (
    <Link to={sponsorPagePath(card.sponsorHandle)} className={className}
      {...(hidden ? { 'aria-hidden': true, tabIndex: -1 } : { 'aria-label': t('feed.sponsorPage', { name: sponsor }) })}>
      {children}
    </Link>
  )
}

/**
 * Q120d (boards ⑤ Shorts, ⑤b ShortsMid, ⑤c ShortsRules; plan `docs/quizbuks/plans/impl/Q120d.md`): the full-screen
 * video mode. It lies over the home (whose place stays where it was), one video a page, the pages following the finger
 * (`gesture.ts`): a fifth of the height or a quick flick turns the page, the first page pulled down shrinks to show the
 * home and leaves for it, the last one pushed up resists and asks for more. A wheel turns one page a gesture; ↑ ↓ and
 * Page Up / Down too, Escape goes back. With less motion asked for the pages fade rather than slide, and nothing plays
 * by itself (a play key).
 *
 * Each page has its own keys (⑤c rule 7): back to the home and "···" at the top; at the foot the Sponsor and how long is
 * left, the name, the intro, the reward, share and "start the challenge" (the start page ②, the player carried over
 * with its sound; "continue" for an attempt in progress, straight to answering; "passed 45/50" once answered, to the
 * result ③), the progress bar and the controls row. A tap on the picture hides them or shows them again, for the pages
 * after as well; paused, a round play mark is in the middle.
 *
 * Only the page shown has a player, and only one (Q65): YouTube's, Vimeo's and a video file's are the app's one player
 * (the stage), which lies under the pages (`SHORT_STAGE_Z`) and takes the speed, the captions, the time and the sound
 * from here; it goes on where a page was left when it comes back. The other sites play in their own player, which takes
 * its own taps: their pages have no progress bar or controls row, and their keys are always shown (§2 of the plan).
 *
 * F-S13: with `exposure` (a signed-in taker with a verified address), a page of another's video (`exposed`) reports
 * that it was opened, the exposure once it played on for the seconds of the parameter, and going on to answer.
 */
export function ShortsViewer({ cards: homeCards, startId, onClose, onDetails, onBlocked, exposure = false, title, onNearEnd }: {
  /** The home's cards read so far, in its order: the mode shows those from `startId` on (P33). */
  cards: readonly FeedCard[]
  startId: string
  onClose: () => void
  /** "Start the challenge" and the menu's "see this publication": the publication's start page (②). */
  onDetails: (card: FeedCard) => void
  /** The mode's name for assistive technology: the row of shorts' when none. */
  title?: string
  /** Told when the page shown is near the end of the list, or the last is pushed up (the home reads its next page). */
  onNearEnd?: () => void
  /** F-S8: a block from the menu was made (the home moves the mode on). */
  onBlocked?: (card: FeedCard, kind: ShortsBlockKind) => void
  /** F-S13: whether this taker's watching is reported (signed in, address verified). */
  exposure?: boolean
}) {
  const { t } = useTranslation(APP)
  const { t: tView } = useTranslation(QBVIEW)
  const siteName = (player: string) => {
    const site = siteOf(player)
    return 'key' in site ? t(site.key) : site.host
  }
  const [index, setIndex] = useState(() => Math.max(0, fromAnchor(homeCards, startId)
    .findIndex((card) => card.publicationId === startId)))
  const [still] = useState(prefersStillVideo)
  // With less motion asked for: the pages whose play key was pressed.
  const [played, setPlayed] = useState<ReadonlySet<string>>(() => new Set())
  const dialog = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const stage = useStage()
  const time = useStageTime()
  const now = useServerClock()
  useExposureSettings(exposure)
  // F-S15: re-rendered when a video file fails.
  useVideoFailed(null)

  // F-S8: the page shown follows the publication the address names (a block moves it on), and stays within the list
  // when the list is read again shorter: adjusted while rendering (React's derived state), without a slide. P33: the
  // list starts at the anchor, whatever the home reads after it.
  const [seen, setSeen] = useState({ homeCards, startId, anchor: startId })
  const [sliding, setSliding] = useState(false)
  if (seen.homeCards !== homeCards || seen.startId !== startId) {
    const anchor = anchorOf(homeCards, startId, seen.anchor)
    setSeen({ homeCards, startId, anchor })
    const list = fromAnchor(homeCards, anchor)
    const shownId = seen.startId === startId ? fromAnchor(seen.homeCards, seen.anchor)[index]?.publicationId : undefined
    const kept = shownId ? list.findIndex((card) => card.publicationId === shownId) : -1
    const found = kept >= 0 ? kept : list.findIndex((card) => card.publicationId === startId)
    const at = found >= 0 ? found : Math.min(index, Math.max(0, list.length - 1))
    if (at !== index) {
      setIndex(at)
      setSliding(false)
    }
  }

  const cards = useMemo(() => fromAnchor(homeCards, seen.anchor), [homeCards, seen.anchor])

  // Q127: the mode opened on a video that played to its end on the home plays it again from the start (the home's
  // player carries on here: it would open on its last frame); one not at its end plays on. Once, as the mode opens.
  const openedOn = useRef(homeCards.find((card) => card.publicationId === startId)?.video ?? null)
  useEffect(() => {
    restartIfEnded(openedOn.current)
  }, [])

  // The home underneath does not scroll while the mode is open; its place is kept for the way back.
  useEffect(() => {
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.current?.focus()
    return () => {
      document.body.style.overflow = before
    }
  }, [])

  // The pages' height (all of the window).
  const [height, setHeight] = useState(() => (typeof window === 'undefined' ? 800 : window.innerHeight))
  useLayoutEffect(() => {
    const element = sheet.current
    if (!element) return
    const measure = () => setHeight(element.clientHeight || window.innerHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const current = cards[index]
  // The list is the home's posts read so far; two pages before its end the home reads the next page.
  const nearEnd = index >= cards.length - 2
  const latestNearEnd = useRef(onNearEnd)
  useEffect(() => {
    latestNearEnd.current = onNearEnd
  })
  useEffect(() => {
    if (nearEnd) latestNearEnd.current?.()
  }, [nearEnd, cards.length])
  // F-S13: a push shown is opened (however long it is watched): it is not pushed to this taker again.
  const openedId = exposure && current?.exposed ? current.publicationId : null
  useEffect(() => {
    if (openedId) queueReport({ publicationId: openedId, kind: 'OPEN', surface: 'VERTICAL' })
  }, [openedId])

  // Board ⑤: a tap on the picture hides the keys, or shows them again; the pages after keep it (⑤c rule 7).
  const [controlsShown, setControlsShown] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  // Kept while the app is open (the main session, 2026-12-03): the next one when a video ends.
  const [autoNext, setAutoNext] = useState(autoNextChosen)

  // ⑤c: where the finger has the pages: `dy` from where it went down, the mode leaving for the home, a fade.
  const [dy, setDy] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [faded, setFaded] = useState(false)
  const drag = useRef<{ pointer: number; y: number; at: number; moved: boolean } | null>(null)
  const suppressClick = useRef(false)
  const lastWheel = useRef(0)
  const fadeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (fadeTimer.current) clearTimeout(fadeTimer.current)
    if (leaveTimer.current) clearTimeout(leaveTimer.current)
  }, [])

  const latestIndex = useRef(index)
  useEffect(() => {
    latestIndex.current = index
  })

  const leave = useCallback(() => {
    if (still) {
      onClose()
      return
    }
    setLeaving(true)
    if (leaveTimer.current) clearTimeout(leaveTimer.current)
    leaveTimer.current = setTimeout(onClose, SETTLE_MS)
  }, [still, onClose])

  /** To the page `to` (the next or the one before): its player takes the sound the one before had. */
  const go = useCallback((to: number) => {
    const from = latestIndex.current
    if (to >= cards.length && from === cards.length - 1) {
      // ⑤c rule 6: the last one asks for more; it moves on once they have come.
      latestNearEnd.current?.()
      return
    }
    if (to < 0 || to >= cards.length || to === from) return
    const next = cards[to]
    // Asked for within the gesture: the next player takes the sound as it comes.
    if (next.video && trackable(next.video) && stagePlayer().soundOn) openWithSound(next.video)
    latestIndex.current = to
    if (still) {
      // ⑤c rule 10: out and in, no slide.
      setFaded(true)
      if (fadeTimer.current) clearTimeout(fadeTimer.current)
      fadeTimer.current = setTimeout(() => {
        setIndex(to)
        setFaded(false)
      }, FADE_MS)
      return
    }
    setSliding(true)
    setIndex(to)
  }, [cards, still])

  // Board ⑤'s menu: the next one when a video ends (the stage's players only: the others do not say so).
  const ends = time.endedCount
  const endsSeen = useRef(ends)
  useEffect(() => {
    if (ends === endsSeen.current) return
    endsSeen.current = ends
    const card = cards[latestIndex.current]
    if (autoNext && card?.video && stage.player === card.video && !menuOpen && !reportOpen) go(latestIndex.current + 1)
  }, [ends, autoNext, cards, stage.player, menuOpen, reportOpen, go])

  // ⑤c rules 1–8: the finger. A move under 6px is a tap; from there on the pages follow it (a key pressed and dragged
  // too: its click is then not taken).
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || leaving || (event.target as Element).closest?.('[data-no-swipe]')) return
    suppressClick.current = false
    drag.current = { pointer: event.pointerId, y: event.clientY, at: event.timeStamp || Date.now(), moved: false }
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current
    if (!held || held.pointer !== event.pointerId) return
    const moved = event.clientY - held.y
    if (!held.moved) {
      if (!isDrag(moved)) return
      held.moved = true
      setDragging(true)
      event.currentTarget.setPointerCapture?.(event.pointerId)
    }
    setDy(moved)
  }
  const up = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current
    drag.current = null
    if (!held || held.pointer !== event.pointerId || !held.moved) return
    suppressClick.current = true
    const moved = event.clientY - held.y
    const took = Math.max(1, (event.timeStamp || Date.now()) - held.at)
    setDragging(false)
    setDy(0)
    const turn = releaseOf(moved, took, height)
    if (index === 0 && moved > 0) {
      if (turn === -1) leave()
      return
    }
    if (turn !== 0) go(index + turn)
  }
  const cancel = () => {
    drag.current = null
    setDragging(false)
    setDy(0)
  }
  // A drag ends in no click (⑤c rule 8).
  const clickCapture = (event: MouseEvent) => {
    if (!suppressClick.current) return
    suppressClick.current = false
    event.preventDefault()
    event.stopPropagation()
  }
  // ⑤c rule 9: a wheel or a touchpad, one page a gesture.
  const wheel = (event: WheelEvent) => {
    if (menuOpen || reportOpen || Math.abs(event.deltaY) < WHEEL_MIN_DELTA) return
    const at = Date.now()
    const step = wheelStep(event.deltaY, at, lastWheel.current)
    lastWheel.current = at
    if (step === 0) return
    // P33: up on the first (the tapped one) leaves for the home.
    if (step === -1 && index === 0) leave()
    else go(index + step)
  }

  // The keys work wherever the focus is while the mode is open (not while its menu or the report is).
  const keys = (event: globalThis.KeyboardEvent) => {
    // A key in the menu or the report (another dialog over this one) is theirs: Escape closes only them.
    const within = (event.target as Element | null)?.closest?.('[role="dialog"], [role="alertdialog"]')
    if (menuOpen || reportOpen || (within && within !== dialog.current)) return
    if (event.key === 'ArrowDown' || event.key === 'PageDown') {
      event.preventDefault()
      go(latestIndex.current + 1)
    } else if (event.key === 'ArrowUp' || event.key === 'PageUp') {
      event.preventDefault()
      // P33: the one before the first (the tapped one) is the home.
      if (latestIndex.current === 0) leave()
      else go(latestIndex.current - 1)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    }
  }
  const latestKeys = useRef(keys)
  useEffect(() => {
    latestKeys.current = keys
  })
  useEffect(() => {
    const listener = (event: globalThis.KeyboardEvent) => latestKeys.current(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  /** "Start the challenge" and "see this publication": the start page (②), the player carried over with its sound. */
  const challenge = (card: FeedCard) => {
    // F-S13: going on to answer from this mode, vertical or horizontal alike (⑥ "乙", 2026-12-23: the mode counts
    // both); the server keeps the first, so a horizontal one's start page reporting it again changes nothing.
    if (exposure && card.exposed) {
      queueReport({ publicationId: card.publicationId, kind: 'GO', surface: 'VERTICAL' })
    }
    if (card.video && trackable(card.video)) openWithSound(card.video)
    onDetails(card)
  }

  const blocking = useRef<FeedCard | null>(null)
  const block = useBlock((kind) => {
    const card = blocking.current
    blocking.current = null
    if (card && (kind === 'PUBLICATION' || kind === 'SPONSOR')) onBlocked?.(card, kind)
  })

  // The pages' places: the one shown at the top of the window, the finger's offset (⑤c), the first one pulled down
  // taking the whole mode with it.
  const { track, pull } = dragging
    ? dragOffset(dy, { first: index === 0, last: index === cards.length - 1 })
    : { track: 0, pull: 0 }
  const shrink = leaving ? LEAVING : pullStyle(pull)
  const settle = `${SETTLE_MS}ms ${SETTLE_EASE}`
  const sheetStyle: CSSProperties = {
    transform: shrink.scale === 1 && shrink.translate === 0 ? undefined
      : `translateY(${shrink.translate}px) scale(${shrink.scale})`,
    borderRadius: shrink.radius || undefined,
    transition: dragging ? 'none' : `transform ${settle}, border-radius ${settle}`,
    transformOrigin: '50% 0',
  }
  const trackStyle: CSSProperties = {
    transform: `translateY(${-index * height + track}px)`,
    transition: dragging || still || !sliding ? 'none' : `transform ${settle}`,
  }
  const first = Math.max(0, index - AROUND)
  const shownCards = cards.slice(first, index + AROUND + 1)
  // 2026-12-24: each video in its own shape (a file's metadata, `videoShape`: known from the home, an earlier visit or
  // the stage's `<video>` as it loads the file). The box covers nothing else here, so a shape the stage says while the
  // mode is open is followed: it comes with the file's metadata, before the player's first frame fades in.
  useVideoShapes()
  const menuCard = current
  const menuPlayer = menuCard?.video && trackable(menuCard.video) && !videoFailed(menuCard.video) ? menuCard.video : null

  // Over the whole page, out of the home's own layers (whose stacking would otherwise hold the pages under the player).
  return createPortal(
    <>
      {/* Black behind all of it, the app's player above it and the pages above both (see `SHORT_STAGE_Z`); pulled down,
          it shrinks with the pages to show the home. */}
      <div aria-hidden className="fixed inset-0 z-40 overflow-hidden bg-black" style={sheetStyle} data-testid="shorts-backdrop" />
      <div ref={dialog} role="dialog" aria-modal="true" aria-label={title ?? t('shorts.title')} tabIndex={-1}
        className="fixed inset-0 z-50 text-white outline-none" data-edge-to-edge data-testid="shorts-viewer" onWheel={wheel}>
        <h2 className="sr-only">{title ?? t('shorts.title')}</h2>
        <span className="sr-only" aria-live="polite" data-testid="shorts-position">
          {t('shorts.position', { n: index + 1, total: cards.length })}
        </span>
        {/* The app's player stays within the pages (the stage's `data-video-area`): a page's player moving in or out is
            cut where the mode is. */}
        <div ref={sheet} className="absolute inset-0 touch-none overflow-hidden select-none" style={sheetStyle}
          data-video-area="" data-testid="shorts-screens" data-dragging={dragging || undefined} data-leaving={leaving || undefined}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onClickCapture={clickCapture}>
          <div className="absolute inset-x-0 top-0" style={{ ...trackStyle, opacity: faded ? 0 : 1,
            ...(still ? { transitionProperty: 'opacity', transitionDuration: `${FADE_MS}ms` } : {}) }}
            data-testid="shorts-track" data-fading={faded || undefined}
            onTransitionEnd={(event) => { if (event.target === event.currentTarget) setSliding(false) }}>
            {shownCards.map((card, offset) => {
              const at = first + offset
              const shown = at === index
              // F-S15: a video file that failed to play shows its cover, and a link to the file.
              const failed = videoFailed(card.video)
              const plays = shown && !!card.video && !failed && (!still || played.has(card.publicationId))
              const vertical = isVertical(card.video, card.videoVertical)
              // The app's player shows through the place (it lies beneath the pages), which takes its taps.
              const ours = !!card.video && trackable(card.video) && !failed
              const staged = plays && ours
              const slotKey = `short:${card.publicationId}`
              const posterShown = !(staged && stage.slot?.key === slotKey && stage.player === card.video && stage.framed)
              const posterFade = card.video ? crossFade(!posterShown, videoKind(card.video) !== 'file').cover : undefined
              // The others' players take their own taps: their keys stay (§2 of the plan, fallback 1).
              const hidden = ours && !controlsShown
              const videoTitle = tView('feed.videoTitle', { name: card.name })
              const progress = cardProgress(card, new Date(now))
              const earned = progress === 'done' && card.myReward != null && card.rewardMethod === 'PLATFORM'
              const sponsor = card.sponsorCompany ?? card.sponsorName
              // Q127 (⑤v): a video alone has no reward, no challenge and nothing to light: its Sponsor and the day it
              // was published, its title and line, sharing, and the player's keys.
              const videoOnly = card.kind === 'VIDEO'
              const gains = videoOnly ? [] : gainsOf(card, tView)
              const pausedHere = staged && stage.pausedByViewer && stage.slot?.key === slotKey
              const toggle = (event: MouseEvent) => {
                if (!ours || (event.target as Element).closest?.('button, a, [role="slider"], [data-no-toggle]')) return
                setControlsShown((on) => !on)
              }
              return (
                <section key={card.publicationId} data-testid="shorts-screen" data-publication={card.publicationId}
                  data-kind={card.kind}
                  data-current={shown || undefined} aria-roledescription={t('shorts.slide')}
                  aria-label={t('shorts.position', { n: at + 1, total: cards.length })}
                  aria-hidden={shown ? undefined : true} inert={!shown || undefined}
                  className="absolute inset-x-0 flex justify-center" style={{ top: at * height, height }} onClick={toggle}>
                  {shown && exposure && card.exposed && (
                    <ExposureWatch key={card.publicationId} publicationId={card.publicationId} surface="VERTICAL"
                      video={card.video} durationSec={card.videoDurationSec} active={plays} />
                  )}
                  {/* Q127: a video publication watched here long enough is recorded once (a verified taker's only). */}
                  {shown && exposure && videoOnly && (
                    <VideoViewWatch key={card.publicationId} publicationId={card.publicationId} surface="MODE"
                      video={card.video} durationSec={card.videoDurationSec} active={plays} />
                  )}
                  {/* A column of the vertical shape: on a phone all of the window; wider, the full height. */}
                  <div className="relative aspect-[9/16] h-full max-w-full overflow-hidden" data-testid="shorts-stage"
                    data-orientation={vertical ? 'vertical' : 'landscape'}>
                    {/* A vertical video fills the column (cut at the sides, not letterboxed); any other is across its
                        width, a little above the middle (board ⑤: 250–470 of 844). */}
                    <div className={cn('absolute overflow-hidden', vertical ? 'inset-0' : 'inset-x-0 aspect-video -translate-y-1/2',
                      !staged && 'bg-neutral-900')} style={vertical ? undefined : { top: 'calc(50% - 62px)' }}
                      data-testid="shorts-video-box">
                      {card.video && (
                        <div aria-hidden className="pointer-events-none absolute inset-0" data-testid="shorts-poster"
                          data-shown={posterShown || undefined} style={posterFade}>
                          {failed
                            ? card.cover
                              && <LazyImage fileId={card.cover} variant="w640" alt="" className="absolute inset-0 size-full object-cover" />
                            : <VideoPoster player={card.video} cover={card.cover} />}
                        </div>
                      )}
                      {staged
                        ? <VideoSlot id={slotKey} player={card.video!} mode="short" publicationId={card.publicationId}
                          className="absolute inset-0 size-full" title={videoTitle} fit={vertical ? 'cover' : undefined} />
                        : plays
                          ? vertical
                            ? <div className="absolute inset-0 overflow-hidden [container-type:size]" data-testid="shorts-cover-fit">
                              <VideoPlayer player={card.video!} autoplay title={videoTitle} fullscreenKey={false}
                                className="absolute top-1/2 left-1/2 h-[max(100%,calc(100cqw*16/9))] w-[max(100%,calc(100cqh*9/16))] -translate-x-1/2 -translate-y-1/2" />
                            </div>
                            : <VideoPlayer player={card.video!} autoplay className="absolute inset-0 size-full" title={videoTitle}
                              fullscreenKey={false} />
                          : null}
                    </div>
                    {/* Board ⑤d: under another site's player (across), where the video comes from and that its own
                        player plays and pauses it. */}
                    {plays && !vertical && otherSite(card.video) && (
                      <div className="pointer-events-none absolute inset-x-0 aspect-video -translate-y-1/2"
                        style={{ top: 'calc(50% - 62px)' }}>
                        <p className="absolute inset-x-3 top-full mt-2 text-center text-[13px] text-white/80" data-testid="shorts-from">
                          {t('shorts.from', { site: siteName(card.video!) })}
                        </p>
                      </div>
                    )}
                    {/* Paused: the round play mark in the middle, the keys shown or not. */}
                    {pausedHere && (
                      <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center"
                        data-testid="shorts-paused">
                        <span className="flex size-[72px] items-center justify-center rounded-full bg-black/50">
                          <Play className="ml-1 size-[30px] fill-current" />
                        </span>
                      </span>
                    )}
                    {/* With the keys hidden, a way to show them for the keyboard and assistive technology. */}
                    {hidden && shown && (
                      <button type="button" className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:rounded-full focus:bg-black/60 focus:px-3 focus:py-2"
                        onClick={() => setControlsShown(true)} data-testid="shorts-show-controls">
                        {t('shorts.showControls')}
                      </button>
                    )}
                    <div className={cn('absolute inset-0 transition-opacity duration-200', hidden && 'pointer-events-none opacity-0')}
                      inert={hidden || undefined} data-testid="shorts-keys" data-hidden={hidden || undefined}
                      style={{ pointerEvents: hidden ? 'none' : undefined }}>
                      <div className={cn('pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between px-3 pt-[max(env(safe-area-inset-top),12px)]', !hidden && '[&>*]:pointer-events-auto')}>
                        <Button type="button" variant="ghost" size="icon" className={TOP_KEY} onClick={leave}
                          aria-label={t('shorts.back')} data-testid="shorts-back">
                          <ArrowLeft aria-hidden className="size-5" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className={TOP_KEY} onClick={() => setMenuOpen(true)}
                          aria-label={t('shorts.more')} aria-haspopup="dialog" data-testid="shorts-more">
                          <Ellipsis aria-hidden className="size-5" />
                        </Button>
                      </div>
                      <div className={cn(hidden ? 'pointer-events-none' : 'pointer-events-auto', 'absolute inset-x-0 bottom-0 flex flex-col gap-2.5 bg-linear-to-t from-black/80 via-black/70 to-transparent px-3.5 pt-[60px] pb-[max(env(safe-area-inset-bottom),22px)]')}
                        data-testid="shorts-foot">
                        {sponsor && (
                          <div className="flex min-w-0 items-center gap-2.5" data-testid="shorts-sponsor">
                            <SponsorLink card={card} hidden className="shrink-0"><SponsorAvatar card={card} /></SponsorLink>
                            <div className="flex min-w-0 flex-col">
                              <SponsorLink card={card} className="truncate text-[15px] leading-5 font-bold hover:underline">{sponsor}</SponsorLink>
                              {/* Board ⑦e: the home card's sentence. */}
                              {videoOnly
                                ? <span className="text-[13px] leading-[18px] font-bold text-white/70">
                                  <PublishedText startAt={card.startAt} at={now} testId="shorts-date" lead={false} />
                                </span>
                                : <OpenTimeText endAt={card.endAt} now={now} testId="shorts-left"
                                  className="text-[13px] leading-[18px] font-bold text-white/70" soonClassName="text-qb-coin" />}
                            </div>
                          </div>
                        )}
                        <h3 className="line-clamp-2 text-base leading-[22px] font-bold" data-testid="shorts-name">{card.name}</h3>
                        {card.introLead && (
                          <p className="line-clamp-2 text-sm leading-5 text-white/85" data-testid="shorts-intro">{card.introLead}</p>
                        )}
                        {/* The reward is never cut: where its words and the keys do not fit on one line (a longer
                            language), the keys go under it, at the end. */}
                        <div className="flex flex-wrap items-center gap-2">
                          {/* ①e: a quiz that pays nothing has no reward to show (never "最高 0 学分"). */}
                          {!videoOnly && (earned || rewardParts(card, tView).reward) && <span className="bg-qb-reward/20 text-qb-reward flex h-10 max-w-full min-w-0 flex-[1_1_auto] items-center gap-1.5 rounded-full px-3 text-sm font-bold"
                            data-testid="shorts-reward">
                            <Gift aria-hidden className="size-4 shrink-0" />
                            {/* Board ⑤: an answered one says what it earned ("你得到 45 学分"); paid by the platform only,
                                a Sponsor's cash or prize being no amount of Kudos. */}
                            {earned
                              ? <span className="text-qb-reward font-bold" data-testid="shorts-earned">
                                {t('shorts.earned', { amount: formatKudos(card.myReward) })}
                              </span>
                              : <RewardText card={card} className="text-qb-reward min-w-0 font-bold" />}
                          </span>}
                          <span className="ml-auto flex items-center gap-2">
                          <SharePostButton publicationId={card.publicationId} name={card.name} testId="shorts-share"
                            className="size-10 bg-white/15 text-white hover:bg-white/25 hover:text-white" />
                          {!videoOnly && progress === 'start' && (
                            <Button type="button" className={MAIN_KEY} onClick={() => challenge(card)} data-testid="shorts-start">
                              {t('shorts.challenge')}
                            </Button>
                          )}
                          {!videoOnly && progress === 'resume' && (
                            <Button type="button" className={MAIN_KEY} data-testid="shorts-continue"
                              onClick={() => navigate(`/play/${encodeURIComponent(card.myAttemptId!)}`)}>
                              {t('shorts.continueChallenge')}
                            </Button>
                          )}
                          {!videoOnly && progress === 'done' && (
                            <Button type="button" variant="ghost" className={OUTLINED_KEY} data-testid="shorts-score"
                              data-passed={card.myPassed == null ? undefined : String(card.myPassed)}
                              onClick={() => navigate(`/result/${encodeURIComponent(card.myAttemptId!)}`)}>
                              {card.myScore != null && card.myPassed != null
                                ? t(card.myPassed ? 'shorts.passed' : 'shorts.failed', { score: card.myScore, full: card.fullScore })
                                : t('shorts.answered')}
                            </Button>
                          )}
                          </span>
                        </div>
                        {/* Board ⑤ (and ⑤d): what passing lights, under the keys, as the home's post says it. */}
                        {gains.length > 0 && (
                          <p className="text-qb-leaf flex items-center gap-1 text-[13px] leading-[18px] font-semibold"
                            data-testid="shorts-gains">
                            <GainMark />
                            <span className="min-w-0">{gains.join(' · ')}</span>
                          </p>
                        )}
                        {staged && (
                          <>
                            <Progress player={card.video!} />
                            <Controls player={card.video!} vertical={vertical} />
                          </>
                        )}
                      </div>
                    </div>
                    {/* Not playing: the key in the middle of the video's place, after the keys' layer (which covers the
                        stage to take taps) so that it is the one tapped. */}
                    {!staged && !plays && shown && card.video && (
                      <span className={cn('pointer-events-none absolute flex items-center justify-center [&>*]:pointer-events-auto',
                        vertical ? 'inset-0' : 'inset-x-0 aspect-video -translate-y-1/2')}
                        style={vertical ? undefined : { top: 'calc(50% - 62px)' }} data-testid="shorts-centre">
                        {failed
                          ? <Button asChild size="lg" variant="secondary">
                            <a href={card.video} target="_blank" rel="noopener noreferrer"
                              data-testid="shorts-open-video">{tView('feed.openVideo')}</a>
                          </Button>
                          : <Button size="lg" className="rounded-full" data-testid="shorts-play"
                            onClick={() => setPlayed((done) => new Set(done).add(card.publicationId))}>
                            <Play aria-hidden />
                            {t('shorts.play')}
                          </Button>}
                      </span>
                    )}
                  </div>
                </section>
              )
            })}
          </div>
        </div>
      </div>
      {/* One menu a page: a block moves the mode on while the menu closes, and the next page's opens anew. */}
      {menuCard && (
        <ShortsMenu key={menuCard.publicationId} card={menuCard} player={menuPlayer} open={menuOpen} onOpenChange={setMenuOpen}
          autoNext={autoNext} onAutoNext={(on) => { setAutoNext(on); rememberAutoNext(on) }}
          onPublication={() => challenge(menuCard)}
          onBlock={(kind) => {
            blocking.current = menuCard
            block.mutate({ publicationId: menuCard.publicationId, kind })
          }}
          onReport={() => setReportOpen(true)} />
      )}
      {menuCard && (
        <ReportSheet publicationId={menuCard.publicationId} sponsor={menuCard.sponsorCompany ?? menuCard.sponsorName ?? ''}
          open={reportOpen} onOpenChange={setReportOpen} />
      )}
    </>,
    document.body,
  )
}

/** "Play the next one when a video ends", kept while the app is open (not on the device). */
let autoNextOn = false
function autoNextChosen(): boolean {
  return autoNextOn
}
function rememberAutoNext(on: boolean) {
  autoNextOn = on
}
/** For tests: the choice forgotten. */
export function forgetAutoNext() {
  autoNextOn = false
}
