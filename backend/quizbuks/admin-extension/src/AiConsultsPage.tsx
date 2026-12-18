import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import {
  Badge,
  Button,
  EXTENSION_NAMESPACE,
  PageHeader,
  PageState,
  UserName,
} from '@jabiz/admin'
import { EmptyState, LoadFailed, Metric, Section } from './components'
import {
  openConsult,
  weekInJapan,
  whenInJapan,
  dayInJapan,
  secondInJapan,
  pickedOption,
  readConsults,
  readConsultWeek,
  type ConsultRow,
  type OpenedConsult,
} from './consult-api'
import { PAGE_LIMIT } from './ids'

/**
 * Board B12: the AI consultations (`qb.ai-consult.read`): this week's figures, the consultations a row each (what the
 * AI summed up, never the words), and one conversation opened at the right through `QB_AI_CONSULT_OPEN`, recorded.
 * A visitor is a four-character tag; whether they later became a Sponsor is a mark, never which Sponsor.
 */
export default function AiConsultsPage() {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const [opened, setOpened] = useState<string | null>(null)
  const range = weekInJapan()
  const week = useQuery({ queryKey: ['qb-ext', 'consult', 'week', range.from],
    queryFn: () => readConsultWeek(range.from, range.to) })
  const list = useInfiniteQuery({
    queryKey: ['qb-ext', 'consult', 'list'],
    queryFn: ({ pageParam }) => readConsults(pageParam, null),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => last.items.length === PAGE_LIMIT
      ? pages.reduce((n, page) => n + page.items.length, 0) : undefined,
  })
  const rows = list.data?.pages.flatMap((page) => page.items) ?? []

  const now = new Date()
  const recent = rows.filter((row) => whenInJapan(row.createdAt, now).recent)
  const earlier = rows.filter((row) => !whenInJapan(row.createdAt, now).recent)
  const today = recent.filter((row) => !whenInJapan(row.createdAt, now).yesterday).length
  const openedRow = rows.find((row) => row.consultId === opened) ?? null
  const lines = (items: ConsultRow[]) => (
    <ul className="m-0 flex list-none flex-col p-0">
      {items.map((row) => <ConsultLine key={row.consultId} row={row} now={now} current={row.consultId === opened}
        onOpen={() => setOpened(row.consultId)} />)}
    </ul>
  )

  let body
  if (list.isPending) body = <PageState kind="loading" />
  else if (list.isError) body = <LoadFailed error={list.error} onRetry={() => void list.refetch()} />
  else if (rows.length === 0) body = <EmptyState title={t('consult.none')} testId="consults-none" />
  else {
    // Board B12: the recent ones (today's counted in the heading), then the earlier ones.
    body = (
      <div className="flex flex-col gap-6" data-testid="consults">
        <Section title={<>{t('consult.recent')} <span className="text-muted-foreground text-sm font-normal">
          {t('consult.today', { n: today })}</span></>} testId="consults-recent">
          {recent.length > 0 ? lines(recent) : <p className="text-muted-foreground m-0 text-sm">{t('consult.noneRecent')}</p>}
        </Section>
        {(earlier.length > 0 || list.hasNextPage) && (
          <Section title={t('consult.earlier')} testId="consults-earlier">
            {lines(earlier)}
            {list.hasNextPage && (
              <Button type="button" variant="outline" className="mt-3 self-start" disabled={list.isFetchingNextPage}
                data-testid="consults-more" onClick={() => void list.fetchNextPage()}>{t('consult.more')}</Button>
            )}
          </Section>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6" data-testid="qb-ai-consults">
      <PageHeader title={t('consult.title')} description={t('consult.description')} />
      <WeekFigures week={week} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {body}
        {opened && <Opened consultId={opened} row={openedRow} onClose={() => setOpened(null)} />}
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

/** Who it was: a visitor by the tag of their key, a Sponsor by their company (their name while they have none). */
function Who({ row }: { row: ConsultRow }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  if (row.channel === 'VISITOR') return <>{t('consult.visitor', { tag: row.visitorTag ?? '' })}</>
  if (row.company) return <>{row.company}</>
  return row.sponsorId ? <UserName id={row.sponsorId} /> : null
}

function ConsultLine({ row, now, current, onOpen }: { row: ConsultRow; now: Date; current: boolean; onOpen: () => void }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const visitor = row.channel === 'VISITOR'
  const at = whenInJapan(row.createdAt, now)
  return (
    <li className="border-t" data-testid="consult-row" data-id={row.consultId}>
      {/* The whole row opens the conversation (board B12). */}
      <button type="button" onClick={onOpen} aria-pressed={current} data-testid="consult-open"
        className={`flex w-full flex-col gap-1.5 border-l-4 px-4 py-3 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 ${current ? 'border-l-primary bg-muted' : 'border-l-transparent hover:bg-muted/60'}`}>
        <span className="flex flex-wrap items-center gap-2 text-sm">
          {/* Board B12: 「发起方」 green, 「招商网站访客」 beige. */}
          <Badge variant="secondary" data-testid="consult-channel" data-channel={row.channel}
            className={visitor ? undefined : 'bg-success/15 text-success border-transparent'}>
            {t(`consult.channels.${row.channel}`)}</Badge>
          <strong className="text-[15px]"><Who row={row} /></strong>
          <span className="text-muted-foreground text-[13px]">
            {at.recent ? (at.yesterday ? t('consult.yesterday', { time: at.time }) : at.time) : `${at.date} ${at.time}`}</span>
          <span className="flex-1" />
          {visitor && (
            row.becameSponsor
              ? <Badge variant="secondary" data-testid="consult-became">{t('consult.became')}</Badge>
              : <span className="text-muted-foreground text-[13px]" data-testid="consult-became">{t('consult.notYet')}</span>
          )}
        </span>
        {/* What the AI wrote (the industry and the summary) is a record in the conversation's language, never
            translated: one tag for the row says which (board B12). */}
        <span className="flex items-start gap-2">
          {(row.industry || row.summary) && (
            <span className="text-muted-foreground mt-0.5 shrink-0 rounded border px-1.5 text-[11px] leading-[18px] font-semibold"
              data-testid="consult-row-language" title={LANGUAGE_CODES.includes(row.language) ? t(`consult.languages.${row.language}`) : row.language}>
              {t(`consult.languageTags.${LANGUAGE_CODES.includes(row.language) ? row.language : 'en'}`)}</span>
          )}
          <span className="flex min-w-0 flex-col gap-1">
            <span className="text-muted-foreground text-sm">
              {row.industry
                ? <Trans t={t} i18nKey="consult.line" values={{ industry: row.industry, n: row.answers }}
                  components={{ industry: <span lang={row.language} data-testid="consult-industry" /> }} />
                : t('consult.line', { industry: t('consult.unknownIndustry'), n: row.answers })}
              {visitor && row.otherRounds > 0 && ` · ${t('consult.otherRounds', { n: row.otherRounds })}`}
            </span>
            {row.summary && (
              <span className="text-[15px] leading-relaxed" lang={row.language} data-testid="consult-summary">{row.summary}</span>
            )}
          </span>
        </span>
      </button>
    </li>
  )
}

function Opened({ consultId, row, onClose }: { consultId: string; row: ConsultRow | null; onClose: () => void }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  // Each opening is a recorded process run: no retry, not cached across openings.
  const opened = useQuery({ queryKey: ['qb-ext', 'consult', 'open', consultId], queryFn: () => openConsult(consultId),
    retry: false, gcTime: 0, staleTime: Infinity })
  let body
  if (opened.isPending) body = <PageState kind="loading" />
  else if (opened.isError) body = <LoadFailed error={opened.error} />
  else body = <Conversation consult={opened.data} row={row} />
  return (
    <Section title={t('consult.opened.title')} testId="consult-opened" actions={
      <Button type="button" size="sm" variant="ghost" onClick={onClose}>{t('consult.opened.close')}</Button>}>
      <p className="text-muted-foreground m-0 mb-3 text-[13px]">{t('consult.opened.hint')}</p>
      {body}
    </Section>
  )
}

/** The AI's sparkle (board B12, as in the Sponsor's drawer), in its rounded square left of what the AI said. */
function AiMark() {
  return (
    <span aria-hidden data-testid="consult-ai-mark"
      className="bg-success/15 text-success flex size-8 shrink-0 items-center justify-center rounded-[10px]">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"
        strokeLinejoin="round" className="size-[18px]">
        <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" />
        <path d="M18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z" />
      </svg>
    </span>
  )
}

/** A time between the turns (board B12): small and grey, to the second, in Japan. */
function TimeMark({ at }: { at: string }) {
  return <span className="text-muted-foreground text-xs" data-testid="consult-time">{secondInJapan(at)}</span>
}

function Conversation({ consult, row }: { consult: OpenedConsult; row: ConsultRow | null }) {
  const { t, i18n } = useTranslation(EXTENSION_NAMESPACE)
  const first = whenInJapan(consult.createdAt)
  const lastAt = consult.messages.at(-1)?.createdAt
  const last = lastAt ? whenInJapan(lastAt) : first
  const language = (['zh', 'ja', 'en'] as const).find((code) => code === consult.language)
  const day = dayInJapan(consult.createdAt, i18n.language)
  const lastDay = lastAt ? dayInJapan(lastAt, i18n.language) : day
  const messages = consult.messages
  return (
    <div className="flex flex-col gap-3.5" data-testid="consult-conversation">
      {/* Board B12: who, the day in the reader's language and the times (start–last), then where, the language and
          how it went. */}
      <h3 className="m-0 text-lg font-extrabold" data-testid="consult-opened-head">
        {row && <Who row={row} />}{row && ' · '}{day} {first.time}–{lastDay === day ? last.time : `${lastDay} ${last.time}`}
      </h3>
      <p className="text-muted-foreground m-0 text-sm">
        {t('consult.opened.head', { channel: t(`consult.opened.channels.${consult.channel}`),
          language: language ? t(`consult.languages.${language}`) : consult.language, n: consult.answers })}
        {consult.status === 'PLANNED' && ` · ${t('consult.opened.planned')}`}
        {consult.channel === 'VISITOR' && consult.becameSponsor && ` · ${t('consult.became')}`}
        {consult.channel === 'VISITOR' && row && row.otherRounds > 0 && ` · ${t('consult.otherRounds', { n: row.otherRounds })}`}
      </p>
      {messages.map((message, index) => {
        const time = index === 0 || message.role === 'PERSON' ? <TimeMark at={message.createdAt} /> : null
        if (message.role === 'PERSON') {
          return (
            <div key={message.seq} className="flex flex-col gap-3.5">
              {time}
              <div className="bg-success text-success-foreground ml-auto max-w-[82%] rounded-2xl rounded-br-[4px] px-3.5 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap"
                data-testid="consult-person">
                {message.text}
              </div>
              {message.jobStatus === 'FAILED' && <span className="text-muted-foreground ml-auto text-xs">{t('consult.opened.failed')}</span>}
              {message.jobStatus === 'QUEUED' && <span className="text-muted-foreground ml-auto text-xs">{t('consult.opened.queued')}</span>}
            </div>
          )
        }
        const turn = message.turn
        if (!turn) return null
        const answer = messages[index + 1]?.role === 'PERSON' ? messages[index + 1]!.text : null
        return (
          <div key={message.seq} className="flex flex-col gap-3.5">
            {time}
            <div className="flex items-start gap-2.5" data-testid="consult-ai">
              <AiMark />
              <div className="flex min-w-0 flex-1 flex-col gap-2.5 text-[15px] leading-relaxed">
                {turn.notAvailable && <p className="text-muted-foreground m-0">{turn.notAvailable}</p>}
                <p className={`m-0 whitespace-pre-wrap ${turn.kind === 'QUESTION' ? 'font-bold' : ''}`}>{turn.text}</p>
                {turn.options.length > 0 && (
                  <div role="radiogroup" aria-label={turn.text} className="flex flex-col border-b">
                    {turn.options.map((option) => {
                      const chosen = pickedOption(option, answer)
                      return (
                        <div key={option} role="radio" aria-checked={chosen} aria-disabled data-testid="consult-option"
                          className={`flex min-h-11 items-center gap-3 border-t py-2 pr-1 pl-2 ${chosen ? 'bg-success/10 font-bold' : 'font-medium'}`}>
                          <span aria-hidden className={`flex size-[18px] shrink-0 items-center justify-center rounded-full border-2 ${chosen ? 'border-success' : 'border-input'}`}>
                            {chosen && <span className="bg-success size-2 rounded-full" />}
                          </span>
                          {option}
                        </div>
                      )
                    })}
                  </div>
                )}
                {turn.kind === 'PLAN' && (
                  <div className="bg-card flex flex-col gap-2 rounded-xl border p-4 text-sm">
                    <strong className="text-base">{t('consult.opened.plan')}</strong>
                    {turn.cases.length > 0 && (
                      <p className="m-0"><span className="text-muted-foreground">{t('consult.opened.cases')}</span>{' '}{turn.cases.join(' · ')}</p>
                    )}
                    <p className="text-muted-foreground m-0 font-medium">{t('consult.opened.steps')}</p>
                    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                      {turn.steps.map((step, i) => (
                        <li key={i}><span className="text-muted-foreground">
                          {AREAS.includes(step.area) ? t(`consult.areas.${step.area}`) : step.area}</span>{' '}{step.text}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

const LANGUAGE_CODES = ['zh', 'ja', 'en']
const AREAS = ['QUIZ', 'PUBLICATION', 'SKILLS', 'REWARD', 'AUDIENCE']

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
