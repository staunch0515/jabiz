import { i18n } from '@jabiz/client'
import { cn } from '@jabiz/ui'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Play, Sparkle } from 'lucide-react'
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { dayText } from '../../frame/days'
import { EmptyState } from '../../frame/EmptyState'
import { LoadMore } from '../../frame/LoadMore'
import { Bone, Loading } from '../../frame/Placeholder'
import { APP } from '../../messages'
import { shownLanguages } from '../../qb/api'
import { ThumbBlank } from '../../qb/view/ThumbBlank'
import { formatKudos } from '../../qb/kudos'
import { paysSomething, videoLengthWords } from '../../qb/view/FeedCard'
import { readFeed, type FeedCard } from '../../qb/play'
import { useMainlandChina } from '../../qb/region'
import { Link, navigate } from '../../qb/router'
import { LazyImage } from '../../qb/view/LazyImage'
import { VideoPoster } from '../../qb/view/VideoPoster'
import { useWatchedVideos } from '../../videoview/reporter'
import { QBVIEW } from '../../qb/view/messages'
import { prizeOf } from '../../qb/view/prize'
import { openTime, openTimeText } from '../../qb/view/openTime'
import { readPagePublications } from '../api'
import { readPastPublications, type PastPublication } from './api'
import { PUBLICATION_FILTERS, sitePath, type PublicationFilter } from './paths'
import './messages'

/** The ended publications read at a time (scrolling loads the next). */
export const PAST_PAGE = 20
/** The live ones are read at once: a Sponsor has few going at a time. */
export const LIVE_LIMIT = 100

/** One row of ㉑b, live or ended, as the board draws it. */
export interface SiteRow {
  publicationId: string
  name: string
  cover: string | null
  /** The month it is listed under: a live one's start, an ended one's end. */
  monthOf: string
  live: boolean
  endAt: string
  reward: string
  gainNodes: number | null
  gainAchievement: string | null
  passed: boolean
  answered: boolean
  /** Q127 (㉑b2): a video publication: its length (null: unknown), whether the caller watched it, its player if known. */
  video?: { durationSec: number | null; viewed: boolean; player: string | null }
}

type T = (key: string, options?: Record<string, unknown>) => string

/** The reward line: a named prize and what it is worth, else "最高 N 学分". */
export function rewardText(row: { rewardMethod: string; maxReward: unknown; prizeName?: string | null
  redeemDescription?: string | null; digitalDescription?: string | null }, t: T): string {
  const prize = prizeOf(row)
  const amount = formatKudos(row.maxReward)
  if (prize) return t('site.publications.prizeWorth', { prize, amount })
  // ⑦c: a quiz that pays nothing says no amount, never "最高 0 学分".
  return paysSomething(row.maxReward) ? t('site.publications.upTo', { amount }) : ''
}

export function liveRow(card: FeedCard, t: T): SiteRow {
  return { publicationId: card.publicationId, name: card.name, cover: card.cover, monthOf: card.startAt, live: true,
    endAt: card.endAt, reward: rewardText(card, t), gainNodes: card.gainNodes ?? null, gainAchievement: card.gainAchievement ?? null,
    passed: card.myPassed === true, answered: !!card.myAttemptId,
    ...(card.kind === 'VIDEO' ? { reward: '', gainNodes: null, gainAchievement: null,
      video: { durationSec: card.videoDurationSec ?? null, viewed: !!card.viewedAt, player: card.video } } : {}) }
}

export function pastRow(row: PastPublication, t: T): SiteRow {
  return { publicationId: row.publicationId, name: row.name, cover: row.cover, monthOf: row.endAt, live: false,
    endAt: row.endAt, reward: rewardText(row, t), gainNodes: row.gainNodes, gainAchievement: row.gainAchievement,
    passed: row.myPassed, answered: row.answered,
    ...(row.kind === 'VIDEO' ? { reward: '', gainNodes: null, gainAchievement: null, passed: false,
      video: { durationSec: row.videoDurationSec, viewed: !!row.viewedAt, player: row.video } } : {}) }
}

/**
 * Q127 (㉑b2): a video's one line: "视频 · 1 分 12 秒", then "看过" once the caller watched it, else the day it ended
 * when it has ("视频 · 1 分 40 秒 · 11月30日结束").
 */
export function videoLine(row: Pick<SiteRow, 'live' | 'endAt'> & { video: NonNullable<SiteRow['video']> }, at: string,
  language: string, t: T, tView: T): string {
  return [
    tView('video.kind'),
    videoLengthWords(row.video.durationSec, tView),
    row.video.viewed ? t('site.publications.viewed')
      : row.live ? null : t('site.publications.ended', { date: dayText(row.endAt, at, language, t('site.record.today')) }),
  ].filter((part): part is string => !!part).join(' · ')
}

/** What passing gives: "点亮 N 个技能点 · 成就「…」"; null when nothing. */
export function gainsText(row: Pick<SiteRow, 'gainNodes' | 'gainAchievement'>, t: T): string | null {
  const parts = [
    row.gainNodes ? t('site.publications.gains', { count: row.gainNodes }) : null,
    row.gainAchievement ? t('site.publications.achievement', { name: row.gainAchievement }) : null,
  ].filter((part): part is string => !!part)
  return parts.length > 0 ? parts.join(' · ') : null
}

/** The state line: going and how long is left, or the day it ended; "· 你合格" when the caller passed. */
export function stateText(row: Pick<SiteRow, 'live' | 'endAt' | 'passed'>, at: string, language: string, t: T,
  tView: T): string {
  let text: string
  if (row.live) {
    // Board ⑦e: the home card's sentence.
    const open = openTime(row.endAt, at)
    const said = open ? openTimeText(open, language) : null
    const leftText = said ? tView(said.key, said.values) : ''
    text = t('site.publications.live', { left: leftText })
  } else {
    text = t('site.publications.ended', { date: dayText(row.endAt, at, language, t('site.record.today')) })
  }
  return row.passed ? text + t('site.publications.passed') : text
}

/** The month a row is listed under ("12月"; the year too when not this one). */
export function monthText(time: string, at: string, language: string): string {
  const day = new Date(time)
  if (Number.isNaN(day.getTime())) return ''
  const sameYear = day.getFullYear() === new Date(at).getFullYear()
  return new Intl.DateTimeFormat(language, { month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).format(day)
}

/**
 * The rows a filter keeps: all; going (㉑b2: quizzes, never a video); the videos, going and ended; going and never
 * answered (quizzes: a video is not answered); ended.
 */
export function keepRow(row: SiteRow, filter: PublicationFilter): boolean {
  if (filter === 'live') return row.live && !row.video
  if (filter === 'video') return !!row.video
  if (filter === 'new') return row.live && !row.answered && !row.video
  if (filter === 'ended') return !row.live
  return true
}

/**
 * Board ㉑b 发布: every public publication of the Sponsor, going ones first (the home's feed of this Sponsor: what the
 * caller can answer, by the same rules), then the ended ones (the last to end first, loaded as the list is scrolled),
 * under the month; the four chips filter them, each with its number.
 */
export function PublicationsTab({ handle, country, at, filter, sponsor }: { handle: string; country: string | null; at: string
  filter: PublicationFilter
  /** The site's Sponsor, whose picture stands in a thumbnail without a cover (⑦c rule 7). */
  sponsor?: { avatar: string | null; name: string } }) {
  const { t } = useTranslation(APP)
  const language = i18n.language
  const languages = shownLanguages(language)
  const region = useMainlandChina()
  const live = useQuery({
    queryKey: ['qb', 'sponsor-site', handle, 'live', at, country, languages, region.mainlandChina],
    queryFn: () => readFeed({ at, country, languages, mainlandChina: region.mainlandChina, sponsor: handle,
      includeAnswered: true, limit: LIVE_LIMIT }),
    enabled: !region.pending,
  })
  const past = useInfiniteQuery({
    queryKey: ['qb', 'sponsor-site', handle, 'past', at, language],
    queryFn: ({ pageParam }) => readPastPublications(handle, at, language, pageParam, PAST_PAGE),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const read = pages.reduce((sum, page) => sum + page.items.length, 0)
      return read < last.total ? read : undefined
    },
  })
  // ㉑b2: the ended videos, for the chip's number and its list (the filter is the template's, so the number is of all).
  const pastVideos = useInfiniteQuery({
    queryKey: ['qb', 'sponsor-site', handle, 'past', at, language, 'VIDEO'],
    queryFn: ({ pageParam }) => readPastPublications(handle, at, language, pageParam, PAST_PAGE, 'VIDEO'),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const read = pages.reduce((sum, page) => sum + page.items.length, 0)
      return read < last.total ? read : undefined
    },
  })
  // Q127: a video watched in this tab says so at once (the server says so from the next read).
  const watched = useWatchedVideos()
  if (live.isPending || past.isPending || pastVideos.isPending) return <PublicationsPlaceholder />
  if (live.isError && past.isError) {
    return <EmptyState title={t('site.publications.none')} data-testid="site-publications-error" />
  }
  // Q121d's de-duplication: a card live past its end is listed by the template of ended ones, not twice.
  const seen = (row: SiteRow): SiteRow => row.video && !row.video.viewed && watched.has(row.publicationId)
    ? { ...row, video: { ...row.video, viewed: true } } : row
  const endedOf = (pages: typeof past.data) => (pages?.pages ?? []).flatMap((page) => page.items)
    .map((row) => seen(pastRow(row, t)))
  const onlyVideos = filter === 'video'
  const listed = onlyVideos ? pastVideos : past
  const ended = endedOf(listed.data)
  const endedIds = new Set([...endedOf(past.data), ...endedOf(pastVideos.data)].map((row) => row.publicationId))
  const going = (live.data?.items ?? []).filter((card) => !endedIds.has(card.publicationId))
    .sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt)).map((card) => seen(liveRow(card, t)))
  const endedTotal = past.data?.pages[0]?.total ?? endedOf(past.data).length
  const endedVideos = pastVideos.data?.pages[0]?.total ?? 0
  const counts: Record<PublicationFilter, number> = {
    all: going.length + endedTotal,
    live: going.filter((row) => keepRow(row, 'live')).length,
    video: going.filter((row) => !!row.video).length + endedVideos,
    new: going.filter((row) => keepRow(row, 'new')).length,
    ended: endedTotal,
  }
  const rows = [...going, ...ended].filter((row) => keepRow(row, filter))
  const loadsEnded = filter === 'all' || filter === 'ended' || onlyVideos
  return (
    <div className="flex flex-col" data-testid="site-publications">
      <div role="tablist" aria-label={t('site.publications.filters')} className="flex gap-2 overflow-x-auto px-3.5 pt-3.5 pb-1.5">
        {PUBLICATION_FILTERS.map((key) => {
          const on = key === filter
          return (
            <button key={key} type="button" role="tab" aria-selected={on} data-testid={`site-filter-${key}`}
              onClick={() => navigate(sitePath(handle, 'publications', key), { replace: true })}
              className={cn('h-[34px] shrink-0 rounded-full border px-3.5 text-sm',
                on ? 'bg-foreground text-background border-foreground' : 'border-input text-foreground bg-background')}>
              {counts[key] > 0 ? t(`site.publications.filter.${key}`, { count: counts[key] })
                : t(`site.publications.filterName.${key}`)}
            </button>
          )
        })}
      </div>
      {rows.length === 0 ? (
        <EmptyState title={emptyTitle(filter, counts, t)} data-testid="site-publications-empty" />
      ) : <SiteRowList rows={rows} at={at} sponsor={sponsor} />}
      {loadsEnded && (
        <LoadMore hasMore={!!listed.hasNextPage} loading={listed.isFetchingNextPage} error={listed.isFetchNextPageError}
          cause={listed.error} onMore={() => void listed.fetchNextPage()} end="none" />
      )}
    </div>
  )
}

/**
 * ⑦c, ㉑b: what an empty list says, by its filter: nothing at all is "none here yet"; 进行中 with none going "none going
 * now"; 没答过 with some going, all answered, "you have answered all the going ones" (with none going, as 进行中).
 */
export function emptyTitle(filter: PublicationFilter, counts: Record<PublicationFilter, number>,
  t: (key: string) => string): string {
  if (counts.all === 0) return t('site.publications.none')
  if (filter === 'video') return t('site.publications.noneVideo')
  if (filter === 'ended') return t('site.publications.noneEnded')
  if (filter === 'new' && counts.live > 0) return t('site.publications.noneNew')
  return t('site.publications.noneLive')
}

/** ㉑b's rows under their months. */
export function SiteRowList({ rows, at, sponsor }: { rows: readonly SiteRow[]; at: string; sponsor?: { avatar: string | null; name: string } }) {
  const { t } = useTranslation(APP)
  const { t: tView } = useTranslation(QBVIEW)
  const language = i18n.language
  return (
    <ul className="flex flex-col" data-testid="site-publication-rows">
      {rows.map((row, i) => {
        const month = monthText(row.monthOf, at, language)
        const heading = i === 0 || monthText(rows[i - 1].monthOf, at, language) !== month
        const gains = gainsText(row, t)
        return (
          <Fragment key={row.publicationId}>
            {heading && (
              <li aria-hidden={false} className="text-muted-foreground px-3.5 pt-3 pb-0.5 text-[13px] font-bold"
                data-testid="site-publication-month">
                <h2>{month}</h2>
              </li>
            )}
            <li>
              <Link to={`/p/${encodeURIComponent(row.publicationId)}`} data-testid="site-publication"
                data-state={row.live ? 'live' : 'ended'} data-kind={row.video ? 'VIDEO' : undefined}
                className="text-foreground flex items-center gap-3 px-3.5 py-2.5 no-underline">
                <span className="bg-muted relative h-[54px] w-24 shrink-0 overflow-hidden rounded-[10px]"
                  data-testid="site-publication-cover">
                  {row.cover
                    ? <LazyImage fileId={row.cover} variant="w320" alt="" publicFile className="absolute inset-0 size-full" />
                    : row.video?.player ? <VideoPoster player={row.video.player} cover={null} frame />
                    : <ThumbBlank avatar={sponsor?.avatar} name={sponsor?.name || row.name} className="size-10 text-sm" publicFile />}
                  {/* ㉑b2: a video's thumbnail has ▶ at its left corner. */}
                  {row.video && (
                    <span aria-hidden className="absolute bottom-1 left-1 flex size-5 items-center justify-center rounded-full bg-black/70 text-white"
                      data-testid="site-publication-play">
                      <Play className="size-2.5 fill-current" />
                    </span>
                  )}
                </span>
                <span className="border-border flex min-w-0 flex-1 flex-col gap-[3px] border-b pb-2.5">
                  <span className="truncate text-[15px] font-bold">{row.name}</span>
                  {row.reward && <span className="text-qb-reward-foreground truncate text-[13px]">{row.reward}</span>}
                  {gains && (
                    <span className="text-primary flex items-center gap-1 text-[13px] leading-[1.4] font-semibold"
                      data-testid="site-publication-gains">
                      <Sparkle aria-hidden className="size-3.5 shrink-0" />{gains}
                    </span>
                  )}
                  {row.video
                    // ㉑b2: a video's one line, in grey: its kind, its length, and whether it was watched or has ended.
                    ? <span className="text-muted-foreground truncate text-[13px]" data-testid="site-publication-video">
                      {videoLine({ ...row, video: row.video }, at, language, t, tView)}
                    </span>
                    : <span className={cn('text-[13px] font-semibold', row.live ? 'text-primary' : 'text-muted-foreground')}
                      data-testid="site-publication-state">
                      {stateText(row, at, language, t, tView)}
                    </span>}
                </span>
              </Link>
            </li>
          </Fragment>
        )
      })}
    </ul>
  )
}

/** Signed out: the Sponsor's publications going now, from the public template (Q60a), as ㉑b's rows. */
export function PublicPublications({ handle, at }: { handle: string; at: string }) {
  const { t } = useTranslation(APP)
  const region = useMainlandChina()
  const coverLanguage = i18n.language.slice(0, 2)
  const live = useQuery({ queryKey: ['qb', 'sponsor-page-publications', handle, region.mainlandChina, coverLanguage],
    queryFn: () => readPagePublications(handle, region.mainlandChina), enabled: !region.pending })
  if (live.isPending) return <PublicationsPlaceholder />
  const rows = (live.data ?? []).map((card): SiteRow => ({ publicationId: card.publicationId, name: card.name,
    cover: card.cover ?? null, monthOf: card.startAt, live: true, endAt: card.endAt,
    reward: rewardText({ rewardMethod: card.rewardMethod, maxReward: card.maxReward }, t), gainNodes: null,
    gainAchievement: null, passed: false, answered: false }))
  if (rows.length === 0) return <EmptyState title={t('site.publications.none')} data-testid="site-publications-empty" />
  return <div className="flex flex-col pt-1.5" data-testid="site-publications"><SiteRowList rows={rows} at={at} /></div>
}

function PublicationsPlaceholder() {
  return (
    <Loading className="gap-3 px-3.5 pt-3.5" data-testid="site-publications-loading">
      <div className="flex gap-2">{Array.from({ length: 4 }, (_, i) => <Bone.Bar key={i} width={20} title />)}</div>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Bone.Media className="h-[54px] w-24" />
          <div className="flex flex-1 flex-col gap-1.5"><Bone.Bar width={80} title /><Bone.Bar width={50} /><Bone.Bar width={40} /></div>
        </div>
      ))}
    </Loading>
  )
}
