import { i18n } from '@jabiz/client'
import { cn, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../../messages'
import { shownLanguages } from '../../qb/api'
import { formatKudos } from '../../qb/kudos'
import { paysSomething } from '../../qb/view/FeedCard'
import { ANSWERED_KINDS, readFeed, type FeedCard } from '../../qb/play'
import { useMainlandChina } from '../../qb/region'
import { Link } from '../../qb/router'
import { LazyImage } from '../../qb/view/LazyImage'
import { openTime } from '../../qb/view/openTime'
import { OpenTimeText } from '../../qb/view/OpenTimeText'
import { ThumbBlank } from '../../qb/view/ThumbBlank'
import { prizeOf } from '../../qb/view/prize'
import { sitePath } from '../../share/site/paths'
import { QBVIEW } from '../../qb/view/messages'

/** How many of the Sponsor's other publications the section lists (board ③). */
export const MORE_ROWS = 2

/**
 * "云岭茶舍 still has N going" (board ③, plan §4): the Sponsor's other publications the taker can answer now, as the
 * home's feed has them (`qb.app.feed` with `sameSponsorAs`: blocks, audience, gates and region the same), the soonest
 * to end first (③b, P14), two rows and
 * "See all N" to the Sponsor's page. Nothing when there are none, or while the Sponsor is not known.
 */
export function SponsorMore({ publicationId, sponsor, handle, country, now }: {
  publicationId: string
  now?: Date
  sponsor: string
  handle: string | null
  country: string | null
}) {
  const [at] = useState(() => new Date().toISOString())
  const languages = shownLanguages(i18n.language)
  const region = useMainlandChina()
  const feed = useQuery({
    queryKey: ['qb', 'result-more', publicationId, at, country, languages, region.mainlandChina],
    queryFn: () => readFeed({ at, country, languages, mainlandChina: region.mainlandChina, sameSponsorAs: publicationId,
      // Q127: what to answer next; the Sponsor's videos are on their page.
      filters: [ANSWERED_KINDS], endingFirst: true, offset: 0, limit: MORE_ROWS, count: true }),
    retry: false,
  })
  if (feed.isPending) {
    return (
      <div className="flex flex-col gap-3 py-3" aria-hidden data-testid="result-more-loading">
        <Skeleton className="h-4 w-1/2 motion-reduce:animate-none" />
        <Skeleton className="h-[45px] w-full rounded-[8px] motion-reduce:animate-none" />
      </div>
    )
  }
  const total = feed.data?.total ?? feed.data?.items.length ?? 0
  if (feed.isError || total === 0) return null
  return <SponsorMoreView sponsor={sponsor} handle={handle} total={total} cards={feed.data!.items} now={now} />
}

/** The section once read (apart, so that a test can draw the board's own rows). */
export function SponsorMoreView({ sponsor, handle, total, cards, now = new Date() }: {
  sponsor: string
  handle: string | null
  total: number
  cards: readonly FeedCard[]
  now?: Date
}) {
  const { t } = useTranslation(APP)
  const { t: tView } = useTranslation(QBVIEW)
  return (
    <section aria-labelledby="result-more-title" className="border-border flex flex-col border-t pt-3.5" data-testid="result-more">
      <h2 id="result-more-title" className="text-muted-foreground pb-0.5 text-[13px] font-bold">
        {t('result.moreTitle', { sponsor, count: total })}
      </h2>
      <ul className="flex flex-col">
        {cards.slice(0, MORE_ROWS).map((card) => {
          // Board ⑦e: the same open-time sentence as the home's card ("还剩 6 天 8 小时", "截止 12月14日").
          const open = openTime(card.endAt, now)
          // ③b: a prize by its name, to collect or digital ("品鉴杯 1 只 · 值 200 学分").
          const prize = prizeOf(card) ?? ''
          // ③b, as the home's post (①): the node it lights while not yet lit, and the achievement it grants.
          const gains = [
            card.gainNodes ? tView('feed.gains.nodes', { count: card.gainNodes }) : null,
            card.gainNodes && card.gainAchievement ? tView('feed.gains.achievement', { name: card.gainAchievement }) : null,
          ].filter(Boolean)
          return (
            <li key={card.publicationId}>
              <Link to={`/p/${encodeURIComponent(card.publicationId)}`} data-testid="result-more-row"
                className="text-foreground flex items-center gap-3 py-2.5 no-underline">
                {/* ⑦c rule 7 (v289): a small thumbnail without a cover is the Sponsor's round picture in its place. */}
                <span className={cn('relative h-[45px] w-20 shrink-0 overflow-hidden rounded-[8px]',
                  card.cover && 'border-qb-outline border')} data-testid="result-more-thumb">
                  {card.cover
                    ? <LazyImage fileId={card.cover} variant="w256" alt="" className="size-full object-cover" />
                    : <ThumbBlank avatar={card.sponsorAvatar} name={card.sponsorCompany ?? card.sponsorName ?? sponsor}
                      className="size-8 text-xs" />}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[15px] font-bold">{card.name}</span>
                  <span className="text-qb-reward-foreground text-[13px]">
                    {prize
                      ? `${prize}${t('result.worth', { amount: formatKudos(card.maxReward) })}`
                      // ⑦c: a quiz that pays nothing says no amount, never "最高 0 学分".
                      : paysSomething(card.maxReward) ? t('result.moreReward', { amount: formatKudos(card.maxReward) }) : null}
                    {open && (
                      <span className="text-muted-foreground">
                        {(prize || paysSomething(card.maxReward)) && t('result.separator')}
                        <OpenTimeText endAt={card.endAt} now={now} testId="result-more-left" />
                      </span>
                    )}
                  </span>
                  {gains.length > 0 && (
                    <span className="text-primary text-[13px] font-semibold" data-testid="result-more-gains">
                      {gains.join(' · ')}
                    </span>
                  )}
                </span>
                <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
              </Link>
            </li>
          )
        })}
      </ul>
      {handle && (
        <Link to={sitePath(handle, 'publications')} data-testid="result-more-all"
          className="border-qb-outline bg-background text-foreground mt-1.5 flex h-11 items-center justify-center rounded-full border text-[15px] font-bold no-underline">
          {t('result.moreAll', { count: total })}
        </Link>
      )}
    </section>
  )
}
