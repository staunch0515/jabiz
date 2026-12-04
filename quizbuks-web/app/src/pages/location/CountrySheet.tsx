import { Globe } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { browserHints, guessCountry } from '../../country'
import { APP } from '../../messages'
import type { Country } from '../../qb/api'
import '../account/messages'
import { byLetter, latinLetter, matches, pinyinLetter } from './letters'
import { PickRow, PickSection, PickSheet } from './PickSheet'

/** The countries most takers live in, under "Common" (board ㉟c: Japan and the US after the guessed China). */
export const COMMON_COUNTRIES = ['CN', 'JP', 'US'] as const

/** A country's name in the interface's language, else in English, else its code. */
export function countryName(country: Country, language: string): string {
  const lang = language.startsWith('zh') ? 'zh' : language.startsWith('ja') ? 'ja' : 'en'
  return country.name[lang] ?? country.name.en ?? country.code
}

/** A country's letter in the list: its pinyin's in Chinese, its English name's otherwise. */
export function countryLetter(country: Country, language: string): string {
  return language.startsWith('zh') && country.name.zh
    ? pinyinLetter(country.name.zh) : latinLetter(country.name.en ?? country.code)
}

/**
 * Choosing the country or region of residence (board ㉟c, rising from ㉗ and ㉟b): a search in any of the names, the
 * country the browser's languages and time zone suggest, the common ones, then all of them under their letters. The
 * chosen one is bold with a check wherever it is listed.
 */
export function CountrySheet({ open, onOpenChange, countries, value, onChoose }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  countries: readonly Country[]
  value: string | null
  onChoose: (code: string) => void
}) {
  const { t, i18n: { language } } = useTranslation(APP)
  const [search, setSearch] = useState('')
  const byCode = useMemo(() => new Map(countries.map((country) => [country.code, country])), [countries])
  const guess = useMemo(() => {
    const { languages, timeZone } = browserHints()
    return guessCountry(languages, timeZone, new Set(byCode.keys()))
  }, [byCode])
  const groups = useMemo(() => byLetter(countries, (c) => countryLetter(c, language), (c) => countryName(c, language),
    language), [countries, language])
  const found = search.trim()
    ? countries.filter((country) => country.code.toLowerCase() === search.trim().toLowerCase()
      || Object.values(country.name).some((name) => matches(name, search)))
    : null
  const choose = (code: string) => {
    onChoose(code)
    setSearch('')
    onOpenChange(false)
  }
  const row = (country: Country, section: string) => (
    <PickRow key={`${section}-${country.code}`} chosen={country.code === value} onPick={() => choose(country.code)}
      testId={`country-${country.code}`}>{countryName(country, language)}</PickRow>
  )
  const guessed = guess ? byCode.get(guess) : undefined
  const common = COMMON_COUNTRIES.filter((code) => code !== guess).map((code) => byCode.get(code)).filter((c) => !!c)
  return (
    <PickSheet open={open} onOpenChange={(next) => { if (!next) setSearch(''); onOpenChange(next) }} icon={Globe}
      title={t('set.country.title')} search={search} onSearch={setSearch} searchLabel={t('set.country.search')}
      note={t('set.country.note')} letters={found ? [] : groups} testId="country-sheet">
      {found ? (
        found.length === 0
          ? <p className="text-muted-foreground px-4 py-3" role="status" data-testid="country-none">{t('set.country.none')}</p>
          : found.map((country) => row(country, 'found'))
      ) : (
        <>
          {guessed && (
            <div data-testid="country-guess">
              <PickSection>{t('set.country.guess')}</PickSection>
              {row(guessed, 'guess')}
            </div>
          )}
          <div data-testid="country-common">
            <PickSection>{t('set.country.common')}</PickSection>
            {common.map((country) => row(country, 'common'))}
          </div>
          {groups.map((group) => (
            <div key={group.letter} data-testid={`country-letter-${group.letter}`}>
              <PickSection letter={group.letter}>{group.letter}</PickSection>
              {group.items.map((country) => row(country, group.letter))}
            </div>
          ))}
        </>
      )}
    </PickSheet>
  )
}
