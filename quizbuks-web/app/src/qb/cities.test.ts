import { describe, expect, it } from 'vitest'
import { CITIES, cityKey, cityOfKey, cityShown } from './cities'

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

describe('a stored city on a page', () => {
  it('is named in the interface\'s language, whichever it was picked in', () => {
    expect(cityShown('US', '纽约', 'en')).toBe('New York')
    expect(cityShown('US', 'New York', 'zh-CN')).toBe('纽约')
    expect(cityShown('JP', 'Osaka', 'ja')).toBe('大阪')
  })
  it('stays as written when typed by hand, or when two cities have the name', () => {
    expect(cityShown('US', ' Ithaca, upstate ', 'zh')).toBe('Ithaca, upstate')
    expect(cityShown(null, '纽约', 'en')).toBe('纽约')
    expect(cityShown('CN', 'Suzhou', 'zh')).toBe('Suzhou')
    expect(cityShown('CN', '宿州', 'en')).toBe('Suzhou')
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
