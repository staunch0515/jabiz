import { runProcess, runQuery } from '@jabiz/client'
import { searchPublications } from './api'
import { PUBLISHING_PROCESS } from './ids'

/** The process that sends a draft knowledge map to review. */
const TREE_SUBMIT = 'QB_TREE_SUBMIT'
/** The Sponsor's own knowledge maps with their newest version (the template the sponsor package used too). */
const OWN_TREES = 'qb.sponsor.package-trees'

type Texts = Record<string, string>
type Row = Record<string, unknown>

/** One of the Sponsor's own knowledge maps. */
export interface OwnTree {
  treeId: string
  currentVersionId: string | null
  status: string | null
  name: Texts | null
}

/** A JSON object column (texts by language); null when absent or unreadable. */
function textsOf(value: unknown): Texts | null {
  const isObject = (v: unknown): v is Texts => typeof v === 'object' && v !== null && !Array.isArray(v)
  if (isObject(value)) return value
  if (typeof value !== 'string' || value.trim() === '') return null
  try {
    const parsed: unknown = JSON.parse(value)
    return isObject(parsed) ? parsed : null
  } catch {
    return null
  }
}

async function readOwnTrees(): Promise<OwnTree[]> {
  const page = await runQuery<Row>(OWN_TREES, { limit: 100 })
  return page.items.map((row) => ({
    treeId: String(row.treeId),
    currentVersionId: row.currentVersionId == null ? null : String(row.currentVersionId),
    status: row.status == null ? null : String(row.status),
    name: textsOf(row.name),
  }))
}

/** Every row of a paged read. */
async function all<T>(read: (offset: number, limit: number) => Promise<{ items: T[] }>): Promise<T[]> {
  const rows: T[] = []
  for (let offset = 0; ; offset += 100) {
    const page = await read(offset, 100)
    rows.push(...page.items)
    if (page.items.length < 100) return rows
  }
}

/** One draft submitted, or skipped with why. */
export interface Submitted {
  kind: 'tree' | 'publication'
  id: string
  name: string
  ok: boolean
  error?: unknown
}

/**
 * "Submit all drafts" (D-Q103-5): first the drafts of the Sponsor's maps never in effect (`QB_TREE_SUBMIT`), then
 * every draft publication (`QB_PUBLICATION_SUBMIT`), one after the other; one refused is skipped with the server's
 * reasons (a publication bound to a map not in effect yet, funds short …), the review goes on as for any.
 */
export async function submitAllDrafts(onProgress?: (done: number, total: number) => void,
  treeName: (tree: OwnTree) => string = (tree) => Object.values(tree.name ?? {}).find(Boolean) ?? tree.treeId):
  Promise<Submitted[]> {
  const trees = (await readOwnTrees()).filter((tree) => !tree.currentVersionId && tree.status === 'DRAFT')
  const drafts = await all((offset, limit) => searchPublications({ status: 'DRAFT', offset, limit }))
  const total = trees.length + drafts.length
  const out: Submitted[] = []
  let done = 0
  onProgress?.(0, total)
  for (const tree of trees) {
    try {
      await runProcess(TREE_SUBMIT, { treeId: tree.treeId })
      out.push({ kind: 'tree', id: tree.treeId, name: treeName(tree), ok: true })
    } catch (error) {
      out.push({ kind: 'tree', id: tree.treeId, name: treeName(tree), ok: false, error })
    }
    onProgress?.(++done, total)
  }
  for (const draft of drafts) {
    try {
      await runProcess(PUBLISHING_PROCESS.submit, { publicationId: draft.publicationId })
      out.push({ kind: 'publication', id: draft.publicationId, name: draft.name, ok: true })
    } catch (error) {
      out.push({ kind: 'publication', id: draft.publicationId, name: draft.name, ok: false, error })
    }
    onProgress?.(++done, total)
  }
  return out
}
