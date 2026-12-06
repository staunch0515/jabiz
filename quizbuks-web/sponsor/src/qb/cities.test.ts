import { describe, expect, it } from 'vitest'
import { CITIES, cityKey, cityOfKey } from './cities'

describe('the city list (Q119r)', () => {
  it('names a city by its country and Chinese name, unique where the English is not', () => {
    const suzhou = CITIES.CN.cities.filter((city) => city.en === 'Suzhou')
    expect(suzhou.length).toBeGreaterThan(1)
    expect(new Set(suzhou.map((city) => cityKey('CN', city))).size).toBe(suzhou.length)
    for (const [country, list] of Object.entries(CITIES)) {
      const keys = list.cities.map((city) => cityKey(country, city))
      expect(new Set(keys).size).toBe(keys.length)
      // The server's pattern: [A-Z]{2}:[^:,]{1,61}.
      keys.forEach((key) => expect(key).toMatch(/^[A-Z]{2}:[^:,]{1,61}$/))
      keys.forEach((key, i) => expect(cityOfKey(key)).toBe(list.cities[i]))
    }
    expect(cityOfKey('XX:Nowhere')).toBeUndefined()
  })
})

describe('the profile\'s city code (Q119r)', () => {
  it('is the list\'s code for a city of the country, in any of its names, and none otherwise', async () => {
    const { profileCityKey } = await import('./api')
    expect(profileCityKey({ countryCode: 'JP', city: 'Osaka' })).toBe('JP:大阪')
    expect(profileCityKey({ countryCode: 'JP', city: ' 東京 ' })).toBe('JP:东京')
    expect(profileCityKey({ countryCode: 'CN', city: '宿州' })).toBe('CN:宿州')
    expect(profileCityKey({ countryCode: 'CN', city: 'Osaka' })).toBeNull()
    expect(profileCityKey({ countryCode: 'JP', city: '金沢の近く' })).toBeNull()
    expect(profileCityKey({ countryCode: 'JP', city: null })).toBeNull()
  })
})
