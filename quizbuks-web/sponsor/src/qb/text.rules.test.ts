import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The three languages, package 4: the apps take a text in the reader's language only through `qb/text.ts`
 * (`pickText` / `textIn` / `i18nTextOf`): no other code picks a language by hand (`x.en`, `x['zh']`, a fallback such
 * as `x[lang] || x.en`) or declares one of the old helpers again (`i18nOf`, `nameIn`, `titleIn`). The same file in both SPAs (`qb/` is identical, CI `diff -r`);
 * it scans the SPA it runs in. Brand names by language (`BRAND.names.<language>`, Q61) are the message catalogues'
 * words, not a pick.
 */

/** A source line, as found: its file under `src/` and its trimmed text. */
export interface Site {
  file: string
  text: string
}

/** A finding: the site and which rule it breaks. */
export interface Finding extends Site {
  rule: 'MEMBER' | 'INDEX' | 'OLD_HELPER'
}

/** Allowed for good, with the reason. `spa`: the SPA the file is in. */
interface Allowed extends Site {
  spa: 'app' | 'sponsor' | 'both'
  reason: string
}

const CATALOGUE = 'The city and country catalogue has every name in all three languages, keyed by the Chinese name; '
  + 'search matches any of them and the sheet sorts by each language\'s reading (pinyin, kana, Latin), not a pick'
const LEGAL = 'Legal texts (LEGAL_ORIGINAL = en, board ㊺): shown in the reader\'s language else English, with a '
  + 'switch to the Japanese original that governs; a confirmed exception to the rule'

export const ALLOWED: Allowed[] = [
  ...[
    'return { hot: hot ?? cities.slice(0, 8).map((city) => city.zh), cities }',
    '[city.zh, city.en, city.ja].some((each) => each.toLocaleLowerCase() === wanted))',
    'return list.hot.slice(0, count).map((zh) => list.cities.find((city) => city.zh === zh)!).filter(Boolean)',
    'return `${countryCode}:${city.zh}`',
    'return CITIES[key.slice(0, at)]?.cities.find((city) => city.zh === zh)',
    "if (language.startsWith('zh')) return city.zh",
    "if (language.startsWith('ja')) return city.ja",
    'return city.en',
  ].map((text) => ({ spa: 'both' as const, file: 'qb/cities.ts', text, reason: CATALOGUE })),
  ...[
    'return JA_READINGS[country.code] ?? country.name.ja ?? country.name.en ?? country.code',
    "if (language.startsWith('zh') && country.name.zh) return pinyinLetter(country.name.zh)",
    "if (language.startsWith('ja') && country.name.ja) return kanaRow(japaneseReading(country))",
    'return latinLetter(country.name.en ?? country.code)',
    "return language.startsWith('ja') && country.name.ja ? japaneseReading(country) : countryName(country, language)",
  ].map((text) => ({ spa: 'app' as const, file: 'pages/location/CountrySheet.tsx', text, reason: CATALOGUE })),
  ...[
    'return CITY_READINGS[countryCode]?.[city.zh] ?? city.ja',
    "if (!language.startsWith('zh')) return latinLetter(city.en)",
    "return countryCode === 'CN' ? latinLetter(city.en) : pinyinLetter(city.zh)",
    'const found = typed ? cities.filter((each) => [each.zh, each.en, each.ja].some((name) => matches(name, typed))) : null',
    'const exact = found?.some((each) => [each.zh, each.en, each.ja].some((name) => name.toLocaleLowerCase() === typed.toLocaleLowerCase()))',
    '<PickRow key={`${section}-${each.zh}`} chosen={each === current} onPick={() => choose(cityName(each, language))}',
    'testId={`city-${each.en}`}>{cityName(each, language)}</PickRow>',
    '<Chip key={each.zh} onClick={() => choose(cityName(each, language))} data-testid={`city-hot-${each.en}`}>',
  ].map((text) => ({ spa: 'app' as const, file: 'pages/location/CitySheet.tsx', text, reason: CATALOGUE })),
  {
    spa: 'app', file: 'pages/location/LocationFields.tsx', reason: CATALOGUE,
    text: 'const shown = hot.map((each) => ({ key: each.en, name: cityName(each, language), on: each === current }))',
  },
  ...[
    '? list.hot.map((zh) => list.cities.find((city) => city.zh === zh)!).filter(Boolean)',
    ': list.cities.filter((city) => [city.zh, city.en, city.ja].some((name) => name.toLocaleLowerCase().includes(wanted))))',
  ].map((text) => ({ spa: 'sponsor' as const, file: 'publishing/AudienceConditions.tsx', text, reason: CATALOGUE })),
  {
    spa: 'both', file: 'qb/kudos.ts',
    text: "return base === 'zh' || base === 'ja' ? KUDOS_NAMES[base] : KUDOS_NAMES.en",
    reason: 'The unit\'s word in each interface language (学分, クドス, Kudos): a message, not a text in several languages',
  },
  ...[
    "const shown = original && body.ja?.trim() ? { text: body.ja, lang: language.startsWith('ja') ? undefined : 'ja' }",
    '{body.ja?.trim() && (',
  ].map((text) => ({ spa: 'both' as const, file: 'qb/LegalPage.tsx', text, reason: LEGAL })),
]

/**
 * Not yet changed (the three languages, package 3, session `lang-pkg3-templates`, or whoever the coordinating session
 * gives it): each entry names its place. Only shrinks: an entry that no longer matches fails, and the count is capped.
 */
export const PENDING: (Site & { spa: 'app' | 'sponsor' })[] = [
  // The shared video's title: the reader's, else English, else any (a fixed order); use textIn.
  { spa: 'sponsor', file: 'sharedvideos/api.ts', text: 'export function titleIn(titles: Record<string, string>, language: string): string {' },
  { spa: 'sponsor', file: 'sharedvideos/api.ts', text: 'return titles[short] || titles.en || Object.values(titles).find((title) => !!title) || \'\'' },
]
const PENDING_MAX = 2

const EXIT = 'qb/text.ts'
const CATALOGUE_FILE = /(^|\/)([a-z0-9]*[mM]essages|[a-z0-9]*Texts)\.ts$/

/** Strips the comment and the plain string literals of a line (template literals stay: brand names live there). */
function code(line: string): string {
  return line.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, "''").replace(/\/\/.*$/, '')
}

/** The rules over one file's text. */
export function findings(file: string, source: string): Finding[] {
  if (file === EXIT || CATALOGUE_FILE.test(file)) return []
  const found: Finding[] = []
  for (const raw of source.split('\n')) {
    const text = raw.trim()
    if (text.startsWith('*') || text.startsWith('/*') || text.startsWith('//')) continue
    const line = code(raw)
    const member = [...line.matchAll(/(\?\.|\.)(zh|ja|en)(?![\w$-])/g)]
      .some((m) => !line.slice(0, m.index).endsWith('BRAND.names') && /[\w$\])]$/.test(line.slice(0, m.index)))
    if (member) found.push({ file, text, rule: 'MEMBER' })
    if (/\[\s*''\s*\]/.test(line) && /\[\s*['"](zh|ja|en)['"]\s*\]/.test(raw)) found.push({ file, text, rule: 'INDEX' })
    if (/\b(function|const|let|var)\s+(i18nOf|nameIn|titleIn|pickLanguage)\b/.test(line)) found.push({ file, text, rule: 'OLD_HELPER' })
  }
  return found
}

function sources(dir: string, root: string, out: Map<string, string>): Map<string, string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) sources(path, root, out)
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) {
      out.set(relative(root, path).split('\\').join('/'), readFileSync(path, 'utf8'))
    }
  }
  return out
}

const SRC = join(__dirname, '..')
const SPA: 'app' | 'sponsor' = JSON.parse(readFileSync(join(SRC, '..', 'package.json'), 'utf8')).name === 'quizbuks-sponsor'
  ? 'sponsor' : 'app'
const inThisSpa = (spa: string) => spa === 'both' || spa === SPA
const same = (a: Site, b: Site) => a.file === b.file && a.text === b.text

describe('text in the reader\'s language only through qb/text.ts', () => {
  const all = [...sources(SRC, SRC, new Map())].flatMap(([file, source]) => findings(file, source))

  it('no code picks a language by hand', () => {
    const problems = all.filter((f) => !ALLOWED.some((a) => inThisSpa(a.spa) && same(a, f))
      && !PENDING.some((p) => p.spa === SPA && same(p, f)))
    expect(problems.map((f) => `${f.rule} | src/${f.file} | ${f.text}`)).toEqual([])
  })

  it('every exception still names a line that is there', () => {
    const stale = [...ALLOWED.filter((a) => inThisSpa(a.spa)), ...PENDING.filter((p) => p.spa === SPA)]
      .filter((e) => !all.some((f) => same(e, f)))
      .map((e) => `src/${e.file} | ${e.text}`)
    expect(stale).toEqual([])
  })

  it('the pending list only shrinks', () => {
    expect(PENDING.length).toBeLessThanOrEqual(PENDING_MAX)
  })

  it('the exit itself exists', () => {
    expect(existsSync(join(SRC, EXIT))).toBe(true)
  })

  it('catches a hand-written pick', () => {
    const rules = (source: string) => findings('x/Page.tsx', source).map((f) => f.rule)
    expect(rules('const name = card.names.en')).toEqual(['MEMBER'])
    expect(rules('const name = card.names?.ja ?? card.names?.zh')).toEqual(['MEMBER'])
    expect(rules("const name = names['zh'] || names.en")).toEqual(['MEMBER', 'INDEX'])
    expect(rules('export const i18nOf = (value: unknown, language: string) => value')).toEqual(['OLD_HELPER'])
    expect(rules('function nameIn(names, language) {')).toEqual(['OLD_HELPER'])
  })

  it('lets the exit, brand names, words in strings and comments through', () => {
    expect(findings('x/Page.tsx', 'const title = `Welcome to ${BRAND.names.en}`')).toEqual([])
    expect(findings('x/Page.tsx', "const file = 'messages.en.json'")).toEqual([])
    expect(findings('x/Page.tsx', '// names.en is the English one')).toEqual([])
    expect(findings('x/Page.tsx', 'const name = textIn(card.names, language, card.language)')).toEqual([])
    expect(findings(EXIT, 'if (written(texts.en)) return texts.en')).toEqual([])
    expect(findings('x/messages.ts', 'title: names.en')).toEqual([])
  })
})
