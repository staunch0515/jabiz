import { runProcess, runQuery } from '@jabiz/client'
import { CONVERSATION_PROCESS, CONVERSATION_TEMPLATE } from './ids'

/*
 * The app's conversations with sponsors (Q82): typed by hand after `ConversationProcesses` (OpenInput, SendInput,
 * MessageOutput, StatusOutput, BlockOutput) and the templates `qb.app.conversations` / `-messages` / `-blocks` /
 * `-unread`. The server decides who may write and what (plain text without addresses, so many a day); the pages show
 * its answers. The sponsor appears as their company, never as a person.
 */

export const CONVERSATIONS_PATH = '/conversations'
export const CONVERSATIONS_QUERY = ['qb', 'conversations'] as const

export type ConversationStatus = 'OPEN' | 'CLOSED'
export type Side = 'TAKER' | 'SPONSOR'

export const conversationPath = (conversationId: string) =>
  `${CONVERSATIONS_PATH}/${encodeURIComponent(conversationId)}`

/** The conversation of a path such as `/conversations/<id>`, or null for any other path. */
export function conversationOf(path: string): string | null {
  const match = /^\/conversations\/([^/]+)$/.exec(path)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}

export interface Conversation {
  conversationId: string
  publicationId: string
  publicationName: string
  sponsorCompany: string
  /** T4c (㉒'s head): the Sponsor's picture and published page, when they have them. */
  sponsorAvatar: string | null
  sponsorHandle: string | null
  status: ConversationStatus
  closedBy: 'TAKER' | 'SPONSOR' | 'SYSTEM' | null
  lastMessageAt: string
  lastSender: Side
  lastBody: string | null
  unread: boolean
}

export interface Message {
  messageId: string
  sender: Side
  /** Null when its writer's account was erased. */
  body: string | null
  createdAt: string
}

export interface Block {
  blockId: string
  sponsorCompany: string
  createdAt: string
}

type Row = Record<string, unknown>
const text = (value: unknown) => (value === null || value === undefined ? null : String(value))

function conversationOfRow(row: Row): Conversation {
  return {
    conversationId: String(row.conversationId),
    publicationId: String(row.publicationId),
    publicationName: String(row.publicationName ?? ''),
    sponsorCompany: String(row.sponsorCompany ?? ''),
    sponsorAvatar: text(row.sponsorAvatar),
    sponsorHandle: text(row.sponsorHandle),
    status: String(row.status) as ConversationStatus,
    closedBy: text(row.closedBy) as Conversation['closedBy'],
    lastMessageAt: String(row.lastMessageAt ?? ''),
    lastSender: String(row.lastSender) as Side,
    lastBody: text(row.lastBody),
    unread: row.unread === true,
  }
}

/** The taker's conversations, newest first; only the one about a quiz, or only one, when given. */
export async function readConversations(only: { publicationId?: string; conversationId?: string } = {})
  : Promise<Conversation[]> {
  const params: Row = {}
  if (only.publicationId) params.publicationId = only.publicationId
  if (only.conversationId) params.conversationId = only.conversationId
  const page = await runQuery<Row>(CONVERSATION_TEMPLATE.conversations, { params, limit: 100 })
  return page.items.map(conversationOfRow)
}

/** One message of the thread with a Sponsor (㉒, T4c), with the quiz its conversation is about. */
export interface ThreadMessage extends Message {
  conversationId: string
  publicationId: string
  publicationName: string
  cover: string | null
}

/** How many messages a page of the thread reads; older ones are read as the taker scrolls up. */
export const THREAD_PAGE = 30

/**
 * The messages of every conversation the taker has with the Sponsor of the one given, newest first (one thread a
 * Sponsor, T4c); `before` the oldest one shown for the page before it.
 */
export async function readThread(conversationId: string, before?: ThreadMessage): Promise<ThreadMessage[]> {
  const params: Row = { conversationId }
  if (before) {
    params.before = before.createdAt
    params.beforeId = before.messageId
  }
  const page = await runQuery<Row>(CONVERSATION_TEMPLATE.thread, { params, limit: THREAD_PAGE })
  return page.items.map((row) => ({
    messageId: String(row.messageId),
    conversationId: String(row.conversationId),
    publicationId: String(row.publicationId),
    publicationName: String(row.publicationName ?? ''),
    cover: text(row.cover),
    sender: String(row.sender) as Side,
    body: text(row.body),
    createdAt: String(row.createdAt ?? ''),
  }))
}

export async function readBlocks(): Promise<Block[]> {
  const page = await runQuery<Row>(CONVERSATION_TEMPLATE.blocks, { params: {}, limit: 100 })
  return page.items.map((row) => ({
    blockId: String(row.blockId),
    sponsorCompany: String(row.sponsorCompany ?? ''),
    createdAt: String(row.createdAt ?? ''),
  }))
}

/** How many conversations have a sponsor's message the taker has not read. */
export async function readConversationsUnread(): Promise<number> {
  const row = (await runQuery<Row>(CONVERSATION_TEMPLATE.unread, { params: {}, limit: 1 })).items[0]
  return Number(row?.unread ?? 0)
}

export interface MessageResult {
  conversationId: string
  messageId: string | null
  created: boolean
}

export const openConversation = (publicationId: string, body: string) =>
  runProcess<MessageResult>(CONVERSATION_PROCESS.open, { publicationId, body })

export const sendMessage = (conversationId: string, body: string) =>
  runProcess<MessageResult>(CONVERSATION_PROCESS.send, { conversationId, body })

export const closeConversation = (conversationId: string) =>
  runProcess<{ conversationId: string; status: ConversationStatus }>(CONVERSATION_PROCESS.close, { conversationId })

export const markRead = (conversationId: string) =>
  runProcess<{ conversationId: string; status: ConversationStatus }>(CONVERSATION_PROCESS.read, { conversationId })

export const blockSponsor = (conversationId: string) =>
  runProcess<{ blockId: string; closed: number }>(CONVERSATION_PROCESS.block, { conversationId })

export const unblockSponsor = (blockId: string) =>
  runProcess<{ blockId: null; closed: number }>(CONVERSATION_PROCESS.unblock, { blockId })
