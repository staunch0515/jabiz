import { cn } from '@jabiz/ui'
import type { KeyboardEvent } from 'react'
import { NodeGlyph } from './NodeGlyph'
import { useSay } from './say'
import { chainFrom, groupLabel, leadsNote, locksOn, type Piece, type SkillMap, type SkillNode } from './skill'

/*
 * Q122d ⑱c ⑱c2 ⑱c3: one skill in the middle, what it needs first on the left and where it leads on the right, drawn
 * as the boards do on a 390-wide canvas (it scales with the page). Lines are green where met; a group of "any" or
 * "at least N" sits in a dashed box with its label on its line; a lock marks a skill needed before answering. Every
 * skill but the middle one is a button that puts it in the middle.
 */

const W = 390
const LEFT = 62
const RIGHT = 328
const MID = 195
const TOP = 73
const STEP = 78
const R = 19
const R_CENTER = 30

interface Side {
  skill: SkillNode
  y: number
  /** The group label of the line (left side only). */
  label: Piece | null
}

/** A name short enough for a 88 px column (the boards cut long ones the same way). */
export function shortName(name: string, max = 6): string {
  const chars = [...name]
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : name
}

function curve(x1: number, y1: number, x2: number, y2: number): string {
  const mx = (x1 + x2) / 2
  return `M${x1} ${y1}C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`
}

export function CenterGraph({ map, center, onPick }: {
  map: SkillMap
  center: string
  onPick: (nodeId: string) => void
}) {
  const { say, text, t } = useSay()
  const middle = map.nodes.get(center)
  if (!middle) return null

  // The left column: the needed skills, those of one group together (its label on one line into the middle).
  const needed = middle.before.map((id) => map.nodes.get(id)!).map((skill) => ({ skill,
    label: groupLabel(middle, skill.node.nodeId) }))
  const labelKey = (label: Piece | null) => (label ? `${label.key}:${JSON.stringify(label.params ?? {})}` : '')
  const groups: { label: Piece | null; skills: SkillNode[] }[] = []
  for (const entry of needed) {
    const key = labelKey(entry.label)
    const group = entry.label ? groups.find((candidate) => labelKey(candidate.label) === key) : undefined
    if (group) group.skills.push(entry.skill)
    else groups.push({ label: entry.label, skills: [entry.skill] })
  }
  const left: Side[] = []
  let y = TOP
  for (const group of groups) {
    if (group.label && left.length > 0) y += 31
    for (const skill of group.skills) {
      left.push({ skill, y, label: group.label })
      y += STEP
    }
  }
  const right: Side[] = middle.after.map((id, index) => ({ skill: map.nodes.get(id)!, y: TOP + index * STEP,
    label: null }))
  const leftEnd = left.length > 0 ? left[left.length - 1].y : TOP
  const rightEnd = right.length > 0 ? right[right.length - 1].y : TOP
  const bottom = Math.max(leftEnd, rightEnd, TOP + STEP)
  const cy = (TOP + Math.max(leftEnd, rightEnd)) / 2
  const height = Math.max(bottom, cy + STEP) + 65
  const name = text(middle.node.name)
  const chained = new Set(middle.node.lit ? [] : chainFrom(center, map).map((skill) => skill.node.nodeId))

  const pick = (id: string) => (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onPick(id)
    }
  }
  const node = (side: Side, x: number, note: Piece | null) => {
    const label = text(side.skill.node.name)
    return (
      <g key={side.skill.node.nodeId} role="button" tabIndex={0} className="cursor-pointer outline-none"
        aria-label={say({ key: 'center.nodeLabel', params: { name: label,
          state: t(`tree.states.${side.skill.state}`) } })}
        data-testid="center-node" data-node={side.skill.node.nodeId} data-role={x === LEFT ? 'before' : 'after'}
        onClick={() => onPick(side.skill.node.nodeId)} onKeyDown={pick(side.skill.node.nodeId)}>
        <NodeGlyph cx={x} cy={side.y} r={R} state={side.skill.state} missing={side.skill.missing}
          auto={side.skill.auto} gold={!!side.skill.node.achievementId} />
        <text x={x} y={side.y + 33.5} textAnchor="middle" fontSize={11.5} fontWeight={600}
          className={side.skill.state === 'LOCKED' ? 'fill-muted-foreground' : 'fill-foreground'}>
          {shortName(label)}</text>
        {note && <text x={x} y={side.y + 48.5} textAnchor="middle" fontSize={10} className="fill-muted-foreground"
          data-testid="center-note">{say(note)}</text>}
      </g>
    )
  }
  const lock = (x: number, yy: number, met: boolean) => (
    <g data-testid="center-lock">
      <circle cx={x} cy={yy} r={8.5} className={cn('fill-background', met ? 'stroke-primary' : 'stroke-muted-foreground')}
        strokeWidth={1.2} />
      <path d={`M${x - 3.2} ${yy - 0.4}h6.4v4.4h-6.4zM${x - 2} ${yy - 0.4}v-1.6a2 2 0 0 1 4 0v1.6`} fill="none"
        className={met ? 'stroke-primary' : 'stroke-muted-foreground'} strokeWidth={1.3} />
    </g>
  )

  return (
    <svg viewBox={`0 0 ${W} ${height}`} width="100%" role="group" className="block"
      aria-label={say({ key: 'center.graphLabel', params: { name } })} data-testid="center-graph">
      <text x={LEFT} y={16} textAnchor="middle" fontSize={11.5} className="fill-muted-foreground">
        {say({ key: 'center.before' })}</text>
      <text x={RIGHT} y={16} textAnchor="middle" fontSize={11.5} className="fill-muted-foreground">
        {say({ key: 'center.after' })}</text>

      {groups.filter((group) => group.label).map((group) => {
        const members = left.filter((side) => group.skills.includes(side.skill))
        const top = members[0].y - 33
        const end = members[members.length - 1].y + 44
        const met = members.filter((side) => side.skill.node.lit).length >= Number(group.label?.params?.n ?? 1)
        const mid = (top + end) / 2
        return (
          <g key={labelKey(group.label)} data-testid="center-group">
            <rect x={18} y={top} width={88} height={end - top} rx={16} className="fill-muted/50 stroke-primary/50"
              strokeDasharray="4 3" />
            <path d={curve(LEFT + 44, mid, MID, cy)} fill="none"
              className={met ? 'stroke-primary/50' : 'stroke-border'} strokeWidth={met ? 2.4 : 1.8} />
            <rect x={97.75} y={mid - 8.5} width={40.5} height={17} rx={8.5} className="fill-background stroke-primary"
              strokeWidth={1.3} />
            <text x={118} y={mid + 3.8} textAnchor="middle" fontSize={10} fontWeight={800} className="fill-primary"
              data-testid="center-edge-label">{say(group.label!)}</text>
          </g>
        )
      })}
      {left.filter((side) => !side.label).map((side) => (
        <g key={`edge-${side.skill.node.nodeId}`}>
          <path d={curve(LEFT, side.y, MID, cy)} fill="none"
            className={side.skill.node.lit ? 'stroke-primary/50' : 'stroke-border'}
            strokeWidth={side.skill.node.lit ? 2.4 : 1.8} />
          {locksOn(middle, side.skill.node.nodeId) && lock(140.5, side.y + (cy - side.y) * 0.35, side.skill.node.lit)}
        </g>
      ))}
      {right.map((side) => (
        <g key={`edge-${side.skill.node.nodeId}`}>
          <path d={curve(MID, cy, RIGHT, side.y)} fill="none"
            className={middle.node.lit ? 'stroke-primary/50' : 'stroke-border'}
            strokeWidth={middle.node.lit ? 2.4 : 1.8} />
          {locksOn(side.skill, center) && lock(255.5, cy + (side.y - cy) * 0.65, middle.node.lit)}
        </g>
      ))}

      <g data-testid="center-node" data-node={center} data-role="center">
        <NodeGlyph cx={MID} cy={cy} r={R_CENTER} state={middle.state} missing={middle.missing} auto={middle.auto}
          gold={!!middle.node.achievementId} />
        <text x={MID} y={cy + 48} textAnchor="middle" fontSize={15} fontWeight={800} className="fill-foreground">
          {name}</text>
      </g>
      {left.map((side) => node(side, LEFT, null))}
      {right.map((side) => node(side, RIGHT, leadsNote(side.skill, center, chained)))}
      {left.length === 0 && (
        <text x={LEFT} y={cy + 4} textAnchor="middle" fontSize={12} fontWeight={700} className="fill-muted-foreground"
          data-testid="center-start">{say({ key: 'center.start' })}</text>
      )}
      {right.length === 0 && (
        <text x={RIGHT} y={cy + 4} textAnchor="middle" fontSize={12} fontWeight={700} className="fill-muted-foreground"
          data-testid="center-top">{say({ key: 'center.top' })}</text>
      )}
    </svg>
  )
}
