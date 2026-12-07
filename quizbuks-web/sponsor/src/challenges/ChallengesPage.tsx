import { i18n } from '@jabiz/client'
import { Alert, AlertDescription, Button, cn, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Check, Lock } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'
import { AI_CREDIT_STANDING_QUERY, readAiCreditStanding } from '../aicredit/api'
import { CertificateCards, monthDay } from '../certificates/CertificateCards'
import { keepBracketsWhole } from '../preview/words'
import { SPONSOR } from '../messages'
import { minuteNow, pickText } from '../qb/legal'
import { Link } from '../qb/router'
import { gateKey } from '../qb/tree/messages'
import type { GraphNode } from '../qb/tree/states'
import { challengePath, readChallenges, type ChallengeMap, type ChallengePublication } from './api'
import './messages'
import './s36Messages'

export const CHALLENGES_QUERY = ['qb', 'sponsor-challenges'] as const

const INK = 'bg-foreground text-background hover:bg-foreground/90'

/** A node's state on board S36: lit, a challenge to start, locked behind other nodes, or waiting for the next one. */
export type PathState = 'LIT' | 'OPEN' | 'LOCKED' | 'WAITING'

export interface PathRow {
  node: GraphNode
  state: PathState
  /** The challenge to start (OPEN), or the one answered (LIT, for the questions and the score). */
  publication: ChallengePublication | null
  grant: number | null
}

/** The rows of one map, in the map's order, with their states (the server's `startable` decides OPEN). */
export function pathRows(map: ChallengeMap): PathRow[] {
  return map.graph.nodes.map((node) => {
    const publications = map.publications.get(node.nodeId) ?? []
    const open = publications.find((p) => p.startable) ?? null
    const answered = publications.find((p) => p.attemptId && p.status && p.status !== 'IN_PROGRESS') ?? null
    const state: PathState = node.lit ? 'LIT' : open ? 'OPEN' : node.unmet.length > 0 ? 'LOCKED' : 'WAITING'
    return { node, state, publication: state === 'LIT' ? answered : open, grant: map.grants.get(node.nodeId) ?? null }
  })
}

/**
 * Challenges & achievements (Q119g, boards S36–S37): the strip with the counts, one card "发起方之路" per copy of the
 * operator's map (a row per node: its state, how it is answered, what lighting it opens and grants, the challenge to
 * start), then the certificates. The company header and its tab row are the layout's. What can be started is the
 * server's one rule (`qb.sponsor.challenges`, `QB_SPONSOR_ATTEMPT_START`).
 */
export function ChallengesPage() {
  const { t } = useTranslation(SPONSOR)
  const challenges = useQuery({ queryKey: CHALLENGES_QUERY, queryFn: () => readChallenges(minuteNow()) })
  const rows = challenges.data?.maps.map((map) => ({ map, rows: pathRows(map) })) ?? []
  const lit = rows.reduce((n, m) => n + m.rows.filter((r) => r.state === 'LIT').length, 0)
  const open = rows.reduce((n, m) => n + m.rows.filter((r) => r.state === 'OPEN').length, 0)
  // Q119v (S36 「用 AI 额度出题和翻译（额度已有 2,000）」, the requester's ruling): the AI credit available now, as the
  // AI credit page shows it; asked only when a node opens AI, left out while unknown.
  const opensAi = rows.some((m) => m.rows.some((r) => r.node.gates.some((g) => gateKey(g) === 'ai')))
  const standing = useQuery({ queryKey: AI_CREDIT_STANDING_QUERY, queryFn: readAiCreditStanding, enabled: opensAi })
  const aiAvailable = opensAi ? standing.data?.available ?? null : null
  return (
    <div className="flex min-w-0 flex-col gap-6" data-testid="challenges-page">
      <div className="bg-card flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border px-[18px] py-3.5"
        data-testid="s36-strip">
        {/* Board S36: the intro takes the line (flex 1 1 520px); at 390 the counts wrap under it. */}
        <p className="min-w-0 flex-[1_1_20rem] text-[15px] leading-6" data-testid="s36-intro">
          <Trans t={t} i18nKey="s36.strip" components={[<strong key="b" />]} />
        </p>
        {challenges.isSuccess && (
          <p className="text-muted-foreground shrink-0 text-sm" data-testid="s36-counts" data-lit={lit} data-open={open}>
            {t('s36.counts', { lit, open })}
          </p>
        )}
      </div>
      {challenges.isSuccess && challenges.data.maps.length > 0 && !challenges.data.approved && (
        <Alert data-testid="challenges-not-approved">
          <AlertDescription>{t('s36.notApproved')}</AlertDescription>
        </Alert>
      )}
      {challenges.isPending ? (
        <PathCard title={t('s36.path')} testId="s36-path-loading">
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex items-center gap-3 px-[18px] py-3.5">
              <Skeleton className="size-7 rounded-full" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-[15px] w-1/3" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </li>
          ))}
        </PathCard>
      ) : challenges.isError ? (
        <div role="status" className="bg-card flex items-center gap-3.5 rounded-xl border px-[18px] py-3.5"
          data-testid="s36-error">
          <span className="text-muted-foreground flex-1">{t('s36.failed')}</span>
          <Button variant="outline" onClick={() => void challenges.refetch()}>{t('s36.retry')}</Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="bg-card text-muted-foreground rounded-xl border px-[18px] py-4" data-testid="challenges-none">
          {t('s36.none')}
        </p>
      ) : rows.map(({ map, rows: mapRows }) => (
        <PathCard key={map.graph.treeId} testId="challenge-map" tree={map.graph.treeId}
          title={rows.length > 1 ? pickText(map.graph.name, i18n.language).text || t('s36.path') : t('s36.path')}>
          {mapRows.map((row) => <PathRowView key={row.node.nodeId} row={row} aiAvailable={aiAvailable} />)}
        </PathCard>
      ))}
      <CertificateCards />
    </div>
  )
}

function PathCard({ title, testId, tree, children }: {
  title: string
  testId: string
  tree?: string
  children: React.ReactNode
}) {
  const id = `${testId}-${tree ?? 'x'}-title`
  return (
    // Board S36: the title inside the card, the rows under it.
    <section aria-labelledby={id} className="bg-card overflow-hidden rounded-2xl border" data-testid={testId}
      data-tree={tree}>
      <h2 id={id} className="px-5 py-4 text-lg font-extrabold">{title}</h2>
      <ul className="divide-border divide-y border-t">{children}</ul>
    </section>
  )
}

function PathRowView({ row, aiAvailable }: { row: PathRow; aiAvailable: number | null }) {
  const { t } = useTranslation(SPONSOR)
  const language = i18n.language
  const { node, state, publication } = row
  const how = howLine(row, t, language)
  const opens = opensLine(row, t, aiAvailable)
  const needs = state === 'LOCKED'
    ? node.refs.filter((ref) => !ref.lit).map((ref) => pickText(ref.name, language).text || ref.node).join('、')
    : ''
  return (
    <li className="flex flex-wrap items-center gap-x-[18px] gap-y-2 px-5 py-3.5" data-testid="challenge-node"
      data-node={node.nodeId} data-state={state}>
      <span aria-hidden className={cn('flex size-10 shrink-0 items-center justify-center rounded-full border-2',
        state === 'LIT' ? 'bg-primary border-primary text-primary-foreground' : 'border-border text-muted-foreground')}>
        {state === 'LIT' ? <Check className="size-4" /> : state === 'LOCKED' ? <Lock className="size-3.5" /> : null}
      </span>
      <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-0.5">
        <p className="text-base leading-5 font-extrabold break-words" data-testid="challenge-node-name">
          {pickText(node.name, language).text}
        </p>
        {how && <p className="text-muted-foreground text-[0.8125rem]" data-testid="challenge-node-how">{how}</p>}
        {needs && <p className="text-muted-foreground text-[0.8125rem]" data-testid="challenge-node-needs">
          {t('s36.needs', { names: needs })}</p>}
      </div>
      {/* Board S36: 开通 in its own column, then the state, then the button's column. */}
      <p className="min-w-0 text-sm sm:flex-[0_0_16rem]" data-testid="challenge-node-opens">
        {/* A bracket (「（额度已有 2,000）」) breaks as one piece: CJK text may otherwise break between any two characters. */}
        {opens.split(/([（(][^）)]*[）)])/).map((part, i) => i % 2 === 1
          ? <span key={i} className="whitespace-nowrap" data-testid="challenge-node-opens-bracket">{part}</span>
          : part)}
      </p>
      <span className={cn('text-sm font-bold sm:flex-[0_0_9rem]', state === 'LIT' ? 'text-primary' : 'text-muted-foreground')}
        data-testid="challenge-node-state">{t(`s36.states.${state}`)}</span>
      <span className="flex justify-end sm:flex-[0_0_7rem]" data-testid="challenge-node-action">
        {state === 'OPEN' && publication && (
          <Button asChild size="sm" className={cn('rounded-full', INK)}>
            <Link to={challengePath(publication.publicationId)} data-testid="challenge-start"
              data-publication={publication.publicationId}>{t('s36.start')}</Link>
          </Button>
        )}
      </span>
    </li>
  )
}

type T = (key: string, options?: Record<string, unknown>) => string

function questionsOf(p: ChallengePublication | null): number | null {
  return p ? p.pickCount ?? p.questionCount : null
}

/** "10 题 · 9月5日点亮 46 分" (or "看官方视频答题 · 9月5日点亮") for a lit node, "10 题，约 5 分钟 · 40 分合格" for one to start. */
export function howLine(row: PathRow, t: T, language: string): string {
  const p = row.publication
  const count = questionsOf(p)
  if (row.state === 'LIT') {
    const parts: string[] = []
    // Board S36 (提供权益): a node lit after another keeps 「要先点亮「…」」 before its date.
    const needs = row.node.refs.map((ref) => pickText(ref.name, language).text || ref.node).join('、')
    if (needs) parts.push(t('s36.needs', { names: needs }))
    // Q119v (ruling R1b): a challenge whose quiz's materials have a video reads 「看官方视频答题 · 9月5日点亮」, no
    // count and no score.
    const video = p?.hasVideo === true
    if (video) parts.push(t('s36.videoAnswer'))
    else if (count != null) parts.push(t('s36.questions', { count }))
    else if (!needs) { const d = pickText(row.node.description, language).text; if (d) parts.push(d) }
    const date = monthDay(row.node.litAt, language)
    const litPart = [date ? t('s36.litOn', { date }) : '',
      !video && p?.score != null ? t('s36.score', { score: p.score }) : '']
      .filter(Boolean).join(' ')
    if (litPart) parts.push(litPart)
    return parts.join(' · ')
  }
  if (row.state === 'OPEN' && p) {
    const first = [count != null ? t('s36.questions', { count }) : '',
      p.timeLimitSec != null ? t('s36.minutes', { count: Math.ceil(p.timeLimitSec / 60) }) : '']
      .filter(Boolean).join(language.startsWith('zh') || language.startsWith('ja') ? '，' : ', ')
    return [first, p.passScore != null ? t('s36.passMark', { score: p.passScore }) : ''].filter(Boolean).join(' · ')
  }
  return pickText(row.node.description, language).text
}

/**
 * The order the features are named in (board S36 「开通：学分、到店兑换、电子奖品」): the server lists a node's gate
 * parameters by key; a key not here (none today) comes last.
 */
const GATE_ORDER = ['sponsor-apply', 'referrer', 'benefit-provider', 'benefit-sponsor', 'platform-kudos', 'cash',
  'offline-redeem', 'digital-prize', 'ai']

const gateRank = (key: string) => {
  const rank = GATE_ORDER.indexOf(key)
  return rank < 0 ? GATE_ORDER.length : rank
}

/**
 * "开通：学分、到店兑换、电子奖品；赠送额度 4,000": the features the node's lighting opens and the credit it grants; the AI
 * gate carries the AI credit available now (「用 AI 额度出题和翻译（额度已有 2,000）」) when it is known.
 */
export function opensLine(row: PathRow, t: T, aiAvailable: number | null = null): string {
  const gates = row.node.gates.map(gateKey).filter((key): key is string => key != null)
    .sort((a, b) => gateRank(a) - gateRank(b))
    .map((key) => t(`s36.gates.${key}`) + (key === 'ai' && aiAvailable != null
      ? keepBracketsWhole(t('s36.aiAvailable', { amount: aiAvailable.toLocaleString(i18n.language) })) : ''))
  const what = [gates.join('、'), row.grant != null && row.grant > 0
    ? t('s36.grant', { amount: row.grant.toLocaleString(i18n.language) }) : '']
    .filter(Boolean).join('；')
  return what ? t('s36.opens', { what }) : ''
}
