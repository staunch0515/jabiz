import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import {
  Badge,
  Button,
  EXTENSION_NAMESPACE,
  PageHeader,
  PageState,
  SegmentedControl,
} from '@jabiz/admin'
import { EmptyState, LoadFailed, Metric, PublisherLink, Section } from './components'
import {
  openConsult,
  weekInJapan,
  readConsults,
  readConsultWeek,
  type ConsultChannel,
  type ConsultRow,
  type OpenedConsult,
} from './consult-api'
import { when } from './hooks'
import { PAGE_LIMIT } from './ids'

const CHANNELS = ['all', 'VISITOR', 'SPONSOR'] as const

/**
 * Board B12: the AI consultations (`qb.ai-consult.read`): this week's figures, the consultations a row each (what the
 * AI summed up, never the words), and one conversation opened at the right through `QB_AI_CONSULT_OPEN`, recorded.
 * A visitor is a four-character tag; whether they later became a Sponsor is a mark, never which Sponsor.
 */
export default function AiConsultsPage() {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const [search, setSearch] = useSearchParams()
  const asked = search.get('channel')
  const channel: ConsultChannel | null = asked === 'VISITOR' || asked === 'SPONSOR' ? asked : null
  const [opened, setOpened] = useState<string | null>(null)
  const range = weekInJapan()
  const week = useQuery({ queryKey: ['qb-ext', 'consult', 'week', range.from],
    queryFn: () => readConsultWeek(range.from, range.to) })
  const list = useInfiniteQuery({
    queryKey: ['qb-ext', 'consult', 'list', channel],
    queryFn: ({ pageParam }) => readConsults(pageParam, channel),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => last.items.length === PAGE_LIMIT
      ? pages.reduce((n, page) => n + page.items.length, 0) : undefined,
  })
  const rows = list.data?.pages.flatMap((page) => page.items) ?? []

  let body
  if (list.isPending) body = <PageState kind="loading" />
  else if (list.isError) body = <LoadFailed error={list.error} onRetry={() => void list.refetch()} />
  else if (rows.length === 0) body = <EmptyState title={t('consult.none')} testId="consults-none" />
  else {
    body = (
      <ul className="m-0 flex list-none flex-col p-0" data-testid="consults">
        {rows.map((row) => <ConsultLine key={row.consultId} row={row} current={row.consultId === opened}
          onOpen={() => setOpened(row.consultId)} />)}
      </ul>
    )
  }

  return (
    <div className="flex flex-col gap-6" data-testid="qb-ai-consults">
      <PageHeader title={t('consult.title')} description={t('consult.description')} />
      <WeekFigures week={week} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Section title={t('consult.recent')} testId="consults-recent" actions={
          <SegmentedControl aria-label={t('consult.filter')} value={channel ?? 'all'}
            onChange={(value: string) => {
              const next = new URLSearchParams(search)
              if (value === 'all') next.delete('channel')
              else next.set('channel', value)
              setSearch(next, { replace: true })
            }}
            options={CHANNELS.map((value) => ({ value, label: t(`consult.filters.${value}`) }))} />
        }>
          {body}
          {list.hasNextPage && (
            <Button type="button" variant="outline" className="mt-3 self-start" disabled={list.isFetchingNextPage}
              data-testid="consults-more" onClick={() => void list.fetchNextPage()}>{t('consult.more')}</Button>
          )}
        </Section>
        {opened && <Opened consultId={opened} onClose={() => setOpened(null)} />}
      </div>
      <Rules />
    </div>
  )
}

function WeekFigures({ week }: { week: ReturnType<typeof useQuery<Awaited<ReturnType<typeof readConsultWeek>>>> }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  if (week.isPending) return <PageState kind="loading" />
  if (week.isError) return <LoadFailed error={week.error} onRetry={() => void week.refetch()} />
  const w = week.data
  return (
    <dl className="m-0 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="consult-week">
      <Metric testId="consult-week-total" label={t('consult.week.total')}
        value={<>{t('consult.week.totalValue', { n: w.total })}
          <span className="text-muted-foreground block text-sm font-normal">
            {t('consult.week.split', { visitors: w.visitors, sponsors: w.sponsors })}</span></>} />
      <Metric testId="consult-week-industry" label={t('consult.week.industry')}
        value={w.industry ? <>{w.industry} <span className="text-muted-foreground text-sm font-normal">
          {t('consult.week.count', { n: w.industryCount })}</span></> : t('consult.week.none')} />
      <Metric testId="consult-week-pain" label={t('consult.week.pain')}
        value={w.pain ? <>{w.pain} <span className="text-muted-foreground text-sm font-normal">
          {t('consult.week.count', { n: w.painCount })}</span></> : t('consult.week.none')} />
      <Metric testId="consult-week-became" label={t('consult.week.became')}
        value={<>{t('consult.week.becameValue', { n: w.becameSponsor })}
          <span className="text-muted-foreground block text-sm font-normal">{t('consult.week.becameHint')}</span></>} />
    </dl>
  )
}

function ConsultLine({ row, current, onOpen }: { row: ConsultRow; current: boolean; onOpen: () => void }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const visitor = row.channel === 'VISITOR'
  return (
    <li className={`flex flex-col gap-1 border-t border-l-4 px-4 py-3 ${current ? 'border-l-primary bg-muted' : 'border-l-transparent'}`}
      data-testid="consult-row" data-id={row.consultId}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <Badge variant="secondary">{t(`consult.channels.${row.channel}`)}</Badge>
        {visitor
          ? <strong>{t('consult.visitor', { tag: row.visitorTag ?? '' })}</strong>
          : row.sponsorId && <PublisherLink kind="SPONSOR" id={row.sponsorId} />}
        <span className="text-muted-foreground">{when(row.createdAt)}</span>
        {visitor && (
          <span data-testid="consult-became" className={row.becameSponsor ? 'font-medium' : 'text-muted-foreground'}>
            {row.becameSponsor ? t('consult.became') : t('consult.notYet')}</span>
        )}
      </div>
      <p className="text-muted-foreground m-0 text-[13px]">
        {t('consult.line', { industry: row.industry ?? t('consult.unknownIndustry'), n: row.answers })}
        {visitor && row.otherRounds > 0 && ` · ${t('consult.otherRounds', { n: row.otherRounds })}`}
      </p>
      {row.summary && <p className="m-0 text-sm" data-testid="consult-summary">{row.summary}</p>}
      <Button type="button" size="sm" variant="outline" className="mt-1 self-start" data-testid="consult-open"
        onClick={onOpen}>{t('consult.open')}</Button>
    </li>
  )
}

function Opened({ consultId, onClose }: { consultId: string; onClose: () => void }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  // Each opening is a recorded process run: no retry, not cached across openings.
  const opened = useQuery({ queryKey: ['qb-ext', 'consult', 'open', consultId], queryFn: () => openConsult(consultId),
    retry: false, gcTime: 0, staleTime: Infinity })
  let body
  if (opened.isPending) body = <PageState kind="loading" />
  else if (opened.isError) body = <LoadFailed error={opened.error} />
  else body = <Conversation consult={opened.data} />
  return (
    <Section title={t('consult.opened.title')} testId="consult-opened" actions={
      <Button type="button" size="sm" variant="ghost" onClick={onClose}>{t('consult.opened.close')}</Button>}>
      <p className="text-muted-foreground m-0 mb-3 text-[13px]">{t('consult.opened.hint')}</p>
      {body}
    </Section>
  )
}

function Conversation({ consult }: { consult: OpenedConsult }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  return (
    <div className="flex flex-col gap-3" data-testid="consult-conversation">
      <p className="m-0 text-sm font-medium">
        {t('consult.opened.head', { channel: t(`consult.channels.${consult.channel}`), language: consult.language,
          n: consult.answers })}
        {consult.status === 'PLANNED' && ` · ${t('consult.opened.planned')}`}
        {consult.channel === 'VISITOR' && consult.becameSponsor && ` · ${t('consult.became')}`}
      </p>
      {consult.messages.map((message) => message.role === 'PERSON' ? (
        <div key={message.seq} className="bg-muted ml-auto max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap"
          data-testid="consult-person">
          {message.text}
          {message.jobStatus === 'FAILED' && <span className="text-muted-foreground block text-xs">{t('consult.opened.failed')}</span>}
          {message.jobStatus === 'QUEUED' && <span className="text-muted-foreground block text-xs">{t('consult.opened.queued')}</span>}
          <span className="text-muted-foreground block text-xs">{when(message.createdAt)}</span>
        </div>
      ) : message.turn && (
        <div key={message.seq} className="flex flex-col gap-1.5 text-sm" data-testid="consult-ai">
          {message.turn.notAvailable && <p className="text-muted-foreground m-0">{message.turn.notAvailable}</p>}
          <p className={`m-0 whitespace-pre-wrap ${message.turn.kind === 'QUESTION' ? 'font-semibold' : ''}`}>
            {message.turn.text}</p>
          {message.turn.options.length > 0 && (
            <p className="text-muted-foreground m-0 text-[13px]">{message.turn.options.join(' · ')}</p>
          )}
          {message.turn.kind === 'PLAN' && (
            <div className="flex flex-col gap-1 rounded-md border p-3">
              <strong>{t('consult.opened.plan')}</strong>
              {message.turn.cases.length > 0 && <p className="m-0">{t('consult.opened.cases')}：{message.turn.cases.join(' · ')}</p>}
              <p className="m-0 font-medium">{t('consult.opened.steps')}</p>
              <ul className="m-0 pl-4">
                {message.turn.steps.map((step, index) => <li key={index}>{step.area}：{step.text}</li>)}
              </ul>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function Rules() {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const rules = ['who', 'visitor', 'sponsor', 'keep', 'became', 'summary'] as const
  return (
    <Section title={t('consult.rules.title')} testId="consult-rules">
      <dl className="m-0 grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
        {rules.map((rule) => [
          <dt key={`${rule}-t`} className="font-medium">{t(`consult.rules.${rule}`)}</dt>,
          <dd key={`${rule}-d`} className="text-muted-foreground m-0">{t(`consult.rules.${rule}Text`)}</dd>,
        ])}
      </dl>
    </Section>
  )
}
