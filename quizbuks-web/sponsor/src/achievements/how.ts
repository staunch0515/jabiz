import type { I18nText } from '../qb/legal'
import { isGroup, outer } from '../tree/draft'
import type { Achievement, SkillNode } from '../tree/skills'
import { RULE_ITEMS, type RecordRule } from './api'

/*
 * What a row of board S13b says (Q119j): how the achievement is got (「点亮「茶山」的「茶园」（茶园全部 10 个）」,
 * 「点亮「茶山」全部 32 个」, 「…（第 3 版草稿起）」, 「答题记录：答完 5 次」) and which nodes ask for it. Read from the
 * caller's maps: the version in effect, and the open draft for the grants only a draft makes.
 */

export interface MapVersions {
  treeId: string
  name: I18nText
  /** The version in effect's nodes (none: no version yet). */
  effect: readonly SkillNode[]
  /** The open version's nodes and number (a draft, in review or sent back); null without one. */
  open: { versionNo: number; nodes: readonly SkillNode[] } | null
}

export type How =
  | { kind: 'node'; map: I18nText; node: I18nText; all: number | null; fromDraft: number | null }
  | { kind: 'wholeMap'; map: I18nText; count: number; fromDraft: number | null }
  | { kind: 'record'; items: { item: (typeof RULE_ITEMS)[number]; value: number }[] }
  | { kind: 'none' }

/** The node items of a node's condition when it is "all" of nodes only. */
function allNodes(node: SkillNode): number | null {
  const group = outer(node.condition)
  if (group.op !== 'ALL' || group.items.length < 2) return null
  return group.items.every((item) => !isGroup(item) && 'node' in item) ? group.items.length : null
}

function grantOf(map: I18nText, nodes: readonly SkillNode[], node: SkillNode, fromDraft: number | null): How {
  const all = allNodes(node)
  if (all !== null && all === nodes.length - 1) return { kind: 'wholeMap', map, count: nodes.length, fromDraft }
  return { kind: 'node', map, node: node.name, all, fromDraft }
}

export function howOf(achievement: Pick<Achievement, 'achievementId' | 'recordRule'>, maps: readonly MapVersions[]):
  How {
  for (const map of maps) {
    const node = map.effect.find((n) => n.achievementId === achievement.achievementId)
    if (node) return grantOf(map.name, map.effect, node, null)
  }
  for (const map of maps) {
    const node = map.open?.nodes.find((n) => n.achievementId === achievement.achievementId)
    if (node && map.open) return grantOf(map.name, map.open.nodes, node, map.open.versionNo)
  }
  const rule = achievement.recordRule as RecordRule | null
  if (rule) {
    const items = RULE_ITEMS.filter((item) => rule[item] != null).map((item) => ({ item, value: Number(rule[item]) }))
    if (items.length > 0) return { kind: 'record', items }
  }
  return { kind: 'none' }
}

/**
 * The nodes whose condition asks for the achievement (「是哪些点的条件」): in the version in effect or in the open draft
 * (S13b lists 「高级茶客」 for 「茶园半熟人」, which only the draft of version 3 asks for), each node once.
 */
export function usedByOf(achievementId: string, maps: readonly MapVersions[]): I18nText[] {
  const asks = (condition: SkillNode['condition']): boolean => isGroup(condition)
    ? condition.items.some(asks) : 'achievement' in condition && condition.achievement === achievementId
  return maps.flatMap((map) => {
    const nodes = new Map<string, I18nText>()
    for (const node of [...map.effect, ...(map.open?.nodes ?? [])]) {
      if (asks(node.condition)) nodes.set(node.nodeId, node.name)
    }
    return [...nodes.values()]
  })
}
