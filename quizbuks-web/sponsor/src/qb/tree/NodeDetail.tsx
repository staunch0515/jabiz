import { Award, Check, LockOpen, Play, User, Zap } from 'lucide-react'
import type { ReactNode } from 'react'
import { appPublicationPath } from '../page'
import type { FeedCard } from '../play'
import { Link } from '../router'
import { LazyImage } from '../view/LazyImage'
import { formatKudos } from '../kudos'
import { useSay } from './say'
import { afterLighting, conditionItems, lockedBy, rewardPiece, type ConditionItem, type SkillMap, type SkillNode } from './skill'

/*
 * Q122d ⑱c ⑱c2 ⑱c3: the skill in the middle, under the graph: its name, level and state; "点亮条件" item by item, ticked
 * when met, the quiz that can be started now as a card; "点亮以后" (what it unlocks, lights with it, grants or brings
 * nearer); how many have lit it.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** What is left of a quiz until `endAt` ("还剩 20 天"); null once it ended or without an end. */
export function timeLeft(endAt: string | null | undefined, now: number): { unit: 'days' | 'hours' | 'minutes'
  count: number } | null {
  const end = endAt ? Date.parse(endAt) : NaN
  if (!Number.isFinite(end) || end <= now) return null
  const left = end - now
  if (left >= DAY) return { unit: 'days', count: Math.floor(left / DAY) }
  if (left >= HOUR) return { unit: 'hours', count: Math.floor(left / HOUR) }
  return { unit: 'minutes', count: Math.max(1, Math.floor(left / MINUTE)) }
}

export function NodeDetail({ map, skill, cards, litCount, now }: {
  map: SkillMap
  skill: SkillNode
  /** The quizzes the person can start now, by skill. */
  cards: ReadonlyMap<string, FeedCard[]>
  /** How many have lit it (null: not given, under the minimum group). */
  litCount: number | null
  now: number
}) {
  const { say, text, t } = useSay()
  const name = text(skill.node.name)
  const items = conditionItems(skill, map.nodes)
  const own = cards.get(skill.node.nodeId) ?? []
  const after = afterLighting(skill.node.nodeId, map)
  const start = skill.start && items.every((item) => item.kind === 'pass')
  // ⑱c3: a locked skill's card is the quiz of the first skill it waits for that can be challenged now.
  const opener = skill.state === 'LOCKED'
    ? lockedBy(skill, map.nodes).find((needed) => (cards.get(needed.node.nodeId) ?? []).length > 0) ?? null
    : null

  // What passing pays: the prize and its worth, or the most it pays; nothing when it pays nothing.
  const reward = (publication: FeedCard) => {
    const piece = rewardPiece(publication)
    if (!piece) return null
    const amount = piece.params?.amount
    return say(amount == null ? piece : { ...piece, params: { ...piece.params, amount: formatKudos(amount) } })
  }
  const card = (publication: FeedCard, lightFirst: SkillNode | null) => {
    const left = timeLeft(publication.endAt, now)
    const firstName = lightFirst ? text(lightFirst.node.name) : null
    return (
      <Link to={appPublicationPath(publication.publicationId)} data-testid="node-publication"
        className="bg-primary text-primary-foreground ring-primary/15 mt-2 flex flex-col gap-2.5 rounded-2xl p-3 ring-4">
        <span className="flex items-center gap-2.5">
          {publication.cover
            ? <LazyImage fileId={publication.cover} variant="w128" alt="" className="h-10 w-16 shrink-0 rounded-lg object-cover" />
            : <span aria-hidden className="bg-primary-foreground/20 h-10 w-16 shrink-0 rounded-lg" />}
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[14.5px] font-extrabold">{publication.name}</span>
            <span className="text-primary-foreground/80 text-[12.5px]" data-testid="node-publication-meta">
              {[firstName ? say({ key: 'detail.lightFirst', params: { name: firstName } }) : say({ key: 'detail.running' }),
                left ? say({ key: `detail.left.${left.unit}`, params: { count: left.count } }) : null]
                .filter(Boolean).join(' · ')}
              {!firstName && reward(publication) && <>{' · '}<span data-testid="node-publication-reward">
                {reward(publication)}</span></>}
            </span>
          </span>
        </span>
        <span className="bg-background text-primary flex h-11 items-center justify-center gap-1.5 rounded-full text-base font-extrabold"
          data-testid="node-start">
          <Play aria-hidden className="fill-primary size-4" />
          {firstName ? say({ key: 'detail.startFor', params: { name: firstName } }) : say({ key: 'detail.startChallenge' })}
        </span>
      </Link>
    )
  }

  const row = (item: ConditionItem | null, met: boolean, title: string, note: ReactNode, extra?: ReactNode,
    key?: string) => (
    <div key={key} className="border-border/60 flex items-start gap-2.5 border-t py-2.5" data-testid="condition-item"
      data-met={met} data-kind={item?.kind ?? 'start'}>
      <span aria-hidden className={met
        ? 'bg-primary text-primary-foreground flex size-5 shrink-0 items-center justify-center rounded-full'
        : 'border-muted-foreground size-5 shrink-0 rounded-full border-[1.5px]'}>
        {met && <Check className="size-3" strokeWidth={3} />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-bold">{title}</span>
        {note && <span className="text-muted-foreground text-[13px] leading-normal">{note}</span>}
        {extra}
      </div>
    </div>
  )

  const conditionRow = (item: ConditionItem, index: number) => {
    switch (item.kind) {
      case 'node': {
        const needed = map.nodes.get(item.node.id)
        const title = say({ key: item.beforeAnswer ? 'detail.beforeNode' : 'detail.node',
          params: { name: item.node.name } })
        const note = item.met ? say({ key: item.beforeAnswer ? 'detail.beforeNodeMet' : 'detail.nodeMet' })
          : needed?.state === 'CAN_ANSWER' && item.beforeAnswer ? say({ key: 'detail.beforeNodeOpen' })
          : say({ key: item.beforeAnswer ? 'detail.beforeNodeNot' : 'detail.nodeNot' })
        const neededCard = opener && needed === opener ? card(cards.get(opener.node.nodeId)![0], opener) : null
        return row(item, item.met, title, note, neededCard, `c${index}`)
      }
      case 'group':
        return row(item, item.met, say({ key: item.op === 'ANY' ? 'detail.any' : 'detail.atLeast',
          params: { n: item.n, count: item.litCount } }), null, (
          <span className="mt-1 flex flex-wrap gap-1.5">
            {item.nodes.map((node) => (
              <span key={node.id} className={node.lit
                ? 'bg-accent text-accent-foreground inline-flex h-[26px] items-center gap-1 rounded-full ps-1.5 pe-2.5 text-[12.5px]'
                : 'border-border inline-flex h-[26px] items-center gap-1 rounded-full border ps-2.5 pe-2.5 text-[12.5px]'}
                data-testid="condition-chip" data-lit={node.lit}>
                {node.lit && <Check aria-hidden className="text-primary size-3" strokeWidth={3} />}
                {text(node.name)}
              </span>
            ))}
          </span>
        ), `c${index}`)
      case 'achievement':
        return row(item, item.met, say({ key: 'detail.achievement', params: { name: item.name } }),
          item.issuer ? say({ key: 'detail.achievementFrom', params: { issuer: item.issuer } }) : null, null, `c${index}`)
      case 'pass': {
        const note = skill.state === 'LOCKED' ? say({ key: 'detail.hidden' })
          : own.length > 0 ? say({ key: 'detail.open', params: { count: own.length } })
          : skill.node.lit ? null : say({ key: 'detail.openNone' })
        const passCard = skill.state === 'CAN_ANSWER' && own[0] ? card(own[0], null) : null
        return row(item, item.met, say({ key: 'detail.pass' }), note, passCard, `c${index}`)
      }
    }
  }

  return (
    <section aria-label={say({ key: 'detail.label', params: { name } })} data-testid="node-detail"
      data-node={skill.node.nodeId} className="border-border mt-2.5 flex flex-col rounded-[18px] border p-3.5">
      <span className="text-[19px] font-extrabold">{name}</span>
      <span className="text-muted-foreground mb-2 text-[13px]" data-testid="node-detail-meta">
        {say({ key: 'detail.meta', params: { layer: skill.layer, state: t(`tree.states.${skill.state}`) } })}
      </span>
      <span className="text-muted-foreground mb-0.5 text-[13px] font-bold">{say({ key: 'detail.conditions' })}</span>
      {start && row(null, true, say({ key: 'detail.start' }), say({ key: 'detail.startNote' }), null, 'start')}
      {items.map(conditionRow)}
      {skill.node.lit && skill.node.litAt && (
        <span className="text-muted-foreground pt-2 text-[13px]" data-testid="node-lit-on">
          {say({ key: 'detail.litOn', params: { at: skill.node.litAt } })}</span>
      )}
      {(after.length > 0 || litCount != null) && (
        <>
          {after.length > 0 && <span className="text-muted-foreground mt-3.5 text-[13px] font-bold">
            {say({ key: 'detail.after' })}</span>}
          <div className="flex flex-col gap-1.5 pt-1.5 text-sm" data-testid="node-after">
            {after.map((item, index) => {
              const [icon, said] = item.kind === 'unlock'
                ? [<LockOpen key="i" className="text-primary size-[18px]" />,
                  say({ key: 'detail.unlock', params: { name: item.node.node.name } })]
                : item.kind === 'chain'
                  ? [<Zap key="i" className="text-primary size-[18px]" />,
                    say({ key: 'detail.chain', params: { names: item.nodes.map((node) => node.node.name),
                      count: item.count } })]
                  : item.kind === 'achievement'
                    ? [<Award key="i" className="text-qb-reward size-[18px]" />,
                      say({ key: 'detail.achievement2', params: { name: item.name } })]
                    : [<Award key="i" className="text-qb-reward size-[18px]" />,
                      say({ key: 'detail.closer', params: { name: item.name, have: item.have, total: item.total } })]
              return (
                <span key={index} className="flex items-center gap-2" data-testid="node-after-item" data-kind={item.kind}>
                  <span aria-hidden className="shrink-0">{icon}</span>{said}
                </span>
              )
            })}
            {litCount != null && (
              <span className="text-muted-foreground flex items-center gap-2" data-testid="node-lit-count">
                <User aria-hidden className="size-[18px] shrink-0" />
                {say({ key: 'detail.litCount', params: { count: litCount } })}
              </span>
            )}
          </div>
        </>
      )}
    </section>
  )
}
