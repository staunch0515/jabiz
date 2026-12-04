/*
 * Q122d (tests only): a map shaped as the boards' "茶山" of 云岭茶舍, the rows `qb.app.tree` gives for it. Two states of
 * the same person: `TEA_ROWS` (⑱ ⑱c ⑱c3: the starts and two of the second layer lit) and `TEA_ROWS_NEW` (⑱c2: nothing
 * lit yet). The quizzes they can start now are `TEA_STARTABLE` / `TEA_STARTABLE_NEW` (node → quiz).
 */

export const TEA = 'tea'

const zh = (text: string) => ({ zh: text })
type Item = Record<string, unknown>
const node = (id: string, before = false): Item => (before ? { node: id, beforeAnswer: true } : { node: id })
const pass: Item = { passed: true }
const all = (...items: Item[]) => ({ op: 'ALL', items })

interface Def {
  id: string
  name: string
  condition: { op: string; items: Item[] }
  achievement?: string
  /** Q118a2-2: the column `achievements`, the medals the condition names. */
  achievements?: Item[]
}

const NAMES: Record<string, string> = {
  gt: '古茶树', tr: '土壤', nt: '茶农的一天', gw: '盖碗', hb: '海拔与气候', cz: '采摘季节', zy: '遮阴树与生物多样性',
  yb: '压饼', td: '台地茶', sc: '山头与产区', gn: '古树茶的年份', bz: '茶园半熟人',
}

const DEFS: Def[] = [
  { id: 'gt', name: NAMES.gt, condition: all(pass), achievement: '古树茶寻访者' },
  { id: 'tr', name: NAMES.tr, condition: all(pass) },
  { id: 'nt', name: NAMES.nt, condition: all(pass) },
  { id: 'gw', name: NAMES.gw, condition: all(pass) },
  { id: 'yb', name: NAMES.yb, condition: all({ achievement: 'a-safe' }, pass),
    achievements: [{ achievement: 'a-safe', name: zh('茶叶加工安全'), issuerId: 's2', issuerName: '好好学习吧', held: false,
      heldAt: null, beforeAnswer: false, grantedBy: [{ tree: 'safe', treeName: zh('茶叶加工'), node: 'jg',
        nodeName: zh('加工车间安全'), lit: false }] }] },
  { id: 'hb', name: NAMES.hb, condition: all(node('gt')) },
  { id: 'cz', name: NAMES.cz, condition: all(node('gt')) },
  { id: 'zy', name: NAMES.zy, condition: all(node('tr'), pass) },
  { id: 'td', name: NAMES.td, condition: all(node('hb', true), pass) },
  { id: 'sc', name: NAMES.sc, condition: all(node('cz', true),
    { op: 'AT_LEAST', n: 2, items: [node('gt'), node('tr'), node('nt')] }, pass) },
  { id: 'gn', name: NAMES.gn, condition: all(node('sc', true), pass) },
  { id: 'bz', name: NAMES.bz, condition: all(node('gt'), node('tr'), node('sc'), node('td')),
    achievement: '茶园半熟人' },
]

function named(condition: { items: Item[] }): string[] {
  return condition.items.flatMap((item) => ('items' in item ? named(item as { items: Item[] })
    : typeof item.node === 'string' ? [item.node] : []))
}

function before(condition: { items: Item[] }): string[] {
  return condition.items.filter((item) => item.beforeAnswer === true && typeof item.node === 'string')
    .map((item) => String(item.node))
}

function rows(lit: ReadonlySet<string>): Record<string, unknown>[] {
  return DEFS.map((def, index) => ({
    treeId: TEA, ownerKind: 'SPONSOR', ownerId: 's1', treeName: JSON.stringify(zh('茶山')), treeDescription: null,
    versionNo: 1, nodeId: def.id, name: JSON.stringify(zh(def.name)), description: null,
    condition: JSON.stringify(def.condition), seq: index + 1, lit: lit.has(def.id),
    litAt: lit.has(def.id) ? '2026-09-18T03:00:00Z' : null,
    unmet: JSON.stringify(before(def.condition).filter((id) => !lit.has(id)).map((id) => `${TEA}/${id}`)),
    refs: JSON.stringify(named(def.condition).map((id) => ({ node: id, tree: TEA, name: zh(NAMES[id]),
      lit: lit.has(id) }))),
    achievements: JSON.stringify(def.achievements ?? []),
    gates: null,
    achievementId: def.achievement ? `a-${def.id}` : null,
    achievementName: def.achievement ? JSON.stringify(zh(def.achievement)) : null,
  }))
}

/** ⑱ ⑱c ⑱c3: the starts gt, tr, nt and, lit with gt, hb and cz. */
export const TEA_ROWS = rows(new Set(['gt', 'tr', 'nt', 'hb', 'cz']))
/** ⑱c2: the first look, nothing lit. */
export const TEA_ROWS_NEW = rows(new Set())

/** The quizzes the person can start now, by node: 台地茶 and 山头与产区 (⑱ ⑱c). */
export const TEA_STARTABLE: Record<string, string> = { td: '饮茶习惯与选茶指南', sc: '台地茶和古树茶，喝得出来吗' }
/** ⑱c2: the starts' quizzes. */
export const TEA_STARTABLE_NEW: Record<string, string> = { gt: '一片叶子背后的山', tr: '茶园的土', nt: '茶农的一天' }
