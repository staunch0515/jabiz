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
import { MessagesSquare } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { QB } from '../qb/messages'
import { problemText } from '../qb/problems'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { Link, navigate } from '../qb/router'
import { AreaHeader } from '../frame/AreaHeader'
import { EmptyState } from '../frame/EmptyState'
import { Loading, RowPlaceholder } from '../frame/Placeholder'
import { inboxWhen, useInboxTools } from '../inbox/InboxPage'

import '../frame/messages'
import {
  CONVERSATIONS_QUERY,
  conversationPath,
  openConversation,
  readBlocks,
  readConversations,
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

// T4c (㉒): one thread a Sponsor, in ThreadPage.tsx.
export { ConversationPage } from './ThreadPage'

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
