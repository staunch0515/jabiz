import { useQueries, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { runQuery } from '@jabiz/client'
import { criterionOfItem, isCustomKey, textIn, type CustomItem } from '../criteria/api'
import { readCatalog, type Condition, type Criterion, type Texts, type Values } from '../qb/audience'
import { cityName, cityOfKey } from '../qb/cities'
import { postalText } from '../qb/postal'
import { SPONSOR } from '../messages'
import { useMySponsor } from '../profile/api'
// The values' join (rows.publication.itemsJoin).
import '../rows/messages'

/** The query of the conditions there are (`qb.sponsor.audience-catalog`), shared by every page that names one. */
export const CATALOG_QUERY = ['audience', 'catalog'] as const

/** Every condition there is, in headquarters' order. */
export const useCatalog = () => useQuery({ queryKey: CATALOG_QUERY, queryFn: readCatalog, staleTime: 60_000 })

/** One value of a list a condition names: a quiz, a level, an achievement, a topic. */
export interface Value {
  kind: string
  id: string
  /** A quiz's title; the others' names by language. */
  name: string | Texts
  /** The language its owner wrote it in; absent: the Sponsor's own. */
  original: string | null
  /** A level's graph, by language. */
  treeName: Texts | null
}

function json(value: unknown): Texts | null {
  if (value == null) return null
  if (typeof value === 'object') return value as Texts
  try {
    const parsed: unknown = JSON.parse(String(value))
    return parsed && typeof parsed === 'object' ? parsed as Texts : null
  } catch {
    return null
  }
}

/** Reads a list of values (`Values.template`), in its own order. */
export async function readValues(template: string): Promise<Value[]> {
  const rows = (await runQuery<Record<string, unknown>>(template, { params: {}, limit: 1000 })).items
  return rows.map((row) => ({ kind: String(row.kind), id: String(row.valueId), name: json(row.name) ?? String(row.name ?? ''),
    original: row.original == null ? null : String(row.original), treeName: json(row.treeName) }))
}

/** The query of a list of values, shared by the editors and the lines. */
export const valuesQuery = (template: string) => ['audience', 'values', template] as const

/** The special names a condition's `display` gives its options. */
const DISPLAYED: Record<string, (code: string, lang: string) => string> = {
  city: (code, lang) => {
    const city = cityOfKey(code)
    return city ? cityName(city, lang) : code.slice(code.indexOf(':') + 1)
  },
  postal: (code) => postalText(code),
}

/**
 * How conditions read, the same in the builder's chips, the closed section's line, the summary and the fee: which
 * condition a key is (the catalogue's, or one of the Sponsor's own items), its name and its values, all from the
 * condition's own description. An option is named by its description, its list or its `display`; a range is
 * 「20 – 45 岁」 or its least 「6 个月」; a computed one its `summary` with the values filled in.
 */
export function useConditionTexts(items: readonly CustomItem[] | undefined) {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  const catalog = useCatalog()
  // The Sponsor's own texts read in the page's language, else as they wrote them.
  const own = useMySponsor().data?.language ?? null
  const text = (texts: Texts | null | undefined, original?: string | null) => textIn(texts, lang, original ?? own)
  const templates = [...new Set((catalog.data ?? []).flatMap((criterion) => [
    ...(criterion.values ? [criterion.values.template] : []),
    ...criterion.params.flatMap((param) => (param.values ? [param.values.template] : []))]))]
  const read = useQueries({ queries: templates.map((template) => ({ queryKey: valuesQuery(template),
    queryFn: () => readValues(template), staleTime: 60_000 })) })
  /** A list's query state, and its values of the kind asked. */
  const list = (values: Values) => {
    const query = read[templates.indexOf(values.template)]
    return { failed: query?.isError === true, values: query?.data?.filter((value) => value.kind === values.kind) }
  }
  const nameOf = (value: Value) => (typeof value.name === 'string' ? value.name : text(value.name, value.original))
  const valueName = (values: Values, id: string) => {
    const found = list(values).values?.find((value) => value.id === id)
    return (found && nameOf(found)) || '…'
  }
  const find = (key: string): Criterion | undefined => {
    if (!isCustomKey(key)) return catalog.data?.find((criterion) => criterion.key === key)
    const item = items?.find((i) => i.criterionKey === key)
    return item && criterionOfItem(item)
  }
  /** What every item of the Sponsor's own is called together (「自定义项目」). */
  const customName = () => text(catalog.data?.find((criterion) => criterion.kind === 'CUSTOM')?.name)
  const label = (key: string) => {
    const criterion = find(key)
    return criterion ? text(criterion.name) : isCustomKey(key) ? customName() : '…'
  }
  /** Its name in the builder: board S11's 「是我的哪一层（茶客层级）」, the Sponsor's tier graphs named. */
  const fullLabel = (criterion: Criterion) => {
    const trees = criterion.values ? [...new Set((list(criterion.values).values ?? [])
      .map((value) => text(value.treeName)).filter(Boolean))] : []
    return trees.length === 0 ? text(criterion.name)
      : t('publishing.audience.hereTierOf', { item: text(criterion.name), trees: trees.join(t('rows.publication.itemsJoin')) })
  }
  const option = (criterion: Criterion, code: string) => criterion.display && DISPLAYED[criterion.display]
    ? DISPLAYED[criterion.display](code, lang)
    : criterion.values ? valueName(criterion.values, code)
      : text(criterion.options.find((each) => each.code === code)?.name) || code
  /** The options in the order they are offered (a tier graph's levels low to high); unknown ones after them. */
  const inOrder = (criterion: Criterion, options: readonly string[]) => {
    const offered = criterion.values ? list(criterion.values).values?.map((value) => value.id)
      : criterion.options.map((each) => each.code)
    const place = new Map(offered?.map((code, index) => [code, index]))
    return [...options].sort((a, b) => (place.get(a) ?? place.size) - (place.get(b) ?? place.size))
  }
  /** The values of a condition, one string each (a range is one, and so is a computation); none while it is not set. */
  const values = (condition: Condition): string[] => {
    const criterion = find(condition.key)
    if (!criterion) return []
    if (criterion.kind === 'SET') {
      return inOrder(criterion, condition.options ?? []).map((code) => option(criterion, code))
    }
    if (criterion.kind === 'PARAMS') {
      const given = condition.params ?? {}
      if (criterion.params.some((param) => given[param.name] == null || given[param.name] === '')) return []
      return [criterion.params.reduce((line, param) => line.replaceAll(`{${param.name}}`, () => (param.values
        ? valueName(param.values, String(given[param.name])) : String(given[param.name]))), text(criterion.summary))]
    }
    const { min, max } = condition
    const unit = text(criterion.unit)
    if (criterion.atLeast) return min == null ? [] : [t('publishing.audience.oneValue', { n: min, unit })]
    return min == null || max == null ? [] : [t('publishing.audience.rangeValue', { min, max, unit })]
  }
  return { catalog: catalog.data, catalogFailed: catalog.isError, find, label, fullLabel, customName, option, values, inOrder, list,
    nameOf, text }
}

export type ConditionTexts = ReturnType<typeof useConditionTexts>
