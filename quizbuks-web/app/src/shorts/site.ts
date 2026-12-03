import {
  BILIBILI_PLAYER, DAILYMOTION_PLAYER, NICONICO_PLAYER, TENCENT_PLAYER, trackable, videoKind, YOUKU_PLAYER,
} from '../qb/video'

const SITES = [
  [BILIBILI_PLAYER, 'bilibili'], [NICONICO_PLAYER, 'niconico'], [DAILYMOTION_PLAYER, 'dailymotion'],
  [YOUKU_PLAYER, 'youku'], [TENCENT_PLAYER, 'tencent'],
] as const

/** Board ⑤d: whether another site's player plays the video (it takes its own taps; the app cannot drive it). */
export function otherSite(player: string | null | undefined): boolean {
  return !!player && !trackable(player) && videoKind(player) !== null
}

/**
 * Board ⑤d ("来自哔哩哔哩"): the name of the site whose player plays the video: a message key of `shorts.site` for the
 * sites the app knows, else the host of the framed page (F-S15).
 */
export function siteOf(player: string): { key: string } | { host: string } {
  const site = SITES.find(([prefix]) => player.startsWith(prefix))
  if (site) return { key: `shorts.site.${site[1]}` }
  try {
    return { host: new URL(player).hostname }
  } catch {
    return { host: player }
  }
}
