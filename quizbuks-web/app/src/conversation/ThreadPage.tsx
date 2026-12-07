import { i18n } from '@jabiz/client'
import {
  Button,
  Label,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  Skeleton,
  Textarea,
  cn,
  notify,
} from '@jabiz/ui'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Ban, Flag, LoaderCircle, MessageSquareOff, MoreHorizontal } from 'lucide-react'
import { Fragment, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import '../inbox/messages'
import { QB } from '../qb/messages'
import { problemText } from '../qb/problems'
import { FileImage } from '../qb/FileImage'
import { LazyImage } from '../qb/view/LazyImage'
import { CoverPlaceholder } from '../qb/Illustrations'
import { Link } from '../qb/router'
import { formatWhen } from '../qb/when'
import { useClaimHead, useHideNav } from '../frame/Header'
import { Loading } from '../frame/Placeholder'
import { readPublicSponsorPage } from '../share/api'
import { reportConversation } from '../report/api'
import { REPORT_NOTE_LENGTH } from '../report/ids'
import { SheetHandle, SHEET_CLASS } from '../report/ReportSheet'
import {
  blockSponsor,
  closeConversation,
  CONVERSATIONS_QUERY,
  markRead,
  openConversation,
  readConversations,
  readThread,
  sendMessage,
  THREAD_PAGE,
  type Conversation,
  type ThreadMessage,
} from './api'
import { MESSAGE_LENGTH } from './ids'

/**
 * The taker's thread with a Sponsor (T4c, board ㉒ 和发起方的对话): the data stays one conversation a quiz (Q82), the
 * page shows every conversation the taker has with that Sponsor as one thread. The head is the Sponsor (→ their page,
 * ㉑) with ···; then the messages oldest at the top, older ones read as the taker scrolls up ("正在加载更早的消息"),
 * a date between days, a card "关于「…」" where the talk turns to another quiz, the taker's bubbles dark green on the
 * right and the Sponsor's grey on the left, the time under the last group; "发消息" and a round send pinned at the
 * bottom. Writing goes to the latest conversation: into it when open, else it opens it again (as before). Opening
 * the page marks every conversation of the thread read. No bar of the frame's, no ‹ (the requester, 2026-12-01).
 */
export function ConversationPage({ conversationId }: { conversationId: string }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  useClaimHead()
  useHideNav()
  const queryClient = useQueryClient()
  const [at] = useState(() => new Date().toISOString())
  // The taker's conversations (the list's own read): the head's Sponsor, and each conversation's state.
  const list = useQuery({ queryKey: [...CONVERSATIONS_QUERY, 'list'], queryFn: () => readConversations() })
  const thread = useInfiniteQuery({
    queryKey: [...CONVERSATIONS_QUERY, 'thread', conversationId],
    queryFn: ({ pageParam }) => readThread(conversationId, pageParam ?? undefined),
    initialPageParam: null as ThreadMessage | null,
    getNextPageParam: (last) => (last.length < THREAD_PAGE ? undefined : last[last.length - 1]),
  })
  const anchor = list.data?.find((c) => c.conversationId === conversationId) ?? null
  const handle = anchor?.sponsorHandle ?? null
  const language = i18n.language.slice(0, 2)
  const page = useQuery({ queryKey: ['qb', 'sponsor-page', handle, [language]],
    queryFn: () => readPublicSponsorPage(handle!, [language]), enabled: !!handle, retry: false })

  // Oldest first on the screen; the newest message names the conversation written to next.
  const messages = (thread.data?.pages.flat() ?? []).slice().reverse()
  const ids = new Set(messages.map((m) => m.conversationId))
  ids.add(conversationId)
  const mine = (list.data ?? []).filter((c) => ids.has(c.conversationId))
  const latestId = messages.at(-1)?.conversationId ?? conversationId
  const latest = mine.find((c) => c.conversationId === latestId) ?? anchor

  // Reading the page reads the whole thread: every conversation in it with a reply not read yet.
  const unread = mine.filter((c) => c.unread).map((c) => c.conversationId).join(',')
  useEffect(() => {
    if (!unread) return
    void Promise.all(unread.split(',').map((id) => markRead(id)))
      .then(() => queryClient.invalidateQueries({ queryKey: CONVERSATIONS_QUERY }), () => undefined)
  }, [unread, queryClient])

  // At the newest message on opening and after writing; older pages keep the place of what was on the screen.
  const end = useRef<HTMLDivElement>(null)
  const newest = messages.at(-1)?.messageId
  useEffect(() => {
    if (newest) end.current?.scrollIntoView({ block: 'end' })
  }, [newest])
  const top = useRef<HTMLDivElement>(null)
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = thread
  useEffect(() => {
    const node = top.current
    if (!node || !hasNextPage || typeof IntersectionObserver === 'undefined') return
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !isFetchingNextPage) {
        const height = document.documentElement.scrollHeight
        void fetchNextPage().then(() => window.scrollBy(0, document.documentElement.scrollHeight - height))
      }
    })
    watcher.observe(node)
    return () => watcher.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  const company = anchor?.sponsorCompany || t('conversation.sponsor')
  const refresh = () => queryClient.invalidateQueries({ queryKey: CONVERSATIONS_QUERY })
  const failed = list.isError || thread.isError
  if (list.isSuccess && !anchor) {
    return (
      <p className="text-muted-foreground py-10 text-center text-[15px]" data-testid="conversation-missing">
        {tQb('notFound')}</p>
    )
  }
  return (
    <section className="flex min-h-[calc(100dvh-2rem)] flex-col" aria-labelledby="conversation-title"
      data-testid="conversation">
      <ThreadHead company={company} avatar={anchor?.sponsorAvatar ?? null} handle={handle}
        headline={page.data?.headline ?? null} pending={!anchor}
        menu={anchor && latest ? <ThreadMenu latest={latest} company={company} onDone={refresh} /> : null} />
      <div className="flex flex-1 flex-col gap-2.5 pt-2 pb-3.5">
        {failed ? (
          <div className="flex flex-col items-center gap-3 py-10" data-testid="conversation-failed">
            <p className="text-muted-foreground text-[15px]">
              {problemText(list.error ?? thread.error) || t('conversation.thread.failed')}</p>
            <Button variant="outline" className="rounded-full" onClick={() => {
              void list.refetch()
              void thread.refetch()
            }}>{tQb('retry')}</Button>
          </div>
        ) : thread.isPending ? (
          // ⑦d: grey bubbles of the thread's shape, not a spinner in the middle.
          <Loading data-testid="conversation-loading"><BubblesPlaceholder /></Loading>
        ) : (
          <>
            <div ref={top} aria-hidden={!isFetchingNextPage} />
            {isFetchingNextPage && (
              <span role="status" className="text-muted-foreground flex items-center gap-1.5 self-center text-xs"
                data-testid="conversation-older">
                <LoaderCircle aria-hidden className="size-3.5 animate-spin" />{t('conversation.thread.olderLoading')}
              </span>
            )}
            <ol className="flex flex-col gap-2.5" aria-label={t('conversation.messages')}
              data-testid="conversation-messages">
              {messages.map((message, i) => {
                const before = messages[i - 1]
                const after = messages[i + 1]
                const day = dayLabel(message.createdAt, at, language, t('conversation.thread.today'),
                  t('inbox.yesterday'))
                const newDay = !before || dayLabel(before.createdAt, at, language, '', '') !==
                  dayLabel(message.createdAt, at, language, '', '')
                const newQuiz = !before || before.conversationId !== message.conversationId
                const lastOfAll = !after
                return (
                  <Fragment key={message.messageId}>
                    {newDay && <DayDivider label={day} />}
                    {newQuiz && <AboutCard message={message} />}
                    <Bubble message={message} company={company} />
                    {lastOfAll && (
                      <li className={cn('text-muted-foreground text-xs',
                        message.sender === 'TAKER' ? 'self-end' : 'self-start')} data-testid="conversation-time">
                        <time dateTime={message.createdAt} title={formatWhen(message.createdAt)}>
                          {timeOf(message.createdAt, language)}</time>
                      </li>
                    )}
                  </Fragment>
                )
              })}
            </ol>
            <div ref={end} />
          </>
        )}
      </div>
      {latest && <Composer latest={latest} onSent={refresh} />}
    </section>
  )
}

/** ㉒'s head: the Sponsor's picture (52 px), name and headline, all to their page (㉑) when they have one; ···. */
function ThreadHead({ company, avatar, handle, headline, pending, menu }: { company: string; avatar: string | null
  handle: string | null; headline: string | null; pending: boolean; menu: ReactNode }) {
  const who = (
    <>
      {pending ? <Skeleton className="size-13 shrink-0 rounded-full" />
        : avatar ? <FileImage fileId={avatar} variant="w128" alt="" className="size-13 shrink-0 rounded-full object-cover" />
        : <span aria-hidden className="bg-primary text-primary-foreground flex size-13 shrink-0 items-center justify-center rounded-full text-[20px] font-bold">
          {company.trim().charAt(0).toUpperCase()}</span>}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        {pending ? <Skeleton className="h-5 w-32" /> : (
          <h1 id="conversation-title" data-slot="page-title" tabIndex={-1} data-testid="conversation-sponsor"
            className="truncate text-[19px] leading-6 font-extrabold outline-none">{company}</h1>
        )}
        {headline && <span className="text-muted-foreground truncate text-[14px] leading-5"
          data-testid="conversation-headline">{headline}</span>}
      </span>
    </>
  )
  return (
    <div className="bg-background sticky top-0 z-10 -mx-4 flex items-center gap-2 pt-2.5 pr-2 pb-1 pl-3.5">
      {handle
        ? <Link to={`/s/${encodeURIComponent(handle)}`} data-testid="conversation-head"
          className="flex min-w-0 flex-1 items-center gap-2">{who}</Link>
        : <div className="flex min-w-0 flex-1 items-center gap-2" data-testid="conversation-head">{who}</div>}
      {menu}
    </div>
  )
}

/** Grey bubbles while the thread is read (⑦d). */
function BubblesPlaceholder() {
  return (
    <div className="flex flex-col gap-2.5">
      <Skeleton className="h-4 w-20 self-center" />
      <Skeleton className="h-12 w-[300px] max-w-full self-center rounded-[12px]" />
      <Skeleton className="h-11 w-48 self-end rounded-[18px]" />
      <Skeleton className="h-11 w-56 self-start rounded-[18px]" />
      <Skeleton className="h-11 w-40 self-start rounded-[18px]" />
    </div>
  )
}

/** The day between messages: 今天, 昨天, a date this year without the year, else with it. */
export function dayLabel(time: string, at: string, language: string, today: string, yesterday: string): string {
  const day = new Date(time)
  const now = new Date(at)
  if (Number.isNaN(day.getTime())) return ''
  if (day.toDateString() === now.toDateString()) return today || day.toDateString()
  const before = new Date(now)
  before.setDate(now.getDate() - 1)
  if (day.toDateString() === before.toDateString()) return yesterday || day.toDateString()
  return new Intl.DateTimeFormat(language, day.getFullYear() === now.getFullYear()
    ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' }).format(day)
}

function timeOf(time: string, language: string) {
  return new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(time))
}

function DayDivider({ label }: { label: string }) {
  return (
    <li className="text-muted-foreground my-1 flex items-center gap-2.5 text-xs" data-testid="conversation-day">
      <span aria-hidden className="bg-border h-px flex-1" />{label}<span aria-hidden className="bg-border h-px flex-1" />
    </li>
  )
}

/** "关于「…」": the quiz the next messages are about, its cover small, to its page. */
function AboutCard({ message }: { message: ThreadMessage }) {
  const { t } = useTranslation(APP)
  return (
    <li className="self-center">
      <Link to={`/p/${encodeURIComponent(message.publicationId)}`} data-testid="conversation-about"
        className="border-border hover:bg-accent/60 flex w-[300px] max-w-full items-center gap-2.5 rounded-[12px] border px-2.5 py-2">
        <span className="relative h-8 w-14 shrink-0 overflow-hidden rounded-[6px]">
          {message.cover
            ? <LazyImage fileId={message.cover} variant="w320" alt="" publicFile className="absolute inset-0 size-full" />
            : <CoverPlaceholder seed={message.publicationId} className="absolute inset-0 size-full" />}
        </span>
        <span className="text-muted-foreground min-w-0 truncate text-[13px]">
          {t('conversation.list.about', { name: message.publicationName })}</span>
      </Link>
    </li>
  )
}

function Bubble({ message, company }: { message: ThreadMessage; company: string }) {
  const { t } = useTranslation(APP)
  const mine = message.sender === 'TAKER'
  return (
    <li data-testid="conversation-message" data-sender={message.sender}
      className={cn('max-w-[260px] px-3.5 py-2.5 text-[15px] leading-normal break-words whitespace-pre-wrap',
        mine ? 'bg-primary text-primary-foreground self-end rounded-[18px_18px_4px_18px]'
          : 'bg-muted self-start rounded-[18px_18px_18px_4px]')}>
      <span className="sr-only">{mine ? t('conversation.you') : company}{' · '}{formatWhen(message.createdAt)}{': '}</span>
      {message.body ?? <em className={mine ? 'opacity-80' : 'text-muted-foreground'}>{t('conversation.erased')}</em>}
    </li>
  )
}

/**
 * "发消息" and the round send, pinned at the bottom (㉒). Into the latest conversation while it is open; else the
 * message opens it again, as the old page's box under "你关闭了这个对话" did (the server says when it may not).
 */
function Composer({ latest, onSent }: { latest: Conversation; onSent: () => void }) {
  const { t } = useTranslation(APP)
  const id = useId()
  const [body, setBody] = useState('')
  const send = useMutation({
    mutationFn: () => latest.status === 'OPEN' ? sendMessage(latest.conversationId, body)
      : openConversation(latest.publicationId, body),
    onSuccess: () => {
      setBody('')
      onSent()
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (body.trim() && !send.isPending) send.mutate()
  }
  return (
    <div className="border-border bg-background sticky bottom-0 -mx-4 flex flex-col gap-1.5 border-t px-3 pt-2.5 pb-[max(env(safe-area-inset-bottom),1.375rem)]">
      {latest.status === 'CLOSED' && (
        <p className="text-muted-foreground px-1 text-[13px]" data-testid="conversation-closed">
          {t(`conversation.closedBy.${latest.closedBy ?? 'TAKER'}`)}{' '}{t('conversation.reopen')}</p>
      )}
      {send.isError && (
        <p className="text-destructive px-1 text-[13px]" role="alert" data-testid="conversation-error">
          {problemText(send.error)}</p>
      )}
      <form className="flex items-center gap-2" onSubmit={submit} data-testid="conversation-composer">
        <Label htmlFor={`${id}-body`} className="sr-only">{t('conversation.thread.label')}</Label>
        <input id={`${id}-body`} value={body} maxLength={MESSAGE_LENGTH} placeholder={t('conversation.thread.placeholder')}
          onChange={(event) => setBody(event.target.value)} data-testid="conversation-body" autoComplete="off"
          className="border-input bg-background placeholder:text-muted-foreground focus-visible:ring-ring h-[42px] min-w-0 flex-1 rounded-full border px-4 text-[15px] outline-none focus-visible:ring-2" />
        <Button type="submit" size="icon" aria-label={t('conversation.send')} disabled={!body.trim() || send.isPending}
          className="size-[42px] shrink-0 rounded-full" data-testid="conversation-send">
          <ArrowRight aria-hidden className="size-[18px]" />
        </Button>
      </form>
    </div>
  )
}

type Step = 'menu' | 'block' | 'close' | 'report' | null

/**
 * ···: a sheet from the bottom (as ㉓'s menu): 屏蔽 the Sponsor, 关闭对话 while the latest one is open (kept from the
 * old page), 举报 in red; each of the three asks again in the same sheet before it acts.
 */
function ThreadMenu({ latest, company, onDone }: { latest: Conversation; company: string; onDone: () => void }) {
  const { t } = useTranslation(APP)
  const [step, setStep] = useState<Step>(null)
  const id = useId()
  const [note, setNote] = useState('')
  const done = (message?: string) => {
    if (message) notify.success(message)
    setStep(null)
    onDone()
  }
  const failed = (error: unknown) => notify.error(problemText(error))
  const block = useMutation({ mutationFn: () => blockSponsor(latest.conversationId),
    onSuccess: () => done(t('conversation.blocked.done')), onError: failed })
  const close = useMutation({ mutationFn: () => closeConversation(latest.conversationId), onSuccess: () => done(),
    onError: failed })
  const report = useMutation({ mutationFn: () => reportConversation(latest.publicationId, latest.conversationId, note),
    onSuccess: () => {
      setNote('')
      done(t('report.sent'))
    } })
  const row = 'flex h-14 w-full items-center gap-4 px-5 text-left text-[16px] font-bold'
  const pill = 'h-12 w-full rounded-full text-[16px] font-bold'
  return (
    <>
      <Button type="button" variant="ghost" size="icon" className="text-muted-foreground size-10 rounded-full"
        aria-label={t('conversation.thread.more')} onClick={() => setStep('menu')} data-testid="conversation-more">
        <MoreHorizontal aria-hidden className="size-[18px]" />
      </Button>
      <Sheet open={step !== null} onOpenChange={(open) => {
        if (!open) {
          setStep(null)
          report.reset()
        }
      }}>
        <SheetContent side="bottom" showCloseButton={false} className={cn(SHEET_CLASS, step === 'menu' && 'px-0')}
          data-testid="conversation-menu">
          <SheetHandle />
          {step === 'menu' ? (
            <>
              <SheetTitle className="sr-only">{t('conversation.thread.more')}</SheetTitle>
              <SheetDescription className="sr-only">{company}</SheetDescription>
              <button type="button" className={row} onClick={() => setStep('block')} data-testid="conversation-block-open">
                <Ban aria-hidden className="size-[22px]" />{t('conversation.thread.blockMenu', { company })}
              </button>
              {latest.status === 'OPEN' && (
                <button type="button" className={row} onClick={() => setStep('close')} data-testid="conversation-close-open">
                  <MessageSquareOff aria-hidden className="size-[22px]" />{t('conversation.close')}
                </button>
              )}
              <button type="button" className={cn(row, 'text-destructive')} onClick={() => setStep('report')}
                data-testid="conversation-report-open">
                <Flag aria-hidden className="size-[22px]" />{t('conversation.thread.reportMenu')}
              </button>
              <div className="px-4 pt-2.5">
                <Button type="button" variant="outline" className={pill} onClick={() => setStep(null)}>
                  {t('conversation.thread.cancel')}</Button>
              </div>
            </>
          ) : step === 'block' || step === 'close' ? (
            <>
              <SheetTitle className="text-[20px] leading-[1.35] font-extrabold">
                {step === 'block' ? t('conversation.blockTitle', { company }) : t('conversation.closeTitle')}</SheetTitle>
              <SheetDescription className="text-muted-foreground mt-3 text-[15px] leading-[1.6]">
                {step === 'block' ? t('conversation.blockHint') : t('conversation.closeHint')}</SheetDescription>
              <div className="mt-[18px] flex flex-col gap-3">
                <Button type="button" variant={step === 'block' ? 'destructive' : 'default'} className={pill}
                  disabled={block.isPending || close.isPending} data-testid={`conversation-${step}-confirm`}
                  onClick={() => (step === 'block' ? block.mutate() : close.mutate())}>
                  {step === 'block' ? t('conversation.block') : t('conversation.close')}</Button>
                <Button type="button" variant="outline" className={pill} onClick={() => setStep('menu')}>
                  {t('report.back')}</Button>
              </div>
            </>
          ) : step === 'report' ? (
            <form className="flex flex-col" onSubmit={(event) => {
              event.preventDefault()
              report.mutate()
            }} data-testid="conversation-report-dialog">
              <SheetTitle className="text-[19px] font-extrabold">{t('report.title', { name: company })}</SheetTitle>
              <SheetDescription className="text-muted-foreground mt-1 text-[14px]">{t('conversation.reportHint')}</SheetDescription>
              <Label htmlFor={`${id}-note`} className="mt-4">{t('report.note')}</Label>
              <Textarea id={`${id}-note`} value={note} maxLength={REPORT_NOTE_LENGTH} rows={3} className="mt-2"
                onChange={(event) => setNote(event.target.value)} data-testid="conversation-report-note" />
              {report.isError && <p className="text-destructive mt-2 text-sm" role="alert">{problemText(report.error)}</p>}
              <div className="mt-4 flex gap-3">
                <Button type="button" variant="outline" className="h-12 w-[100px] rounded-full text-[16px] font-bold"
                  onClick={() => setStep('menu')}>{t('report.back')}</Button>
                <Button type="submit" disabled={report.isPending} data-testid="conversation-report-send"
                  className="bg-foreground text-background hover:bg-foreground/90 h-12 flex-1 rounded-full text-[16px] font-bold">
                  {t('report.submit')}</Button>
              </div>
            </form>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  )
}
