import { Button, Input, Label, PageState, Switch } from '@jabiz/ui'
import { ROW_SWITCH_OFF } from './account/rowSwitch'
import { LoadMore } from '../frame/LoadMore'
import { Loading, RowPlaceholder } from '../frame/Placeholder'
import { dayText } from '../frame/days'
import { EmptyState } from '../frame/EmptyState'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Banknote, ChevronRight, Gift, Search, Store } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { AreaHeader } from '../frame/AreaHeader'
import { PRIZES_QUERY, readPrizes, type Prize, type PrizeKind } from '../frame/prizes'
import '../frame/messages'
import { APP } from '../messages'
import { PassButton } from '../pass/PassDialog'
import { formatKudos } from '../qb/kudos'
import { QB } from '../qb/messages'
import { rewardPath } from '../qb/play'
import { problemText } from '../qb/problems'
import { Link } from '../qb/router'
import { prizeNamed } from '../qb/view/prize'
import { formatPrice } from '../qb/products'
import { AnsweredTools } from './AnsweredTools'

/** Rows per page of the prizes. */
export const PRIZES_PAGE = 20

type Show = 'open' | 'all'

const KIND_ICONS: Record<PrizeKind, typeof Gift> = { REDEEM: Store, CASH: Banknote, DIGITAL: Gift }

/** Q121d (⑨): the day a prize is due by, as the answered list says it. */
function day(time: string, language: string, today: string): string {
  return dayText(time, new Date().toISOString(), language, today)
}

/**
 * What a prize's row says (⑨, Q121d): its name, the status pill ("待领取 · 值 100 学分", with the cash reward's code)
 * and the sentence beside it (when, or what to do). Kept apart from the markup for the tests.
 */
export function prizeRow(prize: Prize, t: (key: string, options?: Record<string, unknown>) => string, language: string) {
  const amount = formatKudos(prize.amount)
  const status = t(`prizes.row.status.${prize.kind}.${prize.status}`)
  const worth = t('prizes.row.worth', { status, amount })
  const pill = prize.kind === 'CASH' && prize.code && !['CONFIRMED', 'VOID'].includes(prize.status)
    ? `${worth} · ${t('prizes.row.code', { code: prize.code })}` : worth
  let when: string
  if (prize.kind === 'REDEEM') {
    when = prize.status === 'DUE' && prize.expiresAt ? t('prizes.row.when.collectBy', { date: day(prize.expiresAt, language, t('history.row.today')) })
      : prize.status === 'CLAIMED' ? t('prizes.row.when.claimed') : ''
  } else if (prize.kind === 'CASH') {
    when = prize.status === 'DUE' || prize.status === 'MARKED_PAID' ? t('prizes.row.when.cashConfirm')
      : prize.status === 'OVERDUE' ? t('prizes.row.when.cashOverdue')
        : prize.status === 'DISPUTED' ? t('prizes.row.when.disputed') : ''
  } else {
    when = prize.status === 'DUE' && prize.sendBy ? t('prizes.row.when.sendBy', { date: day(prize.sendBy, language, t('history.row.today')) })
      : prize.status === 'DELIVERED' ? t('prizes.row.when.delivered')
        : prize.status === 'OVERDUE' ? t('prizes.row.when.late')
          : prize.status === 'DISPUTED' ? t('prizes.row.when.disputed') : ''
  }
  // Q123e: a prize by its name (a referral's prize and a publication from before it: the description's first sentence).
  // ⑨ (v226): "现金 ¥500": a cash reward is as many yen as it is worth in Kudos (1 学分 = ¥1).
  const name = prize.kind === 'CASH' ? t('prizes.row.cashName', { cash: formatPrice(prize.amount, 'JPY', language, true) })
    : prizeNamed(prize.prizeName, prize.description) ?? prize.publicationName
  return { name, pill, when }
}

/**
 * One prize (⑨): the whole row one link to where it is handled (the result, or the referrals): the kind's icon in a
 * gold circle, the prize's name in bold, the quiz and its Sponsor, the status pill and a sentence beside it, › at the
 * end. A prize to collect has the pass under it, a near-black row 50 px in from the left.
 */
function Row({ prize }: { prize: Prize }) {
  const { t, i18n: { language } } = useTranslation(APP)
  const Icon = KIND_ICONS[prize.kind]
  const view = prizeRow(prize, t, language)
  return (
    <li className="border-border flex flex-col gap-2.5 border-b px-3.5 py-3" data-testid="prize-row" data-kind={prize.kind}
      data-status={prize.status}>
      <Link to={rewardPath({ attemptId: prize.attemptId, sourceKind: prize.sourceKind ?? undefined })} data-testid="prize-open"
        className="flex items-start gap-2.5">
        <span aria-hidden className="bg-qb-reward/15 text-qb-reward-foreground flex size-10 shrink-0 items-center justify-center rounded-full">
          <Icon className="size-5" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-[15px]">
          <span className="sr-only" data-testid="prize-kind">{t(`prizes.kinds.${prize.kind}`)}</span>
          <span className="font-bold" data-testid="prize-name">{view.name}</span>
          <span className="text-muted-foreground leading-[1.4]">
            {[prize.publicationName, prize.sponsorCompany].filter(Boolean).join(' · ')}
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span data-testid="prize-status"
              className="bg-secondary text-secondary-foreground inline-flex h-6 items-center rounded-full px-2.5 text-[13px] font-bold">
              {view.pill}
            </span>
            {view.when && <span className="text-muted-foreground text-[13px]" data-testid="prize-when">{view.when}</span>}
          </span>
        </span>
        <ChevronRight aria-hidden className="text-muted-foreground mt-2.5 size-5 shrink-0" />
      </Link>
      {/* At the counter (Q89c): the pass, from here too (Q121e's entry; only its look is given here). */}
      {prize.kind === 'REDEEM' && prize.status === 'DUE' && (
        <PassButton redemptionId={prize.prizeId} collected={false} label={t('prizes.row.pass')} icon={false}
          className="bg-foreground text-background hover:bg-foreground/90 ml-[50px] h-10 w-auto rounded-full text-[15px] font-bold" />
      )}
    </li>
  )
}

/**
 * The prizes the taker won that still need something (F-F4 section 4.1; template `qb.app.prizes`), under "Answered":
 * to collect at a Sponsor's place, owed in cash, digital. "Waiting" are the open ones (the number on the tab); "All"
 * adds the settled. The pass of a prize to collect is shown here; the digital prize's content and the cash
 * reward's confirmation stay on the attempt's result, which each row opens.
 */
export function PrizesPage() {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const id = useId()
  const [show, setShow] = useState<Show>('open')
  // ⑨'s search (the header's 「搜索奖品」): the prizes' own, by the prize's, the quiz's or the Sponsor's name.
  const [searching, setSearching] = useState(false)
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const prizes = useInfiniteQuery({
    queryKey: [...PRIZES_QUERY, 'list', show, q],
    queryFn: ({ pageParam }) => readPrizes(show === 'open', pageParam, PRIZES_PAGE, q),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.items.length < PRIZES_PAGE ? undefined : last.offset + PRIZES_PAGE),
    // Opened afresh each time: what was collected a moment ago must not show.
    staleTime: 0,
    gcTime: 0,
  })
  const rows = prizes.data?.pages.flatMap((page) => page.items) ?? []
  const search = (event: FormEvent) => {
    event.preventDefault()
    setQ(text.trim())
  }
  const clear = () => {
    setText('')
    setQ('')
  }
  const searchOpen = searching || !!q
  return (
    <section className="flex flex-col gap-4" aria-labelledby="history-title" data-testid="prizes">
      {/* Board ⑨ (v289): the bar's name is the menu's, 奖品, and 「搜索奖品」 at the right searches the prizes here. */}
      <AreaHeader area="history" tab="prizes" id="history-title" title={t('frame.drawer.items.prizes')}
        actions={<AnsweredTools searchOpen={searchOpen} label={t('prizes.searchOpen')} testId="prizes-search-open"
          onSearch={() => {
            if (searchOpen) clear()
            setSearching(!searchOpen)
          }} />} />
      {searchOpen && (
        <form role="search" onSubmit={search} className="flex gap-2">
          <Label htmlFor={`${id}-q`} className="sr-only">{t('prizes.search')}</Label>
          <Input id={`${id}-q`} type="search" value={text} maxLength={100} placeholder={t('prizes.search')} autoFocus
            className="rounded-full" data-testid="prizes-search" onChange={(event) => setText(event.target.value)} />
          <Button type="submit" variant="outline" size="icon" className="rounded-full" aria-label={t('feed.searchButton')}>
            <Search aria-hidden />
          </Button>
        </form>
      )}
      <p className="text-muted-foreground -mt-1 text-sm leading-relaxed" data-testid="prizes-intro">{t('prizes.intro')}</p>
      {/* Q114 C15: the tab is the waiting ones; the settled ones are added by a switch, not a second row of choices. */}
      <div className="border-border -mx-4 -mt-1.5 flex items-center gap-2.5 border-b px-3.5 pb-3">
        <Switch id="prizes-settled" checked={show === 'all'} data-testid="prizes-show"
          className={`h-[26px] w-11 border-0 px-[3px] [&>span]:size-5 ${ROW_SWITCH_OFF}`}
          onCheckedChange={(on) => setShow(on ? 'all' : 'open')} />
        <Label htmlFor="prizes-settled" className="text-[15px] font-normal">{t('prizes.settled')}</Label>
      </div>
      {prizes.isPending ? (
        // ⑦d: grey rows of the list's shape, not a spinner in the middle.
        <Loading><RowPlaceholder /></Loading>
      ) : prizes.isError && !prizes.isFetchNextPageError ? (
        <PageState kind="error" description={problemText(prizes.error)}
          action={<Button variant="outline" onClick={() => void prizes.refetch()}>{tQb('retry')}</Button>} />
      ) : rows.length === 0 && q ? (
        // ⑦c rule 5: a search with nothing says what was looked for and offers 「清除筛选」, never "not yet".
        <EmptyState data-testid="prizes-empty" title={t('prizes.noResult', { q })} description={t('prizes.noResultHint')}
          action={{ label: t('prizes.clearFilters'), testId: 'prizes-clear-filters', onClick: clear }} />
      ) : rows.length === 0 ? (
        // ⑨b; with the settled ones too, ⑦c's sentence (Q121d, Q7).
        <EmptyState data-testid="prizes-empty"
          title={show === 'open' ? t('prizes.emptyTitle') : t('prizes.emptyAll')}
          description={show === 'open' ? t('prizes.empty') : undefined}
          action={{ label: t('prizes.findQuiz'), to: '/', testId: 'empty-action' }} />
      ) : (
        <>
          <ul className="-mx-4 -mt-4 flex flex-col" data-testid="prizes-list">
            {rows.map((prize) => <Row key={`${prize.kind}:${prize.prizeId}`} prize={prize} />)}
          </ul>
          {/* ⑦: the list loads on as it is scrolled; "没有更多了" at its end. */}
          <LoadMore hasMore={prizes.hasNextPage} loading={prizes.isFetchingNextPage} error={prizes.isFetchNextPageError}
            cause={prizes.error} onMore={() => void prizes.fetchNextPage()} />
        </>
      )}
    </section>
  )
}
