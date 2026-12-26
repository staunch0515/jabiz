import { cn } from '@jabiz/ui'
import { useEffect, useRef, useState } from 'react'
import { INLINE_VIDEO_ATTRIBUTES, videoKind, videoPoster } from '../video'
import { LazyImage } from './LazyImage'

/**
 * What a video's place shows until its player has its first frame (2026-11-28): the video's own picture, so that the
 * player fading in over it (the stage's `crossFade`) is the same picture moving, never a blank, a black or another
 * picture. YouTube: its picture of the video (`videoPoster`). A video file, the other sites and a YouTube picture that
 * does not load: the sponsor's cover (or the placeholder). Not a file's own first frame (2026-11-28, the requester): a
 * `<video>` that never plays is not painted reliably on an iPhone, and many of them on a page kept the playing one from
 * showing too (the video server allows no cross-origin reads, so a frame cannot become a picture in the browser).
 *
 * `frame` (Q127, the owner 2026-12-27): on the pages where nothing plays (the record, a Sponsor's page, the share
 * page) a video file without a cover shows a frame of its own (`FileFrame`): a Sponsor's videos are mostly files on
 * their own server, with no cover. Not on the home or in the video mode, where the stage's player plays (the reason
 * above stands there).
 */
export function VideoPoster({ player, cover, whole = false, className, frame = false }: {
  /** The player's address (`videoPlayer`'s). */
  player: string
  /** The sponsor's cover: only where the video has no picture of its own. */
  cover?: string | null
  /**
   * Q114 M12: the place is not the cover's shape (a vertical video's 9:16): the Sponsor's cover is shown whole on the
   * muted ground rather than cut (it often carries words or a product); the video's own picture still fills it.
   */
  whole?: boolean
  className?: string
  /** A video file without a cover shows a frame of its own (only on pages where no player plays). */
  frame?: boolean
}) {
  const poster = videoPoster(player)
  const [failed, setFailed] = useState(false)
  const place = cn('absolute inset-0 size-full object-cover', className)
  if (poster && !failed) {
    return <img src={poster} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className={place}
      data-testid="video-poster" onError={() => setFailed(true)} />
  }
  // 2026-11-30 (the requester): no illustration in its place; without a cover the place's own ground shows.
  if (cover) return <LazyImage fileId={cover} variant="w640" alt="" className={cn(place, whole && 'object-contain')} />
  return frame && videoKind(player) === 'file' ? <FileFrame player={player} className={place} /> : null
}

/** How far into the file the frame is taken: its very first is often black. */
export const FRAME_AT_SEC = 0.5
/** How near the window the place is before its file is asked for. */
const NEAR_MARGIN = '200px'

/**
 * A frame of a video file as its thumbnail: a muted `<video preload="metadata">` at `FRAME_AT_SEC`, which never
 * plays, has no controls and is nothing to assistive technology or the keyboard. It fills the place it is given (the
 * place's size is its parent's: nothing moves as it comes), is asked for only while the place is near the window (a
 * long list holds few of them at a time), and shows once it has a frame; until then, and when the file gives none or
 * fails, the place's own ground shows, as before.
 */
function FileFrame({ player, className }: { player: string; className: string }) {
  const place = useRef<HTMLSpanElement>(null)
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined')
  const [shown, setShown] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const element = place.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      const inView = entries.some((entry) => entry.isIntersecting)
      setNear(inView)
      if (!inView) setShown(false)
    }, { rootMargin: NEAR_MARGIN })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return (
    <span ref={place} className="absolute inset-0 block" data-testid="video-frame-place">
      {near && !failed && (
        <video
          {...INLINE_VIDEO_ATTRIBUTES}
          src={`${player}#t=${FRAME_AT_SEC}`}
          muted
          playsInline
          preload="metadata"
          controls={false}
          disablePictureInPicture
          tabIndex={-1}
          aria-hidden
          className={cn(className, 'pointer-events-none transition-opacity duration-200', shown ? 'opacity-100' : 'opacity-0')}
          data-testid="video-frame"
          onLoadedData={() => setShown(true)}
          onError={() => setFailed(true)}
        />
      )}
    </span>
  )
}
