import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render as renderAlone, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { useEffect, useState, type ReactElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Country } from '../../qb/api'
import { LocationFields } from './LocationFields'
import { contradicts, mainCity, postalCities, readPostalPlaces } from './postalPlaces'

const COUNTRIES = ['US', 'JP', 'CN'].map((code) => ({ code, name: { en: code } })) as Country[]
const now = { city: '', postal: '' }

function Fields({ country, city: first = '' }: { country: string; city?: string }) {
  const [city, setCity] = useState(first)
  const [postal, setPostal] = useState('')
  useEffect(() => { Object.assign(now, { city, postal }) }, [city, postal])
  return <LocationFields countries={COUNTRIES} countryCode={country} onCountry={() => undefined} city={city} onCity={setCity}
    postal={{ value: postal, onChange: setPostal }} />
}

const code = () => screen.getByTestId('profile-postal')

/** The form once it has read the codes' cities. */
const render = async (form: ReactElement) => {
  const rendered = renderAlone(<QueryClientProvider client={new QueryClient()}>{form}</QueryClientProvider>)
  await waitFor(() => expect(code()).not.toHaveAttribute('readonly'))
  return rendered
}

beforeEach(async () => {
  await i18next.changeLanguage('zh')
})

describe('the postal code and the city of the profile', () => {
  it('brings the city of the code given', async () => {
    await render(<Fields country="US" />)
    await userEvent.type(code(), '98122')
    expect(now.city).toBe('西雅图')
    // Another code, another city.
    await userEvent.clear(code())
    await userEvent.type(code(), '94103')
    expect(now.city).toBe('旧金山')
    expect(now.postal).toBe('94103')
  })

  it('clears the code when a city it is not in is chosen, and says so; clearing the city leaves it', async () => {
    await render(<Fields country="US" />)
    await userEvent.type(code(), '98122')
    expect(now.city).toBe('西雅图')
    await userEvent.click(screen.getByTestId('profile-city-Seattle'))
    expect(now).toEqual({ city: '', postal: '98122' })
    await userEvent.click(screen.getByTestId('profile-city-San Francisco'))
    expect(now).toEqual({ city: '旧金山', postal: '' })
    expect(screen.getByTestId('profile-postal-cleared')).toHaveTextContent('98122 不在旧金山，已清空邮编。')
    await userEvent.type(code(), '9')
    expect(screen.getByTestId('profile-postal-cleared')).toBeEmptyDOMElement()
  })

  it('is the same rule in Japan, and none where nothing is known of the codes', async () => {
    const japan = await render(<Fields country="JP" />)
    await userEvent.type(code(), '150-0001')
    expect(now.city).toBe('东京')
    japan.unmount()
    await render(<Fields country="CN" city="上海" />)
    await userEvent.type(code(), '100000')
    expect(now).toEqual({ city: '上海', postal: '100000' })
  })

  it('keeps any city of a code in several, and a name nobody here knows', async () => {
    const us = await readPostalPlaces('US')
    const border = postalCities(us, 'US:98146')!
    expect(mainCity('US', border, 'en')).toBe('Burien')
    expect(contradicts('US', '西雅图', border)).toBe(false)
    expect(contradicts('US', 'bellevue', border)).toBe(true)
    const brooklyn = postalCities(us, 'US:11201')!
    expect(contradicts('US', 'Brooklyn', brooklyn)).toBe(false)
    expect(contradicts('US', 'Los Angeles', brooklyn)).toBe(true)
    expect(postalCities(us, 'US:00000')).toBeNull()
  })
})
