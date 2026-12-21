import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { DRAFT_SECTION_ORDER, sectionOfField, type DraftSection } from './sections'

/** One thing a draft still lacks before it can be submitted: a section, or one language's text of the name section. */
export type MissingItem =
  | { kind: 'section'; section: DraftSection }
  | { kind: 'quizField'; field: 'passScore' | 'pickCount' }
  | { kind: 'translation'; language: string; field: 'name' | 'text' }

/** S-4: the quiz section's fields that are not the quiz itself, named on their own once a quiz is chosen. */
const QUIZ_FIELDS: Record<string, 'passScore' | 'pickCount'> = { passScore: 'passScore', pickCount: 'pickCount',
  pickByDifficulty: 'pickCount', pickByGroup: 'pickCount' }

/**
 * Q119p (S10 「还差 2 项 · 时间、奖励」, S11 「还差 3 项才能提交：时间、奖励、英文的名称」): the save's problems as the items
 * the Sponsor reads, in the page's order, each once, the languages last. A missing translation of the name says its language ("英文的名称");
 * the other problems say their section.
 */
export function missingItems(problems: readonly { field: string | null }[]): MissingItem[] {
  const sections = new Set<DraftSection>()
  const quizFields = new Set<'passScore' | 'pickCount'>()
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
    // S-4: 「知识问答」 is missing only while no quiz is chosen (the row's subline then says 「还没选知识问答」); a chosen
    // quiz's pass mark or draw is named as such, so the line never names a quiz the subline shows as chosen.
    const quizField = QUIZ_FIELDS[field.split(/[.[]/)[0]]
    if (quizField) {
      quizFields.add(quizField)
      continue
    }
    sections.add(sectionOfField(field))
  }
  const items: MissingItem[] = DRAFT_SECTION_ORDER.flatMap((section): MissingItem[] => {
    const here: MissingItem[] = sections.has(section) ? [{ kind: 'section', section }] : []
    if (section === 'quiz' && !sections.has('quiz')) {
      for (const field of ['passScore', 'pickCount'] as const) if (quizFields.has(field)) here.push({ kind: 'quizField', field })
    }
    return here
  })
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
    : item.kind === 'quizField' ? t(`publishing.missing.quizFields.${item.field}`)
    : t(`publishing.missing.${item.field === 'name' ? 'nameIn' : 'textIn'}`, {
      language: t(`publishing.missing.languages.${item.language}`, { defaultValue: item.language }) })
  return (items: readonly MissingItem[]) => items.map(label).join(t('rows.publication.itemsJoin'))
}
