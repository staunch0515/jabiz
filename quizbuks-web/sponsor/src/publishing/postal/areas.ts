import { postalCountry } from '../../qb/postal'

/*
 * The areas of postal codes for the picker of the condition 「邮编」: which codes are near one, and the map that lights
 * the chosen ones. One file per first two digits (`us/98.json`), read when needed; made by
 * `tools/quizbuks/postal-areas` (the US Census Bureau's ZIP Code Tabulation Areas, and for Japan jp-postal-polygons:
 * approximate, and codes used for mailboxes only are not in them). A country without files has no map, and its codes are
 * typed one by one.
 */

/** Where a country's areas come from, where the licence asks that it be said beside the map. */
export const CREDITS: Record<string, { name: string; by: string; href: string }> = {
  JP: { name: 'jp-postal-polygons', by: 'Kuretan, CC BY 4.0', href: 'https://postal-data.kuretan-lab.com/' },
}

/** An area: its middle and outline in ten-thousandths of a degree, x east and y south. */
export interface Area {
  key: string
  x: number
  y: number
  path: string
  box: Box
}

export interface Box { left: number; top: number; right: number; bottom: number }

type AreaFile = Record<string, [number, number, string, string[]?]>

const FILES = import.meta.glob<AreaFile>('./*/*.json', { import: 'default' })

const pathOf = (country: string, name: string) => `./${country.toLowerCase()}/${name}.json`

/** Whether the country's areas are there. */
export const hasAreas = (country: string) => Object.keys(FILES).some((path) => path.startsWith(pathOf(country, '').slice(0, -5)))

/** The corners of each ring of a path of `M x y l dx dy … z` rings, closed. */
export function ringsOf(path: string): [number, number][][] {
  return path.split('M').slice(1).map((text) => {
    const numbers = (text.match(/-?\d+/g) ?? []).map(Number)
    const ring: [number, number][] = []
    let [x, y] = [0, 0]
    for (let i = 0; i + 1 < numbers.length; i += 2) {
      x += numbers[i]
      y += numbers[i + 1]
      ring.push([x, y])
    }
    return [...ring, ring[0]]
  })
}

function boxOf(path: string): Box {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (const [x, y] of ringsOf(path).flat()) {
    box.left = Math.min(box.left, x)
    box.right = Math.max(box.right, x)
    box.top = Math.min(box.top, y)
    box.bottom = Math.max(box.bottom, y)
  }
  return box
}

const split = (key: string) => [postalCountry(key), key.slice(key.indexOf(':') + 1)] as const

async function readFile(country: string, name: string): Promise<AreaFile> {
  const load = FILES[pathOf(country, name)]
  return load ? load() : {}
}

/** The areas around the codes given: each one's own file, and those its nearest are in. */
export async function readAreas(keys: readonly string[]): Promise<Area[]> {
  const wanted = new Map<string, [string, string]>()
  const want = (country: string, name: string) => wanted.set(`${country}/${name}`, [country, name])
  for (const key of keys) {
    const [country, code] = split(key)
    if (!hasAreas(country)) continue
    want(country, code.slice(0, 2))
    for (const other of (await readFile(country, code.slice(0, 2)))[code]?.[3] ?? []) want(country, other)
  }
  const files = await Promise.all([...wanted.values()].map(async ([country, name]) =>
    Object.entries(await readFile(country, name)).map(([code, [x, y, path]]) =>
      ({ key: `${country}:${code}`, x, y, path, box: boxOf(path) }))))
  return files.flat()
}

/** How much narrower a degree of longitude is than one of latitude there. */
export const narrowing = (y: number) => Math.cos((y / 1e4) * Math.PI / 180)

const MILES_PER_DEGREE = 69.05

/** The miles between the middles of two areas. */
export function milesBetween(a: Area, b: Area): number {
  return Math.hypot((a.x - b.x) * narrowing((a.y + b.y) / 2), a.y - b.y) / 1e4 * MILES_PER_DEGREE
}

/**
 * Under this many square miles a US area is a single building with a code of its own (an office tower), not a
 * neighbourhood. Japan's towers have no area at all, and its small ones are old town blocks (Kanda, Kyoto).
 */
const ONE_BUILDING = 0.02

function isNeighbourhood({ key, y, box }: Area): boolean {
  if (postalCountry(key) !== 'US') return true
  const degrees = (box.right - box.left) * narrowing(y) * (box.bottom - box.top) / 1e8
  return degrees * MILES_PER_DEGREE ** 2 >= ONE_BUILDING
}

/** A distance as the country's own people say it: miles in the US and the UK, kilometres elsewhere. */
export function distanceIn(country: string, miles: number): { unit: 'miles' | 'kilometres'; far: number } {
  return country === 'US' || country === 'GB' ? { unit: 'miles', far: miles } : { unit: 'kilometres', far: miles * 1.609344 }
}

/** The codes nearest to one, near to far, itself first. A building's own code is not offered; it can still be typed. */
export function nearestTo(centre: Area, areas: readonly Area[], count: number): { area: Area; miles: number }[] {
  return areas.filter((area) => area === centre || isNeighbourhood(area))
    .map((area) => ({ area, miles: area === centre ? 0 : milesBetween(centre, area) }))
    .sort((a, b) => a.miles - b.miles).slice(0, count)
}
