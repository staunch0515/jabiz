import { useQuery, type QueryKey } from '@tanstack/react-query'
import { useEffect } from 'react'
import { AI_CREDIT_STANDING_QUERY, readAiCreditStanding } from '../aicredit/api'
import { CONVERSATIONS_QUERY, readConversations } from '../conversations/api'
import { useUnreadConversations } from '../conversations/ConversationsPages'
import { readUnreadAnnouncements, UNREAD_ANNOUNCEMENTS_QUERY, type Announcement } from '../notices/api'
import { useChecklist } from '../profile/useChecklist'
import { useMySponsor } from '../profile/api'
import { readToday, readTodo, TODAY_QUERY, TODO_QUERY, type TodayReading, type TodoCounts, type TodoReading } from './api'
import { todoItems, type ConversationDetail, type ReviewStatus, type TodoItem } from './todo'

/** How often the counts are asked again while the page is in front (as the menu's badge of the conversations). */
const TODO_INTERVAL = 5 * 60_000

/** The credit's standing is read when "Today" is entered, and not again within this time. */
const STANDING_STALE_MS = 10 * 60_000

/**
 * A reading asked on entering, every five minutes and when the page comes back to the front, and not at all while it
 * is hidden (F-F3b: the same pace as the conversations' badge). The menu's badges and "Today" share the one query.
 */
function usePolled<T>(queryKey: QueryKey, queryFn: () => Promise<T>, enabled: boolean) {
  const query = useQuery({ queryKey, queryFn, enabled, refetchInterval: TODO_INTERVAL,
    refetchIntervalInBackground: false, refetchOnWindowFocus: false, staleTime: 30_000, retry: false })
  const { refetch } = query
  useEffect(() => {
    if (!enabled) return
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refetch()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [enabled, refetch])
  return query
}

/** The server's reading of `qb.sponsor.todo`. */
function useTodoReading(enabled: boolean) {
  return usePolled<TodoReading>(TODO_QUERY, () => readTodo(), enabled)
}

export function useTodoCounts(enabled = true): TodoCounts | undefined {
  return useTodoReading(enabled).data?.counts
}

/** `qb.sponsor.today`: the claims' details, the wallet's warning and the publications by state. */
export function useTodayReading(enabled: boolean) {
  return usePolled<TodayReading>(TODAY_QUERY, () => readToday(), enabled)
}

/** The platform's unread messages (S1: the count under the name, the ones that ask for something on "Today"). */
export function useUnreadInbox(enabled: boolean): Announcement[] {
  return usePolled(UNREAD_ANNOUNCEMENTS_QUERY, readUnreadAnnouncements, enabled).data ?? []
}

/**
 * Whether the AI credit is running low (F-M9 b1): the credit's standing, read once on entering "Today" and only when
 * the server's counts say it is worth it (`aiCreditCheck`: the AI fee is on and a low amount is set), for an approved
 * sponsor. It is not polled and not read again on focus. A failure shows nothing; the credit's page shares the query.
 */
function useAiCreditStanding(enabled: boolean) {
  return useQuery({ queryKey: AI_CREDIT_STANDING_QUERY, queryFn: readAiCreditStanding, enabled,
    refetchInterval: false, refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: STANDING_STALE_MS,
    retry: false })
}

/** The newest conversation with a Taker's message unread, for the line under "a Taker wrote" (only while some are). */
function useLatestUnread(enabled: boolean): ConversationDetail | null {
  const list = useQuery({ queryKey: [...CONVERSATIONS_QUERY, 'list', true], enabled,
    queryFn: () => readConversations({ waiting: true }), staleTime: 30_000, retry: false })
  const latest = (list.data ?? []).filter((row) => row.unread)
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))[0]
  return latest ? { takerName: latest.takerName, lastBody: latest.lastBody, lastAt: latest.lastMessageAt } : null
}

export interface TodoState {
  items: TodoItem[]
  /** The rows are known (so "all done" is never said too early). */
  ready: boolean
  /** The counts could not be read: the block says so, the rest of the page is not affected. */
  failed: boolean
  retry: () => void
  review: ReviewStatus
  today: TodayReading | undefined
  conversation: ConversationDetail | null
  inbox: Announcement[]
}

/**
 * "Today"'s "Needs you": the server's counts, the unread conversations and the platform's messages, the application
 * and what is missing of the profile. Until the sponsor is approved only the application is asked about.
 */
export function useTodoItems(): TodoState {
  const sponsor = useMySponsor()
  const review = (sponsor.data?.reviewStatus ?? 'NONE') as ReviewStatus
  const approved = review === 'APPROVED'
  const reading = useTodoReading(approved)
  const today = useTodayReading(approved)
  const unread = useUnreadConversations(approved)
  const conversation = useLatestUnread(approved && unread > 0)
  const inbox = useUnreadInbox(approved)
  const check = approved && reading.data?.aiCreditCheck === true
  const credit = useAiCreditStanding(check)
  const checklist = useChecklist()
  const missing = checklist.items.filter((item) => !item.optional && !item.done).length
  const items = todoItems({
    review,
    counts: reading.data?.counts,
    today: today.data,
    unreadConversations: approved ? unread : 0,
    inbox,
    aiCreditLow: approved && credit.data?.low === true,
    profileMissing: checklist.ready ? missing : 0,
  })
  const failed = approved && (reading.isError || today.isError)
  return {
    items,
    ready: sponsor.isSuccess && (!approved || (reading.isSuccess && today.isSuccess && checklist.ready
      && !(check && credit.isPending))),
    failed,
    retry: () => {
      void reading.refetch()
      void today.refetch()
    },
    review,
    today: today.data,
    conversation,
    inbox,
  }
}
