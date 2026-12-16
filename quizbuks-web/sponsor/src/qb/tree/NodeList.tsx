import { cn } from '@jabiz/ui'
import { Check, ChevronDown, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { appPublicationPath } from '../page'
import type { FeedCard } from '../play'
import { joinList } from '../lists'
import { Link } from '../router'
import { StateIcon } from './NodeGlyph'
import { useSay } from './say'
import { GROUP_ORDER, summary, type SkillMap, type SkillNode, type UpcomingIssue } from './skill'
import type { NodeState } from './states'

/** How many of "等下一场" show before "还有 N 个等下一场" (⑱). */
export const WAITING_SHOWN = 3

/**
 * Q122d ⑱: the map as a list grouped by state, in the board's order (可挑战 · 差条件 · 锁定 · 等下一场, then 已点亮
 * folded). A row says the skill, its level and what it still needs; one that can be challenged has "挑战" to its
 * quiz, every row opens the skill in the centre view.
 */
export function NodeList({ map, cards, upcoming, onOpen }: {
  map: SkillMap
  /** The quizzes the person can start now, by skill (`qb.app.feed` with `tree`). */
  cards: ReadonlyMap<string, FeedCard[]>
  /** P25: the next issue of a series waiting to start, by skill (`qb.app.tree-upcoming`); none read. */
  upcoming?: ReadonlyMap<string, UpcomingIssue>
  onOpen: (nodeId: string) => void
}) {
  const { say, t } = useSay()
  const [moreWaiting, setMoreWaiting] = useState(false)
  const [litOpen, setLitOpen] = useState(false)
  const byState = new Map<NodeState, SkillNode[]>(GROUP_ORDER.map((state) => [state, []]))
  for (const id of map.order) {
    const skill = map.nodes.get(id)!
    byState.get(skill.state)?.push(skill)
  }
  const row = (skill: SkillNode) => (
    <NodeRow key={skill.node.nodeId} skill={skill} map={map} card={cards.get(skill.node.nodeId)?.[0] ?? null}
      upcoming={upcoming?.get(skill.node.nodeId) ?? null} onOpen={onOpen} />
  )
  const lit = byState.get('LIT')!
  return (
    <div className="-mx-4 flex flex-col" data-testid="node-list">
      {GROUP_ORDER.filter((state) => state !== 'LIT').map((state) => {
        const skills = byState.get(state)!
        if (skills.length === 0) return null
        const shown = state === 'WAITING' && !moreWaiting ? skills.slice(0, WAITING_SHOWN) : skills
        return (
          <section key={state} data-testid="node-group" data-state={state} aria-labelledby={`node-group-${state}`}>
            <h2 id={`node-group-${state}`} className="text-muted-foreground px-3.5 pt-3.5 pb-0.5 text-[13px] font-bold">
              {say({ key: 'group', params: { state: t(`tree.states.${state}`), count: skills.length } })}
            </h2>
            {shown.map(row)}
            {shown.length < skills.length && (
              <button type="button" onClick={() => setMoreWaiting(true)} data-testid="node-more-waiting"
                className="border-input bg-background mx-3.5 mt-1.5 h-10 w-[calc(100%-28px)] rounded-full border text-sm font-bold">
                {say({ key: 'row.moreWaiting', params: { count: skills.length - shown.length } })}
              </button>
            )}
          </section>
        )
      })}
      {lit.length > 0 && (
        <section data-testid="node-group" data-state="LIT">
          <button type="button" onClick={() => setLitOpen((open) => !open)} aria-expanded={litOpen}
            data-testid="node-lit-toggle"
            className="border-border mt-3 flex h-14 w-full items-center gap-3 border-y px-3.5 text-left">
            <span className="bg-primary text-primary-foreground flex size-[22px] shrink-0 items-center justify-center rounded-full">
              <Check aria-hidden className="size-3" strokeWidth={3} />
            </span>
            <span className="flex-1 text-[15px] font-bold">{say({ key: 'row.litGroup', params: { count: lit.length } })}</span>
            <ChevronDown aria-hidden className={cn('text-muted-foreground size-[18px] transition-transform',
              litOpen && 'rotate-180')} />
          </button>
          {litOpen && lit.map(row)}
        </section>
      )}
    </div>
  )
}

function NodeRow({ skill, map, card, upcoming, onOpen }: {
  skill: SkillNode
  map: SkillMap
  card: FeedCard | null
  upcoming: UpcomingIssue | null
  onOpen: (nodeId: string) => void
}) {
  const { say, text, language } = useSay()
  const name = text(skill.node.name)
  const line = summary(skill, map.nodes, card?.name ?? null, upcoming)
  const [lead, ...rest] = line
  const said = skill.state === 'MISSING' && lead
    ? say(lead) + joinList(rest.map(say), language)
    : line.map(say).join(' · ')
  return (
    <div className="flex min-h-14 items-center gap-3 px-3.5" data-testid="node-row" data-node={skill.node.nodeId}
      data-state={skill.state}>
      <StateIcon state={skill.state} missing={skill.missing} auto={skill.auto} gold={!!skill.node.achievementId} />
      <button type="button" onClick={() => onOpen(skill.node.nodeId)}
        aria-label={say({ key: 'row.open', params: { name } })}
        className="border-border/60 flex min-w-0 flex-1 items-center gap-2 border-b py-2 text-left">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[15px] font-semibold" data-testid="node-row-name">
            {name} <span className="text-muted-foreground text-xs font-normal" data-testid="node-row-meta">
              {say({ key: 'row.meta', params: { layer: skill.layer } })}</span>
          </span>
          {said && <span className="text-muted-foreground text-[12.5px] leading-normal" data-testid="node-row-summary">
            {said}</span>}
        </span>
        {skill.state !== 'CAN_ANSWER' && <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />}
      </button>
      {skill.state === 'CAN_ANSWER' && card && (
        <Link to={appPublicationPath(card.publicationId)} data-testid="node-challenge"
          className="bg-primary text-primary-foreground flex h-8 shrink-0 items-center rounded-full px-3.5 text-sm font-bold">
          {say({ key: 'row.challenge' })}
        </Link>
      )}
    </div>
  )
}
