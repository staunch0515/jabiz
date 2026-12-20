import { i18n } from '@jabiz/client'
import { Button, cn } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../frame/EmptyState'
import { Bone, Loading } from '../../frame/Placeholder'
import { APP } from '../../messages'
import { brandNameIn } from '../../qb/sponsorShown'
import { ThumbBlank } from '../../qb/view/ThumbBlank'
import { Link } from '../../qb/router'
import { LazyImage } from '../../qb/view/LazyImage'
import { readSponsorContrib, type SponsorContrib } from './api'
import { sitePath } from './paths'
import './messages'
import { CARD, OUTLINE_PILL } from './style'

/** The page's time zone, where its months begin. */
export function pageZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

/** A big number the board's way: "28.6 万" in Chinese and Japanese, "286K" in English, as it is below 10,000. */
export function bigNumber(value: number, language: string): string {
  if (value < 10_000) return value.toLocaleString(language)
  const parts = new Intl.NumberFormat(language, { notation: 'compact', maximumFractionDigits: 1 }).formatToParts(value)
  const head = parts.filter((p) => p.type !== 'compact' && p.type !== 'literal').map((p) => p.value).join('')
  const unit = parts.find((p) => p.type === 'compact')?.value ?? ''
  return /^[a-z]/i.test(unit) ? `${head}${unit}` : `${head} ${unit}`
}

/** "12月", or "去年12月" for a month of the year before `at`'s. */
export function monthLabel(month: string, at: string, language: string,
  t: (key: string, options?: Record<string, unknown>) => string): string {
  const [year, m] = month.split('-').map(Number)
  const name = new Intl.DateTimeFormat(language, { month: 'short', timeZone: 'UTC' }).format(Date.UTC(year, m - 1, 1))
  return year < new Date(at).getFullYear() ? t('site.contrib.lastYear', { month: name }) : name
}

/**
 * Board ㉑c 贡献: what the Sponsor has done here, over every 学者 (`qb.app.sponsor-contrib`, totals only): when it
 * joined and how often it published, six totals, the attempts of each of the last 12 months, and the three
 * publications answered most, with the way to all of them (㉑b).
 */
export function ContribTab({ handle, at, sponsor }: { handle: string; at: string
  /** The site's Sponsor, whose picture stands in a thumbnail without a cover (⑦c rule 7). */
  sponsor?: { avatar: string | null; name: string } }) {
  const { t } = useTranslation(APP)
  const zone = pageZone()
  const contrib = useQuery({ queryKey: ['qb', 'sponsor-site', handle, 'contrib', at.slice(0, 7), zone],
    queryFn: () => readSponsorContrib(handle, at, zone) })
  if (contrib.isPending) return <ContribPlaceholder />
  if (contrib.isError) return <EmptyState title={t('site.contrib.none')} data-testid="site-contrib-error" />
  return <ContribView handle={handle} at={at} contrib={contrib.data} sponsor={sponsor} />
}

function ContribPlaceholder() {
  return (
    <Loading>
      <div className="flex flex-col gap-3 px-3.5 pt-4" data-testid="site-contrib-loading">
        <Bone.Bar width={66} />
        <Bone.Media className="h-[136px] w-full rounded-[12px]" />
        <Bone.Media className="h-[120px] w-full" />
      </div>
    </Loading>
  )
}

/** ㉑c: the month the Sponsor joined, without the year when it is this year (in the reader's zone): "12月", else "2025年3月". */
export function joinedText(joinedAt: string, at: string, language: string, zone = pageZone()): string {
  const year = (iso: string) => new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: zone }).format(new Date(iso))
  const thisYear = year(joinedAt) === year(at)
  // Chinese and Japanese say the month by its number ("12月", not "十二月"); English by its name.
  const month = language.startsWith('en') || !thisYear ? 'long' : 'numeric'
  return new Intl.DateTimeFormat(language, { ...(thisYear ? {} : { year: 'numeric' }), month, timeZone: zone })
    .format(new Date(joinedAt))
}

export function ContribView({ handle, at, contrib, sponsor }: { handle: string; at: string; contrib: SponsorContrib
  sponsor?: { avatar: string | null; name: string } }) {
  const { t } = useTranslation(APP)
  const language = i18n.language
  const brand = brandNameIn(language)
  const joined = contrib.joinedAt ? joinedText(contrib.joinedAt, at, language) : null
  const nums: { key: string; value: string; label: string; tone?: 'pass' | 'gold' }[] = [
    { key: 'attempts', value: bigNumber(contrib.attempts, language), label: t('site.contrib.attempts') },
    { key: 'passes', value: bigNumber(contrib.passes, language), label: t('site.contrib.passes'), tone: 'pass' },
    { key: 'kudos', value: bigNumber(contrib.kudos, language), label: t('site.contrib.kudos'), tone: 'gold' },
    { key: 'prizes', value: bigNumber(contrib.prizes, language), label: t('site.contrib.prizes'), tone: 'gold' },
    { key: 'achievements', value: bigNumber(contrib.achievements, language), label: t('site.contrib.achievements') },
    { key: 'lit', value: bigNumber(contrib.lit, language), label: t('site.contrib.lit') },
  ]
  return (
    <div className="flex flex-col pb-4" data-testid="site-contrib">
      <section aria-label={t('site.tab.contrib')} className="flex flex-col gap-3 px-3.5 pt-4">
        {joined && (
          <span className="text-muted-foreground text-sm" data-testid="site-contrib-since">
            {t('site.contrib.since', { date: joined, brand, count: contrib.publications })}
          </span>
        )}
        <ul className={cn(CARD, 'grid grid-cols-3')} data-testid="site-contrib-numbers">
          {nums.map((n, i) => (
            <li key={n.key} className={cn('border-border flex flex-col items-center gap-0.5 px-1.5 py-3',
              i % 3 !== 2 && 'border-r', i < 3 && 'border-b')} data-testid={`site-contrib-${n.key}`}>
              {/* Coloured only when there is something to count: a 0 is plain (as ㉑'s 待领奖品). */}
              <span className={cn('text-xl font-extrabold tabular-nums', n.value !== '0' && n.tone === 'pass'
                && 'text-primary', n.value !== '0' && n.tone === 'gold' && 'text-qb-reward-foreground')}>{n.value}</span>
              <span className="text-muted-foreground text-xs">{n.label}</span>
            </li>
          ))}
        </ul>
      </section>
      {contrib.months.length > 0 && <Monthly months={contrib.months} at={at} />}
      {contrib.top.length > 0 && <Top handle={handle} contrib={contrib} sponsor={sponsor} />}
    </div>
  )
}

function Monthly({ months, at }: { months: SponsorContrib['months']; at: string }) {
  const { t } = useTranslation(APP)
  const language = i18n.language
  const label = (month: string) => monthLabel(month, at, language, t)
  const most = months.reduce((best, m) => (m.count > best.count ? m : best), months[0])
  const max = Math.max(1, most.count)
  const ticks = new Set([0, Math.floor(months.length / 2) - 1, months.length - 1])
  return (
    <section aria-labelledby="site-contrib-monthly" className="flex flex-col gap-2 px-3.5 pt-6"
      data-testid="site-contrib-monthly">
      <h2 id="site-contrib-monthly" className="flex items-baseline gap-2 text-[17px] font-extrabold">
        {t('site.contrib.monthly')}
        <span className="text-muted-foreground text-xs font-normal">{t('site.contrib.monthlyNote')}</span>
      </h2>
      <div role="img" aria-label={t('site.contrib.chart', { from: label(months[0].month),
        to: label(months[months.length - 1].month) })} className="flex h-[104px] items-end gap-[5px]">
        {months.map((m, i) => (
          <span key={m.month} data-testid="site-contrib-bar" data-count={m.count}
            className={cn('flex-1 rounded-t-[3px]', i === months.length - 1 ? 'bg-primary' : 'bg-primary/45')}
            style={{ height: `${Math.max(2, Math.round((m.count / max) * 100))}%` }} />
        ))}
      </div>
      <div aria-hidden className="text-muted-foreground relative h-4 text-[11px]">
        {months.map((m, i) => ticks.has(i) && (
          <span key={m.month} className={cn('absolute top-0', i === 0 ? 'left-0'
            : i === months.length - 1 ? 'right-0' : '-translate-x-1/2')}
            style={i !== 0 && i !== months.length - 1 ? { left: `${((i + 0.5) / months.length) * 100}%` } : undefined}>
            {label(m.month)}
          </span>
        ))}
      </div>
      <ul className="sr-only">
        {months.map((m) => <li key={m.month}>{`${label(m.month)} ${m.count}`}</li>)}
      </ul>
      {most.count > 0 && (
        <span className="text-muted-foreground text-xs" data-testid="site-contrib-most">
          {t('site.contrib.most', { month: label(most.month), count: most.count.toLocaleString(language) })}
        </span>
      )}
    </section>
  )
}

function Top({ handle, contrib, sponsor }: { handle: string; contrib: SponsorContrib; sponsor?: { avatar: string | null; name: string } }) {
  const { t } = useTranslation(APP)
  const language = i18n.language
  return (
    <section aria-labelledby="site-contrib-top" className="flex flex-col pt-6" data-testid="site-contrib-top">
      <h2 id="site-contrib-top" className="px-3.5 pb-1 text-[17px] font-extrabold">{t('site.contrib.top')}</h2>
      <ol className="flex flex-col">
        {contrib.top.map((p, i) => (
          <li key={p.publicationId}>
            <Link to={`/p/${encodeURIComponent(p.publicationId)}`} data-testid="site-contrib-publication"
              className="text-foreground flex items-center gap-3 px-3.5 py-2.5 no-underline">
              <span className="text-muted-foreground w-4 shrink-0 text-center text-[15px] font-bold">{i + 1}</span>
              <span className="bg-muted relative h-[40px] w-[72px] shrink-0 overflow-hidden rounded-[10px]">
                {p.cover
                  ? <LazyImage fileId={p.cover} variant="w320" alt="" publicFile className="absolute inset-0 size-full" />
                  : <ThumbBlank avatar={sponsor?.avatar} name={sponsor?.name || p.name} className="size-8 text-xs" publicFile />}
              </span>
              <span className="border-border flex min-w-0 flex-1 flex-col gap-0.5 border-b pb-2.5">
                <span className="truncate text-[15px] font-bold">{p.name}</span>
                <span className="text-muted-foreground text-[13px]">
                  {t('site.contrib.topLine', { attempts: p.attempts.toLocaleString(language),
                    passes: p.passes.toLocaleString(language) })}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <Button asChild variant="outline" className={cn(OUTLINE_PILL, 'mx-3.5 my-2.5')}>
        <Link to={sitePath(handle, 'publications')} data-testid="site-contrib-all">
          {t('site.contrib.all', { count: contrib.publications })}
        </Link>
      </Button>
    </section>
  )
}
