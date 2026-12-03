import { formatWhen } from '../qb/when'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  PageState,
  Textarea,
  cn,
  notify,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Flag, MessagesSquare } from 'lucide-react'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { QB } from '../qb/messages'
import { problemText } from '../qb/problems'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { Link, navigate } from '../qb/router'
import { AreaHeader } from '../frame/AreaHeader'
import { EmptyState } from '../frame/EmptyState'
import { SubHead } from '../frame/Header'
import { Loading, RowPlaceholder } from '../frame/Placeholder'
import { inboxWhen, useInboxTools } from '../inbox/InboxPage'

import '../frame/messages'
import { reportConversation } from '../report/api'
import { REPORT_NOTE_LENGTH } from '../report/ids'
import {
  blockSponsor,
  closeConversation,
  CONVERSATIONS_PATH,
  CONVERSATIONS_QUERY,
  conversationPath,
  markRead,
  openConversation,
  readBlocks,
  readConversations,
  readMessages,
  sendMessage,
  unblockSponsor,
  type Conversation,
} from './api'
import { MESSAGE_LENGTH } from './ids'

/**
 * The taker's conversations with sponsors (Q82; ⑪d, Q121d): each about one quiz, newest first, with the sponsor's
 * company and whether they wrote since; and the sponsors the taker blocked, to unblock.
 */
export function ConversationsPage() {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const [at] = useState(() => new Date().toISOString())
  const list = useQuery({ queryKey: [...CONVERSATIONS_QUERY, 'list'], queryFn: () => readConversations() })
  // ⑪d (Q121d review): the board's two buttons, as ⑪'s: read all the notifications, and their settings.
  const tools = useInboxTools()
  return (
    <div className="flex flex-col gap-4" data-testid="conversations">
      <AreaHeader area="messages" tab="conversations" title={t('frame.areas.messages')} actions={tools.buttons} />
      {tools.status}
      <p className="text-muted-foreground -mt-1 text-sm leading-normal" data-testid="conversations-intro">{t('conversation.list.intro')}</p>
      {list.isPending ? (
        // ⑦d: grey rows of the list's shape, not a spinner in the middle.
        <Loading><RowPlaceholder /></Loading>
      ) : list.isError ? (
        <PageState kind="error" description={problemText(list.error)}
          action={<Button variant="outline" onClick={() => void list.refetch()}>{tQb('retry')}</Button>} />
      ) : list.data.length === 0 ? (
        // Not drawn (Q121d, Q7): ⑦c's sentence, no button.
        <EmptyState title={t('conversation.list.emptyTitle')} description={t('conversation.list.emptyHint')}
          data-testid="conversations-empty" />
      ) : (
        <ul className="border-border -mx-4 -mt-1.5 flex flex-col border-t">
          {list.data.map((conversation) => <ConversationRow key={conversation.conversationId}
            conversation={conversation} at={at} />)}
        </ul>
      )}
      <BlockedSponsors />
    </div>
  )
}

/**
 * One conversation (⑪d): the sponsor's picture (40 px), "sponsor · when" with a green dot at the end for a new reply
 * or "ended" in a small box, the quiz it is about, and the last message (bold when new); a new one on a faint tint.
 */
function ConversationRow({ conversation, at }: { conversation: Conversation; at: string }) {
  const { t, i18n: { language } } = useTranslation(APP)
  const company = conversation.sponsorCompany || t('conversation.sponsor')
  return (
    <li className="border-border border-b">
      <Link to={conversationPath(conversation.conversationId)} data-testid="conversation-row"
        data-unread={conversation.unread ? 'true' : 'false'}
        className={cn('hover:bg-accent/60 flex gap-2.5 px-3.5 py-3', conversation.unread && 'bg-accent/40')}>
        <SponsorPicture avatar={null} name={company} />
        <span className="flex min-w-0 flex-1 flex-col gap-[3px] text-[15px]">
          <span className="flex min-w-0 items-center gap-1 whitespace-nowrap">
            <span className="truncate font-bold">{company}</span>
            <time dateTime={conversation.lastMessageAt} title={formatWhen(conversation.lastMessageAt)}
              className="text-muted-foreground shrink-0">· {inboxWhen(conversation.lastMessageAt, at, language, t('inbox.yesterday'))}</time>
            {conversation.unread ? (
              <span className="bg-primary ml-auto size-2 shrink-0 rounded-full" role="img"
                aria-label={t('conversation.list.new')} data-testid="conversation-unread" />
            ) : conversation.status === 'CLOSED' && (
              <span className="border-border text-muted-foreground ml-auto shrink-0 rounded-full border px-2 text-xs leading-[18px]"
                data-testid="conversation-ended">{t('conversation.list.closed')}</span>
            )}
          </span>
          <span className="text-muted-foreground truncate text-[13px]">
            {t('conversation.list.about', { name: conversation.publicationName })}
          </span>
          {conversation.lastBody && (
            <span className={cn('line-clamp-2 leading-[1.45]', conversation.unread && 'font-bold')}>{conversation.lastBody}</span>
          )}
        </span>
      </Link>
    </li>
  )
}

/** The sponsors the taker blocked (D-Q82-6): unblocking lets them write again (and the taker reopen). */
function BlockedSponsors() {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const blocks = useQuery({ queryKey: [...CONVERSATIONS_QUERY, 'blocks'], queryFn: readBlocks })
  const unblock = useMutation({
    mutationFn: unblockSponsor,
    onSuccess: () => {
      notify.success(t('conversation.blocked.removed'))
      void queryClient.invalidateQueries({ queryKey: CONVERSATIONS_QUERY })
    },
    onError: (error) => notify.error(problemText(error)),
  })
  if (!blocks.data || blocks.data.length === 0) return null
  return (
    <section aria-labelledby="conversation-blocks-title" className="-mx-4 flex flex-col" data-testid="conversation-blocks">
      <h2 id="conversation-blocks-title" className="text-muted-foreground px-3.5 pt-1.5 pb-1.5 text-[13px] font-bold">
        {t('conversation.blocked.title')}
      </h2>
      <ul className="divide-border border-border flex flex-col divide-y border-y">
        {blocks.data.map((block) => (
          <li key={block.blockId} className="flex items-center gap-2.5 px-3.5 py-2.5" data-testid="conversation-block">
            <SponsorPicture avatar={null} name={block.sponsorCompany || t('conversation.sponsor')} />
            <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{block.sponsorCompany || t('conversation.sponsor')}</span>
            <Button variant="outline" disabled={unblock.isPending} className="h-[34px] rounded-full px-3.5 text-sm font-bold"
              onClick={() => unblock.mutate(block.blockId)} data-testid="conversation-unblock">
              {t('conversation.blocked.unblock')}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * One conversation (Q82): the messages in order (the taker's on one side, the sponsor's on the other), a box to
 * write, and closing, reporting and blocking. Opening it marks it read.
 */
export function ConversationPage({ conversationId }: { conversationId: string }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const queryClient = useQueryClient()
  const key = [...CONVERSATIONS_QUERY, 'one', conversationId]
  const conversation = useQuery({ queryKey: key, queryFn: async () =>
    (await readConversations({ conversationId }))[0] ?? null })
  const messages = useQuery({ queryKey: [...key, 'messages'], queryFn: () => readMessages(conversationId) })
  const unread = conversation.data?.unread === true
  useEffect(() => {
    if (!unread) return
    void markRead(conversationId).then(() => queryClient.invalidateQueries({ queryKey: CONVERSATIONS_QUERY }),
      () => undefined)
  }, [unread, conversationId, queryClient])
  if (conversation.isPending || messages.isPending) return <PageState kind="loading" />
  if (conversation.isError || messages.isError) {
    return <PageState kind="error" description={problemText(conversation.error ?? messages.error)}
      action={<Button variant="outline" onClick={() => {
        void conversation.refetch()
        void messages.refetch()
      }}>{tQb('retry')}</Button>} />
  }
  const data = conversation.data
  if (!data) return <PageState kind="notFound" titleAs="h1" description={tQb('notFound')} />
  const refresh = () => queryClient.invalidateQueries({ queryKey: CONVERSATIONS_QUERY })
  return (
    <section className="flex flex-col gap-4" aria-labelledby="conversation-title" data-testid="conversation">
      {/* Q113 X6 (2026-11-28): x.com's head of a conversation, "← the sponsor"; the quiz it is about under it. */}
      <SubHead title={data.sponsorCompany || t('conversation.sponsor')} id="conversation-title"
        back={{ to: CONVERSATIONS_PATH, label: t('conversation.list.title') }} />
      <p className="sr-only" data-testid="conversation-sponsor">{data.sponsorCompany || t('conversation.sponsor')}</p>
      <Link to={`/p/${data.publicationId}`} className="text-primary self-start text-[15px] leading-5 underline-offset-4 hover:underline"
        data-testid="conversation-publication">{data.publicationName}</Link>
      <p className="text-muted-foreground text-[13px] leading-4">{t('conversation.notice')}</p>
      <ol className="flex flex-col gap-2" aria-label={t('conversation.messages')} data-testid="conversation-messages">
        {messages.data.map((message) => {
          const mine = message.sender === 'TAKER'
          return (
            <li key={message.messageId} data-testid="conversation-message" data-sender={message.sender}
              className={cn('flex max-w-[85%] flex-col gap-1 rounded-[16px] px-4 py-2',
                mine ? 'bg-accent self-end' : 'bg-muted self-start')}>
              <span className="text-muted-foreground text-[13px] leading-4">
                {mine ? t('conversation.you') : data.sponsorCompany || t('conversation.sponsor')}
                {' · '}{formatWhen(message.createdAt)}
              </span>
              <span className="text-[15px] leading-5 whitespace-pre-wrap break-words">
                {message.body ?? <em className="text-muted-foreground">{t('conversation.erased')}</em>}
              </span>
            </li>
          )
        })}
      </ol>
      {data.status === 'OPEN' ? (
        <Composer onSend={(body) => sendMessage(conversationId, body)} onSent={refresh} />
      ) : (
        <div className="border-border -mx-4 flex flex-col gap-2 border-t px-4 pt-3" data-testid="conversation-closed">
          <p className="text-[15px] leading-5">{t(`conversation.closedBy.${data.closedBy ?? 'TAKER'}`)}</p>
          <Composer label={t('conversation.reopen')} onSend={(body) => openConversation(data.publicationId, body)}
            onSent={refresh} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {data.status === 'OPEN' && <CloseButton conversationId={conversationId} onDone={refresh} />}
        <ReportConversation publicationId={data.publicationId} conversationId={conversationId} />
        <BlockButton conversationId={conversationId} company={data.sponsorCompany} onDone={refresh} />
      </div>
    </section>
  )
}

/** The box to write in: the server checks the text (no addresses, so many a day) and says why not. */
function Composer({ onSend, onSent, label }: { onSend: (body: string) => Promise<unknown>; onSent: () => void;
  label?: string }) {
  const { t } = useTranslation(APP)
  const id = useId()
  const [body, setBody] = useState('')
  const send = useMutation({
    mutationFn: () => onSend(body),
    onSuccess: () => {
      setBody('')
      onSent()
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (body.trim()) send.mutate()
  }
  return (
    <form className="flex flex-col gap-2" onSubmit={submit} data-testid="conversation-composer">
      <Label htmlFor={`${id}-body`}>{label ?? t('conversation.write')}</Label>
      <Textarea id={`${id}-body`} value={body} maxLength={MESSAGE_LENGTH} rows={3}
        onChange={(event) => setBody(event.target.value)} data-testid="conversation-body" />
      <p className="text-muted-foreground text-[13px] leading-4">{t('conversation.plainText')}</p>
      {send.isError && (
        <p className="text-destructive text-sm" role="alert" data-testid="conversation-error">{problemText(send.error)}</p>
      )}
      <Button type="submit" className="self-end" disabled={!body.trim() || send.isPending}
        data-testid="conversation-send">{t('conversation.send')}</Button>
    </form>
  )
}

/** A confirmation dialog around one action. */
function Confirm({ trigger, title, description, action, testId, onConfirm, pending }: {
  trigger: string; title: string; description: string; action: string; testId: string; onConfirm: () => void;
  pending: boolean }) {
  const { t } = useTranslation(APP)
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} data-testid={`${testId}-open`}>
        {trigger}
      </Button>
      <DialogContent data-testid={`${testId}-dialog`}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t('report.cancel')}</Button>
          <Button type="button" disabled={pending} data-testid={`${testId}-confirm`} onClick={() => {
            onConfirm()
            setOpen(false)
          }}>{action}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function CloseButton({ conversationId, onDone }: { conversationId: string; onDone: () => void }) {
  const { t } = useTranslation(APP)
  const close = useMutation({ mutationFn: () => closeConversation(conversationId), onSuccess: onDone,
    onError: (error) => notify.error(problemText(error)) })
  return <Confirm trigger={t('conversation.close')} title={t('conversation.closeTitle')}
    description={t('conversation.closeHint')} action={t('conversation.close')} testId="conversation-close"
    pending={close.isPending} onConfirm={() => close.mutate()} />
}

function BlockButton({ conversationId, company, onDone }: { conversationId: string; company: string;
  onDone: () => void }) {
  const { t } = useTranslation(APP)
  const block = useMutation({
    mutationFn: () => blockSponsor(conversationId),
    onSuccess: () => {
      notify.success(t('conversation.blocked.done'))
      onDone()
    },
    onError: (error) => notify.error(problemText(error)),
  })
  return <Confirm trigger={t('conversation.block')} title={t('conversation.blockTitle', { company })}
    description={t('conversation.blockHint')} action={t('conversation.block')} testId="conversation-block"
    pending={block.isPending} onConfirm={() => block.mutate()} />
}

/** Reports what the sponsor wrote (reason MESSAGE, naming the conversation) to the quiz's reviewers. */
function ReportConversation({ publicationId, conversationId }: { publicationId: string; conversationId: string }) {
  const { t } = useTranslation(APP)
  const id = useId()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const send = useMutation({
    mutationFn: () => reportConversation(publicationId, conversationId, note),
    onSuccess: () => {
      notify.success(t('report.sent'))
      setOpen(false)
      setNote('')
    },
  })
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) send.reset() }}>
      <Button type="button" variant="ghost" size="sm" className="text-muted-foreground"
        onClick={() => setOpen(true)} data-testid="conversation-report-open">
        <Flag aria-hidden className="size-4" />
        {t('conversation.report')}
      </Button>
      <DialogContent data-testid="conversation-report-dialog">
        <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); send.mutate() }}>
          <DialogHeader>
            <DialogTitle>{t('conversation.report')}</DialogTitle>
            <DialogDescription>{t('conversation.reportHint')}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-note`}>{t('report.note')}</Label>
            <Textarea id={`${id}-note`} value={note} maxLength={REPORT_NOTE_LENGTH} rows={3}
              onChange={(event) => setNote(event.target.value)} data-testid="conversation-report-note" />
          </div>
          {send.isError && <p className="text-destructive text-sm" role="alert">{problemText(send.error)}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t('report.cancel')}</Button>
            <Button type="submit" disabled={send.isPending} data-testid="conversation-report-send">
              {t('report.send')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The result page's way to the sponsor (Q82, D-Q82-3): "Contact the sponsor" writes the first message and opens the
 * conversation; once there is one, "View the conversation". Shown for a completed attempt of a sponsor's quiz.
 */
export function ContactSponsor({ publicationId, company }: { publicationId: string; company: string | null }) {
  const { t } = useTranslation(APP)
  const id = useId()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [body, setBody] = useState('')
  const existing = useQuery({ queryKey: [...CONVERSATIONS_QUERY, 'about', publicationId],
    queryFn: async () => (await readConversations({ publicationId }))[0] ?? null })
  const send = useMutation({
    mutationFn: () => openConversation(publicationId, body),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: CONVERSATIONS_QUERY })
      setOpen(false)
      navigate(conversationPath(result.conversationId))
    },
  })
  if (existing.isPending || existing.isError) return null
  if (existing.data) {
    return (
      <Button asChild variant="outline" data-testid="result-contact-sponsor" data-existing="true">
        <Link to={conversationPath(existing.data.conversationId)}>
          <MessagesSquare aria-hidden className="size-4" />
          {t('conversation.view')}
        </Link>
      </Button>
    )
  }
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) send.reset() }}>
      <Button type="button" variant="outline" onClick={() => setOpen(true)} data-testid="result-contact-sponsor">
        <MessagesSquare aria-hidden className="size-4" />
        {t('conversation.contact')}
      </Button>
      <DialogContent data-testid="contact-sponsor-dialog">
        <form className="flex flex-col gap-4" onSubmit={(event) => {
          event.preventDefault()
          if (body.trim()) send.mutate()
        }}>
          <DialogHeader>
            <DialogTitle>{t('conversation.contactTitle', { company: company || t('conversation.sponsor') })}</DialogTitle>
            <DialogDescription>{t('conversation.contactHint')}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-body`}>{t('conversation.write')}</Label>
            <Textarea id={`${id}-body`} value={body} maxLength={MESSAGE_LENGTH} rows={4}
              onChange={(event) => setBody(event.target.value)} data-testid="contact-sponsor-body" />
            <p className="text-muted-foreground text-[13px] leading-4">{t('conversation.plainText')}</p>
          </div>
          {send.isError && (
            <p className="text-destructive text-sm" role="alert" data-testid="contact-sponsor-error">
              {problemText(send.error)}</p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t('report.cancel')}</Button>
            <Button type="submit" disabled={!body.trim() || send.isPending} data-testid="contact-sponsor-send">
              {t('conversation.send')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
