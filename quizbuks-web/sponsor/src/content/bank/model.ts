import type { TFunction } from 'i18next'
import type { ContentLanguage } from '../../qb/api'
import { UNGROUPED, type Difficulty, type QuestionFilters, type QuestionGroup, type Selection } from '../api'

/** QB2: what the bank page's filters hold; the group is the left column's. */
export interface BankFilters {
  search: string
  selection: Selection | null
  /** A difficulty, or `NONE` for the questions without one. */
  difficulty: Difficulty | 'NONE' | null
  points: number | null
  unexplained: boolean
  unmarked: boolean
  untranslated: ContentLanguage | null
  ai: boolean
  /** A group's id, `UNGROUPED`, or null for all. */
  group: string | null
}

export const NO_FILTERS: BankFilters = { search: '', selection: null, difficulty: null, points: null,
  unexplained: false, unmarked: false, untranslated: null, ai: false, group: null }

/** Whether anything narrows the list (the group too): the count line then says how many match. */
export function isFiltered(f: BankFilters): boolean {
  return f.search.trim() !== '' || f.selection !== null || f.difficulty !== null || f.points !== null
    || f.unexplained || f.unmarked || f.untranslated !== null || f.ai || f.group !== null
}

/** The template's filters of the bank page's (the text and difficulty are given on their own). */
export function templateFilters(f: BankFilters): QuestionFilters {
  return { groupId: f.group, selection: f.selection, points: f.points, unexplained: f.unexplained,
    unmarked: f.unmarked, untranslated: f.untranslated, aiUnconfirmed: f.ai }
}

/** The name of a group (or of "no group") as the page writes it. */
export function groupName(t: TFunction, groups: readonly QuestionGroup[], group: string | null): string | null {
  if (group === null) return null
  if (group === UNGROUPED) return t('bankPage.groups.ungrouped')
  return groups.find((g) => g.groupId === group)?.name ?? null
}

/**
 * QB6: what found nothing, in words: "「制茶工艺」组里没有题干、选项或解析含「白茶」、难度为「难」的题。"
 */
export function noMatchText(t: TFunction, f: BankFilters, groups: readonly QuestionGroup[],
  language: (l: ContentLanguage) => string): string {
  const group = groupName(t, groups, f.group)
  const parts = [
    f.search.trim() && t('bankPage.empty.matchText', { text: f.search.trim() }),
    f.selection && t('bankPage.empty.matchSelection', { value: t(`bankPage.selection.${f.selection}`) }),
    f.difficulty === 'NONE' ? t('bankPage.empty.matchNoDifficulty')
      : f.difficulty && t('bankPage.empty.matchDifficulty', { value: t(`bankPage.difficulty.${f.difficulty}`) }),
    f.points !== null && t('bankPage.empty.matchPoints', { value: f.points }),
    f.unexplained && t('bankPage.empty.matchUnexplained'),
    f.unmarked && t('bankPage.empty.matchUnmarked'),
    f.untranslated && t('bankPage.empty.matchUntranslated', { language: language(f.untranslated) }),
    f.ai && t('bankPage.empty.matchAi'),
  ].filter(Boolean) as string[]
  return t('bankPage.empty.noMatchText', {
    where: group ? t('bankPage.empty.inGroup', { group }) : t('bankPage.empty.inAll'),
    what: parts.join(t('bankPage.empty.and')),
  })
}

/** QB4b: whose questions are deleted: "「制茶工艺」组中难度为「难」", or the ones chosen. */
export function deleteWhere(t: TFunction, f: BankFilters, groups: readonly QuestionGroup[], allMatched: boolean): string {
  const group = groupName(t, groups, f.group)
  const difficulty = f.difficulty && f.difficulty !== 'NONE' ? t(`bankPage.difficulty.${f.difficulty}`) : null
  const onlyThese = allMatched && f.search.trim() === '' && f.selection === null && f.points === null
    && !f.unexplained && !f.unmarked && f.untranslated === null && !f.ai && f.difficulty !== 'NONE'
  if (!onlyThese) return t('bankPage.deleteDialog.whereChosen')
  if (group && difficulty) return t('bankPage.deleteDialog.whereBoth', { group, difficulty })
  if (group) return t('bankPage.deleteDialog.whereGroup', { group })
  if (difficulty) return t('bankPage.deleteDialog.whereDifficulty', { difficulty })
  return t('bankPage.deleteDialog.whereChosen')
}

/** The ids moved up or down by one place; the same list when it cannot move. */
export function movedGroup(ids: readonly string[], id: string, by: -1 | 1): string[] {
  const from = ids.indexOf(id)
  const to = from + by
  if (from < 0 || to < 0 || to >= ids.length) return [...ids]
  const next = [...ids]
  next.splice(from, 1)
  next.splice(to, 0, id)
  return next
}

/** The ids with one dropped before another (at the end for none). */
export function droppedGroup(ids: readonly string[], id: string, before: string | null): string[] {
  const rest = ids.filter((g) => g !== id)
  const at = before === null ? rest.length : rest.indexOf(before)
  rest.splice(at < 0 ? rest.length : at, 0, id)
  return rest
}
