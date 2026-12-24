import { i18n } from '@jabiz/client'
import { cn } from '@jabiz/ui'
import { ChevronRight, Play, RotateCcw, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { Progress } from '../shorts/Progress'
import { clockOf } from '../shorts/remaining'
import { chosenCaptions, openWithSound, playFromStart, seek, setCaptions, soundOn, togglePlay, useStage, useStageTime,
  VideoSlot, VideoStage } from '../video/stage'
import { signInVideoPlayer, signInVideoSeconds } from './videoConfig'
import { isVertical, useVideoShapes } from '../qb/videoShape'

/*
 * The video "how to sign up and sign in" (v285; the requester 2026-12-18: "from the sign-in page to this video, and
 * after it back to signing up or signing in"). The row (boards ㉞ ㉞b ㉞g ㉟) is placed by the sign-in page through
 * `SignInForm`'s `below`, so that a later layout of the page can move it without this file; the video plays full screen
 * over the page (㉞h, ㉞i) without leaving it, so whatever step the form was at, and the address typed, are there when it
 * closes.
 */

/** The history entry the open video adds: the back gesture and key close it, as ④'s in-app browser does. */
const MARK = 'qbSignInVideo'

const isMark = (state: unknown) => !!state && typeof state === 'object' && (state as Record<string, unknown>)[MARK] === true

/** The minutes and seconds the row says: "1 分 45 秒", "1分45秒", "1 min 45 s". */
function lengthText(t: (key: string, values?: Record<string, unknown>) => string, seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  if (m === 0) return t('entry.video.seconds', { s })
  return s === 0 ? t('entry.video.minutes', { m }) : t('entry.video.minutesSeconds', { m, s })
}

/**
 * The row and its video: nothing where the page's language has no video. One per page; `useSignInVideo` gives the row
 * (for `below`) and the player (anywhere on the page) apart.
 */
export function useSignInVideo(): { row: React.ReactNode; line: React.ReactNode; player: React.ReactNode } {
  const { t } = useTranslation(APP)
  const language = i18n.language
  const player = signInVideoPlayer(language)
  const [open, setOpen] = useState(false)
  const row = useRef<HTMLButtonElement | null>(null)
  const pushed = useRef(false)

  const show = useCallback(() => {
    if (!player) return
    // Within the tap: the browser lets the player have its sound (the video mode's first video, Q66).
    openWithSound(player)
    if (!isMark(window.history.state)) {
      const state = (window.history.state ?? {}) as Record<string, unknown>
      window.history.pushState({ ...state, [MARK]: true }, '', window.location.href)
    }
    pushed.current = true
    setOpen(true)
  }, [player])

  const close = useCallback(() => {
    if (pushed.current && isMark(window.history.state)) window.history.back()
    else {
      pushed.current = false
      setOpen(false)
    }
  }, [])

  // Back (the browser's, the gesture, or ×'s history.back) takes the entry down: the video closes.
  useEffect(() => {
    const onPop = () => {
      if (!pushed.current || isMark(window.history.state)) return
      pushed.current = false
      setOpen(false)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Back on the page, the row has the focus again.
  const wasOpen = useRef(false)
  useEffect(() => {
    if (wasOpen.current && !open) row.current?.focus()
    wasOpen.current = open
  }, [open])

  if (!player) return { row: null, line: null, player: null }
  return {
    row: <SignInVideoRow ref={row} length={lengthText(t, signInVideoSeconds())} onOpen={show} />,
    line: <SignInVideoLine ref={row} onOpen={show} />,
    player: open ? <SignInVideoPlayer player={player} onClose={close} /> : null,
  }
}

/**
 * The row as one line (board ㉞2, v298: the first step on one screen of a phone): 44 px high, a round green play sign
 * of 28 px, the title alone on one line and › at the right; the length and the line under the title are the player's.
 */
export function SignInVideoLine({ ref, onOpen }: { ref?: React.Ref<HTMLButtonElement>; onOpen: () => void }) {
  const { t } = useTranslation(APP)
  return (
    <button ref={ref} type="button" onClick={onOpen} data-testid="signin-video-entry" data-qb="signin-video-entry"
      data-line=""
      className="border-border text-foreground hover:bg-muted/60 focus-visible:ring-ring flex h-11 w-full shrink-0 items-center gap-2.5 rounded-[12px] border px-3 text-left outline-none focus-visible:ring-2">
      <span aria-hidden className="bg-primary text-primary-foreground flex size-7 shrink-0 items-center justify-center rounded-full">
        <Play className="ml-px size-[13px] fill-current" strokeWidth={0} />
      </span>
      <span className="min-w-0 flex-1 truncate text-[14px] font-bold" data-testid="signin-video-title">
        {t('entry.video.title')}
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
    </button>
  )
}

/**
 * The row (boards ㉞ ㉞b ㉞g ㉟): a round green play sign, "Watch: how to sign up and sign in", under it the length and
 * "also how to put QuizBuks on your phone's home screen", and › at the right; the whole row is the button.
 */
export function SignInVideoRow({ ref, length, onOpen }: { ref?: React.Ref<HTMLButtonElement>; length: string;
  onOpen: () => void }) {
  const { t } = useTranslation(APP)
  return (
    <button ref={ref} type="button" onClick={onOpen} data-testid="signin-video-entry" data-qb="signin-video-entry"
      className="border-border text-foreground hover:bg-muted/60 focus-visible:ring-ring mt-1 flex w-full items-center gap-3 rounded-[14px] border p-3 text-left outline-none focus-visible:ring-2">
      <span aria-hidden className="bg-primary text-primary-foreground flex size-10 shrink-0 items-center justify-center rounded-full">
        <Play className="ml-0.5 size-[18px] fill-current" strokeWidth={0} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] leading-snug font-bold" data-testid="signin-video-title">{t('entry.video.title')}</span>
        <span className="text-muted-foreground text-[13px] leading-normal" data-testid="signin-video-sub">
          {t('entry.video.sub', { length })}
        </span>
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
    </button>
  )
}

/**
 * The video full screen (㉞h): the video mode's player (⑤: the stage, its progress bar), no bar at the top; at the foot
 * "× Back to sign in" and "0:58 / 1:45". Captions on. Ended (㉞i): "Done", "Back to sign in", "Watch again".
 */
function SignInVideoPlayer({ player, onClose }: { player: string; onClose: () => void }) {
  const { t } = useTranslation(APP)
  const stage = useStage()
  const time = useStageTime()
  const back = useRef<HTMLButtonElement>(null)
  const startEnded = useRef(time.endedCount)
  const [ended, setEnded] = useState(false)
  // 2026-12-24: an upright file fills the screen as the video mode's do (its metadata as the stage's `<video>` says it,
  // `videoShape`; full screen, so following the shape moves nothing else).
  useVideoShapes()
  const vertical = isVertical(player, false)

  // Captions on for this video (the video mode's choice put back once it closes); the time from the start each time.
  useLayoutEffect(() => {
    const before = chosenCaptions()
    setCaptions(true, i18n.language)
    return () => {
      seek(0)
      setCaptions(before)
    }
  }, [])
  useEffect(() => {
    back.current?.focus()
  }, [])
  useEffect(() => {
    if (time.endedCount > startEnded.current) {
      startEnded.current = time.endedCount
      setEnded(true)
    }
  }, [time.endedCount])
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', keys)
    return () => document.removeEventListener('keydown', keys)
  }, [onClose])

  const mine = time.player === player
  const total = mine && time.duration ? time.duration : signInVideoSeconds()
  const current = ended ? total : mine ? time.currentTime : 0
  const again = () => {
    setEnded(false)
    playFromStart()
  }

  return createPortal(
    <>
      <div aria-hidden className="fixed inset-0 z-40 bg-black" data-testid="signin-video-backdrop" />
      <VideoStage />
      <div role="dialog" aria-modal="true" aria-label={t('entry.video.title')} data-testid="signin-video"
        data-ended={ended || undefined} data-edge-to-edge className="fixed inset-0 z-50 flex flex-col text-white">
        <div className="relative flex-1" data-video-area="">
          <VideoSlot id="signin-video" player={player} title={t('entry.video.title')} mode="short"
            className="absolute inset-0" fit={vertical ? 'cover' : undefined} />
          {/* A tap on the video: the sound on where the browser kept it off, else pause or play on (⑤). */}
          {!ended && (
            <button type="button" className="absolute inset-0 size-full cursor-pointer" data-testid="signin-video-toggle"
              aria-label={!stage.soundOn ? t('shorts.unmute') : stage.pausedByViewer ? t('shorts.resume') : t('shorts.pause')}
              onClick={() => (!stage.soundOn ? soundOn() : togglePlay())} />
          )}
          {ended && (
            <div className="absolute inset-0 flex items-center justify-center bg-black px-6" data-testid="signin-video-end">
              <div className="flex w-full max-w-sm flex-col items-center gap-3.5 text-center">
                <h2 className="text-[22px] font-extrabold">{t('entry.video.done')}</h2>
                <p className="text-[15px] leading-relaxed text-white/85">{t('entry.video.doneHint')}</p>
                <button type="button" onClick={onClose} data-testid="signin-video-return"
                  className="mt-2.5 flex h-12 w-full items-center justify-center rounded-full bg-white text-base font-bold text-black outline-none focus-visible:ring-2 focus-visible:ring-white/70">
                  {t('entry.video.returnToSignIn')}
                </button>
                <button type="button" onClick={again} data-testid="signin-video-again"
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-white/50 text-base font-bold outline-none focus-visible:ring-2 focus-visible:ring-white/70">
                  <RotateCcw aria-hidden className="size-[18px]" strokeWidth={2.2} />
                  {t('entry.video.again')}
                </button>
              </div>
            </div>
          )}
        </div>
        <div className={cn('flex flex-col gap-2.5 px-3 pt-2.5 pb-[calc(18px+env(safe-area-inset-bottom))]',
          'bg-linear-to-b from-transparent to-black/70')} data-testid="signin-video-foot">
          <Progress player={player} plain />
          <div className="flex items-center gap-3">
            <button ref={back} type="button" onClick={onClose} data-testid="signin-video-close"
              className="flex h-11 items-center gap-1.5 rounded-full bg-white/15 pr-4 pl-3 text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-white/70">
              <X aria-hidden className="size-[18px]" strokeWidth={2.4} />
              {t('entry.video.back')}
            </button>
            <span className="flex-1 text-right text-[13px] text-white/80 tabular-nums" data-testid="signin-video-time">
              {`${clockOf(current)} / ${clockOf(total)}`}
            </span>
          </div>
        </div>
      </div>
    </>,
    document.body,
  )
}
