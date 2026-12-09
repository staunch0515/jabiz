import { Button, cn } from '@jabiz/ui'
import { Maximize2, Pause, Play, Volume2, VolumeX } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { useFullscreen } from '../qb/view/FullscreenButton'
import { setRate, soundOff, soundOn, SPEEDS, stageElement, togglePlay, useStage, useStageTime } from '../video/stage'
import { clockOf } from './remaining'

/** The look of a key of the controls row on black. */
export const ON_VIDEO = 'text-white hover:bg-white/10 hover:text-white disabled:opacity-50'

/** The speed after `rate` (the "1x" key goes round them). */
export function nextSpeed(rate: number): number {
  const at = SPEEDS.findIndex((speed) => speed >= rate - 1e-6 && speed <= rate + 1e-6)
  return SPEEDS[(at + 1) % SPEEDS.length]
}

/** "1x", "1.25x". */
export function speedLabel(rate: number): string {
  return `${Number(rate.toFixed(2))}x`
}

type OrientationLock = ScreenOrientation & { lock?: (orientation: string) => Promise<void> }

/**
 * Q120d (board ⑤): the video mode's controls row, under the progress bar: play / pause, the time left ("-1:03"), the
 * speed ("1x", each tap the next), the sound, and "watch it across" (an icon, board ⑤) for a video that is not vertical (full screen,
 * turned where the device lets it; not shown where the browser has no full screen for it, as on an iPhone). Only for
 * the stage's players (YouTube, Vimeo, a video file): the others' are their own (§2 of the plan).
 */
export function Controls({ player, vertical }: { player: string; vertical: boolean }) {
  const { t } = useTranslation(APP)
  const stage = useStage()
  const time = useStageTime()
  const mine = time.player === player
  const rate = mine ? time.rate : 1
  const left = mine && time.duration ? Math.max(0, time.duration - time.currentTime) : null
  // The stage's own element (it goes full screen with the player in it), read when asked for.
  const target = useMemo(() => ({ get current() { return stageElement() } }), [])
  const fullscreen = useFullscreen(target)
  const across = () => {
    fullscreen.toggle()
    // Best effort: a phone turns the picture across where it lets a page do so.
    const orientation = (typeof screen !== 'undefined' ? screen.orientation : undefined) as OrientationLock | undefined
    void orientation?.lock?.('landscape')?.catch?.(() => undefined)
  }
  const paused = stage.pausedByViewer
  const refused = mine && time.rateRefused
  return (
    <div className="flex items-center gap-1" data-testid="shorts-controls">
      <Button type="button" variant="ghost" size="icon" className={cn('-ml-2 rounded-full', ON_VIDEO)}
        aria-label={paused ? t('shorts.resume') : t('shorts.pause')} onClick={() => togglePlay()} data-testid="shorts-play-toggle">
        {paused ? <Play aria-hidden className="fill-current" /> : <Pause aria-hidden className="fill-current" />}
      </Button>
      <span className="min-w-12 text-sm text-white/80 tabular-nums" data-testid="shorts-remaining"
        aria-label={left !== null ? t('shorts.remaining', { time: clockOf(left) }) : undefined}>
        {left !== null ? `-${clockOf(left)}` : ''}
      </span>
      <span className="flex-1" />
      {/* Board ⑤e: a player that cannot change its speed has no speed key (the menu says why). */}
      {!refused && (
        <Button type="button" variant="ghost" size="sm" className={cn('h-10 rounded-full px-2.5 text-base font-bold', ON_VIDEO)}
          aria-label={t('shorts.speed', { rate: Number(rate.toFixed(2)) })} onClick={() => setRate(nextSpeed(rate))}
          data-testid="shorts-speed">
          {speedLabel(rate)}
        </Button>
      )}
      <Button type="button" variant="ghost" size="icon" className={cn('rounded-full', ON_VIDEO)}
        aria-label={stage.soundOn ? t('shorts.mute') : t('shorts.unmute')} aria-pressed={!stage.soundOn}
        onClick={() => (stage.soundOn ? soundOff() : soundOn())} data-testid="shorts-mute">
        {stage.soundOn ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />}
      </Button>
      {!vertical && fullscreen.supported && (
        <Button type="button" variant="ghost" size="icon" className={cn('rounded-full', ON_VIDEO)}
          aria-label={t('shorts.landscape')} onClick={across} data-testid="shorts-landscape">
          <Maximize2 aria-hidden className="size-5" />
        </Button>
      )}
    </div>
  )
}
