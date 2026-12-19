import { i18n, useAuth } from '@jabiz/client'
import { Button, cn, notify, PageState } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Award, ChevronRight, Share } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Avatar } from '../avatar/Avatar'
import { appUrl, readHeldAchievements, takerPagePath, type HeldAchievement } from '../certificates/api'
import { certificateDetailPath } from '../certificates/CertificateDetailPage'
import { ACHIEVEMENTS_QUERY } from '../certificates/CertificatesPart'
import { FINISHED_PATH, SEARCH_PATH } from '../frame/areas'
import { Bone, Loading } from '../frame/Placeholder'
import { dayText } from '../frame/days'
import { TopBar } from '../frame/Header'
import '../frame/messages'
import { MAPS_PATH, mapPath } from '../maps/paths'
import { APP } from '../messages'
import { answeredRow } from '../pages/HistoryPage'
import { PROFILE_QUERY } from '../pages/ProfileForm'
import { accountPath } from '../pages/accountPaths'
import { readMyProfile } from '../qb/api'
import { brandNameIn } from '../qb/sponsorShown'
import { ThumbBlank } from '../qb/view/ThumbBlank'
import { pickText, type I18nText } from '../qb/legal'
import { QB } from '../qb/messages'
import { sponsorPagePath } from '../qb/page'
import { readHistory, type HistoryRow } from '../qb/play'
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
 * name, the place, since when and the streak; the four numbers; the last 12 weeks; skills, achievements, the Sponsors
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

/** Where the taker lives: the city, else the country by its name. */
function placeText(city: string | null | undefined, country: string | null | undefined): string | null {
  if (city?.trim()) return city.trim()
  if (!country) return null
  try {
    return new Intl.DisplayNames([i18n.language], { type: 'region' }).of(country) ?? country
  } catch {
    return country
  }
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
      className={cn('text-foreground flex min-w-0 flex-col items-center gap-0.5 px-1 py-3', !first && 'border-border border-l')}>
      <span className={cn('text-xl font-extrabold tabular-nums', tone === 'primary' && 'text-primary',
        tone === 'reward' && 'text-qb-reward-foreground')} data-testid={`${testId}-value`}>{value}</span>
      <span className="text-muted-foreground truncate text-xs">{label}</span>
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
    queryFn: () => readHistory({ at, offset: 0, limit: RECENT_ROWS, count: true }) })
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

/** The page's shape in grey while the first reads come (⑦d): banner, name, numbers, the 12 weeks, rows. */
function ProfileLoading() {
  return (
    <Loading data-testid="profile-loading" className="-mx-4">
      <Bone.Media className="aspect-auto h-[120px] rounded-none" />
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
  // The top bar stands from the first frame on: loading or failing, the page does not jump when the rest comes.
  const bar = <TopBar title={t('frame.drawer.items.home')} />
  if (profile.isPending || activity.isPending || maps.isPending || held.isPending) return <>{bar}<ProfileLoading /></>
  if (activity.isError || profile.isError) {
    const failed = activity.isError ? activity : profile
    return (
      <>
        {bar}
        <PageState kind="error" description={problemText(failed.error)} data-testid="profile-error"
          action={<Button variant="outline" onClick={() => void failed.refetch()}>{tQb('retry')}</Button>} />
      </>
    )
  }
  const data = activity.data
  const name = profile.data?.displayName || displayName || ''
  const meta = [placeText(profile.data?.city, profile.data?.countryCode),
    joinedText(profile.data?.createdAt) && t('profile.joined', { date: joinedText(profile.data?.createdAt) }),
    data.streak > 0 ? t('profile.streak', { count: data.streak }) : null].filter(Boolean).join(' · ')
  const litMaps = maps.data?.filter((map) => map.litNodes > 0) ?? []
  const lit = litMaps.reduce((sum, map) => sum + map.litNodes, 0)
  const achievements = held.data ?? []
  const noSkills = maps.isSuccess && litMaps.length === 0
  const noAchievements = held.isSuccess && achievements.length === 0
  return (
    <section className="flex flex-col" aria-labelledby="page-title" data-testid="profile">
      {/* Board ⑦e (v289): the one top bar, 「主页」 in the middle; the banner and the picture under it. */}
      {bar}
      <div aria-hidden className="from-primary/20 to-accent -mx-4 h-[120px] bg-gradient-to-br" data-testid="profile-banner" />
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
        {meta && <span className="text-muted-foreground text-sm" data-testid="profile-meta">{meta}</span>}
      </div>
      <nav aria-label={t('profile.numbersLabel')} className="border-border mt-3.5 grid grid-cols-4 rounded-[16px] border"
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
