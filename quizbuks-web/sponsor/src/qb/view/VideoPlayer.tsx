import { useRef } from 'react'
import { autoplaying, INLINE_VIDEO_ATTRIBUTES, PAGE_ALLOW, PAGE_SANDBOX, trackable, videoKind } from '../video'
import { videoError } from '../videoFailures'
import { noteVideoElement } from '../videoShape'
import { FullscreenButton } from './FullscreenButton'

/**
 * An upright video's box outside the full-screen video mode (2026-12-24, the home's rule of Q113 §9.3 for every page):
 * 9:16, at most 287 px across, at the left.
 */
export const VERTICAL_BOX = 'bg-muted aspect-[9/16] w-full max-w-[287px] overflow-hidden rounded-md'

/**
 * A video's own player in the page (Q19): YouTube's no-cookie player or Vimeo's, loaded when it comes near the
 * screen. It plays when the viewer presses its play button, or at once and muted when `autoplay` (Q63: the home's card
 * in the middle of the screen, the start page). The frame is sandboxed to what the players need; it cannot navigate
 * the App. Its address is one of the players of `qb/video.ts`, never anything else. Q99b: every site's player starts
 * the same way (muted, where the site takes the parameters for it; `autoplaying`).
 *
 * F-S15: a video file plays in a `<video>` with the browser's controls (muted when it starts by itself); one that fails
 * is marked (`videoFailures`: not an aborted load, a network error only after a few tries), and the card or page shows its cover and link instead. A page of another site is framed
 * in a stricter sandbox: no pop-ups, no navigation, no forms, no referrer.
 *
 * F-S16: a full-screen key at the player's bottom right (`FullscreenButton`) for every player that has none of its
 * own: a video file, a page of another site and the sites other than YouTube and Vimeo, whose players bring theirs.
 * Not in the vertical video mode (`fullscreenKey={false}`): board ⑤d draws another site's player there with no key over it.
 */
export function VideoPlayer({ player, title, autoplay = false, className, fullscreenKey = true, vertical = false }: {
  player: string; title: string; autoplay?: boolean; className?: string; fullscreenKey?: boolean
  /**
   * 2026-12-24: the video is upright (`videoShape`'s `isVertical`): the default box is the home's for it, 9:16 at most
   * 287 px across, at the left. Not used with `className` (the place gives the box).
   */
  vertical?: boolean }) {
  const kind = videoKind(player)
  const box = className ?? (vertical ? VERTICAL_BOX : 'bg-muted aspect-video w-full overflow-hidden rounded-md')
  // The element that goes full screen: all of the player and its key, black behind a letterboxed video.
  const inner = useRef<HTMLDivElement>(null)
  const media = useRef<HTMLVideoElement>(null)
  const own = kind === 'site' && trackable(player)
  const frame = 'relative size-full [&:fullscreen]:bg-black'
  if (kind === 'file') {
    return (
      <div className={box} data-testid="video-player" data-kind="file" data-autoplay={autoplay || undefined}>
        <div ref={inner} className={frame}>
          <video ref={media} {...INLINE_VIDEO_ATTRIBUTES} src={player} title={title} aria-label={title}
            className="size-full bg-black object-contain" controls controlsList="nofullscreen" playsInline
            preload="metadata" autoPlay={autoplay} muted={autoplay} onError={(event) => videoError(event.currentTarget, player)}
            onLoadedMetadata={(event) => noteVideoElement(event.currentTarget, player)} />
          {/* Above the browser's own control bar, whose full-screen key `controlsList` takes away where it can. */}
          {fullscreenKey && <FullscreenButton target={inner} video={media} className="bottom-[4.25rem]" />}
        </div>
      </div>
    )
  }
  const page = kind === 'page'
  return (
    <div className={box} data-testid="video-player" data-kind={kind ?? undefined}
      data-autoplay={autoplay || undefined}>
      <div ref={inner} className={frame}>
      <iframe
        src={autoplay && !page ? autoplaying(player) : player}
        title={title}
        loading={autoplay ? undefined : 'lazy'}
        className="size-full border-0"
        allow={page ? PAGE_ALLOW : autoplay ? 'autoplay; encrypted-media; picture-in-picture; fullscreen'
          : 'encrypted-media; picture-in-picture; fullscreen'}
        allowFullScreen
        // YouTube's player refuses to play without the page's origin as the referrer; another site gets none.
        referrerPolicy={page ? 'no-referrer' : 'strict-origin-when-cross-origin'}
        sandbox={page ? PAGE_SANDBOX
          : 'allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox'}
      />
      {!own && fullscreenKey && <FullscreenButton target={inner} />}
      </div>
    </div>
  )
}
