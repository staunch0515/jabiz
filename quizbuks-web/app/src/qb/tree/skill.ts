import { layout } from './layout'
import { holds, isAchievementEntry, type Condition, type Graph, type GraphNode, type NodeState } from './states'
import { prizeOf } from '../view/prize'

/*
 * Q122d: the Taker's skill map as the boards ⑱ ⑱c ⑱c2 ⑱c3 read it (docs/quizbuks/plans/impl/Q122d.md §2), pure: each
 * node's layer, what it needs first and where it leads, whether it lights by itself, its condition as a checklist,
 * the line of a list row, what lighting it does, and which node the centre view starts at. The words are the
 * components'; these say which and with what.
 */

/** A text to show: a key under `tree.skill` and its values. */
export interface Piece {
  key: string
  params?: Record<string, unknown>
}

/** One node with what the map's views need of it. */
export interface SkillNode {
  node: GraphNode
  state: NodeState
  /** The layer from 1 (a start is 1): "第 4 层". */
  layer: number
  /** The nodes of this map its condition names (what it needs first), in the condition's order. */
  before: string[]
  /** The nodes of this map whose condition names it (where it leads), in the map's order. */
  after: string[]
  /** It has no pass to make: it lights as soon as its condition holds ("自动点亮", the lightning). */
  auto: boolean
  /** It needs nothing first (no node, no achievement): "起点". */
  start: boolean
  /** How many conditions are still missing (the badge of "差条件"); 0 otherwise. */
  missing: number
}

export interface SkillMap {
  graph: Graph
  nodes: Map<string, SkillNode>
  /** The nodes by layer, then the author's order. */
  order: string[]
  /** How many layers: "共 6 层". */
  layers: number
}

/** The states the list groups by, in the board's order (⑱). */
export const GROUP_ORDER: readonly NodeState[] = ['CAN_ANSWER', 'MISSING', 'LOCKED', 'WAITING', 'LIT']

/** Whether a condition asks for a pass anywhere. */
export function asksPass(condition: Condition): boolean {
  if ('op' in condition) return condition.items.some(asksPass)
  return 'passed' in condition
}

function asksAchievement(condition: Condition): boolean {
  if ('op' in condition) return condition.items.some(asksAchievement)
  return 'achievement' in condition
}

export function skillMap(graph: Graph, states: ReadonlyMap<string, NodeState>): SkillMap {
  const placement = layout(graph.nodes, graph.treeId)
  const seq = new Map(graph.nodes.map((node, index) => [node.nodeId, index]))
  const after = new Map<string, string[]>(graph.nodes.map((node) => [node.nodeId, []]))
  for (const node of graph.nodes) {
    for (const parent of placement.parents.get(node.nodeId) ?? []) after.get(parent)?.push(node.nodeId)
  }
  const nodes = new Map<string, SkillNode>()
  for (const node of graph.nodes) {
    const before = placement.parents.get(node.nodeId) ?? []
    const state = states.get(node.nodeId) ?? 'LOCKED'
    const skill: SkillNode = {
      node,
      state,
      layer: (placement.placed.get(node.nodeId)?.layer ?? 0) + 1,
      before,
      after: after.get(node.nodeId) ?? [],
      auto: !asksPass(node.condition),
      start: before.length === 0 && !asksAchievement(node.condition),
      missing: 0,
    }
    nodes.set(node.nodeId, skill)
  }
  for (const skill of nodes.values()) {
    if (skill.state === 'MISSING') {
      skill.missing = conditionItems(skill, nodes).filter((item) => item.kind !== 'pass' && !item.met).length
    }
  }
  const order = [...nodes.values()].sort((a, b) => a.layer - b.layer
    || (seq.get(a.node.nodeId) ?? 0) - (seq.get(b.node.nodeId) ?? 0)).map((skill) => skill.node.nodeId)
  return { graph, nodes, order, layers: placement.layers.length }
}

// ---- the condition as a checklist ---------------------------------------------------------------------------------

/** A node named by a condition: in this map (`id`) or another's (resolved by the server, `name` only). */
export interface Named {
  id: string
  /** The node of this map, when it is one. */
  inMap: boolean
  name: GraphNode['name'] | null
  lit: boolean
}

export type ConditionItem =
  | { kind: 'node'; node: Named; beforeAnswer: boolean; met: boolean }
  | { kind: 'group'; op: 'ANY' | 'AT_LEAST'; n: number; nodes: Named[]; litCount: number; met: boolean }
  | { kind: 'achievement'; id: string; name: GraphNode['name'] | null; issuer: string | null; beforeAnswer: boolean
    met: boolean }
  | { kind: 'pass'; met: boolean }

function namedOf(id: string, owner: SkillNode, nodes: ReadonlyMap<string, SkillNode>): Named {
  const inMap = nodes.get(id)
  if (inMap && owner.before.includes(id)) return { id, inMap: true, name: inMap.node.name, lit: inMap.node.lit }
  const ref = owner.node.refs.find((candidate) => candidate.node === id)
  if (inMap) return { id, inMap: true, name: inMap.node.name, lit: inMap.node.lit }
  return { id, inMap: false, name: ref?.name ?? null, lit: ref?.lit ?? false }
}

/**
 * The node's condition item by item, as the centre view's "点亮条件" lists them: a group of all is opened into its
 * items; a group of any or at least N is one item with its nodes (a group inside it counts as one of them).
 */
export function conditionItems(skill: SkillNode, nodes: ReadonlyMap<string, SkillNode>): ConditionItem[] {
  const items: ConditionItem[] = []
  const lit = new Set<string>()
  for (const ref of skill.node.refs) if (ref.lit) lit.add(ref.node)
  for (const id of skill.before) if (nodes.get(id)?.node.lit) lit.add(id)
  const held = new Set(skill.node.achievements.filter((ref) => ref.held).map((ref) => ref.achievement))
  const visit = (condition: Condition) => {
    if ('op' in condition) {
      if (condition.op === 'ALL') {
        condition.items.forEach(visit)
        return
      }
      const named = condition.items.flatMap((item) => ('node' in item ? [namedOf(item.node, skill, nodes)] : []))
      const n = condition.op === 'AT_LEAST' ? condition.n : 1
      const litCount = condition.items.filter((item) => holds(item, lit, false, held)).length
      items.push({ kind: 'group', op: condition.op, n, nodes: named, litCount, met: litCount >= n })
      return
    }
    if ('node' in condition) {
      const node = namedOf(condition.node, skill, nodes)
      items.push({ kind: 'node', node, beforeAnswer: condition.beforeAnswer === true, met: node.lit })
    } else if ('achievement' in condition) {
      const ref = skill.node.achievements.find((candidate) => candidate.achievement === condition.achievement)
      items.push({ kind: 'achievement', id: condition.achievement, name: ref?.name ?? null, issuer: ref?.issuerName ?? null,
        beforeAnswer: condition.beforeAnswer === true, met: ref?.held ?? false })
    } else {
      items.push({ kind: 'pass', met: skill.node.lit })
    }
  }
  visit(skill.node.condition)
  return items
}

/** A group's label on the lines into the node, as the maps draw it: "至少2", "任一"; none for all. */
export function groupLabel(skill: SkillNode, parent: string): Piece | null {
  let found: Piece | null = null
  const visit = (condition: Condition, label: Piece | null) => {
    if (found) return
    if ('op' in condition) {
      const own = condition.op === 'ALL' ? label
        : condition.op === 'AT_LEAST' ? { key: 'edge.atLeast', params: { n: condition.n } } : { key: 'edge.any' }
      condition.items.forEach((item) => visit(item, own))
    } else if ('node' in condition && condition.node === parent) {
      found = label
    }
  }
  visit(skill.node.condition, null)
  return found
}

/** Whether `child` must have `parent` lit before answering (the lock on the line). */
export function locksOn(child: SkillNode, parent: string): boolean {
  const visit = (condition: Condition): boolean => ('op' in condition ? condition.items.some(visit)
    : 'node' in condition && condition.node === parent && condition.beforeAnswer === true)
  return visit(child.node.condition)
}

// ---- a row of the list --------------------------------------------------------------------------------------------

/** P25: the next issue of a series bound to a node, approved and not started yet (`qb.app.tree-upcoming`). */
export interface UpcomingIssue {
  series: string
  issueNo: number
}

/** The line under a row's name in the list (⑱), as pieces joined by " · " (or after the "还差 N 条：" piece). */
export function summary(skill: SkillNode, nodes: ReadonlyMap<string, SkillNode>, publication: string | null,
  upcoming: UpcomingIssue | null = null): Piece[] {
  const items = conditionItems(skill, nodes)
  switch (skill.state) {
    case 'CAN_ANSWER':
      return items.map((item) => metPiece(item, publication))
    case 'MISSING': {
      const missing = items.filter((item) => item.kind !== 'pass' && !item.met)
      return [{ key: 'row.missing', params: { count: missing.length } }, ...missing.map(missingPiece)]
    }
    case 'LOCKED':
      return [{ key: 'row.locked', params: { names: skill.node.unmet.map((ref) => nameOfRef(ref, skill, nodes)) } }]
    case 'WAITING':
      // P25 (⑱): waiting for the next issue of a series, approved and not started yet: 「等「一叶一山」第 4 期」.
      if (upcoming) {
        return [{ key: items.some((item) => item.kind !== 'pass') ? 'row.waitingMetIssue' : 'row.waitingIssue',
          params: { series: upcoming.series, n: upcoming.issueNo } }]
      }
      return [{ key: items.some((item) => item.kind !== 'pass') ? 'row.waitingMet' : 'row.waiting' }]
    case 'LIT':
      return skill.node.litAt ? [{ key: 'row.litOn', params: { at: skill.node.litAt } }] : []
  }
}

/**
 * v290 (⑱): the one sentence under a row's name in the list grouped by layer: what is left to light it. A skill that
 * can be challenged needs only the pass; one missing conditions says how many; a locked one says whom to light first.
 */
export function rowLine(skill: SkillNode, nodes: ReadonlyMap<string, SkillNode>,
  upcoming: UpcomingIssue | null = null): Piece | null {
  switch (skill.state) {
    case 'CAN_ANSWER':
      return { key: 'line.ready' }
    case 'MISSING':
      return { key: 'line.missing', params: { count: Math.max(1, skill.missing) } }
    case 'LOCKED':
      return { key: 'line.locked', params: { names: skill.node.unmet.map((ref) => nameOfRef(ref, skill, nodes)) } }
    case 'WAITING':
    case 'LIT':
      return summary(skill, nodes, null, upcoming)[0] ?? null
  }
}

/** v290 (⑱): the skill a row hangs from, said after its name ("水温与时间 · 冲泡"); none for a start. */
export function parentName(skill: SkillNode, nodes: ReadonlyMap<string, SkillNode>): GraphNode['name'] | null {
  const parent = skill.before[0]
  return parent ? nodes.get(parent)?.node.name ?? null : null
}

/** One layer of the list (⑱, v290): its skills not lit yet, those nearest to lighting first. */
export interface LayerGroup {
  layer: number
  skills: SkillNode[]
}

/** The skills not lit yet by layer, from the shallowest; in a layer by state (`GROUP_ORDER`), then the map's order. */
export function layerGroups(map: SkillMap): LayerGroup[] {
  const groups = new Map<number, SkillNode[]>()
  for (const id of map.order) {
    const skill = map.nodes.get(id)!
    if (skill.state === 'LIT') continue
    const layer = groups.get(skill.layer) ?? []
    layer.push(skill)
    groups.set(skill.layer, layer)
  }
  const rank = (skill: SkillNode) => GROUP_ORDER.indexOf(skill.state)
  return [...groups.entries()].sort(([a], [b]) => a - b)
    .map(([layer, skills]) => ({ layer, skills: skills.map((skill, index) => ({ skill, index }))
      .sort((a, b) => rank(a.skill) - rank(b.skill) || a.index - b.index).map(({ skill }) => skill) }))
}

/** How a row's opened conditions combine (⑱, v290): all of them, any one, or at least N; and how many there are. */
export function conditionHead(skill: SkillNode, items: readonly ConditionItem[]): Piece {
  const condition = skill.node.condition
  if (items.length === 1 && items[0].kind === 'group' && 'op' in condition && condition.op !== 'ALL') {
    const group = items[0]
    return group.op === 'ANY' ? { key: 'cond.any', params: { count: group.nodes.length } }
      : { key: 'cond.atLeast', params: { n: group.n, count: group.nodes.length } }
  }
  return { key: 'cond.all', params: { count: items.length } }
}

function metPiece(item: ConditionItem, publication: string | null): Piece {
  switch (item.kind) {
    case 'node':
      return { key: item.beforeAnswer ? 'row.beforeMet' : 'row.nodeMet', params: { name: item.node.name } }
    case 'group':
      return { key: item.op === 'ANY' ? 'row.anyMet' : 'row.atLeastMet', params: { n: item.n } }
    case 'achievement':
      return { key: 'row.achievementMet', params: { name: item.name } }
    case 'pass':
      return publication ? { key: 'row.passOne', params: { title: publication } } : { key: 'row.pass' }
  }
}

function missingPiece(item: ConditionItem): Piece {
  switch (item.kind) {
    case 'node':
      return { key: 'row.needNode', params: { name: item.node.name } }
    case 'group':
      return item.op === 'ANY' ? { key: 'row.needAny' }
        : { key: 'row.needAtLeast', params: { n: item.n, left: item.n - item.litCount } }
    case 'achievement':
      return item.issuer ? { key: 'row.needAchievementFrom', params: { name: item.name, issuer: item.issuer } }
        : { key: 'row.needAchievement', params: { name: item.name } }
    case 'pass':
      return { key: 'row.pass' }
  }
}

/**
 * The name of an `unmet` entry: an achievement (`a:<id>`) by the name the server gave; a node (`<graph>/<node>`) as the
 * map's node, else the reference the server resolved.
 */
function nameOfRef(ref: string, skill: SkillNode, nodes: ReadonlyMap<string, SkillNode>): GraphNode['name'] | null {
  if (isAchievementEntry(ref)) {
    return skill.node.achievements.find((candidate) => candidate.achievement === ref.slice(2))?.name ?? null
  }
  const id = ref.slice(ref.indexOf('/') + 1)
  return nodes.get(id)?.node.name ?? skill.node.refs.find((candidate) => candidate.node === id)?.name ?? null
}

/** The nodes a row's "答之前要先点亮" names, for the centre view's card (⑱c3): the map's own, in order. */
export function lockedBy(skill: SkillNode, nodes: ReadonlyMap<string, SkillNode>): SkillNode[] {
  return skill.node.unmet.filter((ref) => !isAchievementEntry(ref)).map((ref) => nodes.get(ref.slice(ref.indexOf('/') + 1)))
    .filter((node): node is SkillNode => node !== undefined)
}

// ---- what lighting it does ----------------------------------------------------------------------------------------

/** One line of "点亮以后" (⑱c ⑱c2 ⑱c3). */
export type AfterItem =
  | { kind: 'unlock'; node: SkillNode }
  | { kind: 'chain'; nodes: SkillNode[]; count: number }
  | { kind: 'achievement'; name: GraphNode['name'] }
  | { kind: 'closer'; name: GraphNode['name']; have: number; total: number }

/** The nodes of this map a lit set lights by themselves, in turn (the chain the server's lighting follows). */
export function chainFrom(center: string, map: SkillMap): SkillNode[] {
  const lit = new Set<string>([...map.nodes.values()].filter((skill) => skill.node.lit).map((skill) => skill.node.nodeId))
  lit.add(center)
  const chain: SkillNode[] = []
  // Only what the new light reaches: a node naming the centre or a node lit in the chain.
  const reached = new Set<string>([center])
  for (let changed = true; changed;) {
    changed = false
    for (const id of map.order) {
      const skill = map.nodes.get(id)!
      if (lit.has(id) || !skill.auto || !skill.before.some((parent) => reached.has(parent))
        || !holdsWith(skill, lit)) continue
      lit.add(id)
      reached.add(id)
      chain.push(skill)
      changed = true
    }
  }
  return chain
}

function holdsWith(skill: SkillNode, lit: ReadonlySet<string>): boolean {
  const all = new Set(lit)
  for (const ref of skill.node.refs) if (ref.lit) all.add(ref.node)
  const held = new Set(skill.node.achievements.filter((ref) => ref.held).map((ref) => ref.achievement))
  return holds(skill.node.condition, all, false, held)
}

/** What lighting the node does, in the boards' order: unlocks, the chain, achievements, and achievements nearer. */
export function afterLighting(center: string, map: SkillMap): AfterItem[] {
  const skill = map.nodes.get(center)
  if (!skill || skill.node.lit) return []
  const items: AfterItem[] = []
  for (const id of skill.after) {
    const child = map.nodes.get(id)!
    if (child.node.lit || !locksOn(child, center)) continue
    const rest = child.node.unmet.filter((ref) => ref.slice(ref.indexOf('/') + 1) !== center)
    if (rest.length === 0) items.push({ kind: 'unlock', node: child })
  }
  const chain = chainFrom(center, map)
  if (chain.length > 0) items.push({ kind: 'chain', nodes: chain, count: chain.length + 1 })
  for (const granted of [skill, ...chain]) {
    if (granted.node.achievementName) items.push({ kind: 'achievement', name: granted.node.achievementName })
  }
  const chained = new Set(chain.map((node) => node.node.nodeId))
  for (const id of skill.after) {
    const joint = map.nodes.get(id)!
    if (joint.node.lit || chained.has(id) || !joint.node.achievementName) continue
    const group = conditionItems(joint, map.nodes)
    const named = joint.before
    const have = named.filter((node) => map.nodes.get(node)?.node.lit).length
    const atLeast = group.find((item) => item.kind === 'group' && item.op === 'AT_LEAST')
    const total = atLeast && atLeast.kind === 'group' ? atLeast.n : named.length
    items.push({ kind: 'closer', name: joint.node.achievementName, have, total })
  }
  return items
}

// ---- where the centre view starts ---------------------------------------------------------------------------------

/**
 * The node at the centre: the one asked for, else the one last looked at (⑱c), else on a first look the first start
 * that can be challenged (⑱c2), else the first that can be challenged, else the first not lit, else the first.
 */
export function defaultCenter(map: SkillMap, asked: string | null, remembered: string | null): string | null {
  for (const id of [asked, remembered]) if (id && map.nodes.has(id)) return id
  const ordered = map.order.map((id) => map.nodes.get(id)!)
  return (ordered.find((skill) => skill.state === 'CAN_ANSWER' && skill.start)
    ?? ordered.find((skill) => skill.state === 'CAN_ANSWER')
    ?? ordered.find((skill) => skill.state !== 'LIT')
    ?? ordered[0])?.node.nodeId ?? null
}

/**
 * The role a node on the right says under its name (⑱c ⑱c2): the lock, lighting with the middle one (`chained`: the
 * chain lighting the middle one starts), or the group it counts in.
 */
export function leadsNote(child: SkillNode, center: string, chained: ReadonlySet<string>): Piece | null {
  if (!child.node.lit && locksOn(child, center)) return { key: 'center.needsCenter' }
  if (chained.has(child.node.nodeId)) return { key: 'center.followsAuto' }
  const label = groupLabel(child, center)
  if (label?.key === 'edge.atLeast') return { key: 'center.oneOfAtLeast', params: label.params }
  if (label?.key === 'edge.any') return { key: 'center.oneOfAny' }
  return null
}

// ---- what a quiz card pays ---------------------------------------------------------------------------------------

/** The reward fields of a quiz card that `rewardPiece` reads (a `FeedCard`'s). */
export interface CardReward {
  kind?: string
  rewardMethod: string
  redeemDescription?: string | null
  digitalDescription?: string | null
  maxReward: unknown
}

/**
 * What passing the card's quiz pays, as the centre view's card says it: a prize by its name and what it is worth
 * (⑱c2 "古树普洱试饮装 1 份（值 100 学分）"), else the most it pays (⑱c "最高 60 学分"); nothing for a quiz that pays
 * nothing, never "最高 0 学分". `amount` is the number; the page formats it.
 */
export function rewardPiece(card: CardReward): Piece | null {
  const amount = Number(card.maxReward ?? 0)
  const worth = Number.isFinite(amount) && amount > 0
  const prize = prizeOf(card)
  if (prize) return worth ? { key: 'reward.prizeWorth', params: { prize, amount } } : { key: 'reward.prize', params: { prize } }
  if (!worth) return null
  return { key: card.kind === 'SURVEY' ? 'reward.survey' : 'reward.upTo', params: { amount } }
}
