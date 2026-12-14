import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CITIES, cityName, findCity, hotCities } from '../../qb/cities'
import { cityLetter, cityReading } from './CitySheet'
import { CITY_READINGS } from './cityReadings'
import { countryLetter, countryName, JA_READINGS } from './CountrySheet'
import { byLetter, kanaRow, latinLetter, matches, pinyinLetter, rowLabel } from './letters'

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
    expect(countryLetter(japan, 'ja')).toBe('ナ')
    expect(countryLetter(japan, 'en')).toBe('J')
  })
})

/** Every country as QB_SETUP loads it (code|English|Chinese|Japanese|regions). */
const COUNTRIES = readFileSync(join(__dirname,
  '../../../../../backend/quizbuks/src/main/resources/quizbuks/countries.txt'), 'utf8').split('\n').filter((line) => line.trim() && !line.startsWith('#')).slice(1)
  .map((line) => line.split('|')).map(([code, en, zh, ja]) => ({ code: code!, name: { en: en!, zh: zh!, ja: ja! } }))

describe('the Japanese list of countries (main session 2026-12-15: by kana rows, not English letters)', () => {
  it('places a reading under its kana row, voiced and small kana with their plain ones', () => {
    expect(['アゼルバイジャン', 'ガーナ', 'ジャマイカ', 'ドイツ', 'ニュージーランド', 'ベトナム', 'モンゴル', 'ユ', 'ロシア', 'ヲ', 'ヴァチカン']
      .map(kanaRow)).toEqual(['ア', 'カ', 'サ', 'タ', 'ナ', 'ハ', 'マ', 'ヤ', 'ラ', 'ワ', 'ア'])
    expect(kanaRow('にほん')).toBe('ナ')
    expect(kanaRow('ァ')).toBe('ア')
    expect(kanaRow('Japan')).toBe('#')
    expect(rowLabel('カ')).toBe('カ行')
    expect(rowLabel('#')).toBe('#')
  })

  it('knows how every name that starts with kanji is read, and no more', () => {
    const kanji = COUNTRIES.filter((c) => kanaRow(c.name.ja) === '#').map((c) => c.code).sort()
    expect(kanji.length).toBeGreaterThan(0)
    expect(Object.keys(JA_READINGS).sort()).toEqual(kanji)
    expect(COUNTRIES.filter((c) => countryLetter(c, 'ja') === '#')).toEqual([])
  })

  it('lists the kana rows in order, each in the order of the readings', () => {
    const groups = byLetter(COUNTRIES, (c) => countryLetter(c, 'ja'), (c) => JA_READINGS[c.code] ?? c.name.ja, 'ja')
    // No country starts in ワ's row.
    expect(groups.map((group) => group.letter)).toEqual(['ア', 'カ', 'サ', 'タ', 'ナ', 'ハ', 'マ', 'ヤ', 'ラ'])
    const a = groups[0]!.items.map((c) => c.name.ja)
    // The board's complaint: Antarctica (南極) is not under A any more, and the A row reads in kana order.
    expect(a).not.toContain('南極')
    expect(a.indexOf('アイスランド')).toBeLessThan(a.indexOf('アゼルバイジャン'))
    const na = groups.find((group) => group.letter === 'ナ')!.items.map((c) => c.name.ja)
    expect(na).toEqual(expect.arrayContaining(['南極', '日本', '西サハラ', 'ナイジェリア']))
    const ka = groups.find((group) => group.letter === 'カ')!.items.map((c) => c.name.ja)
    expect(ka).toEqual(expect.arrayContaining(['韓国', '北朝鮮', 'カナダ']))
  })

  it('keeps Chinese by pinyin and English by letter', () => {
    const zh = byLetter(COUNTRIES, (c) => countryLetter(c, 'zh'), (c) => c.name.zh, 'zh')
    expect(zh.find((group) => group.letter === 'R')!.items.map((c) => c.code)).toContain('JP')
    expect(zh.every((group) => /^[A-Z#]$/.test(group.letter))).toBe(true)
    const en = byLetter(COUNTRIES, (c) => countryLetter(c, 'en'), (c) => c.name.en, 'en')
    expect(en.find((group) => group.letter === 'J')!.items.map((c) => c.code)).toContain('JP')
  })
})

describe('the Japanese list of cities (main session 2026-12-15: by kana rows, as the countries)', () => {
  it('knows how every city named in kanji is read, in kana only, and no more', () => {
    for (const [code, list] of Object.entries(CITIES)) {
      const kanji = list.cities.filter((city) => kanaRow(city.ja) === '#').map((city) => city.zh).sort()
      expect(Object.keys(CITY_READINGS[code] ?? {}).sort(), code).toEqual(kanji)
      for (const city of list.cities) {
        expect(cityReading(city, code), `${code} ${city.zh}`).toMatch(/^[\u3041-\u3096\u30a1-\u30fa\u30fc]+$/)
        expect(cityLetter(city, code, 'ja'), `${code} ${city.zh}`).not.toBe('#')
      }
    }
    expect(Object.keys(CITY_READINGS).every((code) => code in CITIES)).toBe(true)
  })

  it('places Japan\'s and China\'s cities under their rows, in the order of the readings', () => {
    const osaka = findCity('JP', '大阪')!
    expect(cityLetter(osaka, 'JP', 'ja')).toBe('ア')
    expect(cityLetter(findCity('JP', '東京')!, 'JP', 'ja')).toBe('タ')
    expect(cityLetter(findCity('CN', '北京')!, 'CN', 'ja')).toBe('ハ')
    expect(cityLetter(findCity('CN', '上海')!, 'CN', 'ja')).toBe('サ')
    expect(cityLetter(findCity('KR', 'ソウル')!, 'KR', 'ja')).toBe('サ')
    const jp = byLetter(CITIES.JP!.cities, (c) => cityLetter(c, 'JP', 'ja'), (c) => cityReading(c, 'JP'), 'ja')
    expect(jp.map((group) => group.letter)).toEqual(['ア', 'カ', 'サ', 'タ', 'ナ', 'ハ', 'マ', 'ヤ', 'ワ'])
    const a = jp[0]!.items.map((c) => c.ja)
    // あおもり, あきた, あさひかわ … おおさか, おおつ, おおいた, おかやま in the order of the readings.
    expect(a.slice(0, 3)).toEqual(['青森', '秋田', '旭川'])
    expect(a.indexOf('大分')).toBeLessThan(a.indexOf('大阪'))
    // English and Chinese as before.
    expect(cityLetter(osaka, 'JP', 'en')).toBe('O')
    expect(cityLetter(osaka, 'JP', 'zh')).toBe('D')
  })
})