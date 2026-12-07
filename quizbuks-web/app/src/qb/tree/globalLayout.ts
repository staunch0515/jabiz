import type { I18nText } from '../legal'
import { groupLabel, locksOn, type Piece, type SkillMap, type SkillNode } from './skill'

/*
 * Q122d-2 / T2 (boards ⑱d ⑱d2): where the whole map draws each skill, pure. A skill sits one column after the
 * furthest of what it names in this map; an achievement its condition names is a medal one column before it (a skill
 * that needs only a medal therefore starts in the second column, as 茶农的一天 does on the board). Each part of the map
 * that is not joined to the rest is a band of its own, in the author's order. Within a column, skills follow the mean
 * row of what they need (fewer crossings), then the author's order. 横向 lays columns left to right; 纵向, top to
 * bottom. The boards also label each band ("茶园 5/10"); maps have no such names (Q122d §6.2), so no label is drawn.
 */

export type Direction = 'across' | 'down'

export interface Medal {
  achievement: string
  name: I18nText | null
  held: boolean
}

export type GlobalPoint =
  | { id: string; kind: 'node'; x: number; y: number; skill: SkillNode }
  | { id: string; kind: 'medal'; x: number; y: number; medal: Medal }

/** A line into a skill: from a skill or a medal, or from a group's badge. */
export interface GlobalLine {
  from: string
  to: string
  x1: number
  y1: number
  x2: number
  y2: number
  /** Green: what it comes from is lit or held (for a badge, the group holds). */
  met: boolean
  /** Into a group of "any" / "at least N". */
  dashed: boolean
  /** Light the far end before answering (the lock on the line). */
  lock: boolean
  /**
   * T2 (#924): a line that would pass through a skill between its ends runs along the gap between two rows instead:
   * that gap's place across the map (y in 横向, x in 纵向). Absent: the plain curve.
   */
  via?: number
}

export interface GlobalBadge {
  key: string
  x: number
  y: number
  label: Piece
  met: boolean
}

export interface GlobalLayout {
  points: GlobalPoint[]
  lines: GlobalLine[]
  badges: GlobalBadge[]
  width: number
  height: number
}

/** Between columns, between rows (横向); 纵向 swaps them with its own steps, since names sit under the circles. */
const ACROSS = { col: 104, row: 64 }
const DOWN = { col: 96, row: 84 }
/** A group's badge sits this share of a column before its skill, clear of the locks on the lines into it. */
const BADGE_BACK = 0.58
/** A lock sits this far before the skill its line leads into. */
const LOCK_BACK = 24
/** How close (map units) a line may pass a skill's centre: its circle and a little room. */
const CLEAR = 19
const MARGIN = { x: 44, y: 32 }
/** Room for the name under the last row. */
const TAIL = 36

export const medalId = (achievement: string) => `a:${achievement}`

export function globalLayout(map: SkillMap, direction: Direction): GlobalLayout {
  const skills = map.order.map((id) => map.nodes.get(id)!)
  const seq = new Map(skills.map((skill, index) => [skill.node.nodeId, index]))

  // The medals: each achievement once, with the skills naming it.
  const medals = new Map<string, Medal & { targets: string[] }>()
  for (const skill of skills) {
    for (const ref of skill.node.achievements) {
      const id = medalId(ref.achievement)
      const known = medals.get(id)
      if (known) known.targets.push(skill.node.nodeId)
      else medals.set(id, { achievement: ref.achievement, name: ref.name, held: ref.held, targets: [skill.node.nodeId] })
    }
  }

  // Columns.
  const col = new Map<string, number>()
  const visiting = new Set<string>()
  const colOf = (skill: SkillNode): number => {
    const known = col.get(skill.node.nodeId)
    if (known !== undefined) return known
    if (visiting.has(skill.node.nodeId)) return 0
    visiting.add(skill.node.nodeId)
    const fromParents = Math.max(-1, ...skill.before.map((id) => colOf(map.nodes.get(id)!))) + 1
    const value = Math.max(fromParents, skill.node.achievements.length > 0 ? 1 : 0)
    visiting.delete(skill.node.nodeId)
    col.set(skill.node.nodeId, value)
    return value
  }
  skills.forEach(colOf)
  for (const [id, medal] of medals) {
    col.set(id, Math.max(0, Math.min(...medal.targets.map((target) => col.get(target)!)) - 1))
  }

  // Bands: the parts joined by lines (a medal joins the skills naming it).
  const link = new Map<string, Set<string>>()
  const join = (a: string, b: string) => {
    ;(link.get(a) ?? link.set(a, new Set()).get(a)!).add(b)
    ;(link.get(b) ?? link.set(b, new Set()).get(b)!).add(a)
  }
  for (const skill of skills) {
    link.set(skill.node.nodeId, link.get(skill.node.nodeId) ?? new Set())
    for (const parent of skill.before) join(parent, skill.node.nodeId)
  }
  for (const [id, medal] of medals) for (const target of medal.targets) join(id, target)
  const band = new Map<string, number>()
  const bands: string[][] = []
  for (const skill of skills) {
    if (band.has(skill.node.nodeId)) continue
    const members: string[] = []
    const stack = [skill.node.nodeId]
    band.set(skill.node.nodeId, bands.length)
    while (stack.length > 0) {
      const id = stack.pop()!
      members.push(id)
      for (const next of link.get(id) ?? []) {
        if (!band.has(next)) {
          band.set(next, bands.length)
          stack.push(next)
        }
      }
    }
    bands.push(members)
  }

  // Rows, band by band.
  const row = new Map<string, number>()
  const order = (id: string) => seq.get(id) ?? (seq.get(medals.get(id)?.targets[0] ?? '') ?? 0) - 0.5
  const parentsOf = (id: string): string[] => {
    const skill = map.nodes.get(id)
    if (!skill) return []
    return [...skill.before, ...skill.node.achievements.map((ref) => medalId(ref.achievement))]
  }
  let top = 0
  for (const members of bands) {
    const columns: string[][] = []
    for (const id of members) (columns[col.get(id)!] ??= []).push(id)
    let rows = 1
    columns.forEach((ids, index) => {
      if (!ids) return
      const mean = (id: string) => {
        const above = parentsOf(id).map((parent) => row.get(parent)).filter((value): value is number => value !== undefined)
        if (above.length > 0) return above.reduce((a, b) => a + b, 0) / above.length
        // A medal sits beside what it leads to.
        const medal = medals.get(id)
        return medal ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY
      }
      ids.sort((a, b) => {
        const ma = index === 0 ? 0 : mean(a)
        const mb = index === 0 ? 0 : mean(b)
        return (ma === mb ? 0 : ma < mb ? -1 : 1) || order(a) - order(b)
      })
      ids.forEach((id, place) => row.set(id, top + place))
      rows = Math.max(rows, ids.length)
    })
    top += rows
  }

  const steps = direction === 'across' ? ACROSS : DOWN
  const at = (id: string) => {
    const c = col.get(id) ?? 0
    const r = row.get(id) ?? 0
    return direction === 'across'
      ? { x: MARGIN.x + c * steps.col, y: MARGIN.y + r * steps.row }
      : { x: MARGIN.x + r * steps.row, y: MARGIN.y + c * steps.col }
  }

  const points: GlobalPoint[] = [
    ...[...medals].map(([id, medal]): GlobalPoint => ({ id, kind: 'medal', ...at(id),
      medal: { achievement: medal.achievement, name: medal.name, held: medal.held } })),
    ...skills.map((skill): GlobalPoint => ({ id: skill.node.nodeId, kind: 'node', ...at(skill.node.nodeId), skill })),
  ]

  // Lines; those of one group meet at its badge, halfway back from the skill, and one line goes on from there.
  const lines: GlobalLine[] = []
  const badges: GlobalBadge[] = []
  const back = steps.col * BADGE_BACK
  for (const skill of skills) {
    const to = at(skill.node.nodeId)
    const groups = new Map<string, { label: Piece; members: string[] }>()
    for (const parent of skill.before) {
      const label = groupLabel(skill, parent)
      const from = at(parent)
      const met = map.nodes.get(parent)!.node.lit
      if (!label) {
        lines.push({ from: parent, to: skill.node.nodeId, x1: from.x, y1: from.y, x2: to.x, y2: to.y, met,
          dashed: false, lock: locksOn(skill, parent) })
        continue
      }
      const key = `${skill.node.nodeId}:${label.key}:${JSON.stringify(label.params ?? {})}`
      const group = groups.get(key) ?? groups.set(key, { label, members: [] }).get(key)!
      group.members.push(parent)
    }
    for (const [key, group] of groups) {
      const badge = direction === 'across' ? { x: to.x - back, y: to.y } : { x: to.x, y: to.y - back }
      const lit = group.members.filter((id) => map.nodes.get(id)!.node.lit).length
      const met = lit >= Number(group.label.params?.n ?? 1)
      for (const parent of group.members) {
        const from = at(parent)
        lines.push({ from: parent, to: key, x1: from.x, y1: from.y, x2: badge.x, y2: badge.y,
          met: map.nodes.get(parent)!.node.lit, dashed: true, lock: false })
      }
      lines.push({ from: key, to: skill.node.nodeId, x1: badge.x, y1: badge.y, x2: to.x, y2: to.y, met, dashed: false,
        lock: false })
      badges.push({ key, ...badge, label: group.label, met })
    }
    for (const ref of skill.node.achievements) {
      const id = medalId(ref.achievement)
      const from = at(id)
      lines.push({ from: id, to: skill.node.nodeId, x1: from.x, y1: from.y, x2: to.x, y2: to.y, met: ref.held,
        dashed: false, lock: ref.beforeAnswer })
    }
  }

  const routed = lines.map((line) => route(line, points, direction, steps))
  const maxX = Math.max(0, ...points.map((point) => point.x))
  const maxY = Math.max(0, ...points.map((point) => point.y))
  return { points, lines: routed, badges, width: maxX + MARGIN.x, height: maxY + TAIL }
}

/** Along the map's direction (u) and across it (v). */
const uv = (x: number, y: number, direction: Direction) => (direction === 'across' ? { u: x, v: y } : { u: y, v: x })

/** Where the plain curve is across the map (v) when it reaches `u` along it, found by halving (u rises with t). */
function curveAt(u1: number, v1: number, u2: number, v2: number, u: number): number {
  let lo = 0
  let hi = 1
  for (let i = 0; i < 30; i++) {
    const t = (lo + hi) / 2
    const m = (u1 + u2) / 2
    // u(t) of C(m,v1)(m,v2): control points at the middle along the direction.
    const ut = (1 - t) ** 3 * u1 + 3 * (1 - t) ** 2 * t * m + 3 * (1 - t) * t ** 2 * m + t ** 3 * u2
    if (ut < u) lo = t
    else hi = t
  }
  const t = (lo + hi) / 2
  return (1 - t) ** 3 * v1 + 3 * (1 - t) ** 2 * t * v1 + 3 * (1 - t) * t ** 2 * v2 + t ** 3 * v2
}

/**
 * T2 (#924): a line passing through a skill (or a medal) that stands between its ends is routed along the gap between
 * rows next to its start, on the side of its end: it leaves along the direction, turns into the gap within the first
 * column, runs along it, and turns into its end within the last.
 */
function route(line: GlobalLine, points: readonly GlobalPoint[], direction: Direction,
  steps: { col: number; row: number }): GlobalLine {
  const a = uv(line.x1, line.y1, direction)
  const b = uv(line.x2, line.y2, direction)
  if (b.u - a.u <= steps.col * 1.05) return line
  const between = points.map((point) => uv(point.x, point.y, direction))
    .filter((point) => point.u > a.u + 1 && point.u < b.u - 1)
  const hit = between.some((point) => Math.abs(curveAt(a.u, a.v, b.u, b.v, point.u) - point.v) < CLEAR)
  if (!hit) return line
  const gap = steps.row / 2
  const candidates = b.v >= a.v ? [a.v + gap, a.v - gap, b.v - gap, b.v + gap] : [a.v - gap, a.v + gap, b.v + gap, b.v - gap]
  const clear = (lane: number) => !between.some((point) => Math.abs(point.v - lane) < CLEAR)
  return { ...line, via: candidates.find(clear) ?? candidates[0] }
}

/** The line as the boards draw it: a curve leaving and entering along the direction of the map. */
export function linePath(line: Pick<GlobalLine, 'x1' | 'y1' | 'x2' | 'y2' | 'via'>, direction: Direction,
  col = direction === 'across' ? ACROSS.col : DOWN.col): string {
  const { x1, y1, x2, y2, via } = line
  if (via !== undefined) {
    // Out along the direction, into the gap within the first column, along it, and into the end within the last.
    const turn = col * 0.8
    if (direction === 'across') {
      const a = x1 + turn
      const b = x2 - turn
      return `M${x1} ${y1}C${x1 + turn / 2} ${y1} ${a - turn / 2} ${via} ${a} ${via}L${b} ${via}`
        + `C${b + turn / 2} ${via} ${x2 - turn / 2} ${y2} ${x2} ${y2}`
    }
    const a = y1 + turn
    const b = y2 - turn
    return `M${x1} ${y1}C${x1} ${y1 + turn / 2} ${via} ${a - turn / 2} ${via} ${a}L${via} ${b}`
      + `C${via} ${b + turn / 2} ${x2} ${y2 - turn / 2} ${x2} ${y2}`
  }
  if (direction === 'across') {
    const mx = (x1 + x2) / 2
    return `M${x1} ${y1}C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`
  }
  const my = (y1 + y2) / 2
  return `M${x1} ${y1}C${x1} ${my} ${x2} ${my} ${x2} ${y2}`
}

/** Where a line's lock sits: near the skill it leads into, where lines no longer overlap. */
export function lockPoint(line: Pick<GlobalLine, 'x1' | 'y1' | 'x2' | 'y2'>, direction: Direction) {
  return direction === 'across' ? { x: line.x2 - LOCK_BACK, y: line.y2 } : { x: line.x2, y: line.y2 - LOCK_BACK }
}
