import { Button, cn, Label, notify, Skeleton, Textarea } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  closeConversation,
  CONVERSATIONS_QUERY,
  markRead,
  readConversations,
  readMessages,
  sendMessage,
} from '../../conversations/api'
import { MESSAGE_LENGTH } from '../../conversations/ids'
import { SPONSOR } from '../../messages'
import { useMySponsor } from '../../profile/api'
import { problemText } from '../../qb/problems'
import { aboutLine, when } from './format'
import { CONV_IDS } from './ids'
import './messages'
import { WithTip } from '../../infotip/InfoTip'

/** The thread's own keys, under the conversations' (so that a change there refreshes the list and the tab's count). */
const threadKey = (conversationId: string) => [...CONVERSATIONS_QUERY, 'thread', conversationId] as const

/**
 * The right column of board S18 (on a phone its own page): the taker's name and "答「发布」时问的 · 合格 N 分 · 层级",
 * "关闭对话", the messages (the taker's on the left, one's own on the right), and the reply box with its note. A
 * closed conversation is read-only: no "关闭对话" and no reply box (the board draws nothing more for it). Opening one marks it read.
 */
export function Thread({ conversationId, now }: { conversationId: string; now: Date }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const conversation = useQuery({ queryKey: threadKey(conversationId),
    queryFn: async () => (await readConversations({ conversationId }))[0] ?? null })
  const messages = useQuery({ queryKey: [...threadKey(conversationId), 'messages'],
    queryFn: () => readMessages(conversationId) })
  const refresh = () => queryClient.invalidateQueries({ queryKey: CONVERSATIONS_QUERY })
  // The taker's tier is a level of the Sponsor's own tier graph: else as they wrote it (their language).
  const own = useMySponsor().data?.language ?? null
  const unread = conversation.data?.unread === true
  useEffect(() => {
    if (!unread) return
    void markRead(conversationId).then(() => queryClient.invalidateQueries({ queryKey: CONVERSATIONS_QUERY }),
      () => undefined)
  }, [unread, conversationId, queryClient])
  const close = useMutation({ mutationFn: () => closeConversation(conversationId), onSuccess: () => {
    notify.success(t('conversations.closedDone'))
    void refresh()
  }, onError: (error) => notify.error(problemText(error)) })

  const frame = 'bg-card flex min-w-0 flex-[999_1_560px] flex-col rounded-2xl border'
  if (conversation.isPending || messages.isPending) {
    return (
      <section aria-busy className={frame} data-testid={CONV_IDS.thread}>
        <div className="flex flex-col gap-2 border-b px-5 py-4">
          <Skeleton className="h-[17px] w-32" />
          <Skeleton className="h-3 w-72 max-w-full" />
        </div>
        <div className="flex flex-col gap-3 p-5">
          <Skeleton className="h-11 w-3/5 rounded-2xl" />
          <Skeleton className="h-11 w-1/2 self-end rounded-2xl" />
        </div>
      </section>
    )
  }
  if (conversation.isError || messages.isError || !conversation.data) {
    return (
      <section className={frame} data-testid={CONV_IDS.thread}>
        <div role="status" className="flex items-center gap-3 p-5">
          <span className="text-muted-foreground flex-1 text-sm">
            {conversation.isError || messages.isError ? problemText(conversation.error ?? messages.error)
              : t('conversations.failed')}
          </span>
          <Button variant="outline" size="sm" onClick={() => {
            void conversation.refetch()
            void messages.refetch()
          }}>{t('conversations.retry')}</Button>
        </div>
      </section>
    )
  }
  const data = conversation.data
  const name = data.takerName ?? t('conversations.taker')
  const about = aboutLine(data, i18n.language, t, own)
  const open = data.status === 'OPEN'
  return (
    <section aria-label={t('conversations.threadLabel', { name })} className={frame} data-testid={CONV_IDS.thread}
      data-id={conversationId} data-status={data.status}>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 border-b px-5 py-4">
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-0.5">
          <h2 className="text-[17px] font-extrabold" data-testid={CONV_IDS.name}>{name}</h2>
          {about && <p className="text-muted-foreground text-[13px]" data-testid={CONV_IDS.about}>{about}</p>}
        </div>
        {open && (
          <Button variant="outline" className="border-qb-outline h-[38px] rounded-full px-3.5 text-sm"
            disabled={close.isPending} onClick={() => close.mutate()} data-testid={CONV_IDS.close}>
            {t('conversations.close')}
          </Button>
        )}
      </div>
      <ol aria-label={t('conversations.messages')} data-testid={CONV_IDS.messages}
        className="flex flex-1 flex-col gap-3 p-5">
        {messages.data.map((message) => {
          const mine = message.sender === 'SPONSOR'
          return (
            <li key={message.messageId} data-testid={CONV_IDS.message} data-sender={message.sender}
              className={cn('flex max-w-[72%] flex-col gap-1', mine ? 'items-end self-end' : 'items-start self-start')}>
              <span className={cn('rounded-[14px] px-3.5 py-2.5 text-[15px] leading-relaxed break-words whitespace-pre-wrap',
                mine ? 'bg-primary text-primary-foreground' : 'bg-accent')}>
                {message.body ?? <em>{t('conversations.erased')}</em>}
              </span>
              <span className="text-muted-foreground text-xs">
                {mine ? t('conversations.you') : name}{' · '}{when(message.createdAt, now, i18n.language, t, true)}
              </span>
            </li>
          )
        })}
      </ol>
      {open && <Reply conversationId={conversationId} name={name} onSent={refresh} />}
    </section>
  )
}

/** The reply box: the server checks the text (no addresses, so many a day) and says why not. */
function Reply({ conversationId, name, onSent }: { conversationId: string; name: string; onSent: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const [body, setBody] = useState('')
  const send = useMutation({
    mutationFn: () => sendMessage(conversationId, body),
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
    <form className="flex flex-col gap-2 border-t px-5 pt-3.5 pb-[18px]" onSubmit={submit}>
      <WithTip label={t('conversations.reply', { name })} tip={t('conversations.note')} testId="conversation-note">
        <Label htmlFor={`${id}-body`} className="text-sm font-bold">{t('conversations.reply', { name })}</Label>
      </WithTip>
      <Textarea id={`${id}-body`} value={body} maxLength={MESSAGE_LENGTH} rows={3}
        placeholder={t('conversations.hint')}
        onChange={(event) => setBody(event.target.value)} data-testid={CONV_IDS.body}
        className="rounded-xl text-[15px]" />
      {send.isError && (
        <p className="text-destructive text-sm" role="alert" data-testid={CONV_IDS.error}>{problemText(send.error)}</p>
      )}
      {/* S0i: the note is behind the ⓘ after the field's name; the send button stays on the right. */}
      <div className="flex items-center justify-end gap-2.5">
        <Button type="submit" className="h-[42px] px-5 text-[15px]"
          disabled={!body.trim() || send.isPending} data-testid={CONV_IDS.send}>{t('conversations.send')}</Button>
      </div>
    </form>
  )
}
