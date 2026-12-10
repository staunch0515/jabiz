import { runProcess, runQuery } from '@jabiz/client'
import { CONVERSATIONS_PATH } from '../shell/paths'
import { CONVERSATION_PROCESS, CONVERSATION_TEMPLATE } from './ids'

/*
 * The console's conversations with takers (Q82): typed by hand after `ConversationProcesses` and the templates
 * `qb.sponsor.conversations` / `-messages` / `-unread`. Only a taker opens one; the sponsor answers and
 * may close it. A taker shows by their profile's name, never their address or id.
 */

export const CONVERSATIONS_QUERY = ['qb', 'sponsor-conversations'] as const
/** The conversations' tab of the area "Takers" (F-F3, Q119a). */
export { CONVERSATIONS_PATH }

export type ConversationStatus = 'OPEN' | 'CLOSED'
export type Side = 'TAKER' | 'SPONSOR'

export const conversationPath = (conversationId: string) =>
  `${CONVERSATIONS_PATH}/${encodeURIComponent(conversationId)}`

/** The conversation of a path such as `/scholars/conversations/<id>`, or null for any other path. */
export function conversationOf(path: string): string | null {
  const match = /^\/scholars\/conversations\/([^/]+)$/.exec(path)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}

export interface ConversationRow {
  conversationId: string
  publicationId: string
  publicationName: string
  takerName: string | null
  status: ConversationStatus
  closedBy: 'TAKER' | 'SPONSOR' | 'SYSTEM' | null
  lastMessageAt: string
  lastSender: Side
  lastBody: string | null
  unread: boolean
  waitingReply: boolean
  /** The attempt the taker asked from (Q119e, board S18): its score and whether it passed; null when unknown. */
  score: number | null
  passed: boolean | null
  /** The taker's tier on the sponsor's tier graph, `{lang: text}` as JSON text (or plain text); null when none. */
  tierName: string | null
  /** P25: the publication's series and issue ("第 3 期"); null in no series. */
  series: string | null
  issueNo: number | null
}

export interface Message {
  messageId: string
  sender: Side
  body: string | null
  createdAt: string
}

type Row = Record<string, unknown>
const text = (value: unknown) => (value === null || value === undefined ? null : String(value))

/** The most conversations a list reads at once. */
const LIST_LIMIT = 200

function conversationRow(row: Row): ConversationRow {
  return {
    conversationId: String(row.conversationId),
    publicationId: String(row.publicationId),
    publicationName: String(row.publicationName ?? ''),
    series: row.series == null ? null : String(row.series),
    issueNo: row.issueNo == null ? null : Number(row.issueNo),
    takerName: text(row.takerName),
    status: String(row.status) as ConversationStatus,
    closedBy: text(row.closedBy) as ConversationRow['closedBy'],
    lastMessageAt: String(row.lastMessageAt ?? ''),
    lastSender: String(row.lastSender) as Side,
    lastBody: text(row.lastBody),
    unread: row.unread === true,
    waitingReply: row.waitingReply === true,
    score: row.score === null || row.score === undefined ? null : Number(row.score),
    passed: typeof row.passed === 'boolean' ? row.passed : null,
    tierName: text(row.tierName),
  }
}

export async function readConversations(only: { conversationId?: string; waiting?: boolean } = {})
  : Promise<ConversationRow[]> {
  const params: Row = {}
  if (only.conversationId) params.conversationId = only.conversationId
  if (only.waiting) params.waiting = true
  const page = await runQuery<Row>(CONVERSATION_TEMPLATE.conversations, { params, limit: LIST_LIMIT })
  return page.items.map(conversationRow)
}

/**
 * The open or the closed conversations (board S18's filters), those waiting for a reply first, then the newest, and
 * how many there are.
 */
export async function readConversationList(status: ConversationStatus)
  : Promise<{ rows: ConversationRow[]; total: number }> {
  const page = await runQuery<Row>(CONVERSATION_TEMPLATE.conversations, {
    params: {}, filters: [{ field: 'status', op: 'eq', value: status }],
    sorts: [{ field: 'waitingReply', asc: false }, { field: 'lastMessageAt', asc: false }],
    limit: LIST_LIMIT, count: true,
  })
  const rows = page.items.map(conversationRow)
  return { rows, total: page.total ?? rows.length }
}

export async function readMessages(conversationId: string): Promise<Message[]> {
  const page = await runQuery<Row>(CONVERSATION_TEMPLATE.messages, { params: { conversationId }, limit: 500 })
  return page.items.map((row) => ({
    messageId: String(row.messageId),
    sender: String(row.sender) as Side,
    body: text(row.body),
    createdAt: String(row.createdAt ?? ''),
  }))
}

export async function readUnreadConversations(): Promise<number> {
  const row = (await runQuery<Row>(CONVERSATION_TEMPLATE.unread, { params: {}, limit: 1 })).items[0]
  return Number(row?.unread ?? 0)
}

export const sendMessage = (conversationId: string, body: string) =>
  runProcess<{ conversationId: string; messageId: string }>(CONVERSATION_PROCESS.send, { conversationId, body })

export const closeConversation = (conversationId: string) =>
  runProcess<{ conversationId: string; status: ConversationStatus }>(CONVERSATION_PROCESS.close, { conversationId })

export const markRead = (conversationId: string) =>
  runProcess<{ conversationId: string; status: ConversationStatus }>(CONVERSATION_PROCESS.read, { conversationId })
