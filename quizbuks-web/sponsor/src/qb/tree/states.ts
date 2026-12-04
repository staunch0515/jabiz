import type { I18nText } from '../legal'

/**
 * A knowledge graph's node as a person sees it (F-S3, docs/quizbuks/plans/impl/F-S3.md §2): the server's
 * `tree.TreeNodeStates` and `tree.TreeRules.holds`, copied; both pass the cases of `tree-state-cases.json`
 * (`states.test.ts`, the backend's `TreeNodeStatesTest`). The facts come from `qb.app.tree`; whether the person can
 * start a publication bound to a node, from `qb.app.feed` with its `tree` parameter. Change the rule in both.
 */

/** A node's condition, as the server stores it (`TreeCondition.toMap`). */
export type Condition =
  | { op: 'ALL' | 'ANY'; items: Condition[] }
  | { op: 'AT_LEAST'; n: number; items: Condition[] }
  | { node: string; beforeAnswer?: boolean }
  | { passed: true; beforeAnswer?: boolean }
  /**
   * Q118a2-2: having an achievement (the map's medal). The format is the one `Q118-multiple-trees.md` §2.3 gives
   * (`TreeCondition.Achievement`); the pages show it already, the server reads it once Q118a2-2 is in.
   */
  | { achievement: string; beforeAnswer?: boolean }

export const STATES = ['LIT', 'LOCKED', 'CAN_ANSWER', 'WAITING', 'MISSING'] as const
export type NodeState = (typeof STATES)[number]

export interface Facts {
  /** Lit now (a lit record with no revocation). */
  lit: boolean
  /** The nodes to be lit before answering that are not (`<graph>/<node>`). */
  unmet: string[]
  /** The person can start a publication bound to the node now. */
  startable: boolean
  condition: Condition
  /** The nodes the condition names that are lit now, by node id. */
  litRefs: ReadonlySet<string> | string[]
  /** Q118a2-2: the achievements the condition names that the person has. */
  heldAchievements?: ReadonlySet<string> | string[]
}

/**
 * Whether the condition holds with these nodes lit and (or not) a pass on the node, and (Q118a2-2) these achievements
 * held.
 */
export function holds(condition: Condition, lit: ReadonlySet<string>, passed: boolean,
  achievements: ReadonlySet<string> = new Set()): boolean {
  if ('op' in condition) {
    const met = condition.items.filter((item) => holds(item, lit, passed, achievements)).length
    if (condition.op === 'ALL') return met === condition.items.length
    if (condition.op === 'ANY') return met >= 1
    return met >= (condition.op === 'AT_LEAST' ? condition.n : 0)
  }
  if ('node' in condition) return lit.has(condition.node)
  if ('achievement' in condition) return achievements.has(condition.achievement)
  return passed
}

/** The state the node shows, decided in this order. */
export function stateOf(facts: Facts): NodeState {
  if (facts.lit) return 'LIT'
  if (facts.unmet.length > 0) return 'LOCKED'
  const lit = facts.litRefs instanceof Set ? facts.litRefs : new Set(facts.litRefs)
  // A pass lights it only if everything else holds (a pass made but not yet evaluated counts the same).
  const held = facts.heldAchievements instanceof Set ? facts.heldAchievements : new Set(facts.heldAchievements ?? [])
  if (!holds(facts.condition, lit, true, held)) return 'MISSING'
  return facts.startable ? 'CAN_ANSWER' : 'WAITING'
}

/** A node the condition names, as the version in effect resolved it. */
export interface NodeRef {
  node: string
  tree: string | null
  name: I18nText | null
  lit: boolean
}

/** Q118a2-2: a node whose lighting grants an achievement the condition names. */
export interface GrantedBy {
  tree: string
  treeName: I18nText | null
  node: string
  nodeName: I18nText | null
  lit: boolean
}

/**
 * Q118a2-2: an achievement the condition names, as `qb.app.tree`'s column `achievements` gives it: its name, who
 * grants it (the issuer's company; null: the platform), whether the person has it, and the nodes that grant it.
 */
export interface AchievementRef {
  achievement: string
  name: I18nText | null
  issuer: string | null
  held: boolean
  heldAt: string | null
  beforeAnswer: boolean
  grantedBy: GrantedBy[]
}

function achievementRefs(value: unknown): AchievementRef[] {
  return json<Record<string, unknown>[]>(value, []).map((item) => ({
    achievement: String(item.achievement),
    name: json<I18nText | null>(item.name, null),
    issuer: item.issuerName == null ? null : String(item.issuerName),
    held: item.held === true,
    heldAt: item.heldAt == null ? null : String(item.heldAt),
    beforeAnswer: item.beforeAnswer === true,
    grantedBy: json<GrantedBy[]>(item.grantedBy, []),
  }))
}

/** Whether an `unmet` entry names an achievement (`a:<id>`, Q118a2-2) rather than a node (`<graph>/<node>`). */
export function isAchievementEntry(entry: string): boolean {
  return entry.startsWith('a:')
}

/** One node of a graph for the component: the facts, read from a row of `qb.app.tree`. */
export interface GraphNode {
  nodeId: string
  name: I18nText
  description: I18nText | null
  condition: Condition
  seq: number
  lit: boolean
  unmet: string[]
  refs: NodeRef[]
  /** Q118a2-2: the achievements the condition names (column `achievements`). */
  achievementRefs?: AchievementRef[]
  /** The `qb.tree.gate.*` parameters that name the node: the platform features lighting it opens. */
  gates: string[]
  /** Q122d: the achievement lighting the node grants (Q118a2), and its name. */
  achievementId?: string | null
  achievementName?: I18nText | null
  /** Q122d: when the person lit it (null: not lit). */
  litAt?: string | null
}

/** A graph and its nodes. */
export interface Graph {
  treeId: string
  ownerKind: 'PLATFORM' | 'SPONSOR'
  ownerId: string | null
  name: I18nText
  description: I18nText | null
  nodes: GraphNode[]
}

function json<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback
  if (typeof value !== 'string') return value as T
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

/** The graph from the rows of `qb.app.tree` (one per node); null for no rows (not a graph the person may see). */
export function graphOf(rows: Record<string, unknown>[]): Graph | null {
  const first = rows[0]
  if (!first) return null
  return {
    treeId: String(first.treeId),
    ownerKind: first.ownerKind === 'PLATFORM' ? 'PLATFORM' : 'SPONSOR',
    ownerId: first.ownerId == null ? null : String(first.ownerId),
    name: json<I18nText>(first.treeName, {}),
    description: json<I18nText | null>(first.treeDescription, null),
    nodes: rows.map((row) => ({
      nodeId: String(row.nodeId),
      name: json<I18nText>(row.name, {}),
      description: json<I18nText | null>(row.description, null),
      condition: json<Condition>(row.condition, { op: 'ALL', items: [] }),
      seq: Number(row.seq ?? 0),
      lit: row.lit === true,
      unmet: json<string[]>(row.unmet, []),
      refs: json<NodeRef[]>(row.refs, []),
      achievementRefs: achievementRefs(row.achievements),
      gates: typeof row.gates === 'string' && row.gates ? row.gates.split(',') : [],
      achievementId: row.achievementId == null ? null : String(row.achievementId),
      achievementName: json<I18nText | null>(row.achievementName, null),
      litAt: row.litAt == null ? null : String(row.litAt),
    })).sort((a, b) => a.seq - b.seq),
  }
}

/** Each node's state, given the nodes the person can start a publication of now. */
export function statesOf(graph: Graph, startable: ReadonlySet<string>): Map<string, NodeState> {
  return new Map(graph.nodes.map((node) => [node.nodeId, stateOf({
    lit: node.lit,
    unmet: node.unmet,
    startable: startable.has(node.nodeId),
    condition: node.condition,
    litRefs: new Set(node.refs.filter((ref) => ref.lit).map((ref) => ref.node)),
    heldAchievements: new Set((node.achievementRefs ?? []).filter((ref) => ref.held).map((ref) => ref.achievement)),
  })]))
}
