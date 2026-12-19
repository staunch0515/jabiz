import { cn } from '@jabiz/ui'
import { Check, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { appPublicationPath } from '../page'
import type { FeedCard } from '../play'
import { Link } from '../router'
import { StateIcon } from './NodeGlyph'
import { useSay } from './say'
import {
  conditionHead,
  conditionItems,
  layerGroups,
  parentName,
  rowLine,
  type ConditionItem,
  type Piece,
  type SkillMap,
  type SkillNode,
  type UpcomingIssue,
} from './skill'

/**
 * Q122d ⑱, v290: the map as a list grouped by layer, from the shallowest ("第 3 层 · 1 个"), then 已点亮 folded. A row
 * says the skill, the skill it hangs from and one sentence of what is left (「只差答题合格」, 「还差 1 个条件」,
 * 「先点亮「防潮」才能看到」); one that can be challenged has "挑战" to its quiz. Tapping a row opens all its conditions
 * in place (all / any / at least N, each ticked when met) with 「在图上看」 to the centre view.
 */
export function NodeList({ map, cards, upcoming, onOpen }: {
  map: SkillMap
  /** The quizzes the person can start now, by skill (`qb.app.feed` with `tree`). */
  cards: ReadonlyMap<string, FeedCard[]>
  /** P25: the next issue of a series waiting to start, by skill (`qb.app.tree-upcoming`); none read. */
  upcoming?: ReadonlyMap<string, UpcomingIssue>
  onOpen: (nodeId: string) => void
}) {
  const { say } = useSay()
  const [litOpen, setLitOpen] = useState(false)
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set())
  const toggle = (nodeId: string) => setOpened((now) => {
    const next = new Set(now)
    if (next.has(nodeId)) next.delete(nodeId)
    else next.add(nodeId)
    return next
  })
  const row = (skill: SkillNode) => (
    <NodeRow key={skill.node.nodeId} skill={skill} map={map} card={cards.get(skill.node.nodeId)?.[0] ?? null}
      upcoming={upcoming?.get(skill.node.nodeId) ?? null} open={opened.has(skill.node.nodeId)}
      onToggle={() => toggle(skill.node.nodeId)} onOpen={onOpen} />
  )
  const lit = map.order.map((id) => map.nodes.get(id)!).filter((skill) => skill.state === 'LIT')
  return (
    <div className="-mx-4 flex flex-col" data-testid="node-list">
      {layerGroups(map).map(({ layer, skills }) => (
        <section key={layer} data-testid="node-group" data-layer={layer} aria-labelledby={`node-layer-${layer}`}>
          <h2 id={`node-layer-${layer}`}
            className="text-muted-foreground border-border border-b px-3.5 pt-4 pb-1 text-[13px] font-extrabold">
            {say({ key: 'layerGroup', params: { layer, count: skills.length } })}
          </h2>
          {skills.map(row)}
        </section>
      ))}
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

const LINE_TONE: Partial<Record<SkillNode['state'], string>> = {
  CAN_ANSWER: 'text-primary font-semibold',
  MISSING: 'text-warning font-semibold',
}

function NodeRow({ skill, map, card, upcoming, open, onToggle, onOpen }: {
  skill: SkillNode
  map: SkillMap
  card: FeedCard | null
  upcoming: UpcomingIssue | null
  open: boolean
  onToggle: () => void
  onOpen: (nodeId: string) => void
}) {
  const { say, text } = useSay()
  const name = text(skill.node.name)
  const parent = parentName(skill, map.nodes)
  const line = rowLine(skill, map.nodes, upcoming)
  const panel = `node-conditions-${skill.node.nodeId}`
  return (
    <div className="border-border border-b" data-testid="node-row" data-node={skill.node.nodeId} data-state={skill.state}
      data-open={open}>
      <div className="flex min-h-[58px] items-center gap-2.5 px-3.5">
        <StateIcon state={skill.state} missing={skill.missing} auto={skill.auto} gold={!!skill.node.achievementId} />
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={open ? panel : undefined}
          data-testid="node-row-toggle"
          className="flex min-w-0 flex-1 items-center gap-2 py-2 text-left">
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[15px] font-semibold" data-testid="node-row-name">
              {name}{parent && <> <span className="text-muted-foreground text-[13px] font-normal" data-testid="node-row-meta">
                {say({ key: 'row.parent', params: { name: parent } })}</span></>}
            </span>
            {line && <span className={cn('text-muted-foreground text-[13px] leading-normal', LINE_TONE[skill.state])}
              data-testid="node-row-summary">{say(line)}</span>}
          </span>
          <ChevronDown aria-hidden className={cn('text-muted-foreground size-4 shrink-0 transition-transform',
            open && 'rotate-180')} />
        </button>
        {skill.state === 'CAN_ANSWER' && card && (
          <Link to={appPublicationPath(card.publicationId)} data-testid="node-challenge"
            className="bg-primary text-primary-foreground flex h-8 shrink-0 items-center rounded-full px-3.5 text-sm font-bold">
            {say({ key: 'row.challenge' })}
          </Link>
        )}
      </div>
      {open && <Conditions id={panel} skill={skill} map={map} card={card} onOpen={() => onOpen(skill.node.nodeId)} />}
    </div>
  )
}

/** A row opened in place (⑱, v290): how the conditions combine, each ticked when met, and 「在图上看」. */
function Conditions({ id, skill, map, card, onOpen }: {
  id: string
  skill: SkillNode
  map: SkillMap
  card: FeedCard | null
  onOpen: () => void
}) {
  const { say } = useSay()
  const items = conditionItems(skill, map.nodes)
  const head = conditionHead(skill, items)
  const group = head.key !== 'cond.all' && items[0]?.kind === 'group' ? items[0] : null
  const lines: { met: boolean; piece: Piece }[] = group
    ? group.nodes.map((node) => ({ met: node.lit, piece: { key: 'cond.node', params: { name: node.name } } }))
    : items.map((item) => ({ met: item.met, piece: itemPiece(item, card) }))
  return (
    <div id={id} data-testid="node-conditions"
      className="bg-muted/60 ms-[60px] me-3.5 mb-3 flex flex-col gap-2 rounded-xl px-3 py-2.5">
      <span className="text-muted-foreground text-[13px] font-bold" data-testid="node-conditions-head">{say(head)}</span>
      <ul className="flex flex-col gap-1.5">
        {lines.map((line, index) => (
          <li key={index} className="flex items-start gap-2 text-sm leading-normal" data-testid="node-condition"
            data-met={line.met}>
            <span aria-hidden className={line.met
              ? 'bg-primary text-primary-foreground mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full'
              : 'border-muted-foreground mt-0.5 size-[18px] shrink-0 rounded-full border-[1.5px]'}>
              {line.met && <Check className="size-3" strokeWidth={3} />}
            </span>
            <span><span className="sr-only">{say({ key: line.met ? 'cond.met' : 'cond.notMet' })}</span>{say(line.piece)}</span>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onOpen} data-testid="node-on-map"
        className="border-input bg-background self-start rounded-full border px-3.5 text-sm font-bold h-9">
        {say({ key: 'cond.onMap' })}
      </button>
    </div>
  )
}

function itemPiece(item: ConditionItem, card: FeedCard | null): Piece {
  switch (item.kind) {
    case 'node':
      return { key: item.beforeAnswer ? 'cond.before' : 'cond.node', params: { name: item.node.name } }
    case 'group':
      return { key: item.op === 'ANY' ? 'cond.groupAny' : 'cond.groupAtLeast',
        params: { names: item.nodes.map((node) => node.name), n: item.n, count: item.litCount } }
    case 'achievement':
      return item.issuer ? { key: 'cond.achievementFrom', params: { name: item.name, issuer: item.issuer } }
        : { key: 'cond.achievement', params: { name: item.name } }
    case 'pass':
      return card ? { key: 'cond.passOne', params: { title: card.name } } : { key: 'cond.pass' }
  }
}
