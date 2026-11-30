import { Badge, Button, Label, PageState, Spinner, Switch } from '@jabiz/ui'
import { formatWhen } from '../qb/when'
import { EmptyState } from '../frame/EmptyState'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Banknote, ChevronRight, Gift, Store } from 'lucide-react'
import { useState } from 'react'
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

/** Rows per page of the prizes. */
export const PRIZES_PAGE = 20

type Show = 'open' | 'all'

const KIND_ICONS: Record<PrizeKind, typeof Gift> = { REDEEM: Store, CASH: Banknote, DIGITAL: Gift }

/** What became of a prize, in the words the history already uses for each kind and status. */
function statusLine(prize: Prize, t: (key: string, options?: Record<string, unknown>) => string): string {
  const amount = formatKudos(prize.amount)
  if (prize.kind === 'REDEEM') return t(`history.redeem.${prize.status}`, { amount })
  if (prize.kind === 'CASH') return t(`history.cash.${prize.status}`, { amount, code: prize.code ?? '' })
  if (prize.status === 'DUE') return t('prizes.digitalDue', { amount })
  return t(`history.digital.${prize.status}`, { amount, time: '' })
}

function Row({ prize }: { prize: Prize }) {
  const { t } = useTranslation(APP)
  const Icon = KIND_ICONS[prize.kind]
  const collectable = prize.kind === 'REDEEM' && (prize.status === 'DUE' || prize.status === 'CLAIMED')
  return (
    // Q113 X2 (2026-11-28): a row across the column, as the answered ones: the kind's icon in the picture's place, then
    // what and from whom, its state as a pill, the way to it at the end; a divider, no box.
    <li className="border-border flex flex-col gap-2 border-b px-4 py-3" data-testid="prize-row" data-kind={prize.kind}
      data-status={prize.status}>
      <div className="flex items-start gap-2">
        <span aria-hidden className="bg-qb-reward/15 text-qb-reward-foreground flex size-10 shrink-0 items-center justify-center rounded-full">
          <Icon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col text-[15px] leading-5">
          {/* Q114 C17: the Sponsor's own title says what it is; the kind ("Collect at the Sponsor's place") only where
              there is none, else to assistive technology (the icon shows it). */}
          <p className={prize.description ? 'sr-only' : 'text-muted-foreground text-[13px] leading-4'}
            data-testid="prize-kind">{t(`prizes.kinds.${prize.kind}`)}</p>
          <p className="font-bold">{prize.description ?? prize.publicationName}</p>
          <p className="text-muted-foreground truncate">
            {[prize.publicationName, prize.sponsorCompany].filter(Boolean).join(' · ')}
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            <Badge variant={prize.status === 'OVERDUE' || prize.status === 'DISPUTED' ? 'warning' : 'secondary'}
              className="h-6 rounded-full px-2.5 text-[13px] font-bold" data-testid="prize-status">{statusLine(prize, t)}</Badge>
            {prize.kind === 'REDEEM' && prize.expiresAt && collectable && (
              <span className="text-muted-foreground">{t('prizes.collectBy', { time: formatWhen(prize.expiresAt) })}</span>
            )}
          </p>
        </div>
        <Button asChild size="icon" variant="ghost" className="-mr-2 size-9 shrink-0 rounded-full">
          <Link to={rewardPath({ attemptId: prize.attemptId, sourceKind: prize.sourceKind ?? undefined })} data-testid="prize-open" aria-label={`${t('prizes.open')}: ${prize.publicationName}`}>
            <ChevronRight aria-hidden />
          </Link>
        </Button>
      </div>
      {/* At the counter (Q89c): the pass, from here too. Digital prizes and cash are opened and confirmed on the result. */}
      {prize.kind === 'REDEEM' && prize.status === 'DUE' && (
        <PassButton redemptionId={prize.prizeId} collected={false} />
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
  const [show, setShow] = useState<Show>('open')
  const prizes = useInfiniteQuery({
    queryKey: [...PRIZES_QUERY, 'list', show],
    queryFn: ({ pageParam }) => readPrizes(show === 'open', pageParam, PRIZES_PAGE),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.items.length < PRIZES_PAGE ? undefined : last.offset + PRIZES_PAGE),
    // Opened afresh each time: what was collected a moment ago must not show.
    staleTime: 0,
    gcTime: 0,
  })
  const rows = prizes.data?.pages.flatMap((page) => page.items) ?? []
  return (
    <section className="flex flex-col gap-4" aria-labelledby="history-title" data-testid="prizes">
      <AreaHeader area="history" tab="prizes" id="history-title" title={t('frame.areas.history')} />
      <p className="text-muted-foreground text-[15px] leading-5">{t('prizes.intro')}</p>
      {/* Q114 C15: the tab is the waiting ones; the settled ones are added by a switch, not a second row of choices. */}
      <div className="flex items-center gap-2">
        <Switch id="prizes-settled" checked={show === 'all'} data-testid="prizes-show"
          onCheckedChange={(on) => setShow(on ? 'all' : 'open')} />
        <Label htmlFor="prizes-settled" className="text-[15px] font-normal">{t('prizes.settled')}</Label>
      </div>
      {prizes.isPending ? (
        <PageState kind="loading" />
      ) : prizes.isError ? (
        <PageState kind="error" description={problemText(prizes.error)}
          action={<Button variant="outline" onClick={() => void prizes.refetch()}>{tQb('retry')}</Button>} />
      ) : rows.length === 0 ? (
        <EmptyState title={t('prizes.emptyTitle')}
          description={show === 'open' ? t('prizes.empty') : t('prizes.emptyAll')}
          action={<Button asChild variant="outline"><Link to="/">{t('prizes.findQuiz')}</Link></Button>}
          data-testid="prizes-empty" />
      ) : (
        <>
          <ul className="border-border -mx-4 flex flex-col border-t" data-testid="prizes-list">
            {rows.map((prize) => <Row key={`${prize.kind}:${prize.prizeId}`} prize={prize} />)}
          </ul>
          {prizes.hasNextPage && (
            <Button variant="outline" disabled={prizes.isFetchingNextPage} onClick={() => void prizes.fetchNextPage()}>
              {prizes.isFetchingNextPage ? <Spinner label={t('feed.more')} /> : t('feed.more')}
            </Button>
          )}
        </>
      )}
    </section>
  )
}
