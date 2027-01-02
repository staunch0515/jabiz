import { cityName, findCity } from '../../qb/cities'
import { postalCountry } from '../../qb/postal'

/*
 * The cities a postal code is in, so that the profile's code and city never contradict each other. Made by
 * `tools/quizbuks/postal-places`, one file per country, read with the form, so that
 * the city follows the code at once and a quick save has both: the beginning of the codes that have
 * the same cities, and those cities, the largest part first. A country without a file has no rule.
 */
export type Places = Record<string, string[]>

const FILES = import.meta.glob<Places>('./postal-places/*.json', { import: 'default' })

/** What is known around a postal code: its own cities, and the others of the codes that begin with the same two digits. */
export interface PostalCities {
  cities: readonly string[]
  around: ReadonlySet<string>
}

/** The codes of a country and their cities; null when nothing is known of them. */
export async function readPostalPlaces(country: string): Promise<Places | null> {
  return (await FILES[`./postal-places/${country.toLowerCase()}.json`]?.()) ?? null
}

/** The cities of a code (`US:98122`); null when nothing is known of it. */
export function postalCities(places: Places | null | undefined, key: string): PostalCities | null {
  const code = key.slice(postalCountry(key).length + 1)
  const near = Object.entries(places ?? {}).filter(([start]) => start.slice(0, 2) === code.slice(0, 2))
  const cities = near.find(([start]) => code.startsWith(start))?.[1]
  return cities ? { cities, around: new Set(near.flatMap(([, each]) => each.map(fold))) } : null
}

const fold = (name: string) => name.trim().toLocaleLowerCase()

/**
 * Whether the city is certainly not the code's: a city of the list, or one of the places around, that is none of its
 * own. A name nobody here knows (Brooklyn, 渋谷) may well be a part of the code's city, and is left alone.
 */
export function contradicts(country: string, city: string, postal: PostalCities): boolean {
  if (!city.trim()) return false
  const listed = findCity(country, city)
  const same = (each: string) => (listed ? findCity(country, each) === listed : fold(each) === fold(city))
  if (postal.cities.some(same)) return false
  return listed !== undefined || postal.around.has(fold(city))
}

/** The code's city as the profile keeps one: a city of the list by its name in the interface's language. */
export function mainCity(country: string, postal: PostalCities, language: string): string {
  const name = postal.cities[0]!
  const listed = findCity(country, name)
  return listed ? cityName(listed, language) : name
}
