import { runQuery } from '@jabiz/client'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { CONVERSATIONS_QUERY, readUnreadConversations } from '../conversations/api'
import { useShellState } from '../shell/context'
import { PROVIDED_CLAIMS_QUERY, readProvidedClaimCount } from './prizes/api'
import { readUnreadAnnouncements, UNREAD_ANNOUNCEMENTS_QUERY } from '../notices/api'
import { minuteNow } from '../qb/legal'

/*
 * The counts on the Takers area's tabs (Q119e, boards S15–S19: 领奖 3 · 对话 2 · 通知与公告 1): what waits on the Sponsor
 * there. Not on the area itself (S1: "Today"'s "Needs you" says it once). The pages invalidate these keys after a
 * change, so the count follows at once.
 */

/** `qb.sponsor.prize-queue-counts`: the queue's rows by filter. */
export const PRIZE_COUNTS_QUERY = ['qb', 'prize-queue-counts'] as const
export const UNREAD_CONVERSATIONS_QUERY = [...CONVERSATIONS_QUERY, 'unread'] as const

export interface PrizeCounts {
  waiting: number
  store: number
  cash: number
  digital: number
  disputes: number
}

/** S-5: `at` is the client's now, so a claim past its time to confirm waits on no page (one rule with 今天). */
export async function readPrizeCounts(at: string = minuteNow()): Promise<PrizeCounts> {
  const row = (await runQuery<Record<string, unknown>>('qb.sponsor.prize-queue-counts', { params: { at }, limit: 1 }))
    .items[0] ?? {}
  const n = (key: string) => Number(row[key] ?? 0)
  return { waiting: n('waiting'), store: n('store'), cash: n('cash'), digital: n('digital'), disputes: n('disputes') }
}

const UNREAD_INTERVAL = 5 * 60_000

/**
 * How many conversations have a Taker's message the Sponsor has not read (Q82, D-Q82-9). Asked on entering, every
 * five minutes and when the console comes back to the front; a failure shows none.
 */
export function useUnreadConversations(enabled = true): number {
  return useUnreadConversationsRead(enabled) ?? 0
}

/** {@link useUnreadConversations}, `undefined` until it is read (a tab keeps the count's place meanwhile). */
function useUnreadConversationsRead(enabled: boolean): number | undefined {
  const unread = useQuery({ queryKey: UNREAD_CONVERSATIONS_QUERY, queryFn: readUnreadConversations,
    enabled, refetchInterval: UNREAD_INTERVAL, refetchIntervalInBackground: false, refetchOnWindowFocus: false,
    staleTime: 30_000 })
  const { refetch } = unread
  useEffect(() => {
    if (!enabled) return
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refetch()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [enabled, refetch])
  return unread.data
}

/**
 * The tabs' counts of an area (only the Takers' have any): prizes waiting on the Sponsor, unread conversations, and
 * the platform's unread announcements (S19's "平台公告 1 条新"). `null` while a count is read (and when it cannot be): the
 * tab keeps the count's place all the same, so its name does not move when the count comes (2026-12-20).
 */
export function useTabBadges(area: string): Record<string, number | null> {
  const on = area === 'scholars'
  const prizes = useQuery({ queryKey: PRIZE_COUNTS_QUERY, queryFn: () => readPrizeCounts(), enabled: on, staleTime: 30_000 })
  const announcements = useQuery({ queryKey: UNREAD_ANNOUNCEMENTS_QUERY, queryFn: readUnreadAnnouncements, enabled: on,
    staleTime: 30_000 })
  // Claims of other Sponsors' benefits this Sponsor hands over wait in the same queue (only with a benefit role).
  const benefits = useShellState().benefits
  const provided = useQuery({ queryKey: PROVIDED_CLAIMS_QUERY, queryFn: () => readProvidedClaimCount(), enabled: on && benefits,
    staleTime: 30_000 })
  const conversations = useUnreadConversationsRead(on)
  if (!on) return {}
  const providedCount = benefits ? provided.data : 0
  return {
    prizes: prizes.data === undefined || providedCount === undefined ? null : prizes.data.waiting + providedCount,
    conversations: conversations ?? null,
    notices: announcements.data === undefined ? null : announcements.data.length,
  }
}

/**
 * The count by 学者 in the top row (boards S6a, S7: 「学者 5」; the owner's main session, 12-11): what Takers wait on
 * the Sponsor for, the prizes waiting and the unread conversations (the platform's announcements are not a Taker's).
 * Asked on every page; the same keys as the tabs', so a change on the area's pages updates it at once.
 */
export function useScholarsWaiting(benefits: boolean): number {
  const prizes = useQuery({ queryKey: PRIZE_COUNTS_QUERY, queryFn: () => readPrizeCounts(), staleTime: 30_000 })
  const provided = useQuery({ queryKey: PROVIDED_CLAIMS_QUERY, queryFn: () => readProvidedClaimCount(), enabled: benefits,
    staleTime: 30_000 })
  const conversations = useUnreadConversations()
  return (prizes.data?.waiting ?? 0) + (benefits ? provided.data ?? 0 : 0) + conversations
}
