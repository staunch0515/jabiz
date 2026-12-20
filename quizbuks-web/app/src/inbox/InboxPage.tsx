import { i18n } from '@jabiz/client'
import { formatWhen } from '../qb/when'
import { AreaHeader } from '../frame/AreaHeader'
import { EmptyState } from '../frame/EmptyState'
import { LoadMore } from '../frame/LoadMore'
import { Loading, RowPlaceholder } from '../frame/Placeholder'
import '../frame/messages'
import {
  Button,
  Checkbox,
  Input,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Label,
  PageState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Switch,
  cn,
} from '@jabiz/ui'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ellipsis, Search } from 'lucide-react'
import { SettingsIcon } from '../frame/icons'
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { brandNameIn } from '../qb/sponsorShown'
import { pickText } from '../qb/legal'
import { shownLanguages } from '../qb/api'
import { QB } from '../qb/messages'
import { problemText } from '../qb/problems'
import { Link } from '../qb/router'
import { useSoundSetting } from '../qb/SoundSettings'
import {
  INBOX_QUERY,
  STATE_QUERY,
  UNREAD_QUERY,
  inboxOriginal,
  itemPath,
  readAll,
  readInbox,
  readInboxState,
  saveInboxSettings,
  type Category,
  type InboxFilter,
  type InboxItem,
} from './api'
import './messages'
import { useMySponsor } from '../mysponsor/api'
import { accountPath } from '../pages/accountPaths'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { dayText, daysLeft } from '../frame/days'

/** Items per page of the inbox. */
export const INBOX_PAGE = 20

const CATEGORIES: (Category | 'all')[] = ['all', 'SYSTEM', 'PROMO', 'REWARD', 'REMINDER']
/** Q68: a sponsor also has their own messages' category. */
const SPONSOR_CATEGORIES: (Category | 'all')[] = [...CATEGORIES, 'SPONSOR']

/**
 * Who an item is from: the Sponsor's company when the item has one (a Sponsor's notice, the platform's announcements
 * coming from the official Sponsor as any Sponsor, v277 ⑪e), else QuizBuks for the system's own messages.
 */
export function senderOf(item: InboxItem, t: (key: string, options?: Record<string, unknown>) => string): string {
  if (item.sponsorName) return t('inbox.fromSponsor', { name: item.sponsorName })
  return item.sender === 'SPONSOR' ? t('inbox.fromSponsorUnknown') : t('inbox.fromQuizbuks')
}

/** The name a row is from: a sponsor's company (their notice, their prize, their reply), else the product's. */
function senderName(item: InboxItem, t: (key: string) => string): string {
  if (item.sponsorName) return item.sponsorName
  if (item.sender === 'SPONSOR') return t('inbox.fromSponsorUnknown')
  return brandNameIn(i18n.language)
}

/** When a row came (⑪): the time today, "yesterday", else the month and day (the year too when not this one). */
export function inboxWhen(time: string, at: string, language: string, yesterday: string): string {
  const day = new Date(time)
  const now = new Date(at)
  if (Number.isNaN(day.getTime())) return ''
  if (day.toDateString() === now.toDateString()) {
    return new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(day)
  }
  const before = new Date(now)
  before.setDate(now.getDate() - 1)
  if (day.toDateString() === before.toDateString()) return yesterday
  return dayText(time, at, language, yesterday)
}

/** The note under a row's text (⑪ ⑪c): where a won prize stands, or until when a notice holds; its colour. */
export function inboxNote(item: InboxItem, at: string, language: string,
  t: (key: string, options?: Record<string, unknown>) => string): { text: string; tone: 'reward' | 'warning' | 'muted' } | null {
  const date = (time: string) => dayText(time, at, language, t('history.row.today'))
  if (item.prizeKind && item.prizeStatus) {
    const kind = item.prizeKind
    const status = item.prizeStatus
    if (kind === 'REDEEM' && status === 'DUE' && item.prizeExpiresAt) {
      const days = daysLeft(item.prizeExpiresAt, at)
      return { text: t('inbox.note.collect', { count: days, date: date(item.prizeExpiresAt) }), tone: 'reward' }
    }
    // Settled prizes say nothing more; the rest say where they stand.
    if (['REDEEMED', 'EXPIRED', 'VOID', 'CONFIRMED'].includes(status)) return null
    const tone = status === 'DISPUTED' || status === 'CLAIMED' ? 'muted' : status === 'DELIVERED' ? 'reward' : 'warning'
    return { text: t(`prizes.row.status.${kind}.${status}`), tone }
  }
  if (item.itemKind === 'BROADCAST' && item.expiresAt) {
    return { text: t('inbox.note.validUntil', { date: date(item.expiresAt) }), tone: 'muted' }
  }
  return null
}

const NOTE_TONE = { reward: 'text-qb-reward-foreground', warning: 'text-warning', muted: 'text-muted-foreground' }

/**
 * One notification (⑪, Q121d): who it is from (40 px: a Sponsor's picture, else the product's mark), "sender · when"
 * with a green dot at the end while unread, the text, and a note in colour where a prize waits or a notice holds until
 * a day; an unread one on a faint tint.
 */
function Row({ item, at }: { item: InboxItem; at: string }) {
  const { t, i18n: { language } } = useTranslation(APP)
  const body = pickText(item.body, i18n.language, inboxOriginal(item))
  const title = pickText(item.title, i18n.language, inboxOriginal(item))
  const from = senderName(item, t)
  const note = inboxNote(item, at, language, t)
  const sponsor = !!item.sponsorName || item.sender === 'SPONSOR'
  return (
    <li data-testid="inbox-row" data-kind={item.itemKind} data-id={item.itemId} data-unread={item.unread}
      className="border-border border-b">
      <Link to={itemPath(item.itemKind, item.itemId)}
        className={cn('hover:bg-accent/60 focus-visible:ring-ring/50 flex gap-2.5 px-3.5 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-inset',
          item.unread && 'bg-accent/40')}>
        {sponsor
          ? <SponsorPicture avatar={item.sponsorAvatar} name={from} />
          : (
            // ⑪ ⑪c: the platform's row is its name's first letter on the brand's green, as a Sponsor's initial.
            <span aria-hidden className="bg-primary text-primary-foreground flex size-10 shrink-0 items-center justify-center
              rounded-full text-sm font-bold" data-testid="inbox-brand">
              {Array.from(from)[0]}
            </span>
          )}
        <span className="flex min-w-0 flex-1 flex-col gap-[3px] text-[15px]">
          <span className="flex min-w-0 items-center gap-1 whitespace-nowrap">
            <span className="truncate font-bold" title={senderOf(item, t)} data-testid="inbox-sender">{from}</span>
            <time dateTime={item.at} title={formatWhen(item.at)} className="text-muted-foreground shrink-0"
              data-testid="inbox-age">· {inboxWhen(item.at, at, language, t('inbox.yesterday'))}</time>
            {item.unread && (
              <span className="bg-primary ml-auto size-2 shrink-0 rounded-full" role="img" aria-label={t('inbox.unread')}
                data-testid="inbox-unread" />
            )}
          </span>
          {/* Q121d (Q2): the body alone says what happened; the title is for screen readers. */}
          <span className="sr-only" lang={title.lang}>{title.text}</span>
          <span className="leading-[1.45]" lang={body.lang} data-testid="inbox-text">{body.text}</span>
          {note && (
            <span className={cn('text-[13px] font-semibold', NOTE_TONE[note.tone])} data-testid="inbox-note"
              data-tone={note.tone}>{note.text}</span>
          )}
        </span>
      </Link>
    </li>
  )
}

/** A panel from the bottom of the screen (Q113d-1: the filters, the settings): a title and its contents. */
function Panel({ open, onOpenChange, title, description, testId, children }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; testId: string
  children: ReactNode }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[85dvh] w-full max-w-[600px] gap-4 overflow-y-auto rounded-t-[16px] pb-6"
        data-testid={testId}>
        <SheetHeader className="pb-0">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription className={description ? undefined : 'sr-only'}>{description ?? title}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4">{children}</div>
      </SheetContent>
    </Sheet>
  )
}

/** The promotions switch (Q7-11: promotions only; system messages, rewards and reminders always come). */
function Promotions() {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const id = useId()
  const queryClient = useQueryClient()
  const state = useQuery({ queryKey: STATE_QUERY, queryFn: readInboxState })
  const save = useMutation({
    mutationFn: saveInboxSettings,
    onSuccess: (next) => {
      queryClient.setQueryData(STATE_QUERY, next)
      void queryClient.invalidateQueries({ queryKey: INBOX_QUERY })
    },
  })
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-2" data-testid="inbox-settings">
      <h2 id={`${id}-title`} className="text-sm font-medium">{t('inbox.settings')}</h2>
      <div className="flex items-center gap-3">
        <Switch id={`${id}-promo`} checked={state.data ? !state.data.promoOff : true}
          disabled={!state.data || save.isPending} data-testid="inbox-promotions"
          aria-describedby={`${id}-hint`} onCheckedChange={(on) => save.mutate(!on)} />
        <Label htmlFor={`${id}-promo`}>{t('inbox.promotions')}</Label>
      </div>
      <p id={`${id}-hint`} className="text-muted-foreground text-[13px] leading-4">{t('inbox.promotionsHint')}</p>
      {save.isError && <p className="text-destructive text-sm" role="alert">{problemText(save.error)}</p>}
      {state.isError && <p className="text-destructive text-sm" role="alert">{tQb('failed')}</p>}
    </section>
  )
}

/**
 * The head's buttons of the notifications area that ⑪ and ⑪d share (board ⑦e, v289): the text button "全部已读" and
 * "···", whose menu has the notification settings (a gear, in a panel) and, where the page can search, "搜索通知"; and
 * the line that says it was done or why not, for under the head. An icon whose meaning is not plain (✓✓) is not used.
 */
export function useInboxTools(search?: { open: () => void; active: boolean }): { buttons: ReactNode; status: ReactNode } {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const [done, setDone] = useState(false)
  const [setting, setSetting] = useState(false)
  const all = useMutation({
    mutationFn: readAll,
    onSuccess: () => {
      setDone(true)
      void queryClient.invalidateQueries({ queryKey: INBOX_QUERY })
    },
  })
  const more = search ? t('inbox.moreLabel') : t('inbox.moreSettingsLabel')
  const buttons = (
    <span className="-mr-1.5 flex items-center" data-testid="inbox-tools">
      <Button variant="ghost" className="text-primary h-10 rounded-full px-2.5 text-[15px] font-bold"
        disabled={all.isPending} onClick={() => all.mutate()} data-testid="inbox-read-all">
        {t('inbox.readAllShort')}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="relative size-10 rounded-full" aria-label={more} title={more}
            data-testid="inbox-more" data-active={search?.active || undefined}>
            <Ellipsis aria-hidden className="size-5" />
            {search?.active && <span aria-hidden className="bg-primary absolute top-1.5 right-1.5 size-2 rounded-full" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" data-testid="inbox-more-menu">
          <DropdownMenuItem onSelect={() => setSetting(true)} data-testid="inbox-settings-open">
            <SettingsIcon aria-hidden className="size-4" />{t('inbox.settingsOpen')}
          </DropdownMenuItem>
          {search && (
            <DropdownMenuItem onSelect={search.open} data-testid="inbox-filter-open">
              <Search aria-hidden className="size-4" />{search.active ? t('inbox.searchNoticesOn') : t('inbox.searchNotices')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Panel open={setting} onOpenChange={setSetting} title={t('inbox.settingsOpen')} testId="inbox-settings-panel">
        <Promotions />
        <Link to={accountPath('mail')} className="text-primary font-medium underline-offset-2 hover:underline"
          data-testid="inbox-mail-settings">{t('account.titles.mail')}</Link>
      </Panel>
    </span>
  )
  const status = (
    <>
      <p role="status" className="text-muted-foreground text-sm empty:hidden" data-testid="inbox-read-all-done">
        {done ? t('inbox.readAllDone') : ''}
      </p>
      {all.isError && <p className="text-destructive text-sm" role="alert">{problemText(all.error)}</p>}
    </>
  )
  return { buttons, status }
}

/**
 * The taker's inbox (U-60 – U-63; template `qb.app.inbox`): their messages and the announcements that match them,
 * newest first, filtered by kind, unread, text and dates; "mark all as read" and the promotions switch. Opening an
 * item reads it (its page marks it). Entering the page refreshes the navigation's badge. Q113d-1 (the prototype's
 * notifications): the area's tabs "All" and "Rewards" (the kind `REWARD`, at its own address) beside the
 * conversations; "mark all as read", the filters and the settings are the header's buttons, the filters and the
 * settings in a panel each.
 */
export function InboxPage({ tab }: { tab: 'inbox' | 'rewards' }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const id = useId()
  const queryClient = useQueryClient()
  const sponsor = !!useMySponsor().data
  // The list as of opening the page: its pages stay one list until it is opened again or reloaded.
  const [at] = useState(() => Date.now())
  const now = new Date(at).toISOString()
  const [text, setText] = useState('')
  const [chosen, setFilter] = useState<InboxFilter>({})
  const [filtering, setFiltering] = useState(false)
  // The rewards' tab is the kind REWARD, whatever was chosen in "All".
  const filter: InboxFilter = tab === 'rewards' ? { ...chosen, category: 'REWARD' } : chosen
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: UNREAD_QUERY })
  }, [queryClient])
  // Q59b: as the home, the sponsors' notices of the languages the taker sees (after reading the settings).
  const settings = useSoundSetting()
  const languages = shownLanguages(i18n.language)
  const inbox = useInfiniteQuery({
    queryKey: [...INBOX_QUERY, 'list', at, filter, i18n.language, languages],
    queryFn: ({ pageParam }) => readInbox(i18n.language, filter, pageParam, INBOX_PAGE, languages),
    enabled: !settings.isPending,
    initialPageParam: 0,
    getNextPageParam: (last) => (last.items.length < INBOX_PAGE ? undefined : last.offset + INBOX_PAGE),
  })
  const items = inbox.data?.pages.flatMap((page) => page.items) ?? []
  const search = (event: FormEvent) => {
    event.preventDefault()
    setFilter((current) => ({ ...current, q: text.trim() || undefined }))
  }
  const dated = !!(chosen.from || chosen.to)
  // What the taker chose (the rewards' tab's own kind is not a choice).
  const filtered = !!(chosen.q || (tab === 'inbox' && chosen.category) || chosen.unread || chosen.from || chosen.to)
  // Board ⑦e: searching and filtering are "搜索通知" in the head's "···".
  const tools = useInboxTools({ open: () => setFiltering(true), active: filtered })
  return (
    <section className="flex flex-col gap-4" aria-labelledby="inbox-title" data-testid="inbox">
      {/* Q82: the conversations with sponsors are the other tab (F-F4). */}
      <AreaHeader area="messages" tab={tab} id="inbox-title" title={t('frame.areas.messages')}
        actions={tools.buttons} />
      {tools.status}
      <Panel open={filtering} onOpenChange={setFiltering} title={t('inbox.filterTitle')} testId="inbox-filters">
        <form role="search" onSubmit={search} className="relative flex min-w-0">
          <Label htmlFor={`${id}-q`} className="sr-only">{t('inbox.search')}</Label>
          <Input id={`${id}-q`} type="search" value={text} maxLength={100} placeholder={t('inbox.search')}
            className="rounded-full pr-9" data-testid="inbox-search" onChange={(event) => setText(event.target.value)} />
          <Button type="submit" variant="ghost" size="icon" aria-label={t('inbox.searchButton')}
            className="absolute inset-y-0 right-0 h-full rounded-full">
            <Search aria-hidden />
          </Button>
        </form>
        {tab === 'inbox' && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-category`}>{t('inbox.show')}</Label>
            <Select value={chosen.category ?? 'all'}
              onValueChange={(value) => setFilter((current) => ({ ...current,
                category: value === 'all' ? undefined : value as Category }))}>
              <SelectTrigger id={`${id}-category`} data-testid="inbox-category" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(sponsor ? SPONSOR_CATEGORIES : CATEGORIES).map((category) => (
                  <SelectItem key={category} value={category}>{t(`inbox.categories.${category}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="flex items-center gap-2">
          <Checkbox id={`${id}-unread`} checked={!!chosen.unread} data-testid="inbox-unread-only"
            onCheckedChange={(on) => setFilter((current) => ({ ...current, unread: on === true || undefined }))} />
          <Label htmlFor={`${id}-unread`} className="font-normal">{t('inbox.unreadOnly')}</Label>
        </div>
        <fieldset className="flex flex-col gap-2" data-testid="inbox-dates" data-active={dated || undefined}>
          <legend className="mb-1.5 text-sm font-medium">{t('inbox.dates')}</legend>
          <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2">
            <Label htmlFor={`${id}-from`} className="text-[13px] leading-4">{t('inbox.from')}</Label>
            <Input id={`${id}-from`} type="date" value={chosen.from ?? ''} data-testid="inbox-from"
              onChange={(event) => setFilter((current) => ({ ...current, from: event.target.value || undefined }))} />
            <Label htmlFor={`${id}-to`} className="text-[13px] leading-4">{t('inbox.to')}</Label>
            <Input id={`${id}-to`} type="date" value={chosen.to ?? ''} data-testid="inbox-to"
              onChange={(event) => setFilter((current) => ({ ...current, to: event.target.value || undefined }))} />
          </div>
          {dated && (
            <Button variant="ghost" size="sm" className="self-end" data-testid="inbox-dates-clear"
              onClick={() => setFilter((current) => ({ ...current, from: undefined, to: undefined }))}>
              {t('inbox.clearDates')}
            </Button>
          )}
        </fieldset>
        <Button className="rounded-full" onClick={() => setFiltering(false)} data-testid="inbox-filters-done">
          {t('inbox.filtersDone')}
        </Button>
      </Panel>
      {inbox.isPending ? (
        // Q120a (⑦d): grey rows of the list's shape, not a spinner in the middle.
        <Loading><RowPlaceholder /></Loading>
      ) : inbox.isError && !inbox.isFetchNextPageError ? (
        <PageState kind="error" description={problemText(inbox.error)}
          action={<Button variant="outline" onClick={() => void inbox.refetch()}>{tQb('retry')}</Button>} />
      ) : items.length === 0 ? (
        // ⑪b; the rewards' tab with none as ⑪b, a title and a sentence (Q121d review, 画板未画).
        filtered ? <EmptyState title={t('inbox.noMatch')} data-testid="inbox-empty" />
          : tab === 'rewards' ? <EmptyState title={t('inbox.emptyRewards')} description={t('inbox.emptyRewardsHint')}
            data-testid="inbox-empty" />
            : <EmptyState title={t('inbox.emptyTitle')} description={t('inbox.empty')} data-testid="inbox-empty" />
      ) : (
        <>
          {/* Q113d-1: rows across the column, a divider between them, as the home's posts. */}
          <ul className="-mx-4 -mt-4 flex flex-col" data-testid="inbox-list">
            {items.map((item) => <Row key={`${item.itemKind}:${item.itemId}`} item={item} at={now} />)}
          </ul>
          {/* Q120a (⑦): the list loads on as it is scrolled. */}
          <LoadMore hasMore={inbox.hasNextPage} loading={inbox.isFetchingNextPage} error={inbox.isFetchNextPageError} cause={inbox.error}
            onMore={() => void inbox.fetchNextPage()} />
        </>
      )}
    </section>
  )
}
