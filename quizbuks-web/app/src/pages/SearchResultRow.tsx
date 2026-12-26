import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Bone, Loading } from '../frame/Placeholder'
import { SEARCH_PATH } from '../frame/areas'
import { APP } from '../messages'
import { formatKudos } from '../qb/kudos'
import { sponsorPagePath } from '../qb/page'
import type { FeedCard, SponsorHit } from '../qb/play'
import { Link } from '../qb/router'
import { GainMark, paysSomething, PublishedText, TimeLeftText } from '../qb/view/FeedCard'
import { LazyImage } from '../qb/view/LazyImage'
import { QBVIEW } from '../qb/view/messages'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { VideoPoster } from '../qb/view/VideoPoster'
import { useVideoFailed } from '../qb/videoFailures'
import '../frame/messages'
import { prizeOf } from '../qb/view/prize'

/** A video's length as the board ⑫ writes it on the cover: "1:35", "12:04", "1:02:10". */
export function lengthText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`
}

/**
 * What passing earns, as the home's post says it (Q121a, ①): a prize by its name and what it is worth, the Kudos
 * otherwise, a survey what answering earns; an entry fee after it.
 */
export function rewardLine(card: FeedCard, t: TFunction): string {
  const prize = prizeOf(card)
  // ⑦c: nothing to pay is no amount, never "最高 0 学分".
  const reward = !prize && !paysSomething(card.maxReward) ? null
    : card.kind === 'SURVEY' ? t('feed.surveyReward', { amount: formatKudos(card.maxReward) })
    : prize ?? t('feed.upTo', { amount: formatKudos(card.maxReward) })
  return [
    reward,
    prize ? t('feed.prizeValue', { amount: formatKudos(card.maxReward) }) : null,
    card.entryFee ? t('feed.entryFee', { amount: formatKudos(card.entryFee) }) : null,
  ].filter(Boolean).join(' · ')
}

/**
 * A quiz found by the search (Q122a, board ⑫): a compact row, the whole of it a link to the quiz's page as the home's
 * post is. The cover 136×77 with the video's length at its bottom left; beside it the title in two lines at most, the
 * Sponsor and how long it is still open (under a day in the warning colour), what passing earns in the reward's colour,
 * and in the brand's colour after the board's ✦ what passing lights (none when it lights nothing): the home's post's own
 * facts and words. The picture is the home's too: a video's own picture (the cover where it has none), else the
 * cover, a file read with the session (`LazyImage`); one that cannot be read leaves the grey ground, never the browser's
 * broken image (Q122a2). The length only on a video that plays.
 */
export function SearchResultRow({ card, at }: { card: FeedCard; at: string }) {
  const { t } = useTranslation(QBVIEW)
  const sponsor = card.sponsorCompany ?? card.sponsorName
  const gains = [
    card.gainNodes ? t('feed.gains.nodes', { count: card.gainNodes }) : null,
    card.gainNodes && card.gainAchievement ? t('feed.gains.achievement', { name: card.gainAchievement }) : null,
  ].filter(Boolean)
  const failed = useVideoFailed(card.video)
  const plays = !!card.video && !failed
  const place = 'absolute inset-0 size-full object-cover'
  return (
    <li className="border-border border-b">
      <Link to={`/p/${card.publicationId}`} data-testid="search-row"
        className="hover:bg-accent/60 flex gap-3 px-4 py-3">
        <span className="bg-muted border-qb-outline relative h-[77px] w-[136px] shrink-0 overflow-hidden rounded-[12px] border"
          data-testid="search-row-cover">
          {plays ? <VideoPoster player={card.video!} cover={card.cover} />
            : card.cover ? <LazyImage fileId={card.cover} variant="w640" alt="" className={place} /> : null}
          {plays && card.videoDurationSec != null && card.videoDurationSec > 0 && (
            <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-xs leading-4 font-semibold text-white"
              data-testid="search-row-length">{lengthText(card.videoDurationSec)}</span>
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="line-clamp-2 text-[15px] leading-5 font-bold" data-testid="search-row-title">{card.name}</span>
          {sponsor && (
            <span className="text-muted-foreground flex min-w-0 gap-1 text-[13px] leading-4 whitespace-nowrap"
              data-testid="search-row-sponsor">
              <span className="min-w-0 truncate">{sponsor}</span>
              {/* Q127: a video says the day it was published, as its post on the home does (①v). */}
              {card.kind === 'VIDEO' ? <PublishedText startAt={card.startAt} at={at} testId="search-row-date" />
                : <span className="contents" data-testid="search-row-left"><TimeLeftText endAt={card.endAt} at={at} /></span>}
            </span>
          )}
          <span className="text-qb-reward-foreground truncate text-[13px] leading-4 font-semibold"
            data-testid="search-row-reward">{rewardLine(card, t)}</span>
          {gains.length > 0 && (
            // Q122a3: wraps as the board's line does (not cut); the ✦ stays by the first line.
            <span className="text-primary flex min-w-0 items-start gap-1 text-[13px] leading-4 font-semibold"
              data-testid="search-row-gains">
              <span className="flex h-4 shrink-0 items-center"><GainMark /></span>
              <span className="min-w-0 break-words" data-testid="search-row-gains-text">{gains.join(' · ')}</span>
            </span>
          )}
        </span>
      </Link>
    </li>
  )
}

/** The rows' grey shapes while the first page comes (⑦d): the cover's frame and three lines, no spinner. */
export function SearchRowsPlaceholder({ count = 4 }: { count?: number }) {
  return (
    <Loading data-testid="search-loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="border-border -mx-4 flex gap-3 border-b px-4 py-3" data-testid="search-row-placeholder">
          <Bone.Media className="h-[77px] w-[136px] shrink-0 rounded-[12px]" />
          <div className="flex flex-1 flex-col gap-2 pt-1">
            <Bone.Bar width={90} title />
            <Bone.Bar width={60} />
            <Bone.Bar width={45} />
          </div>
        </div>
      ))}
    </Loading>
  )
}

/**
 * A Sponsor's row (Q114 C10; Q122a's tab "Sponsors"): the picture, the name, how many quizzes are open; the whole row
 * leads to the Sponsor's page, or, for a Sponsor without one (T3), to its quizzes: the search by its company.
 */
export function SearchSponsorRow({ sponsor }: { sponsor: Pick<SponsorHit, 'handle' | 'company' | 'avatar' | 'open'> }) {
  const { t } = useTranslation(APP)
  const to = sponsor.handle ? sponsorPagePath(sponsor.handle) : `${SEARCH_PATH}?q=${encodeURIComponent(sponsor.company)}`
  return (
    <li>
      <Link to={to} data-testid="search-sponsor" data-page={sponsor.handle ? 'true' : 'false'}
        className="hover:bg-accent/60 flex items-center gap-3 px-4 py-3">
        <SponsorPicture avatar={sponsor.avatar} name={sponsor.company} />
        <span className="flex min-w-0 flex-col text-[15px] leading-5">
          <span className="truncate font-bold">{sponsor.company}</span>
          <span className="text-muted-foreground" data-testid="search-sponsor-open">
            {t('frame.search.open', { count: sponsor.open })}
          </span>
        </span>
      </Link>
    </li>
  )
}
