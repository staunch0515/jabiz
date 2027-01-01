import { i18n, useAuth } from '@jabiz/client'
import { Button, cn, notify, PageState } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Award, CalendarDays, ChevronRight, Flame, MapPin, Share, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Avatar } from '../avatar/Avatar'
import { appUrl, readHeldAchievements, takerPagePath, type HeldAchievement } from '../certificates/api'
import { certificateDetailPath } from '../certificates/CertificateDetailPage'
import { ACHIEVEMENTS_QUERY } from '../certificates/CertificatesPart'
import { FINISHED_PATH, SEARCH_PATH } from '../frame/areas'
import { Bone, Loading } from '../frame/Placeholder'
import { dayText } from '../frame/days'
import { BackButton } from '../frame/BackButton'
import { useClaimHead } from '../frame/Header'
import { XSPEC } from '../frame/xspec'
import '../frame/messages'
import { MAPS_PATH, mapPath } from '../maps/paths'
import { APP } from '../messages'
import { answeredRow } from '../pages/HistoryPage'
import { PROFILE_QUERY } from '../pages/ProfileForm'
import { accountPath } from '../pages/accountPaths'
import { readMyProfile } from '../qb/api'
import { cityShown } from '../qb/cities'
import { brandNameIn } from '../qb/sponsorShown'
import { ThumbBlank } from '../qb/view/ThumbBlank'
import { pickText, type I18nText } from '../qb/legal'
import { QB } from '../qb/messages'
import { sponsorPagePath } from '../qb/page'
import { readHistory, type HistoryRow } from '../qb/play'
import { Phrases } from '../qb/phrases/Phrases'
import { problemText } from '../qb/problems'
import { Link } from '../qb/router'
import { useSoundSetting } from '../qb/SoundSettings'
import { readMyMaps, type MapSummary } from '../qb/tree/api'
import { LazyImage } from '../qb/view/LazyImage'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { heatWeeks, readActivity, readFrequentSponsors, type Activity, type HeatLevel } from './api'
import './messages'

/*
 * The taker's profile (T1, boards ⑮ and ⑮e, canvas v1796613468-6445; docs/quizbuks/plans/impl/T1.md; v289: the one
 * top bar 「主页」 first, then the banner), the avatar over its edge with "share" and "edit profile" beside it; the
 * name, the place and since when on a line, the streak on its own; the four numbers; the last 12 weeks; skills, achievements, the Sponsors
 * visited most and the latest attempts. ⑮e: nothing answered yet, one block for skills and achievements with the way to the home page.
 */

/** How many rows each list shows here; the rest are a page away. */
const SKILL_ROWS = 4
const BADGES = 4
const SPONSOR_ROWS = 3
const RECENT_ROWS = 3

export const ACTIVITY_QUERY = ['qb', 'profile', 'activity'] as const
export const FREQUENT_SPONSORS_QUERY = ['qb', 'profile', 'sponsors'] as const
/** The same keys as the maps page's and ⑲'s, so the pages share what they read. */
const MY_MAPS_QUERY = ['qb', 'maps'] as const
const HELD_ACHIEVEMENTS_QUERY = [...ACHIEVEMENTS_QUERY, 'held'] as const

const language = () => (i18n.language ?? 'en').split('-')[0]

/** The month and year the taker joined ("2026年6月"). */
function joinedText(createdAt: string | null | undefined): string | null {
  if (!createdAt) return null
  const at = new Date(createdAt)
  if (Number.isNaN(at.getTime())) return null
  return new Intl.DateTimeFormat(i18n.language, { year: 'numeric', month: 'long' }).format(at)
}

/** Where the taker lives: the city in the interface's language, else the country by its name. */
function placeText(city: string | null | undefined, country: string | null | undefined): string | null {
  if (city?.trim()) return cityShown(country ?? null, city, i18n.language)
  if (!country) return null
  try {
    return new Intl.DisplayNames([i18n.language], { type: 'region' }).of(country) ?? country
  } catch {
    return country
  }
}

/**
 * One fact about the taker under the name: its icon and its words on one line, never broken inside (the requester,
 * 2027-01-02: the place, since when and the streak in one sentence were not clear). Only a very long typed place is cut.
 */
function Fact({ icon: Icon, children, testId }: { icon: LucideIcon; children: string; testId: string }) {
  return (
    <span className="flex max-w-full min-w-0 items-center gap-1" data-testid={testId}>
      <Icon aria-hidden className="size-4 shrink-0" />
      <span className="truncate">{children}</span>
    </span>
  )
}

const PILL = 'border-qb-outline text-foreground flex h-11 w-full items-center justify-center rounded-full border text-[15px] font-bold'

/** A whole-width pill to the page with all of a list. */
function AllLink({ to, children, testId }: { to: string; children: ReactNode; testId: string }) {
  return <Link to={to} className={PILL} data-testid={testId}>{children}</Link>
}

/** A section's heading with its grey note beside it. */
function SectionHead({ id, title, note, testId }: { id: string; title: string; note?: ReactNode; testId?: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <h2 id={id} className="text-[17px] font-extrabold">{title}</h2>
      {note != null && <span className="text-muted-foreground text-[13px]" data-testid={testId}>{note}</span>}
    </div>
  )
}

/** A section that could not be read: why, and a retry; the rest of the page stays. */
function SectionError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation(APP)
  return (
    <div className="text-muted-foreground flex items-center gap-3 text-sm" data-testid="profile-section-error">
      <span className="min-w-0 flex-1">{problemText(error)}</span>
      <Button variant="outline" size="sm" className="rounded-full" onClick={onRetry}>{t('profile.retry')}</Button>
    </div>
  )
}

/** Share: the public page of achievements when it is on (the system's sheet, else the link copied); else ⑲. */
function ShareButton() {
  const { t } = useTranslation(APP)
  const settings = useSoundSetting()
  const handle = settings.data?.publicPage === true ? settings.data.publicHandle : null
  const share = async () => {
    if (!handle) return
    const url = appUrl(takerPagePath(handle))
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: t('profile.shareTitle'), url })
      } catch {
        // Closed without sharing.
      }
      return
    }
    try {
      await navigator.clipboard.writeText(url)
      notify.success(t('profile.copied'))
    } catch {
      notify.error(url)
    }
  }
  const classes = 'border-qb-outline bg-background text-foreground flex size-[38px] items-center justify-center rounded-full border'
  if (!handle) {
    return (
      <Link to={accountPath('certificates')} aria-label={t('profile.share')} className={classes} data-testid="profile-share"
        data-share="settings"><Share aria-hidden className="size-[18px]" /></Link>
    )
  }
  return (
    <button type="button" aria-label={t('profile.share')} className={classes} data-testid="profile-share" data-share="page"
      onClick={() => void share()}><Share aria-hidden className="size-[18px]" /></button>
  )
}

/** One of the four numbers in the box, a link to the page that has them. */
function Figure({ to, value, label, tone, testId, first }: {
  to: string; value: number; label: string; tone?: 'primary' | 'reward'; testId: string; first?: boolean }) {
  return (
    <Link to={to} data-testid={testId} aria-label={`${label} ${value}`}
      className={cn('text-foreground flex flex-col items-center gap-0.5 px-0.5 py-3', !first && 'border-border border-l')}>
      <span className={cn('text-xl font-extrabold tabular-nums', tone === 'primary' && 'text-primary',
        tone === 'reward' && 'text-qb-reward-foreground')} data-testid={`${testId}-value`}>{value}</span>
      {/* A long name ("Skill items unlocked") takes a second line in its own cell; a cell is never narrower than its
          longest word (the grid's plain `1fr`), so "Achievements" stays whole on a narrow phone. */}
      <span className="text-muted-foreground text-center text-xs"><Phrases>{label}</Phrases></span>
    </Link>
  )
}

const LEVEL_CLASS: Record<HeatLevel, string> = {
  0: 'bg-muted',
  1: 'bg-primary/25',
  2: 'bg-primary/55',
  3: 'bg-primary',
}

/** The last 12 weeks: a column a week, Monday at the top, darker the more was finished that day. */
function Heatmap({ activity }: { activity: Activity }) {
  const { t } = useTranslation(APP)
  const weeks = heatWeeks(activity.days)
  return (
    <section aria-labelledby="profile-heat-title" className="flex flex-col gap-2 px-4 pt-5" data-testid="profile-heatmap">
      <SectionHead id="profile-heat-title" title={t('profile.heat.title')} testId="profile-active-days"
        note={activity.activeDays > 0 ? t('profile.heat.days', { count: activity.activeDays }) : t('profile.heat.empty')} />
      {/* v289 (⑮): the twelve weeks across the whole width, a column each, every column from Monday at the top; the
          current week's days after today stay empty, so its column lines up with the others. */}
      <div aria-hidden className="grid w-full grid-cols-12 items-start gap-1" data-testid="profile-heat-grid">
        {weeks.map((week, w) => (
          <div key={w} className="grid grid-rows-7 gap-1" data-testid="profile-heat-week">
            {week.map((level, d) => (
              <span key={d} className={cn('block aspect-square w-full rounded-[4px]',
                level === null ? 'bg-transparent' : LEVEL_CLASS[level])}
                data-level={level ?? 'future'} data-testid="profile-heat-day" />
            ))}
          </div>
        ))}
      </div>
      <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs" data-testid="profile-heat-legend">
        <span>{t('profile.heat.legend')}</span>
        <span className="flex shrink-0 items-center gap-[3px]">
          {t('profile.heat.less')}
          {([0, 1, 2, 3] as const).map((level) => <span key={level} aria-hidden className={cn('size-3 rounded-[3px]', LEVEL_CLASS[level])} />)}
          {t('profile.heat.more')}
        </span>
      </div>
    </section>
  )
}

/** The owner of a map as the rows name it: the Sponsor's company, or the brand for the platform's. */
function ownerOf(map: MapSummary): string {
  if (map.ownerKind === 'PLATFORM') return brandNameIn(language())
  return map.sponsorCompany ?? ''
}

/** A map's row: the ring with the share lit, "茶山 18/32", who drew it and what was lit last (a tier: the tier). */
function SkillRow({ map }: { map: MapSummary }) {
  const { t } = useTranslation(APP)
  const share = map.nodes > 0 ? Math.min(1, map.litNodes / map.nodes) : 0
  const lastLit = map.lastLitName ? pickText(map.lastLitName, i18n.language).text : ''
  const detail = !lastLit ? null : map.kind === 'TIERS' ? t('profile.skills.tier', { name: lastLit })
    : t('profile.skills.lastLit', { name: lastLit })
  const sub = [ownerOf(map), detail].filter(Boolean).join(' · ')
  return (
    <Link to={mapPath(map.treeId)} className="text-foreground flex items-center gap-3 py-1" data-testid="profile-skill"
      data-tree={map.treeId}>
      <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-full"
        style={{ background: `conic-gradient(var(--primary) ${Math.round(share * 360)}deg, var(--muted) 0)` }}>
        <span className="bg-background text-primary flex size-[34px] items-center justify-center rounded-full text-xs font-extrabold">
          {Math.round(share * 100)}%
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-base font-bold">{`${pickText(map.name, i18n.language).text} ${map.litNodes}/${map.nodes}`}</span>
        {sub && <span className="text-muted-foreground truncate text-[13px]" data-testid="profile-skill-sub">{sub}</span>}
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
    </Link>
  )
}

/** A badge: the gold medal (taker v232: every badge is gold; the colours meant nothing), its name in two lines. */
function Badge({ achievement }: { achievement: HeldAchievement }) {
  const name = pickText(achievement.name, i18n.language).text
  const to = achievement.certificateId ? certificateDetailPath(achievement.certificateId) : accountPath('certificates')
  return (
    <Link to={to} className="text-foreground flex min-w-0 flex-col items-center gap-1.5 text-center" data-testid="profile-badge"
      data-tone="gold">
      <span aria-hidden className="bg-qb-reward/15 border-qb-reward text-qb-reward-foreground flex size-16 items-center
        justify-center rounded-full border-2">
        <Award className="size-[30px]" strokeWidth={1.8} />
      </span>
      <span className="line-clamp-2 text-[13px] leading-[1.3] font-semibold">{name}</span>
    </Link>
  )
}

function Skills({ maps }: { maps: MapSummary[] }) {
  const { t } = useTranslation(APP)
  const lit = maps.filter((map) => map.litNodes > 0)
    .sort((a, b) => (b.lastLitAt ?? '').localeCompare(a.lastLitAt ?? ''))
  const total = lit.reduce((sum, map) => sum + map.litNodes, 0)
  return (
    <section aria-labelledby="profile-skills-title" className="flex flex-col gap-2.5 px-4 pt-6" data-testid="profile-skills">
      <SectionHead id="profile-skills-title" title={t('profile.skills.title')}
        note={t('profile.skills.note', { lit: total, maps: lit.length })} />
      {lit.slice(0, SKILL_ROWS).map((map) => <SkillRow key={map.treeId} map={map} />)}
      <AllLink to={MAPS_PATH} testId="profile-skills-all">{t('profile.skills.all', { count: lit.length })}</AllLink>
    </section>
  )
}

function Achievements({ held }: { held: HeldAchievement[] }) {
  const { t } = useTranslation(APP)
  return (
    <section aria-labelledby="profile-achievements-title" className="flex flex-col gap-3 px-4 pt-6"
      data-testid="profile-achievements">
      <SectionHead id="profile-achievements-title" title={t('profile.achievements.title')}
        note={t('profile.achievements.note', { count: held.length })} />
      <div className="grid grid-cols-4 gap-2">
        {held.slice(0, BADGES).map((achievement) => <Badge key={achievement.key} achievement={achievement} />)}
      </div>
      <AllLink to={accountPath('certificates')} testId="profile-achievements-all">
        {t('profile.achievements.all', { count: held.length })}
      </AllLink>
    </section>
  )
}

/** ⑮e: skills and achievements both empty, in one block with the way to the home page. */
function NothingYet({ skills, achievements }: { skills: boolean; achievements: boolean }) {
  // Only ⑮e (both empty) has the way to the home page; one empty list beside the other's rows says only its sentence.
  const { t } = useTranslation(APP)
  return (
    <section aria-label={`${t('profile.skills.title')} ${t('profile.achievements.title')}`}
      className="flex flex-col gap-3.5 px-4 pt-6" data-testid="profile-nothing">
      {skills && (
        <div className="flex flex-col gap-1" data-testid="profile-skills-empty">
          <h2 className="text-[17px] font-extrabold">{t('profile.skills.title')}</h2>
          <span className="text-muted-foreground text-sm">{t('profile.skills.empty')}</span>
        </div>
      )}
      {achievements && (
        <div className="flex flex-col gap-1" data-testid="profile-achievements-empty">
          <h2 className="text-[17px] font-extrabold">{t('profile.achievements.title')}</h2>
          <span className="text-muted-foreground text-sm">{t('profile.achievements.empty')}</span>
        </div>
      )}
      {skills && achievements && <AllLink to="/" testId="profile-to-feed">{t('profile.toFeed')}</AllLink>}
    </section>
  )
}

function Sponsors() {
  const { t } = useTranslation(APP)
  const [all, setAll] = useState(false)
  const sponsors = useQuery({ queryKey: FREQUENT_SPONSORS_QUERY, queryFn: () => readFrequentSponsors(50) })
  if (sponsors.isPending) return null
  if (sponsors.isError) {
    return (
      <section className="px-4 pt-6"><SectionError error={sponsors.error} onRetry={() => void sponsors.refetch()} /></section>
    )
  }
  const rows = sponsors.data.items
  if (rows.length === 0) return null
  const shown = all ? rows : rows.slice(0, SPONSOR_ROWS)
  const more = rows.length - shown.length
  return (
    <section aria-labelledby="profile-sponsors-title" className="flex flex-col gap-1 px-4 pt-6" data-testid="profile-sponsors">
      <h2 id="profile-sponsors-title" className="mb-1.5 text-[17px] font-extrabold">{t('profile.sponsors.title')}</h2>
      {shown.map((row) => {
        const tier = row.tier ? pickText(row.tier as I18nText, i18n.language).text : ''
        const body = (
          <>
            <SponsorPicture avatar={row.avatar} name={row.company} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex min-w-0 items-center gap-1.5 text-[15px] font-bold">
                <span className="truncate">{row.company}</span>
                {tier && (
                  <span className="bg-accent text-primary inline-flex h-5 shrink-0 items-center rounded-full px-2 text-xs font-bold"
                    data-testid="profile-sponsor-tier">{tier}</span>
                )}
              </span>
              <span className="text-muted-foreground text-[13px]">{t('profile.sponsors.answered', { count: row.attempts })}</span>
            </span>
          </>
        )
        // Every row opens (board ⑮, with its ›): the Sponsor's page, or, before they published one, the search for
        // their name (it finds their open quizzes).
        const to = row.handle ? sponsorPagePath(row.handle) : `${SEARCH_PATH}?q=${encodeURIComponent(row.company)}`
        return (
          <Link key={row.sponsorId} to={to} className="text-foreground flex items-center gap-3 py-2"
            data-testid="profile-sponsor">
            {body}
            <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
          </Link>
        )
      })}
      {more > 0 && (
        <button type="button" className={cn(PILL, 'mt-1.5')} onClick={() => setAll(true)} data-testid="profile-sponsors-more">
          {t('profile.sponsors.more', { count: more })}
        </button>
      )}
    </section>
  )
}

/** The state at the right of a recent row: passed, not passed, in progress, done (a survey). */
function recentState(row: HistoryRow, t: (key: string) => string): { text: string; primary: boolean } {
  if (row.category === 'IN_PROGRESS') return { text: t('profile.recent.inProgress'), primary: false }
  if (row.category === 'FAILED' || row.category === 'TIMED_OUT') return { text: t('profile.recent.failed'), primary: false }
  if (row.kind === 'SURVEY') return { text: t('profile.recent.submitted'), primary: true }
  return { text: t('profile.recent.passed'), primary: true }
}

function Recent() {
  const { t, i18n: { language: lang } } = useTranslation(APP)
  const [at] = useState(() => new Date().toISOString())
  const recent = useQuery({ queryKey: ['qb', 'profile', 'recent', at, i18n.language],
    // Q127: what was answered lately; a video watched is in the record, not here.
    queryFn: () => readHistory({ at, attemptsOnly: true, offset: 0, limit: RECENT_ROWS, count: true }) })
  if (recent.isPending) return null
  if (recent.isError) {
    return <section className="px-4 pt-6"><SectionError error={recent.error} onRetry={() => void recent.refetch()} /></section>
  }
  const rows = recent.data.items
  if (rows.length === 0) return null
  return (
    <section aria-labelledby="profile-recent-title" className="flex flex-col gap-1 px-4 pt-6 pb-6" data-testid="profile-recent">
      <h2 id="profile-recent-title" className="mb-1.5 text-[17px] font-extrabold">{t('profile.recent.title')}</h2>
      {rows.map((row) => {
        const state = recentState(row, t)
        const sponsor = row.sponsorCompany ?? row.sponsorName ?? null
        // The boards' day words, as on the history page: 今天, else 11月28日.
        const when = dayText(row.submittedAt ?? row.startedAt, at, lang, t('history.row.today'))
        const to = answeredRow(row, at, t, lang).to
        return (
          <Link key={row.attemptId} to={to} className="text-foreground border-border flex items-center gap-3 border-b py-2"
            data-testid="profile-recent-row" data-category={row.category}>
            <span className="bg-muted relative h-[45px] w-20 shrink-0 overflow-hidden rounded-lg">
              {row.cover
                ? <LazyImage fileId={row.cover} variant="w320" alt="" className="absolute inset-0 size-full" />
                // ⑦c 7: a quiz without a cover shows the Sponsor's round picture, as on 已答.
                : <ThumbBlank avatar={row.sponsorAvatar} name={sponsor || row.name} className="size-8 text-sm" />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-[15px] font-bold">{row.name}</span>
              <span className="text-muted-foreground truncate text-[13px]">{sponsor ? `${sponsor} · ${when}` : when}</span>
            </span>
            <span className={cn('shrink-0 text-[13px] font-bold', state.primary ? 'text-primary' : 'text-muted-foreground')}
              data-testid="profile-recent-state">{state.text}</span>
          </Link>
        )
      })}
      <div className="mt-2.5">
        <AllLink to="/history" testId="profile-recent-all">
          {t('profile.recent.all', { count: recent.data.total ?? rows.length })}
        </AllLink>
      </div>
    </section>
  )
}

/** Board ⑦e2a (v292): the cover's height; it reaches the top of the screen, no bar above it. */
const COVER = 'h-[150px]'
const COVER_PX = 150

/** Whether the cover has gone under the top bar's place (⑦e2a): from then on the thin bar shows. */
export function coverScrolledAway(scrollY: number): boolean {
  return scrollY >= COVER_PX - XSPEC.headerHeight
}

function useCoverScrolledAway(): boolean {
  const [away, setAway] = useState(() => coverScrolledAway(window.scrollY))
  useEffect(() => {
    const update = () => setAway(coverScrolledAway(window.scrollY))
    window.addEventListener('scroll', update, { passive: true })
    update()
    return () => window.removeEventListener('scroll', update)
  }, [])
  return away
}

/**
 * Board ⑦e2a (v292): the profile has no top bar. ← floats over the cover's top left, in the avatar's slot of every
 * other page (a dark see-through circle, a white arrow); once the cover is scrolled away a thin bar of the bar's height
 * fades in over the page (the name and "Answered N"), never pushing it, and ← stays where it is, its circle fading
 * out. Both sit in a sticky box of no height, so nothing under them moves, loading or not, scrolled or not.
 */
function ProfileTop({ name, answered }: { name?: string; answered?: number }) {
  const { t } = useTranslation(APP)
  useClaimHead()
  const away = useCoverScrolledAway()
  return (
    <div className="sticky top-0 z-20 -mx-4 -mt-4 h-0" data-testid="profile-top">
      <h1 id="page-title" data-slot="page-title" tabIndex={-1} className="sr-only">{t('frame.drawer.items.home')}</h1>
      <div aria-hidden data-testid="profile-scrolled-bar" data-shown={away}
        className={cn('bg-background border-border absolute inset-x-0 top-0 flex h-(--x-header) flex-col items-center justify-center border-b',
          'transition-opacity duration-200 motion-reduce:transition-none', away ? 'opacity-100' : 'pointer-events-none opacity-0')}>
        <span className="max-w-[calc(100%-7rem)] truncate text-[17px] leading-tight font-extrabold" data-testid="profile-bar-name">{name}</span>
        {answered !== undefined && (
          <span className="text-muted-foreground text-xs leading-4" data-testid="profile-bar-answered">
            {t('profile.numbers.answered')} {answered}
          </span>
        )}
      </div>
      <div className="absolute top-[calc((var(--x-header)-var(--x-avatar))/2)] left-(--x-side)">
        <BackButton floating={!away} />
      </div>
    </div>
  )
}

/** The cover at the very top (⑦e2a), under ←. */
function Cover() {
  return <div aria-hidden className={cn('from-primary/20 to-accent -mx-4 bg-gradient-to-br', COVER)} data-testid="profile-banner" />
}

/** The page's shape in grey while the first reads come (⑦d): banner, name, numbers, the 12 weeks, rows. */
function ProfileLoading() {
  return (
    <Loading data-testid="profile-loading" className="-mx-4">
      <Bone.Media className={cn('aspect-auto rounded-none', COVER)} />
      {/* The picture over the banner's edge, as the page draws it. */}
      <div className="-mt-11 px-4"><Bone.Circle className="border-background size-[88px] border-4" /></div>
      <div className="flex flex-col gap-3 px-4 pt-3">
        <Bone.Bar width={40} title />
        <Bone.Bar width={60} />
        <Bone.Bar width={100} className="h-16 rounded-2xl" />
        <Bone.Bar width={30} title />
        <Bone.Bar width={70} className="h-[156px] rounded-lg" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <Bone.Circle className="size-11" />
            <div className="flex flex-1 flex-col gap-2"><Bone.Bar width={60} title /><Bone.Bar width={40} /></div>
          </div>
        ))}
      </div>
    </Loading>
  )
}

/** `/account`. The old addresses of My page's tabs (`?tab=`) lead to their pages (`LEGACY_APP_PATHS`). */
export function ProfilePage() {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const { displayName } = useAuth()
  const [at] = useState(() => new Date().toISOString())
  const profile = useQuery({ queryKey: PROFILE_QUERY, queryFn: readMyProfile })
  const activity = useQuery({ queryKey: [...ACTIVITY_QUERY, at], queryFn: () => readActivity(at) })
  const maps = useQuery({ queryKey: MY_MAPS_QUERY, queryFn: readMyMaps })
  const held = useQuery({ queryKey: HELD_ACHIEVEMENTS_QUERY, queryFn: readHeldAchievements })
  // ← and the cover stand from the first frame on: loading or failing, the page does not jump when the rest comes.
  const name = profile.data?.displayName || displayName || ''
  if (profile.isPending || activity.isPending || maps.isPending || held.isPending) {
    return <><ProfileTop name={name} /><ProfileLoading /></>
  }
  if (activity.isError || profile.isError) {
    const failed = activity.isError ? activity : profile
    return (
      <>
        <ProfileTop name={name} />
        <Cover />
        <PageState kind="error" description={problemText(failed.error)} data-testid="profile-error"
          action={<Button variant="outline" onClick={() => void failed.refetch()}>{tQb('retry')}</Button>} />
      </>
    )
  }
  const data = activity.data
  const place = placeText(profile.data?.city, profile.data?.countryCode)
  const joined = joinedText(profile.data?.createdAt)
  const litMaps = maps.data?.filter((map) => map.litNodes > 0) ?? []
  const lit = litMaps.reduce((sum, map) => sum + map.litNodes, 0)
  const achievements = held.data ?? []
  const noSkills = maps.isSuccess && litMaps.length === 0
  const noAchievements = held.isSuccess && achievements.length === 0
  return (
    <section className="flex flex-col" aria-labelledby="page-title" data-testid="profile">
      {/* Board ⑦e2a (v292): no top bar; the cover at the top with ← over it, the one picture under it. */}
      <ProfileTop name={name} answered={data.answered} />
      <Cover />
      <div className="-mt-11 flex items-end gap-2">
        <Avatar data-testid="profile-avatar" className="border-background size-[88px] border-4 text-[34px]" />
        <span className="flex-1" />
        <ShareButton />
        <Link to={accountPath('profile')} data-testid="profile-edit"
          className="border-qb-outline bg-background text-foreground flex h-[38px] items-center rounded-full border px-4 text-sm font-bold">
          {t('profile.edit')}
        </Link>
      </div>
      <div className="flex flex-col gap-1 pt-2.5">
        <h2 id="profile-name" className="text-2xl font-extrabold" data-testid="profile-name">{name}</h2>
        {(place || joined) && (
          <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-sm" data-testid="profile-meta">
            {place && <Fact icon={MapPin} testId="profile-place">{place}</Fact>}
            {joined && <Fact icon={CalendarDays} testId="profile-joined">{t('profile.joined', { date: joined })}</Fact>}
          </div>
        )}
        {data.streak > 0 && (
          <div className="text-primary flex text-sm font-semibold">
            <Fact icon={Flame} testId="profile-streak">{t('profile.streak', { count: data.streak })}</Fact>
          </div>
        )}
      </div>
      <nav aria-label={t('profile.numbersLabel')} className="border-border mt-3.5 grid grid-cols-[repeat(4,1fr)] rounded-[16px] border"
        data-testid="profile-numbers">
        <Figure first to="/history" value={data.answered} label={t('profile.numbers.answered')} testId="profile-number-answered" />
        <Figure to={FINISHED_PATH} value={data.passed} label={t('profile.numbers.passed')} tone="primary"
          testId="profile-number-passed" />
        <Figure to={MAPS_PATH} value={lit} label={t('profile.numbers.lit')} testId="profile-number-lit" />
        <Figure to={accountPath('certificates')} value={achievements.length} label={t('profile.numbers.achievements')}
          tone="reward" testId="profile-number-achievements" />
      </nav>
      <div className="-mx-4 flex flex-col">
        <Heatmap activity={data} />
        {noSkills && noAchievements ? <NothingYet skills achievements /> : (
          <>
            {maps.isError ? <section className="px-4 pt-6"><SectionError error={maps.error} onRetry={() => void maps.refetch()} /></section>
              : noSkills ? <NothingYet skills achievements={false} /> : <Skills maps={maps.data ?? []} />}
            {held.isError ? <section className="px-4 pt-6"><SectionError error={held.error} onRetry={() => void held.refetch()} /></section>
              : noAchievements ? <NothingYet skills={false} achievements /> : <Achievements held={achievements} />}
          </>
        )}
        <Sponsors />
        <Recent />
      </div>
    </section>
  )
}
