import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../../messages'
import type { Country } from '../../qb/api'
import '../account/messages'
import { Chip } from './Chip'
import { cityName, findCity, hotCities } from '../../qb/cities'
import { CitySheet } from './CitySheet'
import { countryName, CountrySheet } from './CountrySheet'

/** How many popular cities the form shows before "其他城市…" (boards ㉗ ㉟b: six). */
const HOT_IN_FORM = 6

/**
 * Where the taker lives (boards ㉗ and ㉟b, the same block): the country or region as one filled pill that opens its
 * list (㉟c), the city as the country's popular cities, the one chosen if it is not among them, and "其他城市…", which
 * opens the city's list (㉟d); then why the country is required. Choosing a chosen city again clears it.
 */
export function LocationFields({ countries, countryCode, onCountry, city, onCity, countryError, cityError }: {
  countries: readonly Country[]
  countryCode: string | null
  onCountry: (code: string) => void
  city: string
  onCity: (city: string) => void
  countryError?: string
  cityError?: string
}) {
  const { t, i18n: { language } } = useTranslation(APP)
  const id = useId()
  const [picking, setPicking] = useState<'country' | 'city' | null>(null)
  const country = countries.find((each) => each.code === countryCode)
  const name = country ? countryName(country, language) : null
  const hot = hotCities(countryCode, HOT_IN_FORM)
  const current = findCity(countryCode, city)
  const shown = hot.map((each) => ({ key: each.en, name: cityName(each, language), on: each === current }))
  // A city chosen from the list or typed, not among the popular ones: shown chosen, before "其他城市…".
  if (city.trim() && !hot.some((each) => each === current)) {
    shown.push({ key: 'current', name: current ? cityName(current, language) : city.trim(), on: true })
  }
  const describedBy = [countryError && `${id}-country-error`, `${id}-hint`].filter(Boolean).join(' ')
  return (
    <fieldset className="flex flex-col gap-2.5" data-testid="location-fields">
      <legend className="mb-2.5 text-[15px] font-bold">{t('set.profile.place')}</legend>
      <div className="flex flex-col gap-2">
        <span id={`${id}-country`} className="text-muted-foreground text-sm">{t('set.profile.country')}</span>
        <Chip on={!!name} onClick={() => setPicking('country')} className="self-start pr-2.5"
          aria-pressed={undefined} aria-haspopup="dialog" aria-describedby={describedBy}
          aria-label={name ? t('set.profile.countryChange', { name }) : `${t('set.profile.country')}：${t('set.profile.chooseCountry')}`}
          aria-invalid={countryError ? true : undefined} data-testid="profile-country">
          {name ?? t('set.profile.chooseCountry')}
          <ChevronDown aria-hidden className="size-4" strokeWidth={2.2} />
        </Chip>
        {countryError && <p id={`${id}-country-error`} className="text-destructive text-sm">{countryError}</p>}
      </div>
      <div className="flex flex-col gap-2" role="group" aria-labelledby={`${id}-city`}>
        <span id={`${id}-city`} className="text-muted-foreground text-sm">{t('set.profile.city')}</span>
        <div className="flex flex-wrap gap-2" data-testid="profile-cities">
          {shown.map((each) => (
            <Chip key={each.key} on={each.on} onClick={() => onCity(each.on ? '' : each.name)}
              data-testid={`profile-city-${each.key}`}>{each.name}</Chip>
          ))}
          <Chip onClick={() => setPicking('city')} disabled={!countryCode} aria-haspopup="dialog"
            data-testid="profile-city-other">{t('set.profile.otherCity')}</Chip>
        </div>
        {cityError && <p className="text-destructive text-sm">{cityError}</p>}
      </div>
      <p id={`${id}-hint`} className="text-muted-foreground text-[13px] leading-normal">{t('set.profile.placeHint')}</p>
      <CountrySheet open={picking === 'country'} onOpenChange={(open) => setPicking(open ? 'country' : null)}
        countries={countries} value={countryCode} onChoose={(code) => {
          // Another country's city is no city of this one.
          if (code !== countryCode) onCity('')
          onCountry(code)
        }} />
      {countryCode && (
        <CitySheet open={picking === 'city'} onOpenChange={(open) => setPicking(open ? 'city' : null)}
          countryCode={countryCode} country={name ?? countryCode} city={city.trim() || null}
          onChoose={(chosen) => onCity(chosen ?? '')} />
      )}
    </fieldset>
  )
}
