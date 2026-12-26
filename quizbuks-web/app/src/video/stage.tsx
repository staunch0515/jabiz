import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties,
  type ReactNode } from 'react'
import { cn } from '@jabiz/ui'
import { Play, Volume2, VolumeX } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { INLINE_VIDEO_ATTRIBUTES, prefersStillVideo, VIMEO_PLAYER, videoKind } from '../qb/video'
import { videoError } from '../qb/videoFailures'
import { videoLength } from '../qb/view/FeedCard'
import { FullscreenButton, useFullscreen } from '../qb/view/FullscreenButton'
import { recordPlayback, UNKNOWN_AFTER_MS, type PlaybackEvent } from './playback'
import { noteVideoElement } from '../qb/videoShape'

/*
 * The one video player of the app (Q65, plan A): an iframe that never moves in the page, laid over the place
 * (`VideoSlot`) that shows it now: the home's card in the middle of the screen, then the start page it opens. A browser
 * plays sound only after a tap, and a new player on the next page would not have had one; moving the iframe in the
 * page would reload it. So the player stays, the slot changes, and the tap that opens the start page turns the sound on
 * through the player's own interface (YouTube's and Vimeo's postMessage commands). A tap on a card not playing (its
 * cover, its name) asks for the sound too: the start page's new player turns it on as soon as it is ready, where the
 * browser allows it after the tap (Android's Chrome); where it does not, the player waits on its own play button,
 * which plays with the sound (Q66).
 *
 * Q75: the players also say where they are (YouTube's `infoDelivery`, Vimeo's `timeupdate` and its play, pause and
 * ended events), which the stage hands to `playback.ts` for the publication shown — on the start page, or on a card
 * once its sound is on (D-Q75-3). A playing player not heard from within a wait is given up on (D-Q75-6).
 */

/**
 * Where the player shows: a home's card, the start page, or (F-S10) a screen of the full-screen vertical mode, which
 * lies over the home: the player is laid above it, and its watching counts as the start page's does (Q75, B of the
 * 2026-11-06 review).
 */
type Mode = 'card' | 'page' | 'short'

interface Slot {
  key: string
  player: string
  title: string
  mode: Mode
  element: HTMLElement
  /** Q75: the publication whose video this is, for its playback record. */
  publicationId: string | null
  /** The card's tap: the start page, the sound on. */
  onOpen?: () => void
  /** The cover the player fades in over (`VideoStage`, `crossFade`). */
  cover?: ReactNode
  /**
   * F-S10: a vertical video fills its place (`coverBox` for a frame), cut at the edges, never letterboxed. `fill`: a
   * home card's landscape box: a file fills it too (a frame letterboxes within itself, the box being its shape), so no
   * band of the card's cover under it shows beside the video (2026-11-28).
   */
  fit?: 'cover' | 'fill'
  /** P11b (boards ㊹b ㊹e): the video's length as the card keeps it (`videoDurationSec`), for the start page's controls. */
  durationSec?: number | null
}

interface StageState {
  slot: Slot | null
  /** The player shown: kept a moment after its slot goes, for the next page's slot to take it over. */
  player: string | null
  /** Whether the viewer asked for the sound, and whether the player said it is on. */
  soundAsked: boolean
  soundOn: boolean
  /** Whether the player shown has its first frame: until it has, the stage is transparent (see `framedNow`). */
  framed: boolean
  /**
   * A card that stopped playing: its cover is kept on the stage while the player fades back to it, so the cover
   * is already painted when the card's own picture takes over (the player is released once the fade is done).
   */
  returning: { cover: ReactNode } | null
  /** F-S10: the viewer paused the short with a tap on it (the vertical mode's own tap, `togglePlay`). */
  pausedByViewer: boolean
}

let state: StageState = { slot: null, player: null, soundAsked: false, soundOn: false, framed: false, returning: null,
  pausedByViewer: false }
const listeners = new Set<() => void>()
let frame: HTMLIFrameElement | null = null
/** F-S15: the stage's `<video>` while the player is a video file. */
let media: HTMLVideoElement | null = null
/** Q120d: the stage's own box (full screen across). */
let stageBox: HTMLDivElement | null = null
let release: ReturnType<typeof setTimeout> | null = null
/** Until when a card's tap hands the player to the start page it opens (which may first load its data). */
let handoffUntil = 0
const HANDOFF_MS = 10_000
/** A player asked for with its sound by a tap on a card not playing, until when (Q66). */
let wanted: { player: string; until: number } | null = null
/** Q75: whether the loaded player reported anything of its playback yet, and whether it says it is playing. */
let heard = false
let playerPlaying = false
let unknownTimer: ReturnType<typeof setTimeout> | null = null
/** A player that says nothing of its first frame within this wait is shown anyway (its own error page, say). */
const FRAME_WAIT_MS = 8_000
let frameTimer: ReturnType<typeof setTimeout> | null = null
/**
 * F-S10: until when a short's player has had its sound asked for without the viewer's tap (a new player taking the
 * sound of the one before, after a swipe, or a tap the browser no longer counts): a browser that refuses the sound
 * then pauses the video (iOS's Safari, a file unmuted), leaving it on its paused controls. A short plays on instead,
 * muted (`playMuted`), and offers the sound button again.
 */
let unaskedSoundUntil = 0
let unaskedSoundTimer: ReturnType<typeof setTimeout> | null = null
/** How long a short's player has to show it took the sound asked for without a tap (it plays, or it is given up). */
export const UNASKED_SOUND_MS = 3_000
/** YouTube's last state of the player (`onStateChange`): 1 playing, 3 buffering. */
let youtubePlayerState: number | null = null

/**
 * Q120d (boards ⑤ ⑤c): where the stage's player is, how long it is and at what speed it plays, for the video mode's
 * progress bar, remaining time and speed; apart from `StageState` so that the half-second time does not re-render
 * everything that reads the stage. Only the players the stage speaks to (YouTube, Vimeo, a file) say any of it.
 */
export interface StageTime {
  /** The player whose time this is (null: none). */
  player: string | null
  currentTime: number
  /** Seconds; null until the player said. */
  duration: number | null
  /** The speed the player says it plays at. */
  rate: number
  /** Vimeo refused a speed (a free account's video plays at 1x only). */
  rateRefused: boolean
  /** Vimeo said the video has no captions (no text track), or the player is a file (no captions at all). */
  captionsRefused: boolean
  /** Counts the ends the player reported: the video mode's "next when it ends" watches it. */
  endedCount: number
}

let time: StageTime = { player: null, currentTime: 0, duration: null, rate: 1, rateRefused: false,
  captionsRefused: false, endedCount: 0 }
const timeListeners = new Set<() => void>()

function setTime(next: Partial<StageTime>) {
  time = { ...time, ...next }
  timeListeners.forEach((listener) => listener())
}

/** The stage player's time (`StageTime`), re-rendering as it changes. */
export function useStageTime(): StageTime {
  return useSyncExternalStore((listener) => {
    timeListeners.add(listener)
    return () => { timeListeners.delete(listener) }
  }, () => time, () => time)
}

/**
 * Q120d: what the viewer chose in the video mode (speed, captions), kept while the app is open (the main session
 * 2026-12-03: not on the device) and given to each new player of the mode as it comes.
 */
const choice = { rate: 1, captions: false }

/** Q120d (⑤c "who plays"): where a short was left, by player: coming back to it goes on from there. */
const leftAt = new Map<string, number>()
/** Where a short is taken back to, once its new player has its first frame. */
let resumeAt: number | null = null
/** The UI language captions are asked for in first (Vimeo's text tracks are by language). */
let captionLanguage = 'en'

/**
 * The player's first frame is there: the stage shows it. Until then the stage is transparent, so what lies under its
 * place (a card's cover) stays in view, rather than the player's black before its first frame. A player's own sound
 * and counting do not wait for it.
 */
function framedNow() {
  if (frameTimer) {
    clearTimeout(frameTimer)
    frameTimer = null
  }
  if (state.player && !state.framed) {
    set({ framed: true })
    if (state.slot?.mode === 'short') applyChoices()
  }
}

/** Q120d: a short's new player takes the speed and captions chosen, and goes on from where it was left. */
function applyChoices() {
  if (choice.rate !== 1) setRate(choice.rate)
  if (choice.captions) setCaptions(true)
  if (resumeAt !== null) {
    seek(resumeAt)
    resumeAt = null
  }
}

/** How long a switch between a cover and its player takes (one fades out while the other fades in). */
export const SWITCH_MS = 450

/**
 * A frame's player (YouTube, Vimeo) says it plays a moment before its first frame is painted, black until then; its
 * fade in starts after this beat, so the black is never what fades in. A file's `<video>` has its frame when it says so.
 */
export const FRAME_PAINT_MS = 250

/**
 * The cover and its player cross-fade: the cover fades out while the player fades in over it (and back again), so
 * neither ever shows an empty or black place between them. Faded by `opacity`, so nothing reloads; a viewer who asked
 * for less motion sees it at once. `settle` holds a fade in back by `FRAME_PAINT_MS` (a frame's player).
 */
export function crossFade(playerShown: boolean, settle: boolean): { player: CSSProperties; cover: CSSProperties } {
  const still = prefersStillVideo()
  const delay = playerShown && settle ? FRAME_PAINT_MS : 0
  const transition = still ? undefined : `opacity ${SWITCH_MS}ms ease-in-out ${delay}ms`
  return { player: { opacity: playerShown ? 1 : 0, transition }, cover: { opacity: playerShown ? 0 : 1, transition } }
}

/** A new player is loaded: its first frame is awaited (see `framedNow`), for a while at most. */
function awaitFrame() {
  if (frameTimer) clearTimeout(frameTimer)
  frameTimer = setTimeout(() => {
    frameTimer = null
    framedNow()
  }, FRAME_WAIT_MS)
}

/**
 * Q75 (D-Q75-3): the playback counts on the start page and (F-S10) in the vertical mode, or on a card once its sound
 * is on.
 */
function counting(): boolean {
  return !!state.slot && (state.slot.mode !== 'card' || state.soundOn)
}

/** Hands a playback event to the shown publication's record, while it counts. */
function report(event: PlaybackEvent) {
  const publicationId = state.slot?.publicationId
  if (publicationId && counting()) recordPlayback(publicationId, event)
}

/** A fact about the video rather than the watching (its duration): kept whether or not it counts now. */
function always(event: PlaybackEvent) {
  const publicationId = state.slot?.publicationId
  if (publicationId) recordPlayback(publicationId, event)
}

/**
 * Counting starts (the start page's slot, the sound turned on): the anchor is dropped, and a player not heard from
 * within the wait is given up on (D-Q75-6) — once per loaded player.
 */
function startCounting() {
  if (unknownTimer) clearTimeout(unknownTimer)
  unknownTimer = null
  const publicationId = state.slot?.publicationId
  if (!publicationId || !counting()) return
  recordPlayback(publicationId, { type: 'suspend' })
  if (heard) return
  unknownTimer = setTimeout(() => {
    unknownTimer = null
    if (!heard && state.slot?.publicationId === publicationId && counting()) {
      recordPlayback(publicationId, { type: 'unknown' })
    }
  }, UNKNOWN_AFTER_MS)
}

function set(next: Partial<StageState>) {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The player's address with what the stage needs: started muted, inline, its interface on. */
export function stagedPlayer(player: string, origin: string = window.location.origin): string {
  return player.startsWith(VIMEO_PLAYER)
    ? `${player}?autoplay=1&muted=1&playsinline=1&api=1`
    : `${player}?autoplay=1&mute=1&playsinline=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(origin)}`
}

function post(message: unknown) {
  const target = frame?.contentWindow
  if (!target || !state.player) return
  const vimeo = state.player.startsWith(VIMEO_PLAYER)
  target.postMessage(JSON.stringify(message), vimeo ? 'https://player.vimeo.com' : 'https://www.youtube-nocookie.com')
}

/**
 * Turns the sound on, within the viewer's tap (the browser judges the tap). `tap` false: asked for by the stage itself
 * (a new player taking the sound asked for before it was ready), which a browser may refuse (see `unaskedSoundUntil`).
 */
export function soundOn(tap = true) {
  if (!state.player) return
  const unasked = !tap && state.slot?.mode === 'short'
  if (unasked) awaitUnaskedSound()
  if (media && videoKind(state.player) === 'file') {
    media.muted = false
    media.volume = 1
    void media.play()?.catch(() => {
      if (soundRefused()) playMuted()
    })
  } else if (state.player.startsWith(VIMEO_PLAYER)) {
    post({ method: 'setMuted', value: false })
    post({ method: 'setVolume', value: 1 })
    post({ method: 'play' })
  } else {
    post({ event: 'command', func: 'unMute', args: [] })
    post({ event: 'command', func: 'setVolume', args: [100] })
    post({ event: 'command', func: 'playVideo', args: [] })
  }
  set({ soundAsked: true })
}

/** F-S10: the sound asked for without a tap is being awaited; once the wait is over, a player not playing is restarted muted. */
function awaitUnaskedSound() {
  unaskedSoundUntil = Date.now() + UNASKED_SOUND_MS
  if (unaskedSoundTimer) clearTimeout(unaskedSoundTimer)
  unaskedSoundTimer = setTimeout(() => {
    unaskedSoundTimer = null
    if (!soundRefused(true)) return
    const file = videoKind(state.player) === 'file'
    // Still loading (YouTube buffering, a file without its data) is no refusal; anything else not playing is.
    const stuck = file ? !!media && media.paused : !playerPlaying && youtubePlayerState !== 3
    if (stuck) playMuted()
    else unaskedSoundUntil = 0
  }, UNASKED_SOUND_MS)
}

/** Whether a short's player is within the wait of a sound asked for without a tap (`end`: the wait just ended). */
function soundRefused(end = false): boolean {
  return state.slot?.mode === 'short' && !!state.player && (end ? unaskedSoundUntil > 0
    : unaskedSoundUntil >= Date.now())
}

/** F-S10: the browser refused the sound and stopped the short: it plays on muted, and the sound button shows again. */
function playMuted() {
  unaskedSoundUntil = 0
  if (unaskedSoundTimer) {
    clearTimeout(unaskedSoundTimer)
    unaskedSoundTimer = null
  }
  if (!state.player) return
  if (media && videoKind(state.player) === 'file') {
    media.muted = true
    void media.play()?.catch(() => undefined)
  } else if (state.player.startsWith(VIMEO_PLAYER)) {
    post({ method: 'setMuted', value: true })
    post({ method: 'play' })
  } else {
    post({ event: 'command', func: 'mute', args: [] })
    post({ event: 'command', func: 'playVideo', args: [] })
  }
  set({ soundAsked: false, soundOn: false })
}

/** What the players say back: YouTube's `infoDelivery` with `muted`, Vimeo's `volumechange`. */
function listen(event: MessageEvent) {
  if (!frame || event.source !== frame.contentWindow) return
  let data: Record<string, unknown>
  try {
    data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
  } catch {
    return
  }
  // A player now ready (YouTube's `onReady`, Vimeo's `ready`) takes the sound asked for before it could hear it.
  if ((data?.event === 'onReady' || data?.event === 'ready') && state.soundAsked && !state.soundOn) soundOn(false)
  const info = data?.info as Record<string, unknown> | undefined
  if (data?.event === 'infoDelivery' && info && typeof info.muted === 'boolean') {
    if (state.soundOn !== !info.muted) {
      set({ soundOn: !info.muted })
      if (!info.muted) startCounting()
    }
  }
  const vimeo = data?.data as Record<string, unknown> | undefined
  if (data?.event === 'volumechange' && vimeo && typeof vimeo.volume === 'number') {
    const on = vimeo.volume > 0
    if (state.soundOn !== on) {
      set({ soundOn: on })
      if (on) startCounting()
    }
  }
  // Q75: the playback, as each player tells it (D-Q75-2). YouTube: `infoDelivery` carries what changed (the time
  // every half second while playing, the state, the duration), `onStateChange` the state alone (0 ended, 1 playing,
  // 2 paused, 3 buffering). Vimeo: the events asked for in `greet`, and the answer to `getDuration`.
  const at = Date.now()
  if (data?.event === 'infoDelivery' && info) {
    if (typeof info.duration === 'number' && info.duration > 0) {
      heard = true
      always({ type: 'duration', durationSec: info.duration })
    }
    if (typeof info.playerState === 'number') youtubeState(info.playerState, at)
    if (typeof info.currentTime === 'number') {
      heard = true
      report({ type: 'time', currentTime: info.currentTime, playing: playerPlaying, at })
    }
    playerTime(info.currentTime, info.duration)
    if (typeof info.playbackRate === 'number' && info.playbackRate > 0) setTime({ rate: info.playbackRate })
  }
  if (data?.event === 'playbackratechange' && vimeoData(data) && typeof vimeoData(data)!.playbackRate === 'number') {
    setTime({ rate: vimeoData(data)!.playbackRate as number, rateRefused: false })
  }
  // Vimeo answers a call it cannot do with an error naming the call: a speed its owner's account does not allow, a
  // language it has no captions in.
  if (data?.event === 'error' && vimeoData(data)) {
    const failed = vimeoData(data)!.method
    if (failed === 'setPlaybackRate') {
      choice.rate = 1
      setTime({ rate: 1, rateRefused: true })
    }
    if (failed === 'enableTextTrack') setTime({ captionsRefused: true })
  }
  if (data?.method === 'getTextTracks' && Array.isArray(data.value)) captionTracks(data.value)
  if (data?.event === 'onStateChange' && typeof data.info === 'number') youtubeState(data.info, at)
  if (data?.event === 'timeupdate' && vimeo && typeof vimeo.seconds === 'number') {
    heard = true
    framedNow()
    if (typeof vimeo.duration === 'number' && vimeo.duration > 0) always({ type: 'duration', durationSec: vimeo.duration })
    // Vimeo reports the time only while playing (a `play` before the stage listened would not have been heard).
    playerPlaying = true
    report({ type: 'time', currentTime: vimeo.seconds, playing: true, at })
    playerTime(vimeo.seconds, vimeo.duration)
  }
  if (data?.event === 'play' || data?.event === 'pause') {
    heard = true
    if (data.event === 'play') framedNow()
    playerPlaying = data.event === 'play'
    if (playerPlaying) endedPlayer = null
    report({ type: 'state', playing: playerPlaying, at })
    if (data.event === 'pause' && soundRefused()) playMuted()
  }
  if (data?.event === 'ended') {
    heard = true
    playerPlaying = false
    report({ type: 'ended' })
    ended()
  }
  if (data?.method === 'getDuration' && typeof data.value === 'number' && data.value > 0) {
    heard = true
    always({ type: 'duration', durationSec: data.value })
    playerTime(undefined, data.value)
  }
}

/** Vimeo's event data (its `data`), when there is any. */
function vimeoData(data: Record<string, unknown>): Record<string, unknown> | undefined {
  const value = data.data
  return value && typeof value === 'object' ? value as Record<string, unknown> : undefined
}

/** Q120d: the time a player said (either part may be missing). */
function playerTime(currentTime: unknown, duration: unknown) {
  const next: Partial<StageTime> = { player: state.player }
  if (typeof currentTime === 'number' && Number.isFinite(currentTime)) next.currentTime = currentTime
  if (typeof duration === 'number' && Number.isFinite(duration) && duration > 0) next.duration = duration
  setTime(next)
}

/** The player whose video played to its end and has not started again since (it is paused on its last frame). */
let endedPlayer: string | null = null

/** Q120d: the player said its video ended. */
function ended() {
  endedPlayer = state.player
  setTime({ endedCount: time.endedCount + 1 })
}

/**
 * Q127 (the owner, 2026-12-27): the video mode opened on a video that already played to its end on the home (the
 * same player carries on, so it would open on its last frame) plays it again from the start; one not yet at its end
 * plays on from where it is. For every kind of publication. Returns whether it started again.
 */
export function restartIfEnded(player: string | null | undefined): boolean {
  if (!player || state.player !== player || endedPlayer !== player) return false
  playFromStart()
  return true
}

/**
 * Vimeo's text tracks: none, there are no captions (said whether or not they were chosen: board ⑤e's menu says so when
 * it opens); chosen, the UI language's captions first, else the first there is.
 */
function captionTracks(tracks: unknown[]) {
  const languages = tracks.map((track) => (track as { language?: unknown }).language)
    .filter((language): language is string => typeof language === 'string')
  if (languages.length === 0) {
    setTime({ captionsRefused: true })
    return
  }
  if (!choice.captions) return
  const pick = languages.find((language) => language.split('-')[0] === captionLanguage) ?? languages[0]
  post({ method: 'enableTextTrack', value: { language: pick } })
}

/** F-S15: what the stage's `<video>` says, as the frames' messages say it. */
function mediaEvent(event: Event) {
  const element = event.currentTarget as HTMLVideoElement
  if (element !== media) return
  const at = Date.now()
  switch (event.type) {
    case 'loadeddata':
    case 'playing':
      framedNow()
      return
    case 'durationchange':
    case 'loadedmetadata':
      // 2026-12-24: the file's own shape, for every place that lays it out (`videoShape`).
      if (event.type === 'loadedmetadata') noteVideoElement(element)
      if (Number.isFinite(element.duration) && element.duration > 0) {
        heard = true
        always({ type: 'duration', durationSec: element.duration })
        playerTime(undefined, element.duration)
      }
      return
    case 'timeupdate':
      heard = true
      report({ type: 'time', currentTime: element.currentTime, playing: !element.paused, at })
      playerTime(element.currentTime, element.duration)
      return
    case 'ratechange':
      setTime({ rate: element.playbackRate })
      return
    case 'play':
    case 'pause':
      heard = true
      playerPlaying = event.type === 'play'
      if (playerPlaying) endedPlayer = null
      report({ type: 'state', playing: playerPlaying, at })
      if (event.type === 'pause' && soundRefused()) playMuted()
      return
    case 'ended':
      heard = true
      playerPlaying = false
      report({ type: 'ended' })
      ended()
      return
    case 'volumechange': {
      const on = !element.muted && element.volume > 0
      if (state.soundOn !== on) {
        set({ soundOn: on })
        if (on) startCounting()
      }
      return
    }
    default:
  }
}

/** The media element's `readyState` once the frame at the current position is there (HTML's HAVE_CURRENT_DATA). */
const HAVE_CURRENT_DATA = 2

const MEDIA_EVENTS = ['loadeddata', 'playing', 'durationchange', 'loadedmetadata', 'timeupdate', 'play', 'pause', 'ended',
  'volumechange', 'ratechange']

/** F-S15: the stage's `<video>` comes or goes: its events listened to, and its file taken as a new player. */
function attachMedia(element: HTMLVideoElement | null) {
  if (element === media) return
  if (media) MEDIA_EVENTS.forEach((type) => media!.removeEventListener(type, mediaEvent))
  media = element
  if (!element) return
  MEDIA_EVENTS.forEach((type) => element.addEventListener(type, mediaEvent))
  mediaPlayerNow(element)
}

/**
 * A file is the stage's player now (the `<video>` just come, or the same one given the next file): nothing heard yet,
 * its first frame awaited, and the sound as asked for. 2026-11-28 (the requester: the sound on by itself in every mode
 * but the home): the stage keeps one `<video>` from file to file, its address changed, rather than a new element for
 * each. A browser grants the sound to the element the viewer's tap turned it on in (iOS's Safari: never to a new one
 * without a tap), so the vertical mode's next video, given the same element, plays with the sound at once.
 */
function mediaPlayerNow(element: HTMLVideoElement) {
  heard = false
  playerPlaying = false
  // A file already holding its frame (loaded before the stage listened) says so now.
  if (element.readyState >= HAVE_CURRENT_DATA) framedNow()
  else awaitFrame()
  if (state.soundAsked) {
    soundOn(false)
    // The element may already be unmuted (the file before had the sound): no `volumechange` comes to say so.
    if (!element.muted && element.volume > 0 && !state.soundOn) set({ soundOn: true })
  } else if (!element.muted) {
    // A new player not asked for with the sound (a home card's) starts muted, as a new element would.
    element.muted = true
  }
  startCounting()
}

function youtubeState(playerState: number, at: number) {
  heard = true
  youtubePlayerState = playerState
  // Paused (2) or back to its play button (5, cued) as the sound asked for without a tap came: the browser refused it.
  if ((playerState === 2 || playerState === 5) && soundRefused()) {
    playerPlaying = false
    playMuted()
    return
  }
  // Playing, or paused on a frame: the player has its first frame (buffering or unstarted show none yet).
  if (playerState === 1 || playerState === 2) framedNow()
  if (playerState === 0) {
    playerPlaying = false
    report({ type: 'ended' })
    ended()
    return
  }
  const playing = playerState === 1
  if (playing) endedPlayer = null
  if (playing !== playerPlaying) {
    playerPlaying = playing
    report({ type: 'state', playing, at })
  }
}

/**
 * A tap that opens a start page with the given video: the sound on, and the player kept for the page (Q65, Q66). The
 * playing card's player turns its sound on within the tap; a new one does as it comes, the browser permitting.
 */
export function openWithSound(player: string) {
  if (state.player === player && state.slot) {
    handoffUntil = Date.now() + HANDOFF_MS
    soundOn()
  } else {
    wanted = { player, until: Date.now() + HANDOFF_MS }
  }
}

/** YouTube reports only to a page that says it listens; Vimeo to one that adds the event. */
function greet() {
  if (!state.player) return
  if (state.player.startsWith(VIMEO_PLAYER)) {
    for (const value of ['volumechange', 'timeupdate', 'play', 'pause', 'ended', 'playbackratechange']) {
      post({ method: 'addEventListener', value })
    }
    post({ method: 'getDuration' })
  } else {
    post({ event: 'listening', id: 'qb-stage', channel: 'widget' })
  }
}

function claim(slot: Slot) {
  if (release) {
    clearTimeout(release)
    release = null
  }
  handoffUntil = 0
  const same = state.player === slot.player
  const asked = !!wanted && wanted.player === slot.player && wanted.until >= Date.now()
  wanted = null
  if (!same) {
    endedPlayer = null
    if (state.slot) keepPlace(state.slot)
    resumeAt = slot.mode === 'short' ? leftAt.get(slot.player) ?? null : null
    if (slot.mode === 'short') leftAt.delete(slot.player)
    setTime({ player: slot.player, currentTime: 0, duration: null, rate: 1, rateRefused: false,
      captionsRefused: videoKind(slot.player) === 'file', endedCount: time.endedCount })
  }
  set({ slot, player: slot.player, returning: null,
    ...(same ? {} : { soundAsked: asked, soundOn: false, framed: false, pausedByViewer: false }) })
  // Q75: a slot that counts (the start page's) starts the counting afresh.
  startCounting()
}

/** Q120d: a short left for another is gone on with from where it was when it comes back. */
function keepPlace(slot: Slot) {
  if (slot.mode === 'short' && state.player && time.player === state.player && time.currentTime > 1) {
    leftAt.set(state.player, time.currentTime)
  }
}

function leave(slot: Slot) {
  if (state.slot?.element !== slot.element) return
  keepPlace(slot)
  // The next page's slot claims it within this tick when it shows the same video; else the player goes. A card's tap
  // waits longer: the start page it opens shows its slot only once its data has come.
  const wait = Math.max(0, handoffUntil - Date.now())
  handoffUntil = 0
  // A framed card's player that is not handed on fades back to its cover, as it came: the cover is in place within
  // the switch, and the player is released when the fade is done. Not one that never showed its frame (a failed file),
  // nor a viewer who asked for less motion: those go at once.
  const back = wait === 0 && !!slot.cover && state.framed && !prefersStillVideo()
  set({ slot: null, returning: back ? { cover: slot.cover } : null })
  if (unknownTimer) {
    clearTimeout(unknownTimer)
    unknownTimer = null
  }
  release = setTimeout(() => {
    release = null
    if (!state.slot) {
      if (frameTimer) {
        clearTimeout(frameTimer)
        frameTimer = null
      }
      set({ player: null, soundAsked: false, soundOn: false, framed: false, returning: null, pausedByViewer: false })
      heard = false
      playerPlaying = false
      youtubePlayerState = null
      unaskedSoundUntil = 0
    }
  }, back ? SWITCH_MS : wait)
}

export function useStage(): StageState {
  return useSyncExternalStore(subscribe, () => state, () => state)
}

/**
 * F-S10: the vertical mode's tap on its video: it pauses the short, or plays it on (a shorts player's way). The player's
 * own controls are never reached there (the screens take the taps), so it never stops on its controls. 2026-11-29 (the
 * requester): a video file on the start page the same, without the browser's control bar.
 */
export function togglePlay() {
  if (!state.player || (state.slot?.mode !== 'short'
    && !(state.slot?.mode === 'page' && videoKind(state.player) === 'file'))) return
  const pause = !state.pausedByViewer
  if (media && videoKind(state.player) === 'file') {
    if (pause) media.pause()
    else void media.play()?.catch(() => undefined)
  } else if (state.player.startsWith(VIMEO_PLAYER)) {
    post({ method: pause ? 'pause' : 'play' })
  } else {
    post({ event: 'command', func: pause ? 'pauseVideo' : 'playVideo', args: [] })
  }
  set({ pausedByViewer: pause })
}

/** Q120d: the sound off at the viewer's word (the video mode's mute key); `soundOn` turns it back on. */
export function soundOff() {
  if (!state.player) return
  if (media && videoKind(state.player) === 'file') media.muted = true
  else if (state.player.startsWith(VIMEO_PLAYER)) post({ method: 'setMuted', value: true })
  else post({ event: 'command', func: 'mute', args: [] })
  set({ soundAsked: false, soundOn: false })
}

/** Q120d: the stage's player to the given second. */
export function seek(seconds: number) {
  if (!state.player || !Number.isFinite(seconds)) return
  const to = Math.max(0, time.duration != null ? Math.min(seconds, time.duration) : seconds)
  if (media && videoKind(state.player) === 'file') media.currentTime = to
  else if (state.player.startsWith(VIMEO_PLAYER)) post({ method: 'setCurrentTime', value: to })
  else post({ event: 'command', func: 'seekTo', args: [to, true] })
  setTime({ currentTime: to })
}

/**
 * Board ㉞i ("watch again"): the stage's player from the start, playing, also after it ended (a player that ended is
 * paused at its end: seeking alone would leave it there).
 */
export function playFromStart() {
  if (!state.player) return
  endedPlayer = null
  seek(0)
  if (media && videoKind(state.player) === 'file') void media.play()?.catch(() => undefined)
  else if (state.player.startsWith(VIMEO_PLAYER)) post({ method: 'play' })
  else post({ event: 'command', func: 'playVideo', args: [] })
  set({ pausedByViewer: false })
}

/** The speeds the video mode offers (board ⑤'s menu). */
export const SPEEDS = [0.5, 1, 1.25, 1.5, 2] as const

/** Q120d: the speed chosen, for this player and the shorts after it (kept while the app is open). */
export function setRate(rate: number) {
  choice.rate = rate
  if (!state.player) return
  if (media && videoKind(state.player) === 'file') media.playbackRate = rate
  else if (state.player.startsWith(VIMEO_PLAYER)) post({ method: 'setPlaybackRate', value: rate })
  else post({ event: 'command', func: 'setPlaybackRate', args: [rate] })
  setTime({ rate, rateRefused: false })
}

/** The speed chosen in the video mode. */
export function chosenRate(): number {
  return choice.rate
}

/**
 * Q120d: captions on or off, for this player and the shorts after it. YouTube's by its captions module (a command its
 * player takes, though not in its documentation: nothing happens for a video without captions); Vimeo's by a text
 * track in the UI language, else the first; a file has none.
 */
export function setCaptions(on: boolean, language?: string) {
  choice.captions = on
  if (language) captionLanguage = language.split('-')[0]
  if (!state.player) return
  if (videoKind(state.player) === 'file') {
    setTime({ captionsRefused: true })
  } else if (state.player.startsWith(VIMEO_PLAYER)) {
    if (on) post({ method: 'getTextTracks' })
    else post({ method: 'disableTextTrack' })
  } else {
    post({ event: 'command', func: on ? 'loadModule' : 'unloadModule', args: ['captions'] })
  }
}

/**
 * Board ⑤e: asks the player shown whether it has captions at all, so that the video mode's menu says "no captions" as
 * it opens rather than after a tap. Only Vimeo can say (its text tracks); a file has none; YouTube does not tell.
 */
export function askCaptions() {
  if (!state.player) return
  if (videoKind(state.player) === 'file') setTime({ captionsRefused: true })
  else if (state.player.startsWith(VIMEO_PLAYER)) post({ method: 'getTextTracks' })
}

/** Whether captions were chosen in the video mode. */
export function chosenCaptions(): boolean {
  return choice.captions
}

/** For tests: the choices and the positions forgotten. */
export function forgetChoices() {
  choice.rate = 1
  choice.captions = false
  leftAt.clear()
  resumeAt = null
}

/** Q120d: the element the stage's player shows in (for "watch it across": full screen). */
export function stageElement(): HTMLElement | null {
  return stageBox
}

/** The stage's player now (Q65), and whether its sound is on: the vertical mode carries the sound to the next video. */
export function stagePlayer(): { player: string | null; soundOn: boolean } {
  return { player: state.player, soundOn: state.soundOn || state.soundAsked }
}

/**
 * The place a video shows: an empty 16:9 box the stage lays the player over while `active`. On a card (`mode`
 * `card`) the player cannot be touched: a tap anywhere on it is `onOpen`. On the start page (`page`) the player's
 * controls work.
 */
export function VideoSlot({ id, player, title, mode, publicationId = null, active = true, onOpen, cover, fit, durationSec = null,
  className }: {
  id: string
  player: string
  title: string
  mode: Mode
  /** Q75: the publication whose video this is, for its playback record. */
  publicationId?: string | null
  active?: boolean
  onOpen?: () => void
  /** The cover the player comes in over (a card's): read as the slot is claimed, not a dependency. */
  cover?: ReactNode
  /** F-S10: the player fills the place, cut at its edges (`cover`: vertical; `fill`: a card's landscape box). */
  fit?: 'cover' | 'fill'
  /** P11b: the video's length the card keeps (null: not known; the player's own, once it says). */
  durationSec?: number | null
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const coverRef = useRef(cover)
  useLayoutEffect(() => {
    coverRef.current = cover
  })
  useLayoutEffect(() => {
    const element = ref.current
    if (!element || !active) return
    const slot: Slot = { key: id, player, title, mode, element, publicationId, onOpen, cover: coverRef.current, fit,
      durationSec }
    claim(slot)
    return () => leave(slot)
  }, [id, player, title, mode, publicationId, active, onOpen, fit, durationSec])
  return (
    <div ref={ref} className={className ?? 'bg-muted relative aspect-video w-full'} data-testid="video-slot"
      data-mode={mode} data-active={active || undefined} data-fit={fit} />
  )
}

/**
 * The area a slot's player is kept within (F-S10: the vertical mode's screens): the element around the slot marked
 * `data-video-area`. Without it the player of a screen moving in or out would show beyond the screens while the scroll
 * travels (the stage lies on the page, not in the screens).
 */
const VIDEO_AREA = 'data-video-area'

/** F-S10: the stage's place in the vertical mode: over its backdrop (z-index 40), under its screens (50). */
export const SHORT_STAGE_Z = 45

interface Clip { top: number; right: number; bottom: number; left: number }

/** The shape of a vertical video (YouTube's Shorts, a phone's recording): 9 across, 16 high. */
export const VERTICAL_ASPECT = 9 / 16

/**
 * F-S10: where a player of the given shape (width over height) lies to fill a place of `width` by `height`: as wide or
 * as high as the place, whichever covers it, centred, the rest cut off by the place (as CSS's `object-fit: cover`). A
 * frame's player letterboxes its video within the frame, so the frame itself is given the video's shape.
 */
export function coverBox(width: number, height: number, aspect: number): { width: number; height: number;
  left: number; top: number } {
  if (!(width > 0) || !(height > 0) || !(aspect > 0)) return { width: Math.max(0, width), height: Math.max(0, height), left: 0, top: 0 }
  const coverWidth = Math.max(width, height * aspect)
  const coverHeight = Math.max(height, width / aspect)
  return { width: coverWidth, height: coverHeight, left: (width - coverWidth) / 2, top: (height - coverHeight) / 2 }
}

/**
 * The rounding of a slot's place: its own, or else that of the frame it fills (a home card's, `rounded-[16px]` with its
 * border), within the frame's border. 0 for a square place (the start page, the vertical mode's screens).
 */
export function cornerOf(element: HTMLElement): number {
  const own = parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0
  if (own > 0) return own
  const frame = element.parentElement
  if (!frame) return 0
  const style = getComputedStyle(frame)
  const outer = parseFloat(style.borderTopLeftRadius) || 0
  const border = parseFloat(style.borderTopWidth) || 0
  return Math.max(0, outer - border)
}

interface Placement { top: number; left: number; width: number; height: number; clip: Clip | null; radius: number }

/** What of the slot's place lies outside its area, from each side; null when the slot has no area. */
function clipOf(element: HTMLElement, box: DOMRect): Clip | null {
  const area = element.closest(`[${VIDEO_AREA}]`)?.getBoundingClientRect()
  if (!area) return null
  return { top: Math.max(0, area.top - box.top), right: Math.max(0, box.right - area.right),
    bottom: Math.max(0, box.bottom - area.bottom), left: Math.max(0, area.left - box.left) }
}

function sameClip(a: Clip | null, b: Clip | null): boolean {
  return a === b || (!!a && !!b && a.top === b.top && a.right === b.right && a.bottom === b.bottom
    && a.left === b.left)
}

/**
 * The stage itself, once in the app's frame: the iframe over the slot's place, followed while the page moves. The
 * frame stays the same element as long as the video does.
 */
export function VideoStage() {
  const { t } = useTranslation(APP)
  const stage = useStage()
  const [rect, setRect] = useState<Placement | null>(null)
  const slot = stage.slot
  // F-S16: a video file has no full-screen key of YouTube's or Vimeo's kind: the stage gives it one (`FullscreenButton`).
  const box = useRef<HTMLDivElement>(null)
  const media = useRef<HTMLVideoElement>(null)
  const { active: fullscreen } = useFullscreen(box, media)
  // One function for the life of the stage: a new one at each render would be called again with the element, each time.
  const attach = useCallback((element: HTMLVideoElement | null) => {
    media.current = element
    attachMedia(element)
  }, [])
  // The same `<video>` given the next file (`mediaPlayerNow`); a new element says so through `attach`.
  const mediaPlayer = useRef<string | null>(null)
  useLayoutEffect(() => {
    const element = media.current
    const file = stage.player && videoKind(stage.player) === 'file' ? stage.player : null
    const before = mediaPlayer.current
    mediaPlayer.current = file
    // It plays the new file by its `autoplay`; with the sound asked for, `soundOn` plays it.
    if (element && file && before && before !== file) mediaPlayerNow(element)
  }, [stage.player])
  useEffect(() => {
    window.addEventListener('message', listen)
    return () => window.removeEventListener('message', listen)
  }, [])
  useEffect(() => {
    if (!slot) return
    // The corners of the place: the stage rounds them as the place does (kept while a card's player fades back).
    const radius = cornerOf(slot.element)
    let running = true
    const place = () => {
      if (!running) return
      const box = slot.element.getBoundingClientRect()
      const next: Placement = { top: box.top + window.scrollY, left: box.left + window.scrollX, width: box.width,
        height: box.height, clip: clipOf(slot.element, box), radius }
      setRect((current) => (current && current.top === next.top && current.left === next.left
        && current.radius === next.radius && current.width === next.width && current.height === next.height && sameClip(current.clip, next.clip)
        ? current : next))
      requestAnimationFrame(place)
    }
    place()
    return () => { running = false }
  }, [slot])
  if (!stage.player || typeof document === 'undefined') return null
  // Nothing of the slot's place within its area: the player is not shown (nor touched).
  const clip = rect?.clip
  const radius = rect?.radius ?? 0
  const hidden = !!clip && !!rect && rect.height > 0 && (clip.top + clip.bottom >= rect.height
    || clip.left + clip.right >= rect.width)
  // A card that stopped playing keeps the stage over its place while the player fades back to the cover.
  const returning = stage.returning
  const visible = (!!slot || !!returning) && !!rect && !hidden
  // The cover on the stage: the slot's, or the one a returning player fades back to.
  const cover = slot?.cover ?? returning?.cover
  // The cover shows while there is none to show the player, and the player shows once framed (not while it returns).
  const coverShown = !!cover && !(stage.framed && !returning)
  const fade = cover ? crossFade(!coverShown, videoKind(stage.player) !== 'file') : null
  // F-S10: a vertical short fills the place: a file by `object-cover`, a frame given the video's shape over all of it.
  const fill = slot?.fit === 'cover' || slot?.fit === 'fill'
  const framePlace = slot?.fit === 'cover' && rect ? coverBox(rect.width, rect.height, VERTICAL_ASPECT) : null
  return createPortal(
    <div ref={(element) => {
      box.current = element
      stageBox = element
    }} data-testid="video-stage" data-mode={slot?.mode}
      style={{ position: 'absolute', top: rect?.top ?? 0, left: rect?.left ?? 0, width: rect?.width ?? 0,
        height: rect?.height ?? 0, visibility: visible ? 'visible' : 'hidden',
        // Nothing of the stage is for touching once its card has let go of it.
        pointerEvents: slot ? undefined : 'none',
        // The player is kept to the slot's place.
        overflow: 'hidden',
        // In full screen the player fills the screen: nothing of the home's place is cut off it.
        clipPath: clip && !fullscreen
          ? `inset(${clip.top}px ${clip.right}px ${clip.bottom}px ${clip.left}px${radius ? ` round ${radius}px` : ''})`
          : undefined,
        // 2026-11-28 (the requester): a home card's video has the rounded corners of its cover, playing or not.
        borderRadius: radius && !fullscreen ? radius : undefined,
        // F-S10: in the vertical mode, between its black backdrop (z-index 40) and its screens (50), whose overlays (the
        // way back, the name, the buttons) lie over the video; the screens take the taps (`togglePlay`).
        zIndex: slot?.mode === 'short' ? SHORT_STAGE_Z : 5 }} data-fit={slot?.fit}>
      {/* A card's cover and its player cross-fade (`crossFade`): the player fades in over the cover as the cover fades
          out, once the player has its frame, and back when the card stops. Under the stage the card's own cover lies
          still, so what shows through mid-fade is the cover too, never black. Without a cover the player simply shows
          (the start page: its player is not held back until a frame). */}
      {cover && <div className="absolute inset-0" data-testid="video-stage-cover" style={fade?.cover}>{cover}</div>}
      <div className="absolute inset-0" data-testid="video-stage-content" style={fade?.player}>
      {videoKind(stage.player) === 'file' ? (
        // F-S15: a video file, started muted, without the browser's controls anywhere: the start page and the vertical
        // mode take the taps on it (`togglePlay`). One element from file to file, its address changed
        // (`mediaPlayerNow`): the sound the viewer's tap turned on stays its own.
        <video
          ref={attach}
          {...INLINE_VIDEO_ATTRIBUTES}
          src={stage.player}
          title={slot?.title ?? ''}
          aria-label={slot?.title ?? ''}
          // On a card nothing black lies behind the picture (it would darken the cover mid-fade).
          className={cn('size-full', fill ? 'object-cover' : 'object-contain',
            slot?.mode !== 'card' && !returning && 'bg-black')}
          data-testid="video-stage-file"
          autoPlay
          muted
          playsInline
          preload="auto"
          // 2026-11-29 (the requester): no control bar on the start page either; a tap pauses or plays on (below).
          // Q120d: across in full screen (the video mode's key) nothing of the app lies over it: the browser's own.
          controls={fullscreen}
          // The error's own address is checked: one from the file before this one says nothing about this one.
          onError={(event) => videoError(event.currentTarget, stage.player!)}
        />
      ) : (
      <iframe
        key={stage.player}
        ref={(element) => {
          frame = element
        }}
        src={stagedPlayer(stage.player)}
        title={slot?.title ?? ''}
        className={framePlace ? 'absolute border-0' : 'size-full border-0'}
        style={framePlace ? { width: framePlace.width, height: framePlace.height, left: framePlace.left,
          top: framePlace.top } : undefined}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
        onLoad={() => {
          // Q75: a new player: nothing heard yet; the wait starts where the counting does.
          heard = false
          awaitFrame()
          playerPlaying = false
          greet()
          if (state.soundAsked) soundOn(false)
          startCounting()
        }}
      />
      )}
      {videoKind(stage.player) === 'file' && slot?.mode === 'page' && (
        <>
          {/* As in the vertical mode: a tap pauses the video or plays it on. */}
          <button type="button" className="absolute inset-0 size-full cursor-pointer" data-testid="video-page-toggle"
            aria-label={stage.pausedByViewer ? t('shorts.resume') : t('shorts.pause')} onClick={() => togglePlay()} />
          <PageControls durationSec={slot.durationSec ?? null} />
          {/* F-S16's key at the top (boards ㊹b ㊹e keep the bottom for the time): beside the sound key while playing, in
              the corner while paused (no sound key then). */}
          <FullscreenButton target={box} video={media} className={cn('top-2 bottom-auto size-[34px]',
            stage.pausedByViewer ? 'right-2.5' : 'right-[52px]')} />
        </>
      )}
      </div>
      {/* On a card nothing in the player is for touching: the whole of it opens the start page (not moved, so a tap
          before the first frame opens it too). */}
      {slot?.mode === 'card' && (
        <button type="button" className="absolute inset-0 size-full cursor-pointer" data-testid="video-open"
          aria-label={slot.title} onClick={() => slot.onOpen?.()} />
      )}
    </div>,
    document.body,
  )
}

/**
 * P11b (boards ㊹b ㊹e): the start page's own controls over a video file. Paused: the round play mark in the middle
 * and the length at the bottom left (㊹b, ㊹e's second video). Playing: the sound key at the top right, and at the
 * bottom the progress and "0:32 / 1:35" (㊹e). The length is the card's (`durationSec`), else the player's own.
 */
function PageControls({ durationSec }: { durationSec: number | null }) {
  const { t } = useTranslation(APP)
  const stage = useStage()
  const time = useStageTime()
  const own = time.player === stage.player ? time.duration : null
  const total = durationSec != null && durationSec > 0 ? durationSec : own
  const length = videoLength(total)
  if (stage.pausedByViewer) {
    return (
      <>
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-white" aria-hidden
          data-testid="video-page-paused">
          <span className="flex size-14 items-center justify-center rounded-full bg-black/55">
            <Play className="ml-0.5 size-6 fill-current" />
          </span>
        </span>
        {length && (
          <span className="pointer-events-none absolute bottom-2 left-2.5 rounded-[4px] bg-black/65 px-1.5 py-px text-[12px] text-white tabular-nums"
            data-testid="video-page-length">{length}</span>
        )}
      </>
    )
  }
  const current = time.player === stage.player ? time.currentTime : 0
  const share = total ? Math.min(1, Math.max(0, current / total)) : 0
  return (
    <>
      <button type="button" data-testid="video-page-mute" aria-pressed={!stage.soundOn}
        aria-label={stage.soundOn ? t('shorts.mute') : t('shorts.unmute')}
        onClick={() => (stage.soundOn ? soundOff() : soundOn())}
        className="absolute top-2 right-2.5 z-10 flex size-[34px] items-center justify-center rounded-full bg-black/55 text-white">
        {stage.soundOn ? <Volume2 aria-hidden className="size-[18px]" /> : <VolumeX aria-hidden className="size-[18px]" />}
      </button>
      {length && (
        <div className="pointer-events-none absolute right-2.5 bottom-2 left-2.5 flex items-center gap-2" data-testid="video-page-progress">
          <div className="relative h-[3px] flex-1 rounded-full bg-white/35">
            <div className="absolute inset-y-0 left-0 rounded-full bg-white" style={{ width: `${share * 100}%` }} />
          </div>
          <span className="text-[12px] text-white tabular-nums" data-testid="video-page-time">
            {`${videoLength(current) ?? '0:00'} / ${length}`}</span>
        </div>
      )}
    </>
  )
}
