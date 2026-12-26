import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../qb/view/messages'
import { resetVideoFailures, VIDEO_RETRY_DELAYS_MS, videoFailed } from '../qb/videoFailures'
import { askCaptions, chosenCaptions, chosenRate, cornerOf, coverBox, forgetChoices, openWithSound, restartIfEnded, seek, setCaptions, setRate, soundOff, soundOn,
  UNASKED_SOUND_MS, useStage, useStageTime, VERTICAL_ASPECT, VideoSlot, VideoStage } from './stage'

const FILE = 'https://cdn.example.com/first-frame.mp4'
const YOUTUBE = 'https://www.youtube-nocookie.com/embed/firstFrame01'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/** A card's video slot, with the one stage laid over it (as the app has them); `cover` as a card's has one. */
function Card({ player, cover = false, playing = true }: { player: string; cover?: boolean; playing?: boolean }) {
  return (
    <>
      {playing && <VideoSlot id={`card:${player}`} player={player} title="Clip" mode="card"
        cover={cover ? <span data-testid="stage-cover">Cover</span> : undefined} />}
      <VideoStage />
    </>
  )
}

/** The player's and the cover's opacity (they cross-fade). */
function faded(): [string, string] {
  return [screen.getByTestId('video-stage-content').style.opacity, screen.getByTestId('video-stage-cover').style.opacity]
}
const HIDDEN: [string, string] = ['0', '1']
const SHOWN: [string, string] = ['1', '0']

describe('the stage shows a player only once it has its first frame', () => {
  it('fades a video file in over its cover, and the cover out, once its first frame is ready', async () => {
    render(<Card player={FILE} cover />)
    const stage = await screen.findByTestId('video-stage')
    const video = screen.getByTestId('video-stage-file')
    const content = screen.getByTestId('video-stage-content')
    // Until the frame is there the cover fills the place; the player lies over it, transparent.
    expect(stage).toHaveStyle({ overflow: 'hidden' })
    expect(screen.getByTestId('video-stage-cover')).toContainElement(screen.getByTestId('stage-cover'))
    expect(content).toContainElement(video)
    expect(faded()).toEqual(HIDDEN)
    expect(video).not.toHaveClass('bg-black')
    fireEvent(video, new Event('loadeddata'))
    expect(content.style.transition).not.toContain('250ms')
    // They cross-fade at once (a file's frame is painted when it says so); nothing black lies behind the picture.
    expect(faded()).toEqual(SHOWN)
    expect(screen.getByTestId('video-stage-cover')).toBeInTheDocument()
  })

  it('fades a YouTube player in over its cover once it plays, a beat later (its frame is painted after)', async () => {
    render(<Card player={YOUTUBE} cover />)
    const frame = await screen.findByTitle('Clip') as HTMLIFrameElement
    const content = screen.getByTestId('video-stage-content')
    expect(faded()).toEqual(HIDDEN)
    fireEvent(window, new MessageEvent('message', { source: frame.contentWindow,
      data: JSON.stringify({ event: 'infoDelivery', info: { playerState: 1 } }) }))
    expect(faded()).toEqual(SHOWN)
    expect(content.style.transition).toContain('250ms')
  })

  it('fades the player back to its cover when its card stops playing, and releases the player only after', async () => {
    const { rerender } = render(<Card player={FILE} cover />)
    fireEvent(await screen.findByTestId('video-stage-file'), new Event('loadeddata'))
    expect(faded()).toEqual(SHOWN)
    rerender(<Card player={FILE} cover playing={false} />)
    // The cover stays in place (its copy in the stage, already painted) while the player fades out.
    expect(screen.getByTestId('video-stage-cover')).toContainElement(screen.getByTestId('stage-cover'))
    expect(screen.getByTestId('video-stage')).toBeInTheDocument()
    expect(faded()).toEqual(HIDDEN)
    await waitFor(() => expect(screen.queryByTestId('video-stage')).toBeNull())
  })

  it('shows a player on a place without a cover at once (the start page), with nothing cut off it', async () => {
    render(<Card player={FILE} />)
    await screen.findByTestId('video-stage-file')
    expect(screen.getByTestId('video-stage-content').style.opacity).toBe('')
    expect(screen.queryByTestId('video-stage-cover')).toBeNull()
  })
})

describe('a vertical video fills the vertical mode\'s screen (F-S10)', () => {
  it('places a player of a shape over all of a place, centred, cut at the edges (object-fit: cover)', () => {
    // A phone's screen, narrower than 9:16: as high as the screen, cut at the sides.
    expect(coverBox(390, 844, VERTICAL_ASPECT)).toEqual({ width: 474.75, height: 844, left: -42.375, top: 0 })
    // The wide layout's column, of the video's own shape: nothing cut.
    expect(coverBox(450, 800, VERTICAL_ASPECT)).toEqual({ width: 450, height: 800, left: 0, top: 0 })
    // Wider than 9:16 (a tablet): as wide as the place, cut at the top and the bottom.
    expect(coverBox(900, 1000, VERTICAL_ASPECT)).toEqual({ width: 900, height: 1600, left: 0, top: -300 })
    // No place yet: nothing.
    expect(coverBox(0, 0, VERTICAL_ASPECT)).toEqual({ width: 0, height: 0, left: 0, top: 0 })
  })

  function Short({ player, vertical = true }: { player: string; vertical?: boolean }) {
    return (
      <>
        <VideoSlot id={`short:${player}`} player={player} title="Short" mode="short" fit={vertical ? 'cover' : undefined} />
        <VideoStage />
      </>
    )
  }
  const place = (width: number, height: number) => vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue({ top: 0, left: 0, right: width, bottom: height, width, height, x: 0, y: 0,
      toJSON: () => ({}) } as DOMRect)

  it('gives a frame\'s player the vertical shape over all of a phone\'s screen, under the screens\' overlays', async () => {
    place(390, 844)
    render(<Short player="https://www.youtube-nocookie.com/embed/coverFrame1" />)
    const frame = await screen.findByTitle('Short') as HTMLIFrameElement
    await waitFor(() => expect(frame.style.height).toBe('844px'))
    expect(frame.style.width).toBe('474.75px')
    expect(frame.style.left).toBe('-42.375px')
    const stage = screen.getByTestId('video-stage')
    expect(stage).toHaveAttribute('data-fit', 'cover')
    expect(stage).toHaveStyle({ overflow: 'hidden', zIndex: '45' })
  })

  it('fills the screen with a video file (cover), a landscape one letterboxed as before', async () => {
    const { unmount } = render(<Short player="https://cdn.example.com/tall-cover.mp4" />)
    expect(await screen.findByTestId('video-stage-file')).toHaveClass('object-cover')
    unmount()
    render(<Short player="https://cdn.example.com/wide-contain.mp4" vertical={false} />)
    expect(await screen.findByTestId('video-stage-file')).toHaveClass('object-contain')
  })
})

describe('a short plays on when the browser refuses the sound asked for without a tap (F-S10)', () => {
  function Sound() {
    const stage = useStage()
    return <span data-testid="sound">{String(stage.soundOn || stage.soundAsked)}</span>
  }
  function Short({ player }: { player: string }) {
    return (
      <>
        <VideoSlot id={`short:${player}`} player={player} title="Short" mode="short" fit="cover" />
        <VideoStage />
        <Sound />
      </>
    )
  }

  it('starts a video file muted again when its play with the sound is refused', async () => {
    const player = 'https://cdn.example.com/refused-sound.mp4'
    let refuse = true
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
      return refuse && !this.muted ? Promise.reject(new DOMException('No tap', 'NotAllowedError')) : Promise.resolve()
    })
    // The sound asked for by the tap on the screen before (the new player takes it as it comes).
    openWithSound(player)
    render(<Short player={player} />)
    const video = await screen.findByTestId('video-stage-file') as HTMLVideoElement
    await waitFor(() => expect(video.muted).toBe(true))
    expect(play.mock.calls.length).toBeGreaterThanOrEqual(2)
    // The sound button shows again; the viewer's own tap then turns it on.
    expect(screen.getByTestId('sound')).toHaveTextContent('false')
    refuse = false
    soundOn()
    expect(video.muted).toBe(false)
  })

  it('plays a YouTube short on, muted, when it paused as the sound came without a tap; a later pause is the viewer\'s', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(9_000_000)
    const player = 'https://www.youtube-nocookie.com/embed/refusedSnd1'
    openWithSound(player)
    render(<Short player={player} />)
    const frame = await screen.findByTitle('Short') as HTMLIFrameElement
    const posted: string[] = []
    vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation((message: unknown) => {
      posted.push(JSON.parse(String(message)).func ?? '')
    })
    const hear = (data: unknown) => fireEvent(window, new MessageEvent('message', { source: frame.contentWindow,
      data: JSON.stringify(data) }))
    hear({ event: 'onReady' })
    expect(posted).toContain('unMute')
    // The browser refused: the player paused on its controls. It plays on, muted.
    posted.length = 0
    hear({ event: 'onStateChange', info: 2 })
    expect(posted).toEqual(['mute', 'playVideo'])
    expect(screen.getByTestId('sound')).toHaveTextContent('false')
    // The viewer's tap turns the sound on; a pause long after is the viewer's own and is left alone.
    soundOn()
    hear({ event: 'onStateChange', info: 1 })
    now.mockReturnValue(9_000_000 + UNASKED_SOUND_MS + 1)
    posted.length = 0
    hear({ event: 'onStateChange', info: 2 })
    expect(posted).toEqual([])
  })
})

describe('the vertical mode keeps the sound from video to video (2026-11-28)', () => {
  function Short({ player }: { player: string }) {
    const stage = useStage()
    return (
      <>
        <VideoSlot id={`short:${player}`} player={player} title="Short" mode="short" fit="cover" />
        <VideoStage />
        <span data-testid="sound">{String(stage.soundOn)}</span>
      </>
    )
  }

  it('gives the next file to the same <video>, whose sound the viewer\'s tap turned on, so it plays with the sound', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const first = 'https://cdn.example.com/kept-one.mp4'
    const second = 'https://cdn.example.com/kept-two.mp4'
    const { rerender } = render(<Short player={first} />)
    const video = await screen.findByTestId('video-stage-file') as HTMLVideoElement
    expect(video.muted).toBe(true)
    // The viewer's tap turns the sound on (the browser grants it to this element).
    soundOn()
    fireEvent(video, new Event('volumechange'))
    expect(video.muted).toBe(false)
    expect(screen.getByTestId('sound')).toHaveTextContent('true')
    // A swipe: the next screen's player takes the sound (as the viewer's `go` asks for it).
    openWithSound(second)
    rerender(<Short player={second} />)
    await waitFor(() => expect(screen.getByTestId('video-stage-file')).toHaveAttribute('src', second))
    expect(screen.getByTestId('video-stage-file')).toBe(video)
    expect(video.muted).toBe(false)
    expect(screen.getByTestId('sound')).toHaveTextContent('true')
  })

  it('starts the next file muted when its sound was not asked for (a home card after the sound was on)', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const first = 'https://cdn.example.com/card-one.mp4'
    const second = 'https://cdn.example.com/card-two.mp4'
    const { rerender } = render(<Card player={first} />)
    const video = await screen.findByTestId('video-stage-file') as HTMLVideoElement
    soundOn()
    expect(video.muted).toBe(false)
    rerender(<Card player={second} />)
    await waitFor(() => expect(screen.getByTestId('video-stage-file')).toHaveAttribute('src', second))
    expect(video.muted).toBe(true)
  })
})

describe('the stage has the corners of its place (2026-11-28)', () => {
  it('rounds the player as a home card\'s frame is rounded, within its border; a square place stays square', async () => {
    render(
      <>
        <span data-testid="frame" style={{ borderTopLeftRadius: '16px', borderTopWidth: '1px', borderTopStyle: 'solid' }}>
          <VideoSlot id="card:corners" player="https://cdn.example.com/corners.mp4" title="Clip" mode="card"
            className="absolute inset-0" />
        </span>
        <VideoStage />
      </>,
    )
    await waitFor(() => expect(screen.getByTestId('video-stage').style.borderRadius).toBe('15px'))
    const square = document.createElement('div')
    document.body.append(square)
    expect(cornerOf(square)).toBe(0)
    square.remove()
  })
})

describe('the video mode\'s controls drive the stage\'s player (Q120d)', () => {
  const VIMEO = 'https://player.vimeo.com/video/120120120'
  function Short({ player }: { player: string }) {
    const time = useStageTime()
    return (
      <>
        <VideoSlot id={`short:${player}`} player={player} title="Short" mode="short" fit="cover" />
        <VideoStage />
        <span data-testid="time">{`${time.currentTime}/${time.duration}/${time.rate}/${time.rateRefused}/${time.captionsRefused}/${time.endedCount}`}</span>
      </>
    )
  }
  afterEach(() => forgetChoices())

  async function youtube(player: string) {
    const frame = await screen.findByTitle('Short') as HTMLIFrameElement
    const posted: { func?: string; args?: unknown[] }[] = []
    vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation((message: unknown) => {
      posted.push(JSON.parse(String(message)))
    })
    const hear = (data: unknown) => fireEvent(window, new MessageEvent('message', { source: frame.contentWindow,
      data: JSON.stringify(data) }))
    return { posted, hear, player }
  }

  it('reads a YouTube player\'s time, length and speed, and counts its ends', async () => {
    const player = 'https://www.youtube-nocookie.com/embed/timeTime001'
    render(<Short player={player} />)
    const { hear } = await youtube(player)
    const ends = () => Number(screen.getByTestId('time').textContent!.split('/').at(-1))
    hear({ event: 'infoDelivery', info: { currentTime: 12.5, duration: 75, playbackRate: 1.5 } })
    expect(screen.getByTestId('time').textContent).toMatch(/^12\.5\/75\/1\.5\/false\/false\/\d+$/)
    const before = ends()
    hear({ event: 'onStateChange', info: 0 })
    expect(ends()).toBe(before + 1)
  })

  it('seeks, sets the speed and the captions by YouTube\'s commands, and keeps the speed for the next short', async () => {
    const player = 'https://www.youtube-nocookie.com/embed/commands001'
    const { rerender } = render(<Short player={player} />)
    const { posted, hear } = await youtube(player)
    hear({ event: 'infoDelivery', info: { duration: 60 } })
    seek(90)
    expect(posted.at(-1)).toMatchObject({ func: 'seekTo', args: [60, true] })
    setRate(1.25)
    expect(posted.at(-1)).toMatchObject({ func: 'setPlaybackRate', args: [1.25] })
    expect(chosenRate()).toBe(1.25)
    setCaptions(true)
    expect(posted.at(-1)).toMatchObject({ func: 'loadModule', args: ['captions'] })
    expect(chosenCaptions()).toBe(true)
    soundOff()
    expect(posted.at(-1)).toMatchObject({ func: 'mute' })
    // The next short takes the speed and the captions chosen once its player plays.
    const next = 'https://www.youtube-nocookie.com/embed/commands002'
    rerender(<Short player={next} />)
    const second = await youtube(next)
    second.hear({ event: 'infoDelivery', info: { playerState: 1 } })
    expect(second.posted.map((m) => m.func)).toEqual(expect.arrayContaining(['setPlaybackRate', 'loadModule']))
  })

  it('goes on with a short left for another from where it was when it comes back', async () => {
    const first = 'https://www.youtube-nocookie.com/embed/resumeAt001'
    const other = 'https://www.youtube-nocookie.com/embed/resumeAt002'
    const { rerender } = render(<Short player={first} />)
    const a = await youtube(first)
    a.hear({ event: 'infoDelivery', info: { currentTime: 33, duration: 80 } })
    rerender(<Short player={other} />)
    await youtube(other)
    rerender(<Short player={first} />)
    const back = await youtube(first)
    back.hear({ event: 'infoDelivery', info: { playerState: 1 } })
    expect(back.posted).toContainEqual(expect.objectContaining({ func: 'seekTo', args: [33, true] }))
  })

  it('says when Vimeo refuses a speed or has no captions, and goes back to 1x', async () => {
    render(<Short player={VIMEO} />)
    const frame = await screen.findByTitle('Short') as HTMLIFrameElement
    const posted: Record<string, unknown>[] = []
    vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation((message: unknown) => {
      posted.push(typeof message === 'string' ? JSON.parse(message) : message as Record<string, unknown>)
    })
    const hear = (data: unknown) => fireEvent(window, new MessageEvent('message', { source: frame.contentWindow,
      data: JSON.stringify(data) }))
    setRate(2)
    expect(posted.at(-1)).toMatchObject({ method: 'setPlaybackRate', value: 2 })
    hear({ event: 'error', data: { method: 'setPlaybackRate', name: 'Error' } })
    expect(chosenRate()).toBe(1)
    expect(screen.getByTestId('time').textContent).toContain('/1/true/')
    setCaptions(true, 'ja-JP')
    expect(posted.at(-1)).toMatchObject({ method: 'getTextTracks' })
    hear({ method: 'getTextTracks', value: [{ language: 'en' }, { language: 'ja' }] })
    expect(posted.at(-1)).toMatchObject({ method: 'enableTextTrack', value: { language: 'ja' } })
    hear({ method: 'getTextTracks', value: [] })
    expect(screen.getByTestId('time').textContent).toMatch(/\/true\/\d+$/)
  })

  it('asks Vimeo whether it has captions at all, without turning them on (board ⑤e)', async () => {
    render(<Short player={VIMEO} />)
    const frame = await screen.findByTitle('Short') as HTMLIFrameElement
    const posted: Record<string, unknown>[] = []
    vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation((message: unknown) => {
      posted.push(typeof message === 'string' ? JSON.parse(message) : message as Record<string, unknown>)
    })
    const hear = (data: unknown) => fireEvent(window, new MessageEvent('message', { source: frame.contentWindow,
      data: JSON.stringify(data) }))
    askCaptions()
    expect(posted.at(-1)).toMatchObject({ method: 'getTextTracks' })
    // Some: nothing turned on (captions were not chosen).
    hear({ method: 'getTextTracks', value: [{ language: 'en' }] })
    expect(posted.some((message) => message.method === 'enableTextTrack')).toBe(false)
    // None: said as refused.
    hear({ method: 'getTextTracks', value: [] })
    expect(screen.getByTestId('time').textContent).toMatch(/\/true\/\d+$/)
    expect(chosenCaptions()).toBe(false)
  })

  it('has no captions for a video file, and sets its speed and time on the element', async () => {
    render(<Short player={FILE} />)
    const video = await screen.findByTestId('video-stage-file') as HTMLVideoElement
    const ends = () => Number(screen.getByTestId('time').textContent!.split('/').at(-1))
    expect(screen.getByTestId('time').textContent).toMatch(/\/true\/\d+$/)
    const before = ends()
    setRate(0.5)
    expect(video.playbackRate).toBe(0.5)
    seek(4)
    expect(video.currentTime).toBe(4)
    fireEvent(video, new Event('ended'))
    expect(ends()).toBe(before + 1)
  })
})

describe('the video mode opened on a video that ended on the home plays it again (Q127, 2026-12-27)', () => {
  it('starts an ended video from the start, and leaves one not at its end where it is', async () => {
    render(<Card player={FILE} />)
    const video = await screen.findByTestId('video-stage-file') as HTMLVideoElement
    const play = vi.spyOn(video, 'play').mockResolvedValue(undefined)
    fireEvent(video, new Event('play'))
    video.currentTime = 6
    // Not at its end: it plays on from where it is.
    expect(restartIfEnded(FILE)).toBe(false)
    expect(video.currentTime).toBe(6)
    fireEvent(video, new Event('ended'))
    // Another video's mode says nothing of this one.
    expect(restartIfEnded('https://cdn.example.com/other.mp4')).toBe(false)
    expect(restartIfEnded(FILE)).toBe(true)
    expect(video.currentTime).toBe(0)
    expect(play).toHaveBeenCalled()
    // Once: it is playing again, not at its end.
    expect(restartIfEnded(FILE)).toBe(false)
  })

  it('does not start again a video the viewer already played again', async () => {
    render(<Card player={FILE} />)
    const video = await screen.findByTestId('video-stage-file') as HTMLVideoElement
    fireEvent(video, new Event('ended'))
    fireEvent(video, new Event('play'))
    expect(restartIfEnded(FILE)).toBe(false)
  })
})

describe('the start page\'s controls over a video file (P11b, boards ㊹b ㊹e)', () => {
  /** The start page's slot, with the card's length. */
  function Page({ player, durationSec }: { player: string; durationSec: number | null }) {
    return (
      <>
        <VideoSlot id={`page:${player}`} player={player} title="Clip" mode="page" durationSec={durationSec} />
        <VideoStage />
      </>
    )
  }

  it('playing: the sound key at the top right, and the progress with "0:32 / 1:35" at the bottom (㊹e)', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const player = 'https://cdn.example.com/page-playing.mp4'
    render(<Page player={player} durationSec={95} />)
    const video = await screen.findByTestId('video-stage-file') as HTMLVideoElement
    const mute = screen.getByTestId('video-page-mute')
    expect(mute).toHaveClass('top-2', 'right-2.5', 'size-[34px]', 'rounded-full', 'bg-black/55')
    expect(mute).toHaveAttribute('aria-pressed', 'true')
    expect(mute.querySelector('svg.lucide-volume-x')).not.toBeNull()
    expect(screen.getByTestId('video-page-time')).toHaveTextContent('0:00 / 1:35')
    video.currentTime = 32
    fireEvent(video, new Event('timeupdate'))
    expect(screen.getByTestId('video-page-time')).toHaveTextContent('0:32 / 1:35')
    expect(screen.queryByTestId('video-page-paused')).toBeNull()
    expect(screen.queryByTestId('video-page-length')).toBeNull()
    fireEvent.click(mute)
    expect(video.muted).toBe(false)
    // The player says the sound is on (as a browser's `<video>` does).
    fireEvent(video, new Event('volumechange'))
    expect(screen.getByTestId('video-page-mute')).toHaveAttribute('aria-pressed', 'false')
  })

  it('paused: the round play mark in the middle and the length at the bottom left (㊹b)', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
    const player = 'https://cdn.example.com/page-paused.mp4'
    render(<Page player={player} durationSec={130} />)
    await screen.findByTestId('video-stage-file')
    fireEvent.click(screen.getByTestId('video-page-toggle'))
    expect(screen.getByTestId('video-page-paused').firstElementChild).toHaveClass('size-14', 'rounded-full', 'bg-black/55')
    expect(screen.getByTestId('video-page-length')).toHaveTextContent(/^2:10$/)
    expect(screen.getByTestId('video-page-length')).toHaveClass('left-2.5', 'bottom-2', 'bg-black/65')
    expect(screen.queryByTestId('video-page-mute')).toBeNull()
    expect(screen.queryByTestId('video-page-progress')).toBeNull()
    fireEvent.click(screen.getByTestId('video-page-toggle'))
    expect(screen.queryByTestId('video-page-paused')).toBeNull()
  })

  it('without the card\'s length takes the player\'s own, and shows no time until there is one', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const player = 'https://cdn.example.com/page-no-length.mp4'
    render(<Page player={player} durationSec={null} />)
    const video = await screen.findByTestId('video-stage-file') as HTMLVideoElement
    expect(screen.queryByTestId('video-page-progress')).toBeNull()
    Object.defineProperty(video, 'duration', { configurable: true, value: 48 })
    fireEvent(video, new Event('durationchange'))
    expect(screen.getByTestId('video-page-time')).toHaveTextContent('0:00 / 0:48')
  })
})

describe("the stage's <video> errors (F-S15: only the file's own failure falls back to the cover)", () => {
  const NEXT = 'https://cdn.example.com/next.mp4'
  /** The stage's `<video>` fires `error` with `code`, while it is on `address`. */
  const fail = (video: HTMLElement, code: number, address: string) => {
    Object.defineProperty(video, 'error', { value: { code }, configurable: true })
    Object.defineProperty(video, 'currentSrc', { value: address, configurable: true })
    fireEvent(video, new Event('error'))
  }

  afterEach(() => resetVideoFailures())

  it('marks a file the browser cannot play', async () => {
    render(<Card player={FILE} />)
    fail(await screen.findByTestId('video-stage-file'), 4, FILE)
    expect(videoFailed(FILE)).toBe(true)
  })

  it('ignores an aborted load', async () => {
    render(<Card player={FILE} />)
    fail(await screen.findByTestId('video-stage-file'), 1, FILE)
    expect(videoFailed(FILE)).toBe(false)
  })

  it('ignores an error of the file the reused element had before', async () => {
    const { rerender } = render(<Card player={FILE} />)
    const video = await screen.findByTestId('video-stage-file')
    rerender(<Card player={NEXT} />)
    expect(screen.getByTestId('video-stage-file')).toBe(video)
    // The error belongs to the first file, arriving after the stage moved on to the next.
    fail(video, 4, FILE)
    expect(videoFailed(NEXT)).toBe(false)
  })

  it('tries a network error again before marking the file', async () => {
    render(<Card player={FILE} />)
    const video = await screen.findByTestId('video-stage-file') as HTMLVideoElement
    const load = vi.spyOn(video, 'load').mockImplementation(() => undefined)
    vi.useFakeTimers()
    try {
      fail(video, 2, FILE)
      expect(videoFailed(FILE)).toBe(false)
      vi.advanceTimersByTime(VIDEO_RETRY_DELAYS_MS[0])
      expect(load).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe("the stage's <video> stays in the page in phone makers' browsers (F-S15)", () => {
  it('carries the inline attributes of X5, old WebKit and AirPlay', async () => {
    render(<Card player={FILE} />)
    const video = await screen.findByTestId('video-stage-file')
    expect(video).toHaveAttribute('playsinline')
    expect(video).toHaveAttribute('webkit-playsinline', 'true')
    expect(video).toHaveAttribute('x5-playsinline', 'true')
    expect(video).toHaveAttribute('x5-video-player-type', 'h5-page')
    expect(video).toHaveAttribute('x-webkit-airplay', 'allow')
  })
})
