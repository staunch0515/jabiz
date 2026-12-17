import { runProcess, runQuery } from '@jabiz/client'
import { publicQuery, type I18nText } from '../legal'
import { i18nTextOf, PLATFORM_ORIGINAL } from '../text'
import { PLAY, TREE } from '../ids'
import { feedCard, type FeedCard } from '../play'
import { graphOf, type Graph } from './states'
import type { Startable, UnlitCount } from './KnowledgeMap'
import type { UpcomingIssue } from './skill'

/*
 * The knowledge graphs' reads (F-S3, docs/quizbuks/plans/impl/F-S3.md §2, §4), typed by hand after the templates
 * `qb.app.trees`, `qb.app.tree`, `qb.app.feed` (its `tree` parameter), `qb.public.sponsor-page-tree` and the Sponsor's
 * `qb.sponsor.trees` / `tree-versions` / `tree`. The server decides who sees what; the pages only show it.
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

/** A graph of "my maps" (`qb.app.trees`). */
export interface MapSummary {
  treeId: string
  ownerKind: 'PLATFORM' | 'SPONSOR'
  /** The Sponsor's company (an approved onboarding's); null for the platform's. */
  sponsorCompany: string | null
  /** Q122d: the Sponsor's avatar (a file) and their published page's handle; null for the platform's. */
  sponsorAvatar: string | null
  sponsorHandle: string | null
  name: I18nText
  description: I18nText | null
  nodes: number
  litNodes: number
  /** T1 (⑮): the graph's kind in effect (`TIERS` for a Sponsor's tiers), and the node the caller lit last there. */
  kind: string | null
  lastLitName: I18nText | null
  lastLitAt: string | null
}

function summaryOf(row: Row): MapSummary {
  return {
    treeId: String(row.treeId),
    ownerKind: row.ownerKind === 'PLATFORM' ? 'PLATFORM' : 'SPONSOR',
    sponsorCompany: str(row.sponsorCompany),
    sponsorAvatar: str(row.sponsorAvatar),
    sponsorHandle: str(row.sponsorHandle),
    // The three languages, package 3: the reader's text (one for every language), as qb.app.trees gives it.
    name: i18nTextOf(row.name) ?? {},
    description: i18nTextOf(row.description),
    nodes: num(row.nodes),
    litNodes: num(row.litNodes),
    kind: str(row.kind),
    lastLitName: i18nTextOf(row.lastLitName),
    lastLitAt: str(row.lastLitAt),
  }
}

/** The caller's maps: the platform's and the Sponsors' they answered or lit something in; the platform's first. */
export async function readMyMaps(): Promise<MapSummary[]> {
  return (await runQuery<Row>(TREE.myTrees, { params: {}, limit: 100 })).items.map(summaryOf)
}

/**
 * Q122d: one map Takers light, in effect, by its id, whether or not the caller has touched it (the skills page opened
 * at a map from a link); null when there is none the caller may see.
 */
export async function readMapSummary(treeId: string): Promise<MapSummary | null> {
  const [row] = (await runQuery<Row>(TREE.myTrees, { params: { treeId }, limit: 1 })).items
  return row ? summaryOf(row) : null
}

/** The maps in effect of the Sponsor whose published page has the handle (for the signed-in caller). */
export async function readPageMaps(handle: string): Promise<MapSummary[]> {
  return (await runQuery<Row>(TREE.myTrees, { params: { handle: handle.toLowerCase() }, limit: 10 })).items
    .map(summaryOf)
}

/** One map as the caller sees it; null when it is not one they may see. */
export async function readMap(treeId: string): Promise<Graph | null> {
  return graphOf((await runQuery<Row>(TREE.tree, { params: { treeId }, limit: 500 })).items)
}

/** What the map's startable quizzes are read with: the feed's own rules, its languages included (T3). */
export interface StartableRequest {
  treeId: string
  at: string
  country: string | null
  mainlandChina?: boolean
  /** The languages whose quizzes the taker sees (`shownLanguages`), as the feed: a map does not offer what home hides. */
  languages?: readonly string[]
}

function startableParams(request: StartableRequest): Record<string, unknown> {
  return { at: request.at, country: request.country, tree: request.treeId, mainlandChina: request.mainlandChina ?? false,
    languages: request.languages && request.languages.length > 0 ? request.languages.join(',') : null }
}

/** The publications bound to the map's nodes the caller can start now, by node (`qb.app.feed` with `tree`). */
export async function readStartable(request: StartableRequest): Promise<Map<string, Startable[]>> {
  const rows = (await runQuery<Row>(PLAY.feed, { params: startableParams(request), limit: 200 })).items
  const byNode = new Map<string, Startable[]>()
  for (const row of rows) {
    const node = str(row.treeNodeId)
    if (!node) continue
    byNode.set(node, [...(byNode.get(node) ?? []), { publicationId: String(row.publicationId), name: String(row.name) }])
  }
  return byNode
}

/** Q122d: the same as {@link readStartable}, each quiz as the feed's card (its end, reward and cover). */
export async function readStartableCards(request: StartableRequest): Promise<Map<string, FeedCard[]>> {
  const rows = (await runQuery<Row>(PLAY.feed, { params: startableParams(request), limit: 200 })).items
  const byNode = new Map<string, FeedCard[]>()
  for (const row of rows) {
    const node = str(row.treeNodeId)
    if (!node) continue
    byNode.set(node, [...(byNode.get(node) ?? []), feedCard(row)])
  }
  return byNode
}

/**
 * P25 (⑱): the next issue of a series bound to each node, approved and not started yet (`qb.app.tree-upcoming`): a
 * waiting node says 「等「一叶一山」第 4 期」.
 */
export async function readUpcoming(treeId: string): Promise<Map<string, UpcomingIssue>> {
  const rows = (await runQuery<Row>(TREE.upcoming, { params: { treeId }, limit: 500 })).items
  const out = new Map<string, UpcomingIssue>()
  for (const row of rows) {
    const node = str(row.nodeId)
    const series = str(row.series)
    if (node && series && row.issueNo != null) out.set(node, { series, issueNo: num(row.issueNo) })
  }
  return out
}

/** Q122d: how many people have lit each node of the map (`qb.app.tree-lit-counts`; none under the minimum group). */
export async function readLitCounts(treeId: string): Promise<Map<string, number>> {
  const rows = (await runQuery<Row>(TREE.litCounts, { params: { treeId }, limit: 500 })).items
  return new Map(rows.map((row) => [String(row.nodeId), num(row.litCount)]))
}

/**
 * The maps of a published Sponsor's page as anybody reads them (no lighting), each on its own (Q118: a Sponsor has up
 * to ten), in the order the rows first name them; none when there is none.
 */
export async function readPublicPageMaps(handle: string): Promise<Graph[]> {
  const byTree = new Map<string, Row[]>()
  for (const row of await publicQuery<Row>(TREE.publicPageTree, { handle: handle.toLowerCase() }, 500)) {
    const treeId = String(row.treeId)
    byTree.set(treeId, [...(byTree.get(treeId) ?? []), row])
  }
  return [...byTree.values()].map(graphOf).filter((graph): graph is Graph => graph !== null)
}

// ---- the Sponsor's own (qb.sponsor.trees / tree-versions / tree) -------------------------------------------------

export type VersionStatus = 'DRAFT' | 'REVIEW' | 'ACTIVE' | 'SUPERSEDED' | 'REJECTED'

/** S13c: a map's kind (`TreeRules.KINDS`): 知识树 (what the Taker learned) or 层级树 (their level with the Sponsor). */
export type MapKind = 'KNOWLEDGE' | 'TIERS'

/** One of the Sponsor's graphs: the version in effect and the open one (a draft, in review or sent back). */
export interface SponsorMap {
  treeId: string
  status: 'ACTIVE' | 'RETIRED' | string
  name: I18nText
  description: I18nText | null
  currentVersionId: string | null
  currentVersionNo: number | null
  openVersionId: string | null
  openVersionNo: number | null
  openStatus: VersionStatus | null
  /** S13c: the open version's kind, else the one in effect's. */
  kind: MapKind
  rejectReason: string | null
  submittedAt: string | null
  editedAt: string | null
  nodes: number
  runningBound: number
  /** The graph's revision (`baseRevision` of the editor's saves). */
  revision: number
  /**
   * S13t: the map's name and description in the other languages, with the hashes of the originals they were made from
   * (`{language: {field: {text, hash}}}`, the open version's, else the one in effect's); null when there are none.
   */
  translations: string | null
}

export async function readSponsorMaps(): Promise<SponsorMap[]> {
  return (await runQuery<Row>(TREE.sponsorTrees, { params: {}, limit: 50 })).items.map((row) => ({
    treeId: String(row.treeId),
    status: String(row.status),
    name: json<I18nText>(row.name, {}),
    description: json<I18nText | null>(row.description, null),
    currentVersionId: str(row.currentVersionId),
    currentVersionNo: row.currentVersionNo == null ? null : num(row.currentVersionNo),
    openVersionId: str(row.openVersionId),
    openVersionNo: row.openVersionNo == null ? null : num(row.openVersionNo),
    openStatus: (str(row.openStatus) as VersionStatus | null),
    kind: str(row.kind) === 'TIERS' ? 'TIERS' : 'KNOWLEDGE',
    rejectReason: str(row.rejectReason),
    submittedAt: str(row.submittedAt),
    editedAt: str(row.editedAt),
    nodes: num(row.nodes),
    runningBound: num(row.runningBound),
    revision: num(row.revision),
    translations: str(row.translations),
  }))
}

/** A version's nodes as the Sponsor reads them, with the lit counts (null under the minimum group). */
export interface SponsorVersion {
  graph: Graph
  litCounts: Map<string, number | null>
  /** F-S3f: the daily count of those who answered and have not lit, for the nodes counted (null: under the minimum). */
  unlitCounts: Map<string, UnlitCount>
  runningBound: Map<string, number>
  /** F-S5b: each node's certificate names as the version has them (null: none); the editor sends them back as read. */
  certificateNames: Map<string, I18nText | null>
  /** Q118a2: the achievement each node grants (null: none); the editor sends it back as read. */
  achievementIds: Map<string, string | null>
}

export async function readSponsorVersion(map: Pick<SponsorMap, 'treeId' | 'name' | 'description'>,
  versionId: string): Promise<SponsorVersion | null> {
  const rows = (await runQuery<Row>(TREE.sponsorTree, { params: { versionId }, limit: 500 })).items
  const graph = graphOf(rows.map((row) => ({ ...row, treeId: map.treeId, ownerKind: 'SPONSOR',
    treeName: JSON.stringify(map.name), treeDescription: map.description ? JSON.stringify(map.description) : null })))
  if (!graph) return null
  return {
    graph,
    litCounts: new Map(rows.map((row) => [String(row.nodeId), row.litCount == null ? null : num(row.litCount)])),
    unlitCounts: new Map(rows.filter((row) => row.countedOn != null).map((row) => [String(row.nodeId),
      { count: row.answeredUnlit == null ? null : num(row.answeredUnlit), countedOn: String(row.countedOn) }])),
    runningBound: new Map(rows.map((row) => [String(row.nodeId), num(row.runningBound)])),
    certificateNames: new Map(rows.map((row) => [String(row.nodeId), json<I18nText | null>(row.certificateNames, null)])),
    achievementIds: new Map(rows.map((row) => [String(row.nodeId), str(row.achievementId)])),
  }
}

/** A node the publication wizard may bind a publication to (`qb.sponsor.tree-bindable-nodes`). */
export interface BindableNode {
  treeId: string
  /** Whose graph: the platform's, the caller's own, or an operator's copy (written as the platform's, in zh). */
  ownerKind: 'PLATFORM' | 'SPONSOR' | 'OPERATOR'
  /** Who lights it (F-S4c): a node of an operator's copy Sponsors light makes the publication a challenge. */
  subjectKind: 'TAKER' | 'SPONSOR'
  treeName: I18nText
  nodeId: string
  name: I18nText
}

/**
 * The language a bindable node's names were written in (the three languages, 2026-12-16): the caller's own graph in
 * their language (`own`), the platform's and an operator's copy in the platform's (`PLATFORM_ORIGINAL`).
 */
export const bindableOriginal = (node: Pick<BindableNode, 'ownerKind'>, own: string | null | undefined) =>
  node.ownerKind === 'SPONSOR' ? own ?? null : PLATFORM_ORIGINAL

/**
 * The nodes the caller may bind a publication to, as `publishing.PublicationNodes` allows: their own graph's in effect
 * asking for a pass, and, for an operator's direct Sponsor, the platform's graphs Takers light.
 */
export async function readBindableNodes(): Promise<BindableNode[]> {
  return (await runQuery<Row>(TREE.sponsorBindable, { params: {}, limit: 500 })).items.map((row) => ({
    treeId: String(row.treeId),
    ownerKind: row.ownerKind === 'PLATFORM' || row.ownerKind === 'OPERATOR' ? row.ownerKind : 'SPONSOR',
    subjectKind: row.subjectKind === 'SPONSOR' ? 'SPONSOR' : 'TAKER',
    treeName: json<I18nText>(row.treeName, {}),
    nodeId: String(row.nodeId),
    name: json<I18nText>(row.name, {}),
  }))
}

/** A node of a platform graph Takers light that a Sponsor's map may name (`qb.sponsor.tree-referenceable-nodes`). */
export interface ReferenceableNode {
  treeId: string
  treeName: I18nText
  nodeId: string
  name: I18nText
}

/** The nodes of other graphs the Sponsor's map editor offers, the same the draft's rules accept (F-S3e). */
export async function readReferenceableNodes(): Promise<ReferenceableNode[]> {
  return (await runQuery<Row>(TREE.sponsorReferenceable, { params: {}, limit: 1000 })).items.map((row) => ({
    treeId: String(row.treeId),
    treeName: json<I18nText>(row.treeName, {}),
    nodeId: String(row.nodeId),
    name: json<I18nText>(row.name, {}),
  }))
}

/** An achievement a condition of the Sponsor's graph may name (`qb.sponsor.condition-achievements`, Q118a2-2). */
export interface ConditionAchievement {
  achievementId: string
  name: I18nText
  /** The official Sponsor's (`qb.achievement.official-owner`), not the caller's own. */
  official: boolean
}

/** The achievements in use the editor names (the caller's own and the official Sponsor's); none for another's graph. */
export async function readConditionAchievements(treeId: string): Promise<ConditionAchievement[]> {
  return (await runQuery<Row>(TREE.sponsorConditionAchievements, { params: { treeId }, limit: 1000 })).items
    .map((row) => ({
      achievementId: String(row.achievementId),
      name: json<I18nText>(row.name, {}),
      official: row.official === true,
    }))
}

/** A version of the Sponsor's graph (`qb.sponsor.tree-versions`), newest first. */
export interface SponsorVersionRow {
  versionId: string
  versionNo: number
  status: VersionStatus
  name: I18nText
  submittedAt: string | null
  decidedAt: string | null
  rejectReason: string | null
  editedAt: string | null
}

export async function readSponsorVersions(treeId: string): Promise<SponsorVersionRow[]> {
  return (await runQuery<Row>(TREE.sponsorVersions, { params: { treeId }, limit: 100 })).items.map((row) => ({
    versionId: String(row.versionId),
    versionNo: num(row.versionNo),
    status: String(row.status) as VersionStatus,
    name: json<I18nText>(row.name, {}),
    submittedAt: str(row.submittedAt),
    decidedAt: str(row.decidedAt),
    rejectReason: str(row.rejectReason),
    editedAt: str(row.editedAt),
  }))
}

/** A problem the server finds in a draft (`TreeProcesses.ProblemView`), on a node or (null) the graph. */
export interface TreeProblem {
  nodeId: string | null
  code: string
  params: Record<string, unknown>
}

/** The output of the editor's processes (`TreeProcesses.TreeOutput`). */
export interface TreeOutput {
  treeId: string
  versionId: string
  versionNo: number
  status: VersionStatus
  revision: number
  /** New nodes' ids by the save's keys. */
  nodeIds: Record<string, string> | null
  problems: TreeProblem[] | null
  approval: string | null
  approvalRequestId: string | null
}

export function createSponsorMap(name: I18nText, kind: MapKind = 'KNOWLEDGE'): Promise<TreeOutput> {
  return runProcess<TreeOutput>(TREE.create, { ownerKind: 'SPONSOR', name, kind })
}

export function saveMapDraft(input: Record<string, unknown>): Promise<TreeOutput> {
  return runProcess<TreeOutput>(TREE.save, input)
}

export function submitMap(treeId: string, baseRevision: number | null): Promise<TreeOutput> {
  return runProcess<TreeOutput>(TREE.submit, { treeId, baseRevision })
}

export function withdrawMap(treeId: string, baseRevision: number | null): Promise<TreeOutput> {
  return runProcess<TreeOutput>(TREE.withdraw, { treeId, baseRevision })
}

