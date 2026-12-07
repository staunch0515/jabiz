import { describe, expect, it } from 'vitest'
import { CITIES, cityName, findCity, hotCities } from '../../qb/cities'
import { cityLetter } from './CitySheet'
import { countryLetter, countryName } from './CountrySheet'
import { byLetter, latinLetter, matches, pinyinLetter } from './letters'

describe('the letters of the pickers (boards ㉟c ㉟d)', () => {
  it('takes a Chinese name\'s pinyin initial, a Latin name\'s first letter without accents', () => {
    expect(['日本', '美国', '中国', '韩国', '澳大利亚', '新加坡', '泰国', '阿根廷', '巴西', '法国'].map(pinyinLetter))
      .toEqual(['R', 'M', 'Z', 'H', 'A', 'X', 'T', 'A', 'B', 'F'])
    expect(pinyinLetter('上海')).toBe('S')
    expect(latinLetter('Éire')).toBe('E')
    expect(latinLetter('123')).toBe('#')
  })

  it('places China\'s cities by their pinyin, a character read two ways included', () => {
    const chongqing = findCity('CN', '重庆')!
    expect(cityLetter(chongqing, 'CN', 'zh')).toBe('C')
    expect(cityLetter(findCity('CN', '北京')!, 'CN', 'zh')).toBe('B')
    expect(cityLetter(findCity('JP', '大阪')!, 'JP', 'zh')).toBe('D')
    expect(cityLetter(findCity('JP', '大阪')!, 'JP', 'en')).toBe('O')
  })

  it('groups under the letters in order, # last, each part by name', () => {
    const groups = byLetter(['Osaka', 'Kyoto', 'Kobe', '123'], latinLetter, (name) => name, 'en')
    expect(groups.map((group) => group.letter)).toEqual(['K', 'O', '#'])
    expect(groups[0]!.items).toEqual(['Kobe', 'Kyoto'])
  })

  it('finds a name by part of it, ignoring case and accents', () => {
    expect(matches('Zürich', 'zur')).toBe(true)
    expect(matches('北京', '京')).toBe(true)
    expect(matches('Kyoto', 'osa')).toBe(false)
  })
})

describe('the cities (board ㉟d)', () => {
  it('lists China\'s hot cities as the board does', () => {
    expect(hotCities('CN', 9).map((city) => city.zh)).toEqual(['北京', '上海', '广州', '深圳', '杭州', '成都', '重庆', '武汉', '西安'])
    expect(hotCities('ZZ', 6)).toEqual([])
  })

  it('names a city in the interface\'s language and finds it by any of its names', () => {
    const osaka = findCity('JP', 'osaka')!
    expect([cityName(osaka, 'zh'), cityName(osaka, 'ja'), cityName(osaka, 'en')]).toEqual(['大阪', '大阪', 'Osaka'])
    expect(findCity('JP', '大阪')).toBe(osaka)
    expect(findCity('JP', 'Atlantis')).toBeUndefined()
  })

  it('has no city twice in a country', () => {
    for (const [code, list] of Object.entries(CITIES)) {
      expect(new Set(list.cities.map((city) => city.zh)).size, code).toBe(list.cities.length)
      for (const hot of list.hot) expect(list.cities.some((city) => city.zh === hot), `${code} ${hot}`).toBe(true)
    }
  })
})

describe('the countries (board ㉟c)', () => {
  const japan = { code: 'JP', name: { zh: '日本', en: 'Japan', ja: '日本' } }
  it('names and places a country by the interface\'s language', () => {
    expect(countryName(japan, 'zh')).toBe('日本')
    expect(countryName(japan, 'en')).toBe('Japan')
    expect(countryLetter(japan, 'zh')).toBe('R')
    expect(countryLetter(japan, 'ja')).toBe('J')
  })
})
