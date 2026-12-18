import { cn } from '@jabiz/ui'
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { seek, useStageTime } from '../video/stage'
import { clockOf } from './remaining'

/** How far an arrow key moves the video (s). */
const KEY_STEP_SEC = 5

/**
 * Q120d (board ⑤): the video mode's progress bar, 3px white on a pale track, with a dot that is dragged (or the bar
 * tapped, or the arrow keys) to move the video. Only for the stage's players, which say their time (§2 of the plan).
 * Marked `data-no-swipe`: a drag here moves the video, not the screens. `plain` (board ㉞h, the sign-in video): 4px, no
 * dot; dragged, tapped and keyed the same.
 */
export function Progress({ player, plain = false }: { player: string; plain?: boolean }) {
  const { t } = useTranslation(APP)
  const time = useStageTime()
  const bar = useRef<HTMLDivElement>(null)
  // While dragged, the place the finger is at (the player catches up when let go).
  const [dragged, setDragged] = useState<number | null>(null)
  const mine = time.player === player
  const duration = mine && time.duration ? time.duration : null
  const current = dragged ?? (mine ? time.currentTime : 0)
  const share = duration ? Math.min(1, Math.max(0, current / duration)) : 0

  const at = (event: PointerEvent) => {
    const box = bar.current?.getBoundingClientRect()
    if (!box || !duration || !(box.width > 0)) return null
    return Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * duration
  }
  const down = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation()
    const to = at(event)
    if (to === null) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    setDragged(to)
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (dragged === null) return
    const to = at(event)
    if (to !== null) setDragged(to)
  }
  const up = (event: PointerEvent<HTMLDivElement>) => {
    if (dragged === null) return
    const to = at(event) ?? dragged
    setDragged(null)
    seek(to)
  }
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!duration) return
    const to = event.key === 'ArrowRight' ? current + KEY_STEP_SEC : event.key === 'ArrowLeft' ? current - KEY_STEP_SEC
      : event.key === 'Home' ? 0 : event.key === 'End' ? duration : null
    if (to === null) return
    event.preventDefault()
    event.stopPropagation()
    seek(Math.min(duration, Math.max(0, to)))
  }

  return (
    <div ref={bar} role="slider" tabIndex={0} aria-label={t('shorts.progress')} aria-valuemin={0}
      aria-valuemax={Math.round(duration ?? 0)} aria-valuenow={Math.round(current)}
      aria-valuetext={duration ? `${clockOf(current)} / ${clockOf(duration)}` : undefined}
      aria-disabled={!duration || undefined} data-no-swipe="" data-testid="shorts-progress"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDragged(null)} onKeyDown={keys}
      className="group relative flex h-5 w-full cursor-pointer touch-none items-center outline-none">
      <span aria-hidden className={cn('relative w-full rounded-full bg-white/30',
        plain ? 'h-1 group-focus-visible:ring-2 group-focus-visible:ring-white/70' : 'h-[3px]')}>
        <span className="absolute inset-y-0 left-0 rounded-full bg-white" style={{ width: `${share * 100}%` }} />
        {!plain && (
          <span data-qb="progress-dot" className="absolute top-1/2 size-[13px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow group-focus-visible:ring-2 group-focus-visible:ring-white/70"
            style={{ left: `${share * 100}%` }} />
        )}
      </span>
    </div>
  )
}
