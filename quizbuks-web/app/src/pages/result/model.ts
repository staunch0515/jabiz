import { reviewOutcome } from '../../qb/answer/QuestionReview'
import type { QuestionResult, QuestionView } from '../../qb/play'
import { holds, type Graph, type GraphNode } from '../../qb/tree/states'

/**
 * The result page's own reckoning (Q121c, docs/quizbuks/plans/impl/Q121c.md §1, §2a): pure, so that the boards' data
 * can be checked without a page.
 */

/** How many questions were answered right, as the review counts them (`reviewOutcome`). */
export function correctCount(results: readonly QuestionResult[], questions: readonly QuestionView[]): number {
  const byNo = new Map(questions.map((q) => [q.no, q]))
  return results.filter((r) => reviewOutcome(r, byNo.get(r.no)).kind === 'right').length
}

/**
 * Q126: the right answers the page states: counted from the result when the server gave one, else the server's own
 * count (a fail that may be retaken carries no answers, only the count); null when neither is known.
 */
export function shownCorrectCount(results: readonly QuestionResult[], questions: readonly QuestionView[],
  serverCount: number | null | undefined): number | null {
  if (results.length > 0 && questions.length > 0) return correctCount(results, questions)
  return serverCount ?? null
}

/** Q126 (board ㉕+f): the points still short of the pass mark ("差 10 分合格"); null when there is none to state. */
export function pointsShort(score: number, passScore: number | null): number | null {
  return passScore !== null && passScore > score ? passScore - score : null
}

/** The seconds from the start to the submission; null when either is unknown or they are out of order. */
export function durationSec(startedAt: string | null | undefined, submittedAt: string | null | undefined): number | null {
  if (!startedAt || !submittedAt) return null
  const ms = Date.parse(submittedAt) - Date.parse(startedAt)
  return Number.isFinite(ms) && ms >= 0 ? Math.round(ms / 1000) : null
}

/**
 * The days left until `until`, by the calendar (board ③: 12月2日 to 12月31日 is 29); the last day counts as one. Null
 * once it has passed.
 */
export function daysLeft(until: string | null | undefined, now: Date): number | null {
  if (!until) return null
  const end = new Date(until)
  if (Number.isNaN(end.getTime()) || end.getTime() <= now.getTime()) return null
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return Math.max(1, Math.round((day(end) - day(now)) / 86_400_000))
}

/** A date as "12月2日", optionally with the minute ("12月2日 14:05"), in the language shown. */
export function monthDay(value: string | null | undefined, language: string, withTime = false): string {
  const time = new Date(String(value))
  if (!value || Number.isNaN(time.getTime())) return ''
  return new Intl.DateTimeFormat(language, withTime
    ? { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
    : { month: 'short', day: 'numeric' }).format(time)
}

/**
 * The nodes the lighting of `nodeId` opened (plan §2a): those whose condition names it, that are not lit, and that
 * a pass of their own would light now but would not have with the node unlit. The rest of the graph as it stands.
 */
export function litOpened(graph: Graph, nodeId: string): GraphNode[] {
  return litOpenedBy(graph, [nodeId])
}

/**
 * Q123e: the nodes of the graph that the nodes just lit (the bound one and those lit after it in this graph, the
 * chain) opened together: ready to challenge now and not before any of them was lit.
 */
export function litOpenedBy(graph: Graph, nodeIds: readonly string[]): GraphNode[] {
  const just = new Set(nodeIds)
  const lit = new Set(graph.nodes.filter((n) => n.lit).map((n) => n.nodeId))
  nodeIds.forEach((id) => lit.add(id))
  const without = new Set([...lit].filter((id) => !just.has(id)))
  const justRef = (ref: { node: string; tree?: string | null }) => just.has(ref.node)
    && (ref.tree == null || ref.tree === graph.treeId)
  return graph.nodes.filter((node) => {
    if (just.has(node.nodeId) || node.lit) return false
    if (!node.refs.some(justRef)) return false
    // Still waiting for another node to be lit before answering: not open yet.
    if (node.unmet.some((ref) => ![...just].some((id) => ref === `${graph.treeId}/${id}`))) return false
    // Only the nodes of this graph count here; the references to another graph stay as they are read.
    const others = new Set(node.refs.filter((ref) => ref.lit && !just.has(ref.node)).map((ref) => ref.node))
    const now = new Set([...others, ...lit])
    const before = new Set([...others, ...without])
    return holds(node.condition, now, true) && !holds(node.condition, before, true)
  })
}

/** "18/32": the nodes lit in the graph (the node just lit among them) and all of them. */
export function litCount(graph: Graph, nodeId: string): { lit: number; total: number } {
  const lit = graph.nodes.filter((n) => n.lit || n.nodeId === nodeId).length
  return { lit, total: graph.nodes.length }
}
