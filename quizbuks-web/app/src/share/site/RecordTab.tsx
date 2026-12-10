import { i18n } from '@jabiz/client'
import { Button, cn } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Award, ChevronRight, CircleCheckBig, CircleHelp, Gift, MessageSquare, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { conversationPath } from '../../conversation/api'
import { dayText, daysLeft } from '../../frame/days'
import { FINISHED_PATH, PRIZES_PATH, passShowPath } from '../../frame/areas'
import { Bone, Loading } from '../../frame/Placeholder'
import { DUE_PASSES_QUERY, readDuePasses, type Prize } from '../../frame/prizes'
import { APP } from '../../messages'
import { accountPath } from '../../pages/accountPaths'
import { shownLanguages } from '../../qb/api'
import { CUSTOM_QUERIES, hasAnswer, questionsPath, readAskingSponsor } from '../../qb/customItems'
import { formatKudos } from '../../qb/kudos'
import { readFeed } from '../../qb/play'
import { useMainlandChina } from '../../qb/region'
import { Link } from '../../qb/router'
import { useSoundSetting } from '../../qb/SoundSettings'
import { prizeNamed } from '../../qb/view/prize'
import { prizeName } from '../../qb/view/timeLeft'
import { WALLET_PATH } from '../../wallet/api'
import { readSponsorEvents, readSponsorRecord, type SponsorEvent, type SponsorRecord } from './api'
import { sitePath } from './paths'
import './messages'
import { CARD, OUTLINE_PILL } from './style'
import '../../questions/messages'

/** How many of the 往来 ㉑ lists before "看全部往来". */
export const RECENT_EVENTS = 5
/** How many "看全部往来" opens at most (the rest are on the pages each row leads to). */
export const ALL_EVENTS = 100

export const SITE_QUERIES = {
  record: (handle: string) => ['qb', 'sponsor-site', handle, 'record'] as const,
  events: (handle: string, limit: number) => ['qb', 'sponsor-site', handle, 'events', limit] as const,
  liveNew: (handle: string) => ['qb', 'sponsor-site', handle, 'live-new'] as const,
  replyTime: (handle: string) => ['qb', 'sponsor-site', handle, 'reply-time'] as const,
}

/** The day of a 往来 the board's way: 今天, 昨天 18:42, 11月15日. */
export function eventWhen(time: string, at: string, language: string,
  t: (key: string, options?: Record<string, unknown>) => string): string {
  const day = new Date(time)
  const now = new Date(at)
  if (Number.isNaN(day.getTime())) return ''
  if (day.toDateString() === now.toDateString()) return t('site.record.today')
  const before = new Date(now)
  before.setDate(now.getDate() - 1)
  if (day.toDateString() === before.toDateString()) {
    const time24 = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(day)
    return t('site.record.yesterdayAt', { time: time24 })
  }
  return dayText(time, at, language, t('site.record.today'))
}

/** An achievement's name ({language: text} as JSON, or plain) in the language read. */
export function nameIn(value: string | null, language: string): string {
  if (!value) return ''
  try {
    const names = JSON.parse(value) as Record<string, string>
    if (names && typeof names === 'object') {
      return names[language.slice(0, 2)] ?? names.en ?? names.ja ?? names.zh ?? Object.values(names)[0] ?? ''
    }
  } catch {
    // Not JSON: the name as it is.
  }
  return value
}

/** A 往来's text, icon, colour and where it leads. */
export function eventView(event: SponsorEvent, company: string, language: string,
  t: (key: string, options?: Record<string, unknown>) => string): { text: string; icon: LucideIcon; gold: boolean; to: string } {
  switch (event.kind) {
    case 'MESSAGE': {
      const conversationId = event.ref.split(':')[0]
      return { icon: MessageSquare, gold: false, to: conversationPath(conversationId),
        text: event.body ? t('site.record.event.MESSAGE', { company, body: event.body })
          : t('site.record.event.MESSAGE_erased', { company }) }
    }
    case 'RESULT':
      return { icon: CircleCheckBig, gold: false, to: `/result/${encodeURIComponent(event.ref)}`,
        text: t(event.passed ? 'site.record.event.RESULT_passed' : 'site.record.event.RESULT_failed',
          { title: event.title ?? '', score: event.score ?? 0, full: event.fullScore ?? 0 }) }
    case 'PRIZE':
    case 'COLLECTED':
      return { icon: Gift, gold: true, to: PRIZES_PATH,
        // P23: the whole first sentence, wrapping as the line does; prizeNamed's 24-character cut is for one-line titles.
        text: t(`site.record.event.${event.kind}`, { title: prizeName(event.title) ?? event.title ?? '',
          amount: formatKudos(event.amount ?? 0) }) }
    case 'ACHIEVEMENT':
      return { icon: Award, gold: false, to: accountPath('certificates'),
        text: t('site.record.event.ACHIEVEMENT', { title: nameIn(event.title, language) }) }
  }
}

/**
 * Board ㉑ 学历 (and ㉑g while the taker never answered here): what the caller has had with the Sponsor. The first
 * day, the six numbers (each leading to where they are listed), the prize to collect here, the Sponsor's questions,
 * the latest 往来, and how many of its publications going now the caller has not answered.
 */
export function RecordTab({ handle, company, country, at }: { handle: string; company: string; country: string | null
  at: string }) {
  const record = useQuery({ queryKey: SITE_QUERIES.record(handle), queryFn: () => readSponsorRecord(handle) })
  if (record.isPending) return <RecordPlaceholder />
  if (record.isError) return <RecordView handle={handle} company={company} at={at} country={country} record={null} />
  return <RecordView handle={handle} company={company} at={at} country={country} record={record.data} />
}

function RecordPlaceholder() {
  return (
    <Loading className="gap-3 px-3.5 pt-4" data-testid="site-record-loading">
      <Bone.Bar width={55} />
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: 6 }, (_, i) => <Bone.Bar key={i} title className="h-14" />)}
      </div>
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Bone.Circle className="size-8" />
          <div className="flex flex-1 flex-col gap-1.5"><Bone.Bar width={80} /><Bone.Bar width={25} /></div>
        </div>
      ))}
    </Loading>
  )
}

function RecordView({ handle, company, at, country, record }: { handle: string; company: string; at: string
  country: string | null; record: SponsorRecord | null }) {
  const { t } = useTranslation(APP)
  const language = i18n.language
  if (record && !record.firstAt) return <NeverAnswered handle={handle} company={company} />
  const nums: { key: string; value: string; label: string; to: string; tone?: 'pass' | 'due' }[] = record ? [
    { key: 'answered', value: String(record.answered), label: t('site.record.answered'), to: FINISHED_PATH },
    { key: 'passed', value: String(record.passed), label: t('site.record.passed'), to: FINISHED_PATH, tone: 'pass' },
    { key: 'kudos', value: record.kudos.toLocaleString(language), label: t('site.record.kudos'), to: WALLET_PATH },
    { key: 'prizesGot', value: String(record.prizesGot), label: t('site.record.prizesGot'), to: PRIZES_PATH },
    { key: 'prizesOpen', value: String(record.prizesOpen), label: t('site.record.prizesOpen'), to: PRIZES_PATH,
      tone: 'due' },
    { key: 'achievements', value: String(record.achievements), label: t('site.record.achievements'),
      to: accountPath('certificates') },
  ] : []
  return (
    <div className="flex flex-col" data-testid="site-record">
      <section aria-label={t('site.record.label', { company })} className="flex flex-col gap-3 px-3.5 pt-4 pb-1.5">
        {record?.firstAt && (
          <span className="text-muted-foreground text-sm" data-testid="site-record-since">
            {sinceText(record.firstAt, at, language, t)}
          </span>
        )}
        {record && (
          <ul className={cn(CARD, 'grid grid-cols-3')} data-testid="site-record-numbers">
            {nums.map((n, i) => (
              <li key={n.key} className={cn('border-border', i % 3 !== 2 && 'border-r', i < 3 && 'border-b')}>
                <Link to={n.to} data-testid={`site-record-${n.key}`}
                  className="text-foreground flex flex-col items-center gap-0.5 px-1.5 py-3 no-underline">
                  <span className={cn('text-xl font-extrabold', n.tone === 'pass' && 'text-primary',
                    n.tone === 'due' && n.value !== '0' && 'text-warning')}>{n.value}</span>
                  <span className="text-muted-foreground text-xs">{n.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <DuePrize handle={handle} at={at} />
        <QuestionsCard handle={handle} />
      </section>
      <Events handle={handle} company={company} at={at} />
      <LiveNew handle={handle} country={country} at={at} />
    </div>
  )
}

/** "你 9月18日第一次在这里答题", or "你今天第一次……" (no space before 今天, as the board writes it). */
export function sinceText(firstAt: string, at: string, language: string,
  t: (key: string, options?: Record<string, unknown>) => string): string {
  const today = t('site.record.today')
  const date = dayText(firstAt, at, language, today)
  return date === today ? t('site.record.sinceToday') : t('site.record.since', { date })
}

/** ㉑g: signed in, never answered here. */
function NeverAnswered({ handle, company }: { handle: string; company: string }) {
  const { t } = useTranslation(APP)
  return (
    <section aria-labelledby="site-new-title" className="flex flex-col items-center gap-2 px-3.5 pt-12 text-center"
      data-testid="site-record-new">
      <h2 id="site-new-title" className="text-xl font-extrabold">{t('site.new.title')}</h2>
      <p className="text-muted-foreground text-[15px] leading-relaxed">{t('site.new.text', { company })}</p>
      <Button asChild variant="outline" className={cn(OUTLINE_PILL, 'mt-3 w-full')}>
        <Link to={sitePath(handle, 'publications')} data-testid="site-record-new-action">{t('site.new.action')}</Link>
      </Button>
    </section>
  )
}

/** The gold card: a prize from this Sponsor to collect at the counter, due now (the one ending first). */
function DuePrize({ handle, at }: { handle: string; at: string }) {
  const { t } = useTranslation(APP)
  const passes = useQuery({ queryKey: DUE_PASSES_QUERY, queryFn: readDuePasses, retry: false })
  const due: Prize | undefined = (passes.data ?? [])
    .filter((prize) => prize.sponsorHandle === handle)
    .sort((a, b) => Date.parse(a.expiresAt ?? '') - Date.parse(b.expiresAt ?? ''))[0]
  if (!due) return null
  const name = prizeNamed(due.prizeName, due.description) ?? due.publicationName
  return (
    <Link to={passShowPath(due.prizeId)} data-testid="site-record-prize"
      className="text-foreground border-qb-reward bg-qb-reward/15 flex items-center gap-2.5 rounded-[12px] border p-3 no-underline">
      <Gift aria-hidden className="text-qb-reward-foreground size-5 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        {/* P23: two lines, so the longer Japanese and English keep "to collect" (it was cut after the name); keep-all breaks
            only at the space before 受け取り待ち, never inside it, and anywhere only when a word cannot fit. */}
        <span className="line-clamp-2 text-[15px] font-bold break-keep [overflow-wrap:anywhere]">{t('site.record.prizeDue', { prize: name })}</span>
        <span className="text-qb-reward-foreground text-[13px]">
          {t('site.record.prizeDueNote', { count: daysLeft(due.expiresAt, at) })}
        </span>
      </span>
      <span className="bg-foreground text-background flex h-8 shrink-0 items-center rounded-full px-3.5 text-sm font-bold">
        {t('site.record.collect')}
      </span>
    </Link>
  )
}

/** ㉑+'s row as a card (the board's): only while the Sponsor asks questions. */
function QuestionsCard({ handle }: { handle: string }) {
  const { t } = useTranslation(APP)
  const ref = { handle }
  const asking = useQuery({ queryKey: CUSTOM_QUERIES.sponsor(ref), queryFn: () => readAskingSponsor(ref), retry: false })
  const items = (asking.data?.items ?? []).filter((item) => item.active)
  if (items.length === 0) return null
  const open = items.filter((item) => !hasAnswer(item)).length
  return (
    <Link to={questionsPath(ref)} data-testid="sponsor-questions"
      className="text-foreground border-input flex items-center gap-2.5 rounded-[12px] border p-3 no-underline">
      <CircleHelp aria-hidden className="text-primary size-5 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <span className="text-[15px] font-bold">
          {open > 0 ? t('questions.sponsorRow', { count: open }) : t('questions.sponsorRowAnswered')}
        </span>
        <span className="text-muted-foreground text-[13px]">{t('questions.sponsorRowHint')}</span>
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
    </Link>
  )
}

/** 往来: the latest five; "看全部往来" opens the rest in place. */
function Events({ handle, company, at }: { handle: string; company: string; at: string }) {
  const { t } = useTranslation(APP)
  const [all, setAll] = useState(false)
  const limit = all ? ALL_EVENTS : RECENT_EVENTS
  const events = useQuery({ queryKey: SITE_QUERIES.events(handle, limit), queryFn: () => readSponsorEvents(handle, limit),
    placeholderData: (previous) => previous })
  if (events.isPending) {
    return (
      <Loading className="gap-3 px-3.5 pt-4" data-testid="site-events-loading">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <Bone.Circle className="size-8" />
            <div className="flex flex-1 flex-col gap-1.5"><Bone.Bar width={80} /><Bone.Bar width={25} /></div>
          </div>
        ))}
      </Loading>
    )
  }
  if (events.isError || events.data.items.length === 0) return null
  const { items, total } = events.data
  return (
    <section aria-labelledby="site-events-title" data-testid="site-events">
      <h2 id="site-events-title" className="text-muted-foreground px-3.5 pt-3.5 pb-1 text-[13px] font-bold">
        {t('site.record.events', { count: Math.min(RECENT_EVENTS, items.length) })}
      </h2>
      <ul className="flex flex-col">
        {items.map((event) => {
          const view = eventView(event, company, i18n.language, t)
          const Icon = view.icon
          return (
            <li key={`${event.kind}:${event.ref}`}>
              <Link to={view.to} data-testid="site-event" data-kind={event.kind}
                className="text-foreground flex items-start gap-3 px-3.5 py-2.5 no-underline">
                <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-full',
                  view.gold ? 'bg-qb-reward/15 text-qb-reward-foreground' : 'bg-accent text-primary')}>
                  <Icon aria-hidden className="size-4" strokeWidth={2.2} />
                </span>
                <span className="border-border flex min-w-0 flex-1 flex-col gap-0.5 border-b pb-2.5">
                  <span className="text-[15px] leading-[1.45] break-words">{view.text}</span>
                  <span className="text-muted-foreground text-xs">{eventWhen(event.at, at, i18n.language, t)}</span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
      {!all && total > items.length && (
        <Button type="button" variant="outline" onClick={() => setAll(true)} data-testid="site-events-all"
          className={cn(OUTLINE_PILL, 'mx-3.5 mt-2.5 w-[calc(100%-1.75rem)]')}>
          {t('site.record.allEvents', { count: total })}
        </Button>
      )}
    </section>
  )
}

/** "还有 N 个进行中的没答过" → ㉑b's 没答过: the home's feed of this Sponsor, answered ones left out. */
function LiveNew({ handle, country, at }: { handle: string; country: string | null; at: string }) {
  const { t } = useTranslation(APP)
  const settings = useSoundSetting()
  const languages = shownLanguages(settings.data, i18n.language)
  const region = useMainlandChina()
  const count = useQuery({ queryKey: [...SITE_QUERIES.liveNew(handle), at, country, languages, region.mainlandChina],
    queryFn: async () => {
      const page = await readFeed({ at, country, languages, mainlandChina: region.mainlandChina, sponsor: handle,
        limit: 1, count: true })
      return page.total ?? page.items.length
    }, enabled: !region.pending, retry: false })
  if (!count.data) return null
  return (
    <Button asChild variant="outline" className={cn(OUTLINE_PILL, 'mx-3.5 my-2.5')}>
      <Link to={sitePath(handle, 'publications', 'new')} data-testid="site-record-live-new">
        {t('site.record.liveNew', { count: count.data })}
      </Link>
    </Button>
  )
}
