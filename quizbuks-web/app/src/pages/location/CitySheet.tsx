import { MapPin } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../../messages'
import '../account/messages'
import { Chip } from './Chip'
import { CITIES, cityName, findCity, hotCities, type City } from '../../qb/cities'
import { CITY_READINGS } from './cityReadings'
import { byLetter, kanaRow, latinLetter, matches, pinyinLetter, rowLabel } from './letters'
import { PickRow, PickSection, PickSheet } from './PickSheet'

/** How many popular cities the list shows (board ㉟d: eight, the current one left out). */
const HOT_IN_LIST = 8

/** How a city's Japanese name is read: given for a name in kanji (`cityReadings.ts`), the name itself otherwise. */
export function cityReading(city: City, countryCode: string): string {
  return CITY_READINGS[countryCode]?.[city.zh] ?? city.ja
}

/**
 * A city's letter: in Chinese its pinyin's (China's cities carry their pinyin as their English name, which places a
 * character read two ways right), in Japanese its reading's kana row (main session 2026-12-15, as the countries), in
 * English its English name's.
 */
export function cityLetter(city: City, countryCode: string, language: string): string {
  if (language.startsWith('ja')) return kanaRow(cityReading(city, countryCode))
  if (!language.startsWith('zh')) return latinLetter(city.en)
  return countryCode === 'CN' ? latinLetter(city.en) : pinyinLetter(city.zh)
}

/** What a row is ordered by: the reading in Japanese, the shown name otherwise. */
function cityOrder(city: City, countryCode: string, language: string): string {
  return language.startsWith('ja') ? cityReading(city, countryCode) : cityName(city, language)
}

/**
 * Choosing the city (board ㉟d, from "其他城市…" on ㉗ and ㉟b): the current one, no city (the country only), the
 * popular ones as pills, then all of the country's under their letters. What is typed and not listed can be kept as
 * typed ("就填「…」"), as can any city of a country without a list.
 */
export function CitySheet({ open, onOpenChange, countryCode, country, city, onChoose }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  countryCode: string
  /** The country's name, in the title. */
  country: string
  /** The current city, as kept. */
  city: string | null
  /** The city's name in the interface's language, or null for none. */
  onChoose: (city: string | null) => void
}) {
  const { t, i18n: { language } } = useTranslation(APP)
  const [search, setSearch] = useState('')
  const cities = useMemo(() => CITIES[countryCode]?.cities ?? [], [countryCode])
  const current = findCity(countryCode, city)
  const shownCurrent = current ? cityName(current, language) : city
  const groups = useMemo(() => byLetter(cities, (c) => cityLetter(c, countryCode, language), (c) => cityOrder(c, countryCode, language),
    language), [cities, countryCode, language])
  const hot = hotCities(countryCode, HOT_IN_LIST + 1).filter((each) => each !== current).slice(0, HOT_IN_LIST)
  const typed = search.trim()
  const found = typed ? cities.filter((each) => [each.zh, each.en, each.ja].some((name) => matches(name, typed))) : null
  const exact = found?.some((each) => [each.zh, each.en, each.ja].some((name) => name.toLocaleLowerCase() === typed.toLocaleLowerCase()))
  const choose = (name: string | null) => {
    onChoose(name)
    setSearch('')
    onOpenChange(false)
  }
  const row = (each: City, section: string) => (
    <PickRow key={`${section}-${each.zh}`} chosen={each === current} onPick={() => choose(cityName(each, language))}
      testId={`city-${each.en}`}>{cityName(each, language)}</PickRow>
  )
  return (
    <PickSheet open={open} onOpenChange={(next) => { if (!next) setSearch(''); onOpenChange(next) }} icon={MapPin}
      title={t('set.city.title', { country })} search={search} onSearch={setSearch} searchLabel={t('set.city.search')}
      note={t('set.city.note')} letters={found ? [] : groups} testId="city-sheet">
      {found ? (
        <>
          {found.map((each) => row(each, 'found'))}
          {!exact && typed.length <= 100 && (
            <PickRow onPick={() => choose(typed)} testId="city-typed">{t('set.city.use', { name: typed })}</PickRow>
          )}
        </>
      ) : (
        <>
          <div data-testid="city-current-section">
            <PickSection>{t('set.city.current')}</PickSection>
            {shownCurrent && (
              <PickRow chosen onPick={() => choose(shownCurrent)} testId="city-current">{shownCurrent}</PickRow>
            )}
            <PickRow chosen={!shownCurrent} onPick={() => choose(null)} note={t('set.city.noneHint')} testId="city-none">
              {t('set.city.none')}
            </PickRow>
          </div>
          {hot.length > 0 && (
            <div data-testid="city-hot">
              <PickSection>{t('set.city.hot')}</PickSection>
              <div className="flex flex-wrap gap-2 pt-2 pr-10 pb-3 pl-4">
                {hot.map((each) => (
                  <Chip key={each.zh} onClick={() => choose(cityName(each, language))} data-testid={`city-hot-${each.en}`}>
                    {cityName(each, language)}
                  </Chip>
                ))}
              </div>
            </div>
          )}
          {groups.map((group) => (
            <div key={group.letter} data-testid={`city-letter-${group.letter}`}>
              <PickSection letter={group.letter}>{rowLabel(group.letter)}</PickSection>
              {group.items.map((each) => row(each, group.letter))}
            </div>
          ))}
        </>
      )}
    </PickSheet>
  )
}
