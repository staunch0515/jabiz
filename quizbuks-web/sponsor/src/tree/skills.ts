import { runQuery } from '@jabiz/client'
import type { I18nText } from '../qb/legal'
import { TREE } from '../qb/ids'
import type { MapKind } from '../qb/tree/api'
import type { Condition } from '../qb/tree/states'
import { achievementsOf, isGroup, outer, references, type Draft, type DraftNode } from './draft'
import { SKILLS } from './ids'
import type { ContentLanguage } from '../qb/api'
import {
  FALLBACK_LANGUAGE, originalOf, parseTranslations, translationsOf, type Translations,
} from './texts'

/*
 * The skill page's reads and the facts it derives (Q119j, board S13 of the Sponsor canvas, docs/quizbuks/plans/impl/
 * Q119j.md): the version in effect and the open one node by node (`qb.sponsor.tree`, with Q119j's `bound`), the
 * people who lit one node and lack an achievement (`qb.sponsor.tree-node-gap`), the caller's achievements
 * (`qb.sponsor.achievements`) and the limit of maps (`qb.sponsor.package-state`). Typed by hand, as `qb/tree/api.ts`.
 * Sponsor-only, so not in the shared `qb/`.
 */

type Row = Record<string, unknown>
const num = (value: unknown) => (value == null ? 0 : Number(value))
const str = (value: unknown) => (value == null ? null : String(value))

function json<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback
  if (typeof value !== 'string') return value as T
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

/** A publication bound to a node that has not ended (the green card on the right of the node). */
export interface BoundPublication {
  publicationId: string
  name: string
  status: string
}

/** One node of one version, as the skill page shows and edits it. */
export interface SkillNode {
  nodeId: string
  name: I18nText
  description: I18nText | null
  condition: Condition
  certificateNames: I18nText | null
  achievementId: string | null
  /** S13t: a node granting an achievement names its certificate itself (otherwise: the achievement's name). */
  certificateOwn: boolean
  /** People who lit it (the version in effect only; under the minimum group, null). */
  litCount: number | null
  runningBound: number
  bound: BoundPublication[]
  /** S13t: the node's texts in the other languages, with their originals' hashes (`tree/texts.ts`). */
  translations: Translations
}

export async function readSkillVersion(versionId: string): Promise<SkillNode[]> {
  const rows = (await runQuery<Row>(TREE.sponsorTree, { params: { versionId }, limit: 500 })).items
  return rows.map((row) => ({
    nodeId: String(row.nodeId),
    name: json<I18nText>(row.name, {}),
    description: json<I18nText | null>(row.description, null),
    condition: json<Condition>(row.condition, { op: 'ALL', items: [] }),
    certificateNames: json<I18nText | null>(row.certificateNames, null),
    achievementId: str(row.achievementId),
    certificateOwn: row.certificateOwn === true || row.certificateOwn === 'true',
    litCount: row.litCount == null ? null : num(row.litCount),
    runningBound: num(row.runningBound),
    bound: json<BoundPublication[]>(row.bound, []).map((p) => ({ publicationId: String(p.publicationId),
      name: String(p.name ?? ''), status: String(p.status) })),
    translations: parseTranslations(row.translations),
  }))
}

/** How many have lit `litNode` of the caller's own map and do not hold `achievementId`; null under the minimum group. */
export async function readNodeGap(treeId: string, litNode: string, achievementId: string): Promise<number | null> {
  const row = (await runQuery<Row>(SKILLS.nodeGap, { params: { treeId, litNode, achievementId }, limit: 1 })).items[0]
  return row?.missing == null ? null : num(row.missing)
}

/** Where an achievement of the caller's catalog is granted from (Q118d-2: `grantedBy` of `qb.sponsor.achievements`). */
export interface GrantedBy {
  tree: string
  treeName: I18nText
  node: string
  nodeName: I18nText
}

/** One achievement of the caller's catalog. */
export interface Achievement {
  achievementId: string
  name: I18nText
  description: I18nText | null
  status: 'ACTIVE' | 'RETIRED' | string
  revision: number
  /** People holding it now; null when the catalog does not give it. */
  holders: number | null
  grantedBy: GrantedBy[]
  usedBy: GrantedBy[]
  recordRule: Record<string, unknown> | null
  ruleRevision: number
  reaward: Record<string, unknown> | null
  /** S13bt: the name and description in the other languages, with their originals' hashes (`tree/texts.ts`). */
  translations: Translations
}

export async function readAchievements(): Promise<Achievement[]> {
  return (await runQuery<Row>(SKILLS.achievements, { params: {}, limit: 1000 })).items.map((row) => ({
    achievementId: String(row.achievementId),
    name: json<I18nText>(row.name, {}),
    description: json<I18nText | null>(row.description, null),
    status: String(row.status),
    revision: num(row.revision),
    holders: row.holders == null ? null : num(row.holders),
    grantedBy: json<GrantedBy[]>(row.grantedBy, []),
    usedBy: json<GrantedBy[]>(row.usedBy, []),
    recordRule: json<Record<string, unknown> | null>(row.recordRule, null),
    ruleRevision: num(row.ruleRevision),
    reaward: json<Record<string, unknown> | null>(row.reaward, null),
    translations: parseTranslations(row.translations),
  }))
}

/** The most maps a Sponsor may have (`qb.tree.sponsor.max-trees`, as the package's state reads it). */
export async function readMaxMaps(): Promise<number | null> {
  const row = (await runQuery<Row>(SKILLS.packageState, { limit: 1 })).items[0]
  return row?.maxTrees == null ? null : num(row.maxTrees)
}

export const SKILLS_QUERY = ['qb', 'skills'] as const
export const ACHIEVEMENTS_QUERY = [...SKILLS_QUERY, 'achievements'] as const
export const MAX_MAPS_QUERY = [...SKILLS_QUERY, 'max-maps'] as const

/** The editor's draft from the version read (the open one, else the one in effect). */
export function draftOf(treeId: string, revision: number, name: I18nText, description: I18nText | null,
  nodes: readonly SkillNode[], kind?: MapKind, base?: ContentLanguage, translations?: Translations): Draft {
  const of = base ?? FALLBACK_LANGUAGE
  return { treeId, revision, name, description, ...(kind ? { kind } : {}), ...(base ? { base } : {}),
    translations: translationsOf(of, translations ?? {}, { name, description }), pending: [],
    nodes: nodes.map((node): DraftNode => {
      // S13t: a node granting an achievement edits the certificate's name of its own (none: the achievement's); any
      // other node sends back what it read, its certificate unchanged (who gets one does not change).
      const own = ownCertificate(of, node)
      return { nodeId: node.nodeId, key: node.nodeId, name: node.name, description: node.description,
        condition: node.condition, runningBound: node.runningBound,
        certificateNames: node.achievementId ? own : node.certificateNames,
        achievementId: node.achievementId,
        translations: translationsOf(of, node.translations, { name: node.name, description: node.description,
          ...(own ? { certificate: own } : {}) }) }
    }) }
}

/**
 * A node's certificate name of its own (S13t 「证书上的名称」): only a node granting an achievement has one, and only when
 * the Sponsor wrote it (otherwise its certificate has the achievement's name); else null.
 */
export function ownCertificate(base: ContentLanguage,
  node: Pick<SkillNode, 'certificateNames' | 'achievementId' | 'certificateOwn'>): I18nText | null {
  if (!node.achievementId || !node.certificateOwn || !node.certificateNames) return null
  return originalOf(base, node.certificateNames) === '' ? null : node.certificateNames
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/**
 * The nodes the draft changed against the version in effect (S13's 「第 3 版草稿改了「高级茶客」」): added or changed in
 * name, description, condition or achievement, in the draft's order, then the removed ones.
 */
export function changedNodes(draft: Draft, effect: readonly SkillNode[]): { key: string; name: I18nText }[] {
  const before = new Map(effect.map((node) => [node.nodeId, node]))
  const changed = draft.nodes.filter((node) => {
    const was = node.nodeId ? before.get(node.nodeId) : undefined
    return !was || !same(was.name, node.name) || !same(was.description, node.description)
      || !same(was.condition, node.condition) || (was.achievementId ?? null) !== (node.achievementId ?? null)
  }).map((node) => ({ key: node.key, name: node.name }))
  const kept = new Set(draft.nodes.map((node) => node.nodeId))
  return [...changed, ...effect.filter((node) => !kept.has(node.nodeId)).map((node) => ({ key: node.nodeId,
    name: node.name }))]
}

/**
 * Whether one item of a node's condition is new in the draft (the dashed line: 「虚线：这条条件在草稿里改过」): the node
 * is new, or its condition in effect does not name the node or the achievement.
 */
export function itemChanged(node: DraftNode, effect: readonly SkillNode[], item: { node?: string; achievement?: string }):
  boolean {
  const was = node.nodeId ? effect.find((n) => n.nodeId === node.nodeId) : undefined
  if (!was) return true
  if (item.node) return !references(was.condition).includes(item.node)
  if (item.achievement) return !achievementsOf(was.condition).includes(item.achievement)
  return false
}

/**
 * The one node and the achievement the gap line counts (S13's 「59 位中级茶客还差成就「茶园半熟人」」): only when the
 * condition is "all" with exactly one node of this map and at least one achievement; the achievement asked for is the
 * condition's first.
 */
export function gapOf(condition: Condition): { node: string; achievement: string } | null {
  const group = outer(condition)
  if (group.op !== 'ALL') return null
  const nodes = group.items.filter((item) => !isGroup(item) && 'node' in item)
  const achievement = group.items.find((item) => !isGroup(item) && 'achievement' in item)
  if (nodes.length !== 1 || !achievement || isGroup(achievement) || !('achievement' in achievement)) return null
  const only = nodes[0]
  return !isGroup(only) && 'node' in only ? { node: only.node, achievement: achievement.achievement } : null
}
