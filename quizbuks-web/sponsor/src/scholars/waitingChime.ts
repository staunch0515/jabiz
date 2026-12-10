import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { playSound } from '../qb/sound'
import { PRIZE_COUNTS_QUERY, readPrizeCounts } from './badges'

/** How often the open page asks whether more prizes wait (board S38: the sound when a Taker waits on you). */
export const WAITING_CHIME_INTERVAL = 60_000

/**
 * Whether the count went up since the page last knew it: the first answer only sets where it starts (a page opened
 * with prizes already waiting does not ring), and a lower count (handled) never rings.
 */
export function rose(before: number | undefined, now: number | undefined): boolean {
  return before !== undefined && now !== undefined && now > before
}

/**
 * B-5 S38-4: while a page of the Sponsor app is in front, the prizes waiting on the Sponsor are asked for every minute
 * (`qb.sponsor.prize-queue-counts`, the same key as the Takers tab's count, which follows), and the `reward` cue plays
 * when more wait than before: a Taker waiting at the counter. It plays only with the sound switch on (S38's 提示音),
 * like every cue; a hidden tab asks nothing.
 */
export function useWaitingChime(enabled = true) {
  const counts = useQuery({ queryKey: PRIZE_COUNTS_QUERY, queryFn: () => readPrizeCounts(), enabled,
    refetchInterval: WAITING_CHIME_INTERVAL, refetchIntervalInBackground: false, retry: false, staleTime: 30_000 })
  const waiting = counts.data?.waiting
  const last = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (waiting === undefined) return
    if (rose(last.current, waiting)) playSound('reward')
    last.current = waiting
  }, [waiting])
}
