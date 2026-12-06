import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { DRAFT_SECTION_ORDER, sectionOfField, type DraftSection } from './sections'

/** One thing a draft still lacks before it can be submitted: a section, or one language's text of the name section. */
export type MissingItem =
  | { kind: 'section'; section: DraftSection }
  | { kind: 'translation'; language: string; field: 'name' | 'text' }

/**
 * Q119p (S10 「还差 2 项 · 时间、奖励」, S11 「还差 3 项才能提交：时间、奖励、英文的名称」): the save's problems as the items
 * the Sponsor reads, in the page's order, each once, the languages last. A missing translation of the name says its language ("英文的名称");
 * the other problems say their section.
 */
export function missingItems(problems: readonly { field: string | null }[]): MissingItem[] {
  const sections = new Set<DraftSection>()
  const translations = new Map<string, MissingItem>()
  for (const problem of problems) {
    const field = problem.field ?? ''
    const translation = /^translations\.([a-z]{2})\.([A-Za-z]+)/.exec(field)
    if (translation) {
      const [, language, name] = translation
      const key = `${language}.${name === 'name' ? 'name' : 'text'}`
      if (!translations.has(key)) {
        translations.set(key, { kind: 'translation', language, field: name === 'name' ? 'name' : 'text' })
      }
      continue
    }
    sections.add(sectionOfField(field))
  }
  const items: MissingItem[] = DRAFT_SECTION_ORDER.filter((section) => sections.has(section))
    .map((section): MissingItem => ({ kind: 'section', section }))
  // The languages last, as the board lists them (「时间、奖励、英文的名称」).
  items.push(...[...translations.values()].sort((a, b) =>
    a.kind === 'translation' && b.kind === 'translation' ? `${a.language}${a.field}`.localeCompare(`${b.language}${b.field}`) : 0))
  return items
}

/** The words of the items, joined as the language joins a list ("时间、奖励、英文的名称"). */
export function useMissingText() {
  const { t } = useTranslation(SPONSOR)
  const label = (item: MissingItem) => item.kind === 'section'
    ? t(`publishing.missing.sections.${item.section}`)
    : t(`publishing.missing.${item.field === 'name' ? 'nameIn' : 'textIn'}`, {
      language: t(`publishing.missing.languages.${item.language}`, { defaultValue: item.language }) })
  return (items: readonly MissingItem[]) => items.map(label).join(t('rows.publication.itemsJoin'))
}
