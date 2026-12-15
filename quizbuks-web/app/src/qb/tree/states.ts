import type { I18nText } from '../legal'
import { i18nTextOf } from '../text'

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
  | { achievement: string; beforeAnswer?: boolean }
  | { passed: true; beforeAnswer?: boolean }

export const STATES = ['LIT', 'LOCKED', 'CAN_ANSWER', 'WAITING', 'MISSING'] as const
export type NodeState = (typeof STATES)[number]

export interface Facts {
  /** Lit now (a lit record with no revocation). */
  lit: boolean
  /** The nodes to be lit (`<graph>/<node>`) and achievements to be held (`a:<id>`) before answering that are not. */
  unmet: string[]
  /** The person can start a publication bound to the node now. */
  startable: boolean
  condition: Condition
  /** The nodes the condition names that are lit now, by node id. */
  litRefs: ReadonlySet<string> | string[]
  /** The achievements the condition names that the person holds now (Q118a2-2; absent = none). */
  heldAchievements?: ReadonlySet<string> | string[]
}

const NONE: ReadonlySet<string> = new Set()

/** Whether the condition holds with these nodes lit, these achievements held and (or not) a pass on the node. */
export function holds(condition: Condition, lit: ReadonlySet<string>, passed: boolean,
  held: ReadonlySet<string> = NONE): boolean {
  if ('op' in condition) {
    const met = condition.items.filter((item) => holds(item, lit, passed, held)).length
    if (condition.op === 'ALL') return met === condition.items.length
    if (condition.op === 'ANY') return met >= 1
    return met >= (condition.op === 'AT_LEAST' ? condition.n : 0)
  }
  if ('node' in condition) return lit.has(condition.node)
  if ('achievement' in condition) return held.has(condition.achievement)
  return passed
}

/** The state the node shows, decided in this order. */
export function stateOf(facts: Facts): NodeState {
  if (facts.lit) return 'LIT'
  if (facts.unmet.length > 0) return 'LOCKED'
  const lit = facts.litRefs instanceof Set ? facts.litRefs : new Set(facts.litRefs)
  const held = facts.heldAchievements instanceof Set ? facts.heldAchievements : new Set(facts.heldAchievements ?? [])
  // A pass lights it only if everything else holds (a pass made but not yet evaluated counts the same).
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

/** A node, in any graph the person may see, that grants an achievement. */
export interface AchievementSource {
  tree: string
  treeName: I18nText | null
  node: string
  nodeName: I18nText | null
  lit: boolean
}

/** An achievement the condition names (Q118a2-2), with whether the person holds it and where it can be got. */
export interface AchievementRef {
  achievement: string
  name: I18nText | null
  issuerId: string | null
  issuerName: string | null
  held: boolean
  heldAt: string | null
  beforeAnswer: boolean
  grantedBy: AchievementSource[]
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
  /** The achievements the condition names (Q118a2-2). */
  achievements: AchievementRef[]
  /** The `qb.tree.gate.*` parameters that name the node: the platform features lighting it opens. */
  gates: string[]
  /** Q122d: the achievement lighting the node grants (Q118a2), and its name. */
  achievementId?: string | null
  achievementName?: I18nText | null
  /** Q122d: when the person lit it (null: not lit). */
  litAt?: string | null
}

/** How the person's page lays out a graph (Q118 §2.2): a knowledge graph, or a Sponsor's tier graph. */
export type GraphKind = 'KNOWLEDGE' | 'TIERS'

/** A graph and its nodes. */
export interface Graph {
  treeId: string
  kind: GraphKind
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

/**
 * A name as a row gives it: the reader's text (`qb.app.tree` since the three languages, package 3), or the names by
 * language as JSON (the Sponsor's own templates); the same in every language when it is one text.
 */
const nameOf = (value: unknown): I18nText | null => i18nTextOf(value)

/** A name inside the JSON of `refs` / `achievements`: a text (package 3) is one for every language; else as given. */
const inner = (value: unknown): I18nText | null =>
  (typeof value === 'string' ? i18nTextOf(value) : value as I18nText | null)

const refOf = (ref: NodeRef): NodeRef => ({ ...ref, name: inner(ref.name) })

const achievementOf = (achievement: AchievementRef): AchievementRef => ({ ...achievement,
  name: inner(achievement.name),
  ...(Array.isArray(achievement.grantedBy) ? { grantedBy: achievement.grantedBy.map((source) => ({ ...source,
    treeName: inner(source.treeName), nodeName: inner(source.nodeName) })) } : {}) })

/** The graph from the rows of `qb.app.tree` (one per node); null for no rows (not a graph the person may see). */
export function graphOf(rows: Record<string, unknown>[]): Graph | null {
  const first = rows[0]
  if (!first) return null
  return {
    treeId: String(first.treeId),
    kind: first.kind === 'TIERS' ? 'TIERS' : 'KNOWLEDGE',
    ownerKind: first.ownerKind === 'PLATFORM' ? 'PLATFORM' : 'SPONSOR',
    ownerId: first.ownerId == null ? null : String(first.ownerId),
    name: nameOf(first.treeName) ?? {},
    description: nameOf(first.treeDescription),
    nodes: rows.map((row) => ({
      nodeId: String(row.nodeId),
      name: nameOf(row.name) ?? {},
      description: nameOf(row.description),
      condition: json<Condition>(row.condition, { op: 'ALL', items: [] }),
      seq: Number(row.seq ?? 0),
      lit: row.lit === true,
      unmet: json<string[]>(row.unmet, []),
      refs: json<NodeRef[]>(row.refs, []).map(refOf),
      achievements: json<AchievementRef[]>(row.achievements, []).map(achievementOf),
      gates: typeof row.gates === 'string' && row.gates ? row.gates.split(',') : [],
      achievementId: row.achievementId == null ? null : String(row.achievementId),
      achievementName: nameOf(row.achievementName),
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
    heldAchievements: new Set(node.achievements.filter((a) => a.held).map((a) => a.achievement)),
  })]))
}
